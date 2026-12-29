import { useCallback, useEffect, useRef, useState } from 'react';
import type {
  AnsweredSurprise,
  DrawnSurprise,
  Maze,
  MazeArrival,
  OpenedMazeChest,
  SurpriseAnswer,
} from '../../types/maze.js';
import { BLESSING_TEXT, MAZE_EVENTS } from '../../utils/mazeEvents.js';
import { mazeRequest } from '../../utils/mazeRequest.js';
import { rankLabel } from '../../utils/rankLabel.js';
import { BossActorView } from '../actor/BossActorView.js';
import { StaffCardScanner } from './StaffCardScanner.js';
import { SurprisePanel } from './SurprisePanel.js';
import './StaffConsoleView.css';

// The phone stays at its place when the page is reloaded
const PLACE_KEY = 'staff-maze-place';

// /staff/maze: this phone is a place in a maze. Adventurers arrive by showing
// their card. It never touches the stage, so many phones can do this at once.
export function StaffMazeView() {
  const [mazes, setMazes] = useState<Maze[] | null>(null);
  const [placeId, setPlaceId] = useState(() => localStorage.getItem(PLACE_KEY));
  const [credential, setCredential] = useState('');
  const [arrival, setArrival] = useState<MazeArrival | null>(null);
  const [chest, setChest] = useState<OpenedMazeChest | null>(null);
  const [isAnswered, setIsAnswered] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const arrivalRef = useRef<HTMLDivElement | null>(null);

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

  const loadMazes = useCallback(
    () =>
      run(async () => {
        const all = await mazeRequest<Maze[]>('');
        setMazes(all.filter(({ mode }) => mode === 'ON_SITE'));
      }),
    [],
  );

  useEffect(() => {
    loadMazes();
  }, [loadMazes]);

  useEffect(() => {
    if (arrival) arrivalRef.current?.scrollIntoView({ block: 'start' });
  }, [arrival]);

  const maze = mazes?.find(({ places }) => places.some(({ id }) => id === placeId));
  const place = maze?.places.find(({ id }) => id === placeId);

  const nextAdventurer = () => {
    setArrival(null);
    setChest(null);
    setIsAnswered(false);
    setError(null);
  };

  const choosePlace = (id: string | null) => {
    if (id) localStorage.setItem(PLACE_KEY, id);
    else localStorage.removeItem(PLACE_KEY);
    setPlaceId(id);
    nextAdventurer();
    if (!id) loadMazes();
  };

  const arrive = (credentialValue: string, startOver = false) =>
    run(async () => {
      const next = await mazeRequest<MazeArrival>(`/places/${placeId}/arrive`, {
        credentialValue,
        startOver,
      });
      setCredential(credentialValue);
      setChest(null);
      setIsAnswered(false);
      setArrival(next);
    });

  const finishPlace = (mazeCompleted: boolean, changes: Partial<MazeArrival> = {}) =>
    setArrival(
      (current) =>
        current && {
          ...current,
          ...changes,
          status: mazeCompleted ? 'completed' : 'done',
          progress: current.progress.map((step) =>
            step.placeId === current.place.id ? { ...step, done: true } : step,
          ),
        },
    );

  const openChest = () =>
    run(async () => {
      const opened = await mazeRequest<OpenedMazeChest>(`/visits/${arrival!.visitId}/open-chest`, {});
      setChest(opened);
      finishPlace(opened.mazeCompleted);
    });

  const answerSurprise = (answer: SurpriseAnswer) =>
    run(async () => {
      const { surprise, mazeCompleted } = await mazeRequest<AnsweredSurprise>(
        `/visits/${arrival!.visitId}/surprise`,
        answer,
      );
      if (!surprise.result) {
        setArrival((current) => current && { ...current, surprise });
        return;
      }
      setIsAnswered(true);
      finishPlace(mazeCompleted, { surprise, blessed: arrival!.blessed || surprise.result.blessed });
    });

  const changeTask = () =>
    run(async () => {
      const surprise = await mazeRequest<DrawnSurprise>(
        `/visits/${arrival!.visitId}/another-task`,
        {},
      );
      setArrival((current) => current && { ...current, surprise });
    });

  const renderPlaces = () => {
    if (!mazes) return null;
    if (mazes.length === 0) {
      return <p className="staff-status-meta">目前沒有開放的現場迷宮，請管理員到後台建立或開放。用大螢幕走的迷宮在總控台的「迷宮」。</p>;
    }
    return mazes.map(({ id, name, places }) => (
      <section key={id} className="staff-panel">
        <h2 className="staff-panel-title">{name}</h2>
        <div className="staff-prize-list">
          {places.map((option) => (
            <button
              key={option.id}
              type="button"
              className="staff-prize"
              onClick={() => choosePlace(option.id)}
            >
              <span className="staff-prize-icon">{MAZE_EVENTS[option.event].icon}</span>
              <span className="staff-prize-main">
                <span className="staff-prize-name">{option.name}</span>
                <span className="staff-status-meta">
                  {option.boss?.name ?? MAZE_EVENTS[option.event].label}
                </span>
              </span>
            </button>
          ))}
        </div>
      </section>
    ));
  };

  const renderArrival = (current: MazeArrival) => {
    const { status, surprise, blessed, player, paid, progress } = current;
    const { event, story, boss } = current.place;
    const left = progress.filter(({ placeId: id, done }) => !done && id !== current.place.id);
    return (
      <div ref={arrivalRef} className="staff-maze-arrival">
        <section className="staff-panel">
          <div className="staff-prize-player">
            <div>
              <div className="staff-status-name">{player.name}</div>
              <div className="staff-status-meta">
                {rankLabel(player.rank)}・Lv{player.level}
              </div>
            </div>
            <button type="button" className="staff-link" onClick={nextAdventurer} disabled={isLoading}>
              下一位
            </button>
          </div>
          <ul className="staff-maze-progress">
            {progress.map((step) => (
              <li key={step.placeId} className={step.done ? 'done' : ''}>
                {step.done ? '✓ ' : ''}
                {step.name}
              </li>
            ))}
          </ul>
          {!paid && <p className="staff-status-meta">今天的獎勵領過了，這次是再玩一次。</p>}
          {blessed && !isAnswered && <p className="staff-status-meta">✨ {BLESSING_TEXT}</p>}
        </section>

        <section className="staff-panel">
          {status === 'locked' ? (
            <>
              <h2 className="staff-panel-title">🔒 還不能挑戰{boss?.name}</h2>
              <p>還有地方沒完成：{left.map(({ name }) => name).join('、')}</p>
            </>
          ) : (
            <>
              {story && <p className="staff-maze-story">{story}</p>}
              {status === 'ready' && event === 'CHEST' && (
                <button type="button" className="staff-btn staff-btn-wide" onClick={openChest} disabled={isLoading}>
                  {isLoading ? '打開中⋯' : '🎁 打開寶箱'}
                </button>
              )}
              {surprise && (status === 'ready' || isAnswered) && (
                <SurprisePanel
                  drawn={surprise}
                  active
                  isLoading={isLoading}
                  onAnswer={answerSurprise}
                  onChangeTask={changeTask}
                  onProblem={setError}
                />
              )}
              {status === 'ready' && boss && <p>⚔️ {boss.name}擋住了去路！</p>}
              {chest && (
                <div className="staff-status-new">
                  {chest.gold > 0 ? `🎁 得到 ${chest.gold} 金幣！` : '🎁 寶箱打開了！這次沒有金幣。'}
                </div>
              )}
              {status === 'done' && (
                <div className="staff-status-new">
                  ✅ 這裡完成了，接著去{left.map(({ name }) => name).join('、')}。
                </div>
              )}
              {status === 'completed' && (
                <>
                  <div className="staff-status-new">🎉 {current.maze.name}全部走完了！</div>
                  <button
                    type="button"
                    className="staff-link staff-maze-again"
                    onClick={() => arrive(credential, true)}
                    disabled={isLoading}
                  >
                    從頭再走一次
                  </button>
                </>
              )}
            </>
          )}
          {error && <div className="staff-alert">{error}</div>}
        </section>

        {status === 'ready' && boss && (
          <BossActorView
            nodeId={`maze-${current.place.id}`}
            embedded
            mazeFight={{
              placeId: current.place.id,
              credentialValue: credential,
              enemyName: boss.name,
              onDone: () => arrive(credential),
            }}
          />
        )}
      </div>
    );
  };

  return (
    <div className="staff-root">
      <header className="staff-topbar">
        <div className="staff-brand">
          <span className="staff-brand-title">{place ? `📍 ${place.name}` : '迷宮據點'}</span>
          <span className="staff-brand-user">{place ? maze!.name : '選擇這支手機在哪裡'}</span>
        </div>
        <div className="staff-topbar-actions">
          {place && (
            <button type="button" className="staff-link" onClick={() => choosePlace(null)}>
              換地點
            </button>
          )}
          <a href="/staff" className="staff-link">
            總控台
          </a>
        </div>
      </header>

      <main className="staff-status">
        {!mazes && error && (
          <section className="staff-panel">
            <div className="staff-alert">{error}</div>
            <button type="button" className="staff-btn staff-btn-wide" onClick={loadMazes}>
              重試
            </button>
          </section>
        )}
        {mazes && !place && renderPlaces()}
        {place && !arrival && (
          <StaffCardScanner
            title={`${MAZE_EVENTS[place.event].icon} 刷卡抵達${place.name}`}
            active
            isLoading={isLoading}
            error={error}
            onScan={(value) => arrive(value)}
            onProblem={setError}
          />
        )}
        {place && arrival && renderArrival(arrival)}
      </main>
    </div>
  );
}
