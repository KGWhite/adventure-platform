import { getJwtSecret } from './jwt-secret.js';

const EXAMPLE = 'adventure-platform-jwt-secret-mvp-key-2026';
const OWN = 'a'.repeat(32);

describe('getJwtSecret', () => {
  it.each([undefined, '', ' ', EXAMPLE, ` ${EXAMPLE} `, 'a'.repeat(31)])(
    'refuses to start with %j',
    (JWT_SECRET) => {
      expect(() => getJwtSecret({ JWT_SECRET })).toThrow('JWT_SECRET');
      expect(() => getJwtSecret({ JWT_SECRET, SEED_DEMO_DATA: 'false' })).toThrow('JWT_SECRET');
    },
  );

  it('uses a private secret', () => {
    expect(getJwtSecret({ JWT_SECRET: OWN })).toBe(OWN);
  });

  it('allows the example secret with demo data', () => {
    expect(getJwtSecret({ SEED_DEMO_DATA: 'true' })).toBe(EXAMPLE);
  });
});
