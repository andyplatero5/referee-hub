import { HttpStatus, Injectable } from '@nestjs/common';
import type { AssignmentRole, MatchStatus } from '@prisma/client';
import type { AuthUser } from '../../common/auth/auth.types';
import { toDate, toIsoDate } from '../../common/dates';
import { conflict, DomainError, forbidden, notFound } from '../../common/errors/domain-error';
import { pageMeta } from '../../common/pagination';
import {
  assertAssignmentAction,
  assertAssignmentTransition,
  canRunAssignmentAction,
  isActiveAssignment,
} from '../../common/state-machine/assignment.state-machine';
import {
  assertMatchTransition,
  matchActionTarget,
} from '../../common/state-machine/match.state-machine';
import { localDateIso } from '../../common/time-zone';
import {
  evaluateRules,
  type MatchFacts,
  type RefereeFacts,
  type RuleViolation,
} from './assignment-rules';
import {
  AssignmentsRepository,
  type AssignmentWithDetails,
  type Db,
  type RefereeWithCategory,
} from './assignments.repository';
import type {
  CreateAssignmentInput,
  DenyRejectionInput,
  ListAssignmentsQuery,
  RejectAssignmentInput,
} from './assignments.schemas';

const ROLES: readonly AssignmentRole[] = ['CENTER', 'ASSISTANT_1', 'ASSISTANT_2', 'FOURTH'];

/** Solo se designa mientras el partido no tiene la terna cerrada ni ha empezado. */
export const DESIGNABLE_MATCH_STATUSES: readonly MatchStatus[] = ['SCHEDULED', 'ASSIGNED'];

/** Aceptar, rechazar o retirar solo tiene sentido antes de que el partido empiece. */
const OPEN_MATCH_STATUSES: readonly MatchStatus[] = ['ASSIGNED', 'CONFIRMED'];

/** Con esta anticipación o más, el rechazo es inmediato; con menos lo decide un administrador. */
const REJECTION_NOTICE_MS = 24 * 60 * 60 * 1000;

/** Mismo mínimo que el resto de los motivos del sistema. */
const MIN_COMMENT_LENGTH = 10;

const matchNotFound = () => notFound('MATCH_NOT_FOUND', 'El partido no existe.');
const refereeNotFound = () => notFound('REFEREE_NOT_FOUND', 'El árbitro no existe.');
const assignmentNotFound = () => notFound('ASSIGNMENT_NOT_FOUND', 'La designación no existe.');
const unprocessable = (code: string, message: string, details?: unknown) =>
  new DomainError(HttpStatus.UNPROCESSABLE_ENTITY, code, message, details);
const fromViolation = (violation: RuleViolation) =>
  new DomainError(violation.status, violation.code, violation.message, violation.details);

interface MatchContext {
  id: string;
  kickoffAt: Date;
  timezone: string;
  categoryLevel: number;
  homeTeamId: string;
  awayTeamId: string;
}

/** Datos del partido tal como quedarían tras una edición (ver `assertCrewStillValid`). */
export interface MatchChange {
  matchId: string;
  kickoffAt: Date;
  venueId: string;
  categoryId: number;
  homeTeamId: string;
  awayTeamId: string;
}

const refereeSummary = (referee: RefereeWithCategory) => ({
  id: referee.id,
  fullName: referee.user.fullName,
  category: {
    id: referee.category.id,
    name: referee.category.name,
    level: referee.category.level,
  },
  licenseExpiresOn: toIsoDate(referee.licenseExpiresOn),
});

@Injectable()
export class AssignmentsService {
  constructor(private readonly assignments: AssignmentsRepository) {}

  // ---------- Lecturas ----------

  async listForMatch(matchId: string, actor: AuthUser) {
    const db = this.assignments.client;
    if (!(await this.assignments.findMatch(db, matchId))) throw matchNotFound();

    if (actor.role === 'REFEREE') {
      // Un árbitro solo ve la terna de un partido donde tiene (o tuvo) una designación.
      const own = await this.assignments.findRefereeByUserId(db, actor.id);
      if (!own || !(await this.assignments.hasAnyForReferee(db, matchId, own.id))) {
        throw matchNotFound();
      }
    }
    const items = await this.assignments.listForMatch(db, matchId, actor.role === 'REFEREE');
    return { data: items.map((item) => this.toDto(item, actor)) };
  }

