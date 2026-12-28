import { useEffect, useState } from 'react';
import { useAuth } from '../context/AuthContext.js';
import { useViewport } from '../hooks/useViewport.js';
import { canAccess } from '../router/routeAccess.js';
import { useNavigation } from '../router/Router.js';
import type { Rank, User } from '../types/auth.js';
import { InventoryCard } from './adventurer/index.js';
import { drawCastle, drawHero, drawLand } from './pixel/art.js';
import { PixelScene } from './pixel/PixelScene.js';
import { textEms } from './pixel/textSize.js';
import './AdventurerView.css';

// The scene is shown at three screen pixels per art pixel
const SCALE = 3;
const SCENE_HEIGHT = 100;
const GROUND = 80;

export function AdventurerView() {
  const { user, token, apiUrl } = useAuth();
  const { navigate } = useNavigation();
  const viewport = useViewport();
  const [ranks, setRanks] = useState<Rank[]>([]);
  const [latest, setLatest] = useState<User | null>(null);
  const profile = (latest ?? user)?.adventurerProfile;

  useEffect(() => {
    fetch(`${apiUrl}/api/v1/ranks`)
      .then((res) => (res.ok ? res.json() : []))
      .then((data: Rank[]) => setRanks(data))
      .catch(() => {});
  }, [apiUrl]);

  // Merit and rank change at the stations, so read them again whenever the
  // adventurer comes back to this page
  useEffect(() => {
    const refresh = () => {
      if (document.visibilityState !== 'visible') return;
      fetch(`${apiUrl}/api/v1/auth/me`, { headers: { Authorization: `Bearer ${token}` } })
        .then((res) => (res.ok ? res.json() : null))
        .then((data: User | null) => data && setLatest(data))
        .catch(() => {});
    };
    refresh();
    document.addEventListener('visibilitychange', refresh);
    return () => document.removeEventListener('visibilitychange', refresh);
  }, [apiUrl, token]);

  const displayName = profile?.displayName || user?.username || '未登錄冒險者';
  const rank = profile?.currentRank;
  const rankCode = rank?.code || 'F';
  const merit = profile?.merit ?? 0;
  const credentials = profile?.credentials || [];

  const nextRank = rank ? ranks.find((r) => r.order === rank.order + 1) : undefined;
  const target = nextRank?.promotionThreshold;
  const isMaxRank = Boolean(rank && ranks.length > 0 && !nextRank);

  const sceneWidth = Math.ceil(viewport.width / SCALE);
  const middle = Math.round(sceneWidth / 2);
  const ems = textEms(displayName);
  const nameSize = ems <= 4 ? 48 : ems <= 6 ? 36 : 24;

  return (
    <div className="home">
      <div className="home-scene">
        <PixelScene
          width={sceneWidth}
          height={SCENE_HEIGHT}
          draw={(g) => {
            drawLand(g, sceneWidth, SCENE_HEIGHT, GROUND);
            drawCastle(g, middle - 5, GROUND);
            drawHero(g, middle - 35, GROUND, rankCode);
          }}
        />
      </div>

      <div className="home-windows">
        <section className="pixel-window">
          <div className="home-line top">
            <h1 className={`size-${nameSize}`}>{displayName}</h1>
            <span className="home-rank">{rankCode} 階</span>
          </div>
          <p className="home-line">
            <span>{merit} 功績</span>
            {target !== undefined && <span>目標 {target}</span>}
          </p>
          {target !== undefined && (
            <>
              <div
                className="home-bar"
                role="progressbar"
                aria-label="晉升進度"
                aria-valuenow={Math.min(merit, target)}
                aria-valuemin={0}
                aria-valuemax={target}
              >
                <div style={{ width: `${Math.min(100, (merit / target) * 100)}%` }} />
              </div>
              <p>
                {merit < target
                  ? `再 ${target - merit} 功績就能升 ${nextRank?.code} 階`
                  : `功績夠了！到公會櫃檯申請升 ${nextRank?.code} 階`}
              </p>
            </>
          )}
          {isMaxRank && <p>你已經是最高階的冒險者！</p>}
        </section>

        <nav className="pixel-window home-menu" aria-label="冒險者選單">
          <button type="button" onClick={() => navigate('/user/quests')}>
            看任務告示欄
          </button>
          {user && canAccess(user.role, '/guild') && (
            <button type="button" onClick={() => navigate('/guild')}>
              開啟公會終端機
            </button>
          )}
          <button type="button" onClick={() => navigate('/user/profile')}>
            看完整個人檔案
          </button>
        </nav>

        <InventoryCard apiUrl={apiUrl} playerId={profile?.id} />

        <section className="pixel-window">
          <h2>公會公告</h2>
          <p>帶冒險者證到公會櫃檯，就能接委託、領報酬。</p>
        </section>

        <section className="pixel-window">
          <h2>冒險者證</h2>
          {credentials.length > 0 ? (
            credentials.map((card) => (
              <p key={card.id} className="home-line">
                <span>
                  {card.type === 'QRCODE' ? 'QR Code' : card.type} {card.value}
                </span>
                <span>{card.enabled ? '使用中' : '已停用'}</span>
              </p>
            ))
          ) : (
            <p>還沒有冒險者證，請到公會櫃檯領取。</p>
          )}
          <p className="home-soft">帳號 {user?.username}</p>
        </section>
      </div>
    </div>
  );
}
