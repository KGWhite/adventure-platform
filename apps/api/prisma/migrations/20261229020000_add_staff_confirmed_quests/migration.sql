-- AlterEnum
ALTER TYPE "PlayerQuestStatus" ADD VALUE 'ABANDONED';

-- AlterTable
ALTER TABLE "quests" ADD COLUMN "staffNote" TEXT,
ADD COLUMN "perPersonLimit" INTEGER;

-- AlterTable
ALTER TABLE "player_quests" ADD COLUMN "confirmedBy" TEXT;

-- AddForeignKey
ALTER TABLE "player_quests" ADD CONSTRAINT "player_quests_confirmedBy_fkey" FOREIGN KEY ("confirmedBy") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
