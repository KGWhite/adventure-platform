import { Body, Controller, Get, HttpCode, Param, Post, Query } from '@nestjs/common';
import { IsNotEmpty, IsOptional, IsString, MaxLength } from 'class-validator';
import { CurrentUser, type RequestUser } from '../auth/decorators/current-user.decorator.js';
import { StaffOnly } from '../auth/decorators/staff-only.decorator.js';
import { BattlesService } from './battles.service.js';
import type {
  CreateBattleInput,
  ScanPlayerInput,
  StartExamInput,
  StartMazeFightInput,
  StartTrainingInput,
} from './battles.types.js';

class BattleActionDto {
  /** Sent again unchanged on a retry, so an action never counts twice */
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  requestId!: string;
}

class CreateBattleDto extends BattleActionDto implements CreateBattleInput {
  @IsString()
  @IsNotEmpty()
  credentialValue!: string;

  @IsString()
  @IsNotEmpty()
  bossId!: string;

  @IsOptional()
  @IsString()
  displayId?: string;
}

class ScanPlayerDto implements ScanPlayerInput {
  @IsString()
  @IsNotEmpty()
  credentialValue!: string;

  @IsOptional()
  @IsString()
  displayId?: string;
}

class StartExamDto extends BattleActionDto implements StartExamInput {
  @IsString()
  @IsNotEmpty()
  credentialValue!: string;

  @IsOptional()
  @IsString()
  displayId?: string;
}

class StartTrainingDto extends BattleActionDto implements StartTrainingInput {
  @IsString()
  @IsNotEmpty()
  credentialValue!: string;

  @IsOptional()
  @IsString()
  displayId?: string;
}

class StartMazeFightDto extends BattleActionDto implements StartMazeFightInput {
  @IsString()
  @IsNotEmpty()
  credentialValue!: string;

  @IsString()
  @IsNotEmpty()
  placeId!: string;
}

class PlayCardDto extends BattleActionDto {
  @IsString()
  @IsNotEmpty()
  cardValue!: string;
}

@Controller('battles')
export class BattlesController {
  constructor(private readonly battlesService: BattlesService) {}

  @StaffOnly()
  @Post('scan')
  async scanPlayer(@Body() dto: ScanPlayerDto) {
    return this.battlesService.scanPlayer(dto);
  }

  @StaffOnly()
  @Post()
  async createBattle(@Body() dto: CreateBattleDto, @CurrentUser() operator: RequestUser) {
    return this.battlesService.createBattle(dto, operator.id);
  }

  /** Starts the exam for the adventurer's next rank */
  @StaffOnly()
  @Post('exam')
  async startExam(@Body() dto: StartExamDto, @CurrentUser() operator: RequestUser) {
    return this.battlesService.startExam(dto, operator.id);
  }

  /** Starts a training run at the dummy */
  @StaffOnly()
  @Post('training')
  async startTraining(@Body() dto: StartTrainingDto, @CurrentUser() operator: RequestUser) {
    return this.battlesService.startTraining(dto, operator.id);
  }

  /** Starts the fight at the place in a maze where the adventurer arrived */
  @StaffOnly()
  @Post('maze')
  async startMazeFight(@Body() dto: StartMazeFightDto, @CurrentUser() operator: RequestUser) {
    return this.battlesService.startMazeFight(dto, operator.id);
  }

  @StaffOnly()
  @Post(':id/attack')
  async attack(@Param('id') id: string, @Body() dto: BattleActionDto) {
    return this.battlesService.attack(id, dto.requestId);
  }

  @StaffOnly()
  @Post(':id/cards')
  @HttpCode(200)
  async playCard(@Param('id') id: string, @Body() dto: PlayCardDto) {
    return this.battlesService.playCard(id, dto.cardValue, dto.requestId);
  }

  /** Gives up an unfinished battle; it pays nothing and costs nothing */
  @StaffOnly()
  @Post(':id/abandon')
  @HttpCode(200)
  async abandonBattle(@Param('id') id: string) {
    return this.battlesService.abandonBattle(id);
  }

  /** The unfinished battle at a station, so a reopened phone can go on with it */
  @StaffOnly()
  @Get('active')
  async getActiveBattle(@Query('displayId') displayId = 'boss-01') {
    return { battle: await this.battlesService.findActiveBattle(displayId) };
  }

  @Get(':id')
  async getBattle(@Param('id') id: string) {
    return this.battlesService.getBattle(id);
  }
}
