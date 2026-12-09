import type {
  Activity,
  ActivityStatus,
  AttendanceRecord,
  AttendanceStatus,
  Volunteer,
  VolunteerWorkloadSummary,
} from './types';
import { maskPhone } from './identity';

export const OVERTIME_ANOMALY_MINUTES = 12 * 60; // 12 hours
export const MISSING_CHECKOUT_GRACE_MS = 2 * 60 * 60 * 1000; // 2 hours after planned end

/**
 * Calculate strict minute difference between check-in and check-out timestamps.
 * Returns null if check-out is before check-in or timestamps are invalid.
 */
export function calculateDurationMinutes(
  checkInIso: string,
  checkOutIso: string,
): number | null {
  const start = Date.parse(checkInIso);
  const end = Date.parse(checkOutIso);
  if (Number.isNaN(start) || Number.isNaN(end)) return null;
  if (end < start) return null;
  return Math.floor((end - start) / 60000);
}

/**
 * Derive activity operational status based on current time.
 */
export function getActivityStatus(
  activity: Activity,
  nowMs: number = Date.now(),
): ActivityStatus {
  const start = Date.parse(activity.startTime);
  const end = Date.parse(activity.endTime);
  if (nowMs < start) return 'recruiting';
  if (nowMs <= end) return 'ongoing';
  return 'ended';
}

/**
 * Evaluate the live effective status of an attendance record.
 * Automatically flags checked_in records as missing_checkout if past activity end + 2h grace period.
 */
export function evaluateRecordStatus(
  record: AttendanceRecord,
  activity: Activity | undefined,
  nowMs: number = Date.now(),
): AttendanceStatus {
  if (record.status !== 'checked_in') {
    return record.status;
  }
  if (!activity) return 'checked_in';
  const endMs = Date.parse(activity.endTime);
  if (!Number.isNaN(endMs) && nowMs > endMs + MISSING_CHECKOUT_GRACE_MS) {
    return 'missing_checkout';
  }
  const checkInMs = Date.parse(record.checkInAt);
  if (!Number.isNaN(checkInMs) && nowMs - checkInMs > OVERTIME_ANOMALY_MINUTES * 60000) {
    return 'missing_checkout';
  }
  return 'checked_in';
}

/**
 * Determine whether an attendance record counts toward official verified workload.
 */
export function isOfficialWorkloadRecord(
  record: AttendanceRecord,
  activity: Activity | undefined,
  nowMs: number = Date.now(),
): boolean {
  const status = evaluateRecordStatus(record, activity, nowMs);
  return (status === 'completed' || status === 'backfilled') && record.effectiveMinutes > 0;
}

/**
 * Format minutes as strict decimal hours (2 decimal places), e.g., 150 -> "2.50".
 */
export function minutesToHoursDecimal(minutes: number): number {
  return Math.round((minutes / 60) * 100) / 100;
}

export function formatHoursLabel(minutes: number): string {
  return `${minutesToHoursDecimal(minutes).toFixed(2)} 小时`;
}

export function formatDurationZh(minutes: number): string {
  if (minutes <= 0) return '0 分钟';
  const hrs = Math.floor(minutes / 60);
  const mins = minutes % 60;
  if (hrs === 0) return `${mins} 分钟`;
  if (mins === 0) return `${hrs} 小时`;
  return `${hrs} 小时 ${mins} 分`;
}

export function formatDateTimeShort(iso: string | null): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function formatTimeOnly(iso: string | null): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export interface WorkloadFilterOptions {
  activityId?: string;
  startDate?: string; // YYYY-MM-DD
  endDate?: string; // YYYY-MM-DD
  query?: string;
  nowMs?: number;
}

/**
 * Aggregate strict volunteer workload across filtered attendance records.
 */
