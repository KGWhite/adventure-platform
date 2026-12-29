import { useCallback, useEffect, useRef, useState } from 'react';
import { useGameEvents } from '../../hooks/useGameEvents.js';
import { useNfcScanner } from '../../hooks/useNfcScanner.js';
import { useQrScanner } from '../../hooks/useQrScanner.js';
import type {
  ActionCardKind,
  ActionCardSummary,
  BattleState,
  GameEvent,
  PlayCardResponse,
  PlayerInfo,
} from '../../types/battle.js';
import type { OpenedChest } from '../../types/chest.js';
import type { PromotionStatus } from '../../types/promotion.js';
import { apiFetch } from '../../utils/apiFetch.js';
import { chestText } from '../../utils/chestText.js';
import { promotionStep } from '../../utils/promotionStep.js';
import { rankLabel } from '../../utils/rankLabel.js';
import { newRequestId } from '../../utils/requestId.js';
import { playScanFeedback } from '../../utils/scanFeedback.js';
import {
  actionCardProblem,
  identityCardProblem,
  parseScanPayload,
} from '../../utils/scanPayload.js';
import { ActionError, sendAction } from '../../utils/sendAction.js';
import { stationErrorMessage } from '../../utils/stationError.js';
import './BossActorView.css';

interface BossOption {
  id: string;
  name: string;
  hp: number;
  maxHp: number;
  attackPower: number;
  mazeOnly?: boolean;
}

const DEFAULT_BOSSES: BossOption[] = [
  { id: 'boss-01', name: 'Black Knight', hp: 150, maxHp: 150, attackPower: 15 },
];

const CARD_KINDS: { type: ActionCardKind; icon: string; label: string }[] = [
  { type: 'STRIKE', icon: '⚔️', label: '攻擊' },
  { type: 'FIRE', icon: '🔥', label: '火' },
  { type: 'WATER', icon: '💧', label: '水' },
  { type: 'WIND', icon: '🌪️', label: '風' },
];

const CARD_ICONS: Record<ActionCardKind, string> = {
  STRIKE: '⚔️',
  FIRE: '🔥',
  WATER: '💧',
  WIND: '🌪️',
};

// Sent again unchanged on a retry, so it never counts twice
interface StationAction {
  path: string;
  body: { requestId: string; [key: string]: unknown };
  onDone: (data: any) => void;
}

interface BossActorViewProps {
  // Fixed boss post, training ground or place in a maze when embedded in /staff
  nodeId?: string;
  embedded?: boolean;
  // False while another /staff station is shown: cameras and NFC are released
  active?: boolean;
  // The enemy where this adventurer arrived; replaces choosing a boss and scanning
  mazeFight?: MazeFight;
}

interface MazeFight {
  placeId: string;
  credentialValue: string;
  enemyName: string;
  // The battle is over and the adventurer moves on
  onDone: () => void;
  onFighting?: (fighting: boolean) => void;
}

