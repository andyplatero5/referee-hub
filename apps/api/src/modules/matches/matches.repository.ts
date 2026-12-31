import { Injectable } from '@nestjs/common';
import type { MatchStatus, Prisma } from '@prisma/client';
import { skipFor } from '../../common/pagination';
import { PrismaService } from '../../common/prisma/prisma.service';
import type { ListMatchesQuery } from './matches.schemas';

const withRelations = {
  homeTeam: true,
  awayTeam: true,
  venue: true,
  category: true,
} satisfies Prisma.MatchInclude;

export type MatchWithRelations = Prisma.MatchGetPayload<{ include: typeof withRelations }>;

export interface NewMatch {
  homeTeamId: string;
  awayTeamId: string;
  venueId: string;
  categoryId: number;
  kickoffAt: Date;
}

export type MatchChanges = Partial<NewMatch> &
  Partial<{
    status: MatchStatus;
    homeScore: number | null;
    awayScore: number | null;
    suspensionReason: string | null;
  }>;

@Injectable()
export class MatchesRepository {
  constructor(private readonly prisma: PrismaService) {}

  findById(id: string): Promise<MatchWithRelations | null> {
    return this.prisma.match.findUnique({ where: { id }, include: withRelations });
  }

  create(data: NewMatch): Promise<MatchWithRelations> {
    return this.prisma.match.create({ data, include: withRelations });
  }

  async list(query: ListMatchesQuery): Promise<{ items: MatchWithRelations[]; total: number }> {
    const where: Prisma.MatchWhereInput = {
      ...(query.status && { status: query.status }),
      ...(query.categoryId && { categoryId: query.categoryId }),
      ...(query.venueId && { venueId: query.venueId }),
      ...(query.teamId && {
        OR: [{ homeTeamId: query.teamId }, { awayTeamId: query.teamId }],
      }),
      ...((query.from || query.to) && {
        kickoffAt: { ...(query.from && { gte: query.from }), ...(query.to && { lt: query.to }) },
      }),
    };
    const direction = query.sort === 'kickoffAt:desc' ? 'desc' : 'asc';
    const [items, total] = await this.prisma.$transaction([
      this.prisma.match.findMany({
        where,
        include: withRelations,
        orderBy: [{ kickoffAt: direction }, { id: 'asc' }],
        skip: skipFor(query.page, query.pageSize),
        take: query.pageSize,
      }),
      this.prisma.match.count({ where }),
    ]);
    return { items, total };
  }

  /**
   * Actualiza solo si el partido sigue en alguno de los estados esperados. La comprobación va
   * en la misma sentencia, así dos peticiones simultáneas no pisan una transición ya hecha.
   * Devuelve false si el estado cambió mientras tanto.
   */
  async updateIfStatus(
    id: string,
    expected: readonly MatchStatus[],
    data: MatchChanges,
  ): Promise<boolean> {
    const result = await this.prisma.match.updateMany({
      where: { id, status: { in: [...expected] } },
      data,
    });
    return result.count === 1;
  }

  async deleteIfStatus(id: string, expected: MatchStatus): Promise<boolean> {
    const result = await this.prisma.match.deleteMany({ where: { id, status: expected } });
    return result.count === 1;
  }
}
