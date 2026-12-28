import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import type { ActionCardType } from '@prisma/client';
import { ActionCardsService } from '../action-cards/action-cards.service.js';
import type { BossData } from '../bosses/bosses.types.js';
import { BossesService } from '../bosses/bosses.service.js';
import { CredentialsService, type ResolvedPlayer } from '../credentials/credentials.service.js';
import { EventsService } from '../events/events.service.js';
import { GoldService } from '../gold/gold.service.js';
import { InventoryService } from '../inventory/inventory.service.js';
import { SKILL_REQUIRED_LEVEL, isSkillUnlocked, levelForMerit } from '../progression/levels.js';
import { ProgressionService } from '../progression/progression.service.js';
import { PromotionsService } from '../promotions/promotions.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { QuestsService } from '../quests/quests.service.js';
import type { LevelUp } from '../progression/levels.js';
import type {
  BattleExam,
  BattleState,
  CardPlayResult,
  CastSkillView,
  CastSlotEntry,
  CreateBattleInput,
  PlayCardResponse,
  ScanPlayerInput,
  ScanPlayerResult,
  StartExamInput,
} from './battles.types.js';
import {
  CARD_COOLDOWN_MS,
  COMBO_WINDOW_MS,
  type ElementCardType,
  type SkillDefinition,
  type SkillId,
  SKILLS,
  resolveCard,
} from './skills.js';

const EXAMINER = { id: 'promotion-examiner', name: '公會考核官' };

interface TurnAction {
  playerDamage: number;
  heal: number;
  bossCounters: boolean;
  skillId: SkillId | null;
}

interface TurnOutcome {
  playerDamage: number;
  bossDamage: number;
  healed: number;
}

