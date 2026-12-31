export interface Category {
  id: number;
  name: string;
  level: number;
}

export interface Team {
  id: string;
  name: string;
  club: string;
  city: string | null;
}

export type LicenseStatus = 'VALID' | 'EXPIRING' | 'EXPIRED';

export interface Referee {
  id: string;
  userId: string;
  fullName: string;
  email: string;
  category: Category;
  licenseNumber: string;
  licenseExpiresOn: string;
  licenseStatus: LicenseStatus;
  licenseDaysRemaining: number;
  phone: string | null;
  updatedAt: string;
}

export interface RefereeConflict {
  id: string;
  team: { id: string; name: string; club: string };
  reason: string;
}

/** Un día declarado por el árbitro. Un día sin registro equivale a no disponible. */
export interface AvailabilityDay {
  date: string;
  isAvailable: boolean;
  note: string | null;
  updatedAt: string;
}

export interface AvailabilityList {
  data: AvailabilityDay[];
  /** Ventana en la que hoy se puede escribir; la calcula el servidor. */
  meta: { writableFrom: string; writableTo: string };
}

export interface Paged<T> {
  data: T[];
  meta: { page: number; pageSize: number; total: number; totalPages: number };
}

export interface Venue {
  id: string;
  name: string;
  city: string;
  timezone: string;
}

export type MatchStatus =
  | 'SCHEDULED'
  | 'ASSIGNED'
  | 'CONFIRMED'
  | 'IN_PROGRESS'
  | 'SUSPENDED'
  | 'FINISHED'
  | 'REPORT_SUBMITTED';

export interface Match {
  id: string;
  homeTeam: { id: string; name: string };
  awayTeam: { id: string; name: string };
  venue: Venue;
  category: Category;
  kickoffAt: string;
  status: MatchStatus;
  homeScore: number | null;
  awayScore: number | null;
  suspensionReason: string | null;
  /** Qué puede hacer este usuario ahora con el partido; lo calcula el servidor. */
  allowedActions: string[];
}

export type AssignmentRole = 'CENTER' | 'ASSISTANT_1' | 'ASSISTANT_2' | 'FOURTH';

export type AssignmentStatus =
  'PENDING' | 'ACCEPTED' | 'REJECTION_REQUESTED' | 'REJECTED' | 'CANCELLED';

export type RejectionReason = 'ILLNESS' | 'INJURY' | 'PERSONAL' | 'WORK' | 'TRAVEL' | 'OTHER';

export interface RefereeSummary {
  id: string;
  fullName: string;
  category: Category;
  licenseExpiresOn: string;
}

export interface Assignment {
  id: string;
  role: AssignmentRole;
  status: AssignmentStatus;
  referee: RefereeSummary;
  match: {
    id: string;
    kickoffAt: string;
    status: MatchStatus;
    venue: Venue;
    homeTeam: { id: string; name: string };
    awayTeam: { id: string; name: string };
    category: Category;
  };
  rejectionReasonCode: RejectionReason | null;
  rejectionComment: string | null;
  decisionComment: string | null;
  respondedAt: string | null;
  /** Qué botones puede mostrar quien consulta; lo calcula el servidor. */
  allowedActions: string[];
}

export interface EligibleReferee {
  referee: RefereeSummary;
  eligible: boolean;
  violations: { code: string; message: string }[];
}
