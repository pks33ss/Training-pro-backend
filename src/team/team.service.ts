import { Injectable, NotFoundException, ForbiddenException } from '@nestjs/common'
import { PrismaService } from '../prisma/prisma.service'
import { CreateTeamDto } from './dto/create-team.dto'
import { UpdateTeamDto } from './dto/update-team.dto'
import { MailService } from '../mail/mail.service';
import { CloudinaryService } from '../cloudinary/cloudinary.service';
import {
  canViewTeam,
  canEditTeam,
  canManageMembers,
  canDeleteTeam,
  canInviteToClub,
  getRemovableRoles,
  getAddableRoles,
  isActiveClubMember,
  isSuperAdmin,
  getViewerLicenseSport,
} from '../common/access'
import { resolveTeamRoleId } from '../permissions/resolve-role-id'
import { normalizeMembershipRolesList } from '../common/serialize'
import { ensureLicenseSportOnTeamJoin } from '../common/license-sport'


@Injectable()
export class TeamService {

  constructor(
    private prisma: PrismaService,
    private mailService: MailService,
    private cloudinaryService: CloudinaryService,
  ) {}

  // ============================================
  // CRUD EQUIPOS
  // ============================================

  async create(userId: string, createTeamDto: CreateTeamDto) {
    if (!(await isActiveClubMember(this.prisma, userId, createTeamDto.clubId))) {
      throw new ForbiddenException('No tienes acceso a este club');
    }

    const adminTeamRoleId = await resolveTeamRoleId(
      this.prisma,
      createTeamDto.clubId,
      'ADMIN_TEAM',
    );

    const superAdmin = await isSuperAdmin(this.prisma, userId);
    const licenseOverride =
      superAdmin && createTeamDto.licenseType
        ? { licenseType: createTeamDto.licenseType }
        : {};

    const team = await this.prisma.$transaction(async (tx) => {
      const newTeam = await tx.team.create({
        data: {
          name: createTeamDto.name,
          sport: createTeamDto.sport || 'BASKETBALL',
          category: createTeamDto.category,
          season: createTeamDto.season,
          clubId: createTeamDto.clubId,
          primaryColor: createTeamDto.primaryColor,
          secondaryColor: createTeamDto.secondaryColor,
          logo: createTeamDto.logo,
          ...licenseOverride,
        },
        include: {
          club: true,
        },
      });

      await tx.teamMembership.create({
        data: {
          userId,
          teamId: newTeam.id,
          status: 'ACTIVE',
          roles: {
            create: [{ roleId: adminTeamRoleId }],
          },
        },
      });

      let clubMember = await tx.clubMember.findUnique({
        where: {
          userId_clubId: {
            userId,
            clubId: createTeamDto.clubId,
          },
        },
      });

      if (!clubMember) {
        const { resolveClubRoleId } = await import('../permissions/resolve-role-id');
        const defaultClubRoleId = await resolveClubRoleId(
          tx,
          createTeamDto.clubId,
          'MEMBER',
        );
        clubMember = await tx.clubMember.create({
          data: {
            userId,
            clubId: createTeamDto.clubId,
            roleId: defaultClubRoleId,
            isActive: true,
          },
        });
      }

      const adminTeamRoleInClub = await tx.role.findFirst({
        where: {
          clubId: createTeamDto.clubId,
          name: 'ADMIN_TEAM',
        },
        select: { id: true },
      });

      if (adminTeamRoleInClub) {
        const existingRole = await tx.clubMemberRole.findFirst({
          where: {
            clubMemberId: clubMember.id,
            roleId: adminTeamRoleInClub.id,
          },
          include: { teamScopes: true },
        });

        if (existingRole) {
          const alreadyHasThisTeam = existingRole.teamScopes.some(
            (ts) => ts.teamId === newTeam.id,
          );
          if (!alreadyHasThisTeam) {
            await tx.clubMemberRole.update({
              where: { id: existingRole.id },
              data: {
                ...(existingRole.scope === 'TEAMS'
                  ? { teamScopes: { create: { teamId: newTeam.id } } }
                  : {}),
              },
            });
          }
        } else {
          await tx.clubMemberRole.create({
            data: {
              clubMemberId: clubMember.id,
              roleId: adminTeamRoleInClub.id,
              scope: 'TEAMS',
              teamScopes: {
                create: { teamId: newTeam.id },
              },
            },
          });
        }
      }

      return newTeam;
    });

    // ✅ NUEVO — Asignación automática de licenseSport
    // (al user, al team y al club si son BETA y no lo tenían)
    await ensureLicenseSportOnTeamJoin(this.prisma, userId, team.id);

    const refreshedTeam = await this.prisma.team.findUniqueOrThrow({
      where: { id: team.id },
      include: { club: true },
    });

    const creator = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { name: true, lastName: true, email: true },
    });

    this.mailService
      .sendAdminNotification({
        eventTitle: 'Nuevo equipo creado',
        icon: '🏆',
        fields: [
          { label: 'Equipo', value: refreshedTeam.name },
          { label: 'Deporte', value: refreshedTeam.sport },
          ...(refreshedTeam.category ? [{ label: 'Categoría', value: refreshedTeam.category }] : []),
          ...(refreshedTeam.season ? [{ label: 'Temporada', value: refreshedTeam.season }] : []),
          { label: 'Club', value: refreshedTeam.club?.name ?? '(sin club)' },
          {
            label: 'Creador',
            value: creator
              ? `${creator.name} ${creator.lastName}`
              : '(desconocido)',
          },
          { label: 'ID', value: refreshedTeam.id },
        ],
      })
      .catch((err) => console.error('Error notificando creación de equipo:', err));

    return refreshedTeam;
  }

  // ============================================
  // LISTADO DE EQUIPOS POR CLUB
  // ============================================

  /**
   * Equipos de un club visibles para el usuario:
   * - Miembro activo del club → todos los equipos del club.
   * - No miembro del club pero con membresía activa en algún equipo → solo esos equipos.
   * - Ninguna de las dos → 403.
   */
  private async findTeamsForViewer(
    userId: string,
    clubId: string,
    orderBy?: { name: 'asc' | 'desc' },
  ) {
    console.log('findTeamsForViewer', { userId, clubId })
    const viewerSport = await getViewerLicenseSport(this.prisma, userId)
    const sportFilter = viewerSport ? { sport: viewerSport } : {}

    const include = {
      memberships: {
        where: {
          roles: { some: { roleRef: { name: 'PLAYER' } } },
          status: 'ACTIVE' as const,
        },
        select: { id: true },
      },
    }

    const isClubMember = await isActiveClubMember(this.prisma, userId, clubId)

    if (isClubMember) {
      return this.prisma.team.findMany({
        where: { clubId, ...sportFilter },
        include,
        ...(orderBy ? { orderBy } : {}),
      })
    }

    // No es miembro del club: solo los equipos donde participa
    const myTeams = await this.prisma.team.findMany({
      where: {
        clubId,
        ...sportFilter,
        memberships: { some: { userId, status: 'ACTIVE' } },
      },
      include,
      ...(orderBy ? { orderBy } : {}),
    })

    if (myTeams.length === 0) {
      // Sin ClubMember y sin ningún equipo activo (o ninguno del deporte de su licencia)
      const hasAnyMembership = await this.prisma.teamMembership.findFirst({
        where: { userId, status: 'ACTIVE', team: { clubId } },
        select: { id: true },
      })
      if (!hasAnyMembership) {
        throw new ForbiddenException('No tienes acceso a este club')
      }
    }

    return myTeams
  }

  async findAllByClub(userId: string, clubId: string) {
    return this.findTeamsForViewer(userId, clubId)
  }

  async findAllByClubWithMembers(userId: string, clubId: string) {
    return this.findTeamsForViewer(userId, clubId, { name: 'asc' })
  }

  async findOne(userId: string, teamId: string) {
    const team = await this.prisma.team.findUnique({
      where: { id: teamId },
      include: {
        club: true,
        memberships: {
          where: { status: 'ACTIVE' },
          include: {
            user: {
              select: {
                id: true,
                name: true,
                lastName: true,
                username: true,
                avatar: true,
                profilePhoto: true,
                email: true,
                isGhost: true,
              },
            },
            season: {
              select: { id: true, name: true, color: true },
            },
            roles: { include: { roleRef: { select: { name: true } } } },
          },
          orderBy: [{ jerseyNumber: 'asc' }],
        },
      },
    })

    if (!team) {
      throw new NotFoundException('Equipo no encontrado')
    }

    const teamWithRoles = {
      ...team,
      memberships: normalizeMembershipRolesList(team.memberships),
    }

    const myMembership = await this.prisma.teamMembership.findUnique({
      where: { userId_teamId: { userId, teamId } },
      include: { roles: { include: { roleRef: { select: { name: true } } } } },
    })

    const myMembershipPayload = myMembership
      ? {
          id: myMembership.id,
          status: myMembership.status,
          roles: myMembership.roles.map((r) => r.roleRef.name),
        }
      : null

    if (!(await canViewTeam(this.prisma, userId, teamId))) {
      throw new ForbiddenException('No tienes acceso a este equipo')
    }

    return { ...teamWithRoles, myMembership: myMembershipPayload }
  }

  // ============================================
  // PERMISOS DEL USER ACTUAL SOBRE ESTE EQUIPO
  // ============================================

  async getMyPermissions(userId: string, teamId: string) {
    const team = await this.prisma.team.findUnique({
      where: { id: teamId },
      select: { id: true, clubId: true },
    })
    if (!team) throw new NotFoundException('Equipo no encontrado')

    const canView = await canViewTeam(this.prisma, userId, teamId)
    if (!canView) {
      throw new ForbiddenException('No tienes acceso a este equipo')
    }

    const [canEdit, canManage, canDelete, canInvite, removableRoles, addableRoles] =
      await Promise.all([
        canEditTeam(this.prisma, userId, teamId),
        canManageMembers(this.prisma, userId, teamId),
        canDeleteTeam(this.prisma, userId, teamId),
        canInviteToClub(this.prisma, userId, team.clubId),
        getRemovableRoles(this.prisma, userId, teamId),
        getAddableRoles(this.prisma, userId, teamId),
      ])

    return {
      teamId,
      clubId: team.clubId,
      canView,
      canEdit,
      canManage,
      canDelete,
      canInvite,
      removableRoles,
      addableRoles,
    }
  }

  // ============================================
  // UPDATE / REMOVE
  // ============================================

  async update(userId: string, teamId: string, updateTeamDto: UpdateTeamDto) {
    if (!(await canEditTeam(this.prisma, userId, teamId))) {
      throw new ForbiddenException('No tienes permisos para editar este equipo')
    }

    // ✅ NUEVO — Solo el SUPER_ADMIN puede cambiar `licenseType` y `licenseSport`.
    // Si otro rol con permiso de edición lo envía, se ignora silenciosamente.
    const data: any = { ...updateTeamDto }
    const superAdmin = await isSuperAdmin(this.prisma, userId)
    if (!superAdmin && 'licenseType' in data) {
      delete data.licenseType
    }
    if (!superAdmin && 'licenseSport' in data) {
      delete data.licenseSport
    }

    return this.prisma.team.update({
      where: { id: teamId },
      data,
    })
  }

  async remove(userId: string, teamId: string) {
    if (!(await canDeleteTeam(this.prisma, userId, teamId))) {
      throw new ForbiddenException('No tienes permisos para eliminar este equipo')
    }

    return this.prisma.team.delete({
      where: { id: teamId },
    })
  }

  // ============================================
  // LOGO DEL EQUIPO
  // ============================================

  async uploadLogo(userId: string, teamId: string, base64Image: string) {
    if (!(await canEditTeam(this.prisma, userId, teamId))) {
      throw new ForbiddenException('No tienes permisos para editar este equipo')
    }

    const team = await this.prisma.team.findUnique({
      where: { id: teamId },
    })

    if (!team) {
      throw new NotFoundException('Equipo no encontrado')
    }

    const { url } = await this.cloudinaryService.uploadImage(
      base64Image,
      `training-pro/teams/${teamId}`,
    )

    return this.prisma.team.update({
      where: { id: teamId },
      data: { logo: url },
    })
  }

  async removeLogo(userId: string, teamId: string) {
    if (!(await canEditTeam(this.prisma, userId, teamId))) {
      throw new ForbiddenException('No tienes permisos para editar este equipo')
    }

    return this.prisma.team.update({
      where: { id: teamId },
      data: { logo: null },
    })
  }

