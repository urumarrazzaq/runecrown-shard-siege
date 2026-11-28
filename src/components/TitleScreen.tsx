import React, { useEffect } from 'react';
import { Swords, Users, Volume2, VolumeX, Shield } from 'lucide-react';
import { TITLE_KEY_ART_URL } from '../data/campaign';
import type { HeroUpgradeState } from '../types/game';

interface TitleScreenProps {
  upgrades: HeroUpgradeState;
  muted: boolean;
  onToggleMute: () => void;
  onEnterCampaign: () => void;
  onEnterMultiplayer: () => void;
  onQuickBattle: () => void;
}

export const TitleScreen: React.FC<TitleScreenProps> = ({
  upgrades,
  muted,
  onToggleMute,
  onEnterCampaign,
  onEnterMultiplayer,
  onQuickBattle,
}) => {
  const totalStars = Object.values(upgrades.completedLevels).reduce((acc, s) => acc + s, 0);
  const clearedCount = Object.keys(upgrades.completedLevels).length;

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        onEnterCampaign();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onEnterCampaign]);

  return (
    <div className="relative h-screen w-full overflow-hidden bg-[#0B0F17] flex flex-col justify-between">
      {/* Key Art Backdrop with Measured Scrim */}
      <div className="absolute inset-0">
        <img
          src={TITLE_KEY_ART_URL}
          alt="Runecrown obsidian citadel"
          referrerPolicy="no-referrer"
          className="h-full w-full object-cover object-center opacity-80"
        />
        <div
          className="absolute inset-0"
          style={{
            background:
              'linear-gradient(95deg, rgba(11,15,23,0.95) 0%, rgba(11,15,23,0.78) 44%, rgba(11,15,23,0.35) 100%)',
          }}
        />
        <div className="absolute inset-0 bg-gradient-to-t from-[#0B0F17] via-transparent to-[#0B0F17]/50" />
      </div>

      {/* Minimal Top Bar */}
      <header className="relative z-10 flex items-center justify-between px-6 sm:px-10 pt-5">
        <div className="flex items-center gap-3 text-xs text-slate-300 font-mono-num">
          <span>Campaign {clearedCount}/6</span>
          <span aria-hidden="true" className="text-slate-600">·</span>
          <span>Stars {totalStars}/18</span>
          <span aria-hidden="true" className="text-slate-600">·</span>
          <span className="text-amber-400">{upgrades.shards} Shards</span>
        </div>
        <button
          onClick={onToggleMute}
          className="inline-flex items-center gap-2 px-3 py-2 text-xs font-medium text-slate-200 bg-slate-900/80 border border-slate-700/70 rounded-lg hover:bg-slate-800 transition-colors cursor-pointer"
          aria-label={muted ? 'Unmute audio' : 'Mute audio'}
        >
          {muted ? <VolumeX className="w-4 h-4 text-slate-400" /> : <Volume2 className="w-4 h-4 text-amber-400" />}
          <span className="whitespace-nowrap">{muted ? 'Sound Off' : 'Sound On'}</span>
        </button>
      </header>

      {/* Main Focal Lockup on Calm Left Negative Space */}
      <main className="relative z-10 px-6 sm:px-12 lg:px-16 max-w-2xl my-auto">
        <div className="mb-5">
          {/* Bespoke SVG Title Lockup */}
          <svg
            viewBox="0 0 460 118"
            className="w-full max-w-[440px] h-auto"
            role="img"
            aria-label="Runecrown: Shard Siege"
          >
            <defs>
              <linearGradient id="crownGold" x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stopColor="#FDE68A" />
                <stop offset="55%" stopColor="#F59E0B" />
                <stop offset="100%" stopColor="#B45309" />
              </linearGradient>
            </defs>
            {/* Crown Crest Emblem */}
            <path
              d="M28 46L14 18L30 28L42 10L54 28L70 18L56 46H28Z"
              fill="url(#crownGold)"
              stroke="#FEF3C7"
              strokeWidth="1.5"
              strokeLinejoin="round"
            />
            <rect x="26" y="50" width="32" height="5" rx="2" fill="url(#crownGold)" />
            <text
              x="86"
              y="52"
              fill="#F8FAFC"
              fontFamily="Cinzel, Georgia, serif"
              fontWeight="800"
              fontSize="44"
              letterSpacing="3"
            >
              RUNECROWN
            </text>
            <line x1="88" y1="66" x2="430" y2="66" stroke="url(#crownGold)" strokeOpacity="0.45" strokeWidth="1.5" />
            <text
              x="88"
              y="92"
              fill="#FBBF24"
              fontFamily="Plus Jakarta Sans, sans-serif"
              fontWeight="600"
              fontSize="16"
              letterSpacing="6"
            >
              SHARD SIEGE
            </text>
          </svg>
        </div>

        <p className="text-slate-300 text-base sm:text-lg leading-relaxed max-w-lg mb-8">
          Chain elemental rune cascades, shatter enemy shields, and unite or duel rivals in real-time multiplayer puzzle combat.
        </p>

        <div className="flex flex-wrap items-center gap-3.5">
          <button
            onClick={onEnterCampaign}
            className="inline-flex items-center gap-2.5 px-6 py-3.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-semibold text-sm tracking-wide transition-transform active:scale-[0.98] shadow-lg shadow-amber-500/20 cursor-pointer whitespace-nowrap"
          >
            <Swords className="w-4 h-4" />
            <span>Campaign Siege</span>
          </button>

          <button
            onClick={onEnterMultiplayer}
            className="inline-flex items-center gap-2.5 px-5 py-3.5 rounded-lg bg-slate-900/90 hover:bg-slate-800 text-slate-100 border border-slate-600/80 font-semibold text-sm tracking-wide transition-colors cursor-pointer whitespace-nowrap"
          >
            <Users className="w-4 h-4 text-teal-400" />
            <span>Multiplayer Arena</span>
          </button>

          <button
            onClick={onQuickBattle}
            className="inline-flex items-center gap-2 px-4 py-3.5 rounded-lg bg-transparent hover:bg-slate-800/60 text-slate-300 hover:text-white border border-slate-700/70 font-medium text-sm transition-colors cursor-pointer whitespace-nowrap"
          >
            <Shield className="w-4 h-4 text-amber-400" />
            <span>Quick Battle</span>
          </button>
        </div>
      </main>

      {/* Single Flat Control Hint Line */}
      <footer className="relative z-10 px-6 sm:px-12 pb-6 flex items-center justify-between text-xs text-slate-400">
        <span>Drag or Click Runes · 1–3 Hero Skills · Space Switch Target · Esc Pause</span>
      </footer>
    </div>
  );
};
