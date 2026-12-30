import type { WaypointRecord } from '../data/schema';
import { DEMO_RECORDS } from '../data/demo-records';
import type { WaypointDataSource } from './data-source';

export class DemoDataSource implements WaypointDataSource {
  async getRecords(): Promise<WaypointRecord[]> {
    return structuredClone(DEMO_RECORDS);
  }
}
