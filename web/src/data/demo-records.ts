import type { WaypointRecord } from './schema';

/**
 * Built-in DEMO dataset — purely illustrative sample points, NOT real user visits.
 * Every item carries source = 'demo_simulated' and a demo_label extra field,
 * and the UI displays a persistent DEMO banner whenever this dataset is active.
 */
interface DemoSeed {
  id?: string;
  label: string;
  lat: number;
  lng: number;
  iso: string;
  acc?: number | null;
  alt?: number | null;
}

const SEEDS: DemoSeed[] = [
  { id: 'wp-demo-city-1', label: '示例点 · 拉萨布达拉宫', lat: 29.6578, lng: 91.117, iso: '2026-10-03T01:24:00.000Z', acc: 12, alt: 3654 },
  { label: '示例点 · 北京后海周边', lat: 39.9381, lng: 116.3814, iso: '2026-10-03T06:10:00.000Z', acc: 18, alt: null },
  { id: 'wp-demo-city-3', label: '示例点 · 哈尔滨松花江', lat: 45.78, lng: 126.617, iso: '2026-10-04T09:42:00.000Z', acc: 9, alt: 117 },
  { id: 'wp-demo-city-4', label: '示例点 · 大理洱海', lat: 25.69, lng: 100.18, iso: '2026-10-05T12:15:00.000Z', acc: null, alt: 1974 },
  { label: '示例点 · 北京西郊山湖', lat: 39.9994, lng: 116.2751, iso: '2026-10-18T03:30:00.000Z', acc: 6.5, alt: 95 },
  { id: 'wp-demo-city-6', label: '示例点 · 西宁南山', lat: 36.6, lng: 101.78, iso: '2026-10-24T08:05:00.000Z', acc: 14, alt: 2261 },
  { label: '示例点 · 北京望京街区', lat: 39.9958, lng: 116.4804, iso: '2026-11-08T10:20:00.000Z', acc: 22, alt: null },
  { label: '示例点 · 北京南护城河', lat: 39.8754, lng: 116.4122, iso: '2026-12-06T05:50:00.000Z', acc: 15, alt: 44 },
  { id: 'wp-demo-city-9', label: '示例点 · 长沙橘子洲', lat: 28.19, lng: 112.96, iso: '2026-10-11T10:05:00.000Z', acc: 11, alt: 37 },
  { label: '示例点 · 上海苏州河口', lat: 31.2444, lng: 121.4835, iso: '2026-10-11T12:35:00.000Z', acc: 16, alt: null },
  { id: 'wp-demo-city-11', label: '示例点 · 青岛栈桥', lat: 36.06, lng: 120.32, iso: '2026-10-12T08:20:00.000Z', acc: 8, alt: 5 },
  { label: '示例点 · 上海世纪公园', lat: 31.2196, lng: 121.5526, iso: '2026-10-25T03:15:00.000Z', acc: 10, alt: 4 },
  { id: 'wp-demo-city-13', label: '示例点 · 南京玄武湖', lat: 32.07, lng: 118.8, iso: '2026-11-14T11:40:00.000Z', acc: null, alt: 14 },
  { label: '示例点 · 上海杨浦滨江', lat: 31.2518, lng: 121.5342, iso: '2026-12-12T06:05:00.000Z', acc: 13, alt: 3 },
  { label: '示例点 · 杭州西湖北岸', lat: 30.2562, lng: 120.1489, iso: '2026-10-19T02:10:00.000Z', acc: 7.5, alt: 18 },
  { id: 'wp-demo-city-16', label: '示例点 · 武汉东湖', lat: 30.56, lng: 114.37, iso: '2026-10-19T05:45:00.000Z', acc: 9, alt: 25 },
  { label: '示例点 · 杭州九溪示例', lat: 30.2152, lng: 120.1098, iso: '2026-10-20T07:30:00.000Z', acc: 24, alt: 68 },
  { label: '示例点 · 杭州钱塘江畔', lat: 30.2258, lng: 120.2094, iso: '2026-11-15T09:15:00.000Z', acc: 12, alt: 9 },
  { label: '示例点 · 杭州运河示例', lat: 30.3165, lng: 120.1422, iso: '2026-12-13T03:00:00.000Z', acc: 15, alt: null },
  { label: '示例点 · 成都锦江示例', lat: 30.6548, lng: 104.0862, iso: '2026-10-26T03:40:00.000Z', acc: 16, alt: 495 },
  { id: 'wp-demo-city-21', label: '示例点 · 重庆解放碑', lat: 29.56, lng: 106.577, iso: '2026-10-26T08:50:00.000Z', acc: 11, alt: 267 },
  { label: '示例点 · 成都浣花溪示例', lat: 30.6612, lng: 104.0364, iso: '2026-11-21T06:25:00.000Z', acc: 10, alt: 500 },
  { label: '示例点 · 成都东郊示例', lat: 30.6655, lng: 104.1238, iso: '2026-12-19T02:45:00.000Z', acc: 19, alt: 502 },
  { id: 'wp-demo-city-24', label: '示例点 · 三亚湾', lat: 18.26, lng: 109.49, iso: '2026-11-01T10:10:00.000Z', acc: 14, alt: 7 },
  { label: '示例点 · 广州越秀山示例', lat: 23.1414, lng: 113.2651, iso: '2026-11-01T04:20:00.000Z', acc: 17, alt: 52 },
  { label: '示例点 · 深圳湾示例', lat: 22.5218, lng: 113.9872, iso: '2026-11-02T02:30:00.000Z', acc: 8.5, alt: 6 },
  { label: '示例点 · 深圳福田示例', lat: 22.5412, lng: 114.0579, iso: '2026-12-20T08:40:00.000Z', acc: 20, alt: 12 },
  // Xiamen / Xi'an
  { label: '示例点 · 厦门环岛路示例', lat: 24.4328, lng: 118.0985, iso: '2026-11-07T09:00:00.000Z', acc: 13, alt: 7 },
  { label: '示例点 · 厦门筼筜湖示例', lat: 24.4812, lng: 118.0916, iso: '2026-11-07T11:25:00.000Z', acc: 10, alt: 6 },
  { label: '示例点 · 西安城墙南段示例', lat: 34.2512, lng: 108.9424, iso: '2026-11-28T10:15:00.000Z', acc: 14, alt: 405 },
  { label: '示例点 · 西安曲江池示例', lat: 34.2045, lng: 108.9728, iso: '2026-11-28T13:30:00.000Z', acc: null, alt: null },
  // Other sample coordinates outside mainland / UNKNOWN coordinate-system example
  { label: '示例点 · 东京上野示例', lat: 35.7152, lng: 139.7745, iso: '2026-12-21T04:35:00.000Z', acc: 12, alt: 8 },
  { label: '示例点 · 新加坡滨海湾示例', lat: 1.2847, lng: 103.8608, iso: '2026-12-22T09:10:00.000Z', acc: 11, alt: 5 },
  { label: '示例点 · 悉尼港示例', lat: -33.8587, lng: 151.214, iso: '2026-12-23T06:55:00.000Z', acc: 15, alt: 10 },
  { label: '示例点 · 旧金山湾区示例', lat: 37.8089, lng: -122.4098, iso: '2026-12-24T18:20:00.000Z', acc: 22, alt: 12 },
  { label: '示例点 · 坐标系未知样例（非 WGS84 标定）', lat: 31.2704, lng: 121.5028, iso: '2026-12-25T07:12:00.000Z', acc: 35, alt: null }
];

export const DEMO_RECORDS: WaypointRecord[] = SEEDS.map((seed, idx) => ({
  id: seed.id ?? `wp-demo-${String(idx + 1).padStart(3, '0')}`,
  device: 'HUAWEI_WATCH_GT4',
  record_type: 'check_in',
  latitude: seed.lat,
  longitude: seed.lng,
  coordinate_system: idx === SEEDS.length - 1 ? 'UNKNOWN' : 'WGS84',
  recorded_at: seed.iso,
  timestamp_raw: Date.parse(seed.iso),
  accuracy_m: seed.acc === undefined ? 12 : seed.acc,
  altitude_m: seed.alt === undefined ? null : seed.alt,
  source: 'demo_simulated',
  time_source: 'api_time',
  demo_label: seed.label
}));
