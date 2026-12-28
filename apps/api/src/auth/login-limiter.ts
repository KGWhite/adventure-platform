import { isIPv6 } from 'node:net';
import { HttpException, HttpStatus, Injectable } from '@nestjs/common';

const WINDOW_MS = 15 * 60_000;
export const MAX_FAILURES_PER_ACCOUNT = 10;
// Phones at the venue share one address, so this is much higher
export const MAX_FAILURES_PER_ADDRESS = 100;

interface Failures {
  count: number;
  expiresAt: number;
}

// One IPv6 client can use any address of its /64 network
function clientNetwork(address: string): string {
  if (!isIPv6(address) || address.includes('.')) return address;
  const [head, tail] = address.split('::');
  const groups = head ? head.split(':') : [];
  if (tail !== undefined) {
    const rest = tail ? tail.split(':') : [];
    groups.push(...Array<string>(8 - groups.length - rest.length).fill('0'), ...rest);
  }
  return groups.slice(0, 4).join(':');
}

/**
 * Slows down password guessing. Accounts are limited per address, so nobody
 * can lock an administrator out from somewhere else. Kept in API memory; a
 * restart clears it.
 */
@Injectable()
export class LoginLimiter {
  private readonly failures = new Map<string, Failures>();

  /**
   * Runs a password check. The attempt counts as failed until it succeeds, so sending
   * many at once does not get around the limit.
   */
  async guard<T>(username: string, address: string, check: () => Promise<T>): Promise<T> {
    this.removeExpired();
    const network = clientNetwork(address);
    const accountKey = JSON.stringify([network, username]);
    this.assertBelow(accountKey, MAX_FAILURES_PER_ACCOUNT);
    this.assertBelow(network, MAX_FAILURES_PER_ADDRESS);
    this.add(accountKey);
    this.add(network);

    try {
      const result = await check();
      this.failures.delete(accountKey);
      this.undo(network);
      return result;
    } catch (error) {
      // An outage is not a wrong password
      if (!(error instanceof HttpException) || error.getStatus() >= 500) {
        this.undo(accountKey);
        this.undo(network);
      }
      throw error;
    }
  }

  private assertBelow(key: string, limit: number) {
    const failures = this.failures.get(key);
    if (!failures || failures.count < limit) return;
    const minutes = Math.ceil((failures.expiresAt - Date.now()) / 60_000);
    throw new HttpException(
      {
        statusCode: HttpStatus.TOO_MANY_REQUESTS,
        code: 'TOO_MANY_LOGIN_ATTEMPTS',
        message: `密碼錯誤次數過多，請 ${minutes} 分鐘後再試。`,
      },
      HttpStatus.TOO_MANY_REQUESTS,
    );
  }

  private add(key: string) {
    const failures = this.failures.get(key);
    if (failures) failures.count += 1;
    else this.failures.set(key, { count: 1, expiresAt: Date.now() + WINDOW_MS });
  }

  private undo(key: string) {
    const failures = this.failures.get(key);
    if (failures) failures.count -= 1;
  }

  private removeExpired() {
    const now = Date.now();
    for (const [key, { expiresAt }] of this.failures) {
      if (expiresAt <= now) this.failures.delete(key);
    }
  }
}
