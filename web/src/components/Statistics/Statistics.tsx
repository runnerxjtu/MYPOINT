import type { AtlasStats } from '../../data/query';
import type { Visit } from '../../map/cities';
import { formatLocalDate } from '../../utils/format';

interface StatisticsProps {
  stats: AtlasStats;
  visits: Visit[];
  unfilteredTotal: number;
  filterActive: boolean;
  ready: boolean;
}

export function Statistics({ stats, visits, unfilteredTotal, filterActive, ready }: StatisticsProps) {
  const provinces = new Set(visits.map(({ city }) => city.province));
  return (
    <section className="statistics-block" aria-label="足迹统计" data-testid="statistics">
      <div className="numbers">
        <div><strong data-testid="stat-cities">{ready ? visits.length : '—'}</strong>点亮城市</div>
        <div><strong>{ready ? provinces.size : '—'}</strong>省级地区</div>
        <div><strong data-testid="stat-total">{stats.total}</strong>打卡次数</div>
      </div>
      {stats.total > 0 && <div className="period">
        {filterActive && <span data-testid="stat-filter-subnote">共 {unfilteredTotal} 条 · </span>}
        <span data-testid="stat-first">{stats.firstIso ? formatLocalDate(stats.firstIso) : '—'}</span>
        {' 至 '}
        <span data-testid="stat-latest">{stats.latestIso ? formatLocalDate(stats.latestIso) : '—'}</span>
      </div>}
    </section>
  );
}
