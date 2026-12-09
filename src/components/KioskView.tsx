import { useMemo, useState, type FormEvent } from 'react';
import {
  CheckCircle2,
  LogOut,
  Minimize2,
  Maximize2,
  Search,
  UserCheck,
  UserPlus,
  AlertTriangle,
  ArrowLeftRight,
  QrCode,
  Share2,
} from 'lucide-react';
import type { Activity, AppState, Volunteer } from '../domain/types';
import { maskPhone, matchVolunteersByQuery } from '../domain/identity';
import {
  computeVolunteerWorkloads,
  evaluateRecordStatus,
  formatDateTimeShort,
  formatDurationZh,
  formatHoursLabel,
  getActivityStatus,
} from '../domain/workload';
import { QrCodeBox } from './QrCodeBox';

export interface KioskFeedback {
  action: 'check_in' | 'check_out';
  volunteer: Volunteer;
  activity: Activity;
  timestamp: string;
  sessionMinutes: number;
  cumulativeMinutes: number;
  isOvertimeAnomaly: boolean;
  warning?: string;
}

interface KioskViewProps {
  state: AppState;
  nowMs: number;
  selectedActivityId: string;
  initialCode?: string;
  isFullscreen: boolean;
  onToggleFullscreen: () => void;
  onSelectActivity: (activityId: string) => void;
  onRefreshCode: (activityId: string) => void;
  onOpenScanCheckIn: (activityId: string, code: string) => void;
  onSelfCheckInOut: (input: {
    activityId: string;
    volunteerId: string;
    checkInCode: string;
    method: 'qr_self' | 'code_self';
  }) => { ok: boolean; error?: string; feedback?: KioskFeedback };
  onWalkInRegisterAndCheckIn: (input: {
    activityId: string;
    name: string;
    phone: string;
    communityGroup: string;
    checkInCode: string;
  }) => { ok: boolean; error?: string; feedback?: KioskFeedback };
  onClearRememberedVolunteer: () => void;
}

