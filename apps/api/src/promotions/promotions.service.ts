import {
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import {
  type Prisma,
  PromotionRequestStatus,
  type Rank,
  Role,
} from '@prisma/client';
import type { RequestUser } from '../auth/decorators/current-user.decorator.js';
import { EventsService } from '../events/events.service.js';
import {
  isUniqueViolation,
  requireDatabase,
} from '../prisma/database-errors.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type {
  PromotionExam,
  PromotionResult,
  PromotionStatus,
  RankSummary,
  RankUpData,
  SubmitPromotionDto,
} from './promotions.types.js';

const LIST_LIMIT = 100;

const toRankSummary = ({ code, name, order }: Rank): RankSummary => ({
  code,
  name,
  order,
});

const conflict = (code: string, message: string) =>
  new ConflictException({ statusCode: 409, code, message });

/** Admins, and staff accounts marked as guild manager, may review promotions. */
export function canApprovePromotions(operator: RequestUser): boolean {
  return (
    operator.role === Role.ADMIN ||
    (operator.role === Role.STAFF && operator.isGuildManager)
  );
}

@Injectable()
export class PromotionsService {
  private readonly logger = new Logger(PromotionsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly eventsService: EventsService,
  ) {}

  /** null when the adventurer is not in the database. */
  async getStatus(adventurerId: string): Promise<PromotionStatus | null> {
    return this.findStatus({ id: adventurerId });
  }

  async getOwnStatus(userId: string): Promise<PromotionStatus> {
    const status = await this.findStatus({ userId });
    if (!status) throw new NotFoundException('Adventurer not found');
    return status;
  }

  private findStatus(
    where: Prisma.AdventurerProfileWhereUniqueInput,
  ): Promise<PromotionStatus | null> {
    return requireDatabase(async () => {
      const profile = await this.prisma.adventurerProfile.findUnique({
        where,
        include: {
          currentRank: true,
          promotionRequests: {
            where: { status: 'PENDING' },
            include: { requester: { select: { username: true } } },
          },
          examPasses: { select: { rankId: true } },
        },
      });
      if (!profile) return null;

      const nextRank = await this.findNextRank(
        this.prisma,
        profile.currentRank,
      );
      const pending = profile.promotionRequests[0];
      return {
        rank: toRankSummary(profile.currentRank),
        nextRank: nextRank && {
          ...toRankSummary(nextRank),
          promotionThreshold: nextRank.promotionThreshold,
        },
        exam: nextRank && {
          required: nextRank.examRequired,
          passed: profile.examPasses.some(
            (pass) => pass.rankId === nextRank.id,
          ),
          hp: nextRank.examHp,
          turnLimit: nextRank.examTurnLimit,
        },
        pendingRequest: pending
          ? {
              id: pending.id,
              requestedBy: pending.requester?.username ?? null,
              createdAt: pending.createdAt.toISOString(),
            }
          : null,
      };
    });
  }

  /** The exam the adventurer may take now; refuses when there is none. */
  async findExam(adventurerId: string): Promise<PromotionExam> {
    return requireDatabase(async () => {
      const profile = await this.prisma.adventurerProfile.findUnique({
        where: { id: adventurerId },
        include: {
          currentRank: true,
          examPasses: true,
          promotionRequests: { where: { status: 'PENDING' } },
        },
      });
      if (!profile) throw new NotFoundException('Adventurer not found');

      const rank = await this.findEligibleRank(this.prisma, profile);
      if (!rank.examRequired) {
        throw conflict('EXAM_NOT_REQUIRED', `晉升 ${rank.name} 不需要考核。`);
      }
      if (profile.promotionRequests.length > 0) {
        throw conflict('PROMOTION_PENDING', '這位冒險者已有待審的晉升申請。');
      }
      if (profile.examPasses.some((pass) => pass.rankId === rank.id)) {
        throw conflict('EXAM_PASSED', '已經通過考核，請到公會櫃台申請晉升。');
      }
      return {
        rankId: rank.id,
        rank: toRankSummary(rank),
        hp: rank.examHp,
        turnLimit: rank.examTurnLimit,
      };
    });
  }

  /** Safe to repeat; the first pass is kept. */
  async recordExamPass(
    adventurerId: string,
    rankId: string,
    turnsUsed: number,
  ): Promise<void> {
    await requireDatabase(() =>
      this.prisma.promotionExamPass.upsert({
        where: { adventurerId_rankId: { adventurerId, rankId } },
        update: {},
        create: { adventurerId, rankId, turnsUsed },
      }),
    );
  }

