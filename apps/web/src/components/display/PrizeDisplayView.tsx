import { useCallback, useEffect, useRef, useState } from 'react';
import { useGameEvents } from '../../hooks/useGameEvents.js';
import type { GameEvent } from '../../types/battle.js';
import type {
  Prize,
  PrizeLockedReason,
  PrizeRedeemedData,
  PrizeScanResponse,
} from '../../types/prize.js';
import { sfx } from '../../utils/audioEffects.js';
import { prizeIcon, prizeLockLabel } from '../../utils/prizes.js';
// Same layout as the shop display
import './ShopDisplayView.css';
import './PrizeDisplayView.css';

const DISPLAY_ID = 'prize-01';
const IDLE_AFTER_MS = 60_000;
const SHOWCASE_MS = 8_000;

interface PrizeCardProps {
  prize: Prize;
  lockedReason: PrizeLockedReason | null;
  dimmed: boolean;
  selected?: boolean;
}

function PrizeCard({ prize, lockedReason, dimmed, selected = false }: PrizeCardProps) {
  return (
    <div className={`shop-browse-offer ${dimmed ? 'locked' : ''} ${selected ? 'selected' : ''}`}>
      <span className="shop-browse-icon">{prizeIcon(prize.iconKey)}</span>
      <span className="shop-browse-offer-name">{prize.name}</span>
      {prize.description && <span className="prize-description">{prize.description}</span>}
      <span className="shop-browse-price">🪙 {prize.price}</span>
      <span className="prize-stock">
        剩 {prize.stock} 個・每人限 {prize.perPersonLimit} 個
      </span>
      {lockedReason && (
        <span className={`shop-browse-lock lock-${lockedReason.toLowerCase()}`}>
          {prizeLockLabel(lockedReason, prize)}
        </span>
      )}
    </div>
  );
}

// Before a card is scanned only what applies to everyone is shown
function publicLock(prize: Prize): PrizeLockedReason | null {
  if (prize.stock <= 0) return 'OUT_OF_STOCK';
  return prize.requiredRank ? 'RANK_REQUIRED' : null;
}

