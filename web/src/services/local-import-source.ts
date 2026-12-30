import type { WaypointRecord } from '../data/schema';
import type { WaypointDataSource } from './data-source';
import { loadImportedState } from './storage';

export class LocalImportDataSource implements WaypointDataSource {
  async getRecords(): Promise<WaypointRecord[]> {
    return loadImportedState().records;
  }
}
