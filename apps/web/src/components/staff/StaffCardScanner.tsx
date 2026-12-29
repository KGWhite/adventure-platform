import { useEffect } from 'react';
import { useNfcScanner } from '../../hooks/useNfcScanner.js';
import { useQrScanner } from '../../hooks/useQrScanner.js';
import { identityCardProblem, parseScanPayload } from '../../utils/scanPayload.js';
import { DemoCardButtons } from './DemoCardButtons.js';

interface StaffCardScannerProps {
  title: string;
  // False while another /staff station is shown: camera and NFC are released
  active: boolean;
  isLoading: boolean;
  error: string | null;
  onScan: (credentialValue: string) => void;
  // The scanned code is not an adventurer card
  onProblem: (message: string) => void;
}

/** Adventurer card reader for staff stations: camera or NFC. */
export function StaffCardScanner({
  title,
  active,
  isLoading,
  error,
  onScan,
  onProblem,
}: StaffCardScannerProps) {
  const handlePayload = (raw: string) => {
    const payload = parseScanPayload(raw);
    const problem = identityCardProblem(payload);
    if (problem) {
      onProblem(problem);
      return;
    }
    onScan(payload.value);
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
      <DemoCardButtons disabled={isLoading} onPick={onScan} />
      {error && <div className="staff-alert">{error}</div>}
    </section>
  );
}
