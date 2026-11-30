import { Module } from '@nestjs/common'
import { CustomMetricsController } from './custom-metrics.controller'
import { CustomMetricsService } from './custom-metrics.service'
import { LicenseGuard } from '../auth/license.guard'   // ← CORREGIR
import { AuthModule } from '../auth/auth.module'

@Module({
  imports: [AuthModule],
  controllers: [CustomMetricsController],
  providers: [CustomMetricsService, LicenseGuard],
  exports: [CustomMetricsService],
})
export class CustomMetricsModule {}