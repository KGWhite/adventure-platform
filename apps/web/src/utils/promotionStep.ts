import type { PromotionStatus } from '../types/promotion.js';

/** What an adventurer has to do next to rank up. */
export type PromotionStep = 'MAX_RANK' | 'EARN_MERIT' | 'TAKE_EXAM' | 'APPLY' | 'WAIT_FOR_REVIEW';

export function promotionStep({ nextRank, exam, pendingRequest }: PromotionStatus, merit: number): PromotionStep {
  if (!nextRank) return 'MAX_RANK';
  if (pendingRequest) return 'WAIT_FOR_REVIEW';
  if (merit < nextRank.promotionThreshold) return 'EARN_MERIT';
  return exam?.required && !exam.passed ? 'TAKE_EXAM' : 'APPLY';
}
