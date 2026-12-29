import { useEffect, useRef, useState } from 'react';
import { useGameEvents } from '../../hooks/useGameEvents.js';
import type { PrizeOffer, PrizeRedeemedData, PrizeScanResponse } from '../../types/prize.js';
import { apiFetch } from '../../utils/apiFetch.js';
import { prizeIcon, prizeLockLabel } from '../../utils/prizes.js';
import { rankLabel } from '../../utils/rankLabel.js';
import { newRequestId } from '../../utils/requestId.js';
import { stationErrorMessage } from '../../utils/stationError.js';
import { StaffCardScanner } from './StaffCardScanner.js';

const IDLE_RESET_MS = 60_000;

const post = (path: string, body: object) =>
  apiFetch(`/api/v1${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });

// Prize station on the staff phone: scan a card, pick a prize, confirm and
// hand it over. The big screen follows every step.
export function PrizeStationControl({ nodeId, active }: { nodeId: string; active: boolean }) {
  const [credential, setCredential] = useState<string | null>(null);
  const [scan, setScan] = useState<PrizeScanResponse | null>(null);
  const [selected, setSelected] = useState<PrizeOffer | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  // One id per confirmation, so retrying after a lost reply never pays twice
  const requestIdRef = useRef('');
  const idleTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const confirmRef = useRef<HTMLElement | null>(null);

  const stopIdleTimer = () => {
    if (idleTimerRef.current) clearTimeout(idleTimerRef.current);
  };
  const touchIdleTimer = () => {
    stopIdleTimer();
    idleTimerRef.current = setTimeout(resetForNext, IDLE_RESET_MS);
  };
  useEffect(() => stopIdleTimer, []);

  useEffect(() => {
    if (selected) confirmRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }, [selected]);

  const showOnDisplay = (prizeId: string | null) => {
    post('/prizes/preview', { prizeId, displayId: nodeId }).catch(() => {});
  };

  function resetForNext() {
    stopIdleTimer();
    post('/stage/clear', { nodeId }).catch(() => {});
    setCredential(null);
    setScan(null);
    setSelected(null);
    setError(null);
    setSuccess(null);
  }

  const scanCard = async (credentialValue: string) => {
    setIsLoading(true);
    setError(null);
    setSuccess(null);
    try {
      const res = await post('/prizes/scan', { credentialValue, displayId: nodeId });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(stationErrorMessage(data, `讀取失敗 (${res.status})`));
      setCredential(credentialValue);
      setScan(data as PrizeScanResponse);
      touchIdleTimer();
    } catch (err: any) {
      setError(err.message || '讀取失敗，請再刷一次。');
    } finally {
      setIsLoading(false);
    }
  };

  // Prizes were edited: reload this adventurer's list so nobody confirms an
  // old price
  useGameEvents(nodeId, (event) => {
    if (event.type !== 'prizes.changed' || !credential) return;
    setSelected(null);
    scanCard(credential);
  });

  const openConfirm = (prize: PrizeOffer) => {
    requestIdRef.current = newRequestId();
    setSelected(prize);
    setError(null);
    setSuccess(null);
    showOnDisplay(prize.id);
    touchIdleTimer();
  };

  const closeConfirm = () => {
    setSelected(null);
    showOnDisplay(null);
  };

  const confirmRedeem = async () => {
    if (!selected || !credential) return;
    setIsLoading(true);
    setError(null);
    try {
      const res = await post('/prizes/redemptions', {
        credentialValue: credential,
        prizeId: selected.id,
        requestId: requestIdRef.current,
        displayId: nodeId,
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(stationErrorMessage(data, `兌換失敗 (${res.status})`));
      const result = data as PrizeRedeemedData;
      setScan(result);
      setSelected(null);
      setSuccess(`✅ 兌換成功，請把「${result.prize.name}」交給 ${result.player.name}。`);
    } catch (err: any) {
      // fetch rejects with a TypeError when no reply arrives
      setError(
        err instanceof TypeError
          ? '連線中斷，請再按一次「兌換」，不會重複扣金幣。'
          : err.message || '兌換失敗，請再試一次。',
      );
    } finally {
      setIsLoading(false);
      touchIdleTimer();
    }
  };

  if (!scan) {
    return (
      <div className="staff-status">
        <StaffCardScanner
          title="🎁 刷卡兌換獎品"
          active={active}
          isLoading={isLoading}
          error={error}
          onScan={scanCard}
          onProblem={setError}
        />
      </div>
    );
  }

  const { player, prizes } = scan;
  return (
    <div className="staff-status">
      <section className="staff-panel">
        <div className="staff-prize-player">
          <div>
            <div className="staff-status-name">{player.name}</div>
            <div className="staff-status-meta">{rankLabel(player.rank)}</div>
          </div>
          <strong className="staff-prize-gold">🪙 {player.gold}</strong>
          <button type="button" className="staff-link" onClick={resetForNext} disabled={isLoading}>
            下一位
          </button>
        </div>
        {success && <div className="staff-status-new">{success}</div>}
        {error && <div className="staff-alert">{error}</div>}
      </section>

      <section className="staff-panel">
        <h2 className="staff-panel-title">選擇獎品</h2>
        {prizes.length === 0 && <p className="staff-status-meta">目前沒有開放兌換的獎品</p>}
        <div className="staff-prize-list">
          {prizes.map((prize) => (
            <button
              key={prize.id}
              type="button"
              className={`staff-prize ${selected?.id === prize.id ? 'selected' : ''}`}
              disabled={prize.lockedReason !== null || isLoading}
              onClick={() => openConfirm(prize)}
            >
              <span className="staff-prize-icon">{prizeIcon(prize.iconKey)}</span>
              <span className="staff-prize-main">
                <span className="staff-prize-name">{prize.name}</span>
                <span className="staff-status-meta">
                  剩 {prize.stock} 個・每人限 {prize.perPersonLimit} 個
                  {prize.redeemedCount > 0 && `（已換 ${prize.redeemedCount}）`}
                </span>
              </span>
              <span className="staff-prize-side">
                <span className="staff-prize-gold">🪙 {prize.price}</span>
                {prize.lockedReason && (
                  <span className="staff-prize-lock">{prizeLockLabel(prize.lockedReason, prize)}</span>
                )}
              </span>
            </button>
          ))}
        </div>
      </section>

      {selected && (
        <section ref={confirmRef} className="staff-panel">
          <h2 className="staff-panel-title">
            確認兌換 {prizeIcon(selected.iconKey)} {selected.name}
          </h2>
          <p className="staff-prize-math">
            🪙 {player.gold} − {selected.price} = <strong>{player.gold - selected.price}</strong>
          </p>
          <div className="staff-scan-actions">
            <button type="button" className="staff-link" onClick={closeConfirm} disabled={isLoading}>
              取消
            </button>
            <button type="button" className="staff-btn" onClick={confirmRedeem} disabled={isLoading}>
              {isLoading ? '兌換中⋯' : '🎁 兌換'}
            </button>
          </div>
        </section>
      )}
    </div>
  );
}
