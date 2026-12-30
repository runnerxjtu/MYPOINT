/**
 * Shared helpers for the WAYPOINT Node logic simulation tests.
 * These tests simulate the Lite Wearable JS runtime with mock device APIs.
 * They do NOT run on a real device or in the DevEco previewer.
 */
import assert from 'node:assert/strict';

export function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export function resetMockWorld() {
  globalThis.__WP_MOCK__ = {
    geo: {
      coordTypes: ['wgs84'],
      calls: [],
      getSupportedCoordTypes() {
        return this.coordTypes;
      },
      getLocation(options) {
        this.calls.push(options);
      }
    },
    storage: null
  };
  return globalThis.__WP_MOCK__;
}

/**
 * In-memory @system.storage double.
 * options: { initial: {key: value}, failGetKeys: [], failSetKeys: [], async: false, delayMs: 2 }
 */
export function createMemoryStorage(options) {
  const opts = options || {};
  const map = new Map(Object.entries(opts.initial || {}));
  const behavior = {
    failGetKeys: opts.failGetKeys || [],
    failSetKeys: opts.failSetKeys || [],
    async: !!opts.async,
    delayMs: opts.delayMs || 2,
    writeLog: [],
    getLog: []
  };
  const failGet = (key) => behavior.failGetKeys.includes('*') || behavior.failGetKeys.includes(key);
  const failSet = (key) => behavior.failSetKeys.includes('*') || behavior.failSetKeys.includes(key);

  const api = {
    get(req) {
      behavior.getLog.push(req.key);
      const run = () => {
        if (failGet(req.key)) {
          if (typeof req.fail === 'function') {
            req.fail('simulated read failure', 500);
          }
          if (typeof req.complete === 'function') {
            req.complete();
          }
          return;
        }
        const value = map.has(req.key) ? map.get(req.key) : (req.default !== undefined ? req.default : '');
        if (typeof req.success === 'function') {
          req.success(value);
        }
        if (typeof req.complete === 'function') {
          req.complete();
        }
      };
      if (behavior.async) {
        setTimeout(run, behavior.delayMs);
      } else {
        run();
      }
    },
    set(req) {
      behavior.writeLog.push({ key: req.key, value: req.value });
      const run = () => {
        const byteLen = Buffer.byteLength(String(req.value), 'utf8');
        if (byteLen > 128) {
          if (typeof req.fail === 'function') {
            req.fail('Invalid parameter', 202);
          }
          if (typeof req.complete === 'function') {
            req.complete();
          }
          return;
        }
        if (failSet(req.key)) {
          if (typeof req.fail === 'function') {
            req.fail('simulated write failure', 500);
          }
          if (typeof req.complete === 'function') {
            req.complete();
          }
          return;
        }
        map.set(req.key, req.value);
        if (typeof req.success === 'function') {
          req.success();
        }
        if (typeof req.complete === 'function') {
          req.complete();
        }
      };
      if (behavior.async) {
        setTimeout(run, behavior.delayMs);
      } else {
        run();
      }
    },
    delete(req) {
      map.delete(req.key);
      if (typeof req.success === 'function') {
        req.success();
      }
    },
    clear(req) {
      map.clear();
      if (req && typeof req.success === 'function') {
        req.success();
      }
    }
  };

  return { api, map, behavior };
}

export function installWorld(options) {
  const world = resetMockWorld();
  const storage = createMemoryStorage(options);
  world.storage = storage.api;
  return { world, storage };
}

/**
 * Simulates the Lite Wearable page instance: data fields become instance properties,
 * the same way the framework binds {{name}} to this.name.
 */
export function createPageInstance(pageDef) {
  const instance = Object.create(pageDef);
  const initialData = JSON.parse(JSON.stringify(pageDef.data));
  Object.keys(initialData).forEach((key) => {
    instance[key] = initialData[key];
  });
  return instance;
}

export function assertPageIdle(page) {
  assert.equal(page.busy, false, 'page.busy should be false');
  assert.equal(page.buttonBusy, false, 'buttonBusy should be false');
  assert.equal(page.buttonText, '记录当前位置', 'button text should be restored');
}

export function assertValidUtcIso(value) {
  assert.equal(typeof value, 'string');
  assert.match(value, /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/);
  assert.ok(!Number.isNaN(Date.parse(value)), 'recorded_at must be parseable');
}
