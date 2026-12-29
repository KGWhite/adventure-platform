import type { BattleExam, BattleTraining } from '../battles/battles.types.js';
import type { MazeWalk } from '../mazes/mazes.types.js';
import type { PromotionStatus, RankUpData } from '../promotions/promotions.types.js';

export type GameEventType =
  | 'player.scanned'
  | 'battle.started'
  | 'battle.attack'
  | 'battle.damage'
  | 'battle.victory'
  | 'battle.defeat'
  | 'training.completed'
  | 'reward.received'
  | 'chest.opened'
  | 'quest.accepted'
  | 'quest.progress_updated'
  | 'quest.completed'
  | 'quest.reward_claimed'
  | 'quest.abandoned'
  | 'quests.changed'
  | 'shops.changed'
  | 'leaderboard.changed'
  | 'prizes.changed'
  | 'prize.scanned'
  | 'prize.previewed'
  | 'prize.redeemed'
  | 'shop.purchase_completed'
  | 'equipment.changed'
  | 'card.scanned'
  | 'skill.cast'
  | 'skill.fizzled'
  | 'adventurer.level_up'
  | 'adventurer.rank_up'
  | 'stage.changed'
  | 'status.viewed'
  | 'shop.scanned'
  | 'shop.item_previewed'
  | 'guild.scanned'
  | 'station.cleared'
  | 'maze.walked'
  | 'maze.updated';

export interface GameEvent<T = any> {
  type: GameEventType;
  timestamp: string;
  displayId: string;
  data: T;
}

export interface PlayerScannedData {
  player: {
    id: string;
    name: string;
    rank: string;
    level: number;
    hp: number;
    maxHp: number;
    gold: number;
    merit: number;
  };
}

export interface BattleStartedData {
  battleId: string;
  player: {
    id: string;
    name: string;
    level: number;
    rank: string;
    hp: number;
    maxHp: number;
    attack: number;
    defense: number;
  };
  boss: {
    id: string;
    name: string;
    hp: number;
    maxHp: number;
  };
  exam: BattleExam | null;
  training: BattleTraining | null;
  /** A blessing from a maze took some of the enemy's HP */
  blessed: boolean;
}

export interface BattleAttackData {
  battleId: string;
  attacker: 'player' | 'boss';
  attackerName: string;
}

export interface BattleDamageData {
  battleId: string;
  playerDamageDealt: number;
  bossDamageDealt: number;
  playerHp: number;
  playerMaxHp: number;
  bossHp: number;
  bossMaxHp: number;
  turnNumber: number;
  exam: BattleExam | null;
  training: BattleTraining | null;
}

export interface BattleVictoryData {
  battleId: string;
  playerId: string;
  playerName: string;
  bossId: string;
  bossName: string;
  exam: BattleExam | null;
  /** False on a run through a maze that no longer pays */
  rewarded: boolean;
}

export interface BattleDefeatData {
  battleId: string;
  playerId: string;
  playerName: string;
  bossId: string;
  bossName: string;
  exam: BattleExam | null;
}

export interface TrainingCompletedData {
  battleId: string;
  playerId: string;
  playerName: string;
  training: BattleTraining;
}

export interface RewardReceivedData {
  battleId: string;
  playerId: string;
  playerName: string;
  gold: number;
  merit: number;
  /** null for training */
  item: string | null;
  /** The boss dropped a chest */
  chest: boolean;
}

export interface QuestAcceptedData {
  playerQuestId: string;
  questId: string;
  playerId: string;
  playerName?: string;
  questTitle?: string;
  targetCount: number;
}

export interface QuestProgressUpdatedData {
  playerQuestId: string;
  questId: string;
  playerId: string;
  progress: number;
  targetCount: number;
}

export interface QuestCompletedData {
  playerQuestId: string;
  questId: string;
  playerId: string;
  progress: number;
  targetCount: number;
  bossId?: string;
}

export interface QuestRewardClaimedData {
  playerQuestId: string;
  questId: string;
  playerId: string;
  rewardGold: number;
  rewardMerit: number;
  rewardChest: boolean;
}

export interface QuestAbandonedData {
  playerQuestId: string;
  questId: string;
  playerId: string;
}

export interface ShopPurchaseCompletedData {
  purchaseId: string;
  shopId: string;
  playerId: string;
  playerName: string;
  item: {
    id: string;
    name: string;
    type: 'WEAPON' | 'ARMOR';
    attack: number;
    defense: number;
    iconKey: string | null;
  };
  price: number;
  goldAfter: number;
  equipped: boolean;
}

export interface EquipmentChangedData {
  playerId: string;
  playerName: string;
  slot: 'WEAPON' | 'ARMOR';
  equippedItem: { id: string; name: string } | null;
  attack: number;
  defense: number;
}

export type ActionCardKind = 'STRIKE' | 'FIRE' | 'WATER' | 'WIND';

export interface CardScannedData {
  battleId: string;
  playerId: string;
  cardType: ActionCardKind;
  castSlot: ActionCardKind[];
  comboDeadline: string | null;
}

export interface SkillCastData {
  battleId: string;
  playerId: string;
  skillId: string;
  skillName: string;
  cards: ActionCardKind[];
  damage: number;
  heal: number;
  bossCountered: boolean;
  lockedSkill: { id: string; name: string; requiredLevel: number } | null;
}

export interface SkillFizzledData {
  battleId: string;
  playerId: string;
  cards: ActionCardKind[];
}

export interface AdventurerLevelUpData {
  playerId: string;
  playerName: string;
  fromLevel: number;
  toLevel: number;
  unlockedSkills: { id: string; name: string; cards: string[]; requiredLevel: number }[];
  source: 'BATTLE_VICTORY' | 'QUEST_REWARD' | 'TRAINING';
}

export interface AdventurerRankUpData extends RankUpData {
  /** The adventurer's promotion status after ranking up */
  promotion: PromotionStatus;
}

export interface StageChangedData {
  nodeId: string | null;
  previousNodeId: string | null;
}

export interface ShopItemPreviewedData {
  shopId: string;
  // null when the shopkeeper closes the confirmation
  itemId: string | null;
}

export interface PrizePreviewedData {
  // null when the staff member closes the confirmation
  prizeId: string | null;
}

export interface StationClearedData {
  nodeId: string;
}

/** walk is null when the adventurer left. */
export interface MazeWalkData {
  walk: MazeWalk | null;
}
