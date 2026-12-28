import { randomUUID } from 'node:crypto';
import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import type { AdventurerProfile, Prisma, Prize, Rank } from '@prisma/client';
import type { RequestUser } from '../auth/decorators/current-user.decorator.js';
import { EventsService } from '../events/events.service.js';
import { GoldService } from '../gold/gold.service.js';
import { isUniqueViolation, requireDatabase } from '../prisma/database-errors.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type {
  MyRedemptionView,
  PreviewPrizeDto,
  PrizeLockedReason,
  PrizeOfferView,
  PrizeScanDto,
  PrizeScanResult,
  PrizeView,
  RedeemPrizeDto,
  RedemptionResult,
} from './prizes.types.js';

const DISPLAY_ID = 'prize-01';

type PlayerWithRank = AdventurerProfile & { currentRank: Rank };
export type PrizeWithRank = Prize & { requiredRank: Rank | null };

const LOCK_MESSAGES: Record<PrizeLockedReason, string> = {
  LIMIT_REACHED: '這位冒險者已達這項獎品的兌換上限。',
  OUT_OF_STOCK: '這項獎品已換完。',
  RANK_REQUIRED: '冒險者的階級不足，不能兌換這項獎品。',
  INSUFFICIENT_GOLD: '金幣不足，不能兌換這項獎品。',
};

const lockedError = (code: PrizeLockedReason) =>
  new ConflictException({ statusCode: 409, code, message: LOCK_MESSAGES[code] });

const unavailableError = () =>
  new BadRequestException({
    statusCode: 400,
    code: 'PRIZE_NOT_AVAILABLE',
    message: '這項獎品目前沒有開放兌換。',
  });

export function toPrizeView(prize: PrizeWithRank): PrizeView {
  const { requiredRank } = prize;
  return {
    id: prize.id,
    name: prize.name,
    description: prize.description,
    iconKey: prize.iconKey,
    price: prize.price,
    stock: prize.stock,
    perPersonLimit: prize.perPersonLimit,
    requiredRank: requiredRank && {
      code: requiredRank.code,
      name: requiredRank.name,
      order: requiredRank.order,
    },
  };
}

function getLockedReason(
  prize: PrizeWithRank,
  player: PlayerWithRank,
  redeemedCount: number,
): PrizeLockedReason | null {
  if (redeemedCount >= prize.perPersonLimit) return 'LIMIT_REACHED';
  if (prize.stock <= 0) return 'OUT_OF_STOCK';
  if (prize.requiredRank && prize.requiredRank.order > player.currentRank.order) {
    return 'RANK_REQUIRED';
  }
  if (player.gold < prize.price) return 'INSUFFICIENT_GOLD';
  return null;
}

/** Prize station: staff scan a card and hand over a prize paid with gold. */
@Injectable()
export class PrizesService {
  private readonly logger = new Logger(PrizesService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly eventsService: EventsService,
    private readonly goldService: GoldService,
  ) {}

  async findAll(): Promise<PrizeView[]> {
    return requireDatabase(async () => (await this.findEnabled()).map(toPrizeView));
  }

  async scan(dto: PrizeScanDto): Promise<PrizeScanResult> {
    return requireDatabase(async () => {
      const player = await this.resolvePlayer(dto.credentialValue);
      const result = await this.buildOffers(player);
      this.eventsService.emitPrizeScanned(dto.displayId || DISPLAY_ID, result);
      return result;
    });
  }

  // Highlights the prize the staff member is confirming on the prize display
  preview(dto: PreviewPrizeDto) {
    const preview = { prizeId: dto.prizeId };
    this.eventsService.emitPrizePreviewed(dto.displayId || DISPLAY_ID, preview);
    return preview;
  }

  async redeem(dto: RedeemPrizeDto, operator: RequestUser): Promise<RedemptionResult> {
    return requireDatabase(async () => {
      const player = await this.resolvePlayer(dto.credentialValue);
      const replay = await this.findReplay(dto, player);
      if (replay) return replay;

      let redemptionId: string;
      try {
        redemptionId = await this.prisma.$transaction((tx) =>
          this.redeemIn(tx, dto, player.id, operator),
        );
      } catch (error) {
        const concurrentReplay = isUniqueViolation(error, 'requestId')
          ? await this.findReplay(dto, player)
          : null;
        if (concurrentReplay) return concurrentReplay;
        throw error;
      }

      const result = await this.buildResult(redemptionId);
      this.eventsService.emitPrizeRedeemed(dto.displayId || DISPLAY_ID, result);
      this.logger.log(
        `${player.displayName} redeemed ${result.prize.name} for ${result.price} gold`,
      );
      return result;
    });
  }

  async findMine(userId: string): Promise<MyRedemptionView[]> {
    const redemptions = await requireDatabase(() =>
      this.prisma.prizeRedemption.findMany({
        where: { adventurer: { userId } },
        orderBy: { createdAt: 'desc' },
      }),
    );
    return redemptions.map((redemption) => ({
      id: redemption.id,
      prizeName: redemption.prizeName,
      price: redemption.price,
      createdAt: redemption.createdAt.toISOString(),
      cancelledAt: redemption.cancelledAt?.toISOString() ?? null,
    }));
  }

