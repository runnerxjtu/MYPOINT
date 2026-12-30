/**
 * Local persistence adapter for Lite Wearable, based on @system.storage.
 *
 * Measured on DevEco liteWearable Previewer: a single storage.set value longer than
 * 128 UTF-8 bytes fails with code=202 ("Invalid parameter"). Keys are limited to
 * 32 characters and cannot contain \ / " * + , : ; < = > ? [ ] | \x7F.
 *
 * Storage layout (one record per key, keys <= 32 chars):
 *   wp_meta_v1        -> {"v":1,"count":N,"last_id":"..."} (~50 bytes)
 *   wp_rec_<index>    -> compact array encoding of one logical record (~60-95 bytes)
 *   wp_id_<index>     -> raw record.id string (<= 128 UTF-8 bytes), written since v0.2
 *
 * v0.2 batch history reading (loadAllRecords) never passes meta.last_id to every row:
 * it prefers wp_id_<index>, falls back to a legacy plain-JSON record's own id, and
 * otherwise derives a deterministic wp-legacy-<index>-<tsMs> compatibility ID.
 *
 * Compact format: [2, lat, lng, epochMs, rawTime, accuracyM, altitudeM, csFlag, tsSrcFlag]
 * Fixed fields (device, record_type, source) and recorded_at (rebuilt via formatIsoUtc)
 * are reconstructed on read so the in-memory logical record keeps the full 4.1 schema.
 * Plain JSON object values are still accepted on read for backward compatibility.
 * The meta key is written only after the record key write succeeds.
 */

import storage from '@system.storage';
import {
  isValidRecord,
  DEVICE_NAME,
  RECORD_TYPE,
  RECORD_SOURCE,
  COORD_SYSTEM_WGS84,
  COORD_SYSTEM_UNKNOWN
} from '../utils/record.js';
import { formatIsoUtc } from '../utils/format.js';

export var MAX_RECORDS = 500;
export var META_KEY = 'wp_meta_v1';
export var RECORD_KEY_PREFIX = 'wp_rec_';
export var ID_KEY_PREFIX = 'wp_id_';
export var MAX_VALUE_BYTES = 128;
var META_VERSION = 1;
var COMPACT_VERSION = 2;

export function recordKey(index) {
  return RECORD_KEY_PREFIX + index;
}

export function idKey(index) {
  return ID_KEY_PREFIX + index;
}

export function utf8ByteLength(text) {
  var bytes = 0;
  for (var i = 0; i < text.length; i++) {
    var code = text.charCodeAt(i);
    if (code < 0x80) {
      bytes += 1;
    } else if (code < 0x800) {
      bytes += 2;
    } else if (code >= 0xD800 && code <= 0xDBFF && i + 1 < text.length &&
      text.charCodeAt(i + 1) >= 0xDC00 && text.charCodeAt(i + 1) <= 0xDFFF) {
      bytes += 4;
      i += 1;
    } else {
      bytes += 3;
    }
  }
  return bytes;
}

function nullableNumber(value) {
  return typeof value === 'number' && isFinite(value) ? value : null;
}

/**
 * Encodes a logical record into a compact array JSON string <= 128 UTF-8 bytes.
 */
export function encodeRecordValue(record) {
  var tsMs = Date.parse(record.recorded_at);
  var safeTsMs = isFinite(tsMs) ? tsMs : 0;
  var csFlag = record.coordinate_system === COORD_SYSTEM_WGS84 ? 1 : 0;
  var tsSrcFlag = record.time_source === 'api_time' ? 1 : 0;
  return JSON.stringify([
    COMPACT_VERSION,
    record.latitude,
    record.longitude,
    safeTsMs,
    nullableNumber(record.timestamp_raw),
    nullableNumber(record.accuracy_m),
    nullableNumber(record.altitude_m),
    csFlag,
    tsSrcFlag
  ]);
}

