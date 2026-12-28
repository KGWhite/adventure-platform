import type { PrismaService } from '../../src/prisma/prisma.service.js';

/** Frees every station: a test may leave its battle unfinished. */
export async function endActiveBattles(prisma: PrismaService) {
  await prisma.battle.updateMany({ where: { status: 'active' }, data: { status: 'abandoned' } });
}
