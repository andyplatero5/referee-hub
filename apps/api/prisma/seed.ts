import 'dotenv/config';
import {
  PrismaClient,
  type AssignmentRole,
  type AssignmentStatus,
  type MatchStatus,
  type RejectionReason,
  type Role,
} from '@prisma/client';
import * as argon2 from 'argon2';

// Seed reproducible: IDs, correos y datos fijos; idempotente (se puede correr varias veces).
// Solo para desarrollo y staging: se niega a correr en producción.
// La contraseña de todos los usuarios de ejemplo viene de SEED_PASSWORD (nunca se versiona).
// Las categorías no están aquí: son datos de referencia y se insertan en una migración.
//
// Las vigencias de licencia son relativas a una fecha base (SEED_BASE_DATE=YYYY-MM-DD, por
// defecto hoy en UTC), así los casos de borde siguen siendo los mismos cualquier día.

const uuid = (kind: string, n: number) =>
  `00000000-0000-4000-8000-${kind}${String(n).padStart(11, '0')}`;

// Los usuarios árbitro siguen la numeración de la migración de auth: arbitro1 = …0011, arbitro2 = …0012.
const refereeUserId = (n: number) => uuid('0', 10 + n);

interface SeedUser {
  id: string;
  email: string;
  fullName: string;
  role: Role;
}

const STAFF: SeedUser[] = [
  {
    id: uuid('0', 1),
    email: 'admin@referee-hub.test',
    fullName: 'Ana Administradora',
    role: 'ADMIN',
  },
  {
    id: uuid('0', 2),
    email: 'designador1@referee-hub.test',
    fullName: 'Diego Designador',
    role: 'DESIGNATOR',
  },
  {
    id: uuid('0', 3),
    email: 'designador2@referee-hub.test',
    fullName: 'Daniela Designadora',
    role: 'DESIGNATOR',
  },
];

// categoryId: 1 Regional, 2 Nacional, 3 Primera División, 4 Internacional.
// daysToExpiry es relativo a la fecha base: negativo = ya vencida, 0 = vence ese mismo día.
const REFEREES = [
  { n: 1, name: 'Andrés Árbitro', categoryId: 3, daysToExpiry: 400 },
  { n: 2, name: 'Beatriz Árbitra', categoryId: 2, daysToExpiry: 200 },
  { n: 3, name: 'Carlos Árbitro', categoryId: 1, daysToExpiry: -30 }, // vencida
  { n: 4, name: 'Dulce Árbitra', categoryId: 4, daysToExpiry: 500 },
  { n: 5, name: 'Emilio Árbitro', categoryId: 2, daysToExpiry: 20 }, // por vencer
  { n: 6, name: 'Fátima Árbitra', categoryId: 1, daysToExpiry: 300 },
  { n: 7, name: 'Gael Árbitro', categoryId: 3, daysToExpiry: 10 }, // por vencer
  { n: 8, name: 'Héctor Árbitro', categoryId: 2, daysToExpiry: 0 }, // vence hoy: aún vigente
  { n: 9, name: 'Inés Árbitra', categoryId: 1, daysToExpiry: 365 },
  { n: 10, name: 'Jorge Árbitro', categoryId: 2, daysToExpiry: -1 }, // venció ayer
  { n: 11, name: 'Karla Árbitra', categoryId: 3, daysToExpiry: 90 },
  { n: 12, name: 'Luis Árbitro', categoryId: 1, daysToExpiry: 30 }, // justo en el límite del aviso
];

const TEAMS = [
  { n: 1, name: 'Águilas del Norte', club: 'Club Águilas', city: 'Ciudad Norte' },
  { n: 2, name: 'Águilas Reserva', club: 'Club Águilas', city: 'Ciudad Norte' },
  { n: 3, name: 'Tigres del Sur', club: 'Club Tigres', city: 'Puerto Sur' },
  { n: 4, name: 'Tigres Juvenil', club: 'Club Tigres', city: 'Puerto Sur' },
  { n: 5, name: 'Halcones FC', club: 'Club Halcones', city: 'Valle Alto' },
  { n: 6, name: 'Lobos Unidos', club: 'Club Lobos', city: 'Sierra Verde' },
  { n: 7, name: 'Cóndores', club: 'Club Cóndores', city: 'Costa Azul' },
  { n: 8, name: 'Pumas de la Bahía', club: 'Club Pumas', city: 'Costa Azul' },
];

