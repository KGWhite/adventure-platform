import { Injectable } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { requireDatabase } from '../prisma/database-errors.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type { TrainingSettings, UpdateTrainingSettingsDto } from './training.types.js';

const SETTINGS_ID = 1;

/** Used until an admin saves other rules. */
const DEFAULT_SETTINGS: TrainingSettings = {
  turnLimit: 5,
  rewardGold: 10,
  rewardMerit: 5,
  paidRunsPerDay: 3,
};

const DAY_MS = 24 * 60 * 60 * 1000;
/** Paid runs are counted per day in Taiwan, which has no daylight saving time. */
const TAIWAN_OFFSET_MS = 8 * 60 * 60 * 1000;

export function startOfTaiwanDay(now: number): Date {
  return new Date(Math.floor((now + TAIWAN_OFFSET_MS) / DAY_MS) * DAY_MS - TAIWAN_OFFSET_MS);
}

@Injectable()
export class TrainingService {
  constructor(private readonly prisma: PrismaService) {}

  async getSettings(tx: Prisma.TransactionClient = this.prisma): Promise<TrainingSettings> {
    const row = await requireDatabase(() =>
      tx.trainingSettings.findUnique({ where: { id: SETTINGS_ID }, omit: { id: true } }),
    );
    return row ?? DEFAULT_SETTINGS;
  }

  /** Turns and rewards apply to runs started from now on, the daily limit at once. */
  async updateSettings(settings: UpdateTrainingSettingsDto): Promise<TrainingSettings> {
    return requireDatabase(() =>
      this.prisma.trainingSettings.upsert({
        where: { id: SETTINGS_ID },
        create: { id: SETTINGS_ID, ...settings },
        update: { ...settings },
        omit: { id: true },
      }),
    );
  }

  /** Runs that still pay today. */
  async countPaidRunsLeft(
    playerId: string,
    tx: Prisma.TransactionClient = this.prisma,
  ): Promise<number> {
    const { paidRunsPerDay } = await this.getSettings(tx);
    const paidToday = await requireDatabase(() =>
      tx.battle.count({
        where: { playerId, paidTraining: true, endedAt: { gte: startOfTaiwanDay(Date.now()) } },
      }),
    );
    return Math.max(0, paidRunsPerDay - paidToday);
  }
}
