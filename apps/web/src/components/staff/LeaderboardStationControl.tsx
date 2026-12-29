import { useLeaderboard } from '../../hooks/useLeaderboard.js';
import { rankLabel } from '../../utils/rankLabel.js';

// Nothing to operate here: choosing this station puts the leaderboard on the
// big screen, and the phone shows the same list.
export function LeaderboardStationControl() {
  const { entries } = useLeaderboard();

  return (
    <div className="staff-status">
      <section className="staff-panel">
        <h2 className="staff-panel-title">🏆 冒險者排行榜</h2>
        {!entries && <p className="staff-status-meta">載入中⋯</p>}
        {entries?.length === 0 && <p className="staff-status-meta">還沒有冒險者獲得功績</p>}
        <ol className="staff-ranking">
          {entries?.map((entry, index) => (
            <li key={index}>
              <span className="staff-ranking-place">{entry.place}</span>
              <span className="staff-ranking-name">{entry.name}</span>
              <span className="staff-ranking-meta">
                {rankLabel(entry.rank.name)}・Lv{entry.level}・{entry.merit} 功績
              </span>
            </li>
          ))}
        </ol>
      </section>
    </div>
  );
}
