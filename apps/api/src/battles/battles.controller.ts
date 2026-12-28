import { Body, Controller, Get, HttpCode, Param, Post } from '@nestjs/common';
import { IsNotEmpty, IsOptional, IsString } from 'class-validator';
import { CurrentUser, type RequestUser } from '../auth/decorators/current-user.decorator.js';
import { StaffOnly } from '../auth/decorators/staff-only.decorator.js';
import { BattlesService } from './battles.service.js';
import type { CreateBattleInput, ScanPlayerInput, StartExamInput } from './battles.types.js';

class CreateBattleDto implements CreateBattleInput {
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

class StartExamDto implements StartExamInput {
  @IsString()
  @IsNotEmpty()
  credentialValue!: string;

  @IsOptional()
  @IsString()
  displayId?: string;
}

class PlayCardDto {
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
  async startExam(@Body() dto: StartExamDto) {
    return this.battlesService.startExam(dto);
  }

  @StaffOnly()
  @Post(':id/attack')
  async attack(@Param('id') id: string) {
    return this.battlesService.attack(id);
  }

  @StaffOnly()
  @Post(':id/cards')
  @HttpCode(200)
  async playCard(@Param('id') id: string, @Body() dto: PlayCardDto) {
    return this.battlesService.playCard(id, dto.cardValue);
  }

  // Retries a payout or exam pass that could not be saved when the battle was won
  @StaffOnly()
  @Post(':id/reward')
  @HttpCode(200)
  async grantReward(@Param('id') id: string) {
    return this.battlesService.grantPendingReward(id);
  }

  @Get(':id')
  async getBattle(@Param('id') id: string) {
    return this.battlesService.getBattle(id);
  }
}