export function BossActorView({
  nodeId,
  embedded = false,
  active = true,
  mazeFight,
}: BossActorViewProps = {}) {
  const [bosses, setBosses] = useState<BossOption[]>(DEFAULT_BOSSES);
  const [selectedBossId, setSelectedBossId] = useState<string>(nodeId ?? 'boss-01');
  const training = nodeId === 'training-01';
  const stationId = nodeId && (training || mazeFight) ? nodeId : selectedBossId;
  const [credentialInput, setCredentialInput] = useState<string>('cred-demo-001');
  const [scannerMode, setScannerMode] = useState<'manual' | 'camera' | 'nfc'>('manual');

  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isResending, setIsResending] = useState(false);
  // Waits for the retry button; nothing else can be sent until then
  const [failedAction, setFailedAction] = useState<StationAction | null>(null);

  const [scannedPlayer, setScannedPlayer] = useState<PlayerInfo | null>(null);
  const [promotion, setPromotion] = useState<PromotionStatus | null>(null);
  const [paidTrainingLeft, setPaidTrainingLeft] = useState(0);
  const [activeBattle, setActiveBattle] = useState<BattleState | null>(null);
  // Left open at this station, by a reload or a server restart
  const [openedChest, setOpenedChest] = useState<OpenedChest | null>(null);
  const [unfinishedBattle, setUnfinishedBattle] = useState<BattleState | null>(null);
  const [actionLog, setActionLog] = useState<string[]>([]);

  const [attackMode, setAttackMode] = useState<'button' | 'card'>('button');
  // Manual buttons rotate through the physical cards of each type so the
  // per-card cooldown does not block same-type combos (e.g. a fizzle)
  const [manualCards, setManualCards] = useState<Record<ActionCardKind, string[]>>({
    STRIKE: ['card-strike-001', 'card-strike-002'],
    FIRE: ['card-fire-001', 'card-fire-002'],
    WATER: ['card-water-001', 'card-water-002'],
    WIND: ['card-wind-001', 'card-wind-002'],
  });
  const manualCardIndexRef = useRef<Record<ActionCardKind, number>>({ STRIKE: 0, FIRE: 0, WATER: 0, WIND: 0 });
  const cardQueueRef = useRef<string[]>([]);
  const [castSlot, setCastSlot] = useState<ActionCardKind[]>([]);
  const [comboDeadline, setComboDeadline] = useState<string | null>(null);
  const [clock, setClock] = useState(0);
  const [lastCardMessage, setLastCardMessage] = useState<string | null>(null);

  const addLog = (msg: string) => {
    setActionLog((prev) => [`[${new Date().toLocaleTimeString()}] ${msg}`, ...prev.slice(0, 9)]);
  };

  const inBattle = activeBattle !== null;
  useEffect(() => mazeFight?.onFighting?.(inBattle), [inBattle]);

  // Fetch bosses list on mount
  useEffect(() => {
    fetch('/api/v1/bosses')
      .then((res) => res.json())
      .then((data) => {
        if (!Array.isArray(data)) return;
        const stationed = data.filter((boss: BossOption) => !boss.mazeOnly);
        if (stationed.length > 0) {
          setBosses(stationed);
          setSelectedBossId(stationed[0].id);
        }
      })
      .catch(() => {
        // Fallback to default
      });
  }, []);

  // Fetch action cards for the manual card buttons
  useEffect(() => {
    fetch('/api/v1/action-cards')
      .then((res) => (res.ok ? res.json() : []))
      .then((cards: ActionCardSummary[]) => {
        const byType: Partial<Record<ActionCardKind, string[]>> = {};
        for (const card of cards) (byType[card.type] ??= []).push(card.value);
        setManualCards((prev) => ({ ...prev, ...byType }));
      })
      .catch(() => {
        // Keep seed defaults
      });
  }, []);

  const loadUnfinishedBattle = useCallback(async () => {
    try {
      const res = await apiFetch(
        `/api/v1/battles/active?displayId=${encodeURIComponent(stationId)}`,
      );
      if (res.ok) setUnfinishedBattle((await res.json()).battle);
    } catch {
      // Starting a battle is refused while one is unfinished, which asks again
    }
  }, [stationId]);

  useEffect(() => {
    loadUnfinishedBattle();
  }, [loadUnfinishedBattle]);

  /** Resolves to the answer, or null after a failure that is shown to staff. */
  const runAction = async (action: StationAction) => {
    setErrorMsg(null);
    setFailedAction(null);
    try {
      const data = await sendAction<any>(action.path, action.body, () => setIsResending(true));
      action.onDone(data);
      return data;
    } catch (err: any) {
      setErrorMsg(err.message || '操作失敗，請再試一次。');
      if (err instanceof ActionError && err.retryable) setFailedAction(action);
      if (err instanceof ActionError && err.code === 'BATTLE_IN_PROGRESS') loadUnfinishedBattle();
      return null;
    } finally {
      setIsResending(false);
    }
  };

  const runButtonAction = async (action: StationAction) => {
    setIsLoading(true);
    await runAction(action);
    setIsLoading(false);
  };

  // The unanswered action may have counted, so show where things stand now
  const dismissError = () => {
    setErrorMsg(null);
    if (!failedAction) return;
    setFailedAction(null);
    if (activeBattle) refreshBattle(activeBattle.id);
    else loadUnfinishedBattle();
  };

  // Common Credential Validation Flow (Used by both Camera and Manual)
  const validateAndScan = async (credValue?: string) => {
    const value = (credValue || credentialInput).trim();
    if (!value) {
      setErrorMsg('Please enter or scan a credential value.');
      return;
    }

    setIsLoading(true);
    setErrorMsg(null);

    try {
      const res = await apiFetch('/api/v1/battles/scan', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          credentialValue: value,
          displayId: stationId,
        }),
      });

      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(stationErrorMessage(err, 'Player not found with this credential.'));
      }

      const data = await res.json();
      setScannedPlayer(data.player);
      setPromotion(data.promotion);
      setPaidTrainingLeft(data.paidTrainingLeft);
      addLog(`Scanned player: ${data.player.name} (${data.player.id})`);
    } catch (err: any) {
      setErrorMsg(err.message || 'Failed to scan player.');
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
    validateAndScan(payload.value);
  };

  const {
    videoRef: identityVideoRef,
    cameraActive: identityCameraActive,
    cameraError: identityCameraError,
    startCamera: startIdentityCamera,
    stopCamera: stopIdentityCamera,
  } = useQrScanner(handleIdentityPayload);
  // Identity cards by NFC before the battle; action cards use their own reader
  const {
    nfcSupported: identityNfcSupported,
    nfcActive: identityNfcActive,
    nfcError: identityNfcError,
    startNfc: startIdentityNfc,
    stopNfc: stopIdentityNfc,
  } = useNfcScanner(handleIdentityPayload, 3000);

  // One challenger per battle: stop identity NFC once a player is recognized
  useEffect(() => {
    if (scannedPlayer) stopIdentityNfc();
  }, [scannedPlayer, stopIdentityNfc]);

  const applyBattle = (battle: BattleState) => {
    setActiveBattle(battle);
    setCastSlot(battle.castSlot.map((entry) => entry.type));
    setComboDeadline(battle.comboDeadline);
    setClock(Date.now());
    // Card readers only run while a battle is active
    if (battle.status !== 'active') stopCardReaders();
  };

  const refreshBattle = (battleId: string) =>
    fetch(`/api/v1/battles/${battleId}`)
      .then((res) => (res.ok ? res.json() : null))
      .then((battle: BattleState | null) => battle && applyBattle(battle))
      .catch(() => {});

  // Play an action card (camera, NFC or manual button). Cards go out one at a
  // time and in order, so a slow answer never mixes up a combo.
  const playCard = async (cardValue: string) => {
    if (!activeBattle || activeBattle.status !== 'active' || failedAction) return;
    const queue = cardQueueRef.current;
    if (queue.includes(cardValue)) return;
    queue.push(cardValue);
    if (queue.length > 1) return;

    while (queue.length > 0) {
      const result: PlayCardResponse | null = await runAction({
        path: `/api/v1/battles/${activeBattle.id}/cards`,
        body: { requestId: newRequestId(), cardValue: queue[0] },
        onDone: showCardResult,
      });
      if (result?.battle.status === 'active') queue.shift();
      else queue.length = 0;
    }
  };

  const showCardResult = (result: PlayCardResponse) => {
    if (result.result === 'cooldown') return;
    applyBattle(result.battle);

    if (result.result === 'charged') {
      setLastCardMessage(
        result.castSlot.length > 0
          ? '🔮 蓄力中！再刷一張卡組合技能'
          : '蓄力已經取消，請再刷一次卡',
      );
    } else if (result.result === 'fizzled') {
      setLastCardMessage('💨 魔法失控！相同元素互相抵消');
    } else if (result.skill) {
      const effect =
        result.skill.heal > 0 ? `回復 ${result.skill.heal} HP` : `造成 ${result.skill.damage} 傷害`;
      setLastCardMessage(
        result.skill.lockedSkill
          ? `🔒 還沒學會${result.skill.lockedSkill.name}（Lv${result.skill.lockedSkill.requiredLevel}），先用${result.skill.name}！${effect}`
          : `✨ ${result.skill.name}！${effect}`,
      );
    }
    addLog(`Card: ${result.result}${result.skill ? ` (${result.skill.name})` : ''}`);
    logOutcome(result.battle);
  };

  const logOutcome = (battle: BattleState) => {
    if (battle.status === 'defeat') {
      addLog('💀 DEFEAT! Challenger has fallen.');
    } else if (battle.status === 'victory') {
      addLog(
        battle.reward
          ? `🎉 VICTORY! Granted +${battle.reward.gold} Gold, +${battle.reward.merit} Merit!`
          : battle.exam
            ? '🎉 通過晉升考核！'
            : '🎉 VICTORY!',
      );
    } else if (battle.training && battle.status === 'completed') {
      addLog(`練功完成，總傷害 ${battle.training.totalDamage}`);
    }
  };

  const handleCardPayload = (raw: string) => {
    const payload = parseScanPayload(raw);
    const problem = actionCardProblem(payload);
    if (problem) {
      setErrorMsg(problem);
      return;
    }
    playCard(payload.value);
  };

  const {
    videoRef: cardVideoRef,
    cameraActive: cardCameraActive,
    cameraError: cardCameraError,
    startCamera: startCardCamera,
    stopCamera: stopCardCamera,
  } = useQrScanner(handleCardPayload, { continuous: true, intervalMs: 150 });
  const { nfcSupported, nfcActive, nfcError, startNfc, stopNfc } = useNfcScanner(handleCardPayload);

  function stopCardReaders() {
    stopCardCamera();
    stopNfc();
  }

  // Release cameras and NFC while another /staff station is shown
  useEffect(() => {
    if (!active) {
      stopIdentityCamera();
      stopIdentityNfc();
      stopCardCamera();
      stopNfc();
    }
  }, [active, stopIdentityCamera, stopIdentityNfc, stopCardCamera, stopNfc]);

  // Tick the combo countdown while an element card is charged
  useEffect(() => {
    if (!comboDeadline) return;
    const timer = setInterval(() => setClock(Date.now()), 200);
    return () => clearInterval(timer);
  }, [comboDeadline]);

  const comboSecondsLeft = comboDeadline
    ? Math.min(6, Math.max(0, Math.ceil((new Date(comboDeadline).getTime() - clock) / 1000)))
    : null;

  // A lone element card resolves on the server when its combo window expires
  useGameEvents(stationId, (event: GameEvent) => {
    if (!activeBattle || event.data?.battleId !== activeBattle.id) return;
    if (event.type === 'skill.cast' && event.data.skillId === 'element-bolt') {
      setLastCardMessage(`✨ ${event.data.skillName}！造成 ${event.data.damage} 傷害`);
      addLog(`Combo window expired: ${event.data.skillName} dealt ${event.data.damage} dmg.`);
    } else if (event.type === 'skill.fizzled' && event.data.cards.length === 1) {
      setLastCardMessage('元素消散了，請再刷一次卡');
    } else {
      return;
    }
    refreshBattle(activeBattle.id);
  });

  // Without that event (network gap, server restart) ask once the time is up
  useEffect(() => {
    if (!comboDeadline || !activeBattle) return;
    const timer = setTimeout(
      () => refreshBattle(activeBattle.id),
      new Date(comboDeadline).getTime() - Date.now() + 1500,
    );
    return () => clearTimeout(timer);
  }, [comboDeadline, activeBattle?.id]);

  // Start Battle Flow: the selected boss, the exam for the next rank, the dummy
  // or the enemy at a place in a maze
  const startBattle = (kind: 'boss' | 'exam' | 'training' | 'maze') => {
    if (!scannedPlayer && !mazeFight) return;
    return runButtonAction({
      path: kind === 'boss' ? '/api/v1/battles' : `/api/v1/battles/${kind}`,
      body: {
        requestId: newRequestId(),
        ...(mazeFight
          ? { credentialValue: mazeFight.credentialValue, placeId: mazeFight.placeId }
          : { credentialValue: credentialInput.trim(), displayId: stationId }),
        ...(kind === 'boss' && { bossId: selectedBossId }),
      },
      onDone: (battle: BattleState) => {
        applyBattle(battle);
        setLastCardMessage(null);
        setOpenedChest(null);
        addLog(`Battle started! ID: ${battle.id}`);
      },
    });
  };

  // Execute Combat Turn (Attack)
  const handleAttack = () => {
    if (!activeBattle || activeBattle.status !== 'active') return;
    return runButtonAction({
      path: `/api/v1/battles/${activeBattle.id}/attack`,
      body: { requestId: newRequestId() },
      onDone: (updated: BattleState) => {
        applyBattle(updated);
        if (updated.lastTurn) {
          addLog(
            `Attack: Player dealt ${updated.lastTurn.playerDamage} dmg. Boss countered ${updated.lastTurn.bossDamage} dmg.`,
          );
        }
        logOutcome(updated);
      },
    });
  };

  const continueBattle = (battle: BattleState) => {
    setErrorMsg(null);
    setUnfinishedBattle(null);
    setLastCardMessage(null);
    applyBattle(battle);
    addLog(`Battle continued. ID: ${battle.id}`);
  };

  const abandonBattle = (battle: BattleState) => {
    if (!window.confirm(`放棄 ${battle.playerName} 的戰鬥？不會發獎勵，也不會扣東西。`)) return;
    return runButtonAction({
      path: `/api/v1/battles/${battle.id}/abandon`,
      body: { requestId: newRequestId() },
      onDone: () => {
        setUnfinishedBattle(null);
        addLog(`Battle abandoned. ID: ${battle.id}`);
      },
    });
  };

  const openChest = (chestId: string) =>
    runButtonAction({
      path: `/api/v1/chests/${chestId}/open?displayId=${encodeURIComponent(stationId)}`,
      body: { requestId: newRequestId() },
      onDone: setOpenedChest,
    });

  const handleResetForNext = () => {
    stopCardReaders();
    setOpenedChest(null);
    setActiveBattle(null);
    setScannedPlayer(null);
    setPromotion(null);
    setErrorMsg(null);
    setFailedAction(null);
    setLastCardMessage(null);
    addLog('Terminal reset for next challenger.');
    loadUnfinishedBattle();
  };

  const switchAttackMode = (mode: 'button' | 'card') => {
    setAttackMode(mode);
    if (mode === 'button') stopCardReaders();
  };

  const selectedBoss = bosses.find((b) => b.id === selectedBossId) || bosses[0];

  return (
    <div className="boss-actor-root">
      {/* Top App Bar */}
      {!embedded && (
        <header className="actor-topbar">
          <div className="topbar-branding">
            <span className="branding-icon">⚔️</span>
            <div>
              <h1 className="branding-title">BOSS ACTOR TERMINAL</h1>
              <span className="branding-subtitle">World Node Field Controller</span>
            </div>
          </div>

          <a href={`/display/${selectedBossId}`} target="_blank" rel="noreferrer" className="open-display-link">
            📺 Open Display
          </a>
        </header>
      )}

      <main className="actor-main-content">
        {/* Error Alert */}
        {errorMsg && (
          <div className="actor-alert actor-alert-error">
            <span>⚠️ {errorMsg}</span>
            {failedAction && (
              <button
                type="button"
                onClick={() => runButtonAction(failedAction)}
                className="actor-btn actor-btn-primary alert-retry-btn"
              >
                重試
              </button>
            )}
            <button type="button" onClick={dismissError} className="alert-close-btn">
              ×
            </button>
          </div>
        )}
        {isResending && (
          <div className="actor-alert actor-alert-info" role="status">
            <span>📡 網路較慢，正在重新送出⋯</span>
          </div>
        )}

        {/* 1. BOSS SELECTION */}
        {!training && !mazeFight && (
          <section className="actor-card section-boss-select">
            <label className="section-title" htmlFor="boss-select-input">
              1. ACTIVE BOSS POST
            </label>
            <div className="boss-select-row">
              <select
                id="boss-select-input"
                className="actor-select"
                value={selectedBossId}
                onChange={(e) => setSelectedBossId(e.target.value)}
                disabled={embedded || (!!activeBattle && activeBattle.status === 'active')}
              >
                {bosses.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name} (HP: {b.hp}/{b.maxHp}, ATK: {b.attackPower})
                  </option>
                ))}
              </select>
            </div>
          </section>
        )}

        {/* Left over from before a reload or a server restart */}
        {!activeBattle && unfinishedBattle && (
          <section className="actor-card">
            <div className="section-title">
              {unfinishedBattle.training ? '還有沒練完的練功' : '還有沒打完的戰鬥'}
            </div>
            <p className="unfinished-battle-text">
              {unfinishedBattle.playerName} 對{' '}
              {unfinishedBattle.exam
                ? `${rankLabel(unfinishedBattle.exam.rank.name)}晉升考核官`
                : unfinishedBattle.bossName}
              ，打了 {unfinishedBattle.lastTurn?.turnNumber ?? 0} 回合。
              <br />
              {unfinishedBattle.training
                ? `總傷害 ${unfinishedBattle.training.totalDamage}，剩下 ${unfinishedBattle.training.turnsLeft} 回合。`
                : `冒險者 HP ${unfinishedBattle.playerHp}/${unfinishedBattle.playerMaxHp}，對手 HP ${unfinishedBattle.bossHp}/${unfinishedBattle.bossMaxHp}。`}
            </p>
            <div className="unfinished-battle-actions">
              <button
                type="button"
                className="actor-btn actor-btn-primary actor-btn-lg"
                onClick={() => continueBattle(unfinishedBattle)}
                disabled={isLoading}
              >
                繼續
              </button>
              <button
                type="button"
                className="actor-btn actor-btn-lg"
                onClick={() => abandonBattle(unfinishedBattle)}
                disabled={isLoading || !!failedAction}
              >
                放棄
              </button>
            </div>
          </section>
        )}

        {mazeFight && !activeBattle && !unfinishedBattle && (
          <button
            type="button"
            className="actor-btn actor-btn-danger actor-btn-lg start-battle-btn"
            onClick={() => startBattle('maze')}
            disabled={isLoading || !!failedAction}
          >
            ⚔️ 挑戰{mazeFight.enemyName}
          </button>
        )}

        {/* 2. PLAYER SCANNER SECTION (If no active battle) */}
        {!mazeFight && !activeBattle && !unfinishedBattle && (
          <section className="actor-card section-scanner">
            <div className="section-header-row">
              <span className="section-title">{training ? '刷冒險者卡' : '2. SCAN ADVENTURE CARD'}</span>
              <div className="tab-pill-group">
                <button
                  type="button"
                  className={`tab-pill ${scannerMode === 'manual' ? 'active' : ''}`}
                  onClick={() => {
                    setScannerMode('manual');
                    stopIdentityCamera();
                    stopIdentityNfc();
                  }}
                >
                  ⌨️ Manual Input
                </button>
                <button
                  type="button"
                  className={`tab-pill ${scannerMode === 'camera' ? 'active' : ''}`}
                  onClick={() => {
                    setScannerMode('camera');
                    stopIdentityNfc();
                    startIdentityCamera();
                  }}
                >
                  📷 Camera Scan
                </button>
                {identityNfcSupported && (
                  <button
                    type="button"
                    className={`tab-pill ${scannerMode === 'nfc' ? 'active' : ''}`}
                    onClick={() => {
                      setScannerMode('nfc');
                      stopIdentityCamera();
                      startIdentityNfc();
                    }}
                  >
                    📶 NFC
                  </button>
                )}
              </div>
            </div>

            {scannerMode === 'nfc' && (
              <div className="nfc-identity-box">
                {identityNfcActive ? (
                  <p className="nfc-identity-hint">📶 請將冒險者卡靠近手機背面⋯</p>
                ) : (
                  <button type="button" onClick={startIdentityNfc} className="actor-btn actor-btn-sm">
                    開始 NFC 感應
                  </button>
                )}
                {identityNfcError && <p className="card-reader-error">{identityNfcError}</p>}
              </div>
            )}

            {/* Camera Viewfinder */}
            {scannerMode === 'camera' && (
              <div className="camera-viewfinder-box">
                {identityCameraActive && <div className="camera-live-badge">LIVE SCANNER</div>}
                {identityCameraError ? (
                  <div className="camera-error-notice">
                    <p>{identityCameraError}</p>
                    <button
                      type="button"
                      onClick={startIdentityCamera}
                      className="actor-btn actor-btn-sm"
                    >
                      Retry Camera
                    </button>
                  </div>
                ) : (
                  identityCameraActive && (
                    <div className="video-container">
                      <video
                        ref={identityVideoRef}
                        playsInline
                        muted
                        autoPlay
                        className="scanner-video"
                      />
                      <div className="viewfinder-overlay">
                        <div className="viewfinder-reticle">
                          <div className="reticle-laser" />
                        </div>
                        <p className="reticle-hint">Point camera at Adventure Card QR Code</p>
                      </div>
                    </div>
                  )
                )}
              </div>
            )}

            {/* Manual Credential Input (Dev Mode) */}
            {scannerMode === 'manual' && (
              <div className="manual-input-box">
                <div className="quick-presets-row">
                  <span className="presets-label">Quick Demo Cards:</span>
                  <button
                    type="button"
                    className="preset-btn"
                    onClick={() => {
                      playScanFeedback();
                      setCredentialInput('cred-demo-001');
                      validateAndScan('cred-demo-001');
                    }}
                  >
                    🛡️ Aria (cred-demo-001)
                  </button>
                  <button
                    type="button"
                    className="preset-btn"
                    onClick={() => {
                      playScanFeedback();
                      setCredentialInput('cred-demo-002');
                      validateAndScan('cred-demo-002');
                    }}
                  >
                    ⚔️ Leon (cred-demo-002)
                  </button>
                </div>

                <div className="credential-input-group">
                  <input
                    type="text"
                    className="actor-input"
                    placeholder="Enter credential e.g. cred-demo-001"
                    value={credentialInput}
                    onChange={(e) => setCredentialInput(e.target.value)}
                    disabled={isLoading}
                  />
                  <button
                    type="button"
                    className="actor-btn actor-btn-primary"
                    onClick={() => {
                      playScanFeedback();
                      validateAndScan();
                    }}
                    disabled={isLoading}
                  >
                    {isLoading ? 'Resolving...' : '🔍 Identify Player'}
                  </button>
                </div>
              </div>
            )}

            {/* Resolved Challenger Card */}
            {scannedPlayer && (
              <div className="resolved-challenger-card">
                <div className="challenger-badge-found">✓ CHALLENGER IDENTIFIED</div>
                <div className="challenger-main-row">
                  <div className="challenger-icon">🛡️</div>
                  <div className="challenger-details">
                    <div className="challenger-name">{scannedPlayer.name}</div>
                    <div className="challenger-meta">
                      Lv.{scannedPlayer.level} Adventurer • HP: {scannedPlayer.hp}/{scannedPlayer.maxHp}
                    </div>
                    <div className="challenger-economy">
                      <span>🪙 {scannedPlayer.gold} Gold</span>
                      <span>🎖️ {scannedPlayer.merit} Merit</span>
                    </div>
                  </div>
                </div>

                {/* Big Start Battle Button */}
                <button
                  type="button"
                  className="actor-btn actor-btn-danger actor-btn-lg start-battle-btn"
                  onClick={() => startBattle(training ? 'training' : 'boss')}
                  disabled={isLoading || !!failedAction}
                >
                  {training ? '🎯 開始練功' : `⚔️ START BATTLE WITH ${selectedBoss?.name.toUpperCase()}`}
                </button>
                {training && (
                  <p className="attack-hint">
                    {paidTrainingLeft > 0
                      ? `今天還有 ${paidTrainingLeft} 次練功有獎勵`
                      : '今天的練功獎勵領完了，還是可以練習'}
                  </p>
                )}
                {!training &&
                  promotion?.nextRank &&
                  promotion.exam &&
                  promotionStep(promotion, scannedPlayer.merit) === 'TAKE_EXAM' && (
                    <>
                      <button
                        type="button"
                        className="actor-btn actor-btn-primary actor-btn-lg start-battle-btn"
                        onClick={() => startBattle('exam')}
                        disabled={isLoading || !!failedAction}
                      >
                        🎖️ 挑戰 {rankLabel(promotion.nextRank.name)}晉升考核
                      </button>
                      <p className="attack-hint">
                        考核官 HP {promotion.exam.hp}，要在 {promotion.exam.turnLimit} 回合內擊敗
                      </p>
                    </>
                  )}
              </div>
            )}
          </section>
        )}

        {/* 3. ACTIVE BATTLE COMBAT CONTROLLER */}
        {activeBattle && (
          <section className="actor-card section-combat">
            <div className="combat-status-badge">
              {activeBattle.status === 'active' &&
                (activeBattle.training ? '🎯 練功中' : '⚔️ BATTLE IN PROGRESS')}
              {activeBattle.status === 'completed' && '🎯 練功完成'}
              {activeBattle.status === 'victory' && '🎉 VICTORY ACHIEVED'}
              {activeBattle.status === 'defeat' && '💀 CHALLENGER DEFEATED'}
            </div>
            {activeBattle.exam && (
              <p className="exam-status">
                🎖️ {rankLabel(activeBattle.exam.rank.name)}晉升考核
                {activeBattle.status === 'active' && `，剩下 ${activeBattle.exam.turnsLeft} 回合`}
              </p>
            )}

            {/* Mini Health Meters */}
            {activeBattle.training ? (
              <div className="training-summary">
                <p>{activeBattle.playerName}</p>
                <p>剩下 {activeBattle.training.turnsLeft} 回合</p>
                <p>總傷害 {activeBattle.training.totalDamage}</p>
                <p>最高一擊 {activeBattle.training.bestHit}</p>
              </div>
            ) : (
              <div className="combat-meters-grid">
                <div className="meter-card player-meter">
                  <div className="meter-label">CHALLENGER: {activeBattle.playerName}</div>
                  <div className="meter-val">{activeBattle.playerHp} / {activeBattle.playerMaxHp} HP</div>
                  <div className="meter-bar">
                    <div
                      className="meter-fill player-fill"
                      style={{
                        width: `${Math.max(0, (activeBattle.playerHp / activeBattle.playerMaxHp) * 100)}%`,
                      }}
                    />
                  </div>
                </div>

                <div className="meter-card boss-meter">
                  <div className="meter-label">BOSS: {activeBattle.bossName}</div>
                  <div className="meter-val">{activeBattle.bossHp} / {activeBattle.bossMaxHp} HP</div>
                  <div className="meter-bar">
                    <div
                      className="meter-fill boss-fill"
                      style={{
                        width: `${Math.max(0, (activeBattle.bossHp / activeBattle.bossMaxHp) * 100)}%`,
                      }}
                    />
                  </div>
                </div>
              </div>
            )}

            {activeBattle.status === 'active' ? (
              <>
                <div className="tab-pill-group attack-mode-toggle">
                  <button
                    type="button"
                    className={`tab-pill ${attackMode === 'button' ? 'active' : ''}`}
                    onClick={() => switchAttackMode('button')}
                  >
                    🔘 按鈕攻擊
                  </button>
                  <button
                    type="button"
                    className={`tab-pill ${attackMode === 'card' ? 'active' : ''}`}
                    onClick={() => switchAttackMode('card')}
                  >
                    🃏 卡片攻擊
                  </button>
                </div>

                {attackMode === 'button' ? (
                  /* ONE-HAND LARGE ATTACK BUTTON */
                  <div className="combat-action-area">
                    <button
                      type="button"
                      className="actor-btn actor-btn-danger actor-btn-xl attack-button"
                      onClick={handleAttack}
                      disabled={isLoading || !!failedAction}
                    >
                      {isLoading ? 'EXECUTING TURN...' : training ? '💥 攻擊木人' : '💥 ATTACK BOSS'}
                    </button>
                    <p className="attack-hint">
                      {training
                        ? '木人不會反擊，每次攻擊算一回合'
                        : '單手操作：點擊觸發一次玩家攻擊與 Boss 反擊判定'}
                    </p>
                  </div>
                ) : (
                  /* ACTION CARD MODE */
                  <div className="card-mode-area">
                    <div className="card-slot-row">
                      {[0, 1].map((index) => (
                        <div key={index} className={`card-slot ${castSlot[index] ? 'filled' : ''}`}>
                          {castSlot[index] ? CARD_ICONS[castSlot[index]] : '＋'}
                        </div>
                      ))}
                      <div className="combo-countdown">
                        {comboSecondsLeft !== null ? `⏳ ${comboSecondsLeft}s` : '等待刷卡'}
                      </div>
                    </div>
                    {/* Always rendered so the card buttons never shift while tapping */}
                    <div className="card-result-banner">{lastCardMessage ?? '請刷行動卡'}</div>

                    <div className="card-reader-controls">
                      <button
                        type="button"
                        className={`actor-btn actor-btn-sm ${cardCameraActive ? 'reader-on' : ''}`}
                        onClick={cardCameraActive ? stopCardCamera : startCardCamera}
                      >
                        {cardCameraActive ? '📷 關閉相機' : '📷 開啟相機連續掃描'}
                      </button>
                      {nfcSupported && (
                        <button
                          type="button"
                          className={`actor-btn actor-btn-sm ${nfcActive ? 'reader-on' : ''}`}
                          onClick={nfcActive ? stopNfc : startNfc}
                        >
                          {nfcActive ? '📶 NFC 讀取中' : '📶 啟用 NFC'}
                        </button>
                      )}
                    </div>
                    {(cardCameraError || nfcError) && (
                      <p className="card-reader-error">{cardCameraError || nfcError}</p>
                    )}
                    {cardCameraActive && (
                      <div className="video-container card-video">
                        <video
                          ref={cardVideoRef}
                          playsInline
                          muted
                          autoPlay
                          className="scanner-video"
                        />
                        <div className="viewfinder-overlay">
                          <p className="reticle-hint">請小朋友把行動卡放到鏡頭前</p>
                        </div>
                      </div>
                    )}

                    <div className="manual-card-grid">
                      {CARD_KINDS.map((kind) => (
                        <button
                          key={kind.type}
                          type="button"
                          className={`manual-card-btn card-${kind.type.toLowerCase()}`}
                          disabled={!!failedAction}
                          onClick={() => {
                            playScanFeedback();
                            const values = manualCards[kind.type];
                            const index = manualCardIndexRef.current[kind.type]++ % values.length;
                            playCard(values[index]);
                          }}
                        >
                          <span className="manual-card-icon">{kind.icon}</span>
                          <span>{kind.label}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </>
            ) : (
              /* Battle End Outcome */
              <div className="combat-finished-area">
                {activeBattle.status === 'victory' && (
                  <div className="outcome-alert victory-alert">
                    <div className="outcome-icon">🏆</div>
                    <h3>{activeBattle.exam ? '考核通過！' : 'VICTORY!'}</h3>
                    {!activeBattle.exam && <p>Boss has been defeated.</p>}
                    {activeBattle.exam ? (
                      <p>請到公會櫃檯刷卡，申請升 {rankLabel(activeBattle.exam.rank.name)}。</p>
                    ) : activeBattle.reward ? (
                      <div className="rewards-granted">
                        <span>+{activeBattle.reward.gold} Gold</span>
                        <span>+{activeBattle.reward.merit} Merit</span>
                        {activeBattle.reward.item && <span>{activeBattle.reward.item}</span>}
                      </div>
                    ) : (
                      <p>今天的獎勵領過了，這次沒有獎勵。</p>
                    )}
                  </div>
                )}

                {openedChest ? (
                  <p className="chest-result">🎁 打開寶箱：{chestText(openedChest)}！</p>
                ) : (
                  activeBattle.reward?.chestId && (
                    <>
                      <button
                        type="button"
                        className="actor-btn actor-btn-danger actor-btn-lg"
                        onClick={() => openChest(activeBattle.reward!.chestId!)}
                        disabled={isLoading || !!failedAction}
                      >
                        🎁 打開寶箱
                      </button>
                      <p className="attack-hint">沒時間也沒關係，下次在公會刷卡時可以再開</p>
                    </>
                  )
                )}

                {activeBattle.status === 'completed' && (
                  <>
                    <div className="outcome-alert victory-alert">
                      <div className="outcome-icon">🎯</div>
                      <h3>練功完成！</h3>
                      {activeBattle.reward ? (
                        <div className="rewards-granted">
                          <span>+{activeBattle.reward.gold} 金幣</span>
                          <span>+{activeBattle.reward.merit} 功績</span>
                        </div>
                      ) : (
                        <p>今天的練功獎勵領完了，這次是純練習。</p>
                      )}
                    </div>
                    {/* A run continued after a reload has no scanned card to start with */}
                    {scannedPlayer && (
                      <button
                        type="button"
                        className="actor-btn actor-btn-danger actor-btn-lg"
                        onClick={() => startBattle('training')}
                        disabled={isLoading || !!failedAction}
                      >
                        🎯 再練一次
                      </button>
                    )}
                  </>
                )}

                {activeBattle.status === 'defeat' && (
                  <div className="outcome-alert defeat-alert">
                    <div className="outcome-icon">💀</div>
                    <h3>DEFEAT</h3>
                    {!activeBattle.exam ? (
                      <p>Challenger HP dropped to 0.</p>
                    ) : (
                      <p>{activeBattle.playerHp > 0 ? '回合用完了' : 'HP 歸零了'}，可以馬上再挑戰一次。</p>
                    )}
                  </div>
                )}

                {activeBattle.status === 'defeat' && activeBattle.exam && scannedPlayer && (
                  <button
                    type="button"
                    className="actor-btn actor-btn-danger actor-btn-lg"
                    onClick={() => startBattle('exam')}
                    disabled={isLoading || !!failedAction}
                  >
                    🎖️ 再挑戰一次
                  </button>
                )}

                {activeBattle.status === 'defeat' && mazeFight && (
                  <button
                    type="button"
                    className="actor-btn actor-btn-danger actor-btn-lg"
                    onClick={() => startBattle('maze')}
                    disabled={isLoading || !!failedAction}
                  >
                    ⚔️ 補滿 HP 再挑戰一次
                  </button>
                )}

                <button
                  type="button"
                  className="actor-btn actor-btn-primary actor-btn-lg reset-next-btn"
                  onClick={() => {
                    handleResetForNext();
                    mazeFight?.onDone();
                  }}
                >
                  {mazeFight ? '🧭 繼續冒險' : training ? '🔄 下一位' : '🔄 Reset for Next Challenger'}
                </button>
              </div>
            )}
          </section>
        )}

        {/* 4. ACTIVITY TELEMETRY LOG */}
        <section className="actor-card section-telemetry" hidden={!!mazeFight}>
          <div className="section-title">TERMINAL ACTION LOG</div>
          <div className="telemetry-log-box">
            {actionLog.length === 0 ? (
              <div className="log-empty">No actions logged yet.</div>
            ) : (
              actionLog.map((line, idx) => (
                <div key={idx} className="log-line">
                  {line}
                </div>
              ))
            )}
          </div>
        </section>
      </main>
    </div>
  );
}
