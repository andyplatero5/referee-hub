import { z } from 'zod';
import { paginationShape } from '../../common/pagination';

export const matchStatusSchema = z.enum([
  'SCHEDULED',
  'ASSIGNED',
  'CONFIRMED',
  'IN_PROGRESS',
  'SUSPENDED',
  'FINISHED',
  'REPORT_SUBMITTED',
]);

// Fecha y hora ISO 8601 con zona (normalmente UTC, "2026-11-15T18:00:00Z").
const instant = z.iso.datetime({ offset: true }).transform((value) => new Date(value));

export const createMatchSchema = z.object({
  homeTeamId: z.uuid(),
  awayTeamId: z.uuid(),
  venueId: z.uuid(),
  categoryId: z.number().int().positive(),
  kickoffAt: instant,
});
export type CreateMatchInput = z.infer<typeof createMatchSchema>;

export const updateMatchSchema = createMatchSchema
  .partial()
  .refine((value) => Object.keys(value).length > 0, { message: 'Indica al menos un campo.' });
export type UpdateMatchInput = z.infer<typeof updateMatchSchema>;

export const listMatchesQuerySchema = z
  .object({
    ...paginationShape,
    status: matchStatusSchema.optional(),
    categoryId: z.coerce.number().int().positive().optional(),
    // Partidos en los que el equipo juega, de local o de visitante.
    teamId: z.uuid().optional(),
    venueId: z.uuid().optional(),
    // Rango sobre kickoffAt: from incluido, to excluido.
    from: instant.optional(),
    to: instant.optional(),
    sort: z.enum(['kickoffAt:asc', 'kickoffAt:desc']).default('kickoffAt:asc'),
  })
  .refine((value) => !value.from || !value.to || value.from < value.to, {
    path: ['to'],
    message: '"to" debe ser posterior a "from"',
  });
export type ListMatchesQuery = z.infer<typeof listMatchesQuerySchema>;

// Mismo mínimo de 10 caracteres que el resto de los motivos del sistema.
export const suspendMatchSchema = z.object({
  reason: z.string().trim().min(10, 'mínimo 10 caracteres').max(500),
});
export type SuspendMatchInput = z.infer<typeof suspendMatchSchema>;

const score = z.number().int().min(0).max(99);
export const finishMatchSchema = z.object({ homeScore: score, awayScore: score });
export type FinishMatchInput = z.infer<typeof finishMatchSchema>;
