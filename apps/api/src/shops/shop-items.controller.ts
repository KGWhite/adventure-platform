import { Body, Controller, Get, Param, Post, Put, UseGuards } from '@nestjs/common';
import { Role } from '@prisma/client';
import { Roles } from '../auth/decorators/roles.decorator.js';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard.js';
import { RolesGuard } from '../auth/guards/roles.guard.js';
import { ShopItemsService } from './shop-items.service.js';
import { SaveShopItemDto } from './shop-items.types.js';

@Controller('admin/shops/:shopId/items')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(Role.ADMIN)
export class ShopItemsController {
  constructor(private readonly shopItemsService: ShopItemsService) {}

  @Get()
  async list(@Param('shopId') shopId: string) {
    return this.shopItemsService.findAll(shopId);
  }

  @Post()
  async create(@Param('shopId') shopId: string, @Body() dto: SaveShopItemDto) {
    return this.shopItemsService.create(shopId, dto);
  }

  @Put(':itemId')
  async update(
    @Param('shopId') shopId: string,
    @Param('itemId') itemId: string,
    @Body() dto: SaveShopItemDto,
  ) {
    return this.shopItemsService.update(shopId, itemId, dto);
  }
}
