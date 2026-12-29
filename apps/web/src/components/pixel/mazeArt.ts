import type { MazeMap, MazeWalkPlace } from '../../types/maze.js';
import { drawChest, drawCrown, drawEnemy, drawHero, drawQuestion, drawSign, rect } from './art.js';

type Draw = CanvasRenderingContext2D;

const TILE = 16;

export const mazeSize = ({ rows }: MazeMap) => ({
  width: rows[0].length * TILE,
  height: rows.length * TILE,
});

const STONE = { wall: '#8c93a8', light: '#c3c8d6', line: '#6b7288', floor: '#b98a5a', dent: '#a5784b' };
const THEMES: Record<string, typeof STONE> = {
  forest: { wall: '#3f7d3c', light: '#64a84d', line: '#2c5c2f', floor: '#c49a62', dent: '#ab8250' },
  castle: { wall: '#7d6f9e', light: '#b3a6cf', line: '#5c5079', floor: '#a9a4b0', dent: '#928c9c' },
};

function drawWall(g: Draw, colors: typeof STONE, x: number, y: number) {
  rect(g, colors.wall, x, y, TILE, TILE);
  rect(g, colors.light, x, y, TILE, 3);
  rect(g, colors.line, x, y + 9, TILE, 1);
  rect(g, colors.line, x + 10, y + 3, 1, 6);
  rect(g, colors.line, x + 3, y + 10, 1, 6);
}

interface MazeScene {
  places: Pick<MazeWalkPlace, 'event' | 'bossId' | 'cell' | 'done'>[];
  /** Leaves out what an adventurer has not seen yet; without one, all is shown */
  walker?: { rank: string; position: number; trail: ReadonlySet<number> };
}

export function drawMaze(g: Draw, map: MazeMap, { places, walker }: MazeScene) {
  const colors = THEMES[map.id] ?? STONE;
  const cells = map.rows.join('');
  const columns = map.rows[0].length;
  const at = (cell: number) => ({ column: cell % columns, row: Math.floor(cell / columns) });
  const king = places.find(({ event }) => event === 'KING');

  const isNear = (a: number, b: number) =>
    Math.abs(at(a).column - at(b).column) <= 1 && Math.abs(at(a).row - at(b).row) <= 1;
  const seen = walker && [...walker.trail, ...(king ? [king.cell] : [])];
  const isSeen = (cell: number) => !seen || seen.some((other) => isNear(cell, other));

  for (let cell = 0; cell < cells.length; cell++) {
    const { column, row } = at(cell);
    const x = column * TILE;
    const y = row * TILE;
    if (!isSeen(cell)) {
      rect(g, '#201d30', x, y, TILE, TILE);
      if ((column * 3 + row * 5) % 7 === 0) rect(g, '#2a2640', x + 4, y + 6, 6, 2);
    } else if (cells[cell] === '#') {
      drawWall(g, colors, x, y);
    } else {
      rect(g, cell === king?.cell ? '#8a2f3a' : colors.floor, x, y, TILE, TILE);
      if (cell !== king?.cell) {
        rect(g, colors.dent, x + 3, y + 4, 3, 1);
        rect(g, colors.dent, x + 9, y + 11, 3, 1);
      }
      if (cells[cell] === 'S') {
        rect(g, '#5a3a22', x + 3, y + 3, 10, 10);
        rect(g, '#14121f', x + 5, y + 5, 6, 8);
      } else if (walker?.trail.has(cell)) {
        rect(g, '#f1d591', x + 7, y + 7, 3, 3);
      }
    }
  }

  for (const { event, bossId, cell, done } of places) {
    if (!isSeen(cell)) continue;
    const { column, row } = at(cell);
    const x = column * TILE + TILE / 2;
    const y = (row + 1) * TILE - 1;
    if (event === 'CHEST') drawChest(g, x, y - 1, done, 1);
    else if (event === 'SURPRISE') drawQuestion(g, x, y - 1, done, 1);
    else if (event === 'STORY') drawSign(g, x, y - 1, 1);
    else if (!done) {
      drawEnemy(g, bossId, x, y, 1);
      if (event === 'KING' && bossId !== 'dungeon-king') drawCrown(g, x, y - (bossId === 'slime' ? 8 : 17), 1);
    }
  }

  if (walker) {
    const { column, row } = at(walker.position);
    const x = column * TILE;
    const y = row * TILE;
    // In front of an event that is not over yet, on the cell they came from
    const waits = places.some(({ cell, done }) => cell === walker.position && !done);
    const before = [columns, -columns, -1, 1]
      .map((step) => walker.position + step)
      .find((cell) => walker.trail.has(cell));
    const stand = at(waits && before !== undefined ? before : walker.position);
    drawHero(g, (stand.column + 0.5) * TILE, (stand.row + 1) * TILE - 1, walker.rank, 0, 1);
    g.strokeStyle = '#ffd23e';
    g.strokeRect(x + 0.5, y + 0.5, TILE - 1, TILE - 1);
  }
}
