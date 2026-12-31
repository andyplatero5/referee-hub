import { HttpStatus, Injectable } from '@nestjs/common';
import type { MatchStatus } from '@prisma/client';
import type { AuthUser } from '../../common/auth/auth.types';
import { conflict, DomainError, notFound } from '../../common/errors/domain-error';
import { pageMeta } from '../../common/pagination';
import {
  assertMatchTransition,
  availableMatchActions,
  matchActionTarget,
} from '../../common/state-machine/match.state-machine';
import { AssignmentsService, DESIGNABLE_MATCH_STATUSES } from '../assignments/assignments.service';
import { CategoriesRepository } from '../categories/categories.repository';
import { TeamsRepository } from '../teams/teams.repository';
import { VenuesRepository } from '../venues/venues.repository';
import { MatchesRepository, type MatchWithRelations } from './matches.repository';
import type {
  CreateMatchInput,
  FinishMatchInput,
  ListMatchesQuery,
  SuspendMatchInput,
  UpdateMatchInput,
} from './matches.schemas';

/** Se puede iniciar un partido desde 30 minutos antes de la hora de inicio, no antes. */
export const START_WINDOW_MS = 30 * 60 * 1000;

/** Solo se editan la fecha, la sede, la categoría y los equipos mientras no empieza el trámite. */
const EDITABLE_STATUSES: readonly MatchStatus[] = ['SCHEDULED', 'ASSIGNED'];

/** Cambios que pueden hacer que una designación existente deje de cumplir R1–R5. */
const touchesCrewRules = (changes: UpdateMatchInput): boolean =>
  Boolean(
    changes.kickoffAt ||
    changes.venueId ||
    changes.categoryId ||
    changes.homeTeamId ||
    changes.awayTeamId,
  );

const matchNotFound = () => notFound('MATCH_NOT_FOUND', 'El partido no existe.');
const unprocessable = (code: string, message: string) =>
  new DomainError(HttpStatus.UNPROCESSABLE_ENTITY, code, message);

const toDto = (match: MatchWithRelations, actor: AuthUser) => ({
  id: match.id,
  homeTeam: { id: match.homeTeam.id, name: match.homeTeam.name },
  awayTeam: { id: match.awayTeam.id, name: match.awayTeam.name },
  venue: {
    id: match.venue.id,
    name: match.venue.name,
    city: match.venue.city,
    timezone: match.venue.timezone,
  },
  category: { id: match.category.id, name: match.category.name, level: match.category.level },
  kickoffAt: match.kickoffAt,
  status: match.status,
  homeScore: match.homeScore,
  awayScore: match.awayScore,
  suspensionReason: match.suspensionReason,
  allowedActions: allowedActions(match.status, actor),
  createdAt: match.createdAt,
  updatedAt: match.updatedAt,
});

/**
 * Qué puede hacer este usuario con el partido en su estado actual. La interfaz solo muestra
 * estos botones: así no repite las reglas. El servidor sigue validando cada acción.
 */
function allowedActions(status: MatchStatus, actor: AuthUser): string[] {
  const actions: string[] = [];
  if (EDITABLE_STATUSES.includes(status)) actions.push('edit');
  if (DESIGNABLE_MATCH_STATUSES.includes(status)) actions.push('assign');
  if (status === 'SCHEDULED' && actor.role === 'ADMIN') actions.push('delete');
  actions.push(...availableMatchActions(status));
  return actions;
}

@Injectable()
export class MatchesService {
  constructor(
    private readonly matches: MatchesRepository,
    private readonly teams: TeamsRepository,
    private readonly venues: VenuesRepository,
    private readonly categories: CategoriesRepository,
    private readonly assignments: AssignmentsService,
  ) {}

  async list(query: ListMatchesQuery, actor: AuthUser) {
    const { items, total } = await this.matches.list(query);
    return {
      data: items.map((match) => toDto(match, actor)),
      meta: pageMeta(query.page, query.pageSize, total),
    };
  }

  async get(id: string, actor: AuthUser) {
    return toDto(await this.require(id), actor);
  }

  async create(input: CreateMatchInput, actor: AuthUser) {
    this.assertDifferentTeams(input.homeTeamId, input.awayTeamId);
    this.assertInFuture(input.kickoffAt);
    await this.assertTeamExists(input.homeTeamId);
    await this.assertTeamExists(input.awayTeamId);
    await this.assertVenueExists(input.venueId);
    await this.assertCategoryExists(input.categoryId);
    return toDto(await this.matches.create(input), actor);
  }

