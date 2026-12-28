import { Module } from '@nestjs/common';
import { InventoryModule } from '../inventory/inventory.module.js';
import { ShopItemsController } from './shop-items.controller.js';
import { ShopItemsService } from './shop-items.service.js';
import { ShopsController } from './shops.controller.js';
import { ShopsService } from './shops.service.js';

@Module({
  imports: [InventoryModule],
  controllers: [ShopsController, ShopItemsController],
  providers: [ShopsService, ShopItemsService],
})
export class ShopsModule {}
