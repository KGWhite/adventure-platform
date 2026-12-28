import type { ActionCardType } from '@prisma/client';
import type { PromotionStatus, RankSummary } from '../promotions/promotions.types.js';
import type { LevelUp } from '../progression/levels.js';
import type { ResolvedPlayer } from '../credentials/credentials.service.js';
import type { SkillId } from './skills.js';

export type BattleStatus = 'active' | 'victory' | 'defeat';

export interface BattleReward {
  gold: number;
  merit: number;
  item: string;
  /** pending: the battle is won but the payout is not saved yet */
  status: 'pending' | 'granted';
  levelUp?: LevelUp | null;
}

/** Set when the battle is a promotion exam; it pays no reward. */
export interface BattleExam {
  rankId: string;
  rank: RankSummary;
  turnLimit: number;
  turnsLeft: number;
  /** false while a won exam is not saved yet */
  passSaved: boolean;
}

export interface BattleTurn {
  playerDamage: number;
  bossDamage: number;
  heal: number;
  skillId: SkillId | null;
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
  /** Level snapshot at battle start; decides which card skills can be cast */
  playerLevel: number;
  bossHp: number;
  bossMaxHp: number;
  /** Boss payout snapshot at battle start */
  bossRewardGold: number;
  bossRewardMerit: number;
  status: BattleStatus;
  startedAt: string;
  endedAt: string | null;
  displayId: string;
  lastTurn: BattleTurn | null;
  reward: BattleReward | null;
  exam: BattleExam | null;
  castSlot: CastSlotEntry[];
  comboDeadline: string | null;
}

export interface CastSlotEntry {
  type: ActionCardType;
  cardValue: string;
  scannedAt: string;
}

export type CardPlayResult = 'charged' | 'cast' | 'fizzled' | 'cooldown';

export interface CastSkillView {
  id: SkillId;
  name: string;
  damage: number;
  heal: number;
  bossCountered: boolean;
  /** Set when the combo was not learned yet and element bolt was cast instead */
  lockedSkill: { id: SkillId; name: string; requiredLevel: number } | null;
}

export interface PlayCardResponse {
  result: CardPlayResult;
  skill: CastSkillView | null;
  castSlot: { type: ActionCardType }[];
  comboDeadline: string | null;
  battle: BattleState;
}

export interface CreateBattleInput {
  credentialValue: string;
  bossId: string;
  displayId?: string;
}

export interface StartExamInput {
  credentialValue: string;
  displayId?: string;
}

export interface ScanPlayerResult {
  success: boolean;
  displayId: string;
  player: ResolvedPlayer;
  /** null when the game database does not know the adventurer */
  promotion: PromotionStatus | null;
}

export interface ScanPlayerInput {
  credentialValue: string;
  displayId?: string;
}
