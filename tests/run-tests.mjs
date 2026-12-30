/**
 * WAYPOINT 0.1 - Node logic simulation tests.
 *
 * IMPORTANT: these tests simulate the Lite Wearable JS logic with mocked
 * @system.geolocation / @system.storage and a simulated page instance.
 * They are NOT device, emulator or previewer runs.
 *
 * Run: node --import ./tests/register.mjs tests/run-tests.mjs
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import * as format from '../entry/src/main/js/MainAbility/utils/format.js';
import * as recordModel from '../entry/src/main/js/MainAbility/utils/record.js';
import * as locationService from '../entry/src/main/js/MainAbility/services/location.js';
import * as recordStore from '../entry/src/main/js/MainAbility/services/record-store.js';
import pageDef from '../entry/src/main/js/MainAbility/pages/index/index.js';
import {
  sleep,
  installWorld,
  createPageInstance,
  assertPageIdle,
  assertValidUtcIso
} from './helpers.mjs';

const testsDir = path.dirname(fileURLToPath(import.meta.url));
const cssPath = path.resolve(testsDir, '..', 'entry', 'src', 'main', 'js', 'MainAbility', 'pages', 'index', 'index.css');

const tests = [];
function test(id, name, fn) {
  tests.push({ id, name, fn });
}

function bootPage(storageOptions) {
  const env = installWorld(storageOptions);
  const page = createPageInstance(pageDef);
  page.onInit();
  return { world: env.world, storage: env.storage, page };
}

const fixEpoch = Date.now();

function makeFix(overrides) {
  return Object.assign({
    latitude: 25.0389,
    longitude: 102.7183,
    altitude: 0,
    accuracy: 0,
    time: fixEpoch
  }, overrides || {});
}

function autoSuccessGeo(world, fixOrFactory) {
  world.geo.getLocation = function (options) {
    world.geo.calls.push(options);
    const data = typeof fixOrFactory === 'function' ? fixOrFactory(world.geo.calls.length) : fixOrFactory;
    setTimeout(() => options.success(data), 1);
  };
}

function failGeo(world, code, message) {
  world.geo.getLocation = function (options) {
    world.geo.calls.push(options);
    options.fail(message || 'mock failure', code);
  };
}

function persistedRecord(index, overrides) {
  const input = Object.assign({
    id: 'wp-test-' + index,
    latitude: 25.0389,
    longitude: 102.7183,
    rawTime: 1798536600000 + index * 1000,
    accuracy: 8.5,
    altitude: 500,
    coordSystem: 'WGS84',
    nowMs: 1798536600000 + index * 1000
  }, overrides || {});
  return recordModel.buildRecord(input);
}

function buildPersistedStorage(count, lastRecordOverrides) {
  const initial = {};
  for (let i = 1; i <= count; i += 1) {
    const rec = i === count
      ? persistedRecord(i, lastRecordOverrides)
      : persistedRecord(i);
    initial['wp_rec_' + i] = JSON.stringify(rec);
  }
  initial['wp_meta_v1'] = JSON.stringify({ v: 1, count: count, last_id: 'wp-test-' + count });
  return { initial };
}

/* ------------------------------------------------------------------ */
/* Formatting (utils/format.js)                                        */
/* ------------------------------------------------------------------ */

test('UT-01', 'format: latitude/longitude hemispheres and invalid values', () => {
  assert.equal(format.formatLatitude(25.0389), '25.0389° N');
  assert.equal(format.formatLatitude(-33.8688), '33.8688° S');
  assert.equal(format.formatLatitude(0), '0.0000°');
  assert.equal(format.formatLatitude(NaN), '—');
  assert.equal(format.formatLatitude(undefined), '—');
  assert.equal(format.formatLongitude(102.7183), '102.7183° E');
  assert.equal(format.formatLongitude(-74.006), '74.0060° W');
  assert.equal(format.formatLongitude(0), '0.0000°');
  assert.equal(format.formatLongitude(Infinity), '—');
});

test('UT-02', 'format: ISO UTC, local time and record time fallbacks', () => {
  assert.equal(format.formatIsoUtc(0), '1970-01-01T00:00:00.000Z');
  assert.equal(format.formatIsoUtc(1798536600000), new Date(1798536600000).toISOString());
  assert.match(format.formatLocalTime(1798536600000), /^\d{2}-\d{2} \d{2}:\d{2}$/);
  assert.equal(format.formatLocalTime(0), '—');
  assert.equal(format.formatLocalTime('bad'), '—');
  const fromIso = format.formatRecordTime({ recorded_at: new Date(1798536600000).toISOString() });
  assert.match(fromIso, /^\d{2}-\d{2} \d{2}:\d{2}$/);
  const fromSeconds = format.formatRecordTime({ recorded_at: 'invalid', timestamp_raw: 1798536600 });
  assert.match(fromSeconds, /^\d{2}-\d{2} \d{2}:\d{2}$/);
  assert.equal(format.formatRecordTime(null), '—');
  assert.equal(format.formatRecordTime({}), '—');
});

/* ------------------------------------------------------------------ */
/* Record model (utils/record.js)                                      */
/* ------------------------------------------------------------------ */

test('UT-03', 'record: buildRecord keeps WGS84, null accuracy/altitude, UTC time', () => {
  const rec = recordModel.buildRecord({
    latitude: 25.0389,
    longitude: 102.7183,
    rawTime: 1798536600000,
    accuracy: 0,
    altitude: 0,
    coordSystem: 'WGS84',
    nowMs: 1798536600000
  });
  assert.equal(rec.device, 'HUAWEI_WATCH_GT4');
  assert.equal(rec.record_type, 'check_in');
  assert.equal(rec.source, 'watch_gnss');
  assert.equal(rec.coordinate_system, 'WGS84');
  assert.equal(rec.latitude, 25.0389);
  assert.equal(rec.longitude, 102.7183);
  assert.equal(rec.accuracy_m, null, 'accuracy 0 must become null');
  assert.equal(rec.altitude_m, null, 'altitude 0 must become null');
  assert.equal(rec.timestamp_raw, 1798536600000);
  assert.equal(rec.recorded_at, new Date(1798536600000).toISOString());
  assert.equal(rec.time_source, 'api_time');
  assert.match(rec.id, /^wp-[0-9a-z]+-[0-9a-z]+-[0-9a-f]{6}$/);
  assertValidUtcIso(rec.recorded_at);
  assert.equal(recordModel.isValidRecord(rec), true);
});

test('UT-04', 'record: seconds/milliseconds/fallback timestamp handling', () => {
  const ms = 1798536600000;
  const fromSeconds = recordModel.buildRecord({
    latitude: 1, longitude: 2, rawTime: 1798536600, nowMs: ms
  });
  assert.equal(fromSeconds.recorded_at, new Date(ms).toISOString());
  assert.equal(fromSeconds.timestamp_raw, 1798536600);
  assert.equal(fromSeconds.time_source, 'api_time');

  const fromMs = recordModel.buildRecord({
    latitude: 1, longitude: 2, rawTime: ms, nowMs: ms
  });
  assert.equal(fromMs.recorded_at, new Date(ms).toISOString());
  assert.equal(fromMs.time_source, 'api_time');

  const fallback = recordModel.buildRecord({
    latitude: 1, longitude: 2, rawTime: undefined, nowMs: ms
  });
  assert.equal(fallback.recorded_at, new Date(ms).toISOString());
  assert.equal(fallback.timestamp_raw, null);
  assert.equal(fallback.time_source, 'device_clock_fallback');

  const implausible = recordModel.buildRecord({
    latitude: 1, longitude: 2, rawTime: 5, nowMs: ms
  });
  assert.equal(implausible.timestamp_raw, 5);
  assert.equal(implausible.time_source, 'device_clock_fallback');

  const future = recordModel.buildRecord({
    latitude: 1, longitude: 2, rawTime: ms + 2 * 86400000, nowMs: ms
  });
  assert.equal(future.time_source, 'device_clock_fallback');
});

