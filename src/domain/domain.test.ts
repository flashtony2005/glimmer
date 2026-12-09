import test from 'node:test';
import assert from 'node:assert/strict';
import {
  isValidPhone,
  maskPhone,
  matchVolunteersByQuery,
  normalizePhone,
  generateNextVolunteerCode,
} from './identity';
import {
  buildWorkloadSummaryCsv,
  calculateDurationMinutes,
  computeVolunteerWorkloads,
  evaluateRecordStatus,
  formatDurationZh,
  minutesToHoursDecimal,
} from './workload';
import {
  buildCheckInQrUrl,
  buildKioskQrUrl,
  buildRegisterQrUrl,
  createActivity,
  parseKioskQrParams,
  performCheckInOrOut,
  refreshActivityCode,
  registerVolunteerForActivity,
  resolveAnomalyBackfill,
} from './stateMachine';
import { createSeedState } from './seed';

test('phone normalization, validation, and PII masking', () => {
  assert.equal(normalizePhone('+86 138-1024-8812'), '13810248812');
  assert.equal(isValidPhone('13810248812'), true);
  assert.equal(isValidPhone('12345'), false);
  assert.equal(maskPhone('13810248812'), '138****8812');
});

test('three-layer volunteer lookup matches last-4 phone digits, code, and name', () => {
  const state = createSeedState(Date.parse('2026-12-08T10:00:00.000Z'));
  const byLast4 = matchVolunteersByQuery(state.volunteers, '8812');
  assert.equal(byLast4.length, 1);
  assert.equal(byLast4[0].name, '林秀兰');

  const byCode = matchVolunteersByQuery(state.volunteers, 'v-002');
  assert.equal(byCode.length, 1);
  assert.equal(byCode[0].name, '陈志远');

  const byName = matchVolunteersByQuery(state.volunteers, '美玲');
  assert.equal(byName.length, 1);
  assert.equal(byName[0].code, 'V-003');

  assert.equal(generateNextVolunteerCode(state.volunteers), 'V-007');
});

test('activity creation validates time ordering and capacity', () => {
  const base = createSeedState(Date.parse('2026-12-08T10:00:00.000Z'));
  const badTime = createActivity(base, {
    title: '测试活动',
    category: '秩序引导',
    location: '广场',
    description: '',
    startTime: '2026-12-09T12:00:00.000Z',
    endTime: '2026-12-09T10:00:00.000Z',
    capacity: 10,
  });
  assert.equal(badTime.ok, false);

  const okRes = createActivity(base, {
    title: '社区读书角整理',
    category: '文化宣讲',
    location: '社区图书室',
    description: '整理绘本与报刊',
    startTime: '2026-12-09T09:00:00.000Z',
    endTime: '2026-12-09T11:30:00.000Z',
    capacity: 8,
  });
  assert.equal(okRes.ok, true);
  assert.equal(okRes.data?.activity.checkInCode.length, 6);
});

test('registration reuses existing volunteer by phone and blocks duplicate registration', () => {
  const now = '2026-12-08T10:00:00.000Z';
  const base = createSeedState(Date.parse(now));

  // New volunteer registers
  const res1 = registerVolunteerForActivity(
    base,
    { activityId: 'act-ongoing-1', name: '周晓明', phone: '13912345678', communityGroup: '东区居民' },
    now,
  );
  assert.equal(res1.ok, true);
  assert.equal(res1.data?.isReturning, false);
  assert.equal(res1.data?.volunteer.code, 'V-007');

  // Same phone cannot register twice for same activity
  const dup = registerVolunteerForActivity(
    res1.data!.state,
    { activityId: 'act-ongoing-1', name: '周晓明', phone: '13912345678' },
    now,
  );
  assert.equal(dup.ok, false);

  // Returning volunteer registers for another activity with mismatched name triggers warning but reuses profile
  const ret = registerVolunteerForActivity(
    res1.data!.state,
    { activityId: 'act-recruiting-1', name: '周小明', phone: '13912345678' },
    now,
  );
  assert.equal(ret.ok, true);
  assert.equal(ret.data?.isReturning, true);
  assert.equal(ret.data?.volunteer.id, res1.data!.volunteer.id);
  assert.ok(ret.warning);
});

test('check-in code refresh invalidates old code and strict time-difference checkout accumulates accurately', () => {
  const baseMs = Date.parse('2026-12-08T10:00:00.000Z');
  let state = createSeedState(baseMs);

  // Refresh code for act-ongoing-1
  const oldCode = state.activities.find((a) => a.id === 'act-ongoing-1')!.checkInCode;
  const refreshed = refreshActivityCode(state, 'act-ongoing-1', '2026-12-08T10:01:00.000Z', () => 0.5);
  assert.equal(refreshed.ok, true);
  state = refreshed.data!.state;
  const newCode = refreshed.data!.newCode;
  assert.notEqual(newCode, oldCode);

  // Attempting check-in with old code fails
  const failOld = performCheckInOrOut(
    state,
    { activityId: 'act-ongoing-1', volunteerId: 'vol-3', checkInCode: oldCode, method: 'code_self' },
    '2026-12-08T10:02:00.000Z',
  );
  assert.equal(failOld.ok, false);

  // Check in with new code succeeds
  const checkIn = performCheckInOrOut(
    state,
    { activityId: 'act-ongoing-1', volunteerId: 'vol-3', checkInCode: newCode, method: 'code_self' },
    '2026-12-08T10:05:00.000Z',
  );
  assert.equal(checkIn.ok, true);
  assert.equal(checkIn.data?.action, 'check_in');
  state = checkIn.data!.state;

  // Check out 2 hours 15 minutes later (135 minutes)
  const checkOut = performCheckInOrOut(
    state,
    { activityId: 'act-ongoing-1', volunteerId: 'vol-3', checkInCode: newCode, method: 'code_self' },
    '2026-12-08T12:20:00.000Z',
  );
  assert.equal(checkOut.ok, true);
  assert.equal(checkOut.data?.action, 'check_out');
  assert.equal(checkOut.data?.record.effectiveMinutes, 135);
  assert.equal(checkOut.data?.record.status, 'completed');
  state = checkOut.data!.state;

  // Verify strict cumulative workload for vol-3: 198 (seed) + 135 = 333 mins = 5.55 hours
  const workloads = computeVolunteerWorkloads(state.volunteers, state.activities, state.attendance, {
    nowMs: Date.parse('2026-12-08T12:25:00.000Z'),
  });
  const vol3Summary = workloads.find((w) => w.volunteer.id === 'vol-3')!;
  assert.equal(vol3Summary.totalMinutes, 333);
  assert.equal(vol3Summary.totalHours, 5.55);
  assert.equal(formatDurationZh(333), '5 小时 33 分');
});

