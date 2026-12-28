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
import { rankLabel } from '../../utils/rankLabel.js';
import { drawHero } from '../pixel/art.js';
import { PixelIcon } from '../pixel/PixelIcon.js';
import { PixelScreen } from '../pixel/PixelScreen.js';
import { ConfirmWindow, GoldChange } from './GoldWindows.js';
// Same layout as the shop display
import './ShopDisplayView.css';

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
    <li className={`offer pixel-window ${dimmed ? 'locked' : ''} ${selected ? 'selected' : ''}`}>
      <PixelIcon icon={prizeIcon(prize.iconKey)} size={24} />
      <span>{prize.name}</span>
      {prize.description && <span className="px-6">{prize.description}</span>}
      <span className="px-gold">{prize.price} 金幣</span>
      <span className="px-6 px-soft">
        剩 {prize.stock} 個，每人限 {prize.perPersonLimit} 個
      </span>
      {lockedReason && (
        <span className="offer-lock px-6">
          {lockedReason === 'RANK_REQUIRED' && prize.requiredRank
            ? `需要 ${rankLabel(prize.requiredRank.name)}`
            : prizeLockLabel(lockedReason, prize)}
        </span>
      )}
    </li>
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
      case 'screen.snapshot':
        backToIdle();
        break;
    }
  });

  useEffect(() => {
    loadCatalog();
  }, [loadCatalog]);

  const preview = scan?.prizes.find((prize) => prize.id === previewId) ?? null;

  return (
    <PixelScreen
      title={redeemed ? '兌換成功！' : scan ? `歡迎，${scan.player.name}！` : '獎勵兌換所'}
      hint={
        redeemed ? null : scan ? (
          <span className="px-gold">你有 {scan.player.gold} 金幣</span>
        ) : catalog?.length === 0 ? null : (
          '看中想要的獎品，請告訴工作人員並出示冒險者卡。'
        )
      }
      connected={connected}
      draw={(g, { width, ground }) => {
        const rank = ((redeemed ?? scan)?.player.rank ?? 'F').replace(/^Rank /, '');
        if (redeemed) {
          drawHero(g, Math.max(40, Math.round(width / 2) - 180), ground, rank, 0, 4);
          return;
        }
        // The confirmation window needs the room
        if (preview) return;
        // The staff member, and the adventurer once their card is read
        drawHero(g, width - 60, ground, 'D', 2);
        if (scan) drawHero(g, width - 130, ground, rank);
      }}
    >
      {redeemed ? (
        <div className="pixel-window px-moment">
          <PixelIcon icon={prizeIcon(redeemed.prize.iconKey)} size={48} />
          <p className="px-12">{redeemed.prize.name}</p>
          <GoldChange from={redeemed.player.gold + redeemed.price} to={redeemed.player.gold} />
          <p>{redeemed.player.name} 獲得了獎品</p>
        </div>
      ) : scan ? (
        <div className={`offers-body ${preview ? 'has-preview' : ''}`}>
          <ul className="offers wide">
            {scan.prizes.map((prize) => (
              <PrizeCard
                key={prize.id}
                prize={prize}
                lockedReason={prize.lockedReason}
                dimmed={prize.lockedReason !== null}
                selected={prize.id === previewId}
              />
            ))}
          </ul>
          {preview && (
            <ConfirmWindow
              key={preview.id}
              title="要換這個嗎？"
              icon={prizeIcon(preview.iconKey)}
              name={preview.name}
              gold={scan.player.gold}
              price={preview.price}
            />
          )}
        </div>
      ) : catalog?.length === 0 ? (
        <p className="pixel-window px-moment">獎品準備中，請稍後再來。</p>
      ) : (
        <ul className="offers wide">
          {catalog?.map((prize) => (
            <PrizeCard key={prize.id} prize={prize} lockedReason={publicLock(prize)} dimmed={prize.stock <= 0} />
          ))}
        </ul>
      )}
    </PixelScreen>
  );
}
