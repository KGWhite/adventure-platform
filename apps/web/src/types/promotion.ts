export interface RankSummary {
  code: string;
  name: string;
  order: number;
}

export interface PromotionExamStatus {
  required: boolean;
  passed: boolean;
  hp: number;
  turnLimit: number;
}

export interface PromotionStatus {
  rank: RankSummary;
  nextRank: (RankSummary & { promotionThreshold: number }) | null;
  /** null at the highest rank */
  exam: PromotionExamStatus | null;
  pendingRequest: { id: string; requestedBy: string | null; createdAt: string } | null;
}

export interface RankUp {
  playerId: string;
  playerName: string;
  fromRank: RankSummary;
  toRank: RankSummary;
  unlockedItems: { id: string; name: string }[];
}

export interface AdventurerRankUpData extends RankUp {
  promotion: PromotionStatus;
}

export interface PromotionResult {
  promotion: PromotionStatus;
  rankUp: RankUp | null;
}

export type PromotionRequestStatus = 'PENDING' | 'APPROVED' | 'REJECTED';

export interface PromotionRequest {
  id: string;
  status: PromotionRequestStatus;
  adventurer: { id: string; displayName: string; merit: number };
  fromRank: RankSummary;
  toRank: RankSummary;
  requestedBy: string | null;
  reviewedBy: string | null;
  reviewNote: string | null;
  examWaiverReason: string | null;
  createdAt: string;
  reviewedAt: string | null;
}