test('UT-05', 'record: coordinate system UNKNOWN when not confirmed, numeric edges', () => {
  const unknown = recordModel.buildRecord({
    latitude: -33.8688, longitude: 151.2093, coordSystem: 'UNKNOWN', nowMs: 1798536600000
  });
  assert.equal(unknown.coordinate_system, 'UNKNOWN');
  const wrong = recordModel.buildRecord({
    latitude: 1, longitude: 2, coordSystem: 'GCJ02', nowMs: 1798536600000
  });
  assert.equal(wrong.coordinate_system, 'UNKNOWN');
  const numeric = recordModel.buildRecord({
    latitude: 1, longitude: 2, accuracy: 12.5, altitude: -5, nowMs: 1798536600000
  });
  assert.equal(numeric.accuracy_m, 12.5);
  assert.equal(numeric.altitude_m, -5);
  const badAccuracy = recordModel.buildRecord({
    latitude: 1, longitude: 2, accuracy: 'x', altitude: 'x', nowMs: 1798536600000
  });
  assert.equal(badAccuracy.accuracy_m, null);
  assert.equal(badAccuracy.altitude_m, null);
});

test('UT-06', 'record: coordinate validity and unique id under collisions', () => {
  assert.equal(recordModel.isValidCoordinate(25.0389, 102.7183), true);
  assert.equal(recordModel.isValidCoordinate(-90, 180), true);
  assert.equal(recordModel.isValidCoordinate(0, 0), false);
  assert.equal(recordModel.isValidCoordinate(91, 0), false);
  assert.equal(recordModel.isValidCoordinate(0, 181), false);
  assert.equal(recordModel.isValidCoordinate(NaN, 10), false);
  assert.equal(recordModel.isValidCoordinate(10, Infinity), false);
  assert.equal(recordModel.isValidCoordinate(undefined, undefined), false);

  const ids = new Set();
  for (let i = 0; i < 2000; i += 1) {
    ids.add(recordModel.createRecordId(1798536600000));
  }
  assert.equal(ids.size, 2000, 'same-millisecond ids must stay unique');

  assert.equal(recordModel.isValidRecord(null), false);
  assert.equal(recordModel.isValidRecord({ id: '', latitude: 1, longitude: 2, recorded_at: '2026-12-29T00:00:00.000Z' }), false);
  assert.equal(recordModel.isValidRecord({ id: 'a', latitude: 0, longitude: 0, recorded_at: '2026-12-29T00:00:00.000Z' }), false);
  assert.equal(recordModel.isValidRecord({ id: 'a', latitude: 1, longitude: 2, recorded_at: 'not-a-date' }), false);
  assert.equal(recordModel.isValidRecord({ id: 'a', latitude: 1, longitude: 2, recorded_at: '2026-12-29T00:00:00.000Z' }), true);
});

/* ------------------------------------------------------------------ */
/* Location service (services/location.js)                             */
/* ------------------------------------------------------------------ */

test('UT-07', 'location: coordinate system resolution via getSupportedCoordTypes', () => {
  const env = installWorld();
  env.world.geo.coordTypes = ['wgs84'];
  assert.deepEqual(locationService.resolveCoordinateSystem(), { coordType: 'wgs84', coordinateSystem: 'WGS84' });

  env.world.geo.coordTypes = ['WGS84'];
  assert.deepEqual(locationService.resolveCoordinateSystem(), { coordType: 'wgs84', coordinateSystem: 'WGS84' });

  env.world.geo.coordTypes = ['gcj02'];
  assert.deepEqual(locationService.resolveCoordinateSystem(), { coordType: '', coordinateSystem: 'UNKNOWN' });

  env.world.geo.coordTypes = [];
  assert.deepEqual(locationService.resolveCoordinateSystem(), { coordType: 'wgs84', coordinateSystem: 'WGS84' });

  env.world.geo.getSupportedCoordTypes = function () { throw new Error('not supported'); };
  assert.deepEqual(locationService.resolveCoordinateSystem(), { coordType: 'wgs84', coordinateSystem: 'WGS84' });
});

test('UT-08', 'location: single-shot getLocation success, options and duplicate callback guard', () => {
  const env = installWorld();
  let captured = null;
  env.world.geo.getLocation = function (options) {
    env.world.geo.calls.push(options);
    captured = options;
  };
  const successes = [];
  const failures = [];
  locationService.requestCurrentLocation(
    (payload) => successes.push(payload),
    (payload) => failures.push(payload)
  );
  assert.equal(env.world.geo.calls.length, 1, 'getLocation must be called exactly once');
  assert.equal(captured.timeout, 60000);
  assert.equal(captured.coordType, 'wgs84');
  assert.equal(typeof captured.success, 'function');
  assert.equal(typeof captured.fail, 'function');
  captured.success({ latitude: 25.0389, longitude: 102.7183, accuracy: 0 });
  captured.fail('late failure', 800);
  assert.equal(successes.length, 1);
  assert.equal(failures.length, 0, 'late callbacks must be ignored');
  assert.equal(successes[0].coordinateSystem, 'WGS84');
});

test('UT-09', 'location: unknown coord type omits coordType and labels UNKNOWN', () => {
  const env = installWorld();
  env.world.geo.coordTypes = ['gcj02'];
  let captured = null;
  env.world.geo.getLocation = function (options) { captured = options; };
  let payload = null;
  locationService.requestCurrentLocation((p) => { payload = p; }, () => {});
  assert.equal('coordType' in captured, false);
  captured.success({ latitude: 1, longitude: 2 });
  assert.equal(payload.coordinateSystem, 'UNKNOWN');
  const rec = recordModel.buildRecord({
    latitude: 1, longitude: 2, coordSystem: payload.coordinateSystem, nowMs: 1798536600000
  });
  assert.equal(rec.coordinate_system, 'UNKNOWN');
});

test('UT-10', 'location: official error codes 601/602/800/802 and unknown codes', () => {
  assert.equal(locationService.describeLocationFailure(601).kind, 'PERMISSION_DENIED');
  assert.match(locationService.describeLocationFailure(601).message, /权限/);
  assert.equal(locationService.describeLocationFailure(602).kind, 'PERMISSION_DENIED');
  assert.match(locationService.describeLocationFailure(602).message, /权限/);
  assert.equal(locationService.describeLocationFailure(800).kind, 'LOCATION_FAILED');
  assert.match(locationService.describeLocationFailure(800).message, /超时/);
  assert.equal(locationService.describeLocationFailure(802).kind, 'LOCATION_FAILED');
  assert.match(locationService.describeLocationFailure(802).message, /未结束|稍后/);
  assert.equal(locationService.describeLocationFailure(500).message, '定位失败（错误码 500）');
  assert.equal(locationService.describeLocationFailure(NaN).message, '定位服务异常，请重试');
  assert.equal(locationService.describeLocationFailure('EXCEPTION').message, '定位服务异常，请重试');
});

test('UT-11', 'location: fail callback and thrown exception propagate', () => {
  const env = installWorld();
  let options = null;
  env.world.geo.getLocation = function (o) { options = o; };
  let failure = null;
  locationService.requestCurrentLocation(() => {}, (f) => { failure = f; });
  options.fail('timeout', 800);
  assert.equal(failure.code, 800);
  assert.equal(failure.coordinateSystem, 'WGS84');

  env.world.geo.getLocation = function () { throw new Error('boom'); };
  let thrown = null;
  locationService.requestCurrentLocation(() => {}, (f) => { thrown = f; });
  assert.equal(thrown.code, 'EXCEPTION');
  assert.match(thrown.message, /boom/);
});

