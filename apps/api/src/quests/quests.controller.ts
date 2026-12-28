import {
  Body,
  Controller,
  Get,
  Param,
  Post,
  Put,
  UseGuards,
} from '@nestjs/common';
import { Role } from '@prisma/client';
import { CurrentUser, type RequestUser } from '../auth/decorators/current-user.decorator.js';
import { Roles } from '../auth/decorators/roles.decorator.js';
import { StaffOnly } from '../auth/decorators/staff-only.decorator.js';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard.js';
import { RolesGuard } from '../auth/guards/roles.guard.js';
import { QuestsService } from './quests.service.js';
import {
  AcceptQuestDto,
  GuildScanDto,
  SaveQuestDto,
} from './quests.types.js';

@Controller()
export class QuestsController {
  constructor(private readonly questsService: QuestsService) {}

  // 1. Quests definition list
  @Get('quests')
  async listQuests() {
    return this.questsService.findAll();
  }

  // 2. Single quest details
  @Get('quests/:id')
  async getQuest(@Param('id') id: string) {
    return this.questsService.findById(id);
  }

  // 3. Accept quest -> creates PlayerQuest instance
  @StaffOnly()
  @Post('player-quests')
  async acceptQuest(@Body() dto: AcceptQuestDto) {
    return this.questsService.acceptQuest(dto);
  }

  // 4. Get active quest for player
  @Get('player-quests/player/:playerId')
  async getActivePlayerQuest(@Param('playerId') playerId: string) {
    return this.questsService.findActivePlayerQuest(playerId);
  }

  // 5. Claim reward for completed quest
  @StaffOnly()
  @Post('player-quests/:id/claim')
  async claimReward(@Param('id') id: string, @CurrentUser() operator: RequestUser) {
    return this.questsService.claimReward(id, operator.id);
  }

  /** Confirms a staff_confirm quest on site and pays its reward. */
  @StaffOnly()
  @Post('player-quests/:id/confirm')
  async confirmQuest(@Param('id') id: string, @CurrentUser() operator: RequestUser) {
    return this.questsService.confirmQuest(id, operator.id);
  }

  /** Drops an unfinished quest, so the adventurer can accept another one. */
  @StaffOnly()
  @Post('player-quests/:id/abandon')
  async abandonQuest(@Param('id') id: string) {
    return this.questsService.abandonQuest(id);
  }

  // 6. Guild Terminal Scan (Card scan -> Player + Active Quest + Available Quests)
  @StaffOnly()
  @Post('guild/scan')
  async scanGuild(@Body() dto: GuildScanDto) {
    return this.questsService.scanGuild(dto.credentialValue, dto.displayId);
  }

  // 7. Admin: list (including disabled), create and edit quest definitions
  @Get('admin/quests')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.ADMIN)
  async listAllQuests() {
    return this.questsService.findAllForAdmin();
  }

  @Post('quests')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.ADMIN)
  async createQuest(@Body() dto: SaveQuestDto) {
    return this.questsService.createQuest(dto);
  }

  @Put('quests/:id')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.ADMIN)
  async updateQuest(@Param('id') id: string, @Body() dto: SaveQuestDto) {
    return this.questsService.updateQuest(id, dto);
  }
}