// Conflictos de interés declarados (árbitro n -> equipo n).
const CONFLICTS = [
  { referee: 2, team: 1, reason: 'Familiar directo juega en este equipo.' },
  { referee: 5, team: 1, reason: 'Fui jugador de este club hasta el año pasado.' },
  { referee: 5, team: 2, reason: 'Fui jugador de este club hasta el año pasado.' },
  { referee: 9, team: 3, reason: 'Relación laboral con el cuerpo técnico.' },
];

// Sedes en zonas horarias distintas; America/Santiago tiene horario de verano (caso de borde).
const VENUES = [
  { n: 1, name: 'Estadio Norte', city: 'Ciudad Norte', timezone: 'America/Mexico_City' },
  { n: 2, name: 'Estadio del Sur', city: 'Puerto Sur', timezone: 'America/Bogota' },
  { n: 3, name: 'Arena Bahía', city: 'Costa Azul', timezone: 'America/Santiago' },
];

// Partidos en cada estado. `minutes` es relativo al momento en que corre el seed (vuelve a
// correrlo para refrescar las fechas). home/away/venue son los números de equipos y sedes de arriba.
// Las ternas de cada partido están en ASSIGNMENTS. Los partidos en curso (8 y 9) quedan sin terna
// hasta que feature/reports necesite una.
interface SeedMatch {
  n: number;
  home: number;
  away: number;
  venue: number;
  category: number;
  status: MatchStatus;
  minutes: number;
  score?: [number, number];
  suspensionReason?: string;
}
const H = 60;
const MATCHES: SeedMatch[] = [
  { n: 1, home: 1, away: 3, venue: 1, category: 2, status: 'SCHEDULED', minutes: 26 * H },
  { n: 2, home: 5, away: 6, venue: 2, category: 1, status: 'SCHEDULED', minutes: 50 * H },
  { n: 3, home: 7, away: 8, venue: 3, category: 3, status: 'SCHEDULED', minutes: 74 * H },
  { n: 4, home: 2, away: 4, venue: 1, category: 1, status: 'SCHEDULED', minutes: 170 * H },
  { n: 5, home: 6, away: 1, venue: 2, category: 4, status: 'SCHEDULED', minutes: 27 * H },
  // Se puede iniciar: faltan menos de 30 minutos.
  { n: 6, home: 5, away: 3, venue: 1, category: 2, status: 'CONFIRMED', minutes: 20 },
  // Demasiado pronto para iniciarlo: faltan 3 días.
  { n: 7, home: 6, away: 7, venue: 2, category: 1, status: 'CONFIRMED', minutes: 72 * H },
  { n: 8, home: 4, away: 8, venue: 1, category: 1, status: 'IN_PROGRESS', minutes: -60 },
  {
    n: 9,
    home: 2,
    away: 5,
    venue: 3,
    category: 2,
    status: 'SUSPENDED',
    minutes: -120,
    suspensionReason: 'Tormenta eléctrica sobre el estadio.',
  },
  {
    n: 10,
    home: 3,
    away: 1,
    venue: 2,
    category: 3,
    status: 'FINISHED',
    minutes: -26 * H,
    score: [2, 1],
  },
  {
    n: 11,
    home: 7,
    away: 6,
    venue: 3,
    category: 1,
    status: 'REPORT_SUBMITTED',
    minutes: -50 * H,
    score: [0, 0],
  },
  // ASSIGNED: terna incompleta, con una designación pendiente (no se puede confirmar).
  { n: 12, home: 4, away: 7, venue: 2, category: 1, status: 'ASSIGNED', minutes: 98 * H },
  // ASSIGNED: los 4 roles cubiertos, falta que arbitro11 acepte (después se puede confirmar).
  { n: 13, home: 2, away: 8, venue: 1, category: 2, status: 'ASSIGNED', minutes: 120 * H },
  // ASSIGNED con un rechazo tardío (faltan menos de 24 h) por resolver por un administrador.
  { n: 14, home: 6, away: 4, venue: 1, category: 2, status: 'ASSIGNED', minutes: 10 * H },
  // ASSIGNED: arbitro1 tiene una designación pendiente; arbitro11 ya rechazó este partido.
  { n: 15, home: 1, away: 6, venue: 3, category: 3, status: 'ASSIGNED', minutes: 150 * H },
];

