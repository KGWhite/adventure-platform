-- AlterEnum
ALTER TYPE "MazeSurprise" ADD VALUE 'RPS';
ALTER TYPE "MazeSurprise" ADD VALUE 'RIDDLE';

-- AlterTable
ALTER TABLE "maze_visits" ADD COLUMN     "tries" INTEGER[] DEFAULT ARRAY[]::INTEGER[];
