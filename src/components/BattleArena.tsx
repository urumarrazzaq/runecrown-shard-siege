import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Pause,
  Volume2,
  VolumeX,
  Lightbulb,
  Lock,
  AlertTriangle,
  Users,
} from 'lucide-react';
import {
  ARENA_BACKDROP_URL,
  BOSS_PORTRAIT_URL,
  CAMPAIGN_LEVELS,
  ELEMENT_META,
  getHeroStats,
} from '../data/campaign';
import type {
  BattleMode,
  EnemyIntent,
  EnemyTemplate,
  EnemyUnit,
  FloatingText,
  GameState,
  HeroUpgradeState,
  RoomSnapshot,
  RuneElement,
  RuneTile,
} from '../types/game';
import {
  BOARD_COLS,
  BOARD_ROWS,
  applyGravityAndRefill,
  areAdjacent,
  cloneBoard,
  createInitialBoard,
  createSeededRng,
  expandSpecialTriggers,
  findHintMove,
  findMatches,
  reshuffleBoard,
} from '../utils/puzzleEngine';
import { soundEngine } from '../utils/sound';
import { RuneIcon } from './RuneIcon';

interface BattleArenaProps {
  mode: BattleMode;
  levelId: number;
  upgrades: HeroUpgradeState;
  gameState: GameState;
  muted: boolean;
  room: RoomSnapshot | null;
  playerId: string | null;
  onToggleMute: () => void;
  onPause: () => void;
  onBattleEnd: (result: {
    victory: boolean;
    totalDamage: number;
    maxCombo: number;
    turnsTaken: number;
    hpRatio: number;
  }) => void;
  onMultiplayerTurn: (payload: {
    damage: number;
    element: RuneElement;
    combo: number;
    bigMatchCount: number;
    shieldGain: number;
    healAmount: number;
  }) => void;
  onConsumeCurses: () => void;
}

function instantiateWave(templates: EnemyTemplate[]): EnemyUnit[] {
  return templates.map((t, idx) => {
    const intent = t.pattern[0] || 'strike';
    return {
      ...t,
      instanceId: `${t.id}_${idx}_${Math.random().toString(36).slice(2, 6)}`,
      hp: t.maxHp,
      shield: intent === 'shield' ? 20 : 0,
      countdown: t.maxCountdown,
      patternIndex: 0,
      intent,
      intentValue: intent === 'heavy_strike' ? Math.round(t.baseDamage * 1.45) : t.baseDamage,
    };
  });
}

function intentLabel(intent: EnemyIntent, value: number): string {
  switch (intent) {
    case 'strike':
      return `Strike ${value}`;
    case 'heavy_strike':
      return `Heavy ${value}`;
    case 'shield':
      return 'Fortify +35';
    case 'lock_tiles':
      return 'Curse 2 Runes';
    case 'poison':
      return `Venom ${Math.round(value * 0.7)}`;
    case 'enrage':
      return 'Enrage +ATK';
  }
}