/**
 * Decodes a stored value back into the full logical record structure (or null).
 * Plain JSON objects from the earlier layout are returned unchanged.
 */
export function decodeRecordValue(rawValue, metaLastId) {
  var parsed = JSON.parse(rawValue);
  if (!parsed || Object.prototype.toString.call(parsed) !== '[object Array]') {
    return parsed;
  }
  if (parsed.length !== 9 || parsed[0] !== COMPACT_VERSION) {
    return null;
  }
  if (typeof parsed[1] !== 'number' || typeof parsed[2] !== 'number' || typeof parsed[3] !== 'number' ||
      (parsed[7] !== 0 && parsed[7] !== 1) || (parsed[8] !== 0 && parsed[8] !== 1)) {
    return null;
  }
  var lat = Number(parsed[1]);
  var lng = Number(parsed[2]);
  var tsMs = Number(parsed[3]);
  if (!isFinite(lat) || !isFinite(lng) || !isFinite(tsMs)) {
    return null;
  }
  var rawTime = nullableNumber(parsed[4]);
  var acc = nullableNumber(parsed[5]);
  var alt = nullableNumber(parsed[6]);
  var timeSource = parsed[8] === 1 ? 'api_time' : 'device_clock_fallback';
  return {
    id: typeof metaLastId === 'string' ? metaLastId : '',
    device: DEVICE_NAME,
    record_type: RECORD_TYPE,
    latitude: lat,
    longitude: lng,
    coordinate_system: parsed[7] === 1 ? COORD_SYSTEM_WGS84 : COORD_SYSTEM_UNKNOWN,
    recorded_at: formatIsoUtc(tsMs),
    timestamp_raw: rawTime,
    accuracy_m: acc,
    altitude_m: alt,
    source: RECORD_SOURCE,
    time_source: timeSource
  };
}

function isBlank(raw) {
  return raw === '' || raw === null || typeof raw === 'undefined';
}

function isIntegerInRange(value, min, max) {
  return typeof value === 'number' && isFinite(value) && Math.floor(value) === value &&
    value >= min && value <= max;
}

/**
 * Loads persisted state.
 * callback(error, state), state = { count, lastRecord, readWarning }
 * Errors are reported explicitly so the caller never silently overwrites existing data.
 */
export function loadState(callback) {
  var finished = false;
  function finish(error, state) {
    if (finished) {
      return;
    }
    finished = true;
    callback(error, state);
  }

  try {
    storage.get({
      key: META_KEY,
      default: '',
      success: function (rawMeta) {
        try {
          if (isBlank(rawMeta)) {
            finish(null, { count: 0, lastRecord: null, readWarning: false });
            return;
          }
          var meta = JSON.parse(rawMeta);
          if (!meta || meta.v !== META_VERSION || !isIntegerInRange(meta.count, 0, MAX_RECORDS)) {
            finish({ type: 'CORRUPT_META', stage: 'meta', code: 'PARSE', message: 'invalid meta' }, null);
            return;
          }
          if (meta.purge !== undefined) {
            if (meta.count !== 0 || !isIntegerInRange(meta.purge, 1, MAX_RECORDS)) {
              finish({ type: 'CORRUPT_META' }, null);
              return;
            }
            removeArchivedRows(meta.purge, function (error) {
              finish(error, error ? null : { count: 0, lastRecord: null, readWarning: false });
            });
            return;
          }
          if (meta.count === 0) {
            finish(null, { count: 0, lastRecord: null, readWarning: false });
            return;
          }
          storage.get({
            key: recordKey(meta.count),
            default: '',
            success: function (rawRecord) {
              var lastRecord = null;
              var readWarning = false;
              if (isBlank(rawRecord)) {
                readWarning = true;
              } else {
                try {
                  var record = decodeRecordValue(rawRecord, meta.last_id);
                  if (isValidRecord(record)) {
                    lastRecord = record;
                  } else {
                    readWarning = true;
                  }
                } catch (parseError) {
                  readWarning = true;
                }
              }
              var state = { count: meta.count, lastRecord: lastRecord, readWarning: readWarning };
              if (isIntegerInRange(meta.sent, 1, meta.count)) {
                state.sent = meta.sent;
              }
              finish(null, state);
            },
            fail: function (data, code) {
              finish({ type: 'READ_FAIL', stage: 'last_record', code: code, message: data }, null);
            }
          });
        } catch (parseError) {
          finish({ type: 'CORRUPT_META', stage: 'meta', code: 'PARSE', message: String((parseError && parseError.message) || parseError) }, null);
        }
      },
      fail: function (data, code) {
        finish({ type: 'READ_FAIL', stage: 'meta', code: code, message: data }, null);
      }
    });
  } catch (e) {
    finish({ type: 'READ_FAIL', stage: 'meta', code: 'EXCEPTION', message: String((e && e.message) || e) }, null);
  }
}

