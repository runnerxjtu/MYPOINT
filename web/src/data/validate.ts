import type { CoordinateSystem, WaypointRecord } from './schema';

export const KNOWN_RECORD_KEYS = [
  'id',
  'device',
  'record_type',
  'latitude',
  'longitude',
  'coordinate_system',
  'recorded_at',
  'timestamp_raw',
  'accuracy_m',
  'altitude_m',
  'source',
  'time_source'
] as const;

export type ValidationResult =
  | { ok: true; record: WaypointRecord }
  | { ok: false; reason: string };

function isNonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0;
}

function checkNullableNumber(
  value: unknown,
  fieldName: string,
  allowNegative: boolean
): { ok: true; value: number | null } | { ok: false; reason: string } {
  if (value === undefined || value === null) {
    return { ok: true, value: null };
  }
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return { ok: false, reason: `${fieldName} 必须为有限数值或 null` };
  }
  if (!allowNegative && value < 0) {
    return { ok: false, reason: `${fieldName} 不能为负数` };
  }
  return { ok: true, value };
}

/**
 * Validates one candidate against the core 4.1 schema. Never invents values for
 * missing core fields; nullable numeric fields default to null only when omitted/null.
 * Unknown extra fields are preserved verbatim; coordinates are never rewritten.
 */
export function validateRecord(candidate: unknown): ValidationResult {
  if (!candidate || typeof candidate !== 'object' || Array.isArray(candidate)) {
    return { ok: false, reason: '记录必须是 JSON 对象' };
  }
  const raw = candidate as Record<string, unknown>;

  if (!isNonEmptyString(raw.id)) {
    return { ok: false, reason: 'id 缺失或不是非空字符串' };
  }
  if (raw.id.length > 256) {
    return { ok: false, reason: 'id 长度超过 256 字符上限' };
  }

  if (typeof raw.latitude !== 'number' || !Number.isFinite(raw.latitude)) {
    return { ok: false, reason: 'latitude 必须是有限数值（不能是字符串或 NaN）' };
  }
  if (raw.latitude < -90 || raw.latitude > 90) {
    return { ok: false, reason: `纬度超出范围 [-90, 90]：${raw.latitude}` };
  }

  if (typeof raw.longitude !== 'number' || !Number.isFinite(raw.longitude)) {
    return { ok: false, reason: 'longitude 必须是有限数值（不能是字符串或 NaN）' };
  }
  if (raw.longitude < -180 || raw.longitude > 180) {
    return { ok: false, reason: `经度超出范围 [-180, 180]：${raw.longitude}` };
  }

  if (raw.latitude === 0 && raw.longitude === 0) {
    return { ok: false, reason: '坐标为 (0, 0)，视为无效定位点' };
  }

  if (raw.record_type !== 'check_in') {
    return { ok: false, reason: 'record_type 必须为 "check_in"' };
  }

  if (raw.coordinate_system !== 'WGS84' && raw.coordinate_system !== 'UNKNOWN') {
    return { ok: false, reason: 'coordinate_system 必须为 WGS84 或 UNKNOWN' };
  }

  if (typeof raw.recorded_at !== 'string' || raw.recorded_at.trim().length === 0 || Number.isNaN(Date.parse(raw.recorded_at))) {
    return { ok: false, reason: 'recorded_at 缺失或不是可解析的日期字符串' };
  }

  if (!isNonEmptyString(raw.device)) {
    return { ok: false, reason: 'device 缺失或不是非空字符串' };
  }
  if (!isNonEmptyString(raw.source)) {
    return { ok: false, reason: 'source 缺失或不是非空字符串' };
  }
  if (!isNonEmptyString(raw.time_source)) {
    return { ok: false, reason: 'time_source 缺失或不是非空字符串' };
  }

  const ts = checkNullableNumber(raw.timestamp_raw, 'timestamp_raw', false);
  if (!ts.ok) return { ok: false, reason: ts.reason };
  const acc = checkNullableNumber(raw.accuracy_m, 'accuracy_m', false);
  if (!acc.ok) return { ok: false, reason: acc.reason };
  const alt = checkNullableNumber(raw.altitude_m, 'altitude_m', true);
  if (!alt.ok) return { ok: false, reason: alt.reason };

  return {
    ok: true,
    record: {
      ...raw,
      id: raw.id,
      device: raw.device,
      record_type: 'check_in',
      latitude: raw.latitude,
      longitude: raw.longitude,
      coordinate_system: raw.coordinate_system as CoordinateSystem,
      recorded_at: raw.recorded_at,
      timestamp_raw: ts.value,
      accuracy_m: acc.value,
      altitude_m: alt.value,
      source: raw.source,
      time_source: raw.time_source
    }
  };
}

export function getExtraFields(record: WaypointRecord): Array<[string, unknown]> {
  const known = new Set<string>(KNOWN_RECORD_KEYS);
  return Object.keys(record)
    .filter((key) => !known.has(key))
    .sort()
    .map((key) => [key, record[key]]);
}
