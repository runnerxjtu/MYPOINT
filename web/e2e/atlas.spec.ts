import { test, expect } from '@playwright/test';
import type { Page } from '@playwright/test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DEMO_RECORDS } from '../src/data/demo-records';

const SCREENSHOT_DIR = path.resolve(process.cwd(), '../docs/screenshots/web');
fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'waypoint-e2e-'));

function writeFixture(name: string, content: string): string {
  const file = path.join(tmpDir, name);
  fs.writeFileSync(file, content, 'utf8');
  return file;
}

function makeRecord(id: string, overrides: Record<string, unknown> = {}) {
  return {
    id,
    device: 'HUAWEI_WATCH_GT4',
    record_type: 'check_in',
    latitude: 39.914417,
    longitude: 116.39647,
    coordinate_system: 'WGS84',
    recorded_at: '2026-12-20T08:00:00.000Z',
    timestamp_raw: Date.parse('2026-12-20T08:00:00.000Z'),
    accuracy_m: null,
    altitude_m: null,
    source: 'watch_gnss',
    time_source: 'api_time',
    ...overrides
  };
}

function localDateKey(iso: string): string {
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

async function openCleanPage(page: Page, url = '/') {
  await page.goto(url);
  await page.evaluate(() => window.localStorage.clear());
  await page.reload();
}

async function waitForMapLayers(page: Page) {
  await page.waitForFunction(() => {
    const m = (window as unknown as { __waypointMapLibre?: any }).__waypointMapLibre;
    return Boolean(m && m.getLayer && m.getLayer('waypoint-points') && m.getSource('waypoint-records'));
  }, { timeout: 25_000 });
}

function watchPageErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on('pageerror', (err) => errors.push(String(err)));
  return errors;
}

test.beforeAll(() => {
  // Ensure sample export package on public/ matches built-in demo records.
  expect(DEMO_RECORDS.length).toBe(36);
});

test('UI-01 首次打开默认 Demo 模式，数据与时间线/统计/地图数量一致且有 DEMO 标签', async ({ page }) => {
  const errors = watchPageErrors(page);
  await openCleanPage(page);

  await expect(page.getByTestId('demo-banner')).toBeVisible();
  await expect(page.getByTestId('mode-demo')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByTestId('stat-total')).toHaveText('36');
  await expect(page.getByTestId('stat-cities')).toHaveText('18');
  await expect(page.locator('.lit-area')).toHaveCount(18);
  await expect(page.getByTestId('city-row')).toHaveCount(18);
  const mapBox = await page.getByTestId('city-map').boundingBox();
  expect(mapBox!.height).toBeLessThanOrEqual(900);
  await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'web-01-demo-atlas-desktop.png') });
  await page.getByRole('button', { name: /北京市，打卡/ }).click();
  await expect(page.getByTestId('timeline-item')).toHaveCount(4);
  await page.locator('.record-dot').first().click();
  await expect(page.getByTestId('detail-id')).toBeVisible();
  await page.getByTestId('detail-close').click();
  await page.getByRole('button', { name: '回到全国' }).click();
  await page.getByTestId('header-nav-timeline').click();
  await expect(page.getByTestId('timeline-item')).toHaveCount(36);
  await expect(page.getByTestId('timeline-item').first()).toContainText('DEMO');
  await page.getByTestId('point-view').click();
  await expect(page.getByTestId('map-point-count')).toHaveText('地图点位：36 个');
  await waitForMapLayers(page);
  expect(errors).toEqual([]);
});

test('UI-02 切换到导入数据模式：空数据显示引导导入空态，不展示虚构点位', async ({ page }) => {
  await openCleanPage(page);
  await page.getByTestId('mode-imported').click();
  await expect(page.getByTestId('imported-banner')).toBeVisible();
  await expect(page.getByTestId('stat-total')).toHaveText('0');
  await expect(page.getByTestId('map-empty')).toBeVisible();
  await expect(page.getByTestId('timeline-empty')).toBeVisible();
  await expect(page.getByTestId('stat-first')).toHaveText('—');
  await expect(page.getByTestId('stat-latest')).toHaveText('—');

  await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'web-02-empty-imported-state.png') });
});

