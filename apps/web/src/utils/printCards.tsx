import { createRoot, type Root } from 'react-dom/client';
import { flushSync } from 'react-dom';
import { PrintSheet } from '../components/admin/PrintSheet.js';
import type { PhysicalCard } from '../types/card.js';

const PRINTING_CLASS = 'printing-cards';

let root: Root | null = null;

function stopPrinting() {
  document.body.classList.remove(PRINTING_CLASS);
  root?.render(null);
}

/** Opens the print dialog with only the given cards on the page. */
export function printCards(cards: PhysicalCard[]) {
  if (!root) {
    const container = document.createElement('div');
    container.className = 'print-sheet-container';
    document.body.appendChild(container);
    root = createRoot(container);
  }
  const sheetRoot = root;
  flushSync(() => sheetRoot.render(<PrintSheet cards={cards} />));
  document.body.classList.add(PRINTING_CLASS);

  // window.print() returns before the page is captured on phones, so the sheet
  // stays until the next touch, which can only come after the dialog has closed
  document.addEventListener('pointerdown', stopPrinting, { once: true, capture: true });
  window.print();
}
