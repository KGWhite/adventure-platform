import { Injectable, NotFoundException } from '@nestjs/common';
import { Rank } from '@prisma/client';
import { requireDatabase } from '../prisma/database-errors.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type { UpdateRankExamDto } from './ranks.types.js';

@Injectable()
export class RanksService {
  constructor(private readonly prisma: PrismaService) {}

  async findAll(): Promise<Rank[]> {
    return this.prisma.rank.findMany({
      orderBy: { order: 'asc' },
    });
  }

  async findById(id: string): Promise<Rank> {
    const rank = await this.prisma.rank.findUnique({
      where: { id },
    });
    if (!rank) {
      throw new NotFoundException(`Rank with ID '${id}' not found`);
    }
    return rank;
  }

  /** Applies to exams started from now on; earlier passes stay valid. */
  async updateExam(id: string, dto: UpdateRankExamDto): Promise<Rank> {
    const { examRequired, examHp, examTurnLimit } = dto;
    return requireDatabase(async () => {
      await this.findById(id);
      return this.prisma.rank.update({
        where: { id },
        data: { examRequired, examHp, examTurnLimit },
      });
    });
  }

  async findByCode(code: string): Promise<Rank> {
    const rank = await this.prisma.rank.findUnique({
      where: { code },
    });
    if (!rank) {
      throw new NotFoundException(`Rank with code '${code}' not found`);
    }
    return rank;
  }
}