test('UI-03 JSON 导入成功（数组格式 + 导出包格式）：一次性更新地图、时间线、统计并保留原始值', async ({ page }) => {
  const errors = watchPageErrors(page);
  await openCleanPage(page);

  const records = [
    makeRecord('wp-e2e-001', { latitude: 39.908823, longitude: 116.39747, note: '未来备注扩展字段', accuracy_m: null, altitude_m: 12 }),
    makeRecord('wp-e2e-002', { latitude: 31.2304, longitude: 121.4737, recorded_at: '2026-12-21T03:20:00.000Z', accuracy_m: 14.5, altitude_m: 6 }),
    makeRecord('wp-e2e-003', { latitude: 30.2519, longitude: 120.1652, coordinate_system: 'UNKNOWN', recorded_at: '2026-12-22T11:05:00.000Z' })
  ];
  const file = writeFixture('打卡记录数组.json', JSON.stringify(records));

  await page.getByTestId('open-import-btn').click();
  await page.getByTestId('import-file-input').setInputFiles(file);
  await expect(page.getByTestId('report-parsed')).toHaveText('3');
  await expect(page.getByTestId('report-valid')).toHaveText('3');
  await expect(page.getByTestId('report-invalid')).toHaveText('0');
  await expect(page.getByTestId('report-imported')).toHaveText('3');
  // Nothing committed before confirmation
  await expect(page.getByTestId('app-root')).toHaveAttribute('data-mode', 'demo');
  await expect(page.getByTestId('mode-imported')).toContainText('0');

  await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'web-03-import-preview-clean.png') });
  await page.getByTestId('import-confirm').click();
  await expect(page.getByTestId('import-success')).toBeVisible();
  await page.getByTestId('import-done').click();

  await expect(page.getByTestId('app-root')).toHaveAttribute('data-mode', 'imported');
  await expect(page.getByTestId('stat-total')).toHaveText('3');
  await expect(page.getByTestId('stat-cities')).toHaveText('2');
  await page.getByTestId('header-nav-timeline').click();
  await expect(page.getByTestId('timeline-item')).toHaveCount(3);

  // Select first imported row in timeline -> detail shows raw values + extra fields + 暂无数据 for null
  const timelineItem = page.locator('[data-testid="timeline-item"][data-record-id="wp-e2e-001"]');
  await timelineItem.click();
  await expect(page.getByTestId('detail-id')).toHaveText('wp-e2e-001');
  await expect(page.getByTestId('detail-lat')).toContainText('39.908823');
  await expect(page.getByTestId('detail-lng')).toContainText('116.39747');
  await expect(page.getByTestId('detail-accuracy')).toHaveText('暂无数据');
  await expect(page.getByTestId('record-detail')).toContainText('note');
  await expect(page.getByTestId('record-detail')).toContainText('未来备注扩展字段');
  await page.waitForTimeout(600);

  await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'web-04-imported-selected-detail.png') });

  // Import Format B waypoint-export package with metadata.id_origins
  const pkgFile = writeFixture('waypoint-package.json', JSON.stringify({
    format: 'waypoint-export',
    version: 1,
    exported_at: '2026-12-29T12:00:00.000Z',
    device: 'HUAWEI_WATCH_GT4',
    metadata: { id_origins: { 'wp-legacy-5-1798536600000': 'legacy_generated' } },
    records: [makeRecord('wp-legacy-5-1798536600000', { latitude: 25.0389, longitude: 102.7183 })]
  }));
  await page.getByTestId('open-import-btn').click();
  await page.getByTestId('import-file-input').setInputFiles(pkgFile);
  await page.getByTestId('import-confirm').click();
  await page.getByTestId('import-done').click();
  await expect(page.getByTestId('stat-total')).toHaveText('4');

  await page.getByTestId('header-nav-timeline').click();
  await page.locator('[data-testid="timeline-item"][data-record-id="wp-e2e-003"]').click();
  await expect(page.getByTestId('detail-cs')).toHaveText('UNKNOWN');
  await expect(page.getByTestId('detail-unknown-warning')).toBeVisible();

  await page.getByTestId('detail-close').click();
  await page.locator('[data-testid="timeline-item"][data-record-id="wp-legacy-5-1798536600000"]').click();
  await expect(page.getByTestId('detail-id-origin')).toContainText('兼容生成 ID');

  expect(errors).toEqual([]);
});