test('UT-12', 'location: defensive guard timer settles with 800 and blocks late success', () => {
  const env = installWorld();
  const origSetTimeout = globalThis.setTimeout;
  const origClearTimeout = globalThis.clearTimeout;
  let guardFn = null;
  let cleared = 0;
  let options = null;
  globalThis.setTimeout = (fn) => { guardFn = fn; return 12345; };
  globalThis.clearTimeout = () => { cleared += 1; };
  env.world.geo.getLocation = function (o) { options = o; };
  let successPayload = null;
  let failurePayload = null;
  try {
    locationService.requestCurrentLocation(
      (p) => { successPayload = p; },
      (f) => { failurePayload = f; }
    );
    assert.equal(typeof guardFn, 'function');
    guardFn();
    assert.equal(failurePayload.code, 800);
    assert.equal(cleared, 1);
    options.success({ latitude: 1, longitude: 2 });
    assert.equal(successPayload, null, 'late success after guard timeout must be ignored');
  } finally {
    globalThis.setTimeout = origSetTimeout;
    globalThis.clearTimeout = origClearTimeout;
  }
});

/* ------------------------------------------------------------------ */
/* Record store (services/record-store.js)                             */
/* ------------------------------------------------------------------ */

test('UT-13', 'store: empty storage loads as zero records', () => {
  const env = installWorld();
  let result = null;
  let error = 'unset';
  recordStore.loadState((err, state) => { error = err; result = state; });
  assert.equal(error, null);
  assert.deepEqual(result, { count: 0, lastRecord: null, readWarning: false });
});

test('UT-14', 'store: append writes record then meta and keys obey storage constraints', () => {
  const env = installWorld();
  const rec = persistedRecord(1);
  let appendResult = null;
  let appendError = 'unset';
  recordStore.appendRecord(rec, 0, (err, result) => { appendError = err; appendResult = result; });
  assert.equal(appendError, null);
  assert.equal(appendResult.count, 1);
  assert.deepEqual(appendResult.lastRecord, rec);
  assert.equal(env.storage.map.has('wp_rec_1'), true);
  assert.equal(env.storage.map.get('wp_id_1'), rec.id);
  assert.equal(env.storage.map.has('wp_meta_v1'), true);
  assert.deepEqual(JSON.parse(env.storage.map.get('wp_meta_v1')), { v: 1, count: 1, last_id: rec.id });
  for (const key of env.storage.map.keys()) {
    assert.ok(key.length <= 32, 'storage key must be <= 32 chars: ' + key);
    assert.match(key, /^[A-Za-z0-9_]+$/, 'storage key must avoid special characters: ' + key);
  }
  const writes = env.storage.behavior.writeLog.map((w) => w.key);
  assert.deepEqual(writes, ['wp_rec_1', 'wp_id_1', 'wp_meta_v1'], 'record and id must be written before meta');
});

test('UT-16b', 'store: wp_id write failure reports WRITE_FAIL stage=id and meta stays untouched', () => {
  const env = installWorld({ failSetKeys: ['wp_id_1'] });
  let error = null;
  recordStore.appendRecord(persistedRecord(1), 0, (err) => { error = err; });
  assert.equal(error.type, 'WRITE_FAIL');
  assert.equal(error.stage, 'id');
  assert.equal(env.storage.map.has('wp_rec_1'), true);
  assert.equal(env.storage.map.has('wp_meta_v1'), false);
});

test('UT-15', 'store: reload returns persisted count and last record', () => {
  const env = installWorld();
  const rec = persistedRecord(3);
  let state = null;
  env.storage.map.set('wp_rec_1', JSON.stringify(persistedRecord(1)));
  env.storage.map.set('wp_meta_v1', JSON.stringify({ v: 1, count: 1, last_id: 'wp-test-1' }));
  recordStore.loadState((err, s) => { assert.equal(err, null); state = s; });
  assert.equal(state.count, 1);
  assert.equal(state.lastRecord.id, 'wp-test-1');

  // 3-level meta pointing at a valid record
  const env2 = installWorld({
    initial: {
      wp_rec_1: JSON.stringify(persistedRecord(1)),
      wp_rec_2: JSON.stringify(persistedRecord(2)),
      wp_rec_3: JSON.stringify(rec),
      wp_meta_v1: JSON.stringify({ v: 1, count: 3, last_id: rec.id })
    }
  });
  let state2 = null;
  recordStore.loadState((err, s) => { assert.equal(err, null); state2 = s; });
  assert.equal(env2.storage.map.size, 4);
  assert.equal(state2.count, 3);
  assert.equal(state2.lastRecord.id, rec.id);
  assert.equal(state2.readWarning, false);
});

test('UT-16', 'store: record write failure reports WRITE_FAIL and meta stays untouched', () => {
  const env = installWorld({ failSetKeys: ['wp_rec_1'] });
  let error = null;
  let result = 'unset';
  recordStore.appendRecord(persistedRecord(1), 0, (err, res) => { error = err; result = res; });
  assert.ok(error);
  assert.equal(error.type, 'WRITE_FAIL');
  assert.equal(error.stage, 'record');
  assert.equal(result, null);
  assert.equal(env.storage.map.has('wp_meta_v1'), false);
  assert.equal(env.storage.map.has('wp_rec_1'), false);
});

test('UT-17', 'store: meta write failure leaves previous meta and orphan record is reused', () => {
  const env = installWorld({ failSetKeys: ['wp_meta_v1'] });
  let error = null;
  let result = 'unset';
  recordStore.appendRecord(persistedRecord(1), 0, (err, res) => { error = err; result = res; });
  assert.equal(error.type, 'WRITE_FAIL');
  assert.equal(error.stage, 'meta');
  assert.equal(env.storage.map.has('wp_rec_1'), true, 'orphan record key may exist');
  assert.equal(env.storage.map.has('wp_meta_v1'), false, 'meta must not advance');

  env.storage.behavior.failSetKeys = [];
  let ok = null;
  recordStore.appendRecord(persistedRecord(1), 0, (err, res) => { assert.equal(err, null); ok = res; });
  assert.equal(ok.count, 1);
  assert.equal(env.storage.map.has('wp_rec_1'), true);
  assert.equal(env.storage.map.has('wp_rec_2'), false, 'retry must overwrite the same record key');
  const meta = JSON.parse(env.storage.map.get('wp_meta_v1'));
  assert.equal(meta.count, 1);
});

test('UT-18', 'store: corrupt meta or last record never crashes and flags errors', () => {
  const env = installWorld({ initial: { wp_meta_v1: '{not-json' } });
  let error = null;
  let state = 'unset';
  recordStore.loadState((err, s) => { error = err; state = s; });
  assert.equal(error.type, 'CORRUPT_META');
  assert.equal(state, null);

  const wrongVersion = installWorld({ initial: { wp_meta_v1: JSON.stringify({ v: 2, count: 1 }) } });
  let errVersion = null;
  recordStore.loadState((err) => { errVersion = err; });
  assert.equal(errVersion.type, 'CORRUPT_META');

  const badCount = installWorld({ initial: { wp_meta_v1: JSON.stringify({ v: 1, count: 501 }) } });
  let errCount = null;
  recordStore.loadState((err) => { errCount = err; });
  assert.equal(errCount.type, 'CORRUPT_META');

  const brokenRecord = installWorld({
    initial: {
      wp_meta_v1: JSON.stringify({ v: 1, count: 2, last_id: 'x' }),
      wp_rec_2: '{broken'
    }
  });
  let warnState = null;
  recordStore.loadState((err, s) => { assert.equal(err, null); warnState = s; });
  assert.equal(warnState.count, 2);
  assert.equal(warnState.lastRecord, null);
  assert.equal(warnState.readWarning, true);

  const missingRecord = installWorld({
    initial: { wp_meta_v1: JSON.stringify({ v: 1, count: 2, last_id: 'x' }) }
  });
  let missingState = null;
  recordStore.loadState((err, s) => { assert.equal(err, null); missingState = s; });
  assert.equal(missingState.readWarning, true);
  assert.equal(missingState.count, 2);
});

