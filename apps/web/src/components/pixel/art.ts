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
const KNIGHT = [
  '......rr......',
  '.....rrr......',
  '....rkkkkk....',
  '...kkkkkkkk...',
  '...kkkkkkkk...',
  '...kyykkyyk...',
  '...kkkkkkkk...',
  '....kkkkkk....',
  '..gggkkkkggg..',
  '.ggkkkkkkkkgg.',
  'mgkkkkkkkkkkg.',
  'mgkkkggggkkkg.',
  'm.gkkkkkkkkg..',
  'mggkkkkkkkkg..',
  'm..kkk..kkk...',
  'm..kkk..kkk...',
  '...ggg..ggg...',
  '..gggg..gggg..',
];
const DUMMY = [
  '....wwwwww....',
  '...wwwwwwww...',
  '...wkwwwwkw...',
  '...wwwwwwww...',
  '...wwkkkkww...',
  '....wwwwww....',
  '......dd......',
  'dddddddddddddd',
  'dddrrrrrrrrddd',
  '...rwwwwwwr...',
  '...rwwrrwwr...',
  '...rwwrrwwr...',
  '...rwwwwwwr...',
  '...rrrrrrrr...',
  '......dd......',
  '......dd......',
  '......dd......',
  '...dddddddd...',
];
const CHEST_CLOSED = [
  '..kkkkkkkkkk..',
  '.kddddddddddk.',
  'kddwddddddwddk',
  'kddwddddddwddk',
  'kddwddddddwddk',
  'kkkkkkyykkkkkk',
  'kddwddyyddwddk',
  'kddwddddddwddk',
  'kddwddddddwddk',
  'kddwddddddwddk',
  'kkkkkkkkkkkkkk',
];
const CHEST_OPEN = [
  '..kkkkkkkkkk..',
  '.kddddddddddk.',
  'kddwddddddwddk',
  'kkkkkkkkkkkkkk',
  'kyyyyyyyyyyyyk',
  'kywyyyywyyyywk',
  'kkkkkkyykkkkkk',
  'kddwddyyddwddk',
  'kddwddddddwddk',
  'kddwddddddwddk',
  'kddwddddddwddk',
  'kkkkkkkkkkkkkk',
];
const SLIME = [
  '....gggg....',
  '..gggggggg..',
  '.ggwgggggg..',
  '.gwggggggggg',
  'gggkggggkggg',
  'gggkggggkggg',
  'gggggggggggg',
  'dggggggggggd',
  '.dddddddddd.',
];
const SIGN = [
  '..dddddddd..',
  '.dwwwwwwwwd.',
  '.dwkkkkkkwd.',
  '.dwwwwwwwwd.',
  '.dwkkkkwwwd.',
  '..dddddddd..',
  '.....dd.....',
  '.....dd.....',
  '.....dd.....',
];
const QUESTION = [
  'wwwwwwwwwwww',
  'wbbbbbbbbbbw',
  'wbbbyyyybbbw',
  'wbbyybbyybbw',
  'wbbbbbbyybbw',
  'wbbbbbyybbbw',
  'wbbbbyybbbbw',
  'wbbbbbbbbbbw',
  'wbbbbyybbbbw',
  'wbbbbyybbbbw',
  'wbbbbbbbbbbw',
  'wwwwwwwwwwww',
];
// Scissors, rock, paper
const HANDS = [
  [
    '..ww....ww..',
    '..ss....ss..',
    '..sss..sss..',
    '...ss..ss...',
    '...ssssss...',
    '..ssssssss..',
    '..sskkksss..',
    '..ssssssss..',
    '...sskkss...',
    '...ssssss...',
    '...bbbbbb...',
    '...bbbbbb...',
  ],
  [
    '............',
    '............',
    '..ss.ss.ss..',
    '.sskssksssk.',
    '.sskssksssk.',
    '.sskssksssk.',
    '.ssssssssss.',
    '.sskkkkksss.',
    '.ssssssssss.',
    '..ssssssss..',
    '...bbbbbb...',
    '...bbbbbb...',
  ],
  [
    '....ss.ss...',
    '.ss.ss.ss.s.',
    '.ss.ss.ss.s.',
    '.ss.ss.ss.s.',
    '.ss.ss.ss.s.',
    '.ssssssssss.',
    '.ssssssssss.',
    '.ssssssssss.',
    '..ssssssss..',
    '...ssssss...',
    '...bbbbbb...',
    '...bbbbbb...',
  ],
];
// Fire, water, wind
const ELEMENTS = [
  [
    '.....r......',
    '.....rr.....',
    '....rrr..r..',
    '..r.rrrr.r..',
    '..rrrorrrr..',
    '.rrrooorrrr.',
    '.rroooooorr.',
    '.rrooyyoorr.',
    '.rrooyyyoor.',
    '.rroyyyyoor.',
    '..rroyyoor..',
    '...rrrrrr...',
  ],
  [
    '.....u......',
    '.....uu.....',
    '....uuu.....',
    '....uuuu....',
    '...uuuuuu...',
    '..uuuuuuuu..',
    '..uwuuuuuu..',
    '.uuwuuuuuuu.',
    '.uuwwuuuuuu.',
    '.uuuwwuuuuu.',
    '..uuuuuuuu..',
    '....uuuu....',
  ],
  [
    '.wwwwwwwwww.',
    'wvvvvvvvvvvw',
    '.wwwwwwwwww.',
    '..vvvvvvvv..',
    '..wwwwwwww..',
    '....vvvvvv..',
    '...wwwwww...',
    '...vvvvv....',
    '....wwww....',
    '.....vvv....',
    '.....ww.....',
    '......v.....',
  ],
];
export const HERO_SCALE = 3;
export const HERO_HEIGHT = HERO.length * HERO_SCALE;

