import type { CSSProperties } from 'react';
import { useLeaderboard } from '../../hooks/useLeaderboard.js';
import { useViewport } from '../../hooks/useViewport.js';
import type { LeaderboardEntry } from '../../types/leaderboard.js';
import { HERO_HEIGHT, drawBlock, drawHero, drawLand } from '../pixel/art.js';
import { PixelScene } from '../pixel/PixelScene.js';
import { textEms } from '../pixel/textSize.js';
import './LeaderboardDisplayView.css';

const PODIUM_SIZE = 3;
// First in the middle, second on the left, third on the right
const PODIUM_X = [0, -82, 82];
const BLOCK_WIDTH = 56;
const BLOCK_HEIGHT: Record<number, number> = { 1: 86, 2: 60, 3: 44 };
const LIST_SPACE = 238;

/** Art pixels available on this screen, and where things stand in them. */
function layout(viewport: { width: number; height: number }, hasList: boolean) {
  const portrait = viewport.height > viewport.width;
  const px = portrait
    ? Math.min(viewport.width / 270, viewport.height / 460)
    : Math.min(viewport.width / 480, viewport.height / 270);
  const width = Math.ceil(viewport.width / px);
  const height = Math.ceil(viewport.height / px);
  const ground = portrait ? height - 250 : height - 34;
  const center = Math.round(portrait || !hasList ? width / 2 : (width - LIST_SPACE) / 2 + 3);
  return { px, width, height, ground, center, listTop: portrait ? ground + 12 : 16 };
}

const detail = (entry: LeaderboardEntry) => `${entry.rank.code} 階 Lv${entry.level}`;

function nameSize(name: string, sizes: [size: number, ems: number][]) {
  const ems = textEms(name);
  return sizes.find(([, limit]) => ems <= limit)?.[0] ?? 6;
}

// /display/leaderboard-01: top adventurers by accumulated merit
export function LeaderboardDisplayView() {
  const { entries, connected } = useLeaderboard();
  const viewport = useViewport();
  const podium = entries?.slice(0, PODIUM_SIZE) ?? [];
  const others = entries?.slice(PODIUM_SIZE) ?? [];
  const topMerit = podium[0]?.merit ?? 1;

  const { px, width, height, ground, center, listTop } = layout(viewport, others.length > 0);
  const heroes = podium.map((entry, index) => ({
    entry,
    x: center + PODIUM_X[index],
    // Equal merit stands equally high
    block: ground - BLOCK_HEIGHT[entry.place],
  }));

  return (
    <div className="ranking-root" style={{ '--px': `${px}px`, '--list-top': listTop } as CSSProperties}>
      <div className="ranking-scene" style={{ '--w': width } as CSSProperties}>
        <PixelScene
          width={width}
          height={height}
          draw={(g) => {
            drawLand(g, width, height, ground);
            heroes.forEach(({ entry, x, block }, index) => {
              drawBlock(g, x, block, ground, BLOCK_WIDTH);
              drawHero(g, x, block, entry.rank.code, index);
            });
          }}
        />
      </div>

      <h1 className="ranking-title">冒險者排行榜</h1>

      {entries?.length === 0 && (
        <div className="ranking-empty pixel-window">
          <p>還沒有冒險者上榜</p>
          <p>完成公會委託或討伐 Boss，成為第一位！</p>
        </div>
      )}

      {heroes.length > 0 && (
        <ol className="ranking-podium">
          {heroes.map(({ entry, x, block }, index) => (
            <li
              key={index}
              style={{ '--x': x, '--block': block, '--top': block - HERO_HEIGHT - 5 } as CSSProperties}
            >
              <span className="ranking-hero-place" aria-label={`第 ${entry.place} 名`}>
                {entry.place}
              </span>
              <div className="ranking-hero pixel-window">
                <div className={`ranking-name size-${nameSize(entry.name, [[12, 5.5], [9, 7.5]])}`}>
                  {entry.name}
                </div>
                <div className="ranking-detail">
                  <span>{detail(entry)}</span>
                  <span>{entry.merit} 功績</span>
                </div>
              </div>
            </li>
          ))}
        </ol>
      )}

      {others.length > 0 && (
        <ol className="ranking-list pixel-window">
          {others.map((entry, index) => (
            <li key={index} className="ranking-row">
              <span className="ranking-row-place" aria-label={`第 ${entry.place} 名`}>
                {entry.place}
              </span>
              <div>
                <div className={`ranking-name size-${nameSize(entry.name, [[9, 13.5]])}`}>{entry.name}</div>
                <div className="ranking-bar">
                  <div style={{ width: `${(entry.merit / topMerit) * 100}%` }} />
                </div>
              </div>
              <div className="ranking-row-merit" aria-label={`${entry.merit} 功績，${detail(entry)}`}>
                {entry.merit}
                <div className="ranking-detail">{detail(entry)}</div>
              </div>
            </li>
          ))}
        </ol>
      )}

      <p className={`ranking-hint ${connected ? '' : 'offline'}`} role="status">
        {connected ? '完成公會委託、討伐 Boss 都能累積功績。' : '連線中斷，正在重新連線。'}
      </p>
    </div>
  );
}
