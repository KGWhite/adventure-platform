import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import type { RequestUser } from '../auth/decorators/current-user.decorator.js';
import { EventsService } from '../events/events.service.js';
import { GoldService } from '../gold/gold.service.js';
import { requireDatabase } from '../prisma/database-errors.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { toPrizeView } from './prizes.service.js';
import {
  type AdminPrizeView,
  type AdminRedemptionView,
  type CreatePrizeDto,
  MAX_PRIZE_STOCK,
  type SavePrizeDto,
} from './prizes.types.js';

const LIST_LIMIT = 200;

const PRIZE_DETAILS = {
  requiredRank: true,
  _count: { select: { redemptions: { where: { cancelledAt: null } } } },
} satisfies Prisma.PrizeInclude;

const REDEMPTION_DETAILS = {
  adventurer: { select: { displayName: true } },
  redeemedBy: { select: { username: true } },
  cancelledBy: { select: { username: true } },
} satisfies Prisma.PrizeRedemptionInclude;

function toAdminView(
  prize: Prisma.PrizeGetPayload<{ include: typeof PRIZE_DETAILS }>,
): AdminPrizeView {
  return {
    ...toPrizeView(prize),
    sortOrder: prize.sortOrder,
    enabled: prize.enabled,
    redeemedCount: prize._count.redemptions,
  };
}

function toRedemptionView(
  redemption: Prisma.PrizeRedemptionGetPayload<{ include: typeof REDEMPTION_DETAILS }>,
): AdminRedemptionView {
  return {
    id: redemption.id,
    prizeName: redemption.prizeName,
    price: redemption.price,
    createdAt: redemption.createdAt.toISOString(),
    cancelledAt: redemption.cancelledAt?.toISOString() ?? null,
    adventurerName: redemption.adventurer.displayName,
    redeemedBy: redemption.redeemedBy?.username ?? null,
    cancelledBy: redemption.cancelledBy?.username ?? null,
  };
}

/** Prize, stock and redemption record management for the admin console. */
@Injectable()
export class PrizesAdminService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly eventsService: EventsService,
    private readonly goldService: GoldService,
  ) {}

  async findAll(): Promise<AdminPrizeView[]> {
    const prizes = await requireDatabase(() =>
      this.prisma.prize.findMany({
        include: PRIZE_DETAILS,
        orderBy: [{ sortOrder: 'asc' }, { id: 'asc' }],
      }),
    );
    return prizes.map(toAdminView);
  }

  async create({ stock, ...dto }: CreatePrizeDto): Promise<AdminPrizeView> {
    const prize = await requireDatabase(async () =>
      this.prisma.prize.create({
        data: { ...(await this.toData(dto)), stock },
        include: PRIZE_DETAILS,
      }),
    );
    this.eventsService.emitPrizesChanged();
    return toAdminView(prize);
  }

  /** Stock is left alone: prizes may be handed over while the form is open. */
  async update(id: string, dto: SavePrizeDto): Promise<AdminPrizeView> {
    const prize = await requireDatabase(async () => {
      await this.assertPrizeExists(id);
      return this.prisma.prize.update({
        where: { id },
        data: await this.toData(dto),
        include: PRIZE_DETAILS,
      });
    });
    this.eventsService.emitPrizesChanged();
    return toAdminView(prize);
  }

  async adjustStock(id: string, change: number): Promise<AdminPrizeView> {
    const prize = await requireDatabase(async () => {
      await this.assertPrizeExists(id);
      const adjusted = await this.prisma.prize.updateMany({
        where: { id, stock: { gte: -change, lte: MAX_PRIZE_STOCK - change } },
        data: { stock: { increment: change } },
      });
      if (adjusted.count === 0) {
        throw new ConflictException({
          statusCode: 409,
          code: 'STOCK_OUT_OF_RANGE',
          message: `調整後的庫存需為 0 到 ${MAX_PRIZE_STOCK}。`,
        });
      }
      return this.prisma.prize.findUniqueOrThrow({ where: { id }, include: PRIZE_DETAILS });
    });
    this.eventsService.emitPrizesChanged();
    return toAdminView(prize);
  }

  /** Latest redemptions, optionally of adventurers whose name contains `search`. */
  async findRedemptions(search?: string): Promise<AdminRedemptionView[]> {
    const name = search?.trim();
    const redemptions = await requireDatabase(() =>
      this.prisma.prizeRedemption.findMany({
        where: name
          ? { adventurer: { displayName: { contains: name, mode: 'insensitive' } } }
          : undefined,
        include: REDEMPTION_DETAILS,
        orderBy: { createdAt: 'desc' },
        take: LIST_LIMIT,
      }),
    );
    return redemptions.map(toRedemptionView);
  }

  /** Returns the gold and the prize to stock, once. */
  async cancelRedemption(id: string, operator: RequestUser): Promise<AdminRedemptionView> {
    const redemption = await requireDatabase(() =>
      this.prisma.$transaction(async (tx) => {
        const existing = await tx.prizeRedemption.findUnique({ where: { id } });
        if (!existing) throw new NotFoundException(`Redemption "${id}" not found`);

        // Adventurer first, then prize: the order redeeming locks them in
        await tx.$queryRaw`SELECT id FROM adventurer_profiles WHERE id = ${existing.adventurerId} FOR UPDATE`;
        const cancelled = await tx.prizeRedemption.updateMany({
          where: { id, cancelledAt: null },
          data: { cancelledAt: new Date(), cancelledById: operator.id },
        });
        if (cancelled.count === 0) {
          throw new ConflictException({
            statusCode: 409,
            code: 'ALREADY_CANCELLED',
            message: '這筆兌換已經取消過了。',
          });
        }
        await this.goldService.change(tx, {
          adventurerId: existing.adventurerId,
          amount: existing.price,
          sourceType: 'PRIZE_CANCELLATION',
          sourceId: id,
          note: existing.prizeName,
          operatorId: operator.id,
        });
        await tx.prize.update({
          where: { id: existing.prizeId },
          data: { stock: { increment: 1 } },
        });
        return tx.prizeRedemption.findUniqueOrThrow({
          where: { id },
          include: REDEMPTION_DETAILS,
        });
      }),
    );
    this.eventsService.emitPrizesChanged();
    return toRedemptionView(redemption);
  }

  private async toData({ requiredRankCode, ...dto }: SavePrizeDto) {
    const rank = requiredRankCode
      ? await this.prisma.rank.findUnique({ where: { code: requiredRankCode } })
      : null;
    if (requiredRankCode && !rank) {
      throw new BadRequestException(`Rank "${requiredRankCode}" does not exist`);
    }
    return {
      name: dto.name,
      description: dto.description || null,
      iconKey: dto.iconKey || null,
      price: dto.price,
      perPersonLimit: dto.perPersonLimit,
      sortOrder: dto.sortOrder,
      enabled: dto.enabled,
      requiredRankId: rank?.id ?? null,
    };
  }

  private async assertPrizeExists(id: string): Promise<void> {
    if ((await this.prisma.prize.count({ where: { id } })) === 0) {
      throw new NotFoundException(`Prize "${id}" not found`);
    }
  }
}
