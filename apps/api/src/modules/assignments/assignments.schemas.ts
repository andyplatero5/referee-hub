import { z } from 'zod';
import { paginationShape } from '../../common/pagination';

export const assignmentRoleSchema = z.enum(['CENTER', 'ASSISTANT_1', 'ASSISTANT_2', 'FOURTH']);
export const assignmentStatusSchema = z.enum([
  'PENDING',
  'ACCEPTED',
  'REJECTION_REQUESTED',
  'REJECTED',
  'CANCELLED',
]);

// Lista cerrada de motivos (R8). Uno fuera de la lista es 400 VALIDATION_ERROR.
export const rejectionReasonSchema = z.enum([
  'ILLNESS',
  'INJURY',
  'PERSONAL',
  'WORK',
  'TRAVEL',
  'OTHER',
]);

export const createAssignmentSchema = z.object({
  refereeId: z.uuid(),
  role: assignmentRoleSchema,
});
export type CreateAssignmentInput = z.infer<typeof createAssignmentSchema>;

// El comentario es opcional en el esquema a propósito: su longitud mínima es una regla de negocio
// (422 REJECTION_REASON_REQUIRED, R8) y la comprueba el servicio, no un 400 de formato.
export const rejectAssignmentSchema = z.object({
  reasonCode: rejectionReasonSchema,
  comment: z.string().optional(),
});
export type RejectAssignmentInput = z.infer<typeof rejectAssignmentSchema>;

export const denyRejectionSchema = z.object({ comment: z.string().optional() });
export type DenyRejectionInput = z.infer<typeof denyRejectionSchema>;

const instant = z.iso.datetime({ offset: true }).transform((value) => new Date(value));

export const listAssignmentsQuerySchema = z
  .object({
    ...paginationShape,
    status: assignmentStatusSchema.optional(),
    refereeId: z.uuid().optional(),
    matchId: z.uuid().optional(),
    // Rango sobre el inicio del partido: from incluido, to excluido.
    from: instant.optional(),
    to: instant.optional(),
    sort: z.enum(['kickoffAt:asc', 'kickoffAt:desc']).default('kickoffAt:asc'),
  })
  .refine((value) => !value.from || !value.to || value.from < value.to, {
    path: ['to'],
    message: '"to" debe ser posterior a "from"',
  });
export type ListAssignmentsQuery = z.infer<typeof listAssignmentsQuerySchema>;
