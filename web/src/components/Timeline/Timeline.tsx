import { useMemo } from 'react';
import type { WaypointRecord } from '../../data/schema';
import { sortRecordsDesc } from '../../data/query';
import { formatCoordinate, formatLocalClock, formatLocalDate } from '../../utils/format';

interface TimelineProps {
  records: WaypointRecord[];
  placeNames: Map<string, string>;
  selectedId: string | null;
  onSelect: (id: string) => void;
  onOpenImport: () => void;
  onClearFilter: () => void;
  filterActive: boolean;
  hasAnyRecords: boolean;
}

interface DayGroup {
  day: string;
  items: WaypointRecord[];
}

export function Timeline({
  records,
  placeNames,
  selectedId,
  onSelect,
  onOpenImport,
  onClearFilter,
  filterActive,
  hasAnyRecords
}: TimelineProps) {
  const groups = useMemo<DayGroup[]>(() => {
    const sorted = sortRecordsDesc(records);
    const map = new Map<string, WaypointRecord[]>();
    for (const r of sorted) {
      const day = formatLocalDate(r.recorded_at);
      const list = map.get(day);
      if (list) list.push(r);
      else map.set(day, [r]);
    }
    return [...map.entries()].map(([day, items]) => ({ day, items }));
  }, [records]);

  return (
    <section className="timeline-section" aria-label="时间线">
      {records.length === 0 ? (
        <div className="empty-state" data-testid="timeline-empty">
          <p className="empty-title">{filterActive ? '当前筛选条件下没有记录' : '还没有打卡记录'}</p>
          <p className="empty-desc">
            {filterActive
              ? '尝试放宽日期范围，或查看全部时间的记录。'
              : hasAnyRecords
                ? '当前列表为空，可调整日期筛选或重新导入。'
                : '导入本地 JSON 导出包或记录数组，即可在地图与时间线上浏览您的打卡点。'}
          </p>
          {filterActive && (
            <button type="button" className="btn btn-secondary btn-small" onClick={onClearFilter} data-testid="empty-clear-filter">
              清除日期筛选
            </button>
          )}
          <button type="button" className="btn btn-primary btn-small" onClick={onOpenImport} data-testid="empty-import-btn">
            导入 JSON 文件
          </button>
        </div>
      ) : (
        <div className="timeline-scroll" data-testid="timeline-list">
          {groups.map((group) => (
            <div className="timeline-group" key={group.day}>
              <div className="timeline-day">{group.day}</div>
              <ul className="timeline-items">
                {group.items.map((rec) => {
                  const active = rec.id === selectedId;
                  const isDemo = rec.source === 'demo_simulated';
                  return (
                    <li key={rec.id}>
                      <button
                        type="button"
                        className={`timeline-item${active ? ' is-selected' : ''}`}
                        data-testid="timeline-item"
                        data-record-id={rec.id}
                        aria-pressed={active}
                        onClick={() => onSelect(rec.id)}
                      >
                        <div className="timeline-item-top">
                          <strong>{placeNames.get(rec.id) ?? '未归属城市'}</strong>
                          <span className="timeline-time">{formatLocalClock(rec.recorded_at)}</span>
                          <span className={`cs-badge ${rec.coordinate_system === 'WGS84' ? 'cs-wgs' : 'cs-unknown'}`}>
                            {rec.coordinate_system}
                          </span>
                          {isDemo && <span className="demo-mini-badge">DEMO</span>}
                        </div>
                        <div className="timeline-coords">
                          {formatCoordinate(rec.latitude, 'lat')} · {formatCoordinate(rec.longitude, 'lng')}
                        </div>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
