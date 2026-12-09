import { useState, type FormEvent } from 'react';
import { AlertTriangle, CheckCircle2, ClipboardCheck, X } from 'lucide-react';
import type { AppState, AttendanceRecord } from '../domain/types';
import {
  calculateDurationMinutes,
  evaluateRecordStatus,
  formatDateTimeShort,
  formatDurationZh,
  formatHoursLabel,
} from '../domain/workload';
import { maskPhone } from '../domain/identity';

const BACKFILL_REASONS = [
  '现场忘签退',
  '手机没电 / 无信号代录',
  '签到或签退时间误操作更正',
  '中老年志愿者线下纸质表补录',
];

function toDateTimeLocal(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

interface AnomaliesViewProps {
  state: AppState;
  nowMs: number;
  onResolveBackfill: (input: {
    recordId: string;
    adjustedCheckOutAt: string;
    operator: string;
    reason: string;
    note?: string;
  }) => { ok: boolean; error?: string };
}

export function AnomaliesView({ state, nowMs, onResolveBackfill }: AnomaliesViewProps) {
  const [editingRecord, setEditingRecord] = useState<AttendanceRecord | null>(null);
  const [checkOutInput, setCheckOutInput] = useState('');
  const [operatorInput, setOperatorInput] = useState('社区管理员');
  const [reasonInput, setReasonInput] = useState(BACKFILL_REASONS[0]);
  const [noteInput, setNoteInput] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  const activityMap = new Map(state.activities.map((a) => [a.id, a]));
  const volunteerMap = new Map(state.volunteers.map((v) => [v.id, v]));

  const pendingRecords = state.attendance.filter((rec) => {
    const eff = evaluateRecordStatus(rec, activityMap.get(rec.activityId), nowMs);
    return eff === 'missing_checkout' || eff === 'overtime_anomaly';
  });

  const auditedRecords = state.attendance
    .filter((rec) => rec.status === 'backfilled' && rec.audit)
    .sort(
      (a, b) =>
        Date.parse(b.audit?.adjustedAt ?? b.checkInAt) -
        Date.parse(a.audit?.adjustedAt ?? a.checkInAt),
    );

  const openBackfillModal = (rec: AttendanceRecord) => {
    const act = activityMap.get(rec.activityId);
    const suggestedEnd =
      act && Date.parse(act.endTime) > Date.parse(rec.checkInAt)
        ? act.endTime
        : new Date(Date.parse(rec.checkInAt) + 2 * 60 * 60 * 1000).toISOString();
    setEditingRecord(rec);
    setCheckOutInput(toDateTimeLocal(suggestedEnd));
    setReasonInput(BACKFILL_REASONS[0]);
    setNoteInput('');
    setErrorMsg('');
  };

  const previewMinutes = editingRecord && checkOutInput
    ? calculateDurationMinutes(editingRecord.checkInAt, checkOutInput)
    : null;

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!editingRecord) return;
    setErrorMsg('');
    const res = onResolveBackfill({
      recordId: editingRecord.id,
      adjustedCheckOutAt: checkOutInput,
      operator: operatorInput,
      reason: reasonInput,
      note: noteInput,
    });
    if (!res.ok) {
      setErrorMsg(res.error ?? '补录提交失败');
      return;
    }
    setEditingRecord(null);
  };

  return (
    <div className="space-y-7">
      {/* Pending Anomalies Queue */}
      <section className="rounded-2xl border border-[#E2E8E5] bg-white shadow-[0_1px_2px_rgba(15,38,34,0.03)]">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E6ECE9] px-6 py-4">
          <div>
            <h2 className="text-base font-semibold text-[#12211D]">
              待处理打卡异常（{pendingRecords.length} 条）
            </h2>
            <p className="mt-0.5 text-xs text-[#5A6D66]">
              超过活动结束 2 小时未签退或单次连续超 12 小时的记录不计入正式工时，需人工核实补录
            </p>
          </div>
        </div>

        {pendingRecords.length === 0 ? (
          <div className="px-6 py-12 text-center">
            <CheckCircle2 className="mx-auto h-8 w-8 text-[#0E6B61]" aria-hidden="true" />
            <p className="mt-3 text-sm font-medium text-[#12211D]">所有异常已处理完毕</p>
            <p className="mt-1 text-xs text-[#5A6D66]">
              当前不存在漏签退或超时异常记录，志愿工时账目清晰完整
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-[#E6ECE9] bg-[#F7FAF9] text-xs font-medium text-[#5A6D66]">
                  <th className="px-6 py-3 whitespace-nowrap">异常类型</th>
                  <th className="px-4 py-3 whitespace-nowrap">志愿者</th>
                  <th className="px-4 py-3 whitespace-nowrap">关联活动</th>
                  <th className="px-4 py-3 whitespace-nowrap">原始签到时间</th>
                  <th className="px-4 py-3 whitespace-nowrap">原始签退时间</th>
                  <th className="px-6 py-3 text-right whitespace-nowrap">审核处理</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EDF2F0]">
                {pendingRecords.map((rec) => {
                  const vol = volunteerMap.get(rec.volunteerId);
                  const act = activityMap.get(rec.activityId);
                  const eff = evaluateRecordStatus(rec, act, nowMs);
                  return (
                    <tr key={rec.id} className="hover:bg-[#FAFDFC] transition-colors">
                      <td className="px-6 py-3.5 whitespace-nowrap">
                        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#C23B2B]">
                          <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                          {eff === 'missing_checkout' ? '漏签退异常' : '超 12 小时异常'}
                        </span>
                      </td>
                      <td className="px-4 py-3.5 whitespace-nowrap">
                        <div className="font-medium text-[#12211D]">
                          {vol?.name ?? '—'}{' '}
                          <span className="font-mono text-xs font-normal text-[#6B7E77]">
                            {vol?.code}
                          </span>
                        </div>
                        <div className="font-mono text-xs text-[#5A6D66] tabular-nums">
                          {vol ? maskPhone(vol.phone) : '—'}
                        </div>
                      </td>
                      <td className="px-4 py-3.5 max-w-[240px]">
                        <p className="truncate font-medium text-[#2A3F38]">{act?.title ?? '—'}</p>
                        <p className="font-mono text-xs text-[#6B7E77] tabular-nums">
                          计划结束：{formatDateTimeShort(act?.endTime ?? null)}
                        </p>
                      </td>
                      <td className="px-4 py-3.5 font-mono text-xs text-[#2A3F38] tabular-nums whitespace-nowrap">
                        {formatDateTimeShort(rec.checkInAt)}
                      </td>
                      <td className="px-4 py-3.5 font-mono text-xs text-[#6B7E77] tabular-nums whitespace-nowrap">
                        {rec.checkOutAt ? formatDateTimeShort(rec.checkOutAt) : '未签退'}
                      </td>
                      <td className="px-6 py-3.5 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => openBackfillModal(rec)}
                          className="inline-flex items-center gap-1.5 rounded-lg bg-[#0E6B61] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#0A564E] transition-colors"
                        >
                          <ClipboardCheck className="h-3.5 w-3.5" aria-hidden="true" />
                          处理补录
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Audit Trail Ledger */}
      <section className="rounded-2xl border border-[#E2E8E5] bg-white shadow-[0_1px_2px_rgba(15,38,34,0.03)]">
        <div className="border-b border-[#E6ECE9] px-6 py-4">
          <h2 className="text-base font-semibold text-[#12211D]">
            已完成补录的审计留痕（{auditedRecords.length} 条）
          </h2>
          <p className="mt-0.5 text-xs text-[#5A6D66]">
            所有人工补录均完整保留审核人、原因与核定工时，保障社区公益台账公信力
          </p>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-[#E6ECE9] bg-[#F7FAF9] text-xs font-medium text-[#5A6D66]">
                <th className="px-6 py-3 whitespace-nowrap">志愿者 / 活动</th>
                <th className="px-4 py-3 whitespace-nowrap">核定起止时间</th>
                <th className="px-4 py-3 text-right whitespace-nowrap">核定有效时长</th>
                <th className="px-4 py-3 whitespace-nowrap">补录原因与说明</th>
                <th className="px-6 py-3 text-right whitespace-nowrap">审核人与时间</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EDF2F0]">
              {auditedRecords.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-6 py-10 text-center text-sm text-[#5A6D66]">
                    暂无历史补录审计记录
                  </td>
                </tr>
              ) : (
                auditedRecords.map((rec) => {
                  const vol = volunteerMap.get(rec.volunteerId);
                  const act = activityMap.get(rec.activityId);
                  return (
                    <tr key={rec.id} className="hover:bg-[#FAFDFC] transition-colors">
                      <td className="px-6 py-3.5">
                        <div className="font-medium text-[#12211D]">
                          {vol?.name ?? '—'}{' '}
                          <span className="font-mono text-xs font-normal text-[#6B7E77]">
                            {vol?.code}
                          </span>
                        </div>
                        <div className="max-w-[240px] truncate text-xs text-[#5A6D66]">
                          {act?.title ?? '—'}
                        </div>
                      </td>
                      <td className="px-4 py-3.5 font-mono text-xs text-[#5A6D66] tabular-nums whitespace-nowrap">
                        <div>起：{formatDateTimeShort(rec.checkInAt)}</div>
                        <div>止：{formatDateTimeShort(rec.checkOutAt)}</div>
                      </td>
                      <td className="px-4 py-3.5 text-right font-mono text-xs font-semibold text-[#0E6B61] tabular-nums whitespace-nowrap">
                        {formatHoursLabel(rec.effectiveMinutes)}
                        <div className="font-normal text-[#6B7E77]">
                          {formatDurationZh(rec.effectiveMinutes)}
                        </div>
                      </td>
                      <td className="px-4 py-3.5 text-xs text-[#3C524B] max-w-[260px]">
                        <div className="font-medium text-[#12211D]">{rec.audit?.reason}</div>
                        {rec.audit?.note && (
                          <div className="mt-0.5 text-[#5A6D66]">{rec.audit.note}</div>
                        )}
                      </td>
                      <td className="px-6 py-3.5 text-right text-xs text-[#5A6D66] whitespace-nowrap">
                        <div className="font-medium text-[#12211D]">{rec.audit?.operator}</div>
                        <div className="font-mono text-[#6B7E77] tabular-nums">
                          {formatDateTimeShort(rec.audit?.adjustedAt ?? null)}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Backfill Modal */}
      {editingRecord && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="backfill-modal-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#0F2622]/50 p-4 backdrop-blur-[1px]"
        >
          <div className="w-full max-w-lg rounded-2xl border border-[#DCE4E0] bg-white shadow-2xl">
            <div className="flex items-center justify-between border-b border-[#E6ECE9] px-6 py-4">
              <div>
                <h2 id="backfill-modal-title" className="text-base font-semibold text-[#12211D]">
                  异常记录核实与补录
                </h2>
                <p className="mt-0.5 text-xs text-[#5A6D66]">
                  {volunteerMap.get(editingRecord.volunteerId)?.name} ·{' '}
                  {activityMap.get(editingRecord.activityId)?.title}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditingRecord(null)}
                aria-label="关闭补录弹窗"
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-[#5A6D66] hover:bg-[#F4F6F5] hover:text-[#12211D]"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="space-y-4 p-6">
              <div className="rounded-xl border border-[#E2E8E5] bg-[#F7FAF9] px-4 py-3 text-xs text-[#5A6D66] space-y-1">
                <div>
                  原始签到时间：
                  <span className="font-mono font-medium text-[#12211D] tabular-nums">
                    {formatDateTimeShort(editingRecord.checkInAt)}
                  </span>
                </div>
                <div>
                  当前预览核定工时：
                  <span className="font-mono font-semibold text-[#0E6B61] tabular-nums">
                    {previewMinutes !== null && previewMinutes > 0
                      ? `${formatHoursLabel(previewMinutes)}（${formatDurationZh(previewMinutes)}）`
                      : '签退时间需晚于签到时间'}
                  </span>
                </div>
              </div>

              {errorMsg && (
                <p
                  role="alert"
                  className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700"
                >
                  {errorMsg}
                </p>
              )}

              <div>
                <label htmlFor="bf-checkout" className="block text-xs font-medium text-[#2A3F38]">
                  核实后的真实签退时间 *
                </label>
                <input
                  id="bf-checkout"
                  type="datetime-local"
                  required
                  value={checkOutInput}
                  onChange={(e) => setCheckOutInput(e.target.value)}
                  className="mt-1.5 w-full rounded-lg border border-[#DCE4E0] px-3 py-2 font-mono text-sm text-[#12211D] tabular-nums focus:border-[#0E6B61] focus:outline-none focus:ring-2 focus:ring-[#0E6B61]/20"
                />
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label htmlFor="bf-reason" className="block text-xs font-medium text-[#2A3F38]">
                    补录原因 *
                  </label>
                  <select
                    id="bf-reason"
                    value={reasonInput}
                    onChange={(e) => setReasonInput(e.target.value)}
                    className="mt-1.5 w-full rounded-lg border border-[#DCE4E0] bg-white px-3 py-2 text-sm text-[#12211D] focus:border-[#0E6B61] focus:outline-none focus:ring-2 focus:ring-[#0E6B61]/20"
                  >
                    {BACKFILL_REASONS.map((r) => (
                      <option key={r} value={r}>
                        {r}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label htmlFor="bf-operator" className="block text-xs font-medium text-[#2A3F38]">
                    审核人 / 网格员姓名 *
                  </label>
                  <input
                    id="bf-operator"
                    type="text"
                    required
                    value={operatorInput}
                    onChange={(e) => setOperatorInput(e.target.value)}
                    className="mt-1.5 w-full rounded-lg border border-[#DCE4E0] px-3 py-2 text-sm text-[#12211D] focus:border-[#0E6B61] focus:outline-none focus:ring-2 focus:ring-[#0E6B61]/20"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="bf-note" className="block text-xs font-medium text-[#2A3F38]">
                  核实凭证备注（选填）
                </label>
                <textarea
                  id="bf-note"
                  rows={2}
                  placeholder="例如：已核对现场合影与组长签到表，确认 16:30 离场"
                  value={noteInput}
                  onChange={(e) => setNoteInput(e.target.value)}
                  className="mt-1.5 w-full rounded-lg border border-[#DCE4E0] px-3 py-2 text-sm text-[#12211D] focus:border-[#0E6B61] focus:outline-none focus:ring-2 focus:ring-[#0E6B61]/20"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setEditingRecord(null)}
                  className="rounded-lg border border-[#DCE4E0] px-4 py-2 text-sm font-medium text-[#2A3F38] hover:bg-[#F4F6F5]"
                >
                  取消
                </button>
                <button
                  type="submit"
                  className="rounded-lg bg-[#0E6B61] px-4 py-2 text-sm font-medium text-white hover:bg-[#0A564E]"
                >
                  确认补录并计入工时
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
