-- AlterTable
ALTER TABLE "users" ADD COLUMN "isGuildManager" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "promotion_requests" ADD COLUMN "requestedBy" TEXT,
ADD COLUMN "reviewNote" TEXT,
ADD COLUMN "celebratedAt" TIMESTAMP(3);

-- AddForeignKey
ALTER TABLE "promotion_requests" ADD CONSTRAINT "promotion_requests_requestedBy_fkey" FOREIGN KEY ("requestedBy") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- One open request per adventurer (partial indexes are not expressible in schema.prisma)
CREATE UNIQUE INDEX "promotion_requests_one_pending_per_adventurer" ON "promotion_requests"("adventurerId") WHERE "status" = 'PENDING';
