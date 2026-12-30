/**
 * Single-shot location adapter for Lite Wearable.
 * Uses the official @system.geolocation JS API (reserved for liteWearable in the SDK).
 *
 * Official API doc notes:
 * - geoLocation.getLocation(options): one-shot positioning, permission ohos.permission.LOCATION.
 * - fail(data, code) error codes:
 *   601 permission denied by user
 *   602 permission not declared
 *   800 timeout (weak signal / GNSS unavailable)
 *   802 getLocation re-invoked before the previous call returned
 * - coordType is optional and defaults to "wgs84".
 */

import geolocation from '@system.geolocation';

export var LOCATION_TIMEOUT_MS = 60000;
var GUARD_EXTRA_MS = 5000;

/**
 * Determines which coordinate system will be requested/returned.
 * The documented default is wgs84; getSupportedCoordTypes() is used to confirm it.
 */
export function resolveCoordinateSystem() {
  var types = null;
  try {
    types = geolocation.getSupportedCoordTypes();
  } catch (e) {
    types = null;
  }
  if (types && typeof types.length === 'number' && types.length > 0) {
    for (var i = 0; i < types.length; i++) {
      if (String(types[i]).toLowerCase() === 'wgs84') {
        return { coordType: 'wgs84', coordinateSystem: 'WGS84' };
      }
    }
    return { coordType: '', coordinateSystem: 'UNKNOWN' };
  }
  // No query result available: request the officially documented default and label it WGS84.
  return { coordType: 'wgs84', coordinateSystem: 'WGS84' };
}

/**
 * Requests exactly one location fix. Never subscribes to continuous updates.
 * onSuccess({ data, coordinateSystem })
 * onFailure({ code, message, coordinateSystem })
 */
export function requestCurrentLocation(onSuccess, onFailure) {
  var coordInfo = resolveCoordinateSystem();
  var settled = false;
  var timerId = null;

  function settle(callback, payload) {
    if (settled) {
      return;
    }
    settled = true;
    if (timerId !== null) {
      clearTimeout(timerId);
      timerId = null;
    }
    callback(payload);
  }

  // Defensive guard: guarantee the caller always gets a result even if the native callback never fires.
  timerId = setTimeout(function () {
    settle(onFailure, {
      code: 800,
      message: 'timeout',
      coordinateSystem: coordInfo.coordinateSystem
    });
  }, LOCATION_TIMEOUT_MS + GUARD_EXTRA_MS);

  try {
    var options = {
      timeout: LOCATION_TIMEOUT_MS,
      success: function (data) {
        settle(onSuccess, {
          data: data,
          coordinateSystem: coordInfo.coordinateSystem
        });
      },
      fail: function (message, code) {
        settle(onFailure, {
          code: code,
          message: message,
          coordinateSystem: coordInfo.coordinateSystem
        });
      }
    };
    if (coordInfo.coordType) {
      options.coordType = coordInfo.coordType;
    }
    geolocation.getLocation(options);
  } catch (e) {
    settle(onFailure, {
      code: 'EXCEPTION',
      message: String((e && e.message) || e),
      coordinateSystem: coordInfo.coordinateSystem
    });
  }
  return function cancel() {
    settled = true;
    if (timerId !== null) clearTimeout(timerId);
  };
}

export function describeLocationFailure(code) {
  var numeric = Number(code);
  if (numeric === 601) {
    return { kind: 'PERMISSION_DENIED', message: '位置权限被拒绝，请开启权限后重试' };
  }
  if (numeric === 602) {
    return { kind: 'PERMISSION_DENIED', message: '应用未声明位置权限，请重新安装' };
  }
  if (numeric === 800) {
    return { kind: 'LOCATION_FAILED', message: '定位超时，请到开阔处重试' };
  }
  if (numeric === 801) {
    return { kind: 'LOCATION_FAILED', message: '请开启系统定位后重试' };
  }
  if (numeric === 802) {
    return { kind: 'LOCATION_FAILED', message: '上一次定位未结束，请稍后重试' };
  }
  if (isNaN(numeric)) {
    return { kind: 'LOCATION_FAILED', message: '定位服务异常，请重试' };
  }
  return { kind: 'LOCATION_FAILED', message: '定位失败（错误码 ' + numeric + '）' };
}
