import type { PhysicalCard } from '../../types/card.js';
import { cardLink } from '../../utils/scanPayload.js';
import { CardQrCode } from './CardQrCode.js';
import './PrintSheet.css';

const KIND_LABEL = { player: '冒險者卡', action: '行動卡' };

/** Cards in bank card size (85.6 x 54 mm) with borders to cut along. */
export function PrintSheet({ cards }: { cards: PhysicalCard[] }) {
  return (
    <div className="print-sheet">
      {cards.map((card) => (
        <div className="print-card" key={`${card.kind}-${card.value}`}>
          <CardQrCode link={cardLink(card.kind, card.value)} className="print-card-qr" />
          <div className="print-card-text">
            <div className="print-card-kind">{KIND_LABEL[card.kind]}</div>
            <div className="print-card-title">{card.title}</div>
            {/* Typed at a station when the card cannot be read */}
            {card.kind === 'player' && <div className="print-card-number">{card.value}</div>}
          </div>
        </div>
      ))}
    </div>
  );
}
