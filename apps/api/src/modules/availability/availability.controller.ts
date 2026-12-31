import { Body, Controller, Delete, Get, HttpCode, Param, Put, Query, Res } from '@nestjs/common';
import { ApiBearerAuth, ApiBody, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import { z } from 'zod';
import type { AuthUser } from '../../common/auth/auth.types';
import { CurrentUser, Roles } from '../../common/auth/decorators';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe';
import {
  availabilityDateSchema,
  listAvailabilityQuerySchema,
  setAvailabilitySchema,
  type ListAvailabilityQuery,
  type SetAvailabilityInput,
} from './availability.schemas';
import { AvailabilityService } from './availability.service';

const idPipe = new ZodValidationPipe(z.uuid());
const datePipe = new ZodValidationPipe(availabilityDateSchema);

@ApiTags('availability')
@ApiBearerAuth()
@Controller('referees/:id/availability')
export class AvailabilityController {
  constructor(private readonly availability: AvailabilityService) {}

  @Get()
  @ApiOperation({
    summary: 'Disponibilidad por día (filtros: from, to). Un árbitro solo ve la suya',
  })
  list(
    @Param('id', idPipe) id: string,
    @Query(new ZodValidationPipe(listAvailabilityQuerySchema)) query: ListAvailabilityQuery,
    @CurrentUser() actor: AuthUser,
  ) {
    return this.availability.list(id, query, actor);
  }

  @Put(':date')
  @Roles('REFEREE')
  @HttpCode(200)
  @ApiOperation({
    summary:
      'Declara o reemplaza la disponibilidad de un día (201 si es nuevo). Solo el árbitro dueño',
  })
  @ApiBody({ schema: z.toJSONSchema(setAvailabilitySchema, { io: 'input' }) as object })
  async set(
    @Param('id', idPipe) id: string,
    @Param('date', datePipe) date: string,
    @Body(new ZodValidationPipe(setAvailabilitySchema)) body: SetAvailabilityInput,
    @CurrentUser() actor: AuthUser,
    @Res({ passthrough: true }) res: Response,
  ) {
    const { created, entry } = await this.availability.set(id, date, body, actor);
    if (created) res.status(201);
    return entry;
  }

  @Delete(':date')
  @Roles('REFEREE')
  @HttpCode(204)
  @ApiOperation({ summary: 'Quita la disponibilidad de un día. Solo el árbitro dueño' })
  remove(
    @Param('id', idPipe) id: string,
    @Param('date', datePipe) date: string,
    @CurrentUser() actor: AuthUser,
  ) {
    return this.availability.remove(id, date, actor);
  }
}
