import maplibregl from 'maplibre-gl';
import type { GeoJSONSource, Map as MapLibreMap, MapMouseEvent } from 'maplibre-gl';
import type { FeatureCollection, Feature, Point } from 'geojson';
import type { WaypointRecord } from '../data/schema';
import { toMapDisplayCoordinate } from './coordinate';
import { computeFitView } from './fit-view';
import type { InteractiveMapAdapter } from './MapAdapter';

export const DEFAULT_MAP_STYLE_URL =
  (import.meta.env.VITE_MAP_STYLE_URL as string | undefined) ||
  'https://tiles.openfreemap.org/styles/liberty';

export interface MapAdapterOptions {
  styleUrl?: string;
  onSelectRecord?: (recordId: string) => void;
  /** fatal=true means the base map cannot be used and fallback view should take over. */
  onError?: (message: string, fatal: boolean) => void;
}

type WaypointFeature = Feature<Point, { id: string; cs: string }>;

const SOURCE_ID = 'waypoint-records';
const LAYER_CLUSTERS = 'waypoint-clusters';
const LAYER_CLUSTER_COUNT = 'waypoint-cluster-count';
const LAYER_POINTS = 'waypoint-points';
const LAYER_SELECTED = 'waypoint-selected';

function buildFeatureCollection(records: WaypointRecord[]): FeatureCollection<Point, { id: string; cs: string }> {
  const features: WaypointFeature[] = records.map((record) => {
    const coord = toMapDisplayCoordinate(record, 'WGS84');
    return {
      type: 'Feature',
      geometry: { type: 'Point', coordinates: [coord.lng, coord.lat] },
      properties: { id: record.id, cs: record.coordinate_system }
    };
  });
  return { type: 'FeatureCollection', features };
}

export class MapLibreMapAdapter implements InteractiveMapAdapter {
  private map: MapLibreMap;
  private container: HTMLElement;
  private styleReady = false;
  private destroyed = false;
  private records: WaypointRecord[] = [];
  private selectedId: string | null = null;
  private pendingFocusId: string | null = null;
  private pendingFitRecords: WaypointRecord[] | null = null;
  private onSelectRecord: (recordId: string) => void;
  private onError: (message: string, fatal: boolean) => void;
  private styleTimeout: number | null = null;

  constructor(container: HTMLElement, options: MapAdapterOptions = {}) {
    this.container = container;
    this.onSelectRecord = options.onSelectRecord ?? (() => undefined);
    this.onError = options.onError ?? (() => undefined);

    // Software-WebGL-friendly defaults; fadeDuration 0 keeps UI tests snappy.
    this.map = new maplibregl.Map({
      container,
      style: options.styleUrl || DEFAULT_MAP_STYLE_URL,
      center: [116.3912, 39.9042],
      zoom: 2.4,
      attributionControl: { compact: true },
      fadeDuration: 0
    });

    this.map.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'top-right');

    // Initialize layers as soon as the style specification is parsed (style.load),
    // not on full map 'load' which also waits for all tiles/glyphs and can be delayed on slow networks.
    // setupLayers is idempotent and safe to call from both events.
    this.map.on('style.load', () => {
      if (this.destroyed) return;
      this.setupLayers();
    });

    this.map.on('load', () => {
      if (this.destroyed) return;
      this.setupLayers();
    });

    this.map.on('styledata', () => {
      if (this.destroyed) return;
      if (!this.styleReady && this.map.getSource(SOURCE_ID)) {
        this.styleReady = true;
        this.applyRecords();
      }
    });

    this.map.on('error', (event) => {
      if (this.destroyed) return;
      const msg = event?.error?.message || '未知地图错误';
      // Style itself failed to load -> fatal for base map, fall back to schematic view.
      if (!this.styleReady) {
        this.onError(`地图底图样式加载失败（${msg}）。已切换为无底图示意点位视图。`, true);
      } else {
        this.onError(`底图瓦片或资源加载异常（${msg}）。点位图层与时间线不受影响。`, false);
      }
    });

