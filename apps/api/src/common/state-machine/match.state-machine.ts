import { HttpStatus } from '@nestjs/common';
import type { MatchStatus } from '@prisma/client';
import { DomainError } from '../errors/domain-error';

/**
 * Máquina de estados del partido. Es el único lugar que conoce qué transiciones existen:
 * ningún otro código cambia `matches.status` sin pasar por aquí (docs/reglas-de-negocio.md, R7).
 *
 *   SCHEDULED → ASSIGNED → CONFIRMED → IN_PROGRESS → FINISHED → REPORT_SUBMITTED
 *                                         ↕ SUSPENDED ↗
 */
const TRANSITIONS: Record<MatchStatus, readonly MatchStatus[]> = {
  SCHEDULED: ['ASSIGNED'],
  // Vuelve a SCHEDULED cuando se retiran todas las designaciones.
  ASSIGNED: ['CONFIRMED', 'SCHEDULED'],
  // Vuelve a ASSIGNED si un árbitro rechaza o se retira a alguien.
  CONFIRMED: ['IN_PROGRESS', 'ASSIGNED'],
  IN_PROGRESS: ['SUSPENDED', 'FINISHED'],
  SUSPENDED: ['IN_PROGRESS', 'FINISHED'],
  FINISHED: ['REPORT_SUBMITTED'],
  // Solo un administrador reabre un informe enviado (R10).
  REPORT_SUBMITTED: ['FINISHED'],
};

export function canTransitionMatch(from: MatchStatus, to: MatchStatus): boolean {
  return TRANSITIONS[from].includes(to);
}

export function assertMatchTransition(from: MatchStatus, to: MatchStatus): void {
  if (!canTransitionMatch(from, to)) {
    throw new DomainError(
      HttpStatus.CONFLICT,
      'INVALID_STATE_TRANSITION',
      `No se puede pasar el partido de ${from} a ${to}.`,
      { from, to },
    );
  }
}

/**
 * Acciones explícitas de la API. Cada una declara desde qué estados es válida: no basta con que
 * la transición exista (start y resume llevan ambas a IN_PROGRESS, pero resume no puede arrancar
 * un partido CONFIRMED ni finish puede reabrir un informe: eso es de R10).
 */
export type MatchAction = 'confirm' | 'start' | 'suspend' | 'resume' | 'finish';

interface ActionRule {
  from: readonly MatchStatus[];
  to: MatchStatus;
}

const ACTIONS: Record<MatchAction, ActionRule> = {
  confirm: { from: ['ASSIGNED'], to: 'CONFIRMED' },
  start: { from: ['CONFIRMED'], to: 'IN_PROGRESS' },
  suspend: { from: ['IN_PROGRESS'], to: 'SUSPENDED' },
  resume: { from: ['SUSPENDED'], to: 'IN_PROGRESS' },
  finish: { from: ['IN_PROGRESS', 'SUSPENDED'], to: 'FINISHED' },
};

const canRun = (action: MatchAction, from: MatchStatus): boolean =>
  ACTIONS[action].from.includes(from) && canTransitionMatch(from, ACTIONS[action].to);

/** Estado destino de una acción, o 409 INVALID_STATE_TRANSITION si no aplica desde `from`. */
export function matchActionTarget(action: MatchAction, from: MatchStatus): MatchStatus {
  const { to } = ACTIONS[action];
  if (!canRun(action, from)) {
    throw new DomainError(
      HttpStatus.CONFLICT,
      'INVALID_STATE_TRANSITION',
      `No se puede ejecutar "${action}" con el partido en ${from}.`,
      { action, from, to },
    );
  }
  return to;
}

/** Acciones que el estado actual admite (las que la interfaz puede ofrecer). */
export function availableMatchActions(from: MatchStatus): MatchAction[] {
  return (Object.keys(ACTIONS) as MatchAction[]).filter((action) => canRun(action, from));
}
