import type { LevelUp } from './progression.js';
import type { PromotionStatus, RankSummary, RankUp } from './promotion.js';
import type { Inventory } from './shop.js';

export type PlayerQuestStatus = 'accepted' | 'completed' | 'claimed';

export interface Quest {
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
  requiredRank: RankSummary | null;
}

export interface PlayerQuest {
  id: string;
  playerId: string;
  playerName?: string;
  questId: string;
  quest?: Quest;
  progress: number;
  targetCount: number;
  status: PlayerQuestStatus;
  acceptedAt: string;
  completedAt: string | null;
  claimedAt: string | null;
}

export interface GuildScanResponse {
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
  activeQuest: PlayerQuest | null;
  availableQuests: Quest[];
  inventory: Inventory | null;
  promotion: PromotionStatus | null;
  rankUp: RankUp | null;
}

export interface ClaimRewardResponse {
  success: boolean;
  playerQuest: PlayerQuest;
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

export interface QuestAcceptedData {
  playerQuestId: string;
  questId: string;
  playerId: string;
  playerName?: string;
  questTitle?: string;
  targetCount: number;
}

export interface QuestRewardClaimedData {
  playerQuestId: string;
  questId: string;
  playerId: string;
  rewardGold: number;
  rewardMerit: number;
}
