import type { WaypointRecord } from '../data/schema';
import { sortRecordsDesc } from '../data/query';
import { wgs84ToGcj02 } from './coordinate';

export type Point = [number, number];
type Polygon = Point[][];
interface Boundary {
  code: number;
  name: string;
  province: string;
  center: Point;
  polygons: Polygon[];
}
interface Geography {
  land: Point[][];
  lines: Point[][];
  provinces: Polygon[][];
  cities: Boundary[];
}

export function project([lng, lat]: Point): Point {
  return [(lng - 104) * 100, (36 - lat) * 122];
}

function path(ring: Point[]) {
  // Thin consecutive vertices for drawing only. Matching keeps the full rings.
  const vertices: string[] = [];
  let lastX = Infinity;
  let lastY = Infinity;
  for (const point of ring) {
    const [x, y] = project(point);
    if (Math.abs(x - lastX) + Math.abs(y - lastY) < 2 && point !== ring[ring.length - 1]) continue;
    vertices.push(Math.round(x) + ',' + Math.round(y));
    lastX = x;
    lastY = y;
  }
  return 'M' + vertices.join(' ');
}

function prepareCity(city: Boundary) {
  const points = city.polygons.flatMap(p => p[0]);
  const xs = points.map(p => p[0]);
  const ys = points.map(p => p[1]);
  const west = Math.min(...xs);
  const east = Math.max(...xs);
  const north = Math.max(...ys);
  const south = Math.min(...ys);
  const [x, y] = project([west, north]);
  const width = (east - west) * 100;
  const height = (north - south) * 122;
  return {
    ...city, west, east, north, south,
    label: city.name.replace(/特别行政区$|市$/u, ''),
    outline: city.polygons.flat().map(path).join(''),
    viewBox: [x, y, width, height].join(' '),
    midpoint: [x + width / 2, y + height / 2] as Point,
    width, height
  };
}

export function prepareAtlas(data: Geography) {
  return {
    land: data.land.map(path).join(''),
    borders: data.lines.map(path).join(''),
    provinces: data.provinces.flat(2).map(path).join(''),
    cities: data.cities.map(prepareCity)
  };
}

export type Atlas = ReturnType<typeof prepareAtlas>;
export type City = ReturnType<typeof prepareCity>;
export interface Visit {
  city: City;
  records: WaypointRecord[];
}

function inside(ring: Point[], x: number, y: number) {
  let hit = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i];
    const [xj, yj] = ring[j];
    if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) hit = !hit;
  }
  return hit;
}

// DataV boundaries use domestic display coordinates. Only transform the lookup point.
export function locateCity(record: WaypointRecord, cities: City[]) {
  if (record.coordinate_system !== 'WGS84') return;
  const { longitude, latitude } = record;
  if (longitude < 73 || longitude > 136 || latitude < 3 || latitude > 54) return;
  const { lng, lat } = wgs84ToGcj02(longitude, latitude);
  return cities.find(city =>
    lng >= city.west && lng <= city.east && lat >= city.south && lat <= city.north &&
    city.polygons.some(([outer, ...holes]) =>
      inside(outer, lng, lat) && !holes.some(hole => inside(hole, lng, lat))
    )
  );
}

export function groupVisits(records: WaypointRecord[], atlas: Atlas) {
  const groups = new Map<number, Visit>();
  for (const record of sortRecordsDesc(records)) {
    const city = locateCity(record, atlas.cities);
    if (!city) continue;
    const existing = groups.get(city.code);
    if (existing) existing.records.push(record);
    else groups.set(city.code, { city, records: [record] });
  }
  return [...groups.values()];
}