  async list(query: ListAssignmentsQuery, actor: AuthUser) {
    let refereeId = query.refereeId;
    if (actor.role === 'REFEREE') {
      const own = await this.assignments.findRefereeByUserId(this.assignments.client, actor.id);
      // Pedir las designaciones de otro árbitro no revela que existen: 404, como en disponibilidad.
      if (!own || (refereeId && refereeId !== own.id)) throw refereeNotFound();
      refereeId = own.id;
    }
    const { items, total } = await this.assignments.list(query, refereeId);
    return {
      data: items.map((item) => this.toDto(item, actor)),
      meta: pageMeta(query.page, query.pageSize, total),
    };
  }

  /** Todos los árbitros con las violaciones de cada uno: las mismas que daría designarlos. */
  async eligibleReferees(matchId: string) {
    const db = this.assignments.client;
    const match = await this.assignments.findMatch(db, matchId);
    if (!match) throw matchNotFound();

    const referees = await this.assignments.listReferees(db);
    const [facts, inMatch] = await Promise.all([
      this.refereeFacts(db, this.contextOf(match), referees),
      this.assignments.listForMatch(db, matchId),
    ]);
    const matchFacts = this.matchFacts(this.contextOf(match));

    const data = referees.map((referee) => {
      const own = inMatch.filter((item) => item.refereeId === referee.id);
      const violations: Pick<RuleViolation, 'code' | 'message'>[] = [];
      if (own.some((item) => isActiveAssignment(item.status))) {
        violations.push({
          code: 'REFEREE_ALREADY_IN_MATCH',
          message: 'El árbitro ya tiene un rol activo en este partido.',
        });
      }
      if (own.some((item) => item.status === 'REJECTED')) {
        violations.push({
          code: 'REFEREE_ALREADY_REJECTED',
          message: 'El árbitro rechazó este partido y no se le puede designar de nuevo.',
        });
      }
      const rules = evaluateRules(matchFacts, facts.get(referee.id) as RefereeFacts);
      violations.push(...rules.map(({ code, message }) => ({ code, message })));
      return { referee: refereeSummary(referee), eligible: violations.length === 0, violations };
    });
    return { data };
  }

  /** ¿Tiene el partido alguna designación registrada, de cualquier estado? */
  hasAssignments(matchId: string): Promise<boolean> {
    return this.assignments.existsForMatch(matchId);
  }

  // ---------- Designar y retirar ----------

  async create(matchId: string, input: CreateAssignmentInput, actor: AuthUser) {
    const id = await this.assignments.transaction(async (tx) => {
      // Orden de evaluación documentado en docs/reglas-de-negocio.md.
      const match = await this.assignments.findMatch(tx, matchId);
      if (!match) throw matchNotFound();
      const referee = await this.assignments.findReferee(tx, input.refereeId);
      if (!referee) throw refereeNotFound();

      if (!DESIGNABLE_MATCH_STATUSES.includes(match.status)) {
        throw this.invalidMatchState(match.status, 'No se puede designar con el partido en');
      }
      if (await this.assignments.isRoleTaken(tx, matchId, input.role)) {
        throw conflict('ROLE_ALREADY_TAKEN', 'Ese rol ya está ocupado en el partido.');
      }
      const previous = await this.assignments.statusesOfRefereeInMatch(tx, matchId, referee.id);
      if (previous.some((item) => isActiveAssignment(item.status))) {
        throw conflict(
          'REFEREE_ALREADY_IN_MATCH',
          'El árbitro ya tiene un rol activo en este partido.',
        );
      }
      if (previous.some((item) => item.status === 'REJECTED')) {
        throw conflict(
          'REFEREE_ALREADY_REJECTED',
          'El árbitro rechazó este partido y no se le puede designar de nuevo.',
        );
      }

      const facts = await this.refereeFacts(tx, this.contextOf(match), [referee]);
      const [violation] = evaluateRules(
        this.matchFacts(this.contextOf(match)),
        facts.get(referee.id) as RefereeFacts,
      );
      if (violation) throw fromViolation(violation);

      const created = await this.assignments.create(tx, {
        matchId,
        refereeId: referee.id,
        role: input.role,
        assignedBy: actor.id,
      });
      if (match.status === 'SCHEDULED') {
        assertMatchTransition('SCHEDULED', 'ASSIGNED');
        await this.moveMatch(tx, matchId, ['SCHEDULED'], 'ASSIGNED');
      }
      return created;
    });
    return this.toDto(await this.require(id), actor);
  }

  async cancel(id: string): Promise<void> {
    await this.assignments.transaction(async (tx) => {
      const found = await this.requireIn(tx, id);
      assertAssignmentAction('cancel', found.status);
      this.assertMatchOpen(found.match.status);
      await this.setStatus(tx, found, { status: 'CANCELLED' });
      await this.releaseMatch(tx, found.matchId);
    });
  }

