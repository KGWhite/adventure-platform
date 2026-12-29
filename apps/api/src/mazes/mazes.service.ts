import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import type { MazeEvent, MazeMode, MazeVisit, Prisma } from '@prisma/client';
import { ActionCardsService } from '../action-cards/action-cards.service.js';
import { CredentialsService } from '../credentials/credentials.service.js';
import { EventsService } from '../events/events.service.js';
import { GoldService } from '../gold/gold.service.js';
import { InventoryService } from '../inventory/inventory.service.js';
import { requireDatabase } from '../prisma/database-errors.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { levelForMerit } from '../progression/levels.js';
import { startOfTaiwanDay } from '../training/training.service.js';
import { cellOf, countSpots, findMap, type MazeMap, walk } from './maze-maps.js';
import {
  ACTION_TASKS,
  drawSurprise,
  ELEMENTS,
  judge,
  nextHand,
  nextTask,
  RIDDLES,
} from './surprises.js';
import type {
  AnsweredSurprise,
  AnswerSurpriseDto,
  ArrivalView,
  ArriveDto,
  MazeFight,
  MazePlaceView,
  MazeView,
  MazeWalk,
  MoveDto,
  OpenedMazeChest,
  SaveMazeDto,
  SaveMazePlaceDto,
  SurpriseView,
} from './mazes.types.js';

/** Where mazes are walked on the big screen, one adventurer at a time */
export const MAZE_STATION = 'maze-01';

const PLACES = {
  orderBy: { sortOrder: 'asc' },
  include: { boss: { select: { id: true, name: true } } },
} satisfies Prisma.Maze$placesArgs;

const WITH_PLACES = { places: PLACES } satisfies Prisma.MazeInclude;

type MazeWithPlaces = Prisma.MazeGetPayload<{ include: typeof WITH_PLACES }>;
type Place = MazeWithPlaces['places'][number];

const WALKING = {
  maze: { include: WITH_PLACES },
  adventurer: { include: { currentRank: true } },
  visits: true,
} satisfies Prisma.MazeRunInclude;

type WalkingRun = Prisma.MazeRunGetPayload<{ include: typeof WALKING }>;

const hasEnemy = (event: MazeEvent) => event === 'ENEMY' || event === 'KING';

function toPlaceView({ id, name, story, event, gold, surprises, boss }: Place): MazePlaceView {
  return { id, name, story, event, gold, surprises, boss };
}

function toMazeView(maze: MazeWithPlaces): MazeView {
  const { id, name, story, enabled, kingLast, rewardsPerDay, mode, mapId, keepHp, places } = maze;
  return {
    id,
    name,
    story,
    enabled,
    kingLast,
    rewardsPerDay,
    mode,
    mapId,
    keepHp,
    places: places.map(toPlaceView),
  };
}

function toSurpriseView(visit: MazeVisit | undefined): SurpriseView | null {
  if (!visit?.surprise) return null;
  const { surprise, draw, tries, doneAt, gold, blessed } = visit;
  const riddle = surprise === 'RIDDLE' ? RIDDLES[draw!] : null;
  const answer = riddle ? riddle.answer : surprise === 'RPS' ? draw : null;
  return {
    surprise,
    task: surprise === 'ACTION' ? ACTION_TASKS[draw!] : (riddle?.question ?? null),
    tries,
    result: doneAt && { gold, blessed, answer: tries.length > 0 ? answer : null },
  };
}

function conflict(code: string, message: string) {
  return new ConflictException({ statusCode: 409, code, message });
}

