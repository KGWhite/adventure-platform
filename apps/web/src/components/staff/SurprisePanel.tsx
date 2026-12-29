import type { DrawnSurprise, SurpriseAnswer } from '../../types/maze.js';
import {
  BLESSING_TEXT,
  CHOICES,
  SURPRISES,
  surpriseGoldText,
  surpriseOutcome,
  surprisePrompt,
  tryAgainText,
} from '../../utils/mazeEvents.js';
import { StaffCardScanner } from './StaffCardScanner.js';

interface SurprisePanelProps {
  drawn: DrawnSurprise;
  // False while another /staff station is shown
  active: boolean;
  isLoading: boolean;
  onAnswer: (answer: SurpriseAnswer) => void;
  onChangeTask: () => void;
  onProblem: (message: string) => void;
}

/** A surprise in a maze. At a place without a big screen, children read it here. */
export function SurprisePanel({
  drawn,
  active,
  isLoading,
  onAnswer,
  onChangeTask,
  onProblem,
}: SurprisePanelProps) {
  const { surprise, tries, result } = drawn;
  const turn = tries.length;
  if (result) {
    const outcome = surpriseOutcome(drawn);
    return (
      <div className="staff-status-new">
        {outcome && <div>{outcome}</div>}
        {surpriseGoldText(result)}
        {result.blessed && <div>✨ {BLESSING_TEXT}</div>}
      </div>
    );
  }
  const tryAgain = tryAgainText(drawn);
  return (
    <div className="staff-surprise">
      <h3>{SURPRISES[surprise]}</h3>
      <p className="staff-surprise-task">{surprisePrompt(drawn)}</p>
      {surprise === 'RPS' && <p className="staff-status-meta">一起喊完，再按小朋友出的拳。</p>}
      {tryAgain && (
        <p className="staff-surprise-again" role="status">
          {tryAgain}
        </p>
      )}
      {surprise === 'ACTION' ? (
        <button
          type="button"
          className="staff-btn staff-btn-wide"
          onClick={() => onAnswer({})}
          disabled={isLoading}
        >
          ✅ 做到了
        </button>
      ) : (
        <div className="staff-surprise-choices">
          {CHOICES[surprise].map(({ icon, label }, choice) => (
            <button
              key={label}
              type="button"
              className="staff-btn"
              onClick={() => onAnswer({ choice, turn })}
              disabled={isLoading || (surprise === 'RIDDLE' && tries.includes(choice))}
            >
              <span aria-hidden="true">{icon}</span>
              {label}
            </button>
          ))}
        </div>
      )}
      {surprise === 'RIDDLE' && (
        <StaffCardScanner
          title="或刷元素卡"
          actionCards
          active={active}
          isLoading={isLoading}
          error={null}
          onScan={(card) => onAnswer({ card, turn })}
          onProblem={onProblem}
        />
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
