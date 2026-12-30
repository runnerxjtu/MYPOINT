import type { WaypointRecord } from '../data/schema';

/**
 * Map SDK abstraction boundary: UI, timeline and statistics depend on this
 * interface only, never on MapLibre types.
 */
export interface MapAdapter {
  renderRecords(records: WaypointRecord[]): void;
  focusRecord(recordId: string): void;
  fitRecords(records: WaypointRecord[]): void;
  destroy(): void;
}

export interface InteractiveMapAdapter extends MapAdapter {
  setSelectedRecord(recordId: string | null): void;
  setOnSelectRecord(callback: (recordId: string) => void): void;
}
