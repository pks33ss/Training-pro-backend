// backend/src/stat-sessions/stat-sessions.service.ts

import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common'
import { Prisma, StatSessionType } from '@prisma/client'
import { PrismaService } from '../prisma/prisma.service'
import { assertCanManageLiveStats, canEditTeam, canViewTeam } from '../common/access'
import { CreateStatSessionDto } from './dto/create-stat-session.dto'
import { UpdateStatSessionDto } from './dto/update-stat-session.dto'
import { UpdateSessionPlayerStatsDto } from './dto/update-session-player-stats.dto'
import { ListStatSessionsQueryDto } from './dto/list-stat-sessions-query.dto'
import {
  AddStatSessionOpponentPlayersDto,
  UpdateStatSessionOpponentStatsDto,
} from './dto/opponent-players.dto'

const USER_SELECT = {
  id: true,
  name: true,
  lastName: true,
  username: true,
  avatar: true,
  email: true,
  isGhost: true,
} as const

/**
 * Fuente de verdad:
 *   PTS = 2 * 2PM + 3 * 3PM + FTM
 *   FGM = 2PM + 3PM
 *   FGA = 2PA + 3PA
 * Se recalculan SIEMPRE en el backend a partir de 2P, 3P y TL.
 */
function pointsFromBreakdown(args: {
  twoPointersMade: number
  threePointersMade: number
  freeThrowsMade: number
}): number {
  return (
    2 * args.twoPointersMade +
    3 * args.threePointersMade +
    args.freeThrowsMade
  )
}

function derivedFieldGoals(args: {
  twoPointersMade: number
  twoPointersAttempted: number
  threePointersMade: number
  threePointersAttempted: number
}): { fieldGoalsMade: number; fieldGoalsAttempted: number } {
  return {
    fieldGoalsMade: args.twoPointersMade + args.threePointersMade,
    fieldGoalsAttempted:
      args.twoPointersAttempted + args.threePointersAttempted,
  }
}

function validateShotBreakdown(args: {
  twoPointersMade: number
  twoPointersAttempted: number
  threePointersMade: number
  threePointersAttempted: number
  freeThrowsMade: number
  freeThrowsAttempted: number
}) {
  const {
    twoPointersMade: p2m,
    twoPointersAttempted: p2a,
    threePointersMade: p3m,
    threePointersAttempted: p3a,
    freeThrowsMade: ftm,
    freeThrowsAttempted: fta,
  } = args
  if (p2m < 0 || p2a < 0 || p3m < 0 || p3a < 0 || ftm < 0 || fta < 0) {
    throw new BadRequestException(
      'Los valores del desglose de tiros no pueden ser negativos',
    )
  }
  if (p2m > p2a) {
    throw new BadRequestException(
      'Tiros de 2 anotados no puede ser mayor que intentados',
    )
  }
  if (p3m > p3a) {
    throw new BadRequestException(
      'Triples anotados no puede ser mayor que intentados',
    )
  }
  if (ftm > fta) {
    throw new BadRequestException(
      'Tiros libres anotados no puede ser mayor que intentados',
    )
  }
}

const MAX_OPPONENTS_PER_SESSION = 15

@Injectable()
export class StatSessionsService {
  constructor(private prisma: PrismaService) {}

  // ─────────────────────────────────────────────
  // LIST
  // ─────────────────────────────────────────────

  async listByTeam(
    userId: string,
    teamId: string,
    query: ListStatSessionsQueryDto,
  ) {
    if (!(await canViewTeam(this.prisma, userId, teamId))) {
      throw new ForbiddenException('No tienes acceso a este equipo')
    }

    const where: Prisma.StatSessionWhereInput = { teamId }
    if (query.type) where.type = query.type
    if (query.season) {
      where.OR = [{ match: { season: query.season } }]
    }

    if (query.isCustom === true) {
  where.isCustom = true
} else if (query.isCustom === false || query.isCustom === undefined) {
  // Por defecto: solo sesiones NO custom (comportamiento actual)
  where.isCustom = false
}

    // 👇 modo "sesiones del agregado de entrenamientos"
    if (query.trainingAggregatesOnly === 'true') {
      where.type = 'TRAINING'
      where.includeInTeamStats = true
    }

    const sessions = await this.prisma.statSession.findMany({
      where,
      orderBy: [{ statDate: 'desc' }, { createdAt: 'desc' }],
      select: {
        id: true,
        teamId: true,
        matchId: true,
        type: true,
        label: true,
        statDate: true,
        opponent: true,
        location: true,
        teamScore: true,
        opponentScore: true,
        includeInTeamStats: true,
        closedAt: true,
        createdAt: true,
        match: {
          select: {
            id: true,
            opponent: true,
            date: true,
            location: true,
            teamScore: true,
            opponentScore: true,
            season: true,
            status: true,
          },
        },
        _count: { select: { playerStats: true } },
      },
    })

    const response: any = {
      sessions: sessions.map((s) => this.toSessionSummary(s)),
    }

    if (query.includeMatches === 'true') {
      const matches = await this.prisma.match.findMany({
        where: { teamId },
        orderBy: { date: 'desc' },
        select: {
          id: true,
          opponent: true,
          date: true,
          location: true,
          type: true,
          status: true,
          teamScore: true,
          opponentScore: true,
          season: true,
          _count: { select: { playerStats: true } },
        },
      })

      const sessionMatchIds = new Set(
        sessions.filter((s) => s.matchId).map((s) => s.matchId),
      )

      response.matches = matches.map((m) => ({
        id: m.id,
        opponent: m.opponent,
        date: m.date.toISOString(),
        location: m.location,
        type: m.type,
        status: m.status,
        teamScore: m.teamScore,
        opponentScore: m.opponentScore,
        season: m.season,
        hasStats: sessionMatchIds.has(m.id) || m._count.playerStats > 0,
      }))
    }

    return response
  }

