export type MazeEvent = 'STORY' | 'CHEST' | 'ENEMY' | 'KING';

export interface MazePlace {
  id: string;
  name: string;
  story: string;
  event: MazeEvent;
  gold: number;
  boss: { id: string; name: string } | null;
}

export interface Maze {
  id: string;
  name: string;
  story: string;
  enabled: boolean;
  /** The king can only be challenged after every other place is done */
  kingLast: boolean;
  rewardsPerDay: number;
  places: MazePlace[];
}

/** Answer to an adventurer showing their card at a place. */
export interface MazeArrival {
  status: 'ready' | 'done' | 'locked' | 'completed';
  visitId: string | null;
  player: { id: string; name: string; rank: string; level: number };
  maze: { id: string; name: string };
  place: MazePlace;
  /** Whether this run pays */
  paid: boolean;
  progress: { placeId: string; name: string; done: boolean }[];
}

export interface OpenedMazeChest {
  gold: number;
  mazeCompleted: boolean;
}