  async submit(
    dto: SubmitPromotionDto,
    operator: RequestUser,
  ): Promise<PromotionResult> {
    if (dto.approve) this.assertCanApprove(operator);

    const rankUp = await requireDatabase(() =>
      this.prisma.$transaction(async (tx) => {
        const profile = await tx.adventurerProfile.findUnique({
          where: { id: dto.adventurerId },
          include: { currentRank: true, examPasses: true },
        });
        if (!profile) throw new NotFoundException('Adventurer not found');

        const nextRank = await this.findEligibleRank(tx, profile);
        const needsExam =
          nextRank.examRequired &&
          !profile.examPasses.some((pass) => pass.rankId === nextRank.id);
        const examWaiverReason =
          (needsExam && dto.examWaiverReason?.trim()) || null;
        if (needsExam && !examWaiverReason) {
          throw conflict(
            'EXAM_REQUIRED',
            `晉升 ${nextRank.name} 前，需要先通過晉升考核。`,
          );
        }
        if (examWaiverReason) this.assertCanApprove(operator);

        const request = await tx.promotionRequest.create({
          data: {
            adventurerId: profile.id,
            fromRankId: profile.currentRankId,
            toRankId: nextRank.id,
            requestedBy: operator.id,
            examWaiverReason,
          },
        });
        return dto.approve
          ? this.approveIn(tx, request.id, operator, dto.displayId)
          : null;
      }),
    ).catch((error) => {
      if (isUniqueViolation(error, 'adventurerId')) {
        throw conflict('PROMOTION_PENDING', '這位冒險者已有待審的晉升申請。');
      }
      throw error;
    });

    return this.finish(dto.adventurerId, rankUp, dto.displayId);
  }

  async approve(
    id: string,
    operator: RequestUser,
    displayId?: string,
  ): Promise<PromotionResult> {
    this.assertCanApprove(operator);
    const rankUp = await requireDatabase(() =>
      this.prisma.$transaction((tx) =>
        this.approveIn(tx, id, operator, displayId),
      ),
    );
    return this.finish(rankUp.playerId, rankUp, displayId);
  }

  async reject(
    id: string,
    operator: RequestUser,
    note?: string,
  ): Promise<PromotionResult> {
    this.assertCanApprove(operator);
    const request = await requireDatabase(() =>
      this.prisma.$transaction((tx) =>
        this.review(tx, id, operator, {
          status: 'REJECTED',
          reviewNote: note?.trim() || null,
        }),
      ),
    );
    return this.finish(request.adventurerId, null);
  }

  async list(status?: PromotionRequestStatus) {
    const requests = await requireDatabase(() =>
      this.prisma.promotionRequest.findMany({
        where: { status },
        orderBy: { createdAt: 'desc' },
        take: LIST_LIMIT,
        include: {
          adventurer: { select: { id: true, displayName: true, merit: true } },
          fromRank: true,
          toRank: true,
          requester: { select: { username: true } },
          reviewer: { select: { username: true } },
        },
      }),
    );
    return requests.map((request) => ({
      id: request.id,
      status: request.status,
      adventurer: request.adventurer,
      fromRank: toRankSummary(request.fromRank),
      toRank: toRankSummary(request.toRank),
      requestedBy: request.requester?.username ?? null,
      reviewedBy: request.reviewer?.username ?? null,
      reviewNote: request.reviewNote,
      examWaiverReason: request.examWaiverReason,
      createdAt: request.createdAt.toISOString(),
      reviewedAt: request.reviewedAt?.toISOString() ?? null,
    }));
  }

  /**
   * Plays the ceremony of a promotion approved while the adventurer was away.
   * Several promotions are shown as one; each is shown only once.
   */
  async celebratePending(
    adventurerId: string,
    displayId: string,
  ): Promise<RankUpData | null> {
    const rankUp = await requireDatabase(() =>
      this.prisma.$transaction(async (tx) => {
        const where = {
          adventurerId,
          status: 'APPROVED',
          celebratedAt: null,
        } as const;
        const requests = await tx.promotionRequest.findMany({
          where,
          orderBy: { toRank: { order: 'asc' } },
          include: { adventurer: true, fromRank: true, toRank: true },
        });
        if (requests.length === 0) return null;
        const marked = await tx.promotionRequest.updateMany({
          where,
          data: { celebratedAt: new Date() },
        });
        if (marked.count === 0) return null;

        const last = requests[requests.length - 1];
        return this.toRankUp(
          tx,
          last.adventurer,
          requests[0].fromRank,
          last.toRank,
        );
      }),
    );
    if (rankUp) await this.announce(rankUp, displayId);
    return rankUp;
  }

