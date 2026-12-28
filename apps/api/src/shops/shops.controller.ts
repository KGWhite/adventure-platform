import { Body, Controller, Get, HttpCode, Param, Post } from '@nestjs/common';
import { CurrentUser, type RequestUser } from '../auth/decorators/current-user.decorator.js';
import { StaffOnly } from '../auth/decorators/staff-only.decorator.js';
import { ShopsService } from './shops.service.js';
import { PreviewItemDto, PurchaseDto, ShopScanDto } from './shops.types.js';

@Controller('shops')
export class ShopsController {
  constructor(private readonly shopsService: ShopsService) {}

  @Get(':shopId')
  async getShop(@Param('shopId') shopId: string) {
    return this.shopsService.getShop(shopId);
  }

  @StaffOnly()
  @Post(':shopId/scan')
  @HttpCode(200)
  async scan(@Param('shopId') shopId: string, @Body() dto: ShopScanDto) {
    return this.shopsService.scan(shopId, dto);
  }

  @StaffOnly()
  @Post(':shopId/preview')
  @HttpCode(200)
  async preview(@Param('shopId') shopId: string, @Body() dto: PreviewItemDto) {
    return this.shopsService.previewItem(shopId, dto);
  }

  @StaffOnly()
  @Post(':shopId/purchases')
  async purchase(
    @Param('shopId') shopId: string,
    @Body() dto: PurchaseDto,
    @CurrentUser() operator: RequestUser,
  ) {
    return this.shopsService.purchase(shopId, dto, operator.id);
  }
}
