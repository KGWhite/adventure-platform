import { useEffect, useRef, useState } from 'react';
import { useGameEvents } from '../../hooks/useGameEvents.js';
import type { GameEvent, ScreenSnapshotData } from '../../types/battle.js';
import type { DrawnSurprise, MazeEvent, MazeWalk, MazeWalkData } from '../../types/maze.js';
import {
  BLESSING_TEXT,
  CHOICES,
  SURPRISES,
  surpriseGoldText,
  surpriseOutcome,
  surprisePrompt,
  tryAgainText,
} from '../../utils/mazeEvents.js';
import { rankLabel } from '../../utils/rankLabel.js';
import { drawChest, drawElement, drawEnemy, drawHand, drawHero } from '../pixel/art.js';
import { drawMaze, mazeSize } from '../pixel/mazeArt.js';
import { PixelBar } from '../pixel/PixelBar.js';
import { PixelScene } from '../pixel/PixelScene.js';
import { PixelScreen } from '../pixel/PixelScreen.js';
import { BossDisplayView } from './BossDisplayView.js';
import './MazeDisplayView.css';

const STATION = 'maze-01';
const STEP_MS = 130;

/** How many cells of the last move the adventurer has walked on this screen. */
function useSteps(walk: MazeWalk | null): number {
  const [steps, setSteps] = useState(0);
  const path = walk?.path;

  useEffect(() => {
    if (!path) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      setSteps(path.length);
      return;
    }
    let step = 0;
    setSteps(0);
    const timer = setInterval(() => {
      step += 1;
      setSteps(step);
      if (step >= path.length) clearInterval(timer);
    }, STEP_MS);
    return () => clearInterval(timer);
  }, [path]);

  return Math.min(steps, path?.length ?? 0);
}

// /display/maze-01: the map an adventurer walks with the staff phone. Battles
// and chests take over the screen, then it returns to the map.
export function MazeDisplayView() {
  const [walk, setWalk] = useState<MazeWalk | null>(null);
  const [showMap, setShowMap] = useState(true);

  const { connected } = useGameEvents(STATION, (event: GameEvent) => {
    switch (event.type) {
      case 'screen.snapshot': {
        const { battle, maze } = event.data as ScreenSnapshotData;
        setWalk(maze);
        setShowMap(!battle);
        break;
      }
      case 'maze.walked':
        setWalk((event.data as MazeWalkData).walk);
        setShowMap(true);
        break;
      case 'maze.updated':
        setWalk((event.data as MazeWalkData).walk);
        break;
      case 'battle.started':
      case 'chest.opened':
        setShowMap(false);
        break;
      // Staff gave up an unfinished battle
      case 'station.cleared':
        setShowMap(true);
        break;
    }
  });

  return (
    <>
      <div hidden={showMap}>
        <BossDisplayView nodeId={STATION} onIdle={() => setShowMap(true)} />
      </div>
      {showMap && (walk ? <MazeMapScreen walk={walk} connected={connected} /> : <MazeIdleScreen connected={connected} />)}
    </>
  );
}

