import { useMemo, useState } from 'react';
import { Download, FileSpreadsheet, Search, X } from 'lucide-react';
import type { AppState } from '../domain/types';
import {
  buildAttendanceDetailCsv,
  buildWorkloadSummaryCsv,
  computeVolunteerWorkloads,
  evaluateRecordStatus,
  formatDateTimeShort,
  formatDurationZh,
  formatHoursLabel,
} from '../domain/workload';
import { maskPhone } from '../domain/identity';
import { triggerTextDownload } from '../storage/localStore';

interface WorkloadViewProps {
  state: AppState;
  nowMs: number;
  onNotify: (message: string) => void;
}

export function WorkloadView({ state, nowMs, onNotify }: WorkloadViewProps) {
  const [query, setQuery] = useState('');
  const [activityFilter, setActivityFilter] = useState('all');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [detailVolunteerId, setDetailVolunteerId] = useState<string | null>(null);

  const activityMap = useMemo(
    () => new Map(state.activities.map((a) => [a.id, a])),
    [state.activities],
  );

  const summaries = useMemo(
    () =>
      computeVolunteerWorkloads(state.volunteers, state.activities, state.attendance, {
        activityId: activityFilter,
        startDate: startDate || undefined,
        endDate: endDate || undefined,
        query,
        nowMs,
      }),
    [state.volunteers, state.activities, state.attendance, activityFilter, startDate, endDate, query, nowMs],
  );

  const totalMinutes = summaries.reduce((acc, s) => acc + s.totalMinutes, 0);
  const totalSessions = summaries.reduce((acc, s) => acc + s.validSessionCount, 0);

  const handleExportSummaryCsv = () => {
    const csv = buildWorkloadSummaryCsv(summaries);
    const stamp = new Date().toISOString().slice(0, 10);
    triggerTextDownload(`志愿者工作量汇总_${stamp}.csv`, csv, 'text/csv;charset=utf-8');
    onNotify('已导出志愿者工作量汇总 CSV（UTF-8 BOM，Excel 打开无乱码）');
  };

  const handleExportDetailCsv = () => {
    const csv = buildAttendanceDetailCsv(
      state.attendance,
      state.volunteers,
      state.activities,
      nowMs,
    );
    const stamp = new Date().toISOString().slice(0, 10);
    triggerTextDownload(`志愿打卡明细与审计台账_${stamp}.csv`, csv, 'text/csv;charset=utf-8');
    onNotify('已导出全量签到签退与补录审计明细 CSV');
  };

  const detailSummary = detailVolunteerId
    ? summaries.find((s) => s.volunteer.id === detailVolunteerId)
    : undefined;
  const detailRecords = detailVolunteerId
    ? state.attendance
        .filter((r) => r.volunteerId === detailVolunteerId)
        .sort((a, b) => Date.parse(b.checkInAt) - Date.parse(a.checkInAt))
    : [];

  return (
    <div className="space-y-6">
      {/* Filter & Export Controls */}
      <div className="rounded-2xl border border-[#E2E8E5] bg-white p-5 shadow-[0_1px_2px_rgba(15,38,34,0.03)]">
        <div className="grid grid-cols-1 gap-3 md:grid-cols-12">
          <div className="relative md:col-span-4">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#7A8E86]"
              aria-hidden="true"
            />
            <input
              type="search"
              aria-label="搜索志愿者姓名、编号、手机号或小组"
              placeholder="搜索姓名、编号、手机号或小组..."
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              className="w-full rounded-lg border border-[#DCE4E0] py-2 pl-9 pr-3 text-sm text-[#12211D] placeholder:text-[#869790] focus:border-[#0E6B61] focus:outline-none focus:ring-2 focus:ring-[#0E6B61]/20"
            />
          </div>

          <div className="md:col-span-4">
            <select
              aria-label="按志愿活动筛选"
              value={activityFilter}
              onChange={(e) => setActivityFilter(e.target.value)}
              className="w-full rounded-lg border border-[#DCE4E0] bg-white px-3 py-2 text-sm text-[#12211D] focus:border-[#0E6B61] focus:outline-none focus:ring-2 focus:ring-[#0E6B61]/20"
            >
              <option value="all">全部志愿活动</option>
              {state.activities.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.title}
                </option>
              ))}
            </select>
          </div>

          <div className="md:col-span-2">
            <input
              type="date"
              aria-label="开始日期"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
              className="w-full rounded-lg border border-[#DCE4E0] px-3 py-2 font-mono text-xs text-[#2A3F38] tabular-nums focus:border-[#0E6B61] focus:outline-none"
            />
          </div>

          <div className="md:col-span-2">
            <input
              type="date"
              aria-label="结束日期"
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
              className="w-full rounded-lg border border-[#DCE4E0] px-3 py-2 font-mono text-xs text-[#2A3F38] tabular-nums focus:border-[#0E6B61] focus:outline-none"
            />
          </div>
        </div>

        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-[#EDF2F0] pt-4">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[#5A6D66]">
            <span>
              匹配志愿者{' '}
              <strong className="font-mono text-[#12211D] tabular-nums">{summaries.length}</strong>{' '}
              人
            </span>
            <span aria-hidden="true">·</span>
            <span>
              有效打卡{' '}
              <strong className="font-mono text-[#12211D] tabular-nums">{totalSessions}</strong>{' '}
              次
            </span>
            <span aria-hidden="true">·</span>
            <span>
              严格累计总工时{' '}
              <strong className="font-mono text-[#0E6B61] tabular-nums">
                {formatHoursLabel(totalMinutes)}
              </strong>{' '}
              （<span className="font-mono tabular-nums">{totalMinutes}</span> 分钟）
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleExportSummaryCsv}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#0E6B61] px-3.5 py-2 text-xs font-medium text-white hover:bg-[#0A564E] transition-colors whitespace-nowrap"
            >
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              导出工时汇总 CSV
            </button>
            <button
              type="button"
              onClick={handleExportDetailCsv}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#DCE4E0] bg-white px-3.5 py-2 text-xs font-medium text-[#2A3F38] hover:bg-[#F4F6F5] transition-colors whitespace-nowrap"
            >
              <FileSpreadsheet className="h-3.5 w-3.5" aria-hidden="true" />
              导出打卡明细 CSV
            </button>
          </div>
        </div>
      </div>

      {/* Workload Table */}
      <section className="rounded-2xl border border-[#E2E8E5] bg-white shadow-[0_1px_2px_rgba(15,38,34,0.03)]">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-[#E6ECE9] bg-[#F7FAF9] text-xs font-medium text-[#5A6D66]">
                <th className="px-6 py-3 whitespace-nowrap">志愿者档案</th>
                <th className="px-4 py-3 whitespace-nowrap">所属小组</th>
                <th className="px-4 py-3 text-right whitespace-nowrap">参与活动</th>
                <th className="px-4 py-3 text-right whitespace-nowrap">有效打卡</th>
                <th className="px-4 py-3 text-right whitespace-nowrap">异常待核</th>
                <th className="px-4 py-3 text-right whitespace-nowrap">累计分钟</th>
                <th className="px-4 py-3 text-right whitespace-nowrap">核定工时</th>
                <th className="px-6 py-3 text-right whitespace-nowrap">个人明细</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EDF2F0]">
              {summaries.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-6 py-12 text-center text-sm text-[#5A6D66]">
                    暂无匹配的志愿者工作量数据
                  </td>
                </tr>
              ) : (
                summaries.map((item) => (
                  <tr key={item.volunteer.id} className="hover:bg-[#FAFDFC] transition-colors">
                    <td className="px-6 py-3.5 whitespace-nowrap">
                      <div className="flex items-center gap-2.5">
                        <span
                          aria-hidden="true"
                          className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#EAF2F0] font-display text-xs font-semibold text-[#0E6B61]"
                        >
                          {item.volunteer.name.slice(0, 1)}
                        </span>
                        <div>
                          <div className="font-medium text-[#12211D]">
                            {item.volunteer.name}{' '}
                            <span className="font-mono text-xs font-normal text-[#6B7E77]">
                              {item.volunteer.code}
                            </span>
                          </div>
                          <div className="font-mono text-xs text-[#5A6D66] tabular-nums">
                            {maskPhone(item.volunteer.phone)}
                          </div>
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-3.5 text-xs text-[#5A6D66] whitespace-nowrap">
                      {item.volunteer.communityGroup}
                    </td>
                    <td className="px-4 py-3.5 text-right font-mono text-xs text-[#2A3F38] tabular-nums whitespace-nowrap">
                      {item.activityCount} 场
                    </td>
                    <td className="px-4 py-3.5 text-right font-mono text-xs text-[#2A3F38] tabular-nums whitespace-nowrap">
                      {item.validSessionCount} 次
                      {item.activeSessionCount > 0 && (
                        <span className="ml-1 font-sans text-amber-700">
                          （{item.activeSessionCount} 在岗）
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3.5 text-right font-mono text-xs tabular-nums whitespace-nowrap">
                      <span className={item.anomalyCount > 0 ? 'font-semibold text-[#C23B2B]' : 'text-[#9CB0A8]'}>
                        {item.anomalyCount}
                      </span>
                    </td>
                    <td className="px-4 py-3.5 text-right font-mono text-xs text-[#5A6D66] tabular-nums whitespace-nowrap">
                      {item.totalMinutes} 分
                    </td>
                    <td className="px-4 py-3.5 text-right text-sm font-semibold text-[#0E6B61] whitespace-nowrap">
                      <span className="font-mono tabular-nums">{item.totalHours.toFixed(2)}</span>
                      <span className="ml-1 text-xs font-normal text-[#5A6D66]">小时</span>
                    </td>
                    <td className="px-6 py-3.5 text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => setDetailVolunteerId(item.volunteer.id)}
                        className="text-xs font-medium text-[#0E6B61] hover:text-[#0A564E]"
                      >
                        查看台账
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Personal Service Ledger Modal */}
      {detailSummary && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="vol-detail-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#0F2622]/50 p-4 backdrop-blur-[1px]"
        >
          <div className="flex max-h-[85vh] w-full max-w-2xl flex-col rounded-2xl border border-[#DCE4E0] bg-white shadow-2xl">
            <div className="flex items-center justify-between border-b border-[#E6ECE9] px-6 py-4">
              <div>
                <h2 id="vol-detail-title" className="text-base font-semibold text-[#12211D]">
                  {detailSummary.volunteer.name} · 个人志愿服务台账
                </h2>
                <p className="mt-0.5 text-xs text-[#5A6D66] font-mono tabular-nums">
                  {detailSummary.volunteer.code} · {maskPhone(detailSummary.volunteer.phone)} ·{' '}
                  {detailSummary.volunteer.communityGroup}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setDetailVolunteerId(null)}
                aria-label="关闭个人台账弹窗"
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-[#5A6D66] hover:bg-[#F4F6F5] hover:text-[#12211D]"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            <div className="grid grid-cols-3 divide-x divide-[#E6ECE9] border-b border-[#E6ECE9] bg-[#F7FAF9]">
              <div className="px-5 py-3.5">
                <span className="block text-xs text-[#5A6D66]">已核实总工时</span>
                <span className="font-mono text-lg font-semibold text-[#0E6B61] tabular-nums">
                  {detailSummary.totalHours.toFixed(2)} 小时
                </span>
              </div>
              <div className="px-5 py-3.5">
                <span className="block text-xs text-[#5A6D66]">精确分钟合计</span>
                <span className="font-mono text-lg font-semibold text-[#12211D] tabular-nums">
                  {formatDurationZh(detailSummary.totalMinutes)}
                </span>
              </div>
              <div className="px-5 py-3.5">
                <span className="block text-xs text-[#5A6D66]">有效服务次数</span>
                <span className="font-mono text-lg font-semibold text-[#12211D] tabular-nums">
                  {detailSummary.validSessionCount} 次
                </span>
              </div>
            </div>

            <div className="overflow-y-auto p-6">
              {detailRecords.length === 0 ? (
                <p className="py-8 text-center text-sm text-[#5A6D66]">暂无个人打卡记录</p>
              ) : (
                <ul className="divide-y divide-[#EDF2F0]">
                  {detailRecords.map((rec) => {
                    const act = activityMap.get(rec.activityId);
                    const eff = evaluateRecordStatus(rec, act, nowMs);
                    return (
                      <li key={rec.id} className="py-3.5 first:pt-0 last:pb-0">
                        <div className="flex items-start justify-between gap-3">
                          <div>
                            <p className="text-sm font-medium text-[#12211D]">
                              {act?.title ?? '未知活动'}
                            </p>
                            <p className="mt-0.5 font-mono text-xs text-[#5A6D66] tabular-nums">
                              签到：{formatDateTimeShort(rec.checkInAt)} · 签退：
                              {formatDateTimeShort(rec.checkOutAt)}
                            </p>
                            {rec.audit && (
                              <p className="mt-1 text-xs text-[#0E6B61]">
                                补录留痕：{rec.audit.operator}（{rec.audit.reason}）
                              </p>
                            )}
                          </div>
                          <div className="text-right shrink-0">
                            <p className="font-mono text-sm font-semibold text-[#12211D] tabular-nums">
                              {rec.effectiveMinutes > 0
                                ? formatDurationZh(rec.effectiveMinutes)
                                : '—'}
                            </p>
                            <p
                              className={`text-xs ${
                                eff === 'completed' || eff === 'backfilled'
                                  ? 'text-[#0E6B61]'
                                  : eff === 'checked_in'
                                    ? 'text-amber-700'
                                    : 'text-[#C23B2B]'
                              }`}
                            >
                              {eff === 'completed'
                                ? '正常签退'
                                : eff === 'backfilled'
                                  ? '已补录确认'
                                  : eff === 'checked_in'
                                    ? '服务中'
                                    : '异常待处理'}
                            </p>
                          </div>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