test('UT-19', 'store: read failures report READ_FAIL, limit 500 enforced', () => {
  const metaFail = installWorld({ failGetKeys: ['wp_meta_v1'] });
  let metaErr = null;
  recordStore.loadState((err) => { metaErr = err; });
  assert.equal(metaErr.type, 'READ_FAIL');
  assert.equal(metaErr.stage, 'meta');

  const recFail = installWorld({
    failGetKeys: ['wp_rec_1'],
    initial: { wp_meta_v1: JSON.stringify({ v: 1, count: 1, last_id: 'x' }) }
  });
  let recErr = null;
  recordStore.loadState((err) => { recErr = err; });
  assert.equal(recErr.type, 'READ_FAIL');
  assert.equal(recErr.stage, 'last_record');

  const env = installWorld();
  let limitErr = null;
  recordStore.appendRecord(persistedRecord(501), 500, (err) => { limitErr = err; });
  assert.equal(limitErr.type, 'LIMIT_REACHED');
  let badCountErr = null;
  recordStore.appendRecord(persistedRecord(1), -1, (err) => { badCountErr = err; });
  assert.equal(badCountErr.type, 'LIMIT_REACHED');
});

test('UT-20', 'store: 128-byte Lite Wearable value limit enforced and compact record roundtrips exactly', async () => {
  // Mock itself rejects >128 UTF-8 bytes with code 202 like the previewer/device.
  const direct = installWorld();
  let directErr = null;
  direct.world.storage.set({
    key: 'direct_k',
    value: 'a'.repeat(129),
    success: () => { throw new Error('129-byte value must not succeed'); },
    fail: (data, code) => { directErr = { data, code }; }
  });
  assert.equal(directErr.code, 202);
  assert.equal(direct.storage.map.has('direct_k'), false);

  // Typical check-in and high-precision coordinates/altitude/accuracy roundtrip identically.
  const cases = [
    persistedRecord(1, { latitude: 39.914417, longitude: 116.39647, accuracy: 0, altitude: 0 }),
    persistedRecord(2, {
      id: 'wp-longid1234567890123456-0-abcdef',
      latitude: -89.12345678901234,
      longitude: 179.12345678901234,
      rawTime: 1798536600000,
      accuracy: 12.34567890123456,
      altitude: -432.9876543210987
    })
  ];
  for (let i = 0; i < cases.length; i += 1) {
    const rec = cases[i];
    const env = installWorld();
    let appendErr = 'unset';
    recordStore.appendRecord(rec, 0, (err) => { appendErr = err; });
    assert.equal(appendErr, null);
    for (const [, value] of env.storage.map.entries()) {
      assert.ok(Buffer.byteLength(value, 'utf8') <= 128, 'every stored value must fit 128 UTF-8 bytes');
    }
    let state = null;
    recordStore.loadState((err, s) => { assert.equal(err, null); state = s; });
    assert.equal(state.count, 1);
    assert.equal(state.readWarning, false);
    assert.deepEqual(state.lastRecord, rec, 'logical record fields must roundtrip identically');
  }

  // Oversized meta last_id is caught by the defensive guard before calling storage.set.
  const hugeMeta = installWorld();
  let hugeErr = null;
  recordStore.appendRecord(persistedRecord(1, { id: 'x'.repeat(200) }), 0, (err) => { hugeErr = err; });
  assert.equal(hugeErr.code, 'VALUE_TOO_LARGE');
  assert.equal(hugeMeta.storage.map.size, 0);

  // Legacy plain-JSON values remain readable.
  const legacy = installWorld({
    initial: {
      wp_rec_1: JSON.stringify(persistedRecord(5)),
      wp_meta_v1: JSON.stringify({ v: 1, count: 1, last_id: 'legacy' })
    }
  });
  let legacyState = null;
  recordStore.loadState((err, s) => { assert.equal(err, null); legacyState = s; });
  assert.equal(legacyState.readWarning, false);
  assert.equal(legacyState.lastRecord.latitude, persistedRecord(5).latitude);
});

function metaIdOf(storage, index) {
  return storage.map.get('wp_id_' + index);
}

function loadAllAsync(env) {
  return new Promise((resolve) => {
    recordStore.loadAllRecords((err, res) => resolve({ err, res }));
  });
}

test('UT-21', 'store: loadAllRecords handles 0 and 1 records and never calls back twice', async () => {
  const empty = await loadAllAsync(installWorld());
  assert.equal(empty.err, null);
  assert.deepEqual(empty.res.records, []);
  assert.equal(empty.res.count, 0);
  assert.deepEqual(empty.res.readWarnings, []);

  let callbacks = 0;
  const env = installWorld({ async: true, delayMs: 1 });
  recordStore.appendRecord(persistedRecord(1), 0, (err) => { assert.equal(err, null); });
  await sleep(20);
  recordStore.loadAllRecords((err, res) => {
    callbacks += 1;
    assert.equal(err, null);
    assert.equal(res.count, 1);
    assert.equal(res.records.length, 1);
    assert.equal(res.records[0].id, persistedRecord(1).id);
    assert.equal(res.idOrigins[res.records[0].id], 'id_key');
  });
  await sleep(40);
  assert.equal(callbacks, 1);
});

test('UT-22', 'store: loadAllRecords gives unique, stable IDs across id_key, legacy JSON and legacy compact', async () => {
  const r1 = persistedRecord(1);
  const r2 = persistedRecord(2);
  const r3 = persistedRecord(3);
  const initial = {
    // index 1: new compact + wp_id
    wp_rec_1: recordStore.encodeRecordValue(r1),
    wp_id_1: r1.id,
    // index 2: legacy compact without wp_id (must NOT get meta.last_id)
    wp_rec_2: recordStore.encodeRecordValue(r2),
    // index 3: legacy plain JSON with its own id
    wp_rec_3: JSON.stringify(r3),
    // index 4: legacy compact whose own row has another record's id key duplicated
    wp_rec_4: JSON.stringify(Object.assign({}, persistedRecord(4), { id: r3.id })),
    wp_meta_v1: JSON.stringify({ v: 1, count: 4, last_id: r3.id })
  };
  const env = installWorld({ initial });
  const first = await loadAllAsync(env);
  const second = await loadAllAsync(env);
  assert.equal(first.err, null);
  assert.equal(first.res.records.length, 4);
  assert.deepEqual(first.res, second.res, 'repeated reads must be identical');
  const ids = first.res.records.map((r) => r.id);
  assert.equal(new Set(ids).size, 4, 'all IDs must be unique');
  assert.equal(ids[0], r1.id);
  assert.equal(first.res.idOrigins[ids[1]], 'legacy_generated');
  assert.match(ids[1], /^wp-legacy-2-\d+$/);
  assert.equal(ids[2], r3.id);
  assert.equal(first.res.idOrigins[ids[2]], 'legacy_json');
  assert.equal(first.res.idOrigins[ids[3]], 'legacy_json');
  assert.ok(first.res.readWarnings.some((w) => w.type === 'DUPLICATE_ID_RESOLVED'));
  // meta.last_id never leaked into row 2
  assert.notEqual(ids[1], r3.id);
});

test('UT-23', 'store: loadAllRecords reads 500 records in async storage mode with unique IDs', async () => {
  const initial = {};
  for (let i = 1; i <= 500; i += 1) {
    initial['wp_rec_' + i] = recordStore.encodeRecordValue(persistedRecord(i, {
      latitude: 20 + (i % 60) + 0.123,
      longitude: 100 + (i % 70) + 0.456
    }));
    if (i % 2 === 0) initial['wp_id_' + i] = 'wp-saved-' + i;
  }
  initial['wp_meta_v1'] = JSON.stringify({ v: 1, count: 500, last_id: 'wp-last-meta' });
  const env = installWorld({ initial, async: true, delayMs: 0 });
  const out = await loadAllAsync(env);
  assert.equal(out.err, null);
  assert.equal(out.res.count, 500);
  assert.equal(out.res.records.length, 500);
  assert.deepEqual(out.res.readWarnings, []);
  assert.equal(new Set(out.res.records.map((r) => r.id)).size, 500);
  assert.equal(out.res.records[0].id, recordStore.buildLegacyRecordId(1, out.res.records[0]));
  assert.equal(out.res.records[1].id, 'wp-saved-2');
  assert.equal(out.res.records[498].id.startsWith('wp-legacy-499-'), true);
  assert.equal(out.res.records[499].id, 'wp-saved-500');
});

