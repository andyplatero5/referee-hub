import { z } from 'zod';
import { paginationShape } from '../../common/pagination';
import { isValidTimeZone } from '../../common/time-zone';

export const createVenueSchema = z.object({
  name: z.string().trim().min(1).max(100),
  city: z.string().trim().min(1).max(100),
  timezone: z.string().trim().refine(isValidTimeZone, {
    message: 'debe ser una zona horaria IANA válida, por ejemplo America/Bogota',
  }),
});
export type CreateVenueInput = z.infer<typeof createVenueSchema>;

export const updateVenueSchema = createVenueSchema
  .partial()
  .refine((value) => Object.keys(value).length > 0, { message: 'Indica al menos un campo.' });
export type UpdateVenueInput = z.infer<typeof updateVenueSchema>;

export const listVenuesQuerySchema = z.object({
  ...paginationShape,
  q: z.string().trim().max(100).optional(),
});
export type ListVenuesQuery = z.infer<typeof listVenuesQuerySchema>;
