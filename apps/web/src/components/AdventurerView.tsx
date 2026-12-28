import { useEffect, useState } from 'react';
import { useAuth } from '../context/AuthContext.js';
import { useViewport } from '../hooks/useViewport.js';
import { canAccess } from '../router/routeAccess.js';
import { useNavigation } from '../router/Router.js';
import type { Rank, User } from '../types/auth.js';
import type { PromotionStatus } from '../types/promotion.js';
import { promotionStep } from '../utils/promotionStep.js';
import { CredentialList, InventoryCard } from './adventurer/index.js';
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
  const [promotion, setPromotion] = useState<PromotionStatus | null>(null);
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
      const headers = { Authorization: `Bearer ${token}` };
      fetch(`${apiUrl}/api/v1/auth/me`, { headers })
        .then((res) => (res.ok ? res.json() : null))
        .then((data: User | null) => data && setLatest(data))
        .catch(() => {});
      fetch(`${apiUrl}/api/v1/promotions/mine`, { headers })
        .then((res) => (res.ok ? res.json() : null))
        .then((data: PromotionStatus | null) => data && setPromotion(data))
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

  const nextRank = rank ? ranks.find((r) => r.order === rank.order + 1) : undefined;
  const target = nextRank?.promotionThreshold;
  const step = promotion && promotionStep(promotion, merit);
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
                {merit < target && `再 ${target - merit} 功績就能升 ${nextRank?.code} 階`}
                {step === 'TAKE_EXAM' && `功績夠了！到 Boss 站挑戰 ${nextRank?.code} 階晉升考核`}
                {step === 'APPLY' &&
                  `${promotion?.exam?.passed ? '通過考核了' : '功績夠了'}！到公會櫃檯申請升 ${nextRank?.code} 階`}
                {step === 'WAIT_FOR_REVIEW' && `已經申請升 ${nextRank?.code} 階，等公會審核`}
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
          <CredentialList credentials={profile?.credentials ?? []} />
          <p className="home-soft">帳號 {user?.username}</p>
        </section>
      </div>
    </div>
  );
}
