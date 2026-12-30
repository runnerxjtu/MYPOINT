import { describe, expect, it } from 'vitest';
import { validateRecord } from './validate';
import { parseImportText, MAX_IMPORT_FILE_BYTES } from './parse-import';
import { buildMergePlan, buildExportPackage, planImportFromText } from './deduplicate';
import { computeStats, filterRecordsByDate, isInvalidDateRange, sortRecordsDesc } from './query';
import { DEMO_RECORDS } from './demo-records';
import { DemoDataSource } from '../services/demo-source';
import {
  loadImportedState,
  saveImportedState,
  clearImportedState,
  STORAGE_KEYS
} from '../services/storage';
import { toMapDisplayCoordinate, wgs84ToGcj02 } from '../map/coordinate';
import type { WaypointRecord } from './schema';

function sample(overrides: Partial<WaypointRecord> = {}): WaypointRecord {
  return {
    id: 'wp-test-1',
    device: 'HUAWEI_WATCH_GT4',
    record_type: 'check_in',
    latitude: 39.914417,
    longitude: 116.39647,
    coordinate_system: 'WGS84',
    recorded_at: '2026-12-29T10:00:00.000Z',
    timestamp_raw: 1798548000000,
    accuracy_m: null,
    altitude_m: null,
    source: 'watch_gnss',
    time_source: 'api_time',
    ...overrides
  };
}

describe('schema validation (8.1)', () => {
  it('accepts normal record and preserves unknown extra fields and original coordinates', () => {
    const res = validateRecord({ ...sample(), note: 'future field', extraNum: 42 });
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.record.latitude).toBe(39.914417);
      expect(res.record.note).toBe('future field');
      expect(res.record.extraNum).toBe(42);
    }
  });

  it('rejects missing / empty id', () => {
    expect(validateRecord({ ...sample(), id: undefined }).ok).toBe(false);
    expect(validateRecord({ ...sample(), id: '   ' }).ok).toBe(false);
    const noId = sample() as Partial<WaypointRecord>;
    delete noId.id;
    expect(validateRecord(noId).ok).toBe(false);
  });

  it('rejects non-number or string coordinates', () => {
    expect(validateRecord({ ...sample(), latitude: '39.9' }).ok).toBe(false);
    expect(validateRecord({ ...sample(), longitude: Number.NaN }).ok).toBe(false);
    expect(validateRecord({ ...sample(), longitude: Infinity }).ok).toBe(false);
  });

  it('rejects out-of-range latitude and longitude', () => {
    expect(validateRecord({ ...sample(), latitude: 90.0001 }).ok).toBe(false);
    expect(validateRecord({ ...sample(), latitude: -90.5 }).ok).toBe(false);
    expect(validateRecord({ ...sample(), longitude: 180.1 }).ok).toBe(false);
    expect(validateRecord({ ...sample(), longitude: -181 }).ok).toBe(false);
    expect(validateRecord({ ...sample(), latitude: 90, longitude: 180 }).ok).toBe(true);
  });

  it('rejects (0, 0) but accepts single-axis zero', () => {
    expect(validateRecord({ ...sample(), latitude: 0, longitude: 0 }).ok).toBe(false);
    expect(validateRecord({ ...sample(), latitude: 0, longitude: 10 }).ok).toBe(true);
    expect(validateRecord({ ...sample(), latitude: 10, longitude: 0 }).ok).toBe(true);
  });

  it('rejects invalid date and wrong record_type', () => {
    expect(validateRecord({ ...sample(), recorded_at: 'not-a-date' }).ok).toBe(false);
    expect(validateRecord({ ...sample(), record_type: 'track' }).ok).toBe(false);
  });

  it('handles UNKNOWN coordinate_system distinctly and rejects GCJ-02 label', () => {
    const unknown = validateRecord({ ...sample(), coordinate_system: 'UNKNOWN' });
    expect(unknown.ok).toBe(true);
    expect(validateRecord({ ...sample(), coordinate_system: 'GCJ-02' }).ok).toBe(false);
  });

  it('allows null accuracy/altitude/timestamp_raw without rejecting', () => {
    const res = validateRecord({ ...sample(), accuracy_m: null, altitude_m: null, timestamp_raw: null });
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.record.accuracy_m).toBeNull();
      expect(res.record.altitude_m).toBeNull();
      expect(res.record.timestamp_raw).toBeNull();
    }
  });

  it('rejects non-object rows (null, array, primitive)', () => {
    expect(validateRecord(null).ok).toBe(false);
    expect(validateRecord([]).ok).toBe(false);
    expect(validateRecord('x').ok).toBe(false);
  });
});

