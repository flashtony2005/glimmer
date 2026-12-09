import { useState, type FormEvent } from 'react';
import {
  ArrowLeft,
  CalendarDays,
  Check,
  CheckCircle2,
  Copy,
  MapPin,
  Monitor,
  UserPlus,
  Users,
} from 'lucide-react';
import type { Activity, AppState, Volunteer } from '../domain/types';
import { formatDateTimeShort, getActivityStatus } from '../domain/workload';
import { maskPhone } from '../domain/identity';

interface ScanRegisterPageProps {
  state: AppState;
  activityId: string;
  nowMs: number;
  onSubmitRegister: (input: {
    activityId: string;
    name: string;
    phone: string;
    communityGroup: string;
  }) => {
    ok: boolean;
    error?: string;
    warning?: string;
    volunteer?: Volunteer;
    isReturning?: boolean;
  };
  onBackToWorkspace: () => void;
  onGoToKiosk: (activityId: string) => void;
}

export function ScanRegisterPage({
  state,
  activityId,
  nowMs,
  onSubmitRegister,
  onBackToWorkspace,
  onGoToKiosk,
}: ScanRegisterPageProps) {
  const activity: Activity | undefined = state.activities.find((a) => a.id === activityId);

  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [communityGroup, setCommunityGroup] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [copiedReceipt, setCopiedReceipt] = useState(false);
  const [successInfo, setSuccessInfo] = useState<{
    volunteer: Volunteer;
    isReturning: boolean;
    warning?: string;
  } | null>(null);

  if (!activity) {
    return (
      <div className="min-h-screen bg-[#F4F6F5] px-4 py-12">
        <div className="mx-auto max-w-md rounded-2xl border border-[#E2E8E5] bg-white p-8 text-center">
          <h1 className="text-lg font-semibold text-[#12211D]">未找到对应的志愿活动</h1>
          <p className="mt-2 text-sm text-[#5A6D66]">
            该报名二维码可能已过期，或活动数据尚未同步到当前浏览器。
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
  const activeCount = state.registrations.filter(
    (r) => r.activityId === activity.id && r.status === 'registered',
  ).length;
  const remainingSpots = Math.max(0, activity.capacity - activeCount);
  const fillPercent = Math.min(100, Math.round((activeCount / Math.max(1, activity.capacity)) * 100));
  const isClosed = status === 'ended' || remainingSpots === 0;

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    const res = onSubmitRegister({
      activityId: activity.id,
      name,
      phone,
      communityGroup,
    });
    if (!res.ok || !res.volunteer) {
      setErrorMsg(res.error ?? '报名提交失败，请核对信息');
      return;
    }
    setSuccessInfo({
      volunteer: res.volunteer,
      isReturning: Boolean(res.isReturning),
      warning: res.warning,
    });
    setCopiedReceipt(false);
    setName('');
    setPhone('');
    setCommunityGroup('');
  };

  return (
    <div className="min-h-screen bg-[#F4F6F5] text-[#12211D]">
      {/* Compact Mobile-First Header */}
      <header className="border-b border-[#E2E8E5] bg-white/95 backdrop-blur-xs">
        <div className="mx-auto flex h-14 max-w-xl items-center justify-between px-4">
          <span className="font-display text-base font-bold tracking-tight text-[#0F2622] whitespace-nowrap">
            邻里微光 · 扫码报名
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
        {/* Editorial Activity Overview Card */}
        <section className="overflow-hidden rounded-2xl border border-[#E2E8E5] bg-white shadow-[0_1px_3px_rgba(15,38,34,0.04)]">
          <div className="relative h-28 w-full bg-[#102A25]">
            <img
              src="/src/assets/images/banner_wechat_civic_1796797734689.jpg"
              alt="社区志愿招募视觉背景"
              referrerPolicy="no-referrer"
              className="h-full w-full object-cover"
              onError={(e) => {
                e.currentTarget.style.display = 'none';
              }}
            />
            <div className="absolute inset-0 bg-gradient-to-t from-[#0F2622]/85 via-[#0F2622]/35 to-transparent" />
            <div className="absolute bottom-3.5 left-5 right-5 flex items-center justify-between text-xs text-[#E5F2EE]">
              <span>
                {status === 'ongoing' ? '进行中' : status === 'recruiting' ? '招募中' : '已结束'} ·{' '}
                {activity.category}
              </span>
              <span className="font-mono tabular-nums text-[#A7E6DA]">
                剩余 {remainingSpots} 名额
              </span>
            </div>
          </div>

          <div className="p-5 sm:p-6">
            <h1 className="text-xl font-bold leading-snug text-[#12211D]">{activity.title}</h1>
            <p className="mt-2 text-sm leading-relaxed text-[#5A6D66]">{activity.description}</p>

            <dl className="mt-4 space-y-2 border-t border-[#EDF2F0] pt-4 text-xs text-[#5A6D66]">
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
              <div className="space-y-1.5">
                <div className="flex items-center gap-2">
                  <Users className="h-4 w-4 shrink-0 text-[#0E6B61]/70" aria-hidden="true" />
                  <dd>
                    已报名{' '}
                    <span className="font-mono font-semibold text-[#12211D] tabular-nums">
                      {activeCount}/{activity.capacity}
                    </span>{' '}
                    人 · 剩余{' '}
                    <span className="font-mono font-semibold text-[#0E6B61] tabular-nums">
                      {remainingSpots}
                    </span>{' '}
                    个名额
                  </dd>
                </div>
                <div className="h-1 w-full overflow-hidden rounded-full bg-[#E6ECE9]">
                  <div
                    className="h-full rounded-full bg-[#0E6B61] transition-all duration-300"
                    style={{ width: `${fillPercent}%` }}
                  />
                </div>
              </div>
            </dl>
          </div>
        </section>

        {/* Registration Receipt OR Registration Form */}
        {successInfo ? (
          <section
            role="status"
            data-testid="scan-register-receipt"
            className="rounded-2xl border border-[#B9DDD5] bg-white p-6 space-y-5 shadow-[0_1px_3px_rgba(15,38,34,0.04)]"
          >
            <div className="flex items-start gap-3">
              <CheckCircle2 className="mt-0.5 h-6 w-6 shrink-0 text-[#0E6B61]" aria-hidden="true" />
              <div>
                <h2 className="text-lg font-semibold text-[#12211D]">志愿活动报名成功</h2>
                <p className="mt-1 text-xs text-[#5A6D66]">
                  {successInfo.isReturning
                    ? '已自动识别您的老志愿者档案，本次服务工时将累计至同一档案。'
                    : '已为您自动创建社区志愿者档案并分配专属编号，到场后凭手机号后 4 位或姓名即可自助签到。'}
                </p>
              </div>
            </div>

            {successInfo.warning && (
              <p className="rounded-lg border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-800">
                {successInfo.warning}
              </p>
            )}

            <div className="grid grid-cols-2 gap-3.5 rounded-xl border border-[#E2E8E5] bg-[#F7FAF9] p-4 text-xs">
              <div>
                <span className="block text-[#5A6D66]">志愿者姓名</span>
                <span className="mt-0.5 block text-sm font-semibold text-[#12211D]">
                  {successInfo.volunteer.name}
                </span>
              </div>
              <div>
                <span className="block text-[#5A6D66]">志愿者专属编号</span>
                <span className="mt-0.5 block font-mono text-sm font-semibold text-[#0E6B61] tabular-nums">
                  {successInfo.volunteer.code}
                </span>
              </div>
              <div>
                <span className="block text-[#5A6D66]">预留手机号</span>
                <span className="mt-0.5 block font-mono text-sm text-[#12211D] tabular-nums">
                  {maskPhone(successInfo.volunteer.phone)}
                </span>
              </div>
              <div>
                <span className="block text-[#5A6D66]">所属小组</span>
                <span className="mt-0.5 block text-sm text-[#12211D]">
                  {successInfo.volunteer.communityGroup}
                </span>
              </div>
            </div>

            <div className="flex flex-col gap-2.5 sm:flex-row">
              <button
                type="button"
                onClick={async () => {
                  const text = `【志愿报名确认】活动：${activity.title}｜志愿者：${successInfo.volunteer.name}（${successInfo.volunteer.code}）｜手机：${maskPhone(successInfo.volunteer.phone)}｜时间：${formatDateTimeShort(activity.startTime)}`;
                  try {
                    await navigator.clipboard.writeText(text);
                  } catch {
                    // Ignore clipboard fallback
                  }
                  setCopiedReceipt(true);
                  window.setTimeout(() => setCopiedReceipt(false), 2200);
                }}
                className="flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-[#C4DFD9] bg-[#EAF4F2] px-4 py-3 text-sm font-medium text-[#0B534B] hover:bg-[#DCEEE9] transition-colors"
              >
                {copiedReceipt ? (
                  <>
                    <Check className="h-4 w-4 text-[#0E6B61]" aria-hidden="true" />
                    已复制凭证，可发微信群
                  </>
                ) : (
                  <>
                    <Copy className="h-4 w-4" aria-hidden="true" />
                    复制报名凭证（发微信群）
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={() => onGoToKiosk(activity.id)}
                className="flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-[#0E6B61] px-4 py-3 text-sm font-medium text-white hover:bg-[#0A564E] transition-colors"
              >
                <Monitor className="h-4 w-4" aria-hidden="true" />
                前往现场签到台
              </button>
            </div>
            <button
              type="button"
              onClick={() => setSuccessInfo(null)}
              className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-[#DCE4E0] bg-white px-4 py-2.5 text-xs font-medium text-[#5A6D66] hover:bg-[#F4F6F5] transition-colors"
            >
              <UserPlus className="h-3.5 w-3.5" aria-hidden="true" />
              帮同伴 / 家人继续扫码报名
            </button>
          </section>
        ) : isClosed ? (
          <section className="rounded-2xl border border-[#E2E8E5] bg-white p-6 text-center">
            <p className="text-base font-semibold text-[#12211D]">
              {status === 'ended' ? '本场志愿活动已结束' : '本场活动线上报名名额已满'}
            </p>
            <p className="mt-1.5 text-xs text-[#5A6D66]">
              {status === 'ended'
                ? '欢迎关注社区其他招募中的志愿服务活动。'
                : '如需现场临时协助，请联系社区网格员通过现场打卡台补报登记。'}
            </p>
            <button
              type="button"
              onClick={onBackToWorkspace}
              className="mt-5 inline-flex items-center gap-1.5 rounded-lg border border-[#DCE4E0] px-4 py-2.5 text-xs font-medium text-[#2A3F38] hover:bg-[#F4F6F5]"
            >
              返回查看其他活动
            </button>
          </section>
        ) : (
          <section className="rounded-2xl border border-[#E2E8E5] bg-white p-6 shadow-[0_1px_3px_rgba(15,38,34,0.04)]">
            <h2 className="text-base font-semibold text-[#12211D]">免登录填写报名信息</h2>
            <p className="mt-1 text-xs text-[#5A6D66]">
              无需注册密码，填写姓名与手机号即可报名；老志愿者自动关联已有工时档案
            </p>

            <form onSubmit={handleSubmit} className="mt-5 space-y-4">
              {errorMsg && (
                <p
                  role="alert"
                  className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700"
                >
                  {errorMsg}
                </p>
              )}

              <div>
                <label htmlFor="scan-reg-name" className="block text-sm font-medium text-[#12211D]">
                  您的姓名 *
                </label>
                <input
                  id="scan-reg-name"
                  type="text"
                  required
                  placeholder="请输入真实姓名"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="mt-1.5 w-full rounded-lg border border-[#DCE4E0] px-3.5 py-3 text-base text-[#12211D] placeholder:text-[#869790] focus:border-[#0E6B61] focus:outline-none focus:ring-2 focus:ring-[#0E6B61]/20"
                />
              </div>

              <div>
                <label htmlFor="scan-reg-phone" className="block text-sm font-medium text-[#12211D]">
                  11 位手机号 *
                </label>
                <input
                  id="scan-reg-phone"
                  type="tel"
                  inputMode="numeric"
                  required
                  placeholder="用于到场扫码签到核验身份"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  className="mt-1.5 w-full rounded-lg border border-[#DCE4E0] px-3.5 py-3 font-mono text-base text-[#12211D] tabular-nums placeholder:font-sans placeholder:text-[#869790] focus:border-[#0E6B61] focus:outline-none focus:ring-2 focus:ring-[#0E6B61]/20"
                />
              </div>

              <div>
                <label htmlFor="scan-reg-group" className="block text-sm font-medium text-[#12211D]">
                  所属小区 / 志愿小队（选填）
                </label>
                <input
                  id="scan-reg-group"
                  type="text"
                  placeholder="例如：翠湖苑 3 号楼 / 银龄互助队"
                  value={communityGroup}
                  onChange={(e) => setCommunityGroup(e.target.value)}
                  className="mt-1.5 w-full rounded-lg border border-[#DCE4E0] px-3.5 py-3 text-base text-[#12211D] placeholder:text-[#869790] focus:border-[#0E6B61] focus:outline-none focus:ring-2 focus:ring-[#0E6B61]/20"
                />
              </div>

              <button
                type="submit"
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#0E6B61] px-6 py-3.5 text-base font-semibold text-white hover:bg-[#0A564E] transition-colors"
              >
                <UserPlus className="h-5 w-5" aria-hidden="true" />
                立即提交报名
              </button>
            </form>
          </section>
        )}
      </main>
    </div>
  );
}