export function KioskView({
  state,
  nowMs,
  selectedActivityId,
  initialCode = '',
  isFullscreen,
  onToggleFullscreen,
  onSelectActivity,
  onRefreshCode,
  onOpenScanCheckIn,
  onSelfCheckInOut,
  onWalkInRegisterAndCheckIn,
  onClearRememberedVolunteer,
}: KioskViewProps) {
  const activeActivity =
    state.activities.find((a) => a.id === selectedActivityId) ??
    state.activities.find((a) => getActivityStatus(a, nowMs) === 'ongoing') ??
    state.activities[0];

  const [organizerQrMode, setOrganizerQrMode] = useState<'onsite' | 'wechat_group'>('onsite');
  const [identityMode, setIdentityMode] = useState<'lookup' | 'walk_in'>('lookup');
  const [lookupQuery, setLookupQuery] = useState('');
  const [selectedVolunteerId, setSelectedVolunteerId] = useState<string>(
    state.lastRememberedVolunteerId ?? '',
  );
  const [codeInput, setCodeInput] = useState(initialCode);
  const [errorMsg, setErrorMsg] = useState('');
  const [feedback, setFeedback] = useState<KioskFeedback | null>(null);

  // Walk-in form fields
  const [walkName, setWalkName] = useState('');
  const [walkPhone, setWalkPhone] = useState('');
  const [walkGroup, setWalkGroup] = useState('');

  const rememberedVolunteer = state.volunteers.find(
    (v) => v.id === state.lastRememberedVolunteerId,
  );
  const selectedVolunteer = state.volunteers.find((v) => v.id === selectedVolunteerId);

  const registeredVolunteersForActivity = useMemo(() => {
    if (!activeActivity) return [];
    const volIds = new Set(
      state.registrations
        .filter((r) => r.activityId === activeActivity.id && r.status === 'registered')
        .map((r) => r.volunteerId),
    );
    return state.volunteers.filter((v) => volIds.has(v.id));
  }, [activeActivity, state.registrations, state.volunteers]);

  const liveCheckedInCount = useMemo(() => {
    if (!activeActivity) return 0;
    return state.attendance.filter(
      (r) =>
        r.activityId === activeActivity.id &&
        evaluateRecordStatus(r, activeActivity, nowMs) === 'checked_in',
    ).length;
  }, [activeActivity, state.attendance, nowMs]);

  const searchMatches = useMemo(() => {
    if (!lookupQuery.trim()) return [];
    return matchVolunteersByQuery(state.volunteers, lookupQuery);
  }, [lookupQuery, state.volunteers]);

  const openSession = useMemo(() => {
    if (!activeActivity || !selectedVolunteer) return undefined;
    return state.attendance.find(
      (r) =>
        r.activityId === activeActivity.id &&
        r.volunteerId === selectedVolunteer.id &&
        r.checkOutAt === null &&
        r.status === 'checked_in',
    );
  }, [activeActivity, selectedVolunteer, state.attendance]);

  const selectedVolunteerSummary = useMemo(() => {
    if (!selectedVolunteer) return undefined;
    return computeVolunteerWorkloads(
      [selectedVolunteer],
      state.activities,
      state.attendance,
      { nowMs },
    )[0];
  }, [selectedVolunteer, state.activities, state.attendance, nowMs]);

  const handleSelfSubmit = (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setFeedback(null);
    if (!activeActivity) {
      setErrorMsg('请先选择要打卡的志愿活动');
      return;
    }
    if (!selectedVolunteer) {
      setErrorMsg('请先通过手机号后 4 位、姓名或编号认领您的志愿者身份');
      return;
    }
    const res = onSelfCheckInOut({
      activityId: activeActivity.id,
      volunteerId: selectedVolunteer.id,
      checkInCode: codeInput,
      method: initialCode ? 'qr_self' : 'code_self',
    });
    if (!res.ok) {
      setErrorMsg(res.error ?? '打卡失败');
      return;
    }
    if (res.feedback) {
      setFeedback(res.feedback);
    }
  };

  const handleWalkInSubmit = (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setFeedback(null);
    if (!activeActivity) {
      setErrorMsg('请先选择志愿活动');
      return;
    }
    const res = onWalkInRegisterAndCheckIn({
      activityId: activeActivity.id,
      name: walkName,
      phone: walkPhone,
      communityGroup: walkGroup,
      checkInCode: codeInput,
    });
    if (!res.ok) {
      setErrorMsg(res.error ?? '现场补报签到失败');
      return;
    }
    setWalkName('');
    setWalkPhone('');
    setWalkGroup('');
    if (res.feedback) {
      setSelectedVolunteerId(res.feedback.volunteer.id);
      setIdentityMode('lookup');
      setFeedback(res.feedback);
    }
  };

  if (!activeActivity) {
    return (
      <div className="rounded-2xl border border-[#E2E8E5] bg-white p-12 text-center">
        <p className="text-sm font-medium text-[#12211D]">当前暂无可用活动</p>
        <p className="mt-1 text-xs text-[#5A6D66]">请先前往「志愿活动与报名」创建一场社区活动</p>
      </div>
    );
  }

  return (
    <div
      className={
        isFullscreen
          ? 'fixed inset-0 z-50 overflow-y-auto bg-[#F4F6F5] p-6 lg:p-10'
          : 'space-y-6'
      }
    >
      {/* Top Kiosk Control Strip */}
      <div className="mx-auto flex max-w-6xl flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-1 flex-col gap-1 sm:flex-row sm:items-center sm:gap-3">
          <label
            htmlFor="kiosk-activity-select"
            className="text-xs font-medium text-[#5A6D66] whitespace-nowrap"
          >
            当前打卡活动
          </label>
          <select
            id="kiosk-activity-select"
            value={activeActivity.id}
            onChange={(e) => {
              onSelectActivity(e.target.value);
              setErrorMsg('');
              setFeedback(null);
            }}
            className="w-full max-w-md rounded-lg border border-[#DCE4E0] bg-white px-3.5 py-2 text-sm font-medium text-[#12211D] focus:border-[#0E6B61] focus:outline-none focus:ring-2 focus:ring-[#0E6B61]/20"
          >
            {state.activities.map((a) => {
              const st = getActivityStatus(a, nowMs);
              const prefix =
                st === 'ongoing' ? '[进行中] ' : st === 'recruiting' ? '[招募中] ' : '[已结束] ';
              return (
                <option key={a.id} value={a.id}>
                  {prefix}
                  {a.title}
                </option>
              );
            })}
          </select>
        </div>

        {isFullscreen && (
          <button
            type="button"
            onClick={onToggleFullscreen}
            className="inline-flex items-center gap-1.5 self-start rounded-lg border border-[#DCE4E0] bg-white px-3.5 py-2 text-xs font-medium text-[#2A3F38] hover:bg-[#F4F6F5] transition-colors whitespace-nowrap sm:self-auto"
          >
            <Minimize2 className="h-3.5 w-3.5" aria-hidden="true" />
            退出全屏亮码
          </button>
        )}
      </div>

      {/* Main 2-column Kiosk Split */}
      <div className="mx-auto grid max-w-6xl grid-cols-1 items-stretch gap-6 lg:grid-cols-12">
        {/* Left: Dual-Mode Organizer QR Stage (1. 现场亮码 / 2. 群发签到码) */}
        <section className="lg:col-span-5 flex flex-col justify-between rounded-2xl border border-[#E2E8E5] bg-white p-6 shadow-[0_1px_3px_rgba(15,38,34,0.03)]">
          <div>
            <div className="flex items-center justify-between gap-2 text-xs text-[#5A6D66]">
              <span>
                <span className="font-medium text-[#0E6B61]">{activeActivity.category}</span>
                <span className="mx-1.5" aria-hidden="true">·</span>
                <span>
                  当前在岗{' '}
                  <strong className="font-mono text-[#12211D] tabular-nums">
                    {liveCheckedInCount}
                  </strong>{' '}
                  人
                </span>
              </span>
              {!isFullscreen && (
                <button
                  type="button"
                  onClick={onToggleFullscreen}
                  className="inline-flex items-center gap-1 text-xs font-medium text-[#0E6B61] hover:text-[#0A564E] whitespace-nowrap"
                >
                  <Maximize2 className="h-3.5 w-3.5" aria-hidden="true" />
                  大屏亮码
                </button>
              )}
            </div>

            <h2 className="mt-1.5 text-lg font-semibold text-[#12211D]">{activeActivity.title}</h2>
            <p className="mt-1 text-xs text-[#5A6D66]">
              {activeActivity.location} ·{' '}
              <span className="font-mono tabular-nums">
                {formatDateTimeShort(activeActivity.startTime)} 至{' '}
                {formatDateTimeShort(activeActivity.endTime).slice(11)}
              </span>
            </p>

            {/* Dual-Mode Organizer Switcher */}
            <div
              role="tablist"
              aria-label="组织者发码签到模式"
              className="mt-4 grid grid-cols-2 gap-1 rounded-xl bg-[#EDF2F0] p-1"
            >
              <button
                type="button"
                role="tab"
                aria-selected={organizerQrMode === 'onsite'}
                onClick={() => setOrganizerQrMode('onsite')}
                className={`inline-flex items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-xs font-medium transition-colors whitespace-nowrap ${
                  organizerQrMode === 'onsite'
                    ? 'bg-white text-[#0F2622] shadow-xs'
                    : 'text-[#5A6D66] hover:text-[#12211D]'
                }`}
              >
                <QrCode className="h-3.5 w-3.5" aria-hidden="true" />
                现场亮码扫码
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={organizerQrMode === 'wechat_group'}
                onClick={() => setOrganizerQrMode('wechat_group')}
                className={`inline-flex items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-xs font-medium transition-colors whitespace-nowrap ${
                  organizerQrMode === 'wechat_group'
                    ? 'bg-white text-[#0F2622] shadow-xs'
                    : 'text-[#5A6D66] hover:text-[#12211D]'
                }`}
              >
                <Share2 className="h-3.5 w-3.5" aria-hidden="true" />
                微信群发签到码
              </button>
            </div>
          </div>

          <div className="my-6">
            <QrCodeBox
              activity={activeActivity}
              mode={organizerQrMode === 'onsite' ? 'checkin' : 'wechat_checkin'}
              size={isFullscreen ? 230 : 196}
              onRefreshCode={onRefreshCode}
              onSimulateScan={(id) => onOpenScanCheckIn(id, activeActivity.checkInCode)}
            />
          </div>

          <div className="border-t border-[#EDF2F0] pt-4 text-xs text-[#5A6D66] space-y-1.5">
            {organizerQrMode === 'onsite' ? (
              <>
                <p>1. 组织者打开此屏或开启「大屏亮码」，志愿者用手机扫码即可自助签到/签退。</p>
                <p>2. 现场若共用平板，也可直接在右侧认领姓名并输入 6 位码打卡。</p>
              </>
            ) : (
              <>
                <p>1. 点击「保存微信群签到海报」发至活动群，志愿者长按识别即可完成签到或签退。</p>
                <p>2. 或点击「复制群签到文案」直接转发带 6 位签到码的文字与链接。</p>
              </>
            )}
          </div>
        </section>

        {/* Right: 3-Step Self-Service Identity & Check-In/Out Panel */}
        <section className="lg:col-span-7 flex flex-col rounded-2xl border border-[#E2E8E5] bg-white p-6 shadow-[0_1px_3px_rgba(15,38,34,0.03)]">
          {/* Mode Switcher */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#EDF2F0] pb-4">
            <div>
              <h2 className="text-base font-semibold text-[#12211D]">现场平板自助签到 / 签退</h2>
              <p className="mt-0.5 text-xs text-[#5A6D66]">
                免登录 3 步完成打卡，系统严格按签到签退时间差自动核算工时
              </p>
            </div>
            <div
              role="tablist"
              aria-label="打卡登记方式"
              className="inline-flex items-center gap-1 rounded-xl bg-[#EDF2F0] p-1"
            >
              <button
                type="button"
                role="tab"
                aria-selected={identityMode === 'lookup'}
                onClick={() => {
                  setIdentityMode('lookup');
                  setErrorMsg('');
                }}
                className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                  identityMode === 'lookup'
                    ? 'bg-white text-[#12211D] shadow-xs'
                    : 'text-[#5A6D66] hover:text-[#12211D]'
                }`}
              >
                已有档案认领
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={identityMode === 'walk_in'}
                onClick={() => {
                  setIdentityMode('walk_in');
                  setErrorMsg('');
                }}
                className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                  identityMode === 'walk_in'
                    ? 'bg-white text-[#12211D] shadow-xs'
                    : 'text-[#5A6D66] hover:text-[#12211D]'
                }`}
              >
                现场临时补报并签到
              </button>
            </div>
          </div>

          {/* Success Feedback Banner */}
          {feedback && (
            <div
              role="status"
              data-testid="kiosk-feedback-card"
              className={`mt-5 rounded-xl border p-5 ${
                feedback.isOvertimeAnomaly
                  ? 'border-amber-200 bg-amber-50/70'
                  : 'border-[#B9DDD5] bg-[#EAF4F2]/75'
              }`}
            >
              <div className="flex items-start gap-3">
                {feedback.isOvertimeAnomaly ? (
                  <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-700" aria-hidden="true" />
                ) : (
                  <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-[#0E6B61]" aria-hidden="true" />
                )}
                <div className="flex-1">
                  <p className="text-sm font-semibold text-[#12211D]">
                    {feedback.volunteer.name}（{feedback.volunteer.code} ·{' '}
                    <span className="font-mono tabular-nums">
                      {maskPhone(feedback.volunteer.phone)}
                    </span>
                    ）
                    {feedback.action === 'check_in' ? '签到成功' : '签退成功'}
                  </p>
                  <p className="mt-1 text-xs text-[#3C524B] font-mono tabular-nums">
                    打卡时间：{formatDateTimeShort(feedback.timestamp)}
                  </p>
                  {feedback.action === 'check_out' && !feedback.isOvertimeAnomaly && (
                    <div className="mt-3 flex flex-wrap gap-6 border-t border-[#C4DFD9] pt-3">
                      <div>
                        <span className="block text-xs text-[#5A6D66]">本次核算时长</span>
                        <span className="font-mono text-lg font-semibold text-[#0E6B61] tabular-nums">
                          {formatDurationZh(feedback.sessionMinutes)}
                        </span>
                      </div>
                      <div>
                        <span className="block text-xs text-[#5A6D66]">个人累计总工时</span>
                        <span className="font-mono text-lg font-semibold text-[#12211D] tabular-nums">
                          {formatHoursLabel(feedback.cumulativeMinutes)}
                        </span>
                      </div>
                    </div>
                  )}
                  {feedback.warning && (
                    <p className="mt-2 text-xs text-amber-800">{feedback.warning}</p>
                  )}
                </div>
              </div>
            </div>
          )}

          {errorMsg && (
            <p
              role="alert"
              className="mt-4 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700"
            >
              {errorMsg}
            </p>
          )}

          {identityMode === 'lookup' ? (
            <form onSubmit={handleSelfSubmit} className="mt-5 flex-1 space-y-5">
              {/* Step 1: Identify Volunteer */}
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <label htmlFor="kiosk-identity-search" className="text-xs font-semibold text-[#12211D]">
                    第一步：认领志愿者身份（手机号后 4 位 / 姓名 / 编号）
                  </label>
                  {rememberedVolunteer && selectedVolunteer?.id === rememberedVolunteer.id && (
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedVolunteerId('');
                        onClearRememberedVolunteer();
                      }}
                      className="inline-flex items-center gap-1 text-xs font-medium text-[#0E6B61] hover:text-[#0A564E]"
                    >
                      <ArrowLeftRight className="h-3 w-3" aria-hidden="true" />
                      切换身份
                    </button>
                  )}
                </div>

                {/* Selected identity confirmation strip */}
                {selectedVolunteer && (
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#C4DFD9] bg-[#EAF4F2]/65 px-4 py-3">
                    <div className="flex items-center gap-2.5">
                      <UserCheck className="h-4 w-4 text-[#0E6B61] shrink-0" aria-hidden="true" />
                      <div>
                        <p className="text-sm font-semibold text-[#12211D]">
                          {selectedVolunteer.name}{' '}
                          <span className="font-mono text-xs font-normal text-[#5A6D66] tabular-nums">
                            {selectedVolunteer.code} · {maskPhone(selectedVolunteer.phone)}
                          </span>
                        </p>
                        <p className="text-xs text-[#5A6D66]">
                          {selectedVolunteer.communityGroup} · 已核实总工时{' '}
                          <span className="font-mono tabular-nums font-medium text-[#12211D]">
                            {formatHoursLabel(selectedVolunteerSummary?.totalMinutes ?? 0)}
                          </span>
                          {openSession && (
                            <span className="ml-2 font-medium text-amber-700">
                              · 当前服务中（{formatDateTimeShort(openSession.checkInAt).slice(11)} 签到）
                            </span>
                          )}
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setSelectedVolunteerId('')}
                      className="text-xs text-[#5A6D66] hover:text-[#12211D] whitespace-nowrap"
                    >
                      重新选择
                    </button>
                  </div>
                )}

                <div className="relative">
                  <Search
                    className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#7A8E86]"
                    aria-hidden="true"
                  />
                  <input
                    id="kiosk-identity-search"
                    type="text"
                    placeholder="输入手机号后 4 位（如 8812）、姓名或编号（如 V-001）..."
                    value={lookupQuery}
                    onChange={(e) => setLookupQuery(e.target.value)}
                    className="w-full rounded-lg border border-[#DCE4E0] bg-white py-2.5 pl-9 pr-3 text-sm text-[#12211D] placeholder:text-[#869790] focus:border-[#0E6B61] focus:outline-none focus:ring-2 focus:ring-[#0E6B61]/20"
                  />
                </div>

                {/* Live Search Results */}
                {lookupQuery.trim() && (
                  <div className="rounded-xl border border-[#E2E8E5] bg-[#F7FAF9] divide-y divide-[#E2E8E5]">
                    {searchMatches.length === 0 ? (
                      <div className="flex items-center justify-between px-4 py-3 text-xs text-[#5A6D66]">
                        <span>未匹配到「{lookupQuery}」的志愿者档案</span>
                        <button
                          type="button"
                          onClick={() => {
                            setIdentityMode('walk_in');
                            if (/^\d+$/.test(lookupQuery.trim())) {
                              setWalkPhone(lookupQuery.trim());
                            } else {
                              setWalkName(lookupQuery.trim());
                            }
                          }}
                          className="font-medium text-[#0E6B61] hover:text-[#0A564E]"
                        >
                          转去现场补报
                        </button>
                      </div>
                    ) : (
                      searchMatches.slice(0, 5).map((vol) => (
                        <button
                          key={vol.id}
                          type="button"
                          onClick={() => {
                            setSelectedVolunteerId(vol.id);
                            setLookupQuery('');
                            setErrorMsg('');
                          }}
                          className="flex w-full items-center justify-between px-4 py-2.5 text-left text-sm hover:bg-white transition-colors"
                        >
                          <span>
                            <span className="font-medium text-[#12211D]">{vol.name}</span>
                            <span className="ml-2 font-mono text-xs text-[#5A6D66] tabular-nums">
                              {vol.code} · {maskPhone(vol.phone)}
                            </span>
                          </span>
                          <span className="text-xs text-[#0E6B61] font-medium">选择本人</span>
                        </button>
                      ))
                    )}
                  </div>
                )}

                {/* Quick Pick from Registered Activity Roster */}
                {registeredVolunteersForActivity.length > 0 && (
                  <div>
                    <p className="mb-2 text-xs text-[#5A6D66]">
                      或从本场已报名名单快捷点选（共 {registeredVolunteersForActivity.length} 人）：
                    </p>
                    <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
                      {registeredVolunteersForActivity.map((vol) => {
                        const isPicked = vol.id === selectedVolunteerId;
                        const isCurrentlyIn = state.attendance.some(
                          (r) =>
                            r.activityId === activeActivity.id &&
                            r.volunteerId === vol.id &&
                            r.checkOutAt === null &&
                            r.status === 'checked_in',
                        );
                        return (
                          <button
                            key={vol.id}
                            type="button"
                            onClick={() => {
                              setSelectedVolunteerId(vol.id);
                              setErrorMsg('');
                            }}
                            className={`rounded-xl border px-3 py-2.5 text-left transition-colors ${
                              isPicked
                                ? 'border-[#0E6B61] bg-[#EAF4F2]/75 text-[#12211D]'
                                : 'border-[#E2E8E5] bg-white text-[#2A3F38] hover:border-[#BDD0C9] hover:bg-[#F9FBFA]'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-1">
                              <span className="truncate text-sm font-medium">{vol.name}</span>
                              {isCurrentlyIn && (
                                <span className="text-[11px] font-medium text-amber-700 shrink-0">
                                  服务中
                                </span>
                              )}
                            </div>
                            <div className="mt-0.5 font-mono text-[11px] text-[#5A6D66] tabular-nums">
                              尾号 {vol.phone.slice(-4)} · {vol.code}
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>

              {/* Step 2: Enter 6-digit Activity Code */}
              <div>
                <label htmlFor="kiosk-code-input" className="block text-xs font-semibold text-[#12211D]">
                  第二步：输入现场 6 位活动签到码 *
                </label>
                <div className="mt-1.5 flex items-center gap-2">
                  <input
                    id="kiosk-code-input"
                    type="text"
                    inputMode="numeric"
                    maxLength={6}
                    required
                    placeholder="输入左侧展示的 6 位数字"
                    value={codeInput}
                    onChange={(e) => setCodeInput(e.target.value.replace(/\D/g, '').slice(0, 6))}
                    className="w-full rounded-xl border border-[#DCE4E0] bg-white px-4 py-3 font-mono text-lg tracking-[0.25em] text-[#12211D] tabular-nums placeholder:tracking-normal placeholder:text-sm placeholder:text-[#869790] focus:border-[#0E6B61] focus:outline-none focus:ring-2 focus:ring-[#0E6B61]/20"
                  />
                </div>
              </div>

              {/* Step 3: Dynamic Primary Action CTA */}
              <div className="pt-1">
                <button
                  type="submit"
                  className={`flex w-full items-center justify-center gap-2 rounded-xl px-6 py-3.5 text-base font-semibold text-white transition-colors ${
                    openSession
                      ? 'bg-amber-600 hover:bg-amber-700'
                      : 'bg-[#0E6B61] hover:bg-[#0A564E]'
                  }`}
                >
                  {openSession ? (
                    <>
                      <LogOut className="h-5 w-5" aria-hidden="true" />
                      立即签退并结算工时
                    </>
                  ) : (
                    <>
                      <CheckCircle2 className="h-5 w-5" aria-hidden="true" />
                      立即签到开始计时
                    </>
                  )}
                </button>
              </div>
            </form>
          ) : (
            /* Walk-in Registration + Instant Check-In */
            <form onSubmit={handleWalkInSubmit} className="mt-5 flex-1 space-y-4">
              <p className="rounded-xl border border-[#E2E8E5] bg-[#F7FAF9] px-3.5 py-2.5 text-xs text-[#5A6D66]">
                适合未提前报名的热心居民在活动现场直接登记并同步完成首次签到，自动建档并分配志愿者编号。
              </p>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label htmlFor="walk-name" className="block text-xs font-medium text-[#2A3F38]">
                    志愿者姓名 *
                  </label>
                  <input
                    id="walk-name"
                    type="text"
                    required
                    placeholder="请输入真实姓名"
                    value={walkName}
                    onChange={(e) => setWalkName(e.target.value)}
                    className="mt-1.5 w-full rounded-lg border border-[#DCE4E0] px-3 py-2.5 text-sm text-[#12211D] focus:border-[#0E6B61] focus:outline-none focus:ring-2 focus:ring-[#0E6B61]/20"
                  />
                </div>

                <div>
                  <label htmlFor="walk-phone" className="block text-xs font-medium text-[#2A3F38]">
                    11 位手机号 *
                  </label>
                  <input
                    id="walk-phone"
                    type="tel"
                    required
                    placeholder="用于唯一建档与后续签退"
                    value={walkPhone}
                    onChange={(e) => setWalkPhone(e.target.value)}
                    className="mt-1.5 w-full rounded-lg border border-[#DCE4E0] px-3 py-2.5 font-mono text-sm text-[#12211D] tabular-nums focus:border-[#0E6B61] focus:outline-none focus:ring-2 focus:ring-[#0E6B61]/20"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="walk-group" className="block text-xs font-medium text-[#2A3F38]">
                  所属小区 / 团队（选填）
                </label>
                <input
                  id="walk-group"
                  type="text"
                  placeholder="例如：北苑热心居民"
                  value={walkGroup}
                  onChange={(e) => setWalkGroup(e.target.value)}
                  className="mt-1.5 w-full rounded-lg border border-[#DCE4E0] px-3 py-2.5 text-sm text-[#12211D] focus:border-[#0E6B61] focus:outline-none focus:ring-2 focus:ring-[#0E6B61]/20"
                />
              </div>

              <div>
                <label htmlFor="walk-code" className="block text-xs font-medium text-[#2A3F38]">
                  现场 6 位活动签到码 *
                </label>
                <input
                  id="walk-code"
                  type="text"
                  inputMode="numeric"
                  maxLength={6}
                  required
                  placeholder="输入左侧展示的 6 位数字"
                  value={codeInput}
                  onChange={(e) => setCodeInput(e.target.value.replace(/\D/g, '').slice(0, 6))}
                  className="mt-1.5 w-full rounded-xl border border-[#DCE4E0] px-4 py-3 font-mono text-lg tracking-[0.25em] text-[#12211D] tabular-nums placeholder:tracking-normal placeholder:text-sm placeholder:text-[#869790] focus:border-[#0E6B61] focus:outline-none focus:ring-2 focus:ring-[#0E6B61]/20"
                />
              </div>

              <button
                type="submit"
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#0E6B61] px-6 py-3.5 text-base font-semibold text-white hover:bg-[#0A564E] transition-colors"
              >
                <UserPlus className="h-5 w-5" aria-hidden="true" />
                现场补报并立即签到
              </button>
            </form>
          )}
        </section>
      </div>
    </div>
  );
}
