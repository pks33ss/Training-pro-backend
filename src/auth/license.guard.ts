import {
  CanActivate,
  ExecutionContext,
  Injectable,
  ForbiddenException,
} from '@nestjs/common'
import { PrismaService } from '../prisma/prisma.service'

@Injectable()
export class LicenseGuard implements CanActivate {
  constructor(private prisma: PrismaService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const req = context.switchToHttp().getRequest()
    const userId = req.user?.id
    if (!userId) throw new ForbiddenException('No autenticado')

    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { licenseType: true, deletedAt: true },
    })

    if (!user || user.deletedAt) {
      throw new ForbiddenException('Usuario no encontrado')
    }

    // SUPER_ADMIN bypass: puede acceder a todo
    const allowed = ['PRO', 'ENTERPRISE']
if (!allowed.includes(user.licenseType)) {
  throw new ForbiddenException(
    'Esta funcionalidad requiere una licencia PRO o ENTERPRISE',
  )
}
 return true   
  }
}