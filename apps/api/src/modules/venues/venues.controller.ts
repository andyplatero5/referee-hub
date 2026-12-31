import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiBody, ApiOperation, ApiTags } from '@nestjs/swagger';
import { z } from 'zod';
import { Roles } from '../../common/auth/decorators';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe';
import {
  createVenueSchema,
  listVenuesQuerySchema,
  updateVenueSchema,
  type CreateVenueInput,
  type ListVenuesQuery,
  type UpdateVenueInput,
} from './venues.schemas';
import { VenuesService } from './venues.service';

const idPipe = new ZodValidationPipe(z.uuid());

@ApiTags('venues')
@ApiBearerAuth()
@Controller('venues')
export class VenuesController {
  constructor(private readonly venues: VenuesService) {}

  @Get()
  @ApiOperation({ summary: 'Lista sedes (cualquier usuario autenticado)' })
  list(@Query(new ZodValidationPipe(listVenuesQuerySchema)) query: ListVenuesQuery) {
    return this.venues.list(query);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Detalle de una sede' })
  get(@Param('id', idPipe) id: string) {
    return this.venues.get(id);
  }

  @Post()
  @Roles('ADMIN')
  @ApiOperation({ summary: 'Crea una sede (administrador)' })
  @ApiBody({ schema: z.toJSONSchema(createVenueSchema, { io: 'input' }) as object })
  create(@Body(new ZodValidationPipe(createVenueSchema)) body: CreateVenueInput) {
    return this.venues.create(body);
  }

  @Patch(':id')
  @Roles('ADMIN')
  @HttpCode(200)
  @ApiOperation({ summary: 'Edita una sede (administrador)' })
  @ApiBody({ schema: z.toJSONSchema(updateVenueSchema, { io: 'input' }) as object })
  update(
    @Param('id', idPipe) id: string,
    @Body(new ZodValidationPipe(updateVenueSchema)) body: UpdateVenueInput,
  ) {
    return this.venues.update(id, body);
  }

  @Delete(':id')
  @Roles('ADMIN')
  @HttpCode(204)
  @ApiOperation({ summary: 'Elimina una sede sin partidos (administrador)' })
  remove(@Param('id', idPipe) id: string) {
    return this.venues.remove(id);
  }
}
