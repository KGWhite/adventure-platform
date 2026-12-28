import { Injectable } from '@nestjs/common';
import { requireDatabase } from '../prisma/database-errors.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { levelForMerit } from '../progression/levels.js';
import type { Leaderboard } from './leaderboard.types.js';

const LEADERBOARD_SIZE = 10;

@Injectable()
export class LeaderboardService {
  constructor(private readonly prisma: PrismaService) {}

  /** Top adventurers by accumulated merit; those without merit are left out. */
  async getLeaderboard(): Promise<Leaderboard> {
    const profiles = await requireDatabase(() =>
      this.prisma.adventurerProfile.findMany({
        where: { merit: { gt: 0 } },
        orderBy: [{ merit: 'desc' }, { createdAt: 'asc' }, { id: 'asc' }],
        take: LEADERBOARD_SIZE,
        select: {
          displayName: true,
          merit: true,
          currentRank: { select: { code: true, name: true } },
        },
      }),
    );

    return {
      entries: profiles.map((profile) => ({
        place: profiles.findIndex((other) => other.merit === profile.merit) + 1,
        name: profile.displayName,
        rank: profile.currentRank,
        level: levelForMerit(profile.merit),
        merit: profile.merit,
      })),
    };
  }
}