test('UT-24', 'store: loadAllRecords skips corrupt/missing/failed rows with warnings and keeps others', async () => {
  const r1 = persistedRecord(1);
  const r3 = persistedRecord(3);
  const initial = {
    wp_rec_1: recordStore.encodeRecordValue(r1),
    wp_id_1: r1.id,
    wp_rec_2: '{broken-json',
    wp_rec_3: recordStore.encodeRecordValue(r3),
    wp_id_3: 'not-used-fail',
    wp_rec_4: JSON.stringify(persistedRecord(4, { latitude: 91, longitude: 10 })),
    wp_meta_v1: JSON.stringify({ v: 1, count: 5, last_id: r3.id })
  };
  // row 5 missing entirely
  const env = installWorld({
    initial,
    failGetKeys: ['wp_id_3']
  });
  // row 4 lat=91 must fail validation; encodeRecordValue encodes 91 raw
  env.storage.map.set('wp_rec_4', recordStore.encodeRecordValue({
    latitude: 91, longitude: 10, recorded_at: r1.recorded_at
  }));
  env.storage.map.delete('wp_id_4');
  const out = await loadAllAsync(env);
  assert.equal(out.err, null);
  assert.equal(out.res.count, 5);
  assert.equal(out.res.records.length, 2);
  assert.equal(out.res.records[0].id, r1.id);
  // wp_id_3 read failed -> falls back to deterministic legacy_generated ID, still readable
  assert.equal(out.res.records[1].id, recordStore.buildLegacyRecordId(3, r3));
  const types = out.res.readWarnings.map((w) => w.type).sort();
  assert.deepEqual(types, ['CORRUPT_RECORD', 'INVALID_RECORD', 'MISSING_RECORD', 'READ_ID_FAIL'].sort());
});

test('UT-25', 'store: loadAllRecords reports corrupt meta and meta read failure explicitly', async () => {
  const corrupt = await loadAllAsync(installWorld({ initial: { wp_meta_v1: '{bad' } }));
  assert.equal(corrupt.res, null);
  assert.equal(corrupt.err.type, 'CORRUPT_META');

  const badCount = await loadAllAsync(installWorld({ initial: { wp_meta_v1: JSON.stringify({ v: 1, count: 999 }) } }));
  assert.equal(badCount.err.type, 'CORRUPT_META');

  const readFail = await loadAllAsync(installWorld({ failGetKeys: ['wp_meta_v1'] }));
  assert.equal(readFail.res, null);
  assert.equal(readFail.err.type, 'READ_FAIL');
  assert.equal(readFail.err.stage, 'meta');
});

test('UT-26', 'store: loadAllRecords completes once even if a storage callback fires twice', async () => {
  const initial = buildPersistedStorage(2).initial;
  const env = installWorld({ initial });
  const rawGet = env.storage.api.get.bind(env.storage.api);
  env.world.storage.get = (req) => {
    rawGet({
      ...req,
      success: (v) => { req.success(v); req.success(v); },
      fail: (d, c) => { req.fail(d, c); req.fail(d, c); }
    });
  };
  let calls = 0;
  let finalRes = null;
  recordStore.loadAllRecords((err, res) => { calls += 1; assert.equal(err, null); finalRes = res; });
  await sleep(10);
  assert.equal(calls, 1);
  assert.equal(finalRes.records.length, 2);
});

test('UT-27', 'store: buildExportPackage wraps loadAllRecords output as waypoint-export v1 without mutating records', async () => {
  const r1 = persistedRecord(1);
  const initial = { wp_rec_1: recordStore.encodeRecordValue(r1), wp_meta_v1: JSON.stringify({ v: 1, count: 1, last_id: r1.id }) };
  const out = await loadAllAsync(installWorld({ initial }));
  const pkg = recordStore.buildExportPackage(out.res, '2026-12-29T12:00:00.000Z');
  assert.equal(pkg.format, 'waypoint-export');
  assert.equal(pkg.version, 1);
  assert.equal(pkg.exported_at, '2026-12-29T12:00:00.000Z');
  assert.equal(pkg.device, 'HUAWEI_WATCH_GT4');
  assert.equal(pkg.records.length, 1);
  assert.equal(pkg.records[0].latitude, r1.latitude);
  assert.equal(pkg.metadata.id_origins[pkg.records[0].id], 'legacy_generated');
  assert.equal('id_origin' in pkg.records[0], false, 'record core schema fields must stay clean');
});

/* ------------------------------------------------------------------ */
/* Page state machine simulation (pages/index/index.js)                */
/* ------------------------------------------------------------------ */

test('TC-01', 'page: first launch shows READY, empty summary and idle button', () => {
  const { page, storage } = bootPage();
  assert.equal(page.state, 'READY');
  assert.equal(page.statusText, '准备就绪');
  assert.equal(page.toneReady, true);
  assert.equal(page.toneWarn, false);
  assert.equal(page.toneSuccess, false);
  assert.equal(page.toneError, false);
  assert.equal(page.latText, '暂无记录');
  assert.equal(page.lngText, '点击下方按钮记录');
  assert.equal(page.timeText, '');
  assert.equal(page.countText, '累计 0 条记录');
  assertPageIdle(page);
  assert.equal(storage.map.size, 0, 'first launch must not write anything');
});

test('TC-02', 'page: tap -> LOCATING -> SAVING -> SAVED -> idle, one record stored', async () => {
  const { world, storage, page } = bootPage();
  autoSuccessGeo(world, makeFix());
  page.onRecordTap();
  assert.equal(page.state, 'LOCATING');
  assert.equal(page.busy, true);
  assert.equal(page.buttonBusy, true);
  assert.equal(page.buttonText, '定位中…');
  assert.equal(page.statusText, '正在定位…');
  assert.equal(page.toneWarn, true);
  assert.equal(page.toneReady, false);

  await sleep(10);
  assert.equal(page.state, 'SAVED');
  assert.equal(page.busy, false);
  assertPageIdle(page);
  assert.equal(page.statusText, '已记录当前位置');
  assert.equal(page.toneSuccess, true);
  assert.equal(page.toneError, false);
  assert.equal(page.count, 1);
  assert.equal(page.countText, '累计 1 条记录');
  assert.equal(page.latText, '25.0389° N');
  assert.equal(page.lngText, '102.7183° E');
  assert.match(page.timeText, /^\d{2}-\d{2} \d{2}:\d{2}$/);

  assert.equal(world.geo.calls.length, 1);
  assert.equal(world.geo.calls[0].timeout, 60000);
  assert.equal(world.geo.calls[0].coordType, 'wgs84');
  assert.equal(storage.map.size, 3);
  assert.equal(storage.map.get('wp_id_1'), metaIdOf(storage, 1));
  const metaSaved = JSON.parse(storage.map.get('wp_meta_v1'));
  const stored = recordStore.decodeRecordValue(storage.map.get('wp_rec_1'), metaSaved.last_id);
  assert.equal(stored.latitude, 25.0389);
  assert.equal(stored.longitude, 102.7183);
  assert.equal(stored.accuracy_m, null);
  assert.equal(stored.altitude_m, null);
  assert.equal(stored.coordinate_system, 'WGS84');
  assert.equal(stored.timestamp_raw, fixEpoch);
  assert.equal(stored.recorded_at, new Date(fixEpoch).toISOString());
});

