import type { DrawnSurprise } from '../../types/maze.js';
import { BLESSING_TEXT, SURPRISES, surpriseGoldText } from '../../utils/mazeEvents.js';

const BOXES = ['左邊', '中間', '右邊'];

interface SurprisePanelProps {
  drawn: DrawnSurprise;
  isLoading: boolean;
  onAnswer: (answer: { box?: number; skip?: boolean }) => void;
  onChangeTask: () => void;
}

/** A surprise in a maze. At a place without a big screen, children read it here. */
export function SurprisePanel({ drawn, isLoading, onAnswer, onChangeTask }: SurprisePanelProps) {
  const { surprise, task, result } = drawn;
  if (result) {
    return (
      <div className="staff-status-new">
        {surpriseGoldText(result)}
        {result.blessed && <div>✨ {BLESSING_TEXT}</div>}
      </div>
    );
  }
  return (
    <div className="staff-surprise">
      <h3>{SURPRISES[surprise]}</h3>
      {surprise === 'BOXES' ? (
        <>
          <p className="staff-surprise-task">選一個箱子！</p>
          <div className="staff-surprise-boxes">
            {BOXES.map((label, box) => (
              <button
                key={label}
                type="button"
                className="staff-btn"
                onClick={() => onAnswer({ box })}
                disabled={isLoading}
              >
                <span aria-hidden="true">🎁</span>
                {label}
              </button>
            ))}
          </div>
        </>
      ) : (
        <>
          <p className="staff-surprise-task">{task}</p>
          <button
            type="button"
            className="staff-btn staff-btn-wide"
            onClick={() => onAnswer({})}
            disabled={isLoading}
          >
            ✅ 做到了
          </button>
        </>
      )}
      <div className="staff-surprise-more">
        {surprise === 'ACTION' && (
          <button type="button" className="staff-link" onClick={onChangeTask} disabled={isLoading}>
            換一題
          </button>
        )}
        <button
          type="button"
          className="staff-link"
          onClick={() => onAnswer({ skip: true })}
          disabled={isLoading}
        >
          跳過，直接拿金幣
        </button>
      </div>
    </div>
  );
}
