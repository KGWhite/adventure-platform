import type { MazeWalk } from './maze.js';
import type { LevelUp } from './progression.js';
import type { RankSummary } from './promotion.js';
import type { StageState } from './stage.js';

export type BattleStatus = 'active' | 'victory' | 'defeat' | 'completed' | 'abandoned';

export type ActionCardKind = 'STRIKE' | 'FIRE' | 'WATER' | 'WIND';

export interface PlayerInfo {
  id: string;
  name: string;
  rank: string;
  level: number;
  hp: number;
  maxHp: number;
  gold: number;
  merit: number;
  credentialValue?: string;
  credentialType?: string;
}

export interface BossInfo {
  id: string;
  name: string;
  hp: number;
  maxHp: number;
  attackPower: number;
  rewardGold: number;
  rewardMerit: number;
  /** Only met in mazes: not offered at the boss station */
  mazeOnly: boolean;
}

export interface BattleReward {
  gold: number;
  merit: number;
  /** null when the enemy has none */
  item: string | null;
  levelUp?: LevelUp | null;
  /** A chest the boss dropped, still to be opened */
  chestId?: string | null;
}

/** Set when the battle is a promotion exam; it pays no reward. */
export interface BattleExam {
  rank: RankSummary;
  turnLimit: number;
  turnsLeft: number;
}

/** Set when this is training: the dummy never hits back and cannot be beaten. */
export interface BattleTraining {
  turnLimit: number;
  turnsLeft: number;
  /** Whether this run pays; settled when it ends */
  paid: boolean;
  totalDamage: number;
  bestHit: number;
}

export interface TrainingSettings {
  turnLimit: number;
  rewardGold: number;
  rewardMerit: number;
  paidRunsPerDay: number;
}

export interface BattleTurn {
  playerDamage: number;
  bossDamage: number;
  heal: number;
  skillId: string | null;
  turnNumber: number;
  timestamp: string;
}

export interface BattleState {
  id: string;
  playerId: string;
  playerName: string;
  bossId: string;
  bossName: string;
  playerHp: number;
  playerMaxHp: number;
  playerAttack: number;
  playerDefense: number;
  playerLevel: number;
  bossHp: number;
  bossMaxHp: number;
  status: BattleStatus;
  startedAt: string;
  endedAt: string | null;
  displayId: string;
  lastTurn: BattleTurn | null;
  reward: BattleReward | null;
  exam: BattleExam | null;
  training: BattleTraining | null;
  /** Set when this is fought at a place in a maze */
  maze: { mazeName: string; placeName: string; king: boolean; paid: boolean } | null;
  castSlot: { type: ActionCardKind; cardValue: string; scannedAt: string }[];
  comboDeadline: string | null;
}

export interface ActionCardSummary {
  value: string;
  type: ActionCardKind;
  label: string | null;
}

export interface CastSkill {
  id: string;
  name: string;
  damage: number;
  heal: number;
  bossCountered: boolean;
  lockedSkill: { id: string; name: string; requiredLevel: number } | null;
}

export interface PlayCardResponse {
  result: 'charged' | 'cast' | 'fizzled' | 'cooldown';
  skill: CastSkill | null;
  castSlot: { type: ActionCardKind }[];
  comboDeadline: string | null;
  battle: BattleState;
}

export interface CardScannedData {
  battleId: string;
  playerId: string;
  cardType: ActionCardKind;
  castSlot: ActionCardKind[];
  comboDeadline: string | null;
}

export interface SkillCastData {
  battleId: string;
  playerId: string;
  skillId: string;
  skillName: string;
  cards: ActionCardKind[];
  damage: number;
  heal: number;
  bossCountered: boolean;
  lockedSkill: { id: string; name: string; requiredLevel: number } | null;
}

export interface SkillFizzledData {
  battleId: string;
  playerId: string;
  cards: ActionCardKind[];
}

/**
 * What a screen shows right now: the first message on every connection. It
 * replaces everything shown before, without sound or animation.
 */
export interface ScreenSnapshotData {
  stage: StageState;
  /** The battle running at this station */
  battle: {
    battleId: string;
    player: { name: string; rank: string | null; hp: number; maxHp: number };
    boss: { id: string; name: string; hp: number; maxHp: number };
    turnNumber: number;
    exam: BattleExam | null;
    training: BattleTraining | null;
    castSlot: ActionCardKind[];
    comboDeadline: string | null;
  } | null;
  /** The adventurer walking a maze, at the maze station */
  maze: MazeWalk | null;
}

export type GameEventType =
  | 'player.scanned'
  | 'battle.started'
  | 'battle.attack'
  | 'battle.damage'
  | 'battle.victory'
  | 'battle.defeat'
  | 'training.completed'
  | 'reward.received'
  | 'chest.opened'
  | 'screen.snapshot'
  | 'quest.accepted'
  | 'quest.progress_updated'
  | 'quest.completed'
  | 'quest.reward_claimed'
  | 'quest.abandoned'
  | 'quests.changed'
  | 'shops.changed'
  | 'leaderboard.changed'
  | 'prizes.changed'
  | 'prize.scanned'
  | 'prize.previewed'
  | 'prize.redeemed'
  | 'shop.purchase_completed'
  | 'equipment.changed'
  | 'card.scanned'
  | 'skill.cast'
  | 'skill.fizzled'
  | 'adventurer.level_up'
  | 'adventurer.rank_up'
  | 'stage.changed'
  | 'status.viewed'
  | 'shop.scanned'
  | 'shop.item_previewed'
  | 'guild.scanned'
  | 'station.cleared'
  | 'maze.walked'
  | 'maze.updated';

export interface GameEvent<T = any> {
  type: GameEventType;
  timestamp: string;
  displayId: string;
  data: T;
}
