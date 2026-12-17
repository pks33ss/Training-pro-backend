-- CreateTable
CREATE TABLE "RivalMappingTemplate" (
    "id" TEXT NOT NULL,
    "teamId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "config" JSONB NOT NULL,
    "isDefault" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "RivalMappingTemplate_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "RivalMappingTemplate_teamId_idx" ON "RivalMappingTemplate"("teamId");

-- CreateIndex
CREATE UNIQUE INDEX "RivalMappingTemplate_teamId_name_key" ON "RivalMappingTemplate"("teamId", "name");

-- AddForeignKey
ALTER TABLE "RivalMappingTemplate" ADD CONSTRAINT "RivalMappingTemplate_teamId_fkey" FOREIGN KEY ("teamId") REFERENCES "Team"("id") ON DELETE CASCADE ON UPDATE CASCADE;
