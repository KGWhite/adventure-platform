import { Body, Controller, Get, HttpCode, Param, Post } from '@nestjs/common';
import { CurrentUser, type RequestUser } from '../auth/decorators/current-user.decorator.js';
import { StaffOnly } from '../auth/decorators/staff-only.decorator.js';
import { MazesService } from './mazes.service.js';
import { AnswerSurpriseDto, ArriveDto, MoveDto } from './mazes.types.js';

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

  /** The adventurer on the big screen, for a phone that was reloaded */
  @Get('walk')
  async findWalk() {
    return { walk: await this.mazesService.findShownWalk() };
  }

  @Post('walk/move')
  @HttpCode(200)
  async move(@Body() dto: MoveDto) {
    return this.mazesService.move(dto);
  }

  @Post('walk/leave')
  @HttpCode(204)
  async leave() {
    await this.mazesService.leave();
  }

  @Post(':id/enter')
  @HttpCode(200)
  async enter(@Param('id') id: string, @Body() dto: ArriveDto) {
    return this.mazesService.enter(id, dto);
  }

  @Post('visits/:id/open-chest')
  @HttpCode(200)
  async openChest(@Param('id') id: string, @CurrentUser() operator: RequestUser) {
    return this.mazesService.openChest(id, operator.id);
  }

  @Post('visits/:id/surprise')
  @HttpCode(200)
  async answerSurprise(
    @Param('id') id: string,
    @Body() dto: AnswerSurpriseDto,
    @CurrentUser() operator: RequestUser,
  ) {
    return this.mazesService.answerSurprise(id, dto, operator.id);
  }

  @Post('visits/:id/another-task')
  @HttpCode(200)
  async changeTask(@Param('id') id: string) {
    return this.mazesService.changeTask(id);
  }
}
