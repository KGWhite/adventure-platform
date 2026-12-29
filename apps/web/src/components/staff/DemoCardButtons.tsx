import { DEMO_CARDS, DEMO_MODE } from '../../utils/demoMode.js';
import { playScanFeedback } from '../../utils/scanFeedback.js';
import './StaffConsoleView.css';

/** Stands in for scanning a card; never shown at a real event. */
export function DemoCardButtons({
  disabled,
  onPick,
}: {
  disabled: boolean;
  onPick: (credentialValue: string) => void;
}) {
  if (!DEMO_MODE) return null;
  return (
    <div className="staff-demo-cards">
      <span>測試卡：</span>
      {DEMO_CARDS.map((card) => (
        <button
          key={card.cred}
          type="button"
          className="staff-chip"
          disabled={disabled}
          onClick={() => {
            playScanFeedback();
            onPick(card.cred);
          }}
        >
          {card.name}
        </button>
      ))}
    </div>
  );
}
