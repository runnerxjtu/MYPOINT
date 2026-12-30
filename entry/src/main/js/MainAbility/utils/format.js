/**
 * Formatting helpers for WAYPOINT (Lite Wearable JS, ES5-compatible).
 */

export function pad2(n) {
  return n < 10 ? '0' + n : '' + n;
}

function pad3(n) {
  if (n < 10) {
    return '00' + n;
  }
  if (n < 100) {
    return '0' + n;
  }
  return '' + n;
}

export function formatCoordinatePart(value, positiveHemisphere, negativeHemisphere) {
  var num = Number(value);
  if (!isFinite(num)) {
    return '—';
  }
  var text = Math.abs(num).toFixed(4) + '°';
  if (num > 0) {
    return text + ' ' + positiveHemisphere;
  }
  if (num < 0) {
    return text + ' ' + negativeHemisphere;
  }
  return text;
}

export function formatLatitude(latitude) {
  return formatCoordinatePart(latitude, 'N', 'S');
}

export function formatLongitude(longitude) {
  return formatCoordinatePart(longitude, 'E', 'W');
}

export function formatLocalTime(ms) {
  var num = Number(ms);
  if (!isFinite(num) || num <= 0) {
    return '—';
  }
  var date = new Date(num);
  if (isNaN(date.getTime())) {
    return '—';
  }
  return pad2(date.getMonth() + 1) + '-' + pad2(date.getDate()) + ' ' +
    pad2(date.getHours()) + ':' + pad2(date.getMinutes());
}

export function formatIsoUtc(ms) {
  var date = new Date(ms);
  if (typeof date.toISOString === 'function') {
    return date.toISOString();
  }
  return date.getUTCFullYear() + '-' + pad2(date.getUTCMonth() + 1) + '-' + pad2(date.getUTCDate()) +
    'T' + pad2(date.getUTCHours()) + ':' + pad2(date.getUTCMinutes()) + ':' + pad2(date.getUTCSeconds()) +
    '.' + pad3(date.getUTCMilliseconds()) + 'Z';
}

export function formatRecordTime(record) {
  if (!record) {
    return '—';
  }
  if (typeof record.recorded_at === 'string') {
    var parsed = Date.parse(record.recorded_at);
    if (!isNaN(parsed)) {
      return formatLocalTime(parsed);
    }
  }
  if (typeof record.timestamp_raw === 'number') {
    var raw = record.timestamp_raw;
    var normalized = raw < 100000000000 ? raw * 1000 : raw;
    return formatLocalTime(normalized);
  }
  return '—';
}
