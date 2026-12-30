import { useEffect, useState } from 'react';
import type { ChangeEvent, DragEvent } from 'react';
import type { ImportReport, WaypointRecord } from '../../data/schema';
import { buildExportPackage, planImportFromText } from '../../data/deduplicate';
import { loadImportedState, STORAGE_KEYS } from '../../services/storage';
import { CloudPanel } from './CloudPanel';
import { WatchScanner } from './WatchScanner';
import { MAX_IMPORT_FILE_BYTES } from '../../data/parse-import';

interface ImportPanelProps {
  open: boolean;
  importedRecords: WaypointRecord[];
  importedIdOrigins: Record<string, string>;
  onClose: () => void;
  onCommit: (records: WaypointRecord[], idOrigins: Record<string, string>, report: ImportReport) => boolean;
  onClearImported: () => void;
}

interface PendingSource {
  text: string;
  fileName: string;
  byteSize: number;
}

export function ImportPanel({
  open,
  importedRecords,
  importedIdOrigins,
  onClose,
  onCommit,
  onClearImported
}: ImportPanelProps) {
  const [stage, setStage] = useState<'select' | 'scan' | 'preview' | 'committed'>('select');
  const [pendingSource, setPendingSource] = useState<PendingSource | null>(null);
  const [batch, setBatch] = useState('');
  const [report, setReport] = useState<ImportReport | null>(null);
  const [pasteText, setPasteText] = useState('');
  const [dragActive, setDragActive] = useState(false);
  const [confirmClear, setConfirmClear] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    if (!open) {
      // Reset transient flow state on close so reopening always starts at file selection.
      setConfirmClear(false);
      setDragActive(false);
      setStage('select');
      setBatch('');
      setReport(null);
      setPendingSource(null);
      setNotice(null);
    }
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  function evaluateSource(text: string, fileName: string, byteSize: number, batchId = '') {
    setBatch(batchId);
    setNotice(null);
    setPendingSource({ text, fileName, byteSize });
    const result = planImportFromText(text, fileName, importedRecords, importedIdOrigins, byteSize);
    setReport(result.ok ? result.plan.report : result.report);
    setStage('preview');
  }

  async function handleFile(file: File) {
    try {
      if (file.size > MAX_IMPORT_FILE_BYTES) {
        evaluateSource('', file.name, file.size);
        return;
      }
      const text = await file.text();
      evaluateSource(text, file.name, file.size);
    } catch (err) {
      setReport({
        fileName: file.name,
        format: 'error',
        parsedCount: 0,
        validCount: 0,
        invalidCount: 0,
        duplicateCount: 0,
        conflictCount: 0,
        importedCount: 0,
        invalidItems: [],
        duplicateIds: [],
        conflictItems: [],
        fatalError: `读取文件失败：${err instanceof Error ? err.message : String(err)}`
      });
      setPendingSource(null);
      setStage('preview');
    }
  }

  function onFileInputChange(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (file) void handleFile(file);
    e.target.value = '';
  }

  function onDrop(e: DragEvent<HTMLLabelElement>) {
    e.preventDefault();
    setDragActive(false);
    const file = e.dataTransfer.files?.[0];
    if (file) void handleFile(file);
  }

  async function handleConfirmImport() {
    try {
      if (navigator.locks) await navigator.locks.request(STORAGE_KEYS.importedRecords, commitLatest);
      else commitLatest();
    } catch {
      setNotice('浏览器无法保存数据，请保留手表记录后重试。');
    }
  }

  function commitLatest() {
    if (!pendingSource) return;
    const latest = loadImportedState(undefined, true);
    const result = planImportFromText(
      pendingSource.text,
      pendingSource.fileName,
      latest.records,
      latest.idOrigins,
      pendingSource.byteSize
    );
    if (!result.ok) {
      setReport(result.report);
      return;
    }
    if (report && (report.importedCount !== result.plan.report.importedCount ||
        report.conflictCount !== result.plan.report.conflictCount)) {
      setReport(result.plan.report);
      setNotice('其他页面已更新记录，请核对新结果再确认。');
      return;
    }
    const committed = onCommit(result.plan.mergedRecords, result.plan.mergedIdOrigins, result.plan.report);
    if (!committed) {
      setNotice('本地保存失败，请保留手表记录，检查浏览器存储空间后重试。');
      return;
    }
    setNotice(null);
    setReport(result.plan.report);
    setStage('committed');
  }

  function handleExportCurrent() {
    const pkg = buildExportPackage(importedRecords, { idOrigins: importedIdOrigins });
    const blob = new Blob([JSON.stringify(pkg, null, 2)], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `waypoint-export-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  return (
    <div className="modal-backdrop" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <section className="import-dialog" role="dialog" aria-modal="true" aria-label="数据导入" data-testid="import-dialog">
        <div className="dialog-header">
          <div>
            <div className="eyebrow">LOCAL DATA IMPORT</div>
            <h2 className="dialog-title">{stage === 'scan' ? '扫描手表' : '导入打卡记录'}</h2>
          </div>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="关闭导入窗口" data-testid="import-close">×</button>
        </div>

        {stage === 'scan' && (
          <WatchScanner onBack={() => setStage('select')}
            onComplete={(text, id) => evaluateSource(text, '手表批次 ' + id, new TextEncoder().encode(text).length, id)} />
        )}
        {stage === 'select' && (
          <>
            <p className="dialog-intro">记录保存在当前浏览器。换设备或清空浏览器前，请下载 JSON 备份。</p>
            <button className="btn btn-primary scan-start" data-testid="scan-watch" onClick={() => setStage('scan')}>
              <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="M3 9V3h6m6 0h6v6M3 15v6h6m6 0h6v-6M2 12h20" />
              </svg>
              扫描手表二维码
            </button>
            <label
              className={`dropzone${dragActive ? ' is-dragging' : ''}`}
              onDragOver={(e) => { e.preventDefault(); setDragActive(true); }}
              onDragLeave={() => setDragActive(false)}
              onDrop={onDrop}
            >
              <input
                type="file"
                accept=".json,application/json"
                onChange={onFileInputChange}
                className="file-input"
                data-testid="import-file-input"
                aria-label="选择 JSON 文件"
              />
              <span className="dropzone-title">点击选择或拖拽 JSON 文件到此处</span>
              <span className="dropzone-sub">文件大小上限 5 MB · 单次最多 50,000 条 · 选择后先预览校验报告</span>
            </label>

            <div className="sample-links">
              <a href="/samples/demo-records.json" download="demo-records.json" className="text-link" data-testid="download-sample-link">
                下载示例导出包 demo-records.json（36 条 Demo）
              </a>
              {importedRecords.length > 0 && (
                <button type="button" className="btn btn-ghost btn-small" onClick={handleExportCurrent} data-testid="export-imported-btn">
                  导出当前已导入数据（{importedRecords.length} 条）
                </button>
              )}
            </div>

            <details className="paste-details">
              <summary data-testid="paste-summary">或直接粘贴 JSON 内容进行导入</summary>
              <textarea
                className="paste-textarea mono"
                rows={5}
                placeholder='[{"id":"wp-...","latitude":39.91,"longitude":116.39,...}]'
                value={pasteText}
                onChange={(e) => setPasteText(e.target.value)}
                data-testid="import-paste-text"
              />
              <button
                type="button"
                className="btn btn-secondary btn-small"
                onClick={() => evaluateSource(pasteText, '粘贴的 JSON 文本', new TextEncoder().encode(pasteText).length)}
                data-testid="import-paste-btn"
              >
                校验粘贴内容
              </button>
            </details>
          </>
        )}

        {report && stage !== 'select' && (
          <div className="report-card" data-testid="import-report">
            <div className="report-head">
              <div>
                <span className="report-label">文件 / 来源：</span>
                <strong data-testid="report-file-name">{report.fileName}</strong>
              </div>
              {stage === 'preview' && (
                <button type="button" className="btn btn-ghost btn-small" onClick={() => { setStage('select'); setReport(null); }} data-testid="report-reselect">
                  重新选择
                </button>
              )}
            </div>

            {report.fatalError ? (
              <div className="alert alert-error" role="alert" data-testid="import-error">
                <strong>导入失败：</strong>{report.fatalError}
                <div className="alert-sub">未写入任何记录，现有本地数据保持不变。</div>
              </div>
            ) : (
              <>
                <div className="report-grid">
                  <div><span>解析数量</span><strong data-testid="report-parsed">{report.parsedCount}</strong></div>
                  <div><span>有效数量</span><strong data-testid="report-valid">{report.validCount}</strong></div>
                  <div><span>重复数量</span><strong data-testid="report-duplicates">{report.duplicateCount}</strong></div>
                  <div><span>无效数量</span><strong data-testid="report-invalid">{report.invalidCount}</strong></div>
                  <div><span>冲突保留</span><strong data-testid="report-conflicts">{report.conflictCount}</strong></div>
                  <div className="report-imported-cell"><span>{stage === 'committed' ? '本次新增' : '待新增'}</span><strong data-testid="report-imported">{report.importedCount}</strong></div>
                </div>

                <p className="report-formula">
                  口径：解析 {report.parsedCount} = 有效 {report.validCount} + 无效 {report.invalidCount}；有效 {report.validCount} = 新增 {report.importedCount} + 重复 {report.duplicateCount} + 冲突保留 {report.conflictCount}。
                </p>

                {report.invalidItems.length > 0 && (
                  <div className="issue-block" data-testid="report-invalid-list">
                    <h4>无效记录原因（共 {report.invalidItems.length} 条{report.invalidItems.length > 50 ? '，仅展示前 50 条' : ''}）</h4>
                    <ul>
                      {report.invalidItems.slice(0, 50).map((item) => (
                        <li key={`${item.index}-${item.id ?? 'noid'}`}>第 {item.index + 1} 项{item.id ? `（id: ${item.id}）` : ''}：{item.reason}</li>
                      ))}
                    </ul>
                  </div>
                )}

                {report.conflictItems.length > 0 && (
                  <div className="issue-block warning-block" data-testid="report-conflict-list">
                    <h4>同 ID 内容冲突（已保留现有记录，未覆盖）</h4>
                    <ul>
                      {report.conflictItems.slice(0, 20).map((item) => (
                        <li key={`${item.index}-${item.id}`}>第 {item.index + 1} 项 · {item.id}：{item.resolution}</li>
                      ))}
                    </ul>
                  </div>
                )}

                {stage === 'preview' && report.importedCount === 0 && (
                  <p className="inline-note">本次没有可新增的有效新记录（全部为重复、冲突或无效记录）。仍可点击确认完成幂等检查。</p>
                )}

                {stage === 'committed' && (
                  <div className="alert alert-success" data-testid="import-success">
                    已完成一次性导入：新增 {report.importedCount} 条，跳过重复 {report.duplicateCount} 条，冲突保留 {report.conflictCount} 条，无效 {report.invalidCount} 条。地图、时间线和统计已同步更新。
                  </div>
                )}
              </>
            )}
          </div>
        )}

        {stage === 'committed' && batch && report && (
          <div className="watch-receipt">
            {report.conflictCount || report.invalidCount ? (
              <strong>部分记录有冲突或无效，请保留手表数据，暂缓确认。</strong>
            ) : (
              <>
                <strong data-testid="watch-receipt">已保存 · 批次 {batch} · {report.parsedCount} 条</strong>
                <span>请在手表点「结束」，核对批次和条数后确认。清理手表前请先下载备份。</span>
              </>
            )}
            <button className="btn btn-primary" onClick={handleExportCurrent}>下载全部记录 JSON 备份</button>
          </div>
        )}
        {(stage === 'select' || stage === 'committed') && (
          <CloudPanel records={importedRecords} idOrigins={importedIdOrigins}
            restore={text => evaluateSource(text, 'Supabase 云备份', new TextEncoder().encode(text).length)} />
        )}
        {notice && <div className="alert alert-info" role="status">{notice}</div>}

        <div className="dialog-actions">
          {stage === 'preview' && report && !report.fatalError && (
            <button type="button" className="btn btn-primary" onClick={handleConfirmImport} data-testid="import-confirm">
              确认导入 {report.importedCount} 条新记录
            </button>
          )}
          {stage === 'committed' && (
            <button type="button" className="btn btn-primary" onClick={onClose} data-testid="import-done">
              完成，查看地图与时间线
            </button>
          )}
          <button type="button" className="btn btn-secondary" onClick={onClose} data-testid="import-cancel">
            {stage === 'committed' ? '关闭' : '取消'}
          </button>
        </div>

        {stage === 'select' && <div className="danger-zone">
          <div className="danger-row">
            <div>
              <strong>清空当前浏览器导入数据</strong>
              <p>仅删除本浏览器 localStorage 中已导入的记录，不影响 Demo 数据与手表本地记录。</p>
            </div>
            {!confirmClear && (
              <button type="button" className="btn btn-danger-outline btn-small" onClick={() => setConfirmClear(true)} data-testid="clear-data-btn">
                清空浏览器数据
              </button>
            )}
          </div>
          {confirmClear && (
            <div className="clear-confirm-box" role="alertdialog" aria-label="确认清空浏览器数据" data-testid="clear-confirm-box">
              <p>确认删除当前浏览器中全部 {importedRecords.length} 条已导入记录？此操作不可撤销（手表端数据不受影响）。</p>
              <div className="clear-actions">
                <button
                  type="button"
                  className="btn btn-danger btn-small"
                  onClick={() => { setConfirmClear(false); onClearImported(); }}
                  data-testid="clear-confirm-yes"
                >
                  确认清空
                </button>
                <button type="button" className="btn btn-secondary btn-small" onClick={() => setConfirmClear(false)} data-testid="clear-cancel">
                  取消
                </button>
              </div>
            </div>
          )}
        </div>}
      </section>
    </div>
  );
}
