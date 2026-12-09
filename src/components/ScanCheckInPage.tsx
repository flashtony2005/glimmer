import { useMemo, useState, type FormEvent } from 'react';
import {
  ArrowLeft,
  CalendarDays,
  Check,
  CheckCircle2,
  Copy,
  LogOut,
  MapPin,
  Search,
  UserCheck,
  UserPlus,
  AlertTriangle,
} from 'lucide-react';
import type { Activity, AppState } from '../domain/types';
import { maskPhone, matchVolunteersByQuery } from '../domain/identity';
import {
  computeVolunteerWorkloads,
  formatDateTimeShort,
  formatDurationZh,
  formatHoursLabel,
  getActivityStatus,
} from '../domain/workload';
import type { KioskFeedback } from './KioskView';

interface ScanCheckInPageProps {
  state: AppState;
  activityId: string;
  initialCode?: string;
  nowMs: number;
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
  onBackToWorkspace: () => void;
}

export function ScanCheckInPage({
  state,
  activityId,
  initialCode = '',
  nowMs,
  onSelfCheckInOut,
  onWalkInRegisterAndCheckIn,
  onBackToWorkspace,
}: ScanCheckInPageProps) {
  const activity: Activity | undefined = state.activities.find((a) => a.id === activityId);

  const [mode, setMode] = useState<'lookup' | 'walk_in'>('lookup');
  const [lookupQuery, setLookupQuery] = useState('');
  const [selectedVolunteerId, setSelectedVolunteerId] = useState<string>(
    state.lastRememberedVolunteerId ?? '',
  );
  const [codeInput, setCodeInput] = useState<string>(initialCode || activity?.checkInCode || '');
  const [walkName, setWalkName] = useState('');
  const [walkPhone, setWalkPhone] = useState('');
  const [walkGroup, setWalkGroup] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [receipt, setReceipt] = useState<KioskFeedback | null>(null);
  const [copiedReceipt, setCopiedReceipt] = useState(false);

  const selectedVolunteer = state.volunteers.find((v) => v.id === selectedVolunteerId);

  const registeredVolunteers = useMemo(() => {
    if (!activity) return [];
    const volIds = new Set(
      state.registrations
        .filter((r) => r.activityId === activity.id && r.status === 'registered')
        .map((r) => r.volunteerId),
    );
    return state.volunteers.filter((v) => volIds.has(v.id));
  }, [activity, state.registrations, state.volunteers]);

  const searchMatches = useMemo(() => {
    if (!lookupQuery.trim()) return [];
    return matchVolunteersByQuery(state.volunteers, lookupQuery);
  }, [lookupQuery, state.volunteers]);

  const openSession = useMemo(() => {
    if (!activity || !selectedVolunteer) return undefined;
    return state.attendance.find(
      (r) =>
        r.activityId === activity.id &&
        r.volunteerId === selectedVolunteer.id &&
        r.checkOutAt === null &&
        r.status === 'checked_in',
    );
  }, [activity, selectedVolunteer, state.attendance]);

  const selectedSummary = useMemo(() => {
    if (!selectedVolunteer) return undefined;
    return computeVolunteerWorkloads([selectedVolunteer], state.activities, state.attendance, {
      nowMs,
    })[0];
  }, [selectedVolunteer, state.activities, state.attendance, nowMs]);

  if (!activity) {
    return (
      <div className="min-h-screen bg-[#F4F6F5] px-4 py-12">
        <div className="mx-auto max-w-md rounded-2xl border border-[#E2E8E5] bg-white p-8 text-center">
          <h1 className="text-lg font-semibold text-[#12211D]">未找到对应的志愿签到活动</h1>
          <p className="mt-2 text-sm text-[#5A6D66]">
            该签到二维码可能已过期，请联系现场组织者重新亮码或在群内发送最新签到码。
          </p>
          <button
            type="button"
            onClick={onBackToWorkspace}
            className="mt-6 inline-flex items-center gap-1.5 rounded-lg bg-[#0E6B61] px-4 py-2.5 text-sm font-medium text-white hover:bg-[#0A564E]"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            返回社区志愿工作台
          </button>
        </div>
      </div>
    );
  }

  const status = getActivityStatus(activity, nowMs);

  const handleSelfSubmit = (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    if (!selectedVolunteer) {
      setErrorMsg('请先通过手机号后 4 位、姓名或名单点选认领您的身份');
      return;
    }
    const res = onSelfCheckInOut({
      activityId: activity.id,
      volunteerId: selectedVolunteer.id,
      checkInCode: codeInput,
      method: 'qr_self',
    });
    if (!res.ok || !res.feedback) {
      setErrorMsg(res.error ?? '签到失败，请核对 6 位签到码');
      return;
    }
    setReceipt(res.feedback);
    setCopiedReceipt(false);
  };

  const handleWalkInSubmit = (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    const res = onWalkInRegisterAndCheckIn({
      activityId: activity.id,
      name: walkName,
      phone: walkPhone,
      communityGroup: walkGroup,
      checkInCode: codeInput,
    });
    if (!res.ok || !res.feedback) {
      setErrorMsg(res.error ?? '签到提交失败，请检查填写信息');
      return;
    }
    setSelectedVolunteerId(res.feedback.volunteer.id);
    setWalkName('');
    setWalkPhone('');
    setWalkGroup('');
    setReceipt(res.feedback);
    setCopiedReceipt(false);
  };

  const handleCopyReceipt = async () => {
    if (!receipt) return;
    const actionLabel = receipt.action === 'check_in' ? '已签到' : '已签退';
    const extra =
      receipt.action === 'check_out' && !receipt.isOvertimeAnomaly
        ? `｜本次工时：${formatDurationZh(receipt.sessionMinutes)}｜累计：${formatHoursLabel(receipt.cumulativeMinutes)}`
        : '';
    const text = `【志愿${actionLabel}回执】活动：${activity.title}｜志愿者：${receipt.volunteer.name}（${receipt.volunteer.code}）｜时间：${formatDateTimeShort(receipt.timestamp)}${extra}`;
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      // Ignore clipboard fallback
    }
    setCopiedReceipt(true);
    window.setTimeout(() => setCopiedReceipt(false), 2200);
  };

  return (
    <div className="min-h-screen bg-[#F4F6F5] text-[#12211D]">
      {/* Compact Mobile-First Header */}
      <header className="border-b border-[#E2E8E5] bg-white/95 backdrop-blur-xs">
        <div className="mx-auto flex h-14 max-w-xl items-center justify-between px-4">
          <span className="font-display text-base font-bold tracking-tight text-[#0F2622] whitespace-nowrap">
            邻里微光 · 扫码签到
          </span>
          <button
            type="button"
            onClick={onBackToWorkspace}
            className="inline-flex items-center gap-1 text-xs font-medium text-[#5A6D66] hover:text-[#0E6B61] whitespace-nowrap"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            返回工作台
          </button>
        </div>
      </header>

      <main className="mx-auto max-w-xl px-4 py-5 sm:py-8 space-y-5">
        {/* Serene Editorial Activity Header Card */}
        <section className="overflow-hidden rounded-2xl border border-[#E2E8E5] bg-white shadow-[0_1px_3px_rgba(15,38,34,0.04)]">
          <div className="relative h-28 w-full bg-[#102A25]">
            <img
              src="/src/assets/images/banner_wechat_civic_1796797734689.jpg"
              alt="青瓷光影社区志愿氛围"
              referrerPolicy="no-referrer"
              className="h-full w-full object-cover"
              onError={(e) => {
                e.currentTarget.style.display = 'none';
              }}
            />
            <div className="absolute inset-0 bg-gradient-to-t from-[#0F2622]/85 via-[#0F2622]/35 to-transparent" />
            <div className="absolute bottom-3.5 left-5 right-5 flex items-center justify-between text-xs text-[#E5F2EE]">
              <span>
                {status === 'ongoing' ? '进行中' : status === 'recruiting' ? '即将开始' : '已结束'} ·{' '}
                {activity.category}
              </span>
              <span className="font-mono tabular-nums text-[#A7E6DA]">
                签到码 {activity.checkInCode}
              </span>
            </div>
          </div>

          <div className="p-5 sm:p-6">
            <h1 className="text-xl font-bold leading-snug text-[#12211D]">{activity.title}</h1>
            <dl className="mt-3.5 space-y-2 border-t border-[#EDF2F0] pt-3.5 text-xs text-[#5A6D66]">
              <div className="flex items-start gap-2">
                <CalendarDays className="mt-0.5 h-4 w-4 shrink-0 text-[#0E6B61]/70" aria-hidden="true" />
                <dd className="font-mono tabular-nums">
                  {formatDateTimeShort(activity.startTime)} 至 {formatDateTimeShort(activity.endTime)}
                </dd>
              </div>
              <div className="flex items-start gap-2">
                <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-[#0E6B61]/70" aria-hidden="true" />
                <dd>{activity.location}</dd>
              </div>
            </dl>
          </div>
        </section>

        {/* Electronic Check-In / Check-Out Receipt OR Self-Service Form */}
        {receipt ? (
          <section
            role="status"
            data-testid="scan-checkin-receipt"
            className={`rounded-2xl border bg-white p-6 space-y-5 shadow-[0_1px_3px_rgba(15,38,34,0.04)] ${
              receipt.isOvertimeAnomaly ? 'border-amber-300' : 'border-[#B9DDD5]'
            }`}
          >
            <div className="flex items-start gap-3">
              {receipt.isOvertimeAnomaly ? (
                <AlertTriangle className="mt-0.5 h-6 w-6 shrink-0 text-amber-600" aria-hidden="true" />
              ) : (
                <CheckCircle2 className="mt-0.5 h-6 w-6 shrink-0 text-[#0E6B61]" aria-hidden="true" />
              )}
              <div>
                <h2 className="text-lg font-semibold text-[#12211D]">
                  {receipt.action === 'check_in' ? '志愿服务签到成功' : '志愿服务签退成功'}
                </h2>
                <p className="mt-1 text-xs text-[#5A6D66]">
                  {receipt.action === 'check_in'
                    ? '已开始精确计时，活动结束离开时请再次扫码签退以结算本次志愿工时。'
                    : '本次服务已严格按签到签退时间差计入您的社区志愿工时档案。'}
                </p>
              </div>
            </div>

            {receipt.warning && (
              <p className="rounded-lg border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-800">
                {receipt.warning}
              </p>
            )}

            <div className="grid grid-cols-2 gap-3.5 rounded-xl border border-[#E2E8E5] bg-[#F7FAF9] p-4 text-xs">
              <div>
                <span className="block text-[#5A6D66]">志愿者姓名</span>
                <span className="mt-0.5 block text-sm font-semibold text-[#12211D]">
                  {receipt.volunteer.name}
                </span>
              </div>
              <div>
                <span className="block text-[#5A6D66]">专属编号</span>
                <span className="mt-0.5 block font-mono text-sm font-semibold text-[#0E6B61] tabular-nums">
                  {receipt.volunteer.code}
                </span>
              </div>
              <div>
                <span className="block text-[#5A6D66]">打卡时间</span>
                <span className="mt-0.5 block font-mono text-sm text-[#12211D] tabular-nums">
                  {formatDateTimeShort(receipt.timestamp)}
                </span>
              </div>
              <div>
                <span className="block text-[#5A6D66]">
                  {receipt.action === 'check_out' ? '本次核算时长' : '预留手机号'}
                </span>
                <span className="mt-0.5 block font-mono text-sm font-semibold text-[#12211D] tabular-nums">
                  {receipt.action === 'check_out'
                    ? receipt.isOvertimeAnomaly
                      ? '待管理员审核'
                      : formatDurationZh(receipt.sessionMinutes)
                    : maskPhone(receipt.volunteer.phone)}
                </span>
              </div>
              {receipt.action === 'check_out' && !receipt.isOvertimeAnomaly && (
                <div className="col-span-2 border-t border-[#E2E8E5] pt-2.5 flex items-center justify-between">
                  <span className="text-[#5A6D66]">个人累计核定总工时</span>
                  <span className="font-mono text-base font-semibold text-[#0E6B61] tabular-nums">
                    {formatHoursLabel(receipt.cumulativeMinutes)}
                  </span>
                </div>
              )}
            </div>

            <div className="flex flex-col gap-2.5 sm:flex-row">
              <button
                type="button"
                onClick={handleCopyReceipt}
                className="flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-[#0E6B61] px-4 py-3 text-sm font-medium text-white hover:bg-[#0A564E] transition-colors"
              >
                {copiedReceipt ? (
                  <>
                    <Check className="h-4 w-4" aria-hidden="true" />
                    已复制回执，可粘贴发群
                  </>
                ) : (
                  <>
                    <Copy className="h-4 w-4" aria-hidden="true" />
                    复制打卡回执（发微信群）
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={() => setReceipt(null)}
                className="flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-[#DCE4E0] bg-white px-4 py-3 text-sm font-medium text-[#2A3F38] hover:bg-[#F4F6F5] transition-colors"
              >
                继续签退 / 帮同伴打卡
              </button>
            </div>
          </section>
        ) : (
          <section className="rounded-2xl border border-[#E2E8E5] bg-white p-5 sm:p-6 shadow-[0_1px_3px_rgba(15,38,34,0.04)]">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#EDF2F0] pb-4">
              <div>
                <h2 className="text-base font-semibold text-[#12211D]">免登录扫码签到 / 签退</h2>
                <p className="mt-0.5 text-xs text-[#5A6D66]">
                  已自动带入本次活动动态签到码，选择或填写本人信息即可
                </p>
              </div>
              <div
                role="tablist"
                aria-label="扫码打卡方式"
                className="grid w-full grid-cols-2 gap-1 rounded-lg bg-[#EDF2F0] p-1 sm:w-auto"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={mode === 'lookup'}
                  onClick={() => {
                    setMode('lookup');
                    setErrorMsg('');
                  }}
                  className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                    mode === 'lookup'
                      ? 'bg-white text-[#12211D] shadow-xs'
                      : 'text-[#5A6D66] hover:text-[#12211D]'
                  }`}
                >
                  老志愿者 / 已报名
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={mode === 'walk_in'}
                  onClick={() => {
                    setMode('walk_in');
                    setErrorMsg('');
                  }}
                  className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                    mode === 'walk_in'
                      ? 'bg-white text-[#12211D] shadow-xs'
                      : 'text-[#5A6D66] hover:text-[#12211D]'
                  }`}
                >
                  首次填表直接签到
                </button>
              </div>
            </div>

            {errorMsg && (
              <p
                role="alert"
                className="mt-4 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700"
              >
                {errorMsg}
              </p>
            )}

            {mode === 'lookup' ? (
              <form onSubmit={handleSelfSubmit} className="mt-5 space-y-4">
                {selectedVolunteer && (
                  <div className="flex items-center justify-between gap-2 rounded-xl border border-[#C4DFD9] bg-[#EAF4F2]/70 px-4 py-3">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <UserCheck className="h-4 w-4 shrink-0 text-[#0E6B61]" aria-hidden="true" />
                      <div className="min-w-0">
                        <p className="truncate text-sm font-semibold text-[#12211D]">
                          {selectedVolunteer.name}{' '}
                          <span className="font-mono text-xs font-normal text-[#5A6D66] tabular-nums">
                            {selectedVolunteer.code} · {maskPhone(selectedVolunteer.phone)}
                          </span>
                        </p>
                        <p className="text-xs text-[#5A6D66]">
                          累计工时{' '}
                          <span className="font-mono font-medium text-[#12211D] tabular-nums">
                            {formatHoursLabel(selectedSummary?.totalMinutes ?? 0)}
                          </span>
                          {openSession && (
                            <span className="ml-2 font-medium text-amber-700">· 当前服务中</span>
                          )}
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setSelectedVolunteerId('')}
                      className="text-xs text-[#5A6D66] hover:text-[#12211D] whitespace-nowrap"
                    >
                      切换
                    </button>
                  </div>
                )}

                <div>
                  <label htmlFor="scan-ci-lookup" className="block text-sm font-medium text-[#12211D]">
                    第一步：认领本人身份
                  </label>
                  <div className="relative mt-1.5">
                    <Search
                      className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#5A6D66]"
                      aria-hidden="true"
                    />
                    <input
                      id="scan-ci-lookup"
                      type="text"
                      placeholder="输入手机号后 4 位、姓名或编号..."
                      value={lookupQuery}
                      onChange={(e) => setLookupQuery(e.target.value)}
                      className="w-full rounded-lg border border-[#DCE4E0] bg-white py-3 pl-9 pr-3 text-base text-[#12211D] placeholder:text-[#869790] focus:border-[#0E6B61] focus:outline-none focus:ring-2 focus:ring-[#0E6B61]/20"
                    />
                  </div>
                </div>

                {lookupQuery.trim() && (
                  <div className="rounded-lg border border-[#E2E8E5] bg-[#F7FAF9] divide-y divide-[#E2E8E5]">
                    {searchMatches.length === 0 ? (
                      <div className="flex items-center justify-between px-3.5 py-2.5 text-xs text-[#5A6D66]">
                        <span>未查到「{lookupQuery}」</span>
                        <button
                          type="button"
                          onClick={() => {
                            setMode('walk_in');
                            if (/^\d+$/.test(lookupQuery.trim())) setWalkPhone(lookupQuery.trim());
                            else setWalkName(lookupQuery.trim());
                          }}
                          className="font-medium text-[#0E6B61]"
                        >
                          转去首次签到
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
                          className="flex w-full items-center justify-between px-3.5 py-2.5 text-left text-sm hover:bg-white"
                        >
                          <span>
                            <span className="font-medium text-[#12211D]">{vol.name}</span>
                            <span className="ml-2 font-mono text-xs text-[#5A6D66] tabular-nums">
                              {vol.code} · {maskPhone(vol.phone)}
                            </span>
                          </span>
                          <span className="text-xs font-medium text-[#0E6B61]">选择</span>
                        </button>
                      ))
                    )}
                  </div>
                )}

                {registeredVolunteers.length > 0 && (
                  <div>
                    <p className="mb-2 text-xs text-[#5A6D66]">本场已报名名单快捷点选：</p>
                    <div className="grid grid-cols-2 gap-2">
                      {registeredVolunteers.map((vol) => {
                        const picked = vol.id === selectedVolunteerId;
                        const activeNow = state.attendance.some(
                          (r) =>
                            r.activityId === activity.id &&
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
                            className={`rounded-lg border px-3 py-2.5 text-left transition-colors ${
                              picked
                                ? 'border-[#0E6B61] bg-[#EAF4F2]/80 text-[#12211D]'
                                : 'border-[#E2E8E5] bg-white text-[#2A3F38] hover:border-[#B9CEC7]'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-1">
                              <span className="truncate text-sm font-medium">{vol.name}</span>
                              {activeNow && (
                                <span className="text-[11px] font-medium text-amber-700 shrink-0">
                                  服务中
                                </span>
                              )}
                            </div>
                            <span className="mt-0.5 block font-mono text-[11px] text-[#5A6D66] tabular-nums">
                              尾号 {vol.phone.slice(-4)} · {vol.code}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                <div>
                  <label htmlFor="scan-ci-code" className="block text-sm font-medium text-[#12211D]">
                    第二步：核验 6 位动态签到码 *
                  </label>
                  <input
                    id="scan-ci-code"
                    type="text"
                    inputMode="numeric"
                    maxLength={6}
                    required
                    value={codeInput}
                    onChange={(e) => setCodeInput(e.target.value.replace(/\D/g, '').slice(0, 6))}
                    className="mt-1.5 w-full rounded-lg border border-[#DCE4E0] bg-white px-4 py-3 font-mono text-lg tracking-[0.25em] text-[#12211D] tabular-nums focus:border-[#0E6B61] focus:outline-none focus:ring-2 focus:ring-[#0E6B61]/20"
                  />
                </div>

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
              </form>
            ) : (
              <form onSubmit={handleWalkInSubmit} className="mt-5 space-y-4">
                <div>
                  <label htmlFor="scan-walk-name" className="block text-sm font-medium text-[#12211D]">
                    您的姓名 *
                  </label>
                  <input
                    id="scan-walk-name"
                    type="text"
                    required
                    placeholder="请输入真实姓名"
                    value={walkName}
                    onChange={(e) => setWalkName(e.target.value)}
                    className="mt-1.5 w-full rounded-lg border border-[#DCE4E0] px-3.5 py-3 text-base text-[#12211D] placeholder:text-[#869790] focus:border-[#0E6B61] focus:outline-none focus:ring-2 focus:ring-[#0E6B61]/20"
                  />
                </div>
                <div>
                  <label htmlFor="scan-walk-phone" className="block text-sm font-medium text-[#12211D]">
                    11 位手机号 *
                  </label>
                  <input
                    id="scan-walk-phone"
                    type="tel"
                    inputMode="numeric"
                    required
                    placeholder="用于累计个人志愿工时与签退"
                    value={walkPhone}
                    onChange={(e) => setWalkPhone(e.target.value)}
                    className="mt-1.5 w-full rounded-lg border border-[#DCE4E0] px-3.5 py-3 font-mono text-base text-[#12211D] tabular-nums placeholder:font-sans placeholder:text-[#869790] focus:border-[#0E6B61] focus:outline-none focus:ring-2 focus:ring-[#0E6B61]/20"
                  />
                </div>
                <div>
                  <label htmlFor="scan-walk-group" className="block text-sm font-medium text-[#12211D]">
                    所属小区 / 小队（选填）
                  </label>
                  <input
                    id="scan-walk-group"
                    type="text"
                    placeholder="例如：翠湖苑 3 号楼"
                    value={walkGroup}
                    onChange={(e) => setWalkGroup(e.target.value)}
                    className="mt-1.5 w-full rounded-lg border border-[#DCE4E0] px-3.5 py-3 text-base text-[#12211D] placeholder:text-[#869790] focus:border-[#0E6B61] focus:outline-none focus:ring-2 focus:ring-[#0E6B61]/20"
                  />
                </div>
                <div>
                  <label htmlFor="scan-walk-code" className="block text-sm font-medium text-[#12211D]">
                    6 位动态签到码 *
                  </label>
                  <input
                    id="scan-walk-code"
                    type="text"
                    inputMode="numeric"
                    maxLength={6}
                    required
                    value={codeInput}
                    onChange={(e) => setCodeInput(e.target.value.replace(/\D/g, '').slice(0, 6))}
                    className="mt-1.5 w-full rounded-lg border border-[#DCE4E0] px-4 py-3 font-mono text-lg tracking-[0.25em] text-[#12211D] tabular-nums focus:border-[#0E6B61] focus:outline-none focus:ring-2 focus:ring-[#0E6B61]/20"
                  />
                </div>

                <button
                  type="submit"
                  className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#0E6B61] px-6 py-3.5 text-base font-semibold text-white hover:bg-[#0A564E] transition-colors"
                >
                  <UserPlus className="h-5 w-5" aria-hidden="true" />
                  立即登记并签到开始计时
                </button>
              </form>
            )}
          </section>
        )}
      </main>
    </div>
  );
}
