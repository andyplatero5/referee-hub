import { HttpStatus, Injectable } from '@nestjs/common';
import type { Availability } from '@prisma/client';
import type { AuthUser } from '../../common/auth/auth.types';
import { addDays, toDate, toIsoDate, todayUtc } from '../../common/dates';
import { DomainError, notFound } from '../../common/errors/domain-error';
import { RefereesService } from '../referees/referees.service';
import { AvailabilityRepository } from './availability.repository';
import type { ListAvailabilityQuery, SetAvailabilityInput } from './availability.schemas';

/** Cuántos días hacia adelante puede declarar su disponibilidad un árbitro. */
export const MAX_DAYS_AHEAD = 90;

const unprocessable = (code: string, message: string) =>
  new DomainError(HttpStatus.UNPROCESSABLE_ENTITY, code, message);

const toDto = (item: Availability) => ({
  date: toIsoDate(item.date),
  isAvailable: item.isAvailable,
  note: item.note,
  updatedAt: item.updatedAt,
});

/** Los días pasados son historial: no se modifican ni se borran. "Hoy" es la fecha UTC. */
function assertNotInPast(date: Date, today: Date): void {
  if (date < today) {
    throw unprocessable(
      'AVAILABILITY_DATE_IN_PAST',
      'No se puede modificar la disponibilidad de un día que ya pasó.',
    );
  }
}

@Injectable()
export class AvailabilityService {
  constructor(
    private readonly availability: AvailabilityRepository,
    private readonly referees: RefereesService,
  ) {}

  /** Lee el administrador, el designador y el propio árbitro (la de otro árbitro responde 404). */
  async list(refereeId: string, query: ListAvailabilityQuery, actor: AuthUser) {
    await this.referees.getAccessible(refereeId, actor);
    const items = await this.availability.list(
      refereeId,
      query.from ? toDate(query.from) : undefined,
      query.to ? toDate(query.to) : undefined,
    );
    // La ventana en la que se puede escribir la calcula el servidor, para que la interfaz no
    // repita la regla ni dependa del reloj del navegador.
    const today = todayUtc();
    return {
      data: items.map(toDto),
      meta: {
        writableFrom: toIsoDate(today),
        writableTo: toIsoDate(addDays(today, MAX_DAYS_AHEAD)),
      },
    };
  }

  /** Crea o reemplaza el día. `created` permite responder 201 la primera vez y 200 después. */
  async set(refereeId: string, isoDate: string, input: SetAvailabilityInput, actor: AuthUser) {
    await this.referees.getAccessible(refereeId, actor);

    const date = toDate(isoDate);
    const today = todayUtc();
    assertNotInPast(date, today);
    if (date > addDays(today, MAX_DAYS_AHEAD)) {
      throw unprocessable(
        'AVAILABILITY_DATE_TOO_FAR',
        `Solo puedes declarar disponibilidad hasta ${MAX_DAYS_AHEAD} días hacia adelante.`,
      );
    }

    const existing = await this.availability.find(refereeId, date);
    // Una nota vacía no tiene sentido: se guarda como "sin nota" (la BD rechaza cadenas vacías).
    const note = input.note?.trim() ? input.note.trim() : null;
    const saved = await this.availability.upsert(refereeId, date, {
      isAvailable: input.isAvailable,
      note,
    });
    return { created: existing === null, entry: toDto(saved) };
  }

  async remove(refereeId: string, isoDate: string, actor: AuthUser): Promise<void> {
    await this.referees.getAccessible(refereeId, actor);

    const date = toDate(isoDate);
    assertNotInPast(date, todayUtc());
    const existing = await this.availability.find(refereeId, date);
    if (!existing) {
      throw notFound('AVAILABILITY_NOT_FOUND', 'No hay disponibilidad registrada para ese día.');
    }
    await this.availability.delete(existing.id);
  }
}