@Injectable()
export class MazesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly credentialsService: CredentialsService,
    private readonly actionCardsService: ActionCardsService,
    private readonly goldService: GoldService,
    private readonly inventoryService: InventoryService,
    private readonly eventsService: EventsService,
  ) {}

  async findAll(onlyEnabled: boolean): Promise<MazeView[]> {
    const mazes = await requireDatabase(() =>
      this.prisma.maze.findMany({
        where: onlyEnabled ? { enabled: true } : {},
        include: WITH_PLACES,
        orderBy: { createdAt: 'asc' },
      }),
    );
    return mazes.map(toMazeView);
  }

  async create(dto: SaveMazeDto): Promise<MazeView> {
    return requireDatabase(async () => {
      const { places, ...maze } = dto;
      await this.checkPlaces(dto);
      const saved = await this.prisma.maze.create({
        data: { ...maze, places: { create: places.map((place, i) => this.toPlaceData(place, i)) } },
        include: WITH_PLACES,
      });
      return toMazeView(saved);
    });
  }

  /** Saves the maze as given. Adventurers inside keep the places they finished. */
  async update(id: string, dto: SaveMazeDto): Promise<MazeView> {
    return requireDatabase(async () => {
      const { places, ...maze } = dto;
      await this.checkPlaces(dto);
      const saved = await this.prisma.$transaction(async (tx) => {
        const current = await tx.maze.findUnique({ where: { id }, include: { places: true } });
        if (!current) throw this.notFound('MAZE_NOT_FOUND', '找不到這個迷宮');
        const known = new Set(current.places.map((place) => place.id));
        const kept = places.flatMap((place) => (place.id ? [place.id] : []));
        if (kept.some((placeId) => !known.has(placeId)) || new Set(kept).size < kept.length) {
          throw new BadRequestException('places contains an unknown or repeated id');
        }

        await tx.mazePlace.deleteMany({ where: { mazeId: id, id: { notIn: kept } } });
        for (const [index, place] of places.entries()) {
          const data = this.toPlaceData(place, index);
          if (place.id) await tx.mazePlace.update({ where: { id: place.id }, data });
          else await tx.mazePlace.create({ data: { ...data, mazeId: id } });
        }
        return tx.maze.update({ where: { id }, data: maze, include: WITH_PLACES });
      });
      return toMazeView(saved);
    });
  }

  async remove(id: string): Promise<void> {
    const { count } = await requireDatabase(() => this.prisma.maze.deleteMany({ where: { id } }));
    if (count === 0) throw this.notFound('MAZE_NOT_FOUND', '找不到這個迷宮');
  }

  /**
   * An adventurer showed their card at a place. The first place of the day
   * starts a run. Repeating it changes nothing.
   */
  async arrive(placeId: string, { credentialValue, startOver }: ArriveDto): Promise<ArrivalView> {
    const player = await this.credentialsService.resolvePlayerByCredential(credentialValue);
    return requireDatabase(async () => {
      const { maze, place } = await this.findPlace(placeId);
      this.assertMode(maze, 'ON_SITE');

      return this.prisma.$transaction(async (tx) => {
        await this.inventoryService.lockPlayer(tx, player.id);
        let run = await this.findRunToday(tx, maze.id, player.id);
        if (!run || (run.completedAt && startOver)) {
          run = await this.startRun(tx, maze, player.id);
        }

        const done = new Set(run.visits.flatMap((visit) => (visit.doneAt ? [visit.placeId] : [])));
        const view = (status: ArrivalView['status'], visit?: MazeVisit): ArrivalView => ({
          status,
          visitId: visit?.id ?? null,
          surprise: toSurpriseView(visit),
          blessed: run.blessed,
          player: {
            id: player.id,
            name: player.name,
            rank: player.rank,
            level: levelForMerit(player.merit),
          },
          maze: { id: maze.id, name: maze.name },
          place: toPlaceView(place),
          paid: run.paid,
          progress: maze.places.map(({ id, name }) => ({ placeId: id, name, done: done.has(id) })),
        });

        if (run.completedAt) return view('completed');
        if (this.isLocked(maze, place, done)) return view('locked');

        const visit = await this.visit(tx, run.id, place);
        if (visit.doneAt) done.add(placeId);
        // Also after an admin removed the last open place
        if (await this.completeRun(tx, run.id)) return view('completed', visit);
        return view(visit.doneAt ? 'done' : 'ready', visit);
      });
    });
  }

  /** Opens the small chest at a place; opening it again pays nothing more. */
  async openChest(visitId: string, operatorId: string): Promise<OpenedMazeChest> {
    return requireDatabase(async () => {
      const { opened, chest } = await this.prisma.$transaction(async (tx) => {
        const visit = await tx.mazeVisit.findUnique({
          where: { id: visitId },
          include: { run: { include: { adventurer: true } }, place: { include: { maze: true } } },
        });
        if (!visit) throw this.notFound('MAZE_VISIT_NOT_FOUND', '找不到這次抵達，請再刷一次卡');
        if (visit.place.event !== 'CHEST') throw conflict('NO_CHEST_HERE', '這個地點沒有寶箱');

        const { run, place } = visit;
        const gold = run.paid ? place.gold : 0;
        const settled = await this.finishVisit(tx, visitId, run.adventurerId, gold);
        if (settled && gold > 0) {
          await this.goldService.change(tx, {
            adventurerId: run.adventurerId,
            amount: gold,
            sourceType: 'MAZE_CHEST',
            sourceId: visitId,
            note: `${place.maze.name}：${place.name}`,
            operatorId,
          });
        }
        const { completedAt } = await tx.mazeRun.findUniqueOrThrow({ where: { id: run.id } });
        return {
          opened: { gold, mazeCompleted: completedAt !== null },
          chest: settled &&
            run.shownAt && {
              chestId: visitId,
              playerId: run.adventurerId,
              playerName: run.adventurer.displayName,
              content: { type: 'GOLD' as const, gold },
            },
        };
      });
      if (chest) {
        this.eventsService.emitChestOpened(MAZE_STATION, chest);
        await this.announceProgress();
      }
      return opened;
    });
  }

  /**
   * Plays a surprise; a tie or a first wrong answer leaves it open. Once over,
   * everyone gets its gold, and doing well also blesses the next battle on this
   * run. Sending an answer again changes nothing.
   */
  async answerSurprise(
    visitId: string,
    { choice, card, turn = 0, skip }: AnswerSurpriseDto,
    operatorId: string,
  ): Promise<AnsweredSurprise> {
    const chosen = card === undefined ? choice : await this.findElement(card);
    return requireDatabase(async () => {
      const { answered, isShown } = await this.prisma.$transaction(async (tx) => {
        const { adventurerId } = (await this.findSurprise(tx, visitId)).run;
        await this.inventoryService.lockPlayer(tx, adventurerId);
        const { run, place, surprise, draw, tries, doneAt } = await this.findSurprise(tx, visitId);
        if (!skip && surprise !== 'ACTION' && chosen === undefined) {
          throw new BadRequestException('choice is required');
        }
        const isNew = !doneAt && (skip || turn === tries.length);
        const outcome = isNew && !skip ? judge(surprise!, draw!, chosen ?? 0, tries.length) : null;
        if (isNew) {
          await tx.mazeVisit.update({
            where: { id: visitId },
            data: {
              tries: skip ? [] : [...tries, ...(chosen === undefined ? [] : [chosen])],
              ...(surprise === 'RPS' && outcome === 'again' && { draw: nextHand() }),
            },
          });
        }
        const isOver = isNew && outcome !== 'again';
        const gold = run.paid ? place.gold : 0;
        if (isOver && (await this.finishVisit(tx, visitId, run.adventurerId, gold))) {
          if (outcome === 'won') {
            await tx.mazeVisit.update({ where: { id: visitId }, data: { blessed: true } });
            await tx.mazeRun.update({ where: { id: run.id }, data: { blessed: true } });
          }
          if (gold > 0) {
            await this.goldService.change(tx, {
              adventurerId: run.adventurerId,
              amount: gold,
              sourceType: 'MAZE_SURPRISE',
              sourceId: visitId,
              note: `${place.maze.name}：${place.name}`,
              operatorId,
            });
          }
        }
        const visit = await tx.mazeVisit.findUniqueOrThrow({
          where: { id: visitId },
          include: { run: true },
        });
        return {
          answered: {
            surprise: toSurpriseView(visit)!,
            mazeCompleted: visit.run.completedAt !== null,
          },
          isShown: visit.run.shownAt !== null,
        };
      });
      if (isShown) await this.announceProgress();
      return answered;
    });
  }

  private async findElement(card: string): Promise<number> {
    const element = ELEMENTS.indexOf((await this.actionCardsService.resolve(card)).type);
    if (element < 0) throw conflict('NOT_AN_ELEMENT', '這不是元素卡，請刷火、水或風的卡。');
    return element;
  }

  /** Swaps a task that does not suit this child for another one. */
  async changeTask(visitId: string): Promise<SurpriseView> {
    return requireDatabase(async () => {
      const { run, surprise, draw } = await this.findSurprise(this.prisma, visitId);
      if (surprise !== 'ACTION') throw conflict('NO_TASK_HERE', '這個奇遇不能換一題');
      await this.prisma.mazeVisit.updateMany({
        where: { id: visitId, doneAt: null },
        data: { draw: nextTask(draw!) },
      });
      const visit = await this.prisma.mazeVisit.findUniqueOrThrow({ where: { id: visitId } });
      if (run.shownAt) await this.announceProgress();
      return toSurpriseView(visit)!;
    });
  }

  private async findSurprise(tx: Prisma.TransactionClient, visitId: string) {
    const visit = await tx.mazeVisit.findUnique({
      where: { id: visitId },
      include: { run: true, place: { include: { maze: true } } },
    });
    if (!visit) throw this.notFound('MAZE_VISIT_NOT_FOUND', '找不到這次抵達，請再刷一次卡');
    if (visit.place.event !== 'SURPRISE' || !visit.surprise) {
      throw conflict('NO_SURPRISE_HERE', '這個地點沒有奇遇');
    }
    return visit;
  }

  /** The enemy an adventurer faces at a place they arrived at, and the station to fight at. */
  async findFight(
    placeId: string,
    playerId: string,
  ): Promise<{ bossId: string; displayId: string; fight: MazeFight }> {
    return requireDatabase(async () => {
      const { maze, place } = await this.findPlace(placeId);
      if (!hasEnemy(place.event) || !place.bossId) throw conflict('NO_ENEMY_HERE', '這個地點沒有敵人');
      const run = await this.findRunToday(this.prisma, maze.id, playerId);
      const visit = run?.visits.find((candidate) => candidate.placeId === placeId);
      if (!run || !visit) throw conflict('NOT_ARRIVED', '請先刷冒險者卡抵達這個地點');
      if (visit.doneAt) throw conflict('PLACE_DONE', '這個地點已經完成了');
      if (maze.mode === 'SCREEN' && !run.shownAt) throw this.nobodyWalking();
      return {
        bossId: place.bossId,
        displayId: maze.mode === 'SCREEN' ? MAZE_STATION : `maze-${placeId}`,
        fight: {
          visitId: visit.id,
          mazeName: maze.name,
          placeName: place.name,
          king: place.event === 'KING',
          paid: run.paid,
          hp: maze.keepHp ? run.hp : null,
          blessed: run.blessed,
        },
      };
    });
  }

  /**
   * Marks the event at a place as over, and the run when it was the last one.
   * Returns false when it was over already or the place is gone, so nothing is
   * paid twice.
   */
  async finishVisit(
    tx: Prisma.TransactionClient,
    visitId: string,
    playerId: string,
    gold: number,
  ): Promise<boolean> {
    await this.inventoryService.lockPlayer(tx, playerId);
    const { count } = await tx.mazeVisit.updateMany({
      where: { id: visitId, doneAt: null },
      data: { doneAt: new Date(), gold },
    });
    if (count === 0) return false;
    const { runId } = await tx.mazeVisit.findUniqueOrThrow({ where: { id: visitId } });
    await this.completeRun(tx, runId);
    return true;
  }

  /** Keeps the HP left after a battle for the next one; null fills it up. Uses up a blessing. */
  async endFight(tx: Prisma.TransactionClient, visitId: string, hp: number | null) {
    await tx.mazeRun.updateMany({
      where: { visits: { some: { id: visitId } } },
      data: { blessed: false },
    });
    await tx.mazeRun.updateMany({
      where: { visits: { some: { id: visitId } }, maze: { keepHp: true } },
      data: { hp },
    });
  }

  /** Brings an adventurer to the big screen: at the entrance, or where they left. */
  async enter(mazeId: string, { credentialValue, startOver }: ArriveDto): Promise<MazeWalk> {
    const player = await this.credentialsService.resolvePlayerByCredential(credentialValue);
    return requireDatabase(async () => {
      const maze = await this.prisma.maze.findUnique({
        where: { id: mazeId },
        include: WITH_PLACES,
      });
      if (!maze) throw this.notFound('MAZE_NOT_FOUND', '找不到這個迷宮');
      if (!maze.enabled) throw conflict('MAZE_CLOSED', '這個迷宮目前沒有開放');
      this.assertMode(maze, 'SCREEN');
      await this.assertStationFree({ playerId: player.id, mazeId });

      await this.prisma.$transaction(async (tx) => {
        await this.inventoryService.lockPlayer(tx, player.id);
        let run = await this.findRunToday(tx, mazeId, player.id);
        if (!run || (run.completedAt && startOver)) {
          run = await this.startRun(tx, maze, player.id);
        }
        const entrance = cellOf(findMap(maze.mapId)!, 'S');
        await tx.mazeRun.updateMany({ where: { shownAt: { not: null } }, data: { shownAt: null } });
        await tx.mazeRun.update({
          where: { id: run.id },
          data: {
            shownAt: new Date(),
            // Also after an admin chose another map
            ...(run.mapId !== maze.mapId && {
              mapId: maze.mapId,
              position: entrance,
              trail: [entrance],
            }),
          },
        });
      });
      return this.announceWalk([]);
    });
  }

  /** Walks to the next junction or place. A move from anywhere else changes nothing. */
  async move({ from, direction }: MoveDto): Promise<MazeWalk> {
    return requireDatabase(async () => {
      const path = await this.prisma.$transaction(async (tx) => {
        const shown = await tx.mazeRun.findFirst({ where: { shownAt: { not: null } } });
        if (!shown) throw this.nobodyWalking();
        await this.inventoryService.lockPlayer(tx, shown.adventurerId);
        const run = await tx.mazeRun.findUniqueOrThrow({
          where: { id: shown.id },
          include: WALKING,
        });
        const map = findMap(run.mapId);
        if (!map || run.mapId !== run.maze.mapId) {
          throw conflict('MAP_CHANGED', '地圖換過了，請重新刷卡進入。');
        }
        if (run.position !== from || run.completedAt) return [];
        await this.assertStationFree();

        const done = this.doneCells(run);
        const stops = new Set(this.placeCells(run).filter((cell) => !done.has(cell)));
        const steps = walk(map, from, direction, stops);
        const position = steps.at(-1);
        if (position === undefined) return [];
        await tx.mazeRun.update({
          where: { id: run.id },
          data: { position, trail: [...new Set([...run.trail, ...steps])] },
        });

        const place = run.maze.places[this.placeCells(run).indexOf(position)];
        const finished = new Set(run.visits.flatMap((v) => (v.doneAt ? [v.placeId] : [])));
        if (place && !this.isLocked(run.maze, place, finished)) {
          await this.visit(tx, run.id, place);
          await this.completeRun(tx, run.id);
        }
        return steps;
      });
      return this.announceWalk(path);
    });
  }

  /** The adventurer is done or takes a break; the big screen goes back to idle. */
  async leave(): Promise<void> {
    await requireDatabase(async () => {
      await this.assertStationFree();
      await this.prisma.mazeRun.updateMany({
        where: { shownAt: { not: null } },
        data: { shownAt: null },
      });
    });
    this.eventsService.emitMazeWalked(MAZE_STATION, { walk: null });
  }

  /** The adventurer on the big screen, if any. */
  async findShownWalk(path: number[] = []): Promise<MazeWalk | null> {
    const run = await requireDatabase(() =>
      this.prisma.mazeRun.findFirst({ where: { shownAt: { not: null } }, include: WALKING }),
    );
    const map = findMap(run?.mapId ?? null);
    return run && map ? this.toWalk(run, map, path) : null;
  }

  /** Something at the maze station changed besides the position, such as HP. */
  async announceProgress(): Promise<void> {
    const walk = await this.findShownWalk();
    if (walk) this.eventsService.emitMazeUpdated(MAZE_STATION, { walk });
  }

  private async announceWalk(path: number[]): Promise<MazeWalk> {
    const walk = await this.findShownWalk(path);
    if (!walk) throw this.nobodyWalking();
    this.eventsService.emitMazeWalked(MAZE_STATION, { walk });
    return walk;
  }

  private nobodyWalking() {
    return conflict('NOBODY_WALKING', '沒有人在迷宮裡，請先刷冒險者卡。');
  }

  /** Nobody moves, leaves or enters during a battle, except its own adventurer who returns. */
  private async assertStationFree(returning?: { playerId: string; mazeId: string }) {
    const battle = await this.prisma.battle.findFirst({
      where: { displayId: MAZE_STATION, status: 'active' },
      include: { player: true },
    });
    if (!battle) return;
    if (returning) {
      const { playerId: adventurerId, mazeId } = returning;
      const shown = await this.prisma.mazeRun.count({
        where: { adventurerId, mazeId, shownAt: { not: null } },
      });
      if (shown > 0) return;
    }
    throw conflict('BATTLE_IN_PROGRESS', `${battle.player.displayName} 的戰鬥還沒打完，請先繼續或放棄。`);
  }

  private toWalk(run: WalkingRun, map: MazeMap, path: number[]): MazeWalk {
    const { maze, adventurer, visits } = run;
    const cells = this.placeCells(run);
    const done = this.doneCells(run);
    const position = run.position ?? cellOf(map, 'S');
    const place = maze.places[cells.indexOf(position)];
    const visit = visits.find(({ placeId }) => placeId === place?.id);
    const status = run.completedAt
      ? 'completed'
      : !visit
        ? 'locked'
        : visit.doneAt
          ? 'done'
          : 'ready';
    return {
      runId: run.id,
      maze: { name: maze.name, story: maze.story },
      player: {
        name: adventurer.displayName,
        rank: adventurer.currentRank.name,
        level: levelForMerit(adventurer.merit),
        hp: (maze.keepHp ? run.hp : null) ?? adventurer.maxHp,
        maxHp: adventurer.maxHp,
      },
      map,
      position,
      trail: run.trail,
      path,
      places: maze.places.map(({ name, event, bossId }, index) => ({
        name,
        event,
        bossId,
        cell: cells[index],
        done: done.has(cells[index]),
      })),
      here: place
        ? {
            status,
            visitId: visit?.id ?? null,
            place: toPlaceView(place),
            surprise: toSurpriseView(visit),
          }
        : null,
      blessed: run.blessed,
      paid: run.paid,
      gold: visits.reduce((sum, { gold }) => sum + gold, 0),
      completed: run.completedAt !== null,
    };
  }

  /** The cell of every place: the king in his room, the others spot by spot. */
  private placeCells({ mapId, maze }: WalkingRun): number[] {
    const map = findMap(mapId)!;
    let spot = 0;
    return maze.places.map(({ event }) => cellOf(map, event === 'KING' ? 'K' : String(++spot)));
  }

  private doneCells(run: WalkingRun): Set<number> {
    const done = new Set(run.visits.flatMap((visit) => (visit.doneAt ? [visit.placeId] : [])));
    const cells = this.placeCells(run);
    return new Set(run.maze.places.flatMap(({ id }, i) => (done.has(id) ? [cells[i]] : [])));
  }

  /** Notes that the adventurer reached a place; a story is over once told. */
  private async visit(
    tx: Prisma.TransactionClient,
    runId: string,
    { id: placeId, event, surprises }: Place,
  ) {
    const visit = await tx.mazeVisit.upsert({
      where: { runId_placeId: { runId, placeId } },
      create: { runId, placeId, doneAt: event === 'STORY' ? new Date() : null },
      update: {},
    });
    if (event !== 'SURPRISE' || visit.surprise || visit.doneAt) return visit;
    const others = await tx.mazeVisit.findMany({ where: { runId }, select: { surprise: true } });
    return tx.mazeVisit.update({
      where: { id: visit.id },
      data: drawSurprise(
        surprises,
        others.map(({ surprise }) => surprise),
      ),
    });
  }

  private assertMode(maze: MazeWithPlaces, mode: MazeMode) {
    if (maze.mode === mode) return;
    throw conflict(
      'WRONG_MAZE_MODE',
      mode === 'SCREEN' ? '這個迷宮要到現場的地點玩。' : '這個迷宮要在大螢幕上玩。',
    );
  }

  private async completeRun(tx: Prisma.TransactionClient, runId: string): Promise<boolean> {
    const { maze } = await tx.mazeRun.findUniqueOrThrow({
      where: { id: runId },
      select: { maze: { include: { places: { where: { event: 'KING' } } } } },
    });
    // On the big screen the king is the end, whatever was left on the way
    const kingEnds = maze.mode === 'SCREEN' && maze.places.length > 0;
    const open = await tx.mazePlace.count({
      where: {
        mazeId: maze.id,
        ...(kingEnds && { event: 'KING' }),
        visits: { none: { runId, doneAt: { not: null } } },
      },
    });
    if (open > 0) return false;
    await tx.mazeRun.updateMany({
      where: { id: runId, completedAt: null },
      data: { completedAt: new Date() },
    });
    return true;
  }

  private isLocked(maze: MazeWithPlaces, place: Place, done: Set<string>): boolean {
    return (
      maze.kingLast &&
      place.event === 'KING' &&
      maze.places.some(({ id }) => id !== place.id && !done.has(id))
    );
  }

  private async findPlace(placeId: string): Promise<{ maze: MazeWithPlaces; place: Place }> {
    const maze = await this.prisma.maze.findFirst({
      where: { places: { some: { id: placeId } } },
      include: WITH_PLACES,
    });
    const place = maze?.places.find(({ id }) => id === placeId);
    if (!maze || !place) throw this.notFound('MAZE_PLACE_NOT_FOUND', '找不到這個地點，請重新選擇');
    if (!maze.enabled) throw conflict('MAZE_CLOSED', '這個迷宮目前沒有開放');
    return { maze, place };
  }

  private async findRunToday(tx: Prisma.TransactionClient, mazeId: string, adventurerId: string) {
    return tx.mazeRun.findFirst({
      where: { mazeId, adventurerId, startedAt: { gte: startOfTaiwanDay(Date.now()) } },
      orderBy: { startedAt: 'desc' },
      include: { visits: true },
    });
  }

  private async startRun(tx: Prisma.TransactionClient, maze: MazeWithPlaces, adventurerId: string) {
    const paidToday = await tx.mazeRun.count({
      where: {
        mazeId: maze.id,
        adventurerId,
        paid: true,
        startedAt: { gte: startOfTaiwanDay(Date.now()) },
      },
    });
    return tx.mazeRun.create({
      data: { mazeId: maze.id, adventurerId, paid: paidToday < maze.rewardsPerDay },
      include: { visits: true },
    });
  }

  private async checkPlaces({ places, mode, mapId }: SaveMazeDto) {
    const kings = places.filter(({ event }) => event === 'KING').length;
    if (kings > 1) throw new BadRequestException('A maze can have only one king');
    if (mode === 'SCREEN' && places.length - kings > countSpots(findMap(mapId!)!)) {
      throw new BadRequestException('This map has too few spots for the places');
    }
    const bossIds = [...new Set(places.flatMap((p) => (hasEnemy(p.event) ? [p.bossId!] : [])))];
    if ((await this.prisma.boss.count({ where: { id: { in: bossIds } } })) < bossIds.length) {
      throw new BadRequestException('places contains an unknown bossId');
    }
  }

  private toPlaceData(
    { name, story, event, gold, surprises, bossId }: SaveMazePlaceDto,
    sortOrder: number,
  ) {
    return {
      name,
      story,
      event,
      sortOrder,
      gold: event === 'CHEST' || event === 'SURPRISE' ? gold! : 0,
      surprises: event === 'SURPRISE' ? surprises! : [],
      bossId: hasEnemy(event) ? bossId! : null,
    };
  }

  private notFound(code: string, message: string) {
    return new NotFoundException({ statusCode: 404, code, message });
  }
}
