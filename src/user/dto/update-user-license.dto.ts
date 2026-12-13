import { IsEnum, IsOptional, IsDateString } from 'class-validator';
import { LicenseType, Sport } from '@prisma/client';

export class UpdateUserLicenseDto {
  @IsEnum(LicenseType)
  licenseType: LicenseType;

  @IsEnum(Sport)
  @IsOptional()
  licenseSport?: Sport;

  /** Solo aplica a TRIAL. null = sin caducidad. */
  @IsDateString()
  @IsOptional()
  licenseExpiresAt?: string | null;
}