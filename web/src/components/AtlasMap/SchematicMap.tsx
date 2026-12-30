import { useMemo } from 'react';
import type { WaypointRecord } from '../../data/schema';
import { toMapDisplayCoordinate } from '../../map/coordinate';
import type { KeyboardEvent } from 'react';

interface SchematicMapProps {
  records: WaypointRecord[];
  selectedId: string | null;
  onSelect: (id: string) => void;
}

interface SchematicNode {
  key: string;
  members: WaypointRecord[];
  cs: string;
  x: number;
  y: number;
}

/**
 * Fallback view when the base map (WebGL or tile service) is unavailable.
 * Purely a linear longitude/latitude scatter plot — explicitly NOT a real basemap.
 * Nearby points are grouped into non-overlapping nodes so every node stays clickable.
 */
export function SchematicMap({ records, selectedId, onSelect }: SchematicMapProps) {
  const width = 800;
  const height = 480;
  const pad = 44;

  const nodes = useMemo<SchematicNode[]>(() => {
    if (records.length === 0) return [];
    const coords = records.map((r) => ({ record: r, cs: r.coordinate_system, ...toMapDisplayCoordinate(r, 'WGS84') }));
    let minLng = Infinity;
    let maxLng = -Infinity;
    let minLat = Infinity;
    let maxLat = -Infinity;
    for (const c of coords) {
      minLng = Math.min(minLng, c.lng);
      maxLng = Math.max(maxLng, c.lng);
      minLat = Math.min(minLat, c.lat);
      maxLat = Math.max(maxLat, c.lat);
    }
    const spanLng = Math.max(maxLng - minLng, 2);
    const spanLat = Math.max(maxLat - minLat, 2);
    const midLng = (minLng + maxLng) / 2;
    const midLat = (minLat + maxLat) / 2;
    const halfLng = spanLng / 2 + spanLng * 0.12;
    const halfLat = spanLat / 2 + spanLat * 0.12;
    const projected = coords.map((c) => ({
      record: c.record,
      cs: c.cs,
      x: pad + ((c.lng - (midLng - halfLng)) / (2 * halfLng)) * (width - 2 * pad),
      y: height - pad - ((c.lat - (midLat - halfLat)) / (2 * halfLat)) * (height - 2 * pad)
    }));

    const clusters: SchematicNode[] = [];
    for (const p of projected) {
      const found = clusters.find((cl) => Math.hypot(cl.x - p.x, cl.y - p.y) < 18);
      if (found) {
        found.members.push(p.record);
        found.x = found.members.reduce((sum, r) => sum + projected.find((q) => q.record === r)!.x, 0) / found.members.length;
      } else {
        clusters.push({ key: p.record.id, members: [p.record], cs: p.cs, x: p.x, y: p.y });
      }
    }
    // Recompute exact centroid for each cluster
    for (const cl of clusters) {
      const pts = projected.filter((p) => cl.members.includes(p.record));
      cl.x = pts.reduce((s, p) => s + p.x, 0) / pts.length;
      cl.y = pts.reduce((s, p) => s + p.y, 0) / pts.length;
    }
    return clusters;
  }, [records]);

  function keyActivate(e: KeyboardEvent, id: string) {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      onSelect(id);
    }
  }

  return (
    <div className="schematic-wrap" data-testid="schematic-wrap">
      <svg viewBox={`0 0 ${width} ${height}`} className="schematic-svg" role="img" aria-label="无底图示意点位分布图" data-testid="schematic-map">
        <rect x="0" y="0" width={width} height={height} fill="#efede6" />
        {Array.from({ length: 12 }, (_, i) => (
          <line key={`v-${i}`} x1={(i + 1) * (width / 13)} y1={0} x2={(i + 1) * (width / 13)} y2={height} stroke="#e1ded4" strokeWidth="1" />
        ))}
        {Array.from({ length: 8 }, (_, i) => (
          <line key={`h-${i}`} x1={0} y1={(i + 1) * (height / 9)} x2={width} y2={(i + 1) * (height / 9)} stroke="#e1ded4" strokeWidth="1" />
        ))}
        {nodes.map((node) => {
          const representative = node.members[0];
          const selectedHere = node.members.some((m) => m.id === selectedId);
          const csUnknown = node.members.some((m) => m.coordinate_system === 'UNKNOWN');
          return (
            <g
              key={node.key}
              className="schematic-point"
              data-testid="schematic-point"
              data-record-id={representative.id}
              data-member-count={node.members.length}
              onClick={() => onSelect(representative.id)}
              onKeyDown={(e) => keyActivate(e, representative.id)}
              tabIndex={0}
              role="button"
              aria-label={node.members.length > 1 ? `点位簇（含 ${node.members.length} 个点），点击选中 ${representative.id}` : `点位 ${representative.id}`}
              style={{ cursor: 'pointer' }}
            >
              {selectedHere && <circle cx={node.x} cy={node.y} r={17} fill="none" stroke="#1d352c" strokeWidth={2.5} />}
              <circle
                cx={node.x}
                cy={node.y}
                r={node.members.length > 1 ? 11 : selectedHere ? 8 : 6}
                fill={csUnknown ? '#d89a1d' : node.members.length > 1 ? '#365347' : '#c24f2e'}
                stroke="#f7f5ef"
                strokeWidth={1.5}
              >
                <title>{node.members.length > 1 ? `聚合示意 ${node.members.length} 点，点击定位 ${representative.id}` : `${representative.id}（${representative.coordinate_system}）`}</title>
              </circle>
              {node.members.length > 1 && (
                <text x={node.x} y={node.y + 3.5} textAnchor="middle" fontSize="10" fill="#fffdf9" pointerEvents="none">
                  {node.members.length}
                </text>
              )}
            </g>
          );
        })}
      </svg>
      {records.length === 0 && <div className="schematic-empty">当前筛选范围无点位</div>}
    </div>
  );
}
