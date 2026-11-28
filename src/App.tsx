import { useCallback, useEffect, useRef, useState } from 'react';
import { CAMPAIGN_LEVELS, DEFAULT_UPGRADES } from './data/campaign';
import type {
  BattleMode,
  GameState,
  HeroClassId,
  HeroUpgradeState,
  RoomSnapshot,
  RuneElement,
} from './types/game';
import { TitleScreen } from './components/TitleScreen';
import { CampaignMap } from './components/CampaignMap';
import { MultiplayerLobby } from './components/MultiplayerLobby';
import { BattleArena } from './components/BattleArena';
import { GameModals } from './components/GameModals';
import { soundEngine } from './utils/sound';

const STORAGE_KEY = 'runecrown_upgrades_v1';

function loadUpgrades(): HeroUpgradeState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_UPGRADES;
    const parsed = JSON.parse(raw) as Partial<HeroUpgradeState>;
    return {
      ...DEFAULT_UPGRADES,
      ...parsed,
      completedLevels: parsed.completedLevels || {},
    };
  } catch {
    return DEFAULT_UPGRADES;
  }
}

export default function App() {
  const [upgrades, setUpgrades] = useState<HeroUpgradeState>(loadUpgrades);
  const [gameState, setGameState] = useState<GameState>('TITLE_MENU');
  const [battleMode, setBattleMode] = useState<BattleMode>('campaign');
  const [activeLevelId, setActiveLevelId] = useState<number>(1);
  const [battleKey, setBattleKey] = useState<number>(1);
  const [muted, setMuted] = useState<boolean>(false);

  // End-of-battle stats
  const [battleStats, setBattleStats] = useState({
    starsEarned: 0,
    shardsEarned: 0,
    totalDamage: 0,
    maxCombo: 1,
    turnsTaken: 0,
  });

  // WebSocket Multiplayer State
  const wsRef = useRef<WebSocket | null>(null);
  const [wsConnected, setWsConnected] = useState(false);
  const [playerId, setPlayerId] = useState<string | null>(null);
  const [room, setRoom] = useState<RoomSnapshot | null>(null);
  const [mpError, setMpError] = useState<string | null>(null);
  const [initialRoomCode, setInitialRoomCode] = useState<string | null>(null);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(upgrades));
    } catch {
      // Ignore storage quota errors
    }
  }, [upgrades]);

  // Check ?room=CODE invite parameter on launch
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const code = params.get('room');
    if (code && code.trim().length >= 4) {
      setInitialRoomCode(code.trim().toUpperCase());
      setGameState('MULTIPLAYER_LOBBY');
    }
  }, []);

  // Connect WebSocket when entering Multiplayer Lobby or Battle
  useEffect(() => {
    const needsSocket =
      gameState === 'MULTIPLAYER_LOBBY' ||
      (battleMode !== 'campaign' &&
        (gameState === 'PLAYING' || gameState === 'PAUSED' || gameState === 'VICTORY' || gameState === 'GAME_OVER'));

    if (!needsSocket) return;
    if (wsRef.current && wsRef.current.readyState <= WebSocket.OPEN) return;

    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const socket = new WebSocket(`${protocol}//${window.location.host}/ws`);
    wsRef.current = socket;

    socket.onopen = () => {
      setWsConnected(true);
      setMpError(null);
    };

    socket.onclose = () => {
      setWsConnected(false);
      wsRef.current = null;
    };

    socket.onmessage = (event) => {
      try {
        const msg = JSON.parse(event.data as string) as {
          type: string;
          playerId?: string;
          room?: RoomSnapshot;
          message?: string;
        };

        if (msg.type === 'error' && msg.message) {
          setMpError(msg.message);
        } else if (msg.type === 'room:joined' && msg.room) {
          setMpError(null);
          if (msg.playerId) setPlayerId(msg.playerId);
          setRoom(msg.room);
        } else if (msg.type === 'room:left') {
          setRoom(null);
        } else if (msg.type === 'room:state' && msg.room) {
          setRoom(msg.room);
          if (msg.room.status === 'active') {
            setBattleMode(msg.room.mode);
            setGameState((curr) =>
              curr === 'MULTIPLAYER_LOBBY' || curr === 'VICTORY' || curr === 'GAME_OVER'
                ? 'PLAYING'
                : curr
            );
          }
        }
      } catch {
        // Ignore malformed packets
      }
    };

    return () => {
      if (!needsSocket) {
        socket.close();
      }
    };
  }, [gameState, battleMode]);

  const sendWs = useCallback((payload: Record<string, unknown>) => {
    const ws = wsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(payload));
    }
  }, []);

  const toggleMute = () => {
    const next = !muted;
    setMuted(next);
    soundEngine.setMuted(next);
  };

  const handleSelectLevel = (levelId: number) => {
    setBattleMode('campaign');
    setActiveLevelId(levelId);
    setBattleKey((k) => k + 1);
    setGameState('PLAYING');
  };

  const handleQuickBattle = () => {
    const cleared = Object.keys(upgrades.completedLevels).map(Number);
    const highest = cleared.length > 0 ? Math.min(CAMPAIGN_LEVELS.length, Math.max(...cleared) + 1) : 1;
    handleSelectLevel(highest);
  };

  const handleUpgrade = (stat: 'attackLv' | 'hpLv' | 'masteryLv') => {
    setUpgrades((prev) => {
      const lv = prev[stat];
      const cost =
        stat === 'masteryLv' ? 35 + (lv - 1) * 30 : 30 + (lv - 1) * 25;
      if (prev.shards < cost) return prev;
      soundEngine.playShieldGain();
      return {
        ...prev,
        [stat]: lv + 1,
        shards: prev.shards - cost,
      };
    });
  };

  const handleBattleEnd = (result: {
    victory: boolean;
    totalDamage: number;
    maxCombo: number;
    turnsTaken: number;
    hpRatio: number;
  }) => {
    let stars = 0;
    let shards = 0;

    if (result.victory) {
      if (battleMode === 'campaign') {
        const level = CAMPAIGN_LEVELS.find((l) => l.id === activeLevelId) || CAMPAIGN_LEVELS[0];
        stars = result.hpRatio >= 0.7 ? 3 : result.hpRatio >= 0.35 ? 2 : 1;
        const firstClearBonus = upgrades.completedLevels[level.id] ? 0.55 : 1;
        shards = Math.round(level.shardReward * firstClearBonus);

        setUpgrades((prev) => ({
          ...prev,
          shards: prev.shards + shards,
          completedLevels: {
            ...prev.completedLevels,
            [level.id]: Math.max(prev.completedLevels[level.id] || 0, stars),
          },
        }));
      } else {
        shards = 65;
        setUpgrades((prev) => ({ ...prev, shards: prev.shards + shards }));
      }
    }

    setBattleStats({
      starsEarned: stars,
      shardsEarned: shards,
      totalDamage: result.totalDamage,
      maxCombo: result.maxCombo,
      turnsTaken: result.turnsTaken,
    });

    setGameState(result.victory ? 'VICTORY' : 'GAME_OVER');
  };

  const handleMultiplayerTurn = (payload: {
    damage: number;
    element: RuneElement;
    combo: number;
    bigMatchCount: number;
    shieldGain: number;
    healAmount: number;
  }) => {
    sendWs({ type: 'game:turn', ...payload });
  };

  const handleRetry = () => {
    if (battleMode !== 'campaign') {
      sendWs({ type: 'room:rematch' });
      return;
    }
    setBattleKey((k) => k + 1);
    setGameState('PLAYING');
  };

  const handleExitBattle = () => {
    if (battleMode !== 'campaign') {
      sendWs({ type: 'room:leave' });
      setRoom(null);
      setGameState('MULTIPLAYER_LOBBY');
      return;
    }
    setGameState('CAMPAIGN_MAP');
  };

  const activeLevel = CAMPAIGN_LEVELS.find((l) => l.id === activeLevelId) || CAMPAIGN_LEVELS[0];

  return (
    <>
      {gameState === 'TITLE_MENU' && (
        <TitleScreen
          upgrades={upgrades}
          muted={muted}
          onToggleMute={toggleMute}
          onEnterCampaign={() => setGameState('CAMPAIGN_MAP')}
          onEnterMultiplayer={() => setGameState('MULTIPLAYER_LOBBY')}
          onQuickBattle={handleQuickBattle}
        />
      )}

      {gameState === 'CAMPAIGN_MAP' && (
        <CampaignMap
          upgrades={upgrades}
          onBack={() => setGameState('TITLE_MENU')}
          onSelectLevel={handleSelectLevel}
          onUpgrade={handleUpgrade}
          onSelectClass={(heroClass: HeroClassId) =>
            setUpgrades((prev) => ({ ...prev, selectedClass: heroClass }))
          }
        />
      )}

      {gameState === 'MULTIPLAYER_LOBBY' && (
        <MultiplayerLobby
          connected={wsConnected}
          playerId={playerId}
          room={room}
          errorMsg={mpError}
          defaultHero={upgrades.selectedClass}
          initialRoomCode={initialRoomCode}
          onBack={() => setGameState('TITLE_MENU')}
          onCreateRoom={(mode, playerName, heroClass) =>
            sendWs({ type: 'room:create', mode, playerName, heroClass })
          }
          onJoinRoom={(code, playerName, heroClass) =>
            sendWs({ type: 'room:join', code, playerName, heroClass })
          }
          onLeaveRoom={() => sendWs({ type: 'room:leave' })}
          onToggleReady={() => sendWs({ type: 'room:ready' })}
          onChangeHero={(heroClass) => sendWs({ type: 'room:hero', heroClass })}
        />
      )}

      {(gameState === 'PLAYING' ||
        gameState === 'PAUSED' ||
        gameState === 'VICTORY' ||
        gameState === 'GAME_OVER') && (
        <>
          <BattleArena
            key={`${battleMode}_${activeLevelId}_${battleKey}`}
            mode={battleMode}
            levelId={activeLevelId}
            upgrades={upgrades}
            gameState={gameState}
            muted={muted}
            room={room}
            playerId={playerId}
            onToggleMute={toggleMute}
            onPause={() => setGameState((s) => (s === 'PAUSED' ? 'PLAYING' : 'PAUSED'))}
            onBattleEnd={handleBattleEnd}
            onMultiplayerTurn={handleMultiplayerTurn}
            onConsumeCurses={() => sendWs({ type: 'game:curses_consumed' })}
          />

          <GameModals
            gameState={gameState}
            isMultiplayer={battleMode !== 'campaign'}
            levelName={
              battleMode === 'campaign'
                ? `Stage ${activeLevel.id}: ${activeLevel.name}`
                : battleMode === 'coop'
                ? 'Co-op Boss Raid'
                : 'Versus Puzzle Duel'
            }
            starsEarned={battleStats.starsEarned}
            shardsEarned={battleStats.shardsEarned}
            totalDamage={battleStats.totalDamage}
            maxCombo={battleStats.maxCombo}
            turnsTaken={battleStats.turnsTaken}
            hasNextLevel={activeLevelId < CAMPAIGN_LEVELS.length}
            onResume={() => setGameState('PLAYING')}
            onRetry={handleRetry}
            onNextLevel={() => handleSelectLevel(activeLevelId + 1)}
            onExitToMenu={handleExitBattle}
          />
        </>
      )}
    </>
  );
}
