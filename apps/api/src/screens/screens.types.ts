import type { ActionCardType } from '@prisma/client';
import type { BattleExam, BattleTraining } from '../battles/battles.types.js';
import type { MazeWalk } from '../mazes/mazes.types.js';
import type { StageState } from '../stage/stage.types.js';

/** A running battle as the big screen shows it. */
export interface ScreenBattle {
  battleId: string;
  player: { name: string; rank: string | null; hp: number; maxHp: number };
  boss: { id: string; name: string; hp: number; maxHp: number };
  turnNumber: number;
  exam: BattleExam | null;
  training: BattleTraining | null;
  castSlot: ActionCardType[];
  comboDeadline: string | null;
}

/**
 * What a screen shows right now. Sent first on every connection; it replaces
 * everything the screen showed before.
 */
export interface ScreenSnapshotData {
  stage: StageState;
  /** The battle running at the subscribed station */
  battle: ScreenBattle | null;
  /** The adventurer walking a maze, at the maze station */
  maze: MazeWalk | null;
}

/** Messages only the gateway sends, besides the game events */
export type ScreenMessage =
  | { type: 'screen.snapshot'; timestamp: string; displayId: string; data: ScreenSnapshotData }
  | { type: 'heartbeat' };
