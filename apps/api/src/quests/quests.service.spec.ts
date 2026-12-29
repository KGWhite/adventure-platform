import { BadRequestException, ServiceUnavailableException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { Prisma } from '@prisma/client';
import { ChestsService } from '../chests/chests.service.js';
import { CredentialsModule } from '../credentials/credentials.module.js';
import { EventsModule } from '../events/events.module.js';
import { EventsService } from '../events/events.service.js';
import { GoldService } from '../gold/gold.service.js';
import { InventoryService } from '../inventory/inventory.service.js';
import { PromotionsService } from '../promotions/promotions.service.js';
import { ProgressionService } from '../progression/progression.service.js';
import { PrismaModule } from '../prisma/prisma.module.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { demoCredentialTable } from '../../test/helpers/demo-credentials.js';
import { QuestsService } from './quests.service.js';

describe('QuestsService (Guild + Quest Vertical Slice)', () => {
  let questsService: QuestsService;
  let eventsService: EventsService;
  let prisma: any;

  // Minimal stand-in for the player_quests table
  const playerQuestTable = () => {
    const rows = new Map<string, any>();
    return {
      findFirst: vi.fn(async ({ where }: any) => {
        const row = [...rows.values()].find(
          (r) =>
            r.playerId === where.playerId &&
            (where.status.in ?? [where.status]).includes(r.status),
        );
        return row ? { ...row, quest: { objectiveType: 'defeat_boss', targetId: 'boss-01' } } : null;
      }),
      create: vi.fn(async ({ data }: any) => {
        rows.set(data.id, { completedAt: null, claimedAt: null, ...data });
      }),
      groupBy: vi.fn().mockResolvedValue([]),
      updateMany: vi.fn(async ({ where, data }: any) => {
        rows.set(where.id, { ...rows.get(where.id), ...data });
        return { count: 1 };
      }),
    };
  };

  beforeEach(async () => {
    prisma = {
      $transaction: vi.fn().mockImplementation(async (cb: any) => cb(prisma)),
      quest: {
        findMany: vi.fn().mockRejectedValue(new Error('offline')),
        findUnique: vi.fn().mockRejectedValue(new Error('offline')),
      },
      playerQuest: playerQuestTable(),
      adventurerProfile: {
        findUnique: vi.fn().mockResolvedValue(null),
        update: vi.fn(),
      },
      meritLedger: {
        create: vi.fn(),
      },
      credential: demoCredentialTable(),
    };
    const module: TestingModule = await Test.createTestingModule({
      imports: [PrismaModule, EventsModule, CredentialsModule],
      providers: [
        QuestsService,
        { provide: ChestsService, useValue: { findUnopened: vi.fn().mockResolvedValue([]) } },
        { provide: GoldService, useValue: { change: vi.fn() } },
        {
          provide: ProgressionService,
          useValue: { syncLevel: vi.fn().mockResolvedValue(null), emitLevelUp: vi.fn() },
        },
        {
          provide: PromotionsService,
          useValue: {
            getStatus: vi.fn().mockResolvedValue(null),
            celebratePending: vi.fn().mockResolvedValue(null),
          },
        },
        {
          provide: InventoryService,
          useValue: {
            getInventory: vi.fn().mockRejectedValue(new Error('no inventory')),
            lockPlayer: vi.fn(),
          },
        },
      ],
    })
      .overrideProvider(PrismaService)
      .useValue(prisma)
      .compile();

    questsService = module.get<QuestsService>(QuestsService);
    eventsService = module.get<EventsService>(EventsService);
  });

  describe('Test 1: Guild Scan & Quest Listing', () => {
    it('should list available quests with Black Knight defeat objective', async () => {
      const quests = await questsService.findAll();
      expect(quests.length).toBeGreaterThan(0);
      const blackKnightQuest = quests.find((q) => q.targetId === 'boss-01');
      expect(blackKnightQuest).toBeDefined();
      expect(blackKnightQuest?.objectiveType).toBe('defeat_boss');
      expect(blackKnightQuest?.rewardGold).toBe(100);
      expect(blackKnightQuest?.rewardMerit).toBe(30);
    });

    it('should scan adventurer credential and return status with no active quest initially', async () => {
      const emitSpy = vi.spyOn(eventsService, 'emitPlayerScanned');
      const result = await questsService.scanGuild('cred-demo-001', 'guild-01');

      expect(result.player.name).toBe('Aria');
      expect(result.player.gold).toBe(50);
      expect(result.player.merit).toBe(20);
      expect(result.activeQuest).toBeNull();
      expect(result.availableQuests.length).toBeGreaterThan(0);
      expect(emitSpy).toHaveBeenCalledWith('guild-01', expect.objectContaining({
        player: expect.objectContaining({ name: 'Aria' }),
      }));
    });
  });

  describe('Test 2: Accept Quest', () => {
    it('should accept Defeat Black Knight quest for player and emit quest.accepted', async () => {
      const emitSpy = vi.spyOn(eventsService, 'emitQuestAccepted');
      const pq = await questsService.acceptQuest({
        credentialValue: 'cred-demo-001',
        questId: 'quest-defeat-black-knight',
      });

      expect(pq.status).toBe('accepted');
      expect(pq.progress).toBe(0);
      expect(pq.targetCount).toBe(1);
      expect(pq.playerId).toBe('adv-aria');
      expect(emitSpy).toHaveBeenCalledWith('guild-01', expect.objectContaining({
        playerQuestId: pq.id,
        questId: 'quest-defeat-black-knight',
        playerId: 'adv-aria',
      }));
    });

    it('should prevent accepting a second quest when player already has an active quest', async () => {
      // First acceptance
      await questsService.acceptQuest({
        credentialValue: 'cred-demo-002',
        questId: 'quest-defeat-black-knight',
      });

      // Second acceptance attempt should be rejected
      await expect(
        questsService.acceptQuest({
          credentialValue: 'cred-demo-002',
          questId: 'quest-defeat-black-knight',
        }),
      ).rejects.toThrow(BadRequestException);
    });
  });

  describe('Test 3 & Test 7: Boss Battle & Quest Progress Handler', () => {
    it('should NOT advance quest progress when defeated boss does not match targetId', async () => {
      // Setup player with active quest
      await questsService.acceptQuest({
        playerId: 'player-test-mismatch',
        questId: 'quest-defeat-black-knight',
      });

      // Defeat an unrelated boss
      const result = await questsService.onBossDefeated(prisma, 'player-test-mismatch', 'goblin-boss-99');
      expect(result).toBeNull();

      const activeQuest = await questsService.findActivePlayerQuest('player-test-mismatch');
      expect(activeQuest?.progress).toBe(0);
      expect(activeQuest?.status).toBe('accepted');
    });

    it('should advance progress and transition status to completed upon defeating target boss', async () => {
      const emitCompletedSpy = vi.spyOn(eventsService, 'emitQuestCompleted');

      const pq = await questsService.acceptQuest({
        playerId: 'player-test-victory',
        questId: 'quest-defeat-black-knight',
      });

      // Defeat Black Knight (boss-01)
      const updated = await questsService.onBossDefeated(prisma, 'player-test-victory', 'boss-01');

      expect(updated).toMatchObject({ progress: 1, completed: true });
      // Announced by the caller, once the victory is saved
      expect(emitCompletedSpy).not.toHaveBeenCalled();
      questsService.announceBossProgress(updated!, 'boss-01');
      expect(emitCompletedSpy).toHaveBeenCalledWith('guild-01', expect.objectContaining({
        playerQuestId: pq.id,
        playerId: 'player-test-victory',
      }));
    });
  });

  // Payout, double claims and rollback run against a real database in
  // test/quest-claim.e2e-spec.ts
  describe('Test 4: Claim Reward without a database', () => {
    it('should answer 503 and announce nothing when the database is unavailable', async () => {
      const pq = await questsService.acceptQuest({
        credentialValue: 'cred-demo-001',
        questId: 'quest-defeat-black-knight',
      });
      await questsService.onBossDefeated(prisma, pq.playerId, 'boss-01');
      const before = await questsService.scanGuild('cred-demo-001');
      const emitClaimedSpy = vi.spyOn(eventsService, 'emitQuestRewardClaimed');
      prisma.$transaction.mockRejectedValueOnce(
        new Prisma.PrismaClientInitializationError('connection refused', 'test'),
      );

      await expect(questsService.claimReward(pq.id, 'staff-1')).rejects.toThrow(ServiceUnavailableException);

      expect(emitClaimedSpy).not.toHaveBeenCalled();
      // Still waiting at the counter, so the claim can be retried
      const scanned = await questsService.scanGuild('cred-demo-001');
      expect(scanned.activeQuest?.status).toBe('completed');
      expect(scanned.player).toEqual(before.player);
    });
  });
});