test('UI-04 JSON 格式错误、未知版本与空文件均有明确错误且不写入数据', async ({ page }) => {
  await openCleanPage(page);
  await page.getByTestId('mode-imported').click();

  const badFile = writeFixture('broken.json', '{ "records": [ this is not json ');
  await page.getByTestId('open-import-btn').click();
  await page.getByTestId('import-file-input').setInputFiles(badFile);
  await expect(page.getByTestId('import-error')).toBeVisible();
  await expect(page.getByTestId('import-error')).toContainText('JSON 语法错误');
  await expect(page.getByTestId('import-confirm')).toHaveCount(0);
  await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'web-05-import-error-report.png') });
  await page.getByTestId('import-cancel').click();
  await expect(page.getByTestId('stat-total')).toHaveText('0');

  // Unsupported version via paste box
  await page.getByTestId('open-import-btn').click();
  await page.getByTestId('paste-summary').click();
  await page.getByTestId('import-paste-text').fill(JSON.stringify({ format: 'waypoint-export', version: 2, records: [] }));
  await page.getByTestId('import-paste-btn').click();
  await expect(page.getByTestId('import-error')).toContainText('version');
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('import-dialog')).toBeHidden();

  // Empty file
  const emptyFile = writeFixture('empty.json', '');
  await page.getByTestId('open-import-btn').click();
  await page.getByTestId('import-file-input').setInputFiles(emptyFile);
  await expect(page.getByTestId('import-error')).toContainText('文件为空');
  await page.getByTestId('import-close').click();
  await expect(page.getByTestId('mode-imported')).toContainText('0');
});

test('UI-05 全部是无效记录时逐条给出原因、0 条入库', async ({ page }) => {
  await openCleanPage(page);
  const invalids = [
    makeRecord('bad-zero', { latitude: 0, longitude: 0 }),
    makeRecord('bad-lat', { latitude: 95 }),
    { ...makeRecord(''), latitude: 20, longitude: 100 },
    makeRecord('bad-cs', { coordinate_system: 'GCJ-02' })
  ];
  const file = writeFixture('all-invalid.json', JSON.stringify(invalids));
  await page.getByTestId('open-import-btn').click();
  await page.getByTestId('import-file-input').setInputFiles(file);

  await expect(page.getByTestId('report-parsed')).toHaveText('4');
  await expect(page.getByTestId('report-valid')).toHaveText('0');
  await expect(page.getByTestId('report-invalid')).toHaveText('4');
  await expect(page.getByTestId('report-invalid-list')).toContainText('(0, 0)');
  await expect(page.getByTestId('report-invalid-list')).toContainText('纬度超出范围');
  await expect(page.getByTestId('report-invalid-list')).toContainText('id 缺失');
  await page.getByTestId('import-confirm').click();
  await page.getByTestId('import-done').click();

  await expect(page.getByTestId('stat-total')).toHaveText('0');
  await expect(page.getByTestId('timeline-empty')).toBeVisible();
});

