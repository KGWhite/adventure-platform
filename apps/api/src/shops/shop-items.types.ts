import { ItemType } from '@prisma/client';
import { Transform } from 'class-transformer';
import {
  IsBoolean,
  IsEnum,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import type { ShopItemView } from './shops.types.js';

/** Battles are tuned for single digits; this only stops typing mistakes. */
export const MAX_ITEM_STAT = 99;
export const MAX_ITEM_PRICE = 100_000;

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

export class SaveShopItemDto {
  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(40)
  name!: string;

  @Transform(trim)
  @IsString()
  @MaxLength(200)
  description!: string;

  /** Equipment slot; cannot be changed once the item exists */
  @IsEnum(ItemType)
  type!: ItemType;

  @IsInt()
  @Min(0)
  @Max(MAX_ITEM_STAT)
  attack!: number;

  @IsInt()
  @Min(0)
  @Max(MAX_ITEM_STAT)
  defense!: number;

  @IsOptional()
  @IsString()
  @MaxLength(40)
  iconKey?: string | null;

  @IsInt()
  @Min(0)
  @Max(MAX_ITEM_PRICE)
  price!: number;

  /** Lowest rank that may buy the item; omit or null for everyone */
  @IsOptional()
  @IsString()
  requiredRankCode?: string | null;

  /** Position in the shop, lowest first */
  @IsInt()
  @Min(0)
  @Max(999)
  sortOrder!: number;

  /** On sale; owners keep the item when it is taken off sale */
  @IsBoolean()
  enabled!: boolean;

  /** Can be found in chests, also while off sale; omitted keeps the setting (new items: yes) */
  @IsOptional()
  @IsBoolean()
  inChests?: boolean;
}

export interface AdminShopItemView extends ShopItemView {
  sortOrder: number;
  enabled: boolean;
  inChests: boolean;
  /** Adventurers who own the item */
  ownerCount: number;
}
