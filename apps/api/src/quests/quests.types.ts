import { Transform } from 'class-transformer';
import {
  IsBoolean,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  ValidateIf,
} from 'class-validator';
import { MAX_PAYOUT } from '../bosses/bosses.types.js';
import type { InventoryView } from '../inventory/inventory.types.js';
import type { LevelUp } from '../progression/levels.js';
import type { PromotionStatus, RankSummary, RankUpData } from '../promotions/promotions.types.js';

export type PlayerQuestStatus = 'accepted' | 'completed' | 'claimed';

/** staff_confirm: a staff member checks the goal at the guild counter. */
export const QUEST_OBJECTIVES = ['defeat_boss', 'staff_confirm'] as const;
export type QuestObjective = (typeof QUEST_OBJECTIVES)[number];

export interface QuestData {
  id: string;
  name: string;
  title: string;
  description: string;
  objectiveType: QuestObjective;
  /** Boss to defeat; null for staff_confirm */
  targetId: string | null;
  targetCount: number;
  rewardGold: number;
  rewardMerit: number;
  rewardChest: boolean;
  enabled: boolean;
  /** Lowest rank that may accept the quest; null for everyone */
  requiredRank: RankSummary | null;
  /** Times one adventurer may finish the quest; null means no limit */
  perPersonLimit: number | null;
}

/** A quest as offered to one adventurer. */
export interface QuestOffer extends QuestData {
  /** Already finished as often as the quest allows */
  limitReached: boolean;
}

export interface AdminQuestData extends QuestData {
  staffNote: string | null;
  /** Adventurers who have accepted the quest and not claimed it yet */
  activeCount: number;
}

export interface PlayerQuestData {
  id: string;
  playerId: string;
  playerName?: string;
  questId: string;
  quest?: QuestData;
  progress: number;
  targetCount: number;
  status: PlayerQuestStatus;
  acceptedAt: string;
  completedAt: string | null;
  claimedAt: string | null;
}

/** For staff only: the note must not reach public endpoints or events. */
export interface AcceptedQuestData extends PlayerQuestData {
  staffNote: string | null;
}

export class AcceptQuestDto {
  @IsOptional()
  @IsString()
  credentialValue?: string;

  @IsOptional()
  @IsString()
  playerId?: string;

  @IsString()
  @IsNotEmpty()
  questId!: string;
}

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

/** A full quest definition, used both to create and to replace one. */
export class SaveQuestDto {
  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(80)
  title!: string;

  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(500)
  description!: string;

  @IsIn(QUEST_OBJECTIVES)
  objectiveType!: QuestObjective;

  /** Boss to defeat; ignored for staff_confirm */
  @ValidateIf((quest: SaveQuestDto) => quest.objectiveType === 'defeat_boss')
  @IsString()
  @IsNotEmpty()
  targetId?: string | null;

  /** Ignored for staff_confirm, which is confirmed once */
  @ValidateIf((quest: SaveQuestDto) => quest.objectiveType === 'defeat_boss')
  @IsInt()
  @Min(1)
  @Max(99)
  targetCount?: number;

  /** How staff check a staff_confirm quest */
  @Transform(trim)
  @IsOptional()
  @IsString()
  @MaxLength(300)
  staffNote?: string | null;

  /** Times one adventurer may finish the quest; omit or null for no limit */
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(99)
  perPersonLimit?: number | null;

  @IsInt()
  @Min(0)
  @Max(MAX_PAYOUT)
  rewardGold!: number;

  @IsInt()
  @Min(0)
  @Max(MAX_PAYOUT)
  rewardMerit!: number;

  /** Also gives a chest; omitted means no */
  @IsOptional()
  @IsBoolean()
  rewardChest?: boolean;

  /** Lowest rank that may accept the quest; omit or null for everyone */
  @IsOptional()
  @IsString()
  requiredRankCode?: string | null;

  @IsBoolean()
  enabled!: boolean;
}

export class GuildScanDto {
  @IsString()
  @IsNotEmpty()
  credentialValue!: string;

  @IsOptional()
  @IsString()
  displayId?: string;
}

export interface GuildScanResult {
  player: {
    id: string;
    name: string;
    level: number;
    hp: number;
    maxHp: number;
    gold: number;
    merit: number;
    rank: string;
    credentialValue?: string;
  };
  activeQuest: PlayerQuestData | null;
  /** How to check the active quest; null when staff do not confirm it */
  staffNote: string | null;
  availableQuests: QuestOffer[];
  inventory: InventoryView | null;
  /** IDs of chests waiting to be opened, oldest first */
  chestIds: string[];
  /** null for adventurers that are not in the database */
  promotion: PromotionStatus | null;
  /** A promotion approved while the adventurer was away, shown once */
  rankUp: RankUpData | null;
}

/** Quest progress from a won battle */
export interface BossQuestProgress {
  playerQuestId: string;
  questId: string;
  playerId: string;
  progress: number;
  targetCount: number;
  completed: boolean;
}

export interface ClaimRewardResult {
  success: boolean;
  /** true when the reward was paid before; nothing was paid this time */
  alreadyClaimed: boolean;
  playerQuest: PlayerQuestData;
  reward: {
    gold: number;
    merit: number;
    chestId: string | null;
  };
  levelUp: LevelUp | null;
  player: {
    id: string;
    name: string;
    gold: number;
    merit: number;
  };
}
