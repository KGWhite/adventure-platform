import { Module } from '@nestjs/common';
import { BattlesModule } from '../battles/battles.module.js';
import { MazesModule } from '../mazes/mazes.module.js';
import { StageModule } from '../stage/stage.module.js';
import { ScreensController } from './screens.controller.js';
import { ScreensGateway } from './screens.gateway.js';

@Module({
  imports: [StageModule, BattlesModule, MazesModule],
  controllers: [ScreensController],
  providers: [ScreensGateway],
})
export class ScreensModule {}
