import { UnauthorizedException } from '@nestjs/common';
import {
  LoginLimiter,
  MAX_FAILURES_PER_ACCOUNT,
  MAX_FAILURES_PER_ADDRESS,
} from './login-limiter.js';

const HOME = '203.0.113.7';

describe('LoginLimiter', () => {
  let limiter: LoginLimiter;

  const fail = (username: string, address = HOME) =>
    limiter
      .guard(username, address, () => Promise.reject(new UnauthorizedException('wrong password')))
      .catch((error) => error.message as string);
  const succeed = (username: string, address = HOME) =>
    limiter.guard(username, address, () => Promise.resolve('ok'));
  const failTimes = async (times: number, username: string, address?: string) => {
    for (let i = 0; i < times; i += 1) await fail(username, address);
  };

  beforeEach(() => {
    vi.useFakeTimers();
    limiter = new LoginLimiter();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('refuses even the right password after too many failures, then allows it again', async () => {
    await failTimes(MAX_FAILURES_PER_ACCOUNT, 'admin');
    await expect(succeed('admin')).rejects.toMatchObject({ status: 429 });

    vi.advanceTimersByTime(15 * 60_000);
    await expect(succeed('admin')).resolves.toBe('ok');
  });

  it('does not lock the account for other addresses or other accounts', async () => {
    await failTimes(MAX_FAILURES_PER_ACCOUNT, 'admin');

    await expect(succeed('admin', '198.51.100.1')).resolves.toBe('ok');
    await expect(succeed('staff')).resolves.toBe('ok');
  });

  it('starts over after a successful login', async () => {
    await failTimes(MAX_FAILURES_PER_ACCOUNT - 1, 'admin');
    await succeed('admin');
    await failTimes(MAX_FAILURES_PER_ACCOUNT - 1, 'admin');

    await expect(succeed('admin')).resolves.toBe('ok');
  });

  it('counts attempts sent at the same time', async () => {
    const results = await Promise.all(
      Array.from({ length: MAX_FAILURES_PER_ACCOUNT + 5 }, () => fail('admin')),
    );
    expect(results.filter((message) => message === 'wrong password')).toHaveLength(
      MAX_FAILURES_PER_ACCOUNT,
    );
  });

  it('limits one address trying many accounts, but not successful logins', async () => {
    for (let i = 0; i < MAX_FAILURES_PER_ADDRESS * 2; i += 1) await succeed(`kid-${i}`);
    for (let i = 0; i < MAX_FAILURES_PER_ADDRESS; i += 1) await fail(`user-${i}`);

    await expect(succeed('admin')).rejects.toMatchObject({ status: 429 });
  });

  it('does not count attempts that failed because of an outage', async () => {
    for (let i = 0; i < MAX_FAILURES_PER_ADDRESS; i += 1) {
      await limiter
        .guard('admin', HOME, () => Promise.reject(new Error('database is down')))
        .catch(() => undefined);
    }

    await expect(succeed('admin')).resolves.toBe('ok');
  });

  it('treats an IPv6 /64 network as one address', async () => {
    await failTimes(MAX_FAILURES_PER_ACCOUNT, 'admin', '2001:db8::1');

    await expect(succeed('admin', '2001:db8:0:0:ffff::2')).rejects.toMatchObject({ status: 429 });
    await expect(succeed('admin', '2001:db8:0:1::1')).resolves.toBe('ok');
  });

  it('keeps IPv4 clients apart when they arrive as IPv6', async () => {
    await failTimes(MAX_FAILURES_PER_ACCOUNT, 'admin', '::ffff:203.0.113.7');

    await expect(succeed('admin', '::ffff:203.0.113.8')).resolves.toBe('ok');
  });
});
