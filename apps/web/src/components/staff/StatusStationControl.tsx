import { useState } from 'react';
import type { StatusScanResponse } from '../../types/progression.js';
import { apiFetch } from '../../utils/apiFetch.js';
import { stationErrorMessage } from '../../utils/stationError.js';
import { StaffCardScanner } from './StaffCardScanner.js';

// Status station on the staff phone: scan a card and show a compact summary;
// the big screen shows the full status page through `status.viewed`.
export function StatusStationControl({ nodeId, active }: { nodeId: string; active: boolean }) {
  const [status, setStatus] = useState<StatusScanResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);

  const scanCard = async (credentialValue: string) => {
    setIsLoading(true);
    setError(null);
    try {
      const res = await apiFetch('/api/v1/status/scan', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ credentialValue, displayId: nodeId }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(stationErrorMessage(data, `讀取失敗 (${res.status})`));
      setStatus(data as StatusScanResponse);
    } catch (err: any) {
      setError(err.message || '讀取失敗，請再刷一次。');
    } finally {
      setIsLoading(false);
    }
  };

  const newSkills = status?.skills.filter((skill) => skill.isNew) ?? [];

  return (
    <div className="staff-status">
      <StaffCardScanner
        title="🛡️ 刷卡查看等級與技能"
        active={active}
        isLoading={isLoading}
        error={error}
        onScan={scanCard}
        onProblem={setError}
      />

      {status && (
        <section className="staff-panel">
          <div className="staff-status-head">
            <span className="staff-status-level">Lv{status.level.current}</span>
            <div>
              <div className="staff-status-name">{status.player.name}</div>
              <div className="staff-status-meta">
                {status.level.meritToNext === null
                  ? '已達最高等級'
                  : `再 ${status.level.meritToNext} 功績升到 Lv${status.level.current + 1}`}
              </div>
            </div>
          </div>
          {newSkills.length > 0 && (
            <div className="staff-status-new">
              ⭐ 新技能：{newSkills.map((skill) => skill.name).join('、')}，請發給新的技能卡
            </div>
          )}
          <div className="staff-status-meta">
            已學會 {status.skills.filter((skill) => skill.unlocked).length} / {status.skills.length} 個技能 ·
            秘技 {status.secretSkills.filter((skill) => skill.learned).length} / {status.secretSkills.length} ·
            大螢幕顯示完整技能卡牆
          </div>
        </section>
      )}
    </div>
  );
}