test('TC-02b', 'page: SAVING state is visible while an async write is in flight', async () => {
  const { world, page, storage } = bootPage({ async: true, delayMs: 4 });
  await sleep(15);
  assert.equal(page.state, 'READY');
  assert.equal(page.storageReady, true);

  autoSuccessGeo(world, makeFix());
  page.onRecordTap();
  await sleep(4);
  // geolocation resolved synchronously inside getLocation, storage write is scheduled
  assert.equal(page.state, 'SAVING');
  assert.equal(page.statusText, '正在保存…');
  assert.equal(page.buttonBusy, true);
  assert.equal(page.buttonText, '保存中…');
  assert.equal(page.busy, true);
  assert.equal(storage.map.size, 0, 'not yet saved');

  await sleep(80);
  assert.equal(page.state, 'SAVED');
  assert.equal(page.count, 1);
  assert.equal(page.countText, '累计 1 条记录');
  assertPageIdle(page);
  assert.equal(storage.map.size, 3);
});

test('TC-03', 'page: permission denied (601/602) shows explicit error and restores button', () => {
  for (const code of [601, 602]) {
    const { world, page, storage } = bootPage();
    failGeo(world, code);
    page.onRecordTap();
    assert.equal(page.state, 'PERMISSION_DENIED');
    assert.equal(page.toneError, true);
    assert.match(page.statusText, /权限/);
    assertPageIdle(page);
    assert.equal(page.count, 0);
    assert.equal(page.countText, '累计 0 条记录');
    assert.equal(storage.map.size, 0);
  }
});

test('TC-04', 'page: location failures (800/802/unknown) show explicit error and restore button', async () => {
  const cases = [
    { code: 800, pattern: /超时/ },
    { code: 801, pattern: /开启系统定位/ },
    { code: 802, pattern: /稍后|未结束/ },
    { code: 500, pattern: /错误码 500/ }
  ];
  for (const item of cases) {
    const { world, page, storage } = bootPage();
    failGeo(world, item.code);
    page.onRecordTap();
    assert.equal(page.state, 'LOCATION_FAILED');
    assert.equal(page.toneError, true);
    assert.match(page.statusText, item.pattern);
    assertPageIdle(page);
    assert.equal(storage.map.size, 0);

    // recovery: next tap after failure is allowed and succeeds
    autoSuccessGeo(world, makeFix({ latitude: 31.2304, longitude: 121.4737 }));
    page.onRecordTap();
    await sleep(10);
    assert.equal(page.state, 'SAVED');
    assert.equal(page.count, 1);
  }
});

test('TC-05', 'page: simulated GNSS success stores reasonable latitude/longitude (simulation only)', async () => {
  const { world, page, storage } = bootPage();
  autoSuccessGeo(world, makeFix({ latitude: 39.9042, longitude: 116.4074, time: fixEpoch }));
  page.onRecordTap();
  await sleep(10);
  const metaAfterSave = JSON.parse(storage.map.get('wp_meta_v1'));
  const stored = recordStore.decodeRecordValue(storage.map.get('wp_rec_1'), metaAfterSave.last_id);
  assert.equal(stored.latitude, 39.9042);
  assert.equal(stored.longitude, 116.4074);
  assert.equal(page.state, 'SAVED');
  assert.equal(page.latText, '39.9042° N');
  assert.equal(page.lngText, '116.4074° E');
});

test('TC-06', 'page: repeated records increment count and latest record wins', async () => {
  const { world, page, storage } = bootPage();
  autoSuccessGeo(world, (callIndex) => {
    if (callIndex === 1) return makeFix({ latitude: 25.0389, longitude: 102.7183, time: fixEpoch });
    return makeFix({ latitude: 31.2304, longitude: 121.4737, time: fixEpoch + 100000 });
  });
  page.onRecordTap();
  await sleep(10);
  assert.equal(page.count, 1);
  const firstRecordId = page.lastRecord.id;
  assert.equal(page.latText, '25.0389° N');

  page.onRecordTap();
  await sleep(10);
  assert.equal(page.count, 2);
  assert.equal(page.countText, '累计 2 条记录');
  assert.equal(page.latText, '31.2304° N');
  assert.equal(page.lngText, '121.4737° E');

  const rec1 = recordStore.decodeRecordValue(storage.map.get('wp_rec_1'), firstRecordId);
  const rec2 = recordStore.decodeRecordValue(storage.map.get('wp_rec_2'), page.lastRecord.id);
  assert.notEqual(firstRecordId, page.lastRecord.id, 'each record must have a unique id');
  assert.equal(rec1.latitude, 25.0389);
  assert.equal(rec2.latitude, 31.2304);
  assert.equal(JSON.parse(storage.map.get('wp_meta_v1')).count, 2);
});

test('TC-07', 'page: restart restores count and last record from persistent storage', async () => {
  const first = bootPage();
  autoSuccessGeo(first.world, (callIndex) => makeFix({
    latitude: callIndex === 1 ? 25.0389 : -33.8688,
    longitude: callIndex === 1 ? 102.7183 : 151.2093,
    time: fixEpoch + callIndex * 1000
  }));
  first.page.onRecordTap();
  await sleep(10);
  first.page.onRecordTap();
  await sleep(10);
  assert.equal(first.page.count, 2);

  // Simulate app restart: new page instance reuses the same persistent storage map.
  const secondPage = createPageInstance(pageDef);
  secondPage.onInit();
  assert.equal(secondPage.state, 'READY');
  assert.equal(secondPage.count, 2);
  assert.equal(secondPage.countText, '累计 2 条记录');
  assert.equal(secondPage.latText, '33.8688° S');
  assert.equal(secondPage.lngText, '151.2093° E');
  assert.match(secondPage.timeText, /^\d{2}-\d{2} \d{2}:\d{2}$/);
  assertPageIdle(secondPage);
});

test('TC-08', 'page: write failure never reports success and never increases count', async () => {
  const recordFail = bootPage({ failSetKeys: ['wp_rec_1'] });
  autoSuccessGeo(recordFail.world, makeFix());
  recordFail.page.onRecordTap();
  await sleep(10);
  assert.equal(recordFail.page.state, 'SAVE_FAILED');
  assert.equal(recordFail.page.statusText, '保存失败，未记录本次位置');
  assert.equal(recordFail.page.toneError, true);
  assert.equal(recordFail.page.toneSuccess, false);
  assert.equal(recordFail.page.count, 0);
  assert.equal(recordFail.page.countText, '累计 0 条记录');
  assert.equal(recordFail.page.latText, '暂无记录');
  assertPageIdle(recordFail.page);
  assert.equal(recordFail.storage.map.size, 0);

  const metaFail = bootPage({ failSetKeys: ['wp_meta_v1'] });
  autoSuccessGeo(metaFail.world, makeFix());
  metaFail.page.onRecordTap();
  await sleep(10);
  assert.equal(metaFail.page.state, 'SAVE_FAILED');
  assert.equal(metaFail.page.count, 0);
  assert.equal(metaFail.page.countText, '累计 0 条记录');
  assert.equal(metaFail.page.toneSuccess, false);
  assert.equal(metaFail.storage.map.has('wp_meta_v1'), false);
  assertPageIdle(metaFail.page);

  // Retry after storage recovers: count increases once, stale orphan record is reused.
  metaFail.storage.behavior.failSetKeys = [];
  metaFail.page.onRecordTap();
  await sleep(10);
  assert.equal(metaFail.page.state, 'SAVED');
  assert.equal(metaFail.page.count, 1);
  assert.equal(metaFail.page.countText, '累计 1 条记录');
  assert.equal(metaFail.storage.map.has('wp_meta_v1'), true);
});

test('TC-08b', 'page: 500 record limit blocks new requests without calling geolocation', async () => {
  const opts = buildPersistedStorage(500);
  const { world, page, storage } = bootPage(opts);
  assert.equal(page.state, 'READY');
  assert.equal(page.count, 500);
  assert.equal(page.countText, '累计 500 条记录');
  page.onRecordTap();
  assert.equal(page.state, 'STORAGE_ERROR');
  assert.equal(page.statusText, '已达 500 条记录上限');
  assert.equal(page.toneError, true);
  assert.equal(world.geo.calls.length, 0);
  assert.equal(page.count, 500);
  assert.equal(storage.map.size, 501);
  assertPageIdle(page);
});

