import { useLeaderboard } from '../../hooks/useLeaderboard.js';
import type { LeaderboardEntry } from '../../types/leaderboard.js';
import './LeaderboardDisplayView.css';

const PODIUM_SIZE = 3;
const MEDALS: Record<number, string> = { 1: '🥇', 2: '🥈', 3: '🥉' };

function PodiumCard({ entry }: { entry: LeaderboardEntry }) {
  return (
    <li className={`ranking-podium-card place-${entry.place}`}>
      <span className="ranking-podium-medal">{MEDALS[entry.place]}</span>
      <span className="ranking-podium-place">第 {entry.place} 名</span>
      <span className="ranking-podium-name">{entry.name}</span>
      <span className="ranking-podium-rank">
        {entry.rank.name}・Lv{entry.level}
      </span>
      <span className="ranking-podium-merit">{entry.merit} 功績</span>
    </li>
  );
}

// /display/leaderboard-01: top adventurers by accumulated merit
export function LeaderboardDisplayView() {
  const { entries, connected } = useLeaderboard();
  const podium = entries?.slice(0, PODIUM_SIZE) ?? [];
  const others = entries?.slice(PODIUM_SIZE) ?? [];

  return (
    <div className="ranking-root">
      <header className="ranking-header">
        <h1 className="ranking-title">🏆 冒險者排行榜</h1>
        <span className={`ranking-pill ${connected ? 'online' : 'offline'}`}>
          {connected ? '● 已連線' : '○ 連線中⋯'}
        </span>
      </header>

      {entries?.length === 0 && (
        <div className="ranking-empty">
          <div className="ranking-empty-icon">⚔️</div>
          <p>還沒有冒險者上榜</p>
          <p className="ranking-hint">完成公會委託或討伐 Boss，成為第一位吧！</p>
        </div>
      )}

      {podium.length > 0 && (
        <main className={`ranking-body ${others.length > 0 ? 'has-others' : ''}`}>
          <ol className="ranking-podium">
            {podium.map((entry, index) => (
              <PodiumCard key={index} entry={entry} />
            ))}
          </ol>
          {others.length > 0 && (
            <ol className="ranking-list">
              {others.map((entry, index) => (
                <li key={index} className="ranking-row">
                  <span className="ranking-row-place">{entry.place}</span>
                  <span className="ranking-row-name">{entry.name}</span>
                  <span className="ranking-row-rank">
                    {entry.rank.name}・Lv{entry.level}
                  </span>
                  <span className="ranking-row-merit">{entry.merit} 功績</span>
                </li>
              ))}
            </ol>
          )}
        </main>
      )}

      {podium.length > 0 && (
        <p className="ranking-hint">完成公會委託、討伐 Boss 都能累積功績</p>
      )}
    </div>
  );
}
