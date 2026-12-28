-- The station the staff phone is at, kept across API restarts
CREATE TABLE "stage" (
    "id" INTEGER NOT NULL DEFAULT 1,
    "nodeId" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "stage_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "stage_single_row" CHECK ("id" = 1)
);
