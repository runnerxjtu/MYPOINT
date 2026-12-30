/**
 * WAYPOINT single-point check-in record model.
 * Field layout follows the WAYPOINT 0.1 handover document section 4.1.
 */

import { formatIsoUtc } from './format.js';

export var DEVICE_NAME = 'HUAWEI_WATCH_GT4';
export var RECORD_TYPE = 'check_in';
export var RECORD_SOURCE = 'watch_gnss';
export var COORD_SYSTEM_WGS84 = 'WGS84';
export var COORD_SYSTEM_UNKNOWN = 'UNKNOWN';

// Valid record time lower bound: 2020-01-01T00:00:00.000Z.
// Used to reject values that are clearly not an absolute epoch timestamp.
var MIN_VALID_TIME_MS = 1577836800000;
// Epoch seconds are ~1.7e9, epoch milliseconds are ~1.7e12.
var SECONDS_THRESHOLD = 100000000000;
var MAX_FUTURE_SKEW_MS = 86400000;

var lastGeneratedMs = 0;
var sameMsCounter = 0;

function toHexFixed(value, length) {
  var hex = value.toString(16);
  while (hex.length < length) {
    hex = '0' + hex;
  }
  return hex;
}

/**
 * Generates a unique id: epoch time + in-process collision counter + random suffix.
 */
export function createRecordId(nowMs) {
  var ms = typeof nowMs === 'number' && isFinite(nowMs) ? Math.floor(nowMs) : Date.now();
  if (ms === lastGeneratedMs) {
    sameMsCounter += 1;
  } else {
    lastGeneratedMs = ms;
    sameMsCounter = 0;
  }
  var randomPart = toHexFixed(Math.floor(Math.random() * 0xFFFFFF), 6);
  return 'wp-' + ms.toString(36) + '-' + sameMsCounter.toString(36) + '-' + randomPart;
}

export function isValidCoordinate(latitude, longitude) {
  var lat = Number(latitude);
  var lng = Number(longitude);
  if (!isFinite(lat) || !isFinite(lng)) {
    return false;
  }
  if (lat < -90 || lat > 90 || lng < -180 || lng > 180) {
    return false;
  }
  // (0, 0) is treated as an invalid fix (default/empty value).
  if (lat === 0 && lng === 0) {
    return false;
  }
  return true;
}

/**
 * The official Lite Wearable doc does not declare the unit of GeolocationResponse.time.
 * Accept both epoch seconds and epoch milliseconds when the value is plausible,
 * otherwise fall back to the device clock and keep the raw value in timestamp_raw.
 */
export function resolveRecordTime(timestampRaw, fallbackMs) {
  var fallback = typeof fallbackMs === 'number' && isFinite(fallbackMs) ? fallbackMs : Date.now();
  var raw = Number(timestampRaw);
  var hasRaw = typeof timestampRaw === 'number' && isFinite(raw) && raw > 0;
  if (hasRaw) {
    var candidateMs = raw < SECONDS_THRESHOLD ? raw * 1000 : raw;
    if (candidateMs >= MIN_VALID_TIME_MS && candidateMs <= fallback + MAX_FUTURE_SKEW_MS) {
      return { ms: candidateMs, source: 'api_time' };
    }
  }
  return { ms: fallback, source: 'device_clock_fallback' };
}

function positiveNumberOrNull(value) {
  if (typeof value !== 'number' || !isFinite(value) || value <= 0) {
    return null;
  }
  return value;
}

function nonzeroNumberOrNull(value) {
  if (typeof value !== 'number' || !isFinite(value) || value === 0) {
    return null;
  }
  return value;
}

export function buildRecord(input) {
  var nowMs = typeof input.nowMs === 'number' && isFinite(input.nowMs) ? input.nowMs : Date.now();
  var timeInfo = resolveRecordTime(input.rawTime, nowMs);
  var rawTime = (typeof input.rawTime === 'number' && isFinite(input.rawTime)) ? input.rawTime : null;
  var coordSystem = input.coordSystem === COORD_SYSTEM_WGS84 ? COORD_SYSTEM_WGS84 : COORD_SYSTEM_UNKNOWN;
  return {
    id: input.id ? input.id : createRecordId(timeInfo.ms),
    device: DEVICE_NAME,
    record_type: RECORD_TYPE,
    latitude: Number(input.latitude),
    longitude: Number(input.longitude),
    coordinate_system: coordSystem,
    recorded_at: formatIsoUtc(timeInfo.ms),
    timestamp_raw: rawTime,
    accuracy_m: positiveNumberOrNull(input.accuracy),
    altitude_m: nonzeroNumberOrNull(input.altitude),
    source: RECORD_SOURCE,
    time_source: timeInfo.source
  };
}

export function isValidRecord(record) {
  if (!record || typeof record !== 'object') {
    return false;
  }
  if (typeof record.id !== 'string' || record.id.length === 0) {
    return false;
  }
  if (!isValidCoordinate(record.latitude, record.longitude)) {
    return false;
  }
  if (typeof record.recorded_at !== 'string' || isNaN(Date.parse(record.recorded_at))) {
    return false;
  }
  return true;
}
