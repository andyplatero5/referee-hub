import { HttpStatus } from '@nestjs/common';
import type { AssignmentStatus } from '@prisma/client';
import { DomainError } from '../errors/domain-error';

/**
 * Máquina de estados de la designación. Junto con la del partido, es el único lugar que conoce
 * qué transiciones existen (docs/reglas-de-negocio.md, R8).
 *
 *   PENDING ──→ ACCEPTED
 *      │            │
 *      └────┬───────┘
 *           ├──→ REJECTED               (rechazo con 24 h o más de anticipación)
 *           └──→ REJECTION_REQUESTED ──→ REJECTED          (el administrador aprueba)
 *                                    └─→ PENDING/ACCEPTED  (el administrador deniega)
 *   Cualquier activa ──→ CANCELLED      (la retira el designador)
 */
const TRANSITIONS: Record<AssignmentStatus, readonly AssignmentStatus[]> = {
  PENDING: ['ACCEPTED', 'REJECTED', 'REJECTION_REQUESTED', 'CANCELLED'],
  ACCEPTED: ['REJECTED', 'REJECTION_REQUESTED', 'CANCELLED'],
  REJECTION_REQUESTED: ['REJECTED', 'PENDING', 'ACCEPTED', 'CANCELLED'],
  REJECTED: [],
  CANCELLED: [],
};

/** Designaciones que ocupan un rol y cuentan para R2 (las REJECTED y CANCELLED no). */
export const ACTIVE_ASSIGNMENT_STATUSES: readonly AssignmentStatus[] = [
  'PENDING',
  'ACCEPTED',
  'REJECTION_REQUESTED',
];

export const isActiveAssignment = (status: AssignmentStatus): boolean =>
  ACTIVE_ASSIGNMENT_STATUSES.includes(status);

export function canTransitionAssignment(from: AssignmentStatus, to: AssignmentStatus): boolean {
  return TRANSITIONS[from].includes(to);
}

export function assertAssignmentTransition(from: AssignmentStatus, to: AssignmentStatus): void {
  if (!canTransitionAssignment(from, to)) {
    throw new DomainError(
      HttpStatus.CONFLICT,
      'INVALID_STATE_TRANSITION',
      `No se puede pasar la designación de ${from} a ${to}.`,
      { from, to },
    );
  }
}

/** Acciones explícitas de la API y los estados desde los que cada una es válida. */
export type AssignmentAction = 'accept' | 'reject' | 'approve' | 'deny' | 'cancel';

const ACTION_FROM: Record<AssignmentAction, readonly AssignmentStatus[]> = {
  accept: ['PENDING'],
  reject: ['PENDING', 'ACCEPTED'],
  approve: ['REJECTION_REQUESTED'],
  deny: ['REJECTION_REQUESTED'],
  cancel: ACTIVE_ASSIGNMENT_STATUSES,
};

export const canRunAssignmentAction = (action: AssignmentAction, from: AssignmentStatus): boolean =>
  ACTION_FROM[action].includes(from);

/** 409 INVALID_STATE_TRANSITION si la acción no aplica desde `from`. */
export function assertAssignmentAction(action: AssignmentAction, from: AssignmentStatus): void {
  if (!canRunAssignmentAction(action, from)) {
    throw new DomainError(
      HttpStatus.CONFLICT,
      'INVALID_STATE_TRANSITION',
      `No se puede ejecutar "${action}" con la designación en ${from}.`,
      { action, from },
    );
  }
}
