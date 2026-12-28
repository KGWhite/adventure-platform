import { Body, Controller, Get, HttpCode, Post, UseGuards } from '@nestjs/common';
import { CurrentUser, type RequestUser } from '../auth/decorators/current-user.decorator.js';
import { StaffOnly } from '../auth/decorators/staff-only.decorator.js';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard.js';
import { PrizesService } from './prizes.service.js';
import { PreviewPrizeDto, PrizeScanDto, RedeemPrizeDto } from './prizes.types.js';

@Controller('prizes')
export class PrizesController {
  constructor(private readonly prizesService: PrizesService) {}

  @Get()
  async list() {
    return this.prizesService.findAll();
  }

  @StaffOnly()
  @Post('scan')
  @HttpCode(200)
  async scan(@Body() dto: PrizeScanDto) {
    return this.prizesService.scan(dto);
  }

  @StaffOnly()
  @Post('preview')
  @HttpCode(200)
  preview(@Body() dto: PreviewPrizeDto) {
    return this.prizesService.preview(dto);
  }

  @StaffOnly()
  @Post('redemptions')
  async redeem(@Body() dto: RedeemPrizeDto, @CurrentUser() operator: RequestUser) {
    return this.prizesService.redeem(dto, operator);
  }

  /** The signed-in adventurer's own redemptions. */
  @UseGuards(JwtAuthGuard)
  @Get('redemptions/mine')
  async mine(@CurrentUser() user: RequestUser) {
    return this.prizesService.findMine(user.id);
  }
}
