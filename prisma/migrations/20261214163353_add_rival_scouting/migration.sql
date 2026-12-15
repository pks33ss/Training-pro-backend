-- CreateTable
CREATE TABLE "RivalSession" (
    "id" TEXT NOT NULL,
    "teamId" TEXT NOT NULL,
    "category" TEXT,
    "date" TIMESTAMP(3) NOT NULL,
    "type" "StatSessionType" NOT NULL,
    "opponentName" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "RivalSession_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RivalPlayer" (
    "id" TEXT NOT NULL,
    "sessionId" TEXT NOT NULL,
    "number" INTEGER NOT NULL,
    "name" TEXT,
    "position" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "RivalPlayer_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RivalPlayerStats" (
    "id" TEXT NOT NULL,
    "rivalPlayerId" TEXT NOT NULL,
    "minutes" INTEGER,
    "seconds" INTEGER,
    "points" INTEGER NOT NULL DEFAULT 0,
    "rebounds" INTEGER NOT NULL DEFAULT 0,
    "reboundsOff" INTEGER NOT NULL DEFAULT 0,
    "reboundsDef" INTEGER NOT NULL DEFAULT 0,
    "assists" INTEGER NOT NULL DEFAULT 0,
    "steals" INTEGER NOT NULL DEFAULT 0,
    "blocks" INTEGER NOT NULL DEFAULT 0,
    "turnovers" INTEGER NOT NULL DEFAULT 0,
    "fouls" INTEGER NOT NULL DEFAULT 0,
    "blocksAgainst" INTEGER NOT NULL DEFAULT 0,
    "foulsDrawn" INTEGER NOT NULL DEFAULT 0,
    "plusMinus" INTEGER DEFAULT 0,
    "twoPointersMade" INTEGER NOT NULL DEFAULT 0,
    "twoPointersAttempted" INTEGER NOT NULL DEFAULT 0,
    "threePointersMade" INTEGER NOT NULL DEFAULT 0,
    "threePointersAttempted" INTEGER NOT NULL DEFAULT 0,
    "freeThrowsMade" INTEGER NOT NULL DEFAULT 0,
    "freeThrowsAttempted" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "RivalPlayerStats_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "RivalSession_teamId_idx" ON "RivalSession"("teamId");

-- CreateIndex
CREATE INDEX "RivalSession_opponentName_idx" ON "RivalSession"("opponentName");

-- CreateIndex
CREATE INDEX "RivalSession_category_idx" ON "RivalSession"("category");

-- CreateIndex
CREATE INDEX "RivalPlayer_sessionId_idx" ON "RivalPlayer"("sessionId");

-- CreateIndex
CREATE UNIQUE INDEX "RivalPlayer_sessionId_number_key" ON "RivalPlayer"("sessionId", "number");

-- CreateIndex
CREATE UNIQUE INDEX "RivalPlayerStats_rivalPlayerId_key" ON "RivalPlayerStats"("rivalPlayerId");

-- AddForeignKey
ALTER TABLE "RivalSession" ADD CONSTRAINT "RivalSession_teamId_fkey" FOREIGN KEY ("teamId") REFERENCES "Team"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RivalPlayer" ADD CONSTRAINT "RivalPlayer_sessionId_fkey" FOREIGN KEY ("sessionId") REFERENCES "RivalSession"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RivalPlayerStats" ADD CONSTRAINT "RivalPlayerStats_rivalPlayerId_fkey" FOREIGN KEY ("rivalPlayerId") REFERENCES "RivalPlayer"("id") ON DELETE CASCADE ON UPDATE CASCADE;
