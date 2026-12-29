import { Injectable, NotFoundException } from '@nestjs/common';
import { requireDatabase } from '../prisma/database-errors.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type { BossData, UpdateBossDto } from './bosses.types.js';

const DEFAULT_BOSS: BossData = {
  id: 'boss-01',
  name: 'Black Knight',
  hp: 150,
  maxHp: 150,
  attackPower: 15,
  rewardGold: 120,
  rewardMerit: 10,
  trophy: 'Black Knight Medal',
  mazeOnly: false,
};

@Injectable()
export class BossesService {
  private readonly inMemoryBosses = new Map<string, BossData>([
    [DEFAULT_BOSS.id, { ...DEFAULT_BOSS }],
    ['black-knight', { ...DEFAULT_BOSS, id: 'black-knight' }],
  ]);

  constructor(private readonly prisma: PrismaService) {}

  async findAll(): Promise<BossData[]> {
    try {
      const dbBosses = await (this.prisma as any).boss?.findMany?.({ orderBy: { createdAt: 'asc' } });
      if (dbBosses && dbBosses.length > 0) {
        return dbBosses.map((b: any) => ({
          id: b.id,
          name: b.name,
          hp: b.hp,
          maxHp: b.maxHp,
          attackPower: b.attackPower,
          rewardGold: b.rewardGold,
          rewardMerit: b.rewardMerit,
          trophy: b.trophy,
          mazeOnly: b.mazeOnly,
        }));
      }
    } catch {
      // Fallback to in-memory store
    }
    return Array.from(this.inMemoryBosses.values());
  }

  /** Applies to battles started from now on. */
  async update(
    id: string,
    { maxHp, attackPower, rewardGold, rewardMerit }: UpdateBossDto,
  ): Promise<BossData> {
    const updated = await requireDatabase(() =>
      this.prisma.boss.updateMany({
        where: { id },
        data: { hp: maxHp, maxHp, attackPower, rewardGold, rewardMerit },
      }),
    );
    if (updated.count === 0) {
      throw new NotFoundException(`Boss with ID '${id}' not found`);
    }
    return this.findById(id);
  }

  async findById(id: string): Promise<BossData> {
    try {
      const dbBoss = await (this.prisma as any).boss?.findUnique?.({
        where: { id },
      });
      if (dbBoss) {
        return {
          id: dbBoss.id,
          name: dbBoss.name,
          hp: dbBoss.hp,
          maxHp: dbBoss.maxHp,
          attackPower: dbBoss.attackPower,
          rewardGold: dbBoss.rewardGold,
          rewardMerit: dbBoss.rewardMerit,
          trophy: dbBoss.trophy,
          mazeOnly: dbBoss.mazeOnly,
        };
      }
    } catch {
      // Fallback
    }

    const boss = this.inMemoryBosses.get(id);
    if (!boss) {
      // If requested boss is 'boss-01' or 'black-knight', return default
      if (id === 'boss-01' || id === 'black-knight') {
        return { ...DEFAULT_BOSS, id };
      }
      throw new NotFoundException(`Boss with ID '${id}' not found`);
    }

    return { ...boss };
  }
}
