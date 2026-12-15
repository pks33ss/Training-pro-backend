import { Module } from '@nestjs/common'
import { RivalController } from './rival.controller'
import { RivalService } from './rival.service'
import { PrismaModule } from '../prisma/prisma.module'
import { AuthModule } from '../auth/auth.module'

@Module({
  imports: [PrismaModule, AuthModule],
  controllers: [RivalController],
  providers: [RivalService],
  exports: [RivalService],
})
export class RivalModule {}