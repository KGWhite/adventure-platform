import type { IncomingMessage } from 'node:http';
import { Logger, type OnModuleDestroy, type OnModuleInit } from '@nestjs/common';
import {
  type OnGatewayConnection,
  type OnGatewayDisconnect,
  WebSocketGateway,
} from '@nestjs/websockets';
import type { Subscription } from 'rxjs';
import type { WebSocket } from 'ws';
import { BattlesService } from '../battles/battles.service.js';
import { EventsService } from '../events/events.service.js';
import type { GameEvent } from '../events/events.types.js';
import { MAZE_STATION, MazesService } from '../mazes/mazes.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { StageService } from '../stage/stage.service.js';
import type { ScreenBattle, ScreenMessage, ScreenSnapshotData } from './screens.types.js';

const HEARTBEAT_MS = 10_000;
/** useGameEvents in apps/web gives up after the same silence */
const SILENCE_LIMIT_MS = 25_000;

interface Screen {
  displayId: string;
  lastSeenAt: number;
  /** Events held back until the snapshot is sent; null afterwards */
  waiting: GameEvent[] | null;
}

// The one realtime channel: big screens and staff phones connect to
// /ws?displayId=<station>, get what is on screen now, then every new event.
@WebSocketGateway({ path: '/ws' })
export class ScreensGateway
  implements OnGatewayConnection, OnGatewayDisconnect, OnModuleInit, OnModuleDestroy
{
  private readonly logger = new Logger(ScreensGateway.name);
  private readonly screens = new Map<WebSocket, Screen>();
  private heartbeat?: ReturnType<typeof setInterval>;
  private subscription?: Subscription;

  constructor(
    private readonly eventsService: EventsService,
    private readonly stageService: StageService,
    private readonly battlesService: BattlesService,
    private readonly mazesService: MazesService,
    private readonly prisma: PrismaService,
  ) {}

  onModuleInit() {
    this.subscription = this.eventsService.events$.subscribe((event) => this.broadcast(event));
    this.heartbeat = setInterval(() => this.beat(), HEARTBEAT_MS);
  }

  onModuleDestroy() {
    this.subscription?.unsubscribe();
    clearInterval(this.heartbeat);
  }

  async handleConnection(client: WebSocket, request: IncomingMessage) {
    const displayId = new URL(request.url ?? '/', 'http://localhost').searchParams.get('displayId');
    if (!displayId) {
      client.close(1008, 'displayId is required');
      return;
    }

    const screen: Screen = { displayId, lastSeenAt: Date.now(), waiting: [] };
    // Listen before reading the snapshot, so nothing falls in between
    this.screens.set(client, screen);
    client.on('pong', () => (screen.lastSeenAt = Date.now()));
    this.logger.log(`Screen connected (${displayId})`);

    try {
      const data = await this.getSnapshot(displayId);
      this.send(client, {
        type: 'screen.snapshot',
        timestamp: new Date().toISOString(),
        displayId,
        data,
      });
    } catch (error) {
      // The screen keeps saying it is reconnecting, and tries again
      this.logger.error(`No snapshot for ${displayId}: ${(error as Error).message}`);
      this.screens.delete(client);
      client.close(1011, 'snapshot unavailable');
      return;
    }
    const waiting = screen.waiting ?? [];
    screen.waiting = null;
    waiting.forEach((event) => this.send(client, event));
  }

  handleDisconnect(client: WebSocket) {
    const screen = this.screens.get(client);
    if (!screen) return;
    this.screens.delete(client);
    this.logger.log(`Screen disconnected (${screen.displayId})`);
  }

  countScreens(displayId?: string): number {
    return [...this.screens.values()].filter(
      (screen) => !displayId || screen.displayId === displayId,
    ).length;
  }

  private broadcast(event: GameEvent) {
    for (const [client, screen] of this.screens) {
      if (event.displayId !== 'all' && event.displayId !== screen.displayId) continue;
      if (screen.waiting) screen.waiting.push(event);
      else this.send(client, event);
    }
  }

  // Browsers cannot see protocol pings, so they get a message of their own.
  // The ping tells this side which screens are gone.
  private beat() {
    for (const [client, screen] of this.screens) {
      if (Date.now() - screen.lastSeenAt > SILENCE_LIMIT_MS) {
        client.terminate();
        continue;
      }
      client.ping();
      this.send(client, { type: 'heartbeat' });
    }
  }

  private send(client: WebSocket, message: GameEvent | ScreenMessage) {
    if (client.readyState === client.OPEN) client.send(JSON.stringify(message));
  }

  private async getSnapshot(displayId: string): Promise<ScreenSnapshotData> {
    const [stage, battle, maze] = await Promise.all([
      this.stageService.getStage(),
      this.getBattle(displayId),
      displayId === MAZE_STATION ? this.mazesService.findShownWalk() : null,
    ]);
    return { stage, battle, maze };
  }

  // Anyone can open a screen, so card values and player ids stay out
  private async getBattle(displayId: string): Promise<ScreenBattle | null> {
    const battle = await this.battlesService.findActiveBattle(displayId);
    if (!battle) return null;

    const player = await this.prisma.adventurerProfile.findUnique({
      where: { id: battle.playerId },
      select: { currentRank: { select: { name: true } } },
    });
    return {
      battleId: battle.id,
      player: {
        name: battle.playerName,
        rank: player?.currentRank.name ?? null,
        hp: battle.playerHp,
        maxHp: battle.playerMaxHp,
      },
      boss: { id: battle.bossId, name: battle.bossName, hp: battle.bossHp, maxHp: battle.bossMaxHp },
      turnNumber: battle.lastTurn?.turnNumber ?? 0,
      exam: battle.exam,
      training: battle.training,
      castSlot: battle.castSlot.map((card) => card.type),
      comboDeadline: battle.comboDeadline,
    };
  }
}
