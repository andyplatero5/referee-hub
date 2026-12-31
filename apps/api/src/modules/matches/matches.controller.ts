import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiBody, ApiOperation, ApiTags } from '@nestjs/swagger';
import { z } from 'zod';
import type { AuthUser } from '../../common/auth/auth.types';
import { CurrentUser, Roles } from '../../common/auth/decorators';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe';
import {
  createMatchSchema,
  finishMatchSchema,
  listMatchesQuerySchema,
  suspendMatchSchema,
  updateMatchSchema,
  type CreateMatchInput,
  type FinishMatchInput,
  type ListMatchesQuery,
  type SuspendMatchInput,
  type UpdateMatchInput,
} from './matches.schemas';
import { MatchesService } from './matches.service';

const idPipe = new ZodValidationPipe(z.uuid());

// Los árbitros verán los partidos en los que estén designados cuando exista feature/assignments.
@ApiTags('matches')
@ApiBearerAuth()
@Roles('ADMIN', 'DESIGNATOR')
@Controller('matches')
export class MatchesController {
  constructor(private readonly matches: MatchesService) {}

  @Get()
  @ApiOperation({
    summary: 'Lista partidos (filtros: status, categoryId, teamId, venueId, from, to, sort)',
  })
  list(
    @Query(new ZodValidationPipe(listMatchesQuerySchema)) query: ListMatchesQuery,
    @CurrentUser() actor: AuthUser,
  ) {
    return this.matches.list(query, actor);
  }

  @Post()
  @ApiOperation({ summary: 'Crea un partido (queda SCHEDULED)' })
  @ApiBody({ schema: z.toJSONSchema(createMatchSchema, { io: 'input' }) as object })
  create(
    @Body(new ZodValidationPipe(createMatchSchema)) body: CreateMatchInput,
    @CurrentUser() actor: AuthUser,
  ) {
    return this.matches.create(body, actor);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Detalle de un partido' })
  get(@Param('id', idPipe) id: string, @CurrentUser() actor: AuthUser) {
    return this.matches.get(id, actor);
  }

  @Patch(':id')
  @HttpCode(200)
  @ApiOperation({ summary: 'Edita fecha, sede, categoría o equipos (SCHEDULED o ASSIGNED)' })
  @ApiBody({ schema: z.toJSONSchema(updateMatchSchema, { io: 'input' }) as object })
  update(
    @Param('id', idPipe) id: string,
    @Body(new ZodValidationPipe(updateMatchSchema)) body: UpdateMatchInput,
    @CurrentUser() actor: AuthUser,
  ) {
    return this.matches.update(id, body, actor);
  }

  @Delete(':id')
  @Roles('ADMIN')
  @HttpCode(204)
  @ApiOperation({ summary: 'Elimina un partido SCHEDULED (administrador)' })
  remove(@Param('id', idPipe) id: string) {
    return this.matches.remove(id);
  }

  @Post(':id/start')
  @HttpCode(200)
  @ApiOperation({ summary: 'CONFIRMED → IN_PROGRESS (desde 30 min antes del inicio)' })
  start(@Param('id', idPipe) id: string, @CurrentUser() actor: AuthUser) {
    return this.matches.start(id, actor);
  }

  @Post(':id/suspend')
  @HttpCode(200)
  @ApiOperation({ summary: 'IN_PROGRESS → SUSPENDED, con motivo' })
  @ApiBody({ schema: z.toJSONSchema(suspendMatchSchema, { io: 'input' }) as object })
  suspend(
    @Param('id', idPipe) id: string,
    @Body(new ZodValidationPipe(suspendMatchSchema)) body: SuspendMatchInput,
    @CurrentUser() actor: AuthUser,
  ) {
    return this.matches.suspend(id, body, actor);
  }

  @Post(':id/resume')
  @HttpCode(200)
  @ApiOperation({ summary: 'SUSPENDED → IN_PROGRESS' })
  resume(@Param('id', idPipe) id: string, @CurrentUser() actor: AuthUser) {
    return this.matches.resume(id, actor);
  }

  @Post(':id/finish')
  @HttpCode(200)
  @ApiOperation({ summary: 'IN_PROGRESS o SUSPENDED → FINISHED, con el marcador' })
  @ApiBody({ schema: z.toJSONSchema(finishMatchSchema, { io: 'input' }) as object })
  finish(
    @Param('id', idPipe) id: string,
    @Body(new ZodValidationPipe(finishMatchSchema)) body: FinishMatchInput,
    @CurrentUser() actor: AuthUser,
  ) {
    return this.matches.finish(id, body, actor);
  }
}