function isPlainObjectValue(rawValue) {
  try {
    var parsed = JSON.parse(rawValue);
    return !!parsed && Object.prototype.toString.call(parsed) !== '[object Array]' &&
      typeof parsed === 'object';
  } catch (e) {
    return false;
  }
}

/**
 * Deterministic compatibility ID for v0.1 compact records that had no wp_id_<index>.
 * This is NOT the original random ID (which was not persisted per row); it is stable
 * across repeated reads and unique by 1-based storage index.
 */
export function buildLegacyRecordId(index, record) {
  var ms = record && typeof record.recorded_at === 'string' ? Date.parse(record.recorded_at) : NaN;
  var safeMs = isFinite(ms) ? Math.floor(ms) : 0;
  return 'wp-legacy-' + index + '-' + safeMs;
}

/**
 * Appends one record at index currentCount + 1.
 * callback(error, { count, lastRecord })
 * Write order: wp_rec_<n> -> wp_id_<n> -> wp_meta_v1. The UI must only increase its
 * counter after callback succeeds; meta count never advances past an incomplete row.
 */
export function appendRecord(record, currentCount, callback, sent) {
  var finished = false;
  function finish(error, result) {
    if (finished) {
      return;
    }
    finished = true;
    callback(error, result);
  }

  if (!isIntegerInRange(currentCount, 0, MAX_RECORDS - 1)) {
    finish({ type: 'LIMIT_REACHED', stage: 'check', code: 'LIMIT', message: 'max records reached' }, null);
    return;
  }

  var nextCount = currentCount + 1;
  var serialized = '';
  var idText = '';
  var metaText = '';
  if (!record || typeof record.id !== 'string' || record.id.length === 0) {
    finish({ type: 'WRITE_FAIL', stage: 'serialize', code: 'INVALID_ID', message: 'record.id must be a non-empty string' }, null);
    return;
  }
  try {
    serialized = encodeRecordValue(record);
    idText = record.id;
    var meta = {
      v: META_VERSION,
      count: nextCount,
      last_id: record.id
    };
    if (isIntegerInRange(sent, 1, currentCount)) {
      meta.sent = sent;
    }
    metaText = JSON.stringify(meta);
  } catch (e) {
    finish({ type: 'WRITE_FAIL', stage: 'serialize', code: 'EXCEPTION', message: String((e && e.message) || e) }, null);
    return;
  }

  // Defensive check so an oversized value is never handed to storage.set.
  if (utf8ByteLength(serialized) > MAX_VALUE_BYTES ||
    utf8ByteLength(idText) > MAX_VALUE_BYTES ||
    utf8ByteLength(metaText) > MAX_VALUE_BYTES) {
    finish({ type: 'WRITE_FAIL', stage: 'serialize', code: 'VALUE_TOO_LARGE', message: 'value exceeds 128 bytes' }, null);
    return;
  }

  try {
    storage.set({
      key: recordKey(nextCount),
      value: serialized,
      success: function () {
        try {
          storage.set({
            key: idKey(nextCount),
            value: idText,
            success: function () {
              try {
                storage.set({
                  key: META_KEY,
                  value: metaText,
                  success: function () {
                    finish(null, { count: nextCount, lastRecord: record });
                  },
                  fail: function (data, code) {
                    finish({ type: 'WRITE_FAIL', stage: 'meta', code: code, message: data }, null);
                  }
                });
              } catch (e4) {
                finish({ type: 'WRITE_FAIL', stage: 'meta', code: 'EXCEPTION', message: String((e4 && e4.message) || e4) }, null);
              }
            },
            fail: function (data, code) {
              finish({ type: 'WRITE_FAIL', stage: 'id', code: code, message: data }, null);
            }
          });
        } catch (e2) {
          finish({ type: 'WRITE_FAIL', stage: 'id', code: 'EXCEPTION', message: String((e2 && e2.message) || e2) }, null);
        }
      },
      fail: function (data, code) {
        finish({ type: 'WRITE_FAIL', stage: 'record', code: code, message: data }, null);
      }
    });
  } catch (e) {
    finish({ type: 'WRITE_FAIL', stage: 'record', code: 'EXCEPTION', message: String((e && e.message) || e) }, null);
  }
}

