import { useCallback, useEffect, useState } from 'react';
import type {
  AnsweredSurprise,
  Direction,
  Maze,
  MazeWalk,
  OpenedMazeChest,
  SurpriseAnswer,
} from '../../types/maze.js';
import { BLESSING_TEXT, MAZE_EVENTS } from '../../utils/mazeEvents.js';
import { mazeRequest } from '../../utils/mazeRequest.js';
import { rankLabel } from '../../utils/rankLabel.js';
import { BossActorView } from '../actor/BossActorView.js';
import { StaffCardScanner } from './StaffCardScanner.js';
import { SurprisePanel } from './SurprisePanel.js';

const PAD: { direction: Direction; icon: string; label: string }[] = [
  { direction: 'UP', icon: '▲', label: '往上走' },
  { direction: 'LEFT', icon: '◀', label: '往左走' },
  { direction: 'RIGHT', icon: '▶', label: '往右走' },
  { direction: 'DOWN', icon: '▼', label: '往下走' },
];

// Continues with the same adventurer after a reload; gone when the tab closes
const WALKER_KEY = 'staff-maze-walker';

interface Walker {
  mazeId: string;
  credentialValue: string;
}

const readWalker = (): Walker | null => JSON.parse(sessionStorage.getItem(WALKER_KEY) ?? 'null');

function canWalk({ map, position }: MazeWalk, direction: Direction) {
  const columns = map.rows[0].length;
  const step = { UP: -columns, DOWN: columns, LEFT: -1, RIGHT: 1 }[direction];
  return map.rows.join('')[position + step] !== '#';
}

