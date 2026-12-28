import type { RankSummary } from './shop.js';

export type PrizeLockedReason =
  | 'LIMIT_REACHED'
  | 'OUT_OF_STOCK'
  | 'RANK_REQUIRED'
  | 'INSUFFICIENT_GOLD';

export interface Prize {
  id: string;
  name: string;
  description: string | null;
  iconKey: string | null;
  price: number;
  stock: number;
  perPersonLimit: number;
  requiredRank: RankSummary | null;
}

export interface PrizeOffer extends Prize {
  redeemedCount: number;
  lockedReason: PrizeLockedReason | null;
}

export interface PrizeScanResponse {
  player: { id: string; name: string; rank: string; gold: number };
  prizes: PrizeOffer[];
}

/** Response of a redemption, also sent to the prize display. */
export interface PrizeRedeemedData extends PrizeScanResponse {
  redemptionId: string;
  prize: { id: string; name: string; iconKey: string | null };
  price: number;
}

/** A prize in the admin console, closed ones included. */
export interface AdminPrize extends Prize {
  sortOrder: number;
  enabled: boolean;
  redeemedCount: number;
}

export interface PrizeRedemption {
  id: string;
  prizeName: string;
  price: number;
  createdAt: string;
  cancelledAt: string | null;
}

export interface AdminPrizeRedemption extends PrizeRedemption {
  adventurerName: string;
  redeemedBy: string | null;
  cancelledBy: string | null;
}