  // ---------- Responder una designación (R8) ----------

  async accept(id: string, actor: AuthUser) {
    await this.assignments.transaction(async (tx) => {
      const found = await this.requireIn(tx, id);
      this.assertOwner(found, actor);
      assertAssignmentAction('accept', found.status);
      this.assertMatchOpen(found.match.status);
      await this.setStatus(tx, found, { status: 'ACCEPTED', respondedAt: new Date() });
    });
    return this.toDto(await this.require(id), actor);
  }

  async reject(id: string, input: RejectAssignmentInput, actor: AuthUser) {
    await this.assignments.transaction(async (tx) => {
      const found = await this.requireIn(tx, id);
      this.assertOwner(found, actor);
      assertAssignmentAction('reject', found.status);
      this.assertMatchOpen(found.match.status);

      const comment = (input.comment ?? '').trim();
      if (comment.length < MIN_COMMENT_LENGTH) {
        throw unprocessable(
          'REJECTION_REASON_REQUIRED',
          `El comentario debe tener al menos ${MIN_COMMENT_LENGTH} caracteres.`,
          [{ field: 'comment', issue: `mínimo ${MIN_COMMENT_LENGTH} caracteres` }],
        );
      }

      // 24 h o más de anticipación: rechazo inmediato. Con menos, lo decide un administrador y el
      // rol sigue ocupado mientras tanto.
      const immediate = found.match.kickoffAt.getTime() - Date.now() >= REJECTION_NOTICE_MS;
      const target = immediate ? 'REJECTED' : 'REJECTION_REQUESTED';
      assertAssignmentTransition(found.status, target);
      await this.setStatus(tx, found, {
        status: target,
        rejectionReasonCode: input.reasonCode,
        rejectionComment: comment,
        previousStatus: immediate ? null : found.status,
        respondedAt: new Date(),
      });
      await this.releaseMatch(tx, found.matchId);
    });
    return this.toDto(await this.require(id), actor);
  }

  async approveRejection(id: string, actor: AuthUser) {
    await this.assignments.transaction(async (tx) => {
      const found = await this.requireIn(tx, id);
      assertAssignmentAction('approve', found.status);
      assertAssignmentTransition(found.status, 'REJECTED');
      await this.setStatus(tx, found, {
        status: 'REJECTED',
        previousStatus: null,
        respondedAt: new Date(),
      });
      await this.releaseMatch(tx, found.matchId);
    });
    return this.toDto(await this.require(id), actor);
  }

  async denyRejection(id: string, input: DenyRejectionInput, actor: AuthUser) {
    await this.assignments.transaction(async (tx) => {
      const found = await this.requireIn(tx, id);
      assertAssignmentAction('deny', found.status);

      const comment = (input.comment ?? '').trim();
      if (comment.length < MIN_COMMENT_LENGTH) {
        throw unprocessable(
          'DENIAL_COMMENT_REQUIRED',
          `El comentario debe tener al menos ${MIN_COMMENT_LENGTH} caracteres.`,
          [{ field: 'comment', issue: `mínimo ${MIN_COMMENT_LENGTH} caracteres` }],
        );
      }
      // Vuelve al estado que tenía antes del rechazo. El partido no cambia: sigue en ASSIGNED y
      // el designador debe volver a confirmar.
      const target = found.previousStatus ?? 'PENDING';
      assertAssignmentTransition(found.status, target);
      await this.setStatus(tx, found, {
        status: target,
        previousStatus: null,
        decisionComment: comment,
        ...(target === 'PENDING' && { respondedAt: null }),
      });
    });
    return this.toDto(await this.require(id), actor);
  }

  // ---------- Confirmar el partido (R6, R7) ----------

  /** ASSIGNED → CONFIRMED, con los 4 roles aceptados. Todo en una transacción. */
  async confirmMatch(matchId: string) {
    await this.assignments.transaction(async (tx) => {
      const match = await this.assignments.findMatch(tx, matchId);
      if (!match) throw matchNotFound();
      // Primero el estado (409) y después la terna (422).
      const target = matchActionTarget('confirm', match.status);

      const accepted = new Set(await this.assignments.acceptedRoles(tx, matchId));
      const missing = ROLES.filter((role) => !accepted.has(role));
      if (missing.length > 0) {
        throw unprocessable(
          'CREW_INCOMPLETE',
          'Para confirmar, los 4 roles deben tener una designación aceptada.',
          missing.map((role) => ({ role })),
        );
      }
      await this.moveMatch(tx, matchId, ['ASSIGNED'], target);
    });
    const updated = await this.assignments.findMatch(this.assignments.client, matchId);
    return { id: matchId, status: updated?.status, updatedAt: updated?.updatedAt };
  }