export function computeVolunteerWorkloads(
  volunteers: Volunteer[],
  activities: Activity[],
  attendance: AttendanceRecord[],
  filters: WorkloadFilterOptions = {},
): VolunteerWorkloadSummary[] {
  const nowMs = filters.nowMs ?? Date.now();
  const activityMap = new Map(activities.map((a) => [a.id, a]));
  const startBoundary = filters.startDate ? Date.parse(`${filters.startDate}T00:00:00`) : null;
  const endBoundary = filters.endDate ? Date.parse(`${filters.endDate}T23:59:59.999`) : null;

  const filteredRecords = attendance.filter((rec) => {
    if (filters.activityId && filters.activityId !== 'all' && rec.activityId !== filters.activityId) {
      return false;
    }
    const checkInMs = Date.parse(rec.checkInAt);
    if (startBoundary !== null && !Number.isNaN(startBoundary) && checkInMs < startBoundary) {
      return false;
    }
    if (endBoundary !== null && !Number.isNaN(endBoundary) && checkInMs > endBoundary) {
      return false;
    }
    return true;
  });

  const q = filters.query?.trim().toLowerCase() ?? '';

  const summaries: VolunteerWorkloadSummary[] = volunteers
    .filter((v) => {
      if (!q) return true;
      return (
        v.name.toLowerCase().includes(q) ||
        v.code.toLowerCase().includes(q) ||
        v.phone.includes(q) ||
        v.communityGroup.toLowerCase().includes(q)
      );
    })
    .map((volunteer) => {
      const records = filteredRecords.filter((r) => r.volunteerId === volunteer.id);
      const activityIds = new Set<string>();
      let validSessionCount = 0;
      let activeSessionCount = 0;
      let anomalyCount = 0;
      let totalMinutes = 0;
      let lastServiceAt: string | null = null;

      for (const rec of records) {
        const act = activityMap.get(rec.activityId);
        const status = evaluateRecordStatus(rec, act, nowMs);

        if (!lastServiceAt || Date.parse(rec.checkInAt) > Date.parse(lastServiceAt)) {
          lastServiceAt = rec.checkInAt;
        }

        if (status === 'completed' || status === 'backfilled') {
          validSessionCount += 1;
          totalMinutes += rec.effectiveMinutes;
          activityIds.add(rec.activityId);
        } else if (status === 'checked_in') {
          activeSessionCount += 1;
          activityIds.add(rec.activityId);
        } else if (status === 'missing_checkout' || status === 'overtime_anomaly') {
          anomalyCount += 1;
        }
      }

      return {
        volunteer,
        activityCount: activityIds.size,
        validSessionCount,
        activeSessionCount,
        anomalyCount,
        totalMinutes,
        totalHours: minutesToHoursDecimal(totalMinutes),
        lastServiceAt,
      };
    });

  return summaries.sort((a, b) => {
    if (b.totalMinutes !== a.totalMinutes) return b.totalMinutes - a.totalMinutes;
    return a.volunteer.code.localeCompare(b.volunteer.code);
  });
}

function escapeCsvCell(value: string | number): string {
  const str = String(value ?? '');
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

/**
 * Generate UTF-8 BOM CSV for volunteer workload summary table (Excel-ready without mojibake).
 */
export function buildWorkloadSummaryCsv(summaries: VolunteerWorkloadSummary[]): string {
  const headers = [
    '志愿者编号',
    '姓名',
    '手机号(脱敏)',
    '所属社区/小组',
    '参与活动数',
    '有效打卡次数',
    '待处理异常数',
    '累计有效分钟',
    '累计有效工时(小时)',
    '最近服务时间',
  ];
  const rows = summaries.map((s) => [
    s.volunteer.code,
    s.volunteer.name,
    maskPhone(s.volunteer.phone),
    s.volunteer.communityGroup,
    s.activityCount,
    s.validSessionCount,
    s.anomalyCount,
    s.totalMinutes,
    s.totalHours.toFixed(2),
    formatDateTimeShort(s.lastServiceAt),
  ]);
  const lines = [headers, ...rows].map((row) => row.map(escapeCsvCell).join(','));
  return `\uFEFF${lines.join('\r\n')}`;
}

/**
 * Generate UTF-8 BOM CSV for granular attendance & audit records.
 */
export function buildAttendanceDetailCsv(
  records: AttendanceRecord[],
  volunteers: Volunteer[],
  activities: Activity[],
  nowMs: number = Date.now(),
): string {
  const volunteerMap = new Map(volunteers.map((v) => [v.id, v]));
  const activityMap = new Map(activities.map((a) => [a.id, a]));

  const statusLabel: Record<AttendanceStatus, string> = {
    checked_in: '服务中',
    completed: '已签退',
    missing_checkout: '漏签退异常',
    overtime_anomaly: '超12小时异常',
    backfilled: '已补录确认',
  };

  const headers = [
    '活动名称',
    '志愿者编号',
    '志愿者姓名',
    '手机号(脱敏)',
    '签到时间',
    '签退时间',
    '有效分钟',
    '折合小时',
    '状态',
    '补录审核说明',
  ];

  const rows = records.map((rec) => {
    const vol = volunteerMap.get(rec.volunteerId);
    const act = activityMap.get(rec.activityId);
    const effectiveStatus = evaluateRecordStatus(rec, act, nowMs);
    const auditText = rec.audit
      ? `${rec.audit.operator}：${rec.audit.reason}${rec.audit.note ? `（${rec.audit.note}）` : ''}`
      : '';
    return [
      act?.title ?? '未知活动',
      vol?.code ?? '—',
      vol?.name ?? '未知志愿者',
      vol ? maskPhone(vol.phone) : '—',
      formatDateTimeShort(rec.checkInAt),
      formatDateTimeShort(rec.checkOutAt),
      rec.effectiveMinutes,
      minutesToHoursDecimal(rec.effectiveMinutes).toFixed(2),
      statusLabel[effectiveStatus],
      auditText,
    ];
  });

  const lines = [headers, ...rows].map((row) => row.map(escapeCsvCell).join(','));
  return `\uFEFF${lines.join('\r\n')}`;
}
