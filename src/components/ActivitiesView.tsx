import { useState, type FormEvent } from 'react';
import {
  Plus,
  QrCode,
  UserPlus,
  Users,
  Search,
  X,
  Monitor,
  CheckCircle2,
  LogOut,
  Trash2,
} from 'lucide-react';
import type { Activity, ActivityCategory, AppState } from '../domain/types';
import {
  evaluateRecordStatus,
  formatDateTimeShort,
  formatDurationZh,
  getActivityStatus,
} from '../domain/workload';
import { maskPhone } from '../domain/identity';
import { QrCodeBox } from './QrCodeBox';

const CATEGORIES: ActivityCategory[] = [
  '助老助残',
  '环境美化',
  '文化宣讲',
  '秩序引导',
  '便民义诊',
  '应急互助',
];

function toDateTimeLocalValue(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

interface ActivitiesViewProps {
  state: AppState;
  nowMs: number;
  showCreateModal: boolean;
  onCloseCreateModal: () => void;
  onOpenCreateModal: () => void;
  onCreateActivity: (input: {
    title: string;
    category: ActivityCategory;
    location: string;
    description: string;
    startTime: string;
    endTime: string;
    capacity: number;
  }) => { ok: boolean; error?: string };
  onRegisterVolunteer: (input: {
    activityId: string;
    name: string;
    phone: string;
    communityGroup: string;
  }) => { ok: boolean; error?: string; warning?: string };
  onCancelRegistration: (registrationId: string) => void;
  onRefreshCode: (activityId: string) => void;
  onAdminProxyCheckInOut: (activityId: string, volunteerId: string) => void;
  onOpenKioskForActivity: (activityId: string) => void;
  onOpenScanRegister: (activityId: string) => void;
  onOpenScanCheckIn: (activityId: string, code: string) => void;
}

export function ActivitiesView({
  state,
  nowMs,
  showCreateModal,
  onCloseCreateModal,
  onOpenCreateModal,
  onCreateActivity,
  onRegisterVolunteer,
  onCancelRegistration,
  onRefreshCode,
  onAdminProxyCheckInOut,
  onOpenKioskForActivity,
  onOpenScanRegister,
  onOpenScanCheckIn,
}: ActivitiesViewProps) {
  const [statusFilter, setStatusFilter] = useState<'all' | 'ongoing' | 'recruiting' | 'ended'>(
    'all',
  );
  const [searchQuery, setSearchQuery] = useState('');

  // Active modals
  const [qrActivityId, setQrActivityId] = useState<string | null>(null);
  const [qrModalMode, setQrModalMode] = useState<'register' | 'wechat_checkin' | 'checkin'>(
    'register',
  );
  const [regActivityId, setRegActivityId] = useState<string | null>(null);
  const [rosterActivityId, setRosterActivityId] = useState<string | null>(null);

  // Create form state
  const defaultStart = new Date(nowMs + 30 * 60000);
  const defaultEnd = new Date(nowMs + 210 * 60000);
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState<ActivityCategory>('助老助残');
  const [location, setLocation] = useState('');
  const [description, setDescription] = useState('');
  const [startTime, setStartTime] = useState(toDateTimeLocalValue(defaultStart));
  const [endTime, setEndTime] = useState(toDateTimeLocalValue(defaultEnd));
  const [capacity, setCapacity] = useState('15');
  const [createError, setCreateError] = useState('');

  // Registration form state
  const [regName, setRegName] = useState('');
  const [regPhone, setRegPhone] = useState('');
  const [regGroup, setRegGroup] = useState('');
  const [regError, setRegError] = useState('');

  const volunteerMap = new Map(state.volunteers.map((v) => [v.id, v]));

  const filteredActivities = state.activities.filter((act) => {
    const st = getActivityStatus(act, nowMs);
    if (statusFilter !== 'all' && st !== statusFilter) return false;
    const q = searchQuery.trim().toLowerCase();
    if (!q) return true;
    return (
      act.title.toLowerCase().includes(q) ||
      act.location.toLowerCase().includes(q) ||
      act.category.toLowerCase().includes(q) ||
      act.checkInCode.includes(q)
    );
  });

  const handleCreateSubmit = (e: FormEvent) => {
    e.preventDefault();
    setCreateError('');
    const result = onCreateActivity({
      title,
      category,
      location,
      description,
      startTime,
      endTime,
      capacity: Number.parseInt(capacity, 10),
    });
    if (!result.ok) {
      setCreateError(result.error ?? '创建失败，请检查表单');
      return;
    }
    setTitle('');
    setLocation('');
    setDescription('');
    setCapacity('15');
    onCloseCreateModal();
  };

  const handleRegisterSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!regActivityId) return;
    setRegError('');
    const result = onRegisterVolunteer({
      activityId: regActivityId,
      name: regName,
      phone: regPhone,
      communityGroup: regGroup,
    });
    if (!result.ok) {
      setRegError(result.error ?? '报名失败');
      return;
    }
    setRegName('');
    setRegPhone('');
    setRegGroup('');
    setRegActivityId(null);
  };

  const qrActivity: Activity | undefined = qrActivityId
    ? state.activities.find((a) => a.id === qrActivityId)
    : undefined;

  const regActivity: Activity | undefined = regActivityId
    ? state.activities.find((a) => a.id === regActivityId)
    : undefined;

  const rosterActivity: Activity | undefined = rosterActivityId
    ? state.activities.find((a) => a.id === rosterActivityId)
    : undefined;

  return (
    <div className="space-y-6">
      {/* Toolbar: Segmented status filter + Search */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div
          role="tablist"
          aria-label="活动状态筛选"
          className="inline-flex items-center gap-1 rounded-xl bg-[#E7EEEC] p-1 self-start"
        >
          {(
            [
              { key: 'all', label: '全部活动' },
              { key: 'ongoing', label: '进行中' },
              { key: 'recruiting', label: '招募中' },
              { key: 'ended', label: '已结束' },
            ] as const
          ).map((item) => (
            <button
              key={item.key}
              type="button"
              role="tab"
              aria-selected={statusFilter === item.key}
              onClick={() => setStatusFilter(item.key)}
              className={`rounded-lg px-3.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                statusFilter === item.key
                  ? 'bg-white text-[#12211D] shadow-xs'
                  : 'text-[#5A6D66] hover:text-[#12211D]'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        <div className="relative w-full sm:w-72">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#7A8E86]"
            aria-hidden="true"
          />
          <input
            type="search"
            aria-label="搜索活动名称、地点或签到码"
            placeholder="搜索活动名称、地点或签到码..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full rounded-xl border border-[#DCE4E0] bg-white py-2 pl-9 pr-3 text-sm text-[#12211D] placeholder:text-[#869790] focus:border-[#0E6B61] focus:outline-none focus:ring-2 focus:ring-[#0E6B61]/20"
          />
        </div>
      </div>

      {/* Activities List */}
      {filteredActivities.length === 0 ? (
        <div className="rounded-2xl border border-[#E2E8E5] bg-white px-6 py-16 text-center">
          <p className="text-sm font-medium text-[#12211D]">没有符合条件的志愿活动</p>
          <p className="mt-1 text-xs text-[#5A6D66]">
            可以调整筛选条件，或点击下方按钮立即发布新活动
          </p>
          <button
            type="button"
            onClick={onOpenCreateModal}
            className="mt-5 inline-flex items-center gap-1.5 rounded-lg bg-[#0E6B61] px-4 py-2 text-sm font-medium text-white hover:bg-[#0A564E] transition-colors"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            新建志愿活动
          </button>
        </div>
      ) : (
        <div className="rounded-2xl border border-[#E2E8E5] bg-white divide-y divide-[#EDF2F0] shadow-[0_1px_2px_rgba(15,38,34,0.03)]">
          {filteredActivities.map((act) => {
            const st = getActivityStatus(act, nowMs);
            const activeRegs = state.registrations.filter(
              (r) => r.activityId === act.id && r.status === 'registered',
            );
            const attRecords = state.attendance.filter((r) => r.activityId === act.id);
            const checkedInNow = attRecords.filter(
              (r) => evaluateRecordStatus(r, act, nowMs) === 'checked_in',
            ).length;
            const completedCount = attRecords.filter((r) => {
              const es = evaluateRecordStatus(r, act, nowMs);
              return es === 'completed' || es === 'backfilled';
            }).length;

            const statusLabel =
              st === 'ongoing' ? '进行中' : st === 'recruiting' ? '招募中' : '已结束';
            const statusColor =
              st === 'ongoing'
                ? 'text-amber-700'
                : st === 'recruiting'
                  ? 'text-[#0E6B61]'
                  : 'text-[#6B7E77]';
            const pct = Math.min(100, Math.round((activeRegs.length / Math.max(1, act.capacity)) * 100));

            return (
              <article key={act.id} className="p-6 hover:bg-[#FAFDFC] transition-colors">
                <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[#5A6D66]">
                      <span className={`font-semibold ${statusColor}`}>{statusLabel}</span>
                      <span aria-hidden="true">·</span>
                      <span>{act.category}</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums">
                        {formatDateTimeShort(act.startTime)} 至 {formatDateTimeShort(act.endTime)}
                      </span>
                    </div>

                    <h3 className="mt-1.5 text-base font-semibold text-[#12211D]">{act.title}</h3>
                    <p className="mt-1 text-sm text-[#4C5F58] leading-relaxed">{act.description}</p>

                    <div className="mt-3 flex flex-wrap items-center gap-x-3.5 gap-y-1.5 text-xs text-[#5A6D66]">
                      <span>地点：{act.location}</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums">
                        报名 {activeRegs.length}/{act.capacity} 人
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums">
                        在岗 {checkedInNow} 人 / 已结算 {completedCount} 人次
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums text-[#12211D] font-medium">
                        签到码 {act.checkInCode}
                      </span>
                    </div>

                    <div className="mt-2.5 h-1 w-48 max-w-full overflow-hidden rounded-full bg-[#E6ECE9]">
                      <div
                        className={`h-full rounded-full ${st === 'ended' ? 'bg-[#9CB0A8]' : 'bg-[#0E6B61]'}`}
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>

                  {/* Single-line crisp action buttons */}
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {st !== 'ended' && (
                      <>
                        <button
                          type="button"
                          onClick={() => {
                            setQrModalMode('register');
                            setQrActivityId(act.id);
                          }}
                          className="inline-flex items-center gap-1.5 rounded-lg bg-[#0E6B61] px-3.5 py-2 text-xs font-medium text-white hover:bg-[#0A564E] transition-colors whitespace-nowrap"
                        >
                          <QrCode className="h-3.5 w-3.5" aria-hidden="true" />
                          微信报名二维码
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setRegError('');
                            setRegActivityId(act.id);
                          }}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-[#DCE4E0] bg-white px-3 py-2 text-xs font-medium text-[#2A3F38] hover:bg-[#F4F6F5] transition-colors whitespace-nowrap"
                        >
                          <UserPlus className="h-3.5 w-3.5" aria-hidden="true" />
                          直接报名
                        </button>
                      </>
                    )}

                    <button
                      type="button"
                      onClick={() => {
                        setQrModalMode('wechat_checkin');
                        setQrActivityId(act.id);
                      }}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-[#DCE4E0] bg-white px-3 py-2 text-xs font-medium text-[#2A3F38] hover:bg-[#F4F6F5] transition-colors whitespace-nowrap"
                    >
                      <QrCode className="h-3.5 w-3.5" aria-hidden="true" />
                      群签到码
                    </button>

                    <button
                      type="button"
                      onClick={() => setRosterActivityId(act.id)}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-[#DCE4E0] bg-white px-3 py-2 text-xs font-medium text-[#2A3F38] hover:bg-[#F4F6F5] transition-colors whitespace-nowrap"
                    >
                      <Users className="h-3.5 w-3.5" aria-hidden="true" />
                      名单与代签 ({activeRegs.length})
                    </button>

                    {st !== 'ended' && (
                      <button
                        type="button"
                        onClick={() => onOpenKioskForActivity(act.id)}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-[#DCE4E0] bg-white px-3 py-2 text-xs font-medium text-[#2A3F38] hover:border-[#0E6B61] hover:text-[#0E6B61] transition-colors whitespace-nowrap"
                      >
                        <Monitor className="h-3.5 w-3.5" aria-hidden="true" />
                        去打卡台
                      </button>
                    )}
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Modal 1: Create New Activity */}
      {showCreateModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="create-activity-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#0F2622]/50 p-4 backdrop-blur-[1px]"
        >
          <div className="w-full max-w-lg rounded-2xl border border-[#DCE4E0] bg-white shadow-2xl">
            <div className="flex items-center justify-between border-b border-[#E6ECE9] px-6 py-4">
              <h2 id="create-activity-title" className="text-base font-semibold text-[#12211D]">
                新建社区志愿活动
              </h2>
              <button
                type="button"
                onClick={onCloseCreateModal}
                aria-label="关闭新建活动弹窗"
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-[#5A6D66] hover:bg-[#F4F6F5] hover:text-[#12211D]"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            <form onSubmit={handleCreateSubmit} className="space-y-4 p-6">
              {createError && (
                <p
                  role="alert"
                  className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700"
                >
                  {createError}
                </p>
              )}

              <div>
                <label htmlFor="act-title" className="block text-xs font-medium text-[#2A3F38]">
                  活动名称 *
                </label>
                <input
                  id="act-title"
                  type="text"
                  required
                  placeholder="例如：社区周末银龄义剪与陪伴服务"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  className="mt-1.5 w-full rounded-lg border border-[#DCE4E0] px-3 py-2 text-sm text-[#12211D] focus:border-[#0E6B61] focus:outline-none focus:ring-2 focus:ring-[#0E6B61]/20"
                />
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label htmlFor="act-category" className="block text-xs font-medium text-[#2A3F38]">
                    服务分类
                  </label>
                  <select
                    id="act-category"
                    value={category}
                    onChange={(e) => setCategory(e.target.value as ActivityCategory)}
                    className="mt-1.5 w-full rounded-lg border border-[#DCE4E0] bg-white px-3 py-2 text-sm text-[#12211D] focus:border-[#0E6B61] focus:outline-none focus:ring-2 focus:ring-[#0E6B61]/20"
                  >
                    {CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label htmlFor="act-capacity" className="block text-xs font-medium text-[#2A3F38]">
                    招募人数上限 *
                  </label>
                  <input
                    id="act-capacity"
                    type="number"
                    min={1}
                    max={500}
                    required
                    value={capacity}
                    onChange={(e) => setCapacity(e.target.value)}
                    className="mt-1.5 w-full rounded-lg border border-[#DCE4E0] px-3 py-2 font-mono text-sm text-[#12211D] tabular-nums focus:border-[#0E6B61] focus:outline-none focus:ring-2 focus:ring-[#0E6B61]/20"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="act-location" className="block text-xs font-medium text-[#2A3F38]">
                  服务地点 *
                </label>
                <input
                  id="act-location"
                  type="text"
                  required
                  placeholder="例如：翠湖社区党群服务中心一楼"
                  value={location}
                  onChange={(e) => setLocation(e.target.value)}
                  className="mt-1.5 w-full rounded-lg border border-[#DCE4E0] px-3 py-2 text-sm text-[#12211D] focus:border-[#0E6B61] focus:outline-none focus:ring-2 focus:ring-[#0E6B61]/20"
                />
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label htmlFor="act-start" className="block text-xs font-medium text-[#2A3F38]">
                    开始时间 *
                  </label>
                  <input
                    id="act-start"
                    type="datetime-local"
                    required
                    value={startTime}
                    onChange={(e) => setStartTime(e.target.value)}
                    className="mt-1.5 w-full rounded-lg border border-[#DCE4E0] px-3 py-2 font-mono text-xs text-[#12211D] tabular-nums focus:border-[#0E6B61] focus:outline-none focus:ring-2 focus:ring-[#0E6B61]/20"
                  />
                </div>
                <div>
                  <label htmlFor="act-end" className="block text-xs font-medium text-[#2A3F38]">
                    结束时间 *
                  </label>
                  <input
                    id="act-end"
                    type="datetime-local"
                    required
                    value={endTime}
                    onChange={(e) => setEndTime(e.target.value)}
                    className="mt-1.5 w-full rounded-lg border border-[#DCE4E0] px-3 py-2 font-mono text-xs text-[#12211D] tabular-nums focus:border-[#0E6B61] focus:outline-none focus:ring-2 focus:ring-[#0E6B61]/20"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="act-desc" className="block text-xs font-medium text-[#2A3F38]">
                  服务内容与注意事项
                </label>
                <textarea
                  id="act-desc"
                  rows={3}
                  placeholder="简要描述岗位职责、签到注意事项..."
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  className="mt-1.5 w-full rounded-lg border border-[#DCE4E0] px-3 py-2 text-sm text-[#12211D] focus:border-[#0E6B61] focus:outline-none focus:ring-2 focus:ring-[#0E6B61]/20"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={onCloseCreateModal}
                  className="rounded-lg border border-[#DCE4E0] px-4 py-2 text-sm font-medium text-[#2A3F38] hover:bg-[#F4F6F5]"
                >
                  取消
                </button>
                <button
                  type="submit"
                  className="rounded-lg bg-[#0E6B61] px-4 py-2 text-sm font-medium text-white hover:bg-[#0A564E]"
                >
                  发布并生成签到码
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal 2: No-Login Volunteer Registration */}
      {regActivity && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="reg-modal-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#0F2622]/50 p-4 backdrop-blur-[1px]"
        >
          <div className="w-full max-w-md rounded-2xl border border-[#DCE4E0] bg-white shadow-2xl">
            <div className="flex items-center justify-between border-b border-[#E6ECE9] px-6 py-4">
              <div>
                <h2 id="reg-modal-title" className="text-base font-semibold text-[#12211D]">
                  免登录快捷报名
                </h2>
                <p className="mt-0.5 text-xs text-[#5A6D66]">{regActivity.title}</p>
              </div>
              <button
                type="button"
                onClick={() => setRegActivityId(null)}
                aria-label="关闭报名弹窗"
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-[#5A6D66] hover:bg-[#F4F6F5] hover:text-[#12211D]"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            <form onSubmit={handleRegisterSubmit} className="space-y-4 p-6">
              <p className="rounded-xl border border-[#E2E8E5] bg-[#F7FAF9] px-3.5 py-2.5 text-xs text-[#5A6D66]">
                系统以 11 位手机号作为志愿者唯一身份识别键：老志愿者自动关联历史工时档案，新志愿者自动生成专属编号。
              </p>

              {regError && (
                <p
                  role="alert"
                  className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700"
                >
                  {regError}
                </p>
              )}

              <div>
                <label htmlFor="reg-name" className="block text-xs font-medium text-[#2A3F38]">
                  志愿者姓名 *
                </label>
                <input
                  id="reg-name"
                  type="text"
                  required
                  placeholder="请输入真实姓名"
                  value={regName}
                  onChange={(e) => setRegName(e.target.value)}
                  className="mt-1.5 w-full rounded-lg border border-[#DCE4E0] px-3 py-2 text-sm text-[#12211D] focus:border-[#0E6B61] focus:outline-none focus:ring-2 focus:ring-[#0E6B61]/20"
                />
              </div>

              <div>
                <label htmlFor="reg-phone" className="block text-xs font-medium text-[#2A3F38]">
                  11 位手机号（用于现场打卡认领）*
                </label>
                <input
                  id="reg-phone"
                  type="tel"
                  required
                  placeholder="例如：13912345678"
                  value={regPhone}
                  onChange={(e) => setRegPhone(e.target.value)}
                  className="mt-1.5 w-full rounded-lg border border-[#DCE4E0] px-3 py-2 font-mono text-sm text-[#12211D] tabular-nums focus:border-[#0E6B61] focus:outline-none focus:ring-2 focus:ring-[#0E6B61]/20"
                />
              </div>

              <div>
                <label htmlFor="reg-group" className="block text-xs font-medium text-[#2A3F38]">
                  所属小区 / 志愿小队（选填）
                </label>
                <input
                  id="reg-group"
                  type="text"
                  placeholder="例如：翠湖苑银龄互助队"
                  value={regGroup}
                  onChange={(e) => setRegGroup(e.target.value)}
                  className="mt-1.5 w-full rounded-lg border border-[#DCE4E0] px-3 py-2 text-sm text-[#12211D] focus:border-[#0E6B61] focus:outline-none focus:ring-2 focus:ring-[#0E6B61]/20"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setRegActivityId(null)}
                  className="rounded-lg border border-[#DCE4E0] px-4 py-2 text-sm font-medium text-[#2A3F38] hover:bg-[#F4F6F5]"
                >
                  取消
                </button>
                <button
                  type="submit"
                  className="rounded-lg bg-[#0E6B61] px-4 py-2 text-sm font-medium text-white hover:bg-[#0A564E]"
                >
                  确认报名
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal 3: Three-Purpose QR Code (WeChat Registration + WeChat Group Check-in + On-Site Check-in) */}
      {qrActivity && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="qr-modal-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#0F2622]/50 p-4 backdrop-blur-[1px]"
        >
          <div className="w-full max-w-lg rounded-2xl border border-[#DCE4E0] bg-white shadow-2xl">
            <div className="flex items-center justify-between border-b border-[#E6ECE9] px-6 py-4">
              <div className="min-w-0 pr-2">
                <h2 id="qr-modal-title" className="text-base font-semibold text-[#12211D]">
                  {qrModalMode === 'register'
                    ? '微信扫码报名二维码'
                    : qrModalMode === 'wechat_checkin'
                      ? '微信群发签到二维码'
                      : '现场亮码签到与核验码'}
                </h2>
                <p className="mt-0.5 truncate text-xs text-[#5A6D66]">{qrActivity.title}</p>
              </div>
              <button
                type="button"
                onClick={() => setQrActivityId(null)}
                aria-label="关闭二维码弹窗"
                className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-[#5A6D66] hover:bg-[#F4F6F5] hover:text-[#12211D]"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
            <div className="p-6">
              <div
                role="tablist"
                aria-label="二维码用途切换"
                className="mb-5 grid grid-cols-3 gap-1 rounded-xl bg-[#EDF2F0] p-1"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={qrModalMode === 'register'}
                  onClick={() => setQrModalMode('register')}
                  className={`rounded-lg px-2 py-2 text-xs font-medium transition-colors whitespace-nowrap ${
                    qrModalMode === 'register'
                      ? 'bg-white text-[#12211D] shadow-xs'
                      : 'text-[#5A6D66] hover:text-[#12211D]'
                  }`}
                >
                  微信报名码
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={qrModalMode === 'wechat_checkin'}
                  onClick={() => setQrModalMode('wechat_checkin')}
                  className={`rounded-lg px-2 py-2 text-xs font-medium transition-colors whitespace-nowrap ${
                    qrModalMode === 'wechat_checkin'
                      ? 'bg-white text-[#12211D] shadow-xs'
                      : 'text-[#5A6D66] hover:text-[#12211D]'
                  }`}
                >
                  群发签到码
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={qrModalMode === 'checkin'}
                  onClick={() => setQrModalMode('checkin')}
                  className={`rounded-lg px-2 py-2 text-xs font-medium transition-colors whitespace-nowrap ${
                    qrModalMode === 'checkin'
                      ? 'bg-white text-[#12211D] shadow-xs'
                      : 'text-[#5A6D66] hover:text-[#12211D]'
                  }`}
                >
                  现场亮码
                </button>
              </div>

              <QrCodeBox
                activity={qrActivity}
                mode={qrModalMode}
                onRefreshCode={onRefreshCode}
                onSimulateScan={(id) => {
                  const code = qrActivity.checkInCode;
                  setQrActivityId(null);
                  if (qrModalMode === 'register') {
                    onOpenScanRegister(id);
                  } else {
                    onOpenScanCheckIn(id, code);
                  }
                }}
              />

              <div className="mt-6 flex items-center justify-between border-t border-[#EDF2F0] pt-4">
                <button
                  type="button"
                  onClick={() => {
                    const id = qrActivity.id;
                    setQrActivityId(null);
                    onOpenKioskForActivity(id);
                  }}
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-[#0E6B61] hover:text-[#0A564E]"
                >
                  <Monitor className="h-3.5 w-3.5" aria-hidden="true" />
                  在现场打卡大屏展示
                </button>
                <button
                  type="button"
                  onClick={() => setQrActivityId(null)}
                  className="rounded-lg border border-[#DCE4E0] px-3.5 py-1.5 text-xs font-medium text-[#2A3F38] hover:bg-[#F4F6F5]"
                >
                  完成
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Modal 4: Activity Roster & Admin Proxy Check-In / Check-Out */}
      {rosterActivity && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="roster-modal-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#0F2622]/50 p-4 backdrop-blur-[1px]"
        >
          <div className="flex max-h-[85vh] w-full max-w-2xl flex-col rounded-2xl border border-[#DCE4E0] bg-white shadow-2xl">
            <div className="flex items-center justify-between border-b border-[#E6ECE9] px-6 py-4">
              <div className="min-w-0 pr-2">
                <h2 id="roster-modal-title" className="text-base font-semibold text-[#12211D]">
                  活动名单与管理员现场代签
                </h2>
                <p className="mt-0.5 truncate text-xs text-[#5A6D66]">
                  {rosterActivity.title} · 便于协助中老年志愿者快速完成签到或签退
                </p>
              </div>
              <button
                type="button"
                onClick={() => setRosterActivityId(null)}
                aria-label="关闭活动名单弹窗"
                className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-[#5A6D66] hover:bg-[#F4F6F5] hover:text-[#12211D]"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            <div className="overflow-y-auto p-6">
              {(() => {
                const regs = state.registrations.filter(
                  (r) => r.activityId === rosterActivity.id && r.status === 'registered',
                );
                if (regs.length === 0) {
                  return (
                    <p className="py-8 text-center text-sm text-[#5A6D66]">
                      本场活动暂无已报名志愿者
                    </p>
                  );
                }
                return (
                  <table className="w-full text-left text-sm">
                    <thead>
                      <tr className="border-b border-[#E6ECE9] text-xs font-medium text-[#5A6D66]">
                        <th className="pb-2.5">志愿者</th>
                        <th className="pb-2.5">手机号</th>
                        <th className="pb-2.5">当前状态</th>
                        <th className="pb-2.5 text-right">现场代操作</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#EDF2F0]">
                      {regs.map((reg) => {
                        const vol = volunteerMap.get(reg.volunteerId);
                        if (!vol) return null;
                        const volAtt = state.attendance.filter(
                          (a) =>
                            a.activityId === rosterActivity.id && a.volunteerId === vol.id,
                        );
                        const openRec = volAtt.find(
                          (a) => a.checkOutAt === null && a.status === 'checked_in',
                        );
                        const totalMins = volAtt.reduce(
                          (sum, r) =>
                            r.status === 'completed' || r.status === 'backfilled'
                              ? sum + r.effectiveMinutes
                              : sum,
                          0,
                        );
                        const hasAnyAtt = volAtt.length > 0;

                        return (
                          <tr key={reg.id}>
                            <td className="py-3">
                              <div className="font-medium text-[#12211D]">
                                {vol.name}{' '}
                                <span className="font-mono text-xs font-normal text-[#5A6D66]">
                                  {vol.code}
                                </span>
                              </div>
                              <div className="text-xs text-[#6B7E77]">
                                {vol.communityGroup} ·{' '}
                                {reg.channel === 'walk_in' ? '现场补报' : '提前报名'}
                              </div>
                            </td>
                            <td className="py-3 font-mono text-xs text-[#5A6D66] tabular-nums">
                              {maskPhone(vol.phone)}
                            </td>
                            <td className="py-3 text-xs">
                              {openRec ? (
                                <span className="font-medium text-amber-700">
                                  服务中（{formatDateTimeShort(openRec.checkInAt).slice(11)} 签到）
                                </span>
                              ) : totalMins > 0 ? (
                                <span className="text-[#0E6B61] font-mono tabular-nums">
                                  已结算 {formatDurationZh(totalMins)}
                                </span>
                              ) : (
                                <span className="text-[#6B7E77]">未签到</span>
                              )}
                            </td>
                            <td className="py-3 text-right whitespace-nowrap">
                              <div className="inline-flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() =>
                                    onAdminProxyCheckInOut(rosterActivity.id, vol.id)
                                  }
                                  className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-medium transition-colors ${
                                    openRec
                                      ? 'bg-amber-600 text-white hover:bg-amber-700'
                                      : 'bg-[#0E6B61] text-white hover:bg-[#0A564E]'
                                  }`}
                                >
                                  {openRec ? (
                                    <>
                                      <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                                      代签退
                                    </>
                                  ) : (
                                    <>
                                      <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                                      代签到
                                    </>
                                  )}
                                </button>
                                {!hasAnyAtt && (
                                  <button
                                    type="button"
                                    onClick={() => onCancelRegistration(reg.id)}
                                    aria-label={`取消 ${vol.name} 的报名`}
                                    className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[#DCE4E0] text-[#5A6D66] hover:bg-red-50 hover:text-red-600"
                                  >
                                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                                  </button>
                                )}
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                );
              })()}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
