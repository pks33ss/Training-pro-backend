import {
  Controller,
  Get,
  Post,
  Patch,
  Delete,
  Body,
  Param,
  Query,
  Request,
  UseGuards,
} from '@nestjs/common'
import { RivalService } from './rival.service'
import { AuthGuard } from '../auth/auth.guard'

@Controller('rivals')
@UseGuards(AuthGuard)
export class RivalController {
  constructor(private readonly rivalService: RivalService) {}

  @Get('team/:teamId/sessions')
  getSessions(@Request() req, @Param('teamId') teamId: string) {
    return this.rivalService.getSessions(req.user.id, teamId)
  }

  @Post('team/:teamId/sessions')
  createSession(@Request() req, @Param('teamId') teamId: string, @Body() dto: any) {
    return this.rivalService.createSession(req.user.id, teamId, dto)
  }

  @Get('team/:teamId/categories')
  getCategories(@Request() req, @Param('teamId') teamId: string) {
    return this.rivalService.getCategories(req.user.id, teamId)
  }

  @Get('team/:teamId/known-rivals')
  getKnownRivals(@Request() req, @Param('teamId') teamId: string) {
    return this.rivalService.getKnownRivals(req.user.id, teamId)
  }

  @Get('team/:teamId/aggregates')
  getAggregates(
    @Request() req,
    @Param('teamId') teamId: string,
    @Query('filters') filters?: string,
  ) {
    let parsed: any = {}
    if (filters) {
      try {
        parsed = JSON.parse(filters)
      } catch {
        parsed = {}
      }
    }
    return this.rivalService.getAggregates(req.user.id, teamId, parsed)
  }

  @Get('sessions/:id')
  getSession(@Request() req, @Param('id') id: string) {
    return this.rivalService.getSession(req.user.id, id)
  }

  @Delete('sessions/:id')
  deleteSession(@Request() req, @Param('id') id: string) {
    return this.rivalService.deleteSession(req.user.id, id)
  }

    @Patch('sessions/:id')
  updateSession(@Request() req, @Param('id') id: string, @Body() dto: any) {
    return this.rivalService.updateSession(req.user.id, id, dto ?? {})
  }

  @Post('sessions/:id/players')
  addPlayers(@Request() req, @Param('id') id: string, @Body() body: any) {
    return this.rivalService.addPlayers(
      req.user.id,
      id,
      body?.side === 'VERSUS' ? 'VERSUS' : 'RIVAL',
      body?.players ?? [],
    )
  }

    @Delete('sessions/:id/players')
  clearSessionPlayers(@Request() req, @Param('id') id: string) {
    return this.rivalService.clearSessionPlayers(req.user.id, id)
  }

  @Post('sessions/:id/import')
  importRows(@Request() req, @Param('id') id: string, @Body() body: any) {
    return this.rivalService.importRows(req.user.id, id, body?.rows ?? [])
  }

  @Delete('players/:playerId')
  deletePlayer(@Request() req, @Param('playerId') playerId: string) {
    return this.rivalService.deletePlayer(req.user.id, playerId)
  }

  @Patch('players/:playerId/stats')
  updateStats(@Request() req, @Param('playerId') playerId: string, @Body() body: any) {
    return this.rivalService.updatePlayerStats(req.user.id, playerId, body ?? {})
  }

    @Get('team/:teamId/rosters')
  getRosters(@Request() req, @Param('teamId') teamId: string) {
    return this.rivalService.getRosters(req.user.id, teamId)
  }

  @Post('team/:teamId/rosters')
  saveRoster(@Request() req, @Param('teamId') teamId: string, @Body() body: any) {
    return this.rivalService.saveRoster(
      req.user.id,
      teamId,
      body?.opponentName,
      body?.side ?? 'RIVAL',
      body?.players ?? [],
    )
  }

  @Delete('team/:teamId/rosters')
  deleteRoster(@Request() req, @Param('teamId') teamId: string, @Query() query: any) {
    return this.rivalService.deleteRoster(
      req.user.id,
      teamId,
      query?.opponentName,
      query?.side ?? 'RIVAL',
    )
  }

  @Get('team/:teamId/mapping-templates')
getMappingTemplates(@Request() req, @Param('teamId') teamId: string) {
  return this.rivalService.getMappingTemplates(req.user.id, teamId)
}

@Post('team/:teamId/mapping-templates')
saveMappingTemplate(@Request() req, @Param('teamId') teamId: string, @Body() dto: any) {
  return this.rivalService.saveMappingTemplate(req.user.id, teamId, dto ?? {})
}

@Delete('team/:teamId/mapping-templates/:templateId')
deleteMappingTemplate(
  @Request() req,
  @Param('teamId') teamId: string,
  @Param('templateId') templateId: string,
) {
  return this.rivalService.deleteMappingTemplate(req.user.id, teamId, templateId)
}
}