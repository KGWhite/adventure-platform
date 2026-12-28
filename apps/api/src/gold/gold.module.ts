import { Module } from '@nestjs/common';
import { GoldController } from './gold.controller.js';
import { GoldService } from './gold.service.js';

@Module({
  controllers: [GoldController],
  providers: [GoldService],
  exports: [GoldService],
})
export class GoldModule {}
