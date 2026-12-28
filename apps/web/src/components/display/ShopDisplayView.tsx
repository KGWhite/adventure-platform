import { useCallback, useEffect, useRef, useState } from 'react';
import { useGameEvents } from '../../hooks/useGameEvents.js';
import type { GameEvent } from '../../types/battle.js';
import type {
  EquipmentChangedData,
  ShopCatalog,
  ShopItem,
  ShopItemPreviewedData,
  ShopLockedReason,
  ShopOffer,
  ShopPurchaseCompletedData,
  ShopScanResponse,
} from '../../types/shop.js';
import { sfx } from '../../utils/audioEffects.js';
import { itemIcon, itemStatText } from '../../utils/itemIcons.js';
import { SHOP_LOCK_LABELS, relockOffers } from '../../utils/shopOffers.js';
import { rankLabel } from '../../utils/rankLabel.js';
import { drawHero } from '../pixel/art.js';
import { PixelIcon } from '../pixel/PixelIcon.js';
import { PixelScreen } from '../pixel/PixelScreen.js';
import { ConfirmWindow, GoldChange } from './GoldWindows.js';
import './ShopDisplayView.css';

type DisplayState = 'IDLE' | 'WELCOME' | 'BROWSING' | 'PURCHASED';

const IDLE_AFTER_MS = 60_000;
const PURCHASE_SHOWCASE_MS = 8_000;
const EQUIP_TOAST_MS = 4_000;

interface OfferCardProps {
  item: ShopItem;
  lockedReason: ShopLockedReason | null;
  dimmed?: boolean;
  selected?: boolean;
}

function OfferCard({ item, lockedReason, dimmed = false, selected = false }: OfferCardProps) {
  return (
    <li className={`offer pixel-window ${dimmed ? 'locked' : ''} ${selected ? 'selected' : ''}`}>
      <PixelIcon icon={itemIcon(item.iconKey, item.type)} size={24} />
      <span>{item.name}</span>
      <span className="px-6 px-soft">{itemStatText(item)}</span>
      <span className="px-gold">{item.price} 金幣</span>
      {lockedReason && (
        <span className="offer-lock px-6">
          {lockedReason === 'RANK_REQUIRED' && item.requiredRank
            ? `需要 ${rankLabel(item.requiredRank.name)}`
            : SHOP_LOCK_LABELS[lockedReason]}
        </span>
      )}
    </li>
  );
}

interface Customer {
  id: string;
  name: string;
  rank: string;
  gold: number;
}

