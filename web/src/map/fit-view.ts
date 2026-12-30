import type { WaypointRecord } from '../data/schema';
import { toMapDisplayCoordinate } from './coordinate';

export interface FitViewResult {
  center: [number, number];
  zoom: number;
}

function wrapLng(lng: number): number {
  return ((((lng + 180) % 360) + 360) % 360) - 180;
}

function mercatorY(lat: number): number {
  const clamped = Math.max(-85.05112878, Math.min(85.05112878, lat));
  const rad = (clamped * Math.PI) / 180;
  return Math.log(Math.tan(Math.PI / 4 + rad / 2));
}

/**
 * Computes a camera view that frames all given records using the minimal circular
 * longitude arc. Avoids MapLibre fitBounds' linear [minLng, maxLng] box stretching
 * across 273+ degrees (via Asia/Africa) when records cross the 180° antimeridian.
 */
export function computeFitView(
  records: WaypointRecord[],
  containerWidth: number,
  containerHeight: number,
  padding = 64,
  maxZoom = 12
): FitViewResult | null {
  if (records.length === 0) return null;
  const coords = records.map((r) => toMapDisplayCoordinate(r, 'WGS84'));

  if (coords.length === 1) {
    return { center: [wrapLng(coords[0].lng), coords[0].lat], zoom: Math.min(maxZoom, 11) };
  }

  let minLat = Infinity;
  let maxLat = -Infinity;
  for (const c of coords) {
    minLat = Math.min(minLat, c.lat);
    maxLat = Math.max(maxLat, c.lat);
  }

  // Sort normalized [0, 360) longitudes and find the largest gap; the complement of that gap
  // is the shortest arc that contains every longitude.
  const norm = coords.map((c) => ((c.lng % 360) + 360) % 360).sort((a, b) => a - b);
  let maxGap = -1;
  let arcStart = norm[0];
  for (let i = 0; i < norm.length; i++) {
    const cur = norm[i];
    const next = i === norm.length - 1 ? norm[0] + 360 : norm[i + 1];
    const gap = next - cur;
    if (gap > maxGap) {
      maxGap = gap;
      arcStart = next % 360;
    }
  }
  const spanLng = Math.max(0, 360 - maxGap);

  if (spanLng < 0.0005 && maxLat - minLat < 0.0005) {
    return { center: [wrapLng(coords[0].lng), coords[0].lat], zoom: Math.min(maxZoom, 12) };
  }

  const centerLng = wrapLng(arcStart + spanLng / 2);
  const centerLat = (minLat + maxLat) / 2;

  const availW = Math.max(containerWidth - 2 * padding, 80);
  const availH = Math.max(containerHeight - 2 * padding, 80);
  const spanMerc = Math.max((mercatorY(maxLat) - mercatorY(minLat)) / (2 * Math.PI), 1e-6);
  const zoomLng = Math.log2((availW * 360) / (512 * Math.max(spanLng, 0.05)));
  const zoomLat = Math.log2(availH / (512 * spanMerc));
  const zoom = Math.min(maxZoom, Math.max(0.5, Math.min(zoomLng, zoomLat)));

  return { center: [centerLng, centerLat], zoom };
}