/**
 * Reads all persisted history rows in storage index order (1..meta.count).
 * callback(error, result) where result = { records, count, readWarnings, idOrigins }:
 *   - count: persisted meta.count
 *   - records: valid WaypointRecord objects in ascending index order (pure schema fields)
 *   - readWarnings: per-row warnings { index, type, code?, message } (corrupt/read-fail rows skipped)
 *   - idOrigins: map record.id -> 'id_key' | 'legacy_json' | 'legacy_generated'
 * Fatal meta read/parse errors call callback(error, null). Never calls callback twice.
 */
export function loadAllRecords(callback) {
  var finished = false;
  function finish(error, result) {
    if (finished) {
      return;
    }
    finished = true;
    callback(error, result);
  }

  function readMetaAndRows(meta) {
    var records = [];
    var readWarnings = [];
    var idOrigins = {};
    var usedIds = {};
    var total = meta.count;
    var current = 1;

    function nextRow() {
      if (finished) {
        return;
      }
      if (current > total) {
        finish(null, {
          records: records,
          count: total,
          readWarnings: readWarnings,
          idOrigins: idOrigins
        });
        return;
      }
      var index = current;
      current += 1;
      readRow(index, nextRow);
    }

    function readRow(index, done) {
      var stepFinished = false;
      function once(callbackFn) {
        if (stepFinished) {
          return;
        }
        stepFinished = true;
        callbackFn();
      }

      function finishRecord(record, origin) {
        if (!record || typeof record.id !== 'string' || !isValidRecord(record)) {
          readWarnings.push({ index: index, type: 'INVALID_RECORD', message: 'decoded record failed validation' });
          done();
          return;
        }
        if (usedIds[record.id]) {
          var baseId = record.id;
          record.id = baseId + '-' + index;
          while (usedIds[record.id]) {
            record.id += '0';
          }
          readWarnings.push({ index: index, type: 'DUPLICATE_ID_RESOLVED', message: 'duplicate id renamed from ' + baseId });
        }
        usedIds[record.id] = true;
        idOrigins[record.id] = origin;
        records.push(record);
        done();
      }

      function resolveIdAndFinish(rawRec, decoded) {
        var legacyJson = isPlainObjectValue(rawRec);
        var legacyOwnId = legacyJson && typeof decoded.id === 'string' && decoded.id.length > 0 ? decoded.id : null;
        var key = idKey(index);
        var idDone = false;
        function applyId(storedId) {
          if (idDone) {
            return;
          }
          idDone = true;
          var finalRec = decoded;
          var origin;
          if (typeof storedId === 'string' && storedId.length > 0) {
            finalRec.id = storedId;
            origin = 'id_key';
          } else if (legacyOwnId) {
            finalRec.id = legacyOwnId;
            origin = 'legacy_json';
          } else {
            finalRec.id = buildLegacyRecordId(index, decoded);
            origin = 'legacy_generated';
          }
          finishRecord(finalRec, origin);
        }

        try {
          storage.get({
            key: key,
            default: '',
            success: function (rawId) {
              applyId(rawId);
            },
            fail: function (data, code) {
              readWarnings.push({ index: index, type: 'READ_ID_FAIL', code: code, message: String(data) });
              applyId('');
            }
          });
        } catch (e) {
          readWarnings.push({ index: index, type: 'READ_ID_EXCEPTION', message: String((e && e.message) || e) });
          applyId('');
        }
      }

      try {
        storage.get({
          key: recordKey(index),
          default: '',
          success: function (rawRec) {
            once(function () {
              if (isBlank(rawRec)) {
                readWarnings.push({ index: index, type: 'MISSING_RECORD', message: 'record key is blank' });
                done();
                return;
              }
              var decoded = null;
              try {
                decoded = decodeRecordValue(rawRec, meta.last_id);
              } catch (parseErr) {
                decoded = null;
              }
              if (!decoded || typeof decoded !== 'object') {
                readWarnings.push({ index: index, type: 'CORRUPT_RECORD', message: 'record JSON decode failed' });
                done();
                return;
              }
              resolveIdAndFinish(rawRec, decoded);
            });
          },
          fail: function (data, code) {
            once(function () {
              readWarnings.push({ index: index, type: 'READ_RECORD_FAIL', code: code, message: String(data) });
              done();
            });
          }
        });
      } catch (e) {
        once(function () {
          readWarnings.push({ index: index, type: 'READ_RECORD_EXCEPTION', message: String((e && e.message) || e) });
          done();
        });
      }
    }

    nextRow();
  }

  try {
    storage.get({
      key: META_KEY,
      default: '',
      success: function (rawMeta) {
        if (finished) {
          return;
        }
        try {
          if (isBlank(rawMeta)) {
            finish(null, { records: [], count: 0, readWarnings: [], idOrigins: {} });
            return;
          }
          var meta = JSON.parse(rawMeta);
          if (!meta || meta.v !== META_VERSION || !isIntegerInRange(meta.count, 0, MAX_RECORDS)) {
            finish({ type: 'CORRUPT_META', stage: 'meta', code: 'PARSE', message: 'invalid meta' }, null);
            return;
          }
          readMetaAndRows(meta);
        } catch (parseError) {
          finish({ type: 'CORRUPT_META', stage: 'meta', code: 'PARSE', message: String((parseError && parseError.message) || parseError) }, null);
        }
      },
      fail: function (data, code) {
        finish({ type: 'READ_FAIL', stage: 'meta', code: code, message: data }, null);
      }
    });
  } catch (e) {
    finish({ type: 'READ_FAIL', stage: 'meta', code: 'EXCEPTION', message: String((e && e.message) || e) }, null);
  }
}

