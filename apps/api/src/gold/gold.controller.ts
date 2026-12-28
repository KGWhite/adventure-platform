import { Body, Controller, Get, HttpCode, Param, Post, UseGuards } from '@nestjs/common';
import { Role } from '@prisma/client';
import { CurrentUser, type RequestUser } from '../auth/decorators/current-user.decorator.js';
import { Roles } from '../auth/decorators/roles.decorator.js';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard.js';
import { RolesGuard } from '../auth/guards/roles.guard.js';
import { GoldService } from './gold.service.js';
import { AdjustGoldDto } from './gold.types.js';

@Controller('admin')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(Role.ADMIN)
export class GoldController {
  constructor(private readonly goldService: GoldService) {}

  @Get('adventurers/:id/gold')
  async history(@Param('id') id: string) {
    return this.goldService.getHistory(id);
  }

  @Post('adventurers/:id/gold')
  @HttpCode(200)
  async adjust(
    @Param('id') id: string,
    @Body() dto: AdjustGoldDto,
    @CurrentUser() operator: RequestUser,
  ) {
    return this.goldService.adjust(id, dto, operator);
  }

  @Get('gold-audit')
  async audit() {
    return this.goldService.audit();
  }
}
