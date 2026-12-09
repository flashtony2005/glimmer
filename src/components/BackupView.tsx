import { useRef, useState, type ChangeEvent } from 'react';
import { Download, Upload, RotateCcw, Trash2, Server, CheckCircle2 } from 'lucide-react';
import type { AppState } from '../domain/types';
import {
  estimateStorageBytes,
  triggerTextDownload,
  validateImportedSnapshot,
} from '../storage/localStore';

interface BackupViewProps {
  state: AppState;
  onImportState: (nextState: AppState) => void;
  onResetSeed: () => void;
  onClearAll: () => void;
  onNotify: (message: string) => void;
}

export function BackupView({
  state,
  onImportState,
  onResetSeed,
  onClearAll,
  onNotify,
}: BackupViewProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [importError, setImportError] = useState('');
  const [confirmAction, setConfirmAction] = useState<'reset' | 'clear' | null>(null);

  const bytes = estimateStorageBytes(state);
  const kb = (bytes / 1024).toFixed(1);

  const handleExportJson = () => {
    const stamp = new Date().toISOString().slice(0, 10);
    triggerTextDownload(
      `邻里微光_本地数据快照_${stamp}.json`,
      JSON.stringify(state, null, 2),
      'application/json;charset=utf-8',
    );
    onNotify('已导出完整 JSON 数据快照，可在任意电脑浏览器中一键恢复');
  };

  const handleFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setImportError('');
    const reader = new FileReader();
    reader.onload = () => {
      const text = typeof reader.result === 'string' ? reader.result : '';
      const res = validateImportedSnapshot(text);
      if (!res.ok || !res.state) {
        setImportError(res.error ?? '导入失败');
        return;
      }
      onImportState(res.state);
      onNotify(`已成功恢复快照（${res.state.volunteers.length} 名志愿者，${res.state.activities.length} 场活动）`);
    };
    reader.readAsText(file, 'utf-8');
    e.target.value = '';
  };

  return (
    <div className="space-y-7">
      {/* Local Data Snapshot & Storage */}
      <section className="rounded-2xl border border-[#E2E8E5] bg-white shadow-[0_1px_2px_rgba(15,38,34,0.03)]">
        <div className="border-b border-[#E6ECE9] px-6 py-4">
          <h2 className="text-base font-semibold text-[#12211D]">本地单机数据管理与备份</h2>
          <p className="mt-0.5 text-xs text-[#5A6D66]">
            所有活动、报名、打卡与补录记录实时保存在当前浏览器本地，无需联网即可运行；建议每周导出一次 JSON 快照归档
          </p>
        </div>

        <div className="grid grid-cols-2 divide-y divide-[#E6ECE9] border-b border-[#E6ECE9] sm:grid-cols-4 sm:divide-y-0 sm:divide-x">
          <div className="p-5">
            <span className="block text-xs text-[#5A6D66]">在册志愿者</span>
            <span className="mt-1.5 block font-mono text-2xl font-semibold text-[#12211D] tabular-nums">
              {state.volunteers.length}
            </span>
          </div>
          <div className="p-5">
            <span className="block text-xs text-[#5A6D66]">志愿活动</span>
            <span className="mt-1.5 block font-mono text-2xl font-semibold text-[#12211D] tabular-nums">
              {state.activities.length}
            </span>
          </div>
          <div className="p-5">
            <span className="block text-xs text-[#5A6D66]">打卡流水</span>
            <span className="mt-1.5 block font-mono text-2xl font-semibold text-[#12211D] tabular-nums">
              {state.attendance.length}
            </span>
          </div>
          <div className="p-5">
            <span className="block text-xs text-[#5A6D66]">本地占用体积</span>
            <span className="mt-1.5 block font-mono text-2xl font-semibold text-[#12211D] tabular-nums">
              {kb} KB
            </span>
          </div>
        </div>

        <div className="p-6 space-y-4">
          {importError && (
            <p
              role="alert"
              className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700"
            >
              {importError}
            </p>
          )}

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={handleExportJson}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#0E6B61] px-4 py-2 text-xs font-medium text-white hover:bg-[#0A564E] transition-colors"
            >
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              导出 JSON 完整快照
            </button>

            <input
              ref={fileInputRef}
              type="file"
              accept="application/json,.json"
              onChange={handleFileChange}
              className="hidden"
              aria-label="选择 JSON 备份文件导入"
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#DCE4E0] bg-white px-4 py-2 text-xs font-medium text-[#2A3F38] hover:bg-[#F4F6F5] transition-colors"
            >
              <Upload className="h-3.5 w-3.5" aria-hidden="true" />
              从 JSON 快照恢复
            </button>

            <button
              type="button"
              onClick={() => setConfirmAction('reset')}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#DCE4E0] bg-white px-4 py-2 text-xs font-medium text-[#2A3F38] hover:bg-[#F4F6F5] transition-colors"
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              重置社区示范数据
            </button>

            <button
              type="button"
              onClick={() => setConfirmAction('clear')}
              className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 bg-white px-4 py-2 text-xs font-medium text-[#C23B2B] hover:bg-red-50 transition-colors"
            >
              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
              清空全部本地数据
            </button>
          </div>

          {confirmAction && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50/70 px-4 py-3">
              <p className="text-xs text-amber-900">
                {confirmAction === 'reset'
                  ? '确认要覆盖当前数据并恢复为初始社区示范数据吗？'
                  : '确认要清空全部活动、报名和志愿者记录吗？此操作不可撤销，建议先导出 JSON 快照。'}
              </p>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setConfirmAction(null)}
                  className="rounded-lg border border-[#DCE4E0] bg-white px-3 py-1.5 text-xs font-medium text-[#2A3F38] hover:bg-[#F4F6F5]"
                >
                  取消
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (confirmAction === 'reset') {
                      onResetSeed();
                    } else {
                      onClearAll();
                    }
                    setConfirmAction(null);
                  }}
                  className="rounded-lg bg-[#C23B2B] px-3 py-1.5 text-xs font-medium text-white hover:bg-red-700"
                >
                  确认执行
                </button>
              </div>
            </div>
          )}
        </div>
      </section>

      {/* Rust Single-Binary Unified Deployment Panel */}
      <section className="rounded-2xl border border-[#E2E8E5] bg-white shadow-[0_1px_2px_rgba(15,38,34,0.03)]">
        <div className="flex items-start justify-between gap-4 border-b border-[#E6ECE9] px-6 py-4">
          <div>
            <div className="flex items-center gap-2">
              <Server className="h-4 w-4 text-[#0E6B61]" aria-hidden="true" />
              <h2 className="text-base font-semibold text-[#12211D]">
                Rust 单二进制前后端统一部署架构（React 19 + Vite/Rolldown + Axum + SQLite/PostgreSQL）
              </h2>
            </div>
            <p className="mt-1 text-xs text-[#5A6D66]">
              项目内已同步生成 rust-server 工程：通过 rust-embed 将 Vite 8 (Rolldown) 构建的 dist 静态资源打包进单个 Rust 二进制，无需 Node.js 运行时与 Nginx
            </p>
          </div>
        </div>

        <div className="p-6 space-y-4">
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <div className="rounded-xl border border-[#E2E8E5] bg-[#F7FAF9] p-4 space-y-2">
              <h3 className="text-xs font-semibold text-[#12211D]">统一交付核心特性</h3>
              <ul className="space-y-1.5 text-xs text-[#4C5F58]">
                <li className="flex items-center gap-1.5">
                  <CheckCircle2 className="h-3.5 w-3.5 text-[#0E6B61] shrink-0" aria-hidden="true" />
                  前端 React 19 + Vite 8 (Rolldown) 构建纯静态 dist 目录
                </li>
                <li className="flex items-center gap-1.5">
                  <CheckCircle2 className="h-3.5 w-3.5 text-[#0E6B61] shrink-0" aria-hidden="true" />
                  Rust Axum 内嵌 dist 静态文件与 SPA 路由回退（零 Nginx）
                </li>
                <li className="flex items-center gap-1.5">
                  <CheckCircle2 className="h-3.5 w-3.5 text-[#0E6B61] shrink-0" aria-hidden="true" />
                  SQLx 同时支持 SQLite 单文件与 PostgreSQL（通过 DATABASE_URL 切换）
                </li>
                <li className="flex items-center gap-1.5">
                  <CheckCircle2 className="h-3.5 w-3.5 text-[#0E6B61] shrink-0" aria-hidden="true" />
                  Rust domain.rs 与前端 TypeScript 工时核算规则 1:1 严格对齐
                </li>
              </ul>
            </div>

            <div className="rounded-xl border border-[#E2E8E5] bg-[#F7FAF9] p-4 space-y-2">
              <h3 className="text-xs font-semibold text-[#12211D]">一键打包单二进制并运行</h3>
              <pre className="overflow-x-auto rounded-lg bg-[#0F2622] p-3.5 font-mono text-xs text-[#E6EFEA] leading-relaxed">
{`# 1. Vite + Rolldown 构建静态资源到 dist/
npm run build

# 2. 编译单个 Rust 二进制（内嵌 dist）
cd rust-server && cargo build --release

# 3. 零依赖启动（默认 SQLite；可传 PostgreSQL 连接串）
DATABASE_URL="sqlite:volunteer.db?mode=rwc" ./target/release/community-volunteer-server`}
              </pre>
              <p className="text-xs text-[#5A6D66]">
                单文件二进制同时托管前端页面与 <span className="font-mono">/api/*</span> 接口，默认监听 <span className="font-mono">http://0.0.0.0:3000</span>。
              </p>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
