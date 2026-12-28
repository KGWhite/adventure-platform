-- AlterTable
ALTER TABLE "ranks" ADD COLUMN "examRequired" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN "examHp" INTEGER NOT NULL DEFAULT 300,
ADD COLUMN "examTurnLimit" INTEGER NOT NULL DEFAULT 8;

-- Ranks that already exist get the same difficulty as newly seeded ones
UPDATE "ranks" SET "examHp" = CASE "code"
  WHEN 'E' THEN 150
  WHEN 'D' THEN 250
  WHEN 'C' THEN 300
  WHEN 'B' THEN 350
  WHEN 'A' THEN 400
  WHEN 'S' THEN 500
  ELSE "examHp"
END;

-- AlterTable
ALTER TABLE "promotion_requests" ADD COLUMN "examWaiverReason" TEXT;

-- CreateTable
CREATE TABLE "promotion_exam_passes" (
    "id" TEXT NOT NULL,
    "adventurerId" TEXT NOT NULL,
    "rankId" TEXT NOT NULL,
    "turnsUsed" INTEGER NOT NULL,
    "passedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "promotion_exam_passes_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "promotion_exam_passes_adventurerId_rankId_key" ON "promotion_exam_passes"("adventurerId", "rankId");

-- AddForeignKey
ALTER TABLE "promotion_exam_passes" ADD CONSTRAINT "promotion_exam_passes_adventurerId_fkey" FOREIGN KEY ("adventurerId") REFERENCES "adventurer_profiles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "promotion_exam_passes" ADD CONSTRAINT "promotion_exam_passes_rankId_fkey" FOREIGN KEY ("rankId") REFERENCES "ranks"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
