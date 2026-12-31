// Fechas de calendario como texto "YYYY-MM-DD" (sin hora). Se tratan siempre en UTC para que
// coincidan con las que calcula el servidor.

const DAY_MS = 24 * 60 * 60 * 1000;

export function addDaysIso(iso: string, days: number): string {
  return new Date(Date.parse(`${iso}T00:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10);
}

/** Todas las fechas de `from` a `to`, ambas incluidas. */
export function datesBetween(from: string, to: string): string[] {
  const dates: string[] = [];
  for (let day = from; day <= to; day = addDaysIso(day, 1)) dates.push(day);
  return dates;
}

/** "2027-01-15" → "2027-01". */
export const monthOf = (iso: string): string => iso.slice(0, 7);

/** "vie, 15 ene". */
export function formatDay(iso: string): string {
  return new Intl.DateTimeFormat('es', {
    timeZone: 'UTC',
    weekday: 'short',
    day: 'numeric',
    month: 'short',
  }).format(new Date(`${iso}T00:00:00Z`));
}

/** "2027-01" → "enero de 2027". */
export function formatMonth(month: string): string {
  return new Intl.DateTimeFormat('es', { timeZone: 'UTC', month: 'long', year: 'numeric' }).format(
    new Date(`${month}-01T00:00:00Z`),
  );
}
