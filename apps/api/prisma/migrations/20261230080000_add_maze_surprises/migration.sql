-- CreateEnum
CREATE TYPE "MazeSurprise" AS ENUM ('BOXES', 'ACTION');

-- AlterEnum
ALTER TYPE "GoldSource" ADD VALUE 'MAZE_SURPRISE';

-- AlterEnum
ALTER TYPE "MazeEvent" ADD VALUE 'SURPRISE';

-- AlterTable
ALTER TABLE "maze_places" ADD COLUMN     "surprises" "MazeSurprise"[];

-- AlterTable
ALTER TABLE "maze_runs" ADD COLUMN     "blessed" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "maze_visits" ADD COLUMN     "blessed" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "draw" INTEGER,
ADD COLUMN     "surprise" "MazeSurprise";
