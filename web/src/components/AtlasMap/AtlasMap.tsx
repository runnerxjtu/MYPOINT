import { useEffect, useRef, useState } from 'react';
import 'maplibre-gl/dist/maplibre-gl.css';
import type { WaypointRecord } from '../../data/schema';
import { MapLibreMapAdapter } from '../../map/MapLibreMapAdapter';
import type { InteractiveMapAdapter } from '../../map/MapAdapter';
import { SchematicMap } from './SchematicMap';

export interface FocusRequest {
  id: string;
  nonce: number;
}

interface AtlasMapProps {
  records: WaypointRecord[];
  selectedId: string | null;
  onSelectFromMap: (id: string) => void;
  focusRequest: FocusRequest | null;
  fitNonce: number;
  unknownCount: number;
}

export function AtlasMap({
  records,
  selectedId,
  onSelectFromMap,
  focusRequest,
  fitNonce,
  unknownCount
}: AtlasMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const adapterRef = useRef<InteractiveMapAdapter | null>(null);
  const maplibreRef = useRef<MapLibreMapAdapter | null>(null);
  const onSelectRef = useRef(onSelectFromMap);
  onSelectRef.current = onSelectFromMap;

  const [fatalError, setFatalError] = useState<string | null>(null);
  const [warning, setWarning] = useState<string | null>(null);
  const [mapAttempt, setMapAttempt] = useState(0);
  const [mapReadyTick, setMapReadyTick] = useState(0);

  useEffect(() => {
    if (fatalError) return;
    const el = containerRef.current;
    if (!el) return;

    let adapter: MapLibreMapAdapter | null = null;
    try {
      adapter = new MapLibreMapAdapter(el, {
        onSelectRecord: (id) => onSelectRef.current(id),
        onError: (message, isFatal) => {
          if (isFatal) setFatalError(message);
          else setWarning(message);
        }
      });
    } catch (err) {
      setFatalError(`地图初始化失败（WebGL 或地图库不可用）：${err instanceof Error ? err.message : String(err)}。已切换为无底图示意点位视图。`);
      return;
    }

    adapterRef.current = adapter;
    maplibreRef.current = adapter;
    setMapReadyTick((n) => n + 1);
    if (import.meta.env.DEV) {
      (window as unknown as { __waypointMapLibre?: unknown }).__waypointMapLibre = adapter.getMapInstanceForDebug();
    }

    return () => {
      adapter?.destroy();
      adapterRef.current = null;
      maplibreRef.current = null;
      if (import.meta.env.DEV) {
        delete (window as unknown as { __waypointMapLibre?: unknown }).__waypointMapLibre;
      }
    };
  }, [mapAttempt, fatalError]);

  // Render records on both MapLibre and fallback views
  useEffect(() => {
    adapterRef.current?.renderRecords(records);
  }, [records, mapReadyTick]);

  useEffect(() => {
    adapterRef.current?.setSelectedRecord(selectedId);
  }, [selectedId, mapReadyTick]);

  useEffect(() => {
    if (focusRequest && mapReadyTick) {
      adapterRef.current?.focusRecord(focusRequest.id);
    }
  }, [focusRequest, mapReadyTick]);

  // Fit visible points when dataset, filter or fit button changes (not on selection change).
  useEffect(() => {
    if (mapReadyTick === 0 || focusRequest) return;
    adapterRef.current?.fitRecords(records);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fitNonce, mapReadyTick]);

  function handleRetryMap() {
    setFatalError(null);
    setWarning(null);
    setMapAttempt((n) => n + 1);
  }

  function handleFitAll() {
    if (adapterRef.current) {
      adapterRef.current.fitRecords(records);
    }
  }

  return (
    <section className="map-region" aria-label="探索地图" data-testid="map-region">
      <div className="map-toolbar">
        <div className="map-toolbar-left">
          <span className="map-count-badge" data-testid="map-point-count">地图点位：{records.length} 个</span>
          {unknownCount > 0 && (
            <span className="map-unknown-badge" data-testid="map-unknown-badge">含 {unknownCount} 个 UNKNOWN 坐标系点</span>
          )}
        </div>
        <div className="map-toolbar-actions">
          <button type="button" className="btn btn-map" onClick={handleFitAll} data-testid="fit-all-btn" disabled={records.length === 0}>
            显示全部点位
          </button>
          {fatalError && (
            <button type="button" className="btn btn-map" onClick={handleRetryMap} data-testid="map-retry-btn">
              重试加载底图
            </button>
          )}
        </div>
      </div>

      {fatalError && (
        <div className="map-fallback-banner" role="status" data-testid="map-fallback-banner">
          <span>{fatalError}（下方散点仅按原始经纬度等比排列，<strong>不是真实地图底图</strong>。）</span>
        </div>
      )}
      {warning && !fatalError && (
        <div className="map-warning-banner" role="status" data-testid="map-warning-banner">
          {warning}
          <button type="button" className="banner-close" onClick={() => setWarning(null)} aria-label="关闭提示">×</button>
        </div>
      )}

      <div className="map-canvas-area">
        {fatalError ? (
          <SchematicMap
            records={records}
            selectedId={selectedId}
            onSelect={onSelectFromMap}
          />
        ) : (
          <div ref={containerRef} className="maplibre-container" data-testid="maplibre-container" />
        )}

        {records.length === 0 && (
          <div className="map-empty-overlay" data-testid="map-empty">
            <strong>当前范围暂无打卡点</strong>
            <span>请导入本地 JSON 记录或调整日期筛选；不会展示虚构的默认位置。</span>
          </div>
        )}

        <div className="map-legend" aria-label="图例">
          <span><i className="legend-dot legend-wgs" /> WGS84</span>
          <span><i className="legend-dot legend-unknown" /> UNKNOWN（未标定）</span>
          <span><i className="legend-cluster" /> 聚合点</span>
        </div>
      </div>
    </section>
  );
}