test('UI-06 重复导入同一文件不累加；同 ID 冲突保留原记录并在报告中提示', async ({ page }) => {
  await openCleanPage(page);
  const base = makeRecord('wp-dup-1', { latitude: 39.914417, longitude: 116.39647 });
  const file = writeFixture('dup-source.json', JSON.stringify([base, makeRecord('wp-dup-2', { longitude: 116.41 })]));

  await page.getByTestId('open-import-btn').click();
  await page.getByTestId('import-file-input').setInputFiles(file);
  await page.getByTestId('import-confirm').click();
  await page.getByTestId('import-done').click();
  await expect(page.getByTestId('stat-total')).toHaveText('2');

  // Re-import identical file
  await page.getByTestId('open-import-btn').click();
  await page.getByTestId('import-file-input').setInputFiles(file);
  await expect(page.getByTestId('report-duplicates')).toHaveText('2');
  await expect(page.getByTestId('report-imported')).toHaveText('0');
  await page.getByTestId('import-confirm').click();
  await page.getByTestId('import-done').click();
  await expect(page.getByTestId('stat-total')).toHaveText('2');

  // Same ID different content -> conflict kept
  const conflictFile = writeFixture('conflict.json', JSON.stringify([
    makeRecord('wp-dup-1', { latitude: -33.8688, longitude: 151.2093 })
  ]));
  await page.getByTestId('open-import-btn').click();
  await page.getByTestId('import-file-input').setInputFiles(conflictFile);
  await expect(page.getByTestId('report-conflicts')).toHaveText('1');
  await expect(page.getByTestId('report-conflict-list')).toContainText('已保留现有记录，未覆盖');
  await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'web-06-duplicate-and-conflict-report.png') });
  await page.getByTestId('import-confirm').click();
  await page.getByTestId('import-done').click();

  await expect(page.getByTestId('stat-total')).toHaveText('2');
  await expect(page.getByTestId('stat-cities')).toHaveText('1');
  await page.getByTestId('header-nav-timeline').click();
  await page.locator('[data-testid="timeline-item"][data-record-id="wp-dup-1"]').click();
  await expect(page.getByTestId('detail-lat')).toContainText('39.914417'); // original coordinate preserved
});

test('UI-07 刷新页面后导入数据与当前模式恢复；Demo 与导入数据互不污染', async ({ page }) => {
  await openCleanPage(page);
  const file = writeFixture('persist-me.json', JSON.stringify([
    makeRecord('wp-persist-a', { latitude: 36.0671, longitude: 120.3826 }),
    makeRecord('wp-persist-b', { latitude: 32.0603, longitude: 118.7969 })
  ]));
  await page.getByTestId('open-import-btn').click();
  await page.getByTestId('import-file-input').setInputFiles(file);
  await page.getByTestId('import-confirm').click();
  await page.getByTestId('import-done').click();
  await expect(page.getByTestId('stat-total')).toHaveText('2');

  await page.reload();
  await expect(page.getByTestId('app-root')).toHaveAttribute('data-mode', 'imported');
  await expect(page.getByTestId('stat-total')).toHaveText('2');
  await expect(page.getByTestId('city-row')).toHaveCount(2);
  await page.getByTestId('header-nav-timeline').click();
  await expect(page.getByTestId('timeline-item')).toHaveCount(2);
  await expect(page.getByTestId('demo-banner')).toHaveCount(0);

  // Switch to Demo: imported data untouched, switching back restores 2
  await page.getByTestId('mode-demo').click();
  await expect(page.getByTestId('stat-total')).toHaveText('36');
  await page.getByTestId('mode-imported').click();
  await expect(page.getByTestId('stat-total')).toHaveText('2');
});

test('UI-08 点击地图 marker（画布点位）打开对应记录详情', async ({ page }) => {
  await openCleanPage(page);
  const file = writeFixture('map-click.json', JSON.stringify([
    makeRecord('wp-marker-target', { latitude: 39.914417, longitude: 116.39647 }),
    makeRecord('wp-marker-other', { latitude: 22.3193, longitude: 114.1694, recorded_at: '2026-11-02T03:00:00.000Z' })
  ]));
  await page.getByTestId('open-import-btn').click();
  await page.getByTestId('import-file-input').setInputFiles(file);
  await page.getByTestId('import-confirm').click();
  await page.getByTestId('import-done').click();

  // Filter down to single record so its marker is guaranteed unclustered at point layer.
  await page.getByTestId('point-view').click();
  await page.getByTestId('date-toggle').click();
  const singleDay = localDateKey('2026-11-02T03:00:00.000Z');
  await page.getByTestId('filter-start').fill(singleDay);
  await page.getByTestId('filter-end').fill(singleDay);
  await expect(page.getByTestId('stat-total')).toHaveText('1');

  await waitForMapLayers(page);
  await page.waitForTimeout(900);
  const target = await page.evaluate(() => {
    const m = (window as any).__waypointMapLibre;
    m.stop();
    m.jumpTo({ center: [114.1694, 22.3193], zoom: 13 });
    const p = m.project([114.1694, 22.3193]);
    const rect = m.getContainer().getBoundingClientRect();
    return { x: rect.left + p.x, y: rect.top + p.y };
  });
  await page.waitForTimeout(200);
  await page.mouse.click(target.x, target.y);

  await expect(page.getByTestId('record-detail')).toHaveAttribute('data-record-id', 'wp-marker-other');
  await expect(page.getByTestId('detail-id')).toHaveText('wp-marker-other');
});

