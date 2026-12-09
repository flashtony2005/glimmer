import type { AppState } from '../domain/types';
import { createSeedState, CURRENT_SCHEMA_VERSION } from '../domain/seed';

const STORAGE_KEY = 'neighbor_glow_volunteer_state_v1';

export function loadAppState(): AppState {
  if (typeof window === 'undefined') {
    return createSeedState();
  }
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      const seeded = createSeedState();
      saveAppState(seeded);
      return seeded;
    }
    const parsed = JSON.parse(raw) as Partial<AppState>;
    if (
      !parsed ||
      !Array.isArray(parsed.volunteers) ||
      !Array.isArray(parsed.activities) ||
      !Array.isArray(parsed.registrations) ||
      !Array.isArray(parsed.attendance)
    ) {
      const seeded = createSeedState();
      saveAppState(seeded);
      return seeded;
    }
    return {
      schemaVersion: parsed.schemaVersion ?? CURRENT_SCHEMA_VERSION,
      volunteers: parsed.volunteers,
      activities: parsed.activities,
      registrations: parsed.registrations,
      attendance: parsed.attendance,
      lastRememberedVolunteerId: parsed.lastRememberedVolunteerId ?? null,
    };
  } catch {
    return createSeedState();
  }
}

export function saveAppState(state: AppState): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage quota errors gracefully
  }
}

export function validateImportedSnapshot(rawText: string): {
  ok: boolean;
  state?: AppState;
  error?: string;
} {
  try {
    const parsed = JSON.parse(rawText) as Partial<AppState>;
    if (
      !parsed ||
      typeof parsed !== 'object' ||
      !Array.isArray(parsed.volunteers) ||
      !Array.isArray(parsed.activities) ||
      !Array.isArray(parsed.registrations) ||
      !Array.isArray(parsed.attendance)
    ) {
      return { ok: false, error: '备份文件格式不正确，缺少核心数据集合（volunteers / activities / registrations / attendance）' };
    }
    return {
      ok: true,
      state: {
        schemaVersion: parsed.schemaVersion ?? CURRENT_SCHEMA_VERSION,
        volunteers: parsed.volunteers,
        activities: parsed.activities,
        registrations: parsed.registrations,
        attendance: parsed.attendance,
        lastRememberedVolunteerId: parsed.lastRememberedVolunteerId ?? null,
      },
    };
  } catch {
    return { ok: false, error: '无法解析 JSON 文件，请确认选择的是本系统导出的备份文件' };
  }
}

export function estimateStorageBytes(state: AppState): number {
  try {
    return new Blob([JSON.stringify(state)]).size;
  } catch {
    return JSON.stringify(state).length;
  }
}

export function triggerTextDownload(filename: string, content: string, mimeType: string): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  URL.revokeObjectURL(url);
}
