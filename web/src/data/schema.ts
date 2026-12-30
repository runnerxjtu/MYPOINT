export type CoordinateSystem = 'WGS84' | 'UNKNOWN';

export interface WaypointRecord {
  id: string;
  device: string;
  record_type: 'check_in';
  latitude: number;
  longitude: number;
  coordinate_system: CoordinateSystem;
  recorded_at: string; // ISO 8601 UTC string on watch records
  timestamp_raw: number | null;
  accuracy_m: number | null;
  altitude_m: number | null;
  source: string;
  time_source: 'api_time' | 'device_clock_fallback' | string;
  /** Backward-compatible unknown extra fields (e.g. demo_label, future note). */
  [extraField: string]: unknown;
}

export interface WaypointExportPackage {
  format: 'waypoint-export';
  version: 1;
  exported_at: string;
  device: string;
  metadata?: {
    id_origins?: Record<string, string>;
    is_demo?: boolean;
    [key: string]: unknown;
  };
  records: WaypointRecord[];
}

export interface ImportIssue {
  index: number;
  id?: string;
  reason: string;
}

export interface ConflictItem {
  index: number;
  id: string;
  resolution: string;
}

export interface ImportReport {
  fileName: string;
  format: 'array' | 'waypoint-export' | 'error';
  parsedCount: number;
  validCount: number;
  invalidCount: number;
  duplicateCount: number;
  conflictCount: number;
  importedCount: number;
  invalidItems: ImportIssue[];
  duplicateIds: string[];
  conflictItems: ConflictItem[];
  /** Fatal file-level error (bad JSON, wrong version, oversized file, etc.). */
  fatalError?: string;
}

export interface ParsedImportPayload {
  format: 'array' | 'waypoint-export';
  items: unknown[];
  idOrigins: Record<string, string>;
  isDemoPackage: boolean;
}

export type IdOrigin = 'id_key' | 'legacy_json' | 'legacy_generated' | 'imported_file' | string;
