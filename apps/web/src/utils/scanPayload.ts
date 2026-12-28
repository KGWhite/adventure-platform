// A card carries a plain https link, so any phone can open it:
//   <card site>/c/player/<credential>   identity card
//   <card site>/c/action/<card value>   action card
// The site tells production cards and development cards apart.
const CARD_PATH = /^\/c\/(player|action)\/([^/]+)\/?$/;

// Cards written before links were introduced; still readable
const LEGACY_PLAYER_PREFIX = 'adventure://player/';
const LEGACY_CARD_PREFIX = 'adventure://card/';

export type ScanPayload =
  | { kind: 'player'; value: string }
  | { kind: 'card'; value: string }
  /** A card that belongs to another site, e.g. a development card in production */
  | { kind: 'foreign'; value: string }
  | { kind: 'raw'; value: string };

/** Site written on the cards: VITE_CARD_BASE_URL, or the site being used now. */
export function cardOrigin(): string {
  const configured = import.meta.env.VITE_CARD_BASE_URL;
  if (typeof configured === 'string' && configured.trim() !== '') {
    return new URL(configured.trim()).origin;
  }
  return window.location.origin;
}

/** False when cards would carry whatever address the site is opened on. */
export function isCardSiteConfigured(): boolean {
  return Boolean(import.meta.env.VITE_CARD_BASE_URL?.trim());
}

/** Content to write to an NFC tag or print as a QR code. */
export function cardLink(kind: 'player' | 'action', value: string): string {
  return `${cardOrigin()}/c/${kind}/${encodeURIComponent(value)}`;
}

/** Reads the path of a card link; null when it is not one. */
export function parseCardPath(path: string): { kind: 'player' | 'card'; value: string } | null {
  const match = CARD_PATH.exec(path);
  if (!match) return null;
  try {
    return { kind: match[1] === 'player' ? 'player' : 'card', value: decodeURIComponent(match[2]) };
  } catch {
    return null; // Malformed percent encoding
  }
}

/** Classifies a scanned QR / NFC payload as an identity card or an action card. */
export function parseScanPayload(raw: string): ScanPayload {
  const value = raw.trim();
  if (value.startsWith(LEGACY_PLAYER_PREFIX)) {
    return { kind: 'player', value: value.slice(LEGACY_PLAYER_PREFIX.length) };
  }
  if (value.startsWith(LEGACY_CARD_PREFIX)) {
    return { kind: 'card', value: value.slice(LEGACY_CARD_PREFIX.length) };
  }
  if (/^https?:\/\//i.test(value) && URL.canParse(value)) {
    const url = new URL(value);
    const card = parseCardPath(url.pathname);
    if (card) return url.origin === cardOrigin() ? card : { kind: 'foreign', value: url.host };
  }
  return { kind: 'raw', value };
}

const WRONG_CARD_FOR_IDENTITY = '這是行動卡，請出示冒險者卡。';
const WRONG_CARD_FOR_ACTION = '這是冒險者卡，請刷行動卡。';
const foreignCardMessage = (host: string) => `這張卡屬於另一個網站（${host}），不能在這裡使用。`;

/** Why a scanned payload cannot be used as an identity card, or null. */
export function identityCardProblem(payload: ScanPayload): string | null {
  if (payload.kind === 'card') return WRONG_CARD_FOR_IDENTITY;
  if (payload.kind === 'foreign') return foreignCardMessage(payload.value);
  return null;
}

/** Why a scanned payload cannot be used as an action card, or null. */
export function actionCardProblem(payload: ScanPayload): string | null {
  if (payload.kind === 'player') return WRONG_CARD_FOR_ACTION;
  if (payload.kind === 'foreign') return foreignCardMessage(payload.value);
  return null;
}
