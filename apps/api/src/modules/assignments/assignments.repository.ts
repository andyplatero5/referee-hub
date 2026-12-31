import { Injectable } from '@nestjs/common';
import {
  Prisma,
  type AssignmentRole,
  type AssignmentStatus,
  type MatchStatus,
  type PrismaClient,
  type RejectionReason,
} from '@prisma/client';
import { conflict } from '../../common/errors/domain-error';
import { skipFor } from '../../common/pagination';
import { PrismaService } from '../../common/prisma/prisma.service';
import { ACTIVE_ASSIGNMENT_STATUSES } from '../../common/state-machine/assignment.state-machine';
import { MIN_GAP_MS } from './assignment-rules';
import type { ListAssignmentsQuery } from './assignments.schemas';

/** El cliente normal o el de una transacción: los métodos sirven para ambos. */
export type Db = PrismaClient | Prisma.TransactionClient;

const withDetails = {
  referee: { include: { user: true, category: true } },
  match: { include: { venue: true, homeTeam: true, awayTeam: true, category: true } },
} satisfies Prisma.AssignmentInclude;

export type AssignmentWithDetails = Prisma.AssignmentGetPayload<{ include: typeof withDetails }>;

const withVenueAndCategory = { venue: true, category: true } satisfies Prisma.MatchInclude;
export type MatchForAssignment = Prisma.MatchGetPayload<{ include: typeof withVenueAndCategory }>;

export type RefereeWithCategory = Prisma.RefereeGetPayload<{
  include: { user: true; category: true };
}>;

export interface NewAssignment {
  matchId: string;
  refereeId: string;
  role: AssignmentRole;
  assignedBy: string;
}

export interface AssignmentChanges {
  status?: AssignmentStatus;
  rejectionReasonCode?: RejectionReason;
  rejectionComment?: string;
  previousStatus?: AssignmentStatus | null;
  decisionComment?: string;
  respondedAt?: Date | null;
}

/** Intentos de una transacción serializable antes de rendirse (R2, concurrencia). */
const MAX_ATTEMPTS = 3;

const ACTIVE = [...ACTIVE_ASSIGNMENT_STATUSES];

@Injectable()
export class AssignmentsRepository {
  constructor(private readonly prisma: PrismaService) {}

  /** Cliente para lecturas fuera de una transacción. */
  get client(): Db {
    return this.prisma;
  }

  /**
   * Ejecuta `work` en una transacción SERIALIZABLE. Si la base detecta que otra transacción
   * simultánea la invalida (P2034), la repite; con los intentos agotados responde 409.
   */
  async transaction<T>(work: (tx: Prisma.TransactionClient) => Promise<T>): Promise<T> {
    for (let attempt = 1; ; attempt++) {
      try {
        return await this.prisma.$transaction(work, {
          isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
          maxWait: 10_000,
          timeout: 20_000,
        });
      } catch (error) {
        const retryable =
          error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2034';
        if (!retryable) throw error;
        if (attempt >= MAX_ATTEMPTS) {
          throw conflict(
            'CONCURRENT_MODIFICATION',
            'Otra petición modificó los mismos datos al mismo tiempo. Inténtalo de nuevo.',
          );
        }
      }
    }
  }

  // ---------- Partidos, árbitros y datos de las reglas ----------

  findMatch(db: Db, id: string): Promise<MatchForAssignment | null> {
    return db.match.findUnique({ where: { id }, include: withVenueAndCategory });
  }

  findReferee(db: Db, id: string): Promise<RefereeWithCategory | null> {
    return db.referee.findUnique({ where: { id }, include: { user: true, category: true } });
  }

  findRefereeByUserId(db: Db, userId: string): Promise<RefereeWithCategory | null> {
    return db.referee.findUnique({ where: { userId }, include: { user: true, category: true } });
  }

  /** Todos los árbitros (o solo `ids`), por nombre. */
  listReferees(db: Db, ids?: readonly string[]): Promise<RefereeWithCategory[]> {
    return db.referee.findMany({
      where: ids ? { id: { in: [...ids] } } : {},
      include: { user: true, category: true },
      orderBy: [{ user: { fullName: 'asc' } }, { id: 'asc' }],
    });
  }

  findVenue(db: Db, id: string) {
    return db.venue.findUnique({ where: { id } });
  }

  findCategory(db: Db, id: number) {
    return db.category.findUnique({ where: { id } });
  }

  /** Conflictos de interés con alguno de los equipos dados (R4). */
  conflictsWithTeams(db: Db, teamIds: readonly string[], refereeIds?: readonly string[]) {
    return db.refereeConflict.findMany({
      where: {
        teamId: { in: [...teamIds] },
        ...(refereeIds && { refereeId: { in: [...refereeIds] } }),
      },
      select: { refereeId: true, teamId: true },
    });
  }

  /** Árbitros que declararon disponibilidad en `date` (R1). */
  async availableRefereeIds(
    db: Db,
    date: Date,
    refereeIds?: readonly string[],
  ): Promise<Set<string>> {
    const rows = await db.availability.findMany({
      where: {
        date,
        isAvailable: true,
        ...(refereeIds && { refereeId: { in: [...refereeIds] } }),
      },
      select: { refereeId: true },
    });
    return new Set(rows.map((row) => row.refereeId));
  }

