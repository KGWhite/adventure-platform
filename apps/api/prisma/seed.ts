import { ActionCardType, CredentialType, ItemType, type Prisma, PrismaClient, Role } from '@prisma/client';
import bcryptjs from 'bcryptjs';

const prisma = new PrismaClient();

// The API container runs this script on every start, so accounts are only
// ever created here: existing passwords and player progress stay untouched.
const seedDemoData = process.env.SEED_DEMO_DATA === 'true';

async function main() {
  console.log('Seeding initial adventurer ranks (F through S)...');

  // Exam settings are managed in the admin console: only set them on creation
  const defaultRanks = [
    { code: 'F', name: 'Rank F', order: 1, promotionThreshold: 0 },
    { code: 'E', name: 'Rank E', order: 2, promotionThreshold: 100, examHp: 150 },
    { code: 'D', name: 'Rank D', order: 3, promotionThreshold: 300, examHp: 250 },
    { code: 'C', name: 'Rank C', order: 4, promotionThreshold: 600, examHp: 300 },
    { code: 'B', name: 'Rank B', order: 5, promotionThreshold: 1000, examHp: 350 },
    { code: 'A', name: 'Rank A', order: 6, promotionThreshold: 1500, examHp: 400 },
    { code: 'S', name: 'Rank S', order: 7, promotionThreshold: 2500, examHp: 500 },
  ];

  const createdRanks: Record<string, { id: string; code: string }> = {};

  for (const rankData of defaultRanks) {
    const rank = await prisma.rank.upsert({
      where: { code: rankData.code },
      update: {
        name: rankData.name,
        order: rankData.order,
        promotionThreshold: rankData.promotionThreshold,
      },
      create: rankData,
    });
    createdRanks[rank.code] = rank;
  }

  const rankF = createdRanks['F'];

  if (seedDemoData) {
    await seedDemoAccounts(rankF.id);
    await seedDemoPrizes();
  }
  await ensureAdminAccount();

  // 6. Bosses are tuned in the admin console: only create them, never reset edits
  const bosses = [
    {
      id: 'boss-01',
      name: 'Black Knight',
      maxHp: 150,
      attackPower: 15,
      rewardGold: 30,
      rewardMerit: 5,
      trophy: 'Black Knight Medal',
    },
    { id: 'slime', name: '史萊姆', maxHp: 60, attackPower: 6, rewardGold: 10, rewardMerit: 0, mazeOnly: true },
    {
      id: 'dungeon-king',
      name: '地城之王',
      maxHp: 220,
      attackPower: 15,
      rewardGold: 120,
      rewardMerit: 20,
      mazeOnly: true,
    },
  ];
  for (const boss of bosses) {
    await prisma.boss.upsert({ where: { id: boss.id }, update: {}, create: { ...boss, hp: boss.maxHp } });
  }
  if (seedDemoData) await seedDemoMaze();

  // Quests are managed in the admin console: only create them, never reset edits
  // 7. Starter Quest Skeleton (Rank F)
  await prisma.quest.upsert({
    where: { id: 'quest-starter-001' },
    update: {},
    create: {
      id: 'quest-starter-001',
      title: '公會新手報到',
      description: '到公會櫃檯出示冒險者卡，完成報到。',
      objectiveType: 'staff_confirm',
      staffNote: '冒險者已拿到自己的冒險者卡，並能說出自己的稱號。',
      perPersonLimit: 1,
      requiredRankId: rankF.id,
      meritReward: 50,
      rewardGold: 30,
      rewardMerit: 50,
      enabled: true,
    },
  });

  // 7b. Vertical Slice Demo Quest: Defeat the Black Knight
  await prisma.quest.upsert({
    where: { id: 'quest-defeat-black-knight' },
    update: {},
    create: {
      id: 'quest-defeat-black-knight',
      title: '討伐黑騎士',
      description: '前往 Boss 之間，擊敗作惡多端的黑騎士，證明冒險者的實力。',
      objectiveType: 'defeat_boss',
      targetId: 'boss-01',
      targetCount: 1,
      perPersonLimit: 5,
      rewardGold: 100,
      rewardMerit: 30,
      meritReward: 30,
      requiredRankId: rankF.id,
      enabled: true,
    },
  });

  // 8. Reward Skeleton (Extensible demonstration, no execution logic)
  await prisma.reward.upsert({
    where: { id: 'reward-starter-001' },
    update: {
      name: 'Guild Welcome Badge',
      description: 'A starter commemorative badge presented to newly registered guild adventurers.',
      type: 'virtual_item',
      config: { icon: 'badge-bronze', rarity: 'common' },
      enabled: true,
    },
    create: {
      id: 'reward-starter-001',
      name: 'Guild Welcome Badge',
      description: 'A starter commemorative badge presented to newly registered guild adventurers.',
      type: 'virtual_item',
      config: { icon: 'badge-bronze', rarity: 'common' },
      enabled: true,
    },
  });

  // 9. Shop + Equipment Vertical Slice: shop-01 catalogue. Managed in the admin
  // console like quests: only create it, never reset edits
  const rankE = createdRanks['E'];
  const shopItems = [
    {
      item: {
        id: 'item-wooden-sword',
        name: '木劍',
        description: '新手冒險者的第一把劍，輕巧好揮。',
        type: ItemType.WEAPON,
        attack: 3,
        defense: 0,
        iconKey: 'sword-wood',
      },
      price: 30,
      requiredRankId: null,
      sortOrder: 1,
    },
    {
      item: {
        id: 'item-iron-sword',
        name: '鐵劍',
        description: '公會鐵匠打造的制式長劍，需 E 階以上才可購買。',
        type: ItemType.WEAPON,
        attack: 8,
        defense: 0,
        iconKey: 'sword-iron',
      },
      price: 100,
      requiredRankId: rankE.id,
      sortOrder: 2,
    },
    {
      item: {
        id: 'item-leather-armor',
        name: '皮甲',
        description: '以鞣製皮革縫製的輕甲，能減輕敵人的攻擊。',
        type: ItemType.ARMOR,
        attack: 0,
        defense: 3,
        iconKey: 'armor-leather',
      },
      price: 40,
      requiredRankId: null,
      sortOrder: 3,
    },
    {
      item: {
        id: 'item-chain-mail',
        name: '鎖子甲',
        description: '由鐵環編織而成的護甲，需 E 階以上才可購買。',
        type: ItemType.ARMOR,
        attack: 0,
        defense: 6,
        iconKey: 'armor-chain',
      },
      price: 120,
      requiredRankId: rankE.id,
      sortOrder: 4,
    },
  ];

  await prisma.shop.upsert({
    where: { id: 'shop-01' },
    update: {},
    create: { id: 'shop-01', name: '冒險者商店', enabled: true },
  });

  for (const entry of shopItems) {
    const { id, ...itemData } = entry.item;
    await prisma.item.upsert({
      where: { id },
      update: {},
      create: { id, ...itemData, enabled: true },
    });

    await prisma.shopItem.upsert({
      where: { shopId_itemId: { shopId: 'shop-01', itemId: id } },
      update: {},
      create: {
        shopId: 'shop-01',
        itemId: id,
        price: entry.price,
        requiredRankId: entry.requiredRankId,
        sortOrder: entry.sortOrder,
        enabled: true,
      },
    });
  }

  // 10. Action Card Battle Vertical Slice: shared venue action cards
  const actionCardLabels: Record<ActionCardType, string> = {
    [ActionCardType.STRIKE]: '攻擊卡',
    [ActionCardType.FIRE]: '火之卡',
    [ActionCardType.WATER]: '水之卡',
    [ActionCardType.WIND]: '風之卡',
  };

  for (const type of Object.values(ActionCardType)) {
    for (let n = 1; n <= 3; n++) {
      const value = `card-${type.toLowerCase()}-${String(n).padStart(3, '0')}`;
      const label = `${actionCardLabels[type]} #${n}`;
      await prisma.actionCard.upsert({
        where: { value },
        update: { type, label, enabled: true },
        create: { value, type, label, enabled: true },
      });
    }
  }

  console.log('Seed completed successfully.');
}

