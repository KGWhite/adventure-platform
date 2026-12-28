import { randomUUID } from 'node:crypto';
import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { EventsService } from '../events/events.service.js';
import { requireDatabase } from '../prisma/database-errors.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type { AdminShopItemView, SaveShopItemDto } from './shop-items.types.js';
import { toShopItemView } from './shops.service.js';

const DETAILS = {
  item: { include: { _count: { select: { playerItems: true } } } },
  requiredRank: true,
} satisfies Prisma.ShopItemInclude;

type ShopItemWithOwners = Prisma.ShopItemGetPayload<{ include: typeof DETAILS }>;

function toAdminView(shopItem: ShopItemWithOwners): AdminShopItemView {
  return {
    ...toShopItemView(shopItem),
    sortOrder: shopItem.sortOrder,
    enabled: shopItem.enabled,
    inChests: shopItem.item.inChests,
    ownerCount: shopItem.item._count.playerItems,
  };
}

/** Catalog management for the admin console. */
@Injectable()
export class ShopItemsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly eventsService: EventsService,
  ) {}

  /** Every listing, those off sale included. */
  async findAll(shopId: string): Promise<AdminShopItemView[]> {
    return requireDatabase(async () => {
      await this.assertShopExists(shopId);
      const shopItems = await this.prisma.shopItem.findMany({
        where: { shopId },
        include: DETAILS,
        orderBy: [{ sortOrder: 'asc' }, { id: 'asc' }],
      });
      return shopItems.map(toAdminView);
    });
  }

  async create(shopId: string, dto: SaveShopItemDto): Promise<AdminShopItemView> {
    const created = await requireDatabase(async () => {
      await this.assertShopExists(shopId);
      const { item, listing } = await this.toData(dto);
      const itemId = `item-${randomUUID()}`;
      const [, shopItem] = await this.prisma.$transaction([
        this.prisma.item.create({ data: { id: itemId, type: dto.type, ...item } }),
        this.prisma.shopItem.create({ data: { shopId, itemId, ...listing }, include: DETAILS }),
      ]);
      return shopItem;
    });
    this.eventsService.emitShopsChanged();
    return toAdminView(created);
  }

  /** Stat changes also apply to adventurers who already own the item. */
  async update(shopId: string, itemId: string, dto: SaveShopItemDto): Promise<AdminShopItemView> {
    const updated = await requireDatabase(async () => {
      const where = { shopId_itemId: { shopId, itemId } };
      const existing = await this.prisma.shopItem.findUnique({ where, include: { item: true } });
      if (!existing) {
        throw new NotFoundException(`Item "${itemId}" is not listed in shop "${shopId}"`);
      }
      // An adventurer wears one item per slot, so moving an owned item to
      // another slot could leave two items equipped there
      if (existing.item.type !== dto.type) {
        throw new BadRequestException('The type of an existing item cannot be changed');
      }
      const { item, listing } = await this.toData(dto);
      const [, shopItem] = await this.prisma.$transaction([
        this.prisma.item.update({ where: { id: itemId }, data: item }),
        this.prisma.shopItem.update({ where, data: listing, include: DETAILS }),
      ]);
      return shopItem;
    });
    this.eventsService.emitShopsChanged();
    return toAdminView(updated);
  }

  private async toData(dto: SaveShopItemDto) {
    const rank = dto.requiredRankCode
      ? await this.prisma.rank.findUnique({ where: { code: dto.requiredRankCode } })
      : null;
    if (dto.requiredRankCode && !rank) {
      throw new BadRequestException(`Rank "${dto.requiredRankCode}" does not exist`);
    }
    return {
      item: {
        name: dto.name,
        description: dto.description || null,
        attack: dto.attack,
        defense: dto.defense,
        iconKey: dto.iconKey || null,
        inChests: dto.inChests,
      },
      listing: {
        price: dto.price,
        sortOrder: dto.sortOrder,
        enabled: dto.enabled,
        requiredRankId: rank?.id ?? null,
      },
    };
  }

  private async assertShopExists(shopId: string): Promise<void> {
    if ((await this.prisma.shop.count({ where: { id: shopId } })) === 0) {
      throw new NotFoundException(`Shop "${shopId}" not found`);
    }
  }
}
