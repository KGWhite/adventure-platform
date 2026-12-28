import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { ChestsService } from '../chests/chests.service.js';
import { CredentialsService } from '../credentials/credentials.service.js';
import { EventsService } from '../events/events.service.js';
import { GoldService } from '../gold/gold.service.js';
import { InventoryService } from '../inventory/inventory.service.js';
import { ProgressionService } from '../progression/progression.service.js';
import { requireDatabase } from '../prisma/database-errors.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { PromotionsService } from '../promotions/promotions.service.js';
import type { RankSummary } from '../promotions/promotions.types.js';
import type {
  AcceptedQuestData,
  AcceptQuestDto,
  AdminQuestData,
  BossQuestProgress,
  ClaimRewardResult,
  GuildScanResult,
  PlayerQuestData,
  QuestData,
  QuestOffer,
  SaveQuestDto,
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
  rewardChest: false,
  enabled: true,
  requiredRank: null,
  perPersonLimit: null,
};

function toRankSummary(rank: RankSummary | null): RankSummary | null {
  return rank && { code: rank.code, name: rank.name, order: rank.order };
}

type QuestWithRank = Prisma.QuestGetPayload<{ include: { requiredRank: true } }>;

function toQuestData(quest: QuestWithRank): QuestData {
  const isConfirmed = quest.objectiveType === 'staff_confirm';
  return {
    id: quest.id,
    name: quest.title,
    title: quest.title,
    description: quest.description,
    objectiveType: isConfirmed ? 'staff_confirm' : 'defeat_boss',
    targetId: isConfirmed ? null : (quest.targetId ?? 'boss-01'),
    targetCount: quest.targetCount,
    rewardGold: quest.rewardGold,
    rewardMerit: quest.rewardMerit,
    rewardChest: quest.rewardChest,
    enabled: quest.enabled,
    requiredRank: toRankSummary(quest.requiredRank),
    perPersonLimit: quest.perPersonLimit,
  };
}

@Injectable()
export class QuestsService {
  private readonly logger = new Logger(QuestsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly credentialsService: CredentialsService,
    private readonly eventsService: EventsService,
    private readonly inventoryService: InventoryService,
    private readonly progressionService: ProgressionService,
    private readonly promotionsService: PromotionsService,
    private readonly goldService: GoldService,
    private readonly chestsService: ChestsService,
  ) {}

  /** Quests open for acceptance. The demo quest only stands in while the database is unreachable. */
  async findAll(): Promise<QuestData[]> {
    const quests = await this.prisma.quest
      .findMany({
        where: { enabled: true },
        orderBy: { createdAt: 'asc' },
        include: { requiredRank: true },
      })
      .catch(() => null);
    return quests ? quests.map(toQuestData) : [{ ...DEMO_QUEST }];
  }

  async findById(id: string): Promise<QuestData> {
    const quest = await this.prisma.quest
      .findUnique({ where: { id }, include: { requiredRank: true } })
      .then((found) => found && toQuestData(found))
      .catch(() => (id === DEMO_QUEST.id ? { ...DEMO_QUEST } : null));
    if (!quest) {
      throw new NotFoundException(`Quest with ID "${id}" not found`);
    }
    return quest;
  }

  /** Every quest, disabled ones included, for the admin console. */
  async findAllForAdmin(): Promise<AdminQuestData[]> {
    const quests = await requireDatabase(() =>
      this.prisma.quest.findMany({
        orderBy: { createdAt: 'asc' },
        include: {
          requiredRank: true,
          _count: {
            select: { playerQuests: { where: { status: { in: ['ACCEPTED', 'COMPLETED'] } } } },
          },
        },
      }),
    );
    return quests.map((quest) => ({
      ...toQuestData(quest),
      staffNote: quest.staffNote,
      activeCount: quest._count.playerQuests,
    }));
  }

  async createQuest(dto: SaveQuestDto): Promise<QuestData> {
    return this.saveQuest(dto, (data) =>
      this.prisma.quest.create({ data, include: { requiredRank: true } }),
    );
  }