  // ---------- Editar un partido con terna (R1–R5) ----------

  /**
   * Revalida la terna activa con los datos que tendría el partido tras la edición. Lanza el error
   * de la primera regla que falle, sin tocar nada; `MatchesService` lo llama antes de guardar.
   */
  async assertCrewStillValid(change: MatchChange): Promise<void> {
    const db = this.assignments.client;
    const active = await this.assignments.activeForMatch(db, change.matchId);
    if (active.length === 0) return;

    const [venue, category] = await Promise.all([
      this.assignments.findVenue(db, change.venueId),
      this.assignments.findCategory(db, change.categoryId),
    ]);
    if (!venue || !category) return; // MatchesService ya comprobó que existen.

    const context: MatchContext = {
      id: change.matchId,
      kickoffAt: change.kickoffAt,
      timezone: venue.timezone,
      categoryLevel: category.level,
      homeTeamId: change.homeTeamId,
      awayTeamId: change.awayTeamId,
    };
    const referees = await this.assignments.listReferees(
      db,
      active.map((item) => item.refereeId),
    );
    const facts = await this.refereeFacts(db, context, referees);
    const matchFacts = this.matchFacts(context);

    for (const item of active) {
      const referee = referees.find((candidate) => candidate.id === item.refereeId);
      if (!referee) continue;
      const [violation] = evaluateRules(matchFacts, facts.get(referee.id) as RefereeFacts);
      if (violation) {
        throw new DomainError(
          violation.status,
          violation.code,
          `${referee.user.fullName}: ${violation.message}`,
          [{ assignmentId: item.id, refereeId: referee.id }],
        );
      }
    }
  }

  // ---------- Apoyo ----------

  private contextOf(match: {
    id: string;
    kickoffAt: Date;
    homeTeamId: string;
    awayTeamId: string;
    venue: { timezone: string };
    category: { level: number };
  }): MatchContext {
    return {
      id: match.id,
      kickoffAt: match.kickoffAt,
      timezone: match.venue.timezone,
      categoryLevel: match.category.level,
      homeTeamId: match.homeTeamId,
      awayTeamId: match.awayTeamId,
    };
  }

  private matchFacts(context: MatchContext): MatchFacts {
    return {
      kickoffAt: context.kickoffAt,
      localDate: localDateIso(context.kickoffAt, context.timezone),
      categoryLevel: context.categoryLevel,
      homeTeamId: context.homeTeamId,
      awayTeamId: context.awayTeamId,
    };
  }

  /** Carga en bloque lo que las reglas necesitan de cada árbitro (sin una consulta por árbitro). */
  private async refereeFacts(
    db: Db,
    context: MatchContext,
    referees: readonly RefereeWithCategory[],
  ): Promise<Map<string, RefereeFacts>> {
    const ids = referees.map((referee) => referee.id);
    const matchDay = toDate(localDateIso(context.kickoffAt, context.timezone));
    const [conflicts, availableIds, nearby] = await Promise.all([
      this.assignments.conflictsWithTeams(db, [context.homeTeamId, context.awayTeamId], ids),
      this.assignments.availableRefereeIds(db, matchDay, ids),
      this.assignments.nearbyAssignments(db, context.kickoffAt, context.id, ids),
    ]);

    return new Map(
      referees.map((referee) => [
        referee.id,
        {
          categoryLevel: referee.category.level,
          licenseExpiresOn: toIsoDate(referee.licenseExpiresOn),
          conflictTeamIds: new Set(
            conflicts.filter((row) => row.refereeId === referee.id).map((row) => row.teamId),
          ),
          availableOnMatchDay: availableIds.has(referee.id),
          neighbors: nearby.filter((row) => row.refereeId === referee.id),
        },
      ]),
    );
  }

  private async require(id: string): Promise<AssignmentWithDetails> {
    return this.requireIn(this.assignments.client, id);
  }

  private async requireIn(db: Db, id: string): Promise<AssignmentWithDetails> {
    const found = await this.assignments.findById(db, id);
    if (!found) throw assignmentNotFound();
    return found;
  }

