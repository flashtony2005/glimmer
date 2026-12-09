import { useEffect, useMemo, useState } from 'react';
import {
  LayoutDashboard,
  CalendarDays,
  QrCode,
  AlertTriangle,
  BarChart3,
  Database,
  Plus,
  Monitor,
  Menu,
  X,
  CheckCircle2,
} from 'lucide-react';
import type { ActivityCategory, AppState } from './domain/types';
import { createSeedState, CURRENT_SCHEMA_VERSION } from './domain/seed';
import {
  cancelRegistration,
  createActivity,
  parseKioskQrParams,
  performCheckInOrOut,
  refreshActivityCode,
  registerVolunteerForActivity,
  resolveAnomalyBackfill,
} from './domain/stateMachine';
import { computeVolunteerWorkloads, evaluateRecordStatus, getActivityStatus } from './domain/workload';
import { loadAppState, saveAppState } from './storage/localStore';
import { OverviewView, type NavTab } from './components/OverviewView';
import { ActivitiesView } from './components/ActivitiesView';
import { KioskView, type KioskFeedback } from './components/KioskView';
import { AnomaliesView } from './components/AnomaliesView';
import { WorkloadView } from './components/WorkloadView';
import { BackupView } from './components/BackupView';
import { ScanRegisterPage } from './components/ScanRegisterPage';
import { ScanCheckInPage } from './components/ScanCheckInPage';

const NAV_ITEMS: { id: NavTab; label: string; icon: typeof LayoutDashboard }[] = [
  { id: 'overview', label: '概览看板', icon: LayoutDashboard },
  { id: 'activities', label: '志愿活动与报名', icon: CalendarDays },
  { id: 'kiosk', label: '现场打卡台', icon: QrCode },
  { id: 'anomalies', label: '异常审核与补录', icon: AlertTriangle },
  { id: 'workload', label: '志愿者与工时报表', icon: BarChart3 },
  { id: 'backup', label: '数据备份与迁移', icon: Database },
];

