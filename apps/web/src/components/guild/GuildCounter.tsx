import { useEffect, useState } from 'react';
import { useGameEvents } from '../../hooks/useGameEvents.js';
import { useNfcScanner } from '../../hooks/useNfcScanner.js';
import { useQrScanner } from '../../hooks/useQrScanner.js';
import type { GameEvent } from '../../types/battle.js';
import type {
  AcceptedQuest,
  ClaimRewardResponse,
  GuildScanResponse,
  PlayerQuest,
  QuestOffer,
} from '../../types/quest.js';
import type { OpenedChest } from '../../types/chest.js';
import type { PromotionResult, PromotionStatus } from '../../types/promotion.js';
import type { Inventory } from '../../types/shop.js';
import { apiFetch } from '../../utils/apiFetch.js';
import { chestText } from '../../utils/chestText.js';
import { questTarget } from '../../utils/questTarget.js';
import { playScanFeedback } from '../../utils/scanFeedback.js';
import { identityCardProblem, parseScanPayload } from '../../utils/scanPayload.js';
import { stationErrorMessage } from '../../utils/stationError.js';
import { GuildEquipmentPanel } from './GuildEquipmentPanel.js';
import { GuildPromotionPanel } from './GuildPromotionPanel.js';
import './GuildTerminalView.css';

const DEMO_PRESETS = [
  { name: 'Aria', cred: 'cred-demo-001' },
  { name: 'Leon', cred: 'cred-demo-002' },
  { name: 'Rookie', cred: 'ADV-DEV-001-QR' },
];

