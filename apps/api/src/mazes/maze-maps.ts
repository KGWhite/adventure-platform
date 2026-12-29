// The maps a maze can be walked on. '#' is wall; S is the entrance, 1 to 9 are
// spots for places in the order of the maze, K is the king's room.

export interface MazeMap {
  id: string;
  name: string;
  rows: string[];
}

export const MAZE_MAPS: MazeMap[] = [
  {
    id: 'forest',
    name: '森林小徑',
    rows: [
      '#####################',
      '#S#1..............#5#',
      '#.###.#########.#.#.#',
      '#.......#4....#.#...#',
      '###.#.#.#####.#.###.#',
      '#2#.#.............#.#',
      '#.#.#.###.#.#####.#.#',
      '#...#.............#.#',
      '#.###.#####.#.#.###.#',
      '#.#3..#.....#.#.#...#',
      '#.###.#.#####.#.#.###',
      '#.....#.......#....K#',
      '#####################',
    ],
  },
  {
    id: 'dungeon',
    name: '地下城',
    rows: [
      '#####################',
      '#S..#...#6..........#',
      '###.#.#.#####.#####.#',
      '#1#...#.#.....#K#...#',
      '#.#.#.#.#.#####.#.###',
      '#...#.#...#4..#...#7#',
      '#.###.#######.#.###.#',
      '#.............#.....#',
      '###.#.#.###.#.#####.#',
      '#3#.#....2#.#....5#.#',
      '#.#.#######.#.#####.#',
      '#...................#',
      '#####################',
    ],
  },
  {
    id: 'castle',
    name: '古城迷宮',
    rows: [
      '#####################',
      '#S..#.......#5#.....#',
      '###.#.#####.#.#.#.#.#',
      '#2#...#.....#...#...#',
      '#.#####.#.###.#####.#',
      '#...#7#...#9...8#...#',
      '#.#.#.###.###.###.#.#',
      '#.#....6#...#K#...#.#',
      '#.#.#######.###.###.#',
      '#.#4#....1#.#...#...#',
      '#.###.#.###.#.###.#.#',
      '#.....#.......#3....#',
      '#####################',
    ],
  },
];

export const DIRECTIONS = ['UP', 'DOWN', 'LEFT', 'RIGHT'] as const;
export type Direction = (typeof DIRECTIONS)[number];

// A cell is counted from the top left, row by row
export const cellOf = (map: MazeMap, mark: string) => map.rows.join('').indexOf(mark);
export const countSpots = (map: MazeMap) => map.rows.join('').replace(/[^1-9]/g, '').length;
export const findMap = (id: string | null) => MAZE_MAPS.find((map) => map.id === id);

const isOpen = (map: MazeMap, cell: number) => map.rows.join('')[cell] !== '#';

function stepOf(map: MazeMap, direction: Direction): number {
  const width = map.rows[0].length;
  return { UP: -width, DOWN: width, LEFT: -1, RIGHT: 1 }[direction];
}

/** The cells passed until the next junction, wall or stop. Empty against a wall. */
export function walk(
  map: MazeMap,
  from: number,
  direction: Direction,
  stops: ReadonlySet<number>,
): number[] {
  const step = stepOf(map, direction);
  const sideways = direction === 'UP' || direction === 'DOWN' ? 'LEFT' : 'UP';
  const side = stepOf(map, sideways);
  const path: number[] = [];
  let cell = from;
  while (isOpen(map, cell + step)) {
    cell += step;
    path.push(cell);
    if (stops.has(cell) || isOpen(map, cell + side) || isOpen(map, cell - side)) break;
  }
  return path;
}