  /** Solo el árbitro designado responde su designación (R8). */
  private assertOwner(found: AssignmentWithDetails, actor: AuthUser): void {
    if (found.referee.userId !== actor.id) {
      throw forbidden('Solo el árbitro designado puede responder esta designación.');
    }
  }

  private assertMatchOpen(status: MatchStatus): void {
    if (!OPEN_MATCH_STATUSES.includes(status)) {
      throw this.invalidMatchState(
        status,
        'No se puede modificar la designación con el partido en',
      );
    }
  }

  private invalidMatchState(status: MatchStatus, prefix: string): DomainError {
    return conflict('INVALID_STATE_TRANSITION', `${prefix} ${status}.`);
  }

  /** Escribe el cambio solo si la designación sigue en el estado que se leyó. */
  private async setStatus(
    tx: Db,
    found: AssignmentWithDetails,
    changes: Parameters<AssignmentsRepository['updateIfStatus']>[3],
  ): Promise<void> {
    if (!(await this.assignments.updateIfStatus(tx, found.id, [found.status], changes))) {
      throw conflict('INVALID_STATE_TRANSITION', 'La designación cambió mientras se procesaba.');
    }
  }

  private async moveMatch(
    tx: Db,
    matchId: string,
    expected: readonly MatchStatus[],
    target: MatchStatus,
  ): Promise<void> {
    if (!(await this.assignments.updateMatchStatusIf(tx, matchId, expected, target))) {
      throw conflict(
        'CONCURRENT_MODIFICATION',
        'El partido cambió de estado mientras se procesaba.',
      );
    }
  }

  /**
   * Un rol dejó de estar confirmado o se liberó: un partido CONFIRMED vuelve a ASSIGNED y, si no
   * queda ninguna designación activa, un ASSIGNED vuelve a SCHEDULED (R6, R7).
   */
  private async releaseMatch(tx: Db, matchId: string): Promise<void> {
    const match = await this.assignments.findMatch(tx, matchId);
    if (!match) return;
    let status = match.status;
    if (status === 'CONFIRMED') {
      assertMatchTransition('CONFIRMED', 'ASSIGNED');
      await this.moveMatch(tx, matchId, ['CONFIRMED'], 'ASSIGNED');
      status = 'ASSIGNED';
    }
    if (status === 'ASSIGNED' && (await this.assignments.countActive(tx, matchId)) === 0) {
      assertMatchTransition('ASSIGNED', 'SCHEDULED');
      await this.moveMatch(tx, matchId, ['ASSIGNED'], 'SCHEDULED');
    }
  }

  // ---------- Respuesta ----------

  private allowedActions(found: AssignmentWithDetails, actor: AuthUser): string[] {
    const actions: string[] = [];
    const open = OPEN_MATCH_STATUSES.includes(found.match.status);
    if (actor.role === 'REFEREE') {
      if (found.referee.userId === actor.id && open) {
        if (canRunAssignmentAction('accept', found.status)) actions.push('accept');
        if (canRunAssignmentAction('reject', found.status)) actions.push('reject');
      }
      return actions;
    }
    if (open && canRunAssignmentAction('cancel', found.status)) actions.push('cancel');
    if (actor.role === 'ADMIN' && canRunAssignmentAction('approve', found.status)) {
      actions.push('approve', 'deny');
    }
    return actions;
  }

  private toDto(found: AssignmentWithDetails, actor: AuthUser) {
    // Un árbitro no ve los motivos de rechazo de sus compañeros.
    const hideReasons = actor.role === 'REFEREE' && found.referee.userId !== actor.id;
    const { match } = found;
    return {
      id: found.id,
      role: found.role,
      status: found.status,
      referee: refereeSummary(found.referee),
      match: {
        id: match.id,
        kickoffAt: match.kickoffAt,
        status: match.status,
        venue: {
          id: match.venue.id,
          name: match.venue.name,
          city: match.venue.city,
          timezone: match.venue.timezone,
        },
        homeTeam: { id: match.homeTeam.id, name: match.homeTeam.name },
        awayTeam: { id: match.awayTeam.id, name: match.awayTeam.name },
        category: { id: match.category.id, name: match.category.name, level: match.category.level },
      },
      rejectionReasonCode: hideReasons ? null : found.rejectionReasonCode,
      rejectionComment: hideReasons ? null : found.rejectionComment,
      decisionComment: hideReasons ? null : found.decisionComment,
      respondedAt: found.respondedAt,
      createdAt: found.createdAt,
      updatedAt: found.updatedAt,
      allowedActions: this.allowedActions(found, actor),
    };
  }
}
