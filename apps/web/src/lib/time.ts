// Las fechas viajan en UTC; en pantalla se muestran en la zona horaria de la sede del partido.

/** Diferencia (ms) entre la hora local de `timeZone` y UTC en el instante `utcMs`. */
function zoneOffsetMs(utcMs: number, timeZone: string): number {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  }).formatToParts(new Date(utcMs));
  const get = (type: string) => Number(parts.find((part) => part.type === type)?.value);
  const asUtc = Date.UTC(
    get('year'),
    get('month') - 1,
    get('day'),
    get('hour'),
    get('minute'),
    get('second'),
  );
  return asUtc - Math.floor(utcMs / 1000) * 1000;
}

/**
 * Convierte la hora de reloj de un <input type="datetime-local"> ("2026-11-20T18:00") a UTC,
 * interpretándola en `timeZone`. Se ajusta dos veces para acertar también cerca de un cambio
 * de horario de verano.
 */
export function zonedLocalToUtcIso(local: string, timeZone: string): string {
  const [datePart = '', timePart = '00:00'] = local.split('T');
  const [year = 0, month = 1, day = 1] = datePart.split('-').map(Number);
  const [hour = 0, minute = 0] = timePart.split(':').map(Number);
  const wallAsUtc = Date.UTC(year, month - 1, day, hour, minute);

  let utc = wallAsUtc - zoneOffsetMs(wallAsUtc, timeZone);
  utc = wallAsUtc - zoneOffsetMs(utc, timeZone);
  return new Date(utc).toISOString();
}

/** Inverso: instante UTC → "YYYY-MM-DDTHH:mm" en `timeZone`, para rellenar un datetime-local. */
export function utcIsoToZonedLocal(iso: string, timeZone: string): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  }).formatToParts(new Date(iso));
  const get = (type: string) => parts.find((part) => part.type === type)?.value ?? '00';
  return `${get('year')}-${get('month')}-${get('day')}T${get('hour')}:${get('minute')}`;
}

/** "mié, 18 nov 2026, 18:00 GMT-5": fecha y hora en la zona de la sede. */
export function formatInZone(iso: string, timeZone: string): string {
  return new Intl.DateTimeFormat('es', {
    timeZone,
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    timeZoneName: 'short',
  }).format(new Date(iso));
}