  /**
   * Adventurers who already hold the quest keep their target count, and are
   * paid the reward set at the time they claim.
   */
  async updateQuest(id: string, dto: SaveQuestDto): Promise<QuestData> {
    return this.saveQuest(dto, async (data) => {
      if ((await this.prisma.quest.count({ where: { id } })) === 0) {
        throw new NotFoundException(`Quest with ID "${id}" not found`);
      }
      return this.prisma.quest.update({ where: { id }, data, include: { requiredRank: true } });
    });
  }

  private async saveQuest(
    { requiredRankCode, objectiveType, targetId, targetCount, staffNote, ...fields }: SaveQuestDto,
    write: (data: Prisma.QuestUncheckedCreateInput) => Promise<QuestWithRank>,
  ): Promise<QuestData> {
    const isConfirmed = objectiveType === 'staff_confirm';
    const objective = isConfirmed
      ? { objectiveType, targetId: null, targetCount: 1, staffNote: staffNote || null }
      : { objectiveType, targetId, targetCount, staffNote: null };
    const quest = await requireDatabase(async () => {
      const [boss, rank] = await Promise.all([
        isConfirmed ? null : this.prisma.boss.findUnique({ where: { id: targetId! } }),
        requiredRankCode
          ? this.prisma.rank.findUnique({ where: { code: requiredRankCode } })
          : null,
      ]);
      if (!isConfirmed && !boss) {
        throw new BadRequestException(`Boss "${targetId}" does not exist`);
      }
      if (requiredRankCode && !rank) {
        throw new BadRequestException(`Rank "${requiredRankCode}" does not exist`);
      }
      return write({
        ...fields,
        ...objective,
        rewardChest: fields.rewardChest ?? false,
        perPersonLimit: fields.perPersonLimit ?? null,
        requiredRankId: rank?.id ?? null,
      });
    });
    this.eventsService.emitQuestsChanged();
    return toQuestData(quest);
  }