test('UI-09 点击时间线记录联动地图定位并同步选中态', async ({ page }) => {
  await openCleanPage(page);
  const targetId = DEMO_RECORDS[10].id; // Hangzhou item
  const targetCoord = DEMO_RECORDS[10];
  await page.getByTestId('header-nav-timeline').click();
  await page.locator(`[data-testid="timeline-item"][data-record-id="${targetId}"]`).click();

  await expect(page.getByTestId('record-detail')).toHaveAttribute('data-record-id', targetId);
  await expect(page.getByTestId('point-view')).toHaveAttribute('aria-pressed', 'true');

  // Verify map camera moved near the selected record's coordinates
  await expect.poll(async () => {
    return page.evaluate(([lng, lat]) => {
      const m = (window as any).__waypointMapLibre;
      if (!m) return 999;
      const c = m.getCenter();
      return Math.hypot(c.lng - lng, c.lat - lat);
    }, [targetCoord.longitude, targetCoord.latitude]);
  }, { timeout: 8_000 }).toBeLessThan(0.05);
});

test('UI-10 日期筛选同步更新统计、时间线和地图点位，可一键恢复全部记录', async ({ page }) => {
  await openCleanPage(page);
  const targetDay = localDateKey(DEMO_RECORDS[14].recorded_at); // Hangzhou date
  const expectedCount = DEMO_RECORDS.filter((r) => localDateKey(r.recorded_at) === targetDay).length;
  expect(expectedCount).toBeGreaterThan(0);
  expect(expectedCount).toBeLessThan(DEMO_RECORDS.length);
  await page.getByTestId('date-toggle').click();
  await page.getByTestId('filter-start').fill(targetDay);
  await page.getByTestId('filter-end').fill(targetDay);

  await expect(page.getByTestId('stat-total')).toHaveText(String(expectedCount));
  await expect(page.getByTestId('stat-cities')).toHaveText('1');
  await expect(page.locator('.lit-area')).toHaveCount(1);
  await page.getByTestId('header-nav-timeline').click();
  await expect(page.getByTestId('timeline-item')).toHaveCount(expectedCount);
  await expect(page.getByTestId('stat-filter-subnote')).toContainText('36');

  // Invalid range prompt
  await page.getByTestId('filter-start').fill('2026-12-25');
  await page.getByTestId('filter-end').fill('2026-12-01');
  await expect(page.getByTestId('filter-error')).toBeVisible();

  await page.getByTestId('filter-clear').click();
  await expect(page.getByTestId('stat-total')).toHaveText('36');
  await expect(page.getByTestId('filter-error')).toHaveCount(0);
});

test('UI-11 清空浏览器本地数据需二次确认，取消不清空、确认后清空且不影响 Demo', async ({ page }) => {
  await openCleanPage(page);
  const file = writeFixture('to-clear.json', JSON.stringify([makeRecord('wp-clear-1')]));
  await page.getByTestId('open-import-btn').click();
  await page.getByTestId('import-file-input').setInputFiles(file);
  await page.getByTestId('import-confirm').click();
  await page.getByTestId('import-done').click();
  await expect(page.getByTestId('stat-total')).toHaveText('1');

  await page.getByTestId('open-import-btn').click();
  await page.getByTestId('clear-data-btn').click();
  await expect(page.getByTestId('clear-confirm-box')).toBeVisible();
  await page.getByTestId('clear-cancel').click();
  await expect(page.getByTestId('mode-imported')).toContainText('1');
  await page.getByTestId('import-close').click();
  await expect(page.getByTestId('stat-total')).toHaveText('1');

  // Confirm clear
  await page.getByTestId('open-import-btn').click();
  await page.getByTestId('clear-data-btn').click();
  await page.getByTestId('clear-confirm-yes').click();
  await expect(page.getByTestId('import-dialog')).toBeHidden();
  await expect(page.getByTestId('stat-total')).toHaveText('0');
  await expect(page.getByTestId('map-empty')).toBeVisible();
  await page.reload();
  await expect(page.getByTestId('stat-total')).toHaveText('0');

  await page.getByTestId('mode-demo').click();
  await expect(page.getByTestId('stat-total')).toHaveText('36');
});

