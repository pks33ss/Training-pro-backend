// backend/src/stat-sessions/dto/list-stat-sessions-query.dto.ts

import { IsOptional, IsString, IsEnum, IsBoolean } from 'class-validator'
import { StatSessionType } from '@prisma/client'
import { Transform } from 'class-transformer'  

export class ListStatSessionsQueryDto {
  @IsOptional()
  @IsEnum(StatSessionType)
  type?: StatSessionType

  @IsOptional()
  @IsString()
  season?: string

  @IsOptional()
  @IsString()
  includeMatches?: string // "true"

  /**
   * NUEVO: devuelve solo las sesiones TRAINING cerradas con
   * includeInTeamStats = true. Se usa en el filtro del agregado de
   * entrenamientos.
   */
  @IsOptional()
  @IsString()
  trainingAggregatesOnly?: string // "true"

@IsOptional()
@Transform(({ value }) => value === 'true' || value === true)
@IsBoolean()
isCustom?: boolean
}