function MazeMapScreen({ walk, connected }: { walk: MazeWalk; connected: boolean }) {
  const { player, maze, map, path, places, here, gold, paid, completed, blessed } = walk;
  const steps = useSteps(walk);
  const arrived = steps === path.length;

  // Where this move began, so that new cells light up one by one
  const latest = useRef(walk);
  const before = useRef(walk);
  if (latest.current !== walk) {
    before.current = latest.current.runId === walk.runId ? latest.current : walk;
    latest.current = walk;
  }
  const trail = new Set(arrived ? walk.trail : [...before.current.trail, ...path.slice(0, steps)]);
  const position = arrived ? walk.position : (path[steps - 1] ?? before.current.position);

  const count = (...events: MazeEvent[]) => {
    const all = places.filter(({ event }) => events.includes(event));
    return `${all.filter(({ done }) => done).length} / ${all.length}`;
  };
  const has = (...events: MazeEvent[]) => places.some(({ event }) => events.includes(event));
  const kingWaits = places.some(({ event, done }) => event === 'KING' && !done);

  // The result stays until the adventurer walks on
  const surprise = arrived && !completed ? here?.surprise : null;
  const isSurprised = surprise && !surprise.result;

  const hint = !arrived
    ? ''
    : completed
      ? `${player.name}走完了${maze.name}！`
      : here?.status === 'locked'
        ? `還有地方沒完成，還不能挑戰${here.place.boss?.name}。`
        : here?.status === 'ready' && here.place.event === 'CHEST'
          ? here.place.story || '找到一個寶箱！'
          : here?.status === 'ready' && here.place.boss
            ? `${here.place.story}${here.place.boss.name}擋住了去路！`
            : (here?.place.event === 'STORY' || isSurprised) && here?.place.story
              ? here.place.story
              : walk.trail.length === 1 && maze.story
                ? maze.story
                : '要往哪邊走？';

  return (
    <PixelScreen title={maze.name} hint={<span aria-live="polite">{hint}</span>} connected={connected} dark>
      <div className="maze-board">
        <PixelScene
          {...mazeSize(map)}
          className="maze-map"
          draw={(g) =>
            drawMaze(g, map, {
              places,
              walker: { rank: player.rank.replace(/^Rank /, ''), position, trail },
            })
          }
        />
        <div className="maze-side">
          <section className="pixel-window">
            <p className="px-12">{player.name}</p>
            <p className="px-gold">
              {rankLabel(player.rank)} Lv{player.level}
            </p>
            <p>
              HP {player.hp} / {player.maxHp}
            </p>
            <PixelBar value={player.hp} max={player.maxHp} tone="life" />
            {has('CHEST') && <p>寶箱 {count('CHEST')}</p>}
            {has('SURPRISE') && <p>奇遇 {count('SURPRISE')}</p>}
            {has('ENEMY', 'KING') && <p>敵人 {count('ENEMY', 'KING')}</p>}
            {blessed && <p className="px-gold">勇者祝福</p>}
          </section>
          <section className="pixel-window">
            <p className="px-gold">本次收穫</p>
            <p>{gold} 金幣</p>
            {!paid ? (
              <p className="px-soft">今天的獎勵領過了</p>
            ) : (
              kingWaits && <p className="px-soft">王的房間有大寶箱！</p>
            )}
          </section>
        </div>
      </div>
      {surprise && (isSurprised || path.length === 0) && <SurpriseMoment drawn={surprise} />}
      {completed && arrived && (
        <div className="pixel-window px-moment maze-done">
          <p className="px-24">通關！</p>
          <p>{player.name}</p>
          <p className="px-12 px-gold">{paid ? `本次收穫 ${gold} 金幣` : '今天的獎勵領過了'}</p>
        </div>
      )}
    </PixelScreen>
  );
}

/** The surprise in front of the adventurer, and what it gave once it is over. */
function SurpriseMoment({ drawn }: { drawn: DrawnSurprise }) {
  const { surprise, tries, result } = drawn;
  if (result) {
    const { answer } = result;
    return (
      <div className="pixel-window px-moment maze-done">
        {answer !== null && (
          <>
            <PixelScene
              width={96}
              height={40}
              className="maze-answer"
              draw={(g) => {
                if (surprise === 'RIDDLE') {
                  drawElement(g, answer, 48, 38);
                  return;
                }
                drawEnemy(g, 'slime', 24, 38);
                drawHand(g, answer, 72, 38);
              }}
            />
            <p className="px-12">{surpriseOutcome(drawn)}</p>
          </>
        )}
        <p className="px-18 px-gold">{surpriseGoldText(result)}</p>
        {result.blessed && <p>{BLESSING_TEXT}</p>}
      </div>
    );
  }
  const tryAgain = tryAgainText(drawn);
  return (
    <div className="pixel-window px-moment maze-done">
      <p className="px-gold">{SURPRISES[surprise]}</p>
      <p className="px-18">{surprisePrompt(drawn)}</p>
      {tryAgain && <p className="px-12 px-gold">{tryAgain}</p>}
      {surprise !== 'ACTION' && (
        <>
          <PixelScene
            width={174}
            height={38}
            className="maze-choices"
            draw={(g) =>
              [29, 87, 145].forEach((x, choice) => {
                if (surprise === 'BOXES') drawChest(g, x, 38, false, 3);
                else if (surprise === 'RPS') drawHand(g, choice, x, 38);
                else if (!tries.includes(choice)) drawElement(g, choice, x, 38);
              })
            }
          />
          <div className="maze-choice-names">
            {CHOICES[surprise].map(({ label }) => (
              <span key={label}>{label}</span>
            ))}
          </div>
        </>
      )}
    </div>
  );
}

function MazeIdleScreen({ connected }: { connected: boolean }) {
  return (
    <PixelScreen
      title="迷宮"
      hint="想探險嗎？請向工作人員出示你的冒險者卡。"
      connected={connected}
      dark
      draw={(g, { width, ground }) => {
        const middle = Math.round(width / 2);
        drawHero(g, middle - 80, ground, 'F', 0, 5);
        drawEnemy(g, 'slime', middle, ground, 5);
        drawEnemy(g, 'dungeon-king', middle + 80, ground, 5);
      }}
    />
  );
}
