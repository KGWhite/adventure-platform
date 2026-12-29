import { Injectable, Logger } from '@nestjs/common';
import { Subject } from 'rxjs';
import type { OpenedChest } from '../chests/chests.types.js';
import type {
  AdventurerLevelUpData,
  AdventurerRankUpData,
  BattleAttackData,
  BattleDamageData,
  BattleDefeatData,
  BattleStartedData,
  BattleVictoryData,
  CardScannedData,
  EquipmentChangedData,
  GameEvent,
  GameEventType,
  MazeWalkData,
  PlayerScannedData,
  PrizePreviewedData,
  QuestAbandonedData,
  QuestAcceptedData,
  QuestCompletedData,
  QuestProgressUpdatedData,
  QuestRewardClaimedData,
  RewardReceivedData,
  TrainingCompletedData,
  ShopPurchaseCompletedData,
  SkillCastData,
  ShopItemPreviewedData,
  SkillFizzledData,
  StageChangedData,
  StationClearedData,
} from './events.types.js';

@Injectable()
export class EventsService {
  private readonly logger = new Logger(EventsService.name);
  private readonly events = new Subject<GameEvent>();
  /** Everything emitted here; ScreensGateway passes it on to the screens */
  readonly events$ = this.events.asObservable();

  emit<T>(type: GameEventType, displayId: string, data: T): GameEvent<T> {
    const event: GameEvent<T> = {
      type,
      timestamp: new Date().toISOString(),
      displayId,
      data,
    };

    this.events.next(event);
    this.logger.log(`[Event ${type}] -> ${displayId} (${JSON.stringify(data)})`);
    return event;
  }

  emitPlayerScanned(displayId: string, data: PlayerScannedData) {
    return this.emit('player.scanned', displayId, data);
  }

  emitBattleStarted(displayId: string, data: BattleStartedData) {
    return this.emit('battle.started', displayId, data);
  }

  emitBattleAttack(displayId: string, data: BattleAttackData) {
    return this.emit('battle.attack', displayId, data);
  }

  emitBattleDamage(displayId: string, data: BattleDamageData) {
    return this.emit('battle.damage', displayId, data);
  }

  emitBattleVictory(displayId: string, data: BattleVictoryData) {
    return this.emit('battle.victory', displayId, data);
  }

  emitBattleDefeat(displayId: string, data: BattleDefeatData) {
    return this.emit('battle.defeat', displayId, data);
  }

  emitTrainingCompleted(displayId: string, data: TrainingCompletedData) {
    return this.emit('training.completed', displayId, data);
  }

  emitRewardReceived(displayId: string, data: RewardReceivedData) {
    return this.emit('reward.received', displayId, data);
  }

  emitMazeWalked(displayId: string, data: MazeWalkData) {
    return this.emit('maze.walked', displayId, data);
  }

  emitMazeUpdated(displayId: string, data: MazeWalkData) {
    return this.emit('maze.updated', displayId, data);
  }

  emitChestOpened(displayId: string, data: OpenedChest) {
    return this.emit('chest.opened', displayId, data);
  }

  emitQuestAccepted(displayId: string, data: QuestAcceptedData) {
    return this.emit('quest.accepted', displayId, data);
  }

  emitQuestProgressUpdated(displayId: string, data: QuestProgressUpdatedData) {
    return this.emit('quest.progress_updated', displayId, data);
  }

  emitQuestCompleted(displayId: string, data: QuestCompletedData) {
    return this.emit('quest.completed', displayId, data);
  }

  emitQuestRewardClaimed(displayId: string, data: QuestRewardClaimedData) {
    return this.emit('quest.reward_claimed', displayId, data);
  }

  emitQuestAbandoned(displayId: string, data: QuestAbandonedData) {
    return this.emit('quest.abandoned', displayId, data);
  }

  emitShopPurchaseCompleted(displayId: string, data: ShopPurchaseCompletedData) {
    return this.emit('shop.purchase_completed', displayId, data);
  }

  emitEquipmentChanged(displayId: string, data: EquipmentChangedData) {
    return this.emit('equipment.changed', displayId, data);
  }

  emitCardScanned(displayId: string, data: CardScannedData) {
    return this.emit('card.scanned', displayId, data);
  }

  emitSkillCast(displayId: string, data: SkillCastData) {
    return this.emit('skill.cast', displayId, data);
  }

  emitSkillFizzled(displayId: string, data: SkillFizzledData) {
    return this.emit('skill.fizzled', displayId, data);
  }

  emitAdventurerLevelUp(displayId: string, data: AdventurerLevelUpData) {
    return this.emit('adventurer.level_up', displayId, data);
  }

  emitAdventurerRankUp(displayId: string, data: AdventurerRankUpData) {
    return this.emit('adventurer.rank_up', displayId, data);
  }

  /** Quest definitions were edited; displays reload their quest board. */
  emitQuestsChanged() {
    return this.emit('quests.changed', 'all', {});
  }

  /** The catalog was edited; shop displays and the shop station reload it. */
  emitShopsChanged() {
    return this.emit('shops.changed', 'all', {});
  }

  /** An adventurer's merit or rank went up; leaderboards reload. */
  emitLeaderboardChanged() {
    return this.emit('leaderboard.changed', 'all', {});
  }

  /** Prizes or stock were edited; the prize station and its display reload. */
  emitPrizesChanged() {
    return this.emit('prizes.changed', 'all', {});
  }

  emitPrizeScanned<T>(displayId: string, data: T) {
    return this.emit('prize.scanned', displayId, data);
  }

  emitPrizePreviewed(displayId: string, data: PrizePreviewedData) {
    return this.emit('prize.previewed', displayId, data);
  }

  emitPrizeRedeemed<T>(displayId: string, data: T) {
    return this.emit('prize.redeemed', displayId, data);
  }

  emitStageChanged(data: StageChangedData) {
    return this.emit('stage.changed', 'all', data);
  }

  emitStatusViewed<T>(displayId: string, data: T) {
    return this.emit('status.viewed', displayId, data);
  }

  // Scan results mirrored to big screens, so adventurers see what the
  // staff phone shows (shop offers, guild quests and equipment)
  emitShopScanned<T>(displayId: string, data: T) {
    return this.emit('shop.scanned', displayId, data);
  }

  emitShopItemPreviewed(displayId: string, data: ShopItemPreviewedData) {
    return this.emit('shop.item_previewed', displayId, data);
  }

  emitGuildScanned<T>(displayId: string, data: T) {
    return this.emit('guild.scanned', displayId, data);
  }

  emitStationCleared(data: StationClearedData) {
    return this.emit('station.cleared', data.nodeId, data);
  }
}
