-- CreateEnum
CREATE TYPE "GoldSource" AS ENUM ('OPENING_BALANCE', 'BATTLE_VICTORY', 'QUEST_REWARD', 'SHOP_PURCHASE', 'PRIZE_REDEMPTION', 'PRIZE_CANCELLATION', 'ADMIN_ADJUSTMENT');

-- CreateTable
CREATE TABLE "gold_ledgers" (
    "id" SERIAL NOT NULL,
    "adventurerId" TEXT NOT NULL,
    "amount" INTEGER NOT NULL,
    "balanceAfter" INTEGER NOT NULL,
    "sourceType" "GoldSource" NOT NULL,
    "sourceId" TEXT NOT NULL,
    "note" TEXT,
    "operatorId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "gold_ledgers_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "gold_ledgers_adventurerId_id_idx" ON "gold_ledgers"("adventurerId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "gold_ledgers_sourceType_sourceId_key" ON "gold_ledgers"("sourceType", "sourceId");

-- AddForeignKey
ALTER TABLE "gold_ledgers" ADD CONSTRAINT "gold_ledgers_adventurerId_fkey" FOREIGN KEY ("adventurerId") REFERENCES "adventurer_profiles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "gold_ledgers" ADD CONSTRAINT "gold_ledgers_operatorId_fkey" FOREIGN KEY ("operatorId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Gold earned before the ledger existed
INSERT INTO "gold_ledgers" ("adventurerId", "amount", "balanceAfter", "sourceType", "sourceId")
SELECT "id", "gold", "gold", 'OPENING_BALANCE', "id" FROM "adventurer_profiles";

-- Prisma's schema cannot express this check
ALTER TABLE "adventurer_profiles" ADD CONSTRAINT "adventurer_profiles_gold_check" CHECK ("gold" >= 0);