test('UI-12 地图底图服务加载失败时降级为无底图示意视图，页面不崩溃且点位/时间线可用', async ({ page }) => {
  const errors = watchPageErrors(page);
  await page.route(/tiles\.openfreemap\.org|demotiles\.maplibre\.org/, (route) => route.abort());
  await openCleanPage(page);
  await expect(page.getByTestId('city-map')).toBeVisible();
  await page.getByTestId('point-view').click();
  await expect(page.getByTestId('map-fallback-banner')).toBeVisible({ timeout: 25_000 });
  await expect(page.getByTestId('schematic-map')).toBeVisible();
  await expect(page.getByTestId('schematic-point').first()).toBeVisible();
  await expect(page.getByTestId('stat-total')).toHaveText('36');

  await page.getByTestId('schematic-point').nth(3).click();
  const selectedOnFallback = await page.getByTestId('record-detail').getAttribute('data-record-id');
  expect(selectedOnFallback).toBeTruthy();
  await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'web-07-map-service-failure-fallback.png') });
  expect(errors).toEqual([]);
});

test('UI-13 手机窄屏（390×844）布局无横向溢出，可完成导入、地图、时间线与详情浏览', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openCleanPage(page);

  await expect(page.getByTestId('city-map')).toBeVisible();
  await expect(page.getByTestId('stat-cities')).toHaveText('18');
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow).toBeLessThanOrEqual(1);
  await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'web-08-mobile-atlas.png'), fullPage: true });

  // Import via mobile UI
  await page.getByTestId('open-import-btn').click();
  const mobileFile = writeFixture('mobile-records.json', JSON.stringify([
    makeRecord('wp-mobile-1', { latitude: 30.2741, longitude: 120.1551, accuracy_m: 8, altitude_m: 32 }),
    makeRecord('wp-mobile-2', { latitude: 31.2989, longitude: 120.5853, recorded_at: '2026-12-24T10:00:00.000Z' })
  ]));
  await page.getByTestId('import-file-input').setInputFiles(mobileFile);
  await page.getByTestId('import-confirm').click();
  await page.getByTestId('import-done').click();
  await expect(page.getByTestId('stat-cities')).toHaveText('2');
  await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'web-09-mobile-imported-map.png'), fullPage: true });

  await page.getByTestId('header-nav-timeline').click();
  await expect(page.getByTestId('timeline-item')).toHaveCount(2);
  await expect(page.getByTestId('city-map')).toBeVisible();
  const mapBox = await page.getByTestId('city-map').boundingBox();
  const firstItemBox = await page.getByTestId('timeline-item').first().boundingBox();
  expect(firstItemBox!.y).toBeGreaterThanOrEqual(mapBox!.y + mapBox!.height - 1);
  await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'web-10-mobile-timeline.png'), fullPage: true });

  await page.locator('[data-testid="timeline-item"][data-record-id="wp-mobile-1"]').click();
  await expect(page.getByTestId('map-region')).toBeVisible();
  await expect(page.getByTestId('detail-id')).toHaveText('wp-mobile-1');
  await expect(page.getByTestId('detail-altitude')).toHaveText('32 m');
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.waitForTimeout(400);
  await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'web-11-mobile-record-detail.png'), fullPage: true });

  const overflowAfter = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflowAfter).toBeLessThanOrEqual(1);
});
