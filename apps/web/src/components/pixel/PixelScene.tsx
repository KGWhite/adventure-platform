import { useEffect, useRef } from 'react';
import './pixel.css';

interface PixelSceneProps {
  width: number;
  height: number;
  draw: (g: CanvasRenderingContext2D) => void;
  className?: string;
}

/** A decorative scene of width x height art pixels; CSS decides how large it is shown. */
export function PixelScene({ width, height, draw, className = '' }: PixelSceneProps) {
  const ref = useRef<HTMLCanvasElement>(null);

  // After every render
  useEffect(() => {
    const g = ref.current?.getContext('2d');
    if (!g) return;
    g.clearRect(0, 0, width, height);
    draw(g);
  });

  return (
    <canvas ref={ref} width={width} height={height} className={`pixel-scene ${className}`} aria-hidden="true" />
  );
}
