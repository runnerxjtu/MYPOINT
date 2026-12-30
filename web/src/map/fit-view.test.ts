import { describe, it, expect } from 'vitest';
import { computeFitView } from './fit-view';
import { DEMO_RECORDS } from '../data/demo-records';
import type { WaypointRecord } from '../data/schema';

function rec(id: string, lat: number, lng: number): WaypointRecord {
  return {
    ...DEMO_RECORDS[0],
    id,
    latitude: lat,
    longitude: lng
  };
}

describe('computeFitView (antimeridian-safe fit)', () => {
  it('returns null for empty records and exact point for single record', () => {
    expect(computeFitView([], 800, 600)).toBeNull();
    const single = computeFitView([rec('a', 39.9, 116.4)], 800, 600);
    expect(single).not.toBeNull();
    expect(single!.center[0]).toBeCloseTo(116.4, 6);
    expect(single!.center[1]).toBeCloseTo(39.9, 6);
    expect(single!.zoom).toBe(11);
  });

  it('frames built-in demo records with minimal Pacific arc instead of linear 273-degree span', () => {
    const view = computeFitView(DEMO_RECORDS, 796, 680, 64, 12)!;
    // Linear min/max midpoint would be ~14.4 (Africa). Minimal arc center must be in Asia-Pacific.
    const pacificCenter = view.center[0] > 100 || view.center[0] < -120;
    expect(pacificCenter).toBe(true);
    expect(view.zoom).toBeGreaterThan(1);
    expect(view.zoom).toBeLessThanOrEqual(12);

    // Every demo longitude lies within minimal arc distance (<= span/2) from center
    for (const r of DEMO_RECORDS) {
      let dLng = Math.abs(r.longitude - view.center[0]) % 360;
      if (dLng > 180) dLng = 360 - dLng;
      expect(dLng).toBeLessThanOrEqual(75);
    }
  });

  it('handles pure antimeridian-straddling points around ±180 degrees', () => {
    const records = [
      rec('1', 10, 175),
      rec('2', -10, -175),
      rec('3', 0, 170),
      rec('4', 5, -170)
    ];
    const view = computeFitView(records, 800, 600)!;
    const nearDateline = Math.abs(view.center[0]) > 165;
    expect(nearDateline).toBe(true);
    expect(view.zoom).toBeGreaterThan(4);
  });
});
