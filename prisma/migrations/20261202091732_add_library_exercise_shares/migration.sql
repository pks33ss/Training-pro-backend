-- CreateTable
CREATE TABLE "LibraryExerciseShare" (
    "id" TEXT NOT NULL,
    "exerciseId" TEXT NOT NULL,
    "sharedById" TEXT NOT NULL,
    "sharedWithUserId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "LibraryExerciseShare_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "LibraryExerciseShare_sharedWithUserId_idx" ON "LibraryExerciseShare"("sharedWithUserId");

-- CreateIndex
CREATE INDEX "LibraryExerciseShare_exerciseId_idx" ON "LibraryExerciseShare"("exerciseId");

-- CreateIndex
CREATE UNIQUE INDEX "LibraryExerciseShare_exerciseId_sharedWithUserId_key" ON "LibraryExerciseShare"("exerciseId", "sharedWithUserId");

-- AddForeignKey
ALTER TABLE "LibraryExerciseShare" ADD CONSTRAINT "LibraryExerciseShare_exerciseId_fkey" FOREIGN KEY ("exerciseId") REFERENCES "LibraryExercise"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LibraryExerciseShare" ADD CONSTRAINT "LibraryExerciseShare_sharedById_fkey" FOREIGN KEY ("sharedById") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LibraryExerciseShare" ADD CONSTRAINT "LibraryExerciseShare_sharedWithUserId_fkey" FOREIGN KEY ("sharedWithUserId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
