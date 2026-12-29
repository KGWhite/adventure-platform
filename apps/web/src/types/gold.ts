export type GoldSource =
  | 'OPENING_BALANCE'
  | 'BATTLE_VICTORY'
  | 'QUEST_REWARD'
  | 'SHOP_PURCHASE'
  | 'PRIZE_REDEMPTION'
  | 'PRIZE_CANCELLATION'
  | 'ADMIN_ADJUSTMENT'
  | 'TRAINING'
  | 'CHEST'
  | 'MAZE_CHEST'
  | 'MAZE_SURPRISE';

export interface GoldEntry {
  id: number;
  amount: number;
  balanceAfter: number;
  sourceType: GoldSource;
  note: string | null;
  operator: string | null;
  createdAt: string;
}

export interface GoldHistory {
  gold: number;
  entries: GoldEntry[];
}

export interface GoldAudit {
  checkedCount: number;
  mismatches: {
    adventurerId: string;
    displayName: string;
    gold: number;
    ledgerTotal: number;
  }[];
}
