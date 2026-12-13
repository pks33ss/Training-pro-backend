-- AlterEnum
ALTER TYPE "LicenseType" ADD VALUE 'TRIAL';

-- AlterTable
ALTER TABLE "User" ADD COLUMN     "licenseExpiresAt" TIMESTAMP(3);