// Guild counter: scan an adventurer card, show their status and equipment,
// accept quests and claim rewards. Used by the /guild kiosk and the /staff
// console's guild station (inactive while another station is shown).
export function GuildCounter({ active = true }: { active?: boolean } = {}) {
  const [credentialInput, setCredentialInput] = useState<string>('cred-demo-001');
  const [scannerMode, setScannerMode] = useState<'manual' | 'camera' | 'nfc'>('manual');

  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successNotice, setSuccessNotice] = useState<string | null>(null);

  const [playerData, setPlayerData] = useState<GuildScanResponse['player'] | null>(null);
  const [activeQuest, setActiveQuest] = useState<PlayerQuest | null>(null);
  const [staffNote, setStaffNote] = useState<string | null>(null);
  const [confirmingAbandon, setConfirmingAbandon] = useState<boolean>(false);
  const [availableQuests, setAvailableQuests] = useState<QuestOffer[]>([]);
  const [inventory, setInventory] = useState<Inventory | null>(null);
  const [promotion, setPromotion] = useState<PromotionStatus | null>(null);
  const [chestIds, setChestIds] = useState<string[]>([]);
  const [claimCelebration, setClaimCelebration] = useState<boolean>(false);

  // Fetch / Scan Guild Terminal
  const scanGuildTerminal = async (credVal?: string) => {
    const val = (credVal || credentialInput).trim();
    if (!val) {
      setErrorMsg('請輸入或掃描冒險者憑證 (Adventure Credential)。');
      return;
    }

    setIsLoading(true);
    setErrorMsg(null);
    setSuccessNotice(null);

    try {
      const res = await apiFetch('/api/v1/guild/scan', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ credentialValue: val }),
      });

      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(stationErrorMessage(errData, `掃描失敗 (${res.status})`));
      }

      const data: GuildScanResponse = await res.json();
      setPlayerData(data.player);
      setActiveQuest(data.activeQuest);
      setStaffNote(data.staffNote ?? null);
      setConfirmingAbandon(false);
      setAvailableQuests(data.availableQuests);
      setInventory(data.inventory);
      setPromotion(data.promotion);
      setChestIds(data.chestIds);
      setSuccessNotice(
        data.rankUp
          ? `🎖️ 恭喜 ${data.player.name} 晉升 ${data.rankUp.toRank.name}！`
          : `歡迎冒險者 ${data.player.name}！已連線公會伺服器。`,
      );
    } catch (err: any) {
      setErrorMsg(err.message || '掃描時發生錯誤，請重試。');
    } finally {
      setIsLoading(false);
    }
  };

  const handleIdentityPayload = (raw: string) => {
    const payload = parseScanPayload(raw);
    const problem = identityCardProblem(payload);
    if (problem) {
      setErrorMsg(problem);
      return;
    }
    setCredentialInput(payload.value);
    scanGuildTerminal(payload.value);
  };

  const { videoRef, cameraActive, cameraError, startCamera, stopCamera } = useQrScanner(handleIdentityPayload);
  const { nfcSupported, nfcActive, nfcError, startNfc, stopNfc } = useNfcScanner(handleIdentityPayload, 3000);

  // A hidden station in the /staff console must not keep the camera or NFC open
  useEffect(() => {
    if (!active) {
      stopCamera();
      stopNfc();
    }
  }, [active, stopCamera, stopNfc]);

  // One identity card per visit: stop NFC once an adventurer is shown
  useEffect(() => {
    if (playerData) stopNfc();
  }, [playerData, stopNfc]);

  // Refresh when this adventurer's quest progresses (e.g. after a boss victory)
  useGameEvents('guild-01', (event: GameEvent) => {
    if (!playerData) return;
    if (
      // Progress made while disconnected was missed
      event.type === 'screen.snapshot' ||
      ((event.type === 'quest.completed' || event.type === 'quest.progress_updated') &&
        event.data?.playerId === playerData.id)
    ) {
      scanGuildTerminal(playerData.credentialValue || credentialInput);
    }
  });

  // Refresh when this adventurer passes a promotion exam at the boss station
  useGameEvents('boss-01', (event: GameEvent) => {
    if (event.type !== 'battle.victory' || !event.data?.exam) return;
    if (playerData && event.data.playerId === playerData.id) {
      scanGuildTerminal(playerData.credentialValue || credentialInput);
    }
  });

  // Accept Quest
  const handleAcceptQuest = async (questId: string) => {
    if (!playerData) return;
    setIsLoading(true);
    setErrorMsg(null);
    setSuccessNotice(null);

    try {
      const res = await apiFetch('/api/v1/player-quests', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          credentialValue: playerData.credentialValue || credentialInput,
          questId,
        }),
      });

      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData.message || `接取任務失敗 (${res.status})`);
      }

      const acceptedPq: AcceptedQuest = await res.json();
      setActiveQuest(acceptedPq);
      setStaffNote(acceptedPq.staffNote);
      setConfirmingAbandon(false);
      const nextStep =
        acceptedPq.quest?.objectiveType === 'staff_confirm'
          ? '完成後請回公會櫃檯確認。'
          : '請前往 Boss 房間進行挑戰。';
      setSuccessNotice(`✅ 成功接取任務「${acceptedPq.quest?.title || '討伐任務'}」！${nextStep}`);
    } catch (err: any) {
      setErrorMsg(err.message || '接取任務時發生錯誤。');
    } finally {
      setIsLoading(false);
    }
  };

  // Drop an unfinished quest, then show what else can be accepted
  const handleAbandonQuest = async (playerQuestId: string) => {
    setIsLoading(true);
    setErrorMsg(null);
    setSuccessNotice(null);

    try {
      const res = await apiFetch(`/api/v1/player-quests/${playerQuestId}/abandon`, { method: 'POST' });
      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData.message || `放棄任務失敗 (${res.status})`);
      }
      await scanGuildTerminal(playerData?.credentialValue);
      setSuccessNotice('已放棄這項委託，可以改接其他委託。');
    } catch (err: any) {
      setErrorMsg(err.message || '放棄任務時發生錯誤。');
    } finally {
      setIsLoading(false);
    }
  };

  // Pay the reward: claim an achieved quest, or confirm one checked on site
  const handleClaimReward = async (playerQuestId: string, action: 'claim' | 'confirm' = 'claim') => {
    setIsLoading(true);
    setErrorMsg(null);
    setSuccessNotice(null);

    try {
      const res = await apiFetch(`/api/v1/player-quests/${playerQuestId}/${action}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
      });

      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData.message || `領取獎勵失敗 (${res.status})`);
      }

      const result: ClaimRewardResponse = await res.json();
      setActiveQuest(result.playerQuest);
      if (playerData) {
        setPlayerData({
          ...playerData,
          gold: result.player.gold,
          merit: result.player.merit,
        });
      }

      if (result.alreadyClaimed) {
        setSuccessNotice('✅ 已領取：這份獎勵之前就發放了，不會重複發放。');
        return;
      }

      const { chestId } = result.reward;
      if (chestId) setChestIds((current) => [...current, chestId]);
      setClaimCelebration(true);
      const levelUpNotice = result.levelUp
        ? ` ⭐ 升到 Lv${result.levelUp.to}！學會 ${result.levelUp.unlockedSkills
            .map((skill) => skill.name)
            .join('、')}，請發給冒險者新的技能卡。`
        : '';
      setSuccessNotice(
        `🏆 獎勵已發放！獲得 ${result.reward.gold} Gold 與 ${result.reward.merit} Merit！${chestId ? '還有一個寶箱！' : ''}${levelUpNotice}`,
      );
      setTimeout(() => setClaimCelebration(false), 5000);
    } catch (err: any) {
      setErrorMsg(err.message || '領取報酬時發生錯誤。');
    } finally {
      setIsLoading(false);
    }
  };

  // The oldest chest first; opening it twice gives the same answer
  const handleOpenChest = async () => {
    setIsLoading(true);
    setErrorMsg(null);
    setSuccessNotice(null);

    try {
      const res = await apiFetch(`/api/v1/chests/${chestIds[0]}/open?displayId=guild-01`, { method: 'POST' });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(stationErrorMessage(data, `打開寶箱失敗 (${res.status})`));
      // Gold and equipment changed
      await scanGuildTerminal(playerData?.credentialValue);
      setSuccessNotice(`🎁 打開寶箱：${chestText(data as OpenedChest)}！`);
    } catch (err: any) {
      setErrorMsg(err.message || '打開寶箱時發生錯誤。');
    } finally {
      setIsLoading(false);
    }
  };

  const handlePromotionResult = (result: PromotionResult, notice: string) => {
    setPromotion(result.promotion);
    setPlayerData((current) => current && { ...current, rank: result.promotion.rank.name });
    setSuccessNotice(notice);
  };

  // Reset / Clear
  const handleReset = () => {
    // Send the guild display back to its quest board
    apiFetch('/api/v1/stage/clear', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ nodeId: 'guild-01' }),
    }).catch(() => {});
    setPlayerData(null);
    setActiveQuest(null);
    setStaffNote(null);
    setConfirmingAbandon(false);
    setInventory(null);
    setPromotion(null);
    setChestIds([]);
    setErrorMsg(null);
    setSuccessNotice(null);
    setClaimCelebration(false);
    stopCamera();
  };

  const needsConfirm = activeQuest?.quest?.objectiveType === 'staff_confirm';

  return (
    <>
      {/* Main Content */}
      <main className="guild-main">
        {/* Scanner / ID Verification Card */}
        {!playerData ? (
          <section className="guild-card scanner-card">
            <h2 className="card-section-title">🛡️ 冒險者身分識別 (ADVENTURE CARD)</h2>
            <p className="scanner-instruction">
              請出示冒險者身分卡（QR Adventure Card），讓公會水晶終端機感應登錄：
            </p>

            {/* Mode Switch */}
            <div className="scanner-mode-tabs">
              <button
                type="button"
                className={`tab-btn ${scannerMode === 'camera' ? 'active' : ''}`}
                onClick={() => {
                  setScannerMode('camera');
                  stopNfc();
                  startCamera();
                }}
              >
                📷 相機 QR 掃描
              </button>
              <button
                type="button"
                className={`tab-btn ${scannerMode === 'manual' ? 'active' : ''}`}
                onClick={() => {
                  setScannerMode('manual');
                  stopCamera();
                  stopNfc();
                }}
              >
                ⌨️ 手動／測試卡片輸入
              </button>
              {nfcSupported && (
                <button
                  type="button"
                  className={`tab-btn ${scannerMode === 'nfc' ? 'active' : ''}`}
                  onClick={() => {
                    setScannerMode('nfc');
                    stopCamera();
                    startNfc();
                  }}
                >
                  📶 NFC 感應
                </button>
              )}
            </div>

            {/* NFC (Android Chrome) */}
            {scannerMode === 'nfc' && (
              <div className="camera-box">
                <div className="camera-prompt">
                  {nfcActive ? (
                    <p className="nfc-waiting">📶 請將冒險者卡靠近手機背面⋯</p>
                  ) : (
                    <button type="button" className="action-btn gold-btn" onClick={startNfc}>
                      開始 NFC 感應
                    </button>
                  )}
                </div>
                {nfcError && <div className="camera-error-banner">{nfcError}</div>}
              </div>
            )}

            {/* Camera View */}
            {scannerMode === 'camera' && (
              <div className="camera-box">
                {cameraActive ? (
                  <div className="video-wrapper">
                    <video ref={videoRef} playsInline muted autoPlay className="camera-video" />
                    <div className="qr-guide-box" />
                  </div>
                ) : (
                  <div className="camera-prompt">
                    <button type="button" className="action-btn gold-btn" onClick={startCamera}>
                      啟動掃描鏡頭
                    </button>
                  </div>
                )}
                {cameraError && <div className="camera-error-banner">{cameraError}</div>}
              </div>
            )}

            {/* Manual Presets */}
            {scannerMode === 'manual' && (
              <div className="manual-box">
                <div className="preset-chips">
                  <span className="preset-label">開發測試帳號：</span>
                  {DEMO_PRESETS.map((p) => (
                    <button
                      key={p.cred}
                      type="button"
                      className="preset-chip"
                      onClick={() => {
                        playScanFeedback();
                        setCredentialInput(p.cred);
                        scanGuildTerminal(p.cred);
                      }}
                    >
                      {p.name} ({p.cred})
                    </button>
                  ))}
                </div>

                <div className="input-group">
                  <input
                    type="text"
                    value={credentialInput}
                    onChange={(e) => setCredentialInput(e.target.value)}
                    placeholder="輸入 Credential 代碼 (例: cred-demo-001)"
                    className="guild-text-input"
                  />
                  <button
                    type="button"
                    className="action-btn gold-btn"
                    disabled={isLoading}
                    onClick={() => {
                      playScanFeedback();
                      scanGuildTerminal();
                    }}
                  >
                    {isLoading ? '驗證中...' : '掃描登錄 ➔'}
                  </button>
                </div>
              </div>
            )}

            {errorMsg && <div className="guild-alert error-alert">{errorMsg}</div>}
          </section>
        ) : (
          /* Adventurer Logged-in State */
          <div className="guild-content-grid">
            {/* Left Column: Player Status Card */}
            <section className="guild-card player-status-card">
              <div className="card-top-bar">
                <span className="badge rank-badge">{playerData.rank}</span>
                <button type="button" className="switch-card-btn" onClick={handleReset}>
                  換卡／登出 ↩
                </button>
              </div>

              <div className="player-hero">
                <div className="player-avatar">🧙‍♂️</div>
                <div className="player-meta">
                  <h2 className="player-name">{playerData.name}</h2>
                  <span className="player-level">Level {playerData.level} 冒險者</span>
                </div>
              </div>

              {/* Stats Bar */}
              <div className="player-stats-section">
                <div className="stat-row">
                  <span className="stat-label">❤️ 生命值 (HP)</span>
                  <span className="stat-value">
                    {playerData.hp} / {playerData.maxHp}
                  </span>
                </div>
                <div className="hp-bar-bg">
                  <div
                    className="hp-bar-fill"
                    style={{
                      width: `${Math.min(100, Math.max(0, (playerData.hp / playerData.maxHp) * 100))}%`,
                    }}
                  />
                </div>

                <div className="resource-counters">
                  <div className="resource-badge gold-resource">
                    <span className="res-icon">🪙</span>
                    <div className="res-details">
                      <span className="res-num">{playerData.gold}</span>
                      <span className="res-name">Gold 金幣</span>
                    </div>
                  </div>
                  <div className="resource-badge merit-resource">
                    <span className="res-icon">🎖️</span>
                    <div className="res-details">
                      <span className="res-num">{playerData.merit}</span>
                      <span className="res-name">Merit 功績</span>
                    </div>
                  </div>
                </div>
              </div>

              {promotion && (
                <GuildPromotionPanel
                  adventurerId={playerData.id}
                  merit={playerData.merit}
                  promotion={promotion}
                  onResult={handlePromotionResult}
                  onError={setErrorMsg}
                />
              )}

              <GuildEquipmentPanel
                inventory={inventory}
                onChange={(next) => {
                  setInventory(next);
                  setErrorMsg(null);
                }}
                onError={setErrorMsg}
              />

              <div className="credential-tag">
                憑證卡號：<code>{playerData.credentialValue || credentialInput}</code>
              </div>
            </section>

            {/* Right Column: Quest Management Card */}
            <section className="guild-card quest-management-card">
              {successNotice && <div className="guild-alert success-alert">{successNotice}</div>}
              {errorMsg && <div className="guild-alert error-alert">{errorMsg}</div>}

              {chestIds.length > 0 && (
                <div className="guild-chest">
                  <p>🎁 有 {chestIds.length} 個寶箱還沒打開</p>
                  <button
                    type="button"
                    className="action-btn gold-btn"
                    disabled={isLoading}
                    onClick={handleOpenChest}
                  >
                    {isLoading ? '處理中...' : '打開寶箱'}
                  </button>
                </div>
              )}

              {/* Status 1: Completed Quest waiting to be claimed! */}
              {activeQuest && activeQuest.status === 'completed' && (
                <div className="quest-state-box completed-box">
                  <div className="completion-ribbon">✨ QUEST COMPLETE ✨</div>
                  <h3 className="quest-title-large">
                    {activeQuest.quest?.title || '討伐黑騎士 (Defeat the Black Knight)'}
                  </h3>
                  <p className="quest-desc">
                    {activeQuest.quest?.description ||
                      '黑騎士已被擊潰！你達成了公會委託，為領地除害，立刻領取豐厚的任務賞金！'}
                  </p>

                  <div className="progress-meter">
                    <div className="meter-label">
                      <span>討伐進度</span>
                      <span>
                        {activeQuest.progress} / {activeQuest.targetCount} (達成 100%)
                      </span>
                    </div>
                    <div className="meter-bar-bg">
                      <div className="meter-bar-fill complete" style={{ width: '100%' }} />
                    </div>
                  </div>

                  <div className="reward-preview-card">
                    <span className="preview-label">任務結算報酬 (Quest Reward)：</span>
                    <div className="preview-values">
                      <span className="reward-chip gold-chip">
                        🪙 +{activeQuest.quest?.rewardGold ?? 200} Gold
                      </span>
                      <span className="reward-chip merit-chip">
                        🎖️ +{activeQuest.quest?.rewardMerit ?? 20} Merit
                      </span>
                      {activeQuest.quest?.rewardChest && <span className="reward-chip">🎁 寶箱</span>}
                    </div>
                  </div>

                  <button
                    type="button"
                    className="action-btn claim-btn pulse-glow"
                    disabled={isLoading}
                    onClick={() => handleClaimReward(activeQuest.id)}
                  >
                    {isLoading ? '領取中...' : '🏆 領取報酬 (Claim Reward)'}
                  </button>
                </div>
              )}

              {/* Status 2: Active Quest in progress (accepted) */}
              {activeQuest && activeQuest.status === 'accepted' && (
                <div className="quest-state-box in-progress-box">
                  <div className="quest-status-badge in-progress-badge">⚔️ 進行中委託</div>
                  <h3 className="quest-title-large">
                    {activeQuest.quest?.title || '討伐黑騎士 (Defeat the Black Knight)'}
                  </h3>
                  <p className="quest-desc">
                    {activeQuest.quest?.description ||
                      '前往 Boss 之間，擊敗作惡多端的黑騎士，證明冒險者的實力。'}
                  </p>

                  {!needsConfirm && (
                    <div className="progress-meter">
                      <div className="meter-label">
                        <span>討伐進度 (Defeat Count)</span>
                        <span>
                          {activeQuest.progress} / {activeQuest.targetCount}
                        </span>
                      </div>
                      <div className="meter-bar-bg">
                        <div
                          className="meter-bar-fill"
                          style={{
                            width: `${Math.min(100, (activeQuest.progress / activeQuest.targetCount) * 100)}%`,
                          }}
                        />
                      </div>
                    </div>
                  )}

                  <div className="reward-preview-card">
                    <span className="preview-label">達成預計獎勵：</span>
                    <div className="preview-values">
                      <span className="reward-chip gold-chip">
                        🪙 {activeQuest.quest?.rewardGold ?? 200} Gold
                      </span>
                      <span className="reward-chip merit-chip">
                        🎖️ {activeQuest.quest?.rewardMerit ?? 20} Merit
                      </span>
                      {activeQuest.quest?.rewardChest && <span className="reward-chip">🎁 寶箱</span>}
                    </div>
                  </div>

                  <div className="quest-guidance-callout">
                    <div className="callout-icon">{needsConfirm ? '🔎' : '📍'}</div>
                    <div>
                      <strong>{needsConfirm ? '確認方式（只有工作人員看得到）：' : '下一步行動：'}</strong>
                      <p>
                        {needsConfirm
                          ? staffNote || '請依委託說明，當面確認冒險者已經完成。'
                          : '持卡前往 Boss 戰鬥區域。Boss 操偶師（/actor/boss）掃描卡片進入戰鬥並擊敗黑騎士後，伺服器將自動認證討伐進度！'}
                      </p>
                    </div>
                  </div>

                  {needsConfirm ? (
                    <button
                      type="button"
                      className="action-btn claim-btn"
                      disabled={isLoading}
                      onClick={() => handleClaimReward(activeQuest.id, 'confirm')}
                    >
                      {isLoading ? '處理中...' : '✅ 確認完成並發放報酬'}
                    </button>
                  ) : (
                    <button
                      type="button"
                      className="action-btn outline-btn"
                      onClick={() => scanGuildTerminal(playerData.credentialValue)}
                    >
                      🔄 檢查最新討伐進度
                    </button>
                  )}

                  {confirmingAbandon ? (
                    <div className="quest-abandon-confirm">
                      <p>確定放棄這項委託？目前的進度會歸零。</p>
                      <button
                        type="button"
                        className="action-btn outline-btn"
                        disabled={isLoading}
                        onClick={() => setConfirmingAbandon(false)}
                      >
                        繼續委託
                      </button>
                      <button
                        type="button"
                        className="action-btn danger-btn"
                        disabled={isLoading}
                        onClick={() => handleAbandonQuest(activeQuest.id)}
                      >
                        確定放棄
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      className="quest-abandon-link"
                      disabled={isLoading}
                      onClick={() => setConfirmingAbandon(true)}
                    >
                      放棄這項委託
                    </button>
                  )}
                </div>
              )}

              {/* Status 3: Quest Claimed (claimed) */}
              {activeQuest && activeQuest.status === 'claimed' && (
                <div className="quest-state-box claimed-box">
                  <div className="quest-status-badge claimed-badge">✅ 委託已完成並領獎</div>
                  <h3 className="quest-title-large">
                    {activeQuest.quest?.title || '討伐黑騎士'}
                  </h3>
                  <p className="quest-desc">
                    獎勵已全數發放至冒險者帳戶。感謝你對公會的貢獻！
                  </p>
                  <button
                    type="button"
                    className="action-btn gold-btn"
                    onClick={() => {
                      setActiveQuest(null);
                      scanGuildTerminal(playerData.credentialValue);
                    }}
                  >
                    📜 檢視其他公會委託
                  </button>
                </div>
              )}

              {/* Status 4: No active quest -> Available Quests List */}
              {!activeQuest && (
                <div className="available-quests-list">
                  <div className="section-header">
                    <h3 className="card-section-title">📜 公會可接取委託 (AVAILABLE QUESTS)</h3>
                    <span className="badge">{availableQuests.length} 項委託招募中</span>
                  </div>

                  {availableQuests.length === 0 ? (
                    <p className="no-quests-msg">目前公會委託板尚無可用委託。</p>
                  ) : (
                    availableQuests.map((quest) => {
                      const rankLocked =
                        quest.requiredRank !== null && (promotion?.rank.order ?? 0) < quest.requiredRank.order;
                      return (
                        <div key={quest.id} className="quest-entry-card">
                          <div className="quest-entry-main">
                            <div className="quest-entry-header">
                              <h4 className="quest-entry-title">{quest.title}</h4>
                              <span className="quest-target-tag">
                                目標：{questTarget(quest)}
                              </span>
                            </div>
                            <p className="quest-entry-desc">{quest.description}</p>
                            <div className="quest-entry-rewards">
                              <span className="reward-tag">🪙 {quest.rewardGold} Gold</span>
                              <span className="reward-tag">🎖️ {quest.rewardMerit} Merit</span>
                              {quest.rewardChest && <span className="reward-tag">🎁 寶箱</span>}
                            </div>
                          </div>
                          <div className="quest-entry-action">
                            <button
                              type="button"
                              className="action-btn gold-btn"
                              disabled={isLoading || rankLocked || quest.limitReached}
                              onClick={() => handleAcceptQuest(quest.id)}
                            >
                              {quest.limitReached
                                ? '✅ 已完成'
                                : rankLocked
                                  ? `🔒 需要 ${quest.requiredRank?.name}`
                                  : '接取任務 ➔'}
                            </button>
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              )}
            </section>
          </div>
        )}
      </main>

      {/* Celebration Backdrop animation on claiming */}
      {claimCelebration && (
        <div className="celebration-overlay">
          <div className="celebration-modal">
            <div className="celebration-icon">🎉</div>
            <h2>CLAIM SUCCESSFUL!</h2>
            <p>公會獎勵已存入你的冒險者檔案！</p>
          </div>
        </div>
      )}
    </>
  );
}
