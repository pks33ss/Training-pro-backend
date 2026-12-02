import {
  Injectable,
  NotFoundException,
  BadRequestException,
  ForbiddenException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { CreateLibraryExerciseDto } from './dto/create-library-exercise.dto';
import { UpdateLibraryExerciseDto } from './dto/update-library-exercise.dto';
import { MediaType } from '@prisma/client'

const MAX_LIBRARY_EXERCISES = 500;

@Injectable()
export class LibraryService {
  constructor(private prisma: PrismaService) {}

  // ============================================
  // HELPERS
  // ============================================

  private normalizeTags(tags?: string[]): string[] {
    if (!tags || tags.length === 0) return [];
    const seen = new Set<string>();
    const out: string[] = [];
    for (const raw of tags) {
      const t = (raw ?? '').trim().toLowerCase();
      if (!t) continue;
      if (seen.has(t)) continue;
      seen.add(t);
      out.push(t);
    }
    return out;
  }



  // ============================================
  // CRUD
  // ============================================

  async create(userId: string, dto: CreateLibraryExerciseDto) {
    const count = await this.prisma.libraryExercise.count({
      where: { ownerId: userId },
    });

    if (count >= MAX_LIBRARY_EXERCISES) {
      throw new BadRequestException(
        `Has alcanzado el límite de ${MAX_LIBRARY_EXERCISES} ejercicios en tu biblioteca`,
      );
    }

    return this.prisma.libraryExercise.create({
      data: {
        ownerId: userId,
        name: dto.name,
        description: dto.description,
        category: dto.category,
        tags: this.normalizeTags(dto.tags),
        duration: dto.duration,
        difficulty: dto.difficulty,
      },
      include: { media: true },
    });
  }

async findAll(userId: string, filters: { q?: string; category?: string; difficulty?: string; tag?: string }) {
  const where: any = { ownerId: userId }
  if (filters.q) {
    where.OR = [
      { name: { contains: filters.q, mode: 'insensitive' } },
      { description: { contains: filters.q, mode: 'insensitive' } },
    ]
  }
  if (filters.category) where.category = filters.category
  if (filters.difficulty) where.difficulty = filters.difficulty
  if (filters.tag) where.tags = { has: filters.tag }

  const exercises = await this.prisma.libraryExercise.findMany({
    where,
    include: {
      media: true,
      shares: {
        select: { id: true, sharedWithUserId: true, sharedWith: { select: { id: true, name: true, lastName: true } } },
      },
    },
    orderBy: { createdAt: 'desc' },
  })

  return exercises.map((ex) => ({
    ...ex,
    sharedCount: ex.shares.length,
    sharedWith: ex.shares.map((s) => s.sharedWith),
  }))
}

  async findOne(userId: string, id: string) {
    const exercise = await this.prisma.libraryExercise.findFirst({
      where: { id, ownerId: userId },
      include: { media: true },
    });

    if (!exercise) {
      throw new NotFoundException('Ejercicio de biblioteca no encontrado');
    }

    return exercise;
  }

  async update(userId: string, id: string, dto: UpdateLibraryExerciseDto) {
    await this.ensureOwnership(userId, id);

    const data: any = {};
    if (dto.name !== undefined) data.name = dto.name;
    if (dto.description !== undefined) data.description = dto.description;
    if (dto.category !== undefined) data.category = dto.category;
    if (dto.duration !== undefined) data.duration = dto.duration;
    if (dto.difficulty !== undefined) data.difficulty = dto.difficulty;
    if (dto.tags !== undefined) data.tags = this.normalizeTags(dto.tags);

    return this.prisma.libraryExercise.update({
      where: { id },
      data,
      include: { media: true },
    });
  }

  async remove(userId: string, id: string) {
    await this.ensureOwnership(userId, id);
    return this.prisma.libraryExercise.delete({ where: { id } });
  }

  // ============================================
  // MEDIA
  // ============================================

async addMedia(
  userId: string,
  exerciseId: string,
  url: string,
  type: MediaType,
  title?: string,
  description?: string,
  tacticalData?: any,
) {
  const exercise = await this.prisma.libraryExercise.findUnique({
    where: { id: exerciseId },
    select: { id: true, ownerId: true },
  })

  if (!exercise) throw new NotFoundException('Ejercicio no encontrado')
    if (exercise.ownerId !== userId) {
      throw new ForbiddenException('No eres el propietario de este ejercicio')
    }
    const ALLOWED_TYPES: MediaType[] = [
      'IMAGE', 'VIDEO', 'LINK', 'PDF', 'DOCUMENT', 'AUDIO', 'FILE',
    ]
    if (!ALLOWED_TYPES.includes(type)) {
      throw new BadRequestException('Tipo de archivo no permitido')
    }
    if (type !== 'LINK' && url.startsWith('data:')) {
      const base64 = url.slice(url.indexOf(',') + 1)
      const bytes = Math.floor((base64.length * 3) / 4)
      if (bytes > 10 * 1024 * 1024) {
        throw new BadRequestException('El archivo supera el límite de 10 MB')
      }
    }
    return this.prisma.libraryMedia.create({
    data: {
      url,
      type,
      title,
      description,
      libraryExerciseId: exerciseId,
      tacticalData,
    },
  })
}

  async removeMedia(userId: string, mediaId: string) {
    const media = await this.prisma.libraryMedia.findFirst({
      where: {
        id: mediaId,
        libraryExercise: { ownerId: userId },
      },
    });

    if (!media) {
      throw new NotFoundException('Media no encontrada');
    }

    return this.prisma.libraryMedia.delete({ where: { id: mediaId } });
  }

  // ── Compartir ────────────────────────────────────────────
async shareExercise(userId: string, exerciseId: string, targetUserIds: string[]) {
  const exercise = await this.prisma.libraryExercise.findUnique({
    where: { id: exerciseId },
    select: { id: true, ownerId: true },
  })
  if (!exercise) throw new NotFoundException('Ejercicio no encontrado')
  if (exercise.ownerId !== userId) {
    throw new ForbiddenException('No eres el propietario de este ejercicio')
  }

  const cleanIds = Array.from(new Set((targetUserIds ?? []).filter((id) => id && id !== userId)))

  // Validar que todos son miembros del MISMO club que el owner (o dejarlo abierto: solo usuarios existentes)
  const validUsers = await this.prisma.user.findMany({
    where: { id: { in: cleanIds }, deletedAt: null },
    select: { id: true },
  })
  const validIds = validUsers.map((u) => u.id)

  await this.prisma.libraryExerciseShare.createMany({
    data: validIds.map((targetId) => ({
      exerciseId,
      sharedById: userId,
      sharedWithUserId: targetId,
    })),
    skipDuplicates: true,
  })

  // Eliminar los que se quitaron (los que tenía antes y ya no están en la lista)
  await this.prisma.libraryExerciseShare.deleteMany({
    where: {
      exerciseId,
      sharedWithUserId: { notIn: validIds },
    },
  })

  return this.prisma.libraryExerciseShare.findMany({
    where: { exerciseId },
    include: { sharedWith: { select: { id: true, name: true, lastName: true } } },
  })
}

async getShares(userId: string, exerciseId: string) {
  const exercise = await this.prisma.libraryExercise.findUnique({
    where: { id: exerciseId },
    select: { id: true, ownerId: true },
  })
  if (!exercise) throw new NotFoundException('Ejercicio no encontrado')
  if (exercise.ownerId !== userId) {
    throw new ForbiddenException('No eres el propietario de este ejercicio')
  }
  return this.prisma.libraryExerciseShare.findMany({
    where: { exerciseId },
    include: { sharedWith: { select: { id: true, name: true, lastName: true } } },
    orderBy: { createdAt: 'asc' },
  })
}

// ── Compartidos conmigo (referencia viva) ────────────────
async findSharedWithMe(userId: string) {
  const shares = await this.prisma.libraryExerciseShare.findMany({
    where: { sharedWithUserId: userId },
    include: {
      exercise: { include: { media: true } },
      sharedBy: { select: { id: true, name: true, lastName: true } },
    },
    orderBy: { createdAt: 'desc' },
  })

  return shares.map((s) => ({
    ...s.exercise,
    _share: {
      shareId: s.id,
      sharedBy: s.sharedBy,
      sharedAt: s.createdAt,
    },
  }))
}

// ── Copiar a mi biblioteca (desvincula) ──────────────────
async copyToOwnLibrary(userId: string, exerciseId: string) {
  const source = await this.prisma.libraryExercise.findUnique({
    where: { id: exerciseId },
    include: { media: true },
  })
  if (!source) throw new NotFoundException('Ejercicio no encontrado')

  // Solo puede copiar si es suyo o se lo han compartido
  const isOwner = source.ownerId === userId
  const share = isOwner
    ? null
    : await this.prisma.libraryExerciseShare.findFirst({
        where: { exerciseId, sharedWithUserId: userId },
      })
  if (!isOwner && !share) {
    throw new ForbiddenException('No tienes acceso a este ejercicio')
  }

      const count = await this.prisma.libraryExercise.count({
      where: { ownerId: userId },
    })
    if (count >= MAX_LIBRARY_EXERCISES) {
      throw new BadRequestException(
        `Has alcanzado el límite de ${MAX_LIBRARY_EXERCISES} ejercicios en tu biblioteca`,
      )
    }

  const created = await this.prisma.$transaction(async (tx) => {
    const newExercise = await tx.libraryExercise.create({
      data: {
        ownerId: userId,
        name: source.name,
        description: source.description,
        category: source.category,
        tags: source.tags,
        duration: source.duration,
        difficulty: source.difficulty,
      },
    })
    if (source.media.length > 0) {
      await tx.libraryMedia.createMany({
        data: source.media.map((m) => ({
          url: m.url,
          type: m.type,
          title: m.title,
          description: m.description,
          tacticalData: m.tacticalData ?? undefined,
          libraryExerciseId: newExercise.id,
        })),
      })
    }
    return tx.libraryExercise.findUniqueOrThrow({
      where: { id: newExercise.id },
      include: { media: true },
    })
  })

  return created
}

  // ============================================
  // AUX
  // ============================================

  private async ensureOwnership(userId: string, exerciseId: string) {
    const exercise = await this.prisma.libraryExercise.findFirst({
      where: { id: exerciseId, ownerId: userId },
      select: { id: true },
    });

    if (!exercise) {
      throw new NotFoundException('Ejercicio de biblioteca no encontrado');
    }
  }
}