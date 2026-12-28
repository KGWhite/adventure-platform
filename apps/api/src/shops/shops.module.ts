import { Module } from '@nestjs/common';
import { GoldModule } from '../gold/gold.module.js';
import { InventoryModule } from '../inventory/inventory.module.js';
import { ShopItemsController } from './shop-items.controller.js';
import { ShopItemsService } from './shop-items.service.js';
import { ShopsController } from './shops.controller.js';
import { ShopsService } from './shops.service.js';

@Module({
  imports: [GoldModule, InventoryModule],
  controllers: [ShopsController, ShopItemsController],
  providers: [ShopsService, ShopItemsService],
})
export class ShopsModule {}
