import { PixelIcon } from '../pixel/PixelIcon.js';

/** Gold before and after paying. */
export function GoldChange({ from, to }: { from: number; to: number }) {
  return (
    <p className="px-value px-gold">
      <PixelIcon icon="🪙" size={12} />
      {from}
      <span className="gold-arrow" aria-label="變成" />
      <span className="px-12">{to}</span>
    </p>
  );
}

interface ConfirmWindowProps {
  title: string;
  icon: string;
  name: string;
  detail?: string;
  gold: number;
  price: number;
}

/** What the staff member is about to confirm on their phone. */
export function ConfirmWindow({ title, icon, name, detail, gold, price }: ConfirmWindowProps) {
  return (
    <aside className="pixel-window offer-preview">
      <p className="px-gold">{title}</p>
      <PixelIcon icon={icon} size={48} />
      <p className="px-12">{name}</p>
      {detail && <p className="px-soft">{detail}</p>}
      <p>{price} 金幣</p>
      <GoldChange from={gold} to={gold - price} />
    </aside>
  );
}