export function rect(g: Draw, color: string, x: number, y: number, w: number, h: number) {
  g.fillStyle = color;
  g.fillRect(Math.round(x), Math.round(y), w, h);
}

/** Draws rows of colour keys so that the figure stands on y. */
function drawFigure(
  g: Draw,
  rows: string[],
  colors: Record<string, string>,
  centerX: number,
  y: number,
  scale: number,
) {
  const left = centerX - (rows[0].length * scale) / 2;
  const top = y - rows.length * scale;
  rows.forEach((row, j) =>
    [...row].forEach((key, i) => {
      if (colors[key]) rect(g, colors[key], left + i * scale, top + j * scale, scale, scale);
    }),
  );
}

/** An adventurer standing on y, dressed in the colour of their rank. */
export function drawHero(
  g: Draw,
  centerX: number,
  y: number,
  rankCode: string,
  look = 0,
  scale = HERO_SCALE,
) {
  const colors = {
    h: HAIR[look % HAIR.length],
    s: '#ffd2a1',
    k: '#2a1c1c',
    c: OUTFITS[rankCode] ?? OUTFITS.F,
    w: '#ffffff',
    b: '#5a3a22',
    m: '#dfe8f0',
  };
  drawFigure(g, HERO, colors, centerX, y, scale);
}

/** The Black Knight standing on y. */
export function drawKnight(g: Draw, centerX: number, y: number, scale = HERO_SCALE) {
  const colors = { k: '#26263a', g: '#5b5b78', r: '#d8392b', y: '#ffd23e', m: '#dfe8f0' };
  drawFigure(g, KNIGHT, colors, centerX, y, scale);
}

/** An enemy by its id: the slime, the king with his crown, or a knight. */
export function drawEnemy(
  g: Draw,
  bossId: string | null,
  centerX: number,
  y: number,
  scale = HERO_SCALE,
) {
  if (bossId === 'slime') {
    const colors = { g: '#64c14d', w: '#dff7c8', k: '#10173d', d: '#3f9a4a' };
    drawFigure(g, SLIME, colors, centerX, y, scale);
    return;
  }
  drawKnight(g, centerX, y, scale);
  if (bossId === 'dungeon-king') drawCrown(g, centerX, y - 17 * scale, scale);
}

/** A block with a question mark standing on y; grey once it is used up. */
export function drawQuestion(g: Draw, centerX: number, y: number, used: boolean, scale = HERO_SCALE) {
  const colors = used
    ? { w: '#6b7288', b: '#8c93a8', y: '#a5abbb' }
    : { w: '#ffffff', b: '#1d2b73', y: '#ffd23e' };
  drawFigure(g, QUESTION, colors, centerX, y, scale);
}