async getOpponentPlayers(
  userId: string,
  teamId: string,
  query: {
    season?: string
    from?: string
    to?: string
    matchIds?: string
  } = {},
) {
  const team = await this.prisma.team.findUnique({
    where: { id: teamId },
    select: { id: true },
  })
  if (!team) throw new NotFoundException('Equipo no encontrado')
  if (!(await canViewTeam(this.prisma, userId, teamId))) {
    throw new ForbiddenException('No tienes acceso a este equipo')
  }

  const matchWhere: any = {
    teamId,
    status: 'FINISHED',
  }
  if (query.season) matchWhere.season = query.season
  if (query.from || query.to) {
    matchWhere.date = {}
    if (query.from) matchWhere.date.gte = new Date(query.from)
    if (query.to) {
      const t = new Date(query.to)
      t.setUTCHours(23, 59, 59, 999)
      matchWhere.date.lte = t
    }
  }
  if (query.matchIds) {
    const ids = query.matchIds
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean)
    if (ids.length > 0) matchWhere.id = { in: ids }
  }

  // Obtener partidos con su rival
  const matches = await this.prisma.match.findMany({
    where: matchWhere,
    select: {
      id: true,
      opponent: true,
      opponentScore: true,
    },
  })

  // Obtener jugadores rivales de esos partidos
  const rows = await this.prisma.matchOpponentPlayer.findMany({
    where: { match: matchWhere },
    include: { stats: true },
  })

  // Agrupar por rival
  const byOpponent = new Map<
    string,
    {
      matches: Set<string>
      opponentScore: number
      minutes: number
      seconds: number
      points: number
      rebounds: number
      reboundsOff: number
      reboundsDef: number
      assists: number
      steals: number
      blocks: number
      turnovers: number
      fouls: number
      fieldGoalsMade: number
      fieldGoalsAttempted: number
      threePointersMade: number
      threePointersAttempted: number
      freeThrowsMade: number
      freeThrowsAttempted: number
      blocksAgainst: number
      foulsDrawn: number
      plusMinus: number
    }
  >()

  // Inicializar acumuladores por rival
  for (const m of matches) {
    const opp = m.opponent || 'Desconocido'
    if (!byOpponent.has(opp)) {
      byOpponent.set(opp, {
        matches: new Set(),
        opponentScore: 0,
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
        fieldGoalsMade: 0,
        fieldGoalsAttempted: 0,
        threePointersMade: 0,
        threePointersAttempted: 0,
        freeThrowsMade: 0,
        freeThrowsAttempted: 0,
        blocksAgainst: 0,
        foulsDrawn: 0,
        plusMinus: 0,
      })
    }
    const acc = byOpponent.get(opp)!
    acc.matches.add(m.id)
    acc.opponentScore += m.opponentScore ?? 0
  }

  // Sumar stats de jugadores rivales
  for (const row of rows) {
    const match = matches.find((m) => m.id === row.matchId)
    if (!match) continue
    const opp = match.opponent || 'Desconocido'
    const acc = byOpponent.get(opp)
    if (!acc) continue

    const s = row.stats
    if (!s) continue

    acc.minutes += s.minutes ?? 0
    acc.seconds += s.seconds ?? 0
    acc.rebounds += s.rebounds
    acc.reboundsOff += s.reboundsOff
    acc.reboundsDef += s.reboundsDef
    acc.assists += s.assists
    acc.steals += s.steals
    acc.blocks += s.blocks
    acc.turnovers += s.turnovers
    acc.fouls += s.fouls
    acc.fieldGoalsMade += s.fieldGoalsMade
    acc.fieldGoalsAttempted += s.fieldGoalsAttempted
    acc.threePointersMade += s.threePointersMade
    acc.threePointersAttempted += s.threePointersAttempted
    acc.freeThrowsMade += s.freeThrowsMade
    acc.freeThrowsAttempted += s.freeThrowsAttempted
    acc.blocksAgainst += s.blocksAgainst
    acc.foulsDrawn += s.foulsDrawn
    acc.plusMinus += s.plusMinus ?? 0
  }

  // Convertir a array
  const result = Array.from(byOpponent.entries()).map(([name, acc]) => {
    const matchesCount = acc.matches.size
    acc.minutes += Math.floor(acc.seconds / 60)
    acc.seconds = acc.seconds % 60
    return {
      id: `opp-${name}`,
      userId: null,
      number: 0,
      name,
      position: null,
      stats: {
        matchesCount,
        minutes: acc.minutes,
        seconds: acc.seconds,
        points: acc.opponentScore,
        rebounds: acc.rebounds,
        reboundsOff: acc.reboundsOff,
        reboundsDef: acc.reboundsDef,
        assists: acc.assists,
        steals: acc.steals,
        blocks: acc.blocks,
        turnovers: acc.turnovers,
        fouls: acc.fouls,
        fieldGoalsMade: acc.fieldGoalsMade,
        fieldGoalsAttempted: acc.fieldGoalsAttempted,
        threePointersMade: acc.threePointersMade,
        threePointersAttempted: acc.threePointersAttempted,
        freeThrowsMade: acc.freeThrowsMade,
        freeThrowsAttempted: acc.freeThrowsAttempted,
        blocksAgainst: acc.blocksAgainst,
        foulsDrawn: acc.foulsDrawn,
        plusMinus: acc.plusMinus,
      },
    }
  })

  // Ordenar por puntos (descendente)
  result.sort((a, b) => b.stats.points - a.stats.points)

  return result
}
}