    // Safety net: if network hangs and style never becomes ready in 15s, warn + fallback.
    this.styleTimeout = window.setTimeout(() => {
      if (!this.destroyed && !this.styleReady) {
        this.onError('地图底图加载超时，已切换为无底图示意点位视图。', true);
      }
    }, 15000);
  }

  private setupLayers(): void {
    if (this.destroyed || this.map.getSource(SOURCE_ID)) {
      this.styleReady = true;
      this.applyRecords();
      return;
    }

    this.map.addSource(SOURCE_ID, {
      type: 'geojson',
      data: buildFeatureCollection([]),
      cluster: true,
      clusterMaxZoom: 12,
      clusterRadius: 44
    });

    this.map.addLayer({
      id: LAYER_CLUSTERS,
      type: 'circle',
      source: SOURCE_ID,
      filter: ['has', 'point_count'],
      paint: {
        'circle-color': '#365347',
        'circle-radius': ['step', ['get', 'point_count'], 17, 20, 22, 100, 28],
        'circle-stroke-width': 2,
        'circle-stroke-color': '#f7f5ef',
        'circle-opacity': 0.92
      }
    });

    this.map.addLayer({
      id: LAYER_CLUSTER_COUNT,
      type: 'symbol',
      source: SOURCE_ID,
      filter: ['has', 'point_count'],
      layout: {
        'text-field': ['get', 'point_count_abbreviated'],
        'text-font': this.resolveGlyphFont(),
        'text-size': 12
      },
      paint: {
        'text-color': '#f7f5ef'
      }
    });

    this.map.addLayer({
      id: LAYER_SELECTED,
      type: 'circle',
      source: SOURCE_ID,
      filter: ['==', ['get', 'id'], this.selectedId ?? '__none__'],
      paint: {
        'circle-radius': 17,
        'circle-color': 'rgba(0,0,0,0)',
        'circle-stroke-width': 3,
        'circle-stroke-color': '#1d352c'
      }
    });

    this.map.addLayer({
      id: LAYER_POINTS,
      type: 'circle',
      source: SOURCE_ID,
      filter: ['!', ['has', 'point_count']],
      paint: {
        'circle-color': ['case', ['==', ['get', 'cs'], 'UNKNOWN'], '#d89a1d', '#c24f2e'],
        'circle-radius': ['case', ['==', ['get', 'id'], this.selectedId ?? '__none__'], 10, 7],
        'circle-stroke-width': 2,
        'circle-stroke-color': '#f7f5ef'
      }
    });

    this.map.on('click', LAYER_CLUSTERS, (event: MapMouseEvent & { features?: any[] }) => {
      const feature = event.features?.[0];
      if (!feature) return;
      const clusterId = feature.properties?.cluster_id;
      const geometry = feature.geometry as Point;
      const source = this.map.getSource(SOURCE_ID) as GeoJSONSource | undefined;
      if (typeof clusterId === 'number' && source) {
        Promise.resolve(source.getClusterExpansionZoom(clusterId))
          .then((zoom) => {
            if (typeof zoom === 'number' && !this.destroyed) {
              this.map.easeTo({ center: geometry.coordinates as [number, number], zoom });
            }
          })
          .catch(() => undefined);
      }
    });

    this.map.on('click', LAYER_POINTS, (event: MapMouseEvent & { features?: any[] }) => {
      const feature = event.features?.[0];
      const id = feature?.properties?.id;
      if (typeof id === 'string') {
        event.preventDefault?.();
        this.onSelectRecord(id);
      }
    });

    for (const layerId of [LAYER_CLUSTERS, LAYER_POINTS]) {
      this.map.on('mouseenter', layerId, () => {
        this.map.getCanvas().style.cursor = 'pointer';
      });
      this.map.on('mouseleave', layerId, () => {
        this.map.getCanvas().style.cursor = '';
      });
    }

    this.styleReady = true;
    if (this.styleTimeout !== null) {
      window.clearTimeout(this.styleTimeout);
      this.styleTimeout = null;
    }
    this.applyRecords();
    // User-triggered focus always wins over an earlier pending initial fit.
    if (this.pendingFocusId) {
      this.pendingFitRecords = null;
      this.consumePendingFocus();
    } else if (this.pendingFitRecords) {
      const pending = this.pendingFitRecords;
      this.pendingFitRecords = null;
      this.fitRecords(pending);
    }
  }

  private resolveGlyphFont(): string[] {
    const style = this.map.getStyle();
    for (const layer of style?.layers || []) {
      const layout = (layer as unknown as { layout?: Record<string, unknown> }).layout;
      if (layer.type === 'symbol' && layout && Array.isArray(layout['text-font']) && layout['text-font'].length > 0) {
        return layout['text-font'] as string[];
      }
    }
    return ['Open Sans Regular', 'Noto Sans Regular'];
  }

  setOnSelectRecord(callback: (recordId: string) => void): void {
    this.onSelectRecord = callback;
  }

  private applyRecords(): void {
    if (!this.styleReady || this.destroyed) return;
    const source = this.map.getSource(SOURCE_ID) as GeoJSONSource | undefined;
    if (source) source.setData(buildFeatureCollection(this.records));
  }

  renderRecords(records: WaypointRecord[]): void {
    this.records = [...records];
    this.applyRecords();
  }

  setSelectedRecord(recordId: string | null): void {
    this.selectedId = recordId;
    if (!this.styleReady || this.destroyed) return;
    if (this.map.getLayer(LAYER_SELECTED)) {
      this.map.setFilter(LAYER_SELECTED, ['==', ['get', 'id'], recordId ?? '__none__']);
    }
    if (this.map.getLayer(LAYER_POINTS)) {
      this.map.setPaintProperty(LAYER_POINTS, 'circle-radius', [
        'case',
        ['==', ['get', 'id'], recordId ?? '__none__'],
        10,
        7
      ]);
    }
  }

  focusRecord(recordId: string): void {
    const record = this.records.find((r) => r.id === recordId);
    if (!record || this.destroyed) return;
    this.pendingFitRecords = null;
    if (!this.styleReady) {
      this.pendingFocusId = recordId;
      return;
    }
    this.pendingFocusId = null;
    const coord = toMapDisplayCoordinate(record, 'WGS84');
    this.map.easeTo({
      center: [coord.lng, coord.lat],
      zoom: Math.max(this.map.getZoom(), 12.5),
      duration: 350
    });
  }

  consumePendingFocus(): void {
    if (this.pendingFocusId) {
      const id = this.pendingFocusId;
      this.pendingFocusId = null;
      this.focusRecord(id);
    }
  }

  fitRecords(records: WaypointRecord[]): void {
    if (this.destroyed || records.length === 0) return;
    if (!this.styleReady) {
      this.pendingFitRecords = records;
      return;
    }
    const view = computeFitView(
      records,
      this.container.clientWidth || 800,
      this.container.clientHeight || 600,
      64,
      12
    );
    if (!view) return;
    this.map.easeTo({ center: view.center, zoom: view.zoom, duration: 450 });
  }

  /** Dev/test-only handle for projecting known coordinates in browser UI tests. */
  getMapInstanceForDebug(): MapLibreMap {
    return this.map;
  }

  destroy(): void {
    this.destroyed = true;
    if (this.styleTimeout !== null) {
      window.clearTimeout(this.styleTimeout);
      this.styleTimeout = null;
    }
    try {
      this.map.remove();
    } catch {
      // ignore cleanup errors from partially initialized WebGL contexts
    }
  }
}
