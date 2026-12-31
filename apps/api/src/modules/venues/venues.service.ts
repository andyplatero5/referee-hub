import { Injectable } from '@nestjs/common';
import type { Venue } from '@prisma/client';
import { conflict, notFound } from '../../common/errors/domain-error';
import { pageMeta } from '../../common/pagination';
import { VenuesRepository } from './venues.repository';
import type { CreateVenueInput, ListVenuesQuery, UpdateVenueInput } from './venues.schemas';

const venueNotFound = () => notFound('VENUE_NOT_FOUND', 'La sede no existe.');
const venueTaken = () =>
  conflict('VENUE_ALREADY_EXISTS', 'Ya existe una sede con ese nombre en esa ciudad.');

const toDto = (venue: Venue) => ({
  id: venue.id,
  name: venue.name,
  city: venue.city,
  timezone: venue.timezone,
});

@Injectable()
export class VenuesService {
  constructor(private readonly venues: VenuesRepository) {}

  async list(query: ListVenuesQuery) {
    const { items, total } = await this.venues.list(query);
    return { data: items.map(toDto), meta: pageMeta(query.page, query.pageSize, total) };
  }

  async get(id: string) {
    const venue = await this.venues.findById(id);
    if (!venue) throw venueNotFound();
    return toDto(venue);
  }

  async create(input: CreateVenueInput) {
    if (await this.venues.findByNameAndCity(input.name, input.city)) throw venueTaken();
    return toDto(await this.venues.create(input));
  }

  async update(id: string, changes: UpdateVenueInput) {
    const current = await this.venues.findById(id);
    if (!current) throw venueNotFound();

    const name = changes.name ?? current.name;
    const city = changes.city ?? current.city;
    const same = await this.venues.findByNameAndCity(name, city);
    if (same && same.id !== id) throw venueTaken();

    return toDto(await this.venues.update(id, changes));
  }

  /** Una sede con partidos responde 409 RESOURCE_IN_USE. */
  async remove(id: string): Promise<void> {
    if (!(await this.venues.findById(id))) throw venueNotFound();
    await this.venues.delete(id);
  }
}
