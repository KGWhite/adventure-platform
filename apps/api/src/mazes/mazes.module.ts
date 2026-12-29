import { Module } from '@nestjs/common';
import { ActionCardsModule } from '../action-cards/action-cards.module.js';
import { CredentialsModule } from '../credentials/credentials.module.js';
import { GoldModule } from '../gold/gold.module.js';
import { InventoryModule } from '../inventory/inventory.module.js';
import { MazesAdminController } from './mazes-admin.controller.js';
import { MazesController } from './mazes.controller.js';
import { MazesService } from './mazes.service.js';

@Module({
  imports: [ActionCardsModule, CredentialsModule, GoldModule, InventoryModule],
  controllers: [MazesController, MazesAdminController],
  providers: [MazesService],
  exports: [MazesService],
})
export class MazesModule {}
