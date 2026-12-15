-- CreateTable
CREATE TABLE "RivalRoster" (
    "id" TEXT NOT NULL,
    "teamId" TEXT NOT NULL,
    "opponentName" TEXT NOT NULL,
    "side" TEXT NOT NULL DEFAULT 'RIVAL',
    "number" INTEGER NOT NULL,
    "name" TEXT,
    "position" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "RivalRoster_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "RivalRoster_teamId_opponentName_idx" ON "RivalRoster"("teamId", "opponentName");

-- CreateIndex
CREATE UNIQUE INDEX "RivalRoster_teamId_opponentName_side_number_key" ON "RivalRoster"("teamId", "opponentName", "side", "number");
