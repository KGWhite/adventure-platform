import type { LevelUp } from './progression.js';
import type { PromotionStatus, RankSummary, RankUp } from './promotion.js';
import type { Inventory } from './shop.js';

export type PlayerQuestStatus = 'accepted' | 'completed' | 'claimed';

export interface Quest {
  id: string;
  name: string;
  title: string;
  description: string;
  /** staff_confirm: a staff member checks the goal at the guild counter */
  objectiveType: 'defeat_boss' | 'staff_confirm';
  targetId: string | null;
  targetCount: number;
  rewardGold: number;
  rewardMerit: number;
  rewardChest: boolean;
  enabled: boolean;
  requiredRank: RankSummary | null;
  /** Times one adventurer may finish the quest; null means no limit */
  perPersonLimit: number | null;
}

export interface QuestOffer extends Quest {
  /** This adventurer already finished it as often as allowed */
  limitReached: boolean;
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

/** Answer to accepting a quest; the note is for staff only */
export interface AcceptedQuest extends PlayerQuest {
  staffNote: string | null;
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
  /** How to check the active quest; never sent to displays */
  staffNote?: string | null;
  availableQuests: QuestOffer[];
  inventory: Inventory | null;
  /** Chests waiting to be opened, oldest first */
  chestIds: string[];
  promotion: PromotionStatus | null;
  rankUp: RankUp | null;
}

export interface ClaimRewardResponse {
  success: boolean;
  /** true when the reward was paid before; nothing was paid this time */
  alreadyClaimed: boolean;
  playerQuest: PlayerQuest;
  reward: {
    gold: number;
    merit: number;
    chestId: string | null;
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

export interface QuestAbandonedData {
  playerQuestId: string;
  questId: string;
  playerId: string;
}

export interface QuestRewardClaimedData {
  playerQuestId: string;
  questId: string;
  playerId: string;
  rewardGold: number;
  rewardMerit: number;
  rewardChest: boolean;
}
