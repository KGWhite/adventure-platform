import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import type { MazeEvent, Prisma } from '@prisma/client';
import { CredentialsService } from '../credentials/credentials.service.js';
import { GoldService } from '../gold/gold.service.js';
import { InventoryService } from '../inventory/inventory.service.js';
import { requireDatabase } from '../prisma/database-errors.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { levelForMerit } from '../progression/levels.js';
import { startOfTaiwanDay } from '../training/training.service.js';
import type {
  ArrivalView,
  ArriveDto,
  MazeFight,
  MazePlaceView,
  MazeView,
  OpenedMazeChest,
  SaveMazeDto,
  SaveMazePlaceDto,
} from './mazes.types.js';

const PLACES = {
  orderBy: { sortOrder: 'asc' },
  include: { boss: { select: { id: true, name: true } } },
} satisfies Prisma.Maze$placesArgs;

const WITH_PLACES = { places: PLACES } satisfies Prisma.MazeInclude;

type MazeWithPlaces = Prisma.MazeGetPayload<{ include: typeof WITH_PLACES }>;
type Place = MazeWithPlaces['places'][number];

const hasEnemy = (event: MazeEvent) => event === 'ENEMY' || event === 'KING';

function toPlaceView({ id, name, story, event, gold, boss }: Place): MazePlaceView {
  return { id, name, story, event, gold, boss };
}

function toMazeView(maze: MazeWithPlaces): MazeView {
  const { id, name, story, enabled, kingLast, rewardsPerDay, places } = maze;
  return { id, name, story, enabled, kingLast, rewardsPerDay, places: places.map(toPlaceView) };
}

function conflict(code: string, message: string) {
  return new ConflictException({ statusCode: 409, code, message });
}

@Injectable()
export class MazesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly credentialsService: CredentialsService,
    private readonly goldService: GoldService,
    private readonly inventoryService: InventoryService,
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
      await this.checkPlaces(places);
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
      await this.checkPlaces(places);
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

      return this.prisma.$transaction(async (tx) => {
        await this.inventoryService.lockPlayer(tx, player.id);
        let run = await this.findRunToday(tx, maze.id, player.id);
        if (!run || (run.completedAt && startOver)) {
          run = await this.startRun(tx, maze, player.id);
        }

        const done = new Set(run.visits.flatMap((visit) => (visit.doneAt ? [visit.placeId] : [])));
        const view = (status: ArrivalView['status'], visitId: string | null): ArrivalView => ({
          status,
          visitId,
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

        if (run.completedAt) return view('completed', null);
        if (this.isLocked(maze, place, done)) return view('locked', null);

        const visit = await tx.mazeVisit.upsert({
          where: { runId_placeId: { runId: run.id, placeId } },
          create: { runId: run.id, placeId, doneAt: place.event === 'STORY' ? new Date() : null },
          update: {},
        });
        if (visit.doneAt) done.add(placeId);
        // Also after an admin removed the last open place
        if (await this.completeRun(tx, run.id)) return view('completed', visit.id);
        return view(visit.doneAt ? 'done' : 'ready', visit.id);
      });
    });
  }

  /** Opens the small chest at a place; opening it again pays nothing more. */
  async openChest(visitId: string, operatorId: string): Promise<OpenedMazeChest> {
    return requireDatabase(() =>
      this.prisma.$transaction(async (tx) => {
        const visit = await tx.mazeVisit.findUnique({
          where: { id: visitId },
          include: { run: true, place: { include: { maze: true } } },
        });
        if (!visit) throw this.notFound('MAZE_VISIT_NOT_FOUND', '找不到這次抵達，請再刷一次卡');
        if (visit.place.event !== 'CHEST') throw conflict('NO_CHEST_HERE', '這個地點沒有寶箱');

        const { run, place } = visit;
        const settled = await this.finishVisit(tx, visitId, run.adventurerId);
        const gold = run.paid ? place.gold : 0;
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
        return { gold, mazeCompleted: completedAt !== null };
      }),
    );
  }

  /** The enemy an adventurer faces at a place they arrived at. */
  async findFight(placeId: string, playerId: string): Promise<{ bossId: string; fight: MazeFight }> {
    return requireDatabase(async () => {
      const { maze, place } = await this.findPlace(placeId);
      if (!hasEnemy(place.event) || !place.bossId) throw conflict('NO_ENEMY_HERE', '這個地點沒有敵人');
      const run = await this.findRunToday(this.prisma, maze.id, playerId);
      const visit = run?.visits.find((candidate) => candidate.placeId === placeId);
      if (!run || !visit) throw conflict('NOT_ARRIVED', '請先刷冒險者卡抵達這個地點');
      if (visit.doneAt) throw conflict('PLACE_DONE', '這個地點已經完成了');
      return {
        bossId: place.bossId,
        fight: {
          visitId: visit.id,
          mazeName: maze.name,
          placeName: place.name,
          king: place.event === 'KING',
          paid: run.paid,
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
  ): Promise<boolean> {
    await this.inventoryService.lockPlayer(tx, playerId);
    const { count } = await tx.mazeVisit.updateMany({
      where: { id: visitId, doneAt: null },
      data: { doneAt: new Date() },
    });
    if (count === 0) return false;
    const { runId } = await tx.mazeVisit.findUniqueOrThrow({ where: { id: visitId } });
    await this.completeRun(tx, runId);
    return true;
  }

  private async completeRun(tx: Prisma.TransactionClient, runId: string): Promise<boolean> {
    const open = await tx.mazePlace.count({
      where: {
        maze: { runs: { some: { id: runId } } },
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

  private async checkPlaces(places: SaveMazePlaceDto[]) {
    if (places.filter(({ event }) => event === 'KING').length > 1) {
      throw new BadRequestException('A maze can have only one king');
    }
    const bossIds = [...new Set(places.flatMap((p) => (hasEnemy(p.event) ? [p.bossId!] : [])))];
    if ((await this.prisma.boss.count({ where: { id: { in: bossIds } } })) < bossIds.length) {
      throw new BadRequestException('places contains an unknown bossId');
    }
  }

  private toPlaceData({ name, story, event, gold, bossId }: SaveMazePlaceDto, sortOrder: number) {
    return {
      name,
      story,
      event,
      sortOrder,
      gold: event === 'CHEST' ? gold! : 0,
      bossId: hasEnemy(event) ? bossId! : null,
    };
  }

  private notFound(code: string, message: string) {
    return new NotFoundException({ statusCode: 404, code, message });
  }
}
