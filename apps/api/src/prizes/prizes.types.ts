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
  ValidateIf,
} from 'class-validator';

export const MAX_PRIZE_PRICE = 100_000;
export const MAX_PRIZE_STOCK = 10_000;
export const MAX_PER_PERSON = 100;

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

export type PrizeLockedReason =
  | 'LIMIT_REACHED'
  | 'OUT_OF_STOCK'
  | 'RANK_REQUIRED'
  | 'INSUFFICIENT_GOLD';

export interface PrizeView {
  id: string;
  name: string;
  description: string | null;
  iconKey: string | null;
  price: number;
  stock: number;
  perPersonLimit: number;
  requiredRank: { code: string; name: string; order: number } | null;
}

export interface PrizeOfferView extends PrizeView {
  /** How many this adventurer already has; cancelled redemptions do not count */
  redeemedCount: number;
  lockedReason: PrizeLockedReason | null;
}

export interface PrizePlayerView {
  id: string;
  name: string;
  rank: string;
  gold: number;
}

export interface PrizeScanResult {
  player: PrizePlayerView;
  prizes: PrizeOfferView[];
}

export interface RedemptionResult extends PrizeScanResult {
  redemptionId: string;
  prize: { id: string; name: string; iconKey: string | null };
  price: number;
}

export interface AdminPrizeView extends PrizeView {
  sortOrder: number;
  enabled: boolean;
  /** Handed over so far; cancelled redemptions do not count */
  redeemedCount: number;
}

export interface MyRedemptionView {
  id: string;
  prizeName: string;
  price: number;
  createdAt: string;
  cancelledAt: string | null;
}

export interface AdminRedemptionView extends MyRedemptionView {
  adventurerName: string;
  redeemedBy: string | null;
  cancelledBy: string | null;
}

export class PrizeScanDto {
  @IsString()
  @IsNotEmpty()
  credentialValue!: string;

  @IsOptional()
  @IsString()
  displayId?: string;
}

export class PreviewPrizeDto {
  // null closes the preview on the prize display
  @ValidateIf((dto: PreviewPrizeDto) => dto.prizeId !== null)
  @IsString()
  @IsNotEmpty()
  prizeId!: string | null;

  @IsOptional()
  @IsString()
  displayId?: string;
}

export class RedeemPrizeDto extends PrizeScanDto {
  @IsString()
  @IsNotEmpty()
  prizeId!: string;

  /** Sent again unchanged on a retry, so a prize is never paid for twice */
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  requestId!: string;
}

export class SavePrizeDto {
  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(40)
  name!: string;

  @Transform(trim)
  @IsString()
  @MaxLength(200)
  description!: string;

  @IsOptional()
  @IsString()
  @MaxLength(40)
  iconKey?: string | null;

  @IsInt()
  @Min(1)
  @Max(MAX_PRIZE_PRICE)
  price!: number;

  @IsInt()
  @Min(1)
  @Max(MAX_PER_PERSON)
  perPersonLimit!: number;

  /** Lowest rank that may redeem the prize; omit or null for everyone */
  @IsOptional()
  @IsString()
  requiredRankCode?: string | null;

  /** Position on the prize display, lowest first */
  @IsInt()
  @Min(0)
  @Max(999)
  sortOrder!: number;

  @IsBoolean()
  enabled!: boolean;
}

export class CreatePrizeDto extends SavePrizeDto {
  @IsInt()
  @Min(0)
  @Max(MAX_PRIZE_STOCK)
  stock!: number;
}

export class AdjustStockDto {
  /** Added to the current stock, so it is safe while prizes are handed over */
  @IsInt()
  @Min(-MAX_PRIZE_STOCK)
  @Max(MAX_PRIZE_STOCK)
  change!: number;
}