// nodeId is set when the follow-mode /display shows this screen; otherwise
// the node comes from the URL (/display/shop-01)
export function ShopDisplayView({ nodeId }: { nodeId?: string } = {}) {
  const displayIdMatch = window.location.pathname.match(/^\/display\/([^/]+)/);
  const displayId = nodeId ?? (displayIdMatch ? displayIdMatch[1] : 'shop-01');

  const [catalog, setCatalog] = useState<ShopCatalog | null>(null);
  const [displayState, setDisplayState] = useState<DisplayState>('IDLE');
  const [customer, setCustomer] = useState<Customer | null>(null);
  const [purchase, setPurchase] = useState<ShopPurchaseCompletedData | null>(null);
  const [goldFrom, setGoldFrom] = useState<number | null>(null);
  const [equipToast, setEquipToast] = useState<EquipmentChangedData | null>(null);
  // The adventurer's offers as the shopkeeper's phone shows them
  const [offers, setOffers] = useState<ShopOffer[]>([]);
  const [previewId, setPreviewId] = useState<string | null>(null);
  const offersRef = useRef<ShopOffer[]>([]);
  const [audioEnabled, setAudioEnabled] = useState(true);

  const idleTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const showcaseTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const loadCatalog = useCallback(() => {
    fetch(`/api/v1/shops/${displayId}`)
      .then((res) => (res.ok ? res.json() : null))
      .then((data: ShopCatalog | null) => data && setCatalog(data))
      .catch(() => {});
  }, [displayId]);

  useEffect(() => {
    loadCatalog();
  }, [loadCatalog]);

  useEffect(() => {
    sfx.enabled = audioEnabled;
  }, [audioEnabled]);

  useEffect(
    () => () => {
      [idleTimerRef, showcaseTimerRef, toastTimerRef].forEach((ref) => {
        if (ref.current) clearTimeout(ref.current);
      });
    },
    [],
  );

  const showOffers = (next: ShopOffer[]) => {
    offersRef.current = next;
    setOffers(next);
  };

  const backToIdle = () => {
    if (idleTimerRef.current) clearTimeout(idleTimerRef.current);
    if (showcaseTimerRef.current) clearTimeout(showcaseTimerRef.current);
    setDisplayState('IDLE');
    setCustomer(null);
    setPurchase(null);
    setEquipToast(null);
    setPreviewId(null);
    showOffers([]);
  };

  const scheduleIdle = () => {
    if (idleTimerRef.current) clearTimeout(idleTimerRef.current);
    idleTimerRef.current = setTimeout(backToIdle, IDLE_AFTER_MS);
  };

  const handleGameEvent = (event: GameEvent) => {
    switch (event.type) {
      case 'player.scanned': {
        const p = event.data.player;
        if (showcaseTimerRef.current) clearTimeout(showcaseTimerRef.current);
        setCustomer({ id: p.id, name: p.name, rank: p.rank, gold: p.gold });
        setPurchase(null);
        setDisplayState('WELCOME');
        sfx.playScan();
        scheduleIdle();
        break;
      }

      case 'shop.scanned': {
        const data = event.data as ShopScanResponse;
        if (showcaseTimerRef.current) clearTimeout(showcaseTimerRef.current);
        setCustomer({
          id: data.player.id,
          name: data.player.name,
          rank: data.player.rank.name,
          gold: data.player.gold,
        });
        showOffers(data.items);
        setPreviewId(null);
        setPurchase(null);
        setDisplayState('BROWSING');
        scheduleIdle();
        break;
      }

      case 'shop.item_previewed': {
        setPreviewId((event.data as ShopItemPreviewedData).itemId);
        scheduleIdle();
        break;
      }

      case 'shop.purchase_completed': {
        const data = event.data as ShopPurchaseCompletedData;
        setGoldFrom(data.goldAfter + data.price);
        setCustomer((prev) => ({
          id: data.playerId,
          name: data.playerName,
          rank: prev?.rank ?? 'F',
          gold: data.goldAfter,
        }));
        showOffers(relockOffers(offersRef.current, data.goldAfter, data.item.id));
        setPreviewId(null);
        setPurchase(data);
        setDisplayState('PURCHASED');
        sfx.playVictory();
        if (showcaseTimerRef.current) clearTimeout(showcaseTimerRef.current);
        showcaseTimerRef.current = setTimeout(
          () => setDisplayState(offersRef.current.length > 0 ? 'BROWSING' : 'WELCOME'),
          PURCHASE_SHOWCASE_MS,
        );
        scheduleIdle();
        break;
      }

      case 'shops.changed': {
        loadCatalog();
        break;
      }

      // Changes made while disconnected were missed
      case 'screen.snapshot': {
        backToIdle();
        loadCatalog();
        break;
      }

      case 'station.cleared': {
        backToIdle();
        break;
      }

      case 'equipment.changed': {
        setEquipToast(event.data as EquipmentChangedData);
        if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
        toastTimerRef.current = setTimeout(() => setEquipToast(null), EQUIP_TOAST_MS);
        scheduleIdle();
        break;
      }
    }
  };

  const { connected } = useGameEvents(displayId, handleGameEvent);
  const preview = offers.find((offer) => offer.itemId === previewId) ?? null;

  return (
    <PixelScreen
      title={
        displayState === 'PURCHASED'
          ? '買到了！'
          : displayState === 'IDLE' || !customer
            ? (catalog?.name ?? '冒險者商店')
            : `歡迎，${customer.name}！`
      }
      hint={
        equipToast ? (
          <span className="px-gold">
            {equipToast.equippedItem ? `已裝備 ${equipToast.equippedItem.name}` : '已卸下裝備'}
            ，攻擊 {equipToast.attack} 防禦 {equipToast.defense}
          </span>
        ) : displayState === 'IDLE' ? (
          '看中想要的商品，請告訴店員並出示冒險者卡。'
        ) : (
          customer && displayState !== 'PURCHASED' && <span className="px-gold">你有 {customer.gold} 金幣</span>
        )
      }
      connected={connected}
      audio={{ enabled: audioEnabled, onToggle: () => setAudioEnabled(!audioEnabled) }}
      draw={(g, { width, ground }) => {
        const rank = (customer?.rank ?? 'F').replace(/^Rank /, '');
        if (displayState === 'PURCHASED') {
          drawHero(g, Math.max(40, Math.round(width / 2) - 180), ground, rank, 0, 4);
          return;
        }
        // The confirmation window needs the room
        if (preview) return;
        // The shopkeeper, and the customer once their card is read
        drawHero(g, width - 60, ground, 'A', 1);
        if (customer) drawHero(g, width - 130, ground, rank);
      }}
    >
      {/* The whole catalog, so adventurers can pick before showing their card */}
      {displayState === 'IDLE' && (
        <ul className="offers">
          {catalog?.items.map((item) => (
            <OfferCard key={item.itemId} item={item} lockedReason={item.requiredRank ? 'RANK_REQUIRED' : null} />
          ))}
        </ul>
      )}

      {displayState === 'WELCOME' && customer && (
        <div className="pixel-window px-moment">
          <PixelIcon icon="🪙" size={32} />
          <p className="px-12 px-gold">{customer.gold} 金幣</p>
          <p>挑選你喜歡的裝備吧</p>
        </div>
      )}

      {displayState === 'BROWSING' && customer && (
        <div className={`offers-body ${preview ? 'has-preview' : ''}`}>
          <ul className="offers">
            {offers.map((offer) => (
              <OfferCard
                key={offer.itemId}
                item={offer}
                lockedReason={offer.lockedReason}
                dimmed={!offer.purchasable}
                selected={offer.itemId === previewId}
              />
            ))}
          </ul>
          {preview && (
            <ConfirmWindow
              key={preview.itemId}
              title="要買這個嗎？"
              icon={itemIcon(preview.iconKey, preview.type)}
              name={preview.name}
              detail={itemStatText(preview)}
              gold={customer.gold}
              price={preview.price}
            />
          )}
        </div>
      )}

      {displayState === 'PURCHASED' && purchase && (
        <div className="pixel-window px-moment">
          <PixelIcon icon={itemIcon(purchase.item.iconKey, purchase.item.type)} size={48} />
          <p className="px-12">{purchase.item.name}</p>
          <p className="px-soft">{itemStatText(purchase.item)}</p>
          <GoldChange from={goldFrom ?? purchase.goldAfter + purchase.price} to={purchase.goldAfter} />
          <p>{purchase.playerName} 獲得了新裝備</p>
        </div>
      )}
    </PixelScreen>
  );
}
