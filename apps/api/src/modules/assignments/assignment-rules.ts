import { HttpStatus } from '@nestjs/common';

/**
 * Reglas de elegibilidad al designar (R1–R5). Es una función pura: recibe los datos ya cargados
 * y devuelve **todas** las violaciones, en el orden de docs/reglas-de-negocio.md. Al designar se
 * lanza la primera; la lista de elegibles las muestra todas. Así no hay dos copias de la lógica.
 */

/** Entre dos partidos del mismo árbitro debe haber al menos 3 horas, de inicio a inicio (R2). */
export const MIN_GAP_MS = 3 * 60 * 60 * 1000;

export interface RuleViolation {
  code: string;
  status: HttpStatus;
  message: string;
  details?: unknown;
}

export interface MatchFacts {
  kickoffAt: Date;
  /** Día del partido en la zona horaria de la sede, `YYYY-MM-DD`. */
  localDate: string;
  categoryLevel: number;
  homeTeamId: string;
  awayTeamId: string;
}

export interface RefereeFacts {
  categoryLevel: number;
  /** `YYYY-MM-DD`. */
  licenseExpiresOn: string;
  /** Equipos con los que el árbitro declaró conflicto de interés. */
  conflictTeamIds: ReadonlySet<string>;
  /** Hay un registro de disponibilidad con `is_available = true` el día local del partido. */
  availableOnMatchDay: boolean;
  /** Designaciones activas del árbitro en otros partidos cercanos al horario de este. */
  neighbors: readonly { matchId: string; kickoffAt: Date }[];
}

export function evaluateRules(match: MatchFacts, referee: RefereeFacts): RuleViolation[] {
  const violations: RuleViolation[] = [];

  // R3: la licencia vale todo el día de su vencimiento (se compara con el día local del partido).
  if (referee.licenseExpiresOn < match.localDate) {
    violations.push({
      code: 'LICENSE_EXPIRED',
      status: HttpStatus.UNPROCESSABLE_ENTITY,
      message: `La licencia venció el ${referee.licenseExpiresOn}, antes del partido (${match.localDate}).`,
    });
  }

  // R5: categoría igual o superior a la del partido.
  if (referee.categoryLevel < match.categoryLevel) {
    violations.push({
      code: 'CATEGORY_TOO_LOW',
      status: HttpStatus.UNPROCESSABLE_ENTITY,
      message: 'La categoría del árbitro es inferior a la del partido.',
    });
  }

  // R4: el conflicto es por equipo, no por club.
  const conflictingTeamIds = [match.homeTeamId, match.awayTeamId].filter((teamId) =>
    referee.conflictTeamIds.has(teamId),
  );
  if (conflictingTeamIds.length > 0) {
    violations.push({
      code: 'CONFLICT_OF_INTEREST',
      status: HttpStatus.UNPROCESSABLE_ENTITY,
      message: 'El árbitro tiene un conflicto de interés con uno de los equipos del partido.',
      details: conflictingTeamIds.map((teamId) => ({ teamId })),
    });
  }

  // R1: sin registro equivale a no disponible.
  if (!referee.availableOnMatchDay) {
    violations.push({
      code: 'REFEREE_NOT_AVAILABLE',
      status: HttpStatus.UNPROCESSABLE_ENTITY,
      message: `El árbitro no tiene disponibilidad el ${match.localDate}.`,
    });
  }

  // R2: menos de 3 horas exactas de diferencia es traslape; 3 h justas se permite.
  const overlapping = referee.neighbors.filter(
    (other) => Math.abs(other.kickoffAt.getTime() - match.kickoffAt.getTime()) < MIN_GAP_MS,
  );
  if (overlapping.length > 0) {
    violations.push({
      code: 'ASSIGNMENT_OVERLAP',
      status: HttpStatus.CONFLICT,
      message: 'El árbitro tiene otro partido a menos de 3 horas de este.',
      details: overlapping.map((other) => ({ conflictingMatchId: other.matchId })),
    });
  }

  return violations;
}
