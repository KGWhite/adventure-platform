import { BadRequestException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import type { ChestSource, Prisma } from '@prisma/client';
import { SECRET_SKILL_IDS, type SecretSkillId, secretSkillSummary } from '../battles/skills.js';
import { EventsService } from '../events/events.service.js';
import { GoldService } from '../gold/gold.service.js';
import { InventoryService, toItemView } from '../inventory/inventory.service.js';
import { requireDatabase } from '../prisma/database-errors.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type { ChestContent, ChestSettings, OpenedChest, UpdateChestSettingsDto } from './chests.types.js';

const SETTINGS_ID = 1;

/** Used until an admin saves other rates. */
const DEFAULT_SETTINGS: ChestSettings = {
  dropPercent: 30,
  maxDryWins: 3,
  skillPercent: 30,
  itemPercent: 30,
  gold: 50,
};

const DETAILS = { adventurer: true, item: true } satisfies Prisma.ChestInclude;

type ChestWithDetails = Prisma.ChestGetPayload<{ include: typeof DETAILS }>;

@Injectable()
export class ChestsService {
  private readonly logger = new Logger(ChestsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly eventsService: EventsService,
    private readonly goldService: GoldService,
    private readonly inventoryService: InventoryService,
  ) {}

  async getSettings(tx: Prisma.TransactionClient = this.prisma): Promise<ChestSettings> {
    const row = await requireDatabase(() =>
      tx.chestSettings.findUnique({ where: { id: SETTINGS_ID }, omit: { id: true } }),
    );
    return row ?? DEFAULT_SETTINGS;
  }

  async updateSettings(settings: UpdateChestSettingsDto): Promise<ChestSettings> {
    if (settings.skillPercent + settings.itemPercent > 100) {
      throw new BadRequestException('skillPercent and itemPercent must not exceed 100 together');
    }
    return requireDatabase(() =>
      this.prisma.chestSettings.upsert({
        where: { id: SETTINGS_ID },
        create: { id: SETTINGS_ID, ...settings },
        update: { ...settings },
        omit: { id: true },
      }),
    );
  }

  /** Gives an adventurer a chest; each source gives one. Returns its ID. */
  async award(
    tx: Prisma.TransactionClient,
    adventurerId: string,
    sourceType: ChestSource,
    sourceId: string,
    createdAt = new Date(),
  ): Promise<string> {
    const { id } = await tx.chest.create({
      data: { adventurerId, sourceType, sourceId, createdAt },
    });
    return id;
  }

  /**
   * Decides whether a boss victory drops a chest: always the first time and
   * after too many victories without one, otherwise by chance. Must run before
   * the battle is saved as won. Returns the chest's ID.
   */
  async dropFromVictory(
    tx: Prisma.TransactionClient,
    battle: { id: string; playerId: string; endedAt: string | null },
  ): Promise<string | null> {
    const { dropPercent, maxDryWins } = await this.getSettings(tx);
    if (dropPercent === 0) return null;

    // Victories at two stations must not count the same dry wins
    await this.inventoryService.lockPlayer(tx, battle.playerId);
    const last = await tx.chest.findFirst({
      where: { adventurerId: battle.playerId, sourceType: 'BATTLE_VICTORY' },
      orderBy: { createdAt: 'desc' },
    });
    const guaranteed =
      !last ||
      (await tx.battle.count({
        where: {
          playerId: battle.playerId,
          status: 'victory',
          bossId: { not: null },
          inMaze: false,
          endedAt: { gt: last.createdAt },
        },
      })) >= maxDryWins;
    if (!guaranteed && this.rollPercent() >= dropPercent) return null;

    return this.award(tx, battle.playerId, 'BATTLE_VICTORY', battle.id, new Date(battle.endedAt!));
  }

  /** Chests waiting to be opened, oldest first. */
  async findUnopened(adventurerId: string): Promise<string[]> {
    const chests = await requireDatabase(() =>
      this.prisma.chest.findMany({
        where: { adventurerId, openedAt: null },
        orderBy: { createdAt: 'asc' },
        select: { id: true },
      }),
    );
    return chests.map(({ id }) => id);
  }

  /** Secret skills the adventurer found in chests. */
  async findLearnedSkills(
    adventurerId: string,
    tx: Prisma.TransactionClient = this.prisma,
  ): Promise<SecretSkillId[]> {
    const chests = await requireDatabase(() =>
      tx.chest.findMany({
        where: { adventurerId, skillId: { not: null } },
        select: { skillId: true },
      }),
    );
    return SECRET_SKILL_IDS.filter((id) => chests.some(({ skillId }) => skillId === id));
  }

  /** Opens a chest once; opening it again returns what it held. */
  async open(chestId: string, displayId: string, operatorId: string): Promise<OpenedChest> {
    const { chest, openedNow } = await requireDatabase(() =>
      this.prisma.$transaction(async (tx) => {
        const found = await tx.chest.findUnique({ where: { id: chestId } });
        if (!found) {
          throw new NotFoundException({
            statusCode: 404,
            code: 'CHEST_NOT_FOUND',
            message: `Chest "${chestId}" not found`,
          });
        }
        await this.inventoryService.lockPlayer(tx, found.adventurerId);
        // Of several concurrent requests only one matches the closed chest
        const { count } = await tx.chest.updateMany({
          where: { id: chestId, openedAt: null },
          data: { openedAt: new Date(), openedById: operatorId },
        });
        if (count > 0) await this.fill(tx, chestId, found.adventurerId, operatorId);
        return {
          chest: await tx.chest.findUniqueOrThrow({ where: { id: chestId }, include: DETAILS }),
          openedNow: count > 0,
        };
      }),
    );

    const opened: OpenedChest = {
      chestId,
      playerId: chest.adventurerId,
      playerName: chest.adventurer.displayName,
      content: this.toContent(chest),
    };
    if (openedNow) {
      this.eventsService.emitChestOpened(displayId, opened);
      this.logger.log(`${opened.playerName} opened chest ${chestId}: ${opened.content.type}`);
    }
    return opened;
  }

  /** Picks what is inside and hands it over. */
  private async fill(
    tx: Prisma.TransactionClient,
    chestId: string,
    adventurerId: string,
    operatorId: string,
  ) {
    const { skillPercent, itemPercent, gold } = await this.getSettings(tx);
    const roll = this.rollPercent();
    let content: { skillId: string } | { itemId: string } | { gold: number } = { gold };

    if (roll < skillPercent) {
      const learned = await this.findLearnedSkills(adventurerId, tx);
      const skillId = this.pick(SECRET_SKILL_IDS.filter((id) => !learned.includes(id)));
      if (skillId) content = { skillId };
    } else if (roll < skillPercent + itemPercent) {
      const item = this.pick(
        await tx.item.findMany({
          where: { inChests: true, enabled: true, playerItems: { none: { playerId: adventurerId } } },
        }),
      );
      if (item) content = { itemId: item.id };
    }

    if ('itemId' in content) {
      await tx.playerItem.create({ data: { playerId: adventurerId, itemId: content.itemId } });
    } else if ('gold' in content) {
      await this.goldService.change(tx, {
        adventurerId,
        amount: gold,
        sourceType: 'CHEST',
        sourceId: chestId,
        operatorId,
      });
    }
    await tx.chest.update({ where: { id: chestId }, data: content });
  }

  private toContent({ skillId, item, gold }: ChestWithDetails): ChestContent {
    if (skillId) return { type: 'SKILL', skill: secretSkillSummary(skillId as SecretSkillId) };
    if (item) return { type: 'ITEM', item: toItemView(item) };
    return { type: 'GOLD', gold: gold ?? 0 };
  }

  /** 0 up to, but not including, 100 */
  private rollPercent(): number {
    return Math.random() * 100;
  }

  private pick<T>(options: T[]): T | undefined {
    return options[Math.floor(Math.random() * options.length)];
  }
}
