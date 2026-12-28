import type { ReactNode } from 'react';
import { useAuth } from '../../context/AuthContext.js';
import { useViewport } from '../../hooks/useViewport.js';
import { useNavigation } from '../../router/Router.js';
import { drawHero, drawLand } from '../pixel/art.js';
import { PixelScene } from '../pixel/PixelScene.js';
import '../AdventurerView.css';

const SCALE = 3;
const SCENE_HEIGHT = 66;
const GROUND = 50;

interface AdventurerPageProps {
  title: string;
  children: ReactNode;
}

/** A page under /user: title and adventurer outdoors, then windows. */
export function AdventurerPage({ title, children }: AdventurerPageProps) {
  const { user } = useAuth();
  const { navigate } = useNavigation();
  const width = Math.ceil(useViewport().width / SCALE);
  // The right edge of the column of windows
  const heroX = Math.round(width / 2 + Math.min(width / 2, 93)) - 24;

  return (
    <div className="home">
      <div className="home-scene short">
        <PixelScene
          width={width}
          height={SCENE_HEIGHT}
          draw={(g) => {
            drawLand(g, width, SCENE_HEIGHT, GROUND);
            drawHero(g, heroX, GROUND, user?.adventurerProfile?.currentRank?.code || 'F', 0, 2);
          }}
        />
        <h1 className="size-36">{title}</h1>
      </div>
      <div className="home-windows">
        {children}
        <nav className="pixel-window home-menu" aria-label="返回">
          <button type="button" onClick={() => navigate('/user')}>
            回首頁
          </button>
        </nav>
      </div>
    </div>
  );
}

/** Shown in place of the content when it could not be loaded. */
export function LoadFailed({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <section className="pixel-window home-menu" role="alert">
      <p>{message}</p>
      <button type="button" onClick={onRetry}>
        再試一次
      </button>
    </section>
  );
}
