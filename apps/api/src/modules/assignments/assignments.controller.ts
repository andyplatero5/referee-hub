import { Body, Controller, Delete, Get, HttpCode, Param, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiBody, ApiOperation, ApiTags } from '@nestjs/swagger';
import { z } from 'zod';
import type { AuthUser } from '../../common/auth/auth.types';
import { CurrentUser, Roles } from '../../common/auth/decorators';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe';
import {
  createAssignmentSchema,
  denyRejectionSchema,
  listAssignmentsQuerySchema,
  rejectAssignmentSchema,
  type CreateAssignmentInput,
  type DenyRejectionInput,
  type ListAssignmentsQuery,
  type RejectAssignmentInput,
} from './assignments.schemas';
import { AssignmentsService } from './assignments.service';

const idPipe = new ZodValidationPipe(z.uuid());

/** Designaciones colgadas de un partido: terna, elegibles, designar y confirmar. */
@ApiTags('assignments')
@ApiBearerAuth()
@Controller('matches/:id')
export class MatchAssignmentsController {
  constructor(private readonly assignments: AssignmentsService) {}

  @Get('assignments')
  @ApiOperation({
    summary: 'Designaciones del partido. Un árbitro solo la ve si participa en él',
  })
  list(@Param('id', idPipe) id: string, @CurrentUser() actor: AuthUser) {
    return this.assignments.listForMatch(id, actor);
  }

  @Get('eligible-referees')
  @Roles('ADMIN', 'DESIGNATOR')
  @ApiOperation({ summary: 'Árbitros con eligible y las violaciones de cada uno (R1–R5)' })
  eligible(@Param('id', idPipe) id: string) {
    return this.assignments.eligibleReferees(id);
  }

  @Post('assignments')
  @Roles('ADMIN', 'DESIGNATOR')
  @ApiOperation({ summary: 'Designa un árbitro a un rol (R1–R5, R7)' })
  @ApiBody({ schema: z.toJSONSchema(createAssignmentSchema, { io: 'input' }) as object })
  create(
    @Param('id', idPipe) id: string,
    @Body(new ZodValidationPipe(createAssignmentSchema)) body: CreateAssignmentInput,
    @CurrentUser() actor: AuthUser,
  ) {
    return this.assignments.create(id, body, actor);
  }

  @Post('confirm')
  @Roles('ADMIN', 'DESIGNATOR')
  @HttpCode(200)
  @ApiOperation({ summary: 'ASSIGNED → CONFIRMED, con los 4 roles aceptados (R6)' })
  confirm(@Param('id', idPipe) id: string) {
    return this.assignments.confirmMatch(id);
  }
}

@ApiTags('assignments')
@ApiBearerAuth()
@Controller('assignments')
export class AssignmentsController {
  constructor(private readonly assignments: AssignmentsService) {}

  @Get()
  @ApiOperation({
    summary:
      'Mis designaciones (árbitro) o todas (A, D). Filtros: status, refereeId, matchId, from, to, sort',
  })
  list(
    @Query(new ZodValidationPipe(listAssignmentsQuerySchema)) query: ListAssignmentsQuery,
    @CurrentUser() actor: AuthUser,
  ) {
    return this.assignments.list(query, actor);
  }

  @Delete(':id')
  @Roles('ADMIN', 'DESIGNATOR')
  @HttpCode(204)
  @ApiOperation({ summary: 'Retira una designación activa (pasa a CANCELLED)' })
  cancel(@Param('id', idPipe) id: string) {
    return this.assignments.cancel(id);
  }

  @Post(':id/accept')
  @Roles('REFEREE')
  @HttpCode(200)
  @ApiOperation({ summary: 'El árbitro designado acepta (desde PENDING)' })
  accept(@Param('id', idPipe) id: string, @CurrentUser() actor: AuthUser) {
    return this.assignments.accept(id, actor);
  }

  @Post(':id/reject')
  @Roles('REFEREE')
  @HttpCode(200)
  @ApiOperation({
    summary:
      'El árbitro designado rechaza o se retira. Con 24 h o más → REJECTED; con menos → REJECTION_REQUESTED',
  })
  @ApiBody({ schema: z.toJSONSchema(rejectAssignmentSchema, { io: 'input' }) as object })
  reject(
    @Param('id', idPipe) id: string,
    @Body(new ZodValidationPipe(rejectAssignmentSchema)) body: RejectAssignmentInput,
    @CurrentUser() actor: AuthUser,
  ) {
    return this.assignments.reject(id, body, actor);
  }

  @Post(':id/rejection/approve')
  @Roles('ADMIN')
  @HttpCode(200)
  @ApiOperation({ summary: 'Solo ADMIN: REJECTION_REQUESTED → REJECTED' })
  approve(@Param('id', idPipe) id: string, @CurrentUser() actor: AuthUser) {
    return this.assignments.approveRejection(id, actor);
  }

  @Post(':id/rejection/deny')
  @Roles('ADMIN')
  @HttpCode(200)
  @ApiOperation({ summary: 'Solo ADMIN: deniega un rechazo tardío y la designación se mantiene' })
  @ApiBody({ schema: z.toJSONSchema(denyRejectionSchema, { io: 'input' }) as object })
  deny(
    @Param('id', idPipe) id: string,
    @Body(new ZodValidationPipe(denyRejectionSchema)) body: DenyRejectionInput,
    @CurrentUser() actor: AuthUser,
  ) {
    return this.assignments.denyRejection(id, body, actor);
  }
}
