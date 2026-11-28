import React from 'react';
import { Star, RotateCcw, ArrowRight, Home, Play } from 'lucide-react';
import type { GameState } from '../types/game';

interface GameModalsProps {
  gameState: GameState;
  isMultiplayer: boolean;
  levelName: string;
  starsEarned: number;
  shardsEarned: number;
  totalDamage: number;
  maxCombo: number;
  turnsTaken: number;
  hasNextLevel: boolean;
  onResume: () => void;
  onRetry: () => void;
  onNextLevel: () => void;
  onExitToMenu: () => void;
}

export const GameModals: React.FC<GameModalsProps> = ({
  gameState,
  isMultiplayer,
  levelName,
  starsEarned,
  shardsEarned,
  totalDamage,
  maxCombo,
  turnsTaken,
  hasNextLevel,
  onResume,
  onRetry,
  onNextLevel,
  onExitToMenu,
}) => {
  if (gameState !== 'PAUSED' && gameState !== 'VICTORY' && gameState !== 'GAME_OVER') {
    return null;
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#06090F]/85 p-4">
      <div className="w-full max-w-md rounded-2xl bg-[#131A29] border border-slate-700/80 p-6 shadow-2xl">
        {gameState === 'PAUSED' && (
          <>
            <div className="text-xs text-slate-400 mb-1">{levelName}</div>
            <h2 className="font-display text-2xl font-bold text-white mb-6">Battle Paused</h2>
            <div className="flex flex-col gap-3">
              <button
                onClick={onResume}
                className="w-full inline-flex items-center justify-center gap-2 px-5 py-3 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-semibold text-sm cursor-pointer whitespace-nowrap"
              >
                <Play className="w-4 h-4" />
                <span>Resume Battle</span>
              </button>
              {!isMultiplayer && (
                <button
                  onClick={onRetry}
                  className="w-full inline-flex items-center justify-center gap-2 px-5 py-3 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-100 font-medium text-sm cursor-pointer whitespace-nowrap"
                >
                  <RotateCcw className="w-4 h-4" />
                  <span>Restart Stage</span>
                </button>
              )}
              <button
                onClick={onExitToMenu}
                className="w-full inline-flex items-center justify-center gap-2 px-5 py-3 rounded-lg bg-transparent hover:bg-slate-800/70 text-slate-300 border border-slate-700 font-medium text-sm cursor-pointer whitespace-nowrap"
              >
                <Home className="w-4 h-4" />
                <span>Leave Battle</span>
              </button>
            </div>
          </>
        )}

        {(gameState === 'VICTORY' || gameState === 'GAME_OVER') && (
          <>
            <div className="text-xs text-slate-400 mb-1">{levelName}</div>
            <h2
              className={`font-display text-2xl sm:text-3xl font-bold mb-2 ${
                gameState === 'VICTORY' ? 'text-amber-400' : 'text-rose-400'
              }`}
            >
              {gameState === 'VICTORY' ? 'Victory Achieved' : 'Defeated in Battle'}
            </h2>

            {gameState === 'VICTORY' && !isMultiplayer && (
              <div className="flex items-center gap-2 my-3">
                {[1, 2, 3].map((s) => (
                  <Star
                    key={s}
                    className={`w-6 h-6 ${
                      s <= starsEarned ? 'text-amber-400 fill-amber-400' : 'text-slate-700'
                    }`}
                  />
                ))}
                <span className="ml-2 text-sm font-mono-num text-amber-300 font-semibold">
                  +{shardsEarned} Shards Earned
                </span>
              </div>
            )}

            <div className="grid grid-cols-3 gap-3 my-5 py-3 border-y border-slate-800 text-center">
              <div>
                <div className="text-xs text-slate-400">Damage</div>
                <div className="text-lg font-mono-num font-bold text-white">{totalDamage}</div>
              </div>
              <div>
                <div className="text-xs text-slate-400">Max Combo</div>
                <div className="text-lg font-mono-num font-bold text-amber-400">{maxCombo}x</div>
              </div>
              <div>
                <div className="text-xs text-slate-400">Turns</div>
                <div className="text-lg font-mono-num font-bold text-slate-200">{turnsTaken}</div>
              </div>
            </div>

            <div className="flex flex-col gap-2.5">
              {gameState === 'VICTORY' && hasNextLevel && !isMultiplayer && (
                <button
                  onClick={onNextLevel}
                  className="w-full inline-flex items-center justify-center gap-2 px-5 py-3 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-semibold text-sm cursor-pointer whitespace-nowrap"
                >
                  <span>Next Stage</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              )}

              <button
                onClick={onRetry}
                className={`w-full inline-flex items-center justify-center gap-2 px-5 py-3 rounded-lg font-semibold text-sm cursor-pointer whitespace-nowrap ${
                  gameState === 'GAME_OVER' || !hasNextLevel || isMultiplayer
                    ? 'bg-amber-500 hover:bg-amber-400 text-slate-950'
                    : 'bg-slate-800 hover:bg-slate-700 text-slate-100'
                }`}
              >
                <RotateCcw className="w-4 h-4" />
                <span>{isMultiplayer ? 'Rematch' : 'Play Again'}</span>
              </button>

              <button
                onClick={onExitToMenu}
                className="w-full inline-flex items-center justify-center gap-2 px-5 py-3 rounded-lg bg-transparent hover:bg-slate-800/70 text-slate-300 border border-slate-700 font-medium text-sm cursor-pointer whitespace-nowrap"
              >
                <Home className="w-4 h-4" />
                <span>{isMultiplayer ? 'Return to Lobby' : 'Campaign Map'}</span>
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
};
