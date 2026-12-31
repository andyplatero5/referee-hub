import { z } from 'zod';

// Fecha real del calendario `YYYY-MM-DD` (rechaza, por ejemplo, 2027-02-30).
export const availabilityDateSchema = z.iso.date();

export const setAvailabilitySchema = z.object({
  isAvailable: z.boolean(),
  note: z.string().trim().max(200).nullable().optional(),
});
export type SetAvailabilityInput = z.infer<typeof setAvailabilitySchema>;

export const listAvailabilityQuerySchema = z
  .object({
    from: z.iso.date().optional(),
    to: z.iso.date().optional(),
  })
  .refine((value) => !value.from || !value.to || value.from <= value.to, {
    path: ['to'],
    message: '"to" no puede ser anterior a "from"',
  });
export type ListAvailabilityQuery = z.infer<typeof listAvailabilityQuerySchema>;
