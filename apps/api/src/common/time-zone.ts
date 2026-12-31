/** true si `timeZone` es un identificador IANA que el runtime conoce (p. ej. America/Bogota). */
export function isValidTimeZone(timeZone: string): boolean {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone });
    return true;
  } catch {
    return false;
  }
}

/**
 * Día del calendario (`YYYY-MM-DD`) que `instant` tiene en `timeZone`. Define "el día del
 * partido" para la disponibilidad (R1) y la vigencia de la licencia (R3): una hora que en UTC
 * ya es el día siguiente puede seguir siendo el mismo día en la sede.
 */
export function localDateIso(instant: Date, timeZone: string): string {
  // El formato en-CA es YYYY-MM-DD.
  return new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(instant);
}
