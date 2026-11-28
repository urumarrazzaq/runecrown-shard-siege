export type RuneElement = 'ember' | 'tide' | 'verdant' | 'solar' | 'void';

export type SpecialType = 'none' | 'row' | 'col' | 'nova' | 'prism';

export interface RuneTile {
  id: string;
  element: RuneElement;
  special: SpecialType;
  locked: number; // 0 = unlocked, 1+ = stone/cursed lock layers
  row: number;
  col: number;
  isNew?: boolean;
  matched?: boolean;
}

export type GameState =
  | 'TITLE_MENU'
  | 'CAMPAIGN_MAP'
  | 'MULTIPLAYER_LOBBY'
  | 'PLAYING'
  | 'PAUSED'
  | 'VICTORY'
  | 'GAME_OVER';

export type BattleMode = 'campaign' | 'coop' | 'versus';

export type HeroClassId = 'vanguard' | 'arcanist' | 'warden';

export interface HeroClassConfig {
  id: HeroClassId;
  name: string;
  title: string;
  baseHp: number;
  baseAtk: number;
  affinity: RuneElement;
  portrait: string;
  skills: HeroSkill[];
}

export interface HeroSkill {
  id: string;
  name: string;
  hotkey: string;
  element: RuneElement;
  cost: number;
  description: string;
  kind: 'damage_single' | 'damage_all' | 'shield_cleanse' | 'heal_convert';
  powerMultiplier: number;
}

export type EnemyIntent =
  | 'strike'
  | 'heavy_strike'
  | 'shield'
  | 'lock_tiles'
  | 'poison'
  | 'enrage';

export interface EnemyTemplate {
  id: string;
  name: string;
  role: string;
  element: RuneElement;
  weakness: RuneElement;
  maxHp: number;
  baseDamage: number;
  maxCountdown: number;
  isBoss?: boolean;
  portrait?: string;
  pattern: EnemyIntent[];
}

export interface EnemyUnit extends EnemyTemplate {
  instanceId: string;
  hp: number;
  shield: number;
  countdown: number;
  patternIndex: number;
  intent: EnemyIntent;
  intentValue: number;
  enraged?: boolean;
  hitFlashUntil?: number;
}

export interface CampaignLevel {
  id: number;
  name: string;
  realm: string;
  subtitle: string;
  recommendedPower: number;
  shardReward: number;
  waves: EnemyTemplate[][];
}

export interface HeroUpgradeState {
  attackLv: number;
  hpLv: number;
  masteryLv: number;
  shards: number;
  selectedClass: HeroClassId;
  completedLevels: Record<number, number>; // levelId -> 1..3 stars
}

export interface FloatingText {
  id: string;
  text: string;
  tone: 'damage' | 'crit' | 'heal' | 'shield' | 'resonance' | 'cursed';
  target: 'enemy' | 'hero' | 'board';
  targetId?: string;
  xOffset: number;
}

export interface MultiplayerPlayerInfo {
  id: string;
  name: string;
  heroClass: HeroClassId;
  hp: number;
  maxHp: number;
  shield: number;
  ready: boolean;
  connected: boolean;
  totalDamage: number;
  maxCombo: number;
  pendingCurses: number;
}

export interface CoopBossState {
  name: string;
  title: string;
  element: RuneElement;
  weakness: RuneElement;
  hp: number;
  maxHp: number;
  shield: number;
  countdown: number;
  maxCountdown: number;
  intent: EnemyIntent;
  intentValue: number;
  phase: number;
  resonance: number; // 0..100
  lastActorId: string | null;
}

export interface RoomSnapshot {
  code: string;
  mode: 'coop' | 'versus';
  status: 'waiting' | 'active' | 'finished';
  seed: number;
  hostId: string;
  players: MultiplayerPlayerInfo[];
  boss: CoopBossState | null;
  winnerId: string | null;
  lastEventText: string | null;
}
