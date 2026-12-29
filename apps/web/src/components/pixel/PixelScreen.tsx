import type { CSSProperties, ReactNode } from 'react';
import { useViewport } from '../../hooks/useViewport.js';
import { drawLand, rect } from './art.js';
import { PixelScene } from './PixelScene.js';
import './PixelScreen.css';

const FOOT = 34;

export interface Stage {
  width: number;
  ground: number;
}

interface PixelScreenProps {
  title: ReactNode;
  /** One line on the ground, or the screen's own controls. */
  hint?: ReactNode;
  connected?: boolean;
  audio?: { enabled: boolean; onToggle: () => void };
  sunset?: boolean;
  /** Underground: no scenery, and more room for the content. */
  dark?: boolean;
  /** Draws figures into the scenery; the numbers are art pixels. */
  draw?: (g: CanvasRenderingContext2D, stage: Stage) => void;
  className?: string;
  children?: ReactNode;
}

/** A big screen in the pixel world: title in the sky, windows, a hint on the ground. */
export function PixelScreen({
  title,
  hint,
  connected = true,
  audio,
  sunset = false,
  dark = false,
  draw,
  className = '',
  children,
}: PixelScreenProps) {
  const viewport = useViewport();
  const portrait = viewport.height > viewport.width;
  // One art pixel is 4px at 1920x1080 and never too small to read on a phone
  const px = Math.max(
    2,
    portrait
      ? Math.min(viewport.width / 270, viewport.height / 480)
      : Math.min(viewport.width / 480, viewport.height / 270),
  );
  const width = Math.ceil(viewport.width / px);
  const height = Math.ceil(viewport.height / px);
  const ground = height - FOOT;

  return (
    <div
      className={`pixel-screen ${dark ? 'dark' : ''} ${className}`}
      style={{ '--px': `${px}px`, '--w': width } as CSSProperties}
    >
      <PixelScene
        width={width}
        height={height}
        className="pixel-screen-scene"
        draw={(g) => {
          if (dark) rect(g, '#14121f', 0, 0, width, height);
          else drawLand(g, width, height, ground, sunset);
          draw?.(g, { width, ground });
        }}
      />
      <header className="pixel-screen-head">
        <h1>{title}</h1>
        {audio && (
          <button type="button" onClick={audio.onToggle} aria-pressed={audio.enabled}>
            音效{audio.enabled ? '開' : '關'}
          </button>
        )}
      </header>
      <main className="pixel-screen-main">{children}</main>
      <footer className="pixel-screen-foot">
        {connected ? hint : <span className="px-gold">重新連線中，請稍候。</span>}
      </footer>
    </div>
  );
}
