import type { WaypointRecord } from '../data/schema';
import { validateRecord } from '../data/validate';

/**
 * Browser persistence boundary. UI components never call localStorage directly.
 * Demo records are never written here — this store holds ONLY user-imported records.
 */
export const STORAGE_KEYS = {
  importedRecords: 'waypoint.web.imported.v1'
} as const;

export interface StoredImportState {
  records: WaypointRecord[];
  idOrigins: Record<string, string>;
}

function getBrowserStorage(): Storage | null {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return null;
    return window.localStorage;
  } catch {
    return null;
  }
}

export function loadImportedState(storage: Storage | null = getBrowserStorage(), requireIntact = false): StoredImportState {
  if (!storage) return { records: [], idOrigins: {} };
  try {
    const raw = storage.getItem(STORAGE_KEYS.importedRecords);
    if (!raw) return { records: [], idOrigins: {} };
    const parsed = JSON.parse(raw) as { records?: unknown; idOrigins?: unknown };
    if (!parsed || !Array.isArray(parsed.records)) {
      if (requireIntact) throw new Error('存储内容无效');
      return { records: [], idOrigins: {} };
    }
    const valid: WaypointRecord[] = [];
    const seen = new Set<string>();
    for (const item of parsed.records) {
      const res = validateRecord(item);
      if (res.ok && !seen.has(res.record.id)) {
        seen.add(res.record.id);
        valid.push(res.record);
      }
    }
    if (requireIntact && valid.length !== parsed.records.length) throw new Error('历史记录校验失败');
    const idOrigins: Record<string, string> = {};
    if (parsed.idOrigins && typeof parsed.idOrigins === 'object' && !Array.isArray(parsed.idOrigins)) {
      for (const [key, value] of Object.entries(parsed.idOrigins as Record<string, unknown>)) {
        if (typeof value === 'string') idOrigins[key] = value;
      }
    }
    return { records: valid, idOrigins };
  } catch (err) {
    if (requireIntact) throw err;
    console.warn('[waypoint-storage] failed to read stored import state', err);
    return { records: [], idOrigins: {} };
  }
}

export function saveImportedState(
  state: StoredImportState,
  storage: Storage | null = getBrowserStorage()
): { ok: true } | { ok: false; error: string } {
  if (!storage) return { ok: false, error: '当前浏览器禁用了本地存储，导入数据无法在刷新后保留。' };
  try {
    storage.setItem(
      STORAGE_KEYS.importedRecords,
      JSON.stringify({ version: 1, records: state.records, idOrigins: state.idOrigins })
    );
    return { ok: true };
  } catch {
    return { ok: false, error: '保存失败，请检查本机存储空间。' };
  }
}

export function clearImportedState(storage: Storage | null = getBrowserStorage()): boolean {
  if (!storage) return false;
  try {
    storage.removeItem(STORAGE_KEYS.importedRecords);
    return true;
  } catch {
    return false;
  }
}