test('missing checkout and >12h overtime anomalies are excluded until audited backfill', () => {
  const nowMs = Date.parse('2026-12-08T10:00:00.000Z');
  const state = createSeedState(nowMs);
  const endedAct = state.activities.find((a) => a.id === 'act-ended-1')!;
  const missingRec = state.attendance.find((r) => r.id === 'att-4')!;

  // att-4 is automatically evaluated as missing_checkout
  assert.equal(evaluateRecordStatus(missingRec, endedAct, nowMs), 'missing_checkout');

  // vol-4 has 0 official minutes before backfill and 1 anomaly
  const before = computeVolunteerWorkloads(state.volunteers, state.activities, state.attendance, { nowMs });
  const vol4Before = before.find((w) => w.volunteer.id === 'vol-4')!;
  assert.equal(vol4Before.totalMinutes, 0);
  assert.equal(vol4Before.anomalyCount, 1);

  // Backfill requires operator and reason, and checkout > checkIn
  const invalidBackfill = resolveAnomalyBackfill(state, {
    recordId: 'att-4',
    adjustedCheckOutAt: new Date(Date.parse(missingRec.checkInAt) + 150 * 60000).toISOString(),
    operator: '',
    reason: '现场忘签退',
  });
  assert.equal(invalidBackfill.ok, false);

  const validBackfill = resolveAnomalyBackfill(
    state,
    {
      recordId: 'att-4',
      adjustedCheckOutAt: new Date(Date.parse(missingRec.checkInAt) + 150 * 60000).toISOString(),
      operator: '网格员·周敏',
      reason: '现场忘签退',
      note: '已电话核实离场时间',
    },
    new Date(nowMs).toISOString(),
  );
  assert.equal(validBackfill.ok, true);
  assert.equal(validBackfill.data?.record.effectiveMinutes, 150);
  assert.equal(validBackfill.data?.record.status, 'backfilled');
  assert.equal(validBackfill.data?.record.audit?.operator, '网格员·周敏');

  const after = computeVolunteerWorkloads(
    validBackfill.data!.state.volunteers,
    validBackfill.data!.state.activities,
    validBackfill.data!.state.attendance,
    { nowMs },
  );
  const vol4After = after.find((w) => w.volunteer.id === 'vol-4')!;
  assert.equal(vol4After.totalMinutes, 150);
  assert.equal(vol4After.totalHours, 2.5);
  assert.equal(vol4After.anomalyCount, 0);
});

test('duration math, QR URL roundtrip, and UTF-8 BOM CSV export', () => {
  assert.equal(calculateDurationMinutes('2026-12-08T08:00:00Z', '2026-12-08T09:45:30Z'), 105);
  assert.equal(calculateDurationMinutes('2026-12-08T10:00:00Z', '2026-12-08T09:00:00Z'), null);
  assert.equal(minutesToHoursDecimal(105), 1.75);

  const qrUrl = buildKioskQrUrl('https://community.local', 'act-ongoing-1', '482916');
  const parsed = parseKioskQrParams(new URL(qrUrl).search);
  assert.equal(parsed.view, 'kiosk');
  assert.equal(parsed.activityId, 'act-ongoing-1');
  assert.equal(parsed.code, '482916');

  const state = createSeedState(Date.parse('2026-12-08T10:00:00.000Z'));
  const regQrUrl = buildRegisterQrUrl('https://community.local', state.activities[1]);
  const parsedReg = parseKioskQrParams(new URL(regQrUrl).search);
  assert.equal(parsedReg.view, 'register');
  assert.equal(parsedReg.activityId, state.activities[1].id);
  assert.equal(parsedReg.hydratedActivity?.title, state.activities[1].title);

  const checkInQrUrl = buildCheckInQrUrl('https://community.local', state.activities[0]);
  const parsedCheckIn = parseKioskQrParams(new URL(checkInQrUrl).search);
  assert.equal(parsedCheckIn.view, 'checkin');
  assert.equal(parsedCheckIn.activityId, state.activities[0].id);
  assert.equal(parsedCheckIn.code, state.activities[0].checkInCode);
  assert.equal(parsedCheckIn.hydratedActivity?.title, state.activities[0].title);
  assert.equal(parsedCheckIn.hydratedActivity?.checkInCode, state.activities[0].checkInCode);

  const summaries = computeVolunteerWorkloads(state.volunteers, state.activities, state.attendance);
  const csv = buildWorkloadSummaryCsv(summaries);
  assert.ok(csv.startsWith('\uFEFF志愿者编号,姓名'));
  assert.ok(csv.includes('138****8812'));
});
