import { randomBytes } from 'node:crypto';

/** Unguessable value for a new card; it is all a station needs to identify someone. */
export function newCardToken(): string {
  return randomBytes(12).toString('base64url');
}
