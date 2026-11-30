import {
  Controller,
  Get,
  Post,
  Put,
  Delete,
  Body,
  Param,
  Request,
  UseGuards,
} from '@nestjs/common'
import { AuthGuard } from '../auth/auth.guard'
import { LicenseGuard } from '../auth/license.guard'
import { CustomMetricsService } from './custom-metrics.service'

@Controller('custom-metrics')
@UseGuards(AuthGuard, LicenseGuard)
export class CustomMetricsController {
  constructor(private readonly service: CustomMetricsService) {}

  @Get('team/:teamId')
  async findByTeam(@Request() req, @Param('teamId') teamId: string) {
    return this.service.findByTeam(req.user.id, teamId)
  }

  @Post()
  async create(
    @Request() req,
    @Body() body: { teamId: string; name: string; type: 'COUNTER' | 'SUCCESS_FAIL' },
  ) {
    return this.service.create(req.user.id, body)
  }

  @Put(':id')
  async update(
    @Request() req,
    @Param('id') id: string,
    @Body() body: { name?: string; type?: 'COUNTER' | 'SUCCESS_FAIL' },
  ) {
    return this.service.update(req.user.id, id, body)
  }

  @Delete(':id')
  async remove(@Request() req, @Param('id') id: string) {
    return this.service.remove(req.user.id, id)
  }
}