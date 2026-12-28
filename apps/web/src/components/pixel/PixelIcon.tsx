import { useEffect, useRef } from 'react';

const TEXELS = 16;

interface PixelIconProps {
  /** An emoji, as the item, prize and skill icon tables hold them. */
  icon: string;
  /** Width in art pixels (--px). */
  size?: number;
}

/** Redraws an emoji on a 16 x 16 grid, so every icon matches the pixel look. */
export function PixelIcon({ icon, size = 16 }: PixelIconProps) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const g = ref.current?.getContext('2d', { willReadFrequently: true });
    if (!g) return;
    g.clearRect(0, 0, TEXELS, TEXELS);
    g.font = `${TEXELS - 3}px sans-serif`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(icon, TEXELS / 2, TEXELS / 2 + 1);
    // Hard edges and fewer colours
    const image = g.getImageData(0, 0, TEXELS, TEXELS);
    for (let i = 0; i < image.data.length; i += 4) {
      for (let k = 0; k < 3; k++) image.data[i + k] = Math.round(image.data[i + k] / 36) * 36;
      image.data[i + 3] = image.data[i + 3] > 110 ? 255 : 0;
    }
    g.putImageData(image, 0, 0);
  }, [icon]);

  return (
    <canvas
      ref={ref}
      width={TEXELS}
      height={TEXELS}
      className="pixel-icon"
      style={{ width: `calc(${size} * var(--px))`, height: `calc(${size} * var(--px))` }}
      aria-hidden="true"
    />
  );
}
