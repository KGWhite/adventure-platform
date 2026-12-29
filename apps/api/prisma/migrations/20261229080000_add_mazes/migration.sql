-- CreateEnum
CREATE TYPE "MazeEvent" AS ENUM ('STORY', 'CHEST', 'ENEMY', 'KING');

-- AlterEnum
ALTER TYPE "ChestSource" ADD VALUE 'MAZE_KING';

-- AlterEnum
ALTER TYPE "GoldSource" ADD VALUE 'MAZE_CHEST';

-- AlterTable
ALTER TABLE "battles" ADD COLUMN     "inMaze" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "bosses" ADD COLUMN     "mazeOnly" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "trophy" TEXT;

-- CreateTable
CREATE TABLE "mazes" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "story" TEXT NOT NULL DEFAULT '',
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "kingLast" BOOLEAN NOT NULL DEFAULT true,
    "rewardsPerDay" INTEGER NOT NULL DEFAULT 1,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "mazes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "maze_places" (
    "id" TEXT NOT NULL,
    "mazeId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "story" TEXT NOT NULL DEFAULT '',
    "sortOrder" INTEGER NOT NULL,
    "event" "MazeEvent" NOT NULL,
    "gold" INTEGER NOT NULL DEFAULT 0,
    "bossId" TEXT,

    CONSTRAINT "maze_places_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "maze_runs" (
    "id" TEXT NOT NULL,
    "mazeId" TEXT NOT NULL,
    "adventurerId" TEXT NOT NULL,
    "paid" BOOLEAN NOT NULL,
    "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "completedAt" TIMESTAMP(3),

    CONSTRAINT "maze_runs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "maze_visits" (
    "id" TEXT NOT NULL,
    "runId" TEXT NOT NULL,
    "placeId" TEXT NOT NULL,
    "arrivedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "doneAt" TIMESTAMP(3),

    CONSTRAINT "maze_visits_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "maze_places_mazeId_idx" ON "maze_places"("mazeId");

-- CreateIndex
CREATE INDEX "maze_runs_mazeId_adventurerId_startedAt_idx" ON "maze_runs"("mazeId", "adventurerId", "startedAt");

-- CreateIndex
CREATE UNIQUE INDEX "maze_visits_runId_placeId_key" ON "maze_visits"("runId", "placeId");

-- AddForeignKey
ALTER TABLE "maze_places" ADD CONSTRAINT "maze_places_mazeId_fkey" FOREIGN KEY ("mazeId") REFERENCES "mazes"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "maze_places" ADD CONSTRAINT "maze_places_bossId_fkey" FOREIGN KEY ("bossId") REFERENCES "bosses"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "maze_runs" ADD CONSTRAINT "maze_runs_mazeId_fkey" FOREIGN KEY ("mazeId") REFERENCES "mazes"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "maze_runs" ADD CONSTRAINT "maze_runs_adventurerId_fkey" FOREIGN KEY ("adventurerId") REFERENCES "adventurer_profiles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "maze_visits" ADD CONSTRAINT "maze_visits_runId_fkey" FOREIGN KEY ("runId") REFERENCES "maze_runs"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "maze_visits" ADD CONSTRAINT "maze_visits_placeId_fkey" FOREIGN KEY ("placeId") REFERENCES "maze_places"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Until now every victory showed this trophy
UPDATE "bosses" SET "trophy" = 'Black Knight Medal' WHERE "id" = 'boss-01';
