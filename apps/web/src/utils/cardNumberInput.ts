/** Card numbers are case sensitive, so the phone keyboard must not "correct" them. */
export const CARD_NUMBER_INPUT = {
  type: 'text',
  placeholder: '卡號',
  'aria-label': '卡號',
  autoComplete: 'off',
  autoCorrect: 'off',
  autoCapitalize: 'none',
  spellCheck: false,
} as const;
