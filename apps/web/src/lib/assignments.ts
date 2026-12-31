import type { AssignmentRole, AssignmentStatus, MatchStatus, RejectionReason } from '../api/types';

export const ROLES: AssignmentRole[] = ['CENTER', 'ASSISTANT_1', 'ASSISTANT_2', 'FOURTH'];

export const ROLE_LABELS: Record<AssignmentRole, string> = {
  CENTER: 'Árbitro central',
  ASSISTANT_1: 'Asistente 1',
  ASSISTANT_2: 'Asistente 2',
  FOURTH: 'Cuarto árbitro',
};

export const ASSIGNMENT_STATUS_LABELS: Record<AssignmentStatus, string> = {
  PENDING: 'Pendiente',
  ACCEPTED: 'Aceptada',
  REJECTION_REQUESTED: 'Rechazo por aprobar',
  REJECTED: 'Rechazada',
  CANCELLED: 'Retirada',
};

/** Las que ocupan un rol del partido; el resto es historial. Solo agrupa lo que se muestra. */
export const ACTIVE_STATUSES: AssignmentStatus[] = ['PENDING', 'ACCEPTED', 'REJECTION_REQUESTED'];

export const REASON_LABELS: Record<RejectionReason, string> = {
  ILLNESS: 'Enfermedad',
  INJURY: 'Lesión',
  PERSONAL: 'Asunto personal',
  WORK: 'Trabajo',
  TRAVEL: 'Viaje',
  OTHER: 'Otro',
};

export const MATCH_STATUS_LABELS: Record<MatchStatus, string> = {
  SCHEDULED: 'Programado',
  ASSIGNED: 'Designado',
  CONFIRMED: 'Confirmado',
  IN_PROGRESS: 'En juego',
  SUSPENDED: 'Suspendido',
  FINISHED: 'Finalizado',
  REPORT_SUBMITTED: 'Informe enviado',
};
