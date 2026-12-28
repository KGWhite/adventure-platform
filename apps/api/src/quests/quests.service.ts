import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { CredentialsService } from '../credentials/credentials.service.js';
import { EventsService } from '../events/events.service.js';
import { InventoryService } from '../inventory/inventory.service.js';
import { ProgressionService } from '../progression/progression.service.js';
import { requireDatabase } from '../prisma/database-errors.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { PromotionsService } from '../promotions/promotions.service.js';
import type { RankSummary } from '../promotions/promotions.types.js';
import type {
  AcceptQuestDto,
  ClaimRewardResult,
  GuildScanResult,
  PlayerQuestData,
  QuestData,
} from './quests.types.js';

const DEMO_QUEST: QuestData = {
  id: 'quest-defeat-black-knight',
  name: '討伐黑騎士 (Defeat the Black Knight)',
  title: '討伐黑騎士 (Defeat the Black Knight)',
  description: '前往 Boss 之間，擊敗作惡多端的黑騎士，證明冒險者的實力。',
  objectiveType: 'defeat_boss',
  targetId: 'boss-01',
  targetCount: 1,
  rewardGold: 200,
  rewardMerit: 20,
  enabled: true,
  requiredRank: null,
};

function toRankSummary(rank: RankSummary | null): RankSummary | null {
  return rank && { code: rank.code, name: rank.name, order: rank.order };
}

@Injectable()
export class QuestsService {
  private readonly logger = new Logger(QuestsService.name);
  private readonly inMemoryQuests = new Map<string, QuestData>([
    [DEMO_QUEST.id, { ...DEMO_QUEST }],
  ]);

  constructor(
    private readonly prisma: PrismaService,
    private readonly credentialsService: CredentialsService,
    private readonly eventsService: EventsService,
    private readonly inventoryService: InventoryService,
    private readonly progressionService: ProgressionService,
    private readonly promotionsService: PromotionsService,
  ) {}

  async findAll(): Promise<QuestData[]> {
    try {
      const dbQuests = await (this.prisma as any).quest?.findMany?.({
        where: { enabled: true },
        orderBy: { createdAt: 'asc' },
        include: { requiredRank: true },
      });
      if (dbQuests && dbQuests.length > 0) {
        return dbQuests.map((q: any) => ({
          id: q.id,
          name: q.title,
          title: q.title,
          description: q.description,
          objectiveType: (q.objectiveType as 'defeat_boss') || 'defeat_boss',
          targetId: q.targetId || 'boss-01',
          targetCount: q.targetCount ?? 1,
          rewardGold: q.rewardGold ?? 200,
          rewardMerit: q.rewardMerit ?? q.meritReward ?? 20,
          enabled: q.enabled,
          requiredRank: toRankSummary(q.requiredRank),
        }));
      }
    } catch {
      // Fallback
    }

    return Array.from(this.inMemoryQuests.values()).filter((q) => q.enabled);
  }

  async findById(id: string): Promise<QuestData> {
    try {
      const dbQuest = await (this.prisma as any).quest?.findUnique?.({
        where: { id },
        include: { requiredRank: true },
      });
      if (dbQuest) {
        return {
          id: dbQuest.id,
          name: dbQuest.title,
          title: dbQuest.title,
          description: dbQuest.description,
          objectiveType: (dbQuest.objectiveType as 'defeat_boss') || 'defeat_boss',
          targetId: dbQuest.targetId || 'boss-01',
          targetCount: dbQuest.targetCount ?? 1,
          rewardGold: dbQuest.rewardGold ?? 200,
          rewardMerit: dbQuest.rewardMerit ?? dbQuest.meritReward ?? 20,
          enabled: dbQuest.enabled,
          requiredRank: toRankSummary(dbQuest.requiredRank),
        };
      }
    } catch {
      // Fallback
    }

    const quest = this.inMemoryQuests.get(id);
    if (!quest) {
      if (id === 'quest-defeat-black-knight') {
        return { ...DEMO_QUEST };
      }
      throw new NotFoundException(`Quest with ID "${id}" not found`);
    }
    return { ...quest };
  }

  async findActivePlayerQuest(playerId: string): Promise<PlayerQuestData | null> {
    const active = await requireDatabase(() =>
      this.prisma.playerQuest.findFirst({
        where: { playerId, status: { in: ['ACCEPTED', 'COMPLETED'] } },
      }),
    );
    if (!active) return null;

    return {
      id: active.id,
      playerId: active.playerId,
      questId: active.questId,
      quest: await this.findById(active.questId),
      progress: active.progress,
      targetCount: active.targetCount,
      status: active.status.toLowerCase() as 'accepted' | 'completed',
      acceptedAt: active.acceptedAt.toISOString(),
      completedAt: active.completedAt?.toISOString() ?? null,
      claimedAt: active.claimedAt?.toISOString() ?? null,
    };
  }

