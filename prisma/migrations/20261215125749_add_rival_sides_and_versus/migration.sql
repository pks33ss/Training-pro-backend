/*
  Warnings:

  - A unique constraint covering the columns `[sessionId,side,number]` on the table `RivalPlayer` will be added. If there are existing duplicate values, this will fail.

*/
-- DropIndex
DROP INDEX "RivalPlayer_sessionId_number_key";

-- AlterTable
ALTER TABLE "RivalPlayer" ADD COLUMN     "side" TEXT NOT NULL DEFAULT 'RIVAL';

-- AlterTable
ALTER TABLE "RivalSession" ADD COLUMN     "versusName" TEXT;

-- CreateIndex
CREATE INDEX "RivalPlayer_sessionId_side_idx" ON "RivalPlayer"("sessionId", "side");

-- CreateIndex
CREATE UNIQUE INDEX "RivalPlayer_sessionId_side_number_key" ON "RivalPlayer"("sessionId", "side", "number");
