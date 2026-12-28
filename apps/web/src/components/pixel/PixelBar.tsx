interface PixelBarProps {
  value: number;
  max: number;
  tone?: 'gold' | 'life';
}

export function PixelBar({ value, max, tone = 'gold' }: PixelBarProps) {
  const share = max > 0 ? Math.min(100, Math.max(0, (value / max) * 100)) : 100;
  return (
    <div className={`pixel-bar ${tone}`} aria-hidden="true">
      <div style={{ width: `${share}%` }} />
    </div>
  );
}
