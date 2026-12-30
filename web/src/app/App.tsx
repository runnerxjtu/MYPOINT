import { useEffect, useMemo, useRef, useState } from 'react';
import type { ImportReport, WaypointRecord } from '../data/schema';
import { computeStats, filterRecordsByDate, isInvalidDateRange } from '../data/query';
import type { DateFilter } from '../data/query';
import type { DataMode, StoredImportState } from '../services/storage';
import {
  clearImportedState,
  loadDataMode,
  loadImportedState,
  saveDataMode,
  saveImportedState
} from '../services/storage';
import { DemoDataSource } from '../services/demo-source';
import { Statistics } from '../components/Statistics/Statistics';
import { Timeline } from '../components/Timeline/Timeline';
import { RecordDetail } from '../components/RecordDetail/RecordDetail';
import { ImportPanel } from '../components/ImportPanel/ImportPanel';
import { AtlasMap } from '../components/AtlasMap/AtlasMap';
import type { FocusRequest } from '../components/AtlasMap/AtlasMap';

import { CityMap } from '../components/AtlasMap/CityMap';
import { groupVisits, prepareAtlas } from '../map/cities';
import type { Atlas, City } from '../map/cities';
import { formatLocalDate } from '../utils/format';

export function App() {
  const demoSource = useMemo(() => new DemoDataSource(), []);
  const [mode, setMode] = useState<DataMode>(() => loadDataMode());
  const [demoRecords, setDemoRecords] = useState<WaypointRecord[]>([]);
  const [demoLoading, setDemoLoading] = useState(true);
  const [importedState, setImportedState] = useState<StoredImportState>(() => loadImportedState());

  const [filter, setFilter] = useState<DateFilter>({ startDate: '', endDate: '' });
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [focusRequest, setFocusRequest] = useState<FocusRequest | null>(null);
  const [fitNonce, setFitNonce] = useState(0);
  const focusCounterRef = useRef(0);

  const [importOpen, setImportOpen] = useState(false);
  const [toast, setToast] = useState<{ kind: 'success' | 'info' | 'error'; text: string } | null>(null);
  const [view, setView] = useState<'cities' | 'points'>('cities');
  const [city, setCity] = useState<City | null>(null);
  const [timeline, setTimeline] = useState(false);
  const [atlas, setAtlas] = useState<Atlas | null>(null);
  const [mapError, setMapError] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [datesOpen, setDatesOpen] = useState(false);
  const layout = useRef<HTMLElement>(null);

  useEffect(() => {
    layout.current?.scrollTo(0, 0);
  }, [city, view, selectedId, mode]);

  useEffect(() => {
    const controller = new AbortController();
    fetch(import.meta.env.BASE_URL + 'china.json', { signal: controller.signal })
      .then(response => {
        if (!response.ok) throw new Error('城市边界加载失败');
        return response.json();
      })
      .then(data => {
        if (!controller.signal.aborted) setAtlas(prepareAtlas(data));
      })
      .catch(() => { if (!controller.signal.aborted) setMapError(true); });
    return () => controller.abort();
  }, [attempt]);

  useEffect(() => {
    let cancelled = false;
    demoSource.getRecords().then((records) => {
      if (!cancelled) {
        setDemoRecords(records);
        setDemoLoading(false);
      }
    });
    return () => { cancelled = true; };
  }, [demoSource]);

  const baseRecords = mode === 'demo' ? demoRecords : importedState.records;
  const filterActive = Boolean(filter.startDate || filter.endDate);
  const rangeInvalid = isInvalidDateRange(filter);

  const filteredRecords = useMemo(
    () => filterRecordsByDate(baseRecords, filter),
    [baseRecords, filter]
  );
  const stats = useMemo(() => computeStats(filteredRecords), [filteredRecords]);
  const visits = useMemo(() => atlas ? groupVisits(filteredRecords, atlas) : [], [filteredRecords, atlas]);
  const visit = visits.find(item => item.city === city);
  const rows = visit?.records ?? filteredRecords;
  const unmatched = filteredRecords.length - visits.reduce((sum, item) => sum + item.records.length, 0);
  const selectedRecord = useMemo(
    () => filteredRecords.find((r) => r.id === selectedId) ?? null,
    [filteredRecords, selectedId]
  );

  function resetSelection() {
    setCity(null);
    setSelectedId(null);
    setFocusRequest(null);
    setTimeline(view === 'points');
  }

  function chooseCity(next: City | null) {
    resetSelection();
    setCity(next);
    setTimeline(false);
    setView('cities');
    setDatesOpen(false);
  }

  function switchView(next: 'cities' | 'points') {
    resetSelection();
    setView(next);
    setTimeline(next === 'points');
    setDatesOpen(false);
  }

  function handleModeChange(next: DataMode) {
    if (mode === next) return;
    setMode(next);
    saveDataMode(next);
    resetSelection();
    setFilter({ startDate: '', endDate: '' });
    setFitNonce((n) => n + 1);
    setDatesOpen(false);
    setToast(null);
  }

  function handleFilterChange(part: Partial<DateFilter>) {
    setFilter((prev) => ({ ...prev, ...part }));
    resetSelection();
    setFitNonce((n) => n + 1);
  }

  function handleClearFilter() {
    resetSelection();
    setDatesOpen(false);
    setFilter({ startDate: '', endDate: '' });
    setFitNonce((n) => n + 1);
  }

  function focusRecord(id: string) {
    setSelectedId(id);
    focusCounterRef.current += 1;
    setFocusRequest({ id, nonce: focusCounterRef.current });
    setView('points');
    setDatesOpen(false);
  }

  function handleSelectFromMap(id: string) {
    setSelectedId(id);
    setFocusRequest(null);
  }

  function handleImportCommit(
    records: WaypointRecord[],
    idOrigins: Record<string, string>,
    report: ImportReport
  ): boolean {
    const saved = saveImportedState({ records, idOrigins });
    if (!saved.ok) {
      setToast({ kind: 'error', text: saved.error });
      return false;
    }
    setDatesOpen(false);
    setView('cities');
    setImportedState({ records, idOrigins });
    setMode('imported');
    saveDataMode('imported');
    setFilter({ startDate: '', endDate: '' });
    resetSelection();
    setTimeline(false);
    setFitNonce((n) => n + 1);
    setToast({
      kind: 'success',
      text: `导入成功：已新增 ${report.importedCount} 条并保存到浏览器本地（重复跳过 ${report.duplicateCount} 条，冲突保留 ${report.conflictCount} 条，无效 ${report.invalidCount} 条）。`
    });
    return true;
  }

  function handleClearImported() {
    clearImportedState();
    setImportedState({ records: [], idOrigins: {} });
    setMode('imported');
    saveDataMode('imported');
    setFilter({ startDate: '', endDate: '' });
    resetSelection();
    setDatesOpen(false);
    setImportOpen(false);
    setFitNonce((n) => n + 1);
    setToast({ kind: 'info', text: '已清空当前浏览器中的导入数据（Demo 数据与手表本地记录未受影响）。' });
  }

  const placeNames = useMemo(() => {
    const names = new Map<string, string>();
    for (const item of visits) {
      for (const record of item.records) names.set(record.id, item.city.name);
    }
    return names;
  }, [visits]);
  const showTimeline = timeline || Boolean(visit) || view === 'points';

  function closeRecord() {
    setSelectedId(null);
    setFocusRequest(null);
    if (city) setView('cities');
  }

  return (
    <div className="app-shell" data-testid="app-root" data-mode={mode}>
      <header className="topbar">
        <div className="brand">
          <svg width="34" height="34" viewBox="0 0 36 36" aria-hidden="true">
            <circle cx="18" cy="18" r="15.5" fill="none" stroke="currentColor" strokeWidth="1.6" />
            <path d="M24 6 21 21 12 30 15 15Z" fill="currentColor" />
            <path d="M12 30 15 15 21 21Z" fill="#327a98" />
          </svg>
          WAYPOINT
        </div>
        <nav className="map-modes" aria-label="地图模式">
          <button aria-pressed={view === 'cities'} onClick={() => switchView('cities')} data-testid="header-nav-atlas">
            <svg viewBox="0 0 24 24"><path d="M3 6 9 3l6 3 6-3v15l-6 3-6-3-6 3ZM9 3v15m6-12v15" /></svg>
            城市点亮
          </button>
          <button aria-pressed={view === 'points'} onClick={() => switchView('points')} data-testid="point-view">
            <svg viewBox="0 0 24 24"><path d="M20 10q0 5-8 12Q4 15 4 10a8 8 0 1 1 16 0Z" /><circle cx="12" cy="10" r="2.8" /></svg>
            打卡点位
          </button>
        </nav>
        <div className="actions">
          <div className="source-switch" role="group" aria-label="数据来源">
            <button aria-pressed={mode === 'demo'} onClick={() => handleModeChange('demo')} data-testid="mode-demo">
              <span data-testid={mode === 'demo' ? 'demo-banner' : undefined}>示例数据</span>
            </button>
            <button aria-pressed={mode === 'imported'} onClick={() => handleModeChange('imported')} data-testid="mode-imported">
              <span data-testid={mode === 'imported' ? 'imported-banner' : undefined}>我的记录 {importedState.records.length}</span>
            </button>
          </div>
          <button className="btn btn-primary" onClick={() => setImportOpen(true)} data-testid="open-import-btn">
            <svg viewBox="0 0 24 24"><path d="M12 16V3m-5 5 5-5 5 5M4 14v6h16v-6" /></svg>
            导入<span>记录</span>
          </button>
        </div>
      </header>

      {toast && (
        <div className="app-toast" role="status" data-testid="app-toast">
          {toast.text}
          <button onClick={() => setToast(null)} aria-label="关闭消息">×</button>
        </div>
      )}

      <main ref={layout} className="atlas-layout">
        <div className="map-column">
          {view === 'points' ? (
            <AtlasMap records={rows} selectedId={selectedId} onSelectFromMap={handleSelectFromMap}
              focusRequest={focusRequest} fitNonce={fitNonce} unknownCount={visit ? 0 : stats.unknownCoordCount} />
          ) : atlas ? (
            <CityMap atlas={atlas} visits={visits} selected={city} onChoose={chooseCity} onRecord={focusRecord} />
          ) : mapError ? (
            <div className="map-message">城市边界加载失败
              <button className="btn btn-secondary" onClick={() => { setMapError(false); setAttempt(n => n + 1); }}>重试</button>
            </div>
          ) : <div className="map-message">正在加载城市边界…</div>}
          {view === 'cities' && atlas && !visits.length && !demoLoading && (
            <div className="map-message" data-testid="map-empty">
              {rangeInvalid ? '请调整日期范围' : filteredRecords.length ? '暂无匹配的国内城市' : '还没有点亮城市'}
              {filteredRecords.length > 0
                ? <button onClick={() => switchView('points')}>查看打卡点位 →</button>
                : filterActive ? <button onClick={handleClearFilter}>清除筛选</button>
                : <button onClick={() => setImportOpen(true)}>导入记录 →</button>}
            </div>
          )}
        </div>

        <aside className="sidebar">
          {selectedRecord ? (
            <RecordDetail record={selectedRecord} onClearSelection={closeRecord} onOpenImport={() => setImportOpen(true)}
              idOrigin={mode === 'imported' ? importedState.idOrigins[selectedRecord.id] : undefined} />
          ) : (
            <>
              <div className="summary">
                <div className="heading">
                  {visit ? (
                    <button className="back" onClick={() => chooseCity(null)}>‹ 全国足迹</button>
                  ) : <h1>{mode === 'demo' ? '示例足迹' : '我的足迹'}</h1>}
                  <button className="date-button" aria-expanded={datesOpen} data-testid="date-toggle"
                    onClick={() => setDatesOpen(!datesOpen)}>
                    <svg viewBox="0 0 24 24"><rect x="3" y="5" width="18" height="16" rx="3" /><path d="M7 3v5m10-5v5M3 11h18" /></svg>
                    {filterActive ? '已筛选' : '全部时间'} <span>⌄</span>
                  </button>
                </div>
                {datesOpen && (
                  <div className="dates">
                    <label>从<input type="date" value={filter.startDate} aria-label="开始日期" data-testid="filter-start"
                      onChange={e => handleFilterChange({ startDate: e.target.value })} /></label>
                    <label>至<input type="date" value={filter.endDate} aria-label="结束日期" data-testid="filter-end"
                      onChange={e => handleFilterChange({ endDate: e.target.value })} /></label>
                    {rangeInvalid && <span role="alert" data-testid="filter-error">开始日期不能晚于结束日期</span>}
                    <button data-testid="filter-clear" onClick={handleClearFilter}>清除筛选</button>
                    <button disabled={rangeInvalid} onClick={() => setDatesOpen(false)}>完成</button>
                  </div>
                )}
                {visit ? (
                  <div className="city-summary">
                    <h1>{visit.city.name}</h1>
                    <p>{formatLocalDate(rows[rows.length - 1].recorded_at)} 首次点亮 · 打卡 {rows.length} 次</p>
                  </div>
                ) : <Statistics stats={stats} visits={visits} ready={!!atlas} filterActive={filterActive} unfilteredTotal={baseRecords.length} />}
              </div>
              <div className="list-head">
                {visit ? <strong>当地记录</strong> : (
                  <>
                    <button aria-pressed={!showTimeline} onClick={() => chooseCity(null)}>点亮城市</button>
                    <button aria-pressed={showTimeline} data-testid="header-nav-timeline"
                      onClick={() => setTimeline(true)}>时间线</button>
                  </>
                )}
              </div>
              {showTimeline || !filteredRecords.length ? (
                <Timeline records={rows} placeNames={placeNames} selectedId={selectedId} onSelect={focusRecord}
                  onOpenImport={() => setImportOpen(true)} onClearFilter={handleClearFilter} filterActive={filterActive}
                  hasAnyRecords={baseRecords.length > 0} />
              ) : (
                <div className="city-list">
                  {visits.map(({ city: item, records }) => (
                    <button className="city-row" key={item.code} onClick={() => chooseCity(item)} data-testid="city-row">
                      <svg viewBox={item.viewBox} aria-hidden="true"><path d={item.outline} fillRule="evenodd" /></svg>
                      <span><strong>{item.name}</strong><small>{formatLocalDate(records[0].recorded_at)} 到访</small></span>
                      <span className="frequency">{records.length} 次</span><span aria-hidden="true">›</span>
                    </button>
                  ))}
                </div>
              )}
              {!!atlas && !visit && unmatched > 0 && (
                <button className="unmatched" onClick={() => switchView('points')}>
                  {unmatched} 条未匹配城市{stats.unknownCoordCount > 0 && `（含 ${stats.unknownCoordCount} 条坐标系未知）`} ↗
                </button>
              )}
            </>
          )}
        </aside>
      </main>
      <ImportPanel
        open={importOpen}
        importedRecords={importedState.records}
        importedIdOrigins={importedState.idOrigins}
        onClose={() => setImportOpen(false)}
        onCommit={handleImportCommit}
        onClearImported={handleClearImported}
      />
    </div>
  );
}