describe('JSON import format & limits (4.2, 4.3)', () => {
  it('parses Format A array and Format B waypoint-export package with id_origins metadata', () => {
    const a = parseImportText(JSON.stringify([sample()]));
    expect(a.ok).toBe(true);
    if (a.ok) expect(a.payload.format).toBe('array');

    const pkg = buildExportPackage([sample()], { idOrigins: { 'wp-test-1': 'legacy_generated' } });
    const b = parseImportText(JSON.stringify(pkg));
    expect(b.ok).toBe(true);
    if (b.ok) {
      expect(b.payload.format).toBe('waypoint-export');
      expect(b.payload.idOrigins['wp-test-1']).toBe('legacy_generated');
    }
  });

  it('gives understandable errors for bad JSON, empty input, unknown format/version, missing records', () => {
    for (const text of ['', '   \n', '{broken json', 'null', '123', '{"foo":1}', '{"records":[]}']) {
      expect(parseImportText(text).ok).toBe(false);
    }
    const unknownFormat = parseImportText(JSON.stringify({ format: 'other-export', version: 1, records: [] }));
    expect(unknownFormat.ok).toBe(false);
    if (!unknownFormat.ok) expect(unknownFormat.error).toContain('不支持的导出格式');

    const v2 = parseImportText(JSON.stringify({ format: 'waypoint-export', version: 2, records: [] }));
    expect(v2.ok).toBe(false);
    if (!v2.ok) expect(v2.error).toContain('version');

    const missingRecords = parseImportText(JSON.stringify({ format: 'waypoint-export', version: 1 }));
    expect(missingRecords.ok).toBe(false);

    const nonArrayRecords = parseImportText(JSON.stringify({ format: 'waypoint-export', version: 1, records: {} }));
    expect(nonArrayRecords.ok).toBe(false);
  });

  it('rejects oversized files and oversized arrays explicitly', () => {
    const huge = parseImportText('[' + 'a'.repeat(MAX_IMPORT_FILE_BYTES) + ']', MAX_IMPORT_FILE_BYTES + 10);
    expect(huge.ok).toBe(false);
    if (!huge.ok) expect(huge.error).toContain('5 MB');

    const manyItems = JSON.stringify(Array.from({ length: 50001 }, () => 1));
    expect(parseImportText(manyItems).ok).toBe(false);
  });

  it('supports empty array and all-invalid arrays with full report (never silent drop)', () => {
    const empty = planImportFromText('[]', 'empty.json', []);
    expect(empty.ok).toBe(true);
    if (empty.ok) {
      expect(empty.plan.report.parsedCount).toBe(0);
      expect(empty.plan.report.importedCount).toBe(0);
    }

    const bad = planImportFromText(JSON.stringify([{ id: '' }, null, sample({ id: 'ok-1' })]), 'part.json', []);
    expect(bad.ok).toBe(true);
    if (bad.ok) {
      const r = bad.plan.report;
      expect(r.parsedCount).toBe(3);
      expect(r.validCount).toBe(1);
      expect(r.invalidCount).toBe(2);
      expect(r.importedCount).toBe(1);
      expect(r.invalidItems).toHaveLength(2);
      expect(r.invalidItems[0].reason.length).toBeGreaterThan(0);
    }
  });
});