  // 👇 listado específico para el filtro del agregado de entrenamientos.
  async listTrainingAggregates(userId: string, teamId: string) {
    if (!(await canViewTeam(this.prisma, userId, teamId))) {
      throw new ForbiddenException('No tienes acceso a este equipo')
    }

    const sessions = await this.prisma.statSession.findMany({
      where: {
        teamId,
        type: 'TRAINING',
        includeInTeamStats: true,
        // 👇 Ya NO exigimos closedAt.
      },
      orderBy: [{ statDate: 'desc' }, { createdAt: 'desc' }],
      select: {
        id: true,
        label: true,
        statDate: true,
        closedAt: true, // 👈 Lo devolvemos para que el frontend pinte el chip de estado.
        _count: { select: { playerStats: true } },
      },
    })

    return sessions.map((s) => ({
      id: s.id,
      label: s.label,
      statDate: s.statDate.toISOString(),
      playerCount: s._count.playerStats,
      closedAt: s.closedAt ? s.closedAt.toISOString() : null, // 👈 NUEVO
    }))
  }

  // ─────────────────────────────────────────────
  // GET
  // ─────────────────────────────────────────────

  async getOne(userId: string, sessionId: string) {
    const session = await this.prisma.statSession.findUnique({
      where: { id: sessionId },
      include: {
  match: true,
  playerStats: {
    include: { user: { select: USER_SELECT } },
    orderBy: { user: { lastName: 'asc' } },
  },
  // 👇 NUEVO: rivales de la sesión (con sus stats materializadas si existen)
  opponentPlayers: {
    include: { stats: true },
    orderBy: { number: 'asc' },
  },
},
    })
    if (!session) throw new NotFoundException('Estadística no encontrada')
    if (!(await canViewTeam(this.prisma, userId, session.teamId))) {
      throw new ForbiddenException('No tienes acceso a este equipo')
    }
    return session
  }

  // ─────────────────────────────────────────────
  // CREATE
  // ─────────────────────────────────────────────

  async create(userId: string, teamId: string, dto: CreateStatSessionDto) {
    await assertCanManageLiveStats(this.prisma, userId, teamId)

    const team = await this.prisma.team.findUnique({
      where: { id: teamId },
      select: { id: true, name: true, sport: true },
    })
    if (!team) throw new NotFoundException('Equipo no encontrado')

    if (dto.type === StatSessionType.MATCH_LINKED) {
      throw new BadRequestException(
        'Las sesiones ya no se vinculan a un partido. Todas son independientes.',
      )
    }
    if (!dto.label || !dto.statDate) {
      throw new BadRequestException('label y statDate son obligatorios')
    }

    const session = await this.prisma.statSession.create({
      data: {
        teamId,
        matchId: null,
        type: dto.type,
        label: dto.label,
        statDate: new Date(dto.statDate),
        opponent: dto.opponent ?? null,
        location: dto.location ?? 'HOME',
        opponentTeamName: dto.opponent ?? null,
        opponentPlayerCount: dto.opponentPlayerCount ?? null,
        teamScore: dto.teamScore ?? null,
        opponentScore: dto.opponentScore ?? null,
        createdById: userId,
      },
    })

    await this.seedPlayersForSession(session.id, teamId, null)

    return this.getOne(userId, session.id)
  }

  private async seedPlayersForSession(
    sessionId: string,
    teamId: string,
    matchId: string | null,
  ) {
    const memberships = await this.prisma.teamMembership.findMany({
      where: {
        teamId,
        status: 'ACTIVE',
        roles: { some: { roleRef: { name: 'PLAYER' } } },
      },
      select: { userId: true },
    })

    if (memberships.length === 0) return

    await this.prisma.matchPlayerStats.createMany({
      data: memberships.map((m) => ({
        statSessionId: sessionId,
        matchId,
        userId: m.userId,
      })),
      skipDuplicates: true,
    })
  }

async createCustom(
  userId: string,
  teamId: string,
  data: {
    type: string
    label: string
    statDate: string
    opponent?: string
    customMetricIds: string[]
  },
) {
  // Validación de equipo
const team = await this.prisma.team.findUnique({
  where: { id: teamId },
    select: { id: true, clubId: true },
  })
  if (!team) throw new NotFoundException('Equipo no encontrado')

  if (!(await canEditTeam(this.prisma, userId, teamId))) {
    throw new ForbiddenException('No tienes permisos para crear sesiones')
  }

  // Validación de métricas: deben existir y pertenecer al club
  if (!Array.isArray(data.customMetricIds) || data.customMetricIds.length === 0) {
    throw new BadRequestException('Debes seleccionar al menos una métrica')
  }
  if (data.customMetricIds.length > 20) {
    throw new BadRequestException('Máximo 20 métricas por sesión')
  }

const metrics = await this.prisma.customMetric.findMany({
  where: {
    id: { in: data.customMetricIds },
    teamId,
  },
  select: { id: true },
})
  if (metrics.length !== data.customMetricIds.length) {
    throw new BadRequestException('Alguna métrica no existe o no pertenece al club')
  }

  // Validar tipo
  const validTypes = ['COMPETITION', 'FRIENDLY', 'TRAINING', 'OTHER']
  if (!validTypes.includes(data.type)) {
    throw new BadRequestException('Tipo de sesión no válido')
  }

  return this.prisma.statSession.create({
    data: {
      teamId,
      type: data.type as any,
      label: data.label.trim(),
      statDate: new Date(data.statDate),
      opponent: data.opponent?.trim() || null,
      createdById: userId,
      isCustom: true,
      customMetricIds: data.customMetricIds,
    },
    select: {
      id: true,
      label: true,
      type: true,
      statDate: true,
      isCustom: true,
      customMetricIds: true,
    },
  })
}

  // ─────────────────────────────────────────────
  // UPDATE HEADER
  // ─────────────────────────────────────────────

