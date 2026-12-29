import { Test, TestingModule } from '@nestjs/testing';
import type { MockInstance } from 'vitest';
import { BattlesService } from './battles.service.js';
import { BossesModule } from '../bosses/bosses.module.js';
import { CredentialsModule } from '../credentials/credentials.module.js';
import { EventsModule } from '../events/events.module.js';
import { PrismaModule } from '../prisma/prisma.module.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { EventsService } from '../events/events.service.js';
import { ActionCardsService } from '../action-cards/action-cards.service.js';
import { GoldService } from '../gold/gold.service.js';
import { ChestsService } from '../chests/chests.service.js';
import { InventoryService } from '../inventory/inventory.service.js';
import { MazesService } from '../mazes/mazes.service.js';
import { ProgressionService } from '../progression/progression.service.js';
import { PromotionsService } from '../promotions/promotions.service.js';
import { QuestsService } from '../quests/quests.service.js';
import { TrainingService } from '../training/training.service.js';
import { demoCredentialTable } from '../../test/helpers/demo-credentials.js';

// Minimal stand-in for the battles and battle_actions tables. Restarts, lost
// answers and failed writes run against a real database in
// test/battle-recovery.e2e-spec.ts
const battleTables = () => {
  const battles = new Map<string, any>();
  const actions = new Map<string, any>();
  return {
    battle: {
      create: vi.fn(async ({ data }: any) => void battles.set(data.id, { turnNumber: 0, ...data })),
      update: vi.fn(async ({ where, data }: any) => void Object.assign(battles.get(where.id), data)),
      findUnique: vi.fn(async ({ where }: any) => battles.get(where.id) ?? null),
      findUniqueOrThrow: vi.fn(async ({ where }: any) => battles.get(where.id)),
      findFirst: vi.fn().mockResolvedValue(null),
    },
    battleAction: {
      create: vi.fn(async ({ data }: any) => void actions.set(data.requestId, data)),
      findUnique: vi.fn(async ({ where }: any) => actions.get(where.requestId) ?? null),
    },
  };
};

