import { Body, Controller, Get, Put, UseGuards } from '@nestjs/common';
import { Role } from '@prisma/client';
import { Roles } from '../auth/decorators/roles.decorator.js';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard.js';
import { RolesGuard } from '../auth/guards/roles.guard.js';
import { TrainingService } from './training.service.js';
import { UpdateTrainingSettingsDto } from './training.types.js';

@Controller('training/settings')
export class TrainingController {
  constructor(private readonly trainingService: TrainingService) {}

  /** Public: the training big screen shows the rules while idle */
  @Get()
  async getSettings() {
    return this.trainingService.getSettings();
  }

  @Put()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.ADMIN)
  async updateSettings(@Body() dto: UpdateTrainingSettingsDto) {
    return this.trainingService.updateSettings(dto);
  }
}
