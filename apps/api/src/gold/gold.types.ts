import type { GoldSource } from '@prisma/client';
import { Transform } from 'class-transformer';
import { IsInt, IsNotEmpty, IsString, Max, MaxLength, Min, NotEquals } from 'class-validator';

/** Largest gold change an admin can make in one adjustment. */
export const MAX_GOLD_ADJUSTMENT = 100_000;

export interface GoldChange {
  adventurerId: string;
  /** Positive to pay, negative to charge */
  amount: number;
  sourceType: GoldSource;
  /** What caused the change, e.g. the battle or purchase; pays only once */
  sourceId: string;
  note?: string;
  operatorId?: string;
}

export class AdjustGoldDto {
  @IsInt()
  @NotEquals(0)
  @Min(-MAX_GOLD_ADJUSTMENT)
  @Max(MAX_GOLD_ADJUSTMENT)
  amount!: number;

  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  reason!: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  requestId!: string;
}

export interface GoldEntryView {
  id: number;
  amount: number;
  balanceAfter: number;
  sourceType: GoldSource;
  note: string | null;
  operator: string | null;
  createdAt: string;
}

export interface GoldHistoryView {
  gold: number;
  entries: GoldEntryView[];
}

export interface GoldMismatch {
  adventurerId: string;
  displayName: string;
  gold: number;
  ledgerTotal: number;
}

export interface GoldAuditView {
  checkedCount: number;
  mismatches: GoldMismatch[];
}
