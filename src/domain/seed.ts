import type { AppState } from './types';

export const CURRENT_SCHEMA_VERSION = 1;

/**
 * Create realistic, deterministic community volunteer seed data anchored to `nowMs`
 * so ongoing activities, recruiting events, and forgotten-checkout anomalies always appear naturally.
 */
export function createSeedState(nowMs: number = Date.now()): AppState {
  const hour = 60 * 60 * 1000;
  const day = 24 * hour;
  const iso = (ms: number) => new Date(ms).toISOString();

  const volunteers = [
    {
      id: 'vol-1',
      code: 'V-001',
      name: '林秀兰',
      phone: '13810248812',
      communityGroup: '翠湖苑银龄互助队',
      createdAt: iso(nowMs - 45 * day),
    },
    {
      id: 'vol-2',
      code: 'V-002',
      name: '陈志远',
      phone: '13922083415',
      communityGroup: '青年党员先锋岗',
      createdAt: iso(nowMs - 38 * day),
    },
    {
      id: 'vol-3',
      code: 'V-003',
      name: '王美玲',
      phone: '13688912047',
      communityGroup: '南门居委服务组',
      createdAt: iso(nowMs - 30 * day),
    },
    {
      id: 'vol-4',
      code: 'V-004',
      name: '张建国',
      phone: '13566190432',
      communityGroup: '翠湖苑银龄互助队',
      createdAt: iso(nowMs - 22 * day),
    },
    {
      id: 'vol-5',
      code: 'V-005',
      name: '赵思语',
      phone: '18677419520',
      communityGroup: '高校周末支教团',
      createdAt: iso(nowMs - 14 * day),
    },
    {
      id: 'vol-6',
      code: 'V-006',
      name: '刘海涛',
      phone: '15800437169',
      communityGroup: '物业网格共建队',
      createdAt: iso(nowMs - 8 * day),
    },
  ];

  const activities = [
    {
      id: 'act-ongoing-1',
      title: '冬季暖心敬老与独居长者入户探访',
      category: '助老助残' as const,
      location: '翠湖社区党群服务中心一楼大厅',
      description: '为辖区 18 户高龄独居长者送去冬季保暖物资，协助检查燃气阀门与室内用电安全，并记录日常照护需求。',
      startTime: iso(nowMs - 1.5 * hour),
      endTime: iso(nowMs + 2.5 * hour),
      capacity: 15,
      checkInCode: '482916',
      codeUpdatedAt: iso(nowMs - 1.5 * hour),
      createdAt: iso(nowMs - 5 * day),
    },
    {
      id: 'act-recruiting-1',
      title: '周末社区小花园落叶清扫与垃圾分类督导',
      category: '环境美化' as const,
      location: '南门中心绿地及垃圾分类投放点',
      description: '清理步道落叶，在早晚高峰时段引导居民正确分类投放厨余与可回收物，维护社区公共环境整洁。',
      startTime: iso(nowMs + 1 * day),
      endTime: iso(nowMs + 1 * day + 3 * hour),
      capacity: 20,
      checkInCode: '739205',
      codeUpdatedAt: iso(nowMs - 2 * day),
      createdAt: iso(nowMs - 3 * day),
    },
    {
      id: 'act-ended-1',
      title: '防电信诈骗公益宣讲与智能手机教学',
      category: '文化宣讲' as const,
      location: '社区新时代文明实践站多媒体室',
      description: '结合近期真实案例向中老年居民讲解防诈骗要点，一对一指导安装国家反诈中心应用与使用手机挂号。',
      startTime: iso(nowMs - 2 * day - 3 * hour),
      endTime: iso(nowMs - 2 * day),
      capacity: 12,
      checkInCode: '615430',
      codeUpdatedAt: iso(nowMs - 2 * day - 3 * hour),
      createdAt: iso(nowMs - 9 * day),
    },
    {
      id: 'act-ended-2',
      title: '社区便民义诊与免费血压血糖测量服务',
      category: '便民义诊' as const,
      location: '北苑文化广场凉亭处',
      description: '协助社区卫生服务中心医生引导排队秩序、登记基础健康档案，并为行动不便的长者提供轮椅陪护。',
      startTime: iso(nowMs - 7 * day - 4 * hour),
      endTime: iso(nowMs - 7 * day),
      capacity: 10,
      checkInCode: '904128',
      codeUpdatedAt: iso(nowMs - 7 * day - 4 * hour),
      createdAt: iso(nowMs - 14 * day),
    },
  ];

  const registrations = [
    // Ongoing activity
    { id: 'reg-1', activityId: 'act-ongoing-1', volunteerId: 'vol-1', channel: 'online' as const, status: 'registered' as const, registeredAt: iso(nowMs - 3 * day) },
    { id: 'reg-2', activityId: 'act-ongoing-1', volunteerId: 'vol-2', channel: 'online' as const, status: 'registered' as const, registeredAt: iso(nowMs - 2 * day) },
    { id: 'reg-3', activityId: 'act-ongoing-1', volunteerId: 'vol-3', channel: 'online' as const, status: 'registered' as const, registeredAt: iso(nowMs - 1 * day) },
    { id: 'reg-4', activityId: 'act-ongoing-1', volunteerId: 'vol-5', channel: 'online' as const, status: 'registered' as const, registeredAt: iso(nowMs - 18 * hour) },
    // Recruiting activity
    { id: 'reg-5', activityId: 'act-recruiting-1', volunteerId: 'vol-2', channel: 'online' as const, status: 'registered' as const, registeredAt: iso(nowMs - 12 * hour) },
    { id: 'reg-6', activityId: 'act-recruiting-1', volunteerId: 'vol-6', channel: 'online' as const, status: 'registered' as const, registeredAt: iso(nowMs - 6 * hour) },
    // Ended activity 1
    { id: 'reg-7', activityId: 'act-ended-1', volunteerId: 'vol-1', channel: 'online' as const, status: 'registered' as const, registeredAt: iso(nowMs - 5 * day) },
    { id: 'reg-8', activityId: 'act-ended-1', volunteerId: 'vol-4', channel: 'walk_in' as const, status: 'registered' as const, registeredAt: iso(nowMs - 2 * day - 3 * hour) },
    { id: 'reg-9', activityId: 'act-ended-1', volunteerId: 'vol-5', channel: 'online' as const, status: 'registered' as const, registeredAt: iso(nowMs - 4 * day) },
    { id: 'reg-10', activityId: 'act-ended-1', volunteerId: 'vol-6', channel: 'online' as const, status: 'registered' as const, registeredAt: iso(nowMs - 4 * day) },
    // Ended activity 2
    { id: 'reg-11', activityId: 'act-ended-2', volunteerId: 'vol-1', channel: 'online' as const, status: 'registered' as const, registeredAt: iso(nowMs - 10 * day) },
    { id: 'reg-12', activityId: 'act-ended-2', volunteerId: 'vol-2', channel: 'online' as const, status: 'registered' as const, registeredAt: iso(nowMs - 10 * day) },
    { id: 'reg-13', activityId: 'act-ended-2', volunteerId: 'vol-3', channel: 'online' as const, status: 'registered' as const, registeredAt: iso(nowMs - 9 * day) },
  ];

  const attendance = [
    // Ongoing: vol-1 and vol-2 already checked in
    {
      id: 'att-1',
      activityId: 'act-ongoing-1',
      volunteerId: 'vol-1',
      checkInAt: iso(nowMs - 78 * 60 * 1000),
      checkOutAt: null,
      effectiveMinutes: 0,
      status: 'checked_in' as const,
      method: 'code_self' as const,
    },
    {
      id: 'att-2',
      activityId: 'act-ongoing-1',
      volunteerId: 'vol-2',
      checkInAt: iso(nowMs - 64 * 60 * 1000),
      checkOutAt: null,
      effectiveMinutes: 0,
      status: 'checked_in' as const,
      method: 'qr_self' as const,
    },
    // Ended 1: vol-1 completed cleanly (172 mins)
    {
      id: 'att-3',
      activityId: 'act-ended-1',
      volunteerId: 'vol-1',
      checkInAt: iso(nowMs - 2 * day - 180 * 60 * 1000),
      checkOutAt: iso(nowMs - 2 * day - 8 * 60 * 1000),
      effectiveMinutes: 172,
      status: 'completed' as const,
      method: 'code_self' as const,
    },
    // Ended 1: vol-4 FORGOT TO CHECK OUT (triggers automatic missing_checkout anomaly!)
    {
      id: 'att-4',
      activityId: 'act-ended-1',
      volunteerId: 'vol-4',
      checkInAt: iso(nowMs - 2 * day - 175 * 60 * 1000),
      checkOutAt: null,
      effectiveMinutes: 0,
      status: 'checked_in' as const,
      method: 'admin_proxy' as const,
    },
    // Ended 1: vol-5 completed via backfill audit example (165 mins)
    {
      id: 'att-5',
      activityId: 'act-ended-1',
      volunteerId: 'vol-5',
      checkInAt: iso(nowMs - 2 * day - 178 * 60 * 1000),
      checkOutAt: iso(nowMs - 2 * day - 13 * 60 * 1000),
      effectiveMinutes: 165,
      status: 'backfilled' as const,
      method: 'qr_self' as const,
      audit: {
        operator: '社区网格员·周敏',
        reason: '现场忘签退',
        note: '核对现场合影与物资交接表，确认服务至 16:47 离场',
        originalCheckOutAt: null,
        adjustedCheckOutAt: iso(nowMs - 2 * day - 13 * 60 * 1000),
        adjustedAt: iso(nowMs - 1 * day - 20 * hour),
      },
    },
    // Ended 1: vol-6 checked out 15 hours later (overtime anomaly > 12h!)
    {
      id: 'att-6',
      activityId: 'act-ended-1',
      volunteerId: 'vol-6',
      checkInAt: iso(nowMs - 2 * day - 170 * 60 * 1000),
      checkOutAt: iso(nowMs - 2 * day + 730 * 60 * 1000),
      effectiveMinutes: 0,
      status: 'overtime_anomaly' as const,
      method: 'code_self' as const,
    },
    // Ended 2: completed sessions
    {
      id: 'att-7',
      activityId: 'act-ended-2',
      volunteerId: 'vol-1',
      checkInAt: iso(nowMs - 7 * day - 235 * 60 * 1000),
      checkOutAt: iso(nowMs - 7 * day - 5 * 60 * 1000),
      effectiveMinutes: 230,
      status: 'completed' as const,
      method: 'code_self' as const,
    },
    {
      id: 'att-8',
      activityId: 'act-ended-2',
      volunteerId: 'vol-2',
      checkInAt: iso(nowMs - 7 * day - 240 * 60 * 1000),
      checkOutAt: iso(nowMs - 7 * day - 15 * 60 * 1000),
      effectiveMinutes: 225,
      status: 'completed' as const,
      method: 'qr_self' as const,
    },
    {
      id: 'att-9',
      activityId: 'act-ended-2',
      volunteerId: 'vol-3',
      checkInAt: iso(nowMs - 7 * day - 210 * 60 * 1000),
      checkOutAt: iso(nowMs - 7 * day - 12 * 60 * 1000),
      effectiveMinutes: 198,
      status: 'completed' as const,
      method: 'code_self' as const,
    },
  ];

  return {
    schemaVersion: CURRENT_SCHEMA_VERSION,
    volunteers,
    activities,
    registrations,
    attendance,
    lastRememberedVolunteerId: 'vol-3',
  };
}
