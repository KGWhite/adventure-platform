// The seeded demo cards as the credentials table returns them, for unit tests
// that run without a database.
const card = (value: string, id: string, displayName: string, maxHp: number, gold: number, merit: number) => ({
  value,
  type: 'QRCODE',
  enabled: true,
  adventurer: {
    id,
    displayName,
    level: 1,
    hp: maxHp,
    maxHp,
    gold,
    merit,
    currentRank: { name: 'Rank F' },
  },
});

export function demoCredentialTable() {
  const rows = [
    card('cred-demo-001', 'adv-aria', 'Aria', 100, 50, 20),
    card('cred-demo-002', 'adv-leon', 'Leon', 120, 100, 50),
    card('ADV-DEV-001-QR', 'adv-rookie', 'Rookie Adventurer', 100, 0, 0),
  ];
  return {
    rows,
    findUnique: async ({ where }: { where: { value: string } }) =>
      rows.find((row) => row.value === where.value) ?? null,
  };
}
