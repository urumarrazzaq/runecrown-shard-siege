import express from 'express';
import { createServer } from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import { WebSocketServer, WebSocket } from 'ws';
import type {
  CoopBossState,
  EnemyIntent,
  HeroClassId,
  MultiplayerPlayerInfo,
  RoomSnapshot,
  RuneElement,
} from './src/types/game.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const isProd = process.env.NODE_ENV === 'production';

interface RoomInternal {
  code: string;
  mode: 'coop' | 'versus';
  status: 'waiting' | 'active' | 'finished';
  seed: number;
  hostId: string;
  players: MultiplayerPlayerInfo[];
  boss: CoopBossState | null;
  bossPatternIndex: number;
  winnerId: string | null;
  lastEventText: string | null;
  sockets: Map<string, WebSocket>;
}

const HERO_BASE: Record<HeroClassId, { hp: number }> = {
  vanguard: { hp: 220 },
  arcanist: { hp: 185 },
  warden: { hp: 250 },
};

const BOSS_PATTERN: EnemyIntent[] = ['strike', 'lock_tiles', 'shield', 'heavy_strike', 'enrage'];
const BOSS_ELEMENTS: RuneElement[] = ['ember', 'tide', 'verdant', 'solar', 'void'];

const rooms = new Map<string, RoomInternal>();

function generateRoomCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < 4; i += 1) {
    code += chars[Math.floor(Math.random() * chars.length)];
  }
  return rooms.has(code) ? generateRoomCode() : code;
}

function createRaidBoss(): CoopBossState {
  return {
    name: 'Malakor',
    title: 'Abyssal Raid Sovereign',
    element: 'ember',
    weakness: 'tide',
    hp: 1450,
    maxHp: 1450,
    shield: 80,
    countdown: 3,
    maxCountdown: 3,
    intent: 'heavy_strike',
    intentValue: 34,
    phase: 1,
    resonance: 0,
    lastActorId: null,
  };
}

function toSnapshot(room: RoomInternal): RoomSnapshot {
  return {
    code: room.code,
    mode: room.mode,
    status: room.status,
    seed: room.seed,
    hostId: room.hostId,
    players: room.players.map((p) => ({ ...p })),
    boss: room.boss ? { ...room.boss } : null,
    winnerId: room.winnerId,
    lastEventText: room.lastEventText,
  };
}

function broadcastRoom(room: RoomInternal, extraEvent?: Record<string, unknown>) {
  const snapshot = toSnapshot(room);
  const payload = JSON.stringify({
    type: 'room:state',
    room: snapshot,
    ...(extraEvent || {}),
  });
  for (const ws of room.sockets.values()) {
    if (ws.readyState === WebSocket.OPEN) {
      ws.send(payload);
    }
  }
}

function getOpenRoomsSummary() {
  const list: Array<{
    code: string;
    mode: 'coop' | 'versus';
    playerCount: number;
    hostName: string;
  }> = [];
  for (const room of rooms.values()) {
    if (room.status === 'waiting' && room.players.length < 2) {
      list.push({
        code: room.code,
        mode: room.mode,
        playerCount: room.players.length,
        hostName: room.players[0]?.name || 'Challenger',
      });
    }
  }
  return list;
}

