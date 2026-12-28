import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import type { RequestUser } from '../auth/decorators/current-user.decorator.js';
import { isUniqueViolation, requireDatabase } from '../prisma/database-errors.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type {
  AdjustGoldDto,
  GoldAuditView,
  GoldChange,
  GoldHistoryView,
  GoldMismatch,
} from './gold.types.js';

const LIST_LIMIT = 200;

/** The only place that changes AdventurerProfile.gold, so the ledger always adds up. */
@Injectable()
export class GoldService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Changes the balance and writes the ledger entry in the caller's
   * transaction. Returns the new balance, or null when the adventurer cannot
   * afford it. Repeating a source fails with a unique violation.
   */
  async change(tx: Prisma.TransactionClient, change: GoldChange): Promise<number | null> {
    const { adventurerId, amount } = change;
    // Takes the profile row lock, so entries are written in balance order
    const { count } = await tx.adventurerProfile.updateMany({
      where: { id: adventurerId, gold: { gte: -amount } },
      data: { gold: { increment: amount } },
    });
    const profile = await tx.adventurerProfile.findUnique({
      where: { id: adventurerId },
      select: { gold: true },
    });
    if (!profile) throw new NotFoundException(`Adventurer with ID '${adventurerId}' not found`);
    if (count === 0) return null;

    if (amount !== 0) {
      await tx.goldLedger.create({ data: { ...change, balanceAfter: profile.gold } });
    }
    return profile.gold;
  }

  async getHistory(adventurerId: string): Promise<GoldHistoryView> {
    const profile = await requireDatabase(() =>
      this.prisma.adventurerProfile.findUnique({
        where: { id: adventurerId },
        select: {
          gold: true,
          goldLedgerEntries: {
            include: { operator: { select: { username: true } } },
            orderBy: { id: 'desc' },
            take: LIST_LIMIT,
          },
        },
      }),
    );
    if (!profile) throw new NotFoundException(`Adventurer with ID '${adventurerId}' not found`);
    return {
      gold: profile.gold,
      entries: profile.goldLedgerEntries.map((entry) => ({
        id: entry.id,
        amount: entry.amount,
        balanceAfter: entry.balanceAfter,
        sourceType: entry.sourceType,
        note: entry.note,
        operator: entry.operator?.username ?? null,
        createdAt: entry.createdAt.toISOString(),
      })),
    };
  }

  /** Corrects a mistake by hand; a repeated requestId counts once. */
  async adjust(
    adventurerId: string,
    { amount, reason, requestId }: AdjustGoldDto,
    operator: RequestUser,
  ): Promise<GoldHistoryView> {
    await requireDatabase(async () => {
      try {
        await this.prisma.$transaction(async (tx) => {
          const gold = await this.change(tx, {
            adventurerId,
            amount,
            sourceType: 'ADMIN_ADJUSTMENT',
            sourceId: requestId,
            note: reason,
            operatorId: operator.id,
          });
          if (gold === null) {
            // The same request may already have taken the gold
            if (await this.isRepeated(tx, adventurerId, amount, requestId)) return;
            throw new ConflictException({
              statusCode: 409,
              code: 'INSUFFICIENT_GOLD',
              message: '金幣不夠扣，餘額不能低於 0。',
            });
          }
        });
      } catch (error) {
        if (!isUniqueViolation(error, 'sourceId')) throw error;
        if (!(await this.isRepeated(this.prisma, adventurerId, amount, requestId))) {
          throw new ConflictException({
            statusCode: 409,
            code: 'REQUEST_ID_REUSED',
            message: 'This requestId was already used for a different adjustment',
          });
        }
      }
    });
    return this.getHistory(adventurerId);
  }

  private async isRepeated(
    tx: Prisma.TransactionClient,
    adventurerId: string,
    amount: number,
    requestId: string,
  ): Promise<boolean> {
    const saved = await tx.goldLedger.findUnique({
      where: { sourceType_sourceId: { sourceType: 'ADMIN_ADJUSTMENT', sourceId: requestId } },
    });
    return saved?.adventurerId === adventurerId && saved.amount === amount;
  }

  /** Adventurers whose balance differs from their ledger total; normally none. */
  async audit(): Promise<GoldAuditView> {
    return requireDatabase(async () => {
      const checkedCount = await this.prisma.adventurerProfile.count();
      // One statement, so payouts made meanwhile cannot look like a mismatch
      const mismatches = await this.prisma.$queryRaw<GoldMismatch[]>`
        SELECT p."id" AS "adventurerId", p."displayName", p."gold",
               COALESCE(SUM(l."amount"), 0)::int AS "ledgerTotal"
        FROM "adventurer_profiles" p
        LEFT JOIN "gold_ledgers" l ON l."adventurerId" = p."id"
        GROUP BY p."id"
        HAVING p."gold" <> COALESCE(SUM(l."amount"), 0)
        ORDER BY p."displayName"`;
      return { checkedCount, mismatches };
    });
  }
}
