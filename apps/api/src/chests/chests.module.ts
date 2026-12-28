import { Module } from '@nestjs/common';
import { GoldModule } from '../gold/gold.module.js';
import { InventoryModule } from '../inventory/inventory.module.js';
import { ChestsController } from './chests.controller.js';
import { ChestsService } from './chests.service.js';

@Module({
  imports: [GoldModule, InventoryModule],
  controllers: [ChestsController],
  providers: [ChestsService],
  exports: [ChestsService],
})
export class ChestsModule {}
