import { randomUUID } from 'node:crypto';
import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import type { ActionCardType, Battle, BattleActionType, Prisma } from '@prisma/client';
import { ActionCardsService } from '../action-cards/action-cards.service.js';
import type { BossData } from '../bosses/bosses.types.js';
import { BossesService } from '../bosses/bosses.service.js';
import { ChestsService } from '../chests/chests.service.js';
import { CredentialsService, type ResolvedPlayer } from '../credentials/credentials.service.js';
import { EventsService } from '../events/events.service.js';
import { GoldService } from '../gold/gold.service.js';
import { InventoryService } from '../inventory/inventory.service.js';
import { MazesService } from '../mazes/mazes.service.js';
import type { MazeFight } from '../mazes/mazes.types.js';
import { BLESSING_DAMAGE } from '../mazes/surprises.js';
import { isSkillUnlocked, levelForMerit, requiredLevel } from '../progression/levels.js';
import { ProgressionService } from '../progression/progression.service.js';
import { PromotionsService } from '../promotions/promotions.service.js';
import { isUniqueViolation, requireDatabase } from '../prisma/database-errors.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { QuestsService } from '../quests/quests.service.js';
import type { BossQuestProgress } from '../quests/quests.types.js';
import { TrainingService } from '../training/training.service.js';
import type {
  BattleExam,
  BattleState,
  BattleTraining,
  BattleTurn,
  CardPlayResult,
  CastSkillView,
  CastSlotEntry,
  CreateBattleInput,
  PlayCardResponse,
  SavedBattleState,
  ScanPlayerInput,
  ScanPlayerResult,
  StartExamInput,
  StartMazeFightInput,
  StartTrainingInput,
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

const EXAMINER = { id: 'promotion-examiner', name: '公會考核官', attackPower: 15, trophy: null };
const DUMMY = { id: 'training-dummy', name: '木人', attackPower: 0, trophy: null };

interface TurnAction {
  playerDamage: number;
  heal: number;
  counterRate: number;
  skillId: SkillId | null;
}

/** What makes a battle more than a plain boss fight. */
interface BattleRules {
  exam?: BattleExam | null;
  training?: BattleTraining | null;
  maze?: MazeFight | null;
}

interface NewAction {
  type: BattleActionType;
  /** null when the server acts by itself */
  requestId: string | null;
  result: object;
}

function battleConflict(code: string, message: string) {
  return new ConflictException({ statusCode: 409, code, message });
}

/** The battle as it is stored; what an element card was charging is left out. */
function toSavedState(battle: BattleState): Prisma.InputJsonObject {
  const { castSlot: _castSlot, comboDeadline: _comboDeadline, ...saved } = battle;
  return saved as unknown as Prisma.InputJsonObject;
}

function fromSavedState(state: Prisma.JsonValue): BattleState {
  const saved = state as unknown as SavedBattleState;
  return {
    ...saved,
    // Battles saved before training, chests and mazes existed do not have these
    maze: saved.maze ?? null,
    bossAttackPower: saved.bossAttackPower ?? 15,
    bossTrophy: saved.bossTrophy === undefined ? 'Black Knight Medal' : saved.bossTrophy,
    training: saved.training ?? null,
    learnedSecrets: saved.learnedSecrets ?? [],
    castSlot: [],
    comboDeadline: null,
  };
}

/**
 * Every turn is computed on a copy, saved, and only then shown: a turn that
 * cannot be saved never happened. The database is the authority; active
 * battles are also kept in memory, with the element card being charged.
 */
@Injectable()
export class BattlesService {
  private readonly logger = new Logger(BattlesService.name);
  private readonly battles = new Map<string, BattleState>();
  // Battles whose last save failed, so the database may be ahead of memory
  private readonly unconfirmed = new Set<string>();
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
    private readonly trainingService: TrainingService,
    private readonly chestsService: ChestsService,
    private readonly mazesService: MazesService,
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

    const [promotion, paidTrainingLeft] = await Promise.all([
      this.promotionsService.getStatus(player.id),
      this.trainingService.countPaidRunsLeft(player.id),
    ]);

    return {
      success: true,
      displayId,
      player,
      promotion,
      paidTrainingLeft,
    };
  }

  async createBattle(input: CreateBattleInput, operatorId?: string): Promise<BattleState> {
    const displayId = input.displayId || 'boss-01';

    return this.startOnce(displayId, 'START', input.requestId, async () => {
      // 1. Resolve player from credential
      const player = await this.credentialsService.resolvePlayerByCredential(
        input.credentialValue,
      );

      // 2. Validate boss
      const boss = await this.bossesService.findById(input.bossId);
      if (boss.mazeOnly) {
        throw new BadRequestException({
          statusCode: 400,
          code: 'MAZE_ONLY_BOSS',
          message: '這個敵人只會在迷宮裡出現。',
        });
      }

      return this.startBattle(player, boss, displayId, {}, input.requestId, operatorId);
    });
  }

  /** Battle for the adventurer's next rank, limited in turns and without reward. */
  async startExam(input: StartExamInput, operatorId?: string): Promise<BattleState> {
    const displayId = input.displayId || 'boss-01';

    return this.startOnce(displayId, 'START_EXAM', input.requestId, async () => {
      const player = await this.credentialsService.resolvePlayerByCredential(input.credentialValue);
      const { hp, turnLimit, rankId, rank } = await this.promotionsService.findExam(player.id);

      return this.startBattle(
        player,
        { ...EXAMINER, hp, maxHp: hp, rewardGold: 0, rewardMerit: 0 },
        displayId,
        { exam: { rankId, rank, turnLimit, turnsLeft: turnLimit } },
        input.requestId,
        operatorId,
      );
    });
  }

  /** A few turns against a dummy, which cannot be lost. */
  async startTraining(input: StartTrainingInput, operatorId?: string): Promise<BattleState> {
    const displayId = input.displayId || 'training-01';

    return this.startOnce(displayId, 'START_TRAINING', input.requestId, async () => {
      const player = await this.credentialsService.resolvePlayerByCredential(input.credentialValue);
      const [{ turnLimit, rewardGold, rewardMerit }, paidRunsLeft] = await Promise.all([
        this.trainingService.getSettings(),
        this.trainingService.countPaidRunsLeft(player.id),
      ]);

      return this.startBattle(
        player,
        { ...DUMMY, hp: 0, maxHp: 0, rewardGold, rewardMerit },
        displayId,
        {
          training: {
            turnLimit,
            turnsLeft: turnLimit,
            paid: paidRunsLeft > 0,
            totalDamage: 0,
            bestHit: 0,
          },
        },
        input.requestId,
        operatorId,
      );
    });
  }

  /** The enemy at a place in a maze, fought at that place or on the big screen. */
  async startMazeFight(input: StartMazeFightInput, operatorId?: string): Promise<BattleState> {
    const replay = await this.findAction(input.requestId, 'START');
    if (replay) return this.getBattle(replay.battleId);
    const player = await this.credentialsService.resolvePlayerByCredential(input.credentialValue);
    const { bossId, displayId, fight } = await this.mazesService.findFight(input.placeId, player.id);

    return this.startOnce(displayId, 'START', input.requestId, async () => {
      const boss = await this.bossesService.findById(bossId);
      const challenger = { ...player, hp: fight.hp ?? player.hp };
      return this.startBattle(challenger, boss, displayId, { maze: fight }, input.requestId, operatorId);
    });
  }

  /** A repeated request gets the battle it started; a busy station is refused. */
  private async startOnce(
    displayId: string,
    type: BattleActionType,
    requestId: string,
    start: () => Promise<BattleState>,
  ): Promise<BattleState> {
    return this.runExclusive(`station:${displayId}`, async () => {
      const replay = await this.findAction(requestId, type);
      if (replay) return this.getBattle(replay.battleId);
      if (await this.findActiveBattle(displayId)) throw this.stationBusy();
      return start();
    });
  }

  private stationBusy() {
    return battleConflict('BATTLE_IN_PROGRESS', '這一站還有沒打完的戰鬥，請先繼續或放棄。');
  }

  private async startBattle(
    player: ResolvedPlayer,
    boss: Omit<BossData, 'mazeOnly'>,
    displayId: string,
    { exam = null, training = null, maze = null }: BattleRules,
    requestId: string,
    operatorId?: string,
  ): Promise<BattleState> {
    // 3. Snapshot equipment stats and secret skills
    const [equipmentStats, learnedSecrets] = await Promise.all([
      this.inventoryService.getEquipmentStats(player.id),
      this.chestsService.findLearnedSkills(player.id),
    ]);

    // 4. Create battle instance
    const battleId = `battle-${randomUUID()}`;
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
      learnedSecrets,
      bossHp: maze?.blessed ? Math.max(1, boss.hp - BLESSING_DAMAGE) : boss.hp,
      bossMaxHp: boss.maxHp,
      bossAttackPower: boss.attackPower,
      bossTrophy: boss.trophy,
      bossRewardGold: boss.rewardGold,
      bossRewardMerit: boss.rewardMerit,
      status: 'active',
      startedAt: new Date().toISOString(),
      endedAt: null,
      displayId,
      lastTurn: null,
      reward: null,
      exam,
      training,
      maze,
      castSlot: [],
      comboDeadline: null,
    };

    const startType = exam ? 'START_EXAM' : training ? 'START_TRAINING' : 'START';
    try {
      await this.prisma.battle.create({
        data: {
          id: battle.id,
          playerId: battle.playerId,
          bossId: exam || training ? null : battle.bossId,
          inMaze: maze !== null,
          displayId,
          operatorId,
          playerHp: battle.playerHp,
          bossHp: battle.bossHp,
          status: battle.status,
          state: toSavedState(battle),
          startedAt: new Date(battle.startedAt),
          actions: { create: { type: startType, requestId, result: {} } },
        },
      });
    } catch (err) {
      if (isUniqueViolation(err, 'displayId')) throw this.stationBusy();
      throw this.notSaved(battleId, err);
    }
    this.battles.set(battleId, battle);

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
      training,
      blessed: maze?.blessed ?? false,
    });

    this.logger.log(`Battle ${battleId} created between ${player.name} and ${boss.name}`);
    return battle;
  }

  /** The unfinished battle at a station, if any. */
  async findActiveBattle(displayId: string): Promise<BattleState | null> {
    const row = await requireDatabase(() =>
      this.prisma.battle.findFirst({ where: { displayId, status: 'active' } }),
    );
    return row?.state ? (this.battles.get(row.id) ?? fromSavedState(row.state)) : null;
  }

  async getBattle(battleId: string): Promise<BattleState> {
    return this.battles.get(battleId) ?? fromSavedState((await this.findSaved(battleId)).state);
  }

  /** Gives up an unfinished battle. It pays nothing and costs nothing. */
  async abandonBattle(battleId: string): Promise<BattleState> {
    return this.runExclusive(battleId, async () => {
      const battle = await this.loadBattle(battleId);
      if (battle.status === 'abandoned') return battle;
      this.assertActive(battle);

      const abandoned: BattleState = {
        ...battle,
        status: 'abandoned',
        endedAt: new Date().toISOString(),
        castSlot: [],
        comboDeadline: null,
      };
      try {
        await this.prisma.battle.update({
          where: { id: battleId, status: 'active' },
          data: {
            status: abandoned.status,
            endedAt: new Date(abandoned.endedAt!),
            state: toSavedState(abandoned),
          },
        });
      } catch (err) {
        throw this.notSaved(battleId, err);
      }
      this.keep(abandoned);
      this.eventsService.emitStationCleared({ nodeId: battle.displayId });
      this.logger.log(`Battle ${battleId} abandoned`);
      return abandoned;
    });
  }

  async attack(battleId: string, requestId: string): Promise<BattleState> {
    return this.runExclusive(battleId, async () => {
      const battle = await this.loadBattle(battleId);
      const replay = await this.findAction(requestId, 'ATTACK', battleId);
      if (replay) {
        return { ...battle, lastTurn: (replay.result as unknown as { lastTurn: BattleTurn }).lastTurn };
      }
      this.assertActive(battle);

      const next = this.applyTurn(battle, {
        playerDamage: this.rollBaseDamage(battle),
        heal: 0,
        counterRate: 1,
        skillId: null,
      });
      const quest = await this.saveTurn(next, {
        type: 'ATTACK',
        requestId,
        result: { lastTurn: next.lastTurn },
      });

      this.eventsService.emitBattleAttack(battle.displayId, {
        battleId,
        attacker: 'player',
        attackerName: battle.playerName,
      });
      this.announceTurn(next, quest);
      return next;
    });
  }

  async playCard(battleId: string, cardValue: string, requestId: string): Promise<PlayCardResponse> {
    return this.runExclusive(battleId, async () => {
      const battle = await this.loadBattle(battleId);
      const replay = await this.findAction(requestId, 'CARD', battleId);
      if (replay) {
        const { result, skill } = replay.result as unknown as Pick<PlayCardResponse, 'result' | 'skill'>;
        return this.toPlayCardResponse(battle, result, skill);
      }
      this.assertActive(battle);
      const card = await this.actionCardsService.resolve(cardValue);

      const cooldowns = this.cardCooldowns.get(battleId) ?? new Map<string, number>();
      this.cardCooldowns.set(battleId, cooldowns);
      const now = Date.now();
      const lastPlayed = cooldowns.get(card.value);
      if (lastPlayed !== undefined && now - lastPlayed < CARD_COOLDOWN_MS) {
        await this.saveCardResult(battleId, requestId, 'cooldown');
        return this.toPlayCardResponse(battle, 'cooldown', null);
      }

      const pending = (battle.castSlot[0]?.type as ElementCardType | undefined) ?? null;
      const outcome = resolveCard(pending, card.type, battle.learnedSecrets);

      if (outcome.kind === 'charge') {
        await this.saveCardResult(battleId, requestId, 'charged');
        cooldowns.set(card.value, now);
        const entry = { type: card.type, cardValue: card.value, scannedAt: new Date(now).toISOString() };
        const charged: BattleState = {
          ...battle,
          castSlot: [entry],
          comboDeadline: new Date(now + COMBO_WINDOW_MS).toISOString(),
        };
        this.battles.set(battleId, charged);
        this.scheduleComboExpiry(battleId, entry);
        this.emitCardScanned(charged, card.type, [card.type]);
        return this.toPlayCardResponse(charged, 'charged', null);
      }

      const cards = [...battle.castSlot.map((entry) => entry.type), card.type];
      const cleared = this.withoutCombo(battle);
      try {
        if (outcome.kind === 'fizzle') {
          await this.saveCardResult(battleId, requestId, 'fizzled');
          cooldowns.set(card.value, now);
          this.keep(cleared);
          this.emitCardScanned(cleared, card.type, cards);
          this.eventsService.emitSkillFizzled(battle.displayId, {
            battleId,
            playerId: battle.playerId,
            cards,
          });
          return this.toPlayCardResponse(cleared, 'fizzled', null);
        }

        // Combos the adventurer has not learned yet fall back to element bolt
        const unlocked = isSkillUnlocked(outcome.skill.id, battle.playerLevel);
        const cast = await this.castSkill(cleared, unlocked ? outcome.skill : SKILLS['element-bolt'], {
          cards,
          replacedSkill: unlocked ? null : outcome.skill,
          requestId,
        });
        cooldowns.set(card.value, now);
        return this.toPlayCardResponse(cast.battle, 'cast', cast.skill);
      } catch (err) {
        if (err instanceof ServiceUnavailableException) {
          // Keep the first card charged until staff retry
          this.clearComboTimer(battleId);
          this.battles.set(battleId, { ...battle, comboDeadline: null });
        }
        throw err;
      }
    });
  }

  private rollBaseDamage(battle: BattleState): number {
    // Player deals between 32 and 45 damage plus equipped weapon attack
    return Math.floor(Math.random() * 14) + 32 + battle.playerAttack;
  }

  /** Casts from a battle whose charged card was already taken out. */
  private async castSkill(
    battle: BattleState,
    skill: SkillDefinition,
    {
      cards,
      replacedSkill = null,
      requestId,
    }: { cards: ActionCardType[]; replacedSkill?: SkillDefinition | null; requestId: string | null },
  ): Promise<{ battle: BattleState; skill: CastSkillView }> {
    const lockedSkill = replacedSkill
      ? { id: replacedSkill.id, name: replacedSkill.name, requiredLevel: requiredLevel(replacedSkill.id)! }
      : null;
    const playerDamage =
      skill.damageMultiplier > 0 ? Math.round(this.rollBaseDamage(battle) * skill.damageMultiplier) : 0;
    const next = this.applyTurn(battle, {
      playerDamage,
      heal: skill.heal,
      counterRate: skill.counterRate,
      skillId: skill.id,
    });
    const turn = next.lastTurn!;
    const view: CastSkillView = {
      id: skill.id,
      name: skill.name,
      damage: turn.playerDamage,
      heal: turn.heal,
      bossCountered: turn.bossDamage > 0,
      lockedSkill,
    };
    const quest = await this.saveTurn(next, {
      type: requestId ? 'CARD' : 'COMBO_EXPIRY',
      requestId,
      result: { result: 'cast', skill: view, lastTurn: turn },
    });

    // A lone element card was already shown when it was scanned
    if (requestId) this.emitCardScanned(next, cards[cards.length - 1], cards);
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
    this.announceTurn(next, quest);
    this.logger.log(`${battle.playerName} cast ${skill.name} (${cards.join('+')}) in ${battle.id}`);
    return { battle: next, skill: view };
  }

  /** The battle after damage, healing and the boss counter; the given one is not changed. */
  private applyTurn(current: BattleState, action: TurnAction): BattleState {
    const turnNumber = (current.lastTurn?.turnNumber ?? 0) + 1;
    const battle: BattleState = {
      ...current,
      exam: current.exam && { ...current.exam, turnsLeft: current.exam.turnLimit - turnNumber },
    };

    const healed = Math.min(action.heal, battle.playerMaxHp - battle.playerHp);
    battle.playerHp += healed;
    battle.bossHp = Math.max(0, battle.bossHp - action.playerDamage);

    let bossDamage = 0;
    if (battle.training) {
      const { turnLimit, totalDamage, bestHit } = battle.training;
      battle.training = {
        ...battle.training,
        turnsLeft: turnLimit - turnNumber,
        totalDamage: totalDamage + action.playerDamage,
        bestHit: Math.max(bestHit, action.playerDamage),
      };
      if (battle.training.turnsLeft === 0) {
        battle.status = 'completed';
        battle.endedAt = new Date().toISOString();
      }
    } else if (battle.bossHp <= 0) {
      battle.status = 'victory';
      battle.endedAt = new Date().toISOString();
      if (!battle.exam) {
        battle.reward = {
          gold: battle.bossRewardGold,
          merit: battle.bossRewardMerit,
          item: battle.bossTrophy,
        };
      }
    } else if (action.counterRate > 0) {
      // Counter-attacks vary around the attack power (12 to 20 for 15) and are
      // reduced by armor defense (min 1)
      const weakest = Math.floor((battle.bossAttackPower * 4) / 5);
      const strongest = Math.floor((battle.bossAttackPower * 4) / 3);
      const roll = weakest + Math.floor(Math.random() * (strongest - weakest + 1));
      const counter = Math.max(1, roll - battle.playerDefense);
      bossDamage = Math.ceil(counter * action.counterRate);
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
    return battle.status === 'active' ? battle : this.withoutCombo(battle);
  }

  /**
   * Saves a turn together with everything it pays: all of it or nothing.
   * Returns the quest progress to announce.
   */
  private async saveTurn(next: BattleState, action: NewAction): Promise<BossQuestProgress | null> {
    const { turnNumber } = next.lastTurn!;
    let quest: BossQuestProgress | null = null;
    try {
      await this.prisma.$transaction(async (tx) => {
        if (next.status === 'victory') quest = await this.settleVictory(tx, next);
        if (next.status === 'defeat' && next.maze) {
          await this.mazesService.endFight(tx, next.maze.visitId, null);
        }
        if (next.status === 'completed') await this.settleTraining(tx, next);
        await tx.battle.update({
          // Fails when this turn does not follow the saved one
          where: { id: next.id, status: 'active', turnNumber: turnNumber - 1 },
          data: {
            playerHp: next.playerHp,
            bossHp: next.bossHp,
            turnNumber,
            status: next.status,
            state: toSavedState(next),
            endedAt: next.endedAt ? new Date(next.endedAt) : null,
            rewardGold: next.reward?.gold ?? 0,
            rewardMerit: next.reward?.merit ?? 0,
            rewardItem: next.reward?.item ?? null,
            paidTraining: next.reward !== null && next.training !== null,
          },
        });
        await tx.battleAction.create({ data: { ...action, battleId: next.id } });
      });
    } catch (err) {
      throw this.notSaved(next.id, err);
    }
    this.keep(next);
    return quest;
  }

  /** Records a card that changes no HP. */
  private async saveCardResult(battleId: string, requestId: string, result: CardPlayResult) {
    try {
      await this.prisma.battleAction.create({
        data: { battleId, type: 'CARD', requestId, result: { result, skill: null } },
      });
    } catch (err) {
      throw this.notSaved(battleId, err);
    }
  }

  private notSaved(battleId: string, err: unknown) {
    this.logger.error(`Battle ${battleId} was not saved`, err);
    this.unconfirmed.add(battleId);
    return new ServiceUnavailableException({
      statusCode: 503,
      code: 'BATTLE_NOT_SAVED',
      message: '這一步沒有存成功，不算數。請按重試。',
    });
  }

  /** Pays the reward and advances the quest, or records the exam pass. */
  private async settleVictory(
    tx: Prisma.TransactionClient,
    battle: BattleState,
  ): Promise<BossQuestProgress | null> {
    if (battle.exam) {
      const { rankId, turnLimit, turnsLeft } = battle.exam;
      await this.promotionsService.recordExamPass(tx, battle.playerId, rankId, turnLimit - turnsLeft);
      return null;
    }
    if (battle.maze) {
      const { visitId, king, paid } = battle.maze;
      const gold = paid ? battle.reward!.gold : 0;
      const settled = await this.mazesService.finishVisit(tx, visitId, battle.playerId, gold);
      await this.mazesService.endFight(tx, visitId, battle.playerHp);
      if (settled && paid) {
        battle.reward!.chestId = king
          ? await this.chestsService.award(tx, battle.playerId, 'MAZE_KING', visitId)
          : null;
      } else {
        // Later runs of the day are for fun
        battle.reward = null;
      }
    } else {
      battle.reward!.chestId = await this.chestsService.dropFromVictory(tx, battle);
    }
    if (battle.reward) {
      const enemy = battle.bossName === 'Black Knight' ? '黑騎士' : battle.bossName;
      battle.reward.levelUp = await this.payReward(
        tx,
        battle,
        'BATTLE_VICTORY',
        `討伐勝利：${enemy} (Battle ${battle.id})`,
      );
    }
    return this.questsService.onBossDefeated(tx, battle.playerId, battle.bossId);
  }

  /** Pays a finished training run, unless today's paid runs are used up. */
  private async settleTraining(tx: Prisma.TransactionClient, battle: BattleState) {
    // Runs at two stations must not both take the last paid one
    await this.inventoryService.lockPlayer(tx, battle.playerId);
    const paid = (await this.trainingService.countPaidRunsLeft(battle.playerId, tx)) > 0;
    battle.training = { ...battle.training!, paid };
    if (!paid) return;

    battle.reward = { gold: battle.bossRewardGold, merit: battle.bossRewardMerit, item: null };
    battle.reward.levelUp = await this.payReward(
      tx,
      battle,
      'TRAINING',
      `練功 (Battle ${battle.id})`,
    );
  }

  /** Shows a saved turn on the big screen. */
  private announceTurn(battle: BattleState, quest: BossQuestProgress | null) {
    const { id: battleId, displayId, playerId, playerName, bossId, bossName, exam, training } = battle;
    this.eventsService.emitBattleDamage(displayId, {
      battleId,
      playerDamageDealt: battle.lastTurn!.playerDamage,
      bossDamageDealt: battle.lastTurn!.bossDamage,
      playerHp: battle.playerHp,
      playerMaxHp: battle.playerMaxHp,
      bossHp: battle.bossHp,
      bossMaxHp: battle.bossMaxHp,
      turnNumber: battle.lastTurn!.turnNumber,
      exam,
      training,
    });

    const result = { battleId, playerId, playerName, bossId, bossName, exam };
    if (battle.status === 'victory') {
      this.eventsService.emitBattleVictory(displayId, { ...result, rewarded: battle.reward !== null });
      if (battle.reward) this.announceReward(battle);
      if (quest) this.questsService.announceBossProgress(quest, bossId);
    } else if (battle.status === 'defeat') {
      this.eventsService.emitBattleDefeat(displayId, result);
    } else if (training && battle.status === 'completed') {
      this.eventsService.emitTrainingCompleted(displayId, { battleId, playerId, playerName, training });
      if (battle.reward) this.announceReward(battle);
    }
    if (battle.maze && battle.status !== 'active') this.announceMazeProgress();
  }

  /** The turn is saved already, so a screen that misses this only shows old HP. */
  private announceMazeProgress() {
    this.mazesService
      .announceProgress()
      .catch((err: Error) => this.logger.error(`Maze progress not shown: ${err.message}`));
  }

  private announceReward(battle: BattleState) {
    const { gold, merit, item, levelUp, chestId } = battle.reward!;
    this.eventsService.emitLeaderboardChanged();
    this.eventsService.emitRewardReceived(battle.displayId, {
      battleId: battle.id,
      playerId: battle.playerId,
      playerName: battle.playerName,
      gold,
      merit,
      item,
      chest: Boolean(chestId),
    });
    if (levelUp) {
      this.progressionService.emitLevelUp(
        battle.displayId,
        { id: battle.playerId, name: battle.playerName },
        levelUp,
        battle.training ? 'TRAINING' : 'BATTLE_VICTORY',
      );
    }
  }

  private async findSaved(battleId: string): Promise<Battle> {
    const row = await requireDatabase(() =>
      this.prisma.battle.findUnique({ where: { id: battleId } }),
    );
    if (!row?.state) {
      throw new NotFoundException({
        statusCode: 404,
        code: 'BATTLE_NOT_FOUND',
        message: `Battle with ID '${battleId}' not found`,
      });
    }
    return row;
  }

  /** The battle to act on, read back from the database when memory cannot be trusted. */
  private async loadBattle(battleId: string): Promise<BattleState> {
    const cached = this.battles.get(battleId);
    if (cached && !this.unconfirmed.has(battleId)) return cached;

    const row = await this.findSaved(battleId);
    this.unconfirmed.delete(battleId);
    if (cached && row.status === cached.status && row.turnNumber === (cached.lastTurn?.turnNumber ?? 0)) {
      return cached;
    }
    const saved = fromSavedState(row.state);
    this.keep(saved);
    // The turn was saved after all, although the database reported an error
    if (cached && saved.status !== 'abandoned') this.announceTurn(saved, null);
    return saved;
  }

  /** Takes over a saved battle; finished ones are only kept in the database. */
  private keep(battle: BattleState) {
    if (battle.castSlot.length === 0) this.clearComboTimer(battle.id);
    if (battle.status === 'active') {
      this.battles.set(battle.id, battle);
    } else {
      this.battles.delete(battle.id);
      this.cardCooldowns.delete(battle.id);
      this.unconfirmed.delete(battle.id);
    }
  }

  private async findAction(requestId: string, type: BattleActionType, battleId?: string) {
    const action = await requireDatabase(() =>
      this.prisma.battleAction.findUnique({ where: { requestId } }),
    );
    if (action && (action.type !== type || (battleId && action.battleId !== battleId))) {
      throw battleConflict('REQUEST_ID_REUSED', 'This requestId was already used for a different action');
    }
    return action;
  }

  private assertActive(battle: BattleState) {
    if (battle.status !== 'active') {
      throw battleConflict('BATTLE_NOT_ACTIVE', `Battle is already finished with status '${battle.status}'`);
    }
  }

  private scheduleComboExpiry(battleId: string, entry: CastSlotEntry) {
    this.clearComboTimer(battleId);
    const timer = setTimeout(() => {
      this.runExclusive(battleId, async () => {
        const battle = this.battles.get(battleId);
        // A later card may already have resolved this combo, or be waiting for a retry
        if (battle?.castSlot[0] !== entry || !battle.comboDeadline) return;
        const cleared = this.withoutCombo(battle);
        const cards = [entry.type];
        try {
          await this.castSkill(cleared, SKILLS['element-bolt'], { cards, requestId: null });
        } catch (err) {
          // Nobody can retry this one: the card is spent without a turn
          this.keep(cleared);
          this.eventsService.emitSkillFizzled(battle.displayId, {
            battleId,
            playerId: battle.playerId,
            cards,
          });
          throw err;
        }
      }).catch((err) => this.logger.error(`Combo expiry failed for ${battleId}`, err));
    }, COMBO_WINDOW_MS);
    timer.unref?.();
    this.comboTimers.set(battleId, timer);
  }

  private withoutCombo(battle: BattleState): BattleState {
    return { ...battle, castSlot: [], comboDeadline: null };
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
      battle,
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

  private async payReward(
    tx: Prisma.TransactionClient,
    battle: BattleState,
    sourceType: 'BATTLE_VICTORY' | 'TRAINING',
    reason: string,
  ) {
    const { gold, merit } = battle.reward!;
    const { operatorId } = await tx.battle.findUniqueOrThrow({
      where: { id: battle.id },
      select: { operatorId: true },
    });
    await this.goldService.change(tx, {
      adventurerId: battle.playerId,
      amount: gold,
      sourceType,
      sourceId: battle.id,
      note: battle.bossName,
      operatorId: operatorId ?? undefined,
    });
    await tx.adventurerProfile.update({
      where: { id: battle.playerId },
      data: { merit: { increment: merit } },
    });
    await tx.meritLedger.create({
      data: {
        adventurerId: battle.playerId,
        amount: merit,
        reason,
        sourceType,
        sourceId: battle.id,
      },
    });
    // Merit drives the adventurer level
    return this.progressionService.syncLevel(battle.playerId, tx);
  }
}