@Injectable()
export class BattlesService {
  private readonly logger = new Logger(BattlesService.name);
  private readonly battles = new Map<string, BattleState>();
  // Staff member who started each battle, for the gold ledger
  private readonly operators = new Map<string, string>();
  private readonly turnCounters = new Map<string, number>();
  private readonly cardCooldowns = new Map<string, Map<string, number>>();
  private readonly comboTimers = new Map<string, ReturnType<typeof setTimeout>>();
  private readonly battleLocks = new Map<string, Promise<unknown>>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly credentialsService: CredentialsService,
    private readonly bossesService: BossesService,
    private readonly eventsService: EventsService,
    private readonly questsService: QuestsService,
    private readonly inventoryService: InventoryService,
    private readonly actionCardsService: ActionCardsService,
    private readonly progressionService: ProgressionService,
    private readonly promotionsService: PromotionsService,
    private readonly goldService: GoldService,
  ) {}

  async scanPlayer(input: ScanPlayerInput): Promise<ScanPlayerResult> {
    const displayId = input.displayId || 'boss-01';
    const player = await this.credentialsService.resolvePlayerByCredential(
      input.credentialValue,
    );

    // Emit player.scanned to Display
    this.eventsService.emitPlayerScanned(displayId, {
      player: {
        id: player.id,
        name: player.name,
        rank: player.rank,
        level: levelForMerit(player.merit),
        hp: player.hp,
        maxHp: player.maxHp,
        gold: player.gold,
        merit: player.merit,
      },
    });

    // Normal battles also work without the database
    const promotion = await this.promotionsService.getStatus(player.id).catch(() => null);

    return {
      success: true,
      displayId,
      player,
      promotion,
    };
  }

  async createBattle(input: CreateBattleInput, operatorId?: string): Promise<BattleState> {
    const displayId = input.displayId || 'boss-01';

    // 1. Resolve player from credential
    const player = await this.credentialsService.resolvePlayerByCredential(
      input.credentialValue,
    );

    // 2. Validate boss
    const boss = await this.bossesService.findById(input.bossId);

    const battle = await this.startBattle(player, boss, displayId, null);
    if (operatorId) this.operators.set(battle.id, operatorId);
    return battle;
  }

  /** Battle for the adventurer's next rank, limited in turns and without reward. */
  async startExam(input: StartExamInput): Promise<BattleState> {
    const player = await this.credentialsService.resolvePlayerByCredential(input.credentialValue);
    const { hp, turnLimit, rankId, rank } = await this.promotionsService.findExam(player.id);

    return this.startBattle(
      player,
      { ...EXAMINER, hp, maxHp: hp, rewardGold: 0, rewardMerit: 0 },
      input.displayId || 'boss-01',
      { rankId, rank, turnLimit, turnsLeft: turnLimit, passSaved: false },
    );
  }

  private async startBattle(
    player: ResolvedPlayer,
    boss: Omit<BossData, 'attackPower'>,
    displayId: string,
    exam: BattleExam | null,
  ): Promise<BattleState> {
    // 3. Snapshot equipment stats; in-memory demo players have no inventory
    const equipmentStats = await this.inventoryService
      .getEquipmentStats(player.id)
      .catch(() => ({ attack: 0, defense: 0 }));

    // 4. Create battle instance
    const battleId = `battle-${Date.now()}`;
    const battle: BattleState = {
      id: battleId,
      playerId: player.id,
      playerName: player.name,
      bossId: boss.id,
      bossName: boss.name,
      playerHp: player.hp,
      playerMaxHp: player.maxHp,
      playerAttack: equipmentStats.attack,
      playerDefense: equipmentStats.defense,
      playerLevel: levelForMerit(player.merit),
      bossHp: boss.hp,
      bossMaxHp: boss.maxHp,
      bossRewardGold: boss.rewardGold,
      bossRewardMerit: boss.rewardMerit,
      status: 'active',
      startedAt: new Date().toISOString(),
      endedAt: null,
      displayId,
      lastTurn: null,
      reward: null,
      exam,
      castSlot: [],
      comboDeadline: null,
    };

    this.battles.set(battleId, battle);
    this.turnCounters.set(battleId, 0);

    // Persist to DB if connected; of an exam only the pass is kept
    try {
      if (!exam) await (this.prisma as any).battle?.create?.({
        data: {
          id: battle.id,
          playerId: battle.playerId,
          bossId: battle.bossId,
          playerHp: battle.playerHp,
          bossHp: battle.bossHp,
          status: battle.status,
          startedAt: new Date(battle.startedAt),
        },
      });
    } catch {
      // Ignored if DB not ready
    }

    // 5. Emit battle.started event
    this.eventsService.emitBattleStarted(displayId, {
      battleId,
      player: {
        id: player.id,
        name: player.name,
        level: battle.playerLevel,
        rank: player.rank,
        hp: battle.playerHp,
        maxHp: battle.playerMaxHp,
        attack: battle.playerAttack,
        defense: battle.playerDefense,
      },
      boss: {
        id: boss.id,
        name: boss.name,
        hp: battle.bossHp,
        maxHp: battle.bossMaxHp,
      },
      exam,
    });

    this.logger.log(`Battle ${battleId} created between ${player.name} and ${boss.name}`);
    return battle;
  }

  async attack(battleId: string): Promise<BattleState> {
    return this.runExclusive(battleId, async () => {
      const battle = this.battles.get(battleId);
      if (!battle) {
        throw new NotFoundException(`Battle with ID '${battleId}' not found`);
      }

      if (battle.status !== 'active') {
        throw new BadRequestException(
          `Battle is already finished with status '${battle.status}'`,
        );
      }

      // 1. Emit battle.attack
      this.eventsService.emitBattleAttack(battle.displayId, {
        battleId,
        attacker: 'player',
        attackerName: battle.playerName,
      });

      // 2. Resolve the turn with base damage
      const outcome = this.applyTurn(battle, {
        playerDamage: this.rollBaseDamage(battle),
        heal: 0,
        bossCounters: true,
        skillId: null,
      });
      await this.finishTurn(battle, outcome);
      return { ...battle };
    });
  }

  async playCard(battleId: string, cardValue: string): Promise<PlayCardResponse> {
    if (!this.battles.has(battleId)) {
      throw new NotFoundException({
        statusCode: 404,
        code: 'BATTLE_NOT_FOUND',
        message: `Battle with ID '${battleId}' not found`,
      });
    }
    const card = await this.actionCardsService.resolve(cardValue);

    return this.runExclusive(battleId, async () => {
      const battle = this.battles.get(battleId)!;
      if (battle.status !== 'active') {
        throw new ConflictException({
          statusCode: 409,
          code: 'BATTLE_NOT_ACTIVE',
          message: `Battle is already finished with status '${battle.status}'`,
        });
      }

      const cooldowns = this.cardCooldowns.get(battleId) ?? new Map<string, number>();
      this.cardCooldowns.set(battleId, cooldowns);
      const now = Date.now();
      const lastPlayed = cooldowns.get(card.value);
      if (lastPlayed !== undefined && now - lastPlayed < CARD_COOLDOWN_MS) {
        return this.toPlayCardResponse(battle, 'cooldown', null);
      }
      cooldowns.set(card.value, now);

      const pending = (battle.castSlot[0]?.type as ElementCardType | undefined) ?? null;
      const outcome = resolveCard(pending, card.type);

      if (outcome.kind === 'charge') {
        const entry = { type: card.type, cardValue: card.value, scannedAt: new Date(now).toISOString() };
        battle.castSlot = [entry];
        battle.comboDeadline = new Date(now + COMBO_WINDOW_MS).toISOString();
        this.scheduleComboExpiry(battle, entry);
        this.emitCardScanned(battle, card.type, [card.type]);
        return this.toPlayCardResponse(battle, 'charged', null);
      }

      const cards = [...battle.castSlot.map((entry) => entry.type), card.type];
      this.clearCombo(battle);
      this.emitCardScanned(battle, card.type, cards);

      if (outcome.kind === 'fizzle') {
        this.eventsService.emitSkillFizzled(battle.displayId, {
          battleId,
          playerId: battle.playerId,
          cards,
        });
        return this.toPlayCardResponse(battle, 'fizzled', null);
      }

      // Combos the adventurer has not learned yet fall back to element bolt
      const skill = isSkillUnlocked(outcome.skill.id, battle.playerLevel)
        ? await this.castSkill(battle, outcome.skill, cards)
        : await this.castSkill(battle, SKILLS['element-bolt'], cards, outcome.skill);
      return this.toPlayCardResponse(battle, 'cast', skill);
    });
  }

  private rollBaseDamage(battle: BattleState): number {
    // Player deals between 32 and 45 damage plus equipped weapon attack
    return Math.floor(Math.random() * 14) + 32 + battle.playerAttack;
  }

  private async castSkill(
    battle: BattleState,
    skill: SkillDefinition,
    cards: ActionCardType[],
    replacedSkill: SkillDefinition | null = null,
  ): Promise<CastSkillView> {
    const lockedSkill = replacedSkill
      ? { id: replacedSkill.id, name: replacedSkill.name, requiredLevel: SKILL_REQUIRED_LEVEL[replacedSkill.id] }
      : null;
    const playerDamage =
      skill.damageMultiplier > 0 ? Math.round(this.rollBaseDamage(battle) * skill.damageMultiplier) : 0;
    const outcome = this.applyTurn(battle, {
      playerDamage,
      heal: skill.heal,
      bossCounters: skill.bossCounters,
      skillId: skill.id,
    });
    const view: CastSkillView = {
      id: skill.id,
      name: skill.name,
      damage: outcome.playerDamage,
      heal: outcome.healed,
      bossCountered: outcome.bossDamage > 0,
      lockedSkill,
    };

    this.eventsService.emitSkillCast(battle.displayId, {
      battleId: battle.id,
      playerId: battle.playerId,
      skillId: skill.id,
      skillName: skill.name,
      cards,
      damage: view.damage,
      heal: view.heal,
      bossCountered: view.bossCountered,
      lockedSkill,
    });
    await this.finishTurn(battle, outcome);
    this.logger.log(`${battle.playerName} cast ${skill.name} (${cards.join('+')}) in ${battle.id}`);
    return view;
  }

  /** Applies damage, healing and the boss counter to the in-memory battle. */
  private applyTurn(battle: BattleState, action: TurnAction): TurnOutcome {
    const turnNumber = (this.turnCounters.get(battle.id) ?? 0) + 1;
    this.turnCounters.set(battle.id, turnNumber);
    if (battle.exam) battle.exam.turnsLeft = battle.exam.turnLimit - turnNumber;

    const healed = Math.min(action.heal, battle.playerMaxHp - battle.playerHp);
    battle.playerHp += healed;
    battle.bossHp = Math.max(0, battle.bossHp - action.playerDamage);

    let bossDamage = 0;
    if (battle.bossHp <= 0) {
      battle.status = 'victory';
      battle.endedAt = new Date().toISOString();
      if (!battle.exam) {
        battle.reward = {
          gold: battle.bossRewardGold,
          merit: battle.bossRewardMerit,
          item: 'Black Knight Medal',
          status: 'pending',
        };
      }
    } else if (action.bossCounters) {
      // Boss counter-attacks (12 to 20 damage), reduced by armor defense (min 1)
      bossDamage = Math.max(1, Math.floor(Math.random() * 9) + 12 - battle.playerDefense);
      battle.playerHp = Math.max(0, battle.playerHp - bossDamage);
      if (battle.playerHp <= 0) {
        battle.status = 'defeat';
        battle.endedAt = new Date().toISOString();
      }
    }
    if (battle.status === 'active' && battle.exam?.turnsLeft === 0) {
      battle.status = 'defeat';
      battle.endedAt = new Date().toISOString();
    }

    battle.lastTurn = {
      playerDamage: action.playerDamage,
      bossDamage,
      heal: healed,
      skillId: action.skillId,
      turnNumber,
      timestamp: new Date().toISOString(),
    };
    if (battle.status !== 'active') {
      this.clearCombo(battle);
      this.cardCooldowns.delete(battle.id);
    }
    return { playerDamage: action.playerDamage, bossDamage, healed };
  }

  /** Grants rewards, emits HP / outcome events and persists the battle. */
  private async finishTurn(battle: BattleState, outcome: TurnOutcome) {
    const battleId = battle.id;

    // The victory stands even if the payout cannot be saved; staff retry it
    // with grantPendingReward
    if (battle.status === 'victory') {
      await this.settleVictory(battle).catch((err) =>
        this.logger.error(`Reward for ${battleId} is pending`, err),
      );
    }

    this.eventsService.emitBattleDamage(battle.displayId, {
      battleId,
      playerDamageDealt: outcome.playerDamage,
      bossDamageDealt: outcome.bossDamage,
      playerHp: battle.playerHp,
      playerMaxHp: battle.playerMaxHp,
      bossHp: battle.bossHp,
      bossMaxHp: battle.bossMaxHp,
      exam: battle.exam,
    });

    if (battle.status === 'victory') {
      this.eventsService.emitBattleVictory(battle.displayId, {
        battleId,
        playerId: battle.playerId,
        playerName: battle.playerName,
        bossId: battle.bossId,
        bossName: battle.bossName,
        exam: battle.exam,
      });
      if (battle.reward?.status === 'granted') this.announceReward(battle);
    } else if (battle.status === 'defeat') {
      this.eventsService.emitBattleDefeat(battle.displayId, {
        battleId,
        playerId: battle.playerId,
        playerName: battle.playerName,
        bossId: battle.bossId,
        bossName: battle.bossName,
        exam: battle.exam,
      });
    }

    await this.saveBattle(battle);
  }

  /** Pays a victory whose reward, or exam pass, could not be saved when the battle ended. */
  async grantPendingReward(battleId: string): Promise<BattleState> {
    return this.runExclusive(battleId, async () => {
      const battle = this.battles.get(battleId);
      if (!battle) {
        throw new NotFoundException(`Battle with ID '${battleId}' not found`);
      }
      if (battle.status !== 'victory') {
        throw new BadRequestException('Only a won battle has a reward');
      }
      if (battle.exam ? !battle.exam.passSaved : battle.reward?.status === 'pending') {
        try {
          await this.settleVictory(battle);
        } catch (err) {
          this.logger.error(`Reward for ${battleId} is still pending`, err);
          throw new ServiceUnavailableException({
            statusCode: 503,
            code: 'REWARD_PENDING',
            message: 'The result could not be saved. Please try again.',
          });
        }
        if (!battle.exam) this.announceReward(battle);
        await this.saveBattle(battle);
      }
      return { ...battle };
    });
  }

  /**
   * Pays the reward and advances the quest. Throws, leaving the reward
   * pending, unless both are saved; calling it again never pays twice.
   */
  private async settleVictory(battle: BattleState) {
    if (battle.exam) {
      const { rankId, turnLimit, turnsLeft } = battle.exam;
      await this.promotionsService.recordExamPass(battle.playerId, rankId, turnLimit - turnsLeft);
      battle.exam.passSaved = true;
      return;
    }
    const reward = battle.reward!;
    const levelUp = await this.payVictoryReward(battle);
    reward.levelUp = levelUp ?? reward.levelUp ?? null;
    await this.questsService.onBossDefeated(battle.playerId, battle.bossId);
    reward.status = 'granted';
  }

  private announceReward(battle: BattleState) {
    const { gold, merit, item, levelUp } = battle.reward!;
    this.eventsService.emitRewardReceived(battle.displayId, {
      battleId: battle.id,
      playerId: battle.playerId,
      playerName: battle.playerName,
      gold,
      merit,
      item,
    });
    if (levelUp) {
      this.progressionService.emitLevelUp(
        battle.displayId,
        { id: battle.playerId, name: battle.playerName },
        levelUp,
        'BATTLE_VICTORY',
      );
    }
  }

  /** Keeps the battle record up to date; it is history, not a payout. */
  private async saveBattle(battle: BattleState) {
    if (battle.exam) return;
    const paid = battle.reward?.status === 'granted' ? battle.reward : null;
    try {
      await this.prisma.battle.update({
        where: { id: battle.id },
        data: {
          playerHp: battle.playerHp,
          bossHp: battle.bossHp,
          status: battle.status,
          endedAt: battle.endedAt ? new Date(battle.endedAt) : null,
          rewardGold: paid?.gold ?? 0,
          rewardMerit: paid?.merit ?? 0,
          rewardItem: paid?.item ?? null,
        },
      });
    } catch (err) {
      this.logger.warn(`Battle record ${battle.id} was not saved: ${String(err)}`);
    }
  }

  private scheduleComboExpiry(battle: BattleState, entry: CastSlotEntry) {
    this.clearComboTimer(battle.id);
    const timer = setTimeout(() => {
      this.runExclusive(battle.id, async () => {
        // A later card may already have resolved this combo
        if (battle.status !== 'active' || battle.castSlot[0] !== entry) return;
        this.clearCombo(battle);
        await this.castSkill(battle, SKILLS['element-bolt'], [entry.type]);
      }).catch((err) => this.logger.error(`Combo expiry failed for ${battle.id}`, err));
    }, COMBO_WINDOW_MS);
    timer.unref?.();
    this.comboTimers.set(battle.id, timer);
  }

  private clearCombo(battle: BattleState) {
    battle.castSlot = [];
    battle.comboDeadline = null;
    this.clearComboTimer(battle.id);
  }

  private clearComboTimer(battleId: string) {
    const timer = this.comboTimers.get(battleId);
    if (timer) clearTimeout(timer);
    this.comboTimers.delete(battleId);
  }

  private emitCardScanned(battle: BattleState, cardType: ActionCardType, castSlot: ActionCardType[]) {
    this.eventsService.emitCardScanned(battle.displayId, {
      battleId: battle.id,
      playerId: battle.playerId,
      cardType,
      castSlot,
      comboDeadline: battle.comboDeadline,
    });
  }

  private toPlayCardResponse(
    battle: BattleState,
    result: CardPlayResult,
    skill: CastSkillView | null,
  ): PlayCardResponse {
    return {
      result,
      skill,
      castSlot: battle.castSlot.map(({ type }) => ({ type })),
      comboDeadline: battle.comboDeadline,
      battle: { ...battle, castSlot: [...battle.castSlot] },
    };
  }

  /**
   * Serializes actions per battle so a card scan, a button attack and a combo
   * timeout never resolve the same turn concurrently.
   */
  private runExclusive<T>(battleId: string, task: () => Promise<T>): Promise<T> {
    const previous = this.battleLocks.get(battleId) ?? Promise.resolve();
    const run = previous.catch(() => undefined).then(task);
    const tail = run.catch(() => undefined);
    this.battleLocks.set(battleId, tail);
    void tail.then(() => {
      if (this.battleLocks.get(battleId) === tail) this.battleLocks.delete(battleId);
    });
    return run;
  }

  private async payVictoryReward(battle: BattleState): Promise<LevelUp | null> {
    const { gold, merit } = battle.reward!;
    const levelUp = await this.prisma.$transaction(async (tx) => {
      // Already paid by an earlier attempt that failed afterwards
      const paid = await tx.meritLedger.findFirst({
        where: { sourceType: 'BATTLE_VICTORY', sourceId: battle.id },
      });
      if (paid) return null;

      await this.goldService.change(tx, {
        adventurerId: battle.playerId,
        amount: gold,
        sourceType: 'BATTLE_VICTORY',
        sourceId: battle.id,
        note: battle.bossName,
        operatorId: this.operators.get(battle.id),
      });
      await tx.adventurerProfile.update({
        where: { id: battle.playerId },
        data: { merit: { increment: merit } },
      });
      await tx.meritLedger.create({
        data: {
          adventurerId: battle.playerId,
          amount: merit,
          reason: `討伐勝利：黑騎士 (Battle ${battle.id})`,
          sourceType: 'BATTLE_VICTORY',
          sourceId: battle.id,
        },
      });
      // Merit drives the adventurer level
      return this.progressionService.syncLevel(battle.playerId, tx);
    });
    this.eventsService.emitLeaderboardChanged();
    return levelUp;
  }

  async getBattle(battleId: string): Promise<BattleState> {
    const battle = this.battles.get(battleId);
    if (!battle) {
      throw new NotFoundException(`Battle with ID '${battleId}' not found`);
    }
    return { ...battle };
  }
}
