-- CreateEnum
CREATE TYPE "ChestSource" AS ENUM ('BATTLE_VICTORY', 'QUEST_REWARD');

-- AlterEnum
ALTER TYPE "GoldSource" ADD VALUE 'CHEST';

-- AlterTable
ALTER TABLE "items" ADD COLUMN "inChests" BOOLEAN NOT NULL DEFAULT true;

-- AlterTable
ALTER TABLE "quests" ADD COLUMN "rewardChest" BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE "chests" (
    "id" TEXT NOT NULL,
    "adventurerId" TEXT NOT NULL,
    "sourceType" "ChestSource" NOT NULL,
    "sourceId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "openedAt" TIMESTAMP(3),
    "openedById" TEXT,
    "skillId" TEXT,
    "itemId" TEXT,
    "gold" INTEGER,

    CONSTRAINT "chests_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "chest_settings" (
    "id" INTEGER NOT NULL DEFAULT 1,
    "dropPercent" INTEGER NOT NULL,
    "maxDryWins" INTEGER NOT NULL,
    "skillPercent" INTEGER NOT NULL,
    "itemPercent" INTEGER NOT NULL,
    "gold" INTEGER NOT NULL,

    CONSTRAINT "chest_settings_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "chest_settings_single_row" CHECK ("id" = 1)
);

-- CreateIndex
CREATE UNIQUE INDEX "chests_sourceType_sourceId_key" ON "chests"("sourceType", "sourceId");

-- CreateIndex
CREATE UNIQUE INDEX "chests_adventurerId_skillId_key" ON "chests"("adventurerId", "skillId");

-- AddForeignKey
ALTER TABLE "chests" ADD CONSTRAINT "chests_adventurerId_fkey" FOREIGN KEY ("adventurerId") REFERENCES "adventurer_profiles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "chests" ADD CONSTRAINT "chests_openedById_fkey" FOREIGN KEY ("openedById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "chests" ADD CONSTRAINT "chests_itemId_fkey" FOREIGN KEY ("itemId") REFERENCES "items"("id") ON DELETE SET NULL ON UPDATE CASCADE;
