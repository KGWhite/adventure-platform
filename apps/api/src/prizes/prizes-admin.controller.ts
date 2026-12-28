import { Body, Controller, Get, HttpCode, Param, Post, Put, Query, UseGuards } from '@nestjs/common';
import { Role } from '@prisma/client';
import { CurrentUser, type RequestUser } from '../auth/decorators/current-user.decorator.js';
import { Roles } from '../auth/decorators/roles.decorator.js';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard.js';
import { RolesGuard } from '../auth/guards/roles.guard.js';
import { PrizesAdminService } from './prizes-admin.service.js';
import { AdjustStockDto, CreatePrizeDto, SavePrizeDto } from './prizes.types.js';

@Controller('admin')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(Role.ADMIN)
export class PrizesAdminController {
  constructor(private readonly prizesAdminService: PrizesAdminService) {}

  @Get('prizes')
  async list() {
    return this.prizesAdminService.findAll();
  }

  @Post('prizes')
  async create(@Body() dto: CreatePrizeDto) {
    return this.prizesAdminService.create(dto);
  }

  @Put('prizes/:id')
  async update(@Param('id') id: string, @Body() dto: SavePrizeDto) {
    return this.prizesAdminService.update(id, dto);
  }

  @Post('prizes/:id/stock')
  @HttpCode(200)
  async adjustStock(@Param('id') id: string, @Body() dto: AdjustStockDto) {
    return this.prizesAdminService.adjustStock(id, dto.change);
  }

  @Get('prize-redemptions')
  async listRedemptions(@Query('search') search?: string) {
    return this.prizesAdminService.findRedemptions(search);
  }

  @Post('prize-redemptions/:id/cancel')
  @HttpCode(200)
  async cancelRedemption(@Param('id') id: string, @CurrentUser() operator: RequestUser) {
    return this.prizesAdminService.cancelRedemption(id, operator);
  }
}