/**
 * Wraps loadAllRecords result into the waypoint-export v1 package (Task 6).
 * Original coordinates and schema fields are untouched; id provenance goes in metadata.id_origins.
 */
export function buildExportPackage(readResult, exportedAtIso) {
  var data = readResult || {};
  return {
    format: 'waypoint-export',
    version: 1,
    exported_at: typeof exportedAtIso === 'string' && exportedAtIso.length > 0 ? exportedAtIso : formatIsoUtc(Date.now()),
    device: DEVICE_NAME,
    metadata: {
      id_origins: data.idOrigins || {},
      count_reported: typeof data.count === 'number' ? data.count : 0,
      id_origin_note: 'legacy_generated is a deterministic compatibility ID, not the unrecovered original random ID'
    },
    records: Array.isArray(data.records) ? data.records : []
  };
}

// Read one row without constructing a history array. An I/O error on an ID key
// must not be treated as a missing legacy ID, or re-scanning could duplicate it.
function readKey(key, callback) {
  var done = false;
  function finish(error, value) {
    if (done) return;
    done = true;
    callback(error, value);
  }
  try {
    storage.get({
      key: key,
      default: '',
      success: function (value) { finish(null, value); },
      fail: function () { finish('读取失败'); }
    });
  } catch (error) {
    finish('读取失败');
  }
}

