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
} from '@nestjs/common';
import { LibraryService } from './library.service';
import { CreateLibraryExerciseDto } from './dto/create-library-exercise.dto';
import { UpdateLibraryExerciseDto } from './dto/update-library-exercise.dto';
import { AuthGuard } from '../auth/auth.guard';
import { MediaType } from '@prisma/client';

@Controller('library-exercises')
@UseGuards(AuthGuard)
export class LibraryController {
  constructor(private readonly libraryService: LibraryService) {}

  // ============================================
  // EJERCICIOS
  // ============================================
  @Post()
  create(@Request() req, @Body() dto: CreateLibraryExerciseDto) {
    return this.libraryService.create(req.user.id, dto);
  }

  @Get()
  findAll(
    @Request() req,
    @Query('q') q?: string,
    @Query('category') category?: string,
    @Query('difficulty') difficulty?: string,
    @Query('tag') tag?: string,
  ) {
    return this.libraryService.findAll(req.user.id, {
      q,
      category,
      difficulty,
      tag,
    });
  }

  // ⚠️ Rutas estáticas ANTES de las rutas con :id para evitar colisiones
  @Get('shared-with-me')
  findSharedWithMe(@Request() req) {
    return this.libraryService.findSharedWithMe(req.user.id);
  }

  @Delete('media/:mediaId')
  removeMedia(@Request() req, @Param('mediaId') mediaId: string) {
    return this.libraryService.removeMedia(req.user.id, mediaId);
  }

  @Get(':id')
  findOne(@Request() req, @Param('id') id: string) {
    return this.libraryService.findOne(req.user.id, id);
  }

  @Put(':id')
  update(
    @Request() req,
    @Param('id') id: string,
    @Body() dto: UpdateLibraryExerciseDto,
  ) {
    return this.libraryService.update(req.user.id, id, dto);
  }

  @Delete(':id')
  remove(@Request() req, @Param('id') id: string) {
    return this.libraryService.remove(req.user.id, id);
  }

  // ============================================
  // MEDIA
  // ============================================
  @Post(':id/upload-image')
  uploadImage(
    @Request() req,
    @Param('id') id: string,
    @Body('image') image: string,
    @Body('title') title?: string,
    @Body('tacticalData') tacticalData?: any,
  ) {
    return this.libraryService.addMedia(
      req.user.id,
      id,
      image,
      'IMAGE',
      title,
      undefined,
      tacticalData,
    );
  }

  @Post(':id/add-link')
  addLink(
    @Request() req,
    @Param('id') id: string,
    @Body('url') url: string,
    @Body('title') title?: string,
  ) {
      return this.libraryService.addMedia(req.user.id, id, url, 'LINK', title);
  }

  @Post(':id/upload-file')
  uploadFile(
    @Request() req,
    @Param('id') id: string,
    @Body('file') file: string,
    @Body('type') type: MediaType,
    @Body('title') title?: string,
  ) {
    return this.libraryService.addMedia(req.user.id, id, file, type, title);
  }

  // ============================================
  // COMPARTIR
  // ============================================
  @Post(':id/share')
  share(
    @Request() req,
    @Param('id') id: string,
    @Body('userIds') userIds: string[],
  ) {
    return this.libraryService.shareExercise(req.user.id, id, userIds ?? []);
  }

  @Get(':id/shares')
  getShares(@Request() req, @Param('id') id: string) {
    return this.libraryService.getShares(req.user.id, id);
  }

  @Post(':id/copy')
  copyToMine(@Request() req, @Param('id') id: string) {
    return this.libraryService.copyToOwnLibrary(req.user.id, id);
  }
}