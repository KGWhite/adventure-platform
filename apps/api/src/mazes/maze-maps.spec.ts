import { cellOf, countSpots, MAZE_MAPS, type MazeMap, walk } from './maze-maps.js';

describe.each(MAZE_MAPS)('map $id', (map) => {
  const cells = map.rows.join('');
  const columns = map.rows[0].length;

  it('is a walled rectangle with one entrance, one king and numbered spots', () => {
    expect(new Set(map.rows.map((row) => row.length)).size).toBe(1);
    const border = [...map.rows[0], ...map.rows.at(-1)!, ...map.rows.flatMap((r) => [r[0], r.at(-1)])];
    expect(new Set(border)).toEqual(new Set('#'));
    const marks = cells.replace(/[#.]/g, '').split('').sort().join('');
    expect(marks).toBe(`${'123456789'.slice(0, countSpots(map))}KS`);
  });

  it('leads from the entrance to every open cell', () => {
    const reached = new Set([cellOf(map, 'S')]);
    for (const cell of reached) {
      for (const step of [-columns, columns, -1, 1]) {
        if (cells[cell + step] !== '#') reached.add(cell + step);
      }
    }
    expect(reached.size).toBe(cells.replace(/#/g, '').length);
  });
});

describe('walk', () => {
  const map: MazeMap = { id: 't', name: 't', rows: ['#######', '#S....#', '###.###', '#######'] };

  it('goes to the next junction, then on to the wall', () => {
    expect(walk(map, 8, 'RIGHT', new Set())).toEqual([9, 10]);
    expect(walk(map, 10, 'RIGHT', new Set())).toEqual([11, 12]);
    expect(walk(map, 10, 'DOWN', new Set())).toEqual([17]);
  });

  it('stops at a place and not against a wall', () => {
    expect(walk(map, 8, 'RIGHT', new Set([9]))).toEqual([9]);
    expect(walk(map, 8, 'UP', new Set())).toEqual([]);
  });
});
