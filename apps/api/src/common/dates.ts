export const DAY_MS = 24 * 60 * 60 * 1000;

/** `YYYY-MM-DD` → fecha UTC a medianoche (la forma en que Prisma guarda un `date`). */
export const toDate = (isoDate: string): Date => new Date(`${isoDate}T00:00:00.000Z`);

/** Fecha UTC → `YYYY-MM-DD`. */
export const toIsoDate = (date: Date): string => date.toISOString().slice(0, 10);

/** Hoy como fecha UTC sin hora. */
export const todayUtc = (): Date => toDate(toIsoDate(new Date()));

export const addDays = (date: Date, days: number): Date => new Date(date.getTime() + days * DAY_MS);
