export type ActivityCategory =
  | '助老助残'
  | '环境美化'
  | '文化宣讲'
  | '秩序引导'
  | '便民义诊'
  | '应急互助';

export type ActivityStatus = 'recruiting' | 'ongoing' | 'ended';

export type RegistrationChannel = 'online' | 'walk_in';
export type RegistrationStatus = 'registered' | 'cancelled';

export type AttendanceStatus =
  | 'checked_in'
  | 'completed'
  | 'missing_checkout'
  | 'overtime_anomaly'
  | 'backfilled';

export type CheckInMethod = 'qr_self' | 'code_self' | 'admin_proxy' | 'backfill';

export interface Volunteer {
  id: string;
  code: string; // e.g. V-001
  name: string;
  phone: string; // normalized 11-digit phone number
  communityGroup: string;
  createdAt: string; // ISO string
}

export interface Activity {
  id: string;
  title: string;
  category: ActivityCategory;
  location: string;
  description: string;
  startTime: string; // ISO string
  endTime: string; // ISO string
  capacity: number;
  checkInCode: string; // 6-digit string
  codeUpdatedAt: string; // ISO string
  createdAt: string; // ISO string
}

export interface Registration {
  id: string;
  activityId: string;
  volunteerId: string;
  channel: RegistrationChannel;
  status: RegistrationStatus;
  registeredAt: string; // ISO string
}

export interface AuditEntry {
  operator: string;
  reason: string;
  note?: string;
  originalCheckOutAt: string | null;
  adjustedCheckOutAt: string;
  adjustedAt: string; // ISO string
}

export interface AttendanceRecord {
  id: string;
  activityId: string;
  volunteerId: string;
  checkInAt: string; // ISO string
  checkOutAt: string | null;
  effectiveMinutes: number; // strictly floor((checkOut - checkIn) / 60000) when valid
  status: AttendanceStatus;
  method: CheckInMethod;
  audit?: AuditEntry;
}

export interface AppState {
  schemaVersion: number;
  volunteers: Volunteer[];
  activities: Activity[];
  registrations: Registration[];
  attendance: AttendanceRecord[];
  lastRememberedVolunteerId: string | null;
}

export interface VolunteerWorkloadSummary {
  volunteer: Volunteer;
  activityCount: number;
  validSessionCount: number;
  activeSessionCount: number;
  anomalyCount: number;
  totalMinutes: number;
  totalHours: number; // rounded to 2 decimals
  lastServiceAt: string | null;
}

export interface DomainResult<T> {
  ok: boolean;
  data?: T;
  error?: string;
  warning?: string;
}
