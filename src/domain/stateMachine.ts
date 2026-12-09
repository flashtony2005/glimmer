import type {
  Activity,
  ActivityCategory,
  AppState,
  AttendanceRecord,
  CheckInMethod,
  DomainResult,
  Registration,
  RegistrationChannel,
  Volunteer,
} from './types';
import {
  findVolunteerByPhone,
  generateNextVolunteerCode,
  generateSixDigitCode,
  isValidPhone,
  normalizePhone,
} from './identity';
import {
  calculateDurationMinutes,
  evaluateRecordStatus,
  OVERTIME_ANOMALY_MINUTES,
} from './workload';

export interface CreateActivityInput {
  title: string;
  category: ActivityCategory;
  location: string;
  description: string;
  startTime: string;
  endTime: string;
  capacity: number;
}

export function createActivity(
  state: AppState,
  input: CreateActivityInput,
  nowIso: string = new Date().toISOString(),
  idFactory: () => string = () => `act-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
): DomainResult<{ state: AppState; activity: Activity }> {
  const title = input.title.trim();
  const location = input.location.trim();
  if (!title) return { ok: false, error: '请填写活动名称' };
  if (!location) return { ok: false, error: '请填写服务地点' };

  const startMs = Date.parse(input.startTime);
  const endMs = Date.parse(input.endTime);
  if (Number.isNaN(startMs) || Number.isNaN(endMs)) {
    return { ok: false, error: '请选择有效的开始与结束时间' };
  }
  if (endMs <= startMs) {
    return { ok: false, error: '活动结束时间必须晚于开始时间' };
  }
  if (!Number.isInteger(input.capacity) || input.capacity < 1 || input.capacity > 500) {
    return { ok: false, error: '招募人数上限需为 1–500 之间的整数' };
  }

  const activity: Activity = {
    id: idFactory(),
    title,
    category: input.category,
    location,
    description: input.description.trim() || '社区常态化志愿服务活动，请准时到场签到并在结束时签退。',
    startTime: new Date(startMs).toISOString(),
    endTime: new Date(endMs).toISOString(),
    capacity: input.capacity,
    checkInCode: generateSixDigitCode(),
    codeUpdatedAt: nowIso,
    createdAt: nowIso,
  };

  return {
    ok: true,
    data: {
      activity,
      state: {
        ...state,
        activities: [activity, ...state.activities],
      },
    },
  };
}

export function refreshActivityCode(
  state: AppState,
  activityId: string,
  nowIso: string = new Date().toISOString(),
  randomFn: () => number = Math.random,
): DomainResult<{ state: AppState; newCode: string }> {
  const target = state.activities.find((a) => a.id === activityId);
  if (!target) return { ok: false, error: '未找到指定活动' };

  let newCode = generateSixDigitCode(randomFn);
  if (newCode === target.checkInCode) {
    newCode = String((Number(newCode) + 137) % 900000 + 100000);
  }

  return {
    ok: true,
    data: {
      newCode,
      state: {
        ...state,
        activities: state.activities.map((a) =>
          a.id === activityId ? { ...a, checkInCode: newCode, codeUpdatedAt: nowIso } : a,
        ),
      },
    },
  };
}

export interface RegisterVolunteerInput {
  activityId: string;
  name: string;
  phone: string;
  communityGroup?: string;
  channel?: RegistrationChannel;
}

export function registerVolunteerForActivity(
  state: AppState,
  input: RegisterVolunteerInput,
  nowIso: string = new Date().toISOString(),
  idFactory: (prefix: string) => string = (prefix) =>
    `${prefix}-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
): DomainResult<{
  state: AppState;
  volunteer: Volunteer;
  registration: Registration;
  isReturning: boolean;
}> {
  const activity = state.activities.find((a) => a.id === input.activityId);
  if (!activity) return { ok: false, error: '未找到对应志愿活动' };

  const name = input.name.trim();
  if (!name) return { ok: false, error: '请填写志愿者姓名' };
  if (!isValidPhone(input.phone)) {
    return { ok: false, error: '请填写有效的 11 位中国大陆手机号' };
  }
  const normalizedPhone = normalizePhone(input.phone);

  const activeRegistrations = state.registrations.filter(
    (r) => r.activityId === activity.id && r.status === 'registered',
  );

  let volunteer = findVolunteerByPhone(state.volunteers, normalizedPhone);
  let volunteers = state.volunteers;
  let isReturning = Boolean(volunteer);
  let warning: string | undefined;

  if (volunteer) {
    if (volunteer.name !== name) {
      warning = `该手机号已归属档案「${volunteer.name}（${volunteer.code}）」，已按原档案关联，避免重复建档`;
    }
    const existingReg = activeRegistrations.find((r) => r.volunteerId === volunteer!.id);
    if (existingReg) {
      return { ok: false, error: `${volunteer.name} 已报名本场活动，无需重复提交` };
    }
  } else {
    volunteer = {
      id: idFactory('vol'),
      code: generateNextVolunteerCode(state.volunteers),
      name,
      phone: normalizedPhone,
      communityGroup: input.communityGroup?.trim() || '社区热心居民',
      createdAt: nowIso,
    };
    volunteers = [...state.volunteers, volunteer];
    isReturning = false;
  }

  if (activeRegistrations.length >= activity.capacity && input.channel !== 'walk_in') {
    return { ok: false, error: '本场活动报名名额已满' };
  }

  const registration: Registration = {
    id: idFactory('reg'),
    activityId: activity.id,
    volunteerId: volunteer.id,
    channel: input.channel ?? 'online',
    status: 'registered',
    registeredAt: nowIso,
  };

  return {
    ok: true,
    warning,
    data: {
      volunteer,
      registration,
      isReturning,
      state: {
        ...state,
        volunteers,
        registrations: [registration, ...state.registrations],
        lastRememberedVolunteerId: volunteer.id,
      },
    },
  };
}

