import type { WaypointRecord } from './schema';

export interface DateFilter {
  startDate: string; // YYYY-MM-DD or ''
  endDate: string;   // YYYY-MM-DD or ''
}

export interface AtlasStats {
  total: number;
  firstIso: string | null;
  latestIso: string | null;
  unknownCoordCount: number;
  nullableAccuracyCount: number;
}

export function isInvalidDateRange(filter: DateFilter): boolean {
  if (!filter.startDate || !filter.endDate) return false;
  const s = new Date(`${filter.startDate}T00:00:00`).getTime();
  const e = new Date(`${filter.endDate}T23:59:59.999`).getTime();
  return s > e;
}

export function filterRecordsByDate(records: WaypointRecord[], filter: DateFilter): WaypointRecord[] {
  if (isInvalidDateRange(filter)) return [];
  const startMs = filter.startDate ? new Date(`${filter.startDate}T00:00:00`).getTime() : -Infinity;
  const endMs = filter.endDate ? new Date(`${filter.endDate}T23:59:59.999`).getTime() : Infinity;
  return records.filter((record) => {
    const t = Date.parse(record.recorded_at);
    return Number.isFinite(t) && t >= startMs && t <= endMs;
  });
}

/** Timeline ordering: newest first; deterministic tie-break by id. */
export function sortRecordsDesc(records: WaypointRecord[]): WaypointRecord[] {
  return [...records].sort((a, b) => {
    const diff = Date.parse(b.recorded_at) - Date.parse(a.recorded_at);
    return diff !== 0 ? diff : a.id.localeCompare(b.id);
  });
}

export function computeStats(records: WaypointRecord[]): AtlasStats {
  let minMs = Infinity;
  let maxMs = -Infinity;
  let firstIso: string | null = null;
  let latestIso: string | null = null;
  let unknownCoordCount = 0;
  let nullableAccuracyCount = 0;

  for (const r of records) {
    const ms = Date.parse(r.recorded_at);
    if (!Number.isFinite(ms)) continue;
    if (ms < minMs) {
      minMs = ms;
      firstIso = r.recorded_at;
    }
    if (ms > maxMs) {
      maxMs = ms;
      latestIso = r.recorded_at;
    }
    if (r.coordinate_system !== 'WGS84') unknownCoordCount += 1;
    if (r.accuracy_m === null) nullableAccuracyCount += 1;
  }

  return {
    total: records.length,
    firstIso,
    latestIso,
    unknownCoordCount,
    nullableAccuracyCount
  };
}