describe('deduplication & conflict rules', () => {
  it('deduplicates repeated IDs within the same file and against existing data', () => {
    const rec = sample({ id: 'dup-1' });
    const first = buildMergePlan(
      { format: 'array', items: [rec, { ...rec }, { ...rec }], idOrigins: {}, isDemoPackage: false },
      'a.json',
      []
    );
    expect(first.report.validCount).toBe(3);
    expect(first.report.importedCount).toBe(1);
    expect(first.report.duplicateCount).toBe(2);
    expect(first.mergedRecords).toHaveLength(1);

    // Re-import identical file -> 0 new records
    const second = buildMergePlan(
      { format: 'array', items: [rec], idOrigins: {}, isDemoPackage: false },
      'a.json',
      first.mergedRecords,
      first.mergedIdOrigins
    );
    expect(second.report.importedCount).toBe(0);
    expect(second.report.duplicateCount).toBe(1);
    expect(second.mergedRecords).toHaveLength(1);
  });

  it('keeps existing record on same-ID content conflict and never overwrites original coordinates', () => {
    const existing = sample({ id: 'conflict-1', latitude: 39.9, longitude: 116.3 });
    const incoming = sample({ id: 'conflict-1', latitude: 31.2, longitude: 121.5 });
    const out = buildMergePlan(
      { format: 'array', items: [incoming], idOrigins: {}, isDemoPackage: false },
      'conflict.json',
      [existing]
    );
    expect(out.report.conflictCount).toBe(1);
    expect(out.report.importedCount).toBe(0);
    expect(out.mergedRecords[0].latitude).toBe(39.9);
    expect(out.mergedRecords[0].longitude).toBe(116.3);
    expect(out.report.conflictItems[0].resolution).toContain('未覆盖');
  });
});

describe('Demo data & data sources (4.4, Task 1.7)', () => {
  it('has 30-50 DEMO records across multiple cities/dates, all clearly marked Demo and schema-valid', async () => {
    expect(DEMO_RECORDS.length).toBeGreaterThanOrEqual(30);
    expect(DEMO_RECORDS.length).toBeLessThanOrEqual(50);
    expect(new Set(DEMO_RECORDS.map((r) => r.source))).toEqual(new Set(['demo_simulated']));
    expect(DEMO_RECORDS.every((r) => String(r.demo_label).includes('示例'))).toBe(true);
    for (const r of DEMO_RECORDS) {
      expect(validateRecord(r).ok).toBe(true);
    }
    const source = new DemoDataSource();
    const records = await source.getRecords();
    expect(records).toHaveLength(DEMO_RECORDS.length);
    records[0].latitude = 1; // clone check
    expect(DEMO_RECORDS[0].latitude).not.toBe(1);
  });
});

describe('browser storage wrapper (4.5)', () => {
  function fakeStorage(): Storage & { data: Map<string, string> } {
    const data = new Map<string, string>();
    return {
      data,
      get length() { return data.size; },
      key: (i: number) => [...data.keys()][i] ?? null,
      getItem: (k: string) => (data.has(k) ? data.get(k)! : null),
      setItem: (k: string, v: string) => { data.set(k, String(v)); },
      removeItem: (k: string) => { data.delete(k); },
      clear: () => { data.clear(); }
    };
  }

  it('round-trips imported records, reloads after refresh, and separates Demo data', () => {
    const storage = fakeStorage();
    saveImportedState({ records: [sample({ id: 'persist-1' })], idOrigins: { 'persist-1': 'imported_file' } }, storage);
    const loaded = loadImportedState(storage);
    expect(loaded.records).toHaveLength(1);
    expect(loaded.records[0].id).toBe('persist-1');
    // Demo records never leak into the imported storage key
    expect(storage.data.get(STORAGE_KEYS.importedRecords)).not.toContain('demo_simulated');
  });

  it('clears only imported browser data', () => {
    const storage = fakeStorage();
    saveImportedState({ records: [sample()], idOrigins: {} }, storage);
    clearImportedState(storage);
    expect(loadImportedState(storage).records).toHaveLength(0);
  });

  it('surfaces quota/write errors instead of throwing silently', () => {
    const storage = fakeStorage();
    storage.setItem = () => { throw new Error('QuotaExceededError'); };
    const res = saveImportedState({ records: [sample()], idOrigins: {} }, storage);
    expect(res.ok).toBe(false);
  });
});