  async acceptQuest(dto: AcceptQuestDto): Promise<PlayerQuestData> {
    // 1. Resolve player
    let playerId = dto.playerId;
    let playerName = 'Adventurer';

    if (dto.credentialValue) {
      const resolved = await this.credentialsService.resolvePlayerByCredential(
        dto.credentialValue,
      );
      playerId = resolved.id;
      playerName = resolved.name;
    }

    if (!playerId) {
      throw new BadRequestException('Either credentialValue or playerId must be provided');
    }

    // 2. Validate quest
    const quest = await this.findById(dto.questId);
    if (!quest.enabled) {
      throw new BadRequestException(`Quest "${dto.questId}" is not enabled`);
    }

    if (quest.requiredRank) {
      const status = await this.promotionsService.getStatus(playerId);
      if (!status || status.rank.order < quest.requiredRank.order) {
        throw new ConflictException({
          statusCode: 409,
          code: 'RANK_REQUIRED',
          message: `這項委託需要 ${quest.requiredRank.name} 以上才能接取。`,
        });
      }
    }

    // 3. Check existing active quest (Scope limit: only 1 active quest at a time)
    const existingActive = await this.findActivePlayerQuest(playerId);
    if (existingActive) {
      throw new BadRequestException(
        `Adventurer already has an active quest "${existingActive.quest?.title || existingActive.questId}" (Status: ${existingActive.status})`,
      );
    }

    // 4. Create PlayerQuest instance
    const playerQuestId = `pq-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    const newPq: PlayerQuestData = {
      id: playerQuestId,
      playerId,
      playerName,
      questId: quest.id,
      quest,
      progress: 0,
      targetCount: quest.targetCount,
      status: 'accepted',
      acceptedAt: new Date().toISOString(),
      completedAt: null,
      claimedAt: null,
    };

    // An unsaved quest could never be completed or claimed, so fail instead
    await requireDatabase(() =>
      this.prisma.playerQuest.create({
        data: {
          id: playerQuestId,
          playerId,
          questId: quest.id,
          progress: 0,
          targetCount: quest.targetCount,
          status: 'ACCEPTED',
          acceptedAt: new Date(newPq.acceptedAt),
        },
      }),
    );

    // 5. Emit quest.accepted event
    this.eventsService.emitQuestAccepted('guild-01', {
      playerQuestId,
      questId: quest.id,
      playerId,
      playerName,
      questTitle: quest.title,
      targetCount: quest.targetCount,
    });

    this.logger.log(`Quest "${quest.title}" accepted by player ${playerId} (${playerName})`);
    return { ...newPq };
  }

  /** Throws when progress cannot be saved, so the caller can retry. */
  async onBossDefeated(playerId: string, bossId: string): Promise<PlayerQuestData | null> {
    // 1. Find active quest
    const activeQuest = await this.findActivePlayerQuest(playerId);
    if (!activeQuest || activeQuest.status !== 'accepted') {
      return null;
    }

    const quest = activeQuest.quest || (await this.findById(activeQuest.questId));
    if (quest.objectiveType !== 'defeat_boss') {
      return null;
    }

    // 2. Validate targetId matches bossId
    // Handles canonical aliases: 'boss-01' <-> 'black-knight'
    const isTargetMatch =
      quest.targetId === bossId ||
      (quest.targetId === 'boss-01' && bossId === 'black-knight') ||
      (quest.targetId === 'black-knight' && bossId === 'boss-01');

    if (!isTargetMatch) {
      this.logger.log(
        `Defeated boss ${bossId} does not match quest target ${quest.targetId} for player ${playerId}`,
      );
      return null;
    }

    // 3. Advance progress; save before announcing it
    activeQuest.progress += 1;
    const completed = activeQuest.progress >= activeQuest.targetCount;
    if (completed) {
      activeQuest.status = 'completed';
      activeQuest.completedAt = new Date().toISOString();
    }
    await this.prisma.playerQuest.update({
      where: { id: activeQuest.id },
      data: {
        progress: activeQuest.progress,
        ...(completed && {
          status: 'COMPLETED' as const,
          completedAt: new Date(activeQuest.completedAt!),
        }),
      },
    });

    const progressEvent = {
      playerQuestId: activeQuest.id,
      questId: activeQuest.questId,
      playerId,
      progress: activeQuest.progress,
      targetCount: activeQuest.targetCount,
    };
    if (completed) {
      this.eventsService.emitQuestCompleted('guild-01', { ...progressEvent, bossId });
      this.logger.log(`Quest "${quest.title}" completed by player ${playerId}!`);
    } else {
      this.eventsService.emitQuestProgressUpdated('guild-01', progressEvent);
    }

    return { ...activeQuest };
  }

  /**
   * Pays out a completed quest once. The database decides: the status change,
   * payout and ledger entry share one transaction, so a failed write leaves
   * the quest claimable and nothing is reported or broadcast as paid.
   */
  async claimReward(playerQuestId: string): Promise<ClaimRewardResult> {
    const { playerQuest, player, levelUp } = await requireDatabase(() =>
      this.prisma.$transaction(async (tx) => {
        // Of several concurrent claims only one matches COMPLETED
        const claimed = await tx.playerQuest.updateMany({
          where: { id: playerQuestId, status: 'COMPLETED' },
          data: { status: 'CLAIMED', claimedAt: new Date() },
        });
        const current = await tx.playerQuest.findUnique({
          where: { id: playerQuestId },
          include: { quest: true },
        });
        if (!current) {
          throw new NotFoundException(`Player quest "${playerQuestId}" not found`);
        }
        if (claimed.count === 0) {
          throw new BadRequestException(
            current.status === 'CLAIMED'
              ? 'Quest reward has already been claimed'
              : 'Quest objective has not been achieved yet',
          );
        }

        const { quest } = current;
        const profile = await tx.adventurerProfile.update({
          where: { id: current.playerId },
          data: {
            gold: { increment: quest.rewardGold },
            merit: { increment: quest.rewardMerit },
          },
        });
        await tx.meritLedger.create({
          data: {
            adventurerId: current.playerId,
            amount: quest.rewardMerit,
            reason: `公會任務達成獎勵：${quest.title}`,
            sourceType: 'QUEST_REWARD',
            sourceId: playerQuestId,
          },
        });

        // Merit drives the adventurer level
        const reached = await this.progressionService.syncLevel(current.playerId, tx);
        return { playerQuest: current, player: profile, levelUp: reached };
      }),
    );

    const { rewardGold, rewardMerit } = playerQuest.quest;
    this.eventsService.emitQuestRewardClaimed('guild-01', {
      playerQuestId,
      questId: playerQuest.questId,
      playerId: player.id,
      rewardGold,
      rewardMerit,
    });
    this.logger.log(
      `Quest reward claimed for ${playerQuestId}: +${rewardGold} Gold, +${rewardMerit} Merit`,
    );
    if (levelUp) {
      this.progressionService.emitLevelUp(
        'guild-01',
        { id: player.id, name: player.displayName },
        levelUp,
        'QUEST_REWARD',
      );
    }

    return {
      success: true,
      playerQuest: {
        id: playerQuest.id,
        playerId: playerQuest.playerId,
        questId: playerQuest.questId,
        quest: await this.findById(playerQuest.questId),
        progress: playerQuest.progress,
        targetCount: playerQuest.targetCount,
        status: 'claimed',
        acceptedAt: playerQuest.acceptedAt.toISOString(),
        completedAt: playerQuest.completedAt?.toISOString() ?? null,
        claimedAt: playerQuest.claimedAt?.toISOString() ?? null,
      },
      reward: { gold: rewardGold, merit: rewardMerit },
      levelUp,
      player: {
        id: player.id,
        name: player.displayName,
        gold: player.gold,
        merit: player.merit,
      },
    };
  }

  async scanGuild(credentialValue: string, displayId = 'guild-01'): Promise<GuildScanResult> {
    // 1. Resolve player identity
    const player = await this.credentialsService.resolvePlayerByCredential(
      credentialValue,
    );

    // 2. Find active quest
    const activeQuest = await this.findActivePlayerQuest(player.id);

    // 3. Find available quests
    const availableQuests = await this.findAll();

    // 4. Load inventory; in-memory demo players have none
    const inventory = await this.inventoryService.getInventory(player.id).catch(() => null);

    const promotion = await this.promotionsService.getStatus(player.id);

    // 5. Emit player.scanned to Guild display
    this.eventsService.emitPlayerScanned(displayId, {
      player: {
        id: player.id,
        name: player.name,
        rank: player.rank,
        level: player.level,
        hp: player.hp,
        maxHp: player.maxHp,
        gold: player.gold,
        merit: player.merit,
        credentialValue: player.credentialValue,
      },
    });

    const result: GuildScanResult = {
      player: {
        id: player.id,
        name: player.name,
        level: player.level,
        hp: player.hp,
        maxHp: player.maxHp,
        gold: player.gold,
        merit: player.merit,
        rank: player.rank,
        credentialValue: player.credentialValue,
      },
      activeQuest,
      availableQuests,
      inventory,
      promotion,
      rankUp: null,
    };

    // Mirror the counter view (status, quests, equipment) to the guild display
    this.eventsService.emitGuildScanned(displayId, result);
    result.rankUp = await this.promotionsService.celebratePending(player.id, displayId);
    return result;
  }
}
