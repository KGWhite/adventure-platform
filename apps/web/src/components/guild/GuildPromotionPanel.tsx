import { useState } from 'react';
import { useAuth } from '../../context/AuthContext.js';
import type { PromotionResult, PromotionStatus } from '../../types/promotion.js';
import { promotionStep } from '../../utils/promotionStep.js';
import { apiFetch } from '../../utils/apiFetch.js';
import { rankLabel } from '../../utils/rankLabel.js';
import { stationErrorMessage } from '../../utils/stationError.js';

interface GuildPromotionPanelProps {
  adventurerId: string;
  merit: number;
  promotion: PromotionStatus;
  onResult: (result: PromotionResult, notice: string) => void;
  onError: (message: string | null) => void;
}

// Rank progress at the guild counter. Any staff can submit a promotion;
// admins and guild managers approve or reject it on the same screen.
export function GuildPromotionPanel({
  adventurerId,
  merit,
  promotion,
  onResult,
  onError,
}: GuildPromotionPanelProps) {
  const { user } = useAuth();
  const [isBusy, setIsBusy] = useState(false);
  const [rejecting, setRejecting] = useState(false);
  const [note, setNote] = useState('');
  const [waiving, setWaiving] = useState(false);
  const [waiverReason, setWaiverReason] = useState('');

  const canApprove = user?.role === 'ADMIN' || (user?.role === 'STAFF' && user.isGuildManager === true);
  const { nextRank, pendingRequest, exam } = promotion;
  const step = promotionStep(promotion, merit);

  const send = async (path: string, body: object, notice: (result: PromotionResult) => string) => {
    setIsBusy(true);
    onError(null);
    try {
      const res = await apiFetch(`/api/v1/promotions${path}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(stationErrorMessage(errData, `晉升處理失敗 (${res.status})`));
      }
      const result: PromotionResult = await res.json();
      setRejecting(false);
      setNote('');
      setWaiving(false);
      setWaiverReason('');
      onResult(result, notice(result));
    } catch (err) {
      onError(err instanceof Error ? err.message : '晉升處理失敗，請重試。');
    } finally {
      setIsBusy(false);
    }
  };

  const promotedNotice = (result: PromotionResult) => `🎖️ 晉升成功！現在是 ${rankLabel(result.promotion.rank.name)}。`;
  const submit = () => send('', { adventurerId }, () => '📨 已送出晉升申請，等待公會管理員審核。');
  const promoteNow = () =>
    send('', { adventurerId, approve: true, displayId: 'guild-01' }, promotedNotice);
  const promoteWithoutExam = () =>
    send(
      '',
      { adventurerId, approve: true, displayId: 'guild-01', examWaiverReason: waiverReason.trim() },
      promotedNotice,
    );
  const approve = (id: string) => send(`/${id}/approve`, { displayId: 'guild-01' }, promotedNotice);
  const reject = (id: string) => send(`/${id}/reject`, { note }, () => '已退回晉升申請，階級維持不變。');

  if (!nextRank) {
    return (
      <div className="promotion-panel">
        <div className="promotion-head">
          <strong>🎖️ 階級晉升</strong>
          <span>已達最高階級</span>
        </div>
      </div>
    );
  }

  const eligible = merit >= nextRank.promotionThreshold;

  return (
    <div className="promotion-panel">
      <div className="promotion-head">
        <strong>🎖️ 晉升 {rankLabel(nextRank.name)}</strong>
        <span>
          {merit} / {nextRank.promotionThreshold} 功績
        </span>
      </div>
      <div className="meter-bar-bg">
        <div
          className={`meter-bar-fill ${eligible ? 'complete' : ''}`}
          style={{ width: `${Math.min(100, (merit / nextRank.promotionThreshold) * 100)}%` }}
        />
      </div>

      {pendingRequest ? (
        <>
          <p className="promotion-hint">
            申請審核中{pendingRequest.requestedBy && `（由 ${pendingRequest.requestedBy} 送出）`}
          </p>
          {canApprove && !rejecting && (
            <div className="promotion-actions">
              <button
                type="button"
                className="action-btn gold-btn"
                disabled={isBusy}
                onClick={() => approve(pendingRequest.id)}
              >
                核准晉升
              </button>
              <button
                type="button"
                className="action-btn outline-btn"
                disabled={isBusy}
                onClick={() => setRejecting(true)}
              >
                退回
              </button>
            </div>
          )}
          {canApprove && rejecting && (
            <>
              <input
                type="text"
                className="guild-text-input"
                aria-label="退回原因（選填）"
                placeholder="退回原因（選填）"
                maxLength={200}
                value={note}
                onChange={(e) => setNote(e.target.value)}
              />
              <div className="promotion-actions">
                <button
                  type="button"
                  className="action-btn gold-btn"
                  disabled={isBusy}
                  onClick={() => reject(pendingRequest.id)}
                >
                  確認退回
                </button>
                <button
                  type="button"
                  className="action-btn outline-btn"
                  disabled={isBusy}
                  onClick={() => setRejecting(false)}
                >
                  取消
                </button>
              </div>
            </>
          )}
        </>
      ) : step === 'TAKE_EXAM' ? (
        <>
          <p className="promotion-hint">
            功績已達標。請先到 Boss 站挑戰晉升考核，{exam?.turnLimit} 回合內擊敗考核官，通過後再回來刷卡。
          </p>
          {canApprove && !waiving && (
            <button type="button" className="action-btn outline-btn" onClick={() => setWaiving(true)}>
              免考核晉升
            </button>
          )}
          {canApprove && waiving && (
            <>
              <input
                type="text"
                className="guild-text-input"
                aria-label="免考核原因"
                placeholder="免考核原因（必填）"
                maxLength={200}
                value={waiverReason}
                onChange={(e) => setWaiverReason(e.target.value)}
              />
              <div className="promotion-actions">
                <button
                  type="button"
                  className="action-btn gold-btn"
                  disabled={isBusy || !waiverReason.trim()}
                  onClick={promoteWithoutExam}
                >
                  確認晉升 {rankLabel(nextRank.name)}
                </button>
                <button
                  type="button"
                  className="action-btn outline-btn"
                  disabled={isBusy}
                  onClick={() => setWaiving(false)}
                >
                  取消
                </button>
              </div>
            </>
          )}
        </>
      ) : eligible ? (
        <button
          type="button"
          className="action-btn gold-btn"
          disabled={isBusy}
          onClick={canApprove ? promoteNow : submit}
        >
          {canApprove ? `確認晉升 ${rankLabel(nextRank.name)}` : '送出晉升申請'}
        </button>
      ) : (
        <p className="promotion-hint">還差 {nextRank.promotionThreshold - merit} 功績</p>
      )}
    </div>
  );
}
