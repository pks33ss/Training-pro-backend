/*
  Warnings:

  - You are about to drop the column `clubId` on the `custom_metrics` table. All the data in the column will be lost.
  - Added the required column `teamId` to the `custom_metrics` table without a default value. This is not possible if the table is not empty.

*/
-- DropForeignKey
ALTER TABLE "custom_metrics" DROP CONSTRAINT "custom_metrics_clubId_fkey";

-- AlterTable
ALTER TABLE "custom_metrics" DROP COLUMN "clubId",
ADD COLUMN     "teamId" TEXT NOT NULL;

-- CreateIndex
CREATE INDEX "custom_metrics_teamId_idx" ON "custom_metrics"("teamId");

-- AddForeignKey
ALTER TABLE "custom_metrics" ADD CONSTRAINT "custom_metrics_teamId_fkey" FOREIGN KEY ("teamId") REFERENCES "Team"("id") ON DELETE CASCADE ON UPDATE CASCADE;
