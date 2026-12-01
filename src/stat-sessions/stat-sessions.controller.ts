// backend/src/stat-sessions/stat-sessions.controller.ts

import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Query,
  Request,
  UseGuards,
} from '@nestjs/common'
import { AuthGuard } from '../auth/auth.guard'
import { LicenseGuard } from '../auth/license.guard'
import { StatSessionsService } from './stat-sessions.service'
import { CreateStatSessionDto } from './dto/create-stat-session.dto'
import { UpdateStatSessionDto } from './dto/update-stat-session.dto'
import { UpdateSessionPlayerStatsDto } from './dto/update-session-player-stats.dto'
import { ListStatSessionsQueryDto } from './dto/list-stat-sessions-query.dto'
import {
  AddStatSessionOpponentPlayersDto,
  UpdateStatSessionOpponentStatsDto,
} from './dto/opponent-players.dto'



@UseGuards(AuthGuard)
@Controller()
export class StatSessionsController {
  constructor(private readonly service: StatSessionsService) {}

  // ─── Bajo /teams/:teamId ──────────────────────────────

  @Get('teams/:teamId/stat-sessions')
  list(
    @Request() req,
    @Param('teamId') teamId: string,
    @Query() query: ListStatSessionsQueryDto,
  ) {
    return this.service.listByTeam(req.user.id, teamId, query)
  }

  @Post('teams/:teamId/stat-sessions')
  create(
    @Request() req,
    @Param('teamId') teamId: string,
    @Body() dto: CreateStatSessionDto,
  ) {
    return this.service.create(req.user.id, teamId, dto)
  }

@Post('teams/:teamId/stat-sessions/custom')
@UseGuards(AuthGuard, LicenseGuard)
async createCustom(
  @Request() req,
  @Param('teamId') teamId: string,
  @Body() body: {
    type: string
    label: string
    statDate: string
    opponent?: string
    customMetricIds: string[]
  },
) {
  return this.service.createCustom(req.user.id, teamId, body)
}

  // ─── Sesiones disponibles para el agregado de entrenamientos ───

  @Get('teams/:teamId/stat-sessions/training-aggregates')
  listTrainingAggregates(
    @Request() req,
    @Param('teamId') teamId: string,
  ) {
    return this.service.listTrainingAggregates(req.user.id, teamId)
  }

  // ─── Bajo /stat-sessions/:id ──────────────────────────

  @Get('stat-sessions/:id')
  getOne(@Request() req, @Param('id') id: string) {
    return this.service.getOne(req.user.id, id)
  }

  @Patch('stat-sessions/:id')
  updateHeader(
    @Request() req,
    @Param('id') id: string,
    @Body() dto: UpdateStatSessionDto,
  ) {
    return this.service.updateHeader(req.user.id, id, dto)
  }

  @Delete('stat-sessions/:id')
  remove(@Request() req, @Param('id') id: string) {
    return this.service.remove(req.user.id, id)
  }

  // ─── Jugadores dentro de la sesión ────────────────────

  @Post('stat-sessions/:id/players/:userId')
  addPlayer(
    @Request() req,
    @Param('id') id: string,
    @Param('userId') userId: string,
  ) {
    return this.service.addPlayer(req.user.id, id, userId)
  }

  @Delete('stat-sessions/:id/players/:userId')
  removePlayer(
    @Request() req,
    @Param('id') id: string,
    @Param('userId') userId: string,
  ) {
    return this.service.removePlayer(req.user.id, id, userId)
  }

  @Patch('stat-sessions/:id/players/:userId')
  updatePlayerStats(
    @Request() req,
    @Param('id') id: string,
    @Param('userId') userId: string,
    @Body() dto: UpdateSessionPlayerStatsDto,
  ) {
    return this.service.updatePlayerStats(req.user.id, id, userId, dto)
  }

  @Get('stat-sessions/:id/candidates')
  getCandidates(@Request() req, @Param('id') id: string) {
    return this.service.getCandidates(req.user.id, id)
  }

  // ─── Rivales de la sesión ─────────────────────────────
  // 👇 NUEVO (Lote A — unificación tablas de stats)

