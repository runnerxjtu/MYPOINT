import type { ParsedImportPayload } from './schema';

export const MAX_IMPORT_FILE_BYTES = 5 * 1024 * 1024; // 5 MiB
export const MAX_IMPORT_ITEMS = 50_000;
export const EXPORT_FORMAT = 'waypoint-export';
export const EXPORT_VERSION = 1;

export type ParseImportResult =
  | { ok: true; payload: ParsedImportPayload }
  | { ok: false; error: string };

function utf8ByteLength(text: string): number {
  return new TextEncoder().encode(text).length;
}

/**
 * Parses raw JSON text from an uploaded file or pasted content.
 * Supports Format A (WaypointRecord[]) and Format B (waypoint-export v1 package).
 */
export function parseImportText(text: string, byteLength?: number): ParseImportResult {
  const size = byteLength ?? (typeof text === 'string' ? utf8ByteLength(text) : 0);
  if (size > MAX_IMPORT_FILE_BYTES) {
    const mb = (size / (1024 * 1024)).toFixed(2);
    return { ok: false, error: `文件大小 ${mb} MB 超过单次导入上限（5 MB），请拆分后再导入。` };
  }

  if (typeof text !== 'string' || text.trim().length === 0) {
    return { ok: false, error: '文件为空（或仅包含空白字符），没有可导入的 JSON 内容。' };
  }

  let root: unknown;
  try {
    root = JSON.parse(text);
  } catch {
    return { ok: false, error: 'JSON 语法错误，请重新选择完整的备份文件。' };
  }

  if (Array.isArray(root)) {
    if (root.length > MAX_IMPORT_ITEMS) {
      return { ok: false, error: `记录条数 ${root.length} 超过单次导入上限（${MAX_IMPORT_ITEMS.toLocaleString()} 条）。` };
    }
    return {
      ok: true,
      payload: { format: 'array', items: root, idOrigins: {}, isDemoPackage: false }
    };
  }

  if (!root || typeof root !== 'object') {
    return { ok: false, error: '请选择有效的足迹备份文件。' };
  }

  const obj = root as Record<string, unknown>;
  if (obj.format !== undefined && obj.format !== EXPORT_FORMAT) {
    return { ok: false, error: '不支持的导出格式，请选择 WAYPOINT 备份。' };
  }

  if (obj.format === EXPORT_FORMAT) {
    if (obj.version !== EXPORT_VERSION) {
      return {
        ok: false,
        error: '暂不支持这个备份版本。'
      };
    }
    if (!Array.isArray(obj.records)) {
      return { ok: false, error: '备份中缺少有效的记录列表。' };
    }
    if (obj.records.length > MAX_IMPORT_ITEMS) {
      return {
        ok: false,
        error: `记录条数 ${obj.records.length} 超过单次导入上限（${MAX_IMPORT_ITEMS.toLocaleString()} 条）。`
      };
    }

    const meta = obj.metadata && typeof obj.metadata === 'object' && !Array.isArray(obj.metadata)
      ? (obj.metadata as Record<string, unknown>)
      : {};
    const rawOrigins = meta.id_origins && typeof meta.id_origins === 'object' && !Array.isArray(meta.id_origins)
      ? (meta.id_origins as Record<string, unknown>)
      : {};
    const idOrigins: Record<string, string> = {};
    for (const [key, value] of Object.entries(rawOrigins)) {
      if (typeof value === 'string' && value.length > 0) idOrigins[key] = value;
    }

    return {
      ok: true,
      payload: {
        format: 'waypoint-export',
        items: obj.records,
        idOrigins,
        isDemoPackage: meta.is_demo === true
      }
    };
  }

  return { ok: false, error: '无法识别文件，请选择 WAYPOINT 备份。' };
}