  /**
   * Designaciones activas, en otros partidos, que empiezan a menos de 3 horas de `kickoffAt`
   * (R2). Los extremos exactos (3 h justas) no se devuelven: están permitidos.
   */
  async nearbyAssignments(
    db: Db,
    kickoffAt: Date,
    excludeMatchId: string,
    refereeIds?: readonly string[],
  ): Promise<{ refereeId: string; matchId: string; kickoffAt: Date }[]> {
    const rows = await db.assignment.findMany({
      where: {
        status: { in: ACTIVE },
        matchId: { not: excludeMatchId },
        match: {
          kickoffAt: {
            gt: new Date(kickoffAt.getTime() - MIN_GAP_MS),
            lt: new Date(kickoffAt.getTime() + MIN_GAP_MS),
          },
        },
        ...(refereeIds && { refereeId: { in: [...refereeIds] } }),
      },
      select: { refereeId: true, matchId: true, match: { select: { kickoffAt: true } } },
    });
    return rows.map((row) => ({
      refereeId: row.refereeId,
      matchId: row.matchId,
      kickoffAt: row.match.kickoffAt,
    }));
  }

  // ---------- Designaciones ----------

  findById(db: Db, id: string): Promise<AssignmentWithDetails | null> {
    return db.assignment.findUnique({ where: { id }, include: withDetails });
  }

  listForMatch(db: Db, matchId: string, activeOnly = false): Promise<AssignmentWithDetails[]> {
    return db.assignment.findMany({
      where: { matchId, ...(activeOnly && { status: { in: ACTIVE } }) },
      include: withDetails,
      orderBy: [{ role: 'asc' }, { createdAt: 'asc' }],
    });
  }

  /** Las designaciones (de cualquier estado) de un árbitro en un partido. */
  statusesOfRefereeInMatch(db: Db, matchId: string, refereeId: string) {
    return db.assignment.findMany({ where: { matchId, refereeId }, select: { status: true } });
  }

  async hasAnyForReferee(db: Db, matchId: string, refereeId: string): Promise<boolean> {
    return (await db.assignment.count({ where: { matchId, refereeId } })) > 0;
  }

  async isRoleTaken(db: Db, matchId: string, role: AssignmentRole): Promise<boolean> {
    return (await db.assignment.count({ where: { matchId, role, status: { in: ACTIVE } } })) > 0;
  }

  countActive(db: Db, matchId: string): Promise<number> {
    return db.assignment.count({ where: { matchId, status: { in: ACTIVE } } });
  }

  async existsForMatch(matchId: string): Promise<boolean> {
    return (await this.prisma.assignment.count({ where: { matchId } })) > 0;
  }

  /** Roles ocupados por una designación aceptada (R6). */
  async acceptedRoles(db: Db, matchId: string): Promise<AssignmentRole[]> {
    const rows = await db.assignment.findMany({
      where: { matchId, status: 'ACCEPTED' },
      select: { role: true },
    });
    return rows.map((row) => row.role);
  }

  /** Designaciones activas con su árbitro, para revalidar la terna al editar el partido. */
  activeForMatch(db: Db, matchId: string) {
    return db.assignment.findMany({
      where: { matchId, status: { in: ACTIVE } },
      select: { id: true, refereeId: true },
      orderBy: { role: 'asc' },
    });
  }

  async create(db: Db, data: NewAssignment): Promise<string> {
    try {
      return (await db.assignment.create({ data, select: { id: true } })).id;
    } catch (error) {
      // Red de seguridad: los índices únicos parciales de la migración.
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        const target = JSON.stringify(error.meta?.target ?? '');
        if (target.includes('role')) {
          throw conflict('ROLE_ALREADY_TAKEN', 'Ese rol ya está ocupado en el partido.');
        }
        throw conflict(
          'REFEREE_ALREADY_IN_MATCH',
          'El árbitro ya tiene un rol activo en este partido.',
        );
      }
      throw error;
    }
  }

  /**
   * Actualiza solo si la designación sigue en alguno de los estados esperados. La comprobación va
   * en la misma sentencia, así dos peticiones simultáneas no pisan una transición ya hecha.
   */
  async updateIfStatus(
    db: Db,
    id: string,
    expected: readonly AssignmentStatus[],
    data: AssignmentChanges,
  ): Promise<boolean> {
    const result = await db.assignment.updateMany({
      where: { id, status: { in: [...expected] } },
      data,
    });
    return result.count === 1;
  }

  /** Cambia el estado del partido solo si sigue en el esperado (comprobación atómica). */
  async updateMatchStatusIf(
    db: Db,
    matchId: string,
    expected: readonly MatchStatus[],
    status: MatchStatus,
  ): Promise<boolean> {
    const result = await db.match.updateMany({
      where: { id: matchId, status: { in: [...expected] } },
      data: { status },
    });
    return result.count === 1;
  }

  async list(
    query: ListAssignmentsQuery,
    refereeId: string | undefined,
  ): Promise<{ items: AssignmentWithDetails[]; total: number }> {
    const where: Prisma.AssignmentWhereInput = {
      ...(query.status && { status: query.status }),
      ...(refereeId && { refereeId }),
      ...(query.matchId && { matchId: query.matchId }),
      ...((query.from || query.to) && {
        match: {
          kickoffAt: { ...(query.from && { gte: query.from }), ...(query.to && { lt: query.to }) },
        },
      }),
    };
    const direction = query.sort === 'kickoffAt:desc' ? 'desc' : 'asc';
    const [items, total] = await this.prisma.$transaction([
      this.prisma.assignment.findMany({
        where,
        include: withDetails,
        orderBy: [{ match: { kickoffAt: direction } }, { id: 'asc' }],
        skip: skipFor(query.page, query.pageSize),
        take: query.pageSize,
      }),
      this.prisma.assignment.count({ where }),
    ]);
    return { items, total };
  }
}
