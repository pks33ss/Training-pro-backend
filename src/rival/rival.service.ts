import {
  Injectable,
  NotFoundException,
  ForbiddenException,
  BadRequestException,
} from '@nestjs/common'
import { PrismaService } from '../prisma/prisma.service'


type Side = 'RIVAL' | 'VERSUS'

const num = (v: any) => {
  const n = Number(v)
  return Number.isFinite(n) ? Math.max(0, Math.floor(n)) : 0
}

const asSide = (v: any): Side => (v === 'VERSUS' ? 'VERSUS' : 'RIVAL')

const BASE_CATEGORIES = [
  'Prebenjamín',
  'Benjamín',
  'Alevín',
  'Infantil',
  'Cadete',
  'Júnior',
  'Sénior',
]

const norm = (s: string) =>
  (s ?? '')
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')

const SESSION_TYPES = ['COMPETITION', 'FRIENDLY', 'TRAINING', 'OTHER']

/** Lista blanca: solo columnas reales de RivalPlayerStats + derivados. */
function statsData(input: any) {
  const twoPM = num(input.twoPointersMade)
  const twoPA = Math.max(num(input.twoPointersAttempted), twoPM)
  const threePM = num(input.threePointersMade)
  const threePA = Math.max(num(input.threePointersAttempted), threePM)
  const ftM = num(input.freeThrowsMade)
  const ftA = Math.max(num(input.freeThrowsAttempted), ftM)
  const rebOff = num(input.reboundsOff)
  const rebDef = num(input.reboundsDef)

  return {
    minutes: input.minutes != null ? num(input.minutes) : null,
    seconds: input.seconds != null ? num(input.seconds) : null,
    reboundsOff: rebOff,
    reboundsDef: rebDef,
    rebounds: rebOff + rebDef,
    assists: num(input.assists),
    steals: num(input.steals),
    blocks: num(input.blocks),
    turnovers: num(input.turnovers),
    fouls: num(input.fouls),
    blocksAgainst: num(input.blocksAgainst),
    foulsDrawn: num(input.foulsDrawn),
    plusMinus: Number(input.plusMinus) || 0,
    twoPointersMade: twoPM,
    twoPointersAttempted: twoPA,
    threePointersMade: threePM,
    threePointersAttempted: threePA,
    freeThrowsMade: ftM,
    freeThrowsAttempted: ftA,
    points: 2 * twoPM + 3 * threePM + ftM,
  }
}

const ZERO = () => ({
  minutes: 0,
  seconds: 0,
  points: 0,
  rebounds: 0,
  reboundsOff: 0,
  reboundsDef: 0,
  assists: 0,
  steals: 0,
  blocks: 0,
  turnovers: 0,
  fouls: 0,
  blocksAgainst: 0,
  foulsDrawn: 0,
  plusMinus: 0,
  twoPointersMade: 0,
  twoPointersAttempted: 0,
  threePointersMade: 0,
  threePointersAttempted: 0,
  freeThrowsMade: 0,
  freeThrowsAttempted: 0,
})

@Injectable()
export class RivalService {
  constructor(private prisma: PrismaService) {}

  private readonly playersInclude = {
    players: {
      include: { stats: true },
      orderBy: [{ side: 'asc' as const }, { number: 'asc' as const }],
    },
  }

