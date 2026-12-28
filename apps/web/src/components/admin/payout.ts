/** Same upper bound as the API accepts for one gold or merit payout. */
export const MAX_PAYOUT = 100_000;

export function isWholeNumber(value: string, min: number, max: number): boolean {
  const number = Number(value);
  return value.trim() !== '' && Number.isInteger(number) && number >= min && number <= max;
}