async function startServer() {
  const app = express();
  app.use(express.json());

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, activeRooms: rooms.size });
  });

  app.get('/api/rooms', (_req, res) => {
    res.json({ rooms: getOpenRoomsSummary() });
  });

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  const httpServer = createServer(app);
  const wss = new WebSocketServer({ server: httpServer, path: '/ws' });

  wss.on('connection', (ws) => {
    let clientId = `p_${Math.random().toString(36).slice(2, 9)}`;
    let activeRoomCode: string | null = null;

    const sendError = (message: string) => {
      if (ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify({ type: 'error', message }));
      }
    };

    const leaveCurrentRoom = () => {
      if (!activeRoomCode) return;
      const room = rooms.get(activeRoomCode);
      if (!room) {
        activeRoomCode = null;
        return;
      }
      room.sockets.delete(clientId);
      const player = room.players.find((p) => p.id === clientId);
      if (player) {
        if (room.status === 'waiting') {
          room.players = room.players.filter((p) => p.id !== clientId);
          if (room.hostId === clientId && room.players.length > 0) {
            room.hostId = room.players[0].id;
          }
        } else {
          player.connected = false;
          room.lastEventText = `${player.name} disconnected.`;
        }
      }

      if (room.sockets.size === 0 && (room.status === 'waiting' || room.players.every((p) => !p.connected))) {
        rooms.delete(room.code);
      } else {
        broadcastRoom(room);
      }
      activeRoomCode = null;
    };

    ws.on('message', (raw) => {
      let msg: Record<string, unknown>;
      try {
        msg = JSON.parse(raw.toString()) as Record<string, unknown>;
      } catch {
        return;
      }

      const type = String(msg.type || '');

      if (type === 'room:create') {
        leaveCurrentRoom();
        const mode = msg.mode === 'versus' ? 'versus' : 'coop';
        const name = String(msg.playerName || 'Vanguard').trim().slice(0, 18) || 'Vanguard';
        const heroClass = (['vanguard', 'arcanist', 'warden'].includes(String(msg.heroClass))
          ? String(msg.heroClass)
          : 'vanguard') as HeroClassId;

        const code = generateRoomCode();
        const maxHp = HERO_BASE[heroClass].hp;
        const player: MultiplayerPlayerInfo = {
          id: clientId,
          name,
          heroClass,
          hp: maxHp,
          maxHp,
          shield: 0,
          ready: false,
          connected: true,
          totalDamage: 0,
          maxCombo: 0,
          pendingCurses: 0,
        };

        const room: RoomInternal = {
          code,
          mode,
          status: 'waiting',
          seed: Math.floor(Math.random() * 900000) + 100000,
          hostId: clientId,
          players: [player],
          boss: mode === 'coop' ? createRaidBoss() : null,
          bossPatternIndex: 0,
          winnerId: null,
          lastEventText: `${name} opened the ${mode === 'coop' ? 'Co-op Raid' : 'Versus Duel'} room.`,
          sockets: new Map([[clientId, ws]]),
        };

        rooms.set(code, room);
        activeRoomCode = code;
        ws.send(JSON.stringify({ type: 'room:joined', playerId: clientId, room: toSnapshot(room) }));
        return;
      }

      if (type === 'room:join') {
        const code = String(msg.code || '').trim().toUpperCase();
        const room = rooms.get(code);
        if (!room) {
          sendError(`Room ${code} was not found.`);
          return;
        }
        if (room.players.length >= 2) {
          sendError(`Room ${code} is already full.`);
          return;
        }
        if (room.status !== 'waiting') {
          sendError(`Room ${code} is already in combat.`);
          return;
        }

        leaveCurrentRoom();
        const name = String(msg.playerName || 'Challenger').trim().slice(0, 18) || 'Challenger';
        const heroClass = (['vanguard', 'arcanist', 'warden'].includes(String(msg.heroClass))
          ? String(msg.heroClass)
          : 'arcanist') as HeroClassId;
        const maxHp = HERO_BASE[heroClass].hp;

        const player: MultiplayerPlayerInfo = {
          id: clientId,
          name,
          heroClass,
          hp: maxHp,
          maxHp,
          shield: 0,
          ready: false,
          connected: true,
          totalDamage: 0,
          maxCombo: 0,
          pendingCurses: 0,
        };

        room.players.push(player);
        room.sockets.set(clientId, ws);
        room.lastEventText = `${name} entered the arena.`;
        activeRoomCode = code;

        ws.send(JSON.stringify({ type: 'room:joined', playerId: clientId, room: toSnapshot(room) }));
        broadcastRoom(room);
        return;
      }

      if (type === 'room:leave') {
        leaveCurrentRoom();
        ws.send(JSON.stringify({ type: 'room:left' }));
        return;
      }

      if (!activeRoomCode) return;
      const room = rooms.get(activeRoomCode);
      if (!room) return;
      const actor = room.players.find((p) => p.id === clientId);
      if (!actor) return;

      if (type === 'room:hero') {
        if (room.status !== 'waiting') return;
        const heroClass = (['vanguard', 'arcanist', 'warden'].includes(String(msg.heroClass))
          ? String(msg.heroClass)
          : actor.heroClass) as HeroClassId;
        actor.heroClass = heroClass;
        actor.maxHp = HERO_BASE[heroClass].hp;
        actor.hp = actor.maxHp;
        broadcastRoom(room);
        return;
      }

      if (type === 'room:ready') {
        if (room.status !== 'waiting') return;
        actor.ready = !actor.ready;
        if (room.players.length === 2 && room.players.every((p) => p.ready)) {
          room.status = 'active';
          room.seed = Math.floor(Math.random() * 900000) + 100000;
          room.lastEventText =
            room.mode === 'coop'
              ? 'Both challengers ready! Co-op Boss Raid begins!'
              : 'Both duelists ready! Match runes to strike your rival!';
        } else {
          room.lastEventText = `${actor.name} is ${actor.ready ? 'ready' : 'preparing'}.`;
        }
        broadcastRoom(room);
        return;
      }

      if (type === 'game:curses_consumed') {
        actor.pendingCurses = 0;
        return;
      }

      if (type === 'game:turn') {
        if (room.status !== 'active') return;
        if (actor.hp <= 0) return;

        const damage = Math.max(0, Math.min(600, Math.round(Number(msg.damage) || 0)));
        const element = (BOSS_ELEMENTS.includes(msg.element as RuneElement)
          ? msg.element
          : 'ember') as RuneElement;
        const combo = Math.max(1, Math.min(20, Math.round(Number(msg.combo) || 1)));
        const bigMatchCount = Math.max(0, Math.min(10, Math.round(Number(msg.bigMatchCount) || 0)));
        const shieldGain = Math.max(0, Math.min(200, Math.round(Number(msg.shieldGain) || 0)));
        const healAmount = Math.max(0, Math.min(200, Math.round(Number(msg.healAmount) || 0)));

        actor.shield = Math.min(150, actor.shield + shieldGain);
        actor.hp = Math.min(actor.maxHp, actor.hp + healAmount);
        actor.maxCombo = Math.max(actor.maxCombo, combo);

        if (room.mode === 'coop' && room.boss) {
          const boss = room.boss;
          const isWeakness = element === boss.weakness;
          let finalDmg = Math.round(damage * (isWeakness ? 1.5 : 1));
          actor.totalDamage += finalDmg;

          // Apply to boss shield then HP
          if (boss.shield > 0) {
            const absorbed = Math.min(boss.shield, finalDmg);
            boss.shield -= absorbed;
            finalDmg -= absorbed;
          }
          boss.hp = Math.max(0, boss.hp - finalDmg);

          // Heal ally for 40% of Verdant heal
          const ally = room.players.find((p) => p.id !== actor.id);
          if (ally && ally.hp > 0 && healAmount > 0) {
            ally.hp = Math.min(ally.maxHp, ally.hp + Math.round(healAmount * 0.45));
          }

          // Resonance meter: alternating players builds +28, same player +14
          const resGain = boss.lastActorId && boss.lastActorId !== actor.id ? 28 : 14;
          boss.resonance = Math.min(100, boss.resonance + resGain + (combo >= 3 ? 12 : 0));
          boss.lastActorId = actor.id;

          let eventSummary = `${actor.name} dealt ${damage}${isWeakness ? ' (WEAKNESS!)' : ''} DMG (${combo}x).`;

          if (boss.resonance >= 100 && boss.hp > 0) {
            boss.resonance = 0;
            const burst = 165;
            boss.hp = Math.max(0, boss.hp - burst);
            for (const p of room.players) {
              if (p.hp > 0) p.shield = Math.min(150, p.shield + 25);
            }
            eventSummary = `AETHER RESONANCE! Team unleashed ${burst} piercing DMG +25 Shield!`;
          }

          // Phase 2 shift at 50% HP
          if (boss.phase === 1 && boss.hp > 0 && boss.hp <= boss.maxHp * 0.5) {
            boss.phase = 2;
            boss.weakness = BOSS_ELEMENTS[(BOSS_ELEMENTS.indexOf(boss.weakness) + 2) % BOSS_ELEMENTS.length];
            boss.shield += 70;
            eventSummary = `Boss Phase 2! Weakness shifted to ${boss.weakness.toUpperCase()} (+70 Shield)!`;
          }

          // Tick boss countdown
          if (boss.hp > 0) {
            boss.countdown -= 1;
            if (boss.countdown <= 0) {
              const intent = boss.intent;
              const val = boss.intentValue;

              if (intent === 'shield') {
                boss.shield += 65;
                eventSummary = `${boss.name} fortified +65 Shield!`;
              } else if (intent === 'lock_tiles') {
                for (const p of room.players) {
                  if (p.hp > 0) p.pendingCurses += 2;
                }
                eventSummary = `${boss.name} cursed 2 runes on each player's board!`;
              } else if (intent === 'enrage') {
                boss.intentValue += 8;
                eventSummary = `${boss.name} enraged! Base strike power increased!`;
              } else {
                const hit = intent === 'heavy_strike' ? Math.round(val * 1.35) : val;
                for (const p of room.players) {
                  if (p.hp <= 0) continue;
                  let rem = hit;
                  if (p.shield > 0) {
                    const ab = Math.min(p.shield, rem);
                    p.shield -= ab;
                    rem -= ab;
                  }
                  p.hp = Math.max(0, p.hp - rem);
                }
                eventSummary = `${boss.name} struck the party for ${hit} DMG!`;
              }

              room.bossPatternIndex = (room.bossPatternIndex + 1) % BOSS_PATTERN.length;
              boss.intent = BOSS_PATTERN[room.bossPatternIndex];
              boss.countdown = boss.maxCountdown;
            }
          }

          room.lastEventText = eventSummary;

          if (boss.hp <= 0) {
            room.status = 'finished';
            room.winnerId = 'coop_victory';
            room.lastEventText = `Victory! ${boss.name} has been defeated!`;
          } else if (room.players.every((p) => p.hp <= 0)) {
            room.status = 'finished';
            room.winnerId = null;
            room.lastEventText = 'Both challengers fell in battle.';
          }

          broadcastRoom(room);
          return;
        }

        if (room.mode === 'versus') {
          const rival = room.players.find((p) => p.id !== actor.id);
          if (!rival) return;

          actor.totalDamage += damage;
          let rem = damage;
          if (rival.shield > 0) {
            const ab = Math.min(rival.shield, rem);
            rival.shield -= ab;
            rem -= ab;
          }
          rival.hp = Math.max(0, rival.hp - rem);

          let curseSent = 0;
          if (combo >= 3 || bigMatchCount > 0) {
            curseSent = combo >= 4 || bigMatchCount >= 2 ? 2 : 1;
            rival.pendingCurses += curseSent;
          }

          room.lastEventText = `${actor.name} struck ${rival.name} for ${damage} DMG${
            curseSent > 0 ? ` + ${curseSent} Cursed Tile${curseSent > 1 ? 's' : ''}` : ''
          }!`;

          if (rival.hp <= 0) {
            room.status = 'finished';
            room.winnerId = actor.id;
            room.lastEventText = `${actor.name} claimed victory in the Rune Duel!`;
          }

          broadcastRoom(room);
          return;
        }
      }

      if (type === 'room:rematch') {
        if (room.status !== 'finished') return;
        room.status = 'active';
        room.seed = Math.floor(Math.random() * 900000) + 100000;
        room.winnerId = null;
        room.bossPatternIndex = 0;
        for (const p of room.players) {
          p.hp = p.maxHp;
          p.shield = 0;
          p.totalDamage = 0;
          p.maxCombo = 0;
          p.pendingCurses = 0;
        }
        room.boss = room.mode === 'coop' ? createRaidBoss() : null;
        room.lastEventText = 'Rematch started! Fresh boards deployed.';
        broadcastRoom(room);
      }
    });

    ws.on('close', () => {
      leaveCurrentRoom();
    });
  });

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`Runecrown server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
