export function formatCoordinate(value: number, axis: 'lat' | 'lng'): string {
  if (!Number.isFinite(value)) return '—';
  const abs = Math.abs(value).toFixed(6);
  const hemi = axis === 'lat' ? (value > 0 ? 'N' : value < 0 ? 'S' : '') : value > 0 ? 'E' : value < 0 ? 'W' : '';
  return `${abs}°${hemi ? ' ' + hemi : ''}`;
}

export function formatLocalDateTime(isoOrMs: string | number): string {
  const date = new Date(isoOrMs);
  if (Number.isNaN(date.getTime())) return '—';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
}

export function formatLocalDate(isoOrMs: string | number): string {
  const date = new Date(isoOrMs);
  if (Number.isNaN(date.getTime())) return '—';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export function formatLocalClock(isoOrMs: string | number): string {
  const date = new Date(isoOrMs);
  if (Number.isNaN(date.getTime())) return '—';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
}

export function formatMeters(value: number | null | undefined, unit = 'm'): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '暂无数据';
  return `${Number(value.toFixed(2))} ${unit}`;
}