/** Development only: well-known passwords and card values are in this file. */
async function seedDemoAccounts(rankId: string) {
  console.log('Seeding demo accounts, adventurers and credentials...');
  const passwordHash = bcryptjs.hashSync('adventurer123', 10);

  const operators = [
    { username: 'admin', password: 'admin123', role: Role.ADMIN, isGuildManager: false },
    // Operates world nodes from /staff; no adventurer profile
    { username: 'staff', password: 'staff123', role: Role.STAFF, isGuildManager: true },
  ];
  for (const { username, password, ...account } of operators) {
    await prisma.user.upsert({
      where: { username },
      update: {},
      create: { username, passwordHash: bcryptjs.hashSync(password, 10), ...account },
    });
  }

  // Levels follow merit (see src/progression/levels.ts): 20 -> Lv2, 50 -> Lv3
  const adventurers = [
    {
      username: 'adventurer',
      profile: { displayName: 'Rookie Adventurer', level: 1, hp: 100, gold: 0, merit: 0 },
      credentials: [
        { type: CredentialType.QRCODE, value: 'ADV-DEV-001-QR' },
        { type: CredentialType.NFC, value: 'ADV-DEV-001-NFC' },
      ],
    },
    {
      username: 'aria',
      profile: { displayName: 'Aria', level: 2, hp: 100, gold: 50, merit: 20 },
      credentials: [{ type: CredentialType.QRCODE, value: 'cred-demo-001' }],
    },
    {
      username: 'leon',
      profile: { displayName: 'Leon', level: 3, hp: 120, gold: 100, merit: 50 },
      credentials: [{ type: CredentialType.QRCODE, value: 'cred-demo-002' }],
    },
  ];
  for (const { username, profile, credentials } of adventurers) {
    const user = await prisma.user.upsert({
      where: { username },
      update: {},
      create: { username, passwordHash, role: Role.USER },
    });
    const { id: adventurerId } = await prisma.adventurerProfile.upsert({
      where: { userId: user.id },
      update: {},
      create: {
        ...profile,
        userId: user.id,
        currentRankId: rankId,
        lastSeenLevel: profile.level,
        maxHp: profile.hp,
        goldLedgerEntries: {
          create: {
            amount: profile.gold,
            balanceAfter: profile.gold,
            sourceType: 'OPENING_BALANCE',
            sourceId: user.id,
          },
        },
      },
    });
    for (const credential of credentials) {
      await prisma.credential.upsert({
        where: { value: credential.value },
        update: {},
        create: { ...credential, adventurerId },
      });
    }
  }
}