// The maze station of /staff: walks one adventurer over the map on the big screen
export function MazeStationControl({ nodeId, active }: { nodeId: string; active: boolean }) {
  const [mazes, setMazes] = useState<Maze[] | null>(null);
  const [mazeId, setMazeId] = useState<string | null>(null);
  const [walker, setWalker] = useState<Walker | null>(null);
  const [walk, setWalk] = useState<MazeWalk | null>(null);
  const [chest, setChest] = useState<OpenedMazeChest | null>(null);
  const [isAnswered, setIsAnswered] = useState(false);
  const [isFighting, setIsFighting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);

  const run = async (action: () => Promise<void>) => {
    setIsLoading(true);
    setError(null);
    try {
      await action();
    } catch (err: any) {
      setError(err.message);
    } finally {
      setIsLoading(false);
    }
  };

  const load = useCallback(
    () =>
      run(async () => {
        const [all, shown] = await Promise.all([
          mazeRequest<Maze[]>(''),
          mazeRequest<{ walk: MazeWalk | null }>('/walk'),
        ]);
        setMazes(all.filter(({ mode }) => mode === 'SCREEN'));
        setWalker(readWalker());
        setWalk(shown.walk);
      }),
    [],
  );

  useEffect(() => {
    load();
  }, [load]);

  // Also brings the map back to the big screen after a battle
  const enter = (next: Walker, startOver = false) =>
    run(async () => {
      const { mazeId: id, credentialValue } = next;
      const entered = await mazeRequest<MazeWalk>(`/${id}/enter`, { credentialValue, startOver });
      sessionStorage.setItem(WALKER_KEY, JSON.stringify(next));
      setWalker(next);
      setChest(null);
      setIsAnswered(false);
      setWalk(entered);
    });

  const move = (direction: Direction) =>
    run(async () => {
      setWalk(await mazeRequest<MazeWalk>('/walk/move', { from: walk!.position, direction }));
      setChest(null);
      setIsAnswered(false);
    });

  const refresh = async () =>
    setWalk((await mazeRequest<{ walk: MazeWalk | null }>('/walk')).walk);

  const openChest = () =>
    run(async () => {
      setChest(await mazeRequest<OpenedMazeChest>(`/visits/${walk!.here!.visitId}/open-chest`, {}));
      await refresh();
    });

  const answerSurprise = (answer: SurpriseAnswer) =>
    run(async () => {
      const { surprise } = await mazeRequest<AnsweredSurprise>(
        `/visits/${walk!.here!.visitId}/surprise`,
        answer,
      );
      setIsAnswered(surprise.result !== null);
      await refresh();
    });

  const changeTask = () =>
    run(async () => {
      await mazeRequest(`/visits/${walk!.here!.visitId}/another-task`, {});
      await refresh();
    });

  const leave = () =>
    run(async () => {
      await mazeRequest('/walk/leave', {});
      sessionStorage.removeItem(WALKER_KEY);
      setWalker(null);
      setWalk(null);
      setMazeId(null);
      setChest(null);
    });

  const maze = mazes?.find(({ id }) => id === mazeId) ?? (mazes?.length === 1 ? mazes[0] : undefined);

  if (!mazes) {
    return (
      <div className="staff-status">
        {error && (
          <section className="staff-panel">
            <div className="staff-alert">{error}</div>
            <button type="button" className="staff-btn staff-btn-wide" onClick={load}>
              重試
            </button>
          </section>
        )}
      </div>
    );
  }

  if (!walk || !walker) {
    return (
      <div className="staff-status">
        {walk && (
          <section className="staff-panel">
            <p>{walk.player.name}還在「{walk.maze.name}」裡。選同一個迷宮再刷一次卡，就能繼續。</p>
          </section>
        )}
        {mazes.length === 0 && (
          <p className="staff-status-meta">
            目前沒有用大螢幕走的迷宮，請管理員到後台建立或開放。現場布置的迷宮在上方的「據點」。
          </p>
        )}
        {mazes.length > 1 && (
          <section className="staff-panel">
            <h2 className="staff-panel-title">選擇迷宮</h2>
            <div className="staff-prize-list">
              {mazes.map(({ id, name, story }) => (
                <button
                  key={id}
                  type="button"
                  className={`staff-prize ${id === maze?.id ? 'selected' : ''}`}
                  aria-pressed={id === maze?.id}
                  onClick={() => setMazeId(id)}
                >
                  <span className="staff-prize-icon">🗺️</span>
                  <span className="staff-prize-main">
                    <span className="staff-prize-name">{name}</span>
                    <span className="staff-status-meta">{story}</span>
                  </span>
                </button>
              ))}
            </div>
          </section>
        )}
        {maze ? (
          <StaffCardScanner
            title={`刷卡進入${maze.name}`}
            active={active}
            isLoading={isLoading}
            error={error}
            onScan={(credentialValue) => enter({ mazeId: maze.id, credentialValue })}
            onProblem={setError}
          />
        ) : (
          error && <div className="staff-alert">{error}</div>
        )}
      </div>
    );
  }

  const { player, here, completed, paid, gold, blessed } = walk;
  const place = here?.place;
  const boss = place?.boss;

  return (
    <div className="staff-status staff-maze-arrival">
      <section className="staff-panel">
        <div className="staff-prize-player">
          <div>
            <div className="staff-status-name">{player.name}</div>
            <div className="staff-status-meta">
              {rankLabel(player.rank)}・Lv{player.level}・HP {player.hp} / {player.maxHp}
            </div>
          </div>
          {!isFighting && (
            <button type="button" className="staff-link" onClick={leave} disabled={isLoading}>
              離開迷宮
            </button>
          )}
        </div>
        {!paid && <p className="staff-status-meta">今天的獎勵領過了，這次是再玩一次。</p>}
        {blessed && !isAnswered && <p className="staff-status-meta">✨ {BLESSING_TEXT}</p>}
        {error && <div className="staff-alert">{error}</div>}
      </section>

      {completed && (
        <section className="staff-panel">
          {chest && chest.gold > 0 && <p>🎁 得到 {chest.gold} 金幣！</p>}
          <div className="staff-status-new">🎉 通關！{paid ? `這次收穫 ${gold} 金幣。` : ''}</div>
          <button
            type="button"
            className="staff-link staff-maze-again"
            onClick={() => enter(walker, true)}
            disabled={isLoading}
          >
            從頭再走一次
          </button>
        </section>
      )}

      {here && place && !completed && (here.status !== 'done' || chest || isAnswered || place.event === 'STORY') && (
        <section className="staff-panel">
          <h2 className="staff-panel-title">
            {MAZE_EVENTS[place.event].icon} {place.name}
          </h2>
          {place.story && <p className="staff-maze-story">{place.story}</p>}
          {here.status === 'locked' && <p>🔒 還有地方沒完成，還不能挑戰{boss?.name}。</p>}
          {here.status === 'ready' && place.event === 'CHEST' && (
            <button type="button" className="staff-btn staff-btn-wide" onClick={openChest} disabled={isLoading}>
              {isLoading ? '打開中⋯' : '🎁 打開寶箱'}
            </button>
          )}
          {here.surprise && (here.status === 'ready' || isAnswered) && (
            <SurprisePanel
              drawn={here.surprise}
              active={active}
              isLoading={isLoading}
              onAnswer={answerSurprise}
              onChangeTask={changeTask}
              onProblem={setError}
            />
          )}
          {here.status === 'ready' && boss && <p>⚔️ {boss.name}擋住了去路！</p>}
          {chest && (
            <div className="staff-status-new">
              {chest.gold > 0 ? `🎁 得到 ${chest.gold} 金幣！` : '🎁 寶箱打開了！這次沒有金幣。'}
            </div>
          )}
        </section>
      )}

      {here?.status === 'ready' && place && boss && (
        <BossActorView
          key={here.visitId}
          nodeId={nodeId}
          embedded
          active={active}
          mazeFight={{
            placeId: place.id,
            credentialValue: walker.credentialValue,
            enemyName: boss.name,
            onDone: () => enter(walker),
            onFighting: setIsFighting,
          }}
        />
      )}

      {!completed && !isFighting && (
        <section className="staff-panel">
          <h2 className="staff-panel-title">
            {here?.status === 'ready' ? '或先往別的方向走' : '選一個方向'}
          </h2>
          <div className="staff-maze-pad">
            {PAD.map(({ direction, icon, label }) => (
              <button
                key={direction}
                type="button"
                className={direction.toLowerCase()}
                aria-label={label}
                onClick={() => move(direction)}
                disabled={isLoading || !canWalk(walk, direction)}
              >
                {icon}
              </button>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
