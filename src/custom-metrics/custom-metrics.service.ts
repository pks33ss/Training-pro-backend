import {
  Injectable,
  NotFoundException,
  ForbiddenException,
  BadRequestException,
} from '@nestjs/common'
import { PrismaService } from '../prisma/prisma.service'
import { canEditTeam } from '../common/access'

@Injectable()
export class CustomMetricsService {
  constructor(private prisma: PrismaService) {}

  async findByTeam(userId: string, teamId: string) {
    if (!(await canEditTeam(this.prisma, userId, teamId))) {
      throw new ForbiddenException('No tienes acceso a este equipo')
    }
    return this.prisma.customMetric.findMany({
      where: { teamId },
      orderBy: { name: 'asc' },
    })
  }

  async create(
    userId: string,
    data: { teamId: string; name: string; type: 'COUNTER' | 'SUCCESS_FAIL' },
  ) {
    if (!(await canEditTeam(this.prisma, userId, data.teamId))) {
      throw new ForbiddenException('No tienes permisos')
    }
    const name = data.name?.trim()
    if (!name) throw new BadRequestException('El nombre es obligatorio')
    if (!['COUNTER', 'SUCCESS_FAIL'].includes(data.type)) {
      throw new BadRequestException('Tipo de métrica no válido')
    }
    return this.prisma.customMetric.create({
      data: { teamId: data.teamId, name, type: data.type },
    })
  }

  async update(
    userId: string,
    id: string,
    data: { name?: string; type?: 'COUNTER' | 'SUCCESS_FAIL' },
  ) {
    const metric = await this.prisma.customMetric.findUnique({ where: { id } })
    if (!metric) throw new NotFoundException('Métrica no encontrada')
    if (!(await canEditTeam(this.prisma, userId, metric.teamId))) {
      throw new ForbiddenException('No tienes permisos')
    }

    // El tipo no puede cambiar si ya hay registros válidos en cualquier sesión.
    if (data.type && data.type !== metric.type) {
      const events = await this.prisma.customStatEvent.count({
        where: { metricId: id, voidedAt: null },
      })
      if (events > 0) {
        throw new BadRequestException(
          'No se puede cambiar el tipo: la métrica ya tiene registros. Crea una métrica nueva.',
        )
      }
    }

    const name = data.name !== undefined ? data.name.trim() : undefined
    if (name !== undefined && !name) {
      throw new BadRequestException('El nombre no puede estar vacío')
    }

    return this.prisma.customMetric.update({
      where: { id },
      data: {
        ...(name !== undefined && { name }),
        ...(data.type && { type: data.type }),
      },
    })
  }

  async remove(userId: string, id: string) {
    const metric = await this.prisma.customMetric.findUnique({ where: { id } })
    if (!metric) throw new NotFoundException('Métrica no encontrada')
    if (!(await canEditTeam(this.prisma, userId, metric.teamId))) {
      throw new ForbiddenException('No tienes permisos')
    }

    const events = await this.prisma.customStatEvent.count({
      where: { metricId: id },
    })
    if (events > 0) {
      throw new BadRequestException(
        'No se puede eliminar: la métrica tiene registros históricos. Quítala de las sesiones en su lugar.',
      )
    }

    const sessions = await this.prisma.statSession.findMany({
      where: { teamId: metric.teamId, customMetricIds: { has: id } },
      select: { id: true, customMetricIds: true },
    })

    await this.prisma.$transaction(async (tx) => {
      for (const s of sessions) {
        await tx.statSession.update({
          where: { id: s.id },
          data: {
            customMetricIds: s.customMetricIds.filter((x) => x !== id),
          },
        })
      }
      await tx.customMetric.delete({ where: { id } })
    })

    return { deleted: true, id }
  }
}