  private async verifyTeamAccess(userId: string, teamId: string) {
    if (!teamId || typeof teamId !== 'string') {
      throw new ForbiddenException('Equipo no válido')
    }

    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { role: true, deletedAt: true },
    })
    if (!user || user.deletedAt) {
      throw new ForbiddenException('Usuario no válido')
    }
    if (user.role === 'SUPER_ADMIN') return

    const team = await this.prisma.team.findUnique({
      where: { id: teamId },
      select: { id: true, clubId: true },
    })
    if (!team) throw new NotFoundException('Equipo no encontrado')

    const [membership, clubMember] = await Promise.all([
      this.prisma.teamMembership.findFirst({
        where: { userId, teamId, status: 'ACTIVE' },
        select: { id: true },
      }),
      this.prisma.clubMember.findFirst({
        where: { userId, clubId: team.clubId, isActive: true },
        select: { id: true },
      }),
    ])

    if (!membership && !clubMember) {
      throw new ForbiddenException('No tienes acceso a este equipo')
    }
  }

  private async sessionOrFail(sessionId: string) {
    const session = await this.prisma.rivalSession.findUnique({
      where: { id: sessionId },
      select: { id: true, teamId: true },
    })
    if (!session) throw new NotFoundException('Sesión no encontrada')
    return session
  }

  // ── Sesiones ────────────────────────────────────────────────

  async getRosters(userId: string, teamId: string) {
    await this.verifyTeamAccess(userId, teamId)
    const rosters = await this.prisma.rivalRoster.findMany({
      where: { teamId },
      orderBy: [{ opponentName: 'asc' }, { side: 'asc' }, { number: 'asc' }],
    })

    // Agrupar por (opponentName, side)
    const grouped = new Map<string, any>()
    for (const r of rosters) {
      const key = `${r.opponentName}||${r.side}`
      if (!grouped.has(key)) {
        grouped.set(key, {
          opponentName: r.opponentName,
          side: r.side,
          players: [],
        })
      }
      grouped.get(key).players.push({
        number: r.number,
        name: r.name,
        position: r.position,
      })
    }

    return Array.from(grouped.values()).sort((a, b) => a.opponentName.localeCompare(b.opponentName))
  }

  async saveRoster(
    userId: string,
    teamId: string,
    opponentName: string,
    side: string,
    players: { number: number; name?: string; position?: string }[],
  ) {
    await this.verifyTeamAccess(userId, teamId)

    const name = opponentName.trim()
    if (!name) throw new BadRequestException('El nombre del rival es obligatorio')

    const validSide = side === 'VERSUS' ? 'VERSUS' : 'RIVAL'

    // Borrar jugadores existentes de este rival/bando
    await this.prisma.rivalRoster.deleteMany({
      where: { teamId, opponentName: name, side: validSide },
    })

    // Crear nuevos
    if (players.length > 0) {
      await this.prisma.rivalRoster.createMany({
        data: players.map((p) => ({
          teamId,
          opponentName: name,
          side: validSide,
          number: p.number,
          name: p.name?.trim() || null,
          position: p.position?.trim() || null,
        })),
      })
    }

    return { opponentName: name, side: validSide, players }
  }

  async deleteRoster(userId: string, teamId: string, opponentName: string, side: string) {
    await this.verifyTeamAccess(userId, teamId)
    const validSide = side === 'VERSUS' ? 'VERSUS' : 'RIVAL'
    await this.prisma.rivalRoster.deleteMany({
      where: { teamId, opponentName, side: validSide },
    })
    return { deleted: true }
  }

  async clearSessionPlayers(userId: string, sessionId: string) {
    const base = await this.sessionOrFail(sessionId)
    await this.verifyTeamAccess(userId, base.teamId)
    await this.prisma.rivalPlayer.deleteMany({ where: { sessionId } })
    return { deleted: true, sessionId }
  }
  
  async getSessions(userId: string, teamId: string) {
    await this.verifyTeamAccess(userId, teamId)
    return this.prisma.rivalSession.findMany({
      where: { teamId },
      include: this.playersInclude,
      orderBy: { date: 'desc' },
    })
  }

  async getSession(userId: string, sessionId: string) {
    const base = await this.sessionOrFail(sessionId)
    await this.verifyTeamAccess(userId, base.teamId)
    return this.prisma.rivalSession.findUnique({
      where: { id: sessionId },
      include: this.playersInclude,
    })
  }

  async createSession(userId: string, teamId: string, dto: any) {
    await this.verifyTeamAccess(userId, teamId)

    const opponentName = String(dto?.opponentName ?? '').trim()
    if (!opponentName) {
      throw new BadRequestException('El nombre del rival es obligatorio')
    }
    const date = new Date(dto?.date)
    if (isNaN(date.getTime())) {
      throw new BadRequestException('Fecha inválida')
    }
    const type = SESSION_TYPES.includes(dto?.type) ? dto.type : 'COMPETITION'
    const versusName = String(dto?.versusName ?? '').trim() || null
    const category = String(dto?.category ?? '').trim() || null

    const seen = new Set<string>()
    const rows = (Array.isArray(dto?.players) ? dto.players : [])
      .map((p: any) => ({
        side: asSide(p?.side),
        number: num(p?.number),
        name: String(p?.name ?? '').trim() || null,
      }))
      .filter((p: any) => {
        const key = `${p.side}:${p.number}`
        if (seen.has(key)) return false
        seen.add(key)
        return true
      })

    return this.prisma.rivalSession.create({
      data: {
        teamId,
        category,
        date,
        type,
        opponentName,
        versusName,
        players: {
          create: rows.map((p: any) => ({
            side: p.side,
            number: p.number,
            name: p.name,
            stats: { create: {} },
          })),
        },
      },
      include: this.playersInclude,
    })
  }

  async updateSession(userId: string, sessionId: string, dto: any) {
    const base = await this.sessionOrFail(sessionId)
    await this.verifyTeamAccess(userId, base.teamId)

    const data: any = {}
    if (dto?.opponentName !== undefined) {
      const v = String(dto.opponentName).trim()
      if (!v) throw new BadRequestException('El nombre del rival es obligatorio')
      data.opponentName = v
    }
    if (dto?.versusName !== undefined) {
      data.versusName = String(dto.versusName).trim() || null
    }
    if (dto?.category !== undefined) {
      data.category = String(dto.category).trim() || null
    }
    if (dto?.date !== undefined) {
      const d = new Date(dto.date)
      if (isNaN(d.getTime())) throw new BadRequestException('Fecha inválida')
      data.date = d
    }
    if (dto?.type !== undefined && SESSION_TYPES.includes(dto.type)) {
      data.type = dto.type
    }

    return this.prisma.rivalSession.update({
      where: { id: sessionId },
      data,
      include: this.playersInclude,
    })
  }

  async deleteSession(userId: string, sessionId: string) {
    const base = await this.sessionOrFail(sessionId)
    await this.verifyTeamAccess(userId, base.teamId)
    await this.prisma.rivalSession.delete({ where: { id: sessionId } })
    return { deleted: true, id: sessionId }
  }

  // ── Datos auxiliares para el formulario ─────────────────────

  async getCategories(userId: string, teamId: string) {
    await this.verifyTeamAccess(userId, teamId)

    const team = await this.prisma.team.findUnique({
      where: { id: teamId },
      select: { club: { select: { teams: { select: { category: true } } } } },
    })

    const raw = new Set<string>()
    for (const t of team?.club?.teams ?? []) {
      const c = (t.category ?? '').trim()
      if (c) raw.add(c)
    }
    const sessions = await this.prisma.rivalSession.findMany({
      where: { teamId },
      select: { category: true },
    })
    for (const s of sessions) {
      const c = (s.category ?? '').trim()
      if (c) raw.add(c)
    }

    // La etiqueta canónica gana: "junior", "Junior" y "Júnior" son una sola.
    const byNorm = new Map<string, string>()
    for (const c of BASE_CATEGORIES) byNorm.set(norm(c), c)
    for (const c of raw) {
      const k = norm(c)
      if (!byNorm.has(k)) byNorm.set(k, c)
    }

    const baseKeys = new Set(BASE_CATEGORIES.map(norm))
    const extras = Array.from(byNorm.entries())
      .filter(([k]) => !baseKeys.has(k))
      .map(([, label]) => label)
      .sort((a, b) => a.localeCompare(b))

    return [...BASE_CATEGORIES, ...extras]
  }
  /** Rivales ya usados (como rival o como contrincante) + su última plantilla. */
  async getKnownRivals(userId: string, teamId: string) {
    await this.verifyTeamAccess(userId, teamId)

    const [sessions, rosters] = await Promise.all([
      this.prisma.rivalSession.findMany({
        where: { teamId },
        include: this.playersInclude,
        orderBy: { date: 'desc' },
      }),
      this.prisma.rivalRoster.findMany({
        where: { teamId },
        orderBy: [{ opponentName: 'asc' }, { side: 'asc' }, { number: 'asc' }],
      }),
    ])

    const map = new Map<string, any>()

    // Primero cargar desde sesiones existentes
    const feed = (name: string, session: any, side: Side) => {
      const key = name.trim()
      if (!key) return
      if (!map.has(key)) {
        map.set(key, {
          name: key,
          categories: [] as string[],
          lastDate: session.date,
          roster: (session.players ?? [])
            .filter((p: any) => p.side === side)
            .map((p: any) => ({ number: p.number, name: p.name ?? '' })),
        })
      }
      const entry = map.get(key)
      const cat = (session.category ?? '').trim()
      if (cat && !entry.categories.includes(cat)) entry.categories.push(cat)
      if (entry.roster.length === 0) {
        const roster = (session.players ?? [])
          .filter((p: any) => p.side === side)
          .map((p: any) => ({ number: p.number, name: p.name ?? '' }))
        if (roster.length) entry.roster = roster
      }
    }

    for (const s of sessions) {
      feed(s.opponentName, s, 'RIVAL')
      if (s.versusName) feed(s.versusName, s, 'VERSUS')
    }

    // Luego sobrescribir con plantillas guardadas (si existen)
    for (const r of rosters) {
      const key = r.opponentName.trim()
      if (!key) continue
      if (!map.has(key)) {
        map.set(key, {
          name: key,
          categories: [],
          lastDate: new Date().toISOString(),
          roster: [],
        })
      }
      const entry = map.get(key)
      const roster = (r.side === 'RIVAL' ? entry.roster : [])
      if (r.side === 'RIVAL') {
        entry.roster = [{ number: r.number, name: r.name ?? '' }]
      } else {
        // Si es VERSUS, lo añadimos como roster separado
        if (!entry.rosterVersus) entry.rosterVersus = []
        entry.rosterVersus.push({ number: r.number, name: r.name ?? '' })
      }
    }

    return Array.from(map.values()).sort((a, b) => a.name.localeCompare(b.name))
  }

  // ── Jugadores ───────────────────────────────────────────────

  async addPlayers(
    userId: string,
    sessionId: string,
    side: Side,
    rows: { number: number; name?: string }[],
  ) {
    const base = await this.sessionOrFail(sessionId)
    await this.verifyTeamAccess(userId, base.teamId)

    const clean = (Array.isArray(rows) ? rows : [])
      .map((r) => ({ number: num(r?.number), name: String(r?.name ?? '').trim() || null }))

    const existing = await this.prisma.rivalPlayer.findMany({
      where: { sessionId, side },
      select: { number: true },
    })
    const taken = new Set(existing.map((e) => e.number))

    const created: any[] = []
    const skipped: number[] = []
    for (const r of clean) {
      if (taken.has(r.number)) {
        skipped.push(r.number)
        continue
      }
      taken.add(r.number)
      created.push(
        await this.prisma.rivalPlayer.create({
          data: { sessionId, side, number: r.number, name: r.name, stats: { create: {} } },
          include: { stats: true },
        }),
      )
    }
    return { created, skipped }
  }

  async deletePlayer(userId: string, playerId: string) {
    const player = await this.prisma.rivalPlayer.findUnique({
      where: { id: playerId },
      select: { id: true, session: { select: { teamId: true } } },
    })
    if (!player) throw new NotFoundException('Jugador no encontrado')
    await this.verifyTeamAccess(userId, player.session.teamId)
    await this.prisma.rivalPlayer.delete({ where: { id: playerId } })
    return { deleted: true, id: playerId }
  }

  async updatePlayerStats(userId: string, playerId: string, input: any) {
    const player = await this.prisma.rivalPlayer.findUnique({
      where: { id: playerId },
      select: { id: true, session: { select: { teamId: true } } },
    })
    if (!player) throw new NotFoundException('Jugador no encontrado')
    await this.verifyTeamAccess(userId, player.session.teamId)

    const data = statsData(input ?? {})
    return this.prisma.rivalPlayerStats.upsert({
      where: { rivalPlayerId: playerId },
      update: data,
      create: { rivalPlayerId: playerId, ...data },
    })
  }

  /** Importación de la plantilla CSV: upsert por (sesión, bando, dorsal). */
  async importRows(userId: string, sessionId: string, rows: any[]) {
    const base = await this.sessionOrFail(sessionId)
    await this.verifyTeamAccess(userId, base.teamId)
    if (!Array.isArray(rows) || rows.length === 0) {
      throw new BadRequestException('No hay filas que importar')
    }

    let players = 0
    let stats = 0
    for (const raw of rows) {
      const side = asSide(raw?.side)
      const number = num(raw?.number)
      const name = String(raw?.name ?? '').trim() || null

      const player = await this.prisma.rivalPlayer.upsert({
        where: { sessionId_side_number: { sessionId, side, number } },
        update: { ...(name ? { name } : {}) },
        create: { sessionId, side, number, name },
        select: { id: true },
      })
      players++

      const data = statsData(raw ?? {})
      await this.prisma.rivalPlayerStats.upsert({
        where: { rivalPlayerId: player.id },
        update: data,
        create: { rivalPlayerId: player.id, ...data },
      })
      stats++
    }
    return { players, stats }
  }

  // ── Agregados ───────────────────────────────────────────────

  async getAggregates(
    userId: string,
    teamId: string,
    filters: {
      rivalNames?: string[] | null
      versusNames?: string[] | null
      categories?: string[] | null
      playerKeys?: string[] | null
    },
  ) {
    await this.verifyTeamAccess(userId, teamId)

    const arr = (v: any): string[] | null =>
      Array.isArray(v) ? v.map((x) => String(x)) : null

    const rivalNames = arr(filters?.rivalNames)
    const versusNames = arr(filters?.versusNames)
    const categories = arr(filters?.categories)
    const playerKeys = arr(filters?.playerKeys)

    // Si algún filtro está vacío explícitamente ([]), no hay resultados
    if (
      [rivalNames, versusNames, categories, playerKeys].some(
        (a) => a !== null && a.length === 0,
      )
    ) {
      return []
    }

    const rivalNamesSet = rivalNames ? new Set(rivalNames) : null
    const versusNamesSet = versusNames ? new Set(versusNames) : null
    const categoriesSet = categories ? new Set(categories) : null
    const playerKeysSet = playerKeys ? new Set(playerKeys) : null

    const sessions = await this.prisma.rivalSession.findMany({
      where: { teamId },
      include: this.playersInclude,
      orderBy: { date: 'desc' },
    })

    const grouped = new Map<string, any>()

    for (const s of sessions) {
      // Filtro de categoría
      if (categoriesSet && !categoriesSet.has(s.category ?? '')) continue

      // Si hay filtro de equipos, la sesión debe tener al menos uno de esos equipos
      // como opponentName o versusName
      if (rivalNamesSet) {
        const hasOpponent = rivalNamesSet.has(s.opponentName)
        const hasVersus = s.versusName ? rivalNamesSet.has(s.versusName) : false
        if (!hasOpponent && !hasVersus) continue
      }

      for (const p of s.players ?? []) {
        // Determinar el equipo de este jugador en esta sesión
        const playerTeamName = p.side === 'RIVAL' ? s.opponentName : (s.versusName ?? '')
        const opponentTeamName = p.side === 'RIVAL' ? (s.versusName ?? '') : s.opponentName

        // Si hay filtro de equipos, el jugador debe pertenecer a uno de esos equipos
        if (rivalNamesSet && !rivalNamesSet.has(playerTeamName)) continue

        // Si hay filtro de contrincantes, el oponente debe estar en versusNames
        if (versusNamesSet && !opponentTeamName) continue
        if (versusNamesSet && !versusNamesSet.has(opponentTeamName)) continue

        // Filtro de jugador
        const pKey = `${p.number}||${p.name ?? ''}`
        if (playerKeysSet && !playerKeysSet.has(pKey)) continue

        // Agrupar por (equipo, jugador)
        const key = `${playerTeamName}||${p.number}||${p.name ?? ''}`
        if (!grouped.has(key)) {
          grouped.set(key, {
            teamName: playerTeamName,
            number: p.number,
            name: p.name,
            games: 0,
            matches: [] as string[],
            stats: ZERO(),
          })
        }
        const agg = grouped.get(key)
        const st = p.stats
        if (!st) continue
        agg.games += 1
        if (opponentTeamName) agg.matches.push(opponentTeamName)
        for (const k of Object.keys(agg.stats)) {
          agg.stats[k] += (st as any)[k] ?? 0
        }
      }
    }

    return Array.from(grouped.values())
      .filter((r) => r.games > 0)
      .sort((a, b) => a.teamName.localeCompare(b.teamName) || a.number - b.number)
  }

  private sanitizeMappingConfig(dto: any) {
  const geometry = dto?.geometry ?? {}
  return {
    mapping: Array.isArray(dto?.mapping)
      ? dto.mapping.map((t: any) => String(t))
      : [],
    preset: String(dto?.preset ?? 'feb'),
    delimiter: String(dto?.delimiter ?? '|'),
    keepEmpty: !!dto?.keepEmpty,
    skipHeaders: dto?.skipHeaders !== false,
    firstColNumber: !!dto?.firstColNumber,
    geometry: {
      rowTolerance: Number(geometry?.rowTolerance ?? 0.55),
      colGap: Number(geometry?.colGap ?? 0.9),
      alignColumns: geometry?.alignColumns !== false,
      alignTolerance: Number(geometry?.alignTolerance ?? 0.5),
    },
  }
}

