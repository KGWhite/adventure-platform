/** Identifies one payment, so the server charges a repeated request once. */
export function newRequestId(): string {
  // randomUUID needs HTTPS or localhost
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) {
    return crypto.randomUUID();
  }
  return `req-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}