  async updateHeader(
    userId: string,
    sessionId: string,
    dto: UpdateStatSessionDto,
  ) {
    const session = await this.prisma.statSession.findUnique({
      where: { id: sessionId },
      include: { match: { select: { id: true } } },
    })
    if (!session) throw new NotFoundException('Estadística no encontrada')
    await assertCanManageLiveStats(this.prisma, userId, session.teamId)

    const data: Prisma.StatSessionUpdateInput = {}
    if (dto.label !== undefined) data.label = dto.label
    if (dto.statDate !== undefined) data.statDate = new Date(dto.statDate)
    if (dto.opponent !== undefined) data.opponent = dto.opponent
    if (dto.teamScore !== undefined) data.teamScore = dto.teamScore
    if (dto.opponentScore !== undefined)
      data.opponentScore = dto.opponentScore

    // 👇 flag del agregado de entrenamientos
    if (dto.includeInTeamStats !== undefined) {
      // Solo tiene sentido para sesiones TRAINING.
      if (dto.includeInTeamStats && session.type !== 'TRAINING') {
        throw new BadRequestException(
          'Solo las sesiones de tipo TRAINING pueden añadirse al agregado de entrenamientos',
        )
      }
      data.includeInTeamStats = dto.includeInTeamStats
    }

    // 👇 Gestionar cierre y reapertura
    if (dto.reopen === true && session.closedAt) {
      data.closedAt = null
    } else if (dto.closedAt !== undefined) {
      // Si envían una fecha (ISO string), la guardamos. Si envían null o string vacío, cerramos con la fecha actual.
      data.closedAt = dto.closedAt ? new Date(dto.closedAt) : new Date()
    }

    await this.prisma.statSession.update({ where: { id: sessionId }, data })

    return this.getOne(userId, sessionId)
  }

  // ─────────────────────────────────────────────
  // DELETE
  // ─────────────────────────────────────────────

  async remove(userId: string, sessionId: string) {
    const session = await this.prisma.statSession.findUnique({
      where: { id: sessionId },
      select: { id: true, teamId: true },
    })
    if (!session) throw new NotFoundException('Estadística no encontrada')
    await assertCanManageLiveStats(this.prisma, userId, session.teamId)

    await this.prisma.statSession.delete({ where: { id: sessionId } })
    return { ok: true }
  }

  // ─────────────────────────────────────────────
  // PLAYERS (nuestros)
  // ─────────────────────────────────────────────

  async addPlayer(userId: string, sessionId: string, targetUserId: string) {
    const session = await this.prisma.statSession.findUnique({
      where: { id: sessionId },
      select: { id: true, teamId: true, matchId: true },
    })
    if (!session) throw new NotFoundException('Estadística no encontrada')
    await assertCanManageLiveStats(this.prisma, userId, session.teamId)

    const target = await this.prisma.user.findUnique({
      where: { id: targetUserId },
      select: { id: true, deletedAt: true },
    })
    if (!target || target.deletedAt) {
      throw new NotFoundException('Jugador no encontrado')
    }

    const existing = await this.prisma.matchPlayerStats.findUnique({
      where: {
        statSessionId_userId: {
          statSessionId: sessionId,
          userId: targetUserId,
        },
      },
      select: { id: true },
    })
    if (existing) {
      throw new ConflictException('El jugador ya está en esta estadística')
    }

    await this.prisma.matchPlayerStats.create({
      data: {
        statSessionId: sessionId,
        matchId: session.matchId,
        userId: targetUserId,
      },
    })

    return this.getOne(userId, sessionId)
  }

  async removePlayer(
    userId: string,
    sessionId: string,
    targetUserId: string,
  ) {
    const session = await this.prisma.statSession.findUnique({
      where: { id: sessionId },
      select: { id: true, teamId: true },
    })
    if (!session) throw new NotFoundException('Estadística no encontrada')
    await assertCanManageLiveStats(this.prisma, userId, session.teamId)

    await this.prisma.matchPlayerStats.deleteMany({
      where: { statSessionId: sessionId, userId: targetUserId },
    })

    return this.getOne(userId, sessionId)
  }

  // ─────────────────────────────────────────────
  // PLAYER STATS (nuestros)
  // ─────────────────────────────────────────────

