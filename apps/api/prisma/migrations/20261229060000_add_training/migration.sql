-- AlterEnum
ALTER TYPE "GoldSource" ADD VALUE 'TRAINING';

-- AlterEnum
ALTER TYPE "BattleActionType" ADD VALUE 'START_TRAINING';

-- AlterTable
ALTER TABLE "battles" ADD COLUMN "paidTraining" BOOLEAN NOT NULL DEFAULT false;

-- Rules for training at the dummy, edited by admins
CREATE TABLE "training_settings" (
    "id" INTEGER NOT NULL DEFAULT 1,
    "turnLimit" INTEGER NOT NULL,
    "rewardGold" INTEGER NOT NULL,
    "rewardMerit" INTEGER NOT NULL,
    "paidRunsPerDay" INTEGER NOT NULL,

    CONSTRAINT "training_settings_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "training_settings_single_row" CHECK ("id" = 1)
);