describe('date filter, sorting and statistics (Task 2/3)', () => {
  it('sorts newest-first and computes real First/Latest/total without guessing cities', () => {
    const list = [
      sample({ id: 'a', recorded_at: '2026-12-01T00:00:00.000Z' }),
      sample({ id: 'b', recorded_at: '2026-12-29T00:00:00.000Z', coordinate_system: 'UNKNOWN' }),
      sample({ id: 'c', recorded_at: '2026-12-15T00:00:00.000Z' })
    ];
    const sorted = sortRecordsDesc(list);
    expect(sorted.map((r) => r.id)).toEqual(['b', 'c', 'a']);
    const stats = computeStats(list);
    expect(stats.total).toBe(3);
    expect(stats.firstIso).toBe('2026-12-01T00:00:00.000Z');
    expect(stats.latestIso).toBe('2026-12-29T00:00:00.000Z');
    expect(stats.unknownCoordCount).toBe(1);
    expect('cities' in stats).toBe(false);

    const empty = computeStats([]);
    expect(empty.total).toBe(0);
    expect(empty.firstIso).toBeNull();
    expect(empty.latestIso).toBeNull();
  });

  it('filters by inclusive local date range and flags invalid range', () => {
    const d = new Date(2026, 11, 15, 12, 0, 0).toISOString();
    const list = [sample({ id: 'in-range', recorded_at: d }), sample({ id: 'out', recorded_at: '2026-12-01T00:00:00.000Z' })];
    const filtered = filterRecordsByDate(list, { startDate: '2026-12-15', endDate: '2026-12-15' });
    expect(filtered.map((r) => r.id)).toEqual(['in-range']);
    const badRange = { startDate: '2026-12-20', endDate: '2026-12-10' };
    expect(isInvalidDateRange(badRange)).toBe(true);
    expect(filterRecordsByDate(list, badRange)).toEqual([]);
  });
});

describe('coordinate layer (5.1 / 5.2)', () => {
  it('keeps WGS84 display coordinates identical on WGS84 base map and never mutates records', () => {
    const rec = sample({ latitude: 39.914417, longitude: 116.39647 });
    const copy = JSON.parse(JSON.stringify(rec));
    const c = toMapDisplayCoordinate(rec, 'WGS84');
    expect(c.lng).toBe(116.39647);
    expect(c.lat).toBe(39.914417);
    expect(c.appliedConversion).toBe('none');
    expect(rec).toEqual(copy);
  });

  it('does not label UNKNOWN as WGS84 or apply GCJ-02 transform to UNKNOWN rows', () => {
    const rec = sample({ coordinate_system: 'UNKNOWN' });
    const onGcj = toMapDisplayCoordinate(rec, 'GCJ-02');
    expect(onGcj.appliedConversion).toBe('none');
    expect(onGcj.warning).toContain('UNKNOWN');

    const wgs = sample({ coordinate_system: 'WGS84' });
    const onGcjWgs = toMapDisplayCoordinate(wgs, 'GCJ-02');
    expect(onGcjWgs.appliedConversion).toBe('wgs84_to_gcj02');
    // Original record fields untouched
    expect(wgs.longitude).toBe(116.39647);
  });

  it('applies GCJ-02 offset only inside China bounding box', () => {
    const beijing = wgs84ToGcj02(116.39647, 39.914417);
    expect(Math.hypot(beijing.lng - 116.39647, beijing.lat - 39.914417)).toBeGreaterThan(0.001);
    const tokyo = wgs84ToGcj02(139.7, 35.7);
    expect(tokyo).toEqual({ lng: 139.7, lat: 35.7 });
  });
});
