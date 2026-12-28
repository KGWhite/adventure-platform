import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { Role } from '@prisma/client';
import {
  CurrentUser,
  type RequestUser,
} from '../auth/decorators/current-user.decorator.js';
import { Roles } from '../auth/decorators/roles.decorator.js';
import { StaffOnly } from '../auth/decorators/staff-only.decorator.js';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard.js';
import { RolesGuard } from '../auth/guards/roles.guard.js';
import { PromotionsService } from './promotions.service.js';
import {
  ApprovePromotionDto,
  ListPromotionsDto,
  RejectPromotionDto,
  SubmitPromotionDto,
} from './promotions.types.js';

// Any staff may submit; the service limits reviews to admins and guild managers.
@Controller('promotions')
export class PromotionsController {
  constructor(private readonly promotionsService: PromotionsService) {}

  @Get()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.ADMIN)
  async list(@Query() query: ListPromotionsDto) {
    return this.promotionsService.list(query.status);
  }

  /** The signed-in adventurer's own progress */
  @Get('mine')
  @UseGuards(JwtAuthGuard)
  async mine(@CurrentUser() user: RequestUser) {
    return this.promotionsService.getOwnStatus(user.id);
  }

  @StaffOnly()
  @Post()
  async submit(
    @Body() dto: SubmitPromotionDto,
    @CurrentUser() operator: RequestUser,
  ) {
    return this.promotionsService.submit(dto, operator);
  }

  @StaffOnly()
  @Post(':id/approve')
  @HttpCode(200)
  async approve(
    @Param('id') id: string,
    @Body() dto: ApprovePromotionDto,
    @CurrentUser() operator: RequestUser,
  ) {
    return this.promotionsService.approve(id, operator, dto.displayId);
  }

  @StaffOnly()
  @Post(':id/reject')
  @HttpCode(200)
  async reject(
    @Param('id') id: string,
    @Body() dto: RejectPromotionDto,
    @CurrentUser() operator: RequestUser,
  ) {
    return this.promotionsService.reject(id, operator, dto.note);
  }
}