async getMappingTemplates(userId: string, teamId: string) {
  await this.verifyTeamAccess(userId, teamId)
  return this.prisma.rivalMappingTemplate.findMany({
    where: { teamId },
    orderBy: [{ isDefault: 'desc' }, { name: 'asc' }],
  })
}

async saveMappingTemplate(userId: string, teamId: string, dto: any) {
  await this.verifyTeamAccess(userId, teamId)
  const name = String(dto?.name ?? '').trim()
  if (!name) throw new BadRequestException('El nombre de la plantilla es obligatorio')

  const config = this.sanitizeMappingConfig(dto)
  const isDefault = !!dto?.isDefault

  if (isDefault) {
    await this.prisma.rivalMappingTemplate.updateMany({
      where: { teamId, isDefault: true },
      data: { isDefault: false },
    })
  }

  return this.prisma.rivalMappingTemplate.upsert({
    where: { teamId_name: { teamId, name } },
    update: { config, isDefault },
    create: { teamId, name, config, isDefault },
  })
}

async deleteMappingTemplate(userId: string, teamId: string, templateId: string) {
  await this.verifyTeamAccess(userId, teamId)
  const template = await this.prisma.rivalMappingTemplate.findFirst({
    where: { id: templateId, teamId },
  })
  if (!template) throw new NotFoundException('Plantilla no encontrada')
  await this.prisma.rivalMappingTemplate.delete({ where: { id: templateId } })
  return { deleted: true, id: templateId }
}
}