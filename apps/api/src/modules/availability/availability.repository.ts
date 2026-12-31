import { Injectable } from '@nestjs/common';
import type { Availability } from '@prisma/client';
import { PrismaService } from '../../common/prisma/prisma.service';

export interface AvailabilityValues {
  isAvailable: boolean;
  note: string | null;
}

@Injectable()
export class AvailabilityRepository {
  constructor(private readonly prisma: PrismaService) {}

  /** Registros del árbitro por fecha ascendente; `from` y `to` (inclusivos) son opcionales. */
  list(refereeId: string, from?: Date, to?: Date): Promise<Availability[]> {
    return this.prisma.availability.findMany({
      where: { refereeId, ...((from || to) && { date: { gte: from, lte: to } }) },
      orderBy: { date: 'asc' },
    });
  }

  find(refereeId: string, date: Date): Promise<Availability | null> {
    return this.prisma.availability.findUnique({
      where: { refereeId_date: { refereeId, date } },
    });
  }

  upsert(refereeId: string, date: Date, values: AvailabilityValues): Promise<Availability> {
    return this.prisma.availability.upsert({
      where: { refereeId_date: { refereeId, date } },
      create: { refereeId, date, ...values },
      update: values,
    });
  }

  async delete(id: string): Promise<void> {
    await this.prisma.availability.delete({ where: { id } });
  }
}