/** A hand by its number in CHOICES.RPS, standing on y. */
export function drawHand(g: Draw, hand: number, centerX: number, y: number, scale = HERO_SCALE) {
  const colors = { s: '#ffd2a1', w: '#ffe6c9', k: '#c98f5c', b: '#d8392b' };
  drawFigure(g, HANDS[hand], colors, centerX, y, scale);
}

/** An element by its number in CHOICES.RIDDLE, standing on y. */
export function drawElement(g: Draw, element: number, centerX: number, y: number, scale = HERO_SCALE) {
  const colors = { r: '#d8392b', o: '#ff8a2e', y: '#ffd23e', u: '#3fa0e8', w: '#dff3ff', v: '#8fd6c0' };
  drawFigure(g, ELEMENTS[element], colors, centerX, y, scale);
}

/** A crown standing on y. */
export function drawCrown(g: Draw, centerX: number, y: number, scale = HERO_SCALE) {
  const part = (x: number, top: number, w: number, h: number) =>
    rect(g, '#ffd23e', centerX + x * scale, y - top * scale, w * scale, h * scale);
  part(-4, 3, 8, 3);
  for (const x of [-4, -1, 2]) part(x, 5, 2, 2);
}

/** A wooden sign standing on y. */
export function drawSign(g: Draw, centerX: number, y: number, scale = HERO_SCALE) {
  const colors = { d: '#5a3a22', w: '#e7c68a', k: '#8a5a2e' };
  drawFigure(g, SIGN, colors, centerX, y, scale);
}

/** The guild examiner standing on y, in silver armour and the colour of the rank. */
export function drawExaminer(g: Draw, centerX: number, y: number, rankCode: string, scale = HERO_SCALE) {
  const outfit = OUTFITS[rankCode] ?? OUTFITS.F;
  const colors = { k: '#c3c8d6', g: outfit, r: outfit, y: '#2a1c1c', m: '#ffd23e' };
  drawFigure(g, KNIGHT, colors, centerX, y, scale);
}

/** The training dummy standing on y. */
export function drawDummy(g: Draw, centerX: number, y: number, scale = HERO_SCALE) {
  const colors = { w: '#e7c68a', k: '#5a3a22', d: '#8a5a2e', r: '#d8392b' };
  drawFigure(g, DUMMY, colors, centerX, y, scale);
}

/** A treasure chest standing on y. */
export function drawChest(g: Draw, centerX: number, y: number, open: boolean, scale = HERO_SCALE) {
  const colors = { k: '#4a2c14', d: '#a5642c', w: '#dfe8f0', y: '#ffd23e' };
  drawFigure(g, open ? CHEST_OPEN : CHEST_CLOSED, colors, centerX, y, scale);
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

const DAY = { sky: '#6cb8f0', cloud: '#ffffff', far: '#4f9ad0', near: '#3f9a4a', grass: '#64c14d' };
const SUNSET = { sky: '#f2a65a', cloud: '#ffd9a0', far: '#b5606a', near: '#6d4a5e', grass: '#8a9a3c' };

/** Sky, hills, grass and soil. */
export function drawLand(g: Draw, width: number, height: number, ground: number, sunset = false) {
  const colors = sunset ? SUNSET : DAY;
  rect(g, colors.sky, 0, 0, width, height);
  for (const [x, y, length] of [[0.62, 0.08, 40], [0.8, 0.24, 30], [0.28, 0.3, 22]]) {
    rect(g, colors.cloud, x * width, y * ground, length, 5);
    rect(g, colors.cloud, x * width + 6, y * ground - 4, length - 14, 4);
  }
  for (let x = 0; x < width; x++) {
    rect(g, colors.far, x, ground - 26 - 12 * Math.sin(x / 38) - 7 * Math.sin(x / 17), 1, height);
    rect(g, colors.near, x, ground - 9 - 6 * Math.sin(x / 23 + 2), 1, height);
  }
  rect(g, colors.grass, 0, ground, width, 5);
  rect(g, '#9a5f33', 0, ground + 5, width, height);
  for (let y = ground + 5, row = 0; y < height; y += 8, row++) {
    for (let x = (row % 2) * 8; x < width; x += 16) rect(g, '#7c4826', x, y + 3, 6, 2);
  }
}
