import type { WaypointRecord } from '../data/schema';

/**
 * Unified read interface consumed by UI, map, timeline and statistics.
 * UI never reads @system.storage (watch KV) directly.
 */
export interface WaypointDataSource {
  getRecords(): Promise<WaypointRecord[]>;
}

/**
 * Future extension point for phase 3+ sync (phone relay / cloud export API).
 * Intentionally interface-only in 0.2: no backend, no network sync, no auth.
 */
export interface FutureRemoteApiConfig {
  baseUrl: string;
  deviceId: string;
  authTokenRef: string; // reference name only — never hardcode tokens here
}
// TODO(0.3+): export class ApiDataSource implements WaypointDataSource { ... }
