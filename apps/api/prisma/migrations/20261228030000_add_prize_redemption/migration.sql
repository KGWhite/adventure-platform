-- CreateTable
CREATE TABLE "prizes" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "iconKey" TEXT,
    "price" INTEGER NOT NULL,
    "stock" INTEGER NOT NULL,
    "perPersonLimit" INTEGER NOT NULL DEFAULT 1,
    "requiredRankId" TEXT,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "prizes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "prize_redemptions" (
    "id" TEXT NOT NULL,
    "prizeId" TEXT NOT NULL,
    "adventurerId" TEXT NOT NULL,
    "prizeName" TEXT NOT NULL,
    "price" INTEGER NOT NULL,
    "requestId" TEXT NOT NULL,
    "redeemedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "cancelledAt" TIMESTAMP(3),
    "cancelledById" TEXT,

    CONSTRAINT "prize_redemptions_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "prize_redemptions_requestId_key" ON "prize_redemptions"("requestId");

-- CreateIndex
CREATE INDEX "prize_redemptions_adventurerId_prizeId_idx" ON "prize_redemptions"("adventurerId", "prizeId");

-- AddForeignKey
ALTER TABLE "prizes" ADD CONSTRAINT "prizes_requiredRankId_fkey" FOREIGN KEY ("requiredRankId") REFERENCES "ranks"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "prize_redemptions" ADD CONSTRAINT "prize_redemptions_prizeId_fkey" FOREIGN KEY ("prizeId") REFERENCES "prizes"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "prize_redemptions" ADD CONSTRAINT "prize_redemptions_adventurerId_fkey" FOREIGN KEY ("adventurerId") REFERENCES "adventurer_profiles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "prize_redemptions" ADD CONSTRAINT "prize_redemptions_redeemedById_fkey" FOREIGN KEY ("redeemedById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "prize_redemptions" ADD CONSTRAINT "prize_redemptions_cancelledById_fkey" FOREIGN KEY ("cancelledById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
