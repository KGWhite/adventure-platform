import { PromotionRequestStatus } from '@prisma/client';
import {
  IsBoolean,
  IsEnum,
  IsNotEmpty,
  IsOptional,
  IsString,
  MaxLength,
} from 'class-validator';

export interface RankSummary {
  code: string;
  name: string;
  order: number;
}

/** Eligible once merit reaches nextRank.promotionThreshold. */
export interface PromotionStatus {
  rank: RankSummary;
  /** null at the highest rank */
  nextRank: (RankSummary & { promotionThreshold: number }) | null;
  pendingRequest: {
    id: string;
    requestedBy: string | null;
    createdAt: string;
  } | null;
}

export interface RankUpData {
  playerId: string;
  playerName: string;
  fromRank: RankSummary;
  toRank: RankSummary;
  unlockedItems: { id: string; name: string }[];
}

export interface PromotionResult {
  promotion: PromotionStatus;
  /** Set when this call promoted the adventurer */
  rankUp: RankUpData | null;
}

export class SubmitPromotionDto {
  @IsString()
  @IsNotEmpty()
  adventurerId!: string;

  /** Approve in the same step; needs approval permission */
  @IsOptional()
  @IsBoolean()
  approve?: boolean;

  /** Guild screen that plays the ceremony when approved */
  @IsOptional()
  @IsString()
  displayId?: string;
}

export class ApprovePromotionDto {
  /** Omit when the adventurer is not at the counter: the ceremony then waits for their next guild scan */
  @IsOptional()
  @IsString()
  displayId?: string;
}

export class RejectPromotionDto {
  @IsOptional()
  @IsString()
  @MaxLength(200)
  note?: string;
}

export class ListPromotionsDto {
  @IsOptional()
  @IsEnum(PromotionRequestStatus)
  status?: PromotionRequestStatus;
}