  async updatePlayerStats(
    userId: string,
    sessionId: string,
    targetUserId: string,
    dto: UpdateSessionPlayerStatsDto,
  ) {
    const session = await this.prisma.statSession.findUnique({
      where: { id: sessionId },
      select: { id: true, teamId: true, matchId: true, type: true },
    })
    if (!session) throw new NotFoundException('Estadística no encontrada')
    await assertCanManageLiveStats(this.prisma, userId, session.teamId)

    if (
      dto.seconds !== undefined &&
      (dto.seconds < 0 || dto.seconds > 59)
    ) {
      throw new BadRequestException('seconds debe estar entre 0 y 59')
    }

    const current = await this.prisma.matchPlayerStats.findUnique({
      where: {
        statSessionId_userId: {
          statSessionId: sessionId,
          userId: targetUserId,
        },
      },
    })
    if (!current) {
      throw new NotFoundException(
        'El jugador no pertenece a esta estadística',
      )
    }

    const data: Prisma.MatchPlayerStatsUpdateInput = {}
    const passthrough: (keyof UpdateSessionPlayerStatsDto)[] = [
      'minutes',
      'seconds',
      'rebounds',
      'assists',
      'steals',
      'blocks',
      'turnovers',
      'fouls',
      'blocksAgainst',
      'foulsDrawn',
      'plusMinus',
    ]
    for (const f of passthrough) {
      const v = dto[f]
      if (v !== undefined) (data as any)[f] = v
    }

    const p2m =
      dto.twoPointersMade !== undefined
        ? dto.twoPointersMade
        : current.twoPointersMade
    const p2a =
      dto.twoPointersAttempted !== undefined
        ? dto.twoPointersAttempted
        : current.twoPointersAttempted
    const p3m =
      dto.threePointersMade !== undefined
        ? dto.threePointersMade
        : current.threePointersMade
    const p3a =
      dto.threePointersAttempted !== undefined
        ? dto.threePointersAttempted
        : current.threePointersAttempted
    const ftm =
      dto.freeThrowsMade !== undefined
        ? dto.freeThrowsMade
        : current.freeThrowsMade
    const fta =
      dto.freeThrowsAttempted !== undefined
        ? dto.freeThrowsAttempted
        : current.freeThrowsAttempted

    validateShotBreakdown({
      twoPointersMade: p2m,
      twoPointersAttempted: p2a,
      threePointersMade: p3m,
      threePointersAttempted: p3a,
      freeThrowsMade: ftm,
      freeThrowsAttempted: fta,
    })

    const derivedFg = derivedFieldGoals({
      twoPointersMade: p2m,
      twoPointersAttempted: p2a,
      threePointersMade: p3m,
      threePointersAttempted: p3a,
    })
    const recomputedPoints = pointsFromBreakdown({
      twoPointersMade: p2m,
      threePointersMade: p3m,
      freeThrowsMade: ftm,
    })

    ;(data as any).twoPointersMade = p2m
    ;(data as any).twoPointersAttempted = p2a
    ;(data as any).threePointersMade = p3m
    ;(data as any).threePointersAttempted = p3a
    ;(data as any).freeThrowsMade = ftm
    ;(data as any).freeThrowsAttempted = fta
    ;(data as any).fieldGoalsMade = derivedFg.fieldGoalsMade
    ;(data as any).fieldGoalsAttempted = derivedFg.fieldGoalsAttempted
    ;(data as any).points = recomputedPoints

    return this.prisma.matchPlayerStats.update({
      where: {
        statSessionId_userId: {
          statSessionId: sessionId,
          userId: targetUserId,
        },
      },
      data,
    })
  }

  // ─────────────────────────────────────────────
  // OPPONENTS (rivales)
  // ─────────────────────────────────────────────

  async getOpponents(userId: string, sessionId: string) {
    const session = await this.prisma.statSession.findUnique({
      where: { id: sessionId },
      select: { id: true, teamId: true },
    })
    if (!session) throw new NotFoundException('Estadística no encontrada')
    if (!(await canViewTeam(this.prisma, userId, session.teamId))) {
      throw new ForbiddenException('No tienes acceso a este equipo')
    }

    const opponents = await this.prisma.opponentPlayer.findMany({
      where: { statSessionId: sessionId },
      orderBy: { number: 'asc' },
      include: { stats: true },
    })

    return opponents.map((op) => ({
      id: op.id,
      opponentPlayerId: op.id,
      userId: op.userId,
      number: op.number,
      name: op.name,
      position: op.position,
      stats: op.stats,
    }))
  }

  async addOpponents(
    userId: string,
    sessionId: string,
    dto: AddStatSessionOpponentPlayersDto,
  ) {
    const session = await this.prisma.statSession.findUnique({
      where: { id: sessionId },
      select: { id: true, teamId: true },
    })
    if (!session) throw new NotFoundException('Estadística no encontrada')
    await assertCanManageLiveStats(this.prisma, userId, session.teamId)

    const numbers = dto.players.map((p) => p.number)
    const dup = numbers.find((n, i) => numbers.indexOf(n) !== i)
    if (dup !== undefined) {
      throw new BadRequestException(`Número de jugador duplicado: ${dup}`)
    }

    const existing = await this.prisma.opponentPlayer.findMany({
      where: { statSessionId: sessionId },
      select: { number: true },
    })

    if (existing.length + dto.players.length > MAX_OPPONENTS_PER_SESSION) {
      throw new BadRequestException(
        `Una sesión no puede tener más de ${MAX_OPPONENTS_PER_SESSION} rivales. Ya hay ${existing.length}.`,
      )
    }

    const existingNums = new Set(existing.map((e) => e.number))
    for (const n of numbers) {
      if (existingNums.has(n)) {
        throw new ConflictException(`Ya existe un rival con el número ${n}`)
      }
    }

    await this.prisma.opponentPlayer.createMany({
      data: dto.players.map((p) => ({
        statSessionId: sessionId,
        number: p.number,
        name: p.name ?? null,
        position: p.position ?? null,
      })),
    })

    return this.getOpponents(userId, sessionId)
  }

