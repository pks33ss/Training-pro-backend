-- CreateTable
CREATE TABLE "custom_stat_events" (
    "id" TEXT NOT NULL,
    "statSessionId" TEXT NOT NULL,
    "metricId" TEXT NOT NULL,
    "targetId" TEXT NOT NULL,
    "targetType" TEXT NOT NULL,
    "value" INTEGER NOT NULL DEFAULT 1,
    "made" INTEGER,
    "attempted" INTEGER,
    "period" INTEGER NOT NULL DEFAULT 1,
    "clockSeconds" INTEGER,
    "voidedAt" TIMESTAMP(3),
    "voidedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "custom_stat_events_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "custom_stat_events_statSessionId_createdAt_idx" ON "custom_stat_events"("statSessionId", "createdAt");

-- CreateIndex
CREATE INDEX "custom_stat_events_statSessionId_metricId_idx" ON "custom_stat_events"("statSessionId", "metricId");

-- CreateIndex
CREATE INDEX "custom_stat_events_targetId_targetType_idx" ON "custom_stat_events"("targetId", "targetType");

-- AddForeignKey
ALTER TABLE "custom_stat_events" ADD CONSTRAINT "custom_stat_events_statSessionId_fkey" FOREIGN KEY ("statSessionId") REFERENCES "StatSession"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "custom_stat_events" ADD CONSTRAINT "custom_stat_events_metricId_fkey" FOREIGN KEY ("metricId") REFERENCES "custom_metrics"("id") ON DELETE CASCADE ON UPDATE CASCADE;
