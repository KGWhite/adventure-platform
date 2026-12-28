import { useAuth } from '../context/AuthContext.js';
import { AdventurerPage, CredentialList } from './adventurer/index.js';

export function AdventurerProfileView() {
  const { user, logout } = useAuth();
  const profile = user?.adventurerProfile;
  const rank = profile?.currentRank;

  return (
    <AdventurerPage title="個人檔案">
      <section className="pixel-window">
        <h2>{profile?.displayName || user?.username || '未登錄冒險者'}</h2>
        <p className="home-line">
          <span>帳號</span>
          <span>{user?.username}</span>
        </p>
        <p className="home-line">
          <span>目前階級</span>
          <span>{rank?.code || 'F'} 階</span>
        </p>
        <p className="home-line">
          <span>階級順位</span>
          <span>第 {rank?.order ?? 1} 階</span>
        </p>
        <p className="home-line">
          <span>功績門檻</span>
          <span>{rank?.promotionThreshold ?? 0} 功績</span>
        </p>
      </section>

      <section className="pixel-window">
        <h2>冒險者證</h2>
        <CredentialList credentials={profile?.credentials ?? []} />
      </section>

      <section className="pixel-window home-soft">
        <h2>資料編號</h2>
        <p>使用者 {user?.id}</p>
        <p>冒險者 {profile?.id || '未建立'}</p>
      </section>

      <nav className="pixel-window home-menu" aria-label="帳號">
        <button type="button" onClick={logout}>
          登出
        </button>
      </nav>
    </AdventurerPage>
  );
}