test('TC-09', 'page: rapid taps during locating allow only one in-flight request', async () => {
  const { world, page, storage } = bootPage();
  let pending = null;
  world.geo.getLocation = function (options) {
    world.geo.calls.push(options);
    pending = options;
  };
  page.onRecordTap();
  page.onRecordTap();
  page.onRecordTap();
  assert.equal(world.geo.calls.length, 1, 'only one location request allowed');
  assert.equal(page.busy, true);
  assert.equal(page.state, 'LOCATING');

  pending.success(makeFix({ latitude: 30.2741, longitude: 120.1551 }));
  await sleep(5);
  assert.equal(page.state, 'SAVED');
  assert.equal(page.count, 1);
  assertPageIdle(page);

  // Once idle, a new tap is accepted again.
  world.geo.getLocation = function (options) {
    world.geo.calls.push(options);
    setTimeout(() => options.success(makeFix({ latitude: 30.2741, longitude: 120.1551 })), 1);
  };
  page.onRecordTap();
  await sleep(10);
  assert.equal(world.geo.calls.length, 2);
  assert.equal(page.count, 1);
  assert.equal(page.canRetry, true);
  page.onRecordTap();
  assert.equal(page.count, 2);
  assert.equal(storage.map.size, 5);
});

test('TC-09b', 'page: rapid taps during saving are ignored', async () => {
  const { world, page } = bootPage({ async: true, delayMs: 4 });
  await sleep(15);
  autoSuccessGeo(world, makeFix());
  page.onRecordTap();
  await sleep(4);
  assert.equal(page.state, 'SAVING');
  const callsBefore = world.geo.calls.length;
  page.onRecordTap();
  page.onRecordTap();
  assert.equal(world.geo.calls.length, callsBefore);
  await sleep(80);
  assert.equal(page.state, 'SAVED');
  assert.equal(page.count, 1);
  assertPageIdle(page);
});

test('TC-10', 'page: S/N/E/W hemispheres shown correctly', async () => {
  const { world, page } = bootPage();
  autoSuccessGeo(world, makeFix({ latitude: -33.8688, longitude: -74.006 }));
  page.onRecordTap();
  await sleep(10);
  assert.equal(page.latText, '33.8688° S');
  assert.equal(page.lngText, '74.0060° W');

  autoSuccessGeo(world, makeFix({ latitude: 40.7128, longitude: 151.2093 }));
  page.onRecordTap();
  await sleep(10);
  assert.equal(page.latText, '40.7128° N');
  assert.equal(page.lngText, '151.2093° E');
});

test('TC-11', 'layout: static geometry budget fits the 454px circular screen (static check only)', () => {
  const css = fs.readFileSync(cssPath, 'utf8');
  function rule(selector) {
    const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const match = css.match(new RegExp(escaped + '\\s*\\{([^}]*)\\}'));
    assert.ok(match, 'missing CSS rule ' + selector);
    const props = {};
    match[1].split(';').forEach((line) => {
      const idx = line.indexOf(':');
      if (idx > 0) {
        const name = line.slice(0, idx).trim();
        const value = line.slice(idx + 1).trim();
        const num = parseFloat(value);
        props[name] = value.endsWith('px') ? num : value;
      }
    });
    return props;
  }
  const page = rule('.page');
  const brand = rule('.brand');
  const status = rule('.status');
  const card = rule('.card');
  const label = rule('.card-label');
  const coord = rule('.coord');
  const time = rule('.time');
  const count = rule('.count');
  const button = rule('.record-btn');

  assert.equal(page.width, 454);
  assert.equal(page.height, 454);

  // ACELite collapses auto-height card containers with vertical padding; explicit height is required.
  assert.equal(typeof card.height, 'number', '.card must have an explicit pixel height for ACELite');
  const cardInnerHeight = card.height;
  const cardContentHeight = label['margin-top'] + label.height +
    (coord['margin-top'] + coord.height) * 2 + (time['margin-top'] + time.height);
  assert.ok(cardContentHeight <= card.height, 'card children must fit inside .card explicit height');

  const bands = [];
  let y = brand['margin-top'];
  bands.push({ name: '.brand', top: y, bottom: y + brand.height, width: brand.width });
  y = bands[bands.length - 1].bottom + status['margin-top'];
  bands.push({ name: '.status', top: y, bottom: y + status.height, width: status.width });
  y = bands[bands.length - 1].bottom + card['margin-top'];
  bands.push({ name: '.card', top: y, bottom: y + cardInnerHeight, width: card.width });
  y = bands[bands.length - 1].bottom + count['margin-top'];
  bands.push({ name: '.count', top: y, bottom: y + count.height, width: count.width });
  y = bands[bands.length - 1].bottom + button['margin-top'];
  bands.push({ name: '.record-btn', top: y, bottom: y + button.height, width: button.width });

  const radius = 227;
  const center = 227;
  assert.ok(bands[bands.length - 1].bottom <= page.height, 'content must fit vertically');
  for (const band of bands) {
    const maxDy = Math.max(Math.abs(band.top - center), Math.abs(band.bottom - center));
    const chordHalf = Math.sqrt(radius * radius - maxDy * maxDy);
    assert.ok(band.width / 2 <= chordHalf,
      band.name + ' width ' + band.width + ' exceeds circular safe width ' + (chordHalf * 2).toFixed(1) +
      ' at y ' + band.top + '..' + band.bottom);
  }
});

/* ------------------------------------------------------------------ */
/* Error / corruption / lifecycle handling in the page                 */
/* ------------------------------------------------------------------ */

test('TC-ERR-01', 'page: corrupt meta blocks writes and never overwrites stored data', () => {
  const { world, page, storage } = bootPage({ initial: { wp_meta_v1: '{corrupt' } });
  assert.equal(page.state, 'STORAGE_ERROR');
  assert.equal(page.toneError, true);
  assert.equal(page.statusText, '本地读取失败，请重新读取');
  assert.equal(page.countText, '累计 -- 条记录');
  assert.equal(page.latText, '本地数据读取失败');
  assert.equal(page.lngText, '已停止写入以保护原数据');
  assert.equal(page.storageReady, false);
  assertPageIdle(page);
  const before = new Map(storage.map);
  page.onRecordTap();
  assert.equal(world.geo.calls.length, 0);
  assert.equal(page.statusText, '本地存储异常，无法记录');
  assert.deepEqual(new Map(storage.map), before, 'corrupt data must stay untouched');
  assert.equal(storage.map.get('wp_meta_v1'), '{corrupt');
});

test('TC-ERR-02', 'page: unreadable last record keeps count, warns and blocks new writes', () => {
  const opts = {
    initial: {
      wp_meta_v1: JSON.stringify({ v: 1, count: 2, last_id: 'x' }),
      wp_rec_1: JSON.stringify(persistedRecord(1)),
      wp_rec_2: 'not-json'
    }
  };
  const { world, page, storage } = bootPage(opts);
  assert.equal(page.count, 2);
  assert.equal(page.countText, '累计 2 条记录');
  assert.equal(page.state, 'STORAGE_ERROR');
  assert.equal(page.statusText, '最近记录读取异常，已保留原数据');
  assert.equal(page.toneError, true);
  assert.equal(page.storageReady, false);
  const before = new Map(storage.map);
  page.onRecordTap();
  assert.equal(world.geo.calls.length, 0);
  assert.equal(page.statusText, '本地存储异常，无法记录');
  assert.deepEqual(new Map(storage.map), before);
  assert.equal(storage.map.get('wp_rec_2'), 'not-json');
});

