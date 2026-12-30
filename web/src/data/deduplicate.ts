import type { ImportReport, ParsedImportPayload } from './schema';
import { validateRecord } from './validate';
import { parseImportText } from './parse-import';
import type { WaypointRecord } from './schema';

function stableStringify(value: unknown): string {
  if (value === null || typeof value !== 'object') {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return '[' + value.map(stableStringify).join(',') + ']';
  }
  const obj = value as Record<string, unknown>;
  const keys = Object.keys(obj).sort();
  return '{' + keys.map((k) => JSON.stringify(k) + ':' + stableStringify(obj[k])).join(',') + '}';
}

export function recordsContentEquals(a: WaypointRecord, b: WaypointRecord): boolean {
  return stableStringify(a) === stableStringify(b);
}

export interface MergePlan {
  report: ImportReport;
  mergedRecords: WaypointRecord[];
  mergedIdOrigins: Record<string, string>;
}

/**
 * Validates a parsed payload, deduplicates by id against existing records and within
 * the incoming batch itself. Same id + identical content -> duplicate; same id +
 * different content -> conflict (existing record always wins, never overwritten).
 * Returns a new merged array once; the caller commits state only after confirmation.
 */
export function buildMergePlan(
  payload: ParsedImportPayload,
  fileName: string,
  existingRecords: WaypointRecord[],
  existingIdOrigins: Record<string, string> = {}
): MergePlan {
  const report: ImportReport = {
    fileName,
    format: payload.format,
    parsedCount: payload.items.length,
    validCount: 0,
    invalidCount: 0,
    duplicateCount: 0,
    conflictCount: 0,
    importedCount: 0,
    invalidItems: [],
    duplicateIds: [],
    conflictItems: []
  };

  const byId = new Map<string, WaypointRecord>();
  for (const rec of existingRecords) byId.set(rec.id, rec);

  const mergedRecords = [...existingRecords];
  const mergedIdOrigins: Record<string, string> = { ...existingIdOrigins };

  for (let index = 0; index < payload.items.length; index += 1) {
    const result = validateRecord(payload.items[index]);
    if (!result.ok) {
      report.invalidCount += 1;
      const candidate = payload.items[index] as { id?: unknown } | null;
      const candidateId = candidate && typeof candidate === 'object' && typeof candidate.id === 'string'
        ? candidate.id
        : undefined;
      report.invalidItems.push({ index, id: candidateId, reason: result.reason });
      continue;
    }

    if (result.record.source === 'demo_simulated') {
      report.invalidCount += 1;
      report.invalidItems.push({ index, reason: '已跳过旧版演示记录' });
      continue;
    }
    report.validCount += 1;
    const incoming = result.record;
    const existing = byId.get(incoming.id);
    if (!existing) {
      byId.set(incoming.id, incoming);
      mergedRecords.push(incoming);
      mergedIdOrigins[incoming.id] = payload.idOrigins[incoming.id] ?? 'imported_file';
      report.importedCount += 1;
      continue;
    }

    if (recordsContentEquals(existing, incoming)) {
      report.duplicateCount += 1;
      report.duplicateIds.push(incoming.id);
    } else {
      report.conflictCount += 1;
      report.conflictItems.push({
        index,
        id: incoming.id,
        resolution: 'ID 相同但内容不一致：已保留现有记录，未覆盖'
      });
    }
  }

  return { report, mergedRecords, mergedIdOrigins };
}

export function buildFatalReport(fileName: string, error: string): ImportReport {
  return {
    fileName,
    format: 'error',
    parsedCount: 0,
    validCount: 0,
    invalidCount: 0,
    duplicateCount: 0,
    conflictCount: 0,
    importedCount: 0,
    invalidItems: [],
    duplicateIds: [],
    conflictItems: [],
    fatalError: error
  };
}

export function planImportFromText(
  text: string,
  fileName: string,
  existingRecords: WaypointRecord[],
  existingIdOrigins: Record<string, string> = {},
  byteLength?: number
): { ok: true; plan: MergePlan } | { ok: false; report: ImportReport } {
  const parsed = parseImportText(text, byteLength);
  if (!parsed.ok) {
    return { ok: false, report: buildFatalReport(fileName, parsed.error) };
  }
  return { ok: true, plan: buildMergePlan(parsed.payload, fileName, existingRecords, existingIdOrigins) };
}

export function buildExportPackage(
  records: WaypointRecord[],
  options: { device?: string; idOrigins?: Record<string, string>; isDemo?: boolean; exportedAt?: string } = {}
): Record<string, unknown> {
  const metadata: Record<string, unknown> = {};
  if (options.idOrigins && Object.keys(options.idOrigins).length > 0) {
    metadata.id_origins = options.idOrigins;
  }
  if (options.isDemo) metadata.is_demo = true;
  return {
    format: 'waypoint-export',
    version: 1,
    exported_at: options.exportedAt ?? new Date().toISOString(),
    device: options.device ?? (records[0]?.device || 'HUAWEI_WATCH_GT4'),
    ...(Object.keys(metadata).length > 0 ? { metadata } : {}),
    records
  };
}