  private assertCanApprove(operator: RequestUser) {
    if (!canApprovePromotions(operator)) {
      throw new ForbiddenException({
        statusCode: 403,
        code: 'GUILD_MANAGER_REQUIRED',
        message: '只有公會管理員可以審核晉升。',
      });
    }
  }

  private findNextRank(client: Prisma.TransactionClient, rank: Rank) {
    return client.rank.findFirst({
      where: { order: { gt: rank.order } },
      orderBy: { order: 'asc' },
    });
  }

  /** The next rank, once the adventurer has enough merit for it. */
  private async findEligibleRank(
    client: Prisma.TransactionClient,
    profile: { currentRank: Rank; merit: number },
  ): Promise<Rank> {
    const nextRank = await this.findNextRank(client, profile.currentRank);
    if (!nextRank) throw conflict('MAX_RANK', '已經是最高階級。');
    if (profile.merit < nextRank.promotionThreshold) {
      throw conflict(
        'MERIT_TOO_LOW',
        `晉升 ${nextRank.name} 需要 ${nextRank.promotionThreshold} 功績，目前為 ${profile.merit}。`,
      );
    }
    return nextRank;
  }

  /** Closes a pending request. Of several concurrent reviews only one succeeds. */
  private async review(
    tx: Prisma.TransactionClient,
    id: string,
    operator: RequestUser,
    data: Prisma.PromotionRequestUpdateManyMutationInput,
  ) {
    const reviewed = await tx.promotionRequest.updateMany({
      where: { id, status: 'PENDING' },
      data: {
        ...data,
        reviewedBy: operator.id,
        reviewedAt: new Date(),
      } as Prisma.PromotionRequestUncheckedUpdateManyInput,
    });
    const request = await tx.promotionRequest.findUnique({
      where: { id },
      include: { adventurer: true, fromRank: true, toRank: true },
    });
    if (!request) throw new NotFoundException('Promotion request not found');
    if (reviewed.count === 0) {
      throw conflict(
        'PROMOTION_ALREADY_REVIEWED',
        '這筆晉升申請已經審核過了。',
      );
    }
    return request;
  }

  private async approveIn(
    tx: Prisma.TransactionClient,
    id: string,
    operator: RequestUser,
    displayId?: string,
  ): Promise<RankUpData> {
    const request = await this.review(tx, id, operator, {
      status: 'APPROVED',
      celebratedAt: displayId ? new Date() : null,
    });
    const promoted = await tx.adventurerProfile.updateMany({
      where: {
        id: request.adventurerId,
        currentRankId: request.fromRankId,
        merit: { gte: request.toRank.promotionThreshold },
      },
      data: { currentRankId: request.toRankId },
    });
    if (promoted.count === 0) {
      throw conflict(
        'PROMOTION_OUTDATED',
        '冒險者的階級或功績已變動，請退回後重新申請。',
      );
    }
    return this.toRankUp(
      tx,
      request.adventurer,
      request.fromRank,
      request.toRank,
    );
  }

  private async toRankUp(
    tx: Prisma.TransactionClient,
    adventurer: { id: string; displayName: string },
    fromRank: Rank,
    toRank: Rank,
  ): Promise<RankUpData> {
    const unlocked = await tx.shopItem.findMany({
      where: {
        enabled: true,
        shop: { enabled: true },
        item: { enabled: true },
        requiredRank: { order: { gt: fromRank.order, lte: toRank.order } },
      },
      orderBy: { sortOrder: 'asc' },
      include: { item: true },
    });
    return {
      playerId: adventurer.id,
      playerName: adventurer.displayName,
      fromRank: toRankSummary(fromRank),
      toRank: toRankSummary(toRank),
      unlockedItems: unlocked.map(({ item }) => ({
        id: item.id,
        name: item.name,
      })),
    };
  }

  private async finish(
    adventurerId: string,
    rankUp: RankUpData | null,
    displayId?: string,
  ): Promise<PromotionResult> {
    if (rankUp) this.eventsService.emitLeaderboardChanged();
    const promotion = (await this.getStatus(adventurerId))!;
    if (rankUp && displayId) await this.announce(rankUp, displayId, promotion);
    return { promotion, rankUp };
  }

  private async announce(
    rankUp: RankUpData,
    displayId: string,
    promotion?: PromotionStatus,
  ) {
    this.eventsService.emitAdventurerRankUp(displayId, {
      ...rankUp,
      promotion: promotion ?? (await this.getStatus(rankUp.playerId))!,
    });
    this.logger.log(
      `${rankUp.playerName} ranked up ${rankUp.fromRank.code} -> ${rankUp.toRank.code}`,
    );
  }
}
