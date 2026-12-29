export type MazeEvent = 'STORY' | 'CHEST' | 'ENEMY' | 'KING';

/** ON_SITE: places at the venue, one phone each. SCREEN: a map on the big screen */
export type MazeMode = 'ON_SITE' | 'SCREEN';

export interface MazeMap {
  id: string;
  name: string;
  /** '#' is wall, S the entrance, 1 to 9 spots for places, K the king's room */
  rows: string[];
}

export type Direction = 'UP' | 'DOWN' | 'LEFT' | 'RIGHT';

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
  mode: MazeMode;
  /** Set when mode is SCREEN */
  mapId: string | null;
  /** Wounds stay until the adventurer loses, instead of full HP every battle */
  keepHp: boolean;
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

/** A place on the map; bossId is its enemy. */
export interface MazeWalkPlace {
  name: string;
  event: MazeEvent;
  bossId: string | null;
  cell: number;
  done: boolean;
}

/** An adventurer walking a maze on the big screen. */
export interface MazeWalk {
  runId: string;
  maze: { name: string; story: string };
  player: { name: string; rank: string; level: number; hp: number; maxHp: number };
  map: MazeMap;
  /** Cells are counted from the top left, row by row */
  position: number;
  trail: number[];
  /** Cells passed by the last move */
  path: number[];
  places: MazeWalkPlace[];
  /** The place the adventurer stands at, if any */
  here: { status: MazeArrival['status']; visitId: string | null; place: MazePlace } | null;
  paid: boolean;
  /** Collected on this run */
  gold: number;
  completed: boolean;
}

export interface MazeWalkData {
  walk: MazeWalk | null;
}
