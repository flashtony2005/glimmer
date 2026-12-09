import { ArrowRight, AlertTriangle, Monitor, Plus, QrCode } from 'lucide-react';
import type { AppState } from '../domain/types';
import {
  computeVolunteerWorkloads,
  evaluateRecordStatus,
  formatDateTimeShort,
  formatDurationZh,
  formatHoursLabel,
  getActivityStatus,
} from '../domain/workload';
import { maskPhone } from '../domain/identity';

export type NavTab =
  | 'overview'
  | 'activities'
  | 'kiosk'
  | 'anomalies'
  | 'workload'
  | 'backup';

interface OverviewViewProps {
  state: AppState;
  nowMs: number;
  onNavigate: (tab: NavTab) => void;
  onOpenKioskForActivity: (activityId: string) => void;
  onOpenScanRegister: (activityId: string) => void;
  onOpenCreateActivity: () => void;
}

export function OverviewView({
  state,
  nowMs,
  onNavigate,
  onOpenKioskForActivity,
  onOpenScanRegister,
  onOpenCreateActivity,
}: OverviewViewProps) {
  const activityMap = new Map(state.activities.map((a) => [a.id, a]));
  const volunteerMap = new Map(state.volunteers.map((v) => [v.id, v]));

  const workloads = computeVolunteerWorkloads(
    state.volunteers,
    state.activities,
    state.attendance,
    { nowMs },
  );

  const totalVerifiedMinutes = workloads.reduce((acc, w) => acc + w.totalMinutes, 0);
  const activeCheckedInCount = state.attendance.filter(
    (r) => evaluateRecordStatus(r, activityMap.get(r.activityId), nowMs) === 'checked_in',
  ).length;
  const pendingAnomalies = state.attendance.filter((r) => {
    const s = evaluateRecordStatus(r, activityMap.get(r.activityId), nowMs);
    return s === 'missing_checkout' || s === 'overtime_anomaly';
  });

  const ongoingActivities = state.activities.filter(
    (a) => getActivityStatus(a, nowMs) === 'ongoing',
  );
  const recruitingActivities = state.activities.filter(
    (a) => getActivityStatus(a, nowMs) === 'recruiting',
  );
  const featuredActivity = ongoingActivities[0] ?? recruitingActivities[0];

  const recentAttendance = [...state.attendance]
    .sort((a, b) => Date.parse(b.checkInAt) - Date.parse(a.checkInAt))
    .slice(0, 6);

  const statusText = (status: ReturnType<typeof evaluateRecordStatus>) => {
    switch (status) {
      case 'checked_in':
        return { label: '服务中', cls: 'text-amber-700 font-medium' };
      case 'completed':
        return { label: '已签退', cls: 'text-[#0E6B61]' };
      case 'backfilled':
        return { label: '已补录确认', cls: 'text-[#0B534B]' };
      case 'missing_checkout':
        return { label: '漏签退异常', cls: 'text-[#C23B2B] font-medium' };
      case 'overtime_anomaly':
        return { label: '超12小时异常', cls: 'text-[#C23B2B] font-medium' };
    }
  };

  return (
    <div className="space-y-7">
      {/* Serene Civic Editorial Courtyard Hero Banner */}
      <section className="relative overflow-hidden rounded-2xl border border-[#DCE4E0] bg-[#0F2622] shadow-[0_2px_12px_rgba(15,38,34,0.06)]">
        <img
          src="/src/assets/images/hero_community_courtyard_1796797988821.jpg"
          alt="晨光中的社区庭院志愿凉亭"
          referrerPolicy="no-referrer"
          className="absolute inset-0 h-full w-full object-cover object-center"
          onError={(e) => {
            e.currentTarget.style.display = 'none';
          }}
        />
        <div className="absolute inset-0 bg-gradient-to-r from-[#0F2622]/94 via-[#0F2622]/74 to-[#0F2622]/25" />

        <div className="relative z-10 flex flex-col gap-5 px-6 py-7 sm:px-8 sm:py-8 lg:flex-row lg:items-end lg:justify-between">
          <div className="max-w-2xl">
            <p className="text-xs font-medium tracking-wider text-[#9BDCD1]">
              邻里微光 · 社区常态化志愿服务工作台
            </p>
            <h2 className="mt-2 font-display text-2xl font-bold leading-snug text-white sm:text-[26px]">
              记录每一次微光善意，精准核算社区志愿工时
            </h2>
            <p className="mt-2 text-sm text-[#D5E6E1]">
              当前{' '}
              <span className="font-mono font-semibold text-white tabular-nums">
                {ongoingActivities.length}
              </span>{' '}
              场活动进行中 ·{' '}
              <span className="font-mono font-semibold text-white tabular-nums">
                {activeCheckedInCount}
              </span>{' '}
              位志愿者在岗服务 · 已核实累计{' '}
              <span className="font-mono font-semibold text-[#9BDCD1] tabular-nums">
                {(totalVerifiedMinutes / 60).toFixed(2)} 小时
              </span>
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() =>
                featuredActivity
                  ? onOpenKioskForActivity(featuredActivity.id)
                  : onNavigate('kiosk')
              }
              className="inline-flex items-center gap-1.5 rounded-xl bg-white px-4 py-2.5 text-xs font-semibold text-[#0F2622] hover:bg-[#EAF4F2] transition-colors whitespace-nowrap"
            >
              <Monitor className="h-3.5 w-3.5 text-[#0E6B61]" aria-hidden="true" />
              打开现场打卡台
            </button>
            <button
              type="button"
              onClick={() => onNavigate('activities')}
              className="inline-flex items-center gap-1.5 rounded-xl border border-white/25 bg-[#0F2622]/45 px-4 py-2.5 text-xs font-medium text-white backdrop-blur-xs hover:bg-[#0F2622]/70 transition-colors whitespace-nowrap"
            >
              <QrCode className="h-3.5 w-3.5 text-[#9BDCD1]" aria-hidden="true" />
              微信招募与签到码
            </button>
          </div>
        </div>
      </section>

      {/* 4-column flat hairline KPI strip */}
      <section
        aria-label="核心运营指标"
        className="rounded-2xl border border-[#E2E8E5] bg-white shadow-[0_1px_2px_rgba(15,38,34,0.03)]"
      >
        <div className="grid grid-cols-1 divide-y divide-[#E6ECE9] sm:grid-cols-2 sm:divide-y-0 sm:divide-x lg:grid-cols-4">
          <div className="p-6">
            <p className="text-xs font-medium text-[#5A6D66]">已核实累计志愿工时</p>
            <p className="mt-2.5 text-[28px] font-semibold leading-none text-[#12211D]">
              <span className="font-mono tabular-nums">
                {(totalVerifiedMinutes / 60).toFixed(2)}
              </span>
              <span className="ml-1.5 text-sm font-normal text-[#5A6D66]">小时</span>
            </p>
            <p className="mt-2 text-xs text-[#6B7E77]">
              共 <span className="font-mono tabular-nums">{totalVerifiedMinutes}</span> 分钟 · 严格时间差累计
            </p>
          </div>

          <div className="p-6">
            <p className="text-xs font-medium text-[#5A6D66]">当前在岗服务人数</p>
            <p className="mt-2.5 text-[28px] font-semibold leading-none text-amber-700">
              <span className="font-mono tabular-nums">{activeCheckedInCount}</span>
              <span className="ml-1.5 text-sm font-normal text-[#5A6D66]">人</span>
            </p>
            <p className="mt-2 text-xs text-[#6B7E77]">
              进行中活动 <span className="font-mono tabular-nums">{ongoingActivities.length}</span> 场 · 招募中{' '}
              <span className="font-mono tabular-nums">{recruitingActivities.length}</span> 场
            </p>
          </div>

          <div className="p-6">
            <p className="text-xs font-medium text-[#5A6D66]">在册志愿者人数</p>
            <p className="mt-2.5 text-[28px] font-semibold leading-none text-[#12211D]">
              <span className="font-mono tabular-nums">{state.volunteers.length}</span>
              <span className="ml-1.5 text-sm font-normal text-[#5A6D66]">人</span>
            </p>
            <p className="mt-2 text-xs text-[#6B7E77]">
              手机号唯一建档 · 支持现场免登录认领
            </p>
          </div>

          <div className="p-6">
            <p className="text-xs font-medium text-[#5A6D66]">待处理打卡异常</p>
            <p
              className={`mt-2.5 text-[28px] font-semibold leading-none ${
                pendingAnomalies.length > 0 ? 'text-[#C23B2B]' : 'text-[#0E6B61]'
              }`}
            >
              <span className="font-mono tabular-nums">{pendingAnomalies.length}</span>
              <span className="ml-1.5 text-sm font-normal text-[#5A6D66]">条</span>
            </p>
            <div className="mt-2 flex items-center justify-between">
              <span className="text-xs text-[#6B7E77]">
                {pendingAnomalies.length > 0 ? '暂未计入正式工时' : '所有记录已核验结清'}
              </span>
              {pendingAnomalies.length > 0 && (
                <button
                  type="button"
                  onClick={() => onNavigate('anomalies')}
                  className="text-xs font-medium text-[#0E6B61] hover:text-[#0A564E] whitespace-nowrap"
                >
                  去审核
                </button>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* Main 2-column split: Ongoing & Upcoming Activities + Pending Anomaly Queue */}
      <div className="grid grid-cols-1 gap-7 lg:grid-cols-12">
        <section className="lg:col-span-7 rounded-2xl border border-[#E2E8E5] bg-white shadow-[0_1px_2px_rgba(15,38,34,0.03)]">
          <div className="flex items-center justify-between border-b border-[#E6ECE9] px-6 py-4">
            <div>
              <h2 className="text-base font-semibold text-[#12211D]">进行中与即将开展的活动</h2>
              <p className="mt-0.5 text-xs text-[#5A6D66]">
                快速打开微信扫码报名页或启动现场亮码打卡台
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('activities')}
              className="inline-flex items-center gap-1 text-xs font-medium text-[#0E6B61] hover:text-[#0A564E] whitespace-nowrap"
            >
              全部活动
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>

          {ongoingActivities.length === 0 && recruitingActivities.length === 0 ? (
            <div className="px-6 py-12 text-center">
              <p className="text-sm text-[#5A6D66]">当前暂无进行中或待开始的志愿活动</p>
              <button
                type="button"
                onClick={onOpenCreateActivity}
                className="mt-4 inline-flex items-center gap-1.5 rounded-lg bg-[#0E6B61] px-4 py-2 text-sm font-medium text-white hover:bg-[#0A564E] transition-colors"
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
                发布首场社区活动
              </button>
            </div>
          ) : (
            <ul className="divide-y divide-[#EDF2F0]">
              {[...ongoingActivities, ...recruitingActivities].map((act) => {
                const status = getActivityStatus(act, nowMs);
                const regCount = state.registrations.filter(
                  (r) => r.activityId === act.id && r.status === 'registered',
                ).length;
                const activeCount = state.attendance.filter(
                  (r) =>
                    r.activityId === act.id &&
                    evaluateRecordStatus(r, act, nowMs) === 'checked_in',
                ).length;
                const pct = Math.min(100, Math.round((regCount / Math.max(1, act.capacity)) * 100));

                return (
                  <li
                    key={act.id}
                    className="flex flex-col gap-3.5 px-6 py-4.5 sm:flex-row sm:items-center sm:justify-between hover:bg-[#FAFDFC] transition-colors"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[#5A6D66]">
                        <span
                          className={
                            status === 'ongoing'
                              ? 'font-semibold text-amber-700'
                              : 'font-semibold text-[#0E6B61]'
                          }
                        >
                          {status === 'ongoing' ? '进行中' : '招募中'}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>{act.category}</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono tabular-nums text-[#2A3F38]">
                          签到码 {act.checkInCode}
                        </span>
                      </div>
                      <h3 className="mt-1 truncate text-sm font-semibold text-[#12211D]">
                        {act.title}
                      </h3>
                      <p className="mt-1 text-xs text-[#5A6D66]">
                        {act.location} ·{' '}
                        <span className="font-mono tabular-nums">
                          {formatDateTimeShort(act.startTime)}
                        </span>{' '}
                        · 已报名{' '}
                        <span className="font-mono tabular-nums text-[#12211D]">
                          {regCount}/{act.capacity}
                        </span>
                        {status === 'ongoing' && (
                          <>
                            {' '}
                            · 在岗{' '}
                            <span className="font-mono tabular-nums text-amber-700">
                              {activeCount} 人
                            </span>
                          </>
                        )}
                      </p>
                      <div className="mt-2.5 h-1 w-44 max-w-full overflow-hidden rounded-full bg-[#E6ECE9]">
                        <div
                          className="h-full rounded-full bg-[#0E6B61]"
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>

                    <div className="flex shrink-0 items-center gap-2">
                      <button
                        type="button"
                        onClick={() => onOpenScanRegister(act.id)}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-[#DCE4E0] bg-white px-3 py-2 text-xs font-medium text-[#2A3F38] transition-colors hover:border-[#0E6B61] hover:text-[#0E6B61] whitespace-nowrap"
                      >
                        <QrCode className="h-3.5 w-3.5" aria-hidden="true" />
                        扫码报名页
                      </button>
                      <button
                        type="button"
                        onClick={() => onOpenKioskForActivity(act.id)}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-[#DCE4E0] bg-white px-3 py-2 text-xs font-medium text-[#2A3F38] transition-colors hover:border-[#0E6B61] hover:text-[#0E6B61] whitespace-nowrap"
                      >
                        <Monitor className="h-3.5 w-3.5" aria-hidden="true" />
                        现场打卡台
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        {/* Pending Anomalies Watchlist */}
        <section className="lg:col-span-5 rounded-2xl border border-[#E2E8E5] bg-white shadow-[0_1px_2px_rgba(15,38,34,0.03)]">
          <div className="flex items-center justify-between border-b border-[#E6ECE9] px-6 py-4">
            <div>
              <h2 className="text-base font-semibold text-[#12211D]">待核验打卡异常</h2>
              <p className="mt-0.5 text-xs text-[#5A6D66]">
                漏签退或单次超 12 小时记录将在此拦截
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('anomalies')}
              className="inline-flex items-center gap-1 text-xs font-medium text-[#0E6B61] hover:text-[#0A564E] whitespace-nowrap"
            >
              前往补录
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>

          {pendingAnomalies.length === 0 ? (
            <div className="px-6 py-12 text-center">
              <p className="text-sm font-medium text-[#0E6B61]">暂无待处理异常</p>
              <p className="mt-1 text-xs text-[#5A6D66]">
                所有已结束活动的志愿者均已正常签退或完成补录
              </p>
            </div>
          ) : (
            <ul className="divide-y divide-[#EDF2F0]">
              {pendingAnomalies.slice(0, 5).map((rec) => {
                const vol = volunteerMap.get(rec.volunteerId);
                const act = activityMap.get(rec.activityId);
                const effStatus = evaluateRecordStatus(rec, act, nowMs);
                return (
                  <li key={rec.id} className="px-6 py-4 hover:bg-[#FAFDFC] transition-colors">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 text-xs font-medium text-[#C23B2B]">
                          <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                          <span>
                            {effStatus === 'missing_checkout' ? '活动已结束但漏签退' : '打卡跨度超 12 小时'}
                          </span>
                        </div>
                        <p className="mt-1 text-sm font-semibold text-[#12211D]">
                          {vol?.name ?? '未知志愿者'}{' '}
                          <span className="font-mono text-xs font-normal text-[#5A6D66] tabular-nums">
                            {vol?.code} · {vol ? maskPhone(vol.phone) : ''}
                          </span>
                        </p>
                        <p className="mt-0.5 truncate text-xs text-[#4C5F58]">
                          {act?.title ?? '未知活动'}
                        </p>
                        <p className="mt-0.5 font-mono text-xs text-[#6B7E77] tabular-nums">
                          签到于 {formatDateTimeShort(rec.checkInAt)}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => onNavigate('anomalies')}
                        className="shrink-0 rounded-lg border border-[#DCE4E0] bg-white px-3 py-1.5 text-xs font-medium text-[#2A3F38] hover:border-[#0E6B61] hover:text-[#0E6B61] whitespace-nowrap transition-colors"
                      >
                        审核补录
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </div>

      {/* Recent Attendance Ledger */}
      <section className="rounded-2xl border border-[#E2E8E5] bg-white shadow-[0_1px_2px_rgba(15,38,34,0.03)]">
        <div className="flex items-center justify-between border-b border-[#E6ECE9] px-6 py-4">
          <div>
            <h2 className="text-base font-semibold text-[#12211D]">最近签到签退流水</h2>
            <p className="mt-0.5 text-xs text-[#5A6D66]">
              实时记录每次打卡时间戳与有效工作量结算状态
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('workload')}
            className="inline-flex items-center gap-1 text-xs font-medium text-[#0E6B61] hover:text-[#0A564E] whitespace-nowrap"
          >
            查看工时报表
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-[#E6ECE9] bg-[#F7FAF9] text-xs font-medium text-[#5A6D66]">
                <th className="px-6 py-3 whitespace-nowrap">志愿者</th>
                <th className="px-4 py-3 whitespace-nowrap">参与活动</th>
                <th className="px-4 py-3 whitespace-nowrap">签到时间</th>
                <th className="px-4 py-3 whitespace-nowrap">签退时间</th>
                <th className="px-4 py-3 text-right whitespace-nowrap">核定工时</th>
                <th className="px-6 py-3 text-right whitespace-nowrap">状态</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EDF2F0]">
              {recentAttendance.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-6 py-10 text-center text-sm text-[#5A6D66]">
                    暂无打卡记录，请前往「现场打卡台」开始首次签到
                  </td>
                </tr>
              ) : (
                recentAttendance.map((rec) => {
                  const vol = volunteerMap.get(rec.volunteerId);
                  const act = activityMap.get(rec.activityId);
                  const eff = evaluateRecordStatus(rec, act, nowMs);
                  const st = statusText(eff);
                  const initial = vol?.name?.slice(0, 1) ?? '志';
                  return (
                    <tr key={rec.id} className="hover:bg-[#FAFDFC] transition-colors">
                      <td className="px-6 py-3 whitespace-nowrap">
                        <div className="flex items-center gap-2.5">
                          <span
                            aria-hidden="true"
                            className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[#EAF2F0] font-display text-xs font-semibold text-[#0E6B61]"
                          >
                            {initial}
                          </span>
                          <div>
                            <span className="font-medium text-[#12211D]">{vol?.name ?? '—'}</span>
                            <span className="ml-2 font-mono text-xs text-[#6B7E77] tabular-nums">
                              {vol?.code}
                            </span>
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-3 max-w-[260px] truncate text-[#3C524B]">
                        {act?.title ?? '—'}
                      </td>
                      <td className="px-4 py-3 font-mono text-xs text-[#5A6D66] tabular-nums whitespace-nowrap">
                        {formatDateTimeShort(rec.checkInAt)}
                      </td>
                      <td className="px-4 py-3 font-mono text-xs text-[#5A6D66] tabular-nums whitespace-nowrap">
                        {formatDateTimeShort(rec.checkOutAt)}
                      </td>
                      <td className="px-4 py-3 text-right font-mono text-xs text-[#12211D] tabular-nums whitespace-nowrap">
                        {rec.effectiveMinutes > 0
                          ? `${formatHoursLabel(rec.effectiveMinutes)} (${formatDurationZh(rec.effectiveMinutes)})`
                          : '—'}
                      </td>
                      <td className={`px-6 py-3 text-right text-xs whitespace-nowrap ${st.cls}`}>
                        {st.label}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
