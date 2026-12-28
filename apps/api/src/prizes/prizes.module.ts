import { Module } from '@nestjs/common';
import { GoldModule } from '../gold/gold.module.js';
import { PrizesAdminController } from './prizes-admin.controller.js';
import { PrizesAdminService } from './prizes-admin.service.js';
import { PrizesController } from './prizes.controller.js';
import { PrizesService } from './prizes.service.js';

@Module({
  imports: [GoldModule],
  controllers: [PrizesController, PrizesAdminController],
  providers: [PrizesService, PrizesAdminService],
})
export class PrizesModule {}