/** Real prizes depend on the venue, so only development gets examples. */
async function seedDemoPrizes() {
  const prizes = [
    { id: 'prize-demo-sticker', name: '冒險貼紙', iconKey: 'sticker', price: 150, stock: 50 },
    { id: 'prize-demo-badge', name: '公會徽章', iconKey: 'badge', price: 400, stock: 20 },
    { id: 'prize-demo-plush', name: '小龍玩偶', iconKey: 'toy', price: 900, stock: 3 },
  ];
  for (const [index, prize] of prizes.entries()) {
    await prisma.prize.upsert({
      where: { id: prize.id },
      update: {},
      create: { ...prize, sortOrder: index + 1 },
    });
  }
}

/** A maze whose places are set up at the venue. */
async function seedDemoMaze() {
  const places: Prisma.MazePlaceCreateWithoutMazeInput[] = [
    { name: '風之鎮', story: '鎮長說，有怪物擋住了往王城的路。', event: 'STORY', sortOrder: 0 },
    { name: '廢棄礦坑', story: '礦車後面好像藏著什麼。', event: 'CHEST', gold: 20, sortOrder: 1 },
    {
      name: '迷霧森林',
      story: '草叢裡傳來黏黏的聲音。',
      event: 'ENEMY',
      boss: { connect: { id: 'slime' } },
      sortOrder: 2,
    },
    {
      name: '王城',
      story: '城門慢慢打開了。',
      event: 'KING',
      boss: { connect: { id: 'dungeon-king' } },
      sortOrder: 3,
    },
  ];
  await prisma.maze.upsert({
    where: { id: 'maze-demo' },
    update: {},
    create: {
      id: 'maze-demo',
      name: '王城遠征',
      story: '走遍四個地點，打敗地城之王。',
      places: { create: places },
    },
  });
  await prisma.maze.upsert({
    where: { id: 'maze-demo-screen' },
    update: {},
    create: {
      id: 'maze-demo-screen',
      name: '史萊姆地下城',
      story: '地下城的深處，有一位戴著王冠的王。',
      kingLast: false,
      mode: 'SCREEN',
      mapId: 'dungeon',
      keepHp: true,
      places: {
        create: [
          { name: '舊木箱', story: '箱子上積了厚厚的灰塵。', event: 'CHEST', gold: 20, sortOrder: 0 },
          {
            name: '史萊姆的窩',
            story: '地上黏黏的。',
            event: 'ENEMY',
            boss: { connect: { id: 'slime' } },
            sortOrder: 1,
          },
          { name: '牆上的字', story: '「王在最深的房間裡。」', event: 'STORY', sortOrder: 2 },
          {
            name: '奇怪的房間',
            story: '門上畫著一個大大的問號。',
            event: 'SURPRISE',
            gold: 15,
            surprises: ['BOXES', 'ACTION', 'RPS', 'RIDDLE'],
            sortOrder: 3,
          },
          {
            name: '王的房間',
            story: '紅地毯的盡頭，王站了起來。',
            event: 'KING',
            boss: { connect: { id: 'dungeon-king' } },
            sortOrder: 4,
          },
        ],
      },
    },
  });
}

/** Creates the first administrator from the environment when there is none. */
async function ensureAdminAccount() {
  if (await prisma.user.findFirst({ where: { role: Role.ADMIN } })) return;

  const username = process.env.ADMIN_USERNAME || 'admin';
  const password = process.env.ADMIN_PASSWORD;
  if (!password) {
    console.warn(
      'No administrator account exists. Set ADMIN_PASSWORD (and optionally ADMIN_USERNAME), then restart.',
    );
    return;
  }
  if (password.length < 8) {
    throw new Error('ADMIN_PASSWORD must be at least 8 characters.');
  }
  await prisma.user.create({
    data: { username, passwordHash: bcryptjs.hashSync(password, 10), role: Role.ADMIN },
  });
  console.log(`Created administrator account "${username}".`);
}

main()
  .catch((e) => {
    console.error('Failed to run seed:', e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