export default function App() {
  const [state, setState] = useState<AppState>(() => loadAppState());
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [activeTab, setActiveTab] = useState<NavTab>('overview');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [showCreateModal, setShowCreateModal] = useState(false);

  // Kiosk & Mobile Scan contexts
  const [kioskActivityId, setKioskActivityId] = useState<string>('');
  const [kioskInitialCode, setKioskInitialCode] = useState<string>('');
  const [kioskFullscreen, setKioskFullscreen] = useState(false);
  const [scanRegisterActivityId, setScanRegisterActivityId] = useState<string | null>(null);
  const [scanCheckInContext, setScanCheckInContext] = useState<{
    activityId: string;
    code: string;
  } | null>(null);

  // Toast feedback
  const [toast, setToast] = useState<string | null>(null);

  const notify = (message: string) => {
    setToast(message);
  };

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 3500);
    return () => window.clearTimeout(timer);
  }, [toast]);

  // Persist to localStorage on every state mutation
  useEffect(() => {
    saveAppState(state);
  }, [state]);

  // Refresh clock every 30s so active status & missing-checkout anomaly detection stay live
  useEffect(() => {
    const interval = window.setInterval(() => setNowMs(Date.now()), 30000);
    return () => window.clearInterval(interval);
  }, []);

  // Handle incoming QR scan URL parameters (?view=kiosk / ?view=register / ?view=checkin)
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const params = parseKioskQrParams(window.location.search);
    if ((params.view === 'register' || params.view === 'checkin') && params.activityId) {
      if (params.hydratedActivity) {
        const hydrated = params.hydratedActivity;
        setState((prev) =>
          prev.activities.some((a) => a.id === hydrated.id)
            ? prev
            : { ...prev, activities: [hydrated, ...prev.activities] },
        );
      }
      if (params.view === 'register') {
        setScanRegisterActivityId(params.activityId);
      } else {
        setScanCheckInContext({ activityId: params.activityId, code: params.code ?? '' });
      }
      return;
    }
    if (params.view === 'kiosk') {
      setActiveTab('kiosk');
      if (params.activityId) setKioskActivityId(params.activityId);
      if (params.code) setKioskInitialCode(params.code);
    }
  }, []);

  const activityMap = useMemo(
    () => new Map(state.activities.map((a) => [a.id, a])),
    [state.activities],
  );

  const pendingAnomalyCount = useMemo(
    () =>
      state.attendance.filter((r) => {
        const eff = evaluateRecordStatus(r, activityMap.get(r.activityId), nowMs);
        return eff === 'missing_checkout' || eff === 'overtime_anomaly';
      }).length,
    [state.attendance, activityMap, nowMs],
  );

  const defaultKioskActivityId = useMemo(() => {
    if (kioskActivityId && state.activities.some((a) => a.id === kioskActivityId)) {
      return kioskActivityId;
    }
    const ongoing = state.activities.find((a) => getActivityStatus(a, nowMs) === 'ongoing');
    return ongoing?.id ?? state.activities[0]?.id ?? '';
  }, [kioskActivityId, state.activities, nowMs]);

  const handleOpenCreateActivity = () => {
    setActiveTab('activities');
    setShowCreateModal(true);
  };

  const handleOpenKioskForActivity = (activityId: string) => {
    setKioskActivityId(activityId);
    setKioskInitialCode('');
    setActiveTab('kiosk');
  };

  const handleCreateActivity = (input: {
    title: string;
    category: ActivityCategory;
    location: string;
    description: string;
    startTime: string;
    endTime: string;
    capacity: number;
  }) => {
    const res = createActivity(state, input);
    if (!res.ok || !res.data) return { ok: false, error: res.error };
    setState(res.data.state);
    notify(`已发布活动「${res.data.activity.title}」，签到码 ${res.data.activity.checkInCode}`);
    return { ok: true };
  };

  const handleOpenScanRegister = (activityId: string) => {
    setScanCheckInContext(null);
    setScanRegisterActivityId(activityId);
    if (typeof window !== 'undefined') {
      const nextUrl = `/?view=register&activity=${encodeURIComponent(activityId)}`;
      window.history.replaceState({}, '', nextUrl);
    }
  };

  const handleOpenScanCheckIn = (activityId: string, code: string) => {
    setScanRegisterActivityId(null);
    setKioskFullscreen(false);
    setScanCheckInContext({ activityId, code });
    if (typeof window !== 'undefined') {
      const nextUrl = `/?view=checkin&activity=${encodeURIComponent(activityId)}&code=${encodeURIComponent(code)}`;
      window.history.replaceState({}, '', nextUrl);
    }
  };

  const handleExitMobileScan = () => {
    setScanRegisterActivityId(null);
    setScanCheckInContext(null);
    if (typeof window !== 'undefined' && window.location.search) {
      window.history.replaceState({}, '', '/');
    }
  };

  const handleRegisterVolunteer = (input: {
    activityId: string;
    name: string;
    phone: string;
    communityGroup: string;
  }) => {
    const res = registerVolunteerForActivity(state, input);
    if (!res.ok || !res.data) return { ok: false, error: res.error };
    setState(res.data.state);
    notify(
      res.warning
        ? res.warning
        : `报名成功：${res.data.volunteer.name}（${res.data.volunteer.code}）`,
    );
    return {
      ok: true,
      warning: res.warning,
      volunteer: res.data.volunteer,
      isReturning: res.data.isReturning,
    };
  };

  const handleCancelRegistration = (registrationId: string) => {
    const res = cancelRegistration(state, registrationId);
    if (!res.ok || !res.data) {
      notify(res.error ?? '无法取消报名');
      return;
    }
    setState(res.data);
    notify('已取消该条报名记录');
  };

  const handleRefreshCode = (activityId: string) => {
    const res = refreshActivityCode(state, activityId);
    if (!res.ok || !res.data) return;
    setState(res.data.state);
    notify(`已刷新现场签到码为 ${res.data.newCode}，旧签到码立即失效`);
  };

  const handleAdminProxyCheckInOut = (activityId: string, volunteerId: string) => {
    const res = performCheckInOrOut(state, {
      activityId,
      volunteerId,
      method: 'admin_proxy',
      skipCodeCheck: true,
    });
    if (!res.ok || !res.data) {
      notify(res.error ?? '代操作失败');
      return;
    }
    setState(res.data.state);
    notify(
      res.data.action === 'check_in'
        ? `已为 ${res.data.volunteer.name} 完成代签到`
        : res.warning ?? `已为 ${res.data.volunteer.name} 完成代签退（本次 ${res.data.record.effectiveMinutes} 分钟）`,
    );
  };

  const handleSelfCheckInOut = (input: {
    activityId: string;
    volunteerId: string;
    checkInCode: string;
    method: 'qr_self' | 'code_self';
  }): { ok: boolean; error?: string; feedback?: KioskFeedback } => {
    const nowIso = new Date().toISOString();
    const res = performCheckInOrOut(state, input, nowIso);
    if (!res.ok || !res.data) return { ok: false, error: res.error };
    const nextState = res.data.state;
    setState(nextState);

    const summary = computeVolunteerWorkloads(
      [res.data.volunteer],
      nextState.activities,
      nextState.attendance,
    )[0];

    const feedback: KioskFeedback = {
      action: res.data.action,
      volunteer: res.data.volunteer,
      activity: res.data.activity,
      timestamp: nowIso,
      sessionMinutes: res.data.record.effectiveMinutes,
      cumulativeMinutes: summary?.totalMinutes ?? 0,
      isOvertimeAnomaly: res.data.isOvertimeAnomaly,
      warning: res.warning,
    };
    return { ok: true, feedback };
  };

  const handleWalkInRegisterAndCheckIn = (input: {
    activityId: string;
    name: string;
    phone: string;
    communityGroup: string;
    checkInCode: string;
  }): { ok: boolean; error?: string; feedback?: KioskFeedback } => {
    const activity = state.activities.find((a) => a.id === input.activityId);
    if (!activity) return { ok: false, error: '未找到对应活动' };
    if (input.checkInCode.trim() !== activity.checkInCode) {
      return { ok: false, error: '活动签到码不正确或已刷新失效，请核对现场最新签到码' };
    }

    const nowIso = new Date().toISOString();
    const regRes = registerVolunteerForActivity(
      state,
      {
        activityId: input.activityId,
        name: input.name,
        phone: input.phone,
        communityGroup: input.communityGroup,
        channel: 'walk_in',
      },
      nowIso,
    );

    let workingState = state;
    let volunteerId = '';

    if (regRes.ok && regRes.data) {
      workingState = regRes.data.state;
      volunteerId = regRes.data.volunteer.id;
    } else if (regRes.error?.includes('已报名本场活动')) {
      const digits = input.phone.replace(/\D/g, '');
      const existing = state.volunteers.find((v) => v.phone === digits);
      if (!existing) return { ok: false, error: regRes.error };
      volunteerId = existing.id;
    } else {
      return { ok: false, error: regRes.error };
    }

    const checkRes = performCheckInOrOut(
      workingState,
      {
        activityId: input.activityId,
        volunteerId,
        checkInCode: input.checkInCode,
        method: 'code_self',
      },
      nowIso,
    );

    if (!checkRes.ok || !checkRes.data) {
      return { ok: false, error: checkRes.error };
    }

    setState(checkRes.data.state);
    const summary = computeVolunteerWorkloads(
      [checkRes.data.volunteer],
      checkRes.data.state.activities,
      checkRes.data.state.attendance,
    )[0];

    return {
      ok: true,
      feedback: {
        action: checkRes.data.action,
        volunteer: checkRes.data.volunteer,
        activity: checkRes.data.activity,
        timestamp: nowIso,
        sessionMinutes: checkRes.data.record.effectiveMinutes,
        cumulativeMinutes: summary?.totalMinutes ?? 0,
        isOvertimeAnomaly: checkRes.data.isOvertimeAnomaly,
        warning: regRes.warning ?? checkRes.warning,
      },
    };
  };

  const handleResolveBackfill = (input: {
    recordId: string;
    adjustedCheckOutAt: string;
    operator: string;
    reason: string;
    note?: string;
  }) => {
    const res = resolveAnomalyBackfill(state, input);
    if (!res.ok || !res.data) return { ok: false, error: res.error };
    setState(res.data.state);
    notify(`已完成补录确认，核定有效时长 ${res.data.record.effectiveMinutes} 分钟`);
    return { ok: true };
  };

  const currentNavMeta = NAV_ITEMS.find((n) => n.id === activeTab) ?? NAV_ITEMS[0];

  const renderSidebarNav = () => (
    <div className="flex h-full flex-col justify-between bg-[#0F2622] text-[#E6EFEA]">
      <div>
        <div className="flex h-16 items-center px-6 border-b border-white/10">
          <a
            href="#overview"
            onClick={(e) => {
              e.preventDefault();
              setActiveTab('overview');
              setMobileMenuOpen(false);
            }}
            className="inline-flex items-center gap-2.5 font-display text-lg font-bold tracking-wide text-white whitespace-nowrap"
          >
            <svg
              width="22"
              height="22"
              viewBox="0 0 24 24"
              fill="none"
              aria-hidden="true"
              className="shrink-0"
            >
              <rect
                x="3"
                y="3"
                width="18"
                height="18"
                rx="4"
                stroke="#7AD9C9"
                strokeWidth="1.6"
              />
              <path
                d="M12 7.2V16.8M7.2 12H16.8"
                stroke="#7AD9C9"
                strokeWidth="1.5"
                strokeLinecap="round"
              />
              <circle cx="12" cy="12" r="2.2" fill="#FDE68A" />
            </svg>
            <span>邻里微光</span>
          </a>
        </div>

        <nav aria-label="主导航" className="space-y-1 p-3.5">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setActiveTab(item.id);
                  setMobileMenuOpen(false);
                }}
                aria-current={isActive ? 'page' : undefined}
                className={`flex w-full items-center justify-between rounded-xl px-3.5 py-2.5 text-sm font-medium transition-colors whitespace-nowrap ${
                  isActive
                    ? 'bg-white/12 text-white'
                    : 'text-[#A6BEB7] hover:bg-white/6 hover:text-white'
                }`}
              >
                <span className="flex items-center gap-2.5">
                  <Icon
                    className={`h-4 w-4 shrink-0 ${
                      isActive ? 'text-[#7AD9C9]' : 'text-[#6F8F86]'
                    }`}
                    aria-hidden="true"
                  />
                  <span>{item.label}</span>
                </span>
                {item.id === 'anomalies' && pendingAnomalyCount > 0 && (
                  <span className="font-mono text-xs font-semibold text-[#FCA5A5] tabular-nums">
                    {pendingAnomalyCount}
                  </span>
                )}
              </button>
            );
          })}
        </nav>
      </div>

      <div className="border-t border-white/10 p-4 space-y-2.5">
        <button
          type="button"
          onClick={() => {
            setActiveTab('kiosk');
            setKioskFullscreen(true);
            setMobileMenuOpen(false);
          }}
          className="flex w-full items-center justify-center gap-2 rounded-xl border border-white/15 bg-white/8 px-3 py-2.5 text-xs font-medium text-[#E6EFEA] hover:bg-white/14 hover:text-white transition-colors whitespace-nowrap"
        >
          <Monitor className="h-3.5 w-3.5 text-[#7AD9C9]" aria-hidden="true" />
          启动全屏亮码台
        </button>
        <p className="text-center text-[11px] text-[#7D9B93]">
          社区常态化志愿工作台
        </p>
      </div>
    </div>
  );

  if (scanRegisterActivityId) {
    return (
      <ScanRegisterPage
        state={state}
        activityId={scanRegisterActivityId}
        nowMs={nowMs}
        onSubmitRegister={handleRegisterVolunteer}
        onBackToWorkspace={handleExitMobileScan}
        onGoToKiosk={(actId) => {
          handleExitMobileScan();
          handleOpenKioskForActivity(actId);
        }}
      />
    );
  }

  if (scanCheckInContext) {
    return (
      <ScanCheckInPage
        state={state}
        activityId={scanCheckInContext.activityId}
        initialCode={scanCheckInContext.code}
        nowMs={nowMs}
        onSelfCheckInOut={handleSelfCheckInOut}
        onWalkInRegisterAndCheckIn={handleWalkInRegisterAndCheckIn}
        onBackToWorkspace={handleExitMobileScan}
      />
    );
  }

  return (
    <div className="min-h-screen bg-[#F4F6F5] text-[#12211D] lg:flex">
      {/* Desktop Deep Celadon-Pine Left Sidebar (252px) */}
      <aside className="hidden lg:fixed lg:inset-y-0 lg:left-0 lg:z-30 lg:block lg:w-[252px]">
        {renderSidebarNav()}
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-40 flex lg:hidden">
          <div
            className="fixed inset-0 bg-[#0F2622]/55 backdrop-blur-[1px]"
            onClick={() => setMobileMenuOpen(false)}
            aria-hidden="true"
          />
          <aside className="relative z-10 w-[264px] bg-[#0F2622] shadow-2xl">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(false)}
              aria-label="关闭侧边导航"
              className="absolute right-3 top-4 inline-flex h-8 w-8 items-center justify-center rounded-lg text-[#A6BEB7] hover:bg-white/10 hover:text-white"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
            {renderSidebarNav()}
          </aside>
        </div>
      )}

      {/* Main Content Shell */}
      <div className="flex min-h-screen flex-1 flex-col lg:pl-[252px]">
        {/* Single-Row Top Bar: Breadcrumb + 1 Primary Action */}
        <header className="sticky top-0 z-20 flex h-16 items-center justify-between gap-4 border-b border-[#E2E8E5] bg-white/90 px-4 backdrop-blur-md sm:px-8">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="打开导航菜单"
              className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-[#DCE4E0] text-[#12211D] hover:bg-[#F4F6F5] lg:hidden"
            >
              <Menu className="h-5 w-5" aria-hidden="true" />
            </button>

            <div className="flex items-center gap-2 text-sm min-w-0">
              <span className="hidden text-[#7A8E86] sm:inline whitespace-nowrap">
                社区志愿工作台
              </span>
              <span className="hidden text-[#C9D5D0] sm:inline" aria-hidden="true">
                /
              </span>
              <h1 className="truncate font-display text-base font-semibold text-[#12211D]">
                {currentNavMeta.label}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            {activeTab === 'kiosk' ? (
              <button
                type="button"
                onClick={() => setKioskFullscreen((v) => !v)}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#0E6B61] px-4 py-2 text-xs font-medium text-white hover:bg-[#0A564E] transition-colors whitespace-nowrap shrink-0"
              >
                <Monitor className="h-3.5 w-3.5" aria-hidden="true" />
                {kioskFullscreen ? '退出全屏' : '全屏亮码'}
              </button>
            ) : (
              <button
                type="button"
                onClick={handleOpenCreateActivity}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#0E6B61] px-4 py-2 text-xs font-medium text-white hover:bg-[#0A564E] transition-colors whitespace-nowrap shrink-0"
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                新建活动
              </button>
            )}
          </div>
        </header>

        {/* Main Viewport */}
        <main className="mx-auto w-full max-w-[1200px] flex-1 px-4 py-6 sm:px-8 sm:py-8">
          {activeTab === 'overview' && (
            <OverviewView
              state={state}
              nowMs={nowMs}
              onNavigate={setActiveTab}
              onOpenKioskForActivity={handleOpenKioskForActivity}
              onOpenScanRegister={handleOpenScanRegister}
              onOpenCreateActivity={handleOpenCreateActivity}
            />
          )}

          {activeTab === 'activities' && (
            <ActivitiesView
              state={state}
              nowMs={nowMs}
              showCreateModal={showCreateModal}
              onCloseCreateModal={() => setShowCreateModal(false)}
              onOpenCreateModal={() => setShowCreateModal(true)}
              onCreateActivity={handleCreateActivity}
              onRegisterVolunteer={handleRegisterVolunteer}
              onCancelRegistration={handleCancelRegistration}
              onRefreshCode={handleRefreshCode}
              onAdminProxyCheckInOut={handleAdminProxyCheckInOut}
              onOpenKioskForActivity={handleOpenKioskForActivity}
              onOpenScanRegister={handleOpenScanRegister}
              onOpenScanCheckIn={handleOpenScanCheckIn}
            />
          )}

          {activeTab === 'kiosk' && (
            <KioskView
              state={state}
              nowMs={nowMs}
              selectedActivityId={defaultKioskActivityId}
              initialCode={kioskInitialCode}
              isFullscreen={kioskFullscreen}
              onToggleFullscreen={() => setKioskFullscreen((v) => !v)}
              onSelectActivity={(id) => {
                setKioskActivityId(id);
                setKioskInitialCode('');
              }}
              onRefreshCode={handleRefreshCode}
              onOpenScanCheckIn={handleOpenScanCheckIn}
              onSelfCheckInOut={handleSelfCheckInOut}
              onWalkInRegisterAndCheckIn={handleWalkInRegisterAndCheckIn}
              onClearRememberedVolunteer={() =>
                setState((prev) => ({ ...prev, lastRememberedVolunteerId: null }))
              }
            />
          )}

          {activeTab === 'anomalies' && (
            <AnomaliesView
              state={state}
              nowMs={nowMs}
              onResolveBackfill={handleResolveBackfill}
            />
          )}

          {activeTab === 'workload' && (
            <WorkloadView state={state} nowMs={nowMs} onNotify={notify} />
          )}

          {activeTab === 'backup' && (
            <BackupView
              state={state}
              onImportState={(next) => setState(next)}
              onResetSeed={() => {
                const seeded = createSeedState();
                setState(seeded);
                notify('已恢复初始社区示范数据');
              }}
              onClearAll={() => {
                setState({
                  schemaVersion: CURRENT_SCHEMA_VERSION,
                  volunteers: [],
                  activities: [],
                  registrations: [],
                  attendance: [],
                  lastRememberedVolunteerId: null,
                });
                notify('已清空全部本地数据');
              }}
              onNotify={notify}
            />
          )}
        </main>
      </div>

      {/* Transient Toast */}
      {toast && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-6 right-6 z-50 flex max-w-md items-center gap-2.5 rounded-xl border border-white/10 bg-[#0F2622] px-4 py-3 text-xs font-medium text-[#E6EFEA] shadow-xl"
        >
          <CheckCircle2 className="h-4 w-4 shrink-0 text-[#7AD9C9]" aria-hidden="true" />
          <span>{toast}</span>
        </div>
      )}
    </div>
  );
}
