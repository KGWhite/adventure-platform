// The guild's world, drawn on a small canvas that the page scales up

type Draw = CanvasRenderingContext2D;

const OUTFITS: Record<string, string> = {
  F: '#8a94a0',
  E: '#35763a',
  D: '#1c6a9e',
  C: '#e8842c',
  B: '#d8392b',
  A: '#8a3f8a',
  S: '#f2b705',
};
const HAIR = ['#5a3a22', '#e7c14a', '#2a1c1c'];

const HERO = [
  '....hhhhh...',
  '...hhhhhhh..',
  '..hhhhhhhhh.',
  '..hhssssshh.',
  '..hskssskhh.',
  '..hskssskh..',
  '...sssssss..',
  '....sssss...',
  '..cccwwccc..',
  '.ccccccccccs',
  '.scccccccc.s',
  '.s.bbbbbb..m',
  '.s.cccccc..m',
  '...cc..cc..m',
  '...cc..cc...',
  '..kkk..kkk..',
];
export const HERO_SCALE = 3;
export const HERO_HEIGHT = HERO.length * HERO_SCALE;

function rect(g: Draw, color: string, x: number, y: number, w: number, h: number) {
  g.fillStyle = color;
  g.fillRect(Math.round(x), Math.round(y), w, h);
}

/** An adventurer standing on y, dressed in the colour of their rank. */
export function drawHero(g: Draw, centerX: number, y: number, rankCode: string, look = 0) {
  const colors: Record<string, string> = {
    h: HAIR[look % HAIR.length],
    s: '#ffd2a1',
    k: '#2a1c1c',
    c: OUTFITS[rankCode] ?? OUTFITS.F,
    w: '#ffffff',
    b: '#5a3a22',
    m: '#dfe8f0',
  };
  const left = centerX - (HERO[0].length * HERO_SCALE) / 2;
  HERO.forEach((row, j) =>
    [...row].forEach((key, i) => {
      if (colors[key]) {
        rect(g, colors[key], left + i * HERO_SCALE, y - HERO_HEIGHT + j * HERO_SCALE, HERO_SCALE, HERO_SCALE);
      }
    }),
  );
}

/** A 66 x 70 castle standing on y. */
export function drawCastle(g: Draw, x: number, y: number) {
  const part = (color: string, a: number, b: number, w: number, h: number) =>
    rect(g, color, x + a, y - 56 + b, w, h);
  part('#e8e4d8', 0, 20, 64, 36);
  for (let i = 0; i < 8; i++) part('#e8e4d8', i * 8, 16, 5, 4);
  part('#e8e4d8', 4, 2, 12, 18);
  part('#e8e4d8', 48, 2, 12, 18);
  part('#e8e4d8', 25, -6, 14, 26);
  for (let i = 0; i < 7; i++) {
    part('#d8392b', 3 + i, 1 - i, 14 - 2 * i, 1);
    part('#d8392b', 47 + i, 1 - i, 14 - 2 * i, 1);
    part('#d8392b', 24 + i, -7 - i, 16 - 2 * i, 1);
  }
  part('#5a3a22', 26, 38, 12, 18);
  part('#b9b3a3', 50, 20, 14, 36);
  part('#2a1c1c', 9, 8, 2, 4);
  part('#2a1c1c', 53, 8, 2, 4);
  part('#2a1c1c', 31, 2, 2, 4);
}

/** A stone block from top down to the ground. */
export function drawBlock(g: Draw, centerX: number, top: number, ground: number, width: number) {
  const left = centerX - width / 2;
  rect(g, '#8c93a8', left, top, width, ground - top);
  rect(g, '#c3c8d6', left, top, width, 3);
  for (let y = top + 12, row = 0; y < ground; y += 12, row++) {
    rect(g, '#6b7288', left, y, width, 1);
    rect(g, '#6b7288', left + 14 + (row % 2) * 18, y - 9, 1, 9);
  }
}

/** Sky, hills, grass and soil. */
export function drawLand(g: Draw, width: number, height: number, ground: number) {
  rect(g, '#6cb8f0', 0, 0, width, height);
  for (const [x, y, length] of [[0.62, 0.08, 40], [0.8, 0.24, 30], [0.28, 0.3, 22]]) {
    rect(g, '#ffffff', x * width, y * ground, length, 5);
    rect(g, '#ffffff', x * width + 6, y * ground - 4, length - 14, 4);
  }
  for (let x = 0; x < width; x++) {
    rect(g, '#4f9ad0', x, ground - 26 - 12 * Math.sin(x / 38) - 7 * Math.sin(x / 17), 1, height);
    rect(g, '#3f9a4a', x, ground - 9 - 6 * Math.sin(x / 23 + 2), 1, height);
  }
  rect(g, '#64c14d', 0, ground, width, 5);
  rect(g, '#9a5f33', 0, ground + 5, width, height);
  for (let y = ground + 5, row = 0; y < height; y += 8, row++) {
    for (let x = (row % 2) * 8; x < width; x += 16) rect(g, '#7c4826', x, y + 3, 6, 2);
  }
}
