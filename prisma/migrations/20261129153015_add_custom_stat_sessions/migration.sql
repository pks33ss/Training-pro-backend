-- CreateEnum
CREATE TYPE "MetricType" AS ENUM ('COUNTER', 'SUCCESS_FAIL');

-- AlterTable
ALTER TABLE "MatchPlayerStats" ADD COLUMN     "customStats" JSONB;

-- AlterTable
ALTER TABLE "StatSession" ADD COLUMN     "customMetricIds" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN     "isCustom" BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE "custom_metrics" (
    "id" TEXT NOT NULL,
    "clubId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "type" "MetricType" NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "custom_metrics_pkey" PRIMARY KEY ("id")
);

-- AddForeignKey
ALTER TABLE "custom_metrics" ADD CONSTRAINT "custom_metrics_clubId_fkey" FOREIGN KEY ("clubId") REFERENCES "Club"("id") ON DELETE CASCADE ON UPDATE CASCADE;
