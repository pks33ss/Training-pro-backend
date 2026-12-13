import {
  Controller,
  Get,
  Post,
  Put,
  Delete,
  Body,
  Param,
  Query,
  Request,
  UseGuards,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common'
import { UserService } from './user.service'
import { AuthGuard } from '../auth/auth.guard'
import { CreateGhostDto } from './dto/create-ghost.dto'
import { UpdatePlayerProfileDto } from './dto/update-player-profile.dto'
import { CreateInjuryDto } from './dto/create-injury.dto'
import { UpdateInjuryDto } from './dto/update-injury.dto'
import { UpdateEmailOptOutDto } from './dto/update-email-optout.dto'
import { UpdateTacticalBackgroundDto } from './dto/update-tactical-background.dto'
import { UpdatePreferencesDto } from './dto/update-preferences.dto'
import { UpdateUserLicenseDto } from './dto/update-user-license.dto'
import { ApiOperation } from '@nestjs/swagger'

@Controller('users')
@UseGuards(AuthGuard)
export class UserController {
  constructor(private readonly userService: UserService) {}

  // ============================================
  // PERFIL DEL USUARIO (deben ir ANTES de :id)
  // ============================================

  @Get('profile/me')
  getProfile(@Request() req) {
    return this.userService.getProfile(req.user.id)
  }

  @Put('profile/me')
  updateProfile(@Request() req, @Body() data: any) {
    return this.userService.updateProfile(req.user.id, data)
  }

  @Put('profile/change-password')
  changePassword(@Request() req, @Body() data: any) {
    return this.userService.changePassword(
      req.user.id,
      data.currentPassword,
      data.newPassword,
    )
  }

  @Get('me')
  getMe(@Request() req) {
    return this.userService.getMe(req.user.id)
  }
  @Get('me/memberships')
  async getMyMemberships(@Request() req) {
    return this.userService.getUserMemberships(req.user.id)
  }
  @Put('me')
  updateMe(@Request() req, @Body() data: any) {
    return this.userService.updateMe(req.user.id, data)
  }

  @Put('me/email-optout')
  updateEmailOptOut(@Request() req, @Body() dto: UpdateEmailOptOutDto) {
    return this.userService.updateEmailOptOut(req.user.id, dto.optOut)
  }

  @Put('me/tactical-background')
  updateTacticalBackground(
    @Request() req,
    @Body() dto: UpdateTacticalBackgroundDto,
  ) {
    return this.userService.updateTacticalBackground(req.user.id, dto)
  }

  @Put('me/preferences')
  updatePreferences(
    @Request() req,
    @Body() dto: UpdatePreferencesDto,
  ) {
    return this.userService.updatePreferences(req.user.id, dto)
  }

  @Delete('me')
  deleteMe(@Request() req) {
    return this.userService.deleteMe(req.user.id)
  }

  @Get('search')
  search(@Request() req, @Query('q') q: string) {
    return this.userService.searchUsers(req.user.id, q)
  }

  @Get('by-username/:username')
  findByUsername(@Request() req, @Param('username') username: string) {
    return this.userService.findByUsername(req.user.id, username)
  }
  @Get('by-id/:id')
  async getById(@Request() req, @Param('id') id: string) {
    return this.userService.findById(req.user.id, id)
  }


  @Get('lookup')
  lookup(
    @Request() req,
    @Query('email') email?: string,
    @Query('username') username?: string,
  ) {
    return this.userService.lookupUserForInvite(req.user.id, { email, username })
  }

  @Post('ghost')
  createGhost(@Request() req, @Body() dto: CreateGhostDto) {
    return this.userService.createGhost(req.user.id, dto)
  }

  // ============================================
  // GESTIÓN DE USUARIOS (solo SUPER_ADMIN)
  // ============================================

  @Get()
  async findAll(
    @Request() req,
    @Query('search') search?: string,
    @Query('sortBy') sortBy?: string,
    @Query('sortOrder') sortOrder?: 'asc' | 'desc',
    @Query('includeDeleted') includeDeleted?: string,
  ) {
    if (req.user.role !== 'SUPER_ADMIN') {
      throw new ForbiddenException('Solo los super administradores pueden ver todos los usuarios')
    }
    return this.userService.findAll({
      search,
      sortBy,
      sortOrder,
      includeDeleted: includeDeleted === 'true',
    })
  }

  @Get(':id/memberships')
  async getUserMemberships(@Request() req, @Param('id') id: string) {
    if (req.user.role !== 'SUPER_ADMIN' && req.user.id !== id) {
      throw new ForbiddenException('No tienes permisos para ver las membresías de este usuario')
    }
    return this.userService.getUserMemberships(id)
  }

  // ============================================
  // PLAYER PROFILE + INJURIES (Fase 4)
  // ============================================

  @Get(':userId/player-profile')
  getPlayerProfile(@Request() req, @Param('userId') userId: string) {
    return this.userService.getPlayerProfile(req.user.id, userId)
  }

  @Put(':userId/player-profile')
  updatePlayerProfile(
    @Request() req,
    @Param('userId') userId: string,
    @Body() dto: UpdatePlayerProfileDto,
  ) {
    return this.userService.updatePlayerProfile(req.user.id, userId, dto)
  }

  @Get(':userId/injuries')
  listInjuries(@Request() req, @Param('userId') userId: string) {
    return this.userService.listInjuries(req.user.id, userId)
  }

  @Post(':userId/injuries')
  createInjury(
    @Request() req,
    @Param('userId') userId: string,
    @Body() dto: CreateInjuryDto,
  ) {
    return this.userService.createInjury(req.user.id, userId, dto)
  }

  @Put(':userId/injuries/:injuryId')
  updateInjury(
    @Request() req,
    @Param('userId') userId: string,
    @Param('injuryId') injuryId: string,
    @Body() dto: UpdateInjuryDto,
  ) {
    return this.userService.updateInjury(req.user.id, userId, injuryId, dto)
  }

  @Delete(':userId/injuries/:injuryId')
  deleteInjury(
    @Request() req,
    @Param('userId') userId: string,
    @Param('injuryId') injuryId: string,
  ) {
    return this.userService.deleteInjury(req.user.id, userId, injuryId)
  }

  @Get(':userId/permissions')
  getUserPermissions(@Request() req, @Param('userId') userId: string) {
    return this.userService.getUserPermissions(req.user.id, userId)
  }

  @Get(':id')
  async findOne(@Request() req, @Param('id') id: string) {
    if (req.user.role !== 'SUPER_ADMIN' && req.user.id !== id) {
      throw new ForbiddenException('No tienes permisos para ver este usuario')
    }
    return this.userService.findOne(id)
  }

  @Post()
  async create(@Request() req, @Body() createUserDto: { email: string; password: string; name: string; lastName: string; role?: string }) {
    if (req.user.role !== 'SUPER_ADMIN') {
      throw new ForbiddenException('Solo los super administradores pueden crear usuarios')
    }
    return this.userService.create(createUserDto)
  }

  @Put(':id/role')
  async updateRole(
    @Request() req,
    @Param('id') id: string,
    @Body('role') role: string,
  ) {
    if (req.user.role !== 'SUPER_ADMIN') {
      throw new ForbiddenException('Solo los super administradores pueden cambiar roles')
    }
    return this.userService.updateRole(id, role)
  }

  // ✅ Licencia de un usuario (solo SUPER_ADMIN)
  @Put(':id/license')
  async updateLicense(
    @Request() req,
    @Param('id') id: string,
    @Body() dto: UpdateUserLicenseDto,
  ) {
    if (req.user.role !== 'SUPER_ADMIN') {
      throw new ForbiddenException(
        'Solo los super administradores pueden cambiar la licencia de un usuario',
      )
    }
    return this.userService.updateLicense(
      id,
      dto.licenseType,
      dto.licenseSport,
      req.user.id,
      dto.licenseExpiresAt, 
    )
  }

  @Put(':userId/photo')
  async updateUserPhoto(
    @Request() req,
    @Param('userId') userId: string,
    @Body('profilePhoto') profilePhoto: string | null,
  ) {
    return this.userService.updateUserPhoto(req.user.id, userId, profilePhoto ?? null)
  }


  @Put(':id/ghost-profile')
  async updateGhostProfile(
    @Request() req,
    @Param('id') id: string,
    @Body() data: {
      name?: string
      lastName?: string
      phone?: string | null
      email?: string | null
      bio?: string | null
    },
  ) {
    return this.userService.updateGhostProfile(req.user.id, id, data)
  }

  @Delete(':id')
  async remove(
    @Request() req,
    @Param('id') id: string,
    @Query('mode') mode?: string,
  ) {
    if (req.user.role !== 'SUPER_ADMIN') {
      throw new ForbiddenException('Solo los super administradores pueden eliminar usuarios')
    }

    const resolvedMode = mode === 'hard' ? 'hard' : 'soft'

    if (resolvedMode === 'hard') {
      return this.userService.hardDelete(id, req.user.id)
    }

    return this.userService.softDelete(id, req.user.id)
  }

  @Post(':id/reset-password')
  async resetPassword(
    @Request() req,
    @Param('id') id: string,
    @Body('newPassword') newPassword: string,
  ) {
    if (req.user.role !== 'SUPER_ADMIN') {
      throw new ForbiddenException('Solo los super administradores pueden resetear contraseñas')
    }

    if (!newPassword || newPassword.length < 6) {
      throw new ForbiddenException('La contraseña debe tener al menos 6 caracteres')
    }

    return this.userService.resetPassword(id, newPassword)
  }

  @Get('me/relations')
async getMyRelations(@Request() req) {
  return this.userService.getMyRelations(req.user.id)
}
}