  async findActivePlayerQuest(
    playerId: string,
    client: Prisma.TransactionClient = this.prisma,
  ): Promise<PlayerQuestData | null> {
    const active = await requireDatabase(() =>
      client.playerQuest.findFirst({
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

  async acceptQuest(dto: AcceptQuestDto): Promise<AcceptedQuestData> {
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

    // 3. Create PlayerQuest instance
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
      this.prisma.$transaction(async (tx) => {
        // One at a time per adventurer, so two counters cannot both pass the checks
        await this.inventoryService.lockPlayer(tx, newPq.playerId);
        // Scope limit: only 1 active quest at a time
        const existingActive = await this.findActivePlayerQuest(newPq.playerId, tx);
        if (existingActive) {
          throw new BadRequestException(
            `Adventurer already has an active quest "${existingActive.quest?.title || existingActive.questId}" (Status: ${existingActive.status})`,
          );
        }
        if (quest.perPersonLimit !== null) {
          const finished = await tx.playerQuest.count({
            where: { playerId: newPq.playerId, questId: quest.id, status: 'CLAIMED' },
          });
          if (finished >= quest.perPersonLimit) {
            throw new ConflictException({
              statusCode: 409,
              code: 'QUEST_LIMIT_REACHED',
              message: `這項委託每人最多完成 ${quest.perPersonLimit} 次。`,
            });
          }
        }
        await tx.playerQuest.create({
          data: {
            id: playerQuestId,
            playerId: newPq.playerId,
            questId: quest.id,
            progress: 0,
            targetCount: quest.targetCount,
            status: 'ACCEPTED',
            acceptedAt: new Date(newPq.acceptedAt),
          },
        });
      }),
    );

    // 4. Emit quest.accepted event
    this.eventsService.emitQuestAccepted('guild-01', {
      playerQuestId,
      questId: quest.id,
      playerId,
      playerName,
      questTitle: quest.title,
      targetCount: quest.targetCount,
    });

    this.logger.log(`Quest "${quest.title}" accepted by player ${playerId} (${playerName})`);
    return { ...newPq, staffNote: await this.findStaffNote(quest) };
  }

  /** Read separately, so the note never becomes part of public quest data. */
  private async findStaffNote(quest: QuestData | undefined): Promise<string | null> {
    if (quest?.objectiveType !== 'staff_confirm') return null;
    const found = await requireDatabase(() =>
      this.prisma.quest.findUnique({ where: { id: quest.id }, select: { staffNote: true } }),
    );
    return found?.staffNote ?? null;
  }

  /** Quests open for acceptance, marked where this adventurer has used them up. */
  private async findOffers(playerId: string): Promise<QuestOffer[]> {
    const [quests, finished] = await Promise.all([
      this.findAll(),
      requireDatabase(() =>
        this.prisma.playerQuest.groupBy({
          by: ['questId'],
          where: { playerId, status: 'CLAIMED' },
          _count: true,
        }),
      ),
    ]);
    const counts = new Map(finished.map((row) => [row.questId, row._count]));
    return quests.map((quest) => ({
      ...quest,
      limitReached:
        quest.perPersonLimit !== null && (counts.get(quest.id) ?? 0) >= quest.perPersonLimit,
    }));
  }

  /** Drops an unfinished quest without reward; its progress is lost. */
  async abandonQuest(playerQuestId: string): Promise<{ success: true }> {
    const playerQuest = await requireDatabase(async () => {
      const abandoned = await this.prisma.playerQuest.updateMany({
        where: { id: playerQuestId, status: 'ACCEPTED' },
        data: { status: 'ABANDONED' },
      });
      const current = await this.prisma.playerQuest.findUnique({ where: { id: playerQuestId } });
      if (!current) throw new NotFoundException(`Player quest "${playerQuestId}" not found`);
      if (abandoned.count === 0) {
        throw new ConflictException({
          statusCode: 409,
          code: 'QUEST_NOT_IN_PROGRESS',
          message: '這項委託已經完成或結束，不能放棄。',
        });
      }
      return current;
    });
    this.eventsService.emitQuestAbandoned('guild-01', {
      playerQuestId,
      questId: playerQuest.questId,
      playerId: playerQuest.playerId,
    });
    this.logger.log(`Player quest ${playerQuestId} abandoned`);
    return { success: true };
  }

  /**
   * Counts a won battle towards the adventurer's quest, inside the transaction
   * that saves the victory. Announce the returned quest once that is committed.
   */
  async onBossDefeated(
    tx: Prisma.TransactionClient,
    playerId: string,
    bossId: string,
  ): Promise<BossQuestProgress | null> {
    const active = await tx.playerQuest.findFirst({
      where: { playerId, status: 'ACCEPTED' },
      include: { quest: true },
    });
    if (!active || active.quest.objectiveType === 'staff_confirm') return null;

    // Handles canonical aliases: 'boss-01' <-> 'black-knight'
    const canonical = (id: string | null) => (!id || id === 'black-knight' ? 'boss-01' : id);
    if (canonical(active.quest.targetId) !== canonical(bossId)) return null;

    const progress = active.progress + 1;
    const completed = progress >= active.targetCount;
    // Matches nothing if the quest was abandoned in the meantime
    const { count } = await tx.playerQuest.updateMany({
      where: { id: active.id, status: 'ACCEPTED' },
      data: { progress, ...(completed && { status: 'COMPLETED', completedAt: new Date() }) },
    });
    if (count === 0) return null;

    return {
      playerQuestId: active.id,
      questId: active.questId,
      playerId,
      progress,
      targetCount: active.targetCount,
      completed,
    };
  }

  announceBossProgress({ completed, ...progress }: BossQuestProgress, bossId: string) {
    if (completed) {
      this.eventsService.emitQuestCompleted('guild-01', { ...progress, bossId });
      this.logger.log(`Quest ${progress.questId} completed by player ${progress.playerId}`);
    } else {
      this.eventsService.emitQuestProgressUpdated('guild-01', progress);
    }
  }

  /** Pays out a completed quest at the guild counter. */
  async claimReward(playerQuestId: string, operatorId: string): Promise<ClaimRewardResult> {
    return this.payReward(playerQuestId, operatorId, async (tx) => {
      // Of several concurrent claims only one matches COMPLETED
      const { count } = await tx.playerQuest.updateMany({
        where: { id: playerQuestId, status: 'COMPLETED' },
        data: { status: 'CLAIMED', claimedAt: new Date() },
      });
      return count > 0;
    });
  }

  /** A staff member saw the goal met: finishes the quest and pays it in one step. */
  async confirmQuest(playerQuestId: string, operatorId: string): Promise<ClaimRewardResult> {
    return this.payReward(playerQuestId, operatorId, async (tx) => {
      const current = await tx.playerQuest.findUnique({
        where: { id: playerQuestId },
        include: { quest: true },
      });
      if (current && current.quest.objectiveType !== 'staff_confirm') {
        throw new BadRequestException('This quest is not confirmed by staff');
      }
      const now = new Date();
      const { count } = await tx.playerQuest.updateMany({
        where: { id: playerQuestId, status: 'ACCEPTED' },
        data: {
          status: 'CLAIMED',
          progress: current?.targetCount,
          completedAt: now,
          claimedAt: now,
          confirmedBy: operatorId,
        },
      });
      return count > 0;
    });
  }

  /**
   * Closes the quest and pays it out once. The database decides: the status change,
   * payout and ledger entry share one transaction, so a failed write leaves
   * the quest claimable and nothing is reported or broadcast as paid.
   */
  private async payReward(
    playerQuestId: string,
    operatorId: string,
    close: (tx: Prisma.TransactionClient) => Promise<boolean>,
  ): Promise<ClaimRewardResult> {
    const { playerQuest, player, levelUp, chestId, alreadyClaimed } = await requireDatabase(() =>
      this.prisma.$transaction(async (tx) => {
        const closed = await close(tx);
        const current = await tx.playerQuest.findUnique({
          where: { id: playerQuestId },
          include: { quest: true, player: true },
        });
        if (!current) {
          throw new NotFoundException(`Player quest "${playerQuestId}" not found`);
        }
        // Claimed again, for example because the first answer got lost
        if (!closed && current.status === 'CLAIMED') {
          return {
            playerQuest: current,
            player: current.player,
            levelUp: null,
            chestId: null,
            alreadyClaimed: true,
          };
        }
        if (!closed) {
          throw new BadRequestException(
            current.status === 'ABANDONED'
              ? 'Quest has been abandoned'
              : 'Quest objective has not been achieved yet',
          );
        }

        const { quest } = current;
        await this.goldService.change(tx, {
          adventurerId: current.playerId,
          amount: quest.rewardGold,
          sourceType: 'QUEST_REWARD',
          sourceId: playerQuestId,
          note: quest.title,
          operatorId,
        });
        const profile = await tx.adventurerProfile.update({
          where: { id: current.playerId },
          data: { merit: { increment: quest.rewardMerit } },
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
        const chest = quest.rewardChest
          ? await this.chestsService.award(tx, current.playerId, 'QUEST_REWARD', playerQuestId)
          : null;
        return {
          playerQuest: current,
          player: profile,
          levelUp: reached,
          chestId: chest,
          alreadyClaimed: false,
        };
      }),
    );

    const { rewardGold, rewardMerit } = playerQuest.quest;
    if (!alreadyClaimed) {
      this.eventsService.emitQuestRewardClaimed('guild-01', {
        playerQuestId,
        questId: playerQuest.questId,
        playerId: player.id,
        rewardGold,
        rewardMerit,
        rewardChest: chestId !== null,
      });
      this.eventsService.emitLeaderboardChanged();
      this.logger.log(
        `Quest reward claimed for ${playerQuestId}: +${rewardGold} Gold, +${rewardMerit} Merit`,
      );
    }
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
      alreadyClaimed,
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
      reward: { gold: rewardGold, merit: rewardMerit, chestId },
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
    const availableQuests = await this.findOffers(player.id);
    const staffNote = await this.findStaffNote(activeQuest?.quest);

    // 4. Load inventory; in-memory demo players have none
    const inventory = await this.inventoryService.getInventory(player.id).catch(() => null);

    const promotion = await this.promotionsService.getStatus(player.id);
    const chestIds = await this.chestsService.findUnopened(player.id);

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
      staffNote,
      availableQuests,
      inventory,
      chestIds,
      promotion,
      rankUp: null,
    };

    // Mirror the counter view (status, quests, equipment) to the guild display
    // Events are public, so they must not carry the card token or the staff note
    const { credentialValue: _token, ...publicPlayer } = result.player;
    const { staffNote: _note, ...publicResult } = result;
    this.eventsService.emitGuildScanned(displayId, { ...publicResult, player: publicPlayer });
    result.rankUp = await this.promotionsService.celebratePending(player.id, displayId);
    return result;
  }
}
