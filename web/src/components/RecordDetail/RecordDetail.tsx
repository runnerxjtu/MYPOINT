import type { WaypointRecord } from '../../data/schema';
import { getExtraFields } from '../../data/validate';
import { formatCoordinate, formatLocalDateTime, formatMeters } from '../../utils/format';

interface RecordDetailProps {
  record: WaypointRecord | null;
  idOrigin?: string;
  onClearSelection: () => void;
  onOpenImport: () => void;
}

const ID_ORIGIN_LABELS: Record<string, string> = {
  id_key: '手表独立 wp_id_ 键保存的原始 ID',
  legacy_json: '旧版 JSON 记录自身携带的 ID',
  legacy_generated: '兼容生成 ID（原随机 ID 未持久化，无法还原；此 ID 重复读取稳定）',
  imported_file: 'JSON 导入文件中的 id 字段'
};

export function RecordDetail({ record, idOrigin, onClearSelection, onOpenImport }: RecordDetailProps) {
  if (!record) {
    return (
      <aside className="detail-panel" aria-label="记录详情" data-testid="record-detail" data-record-id="">
        <div className="eyebrow">打卡位置</div>
        <div className="detail-empty" data-testid="detail-empty">
          <p className="detail-empty-title">未选中打卡记录</p>
          <p className="detail-empty-desc">点击地图上的点位（或聚合点放大后点击），或点击左侧时间线中的任意一条记录查看完整字段。</p>
          <button type="button" className="btn btn-secondary btn-small" onClick={onOpenImport}>导入本地 JSON</button>
        </div>
      </aside>
    );
  }

  const extraFields = getExtraFields(record);
  const originText = idOrigin
    ? ID_ORIGIN_LABELS[idOrigin] ?? idOrigin
    : record.source === 'demo_simulated'
      ? '内置 Demo 示例记录 ID'
      : '文件导入记录 ID';

  return (
    <aside className="detail-panel" aria-label="记录详情" data-testid="record-detail" data-record-id={record.id}>
      <div className="detail-header">
        <div>
          <div className="eyebrow">打卡位置</div>
          <h2 className="detail-title">记录详情</h2>
        </div>
        <button type="button" className="icon-btn" onClick={onClearSelection} aria-label="关闭详情" data-testid="detail-close">×</button>
      </div>

      {record.coordinate_system === 'UNKNOWN' && (
        <div className="inline-warning" data-testid="detail-unknown-warning" role="note">
          坐标系为 UNKNOWN：原始经纬度未做坐标转换，也未被当作 WGS84，地图位置仅供参考。
        </div>
      )}

      {record.source === 'demo_simulated' && (
        <div className="demo-detail-tag">DEMO 示例数据 · 非真实用户到访</div>
      )}

      <dl className="detail-list">
        <div className="detail-row">
          <dt>记录 ID</dt>
          <dd className="mono break-all" data-testid="detail-id">{record.id}</dd>
        </div>
        <div className="detail-row">
          <dt>本地时间（浏览器时区）</dt>
          <dd data-testid="detail-local-time">{formatLocalDateTime(record.recorded_at)}</dd>
        </div>
        <div className="detail-row">
          <dt>原始时间 recorded_at (UTC)</dt>
          <dd className="mono">{record.recorded_at}</dd>
        </div>
        <div className="detail-row">
          <dt>纬度 Latitude（原始值）</dt>
          <dd data-testid="detail-lat">
            {formatCoordinate(record.latitude, 'lat')} <span className="raw-num mono">({record.latitude})</span>
          </dd>
        </div>
        <div className="detail-row">
          <dt>经度 Longitude（原始值）</dt>
          <dd data-testid="detail-lng">
            {formatCoordinate(record.longitude, 'lng')} <span className="raw-num mono">({record.longitude})</span>
          </dd>
        </div>
        <div className="detail-row">
          <dt>坐标系 Coordinate System</dt>
          <dd data-testid="detail-cs">
            <span className={`cs-badge ${record.coordinate_system === 'WGS84' ? 'cs-wgs' : 'cs-unknown'}`}>
              {record.coordinate_system}
            </span>
          </dd>
        </div>
        <div className="detail-row">
          <dt>定位精度 Accuracy</dt>
          <dd data-testid="detail-accuracy">{formatMeters(record.accuracy_m)}</dd>
        </div>
        <div className="detail-row">
          <dt>海拔 Altitude</dt>
          <dd data-testid="detail-altitude">{formatMeters(record.altitude_m)}</dd>
        </div>
        <div className="detail-row">
          <dt>设备 Device</dt>
          <dd>{record.device}</dd>
        </div>
        <div className="detail-row">
          <dt>数据来源 Source</dt>
          <dd className="mono">{record.source}</dd>
        </div>
        <div className="detail-row">
          <dt>时间来源 Time Source</dt>
          <dd className="mono">{record.time_source}</dd>
        </div>
        <div className="detail-row">
          <dt>原始时间戳 timestamp_raw</dt>
          <dd className="mono">{record.timestamp_raw === null ? '暂无数据' : String(record.timestamp_raw)}</dd>
        </div>
        <div className="detail-row">
          <dt>ID 来源 id_origin</dt>
          <dd className="origin-text" data-testid="detail-id-origin">{originText}</dd>
        </div>
      </dl>

      <div className="extra-fields">
        <h3 className="extra-title">其他 / 原始附加字段</h3>
        {extraFields.length === 0 ? (
          <p className="extra-empty">无附加字段</p>
        ) : (
          <dl className="detail-list">
            {extraFields.map(([key, value]) => (
              <div className="detail-row" key={key}>
                <dt className="mono">{key}</dt>
                <dd className="mono break-all">{typeof value === 'string' ? value : JSON.stringify(value)}</dd>
              </div>
            ))}
          </dl>
        )}
      </div>
    </aside>
  );
}
