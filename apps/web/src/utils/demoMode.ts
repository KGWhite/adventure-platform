/** Demo accounts and test cards exist only where the API seeds them (SEED_DEMO_DATA). */
export const DEMO_MODE = import.meta.env.DEV || import.meta.env.VITE_DEMO_LOGIN === 'true';

export const DEMO_CARDS = [
  { name: 'Aria', cred: 'cred-demo-001' },
  { name: 'Leon', cred: 'cred-demo-002' },
  { name: 'Rookie', cred: 'ADV-DEV-001-QR' },
];