// Designaciones. Los partidos CONFIRMED y los finalizados tienen la terna completa y aceptada;
// los ASSIGNED dejan casos abiertos para probar. Se insertan directamente (no pasan por las
// reglas), pero respetan categoría, licencia, conflictos y la separación de 3 h entre partidos.
interface SeedAssignment {
  match: number;
  referee: number;
  role: AssignmentRole;
  status: AssignmentStatus;
  reason?: RejectionReason;
  comment?: string;
  previous?: 'PENDING' | 'ACCEPTED';
}
const crew = (
  match: number,
  refs: [number, number, number, number],
  status: AssignmentStatus = 'ACCEPTED',
): SeedAssignment[] =>
  (['CENTER', 'ASSISTANT_1', 'ASSISTANT_2', 'FOURTH'] as const).map((role, i) => ({
    match,
    referee: refs[i] as number,
    role,
    status,
  }));
const ASSIGNMENTS: SeedAssignment[] = [
  ...crew(6, [1, 2, 4, 7]),
  ...crew(7, [6, 9, 12, 8]),
  ...crew(10, [4, 1, 7, 11]),
  ...crew(11, [6, 9, 12, 11]),
  { match: 12, referee: 6, role: 'CENTER', status: 'ACCEPTED' },
  { match: 12, referee: 9, role: 'ASSISTANT_1', status: 'PENDING' },
  { match: 12, referee: 12, role: 'ASSISTANT_2', status: 'ACCEPTED' },
  { match: 13, referee: 2, role: 'CENTER', status: 'ACCEPTED' },
  { match: 13, referee: 4, role: 'ASSISTANT_1', status: 'ACCEPTED' },
  { match: 13, referee: 7, role: 'ASSISTANT_2', status: 'ACCEPTED' },
  { match: 13, referee: 11, role: 'FOURTH', status: 'PENDING' },
  {
    match: 14,
    referee: 4,
    role: 'CENTER',
    status: 'REJECTION_REQUESTED',
    reason: 'ILLNESS',
    comment: 'Tengo gripe con fiebre y no puedo viajar.',
    previous: 'ACCEPTED',
  },
  { match: 14, referee: 7, role: 'ASSISTANT_1', status: 'ACCEPTED' },
  { match: 14, referee: 11, role: 'ASSISTANT_2', status: 'ACCEPTED' },
  { match: 14, referee: 2, role: 'FOURTH', status: 'PENDING' },
  { match: 15, referee: 1, role: 'CENTER', status: 'PENDING' },
  { match: 15, referee: 7, role: 'ASSISTANT_1', status: 'PENDING' },
  {
    match: 15,
    referee: 11,
    role: 'ASSISTANT_2',
    status: 'REJECTED',
    reason: 'TRAVEL',
    comment: 'Estaré de viaje por trabajo ese fin de semana.',
  },
  { match: 15, referee: 4, role: 'FOURTH', status: 'CANCELLED' },
];

// Disponibilidad por día completo, en días relativos a la fecha base (0 = hoy, negativo = historial).
// Sin registro equivale a no disponible. Incluye los bordes: hoy, un día pasado y el día 90.
interface SeedAvailability {
  referee: number;
  day: number;
  isAvailable: boolean;
  note?: string;
}
const free = (referee: number, days: number[]): SeedAvailability[] =>
  days.map((day) => ({ referee, day, isAvailable: true }));
const AVAILABILITY: SeedAvailability[] = [
  ...free(1, [1, 2, 3, 7, 8, 14]),
  { referee: 1, day: 4, isAvailable: false, note: 'Viaje de trabajo.' },
  { referee: 1, day: -3, isAvailable: true }, // historial
  ...free(2, [1, 2, 3, 4, 5]),
  ...free(4, [2, 3, 10]),
  { referee: 5, day: 1, isAvailable: false },
  { referee: 6, day: 90, isAvailable: true, note: 'Último día que se puede declarar.' },
  ...free(7, [1, 2]),
  ...free(9, [0]), // hoy
  ...free(11, [0, 1, 2, 3, 4, 5, 6]),
];

const baseDate = (): Date => {
  const raw = process.env.SEED_BASE_DATE ?? new Date().toISOString().slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(raw)) throw new Error('SEED_BASE_DATE debe ser YYYY-MM-DD.');
  return new Date(`${raw}T00:00:00.000Z`);
};

const addDays = (date: Date, days: number): Date =>
  new Date(date.getTime() + days * 24 * 60 * 60 * 1000);