describe('BattlesService (Vertical Slice MVP)', () => {
  let requests = 0;
  const newId = () => `request-${++requests}`;
  let credentials: ReturnType<typeof demoCredentialTable>;
  let prisma: any;
  let battlesService: BattlesService;
  let eventsService: EventsService;
  let questsService: QuestsService;
  let chestsService: {
    findLearnedSkills: ReturnType<typeof vi.fn>;
    dropFromVictory: ReturnType<typeof vi.fn>;
  };
  let inventoryService: { getEquipmentStats: ReturnType<typeof vi.fn> };
  let actionCardsService: { resolve: ReturnType<typeof vi.fn> };
  let progressionService: { syncLevel: ReturnType<typeof vi.fn>; emitLevelUp: ReturnType<typeof vi.fn> };

  beforeEach(async () => {
    actionCardsService = {
      resolve: vi.fn().mockImplementation(async (value: string) => ({
        value,
        type: value.split('-')[1].toUpperCase(),
        enabled: true,
      })),
    };
    progressionService = { syncLevel: vi.fn().mockResolvedValue(null), emitLevelUp: vi.fn() };
    inventoryService = {
      getEquipmentStats: vi.fn().mockResolvedValue({ attack: 0, defense: 0 }),
    };
    chestsService = {
      findLearnedSkills: vi.fn().mockResolvedValue([]),
      dropFromVictory: vi.fn().mockResolvedValue(null),
    };
    credentials = demoCredentialTable();
    prisma = {
      $transaction: vi.fn(async (run) => run(prisma)),
      credential: credentials,
      adventurerProfile: { update: vi.fn() },
      meritLedger: { create: vi.fn() },
      boss: { findUnique: vi.fn().mockResolvedValue(null) },
      ...battleTables(),
    };
    const module: TestingModule = await Test.createTestingModule({
      imports: [PrismaModule, EventsModule, CredentialsModule, BossesModule],
      providers: [
        BattlesService,
        { provide: GoldService, useValue: { change: vi.fn() } },
        { provide: ChestsService, useValue: chestsService },
        { provide: MazesService, useValue: {} },
        { provide: InventoryService, useValue: inventoryService },
        { provide: ActionCardsService, useValue: actionCardsService },
        { provide: ProgressionService, useValue: progressionService },
        { provide: TrainingService, useValue: { countPaidRunsLeft: vi.fn().mockResolvedValue(3) } },
        { provide: PromotionsService, useValue: { getStatus: vi.fn().mockResolvedValue(null) } },
        {
          provide: QuestsService,
          useValue: {
            onBossDefeated: vi.fn().mockResolvedValue(null),
          },
        },
      ],
    })
      .overrideProvider(PrismaService)
      .useValue(prisma)
      .compile();

    battlesService = module.get<BattlesService>(BattlesService);
    eventsService = module.get<EventsService>(EventsService);
  });

  it('should scan and resolve player identity from demo credential', async () => {
    const emitSpy = vi.spyOn(eventsService, 'emitPlayerScanned');
    const result = await battlesService.scanPlayer({
      credentialValue: 'cred-demo-001',
      displayId: 'boss-01',
    });

    expect(result.success).toBe(true);
    expect(result.player.name).toBe('Aria');
    expect(result.player.level).toBe(1);
    expect(result.player.gold).toBe(50);
    expect(result.player.merit).toBe(20);
    expect(emitSpy).toHaveBeenCalledWith('boss-01', expect.objectContaining({
      player: expect.objectContaining({ name: 'Aria' }),
    }));
  });

  it('should create a battle and emit battle.started event', async () => {
    const emitSpy = vi.spyOn(eventsService, 'emitBattleStarted');
    const battle = await battlesService.createBattle({
      credentialValue: 'cred-demo-001',
      bossId: 'boss-01',
      displayId: 'boss-01',
      requestId: newId(),
    });

    expect(battle.status).toBe('active');
    expect(battle.playerName).toBe('Aria');
    expect(battle.bossName).toBe('Black Knight');
    expect(battle.playerHp).toBe(100);
    expect(battle.bossHp).toBe(150);
    expect(emitSpy).toHaveBeenCalledWith('boss-01', expect.objectContaining({
      battleId: battle.id,
      player: expect.objectContaining({ name: 'Aria' }),
      boss: expect.objectContaining({ name: 'Black Knight' }),
    }));
  });

  it('should execute attack and update damage and grant rewards upon victory', async () => {
    const battle = await battlesService.createBattle({
      credentialValue: 'cred-demo-001',
      bossId: 'boss-01',
      displayId: 'boss-01',
      requestId: newId(),
    });

    // Execute turns until victory
    let currentBattle = battle;
    while (currentBattle.status === 'active') {
      currentBattle = await battlesService.attack(currentBattle.id, newId());
    }

    expect(['victory', 'defeat']).toContain(currentBattle.status);
    if (currentBattle.status === 'victory') {
      expect(currentBattle.bossHp).toBe(0);
      expect(currentBattle.reward).not.toBeNull();
      expect(currentBattle.reward?.gold).toBe(120);
      expect(currentBattle.reward?.merit).toBe(10);
      expect(currentBattle.reward?.item).toBe('Black Knight Medal');
    }
  });

  describe('equipment stats', () => {
    afterEach(() => {
      vi.restoreAllMocks();
    });

    async function firstTurnWith(stats: { attack: number; defense: number }, roll: number) {
      inventoryService.getEquipmentStats.mockResolvedValue(stats);
      const battle = await battlesService.createBattle({
        credentialValue: 'cred-demo-001',
        bossId: 'boss-01',
        displayId: 'boss-01',
        requestId: newId(),
      });
      vi.spyOn(Math, 'random').mockReturnValue(roll);
      const updated = await battlesService.attack(battle.id, newId());
      return { battle, turn: updated.lastTurn! };
    }

    it('keeps base damage ranges without equipment', async () => {
      expect((await firstTurnWith({ attack: 0, defense: 0 }, 0)).turn).toMatchObject({
        playerDamage: 32,
        bossDamage: 12,
      });
      expect((await firstTurnWith({ attack: 0, defense: 0 }, 0.9999)).turn).toMatchObject({
        playerDamage: 45,
        bossDamage: 20,
      });
    });

    it('adds weapon attack and subtracts armor defense', async () => {
      const low = await firstTurnWith({ attack: 3, defense: 3 }, 0);
      expect(low.turn).toMatchObject({ playerDamage: 35, bossDamage: 9 });
      expect(low.battle).toMatchObject({ playerAttack: 3, playerDefense: 3 });

      const high = await firstTurnWith({ attack: 3, defense: 3 }, 0.9999);
      expect(high.turn).toMatchObject({ playerDamage: 48, bossDamage: 17 });
    });

    it('never lets boss damage drop below 1', async () => {
      const { turn } = await firstTurnWith({ attack: 0, defense: 50 }, 0.9999);
      expect(turn.bossDamage).toBe(1);
    });

    it('includes equipment stats in battle.started', async () => {
      const emitSpy = vi.spyOn(eventsService, 'emitBattleStarted');
      inventoryService.getEquipmentStats.mockResolvedValue({ attack: 8, defense: 6 });
      await battlesService.createBattle({
        credentialValue: 'cred-demo-001',
        bossId: 'boss-01',
        displayId: 'boss-01',
        requestId: newId(),
      });
      expect(emitSpy).toHaveBeenCalledWith('boss-01', expect.objectContaining({
        player: expect.objectContaining({ attack: 8, defense: 6 }),
      }));
    });

    it('does not start a battle when equipment cannot be read', async () => {
      inventoryService.getEquipmentStats.mockRejectedValue(new Error('db down'));
      const start = battlesService.createBattle({
        credentialValue: 'cred-demo-001',
        bossId: 'boss-01',
        displayId: 'boss-01',
        requestId: newId(),
      });
      await expect(start).rejects.toThrow('db down');
    });
  });

  describe('action cards', () => {
    let battleId: string;
    let emitSpy: MockInstance<EventsService['emit']>;

    const play = (cardValue: string) => battlesService.playCard(battleId, cardValue, newId());
    const emittedTypes = () => emitSpy.mock.calls.map((call) => call[0]);

    beforeEach(async () => {
      vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
      const battle = await battlesService.createBattle({
        credentialValue: 'cred-demo-001',
        bossId: 'boss-01',
        displayId: 'boss-01',
        requestId: newId(),
      });
      battleId = battle.id;
      // Combo rules are tested with every skill learned; level locks are tested below
      (battlesService as any).battles.get(battleId).playerLevel = 5;
      vi.spyOn(Math, 'random').mockReturnValue(0); // base damage 32, boss counter 12
      emitSpy = vi.spyOn(eventsService, 'emit');
    });

    afterEach(() => {
      vi.useRealTimers();
      vi.restoreAllMocks();
    });

    it('casts a normal attack immediately for a strike card', async () => {
      const res = await play('card-strike-001');
      expect(res).toMatchObject({
        result: 'cast',
        skill: { id: 'strike', damage: 32, bossCountered: true },
        castSlot: [],
      });
      expect(res.battle).toMatchObject({ bossHp: 118, playerHp: 88 });
      expect(emittedTypes()).toEqual(['card.scanned', 'skill.cast', 'battle.damage']);
    });

    it('charges an element card and combines fire + wind into fire tornado', async () => {
      const charged = await play('card-fire-001');
      expect(charged).toMatchObject({ result: 'charged', skill: null, castSlot: [{ type: 'FIRE' }] });
      expect(new Date(charged.comboDeadline!).getTime() - Date.now()).toBe(6000);

      const cast = await play('card-wind-001');
      expect(cast).toMatchObject({ result: 'cast', skill: { id: 'fire-tornado', damage: 64 }, castSlot: [] });
      expect(cast.comboDeadline).toBeNull();
    });

    it('steam burst skips the boss counter', async () => {
      await play('card-water-001');
      const res = await play('card-fire-001');
      expect(res.skill).toMatchObject({ id: 'steam-burst', damage: 48, bossCountered: false });
      expect(res.battle.lastTurn).toMatchObject({ bossDamage: 0 });
      expect(res.battle.playerHp).toBe(100);
    });

    it('secret skills change the damage or the counter-attack', async () => {
      const battles = (battlesService as any).battles;
      const cast = async (element: string, skillId: string) => {
        battles.get(battleId).learnedSecrets = [skillId];
        await play(`card-${element}-001`);
        const { skill, battle } = await play(`card-${element}-002`);
        expect(skill!.id).toBe(skillId);
        return { damage: battle.lastTurn!.playerDamage, counter: battle.lastTurn!.bossDamage };
      };

      expect(await cast('fire', 'flame-burst')).toEqual({ damage: 56, counter: 12 });
      expect(await cast('water', 'water-shield')).toEqual({ damage: 32, counter: 6 });
      expect(await cast('wind', 'gale-step')).toEqual({ damage: 32, counter: 0 });
    });

    it('healing rain restores HP up to maxHp', async () => {
      await play('card-strike-001'); // player 100 -> 88
      await play('card-water-001');
      const res = await play('card-wind-001');
      expect(res.skill).toMatchObject({ id: 'healing-rain', damage: 0, heal: 12 });
      expect(res.battle).toMatchObject({ bossHp: 118, playerHp: 88 }); // healed to 100, countered 12
    });

    it('element followed by strike casts element slash', async () => {
      await play('card-wind-002');
      const res = await play('card-strike-002');
      expect(res.skill).toMatchObject({ id: 'element-slash', damage: 48 });
    });

    it('two cards of the same element fizzle without any HP change', async () => {
      await play('card-fire-001');
      const res = await play('card-fire-002');
      expect(res).toMatchObject({ result: 'fizzled', skill: null, castSlot: [] });
      expect(res.battle).toMatchObject({ bossHp: 150, playerHp: 100 });
      expect(emittedTypes()).toEqual(['card.scanned', 'card.scanned', 'skill.fizzled']);
    });

    it('casts element bolt when the combo window expires', async () => {
      await play('card-fire-001');
      emitSpy.mockClear();
      await vi.advanceTimersByTimeAsync(6000);

      expect(emittedTypes()).toEqual(['skill.cast', 'battle.damage']);
      expect(emitSpy.mock.calls[0][2]).toMatchObject({ skillId: 'element-bolt', damage: 32, cards: ['FIRE'] });
      const battle = await battlesService.getBattle(battleId);
      expect(battle).toMatchObject({ castSlot: [], comboDeadline: null, bossHp: 118 });
    });

    it('ignores the same card within the cooldown but accepts another card of the same type', async () => {
      await play('card-strike-001');
      emitSpy.mockClear();

      const repeat = await play('card-strike-001');
      expect(repeat.result).toBe('cooldown');
      expect(emitSpy).not.toHaveBeenCalled();

      expect((await play('card-strike-002')).result).toBe('cast');
      await vi.advanceTimersByTimeAsync(2000);
      expect((await play('card-strike-001')).result).toBe('cast');
    });

    it('resolves a combo only once when a card and the timeout race', async () => {
      await play('card-fire-001');
      await vi.advanceTimersByTimeAsync(5999);
      emitSpy.mockClear();

      const pending = play('card-wind-001');
      await vi.advanceTimersByTimeAsync(1);
      await pending;
      await vi.advanceTimersByTimeAsync(10);

      expect(emittedTypes().filter((type) => type === 'skill.cast')).toHaveLength(1);
      const battle = await battlesService.getBattle(battleId);
      expect(battle.castSlot).toEqual([]);
    });

    it('rejects cards after the battle has ended', async () => {
      (battlesService as any).battles.get(battleId).status = 'victory';
      await expect(play('card-strike-001')).rejects.toMatchObject({
        response: expect.objectContaining({ code: 'BATTLE_NOT_ACTIVE' }),
      });
    });

    it('keeps the cast slot when the button attack is used', async () => {
      await play('card-fire-001');
      const battle = await battlesService.attack(battleId, newId());
      expect(battle.castSlot.map((entry) => entry.type)).toEqual(['FIRE']);
      expect(battle.bossHp).toBe(118);
    });
  });

  describe('skill level locks', () => {
    const start = async (credentialValue: string) => {
      const battle = await battlesService.createBattle({ credentialValue, bossId: 'boss-01', displayId: 'boss-01', requestId: newId() });
      return battle.id;
    };

    beforeEach(() => {
      vi.spyOn(Math, 'random').mockReturnValue(0); // base damage 32, boss counter 12
    });

    afterEach(() => {
      vi.restoreAllMocks();
    });

    it('snapshots the level from merit and includes it in battle.started', async () => {
      const startedSpy = vi.spyOn(eventsService, 'emitBattleStarted');
      const battleId = await start('cred-demo-002'); // Leon, merit 50
      expect((await battlesService.getBattle(battleId)).playerLevel).toBe(3);
      expect(startedSpy).toHaveBeenCalledWith('boss-01', expect.objectContaining({
        player: expect.objectContaining({ level: 3 }),
      }));
    });

    it('replaces an unlearned combo with element bolt and reports the locked skill', async () => {
      const castSpy = vi.spyOn(eventsService, 'emitSkillCast');
      const battleId = await start('ADV-DEV-001-QR'); // Rookie, merit 0 -> Lv1
      await battlesService.playCard(battleId, 'card-fire-001', newId());
      const res = await battlesService.playCard(battleId, 'card-wind-001', newId());

      expect(res.skill).toMatchObject({
        id: 'element-bolt',
        damage: 32,
        lockedSkill: { id: 'fire-tornado', name: '火焰龍捲', requiredLevel: 3 },
      });
      expect(castSpy).toHaveBeenCalledWith('boss-01', expect.objectContaining({
        skillId: 'element-bolt',
        cards: ['FIRE', 'WIND'],
        lockedSkill: expect.objectContaining({ id: 'fire-tornado' }),
      }));

      await battlesService.playCard(battleId, 'card-water-001', newId());
      const slash = await battlesService.playCard(battleId, 'card-strike-001', newId());
      expect(slash.skill).toMatchObject({ id: 'element-bolt', lockedSkill: { id: 'element-slash', requiredLevel: 2 } });
    });

    it('keeps strike, fizzle and timeout bolt available at Lv1', async () => {
      const battleId = await start('ADV-DEV-001-QR');
      expect((await battlesService.playCard(battleId, 'card-strike-001', newId())).skill).toMatchObject({
        id: 'strike',
        lockedSkill: null,
      });
      await battlesService.playCard(battleId, 'card-fire-001', newId());
      expect((await battlesService.playCard(battleId, 'card-fire-002', newId())).result).toBe('fizzled');
    });

    it('allows learned combos and locks higher ones at Lv3', async () => {
      const battleId = await start('cred-demo-002'); // Leon, Lv3
      await battlesService.playCard(battleId, 'card-fire-001', newId());
      expect((await battlesService.playCard(battleId, 'card-wind-001', newId())).skill).toMatchObject({
        id: 'fire-tornado',
        lockedSkill: null,
      });
      await battlesService.playCard(battleId, 'card-water-001', newId());
      expect((await battlesService.playCard(battleId, 'card-wind-002', newId())).skill).toMatchObject({
        id: 'element-bolt',
        lockedSkill: { id: 'healing-rain', requiredLevel: 4 },
      });
    });

    it('does not change the level snapshot when merit grows mid-battle', async () => {
      const battleId = await start('ADV-DEV-001-QR');
      credentials.rows.find((row) => row.adventurer.id === 'adv-rookie')!.adventurer.merit = 500;
      await battlesService.playCard(battleId, 'card-fire-001', newId());
      const res = await battlesService.playCard(battleId, 'card-wind-001', newId());
      expect(res.skill?.lockedSkill?.id).toBe('fire-tornado');
    });

    it('reports a level up from a boss victory', async () => {
      const levelUp = {
        from: 2,
        to: 3,
        unlockedSkills: [{ id: 'fire-tornado', name: '火焰龍捲', cards: ['FIRE', 'WIND'], requiredLevel: 3 }],
      };
      progressionService.syncLevel.mockResolvedValue(levelUp);
      vi.spyOn(Math, 'random').mockReturnValue(0.9999); // 45 damage per turn
      const battleId = await start('cred-demo-001');

      let battle = await battlesService.getBattle(battleId);
      while (battle.status === 'active') {
        battle = await battlesService.attack(battleId, newId());
      }

      expect(battle.status).toBe('victory');
      expect(battle.reward?.levelUp).toEqual(levelUp);
      expect(progressionService.emitLevelUp).toHaveBeenCalledWith(
        'boss-01',
        expect.objectContaining({ name: 'Aria' }),
        levelUp,
        'BATTLE_VICTORY',
      );
    });
  });
});
