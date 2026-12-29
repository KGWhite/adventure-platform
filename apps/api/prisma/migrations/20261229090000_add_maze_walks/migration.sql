-- CreateEnum
CREATE TYPE "MazeMode" AS ENUM ('ON_SITE', 'SCREEN');

-- AlterTable
ALTER TABLE "maze_runs" ADD COLUMN     "hp" INTEGER,
ADD COLUMN     "mapId" TEXT,
ADD COLUMN     "position" INTEGER,
ADD COLUMN     "shownAt" TIMESTAMP(3),
ADD COLUMN     "trail" INTEGER[];

-- AlterTable
ALTER TABLE "maze_visits" ADD COLUMN     "gold" INTEGER NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "mazes" ADD COLUMN     "keepHp" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "mapId" TEXT,
ADD COLUMN     "mode" "MazeMode" NOT NULL DEFAULT 'ON_SITE';
