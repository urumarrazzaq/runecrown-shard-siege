import React from 'react';
import { ArrowLeft, Star, Swords, Shield, Sparkles, Lock, Play } from 'lucide-react';
import { CAMPAIGN_LEVELS, ELEMENT_META, HERO_CLASSES, getHeroStats } from '../data/campaign';
import type { HeroClassId, HeroUpgradeState } from '../types/game';
import { RuneIcon } from './RuneIcon';

interface CampaignMapProps {
  upgrades: HeroUpgradeState;
  onBack: () => void;
  onSelectLevel: (levelId: number) => void;
  onUpgrade: (stat: 'attackLv' | 'hpLv' | 'masteryLv') => void;
  onSelectClass: (heroClass: HeroClassId) => void;
}

export const CampaignMap: React.FC<CampaignMapProps> = ({
  upgrades,
  onBack,
  onSelectLevel,
  onUpgrade,
  onSelectClass,
}) => {
  const { cls, maxHp, attack, masteryBonus } = getHeroStats(upgrades);
  const atkCost = 30 + (upgrades.attackLv - 1) * 25;
  const hpCost = 30 + (upgrades.hpLv - 1) * 25;
  const mastCost = 35 + (upgrades.masteryLv - 1) * 30;

  return (
    <div className="min-h-screen w-full bg-[#0B0F17] text-slate-100 flex flex-col">
      {/* Top Bar */}
      <header className="border-b border-slate-800/80 px-6 py-4 flex items-center justify-between gap-4">
        <button
          onClick={onBack}
          className="inline-flex items-center gap-2 text-sm font-medium text-slate-300 hover:text-white transition-colors cursor-pointer whitespace-nowrap"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Title Menu</span>
        </button>

        <h1 className="font-display text-lg sm:text-xl font-bold tracking-wider text-slate-100 whitespace-nowrap">
          Campaign Siege
        </h1>

        <div className="text-sm font-mono-num text-amber-400 font-semibold whitespace-nowrap">
          {upgrades.shards} Shards
        </div>
      </header>

      <div className="max-w-6xl w-full mx-auto px-6 py-8 grid grid-cols-1 lg:grid-cols-12 gap-8 flex-1">
        {/* Left: 6 Escalating Combat Stages */}
        <section className="lg:col-span-7 flex flex-col gap-3">
          <div className="flex items-baseline justify-between mb-1">
            <h2 className="text-sm font-semibold text-slate-300 tracking-wide">
              Combat Stages
            </h2>
            <span className="text-xs text-slate-400 font-mono-num">
              {Object.keys(upgrades.completedLevels).length} / {CAMPAIGN_LEVELS.length} Cleared
            </span>
          </div>

          <div className="space-y-3">
            {CAMPAIGN_LEVELS.map((level) => {
              const stars = upgrades.completedLevels[level.id] || 0;
              const unlocked = level.id === 1 || (upgrades.completedLevels[level.id - 1] || 0) > 0;
              const boss = level.waves[level.waves.length - 1][0];
              const weakMeta = ELEMENT_META[boss.weakness];

              return (
                <div
                  key={level.id}
                  className={`rounded-xl border p-4 transition-colors ${
                    unlocked
                      ? 'bg-[#131A29] border-slate-800 hover:border-amber-500/40'
                      : 'bg-[#0F1420] border-slate-800/50 opacity-65'
                  }`}
                >
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 text-xs text-slate-400 mb-1">
                        <span className="font-mono-num text-amber-400">Stage 0{level.id}</span>
                        <span aria-hidden="true">·</span>
                        <span>{level.realm}</span>
                        <span aria-hidden="true">·</span>
                        <span>{level.waves.length} Waves</span>
                        <span aria-hidden="true">·</span>
                        <span className="text-amber-300 font-mono-num">+{level.shardReward} Shards</span>
                      </div>
                      <h3 className="font-display text-base sm:text-lg font-bold text-white truncate">
                        {level.name}
                      </h3>
                      <p className="text-xs sm:text-sm text-slate-400 mt-0.5">
                        {level.subtitle}
                      </p>

                      <div className="flex items-center gap-3 mt-2.5 text-xs text-slate-300">
                        <span className="inline-flex items-center gap-1.5">
                          <RuneIcon element={boss.weakness} size={16} />
                          <span>Boss Weak to {weakMeta.label}</span>
                        </span>
                        <span aria-hidden="true" className="text-slate-600">·</span>
                        <span className="inline-flex items-center gap-1">
                          {[1, 2, 3].map((s) => (
                            <Star
                              key={s}
                              className={`w-3.5 h-3.5 ${
                                s <= stars ? 'text-amber-400 fill-amber-400' : 'text-slate-700'
                              }`}
                            />
                          ))}
                        </span>
                      </div>
                    </div>

                    <button
                      disabled={!unlocked}
                      onClick={() => onSelectLevel(level.id)}
                      className={`inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg text-sm font-semibold transition-colors shrink-0 whitespace-nowrap ${
                        unlocked
                          ? 'bg-amber-500 hover:bg-amber-400 text-slate-950 cursor-pointer'
                          : 'bg-slate-800 text-slate-500 cursor-not-allowed'
                      }`}
                    >
                      {unlocked ? <Play className="w-4 h-4" /> : <Lock className="w-4 h-4" />}
                      <span>{unlocked ? (stars > 0 ? 'Replay' : 'Battle') : 'Locked'}</span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        {/* Right: Hero Class & Shard Forge */}
        <aside className="lg:col-span-5 flex flex-col gap-5">
          {/* Class Selection */}
          <div className="rounded-xl bg-[#131A29] border border-slate-800 p-5">
            <h2 className="text-sm font-semibold text-slate-200 mb-3">Select Hero Class</h2>
            <div className="grid grid-cols-3 gap-2 mb-4">
              {(Object.keys(HERO_CLASSES) as HeroClassId[]).map((id) => {
                const item = HERO_CLASSES[id];
                const active = upgrades.selectedClass === id;
                return (
                  <button
                    key={id}
                    onClick={() => onSelectClass(id)}
                    className={`px-3 py-2.5 rounded-lg border text-left transition-colors cursor-pointer ${
                      active
                        ? 'bg-amber-500/15 border-amber-500/70 text-white'
                        : 'bg-slate-900/70 border-slate-800 text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    <div className="text-xs font-semibold truncate">{item.title.split(' ')[1]}</div>
                    <div className="text-[11px] text-slate-400 mt-0.5 font-mono-num">
                      {item.baseHp} HP
                    </div>
                  </button>
                );
              })}
            </div>

            <div className="flex items-center gap-4 pb-4 border-b border-slate-800">
              <img
                src={cls.portrait}
                alt={cls.name}
                referrerPolicy="no-referrer"
                className="w-16 h-16 rounded-lg object-cover border border-slate-700 shrink-0"
              />
              <div>
                <div className="font-display font-bold text-base text-white">{cls.name}</div>
                <div className="text-xs text-amber-400">{cls.title}</div>
                <div className="text-xs text-slate-400 mt-1 font-mono-num">
                  HP {maxHp} · ATK {attack} · Mastery {Math.round(masteryBonus * 100)}%
                </div>
              </div>
            </div>

            <div className="mt-4 space-y-2">
              {cls.skills.map((skill) => (
                <div key={skill.id} className="flex items-start gap-2.5 text-xs">
                  <RuneIcon element={skill.element} size={18} className="mt-0.5 shrink-0" />
                  <div>
                    <span className="font-semibold text-slate-200">{skill.name}</span>
                    <span className="text-slate-500 ml-1.5 font-mono-num">({skill.cost} Mana)</span>
                    <p className="text-slate-400 mt-0.5">{skill.description}</p>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Hero Shard Upgrades */}
          <div className="rounded-xl bg-[#131A29] border border-slate-800 p-5">
            <div className="flex items-center justify-between mb-3">
              <h2 className="text-sm font-semibold text-slate-200">Shard Forge Upgrades</h2>
              <span className="text-xs text-amber-400 font-mono-num">{upgrades.shards} Shards</span>
            </div>

            <div className="space-y-3">
              <div className="flex items-center justify-between gap-3 py-2 border-b border-slate-800/80">
                <div className="flex items-center gap-2.5">
                  <Swords className="w-4 h-4 text-rose-400 shrink-0" />
                  <div>
                    <div className="text-sm font-medium text-slate-100">
                      Blade Power <span className="text-xs text-slate-400 font-mono-num">Lv {upgrades.attackLv}</span>
                    </div>
                    <div className="text-xs text-slate-400">+6 Base Attack per level</div>
                  </div>
                </div>
                <button
                  disabled={upgrades.shards < atkCost}
                  onClick={() => onUpgrade('attackLv')}
                  className="px-3 py-1.5 rounded-md bg-slate-800 hover:bg-amber-500 hover:text-slate-950 disabled:opacity-40 disabled:hover:bg-slate-800 disabled:hover:text-slate-100 text-xs font-semibold font-mono-num transition-colors cursor-pointer whitespace-nowrap"
                >
                  {atkCost} Shards
                </button>
              </div>

              <div className="flex items-center justify-between gap-3 py-2 border-b border-slate-800/80">
                <div className="flex items-center gap-2.5">
                  <Shield className="w-4 h-4 text-sky-400 shrink-0" />
                  <div>
                    <div className="text-sm font-medium text-slate-100">
                      Aether Vitality <span className="text-xs text-slate-400 font-mono-num">Lv {upgrades.hpLv}</span>
                    </div>
                    <div className="text-xs text-slate-400">+35 Max HP per level</div>
                  </div>
                </div>
                <button
                  disabled={upgrades.shards < hpCost}
                  onClick={() => onUpgrade('hpLv')}
                  className="px-3 py-1.5 rounded-md bg-slate-800 hover:bg-amber-500 hover:text-slate-950 disabled:opacity-40 disabled:hover:bg-slate-800 disabled:hover:text-slate-100 text-xs font-semibold font-mono-num transition-colors cursor-pointer whitespace-nowrap"
                >
                  {hpCost} Shards
                </button>
              </div>

              <div className="flex items-center justify-between gap-3 py-2">
                <div className="flex items-center gap-2.5">
                  <Sparkles className="w-4 h-4 text-amber-400 shrink-0" />
                  <div>
                    <div className="text-sm font-medium text-slate-100">
                      Rune Mastery <span className="text-xs text-slate-400 font-mono-num">Lv {upgrades.masteryLv}</span>
                    </div>
                    <div className="text-xs text-slate-400">+12% Cascade & Skill Damage</div>
                  </div>
                </div>
                <button
                  disabled={upgrades.shards < mastCost}
                  onClick={() => onUpgrade('masteryLv')}
                  className="px-3 py-1.5 rounded-md bg-slate-800 hover:bg-amber-500 hover:text-slate-950 disabled:opacity-40 disabled:hover:bg-slate-800 disabled:hover:text-slate-100 text-xs font-semibold font-mono-num transition-colors cursor-pointer whitespace-nowrap"
                >
                  {mastCost} Shards
                </button>
              </div>
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
};
