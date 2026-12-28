import { Injectable } from '@nestjs/common';
import { EventsService } from '../events/events.service.js';
import { requireDatabase } from '../prisma/database-errors.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type { StageState } from './stage.types.js';
import type { StationNodeId } from './stations.js';

const STAGE_ID = 1;

// Holds the station the single staff phone is currently operating, so the
// follow-mode /display can switch with it. Saved, so the display returns to
// the same station after an API restart.
@Injectable()
export class StageService {
  // Switches run one at a time, so the last one announced is the one saved
  private lastSwitch: Promise<unknown> = Promise.resolve();

  constructor(
    private readonly prisma: PrismaService,
    private readonly eventsService: EventsService,
  ) {}

  async getStage(): Promise<StageState> {
    const row = await requireDatabase(() =>
      this.prisma.stage.findUnique({ where: { id: STAGE_ID } }),
    );
    return {
      nodeId: (row?.nodeId ?? null) as StationNodeId | null,
      updatedAt: (row?.updatedAt ?? new Date()).toISOString(),
    };
  }

  setStage(nodeId: StationNodeId | null): Promise<StageState> {
    const change = this.lastSwitch.then(() => this.switchTo(nodeId));
    this.lastSwitch = change.catch(() => {});
    return change;
  }

  private async switchTo(nodeId: StationNodeId | null): Promise<StageState> {
    const current = await this.getStage();
    if (current.nodeId === nodeId) return current;

    const row = await requireDatabase(() =>
      this.prisma.stage.upsert({
        where: { id: STAGE_ID },
        create: { id: STAGE_ID, nodeId },
        update: { nodeId },
      }),
    );
    this.eventsService.emitStageChanged({ nodeId, previousNodeId: current.nodeId });
    return { nodeId, updatedAt: row.updatedAt.toISOString() };
  }

  // The staff member finished with an adventurer ("下一位" / "換卡"); the
  // station's big screen goes back to its idle view
  clearStation(nodeId: StationNodeId): void {
    this.eventsService.emitStationCleared({ nodeId });
  }
}