test('TC-ERR-03', 'page: storage read failure shows error and blocks writes', () => {
  const metaReadFail = bootPage({ failGetKeys: ['wp_meta_v1'] });
  assert.equal(metaReadFail.page.state, 'STORAGE_ERROR');
  assert.equal(metaReadFail.page.statusText, '本地读取失败，请重新读取');
  assert.equal(metaReadFail.page.storageReady, false);
  metaReadFail.page.onRecordTap();
  assert.equal(metaReadFail.world.geo.calls.length, 0);
  assert.equal(metaReadFail.page.statusText, '本地存储异常，无法记录');

  const recReadFail = bootPage({
    failGetKeys: ['wp_rec_1'],
    initial: { wp_meta_v1: JSON.stringify({ v: 1, count: 1, last_id: 'x' }) }
  });
  assert.equal(recReadFail.page.state, 'STORAGE_ERROR');
  assert.equal(recReadFail.page.statusText, '本地读取失败，请重新读取');
  recReadFail.page.onRecordTap();
  assert.equal(recReadFail.world.geo.calls.length, 0);
  assert.equal(recReadFail.storage.map.has('wp_rec_1'), false);
});

test('TC-ERR-04', 'page: invalid coordinate result is rejected without writing', async () => {
  const { world, page, storage } = bootPage();
  autoSuccessGeo(world, makeFix({ latitude: 0, longitude: 0 }));
  page.onRecordTap();
  await sleep(10);
  assert.equal(page.state, 'LOCATION_FAILED');
  assert.equal(page.statusText, '定位结果无效，请重试');
  assert.equal(page.toneError, true);
  assert.equal(page.count, 0);
  assertPageIdle(page);
  assert.equal(storage.map.size, 0);

  autoSuccessGeo(world, makeFix({ latitude: 'abc', longitude: 102.7 }));
  page.onRecordTap();
  await sleep(10);
  assert.equal(page.state, 'LOCATION_FAILED');
  assert.equal(storage.map.size, 0);
  assertPageIdle(page);
});

test('TC-ERR-05', 'page: destroyed page ignores late geolocation result', async () => {
  const { world, page, storage } = bootPage();
  let pending = null;
  world.geo.getLocation = function (options) {
    world.geo.calls.push(options);
    pending = options;
  };
  page.onRecordTap();
  assert.equal(page.state, 'LOCATING');
  page.onDestroy();
  pending.success(makeFix());
  await sleep(5);
  assert.equal(storage.map.size, 0, 'destroyed page must not write');
  assert.equal(world.geo.calls.length, 1);
});

test('TC-12', 'cancel ignores late fixes, reject stale fixes and retry saving without another GPS call', () => {
  const { world, storage, page } = bootPage();
  page.onRecordTap();
  page.cancelLocation();
  world.geo.calls[0].success(makeFix());
  assert.equal(page.count, 0);
  page.onRecordTap();
  world.geo.calls[1].success(makeFix({ time: Date.now() - 300000 }));
  assert.equal(page.state, 'LOCATION_FAILED');
  assert.equal(page.count, 0);
  storage.behavior.failSetKeys = ['wp_meta_v1'];
  page.onRecordTap();
  world.geo.calls[2].success(makeFix({ time: Date.now() }));
  assert.equal(page.canRetry, true);
  const id = page.pendingFix.id;
  storage.behavior.failSetKeys = [];
  page.onRecordTap();
  assert.equal(page.lastRecord.id, id);
  assert.equal(world.geo.calls.length, 3);
  assert.equal(page.count, 1);
});

test('TC-13', 'QR reads at most two records, unfinished batch keeps checkpoint, single/day preserve earlier IDs', () => {
  const { page, storage } = bootPage(buildPersistedStorage(500));
  page.openExport();
  storage.behavior.getLog.length = 0;
  page.exportAll();
  assert.equal(storage.behavior.getLog.length, 4);
  assert.ok(Buffer.byteLength(page.qrValue) <= 240);
  assert.match(page.qrValue, /^WP1\|\d{8}\|0\|500\|/);
  page.finishBatch();
  assert.equal(page.screen, 'home');
  assert.equal(page.sent, 0);
  page.openHistory();
  page.older();
  assert.equal(page.historyRecord.id, 'wp-test-499');
  page.exportSingle();
  assert.match(page.qrValue, /wp-test-499/);
  page.finishBatch();
  assert.equal(page.sent, 0);
  const first = buildPersistedStorage(3);
  first.initial.wp_rec_2 = JSON.stringify(persistedRecord(2, {rawTime: 1798536600000 - 86400000}));
  const day = bootPage(first).page;
  day.openHistory();
  day.exportDay();
  assert.equal(day.total, 2);
  assert.match(day.qrValue, /wp-test-1/);
  assert.match(day.qrValue, /wp-test-3/);
  day.finishBatch();
  assert.equal(day.sent, 0);
});

test('TC-14', 'manual confirmation, restart, incremental export and cleanup preserve unconfirmed rows', async () => {
  const { page, storage, world } = bootPage(buildPersistedStorage(3));
  page.openExport();
  page.askClear();
  assert.equal(page.screen, 'exports');
  page.exportNew();
  page.nextFrame();
  page.finishBatch();
  assert.equal(page.screen, 'receipt');
  assert.equal(page.sent, 0);
  page.markReceived();
  assert.equal(page.sent, 3);
  page.goHome();
  page.onRecordTap();
  world.geo.calls[0].success(makeFix({ time: Date.now(), latitude: 32 }));
  const restored = createPageInstance(pageDef);
  restored.onInit();
  assert.equal(restored.sent, 3);
  assert.equal(restored.count, 4);
  restored.openExport();
  assert.equal(restored.canClear, false);
  restored.exportNew();
  assert.equal(restored.total, 1);
  assert.ok(restored.qrValue.includes(page.lastRecord.id));
  restored.finishBatch();
  restored.markReceived();
  restored.askClear();
  assert.equal(storage.map.has('wp_rec_1'), true);
  restored.clearSaved();
  await sleep(12);
  assert.equal(restored.count, 0);
  assert.deepEqual([...storage.map.keys()], ['wp_meta_v1']);
  assert.equal(restored.storageReady, true);
});

test('TC-15', 'interrupted archive cleanup resumes before allowing new writes', async () => {
  const opts = buildPersistedStorage(3);
  opts.initial.wp_meta_v1 = JSON.stringify({v:1, count:0, purge:3});
  delete opts.initial.wp_rec_3;
  opts.initial.unrelated = 'keep';
  const { page, storage } = bootPage(opts);
  assert.equal(page.storageReady, false);
  await sleep(12);
  assert.equal(page.storageReady, true);
  assert.equal(storage.map.get('unrelated'), 'keep');
  assert.equal(storage.map.has('wp_rec_1'), false);
  assert.equal(page.count, 0);
});

test('TC-16', 'failed ID read must stop export without generating a replacement ID', () => {
  const { page } = bootPage({ ...buildPersistedStorage(1), failGetKeys: ['wp_id_1'] });
  page.openExport();
  page.exportAll();
  assert.equal(page.qrReady, false);
  assert.match(page.note, /读取失败/);
  assert.equal(page.sent, 0);
});

/* ------------------------------------------------------------------ */
/* Runner                                                              */
/* ------------------------------------------------------------------ */

async function run() {
  let passed = 0;
  const failures = [];
  for (const item of tests) {
    try {
      await item.fn();
      passed += 1;
      console.log('PASS  [' + item.id + '] ' + item.name);
    } catch (error) {
      failures.push({ item, error });
      console.log('FAIL  [' + item.id + '] ' + item.name);
      console.log('      ' + (error && error.stack ? error.stack.split('\n').slice(0, 4).join('\n      ') : String(error)));
    }
  }
  console.log('');
  console.log('TOTAL: ' + tests.length + ', PASSED: ' + passed + ', FAILED: ' + failures.length);
  if (failures.length > 0) {
    process.exit(1);
  }
  process.exit(0);
}

run();