export const BattleArena: React.FC<BattleArenaProps> = ({
  mode,
  levelId,
  upgrades,
  gameState,
  muted,
  room,
  playerId,
  onToggleMute,
  onPause,
  onBattleEnd,
  onMultiplayerTurn,
  onConsumeCurses,
}) => {
  const { cls, maxHp: soloMaxHp, attack, masteryBonus } = getHeroStats(upgrades);
  const level = CAMPAIGN_LEVELS.find((l) => l.id === levelId) || CAMPAIGN_LEVELS[0];

  const [board, setBoard] = useState<RuneTile[][]>(() =>
    createInitialBoard(mode === 'campaign' ? undefined : room?.seed)
  );
  const [selectedCell, setSelectedCell] = useState<{ row: number; col: number } | null>(null);
  const [resolving, setResolving] = useState(false);
  const [matchedKeys, setMatchedKeys] = useState<Set<string>>(new Set());
  const [hintPair, setHintPair] = useState<{
    from: { row: number; col: number };
    to: { row: number; col: number };
  } | null>(null);

  // Combat state (solo campaign)
  const [waveIndex, setWaveIndex] = useState(0);
  const [enemies, setEnemies] = useState<EnemyUnit[]>(() =>
    mode === 'campaign' ? instantiateWave(level.waves[0]) : []
  );
  const [targetIdx, setTargetIdx] = useState(0);
  const [heroHp, setHeroHp] = useState(soloMaxHp);
  const [heroShield, setHeroShield] = useState(0);
  const [poisonTurns, setPoisonTurns] = useState(0);

  // Skill mana charges (0..100) keyed by skill index
  const [skillMana, setSkillMana] = useState<number[]>([0, 0, 0]);
  const [comboBanner, setComboBanner] = useState<number>(0);
  const [shakeArena, setShakeArena] = useState(false);
  const [floatingTexts, setFloatingTexts] = useState<FloatingText[]>([]);

  // Match telemetry
  const [totalDamage, setTotalDamage] = useState(0);
  const [maxCombo, setMaxCombo] = useState(1);
  const [turnsTaken, setTurnsTaken] = useState(0);

  const dragStartRef = useRef<{ row: number; col: number; x: number; y: number } | null>(null);
  const rngRef = useRef<() => number>(
    mode === 'campaign' ? Math.random : createSeededRng((room?.seed || 12345) + 77)
  );
  const endedRef = useRef(false);

  // Sync multiplayer seed reset on rematch
  const lastSeedRef = useRef<number | undefined>(room?.seed);
  useEffect(() => {
    if (mode !== 'campaign' && room && room.seed !== lastSeedRef.current) {
      lastSeedRef.current = room.seed;
      rngRef.current = createSeededRng(room.seed + 77);
      setBoard(createInitialBoard(room.seed));
      setSkillMana([0, 0, 0]);
      setTotalDamage(0);
      setMaxCombo(1);
      setTurnsTaken(0);
      endedRef.current = false;
    }
  }, [mode, room]);

  // Apply incoming multiplayer curses
  const selfMp = room?.players.find((p) => p.id === playerId);
  const rivalMp = room?.players.find((p) => p.id !== playerId);

  useEffect(() => {
    if (mode === 'campaign' || !selfMp || selfMp.pendingCurses <= 0) return;
    const count = selfMp.pendingCurses;
    onConsumeCurses();
    setBoard((prev) => {
      const next = cloneBoard(prev);
      let placed = 0;
      let tries = 0;
      while (placed < count && tries < 60) {
        tries += 1;
        const r = Math.floor(Math.random() * BOARD_ROWS);
        const c = Math.floor(Math.random() * BOARD_COLS);
        if (next[r][c].locked === 0) {
          next[r][c].locked = 1;
          placed += 1;
        }
      }
      return next;
    });
    soundEngine.playDamageTaken();
    addFloatingText(`${count} Rune${count > 1 ? 's' : ''} Cursed!`, 'cursed', 'board');
  }, [mode, selfMp?.pendingCurses]);

  // Check multiplayer end condition from room snapshot
  useEffect(() => {
    if (mode === 'campaign' || !room || endedRef.current) return;
    if (room.status === 'finished') {
      endedRef.current = true;
      const victory =
        room.mode === 'coop' ? room.winnerId === 'coop_victory' : room.winnerId === playerId;
      if (victory) soundEngine.playVictory();
      else soundEngine.playDefeat();
      onBattleEnd({
        victory,
        totalDamage: selfMp?.totalDamage ?? totalDamage,
        maxCombo: selfMp?.maxCombo ?? maxCombo,
        turnsTaken,
        hpRatio: selfMp ? selfMp.hp / selfMp.maxHp : 0,
      });
    }
  }, [mode, room, playerId]);

  const addFloatingText = useCallback(
    (
      text: string,
      tone: FloatingText['tone'],
      target: FloatingText['target'],
      targetId?: string
    ) => {
      const id = `ft_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      const xOffset = Math.round((Math.random() - 0.5) * 34);
      setFloatingTexts((prev) => [...prev.slice(-8), { id, text, tone, target, targetId, xOffset }]);
      window.setTimeout(() => {
        setFloatingTexts((prev) => prev.filter((item) => item.id !== id));
      }, 860);
    },
    []
  );

  const triggerShake = useCallback(() => {
    setShakeArena(true);
    window.setTimeout(() => setShakeArena(false), 240);
  }, []);

  const sleep = (ms: number) => new Promise<void>((resolve) => window.setTimeout(resolve, ms));

  const applyCombatRewardsFromCascade = useCallback(
    async (
      cascadeResult: {
        clearedByElement: Record<RuneElement, number>;
        totalCleared: number;
        maxChain: number;
        bigMatchCount: number;
      }
    ) => {
      const { clearedByElement, totalCleared, maxChain, bigMatchCount } = cascadeResult;
      if (totalCleared === 0) return;

      const comboMult = 1 + (maxChain - 1) * 0.25;
      const tideGain = Math.round(clearedByElement.tide * 5 * masteryBonus);
      const verdantGain = Math.round(clearedByElement.verdant * 4.5 * masteryBonus);

      // Determine dominant offensive element
      let dominantEl: RuneElement = 'ember';
      let bestCount = -1;
      for (const el of ['ember', 'solar', 'void', 'tide', 'verdant'] as RuneElement[]) {
        if (clearedByElement[el] > bestCount) {
          bestCount = clearedByElement[el];
          dominantEl = el;
        }
      }

      // Charge skills based on cleared elements
      setSkillMana((prev) =>
        cls.skills.map((skill, idx) => {
          const direct = clearedByElement[skill.element] * 7;
          const splash = totalCleared * 1.6 + clearedByElement.solar * 3.5;
          return Math.min(100, Math.round(prev[idx] + direct + splash));
        })
      );

      // Compute raw offense
      const offensiveGems =
        clearedByElement.ember * 1.2 +
        clearedByElement.void * 1.15 +
        clearedByElement.solar * 1.1 +
        clearedByElement.tide * 0.65 +
        clearedByElement.verdant * 0.55;

      const rawDamage = Math.max(
        10,
        Math.round((attack * 0.48 + offensiveGems * 4.2) * comboMult * masteryBonus)
      );

      if (mode !== 'campaign') {
        if (tideGain > 0) soundEngine.playShieldGain();
        if (verdantGain > 0) soundEngine.playHeal();
        soundEngine.playSwordHit(maxChain >= 3);
        if (maxChain >= 2) triggerShake();

        setTotalDamage((d) => d + rawDamage);
        setMaxCombo((m) => Math.max(m, maxChain));
        setTurnsTaken((t) => t + 1);

        addFloatingText(
          `${rawDamage} DMG${maxChain > 1 ? ` · ${maxChain}x` : ''}`,
          maxChain >= 3 ? 'crit' : 'damage',
          'enemy'
        );

        onMultiplayerTurn({
          damage: rawDamage,
          element: dominantEl,
          combo: maxChain,
          bigMatchCount,
          shieldGain: tideGain,
          healAmount: verdantGain,
        });
        return;
      }

      // Campaign mode resolution
      if (tideGain > 0) {
        setHeroShield((s) => Math.min(160, s + tideGain));
        soundEngine.playShieldGain();
        addFloatingText(`+${tideGain} Shield`, 'shield', 'hero');
      }
      if (verdantGain > 0) {
        setHeroHp((h) => Math.min(soloMaxHp, h + verdantGain));
        setPoisonTurns(0);
        soundEngine.playHeal();
        addFloatingText(`+${verdantGain} HP`, 'heal', 'hero');
      }

      // Apply damage to targeted enemy
      let workingEnemies = enemies.map((e) => ({ ...e }));
      const liveIndices = workingEnemies
        .map((e, i) => (e.hp > 0 ? i : -1))
        .filter((i) => i >= 0);

      if (liveIndices.length === 0) return;
      const chosenIdx = workingEnemies[targetIdx]?.hp > 0 ? targetIdx : liveIndices[0];
      const target = workingEnemies[chosenIdx];

      const isWeakness = clearedByElement[target.weakness] >= 3 || dominantEl === target.weakness;
      let finalDamage = Math.round(rawDamage * (isWeakness ? 1.5 : 1));
      if (dominantEl === 'void') {
        // Void pierces 40% of shield
        const pierce = Math.round(finalDamage * 0.4);
        const rem = finalDamage - pierce;
        const absorbed = Math.min(target.shield, rem);
        target.shield -= absorbed;
        target.hp = Math.max(0, target.hp - (rem - absorbed) - pierce);
      } else {
        if (target.shield > 0) {
          const absorbed = Math.min(target.shield, finalDamage);
          target.shield -= absorbed;
          finalDamage -= absorbed;
        }
        target.hp = Math.max(0, target.hp - finalDamage);
      }
      target.hitFlashUntil = Date.now() + 220;

      soundEngine.playSwordHit(isWeakness || maxChain >= 3);
      if (isWeakness || maxChain >= 3) triggerShake();

      addFloatingText(
        `${finalDamage}${isWeakness ? ' CRIT!' : ''}`,
        isWeakness ? 'crit' : 'damage',
        'enemy',
        target.instanceId
      );

      setTotalDamage((d) => d + finalDamage);
      setMaxCombo((m) => Math.max(m, maxChain));
      setTurnsTaken((t) => t + 1);
      setEnemies(workingEnemies);

      // Check wave clear
      if (workingEnemies.every((e) => e.hp <= 0)) {
        await sleep(340);
        if (waveIndex + 1 < level.waves.length) {
          const nextWaveIdx = waveIndex + 1;
          setWaveIndex(nextWaveIdx);
          const nextEnemies = instantiateWave(level.waves[nextWaveIdx]);
          setEnemies(nextEnemies);
          setTargetIdx(0);
          addFloatingText(`Wave ${nextWaveIdx + 1}`, 'resonance', 'enemy');
        } else if (!endedRef.current) {
          endedRef.current = true;
          soundEngine.playVictory();
          onBattleEnd({
            victory: true,
            totalDamage: totalDamage + finalDamage,
            maxCombo: Math.max(maxCombo, maxChain),
            turnsTaken: turnsTaken + 1,
            hpRatio: heroHp / soloMaxHp,
          });
        }
        return;
      }

      // Auto-advance target if current target died
      if (target.hp <= 0) {
        const nextAlive = workingEnemies.findIndex((e) => e.hp > 0);
        if (nextAlive >= 0) setTargetIdx(nextAlive);
      }

      // Enemy turn ticks
      await sleep(280);
      let nextHeroHp = heroHp + verdantGain;
      nextHeroHp = Math.min(soloMaxHp, nextHeroHp);
      let nextHeroShield = Math.min(160, heroShield + tideGain);
      let locksToApply = 0;

      if (poisonTurns > 0) {
        const pDmg = 10;
        nextHeroHp = Math.max(0, nextHeroHp - pDmg);
        setPoisonTurns((p) => Math.max(0, p - 1));
        addFloatingText(`-${pDmg} Venom`, 'cursed', 'hero');
      }

      workingEnemies = workingEnemies.map((enemy) => {
        if (enemy.hp <= 0) return enemy;
        const nextCount = enemy.countdown - 1;
        if (nextCount > 0) {
          return { ...enemy, countdown: nextCount };
        }

        // Execute enemy intent
        const intent = enemy.intent;
        const val = enemy.intentValue;

        if (intent === 'shield') {
          enemy.shield += 35;
          addFloatingText('+35 Shield', 'shield', 'enemy', enemy.instanceId);
          soundEngine.playShieldGain();
        } else if (intent === 'lock_tiles') {
          locksToApply += 2;
          addFloatingText('Cursed Runes!', 'cursed', 'board');
        } else if (intent === 'enrage') {
          enemy.baseDamage += 7;
          enemy.enraged = true;
          addFloatingText('Enraged!', 'cursed', 'enemy', enemy.instanceId);
        } else if (intent === 'poison') {
          const hit = Math.round(val * 0.7);
          let rem = hit;
          if (nextHeroShield > 0) {
            const ab = Math.min(nextHeroShield, rem);
            nextHeroShield -= ab;
            rem -= ab;
          }
          nextHeroHp = Math.max(0, nextHeroHp - rem);
          setPoisonTurns(2);
          soundEngine.playDamageTaken();
          triggerShake();
          addFloatingText(`-${hit} Venom`, 'cursed', 'hero');
        } else {
          let rem = val;
          if (nextHeroShield > 0) {
            const ab = Math.min(nextHeroShield, rem);
            nextHeroShield -= ab;
            rem -= ab;
          }
          nextHeroHp = Math.max(0, nextHeroHp - rem);
          soundEngine.playDamageTaken();
          triggerShake();
          addFloatingText(`-${val}`, 'damage', 'hero');
        }

        const nextPat = (enemy.patternIndex + 1) % enemy.pattern.length;
        const nextIntent = enemy.pattern[nextPat];
        return {
          ...enemy,
          countdown: enemy.maxCountdown,
          patternIndex: nextPat,
          intent: nextIntent,
          intentValue:
            nextIntent === 'heavy_strike'
              ? Math.round(enemy.baseDamage * 1.45)
              : enemy.baseDamage,
        };
      });

      setEnemies(workingEnemies);
      setHeroHp(nextHeroHp);
      setHeroShield(nextHeroShield);

      if (locksToApply > 0) {
        setBoard((prev) => {
          const next = cloneBoard(prev);
          let placed = 0;
          let tries = 0;
          while (placed < locksToApply && tries < 60) {
            tries += 1;
            const r = Math.floor(Math.random() * BOARD_ROWS);
            const c = Math.floor(Math.random() * BOARD_COLS);
            if (next[r][c].locked === 0) {
              next[r][c].locked = 1;
              placed += 1;
            }
          }
          return next;
        });
      }

      if (nextHeroHp <= 0 && !endedRef.current) {
        endedRef.current = true;
        soundEngine.playDefeat();
        onBattleEnd({
          victory: false,
          totalDamage: totalDamage + finalDamage,
          maxCombo: Math.max(maxCombo, maxChain),
          turnsTaken: turnsTaken + 1,
          hpRatio: 0,
        });
      }
    },
    [
      attack,
      cls.skills,
      enemies,
      heroHp,
      heroShield,
      level.waves,
      masteryBonus,
      maxCombo,
      mode,
      onBattleEnd,
      onMultiplayerTurn,
      poisonTurns,
      soloMaxHp,
      targetIdx,
      totalDamage,
      triggerShake,
      turnsTaken,
      waveIndex,
      addFloatingText,
    ]
  );

  const runCascade = useCallback(
    async (
      startingBoard: RuneTile[][],
      anchor?: { row: number; col: number },
      prismTrigger?: { row: number; col: number; targetElement: RuneElement }
    ) => {
      setResolving(true);
      setHintPair(null);
      let working = startingBoard;
      let chain = 0;
      let totalCleared = 0;
      let bigMatchCount = 0;
      const clearedByElement: Record<RuneElement, number> = {
        ember: 0,
        tide: 0,
        verdant: 0,
        solar: 0,
        void: 0,
      };

      // Handle explicit prism swap first
      if (prismTrigger) {
        chain = 1;
        setComboBanner(1);
        soundEngine.playSpecialBlast('prism');
        const initialSet = new Set<string>([`${prismTrigger.row},${prismTrigger.col}`]);
        const { cleared } = expandSpecialTriggers(working, initialSet, prismTrigger.targetElement);
        setMatchedKeys(cleared);
        for (const k of cleared) {
          const [r, c] = k.split(',').map(Number);
          const el = working[r][c].element;
          clearedByElement[el] += 1;
          totalCleared += 1;
        }
        bigMatchCount += 1;
        await sleep(200);
        setMatchedKeys(new Set());
        const { nextBoard } = applyGravityAndRefill(working, cleared, [], rngRef.current);
        working = nextBoard;
        setBoard(working);
        await sleep(180);
      }

      while (true) {
        const groups = findMatches(working, chain === 0 ? anchor : undefined);
        if (groups.length === 0) break;

        chain += 1;
        setComboBanner(chain);
        soundEngine.playMatch(chain);

        const initialCleared = new Set<string>();
        const spawns: { row: number; col: number; element: RuneElement; special: RuneTile['special'] }[] = [];

        for (const g of groups) {
          if (g.cells.length >= 4) bigMatchCount += 1;
          for (const cell of g.cells) {
            initialCleared.add(`${cell.row},${cell.col}`);
          }
          if (g.spawnSpecial !== 'none') {
            spawns.push({
              row: g.spawnAt.row,
              col: g.spawnAt.col,
              element: g.element,
              special: g.spawnSpecial,
            });
          }
        }

        const { cleared, specialTriggered } = expandSpecialTriggers(working, initialCleared);
        if (specialTriggered.length > 0) {
          soundEngine.playSpecialBlast(specialTriggered[0]);
        }

        for (const k of cleared) {
          const [r, c] = k.split(',').map(Number);
          const el = working[r][c].element;
          clearedByElement[el] += 1;
          totalCleared += 1;
        }

        setMatchedKeys(cleared);
        await sleep(190);
        setMatchedKeys(new Set());

        const { nextBoard } = applyGravityAndRefill(working, cleared, spawns, rngRef.current);
        working = nextBoard;
        setBoard(working);
        await sleep(180);
      }

      if (!findHintMove(working)) {
        working = reshuffleBoard(working);
        setBoard(working);
        addFloatingText('Board Reshuffled', 'resonance', 'board');
      }

      setComboBanner(0);
      setResolving(false);

      if (totalCleared > 0) {
        await applyCombatRewardsFromCascade({
          clearedByElement,
          totalCleared,
          maxChain: chain,
          bigMatchCount,
        });
      }
    },
    [applyCombatRewardsFromCascade, addFloatingText]
  );

  const attemptSwap = useCallback(
    async (a: { row: number; col: number }, b: { row: number; col: number }) => {
      if (resolving || gameState !== 'PLAYING') return;
      if (!areAdjacent(a, b)) return;
      const tileA = board[a.row][a.col];
      const tileB = board[b.row][b.col];

      if (tileA.locked > 0 || tileB.locked > 0) {
        soundEngine.playInvalidSwap();
        addFloatingText('Locked Rune!', 'cursed', 'board');
        setSelectedCell(null);
        return;
      }

      setSelectedCell(null);
      const swapped = cloneBoard(board);
      swapped[a.row][a.col] = { ...tileB, row: a.row, col: a.col };
      swapped[b.row][b.col] = { ...tileA, row: b.row, col: b.col };

      // Check prism swap
      if (tileA.special === 'prism' || tileB.special === 'prism') {
        soundEngine.playSwap();
        setBoard(swapped);
        const prismPos =
          tileA.special === 'prism'
            ? { row: b.row, col: b.col, targetElement: tileB.element }
            : { row: a.row, col: a.col, targetElement: tileA.element };
        await sleep(110);
        await runCascade(swapped, b, prismPos);
        return;
      }

      const matches = findMatches(swapped, b);
      if (matches.length === 0) {
        soundEngine.playInvalidSwap();
        return;
      }

      soundEngine.playSwap();
      setBoard(swapped);
      await sleep(110);
      await runCascade(swapped, b);
    },
    [board, gameState, resolving, runCascade, addFloatingText]
  );

  const handleTilePointerDown = (row: number, col: number, e: React.PointerEvent) => {
    if (resolving || gameState !== 'PLAYING') return;
    dragStartRef.current = { row, col, x: e.clientX, y: e.clientY };
  };

  const handleTilePointerMove = (e: React.PointerEvent) => {
    if (!dragStartRef.current || resolving || gameState !== 'PLAYING') return;
    const dx = e.clientX - dragStartRef.current.x;
    const dy = e.clientY - dragStartRef.current.y;
    const threshold = 20;
    if (Math.abs(dx) < threshold && Math.abs(dy) < threshold) return;

    const { row, col } = dragStartRef.current;
    dragStartRef.current = null;
    let targetRow = row;
    let targetCol = col;
    if (Math.abs(dx) > Math.abs(dy)) {
      targetCol += dx > 0 ? 1 : -1;
    } else {
      targetRow += dy > 0 ? 1 : -1;
    }
    if (targetRow >= 0 && targetRow < BOARD_ROWS && targetCol >= 0 && targetCol < BOARD_COLS) {
      void attemptSwap({ row, col }, { row: targetRow, col: targetCol });
    }
  };

  const handleTileClick = (row: number, col: number) => {
    dragStartRef.current = null;
    if (resolving || gameState !== 'PLAYING') return;
    if (!selectedCell) {
      if (board[row][col].locked > 0) {
        soundEngine.playInvalidSwap();
        return;
      }
      soundEngine.playSelect();
      setSelectedCell({ row, col });
      return;
    }
    if (selectedCell.row === row && selectedCell.col === col) {
      setSelectedCell(null);
      return;
    }
    if (areAdjacent(selectedCell, { row, col })) {
      void attemptSwap(selectedCell, { row, col });
    } else {
      soundEngine.playSelect();
      setSelectedCell({ row, col });
    }
  };

  const activateSkill = useCallback(
    async (idx: number) => {
      if (resolving || gameState !== 'PLAYING') return;
      const skill = cls.skills[idx];
      if (!skill || skillMana[idx] < skill.cost) return;

      setSkillMana((prev) => prev.map((m, i) => (i === idx ? Math.max(0, m - skill.cost) : m)));

      if (skill.kind === 'shield_cleanse') {
        const shieldAdd = Math.round(skill.powerMultiplier * masteryBonus);
        soundEngine.playShieldGain();
        setBoard((prev) => {
          const next = cloneBoard(prev);
          let unlocked = 0;
          for (let r = 0; r < BOARD_ROWS; r += 1) {
            for (let c = 0; c < BOARD_COLS; c += 1) {
              if (next[r][c].locked > 0 && unlocked < 3) {
                next[r][c].locked = 0;
                unlocked += 1;
              }
            }
          }
          return next;
        });

        if (mode === 'campaign') {
          setHeroShield((s) => Math.min(180, s + shieldAdd));
          addFloatingText(`+${shieldAdd} Shield`, 'shield', 'hero');
        } else {
          onMultiplayerTurn({
            damage: 0,
            element: skill.element,
            combo: 1,
            bigMatchCount: 0,
            shieldGain: shieldAdd,
            healAmount: 0,
          });
          addFloatingText(`+${shieldAdd} Shield`, 'shield', 'hero');
        }
        return;
      }

      if (skill.kind === 'heal_convert') {
        const healAdd = Math.round(skill.powerMultiplier * masteryBonus);
        soundEngine.playHeal();
        setBoard((prev) => {
          const next = cloneBoard(prev);
          const r = Math.floor(Math.random() * BOARD_ROWS);
          const c = Math.floor(Math.random() * BOARD_COLS);
          next[r][c].element = skill.element;
          next[r][c].special = cls.id === 'arcanist' ? 'prism' : 'nova';
          next[r][c].locked = 0;
          return next;
        });

        if (mode === 'campaign') {
          setHeroHp((h) => Math.min(soloMaxHp, h + healAdd));
          setPoisonTurns(0);
          addFloatingText(`+${healAdd} HP`, 'heal', 'hero');
        } else {
          onMultiplayerTurn({
            damage: 0,
            element: skill.element,
            combo: 1,
            bigMatchCount: 0,
            shieldGain: 0,
            healAmount: healAdd,
          });
          addFloatingText(`+${healAdd} HP`, 'heal', 'hero');
        }
        return;
      }

      // Offensive skill
      const skillDmg = Math.round(attack * skill.powerMultiplier * masteryBonus);
      soundEngine.playSpecialBlast('nova');
      triggerShake();
      setTotalDamage((d) => d + skillDmg);

      if (mode !== 'campaign') {
        addFloatingText(`${skillDmg} SKILL!`, 'crit', 'enemy');
        onMultiplayerTurn({
          damage: skillDmg,
          element: skill.element,
          combo: 2,
          bigMatchCount: 1,
          shieldGain: 0,
          healAmount: 0,
        });
        return;
      }

      let updated = enemies.map((e) => ({ ...e }));
      if (skill.kind === 'damage_all') {
        updated = updated.map((e) => {
          if (e.hp <= 0) return e;
          const rem = Math.max(0, skillDmg - e.shield);
          return {
            ...e,
            shield: Math.max(0, e.shield - skillDmg),
            hp: Math.max(0, e.hp - rem),
            hitFlashUntil: Date.now() + 220,
          };
        });
        addFloatingText(`${skillDmg} AoE!`, 'crit', 'enemy');
      } else {
        const chosen = updated[targetIdx]?.hp > 0 ? targetIdx : updated.findIndex((e) => e.hp > 0);
        if (chosen >= 0) {
          const t = updated[chosen];
          t.shield = Math.max(0, t.shield - 30);
          const absorbed = Math.min(t.shield, skillDmg);
          t.shield -= absorbed;
          t.hp = Math.max(0, t.hp - (skillDmg - absorbed));
          t.hitFlashUntil = Date.now() + 220;
          if (cls.id === 'warden') t.countdown += 1;
          addFloatingText(`${skillDmg} SKILL!`, 'crit', 'enemy', t.instanceId);
        }
      }
      setEnemies(updated);

      if (updated.every((e) => e.hp <= 0)) {
        await sleep(320);
        if (waveIndex + 1 < level.waves.length) {
          const nextW = waveIndex + 1;
          setWaveIndex(nextW);
          setEnemies(instantiateWave(level.waves[nextW]));
          setTargetIdx(0);
        } else if (!endedRef.current) {
          endedRef.current = true;
          soundEngine.playVictory();
          onBattleEnd({
            victory: true,
            totalDamage: totalDamage + skillDmg,
            maxCombo,
            turnsTaken,
            hpRatio: heroHp / soloMaxHp,
          });
        }
      }
    },
    [
      attack,
      cls,
      enemies,
      gameState,
      heroHp,
      level.waves,
      masteryBonus,
      maxCombo,
      mode,
      onBattleEnd,
      onMultiplayerTurn,
      resolving,
      skillMana,
      soloMaxHp,
      targetIdx,
      totalDamage,
      triggerShake,
      turnsTaken,
      waveIndex,
      addFloatingText,
    ]
  );

  // Keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onPause();
      } else if (gameState === 'PLAYING') {
        if (e.key === '1') void activateSkill(0);
        else if (e.key === '2') void activateSkill(1);
        else if (e.key === '3') void activateSkill(2);
        else if (e.key === 'h' || e.key === 'H') {
          setHintPair(findHintMove(board));
        } else if (e.key === ' ') {
          e.preventDefault();
          if (mode === 'campaign' && enemies.length > 1) {
            setTargetIdx((idx) => (idx + 1) % enemies.length);
          }
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activateSkill, board, enemies.length, gameState, mode, onPause]);

  const activeHp = mode === 'campaign' ? heroHp : selfMp?.hp ?? soloMaxHp;
  const activeMaxHp = mode === 'campaign' ? soloMaxHp : selfMp?.maxHp ?? soloMaxHp;
  const activeShield = mode === 'campaign' ? heroShield : selfMp?.shield ?? 0;

  return (
    <div
      className={`h-screen w-full overflow-hidden bg-[#0B0F17] flex flex-col select-none ${
        shakeArena ? 'animate-shake' : ''
      }`}
    >
      {/* Top Perimeter HUD (unobtrusive, tabular-nums, zero-pill) */}
      <header className="shrink-0 h-12 px-4 sm:px-6 border-b border-slate-800/80 bg-[#0D121D] flex items-center justify-between gap-4 z-20">
        <div className="flex items-center gap-2.5 text-xs sm:text-sm min-w-0">
          <span className="font-display font-bold text-amber-400 truncate">
            {mode === 'campaign'
              ? `Stage ${level.id}: ${level.name}`
              : mode === 'coop'
              ? `Co-op Raid · Room ${room?.code}`
              : `Versus Duel · Room ${room?.code}`}
          </span>
          <span aria-hidden="true" className="text-slate-600">·</span>
          <span className="font-mono-num text-slate-300 whitespace-nowrap">
            {mode === 'campaign'
              ? `Wave ${waveIndex + 1}/${level.waves.length}`
              : `Turns ${turnsTaken}`}
          </span>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={() => setHintPair(findHintMove(board))}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md bg-slate-900 border border-slate-700/80 hover:border-amber-500/60 text-xs text-slate-200 cursor-pointer"
            title="Show Hint (H)"
          >
            <Lightbulb className="w-3.5 h-3.5 text-amber-400" />
            <span className="hidden sm:inline">Hint</span>
          </button>

          <button
            onClick={onToggleMute}
            className="p-1.5 rounded-md bg-slate-900 border border-slate-700/80 hover:border-slate-500 text-slate-200 cursor-pointer"
            aria-label={muted ? 'Unmute' : 'Mute'}
          >
            {muted ? <VolumeX className="w-4 h-4 text-slate-400" /> : <Volume2 className="w-4 h-4 text-amber-400" />}
          </button>

          <button
            onClick={onPause}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md bg-slate-900 border border-slate-700/80 hover:border-slate-500 text-xs text-slate-200 cursor-pointer"
          >
            <Pause className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Pause</span>
          </button>
        </div>
      </header>

      {/* Main Arena Split: Upper Combat Stage + Lower Puzzle Board */}
      <div className="flex-1 flex flex-col justify-between overflow-hidden relative">
        {/* Upper Combat Stage */}
        <section className="relative flex-1 min-h-[190px] max-h-[38vh] flex flex-col justify-center px-4 sm:px-8 py-3 overflow-hidden border-b border-slate-800/80">
          <img
            src={ARENA_BACKDROP_URL}
            alt="Battle sanctuary"
            referrerPolicy="no-referrer"
            className="absolute inset-0 w-full h-full object-cover opacity-35 pointer-events-none"
          />
          <div className="absolute inset-0 bg-gradient-to-b from-[#0B0F17]/40 via-transparent to-[#0B0F17]/90 pointer-events-none" />

          {/* Floating Combat Popups */}
          <div className="pointer-events-none absolute inset-0 z-30 flex items-center justify-center">
            {floatingTexts
              .filter((f) => f.target === 'enemy')
              .map((f) => (
                <div
                  key={f.id}
                  style={{ left: `calc(50% + ${f.xOffset}px)` }}
                  className={`absolute top-1/3 font-display font-extrabold text-lg sm:text-2xl drop-shadow-[0_2px_6px_rgba(0,0,0,0.9)] animate-float-dmg ${
                    f.tone === 'crit'
                      ? 'text-amber-300'
                      : f.tone === 'resonance'
                      ? 'text-teal-300'
                      : 'text-white'
                  }`}
                >
                  {f.text}
                </div>
              ))}
          </div>

          <div className="relative z-10 max-w-4xl w-full mx-auto">
            {/* Multiplayer Event Ticker */}
            {mode !== 'campaign' && room?.lastEventText && (
              <div className="text-center text-xs text-amber-300/95 mb-2 font-medium truncate">
                {room.lastEventText}
              </div>
            )}

            {/* Campaign Enemies */}
            {mode === 'campaign' && (
              <div className="flex items-stretch justify-center gap-3 sm:gap-5">
                {enemies.map((enemy, idx) => {
                  const dead = enemy.hp <= 0;
                  const targeted = idx === targetIdx && !dead;
                  const flashing = (enemy.hitFlashUntil || 0) > Date.now();
                  const hpPct = Math.round((enemy.hp / enemy.maxHp) * 100);
                  const weak = ELEMENT_META[enemy.weakness];

                  return (
                    <button
                      key={enemy.instanceId}
                      disabled={dead}
                      onClick={() => setTargetIdx(idx)}
                      className={`relative flex-1 max-w-[280px] rounded-xl border p-3 sm:p-4 text-left transition-transform cursor-pointer ${
                        dead
                          ? 'opacity-30 bg-slate-900/40 border-slate-800 cursor-default'
                          : flashing
                          ? 'bg-rose-950/70 border-rose-400 scale-[0.98]'
                          : targeted
                          ? 'bg-[#151D2E] border-amber-400 shadow-lg shadow-amber-500/10'
                          : 'bg-[#121826]/90 border-slate-700/80 hover:border-slate-500'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2 mb-2">
                        <div className="flex items-center gap-2.5 min-w-0">
                          {enemy.portrait ? (
                            <img
                              src={enemy.portrait}
                              alt={enemy.name}
                              referrerPolicy="no-referrer"
                              className="w-10 h-10 rounded-lg object-cover border border-amber-500/50 shrink-0"
                            />
                          ) : (
                            <div
                              className="w-9 h-9 rounded-lg flex items-center justify-center border border-slate-700 shrink-0"
                              style={{ backgroundColor: ELEMENT_META[enemy.element].bg }}
                            >
                              <RuneIcon element={enemy.element} size={22} />
                            </div>
                          )}
                          <div className="min-w-0">
                            <div className="font-display text-sm sm:text-base font-bold text-white truncate">
                              {enemy.name}
                            </div>
                            <div className="text-[11px] text-slate-400 flex items-center gap-1.5">
                              <span>Weak:</span>
                              <span style={{ color: weak.color }} className="font-semibold">
                                {weak.label}
                              </span>
                            </div>
                          </div>
                        </div>

                        {targeted && (
                          <span className="text-[10px] font-mono-num font-bold text-amber-400 tracking-wider">
                            TARGET
                          </span>
                        )}
                      </div>

                      {/* HP & Shield Readout */}
                      <div className="flex items-center justify-between text-xs font-mono-num mb-1">
                        <span className="text-slate-200">
                          HP: {enemy.hp}/{enemy.maxHp}
                        </span>
                        {enemy.shield > 0 && (
                          <span className="text-sky-400">SHD +{enemy.shield}</span>
                        )}
                      </div>
                      <div className="h-2.5 w-full rounded-full bg-slate-900 overflow-hidden border border-slate-800">
                        <div
                          className="h-full bg-rose-500 transition-all duration-200"
                          style={{ width: `${hpPct}%` }}
                        />
                      </div>

                      {/* Enemy Intent Telegraph */}
                      {!dead && (
                        <div className="mt-2.5 pt-2 border-t border-slate-800/80 flex items-center justify-between text-xs">
                          <span className="inline-flex items-center gap-1.5 text-amber-300 font-medium">
                            <AlertTriangle className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                            <span>{intentLabel(enemy.intent, enemy.intentValue)}</span>
                          </span>
                          <span className="font-mono-num text-slate-300 font-semibold">
                            {enemy.countdown}T
                          </span>
                        </div>
                      )}
                    </button>
                  );
                })}
              </div>
            )}

            {/* Co-op Raid Boss + Ally Bar */}
            {mode === 'coop' && room?.boss && (
              <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-center">
                <div className="md:col-span-8 rounded-xl bg-[#151D2E] border border-amber-500/50 p-3.5 sm:p-4">
                  <div className="flex items-center justify-between gap-3 mb-2">
                    <div className="flex items-center gap-3">
                      <img
                        src={BOSS_PORTRAIT_URL}
                        alt={room.boss.name}
                        referrerPolicy="no-referrer"
                        className="w-12 h-12 rounded-lg object-cover border border-amber-500/60 shrink-0"
                      />
                      <div>
                        <div className="font-display text-base sm:text-lg font-bold text-white">
                          {room.boss.name} · Phase {room.boss.phase}
                        </div>
                        <div className="text-xs text-slate-300 flex items-center gap-2">
                          <span>Weakness:</span>
                          <span
                            className="font-semibold"
                            style={{ color: ELEMENT_META[room.boss.weakness].color }}
                          >
                            {ELEMENT_META[room.boss.weakness].label}
                          </span>
                        </div>
                      </div>
                    </div>

                    <div className="text-right text-xs">
                      <div className="text-amber-300 font-semibold">
                        {intentLabel(room.boss.intent, room.boss.intentValue)}
                      </div>
                      <div className="font-mono-num text-slate-400 mt-0.5">
                        Strikes in {room.boss.countdown}T
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center justify-between text-xs font-mono-num mb-1">
                    <span className="text-slate-100">
                      Boss HP: {room.boss.hp} / {room.boss.maxHp}
                    </span>
                    <span className="text-sky-400">
                      {room.boss.shield > 0 ? `Shield +${room.boss.shield}` : 'Shield Broken'}
                    </span>
                  </div>
                  <div className="h-3 w-full rounded-full bg-slate-900 overflow-hidden border border-slate-800 mb-2.5">
                    <div
                      className="h-full bg-rose-500 transition-all duration-200"
                      style={{ width: `${Math.round((room.boss.hp / room.boss.maxHp) * 100)}%` }}
                    />
                  </div>

                  {/* Team Resonance Gauge */}
                  <div className="flex items-center justify-between text-[11px] font-mono-num text-teal-300 mb-1">
                    <span>Aether Team Resonance</span>
                    <span>{room.boss.resonance}%</span>
                  </div>
                  <div className="h-1.5 w-full rounded-full bg-slate-900 overflow-hidden">
                    <div
                      className="h-full bg-teal-400 transition-all duration-200"
                      style={{ width: `${room.boss.resonance}%` }}
                    />
                  </div>
                </div>

                {/* Teammate Card */}
                {rivalMp && (
                  <div className="md:col-span-4 rounded-xl bg-[#121826]/95 border border-slate-700/80 p-3.5">
                    <div className="flex items-center justify-between text-xs mb-1.5">
                      <span className="inline-flex items-center gap-1.5 font-semibold text-teal-300">
                        <Users className="w-3.5 h-3.5" />
                        <span>Ally: {rivalMp.name}</span>
                      </span>
                      <span className="font-mono-num text-slate-400">{rivalMp.totalDamage} DMG</span>
                    </div>
                    <div className="flex items-center justify-between text-xs font-mono-num mb-1">
                      <span className="text-slate-200">
                        HP: {rivalMp.hp}/{rivalMp.maxHp}
                      </span>
                      {rivalMp.shield > 0 && <span className="text-sky-400">+{rivalMp.shield}</span>}
                    </div>
                    <div className="h-2 w-full rounded-full bg-slate-900 overflow-hidden">
                      <div
                        className="h-full bg-emerald-500 transition-all duration-200"
                        style={{ width: `${Math.round((rivalMp.hp / rivalMp.maxHp) * 100)}%` }}
                      />
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Versus Duel Rival Bar */}
            {mode === 'versus' && rivalMp && (
              <div className="max-w-lg mx-auto rounded-xl bg-[#151D2E] border border-rose-500/45 p-4">
                <div className="flex items-center justify-between gap-3 mb-2">
                  <div>
                    <div className="text-xs text-rose-400 font-semibold">Rival Duelist</div>
                    <div className="font-display text-lg font-bold text-white">{rivalMp.name}</div>
                  </div>
                  <div className="text-right font-mono-num text-xs">
                    <div className="text-slate-200">Dealt: {rivalMp.totalDamage} DMG</div>
                    <div className="text-amber-400">Best Chain: {rivalMp.maxCombo}x</div>
                  </div>
                </div>
                <div className="flex items-center justify-between text-xs font-mono-num mb-1">
                  <span className="text-slate-100">
                    HP: {rivalMp.hp} / {rivalMp.maxHp}
                  </span>
                  {rivalMp.shield > 0 && <span className="text-sky-400">Shield +{rivalMp.shield}</span>}
                </div>
                <div className="h-3 w-full rounded-full bg-slate-900 overflow-hidden border border-slate-800">
                  <div
                    className="h-full bg-rose-500 transition-all duration-200"
                    style={{ width: `${Math.round((rivalMp.hp / rivalMp.maxHp) * 100)}%` }}
                  />
                </div>
              </div>
            )}
          </div>
        </section>

        {/* Lower Tactical Puzzle Deck */}
        <section className="shrink-0 bg-[#0D121D] px-3 sm:px-6 py-3 flex flex-col items-center justify-center relative">
          {/* Combo Chain Banner */}
          {comboBanner >= 2 && (
            <div className="pointer-events-none absolute -top-5 left-1/2 -translate-x-1/2 z-30 font-display font-extrabold text-sm sm:text-base tracking-wider text-amber-300 bg-[#0B0F17] border border-amber-500/60 px-3.5 py-1 rounded-md shadow-lg">
              {comboBanner}x CASCADE · +{Math.round((comboBanner - 1) * 25)}% DMG
            </div>
          )}

          {/* Board + Side/Bottom Hero Status & Skills */}
          <div className="w-full max-w-5xl flex flex-col lg:flex-row items-center justify-center gap-4">
            {/* Hero Vitality & Skills */}
            <div className="w-full lg:w-64 flex flex-col gap-2.5 order-2 lg:order-1">
              {/* Hero Status Panel */}
              <div className="relative rounded-xl bg-[#131A29] border border-slate-800 p-3">
                {floatingTexts
                  .filter((f) => f.target === 'hero')
                  .map((f) => (
                    <div
                      key={f.id}
                      style={{ left: `calc(50% + ${f.xOffset}px)` }}
                      className={`pointer-events-none absolute -top-3 z-30 font-mono-num font-bold text-sm animate-float-dmg ${
                        f.tone === 'heal'
                          ? 'text-emerald-400'
                          : f.tone === 'shield'
                          ? 'text-sky-400'
                          : 'text-rose-400'
                      }`}
                    >
                      {f.text}
                    </div>
                  ))}

                <div className="flex items-center justify-between text-xs mb-1.5">
                  <span className="font-semibold text-white truncate">
                    {cls.name} · {cls.title.split(' ')[1]}
                  </span>
                  {poisonTurns > 0 && (
                    <span className="text-emerald-400 font-mono-num">VENOM {poisonTurns}T</span>
                  )}
                </div>

                <div className="flex items-center justify-between text-xs font-mono-num mb-1">
                  <span className="text-slate-200">
                    HP: {activeHp}/{activeMaxHp}
                  </span>
                  <span className="text-sky-400">
                    {activeShield > 0 ? `SHD +${activeShield}` : 'STABLE'}
                  </span>
                </div>
                <div className="h-2.5 w-full rounded-full bg-slate-900 overflow-hidden border border-slate-800">
                  <div
                    className="h-full bg-emerald-500 transition-all duration-200"
                    style={{ width: `${Math.round((activeHp / activeMaxHp) * 100)}%` }}
                  />
                </div>
              </div>

              {/* 3 Tactical Hero Skills */}
              <div className="grid grid-cols-3 lg:grid-cols-1 gap-2">
                {cls.skills.map((skill, idx) => {
                  const mana = skillMana[idx];
                  const ready = mana >= skill.cost && !resolving;
                  const pct = Math.min(100, Math.round((mana / skill.cost) * 100));
                  const elMeta = ELEMENT_META[skill.element];

                  return (
                    <button
                      key={skill.id}
                      disabled={!ready}
                      onClick={() => void activateSkill(idx)}
                      title={skill.description}
                      className={`relative overflow-hidden rounded-lg border p-2.5 text-left transition-all ${
                        ready
                          ? 'bg-[#172033] border-amber-400/80 hover:bg-[#1E2942] cursor-pointer shadow-md'
                          : 'bg-[#101624] border-slate-800 opacity-75 cursor-not-allowed'
                      }`}
                    >
                      <div
                        className="absolute bottom-0 left-0 h-0.5 transition-all duration-200"
                        style={{ width: `${pct}%`, backgroundColor: elMeta.color }}
                      />
                      <div className="flex items-center justify-between gap-1.5">
                        <div className="flex items-center gap-1.5 min-w-0">
                          <RuneIcon element={skill.element} size={18} className="shrink-0" />
                          <span className="text-xs font-semibold text-white truncate">
                            {skill.name}
                          </span>
                        </div>
                        <span className="text-[10px] font-mono-num text-slate-400 shrink-0">
                          [{skill.hotkey}] {mana}/{skill.cost}
                        </span>
                      </div>
                      <p className="hidden lg:block text-[11px] text-slate-400 mt-1 leading-snug">
                        {skill.description}
                      </p>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* 7x6 Chiseled Rune Puzzle Board */}
            <div className="relative order-1 lg:order-2">
              {floatingTexts
                .filter((f) => f.target === 'board')
                .map((f) => (
                  <div
                    key={f.id}
                    style={{ left: `calc(50% + ${f.xOffset}px)` }}
                    className="pointer-events-none absolute top-4 z-30 font-display font-bold text-base text-amber-300 drop-shadow-[0_2px_4px_rgba(0,0,0,0.9)] animate-float-dmg"
                  >
                    {f.text}
                  </div>
                ))}

              <div
                className="rounded-xl bg-[#131A29] border border-slate-700/80 p-2 sm:p-2.5 shadow-2xl touch-none"
                onPointerMove={handleTilePointerMove}
                onPointerUp={() => {
                  dragStartRef.current = null;
                }}
              >
                <div
                  className="grid gap-1 sm:gap-1.5"
                  style={{
                    gridTemplateColumns: `repeat(${BOARD_COLS}, minmax(44px, 56px))`,
                  }}
                >
                  {board.map((rowArr, r) =>
                    rowArr.map((tile, c) => {
                      const key = `${r},${c}`;
                      const isSelected = selectedCell?.row === r && selectedCell?.col === c;
                      const isMatched = matchedKeys.has(key);
                      const isHint =
                        hintPair &&
                        ((hintPair.from.row === r && hintPair.from.col === c) ||
                          (hintPair.to.row === r && hintPair.to.col === c));
                      const meta = ELEMENT_META[tile.element];

                      return (
                        <button
                          key={tile.id}
                          type="button"
                          onPointerDown={(e) => handleTilePointerDown(r, c, e)}
                          onClick={() => handleTileClick(r, c)}
                          aria-label={`${meta.label} rune at row ${r + 1} column ${c + 1}${
                            tile.locked > 0 ? ', locked' : ''
                          }`}
                          style={{
                            backgroundColor: meta.bg,
                            borderColor: isSelected
                              ? '#FBBF24'
                              : isHint
                              ? '#2DD4BF'
                              : meta.border,
                          }}
                          className={`relative aspect-square min-w-[44px] min-h-[44px] rounded-lg border flex items-center justify-center transition-transform duration-150 cursor-pointer ${
                            isSelected ? 'scale-105 ring-2 ring-amber-400 z-10' : 'hover:scale-[1.03]'
                          } ${isHint ? 'ring-2 ring-teal-400' : ''} ${
                            isMatched ? 'animate-rune-pop' : tile.isNew ? 'animate-rune-drop' : ''
                          }`}
                        >
                          <RuneIcon element={tile.element} special={tile.special} size={28} />

                          {tile.locked > 0 && (
                            <div className="absolute inset-0 rounded-lg bg-slate-950/65 border border-slate-500/80 flex items-center justify-center">
                              <Lock className="w-4 h-4 text-slate-200" />
                            </div>
                          )}
                        </button>
                      );
                    })
                  )}
                </div>
              </div>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
};