  private async redeemIn(
    tx: Prisma.TransactionClient,
    dto: RedeemPrizeDto,
    playerId: string,
    operator: RequestUser,
  ): Promise<string> {
    // Locks the adventurer, then the prize (cancelling uses the same order),
    // so the checks below hold until the redemption is saved
    await tx.$queryRaw`SELECT id FROM adventurer_profiles WHERE id = ${playerId} FOR UPDATE`;
    await tx.$queryRaw`SELECT id FROM prizes WHERE id = ${dto.prizeId} FOR UPDATE`;

    const player = await tx.adventurerProfile.findUniqueOrThrow({
      where: { id: playerId },
      include: { currentRank: true },
    });
    const prize = await tx.prize.findUnique({
      where: { id: dto.prizeId },
      include: { requiredRank: true },
    });
    if (!prize?.enabled) throw unavailableError();

    const redeemedCount = await tx.prizeRedemption.count({
      where: { adventurerId: playerId, prizeId: prize.id, cancelledAt: null },
    });
    const lockedReason = getLockedReason(prize, player, redeemedCount);
    if (lockedReason) {
      // The same request may have been saved while this one waited for the lock
      const { requestId } = dto;
      const saved = await tx.prizeRedemption.findUnique({ where: { requestId } });
      if (saved?.adventurerId === playerId && saved.prizeId === prize.id) return saved.id;
      throw lockedError(lockedReason);
    }

    const redemptionId = randomUUID();
    const gold = await this.goldService.change(tx, {
      adventurerId: playerId,
      amount: -prize.price,
      sourceType: 'PRIZE_REDEMPTION',
      sourceId: redemptionId,
      note: prize.name,
      operatorId: operator.id,
    });
    if (gold === null) throw lockedError('INSUFFICIENT_GOLD');
    await tx.prize.update({ where: { id: prize.id }, data: { stock: { decrement: 1 } } });
    await tx.prizeRedemption.create({
      data: {
        id: redemptionId,
        prizeId: prize.id,
        adventurerId: playerId,
        prizeName: prize.name,
        price: prize.price,
        requestId: dto.requestId,
        redeemedById: operator.id,
      },
    });
    return redemptionId;
  }

  private async findReplay(
    dto: RedeemPrizeDto,
    player: PlayerWithRank,
  ): Promise<RedemptionResult | null> {
    const existing = await this.prisma.prizeRedemption.findUnique({
      where: { requestId: dto.requestId },
    });
    if (!existing) return null;
    if (existing.adventurerId !== player.id || existing.prizeId !== dto.prizeId) {
      throw new ConflictException({
        statusCode: 409,
        code: 'REQUEST_ID_REUSED',
        message: 'This requestId was already used for a different redemption',
      });
    }
    return this.buildResult(existing.id);
  }

  private async buildResult(redemptionId: string): Promise<RedemptionResult> {
    const { prize, adventurer, prizeName, price } =
      await this.prisma.prizeRedemption.findUniqueOrThrow({
        where: { id: redemptionId },
        include: { prize: true, adventurer: { include: { currentRank: true } } },
      });
    return {
      redemptionId,
      prize: { id: prize.id, name: prizeName, iconKey: prize.iconKey },
      price,
      ...(await this.buildOffers(adventurer)),
    };
  }

  private async buildOffers(player: PlayerWithRank): Promise<PrizeScanResult> {
    const [prizes, redeemed] = await Promise.all([
      this.findEnabled(),
      this.prisma.prizeRedemption.groupBy({
        by: ['prizeId'],
        where: { adventurerId: player.id, cancelledAt: null },
        _count: true,
      }),
    ]);
    const counts = new Map(redeemed.map((group) => [group.prizeId, group._count]));

    return {
      player: {
        id: player.id,
        name: player.displayName,
        rank: player.currentRank.name,
        gold: player.gold,
      },
      prizes: prizes.map((prize): PrizeOfferView => {
        const redeemedCount = counts.get(prize.id) ?? 0;
        return {
          ...toPrizeView(prize),
          redeemedCount,
          lockedReason: getLockedReason(prize, player, redeemedCount),
        };
      }),
    };
  }

  private findEnabled(): Promise<PrizeWithRank[]> {
    return this.prisma.prize.findMany({
      where: { enabled: true },
      include: { requiredRank: true },
      orderBy: [{ sortOrder: 'asc' }, { id: 'asc' }],
    });
  }

  private async resolvePlayer(credentialValue: string): Promise<PlayerWithRank> {
    const credential = await this.prisma.credential.findUnique({
      where: { value: credentialValue.trim() },
      include: { adventurer: { include: { currentRank: true } } },
    });
    if (!credential) {
      throw new NotFoundException({
        statusCode: 404,
        code: 'CREDENTIAL_NOT_FOUND',
        message: '找不到這張卡的冒險者。',
      });
    }
    if (!credential.enabled) {
      throw new BadRequestException({
        statusCode: 400,
        code: 'CREDENTIAL_DISABLED',
        message: 'Credential is disabled',
      });
    }
    return credential.adventurer;
  }
}
