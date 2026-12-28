import { EventsService } from '../events/events.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { StageService } from './stage.service.js';

describe('StageService', () => {
  let service: StageService;
  let createService: () => StageService;
  let row: { nodeId: string | null; updatedAt: Date } | null;
  let emitStageChanged: ReturnType<typeof vi.fn>;
  let emitStationCleared: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    emitStageChanged = vi.fn();
    emitStationCleared = vi.fn();
    row = null;
    // The `stage` table with its single row
    const stage = {
      findUnique: async () => row,
      upsert: vi.fn(async ({ update }: { update: { nodeId: string | null } }) => {
        row = { nodeId: update.nodeId, updatedAt: new Date() };
        return row;
      }),
    };
    createService = () =>
      new StageService(
        { stage } as unknown as PrismaService,
        { emitStageChanged, emitStationCleared } as unknown as EventsService,
      );
    service = createService();
  });

  it('starts with no station selected', async () => {
    expect((await service.getStage()).nodeId).toBeNull();
  });

  it('switches station and announces the previous one', async () => {
    await service.setStage('guild-01');
    const state = await service.setStage('shop-01');

    expect(state.nodeId).toBe('shop-01');
    expect(await service.getStage()).toEqual(state);
    expect(emitStageChanged).toHaveBeenLastCalledWith({
      nodeId: 'shop-01',
      previousNodeId: 'guild-01',
    });
  });

  it('does not re-announce the current station', async () => {
    await service.setStage('boss-01');
    const before = await service.getStage();
    const after = await service.setStage('boss-01');

    expect(after).toEqual(before);
    expect(emitStageChanged).toHaveBeenCalledTimes(1);
  });

  it('returns to the idle screen with null', async () => {
    await service.setStage('status-01');
    await service.setStage(null);

    expect((await service.getStage()).nodeId).toBeNull();
    expect(emitStageChanged).toHaveBeenLastCalledWith({ nodeId: null, previousNodeId: 'status-01' });
  });

  it('keeps the station after a restart', async () => {
    await service.setStage('boss-01');

    expect((await createService().getStage()).nodeId).toBe('boss-01');
  });

  it('announces quick switches in the order they were made', async () => {
    await Promise.all([service.setStage('shop-01'), service.setStage('boss-01')]);

    expect((await service.getStage()).nodeId).toBe('boss-01');
    expect(emitStageChanged).toHaveBeenLastCalledWith({
      nodeId: 'boss-01',
      previousNodeId: 'shop-01',
    });
  });

  it('clears a station without changing the current one', async () => {
    await service.setStage('shop-01');
    service.clearStation('shop-01');

    expect(emitStationCleared).toHaveBeenCalledWith({ nodeId: 'shop-01' });
    expect((await service.getStage()).nodeId).toBe('shop-01');
    expect(emitStageChanged).toHaveBeenCalledTimes(1);
  });
});
