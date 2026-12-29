// Shown when the server's own message is not in Chinese
const MESSAGES: Record<string, string> = {
  CREDENTIAL_NOT_FOUND: '找不到這張卡的冒險者，請再刷一次，或找管理員確認。',
  CARD_NOT_FOUND: '找不到這張行動卡，請換一張。',
  CARD_DISABLED: '這張行動卡已停用，請換一張。',
  ITEM_NOT_AVAILABLE: '這項商品目前沒有販售。',
  INSUFFICIENT_GOLD: '金幣不足。',
  RANK_REQUIRED: '冒險者的階級不足。',
  ALREADY_OWNED: '冒險者已經有這項商品了。',
};

/** Message for a failed station request; some codes get their own instructions. */
export function stationErrorMessage(
  body: { code?: string; message?: unknown; statusCode?: number },
  fallback: string,
): string {
  if (body.code === 'CREDENTIAL_DISABLED') return '這張卡已停用，請找管理員補發。';
  if (body.code === 'DATABASE_UNAVAILABLE' || (body.statusCode === 500 && !body.code)) {
    return '系統暫時無法使用，請稍後再試。';
  }
  if (typeof body.message === 'string' && /\p{Script=Han}/u.test(body.message)) {
    return body.message.replace(/ ?Rank (\w+) ?/g, ' $1 階');
  }
  return MESSAGES[body.code ?? ''] ?? fallback;
}
