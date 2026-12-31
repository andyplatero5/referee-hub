import { Injectable } from '@nestjs/common';
import type { Prisma, Venue } from '@prisma/client';
import { skipFor } from '../../common/pagination';
import { PrismaService } from '../../common/prisma/prisma.service';
import type { CreateVenueInput, ListVenuesQuery, UpdateVenueInput } from './venues.schemas';

@Injectable()
export class VenuesRepository {
  constructor(private readonly prisma: PrismaService) {}

  findById(id: string): Promise<Venue | null> {
    return this.prisma.venue.findUnique({ where: { id } });
  }

  findByNameAndCity(name: string, city: string): Promise<Venue | null> {
    return this.prisma.venue.findUnique({ where: { name_city: { name, city } } });
  }

  create(data: CreateVenueInput): Promise<Venue> {
    return this.prisma.venue.create({ data });
  }

  update(id: string, data: UpdateVenueInput): Promise<Venue> {
    return this.prisma.venue.update({ where: { id }, data });
  }

  async delete(id: string): Promise<void> {
    await this.prisma.venue.delete({ where: { id } });
  }

  async list(query: ListVenuesQuery): Promise<{ items: Venue[]; total: number }> {
    const where: Prisma.VenueWhereInput = query.q
      ? {
          OR: [
            { name: { contains: query.q, mode: 'insensitive' } },
            { city: { contains: query.q, mode: 'insensitive' } },
          ],
        }
      : {};
    const [items, total] = await this.prisma.$transaction([
      this.prisma.venue.findMany({
        where,
        orderBy: [{ name: 'asc' }, { id: 'asc' }],
        skip: skipFor(query.page, query.pageSize),
        take: query.pageSize,
      }),
      this.prisma.venue.count({ where }),
    ]);
    return { items, total };
  }
}
