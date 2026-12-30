/**
 * Node ESM loader used only by the logic simulation tests.
 * - Treats the Lite Wearable source files under entry/src/main/js/MainAbility as ES modules.
 * - Maps the device-only bare modules (@system.geolocation / @system.storage) to test doubles.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const testsDir = path.dirname(fileURLToPath(import.meta.url));
const projectRoot = path.resolve(testsDir, '..');
const srcRootDir = path.join(projectRoot, 'entry', 'src', 'main', 'js', 'MainAbility');

const BARE_MOCKS = {
  '@system.vibrator': pathToFileURL(path.join(testsDir, 'mocks', 'system.vibrator.mjs')).href,
  '@system.geolocation': pathToFileURL(path.join(testsDir, 'mocks', 'system.geolocation.mjs')).href,
  '@system.storage': pathToFileURL(path.join(testsDir, 'mocks', 'system.storage.mjs')).href
};

export function resolve(specifier, context, nextResolve) {
  if (Object.prototype.hasOwnProperty.call(BARE_MOCKS, specifier)) {
    return { url: BARE_MOCKS[specifier], shortCircuit: true };
  }
  return nextResolve(specifier, context);
}

export function load(url, context, nextLoad) {
  if (url.startsWith('file:')) {
    const filePath = fileURLToPath(url);
    if (filePath.startsWith(srcRootDir + path.sep)) {
      const source = fs.readFileSync(filePath, 'utf8');
      return { format: 'module', source, shortCircuit: true };
    }
  }
  return nextLoad(url, context);
}
