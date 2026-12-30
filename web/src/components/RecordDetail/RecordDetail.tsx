import type { WaypointRecord } from '../../data/schema';
import { formatCoordinate, formatLocalDateTime, formatMeters } from '../../utils/format';

interface RecordDetailProps {
  record: WaypointRecord;
  city?: string;
  onClearSelection: () => void;
}

export function RecordDetail({ record, city, onClearSelection }: RecordDetailProps) {
  const rows = [
    ['打卡时间', formatLocalDateTime(record.recorded_at)],
    ['纬度', formatCoordinate(record.latitude, 'lat')],
    ['经度', formatCoordinate(record.longitude, 'lng')]
  ];
  if (record.altitude_m != null) rows.push(['海拔', formatMeters(record.altitude_m, '米')]);
  if (record.accuracy_m != null) rows.push(['定位精度', formatMeters(record.accuracy_m, '米')]);

  return (
    <section className="detail-panel" data-testid="record-detail" data-record-id={record.id}>
      <div className="detail-header">
        <h2 className="detail-title">{city ?? '打卡详情'}</h2>
        <button className="icon-btn" aria-label="关闭详情" onClick={onClearSelection}>×</button>
      </div>
      {record.coordinate_system === 'UNKNOWN' && (
        <p className="inline-warning">坐标系未知，地图位置仅供参考。</p>
      )}
      <dl className="detail-list">
        {rows.map(([label, value]) => (
          <div className="detail-row" key={label}><dt>{label}</dt><dd>{value}</dd></div>
        ))}
      </dl>
    </section>
  );
}
