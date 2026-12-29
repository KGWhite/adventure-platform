import { Module } from '@nestjs/common';
import { ActionCardsModule } from '../action-cards/action-cards.module.js';
import { BossesModule } from '../bosses/bosses.module.js';
import { ChestsModule } from '../chests/chests.module.js';
import { CredentialsModule } from '../credentials/credentials.module.js';
import { GoldModule } from '../gold/gold.module.js';
import { InventoryModule } from '../inventory/inventory.module.js';
import { MazesModule } from '../mazes/mazes.module.js';
import { ProgressionModule } from '../progression/progression.module.js';
import { PromotionsModule } from '../promotions/promotions.module.js';
import { QuestsModule } from '../quests/quests.module.js';
import { TrainingModule } from '../training/training.module.js';
import { BattlesController } from './battles.controller.js';
import { BattlesService } from './battles.service.js';

@Module({
  imports: [CredentialsModule, BossesModule, QuestsModule, GoldModule, InventoryModule, ActionCardsModule, ProgressionModule, PromotionsModule, TrainingModule, ChestsModule, MazesModule],
  controllers: [BattlesController],
  providers: [BattlesService],
  exports: [BattlesService],
})
export class BattlesModule {}
