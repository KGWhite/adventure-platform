import { Body, Controller, Get, Param, Patch, UseGuards } from '@nestjs/common';
import { Role } from '@prisma/client';
import { Roles } from '../auth/decorators/roles.decorator.js';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard.js';
import { RolesGuard } from '../auth/guards/roles.guard.js';
import { BossesService } from './bosses.service.js';
import { UpdateBossRewardDto } from './bosses.types.js';

@Controller('bosses')
export class BossesController {
  constructor(private readonly bossesService: BossesService) {}

  @Get()
  async listBosses() {
    return this.bossesService.findAll();
  }

  @Get(':id')
  async getBoss(@Param('id') id: string) {
    return this.bossesService.findById(id);
  }

  @Patch(':id/reward')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.ADMIN)
  async updateReward(
    @Param('id') id: string,
    @Body() dto: UpdateBossRewardDto,
  ) {
    return this.bossesService.updateReward(id, dto);
  }
}
