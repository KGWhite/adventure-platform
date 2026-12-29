import type { ActionCardType } from '@prisma/client';
import type { MazeFight } from '../mazes/mazes.types.js';
import type { PromotionStatus, RankSummary } from '../promotions/promotions.types.js';
import type { LevelUp } from '../progression/levels.js';
import type { ResolvedPlayer } from '../credentials/credentials.service.js';
import type { SecretSkillId, SkillId } from './skills.js';

/** completed: training is over; abandoned: given up by staff, pays nothing */
export type BattleStatus = 'active' | 'victory' | 'defeat' | 'completed' | 'abandoned';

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
  rankId: string;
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
  /** Secret skills learned before the battle started */
  learnedSecrets: SecretSkillId[];
  bossHp: number;
  bossMaxHp: number;
  /** Boss snapshot at battle start */
  bossAttackPower: number;
  bossTrophy: string | null;
  bossRewardGold: number;
  bossRewardMerit: number;
  status: BattleStatus;
  startedAt: string;
  endedAt: string | null;
  displayId: string;
  lastTurn: BattleTurn | null;
  reward: BattleReward | null;
  exam: BattleExam | null;
  training: BattleTraining | null;
  /** Set when this is fought at a place in a maze */
  maze: MazeFight | null;
  castSlot: CastSlotEntry[];
  comboDeadline: string | null;
}

/** Saved after every turn. A charging element card is not: a restart cancels it. */
export type SavedBattleState = Omit<BattleState, 'castSlot' | 'comboDeadline'>;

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
  requestId: string;
}

export interface StartExamInput {
  credentialValue: string;
  displayId?: string;
  requestId: string;
}

export interface StartTrainingInput {
  credentialValue: string;
  displayId?: string;
  requestId: string;
}

export interface StartMazeFightInput {
  credentialValue: string;
  placeId: string;
  requestId: string;
}

export interface ScanPlayerResult {
  success: boolean;
  displayId: string;
  player: ResolvedPlayer;
  /** null when the game database does not know the adventurer */
  promotion: PromotionStatus | null;
  /** Training runs that still pay today */
  paidTrainingLeft: number;
}

export interface ScanPlayerInput {
  credentialValue: string;
  displayId?: string;
}
