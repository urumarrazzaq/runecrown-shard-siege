import React, { useEffect, useState } from 'react';
import { ArrowLeft, Copy, Check, RefreshCw, Shield, Swords, Users, Wifi, WifiOff } from 'lucide-react';
import { HERO_CLASSES } from '../data/campaign';
import type { HeroClassId, RoomSnapshot } from '../types/game';

interface OpenRoomSummary {
  code: string;
  mode: 'coop' | 'versus';
  playerCount: number;
  hostName: string;
}

interface MultiplayerLobbyProps {
  connected: boolean;
  playerId: string | null;
  room: RoomSnapshot | null;
  errorMsg: string | null;
  defaultHero: HeroClassId;
  initialRoomCode?: string | null;
  onBack: () => void;
  onCreateRoom: (mode: 'coop' | 'versus', playerName: string, heroClass: HeroClassId) => void;
  onJoinRoom: (code: string, playerName: string, heroClass: HeroClassId) => void;
  onLeaveRoom: () => void;
  onToggleReady: () => void;
  onChangeHero: (heroClass: HeroClassId) => void;
}

export const MultiplayerLobby: React.FC<MultiplayerLobbyProps> = ({
  connected,
  playerId,
  room,
  errorMsg,
  defaultHero,
  initialRoomCode,
  onBack,
  onCreateRoom,
  onJoinRoom,
  onLeaveRoom,
  onToggleReady,
  onChangeHero,
}) => {
  const [playerName, setPlayerName] = useState('Challenger');
  const [heroClass, setHeroClass] = useState<HeroClassId>(defaultHero);
  const [joinCode, setJoinCode] = useState(initialRoomCode || '');
  const [mode, setMode] = useState<'coop' | 'versus'>('coop');
  const [openRooms, setOpenRooms] = useState<OpenRoomSummary[]>([]);
  const [loadingRooms, setLoadingRooms] = useState(false);
  const [copied, setCopied] = useState(false);

  const fetchRooms = async () => {
    setLoadingRooms(true);
    try {
      const res = await fetch('/api/rooms');
      if (res.ok) {
        const data = (await res.json()) as { rooms: OpenRoomSummary[] };
        setOpenRooms(data.rooms || []);
      }
    } catch {
      // Ignore transient network errors
    } finally {
      setLoadingRooms(false);
    }
  };

  useEffect(() => {
    void fetchRooms();
    const timer = window.setInterval(() => {
      void fetchRooms();
    }, 5000);
    return () => window.clearInterval(timer);
  }, []);

  const copyInviteLink = async () => {
    if (!room) return;
    const url = `${window.location.origin}/?room=${room.code}`;
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Fallback ignored
    }
  };

  return (
    <div className="min-h-screen w-full bg-[#0B0F17] text-slate-100 flex flex-col">
      {/* Top Bar */}
      <header className="border-b border-slate-800/80 px-6 py-4 flex items-center justify-between gap-4">
        <button
          onClick={() => {
            if (room) onLeaveRoom();
            onBack();
          }}
          className="inline-flex items-center gap-2 text-sm font-medium text-slate-300 hover:text-white transition-colors cursor-pointer whitespace-nowrap"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Title Menu</span>
        </button>

        <h1 className="font-display text-lg sm:text-xl font-bold tracking-wider text-slate-100 whitespace-nowrap">
          Multiplayer Arena
        </h1>

        <div className="inline-flex items-center gap-2 text-xs font-mono-num whitespace-nowrap">
          {connected ? (
            <>
              <Wifi className="w-3.5 h-3.5 text-emerald-400" />
              <span className="text-emerald-400">Server Connected</span>
            </>
          ) : (
            <>
              <WifiOff className="w-3.5 h-3.5 text-amber-400" />
              <span className="text-amber-400">Connecting...</span>
            </>
          )}
        </div>
      </header>

      <div className="max-w-5xl w-full mx-auto px-6 py-8 flex-1">
        {errorMsg && (
          <div className="mb-6 rounded-lg border border-rose-500/50 bg-rose-500/10 px-4 py-3 text-sm text-rose-200">
            {errorMsg}
          </div>
        )}

        {!room ? (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
            {/* Left: Create or Join Room */}
            <section className="lg:col-span-7 rounded-xl bg-[#131A29] border border-slate-800 p-6 space-y-6">
              <div>
                <h2 className="font-display text-lg font-bold text-white">Challenger Profile</h2>
                <p className="text-xs text-slate-400 mt-0.5">
                  Choose your name and hero class before creating or joining a match.
                </p>

                <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label htmlFor="mp-name" className="block text-xs font-medium text-slate-300 mb-1.5">
                      Challenger Name
                    </label>
                    <input
                      id="mp-name"
                      type="text"
                      maxLength={18}
                      value={playerName}
                      onChange={(e) => setPlayerName(e.target.value)}
                      placeholder="Enter name"
                      className="w-full px-3.5 py-2.5 rounded-lg bg-[#0B0F17] border border-slate-700 text-sm text-white focus:outline-none focus:border-amber-500"
                    />
                  </div>
                  <div>
                    <span className="block text-xs font-medium text-slate-300 mb-1.5">Hero Class</span>
                    <div className="grid grid-cols-3 gap-1.5">
                      {(Object.keys(HERO_CLASSES) as HeroClassId[]).map((id) => (
                        <button
                          key={id}
                          onClick={() => setHeroClass(id)}
                          className={`py-2.5 px-2 rounded-lg text-xs font-semibold border transition-colors cursor-pointer ${
                            heroClass === id
                              ? 'bg-amber-500/15 border-amber-500 text-amber-300'
                              : 'bg-[#0B0F17] border-slate-800 text-slate-400 hover:text-slate-200'
                          }`}
                        >
                          {HERO_CLASSES[id].title.split(' ')[1]}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              </div>

              <div className="border-t border-slate-800 pt-5">
                <h3 className="text-sm font-semibold text-slate-200 mb-3">Host a New Match</h3>
                <div className="grid grid-cols-2 gap-3 mb-4">
                  <button
                    onClick={() => setMode('coop')}
                    className={`p-3.5 rounded-xl border text-left transition-colors cursor-pointer ${
                      mode === 'coop'
                        ? 'bg-teal-500/10 border-teal-400/70 text-white'
                        : 'bg-[#0B0F17] border-slate-800 text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    <div className="flex items-center gap-2 text-sm font-semibold">
                      <Users className="w-4 h-4 text-teal-400" />
                      <span>Co-op Boss Raid</span>
                    </div>
                    <p className="text-xs text-slate-400 mt-1">
                      2 players unite against Malakor with shared Resonance bursts.
                    </p>
                  </button>

                  <button
                    onClick={() => setMode('versus')}
                    className={`p-3.5 rounded-xl border text-left transition-colors cursor-pointer ${
                      mode === 'versus'
                        ? 'bg-amber-500/10 border-amber-400/70 text-white'
                        : 'bg-[#0B0F17] border-slate-800 text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    <div className="flex items-center gap-2 text-sm font-semibold">
                      <Swords className="w-4 h-4 text-amber-400" />
                      <span>Versus Puzzle Duel</span>
                    </div>
                    <p className="text-xs text-slate-400 mt-1">
                      Head-to-head seeded boards. Chain 3x+ combos to curse your rival.
                    </p>
                  </button>
                </div>

                <button
                  disabled={!connected}
                  onClick={() => onCreateRoom(mode, playerName, heroClass)}
                  className="w-full py-3 px-5 rounded-lg bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-slate-950 font-semibold text-sm transition-colors cursor-pointer"
                >
                  Create {mode === 'coop' ? 'Co-op Raid' : 'Versus Duel'} Room
                </button>
              </div>

              <div className="border-t border-slate-800 pt-5">
                <h3 className="text-sm font-semibold text-slate-200 mb-3">Join by Room Code</h3>
                <div className="flex gap-2.5">
                  <input
                    type="text"
                    maxLength={6}
                    value={joinCode}
                    onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
                    placeholder="CODE (e.g. K7M2)"
                    className="flex-1 px-3.5 py-2.5 rounded-lg bg-[#0B0F17] border border-slate-700 text-sm font-mono-num uppercase tracking-widest text-white focus:outline-none focus:border-amber-500"
                  />
                  <button
                    disabled={!connected || joinCode.trim().length < 4}
                    onClick={() => onJoinRoom(joinCode.trim(), playerName, heroClass)}
                    className="px-5 py-2.5 rounded-lg bg-slate-800 hover:bg-slate-700 disabled:opacity-45 text-white font-semibold text-sm transition-colors cursor-pointer whitespace-nowrap"
                  >
                    Join Room
                  </button>
                </div>
              </div>
            </section>

            {/* Right: Live Open Rooms Browser */}
            <aside className="lg:col-span-5 rounded-xl bg-[#131A29] border border-slate-800 p-6 flex flex-col">
              <div className="flex items-center justify-between mb-4">
                <div>
                  <h2 className="font-display text-lg font-bold text-white">Open Rooms</h2>
                  <p className="text-xs text-slate-400 mt-0.5">
                    Click any waiting room to join immediately.
                  </p>
                </div>
                <button
                  onClick={() => void fetchRooms()}
                  className="p-2 rounded-lg bg-slate-900 border border-slate-800 text-slate-300 hover:text-white cursor-pointer"
                  aria-label="Refresh open rooms"
                >
                  <RefreshCw className={`w-4 h-4 ${loadingRooms ? 'animate-spin' : ''}`} />
                </button>
              </div>

              {openRooms.length === 0 ? (
                <div className="flex-1 flex flex-col items-center justify-center text-center py-10 px-4 border border-dashed border-slate-800 rounded-lg">
                  <Shield className="w-8 h-8 text-slate-600 mb-2" />
                  <div className="text-sm font-medium text-slate-300">No open rooms right now</div>
                  <p className="text-xs text-slate-500 mt-1 max-w-xs">
                    Create a room and share the Room Code or invite link in a second browser tab or with a friend.
                  </p>
                </div>
              ) : (
                <div className="space-y-2.5">
                  {openRooms.map((item) => (
                    <div
                      key={item.code}
                      className="flex items-center justify-between gap-3 p-3.5 rounded-lg bg-[#0B0F17] border border-slate-800"
                    >
                      <div>
                        <div className="flex items-center gap-2 text-xs text-slate-400">
                          <span className="font-mono-num text-amber-400 font-bold">{item.code}</span>
                          <span aria-hidden="true">·</span>
                          <span>{item.mode === 'coop' ? 'Co-op Raid' : 'Versus Duel'}</span>
                        </div>
                        <div className="text-sm font-medium text-white mt-0.5">
                          Host: {item.hostName}
                        </div>
                      </div>
                      <button
                        disabled={!connected}
                        onClick={() => onJoinRoom(item.code, playerName, heroClass)}
                        className="px-3.5 py-2 rounded-md bg-amber-500 hover:bg-amber-400 text-slate-950 font-semibold text-xs cursor-pointer whitespace-nowrap"
                      >
                        Join (1/2)
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </aside>
          </div>
        ) : (
          /* Active Waiting Room */
          <div className="max-w-2xl mx-auto rounded-xl bg-[#131A29] border border-slate-800 p-6 sm:p-8">
            <div className="flex flex-wrap items-center justify-between gap-4 pb-5 border-b border-slate-800">
              <div>
                <div className="text-xs text-slate-400">
                  {room.mode === 'coop' ? 'Co-op Boss Raid' : 'Versus Puzzle Duel'} · Waiting Room
                </div>
                <div className="flex items-center gap-3 mt-1">
                  <span className="font-display text-2xl font-bold text-white">Room</span>
                  <span className="font-mono-num text-2xl font-bold tracking-widest text-amber-400">
                    {room.code}
                  </span>
                </div>
              </div>

              <div className="flex items-center gap-2.5">
                <button
                  onClick={() => void copyInviteLink()}
                  className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg bg-slate-900 border border-slate-700 hover:border-slate-500 text-xs font-medium text-slate-200 cursor-pointer whitespace-nowrap"
                >
                  {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{copied ? 'Link Copied' : 'Copy Invite Link'}</span>
                </button>
                <button
                  onClick={onLeaveRoom}
                  className="px-3.5 py-2 rounded-lg bg-transparent border border-slate-700 hover:bg-slate-800 text-xs font-medium text-slate-300 cursor-pointer whitespace-nowrap"
                >
                  Leave
                </button>
              </div>
            </div>

            {room.lastEventText && (
              <div className="my-4 text-xs text-slate-300 bg-[#0B0F17] border border-slate-800 rounded-lg px-3.5 py-2.5">
                {room.lastEventText}
              </div>
            )}

            {/* Player Slots */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 my-5">
              {[0, 1].map((slotIdx) => {
                const p = room.players[slotIdx];
                const isSelf = p?.id === playerId;
                return (
                  <div
                    key={slotIdx}
                    className={`rounded-xl border p-4 ${
                      p
                        ? 'bg-[#0B0F17] border-slate-700/80'
                        : 'bg-[#0B0F17]/50 border-dashed border-slate-800'
                    }`}
                  >
                    {p ? (
                      <>
                        <div className="flex items-center justify-between gap-2">
                          <div className="font-semibold text-white truncate">
                            {p.name} {isSelf && <span className="text-xs text-amber-400">(You)</span>}
                          </div>
                          <span
                            className={`text-xs font-mono-num font-semibold ${
                              p.ready ? 'text-emerald-400' : 'text-slate-400'
                            }`}
                          >
                            {p.ready ? 'READY' : 'PREPARING'}
                          </span>
                        </div>
                        <div className="text-xs text-slate-400 mt-1">
                          {HERO_CLASSES[p.heroClass].title} · HP {p.maxHp}
                        </div>

                        {isSelf && (
                          <div className="mt-3 pt-3 border-t border-slate-800 flex gap-1.5">
                            {(Object.keys(HERO_CLASSES) as HeroClassId[]).map((id) => (
                              <button
                                key={id}
                                onClick={() => onChangeHero(id)}
                                className={`flex-1 py-1.5 rounded text-[11px] font-semibold border cursor-pointer ${
                                  p.heroClass === id
                                    ? 'bg-amber-500/20 border-amber-500 text-amber-300'
                                    : 'bg-slate-900 border-slate-800 text-slate-400'
                                }`}
                              >
                                {HERO_CLASSES[id].title.split(' ')[1]}
                              </button>
                            ))}
                          </div>
                        )}
                      </>
                    ) : (
                      <div className="h-24 flex flex-col items-center justify-center text-center">
                        <span className="text-sm text-slate-400">Waiting for Player 2...</span>
                        <span className="text-xs text-slate-500 mt-1">
                          Share code <strong className="text-amber-400 font-mono-num">{room.code}</strong> or open invite link
                        </span>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            <div className="flex items-center justify-between gap-4 pt-2">
              <div className="text-xs text-slate-400">
                {room.players.length < 2
                  ? 'Match starts automatically once 2 players join and ready up.'
                  : 'Both challengers connected. Toggle Ready to begin battle!'}
              </div>
              <button
                onClick={onToggleReady}
                className={`px-6 py-3 rounded-lg font-semibold text-sm transition-colors cursor-pointer whitespace-nowrap ${
                  room.players.find((p) => p.id === playerId)?.ready
                    ? 'bg-emerald-600 hover:bg-emerald-500 text-white'
                    : 'bg-amber-500 hover:bg-amber-400 text-slate-950'
                }`}
              >
                {room.players.find((p) => p.id === playerId)?.ready ? 'Ready (Click to Cancel)' : 'Ready Up'}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
