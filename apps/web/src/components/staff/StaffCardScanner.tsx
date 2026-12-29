import { useEffect, useState, type FormEvent } from 'react';
import { useNfcScanner } from '../../hooks/useNfcScanner.js';
import { useQrScanner } from '../../hooks/useQrScanner.js';
import { CARD_NUMBER_INPUT } from '../../utils/cardNumberInput.js';
import { playScanFeedback } from '../../utils/scanFeedback.js';
import { actionCardProblem, identityCardProblem, parseScanPayload } from '../../utils/scanPayload.js';
import { DemoCardButtons } from './DemoCardButtons.js';

interface StaffCardScannerProps {
  title: string;
  // Reads action cards instead; without typing or demo cards, as games have buttons
  actionCards?: boolean;
  // False while another /staff station is shown: camera and NFC are released
  active: boolean;
  isLoading: boolean;
  error: string | null;
  onScan: (credentialValue: string) => void;
  // The scanned code is the wrong kind of card
  onProblem: (message: string) => void;
}

/** Card reader for staff stations: camera, NFC or a typed card number. */
export function StaffCardScanner({
  title,
  actionCards = false,
  active,
  isLoading,
  error,
  onScan,
  onProblem,
}: StaffCardScannerProps) {
  const [typing, setTyping] = useState(false);
  const [cardNumber, setCardNumber] = useState('');

  const handlePayload = (raw: string) => {
    const payload = parseScanPayload(raw);
    const problem = actionCards ? actionCardProblem(payload) : identityCardProblem(payload);
    if (problem) {
      onProblem(problem);
      return;
    }
    onScan(payload.value);
  };

  const submitCardNumber = (event: FormEvent) => {
    event.preventDefault();
    if (!cardNumber.trim()) {
      onProblem('請輸入卡號。');
      return;
    }
    playScanFeedback();
    handlePayload(cardNumber);
  };

  const { videoRef, cameraActive, cameraError, startCamera, stopCamera } = useQrScanner(handlePayload, {
    continuous: true,
    dedupeMs: 3000,
  });
  const { nfcSupported, nfcActive, nfcError, startNfc, stopNfc } = useNfcScanner(handlePayload, 3000);

  useEffect(() => {
    if (!active) {
      stopCamera();
      stopNfc();
    }
  }, [active, stopCamera, stopNfc]);

  return (
    <section className="staff-panel">
      <h2 className="staff-panel-title">{title}</h2>
      <div className="staff-scan-actions">
        {cameraActive ? (
          <button type="button" className="staff-btn" onClick={stopCamera}>
            ⏹ 關閉相機
          </button>
        ) : (
          <button type="button" className="staff-btn" onClick={startCamera}>
            📷 相機掃描
          </button>
        )}
        {nfcSupported && !nfcActive && (
          <button type="button" className="staff-btn" onClick={startNfc}>
            📶 啟用 NFC
          </button>
        )}
      </div>
      {cameraActive && <video ref={videoRef} playsInline muted autoPlay className="staff-camera" />}
      {cameraError && <div className="staff-alert">{cameraError}</div>}
      {nfcError && <div className="staff-alert">{nfcError}</div>}
      {!actionCards && (
        <>
          <button
            type="button"
            className="staff-link staff-type-card"
            aria-expanded={typing}
            onClick={() => setTyping(!typing)}
          >
            ⌨️ 輸入卡號
          </button>
          {typing && (
            <form className="staff-card-number" onSubmit={submitCardNumber}>
              <input
                {...CARD_NUMBER_INPUT}
                autoFocus
                value={cardNumber}
                onChange={(e) => setCardNumber(e.target.value)}
                onFocus={(e) => e.target.select()}
              />
              <button type="submit" className="staff-btn" disabled={isLoading}>
                {isLoading ? '辨識中⋯' : '辨識'}
              </button>
            </form>
          )}
          <DemoCardButtons disabled={isLoading} onPick={onScan} />
        </>
      )}
      {error && <div className="staff-alert">{error}</div>}
    </section>
  );
}
