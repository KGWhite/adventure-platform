/** Published in .env.example, so anyone could sign an admin token with it. */
const EXAMPLE_SECRET = 'adventure-platform-jwt-secret-mvp-key-2026';
const MIN_LENGTH = 32;

/**
 * Secret that signs login tokens. The API refuses to start without a private
 * one, except with demo data (whose passwords are public anyway) and in tests.
 */
export function getJwtSecret(env: NodeJS.ProcessEnv = process.env): string {
  const secret = env.JWT_SECRET?.trim() || EXAMPLE_SECRET;
  const isDevelopment = env.SEED_DEMO_DATA === 'true' || env.NODE_ENV === 'test';
  if (!isDevelopment && (secret === EXAMPLE_SECRET || secret.length < MIN_LENGTH)) {
    throw new Error(
      `JWT_SECRET must be your own random value of at least ${MIN_LENGTH} characters, ` +
        'for example from "openssl rand -hex 32". For local development set SEED_DEMO_DATA=true instead.',
    );
  }
  return secret;
}