export function cancelRegistration(
  state: AppState,
  registrationId: string,
): DomainResult<AppState> {
  const reg = state.registrations.find((r) => r.id === registrationId);
  if (!reg) return { ok: false, error: '未找到报名记录' };
  const hasAttendance = state.attendance.some(
    (a) => a.activityId === reg.activityId && a.volunteerId === reg.volunteerId,
  );
  if (hasAttendance) {
    return { ok: false, error: '该志愿者已有本场签到记录，无法取消报名' };
  }
  return {
    ok: true,
    data: {
      ...state,
      registrations: state.registrations.map((r) =>
        r.id === registrationId ? { ...r, status: 'cancelled' } : r,
      ),
    },
  };
}

export interface CheckInOutInput {
  activityId: string;
  volunteerId: string;
  checkInCode?: string;
  method: CheckInMethod;
  skipCodeCheck?: boolean; // true only for admin_proxy
}

export interface CheckInOutOutcome {
  state: AppState;
  action: 'check_in' | 'check_out';
  record: AttendanceRecord;
  volunteer: Volunteer;
  activity: Activity;
  isOvertimeAnomaly: boolean;
}

/**
 * Unified state machine for Check-In & Check-Out.
 * - If the volunteer has an open (checked_in) record for this activity -> perform Check-Out and compute strict minutes.
 * - Otherwise -> perform Check-In (auto-creating a walk-in registration if needed).
 */
