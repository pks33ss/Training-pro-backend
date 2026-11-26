// backend/src/stat-sessions/dto/opponent-players.dto.ts

import { Type } from 'class-transformer'
import {
  ArrayMaxSize,
  ArrayNotEmpty,
  IsArray,
  IsInt,
  IsOptional,
  IsString,
  Min,
  ValidateNested,
} from 'class-validator'

/**
 * Un jugador rival a añadir a una StatSession.
 * - `number` obligatorio (es lo que se ve en la UI).
 * - `name` / `position` opcionales (rivales externos).
 */
export class AddStatSessionOpponentPlayerItemDto {
  @IsInt()
  @Min(0)
  number: number

  @IsOptional()
  @IsString()
  name?: string

  @IsOptional()
  @IsString()
  position?: string
}

export class AddStatSessionOpponentPlayersDto {
  @IsArray()
  @ArrayNotEmpty()
  @ArrayMaxSize(15)
  @ValidateNested({ each: true })
  @Type(() => AddStatSessionOpponentPlayerItemDto)
  players: AddStatSessionOpponentPlayerItemDto[]
}

/**
 * Actualización de stats de un jugador rival de la sesión.
 * Misma forma que UpdateSessionPlayerStatsDto pero sin `plusMinus`
 * obligatorio (es opcional) y con todos los campos opcionales.
 */
export class UpdateStatSessionOpponentStatsDto {
  @IsOptional()
  @IsInt()
  @Min(0)
  minutes?: number

  @IsOptional()
  @IsInt()
  @Min(0)
  seconds?: number

  @IsOptional()
  @IsInt()
  @Min(0)
  points?: number

  @IsOptional()
  @IsInt()
  @Min(0)
  rebounds?: number

  @IsOptional()
  @IsInt()
  @Min(0)
  reboundsOff?: number

  @IsOptional()
  @IsInt()
  @Min(0)
  reboundsDef?: number

  @IsOptional()
  @IsInt()
  @Min(0)
  assists?: number

  @IsOptional()
  @IsInt()
  @Min(0)
  steals?: number

  @IsOptional()
  @IsInt()
  @Min(0)
  blocks?: number

  @IsOptional()
  @IsInt()
  @Min(0)
  turnovers?: number

  @IsOptional()
  @IsInt()
  @Min(0)
  fouls?: number

  @IsOptional()
  @IsInt()
  @Min(0)
  blocksAgainst?: number

  @IsOptional()
  @IsInt()
  @Min(0)
  foulsDrawn?: number

  @IsOptional()
  @IsInt()
  plusMinus?: number

  @IsOptional()
  @IsInt()
  @Min(0)
  twoPointersMade?: number

  @IsOptional()
  @IsInt()
  @Min(0)
  twoPointersAttempted?: number

  @IsOptional()
  @IsInt()
  @Min(0)
  threePointersMade?: number

  @IsOptional()
  @IsInt()
  @Min(0)
  threePointersAttempted?: number

  @IsOptional()
  @IsInt()
  @Min(0)
  freeThrowsMade?: number

  @IsOptional()
  @IsInt()
  @Min(0)
  freeThrowsAttempted?: number
}