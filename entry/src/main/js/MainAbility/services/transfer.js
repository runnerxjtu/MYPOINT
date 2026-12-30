import { readHistoryRow, encodeRecordValue, utf8ByteLength } from './record-store.js';

// WP2 resets deltas at each frame so pages can arrive in any order.
var alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

function base64(bytes) {
  var result = '';
  var bits = 0;
  var pending = 0;
  for (var i = 0; i < bytes.length; i++) {
    pending = (pending << 8) | bytes[i];
    bits += 8;
    while (bits >= 6) {
      bits -= 6;
      result += alphabet.charAt((pending >> bits) & 63);
    }
  }
  if (bits) result += alphabet.charAt((pending << (6 - bits)) & 63);
  return result;
}

function writeDelta(bytes, value) {
  var n = value < 0 ? -2 * value - 1 : 2 * value;
  while (n >= 128) {
    bytes.push(128 + n % 128);
    n = Math.floor(n / 128);
  }
  bytes.push(n);
}

// Zero is reserved for a fractional measurement in tenths.
function writeMeasurement(bytes, tenths) {
  if (tenths % 10 === 0 && tenths !== 0) writeDelta(bytes, tenths / 10);
  else {
    bytes.push(0);
    writeDelta(bytes, tenths);
  }
}

function scaled(value, scale) {
  var n = Math.round(value * scale);
  return Math.abs(n) <= 4000000000000000 && n / scale === value ? n : null;
}

// Only reconstruct IDs and raw times when exact. Other rows use the WP1 format.
function pack(bytes, row, previous) {
  var data = row[2];
  var ms = data[3];
  var suffix = row[0].slice(-6);
  if (row[1] !== 0 || !/^[0-9a-f]{6}$/.test(suffix) ||
      row[0] !== 'wp-' + ms.toString(36) + '-0-' + suffix) return false;
  var raw = data[4];
  if (raw !== null && raw !== ms && raw !== ms / 1000) return false;
  var lat = scaled(data[1], 10000000);
  var lng = scaled(data[2], 10000000);
  var accuracy = scaled(data[5], 10);
  var altitude = scaled(data[6], 10);
  if (lat === null || lng === null || (data[5] !== null && accuracy === null) ||
      (data[6] !== null && altitude === null)) return false;

  var seconds = Math.floor(ms / 1000);
  var coarse = lat % 1000 === 0 && lng % 1000 === 0;
  var flags = data[7] + data[8] * 2 + (raw === null ? 0 : raw === ms ? 4 : 8);
  if (ms % 1000) flags += 16;
  if (accuracy !== null) flags += 32;
  if (altitude !== null) flags += 64;
  if (coarse) flags += 128;
  var random = parseInt(suffix, 16);
  bytes.push(flags, random >> 16, (random >> 8) & 255, random & 255);
  writeDelta(bytes, seconds - previous.seconds);
  if (flags & 16) writeDelta(bytes, ms - seconds * 1000);
  var unit = coarse ? 1000 : 1;
  writeDelta(bytes, lat / unit - Math.round(previous.lat / unit));
  writeDelta(bytes, lng / unit - Math.round(previous.lng / unit));
  if (flags & 32) writeMeasurement(bytes, accuracy);
  if (flags & 64) writeMeasurement(bytes, altitude);
  previous.seconds = seconds;
  previous.lat = lat;
  previous.lng = lng;
  return true;
}

function frame(version, batch, offset, total, body) {
  var header = version + '|' + batch + '|' + offset + '|' + total + '|';
  var data = header + body;
  var sum = 0;
  for (var i = 0; i < data.length; i++) {
    sum = (sum + (i + 1) * data.charCodeAt(i)) % 65521;
  }
  return header + sum + '|' + body;
}

export function exportFrame(batch, offset, total, first, indexes, callback) {
  var bytes = [];
  var previous = { seconds: 0, lat: 0, lng: 0 };
  var legacy = [];
  var accepted = '';
  function addRow(position) {
    var index = indexes ? indexes[position] : first + position;
    readHistoryRow(index, function (error, record, origin) {
      if (error) {
        callback('第 ' + index + ' 条' + error);
        return;
      }
      var row = [record.id, origin, JSON.parse(encodeRecordValue(record))];
      var text;
      if (total > 1 && !legacy.length && pack(bytes, row, previous)) {
        text = frame('WP2', batch, offset, total, base64(bytes));
      } else if (bytes.length) {
        callback(null, accepted, position);
        return;
      } else {
        legacy.push(row);
        text = frame('WP1', batch, offset, total, JSON.stringify(legacy));
      }
      if (utf8ByteLength(text) > 240) {
        if (accepted) callback(null, accepted, position);
        else callback('第 ' + index + ' 条过长');
        return;
      }
      accepted = text;
      if (position + 1 === total || legacy.length === 2) callback(null, text, position + 1);
      else addRow(position + 1);
    });
  }
  addRow(offset);
}

function localDay(record) {
  var date = new Date(Date.parse(record.recorded_at));
  return date.getFullYear() * 10000 + (date.getMonth() + 1) * 100 + date.getDate();
}

// Device time can change. Never assume that same-day records are contiguous.
export function findDay(record, count, active, callback) {
  var target = localDay(record);
  var indexes = [];
  var index = 0;
  function next() {
    if (!active()) return;
    index += 1;
    readHistoryRow(index, function (error, row) {
      if (!active()) return;
      if (error) {
        callback('第 ' + index + ' 条' + error);
        return;
      }
      if (localDay(row) === target) indexes.push(index);
      if (index === count) callback(null, indexes);
      else if (index % 8 === 0) setTimeout(next, 0);
      else next();
    });
  }
  next();
}
