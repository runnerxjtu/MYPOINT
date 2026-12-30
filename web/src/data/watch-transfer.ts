import type { WaypointRecord } from './schema';
import { validateRecord } from './validate';
import { buildExportPackage } from './deduplicate';

const origins = ['id_key', 'legacy_json', 'legacy_generated'];
const invalid = '手表码内容有误，请重新扫描';

function unpack(row: unknown) {
  if (!Array.isArray(row) || row.length !== 3) throw new Error(invalid);
  const [id, origin, compact] = row;
  if (!Number.isInteger(origin) || !origins[origin] || !Array.isArray(compact) || compact.length !== 9) {
    throw new Error(invalid);
  }
  const [version, latitude, longitude, ms, raw, accuracy, altitude, system, source] = compact;
  if (version !== 2 || !Number.isSafeInteger(ms) || Math.abs(ms) > 8640000000000000 ||
      ![0, 1].includes(system) || ![0, 1].includes(source)) throw new Error(invalid);
  const result = validateRecord({
    id, device: 'HUAWEI_WATCH_GT4', record_type: 'check_in', latitude, longitude,
    coordinate_system: system ? 'WGS84' : 'UNKNOWN',
    recorded_at: new Date(ms).toISOString(), timestamp_raw: raw,
    accuracy_m: accuracy, altitude_m: altitude, source: 'watch_gnss',
    time_source: source ? 'api_time' : 'device_clock_fallback'
  });
  if (!result.ok) throw new Error(result.reason);
  return { record: result.record, origin: origins[origin] };
}

// Each WP2 page starts from zero. Preserve the immediately preceding fix in 1e-7 degrees.
function decodePage(body: string) {
  if (!/^[A-Za-z0-9+/]+$/.test(body) || body.length % 4 === 1) throw new Error(invalid);
  const bytes = atob(body);
  let cursor = 0;
  function byte() {
    if (cursor >= bytes.length) throw new Error(invalid);
    return bytes.charCodeAt(cursor++);
  }
  function delta() {
    let n = 0;
    let factor = 1;
    for (let i = 0; i < 8; i++) {
      const part = byte();
      n += (part & 127) * factor;
      if (part < 128 && Number.isSafeInteger(n)) return n % 2 ? -(n + 1) / 2 : n / 2;
      factor *= 128;
    }
    throw new Error(invalid);
  }
  function measurement() {
    const whole = delta();
    return whole === 0 ? delta() / 10 : whole;
  }
  const rows = [];
  let seconds = 0;
  let lat = 0;
  let lng = 0;
  while (cursor < bytes.length) {
    const flags = byte();
    const suffix = (byte() * 65536 + byte() * 256 + byte()).toString(16).padStart(6, '0');
    seconds += delta();
    const millis = flags & 16 ? delta() : 0;
    if (millis < 0 || millis > 999 || (flags & 12) === 12) throw new Error(invalid);
    const ms = seconds * 1000 + millis;
    const unit = flags & 128 ? 1000 : 1;
    lat = (Math.round(lat / unit) + delta()) * unit;
    lng = (Math.round(lng / unit) + delta()) * unit;
    const accuracy = flags & 32 ? measurement() : null;
    const altitude = flags & 64 ? measurement() : null;
    const raw = flags & 4 ? ms : flags & 8 ? ms / 1000 : null;
    const id = 'wp-' + ms.toString(36) + '-0-' + suffix;
    rows.push([id, 0, [2, lat / 1e7, lng / 1e7, ms, raw, accuracy, altitude, flags & 1, (flags >> 1) & 1]]);
  }
  return rows;
}

export class WatchTransfer {
  batch = '';
  total = 0;
  private rows = new Map<number, ReturnType<typeof unpack>>();

  get count() { return this.rows.size; }

  accept(text: string) {
    if (new TextEncoder().encode(text).length > 240) throw new Error(invalid);
    const match = /^(WP[12]\|(\d{8})\|(\d{1,3})\|(\d{1,3})\|)(\d{1,5})\|(.+)$/.exec(text);
    if (!match) throw new Error('请扫描 WAYPOINT 手表导出码');
    const [, header, batch, start, size, checksum, body] = match;
    const data = header + body;
    let sum = 0;
    for (let i = 0; i < data.length; i++) sum = (sum + (i + 1) * data.charCodeAt(i)) % 65521;
    if (String(sum) !== checksum) throw new Error('校验失败，请重新扫描此页');
    const offset = Number(start);
    const total = Number(size);
    const compact = header.startsWith('WP2|');
    const parsed: unknown = compact ? decodePage(body) : JSON.parse(body);
    if (!Array.isArray(parsed) || !parsed.length || (!compact && parsed.length > 2) ||
        total > 500 || offset + parsed.length > total) throw new Error(invalid);
    if (this.batch && (batch !== this.batch || total !== this.total)) {
      throw new Error('批次不同，请继续扫描原批次或重新开始');
    }
    const rows = parsed.map(unpack);
    rows.forEach((item, i) => {
      const prior = this.rows.get(offset + i);
      if (prior && JSON.stringify(prior) !== JSON.stringify(item)) throw new Error('同一位置内容冲突，请重新开始');
    });
    this.batch = batch;
    this.total = total;
    rows.forEach((item, i) => this.rows.set(offset + i, item));
  }

  toJSONText() {
    if (!this.total || this.count !== this.total) throw new Error('尚未收齐');
    const records: WaypointRecord[] = [];
    const idOrigins: Record<string, string> = Object.create(null);
    for (let i = 0; i < this.total; i++) {
      const { record, origin } = this.rows.get(i)!;
      if (idOrigins[record.id]) throw new Error('批次内有重复记录 ID，请检查手表记录');
      records.push(record);
      idOrigins[record.id] = origin;
    }
    return JSON.stringify(buildExportPackage(records, { idOrigins }));
  }
}