  @Get('stat-sessions/:id/opponents')
  getOpponents(@Request() req, @Param('id') id: string) {
    return this.service.getOpponents(req.user.id, id)
  }

  @Post('stat-sessions/:id/opponents')
  addOpponents(
    @Request() req,
    @Param('id') id: string,
    @Body() dto: AddStatSessionOpponentPlayersDto,
  ) {
    return this.service.addOpponents(req.user.id, id, dto)
  }

  @Patch('stat-sessions/:id/opponents/:opponentPlayerId')
  updateOpponentStats(
    @Request() req,
    @Param('id') id: string,
    @Param('opponentPlayerId') opponentPlayerId: string,
    @Body() dto: UpdateStatSessionOpponentStatsDto,
  ) {
    return this.service.updateOpponentStats(
      req.user.id,
      id,
      opponentPlayerId,
      dto,
    )
  }

  @Delete('stat-sessions/:id/opponents/:opponentPlayerId')
  removeOpponentPlayer(
    @Request() req,
    @Param('id') id: string,
    @Param('opponentPlayerId') opponentPlayerId: string,
  ) {
    return this.service.removeOpponentPlayer(
      req.user.id,
      id,
      opponentPlayerId,
    )
  }

// ─── Sesiones personalizadas ──────────────────────────────

@Post('stat-sessions/:sessionId/custom-events')
@UseGuards(AuthGuard, LicenseGuard)
async createCustomEvent(
  @Request() req,
  @Param('sessionId') sessionId: string,
  @Body() body: {
    metricId: string
    targetId: string
    targetType: 'PLAYER' | 'TEAM' | 'OPPONENT'
    value?: number
    made?: number
    attempted?: number
    period?: number
    clockSeconds?: number
  },
) {
  return this.service.createCustomEvent(req.user.id, sessionId, body)
}

@Patch('stat-sessions/:sessionId/custom-events/:eventId/void')
@UseGuards(AuthGuard, LicenseGuard)
async voidCustomEvent(
  @Request() req,
  @Param('sessionId') sessionId: string,
  @Param('eventId') eventId: string,
) {
  return this.service.voidCustomEvent(req.user.id, sessionId, eventId)
}

@Post('stat-sessions/:sessionId/close-custom')
@UseGuards(AuthGuard, LicenseGuard)
async closeCustomSession(
  @Request() req,
  @Param('sessionId') sessionId: string,
) {
  return this.service.closeCustomSession(req.user.id, sessionId)
}

  @Post('stat-sessions/:sessionId/reopen-custom')
  @UseGuards(AuthGuard, LicenseGuard)
  async reopenCustomSession(
    @Request() req,
    @Param('sessionId') sessionId: string,
  ) {
    return this.service.reopenCustomSession(req.user.id, sessionId)
  }

    @Patch('stat-sessions/:sessionId/custom-roster')
  @UseGuards(AuthGuard, LicenseGuard)
  async updateCustomRoster(
    @Request() req,
    @Param('sessionId') sessionId: string,
    @Body()
    body: {
      playerIds: string[]
      opponents: {
        id?: string
        number: number
        name?: string
        position?: string
      }[]
      voidRemovedEvents?: boolean
    },
  ) {
    return this.service.updateCustomRoster(req.user.id, sessionId, body)
  }


  @Patch('stat-sessions/:sessionId/custom-metrics')
  @UseGuards(AuthGuard, LicenseGuard)
  async updateCustomMetrics(
    @Request() req,
    @Param('sessionId') sessionId: string,
    @Body() body: { customMetricIds: string[]; voidRemovedEvents?: boolean },
  ) {
    return this.service.updateSessionMetrics(req.user.id, sessionId, body)
  }


@Get('stat-sessions/:sessionId/custom-snapshot')
@UseGuards(AuthGuard)
async getCustomSnapshot(
  @Request() req,
  @Param('sessionId') sessionId: string,
) {
  return this.service.getCustomSnapshot(req.user.id, sessionId)
}

  @Delete('stat-sessions/:sessionId/custom')
  @UseGuards(AuthGuard, LicenseGuard)
  async deleteCustomSession(
    @Request() req,
    @Param('sessionId') sessionId: string,
  ) {
    return this.service.deleteCustomSession(req.user.id, sessionId)
  }

}