// /display/prize-01: every prize while idle; after a scan what this
// adventurer can redeem, the prize being confirmed and the redemption itself
export function PrizeDisplayView() {
  const [catalog, setCatalog] = useState<Prize[] | null>(null);
  const [scan, setScan] = useState<PrizeScanResponse | null>(null);
  const [previewId, setPreviewId] = useState<string | null>(null);
  const [redeemed, setRedeemed] = useState<PrizeRedeemedData | null>(null);
  const idleTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const showcaseTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const stopTimers = () => {
    if (idleTimerRef.current) clearTimeout(idleTimerRef.current);
    if (showcaseTimerRef.current) clearTimeout(showcaseTimerRef.current);
  };
  useEffect(() => stopTimers, []);

  const loadCatalog = useCallback(() => {
    fetch('/api/v1/prizes')
      .then((res) => (res.ok ? res.json() : null))
      .then((data: Prize[] | null) => data && setCatalog(data))
      .catch(() => {});
  }, []);

  const backToIdle = () => {
    stopTimers();
    setScan(null);
    setPreviewId(null);
    setRedeemed(null);
    // Stock went down while adventurers redeemed
    loadCatalog();
  };

  const scheduleIdle = () => {
    if (idleTimerRef.current) clearTimeout(idleTimerRef.current);
    idleTimerRef.current = setTimeout(backToIdle, IDLE_AFTER_MS);
  };

  const { connected } = useGameEvents(DISPLAY_ID, (event: GameEvent) => {
    switch (event.type) {
      case 'prize.scanned':
        setScan(event.data as PrizeScanResponse);
        setPreviewId(null);
        setRedeemed(null);
        sfx.playScan();
        scheduleIdle();
        break;
      case 'prize.previewed':
        setPreviewId((event.data as { prizeId: string | null }).prizeId);
        setRedeemed(null);
        scheduleIdle();
        break;
      case 'prize.redeemed': {
        const data = event.data as PrizeRedeemedData;
        setScan(data);
        setPreviewId(null);
        setRedeemed(data);
        sfx.playVictory();
        if (showcaseTimerRef.current) clearTimeout(showcaseTimerRef.current);
        showcaseTimerRef.current = setTimeout(() => setRedeemed(null), SHOWCASE_MS);
        scheduleIdle();
        break;
      }
      case 'prizes.changed':
        loadCatalog();
        break;
      case 'station.cleared':
        backToIdle();
        break;
    }
  });

  useEffect(() => {
    loadCatalog();
  }, [connected, loadCatalog]);

  const preview = scan?.prizes.find((prize) => prize.id === previewId) ?? null;

  return (
    <div className="shop-display-root prize-display">
      <header className="shop-hud-header">
        <div className="shop-hud-title">
          <span>🎁</span>
          <span>獎勵兌換所</span>
        </div>
        <span className={`shop-hud-pill ${connected ? 'online' : 'offline'}`}>
          {connected ? '● 已連線' : '○ 連線中⋯'}
        </span>
      </header>

      <main className="shop-stage">
        {redeemed ? (
          <div className="shop-purchased">
            <div className="shop-purchased-banner">✨ 兌換成功 ✨</div>
            <div className="shop-purchased-icon">{prizeIcon(redeemed.prize.iconKey)}</div>
            <div className="shop-purchased-name">{redeemed.prize.name}</div>
            <div className="shop-purchased-gold">
              <span className="gold-from">🪙 {redeemed.player.gold + redeemed.price}</span>
              <span className="gold-arrow">➜</span>
              <span className="gold-to">{redeemed.player.gold}</span>
              <span className="gold-delta">−{redeemed.price}</span>
            </div>
            <div className="shop-purchased-owner">{redeemed.player.name} 獲得了獎品！</div>
          </div>
        ) : scan ? (
          <div className="shop-browse">
            <div className="shop-browse-head">
              <span className="shop-browse-name">歡迎，{scan.player.name}！</span>
              <span className="shop-browse-gold">🪙 {scan.player.gold} 金幣</span>
            </div>
            <div className={`shop-browse-body ${preview ? 'has-preview' : ''}`}>
              <div className="shop-browse-grid">
                {scan.prizes.map((prize) => (
                  <PrizeCard
                    key={prize.id}
                    prize={prize}
                    lockedReason={prize.lockedReason}
                    dimmed={prize.lockedReason !== null}
                    selected={prize.id === previewId}
                  />
                ))}
              </div>
              {preview && (
                <aside key={preview.id} className="shop-browse-preview">
                  <div className="shop-browse-preview-title">確認兌換中⋯</div>
                  <div className="shop-browse-preview-icon">{prizeIcon(preview.iconKey)}</div>
                  <div className="shop-browse-preview-name">{preview.name}</div>
                  <div className="shop-browse-preview-math">
                    🪙 {scan.player.gold} − {preview.price} ={' '}
                    <strong>{scan.player.gold - preview.price}</strong>
                  </div>
                </aside>
              )}
            </div>
          </div>
        ) : (
          <div className="shop-browse">
            <div className="shop-browse-head">
              <span className="shop-browse-name">🎁 獎品一覽</span>
            </div>
            <div className="shop-browse-grid">
              {catalog?.map((prize) => (
                <PrizeCard
                  key={prize.id}
                  prize={prize}
                  lockedReason={publicLock(prize)}
                  dimmed={prize.stock <= 0}
                />
              ))}
            </div>
            <p className="shop-idle-hint">
              {catalog?.length === 0
                ? '獎品準備中，請稍後再來'
                : '看中想要的獎品，請告訴工作人員並出示你的冒險者卡'}
            </p>
          </div>
        )}
      </main>
    </div>
  );
}
