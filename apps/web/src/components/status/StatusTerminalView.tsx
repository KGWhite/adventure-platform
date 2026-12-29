import { useEffect, useRef, useState } from 'react';
import { useNfcScanner } from '../../hooks/useNfcScanner.js';
import { useLevelGuide } from '../../hooks/useLevelGuide.js';
import { useQrScanner } from '../../hooks/useQrScanner.js';
import type { StatusScanResponse } from '../../types/progression.js';
import { DEMO_CARDS, DEMO_MODE } from '../../utils/demoMode.js';
import { playScanFeedback } from '../../utils/scanFeedback.js';
import { identityCardProblem, parseScanPayload } from '../../utils/scanPayload.js';
import { stationErrorMessage } from '../../utils/stationError.js';
import { StatusScreen } from './StatusScreen.js';
import { NOTICE_MS, useStatusPresenter } from './statusPresenter.js';

export function StatusTerminalView() {
  const displayIdMatch = window.location.pathname.match(/^\/status\/([^/]+)/);
  const displayId = displayIdMatch ? displayIdMatch[1] : 'status-01';

  const { phase, status, present } = useStatusPresenter();
  const guide = useLevelGuide();
  const [notice, setNotice] = useState<string | null>(null);
  const [showDevCards, setShowDevCards] = useState(false);

  const noticeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const showNotice = (message: string) => {
    setNotice(message);
    if (noticeTimerRef.current) clearTimeout(noticeTimerRef.current);
    noticeTimerRef.current = setTimeout(() => setNotice(null), NOTICE_MS);
  };

  useEffect(
    () => () => {
      if (noticeTimerRef.current) clearTimeout(noticeTimerRef.current);
    },
    [],
  );

  const scanCard = async (credentialValue: string) => {
    try {
      const res = await fetch('/api/v1/status/scan', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ credentialValue, displayId }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(stationErrorMessage(data, `讀取失敗 (${res.status})`));

      setNotice(null);
      present(data as StatusScanResponse);
    } catch (err: any) {
      showNotice(err.message || '讀取失敗，請再刷一次。');
    }
  };

  const handlePayload = (raw: string) => {
    const payload = parseScanPayload(raw);
    const problem = identityCardProblem(payload);
    if (problem) {
      showNotice(problem);
      return;
    }
    scanCard(payload.value);
  };

  const { videoRef, cameraActive, cameraError, startCamera } = useQrScanner(handlePayload, {
    continuous: true,
    dedupeMs: 3000,
  });
  const { nfcSupported, nfcActive, startNfc } = useNfcScanner(handlePayload, 3000);

  const controls = (
    <div className="status-controls">
      {!cameraActive && (
        <button type="button" onClick={startCamera}>
          開相機掃描
        </button>
      )}
      {nfcSupported && !nfcActive && (
        <button type="button" onClick={startNfc}>
          開啟 NFC
        </button>
      )}
      {cameraError && <span className="px-6 px-gold">{cameraError}</span>}
      {DEMO_MODE && (
        <button type="button" onClick={() => setShowDevCards(!showDevCards)} aria-expanded={showDevCards}>
          測試卡
        </button>
      )}
      {showDevCards &&
        DEMO_CARDS.map((card) => (
          <button
            key={card.cred}
            type="button"
            onClick={() => {
              playScanFeedback();
              scanCard(card.cred);
            }}
          >
            {card.name}
          </button>
        ))}
      {cameraActive && <video ref={videoRef} playsInline muted autoPlay className="status-camera" />}
    </div>
  );

  return <StatusScreen phase={phase} status={status} guide={guide} notice={notice} controls={controls} />;
}
