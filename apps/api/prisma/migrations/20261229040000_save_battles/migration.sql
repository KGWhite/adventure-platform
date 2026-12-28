-- Battles from before this migration only lived in API memory and cannot be resumed
UPDATE "battles" SET "status" = 'abandoned', "endedAt" = CURRENT_TIMESTAMP WHERE "status" = 'active';

-- CreateEnum
CREATE TYPE "BattleActionType" AS ENUM ('START', 'START_EXAM', 'ATTACK', 'CARD', 'COMBO_EXPIRY');

-- AlterTable
ALTER TABLE "battles" ALTER COLUMN "bossId" DROP NOT NULL,
ADD COLUMN     "displayId" TEXT,
ADD COLUMN     "operatorId" TEXT,
ADD COLUMN     "state" JSONB,
ADD COLUMN     "turnNumber" INTEGER NOT NULL DEFAULT 0;

-- CreateTable
CREATE TABLE "battle_actions" (
    "id" SERIAL NOT NULL,
    "battleId" TEXT NOT NULL,
    "type" "BattleActionType" NOT NULL,
    "requestId" TEXT,
    "result" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "battle_actions_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "battle_actions_requestId_key" ON "battle_actions"("requestId");

-- CreateIndex
CREATE INDEX "battle_actions_battleId_idx" ON "battle_actions"("battleId");

-- One active battle per station; Prisma cannot express a partial index
CREATE UNIQUE INDEX "battles_one_active_per_station" ON "battles"("displayId") WHERE "status" = 'active';

-- AddForeignKey
ALTER TABLE "battle_actions" ADD CONSTRAINT "battle_actions_battleId_fkey" FOREIGN KEY ("battleId") REFERENCES "battles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "battles" ADD CONSTRAINT "battles_operatorId_fkey" FOREIGN KEY ("operatorId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