  async updateOpponentStats(
    userId: string,
    sessionId: string,
    opponentPlayerId: string,
    dto: UpdateStatSessionOpponentStatsDto,
  ) {
    const session = await this.prisma.statSession.findUnique({
      where: { id: sessionId },
      select: { id: true, teamId: true },
    })
    if (!session) throw new NotFoundException('Estadística no encontrada')
    await assertCanManageLiveStats(this.prisma, userId, session.teamId)

    const opponent = await this.prisma.opponentPlayer.findUnique({
      where: { id: opponentPlayerId },
      select: { id: true, statSessionId: true },
    })
    if (!opponent || opponent.statSessionId !== sessionId) {
      throw new NotFoundException('Jugador rival no encontrado')
    }

    const current = await this.prisma.opponentPlayerStats.findUnique({
      where: { opponentPlayerId: opponent.id },
    })

    // Recalcular puntos y TC a partir de 2P/3P/TL (fuente de verdad)
    const p2m =
      dto.twoPointersMade !== undefined
        ? dto.twoPointersMade
        : current?.twoPointersMade ?? 0
    const p2a =
      dto.twoPointersAttempted !== undefined
        ? dto.twoPointersAttempted
        : current?.twoPointersAttempted ?? 0
    const p3m =
      dto.threePointersMade !== undefined
        ? dto.threePointersMade
        : current?.threePointersMade ?? 0
    const p3a =
      dto.threePointersAttempted !== undefined
        ? dto.threePointersAttempted
        : current?.threePointersAttempted ?? 0
    const ftm =
      dto.freeThrowsMade !== undefined
        ? dto.freeThrowsMade
        : current?.freeThrowsMade ?? 0
    const fta =
      dto.freeThrowsAttempted !== undefined
        ? dto.freeThrowsAttempted
        : current?.freeThrowsAttempted ?? 0

    validateShotBreakdown({
      twoPointersMade: p2m,
      twoPointersAttempted: p2a,
      threePointersMade: p3m,
      threePointersAttempted: p3a,
      freeThrowsMade: ftm,
      freeThrowsAttempted: fta,
    })

    const derivedFg = derivedFieldGoals({
      twoPointersMade: p2m,
      twoPointersAttempted: p2a,
      threePointersMade: p3m,
      threePointersAttempted: p3a,
    })
    const recomputedPoints = pointsFromBreakdown({
      twoPointersMade: p2m,
      threePointersMade: p3m,
      freeThrowsMade: ftm,
    })

    const data: any = {
      twoPointersMade: p2m,
      twoPointersAttempted: p2a,
      threePointersMade: p3m,
      threePointersAttempted: p3a,
      freeThrowsMade: ftm,
      freeThrowsAttempted: fta,
      fieldGoalsMade: derivedFg.fieldGoalsMade,
      fieldGoalsAttempted: derivedFg.fieldGoalsAttempted,
      points: recomputedPoints,
    }

    const passthrough: (keyof UpdateStatSessionOpponentStatsDto)[] = [
      'minutes',
      'seconds',
      'rebounds',
      'reboundsOff',
      'reboundsDef',
      'assists',
      'steals',
      'blocks',
      'turnovers',
      'fouls',
      'blocksAgainst',
      'foulsDrawn',
      'plusMinus',
    ]
    for (const f of passthrough) {
      const v = dto[f]
      if (v !== undefined) data[f] = v
    }

    return this.prisma.opponentPlayerStats.upsert({
      where: { opponentPlayerId: opponent.id },
      update: data,
      create: {
        opponentPlayerId: opponent.id,
        ...data,
      },
    })
  }

  async removeOpponentPlayer(
    userId: string,
    sessionId: string,
    opponentPlayerId: string,
  ) {
    const session = await this.prisma.statSession.findUnique({
      where: { id: sessionId },
      select: { id: true, teamId: true },
    })
    if (!session) throw new NotFoundException('Estadística no encontrada')
    await assertCanManageLiveStats(this.prisma, userId, session.teamId)

    const opponent = await this.prisma.opponentPlayer.findUnique({
      where: { id: opponentPlayerId },
      select: { id: true, statSessionId: true },
    })
    if (!opponent || opponent.statSessionId !== sessionId) {
      throw new NotFoundException('Jugador rival no encontrado')
    }

    await this.prisma.opponentPlayer.delete({
      where: { id: opponentPlayerId },
    })

    return { ok: true }
  }

  // ─────────────────────────────────────────────
  // CANDIDATOS
  // ─────────────────────────────────────────────

  async getCandidates(userId: string, sessionId: string) {
    const session = await this.prisma.statSession.findUnique({
      where: { id: sessionId },
      select: {
        id: true,
        teamId: true,
        team: { select: { clubId: true, sport: true } },
      },
    })
    if (!session) throw new NotFoundException('Estadística no encontrada')
    if (!(await canViewTeam(this.prisma, userId, session.teamId))) {
      throw new ForbiddenException('No tienes acceso a este equipo')
    }

    const existing = await this.prisma.matchPlayerStats.findMany({
      where: { statSessionId: sessionId },
      select: { userId: true },
    })
    const excludeIds = existing.map((e) => e.userId)

    const memberships = await this.prisma.teamMembership.findMany({
      where: {
        roles: { some: { roleRef: { name: 'PLAYER' } } },
        status: 'ACTIVE',
        team: {
          clubId: session.team.clubId,
          sport: session.team.sport,
          id: { not: session.teamId },
        },
        userId: excludeIds.length > 0 ? { notIn: excludeIds } : undefined,
      },
      include: {
        user: { select: USER_SELECT },
        team: {
          select: { id: true, name: true, category: true, sport: true },
        },
      },
      orderBy: [{ team: { name: 'asc' } }, { user: { lastName: 'asc' } }],
    })

    return memberships.map((m) => ({
      id: m.user.id,
      userId: m.user.id,
      name: m.user.name,
      lastName: m.user.lastName,
      username: m.user.username,
      avatar: m.user.avatar,
      isGhost: m.user.isGhost,
      number: m.jerseyNumber,
      position: m.position,
      teamId: m.team.id,
      team: {
        id: m.team.id,
        name: m.team.name,
        category: m.team.category,
        sport: m.team.sport,
      },
    }))
  }

  // ─────────────────────────────────────────────
  // HELPERS
  // ─────────────────────────────────────────────

  private toSessionSummary(s: {
    id: string
    teamId: string
    matchId: string | null
    type: StatSessionType
    label: string
    statDate: Date
    opponent: string | null
    location?: string | null
    teamScore: number | null
    opponentScore: number | null
    createdAt: Date
    includeInTeamStats: boolean
    closedAt: Date | null
    match: {
      id: string
      opponent: string
      date: Date
      location: string
      teamScore: number | null
      opponentScore: number | null
      season: string | null
      status: string
    } | null
    _count: { playerStats: number }
  }) {
    return {
      id: s.id,
      teamId: s.teamId,
      matchId: s.matchId,
      type: s.type,
      label: s.label,
      statDate: s.statDate.toISOString(),
      opponent: s.opponent,
      location: s.location ?? s.match?.location ?? null,
      teamScore: s.match?.teamScore ?? s.teamScore,
      opponentScore: s.match?.opponentScore ?? s.opponentScore,
      playerCount: s._count.playerStats,
      includeInTeamStats: s.includeInTeamStats,
      closedAt: s.closedAt ? s.closedAt.toISOString() : null,
      match: s.match
        ? {
            id: s.match.id,
            opponent: s.match.opponent,
            date: s.match.date.toISOString(),
            location: s.match.location,
            season: s.match.season,
            status: s.match.status,
          }
        : null,
      createdAt: s.createdAt.toISOString(),
    }
  }

// ─── Sesiones personalizadas ──────────────────────────────