async function main(): Promise<void> {
  if (process.env.NODE_ENV === 'production') {
    throw new Error('El seed no puede correr con NODE_ENV=production.');
  }
  const password = process.env.SEED_PASSWORD;
  if (!password || password.length < 10) {
    throw new Error('Define SEED_PASSWORD (mínimo 10 caracteres) en apps/api/.env.');
  }

  const base = baseDate();
  const refereeUsers: SeedUser[] = REFEREES.map((r) => ({
    id: refereeUserId(r.n),
    email: `arbitro${r.n}@referee-hub.test`,
    fullName: r.name,
    role: 'REFEREE',
  }));

  const prisma = new PrismaClient();
  try {
    const passwordHash = await argon2.hash(password, { type: argon2.argon2id });

    for (const user of [...STAFF, ...refereeUsers]) {
      await prisma.user.upsert({
        where: { email: user.email },
        create: { ...user, passwordHash },
        update: { fullName: user.fullName, role: user.role, isActive: true, passwordHash },
      });
    }

    for (const team of TEAMS) {
      const { n, ...data } = team;
      await prisma.team.upsert({
        where: { name: data.name },
        create: { id: uuid('2', n), ...data },
        update: { club: data.club, city: data.city },
      });
    }

    for (const referee of REFEREES) {
      const data = {
        categoryId: referee.categoryId,
        licenseNumber: `LIC-${String(referee.n).padStart(4, '0')}`,
        licenseExpiresOn: addDays(base, referee.daysToExpiry),
        phone: `+00 000 000 ${String(1000 + referee.n)}`,
      };
      await prisma.referee.upsert({
        where: { userId: refereeUserId(referee.n) },
        create: { id: uuid('3', referee.n), userId: refereeUserId(referee.n), ...data },
        update: data,
      });
    }

    for (const item of CONFLICTS) {
      const refereeId = uuid('3', item.referee);
      const teamId = uuid('2', item.team);
      await prisma.refereeConflict.upsert({
        where: { refereeId_teamId: { refereeId, teamId } },
        create: { refereeId, teamId, reason: item.reason },
        update: { reason: item.reason },
      });
    }

    for (const item of AVAILABILITY) {
      const refereeId = uuid('3', item.referee);
      const date = addDays(base, item.day);
      const data = { isAvailable: item.isAvailable, note: item.note ?? null };
      await prisma.availability.upsert({
        where: { refereeId_date: { refereeId, date } },
        create: { refereeId, date, ...data },
        update: data,
      });
    }

    for (const venue of VENUES) {
      const { n, ...data } = venue;
      await prisma.venue.upsert({
        where: { name_city: { name: data.name, city: data.city } },
        create: { id: uuid('5', n), ...data },
        update: { timezone: data.timezone },
      });
    }

    const nowMs = Date.now();
    for (const match of MATCHES) {
      const data = {
        homeTeamId: uuid('2', match.home),
        awayTeamId: uuid('2', match.away),
        venueId: uuid('5', match.venue),
        categoryId: match.category,
        kickoffAt: new Date(nowMs + match.minutes * 60 * 1000),
        status: match.status,
        homeScore: match.score?.[0] ?? null,
        awayScore: match.score?.[1] ?? null,
        suspensionReason: match.suspensionReason ?? null,
      };
      await prisma.match.upsert({
        where: { id: uuid('4', match.n) },
        create: { id: uuid('4', match.n), ...data },
        update: data,
      });
    }

    // Las designaciones de los partidos del seed se recrean siempre: así vuelven a su estado
    // inicial aunque las pruebas las hayan cambiado.
    const seedMatchIds = MATCHES.map((match) => uuid('4', match.n));
    await prisma.assignment.deleteMany({ where: { matchId: { in: seedMatchIds } } });
    const respondedAt = new Date(nowMs - 60 * 60 * 1000);
    await prisma.assignment.createMany({
      data: ASSIGNMENTS.map((item, index) => ({
        id: uuid('6', index + 1),
        matchId: uuid('4', item.match),
        refereeId: uuid('3', item.referee),
        role: item.role,
        status: item.status,
        rejectionReasonCode: item.reason ?? null,
        rejectionComment: item.comment ?? null,
        previousStatus: item.previous ?? null,
        assignedBy: STAFF[1]?.id as string,
        respondedAt: item.status === 'PENDING' ? null : respondedAt,
      })),
    });

    console.log(
      `Seed listo: ${STAFF.length + refereeUsers.length} usuarios, ${TEAMS.length} equipos, ` +
        `${VENUES.length} sedes, ${MATCHES.length} partidos, ${REFEREES.length} árbitros, ` +
        `${CONFLICTS.length} conflictos, ${AVAILABILITY.length} días de disponibilidad, ${ASSIGNMENTS.length} designaciones (fecha base ${base.toISOString().slice(0, 10)}).`,
    );
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});
