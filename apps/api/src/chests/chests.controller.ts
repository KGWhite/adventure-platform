import { Body, Controller, Get, HttpCode, Param, Post, Put, Query, UseGuards } from '@nestjs/common';
import { Role } from '@prisma/client';
import { CurrentUser, type RequestUser } from '../auth/decorators/current-user.decorator.js';
import { Roles } from '../auth/decorators/roles.decorator.js';
import { StaffOnly } from '../auth/decorators/staff-only.decorator.js';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard.js';
import { RolesGuard } from '../auth/guards/roles.guard.js';
import { ChestsService } from './chests.service.js';
import { UpdateChestSettingsDto } from './chests.types.js';

@Controller()
export class ChestsController {
  constructor(private readonly chestsService: ChestsService) {}

  /** Opens a chest and plays it on the given big screen */
  @StaffOnly()
  @Post('chests/:id/open')
  @HttpCode(200)
  async open(
    @Param('id') id: string,
    @CurrentUser() operator: RequestUser,
    @Query('displayId') displayId = 'guild-01',
  ) {
    return this.chestsService.open(id, displayId, operator.id);
  }

  @Get('admin/chest-settings')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.ADMIN)
  async getSettings() {
    return this.chestsService.getSettings();
  }

  @Put('admin/chest-settings')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.ADMIN)
  async updateSettings(@Body() dto: UpdateChestSettingsDto) {
    return this.chestsService.updateSettings(dto);
  }
}