  async update(id: string, changes: UpdateMatchInput, actor: AuthUser) {
    const current = await this.require(id);
    if (!EDITABLE_STATUSES.includes(current.status)) {
      throw conflict(
        'MATCH_NOT_EDITABLE',
        'Solo se puede editar un partido programado o con designaciones sin confirmar.',
      );
    }

    this.assertDifferentTeams(
      changes.homeTeamId ?? current.homeTeamId,
      changes.awayTeamId ?? current.awayTeamId,
    );
    if (changes.kickoffAt) this.assertInFuture(changes.kickoffAt);
    if (changes.homeTeamId) await this.assertTeamExists(changes.homeTeamId);
    if (changes.awayTeamId) await this.assertTeamExists(changes.awayTeamId);
    if (changes.venueId) await this.assertVenueExists(changes.venueId);
    if (changes.categoryId) await this.assertCategoryExists(changes.categoryId);

    // Con terna asignada, cambiar fecha, sede, categoría o equipos puede romper R1–R5 para algún
    // árbitro: se revalida la terna entera con los datos nuevos y, si algo falla, no se cambia nada.
    if (current.status === 'ASSIGNED' && touchesCrewRules(changes)) {
      await this.assignments.assertCrewStillValid({
        matchId: id,
        kickoffAt: changes.kickoffAt ?? current.kickoffAt,
        venueId: changes.venueId ?? current.venueId,
        categoryId: changes.categoryId ?? current.categoryId,
        homeTeamId: changes.homeTeamId ?? current.homeTeamId,
        awayTeamId: changes.awayTeamId ?? current.awayTeamId,
      });
    }
    if (!(await this.matches.updateIfStatus(id, EDITABLE_STATUSES, changes))) {
      throw conflict('MATCH_NOT_EDITABLE', 'El partido cambió de estado mientras lo editabas.');
    }
    return toDto(await this.require(id), actor);
  }

  async remove(id: string): Promise<void> {
    const current = await this.require(id);
    if (current.status !== 'SCHEDULED') {
      throw conflict('MATCH_NOT_DELETABLE', 'Solo se puede eliminar un partido programado.');
    }
    // Las designaciones retiradas o rechazadas son historial: no se borran con el partido.
    if (await this.assignments.hasAssignments(id)) {
      throw conflict('MATCH_NOT_DELETABLE', 'El partido tiene designaciones registradas.');
    }
    if (!(await this.matches.deleteIfStatus(id, 'SCHEDULED'))) {
      throw conflict('MATCH_NOT_DELETABLE', 'El partido cambió de estado mientras se eliminaba.');
    }
  }

  /** CONFIRMED → IN_PROGRESS, desde 30 minutos antes del inicio. */
  async start(id: string, actor: AuthUser) {
    const match = await this.require(id);
    const target = matchActionTarget('start', match.status);
    if (Date.now() < match.kickoffAt.getTime() - START_WINDOW_MS) {
      throw unprocessable(
        'MATCH_TOO_EARLY',
        'Todavía es muy pronto: el partido se puede iniciar desde 30 minutos antes de su hora.',
      );
    }
    return this.transition(match, target, {}, actor);
  }

  /** IN_PROGRESS → SUSPENDED, con motivo. */
  async suspend(id: string, input: SuspendMatchInput, actor: AuthUser) {
    const match = await this.require(id);
    const target = matchActionTarget('suspend', match.status);
    return this.transition(match, target, { suspensionReason: input.reason }, actor);
  }

  /** SUSPENDED → IN_PROGRESS. El motivo de la suspensión se limpia. */
  async resume(id: string, actor: AuthUser) {
    const match = await this.require(id);
    const target = matchActionTarget('resume', match.status);
    return this.transition(match, target, { suspensionReason: null }, actor);
  }

  /** IN_PROGRESS o SUSPENDED → FINISHED, con el marcador. */
  async finish(id: string, input: FinishMatchInput, actor: AuthUser) {
    const match = await this.require(id);
    const target = matchActionTarget('finish', match.status);
    return this.transition(
      match,
      target,
      { homeScore: input.homeScore, awayScore: input.awayScore },
      actor,
    );
  }

  private async transition(
    match: MatchWithRelations,
    target: MatchStatus,
    data: { suspensionReason?: string | null; homeScore?: number; awayScore?: number },
    actor: AuthUser,
  ) {
    assertMatchTransition(match.status, target);
    const done = await this.matches.updateIfStatus(match.id, [match.status], {
      status: target,
      ...data,
    });
    // Otra petición movió el partido entre la lectura y la escritura.
    if (!done) assertMatchTransition((await this.require(match.id)).status, target);
    return toDto(await this.require(match.id), actor);
  }

  private async require(id: string): Promise<MatchWithRelations> {
    const match = await this.matches.findById(id);
    if (!match) throw matchNotFound();
    return match;
  }

  private assertDifferentTeams(homeTeamId: string, awayTeamId: string): void {
    if (homeTeamId === awayTeamId) {
      throw unprocessable('SAME_TEAM', 'El equipo local y el visitante no pueden ser el mismo.');
    }
  }

  private assertInFuture(kickoffAt: Date): void {
    if (kickoffAt.getTime() <= Date.now()) {
      throw unprocessable('MATCH_IN_PAST', 'La fecha y hora del partido debe estar en el futuro.');
    }
  }

  private async assertTeamExists(teamId: string): Promise<void> {
    if (!(await this.teams.findById(teamId))) {
      throw notFound('TEAM_NOT_FOUND', 'El equipo no existe.');
    }
  }

  private async assertVenueExists(venueId: string): Promise<void> {
    if (!(await this.venues.findById(venueId))) {
      throw notFound('VENUE_NOT_FOUND', 'La sede no existe.');
    }
  }

  private async assertCategoryExists(categoryId: number): Promise<void> {
    if (!(await this.categories.findById(categoryId))) {
      throw notFound('CATEGORY_NOT_FOUND', 'La categoría no existe.');
    }
  }
}
