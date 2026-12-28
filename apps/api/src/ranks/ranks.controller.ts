import { Body, Controller, Get, Param, Patch, UseGuards } from '@nestjs/common';
import { Rank, Role } from '@prisma/client';
import { Roles } from '../auth/decorators/roles.decorator.js';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard.js';
import { RolesGuard } from '../auth/guards/roles.guard.js';
import { RanksService } from './ranks.service.js';
import { UpdateRankExamDto } from './ranks.types.js';

@Controller('ranks')
export class RanksController {
  constructor(private readonly ranksService: RanksService) {}

  @Get()
  async listRanks(): Promise<Rank[]> {
    return this.ranksService.findAll();
  }

  @Get(':id')
  async getRank(@Param('id') id: string): Promise<Rank> {
    return this.ranksService.findById(id);
  }

  @Patch(':id/exam')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.ADMIN)
  async updateExam(@Param('id') id: string, @Body() dto: UpdateRankExamDto): Promise<Rank> {
    return this.ranksService.updateExam(id, dto);
  }
}