  async createCustomEvent(
    userId: string,
    sessionId: string,
    data: {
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
    const session = await this.prisma.statSession.findUnique({
      where: { id: sessionId },
      select: {
        id: true,
        teamId: true,
        isCustom: true,
        closedAt: true,
        customMetricIds: true,
      },
    })

    if (!session) throw new NotFoundException('Sesión no encontrada')
    if (!session.isCustom) {
      throw new BadRequestException('Esta sesión no es personalizada')
    }
    if (session.closedAt) {
      throw new ForbiddenException('La sesión está cerrada')
    }
    if (!(await canEditTeam(this.prisma, userId, session.teamId))) {
      throw new ForbiddenException('No tienes permisos')
    }
    if (!session.customMetricIds.includes(data.metricId)) {
      throw new BadRequestException('La métrica no pertenece a esta sesión')
    }

    const metric = await this.prisma.customMetric.findUnique({
      where: { id: data.metricId },
      select: { id: true, type: true, teamId: true },
    })
    if (!metric || metric.teamId !== session.teamId) {
      throw new NotFoundException('Métrica no encontrada')
    }

    const targetId = String(data.targetId ?? '').trim()
    if (!targetId) throw new BadRequestException('Destino no válido')
    if (!['PLAYER', 'TEAM', 'OPPONENT'].includes(data.targetType)) {
      throw new BadRequestException('Tipo de destino no válido')
    }

    const eventData: any = {
      statSessionId: sessionId,
      metricId: data.metricId,
      targetId,
      targetType: data.targetType,
      period: data.period ?? 1,
      clockSeconds: data.clockSeconds ?? null,
    }

    if (metric.type === 'COUNTER') {
      const v = Number(data.value ?? 1)
      if (!Number.isFinite(v) || v === 0) {
        throw new BadRequestException('Valor no válido')
      }
      eventData.value = Math.trunc(v)
      eventData.made = null
      eventData.attempted = null
    } else {
      const made = Number(data.made ?? 0)
      const att = Number(data.attempted ?? 0)
      if (
        !Number.isFinite(made) ||
        !Number.isFinite(att) ||
        made < 0 ||
        att < 0 ||
        made > att
      ) {
        throw new BadRequestException('Aciertos/intentos no válidos')
      }
      eventData.value = 0
      eventData.made = Math.trunc(made)
      eventData.attempted = Math.trunc(att)
    }

    return this.prisma.customStatEvent.create({
      data: eventData,
      select: {
        id: true,
        metricId: true,
        targetId: true,
        targetType: true,
        value: true,
        made: true,
        attempted: true,
        period: true,
        clockSeconds: true,
        createdAt: true,
      },
    })
  }

async voidCustomEvent(
  userId: string,
  sessionId: string,
  eventId: string,
) {
  const session = await this.prisma.statSession.findUnique({
    where: { id: sessionId },
    select: { id: true, teamId: true, isCustom: true, closedAt: true },
  })

  if (!session) throw new NotFoundException('Sesión no encontrada')
  if (!session.isCustom) throw new BadRequestException('Esta sesión no es personalizada')
  if (session.closedAt) throw new ForbiddenException('La sesión está cerrada')

  if (!(await canEditTeam(this.prisma, userId, session.teamId))) {
    throw new ForbiddenException('No tienes permisos')
  }

  const event = await this.prisma.customStatEvent.findUnique({
    where: { id: eventId },
    select: { id: true, statSessionId: true, voidedAt: true },
  })

  if (!event || event.statSessionId !== sessionId) {
    throw new NotFoundException('Evento no encontrado')
  }

  if (event.voidedAt) throw new BadRequestException('El evento ya fue anulado')

  return this.prisma.customStatEvent.update({
    where: { id: eventId },
    data: { voidedAt: new Date(), voidedById: userId },
  })
}

async closeCustomSession(userId: string, sessionId: string) {
  const session = await this.prisma.statSession.findUnique({
    where: { id: sessionId },
    select: { id: true, teamId: true, isCustom: true, closedAt: true },
  })

  if (!session) throw new NotFoundException('Sesión no encontrada')
  if (!session.isCustom) throw new BadRequestException('Esta sesión no es personalizada')
  if (session.closedAt) throw new BadRequestException('La sesión ya está cerrada')

  if (!(await canEditTeam(this.prisma, userId, session.teamId))) {
    throw new ForbiddenException('No tienes permisos')
  }

  return this.prisma.statSession.update({
    where: { id: sessionId },
    data: { closedAt: new Date() },
    select: { id: true, closedAt: true },
  })
}

  async reopenCustomSession(userId: string, sessionId: string) {
    const session = await this.prisma.statSession.findUnique({
      where: { id: sessionId },
      select: { id: true, teamId: true, isCustom: true, closedAt: true },
    })
    if (!session) throw new NotFoundException('Sesión no encontrada')
    if (!session.isCustom) {
      throw new BadRequestException('Esta sesión no es personalizada')
    }
    if (!session.closedAt) {
      throw new BadRequestException('La sesión no está cerrada')
    }
    if (!(await canEditTeam(this.prisma, userId, session.teamId))) {
      throw new ForbiddenException('No tienes permisos')
    }
    return this.prisma.statSession.update({
      where: { id: sessionId },
      data: { closedAt: null },
      select: { id: true, closedAt: true },
    })
  }

    async updateCustomRoster(
    userId: string,
    sessionId: string,
    data: {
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
    const session = await this.prisma.statSession.findUnique({
      where: { id: sessionId },
      select: {
        id: true,
        teamId: true,
        isCustom: true,
        closedAt: true,
        customRoster: true,
        opponentPlayers: { select: { id: true, number: true } },
        team: {
          select: {
            memberships: {
              select: { userId: true, status: true },
            },
          },
        },
      },
    })

    if (!session) throw new NotFoundException('Sesión no encontrada')
    if (!session.isCustom) {
      throw new BadRequestException('Esta sesión no es personalizada')
    }
    if (session.closedAt) {
      throw new ForbiddenException('La sesión está cerrada')
    }
    if (!(await canEditTeam(this.prisma, userId, session.teamId))) {
      throw new ForbiddenException('No tienes permisos')
    }

    const activePlayerIds = session.team.memberships
      .filter((m) => m.status === 'ACTIVE')
      .map((m) => m.userId)

    const playerIds = Array.from(new Set(data.playerIds ?? []))
    if (playerIds.some((id) => !activePlayerIds.includes(id))) {
      throw new BadRequestException(
        'Alguna jugadora no pertenece al equipo o no está activa',
      )
    }

    const opponents = data.opponents ?? []
    if (opponents.length > 15) {
      throw new BadRequestException('Máximo 15 rivales por sesión')
    }
    const numbers = opponents.map((o) => Math.trunc(Number(o.number)))
    if (
      numbers.some((n) => !Number.isFinite(n) || n < 1 || n > 999) ||
      new Set(numbers).size !== numbers.length
    ) {
      throw new BadRequestException('Dorsales de rival no válidos o repetidos')
    }
    const existingIds = session.opponentPlayers.map((o) => o.id)
    if (opponents.some((o) => o.id && !existingIds.includes(o.id))) {
      throw new BadRequestException('Algún rival no pertenece a esta sesión')
    }

    const prevCfg = (session.customRoster ?? {}) as {
      playerIds?: string[]
    }
    const prevPlayerIds = prevCfg.playerIds?.length
      ? prevCfg.playerIds
      : activePlayerIds
    const removedPlayers = prevPlayerIds.filter((id) => !playerIds.includes(id))
    const keptOppIds = opponents.filter((o) => o.id).map((o) => o.id as string)
    const removedOppIds = existingIds.filter((id) => !keptOppIds.includes(id))

    let affected = 0
    if (removedPlayers.length > 0 || removedOppIds.length > 0) {
      affected = await this.prisma.customStatEvent.count({
        where: {
          statSessionId: sessionId,
          voidedAt: null,
          OR: [
            { targetType: 'PLAYER', targetId: { in: removedPlayers } },
            { targetType: 'OPPONENT', targetId: { in: removedOppIds } },
          ],
        },
      })
      if (affected > 0 && !data.voidRemovedEvents) {
        throw new BadRequestException({
          code: 'ROSTER_HAS_EVENTS',
          message: `Las jugadoras que quitas tienen ${affected} registros. Confirma su anulación para continuar.`,
          affectedEvents: affected,
        })
      }
    }

    const updated = opponents.filter((o) => o.id)
    const created = opponents.filter((o) => !o.id)

    const result = await this.prisma.$transaction(async (tx) => {
      if (affected > 0) {
        await tx.customStatEvent.updateMany({
          where: {
            statSessionId: sessionId,
            voidedAt: null,
            OR: [
              { targetType: 'PLAYER', targetId: { in: removedPlayers } },
              { targetType: 'OPPONENT', targetId: { in: removedOppIds } },
            ],
          },
          data: { voidedAt: new Date(), voidedById: userId },
        })
      }

      // Fase 1: libera dorsales (borra quitados + numeración temporal negativa)
      await tx.statSession.update({
        where: { id: sessionId },
        data: {
          opponentPlayers: {
            deleteMany: { id: { in: removedOppIds } },
            update: updated.map((o, i) => ({
              where: { id: o.id as string },
              data: { number: -(i + 1) },
            })),
          },
        },
      })

      // Fase 2: dorsales finales + altas
      const withRows = await tx.statSession.update({
        where: { id: sessionId },
        data: {
          opponentPlayers: {
            update: updated.map((o) => ({
              where: { id: o.id as string },
              data: {
                number: Math.trunc(Number(o.number)),
                name: o.name?.trim() || null,
                position: o.position?.trim() || null,
              },
            })),
            create: created.map((o) => ({
              number: Math.trunc(Number(o.number)),
              name: o.name?.trim() || null,
              position: o.position?.trim() || null,
            })),
          },
        },
        include: { opponentPlayers: { select: { id: true, number: true } } },
      })

      const byNumber = new Map(withRows.opponentPlayers.map((r) => [r.number, r.id]))
      const opponentIds = opponents
        .map((o) => o.id ?? byNumber.get(Math.trunc(Number(o.number))))
        .filter((id): id is string => !!id)

      await tx.statSession.update({
        where: { id: sessionId },
        data: { customRoster: { playerIds, opponentIds } },
      })

      return { id: sessionId, playerIds, opponentIds, voidedEvents: affected }
    })

    return result
  }

  async deleteCustomSession(userId: string, sessionId: string) {
    const session = await this.prisma.statSession.findUnique({
      where: { id: sessionId },
      select: { id: true, teamId: true, isCustom: true },
    })

    if (!session) throw new NotFoundException('Sesión no encontrada')
    if (!session.isCustom) {
      throw new BadRequestException('Esta sesión no es personalizada')
    }
    if (!(await canEditTeam(this.prisma, userId, session.teamId))) {
      throw new ForbiddenException('No tienes permisos')
    }

    // Los CustomStatEvent, OpponentPlayer, etc. se borran en cascada (FK).
    await this.prisma.statSession.delete({ where: { id: sessionId } })
    return { deleted: true, id: sessionId }
  }

  async updateSessionMetrics(
    userId: string,
    sessionId: string,
    data: { customMetricIds: string[]; voidRemovedEvents?: boolean },
  ) {
    const session = await this.prisma.statSession.findUnique({
      where: { id: sessionId },
      select: {
        id: true,
        teamId: true,
        isCustom: true,
        closedAt: true,
        customMetricIds: true,
      },
    })

    if (!session) throw new NotFoundException('Sesión no encontrada')
    if (!session.isCustom) {
      throw new BadRequestException('Esta sesión no es personalizada')
    }
    if (session.closedAt) {
      throw new ForbiddenException('La sesión está cerrada')
    }
    if (!(await canEditTeam(this.prisma, userId, session.teamId))) {
      throw new ForbiddenException('No tienes permisos')
    }

    const ids = Array.from(
      new Set((data.customMetricIds ?? []).map((x) => String(x))),
    )
    if (ids.length === 0) {
      throw new BadRequestException('La sesión debe medir al menos una métrica')
    }
    if (ids.length > 20) {
      throw new BadRequestException('Máximo 20 métricas por sesión')
    }

    const found = await this.prisma.customMetric.findMany({
      where: { id: { in: ids }, teamId: session.teamId },
      select: { id: true },
    })
    if (found.length !== ids.length) {
      throw new BadRequestException(
        'Alguna métrica no existe o no pertenece a este equipo',
      )
    }

    const removed = session.customMetricIds.filter((id) => !ids.includes(id))
    let affected = 0
    if (removed.length > 0) {
      affected = await this.prisma.customStatEvent.count({
        where: {
          statSessionId: sessionId,
          metricId: { in: removed },
          voidedAt: null,
        },
      })
      if (affected > 0 && !data.voidRemovedEvents) {
        throw new BadRequestException({
          code: 'METRIC_HAS_EVENTS',
          message: `Las métricas que quitas tienen ${affected} registros. Confirma su anulación para continuar.`,
          affectedEvents: affected,
        })
      }
    }

    await this.prisma.$transaction(async (tx) => {
      if (affected > 0) {
        await tx.customStatEvent.updateMany({
          where: {
            statSessionId: sessionId,
            metricId: { in: removed },
            voidedAt: null,
          },
          data: { voidedAt: new Date(), voidedById: userId },
        })
      }
      await tx.statSession.update({
        where: { id: sessionId },
        data: { customMetricIds: ids },
      })
    })

    return { id: sessionId, customMetricIds: ids, voidedEvents: affected }
  }

  async getCustomSnapshot(userId: string, sessionId: string) {
    const session = await this.prisma.statSession.findUnique({
      where: { id: sessionId },
      select: {
        id: true,
        teamId: true,
        isCustom: true,
        closedAt: true,
        customMetricIds: true,
        customRoster: true,
        label: true,
        statDate: true,
        type: true,
        opponent: true,
        team: { select: { id: true, name: true, sport: true } },
        opponentPlayers: {
          select: { id: true, number: true, name: true, position: true },
          orderBy: { number: 'asc' },
        },
      },
    })

    if (!session) throw new NotFoundException('Sesión no encontrada')
    if (!session.isCustom) {
      throw new BadRequestException('Esta sesión no es personalizada')
    }
    if (!(await canViewTeam(this.prisma, userId, session.teamId))) {
      throw new ForbiddenException('No tienes acceso')
    }

    const found = await this.prisma.customMetric.findMany({
      where: { id: { in: session.customMetricIds } },
      select: { id: true, name: true, type: true },
    })
    const byId = new Map(found.map((m) => [m.id, m]))
    const metrics = session.customMetricIds
      .map((id) => byId.get(id))
      .filter((m): m is NonNullable<typeof m> => !!m)

    const events = await this.prisma.customStatEvent.findMany({
      where: { statSessionId: sessionId, voidedAt: null },
      select: {
        id: true,
        metricId: true,
        targetId: true,
        targetType: true,
        value: true,
        made: true,
        attempted: true,
        period: true,
        clockSeconds: true,
        createdAt: true,
      },
      orderBy: { createdAt: 'desc' },
    })

    const snapshot: Record<
      string,
      Record<string, { value: number; made: number; attempted: number }>
    > = {}

    for (const e of events) {
      if (!snapshot[e.targetId]) snapshot[e.targetId] = {}
      if (!snapshot[e.targetId][e.metricId]) {
        snapshot[e.targetId][e.metricId] = { value: 0, made: 0, attempted: 0 }
      }
      const cell = snapshot[e.targetId][e.metricId]
      cell.value += e.value ?? 0
      cell.made += e.made ?? 0
      cell.attempted += e.attempted ?? 0
    }

    const rosterCfg = (session.customRoster ?? {}) as {
      playerIds?: string[]
      opponentIds?: string[]
    }
    const rank = new Map((rosterCfg.opponentIds ?? []).map((id, i) => [id, i]))
    const opponents = [...session.opponentPlayers].sort(
      (a, b) =>
        (rank.get(a.id) ?? Number.MAX_SAFE_INTEGER) -
          (rank.get(b.id) ?? Number.MAX_SAFE_INTEGER) || a.number - b.number,
    )

    return {
      session: {
        id: session.id,
        teamId: session.teamId,
        label: session.label,
        statDate: session.statDate,
        type: session.type,
        opponent: session.opponent,
        closedAt: session.closedAt,
        teamName: session.team?.name ?? '',
        sport: session.team?.sport ?? null,
        customMetricIds: session.customMetricIds,
      },
      metrics,
      opponents,
      roster: {
        playerIds: rosterCfg.playerIds ?? [],
        opponentIds: rosterCfg.opponentIds ?? [],
      },
      events,
      snapshot,
    }
  }


}