export function readHistoryRow(index, callback) {
  readKey(recordKey(index), function (error, raw) {
    if (error || isBlank(raw)) {
      callback(error || '记录缺失');
      return;
    }
    var record;
    try {
      record = decodeRecordValue(raw, '');
    } catch (ignored) {
      record = null;
    }
    if (!record || typeof record !== 'object') {
      callback('记录损坏');
      return;
    }
    readKey(idKey(index), function (idError, id) {
      if (idError) {
        callback(idError);
        return;
      }
      var origin = id ? 0 : (record.id ? 1 : 2);
      record.id = id || record.id || buildLegacyRecordId(index, record);
      if (!isValidRecord(record)) {
        callback('记录无效');
        return;
      }
      callback(null, record, origin);
    });
  });
}

function saveMeta(meta, callback) {
  var value = JSON.stringify(meta);
  if (utf8ByteLength(value) > MAX_VALUE_BYTES) {
    callback('元数据过长');
    return;
  }
  try {
    storage.set({
      key: META_KEY,
      value: value,
      success: function () { callback(null); },
      fail: function () { callback('写入失败'); }
    });
  } catch (error) {
    callback('写入失败');
  }
}

// The watch cannot receive a scan acknowledgement. Only advance the contiguous
// checkpoint after the wearer explicitly confirms the complete receipt.
export function confirmArchive(count, lastId, callback) {
  readKey(META_KEY, function (error, raw) {
    var meta;
    try { meta = JSON.parse(raw); } catch (ignored) { meta = null; }
    if (error || !meta || meta.v !== META_VERSION || meta.count !== count ||
        meta.last_id !== lastId || !isIntegerInRange(count, 1, MAX_RECORDS)) {
      callback('请重新读取记录');
      return;
    }
    meta.sent = count;
    saveMeta(meta, callback);
  });
}

// Commit a durable cleanup marker before touching any data. A restart resumes
// the same idempotent operation, and recording stays blocked until it completes.
function removeArchivedRows(count, callback) {
  var cursor = count * 2;
  function next() {
    if (cursor === 0) {
      saveMeta({ v: META_VERSION, count: 0, last_id: '' }, callback);
      return;
    }
    var index = Math.ceil(cursor / 2);
    var key = cursor % 2 === 0 ? idKey(index) : recordKey(index);
    cursor -= 1;
    function advance() {
      if (cursor % 10 === 0) setTimeout(next, 0);
      else next();
    }
    readKey(key, function (error, value) {
      if (error) {
        callback(error);
      } else if (isBlank(value)) {
        advance();
      } else {
        try {
          storage.delete({ key: key, success: advance, fail: function () { callback('清理中断'); } });
        } catch (ignored) {
          callback('清理中断');
        }
      }
    });
  }
  next();
}

export function clearArchived(count, lastId, callback) {
  readKey(META_KEY, function (error, raw) {
    var meta;
    try { meta = JSON.parse(raw); } catch (ignored) { meta = null; }
    if (error || !meta || meta.v !== META_VERSION || meta.count !== count || meta.sent !== count ||
        meta.last_id !== lastId || !isIntegerInRange(count, 1, MAX_RECORDS)) {
      callback('仍有未确认的记录');
      return;
    }
    saveMeta({ v: META_VERSION, count: 0, purge: count }, function (saveError) {
      if (saveError) callback(saveError);
      else removeArchivedRows(count, callback);
    });
  });
}