export function performCheckInOrOut(
  state: AppState,
  input: CheckInOutInput,
  nowIso: string = new Date().toISOString(),
  idFactory: (prefix: string) => string = (prefix) =>
    `${prefix}-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
): DomainResult<CheckInOutOutcome> {
  const activity = state.activities.find((a) => a.id === input.activityId);
  if (!activity) return { ok: false, error: '未找到该志愿活动' };

  const volunteer = state.volunteers.find((v) => v.id === input.volunteerId);
  if (!volunteer) return { ok: false, error: '未找到该志愿者档案' };

  if (!input.skipCodeCheck) {
    const code = (input.checkInCode ?? '').trim();
    if (!code) return { ok: false, error: '请输入活动 6 位签到码' };
    if (code !== activity.checkInCode) {
      return { ok: false, error: '活动签到码不正确或已刷新失效，请核对现场最新签到码' };
    }
  }

  const nowMs = Date.parse(nowIso);

  // Look for an active (unclosed) attendance record for this volunteer in this activity
  const openRecord = state.attendance.find(
    (r) =>
      r.activityId === activity.id &&
      r.volunteerId === volunteer.id &&
      r.checkOutAt === null &&
      r.status === 'checked_in',
  );

  if (openRecord) {
    const minutes = calculateDurationMinutes(openRecord.checkInAt, nowIso);
    if (minutes === null) {
      return { ok: false, error: '签退时间早于签到时间，无法结算' };
    }

    const isOvertimeAnomaly = minutes > OVERTIME_ANOMALY_MINUTES;
    const updatedRecord: AttendanceRecord = {
      ...openRecord,
      checkOutAt: nowIso,
      effectiveMinutes: isOvertimeAnomaly ? 0 : minutes,
      status: isOvertimeAnomaly ? 'overtime_anomaly' : 'completed',
    };

    return {
      ok: true,
      warning: isOvertimeAnomaly
        ? `本次打卡跨度达 ${Math.floor(minutes / 60)} 小时 ${minutes % 60} 分（超过 12 小时上限），已自动转入异常审核队列，暂不计入正式工时`
        : minutes < 1
          ? '本次打卡间隔不足 1 分钟，记录已签退，计为 0 分钟'
          : undefined,
      data: {
        action: 'check_out',
        record: updatedRecord,
        volunteer,
        activity,
        isOvertimeAnomaly,
        state: {
          ...state,
          attendance: state.attendance.map((r) => (r.id === openRecord.id ? updatedRecord : r)),
          lastRememberedVolunteerId:
            input.method === 'admin_proxy' ? state.lastRememberedVolunteerId : volunteer.id,
        },
      },
    };
  }

  // Check if there is an unresolved missing_checkout anomaly for this volunteer in this activity
  const hasMissingCheckout = state.attendance.some(
    (r) =>
      r.activityId === activity.id &&
      r.volunteerId === volunteer.id &&
      evaluateRecordStatus(r, activity, nowMs) === 'missing_checkout',
  );
  if (hasMissingCheckout) {
    return {
      ok: false,
      error: '您在本场活动有一条超时未签退的异常记录，请联系管理员先完成补录审核',
    };
  }

  // Ensure registration exists (auto walk-in registration if not registered yet)
  let registrations = state.registrations;
  const hasReg = state.registrations.some(
    (r) =>
      r.activityId === activity.id &&
      r.volunteerId === volunteer.id &&
      r.status === 'registered',
  );
  if (!hasReg) {
    registrations = [
      {
        id: idFactory('reg'),
        activityId: activity.id,
        volunteerId: volunteer.id,
        channel: 'walk_in',
        status: 'registered',
        registeredAt: nowIso,
      },
      ...state.registrations,
    ];
  }

  const newRecord: AttendanceRecord = {
    id: idFactory('att'),
    activityId: activity.id,
    volunteerId: volunteer.id,
    checkInAt: nowIso,
    checkOutAt: null,
    effectiveMinutes: 0,
    status: 'checked_in',
    method: input.method,
  };

  return {
    ok: true,
    data: {
      action: 'check_in',
      record: newRecord,
      volunteer,
      activity,
      isOvertimeAnomaly: false,
      state: {
        ...state,
        registrations,
        attendance: [newRecord, ...state.attendance],
        lastRememberedVolunteerId:
          input.method === 'admin_proxy' ? state.lastRememberedVolunteerId : volunteer.id,
      },
    },
  };
}

export interface BackfillInput {
  recordId: string;
  adjustedCheckOutAt: string;
  operator: string;
  reason: string;
  note?: string;
}

/**
 * Resolve missing-checkout or overtime anomaly with mandatory audit trail.
 */
export function resolveAnomalyBackfill(
  state: AppState,
  input: BackfillInput,
  nowIso: string = new Date().toISOString(),
): DomainResult<{ state: AppState; record: AttendanceRecord }> {
  const target = state.attendance.find((r) => r.id === input.recordId);
  if (!target) return { ok: false, error: '未找到待补录的打卡记录' };

  const operator = input.operator.trim();
  const reason = input.reason.trim();
  if (!operator) return { ok: false, error: '请填写审核人/管理员姓名' };
  if (!reason) return { ok: false, error: '请选择或填写补录原因' };

  const minutes = calculateDurationMinutes(target.checkInAt, input.adjustedCheckOutAt);
  if (minutes === null) {
    return { ok: false, error: '补录签退时间必须晚于原始签到时间' };
  }
  if (minutes === 0) {
    return { ok: false, error: '补录有效时长不能为 0 分钟，请核对签退时间' };
  }
  if (minutes > OVERTIME_ANOMALY_MINUTES) {
    return {
      ok: false,
      error: '单次补录时长不能超过 12 小时，如确为跨天服务请分段补录',
    };
  }

  const updated: AttendanceRecord = {
    ...target,
    checkOutAt: new Date(Date.parse(input.adjustedCheckOutAt)).toISOString(),
    effectiveMinutes: minutes,
    status: 'backfilled',
    audit: {
      operator,
      reason,
      note: input.note?.trim() || undefined,
      originalCheckOutAt: target.checkOutAt,
      adjustedCheckOutAt: new Date(Date.parse(input.adjustedCheckOutAt)).toISOString(),
      adjustedAt: nowIso,
    },
  };

  return {
    ok: true,
    data: {
      record: updated,
      state: {
        ...state,
        attendance: state.attendance.map((r) => (r.id === target.id ? updated : r)),
      },
    },
  };
}

/**
 * Build scannable URL payload for offline check-in QR code rendering.
 */
export function buildKioskQrUrl(
  baseOrigin: string,
  activityId: string,
  checkInCode: string,
): string {
  const cleanOrigin = baseOrigin.replace(/\/+$/, '');
  const params = new URLSearchParams({
    view: 'kiosk',
    activity: activityId,
    code: checkInCode,
  });
  return `${cleanOrigin}/?${params.toString()}`;
}

/**
 * Build scannable URL payload for offline mobile check-in / check-out QR code rendering
 * (works both for organizer on-site screen scanning and WeChat group sharing).
 * Includes compact activity metadata and active 6-digit code so any phone renders cleanly.
 */
export function buildCheckInQrUrl(
  baseOrigin: string,
  activity: Pick<
    Activity,
    'id' | 'title' | 'category' | 'location' | 'startTime' | 'endTime' | 'capacity' | 'checkInCode'
  >,
): string {
  const cleanOrigin = baseOrigin.replace(/\/+$/, '');
  const params = new URLSearchParams({
    view: 'checkin',
    activity: activity.id,
    code: activity.checkInCode,
    t: activity.title.slice(0, 48),
    cat: activity.category,
    loc: activity.location.slice(0, 48),
    s: String(Date.parse(activity.startTime)),
    e: String(Date.parse(activity.endTime)),
    cap: String(activity.capacity),
  });
  return `${cleanOrigin}/?${params.toString()}`;
}

/**
 * Build scannable URL payload for offline volunteer registration QR code rendering.
 * Includes compact activity metadata so scanning from a brand-new WeChat phone always renders full activity info.
 */
export function buildRegisterQrUrl(
  baseOrigin: string,
  activity: Pick<Activity, 'id' | 'title' | 'category' | 'location' | 'startTime' | 'endTime' | 'capacity'>,
): string {
  const cleanOrigin = baseOrigin.replace(/\/+$/, '');
  const params = new URLSearchParams({
    view: 'register',
    activity: activity.id,
    t: activity.title.slice(0, 48),
    cat: activity.category,
    loc: activity.location.slice(0, 48),
    s: String(Date.parse(activity.startTime)),
    e: String(Date.parse(activity.endTime)),
    cap: String(activity.capacity),
  });
  return `${cleanOrigin}/?${params.toString()}`;
}

export function parseKioskQrParams(search: string): {
  view?: string;
  activityId?: string;
  code?: string;
  hydratedActivity?: Activity;
} {
  const params = new URLSearchParams(search);
  const view = params.get('view') ?? undefined;
  const activityId = params.get('activity') ?? undefined;
  const code = params.get('code') ?? undefined;

  let hydratedActivity: Activity | undefined;
  const title = params.get('t');
  const startRaw = params.get('s');
  const endRaw = params.get('e');
  if ((view === 'register' || view === 'checkin') && activityId && title && startRaw && endRaw) {
    const startMs = Number(startRaw);
    const endMs = Number(endRaw);
    if (!Number.isNaN(startMs) && !Number.isNaN(endMs)) {
      const cat = (params.get('cat') as ActivityCategory | null) ?? '助老助残';
      const nowIso = new Date().toISOString();
      hydratedActivity = {
        id: activityId,
        title,
        category: cat,
        location: params.get('loc') ?? '社区志愿服务点',
        description:
          view === 'checkin'
            ? '通过微信或现场扫码签到签退，系统按时间差严格累计有效志愿工时。'
            : '通过微信扫码报名参与社区志愿服务，请按时到场签到与签退。',
        startTime: new Date(startMs).toISOString(),
        endTime: new Date(endMs).toISOString(),
        capacity: Math.max(1, Number(params.get('cap')) || 20),
        checkInCode: code && /^\d{6}$/.test(code) ? code : '000000',
        codeUpdatedAt: nowIso,
        createdAt: nowIso,
      };
    }
  }

  return { view, activityId, code, hydratedActivity };
}
