import { Transform } from 'class-transformer';
import {
  IsBoolean,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { MAX_PAYOUT } from '../bosses/bosses.types.js';
import type { InventoryView } from '../inventory/inventory.types.js';
import type { LevelUp } from '../progression/levels.js';
import type { PromotionStatus, RankSummary, RankUpData } from '../promotions/promotions.types.js';

export type PlayerQuestStatus = 'accepted' | 'completed' | 'claimed';

export interface QuestData {
  id: string;
  name: string;
  title: string;
  description: string;
  objectiveType: 'defeat_boss';
  targetId: string;
  targetCount: number;
  rewardGold: number;
  rewardMerit: number;
  enabled: boolean;
  /** Lowest rank that may accept the quest; null for everyone */
  requiredRank: RankSummary | null;
}

export interface AdminQuestData extends QuestData {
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

  /** Boss to defeat */
  @IsString()
  @IsNotEmpty()
  targetId!: string;

  @IsInt()
  @Min(1)
  @Max(99)
  targetCount!: number;

  @IsInt()
  @Min(0)
  @Max(MAX_PAYOUT)
  rewardGold!: number;

  @IsInt()
  @Min(0)
  @Max(MAX_PAYOUT)
  rewardMerit!: number;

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
  availableQuests: QuestData[];
  inventory: InventoryView | null;
  /** null for adventurers that are not in the database */
  promotion: PromotionStatus | null;
  /** A promotion approved while the adventurer was away, shown once */
  rankUp: RankUpData | null;
}

export interface ClaimRewardResult {
  success: boolean;
  playerQuest: PlayerQuestData;
  reward: {
    gold: number;
    merit: number;
  };
  levelUp: LevelUp | null;
  player: {
    id: string;
    name: string;
    gold: number;
    merit: number;
  };
}
