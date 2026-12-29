import { Body, Controller, Get, HttpCode, Param, Post } from '@nestjs/common';
import { CurrentUser, type RequestUser } from '../auth/decorators/current-user.decorator.js';
import { StaffOnly } from '../auth/decorators/staff-only.decorator.js';
import { MazesService } from './mazes.service.js';
import { ArriveDto } from './mazes.types.js';

@Controller('mazes')
@StaffOnly()
export class MazesController {
  constructor(private readonly mazesService: MazesService) {}

  /** Mazes that are open, with the places a phone can be at */
  @Get()
  async list() {
    return this.mazesService.findAll(true);
  }

  @Post('places/:id/arrive')
  @HttpCode(200)
  async arrive(@Param('id') id: string, @Body() dto: ArriveDto) {
    return this.mazesService.arrive(id, dto);
  }

  @Post('visits/:id/open-chest')
  @HttpCode(200)
  async openChest(@Param('id') id: string, @CurrentUser() operator: RequestUser) {
    return this.mazesService.openChest(id, operator.id);
  }
}
