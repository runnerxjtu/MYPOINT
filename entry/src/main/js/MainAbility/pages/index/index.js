import vibrator from '@system.vibrator';
import { exportFrame, findDay } from '../../services/transfer.js';
import {
  requestCurrentLocation,
  describeLocationFailure
} from '../../services/location.js';
import {
  loadState,
  appendRecord,
  readHistoryRow,
  clearArchived,
  confirmArchive,
  MAX_RECORDS
} from '../../services/record-store.js';
import {
  buildRecord,
  isValidCoordinate
} from '../../utils/record.js';
import {
  formatLatitude,
  formatLongitude,
  formatRecordTime
} from '../../utils/format.js';

var STATUS_READY = 'READY';
var STATUS_LOCATING = 'LOCATING';
var STATUS_SAVING = 'SAVING';
var STATUS_SAVED = 'SAVED';
var STATUS_PERMISSION_DENIED = 'PERMISSION_DENIED';
var STATUS_LOCATION_FAILED = 'LOCATION_FAILED';
var STATUS_SAVE_FAILED = 'SAVE_FAILED';
var STATUS_STORAGE_ERROR = 'STORAGE_ERROR';

var BTN_TEXT_IDLE = '记录当前位置';
var BTN_TEXT_LOCATING = '定位中…';
var BTN_TEXT_SAVING = '保存中…';

export default {
  data: {
    screen: 'home',
    canCancel: false,
    needsReload: false,
    canRetry: false,
    capacityText: '',
    pageTitle: '',
    note: '',
    pendingText: '',
    canClear: false,
    qrValue: '',
    qrReady: false,
    playText: '',
    statusText: '正在加载…',
    toneReady: true,
    toneWarn: false,
    toneSuccess: false,
    toneError: false,
    latText: '暂无记录',
    lngText: '点击下方按钮记录',
    timeText: '',
    countText: '累计 0 条记录',
    buttonText: BTN_TEXT_IDLE,
    buttonBusy: false
  },

  onInit: function () {
    this.state = STATUS_READY;
    this.busy = false;
    this.destroyed = false;
    this.storageReady = false;
    this.count = 0;
    this.lastRecord = null;
    this.requestSeq = 0;
    this.sent = 0;
    this.pendingFix = null;
    this.tick = null;
    this.playTimer = null;
    this.cancelFix = null;
    this.reading = false;
    this.playing = false;
    this.refreshFromStorage();
  },

  onDestroy: function () {
    this.destroyed = true;
    this.stopClock();
    this.stopPlayback();
    if (this.cancelFix) this.cancelFix();
    this.requestSeq += 1;
  },

  onHide: function () {
    this.stopPlayback();
    if (this.screen === 'qr' && this.playText !== '单页') this.playText = '播放';
  },

  stopClock: function () {
    if (this.tick !== null) clearInterval(this.tick);
    this.tick = null;
    this.canCancel = false;
  },

  cancelLocation: function () {
    if (this.state !== STATUS_LOCATING) return;
    this.requestSeq += 1;
    if (this.cancelFix) this.cancelFix();
    this.finishRequest();
    this.state = STATUS_READY;
    this.applyStatus('已取消本次打卡', 'ready');
  },

  applyStatus: function (text, tone) {
    // Lite HML forbids data binding on class, so drive static-class branches with booleans.
    this.statusText = text;
    this.toneReady = tone === 'ready';
    this.toneWarn = tone === 'warn';
    this.toneSuccess = tone === 'success';
    this.toneError = tone === 'error';
  },

  applyButton: function (busy, text) {
    this.buttonText = text;
    this.buttonBusy = busy;
  },

  refreshFromStorage: function () {
    var self = this;
    if (this.reading) return;
    this.reading = true;
    this.needsReload = false;
    this.applyStatus('正在读取…', 'ready');
    this.applyButton(true, '正在读取…');
    loadState(function (error, state) {
      self.reading = false;
      if (self.destroyed) {
        return;
      }
      self.applyButton(false, BTN_TEXT_IDLE);
      if (error || !state) {
        // Block writes until a retry reads a consistent snapshot.
        self.storageReady = false;
        self.needsReload = true;
        self.countText = '累计 -- 条记录';
        self.latText = '本地数据读取失败';
        self.lngText = '已停止写入以保护原数据';
        self.timeText = '';
        self.state = STATUS_STORAGE_ERROR;
        self.applyStatus('本地读取失败，请重新读取', 'error');
        return;
      }
      self.storageReady = true;
      self.count = state.count;
      self.sent = state.sent || 0;
      self.lastRecord = state.lastRecord;
      self.renderSummary();
      if (state.readWarning) {
        // Keep the persisted count visible but block new writes to protect the unreadable record.
        self.storageReady = false;
        self.needsReload = true;
        self.state = STATUS_STORAGE_ERROR;
        self.applyStatus('最近记录读取异常，已保留原数据', 'error');
      } else {
        self.state = STATUS_READY;
        self.applyStatus('准备就绪', 'ready');
      }
    });
  },

  renderSummary: function () {
    if (this.lastRecord) {
      this.latText = formatLatitude(this.lastRecord.latitude);
      this.lngText = formatLongitude(this.lastRecord.longitude);
      this.timeText = formatRecordTime(this.lastRecord);
    } else {
      this.latText = '暂无记录';
      this.lngText = '点击下方按钮记录';
      this.timeText = '';
    }
    this.capacityText = this.count >= 450 ? '剩余 ' + (MAX_RECORDS - this.count) + ' 条 · 请备份' : '最近记录';
    this.countText = '累计 ' + this.count + ' 条记录';
  },

  onRecordTap: function () {
    if (this.screen !== 'home' || this.reading || this.destroyed) return;
    if (this.busy) {
      // Ignore rapid repeated taps while a request is in flight.
      return;
    }
    if (!this.storageReady) {
      this.state = STATUS_STORAGE_ERROR;
      this.applyStatus('本地存储异常，无法记录', 'error');
      return;
    }
    if (this.count >= MAX_RECORDS) {
      this.state = STATUS_STORAGE_ERROR;
      this.applyStatus('已达 500 条记录上限', 'error');
      return;
    }

    if (this.pendingFix) {
      this.saveFix(this.pendingFix);
      return;
    }
    this.busy = true;
    this.requestSeq += 1;
    var seq = this.requestSeq;
    var self = this;

    this.state = STATUS_LOCATING;
    this.applyStatus('正在定位…', 'warn');
    this.applyButton(true, BTN_TEXT_LOCATING);

    this.canCancel = true;
    this.startedAt = Date.now();
    this.tick = setInterval(function () {
      if (self.state === STATUS_LOCATING && seq === self.requestSeq) {
        var seconds = Math.max(0, Math.floor((Date.now() - self.startedAt) / 1000));
        self.applyStatus('正在定位 · ' + seconds + ' 秒', 'warn');
      }
    }, 1000);
    this.cancelFix = requestCurrentLocation(
      function (payload) {
        if (self.destroyed || seq !== self.requestSeq) {
          return;
        }
        self.handleLocationSuccess(seq, payload);
      },
      function (failure) {
        if (self.destroyed || seq !== self.requestSeq) {
          return;
        }
        self.finishRequest();
        var info = describeLocationFailure(failure ? failure.code : NaN);
        self.state = info.kind === 'PERMISSION_DENIED' ? STATUS_PERMISSION_DENIED : STATUS_LOCATION_FAILED;
        self.applyStatus(info.message, 'error');
      }
    );
  },

  handleLocationSuccess: function (seq, payload) {
    var data = payload && payload.data ? payload.data : {};
    var latitude = Number(data.latitude);
    var longitude = Number(data.longitude);
    this.stopClock();
    if (typeof data.latitude !== 'number' || typeof data.longitude !== 'number' ||
        !isValidCoordinate(latitude, longitude)) {
      this.finishRequest();
      this.state = STATUS_LOCATION_FAILED;
      this.applyStatus('定位结果无效，请重试', 'error');
      return;
    }

    var record = buildRecord({
      latitude: latitude,
      longitude: longitude,
      rawTime: typeof data.time === 'number' ? data.time : null,
      accuracy: data.accuracy,
      altitude: data.altitude,
      coordSystem: payload.coordinateSystem,
      nowMs: Date.now()
    });

    var fixTime = Date.parse(record.recorded_at);
    if (record.time_source === 'api_time' &&
        (fixTime < this.startedAt - 120000 || fixTime > Date.now() + 120000)) {
      this.finishRequest();
      this.state = STATUS_LOCATION_FAILED;
      this.applyStatus('定位时间异常，请重新定位', 'error');
      return;
    }
    var last = this.lastRecord;
    var elapsed = last ? fixTime - Date.parse(last.recorded_at) : Infinity;
    if (last && Math.abs(elapsed) < 30000 &&
        Math.abs(last.latitude - latitude) < 0.00015 && Math.abs(last.longitude - longitude) < 0.00015) {
      this.finishRequest();
      this.state = STATUS_READY;
      this.pendingFix = record;
      this.canRetry = true;
      this.applyButton(false, '仍要记录');
      this.applyStatus('刚在附近打过卡', 'warn');
      return;
    }
    this.saveFix(record);
  },

  discardFix: function () {
    this.pendingFix = null;
    this.canRetry = false;
    this.applyButton(false, BTN_TEXT_IDLE);
    this.applyStatus('准备就绪', 'ready');
    this.state = STATUS_READY;
  },

  saveFix: function (record) {
    this.busy = true;
    this.canRetry = false;
    this.state = STATUS_SAVING;
    this.applyStatus('正在保存…', 'warn');
    this.applyButton(true, BTN_TEXT_SAVING);
    var seq = ++this.requestSeq;
    var self = this;
    appendRecord(record, this.count, function (error, result) {
      if (self.destroyed || seq !== self.requestSeq) {
        return;
      }
      self.finishRequest();
      if (error || !result) {
        if (error && error.type === 'LIMIT_REACHED') {
          self.state = STATUS_SAVE_FAILED;
          self.applyStatus('已达 500 条记录上限', 'error');
        } else {
          self.state = STATUS_SAVE_FAILED;
          self.pendingFix = record;
          self.canRetry = true;
          self.applyStatus('保存失败，未记录本次位置', 'error');
        }
        return;
      }
      self.pendingFix = null;
      self.count = result.count;
      self.lastRecord = result.lastRecord;
      self.storageReady = true;
      self.renderSummary();
      self.state = STATUS_SAVED;
      self.applyStatus('已记录当前位置', 'success');
      try {
        vibrator.vibrate({ mode: 'short' });
      } catch (ignored) {
        // Feedback is optional after a successful commit.
      }
    }, this.sent);
  },

  finishRequest: function () {
    this.stopClock();
    this.cancelFix = null;
    this.busy = false;
    this.applyButton(false, BTN_TEXT_IDLE);
  },

  goHome: function () {
    if (this.busy) return;
    this.requestSeq += 1;
    this.stopPlayback();
    this.indexes = null;
    this.qrReady = false;
    this.qrValue = '';
    this.historyRecord = null;
    this.screen = 'home';
    this.renderSummary();
  },

  openHistory: function () {
    if (this.busy || this.reading) return;
    if (!this.count) {
      this.applyStatus('还没有打卡记录', 'ready');
      return;
    }
    this.screen = 'history';
    this.showRow(this.count);
  },

  showRow: function (index) {
    if (index < 1 || index > this.count) return;
    var self = this;
    var seq = ++this.requestSeq;
    this.historyIndex = index;
    this.historyRecord = null;
    this.pageTitle = '第 ' + index + ' / ' + this.count + ' 条';
    this.latText = '读取中…';
    this.lngText = '';
    this.timeText = '';
    readHistoryRow(index, function (error, record) {
      if (self.destroyed || self.requestSeq !== seq) return;
      if (error) {
        self.latText = error;
        self.lngText = '请切换记录后重试';
        return;
      }
      self.historyRecord = record;
      self.latText = formatLatitude(record.latitude);
      self.lngText = formatLongitude(record.longitude);
      self.timeText = new Date(Date.parse(record.recorded_at)).getFullYear() + '-' + formatRecordTime(record);
    });
  },

  older: function () { this.showRow(this.historyIndex - 1); },
  newer: function () { this.showRow(this.historyIndex + 1); },

  openExport: function () {
    if (this.busy || this.reading) return;
    if (!this.count) {
      this.applyStatus('还没有打卡记录', 'ready');
      return;
    }
    this.requestSeq += 1;
    this.stopPlayback();
    this.screen = 'exports';
    this.note = '已确认 ' + this.sent + ' / ' + this.count + ' 条';
    this.pendingText = '导出新增 · ' + (this.count - this.sent) + ' 条';
    this.canClear = this.storageReady && this.count === this.sent;
  },

  exportSingle: function () {
    if (this.historyRecord) this.beginBatch(this.historyIndex, 1, null, false);
  },

  exportDay: function () {
    if (!this.historyRecord) return;
    var self = this;
    var seq = ++this.requestSeq;
    this.screen = 'preparing';
    this.note = '正在查找当天记录…';
    findDay(this.historyRecord, this.count, function () {
      return !self.destroyed && seq === self.requestSeq;
    }, function (error, indexes) {
      if (error || !indexes.length) {
        self.note = error || '当天没有记录';
        return;
      }
      self.beginBatch(1, indexes.length, indexes, false);
    });
  },

  exportNew: function () {
    if (this.sent < this.count) this.beginBatch(this.sent + 1, this.count - this.sent, null, true);
    else this.note = '全部已确认，可重新导出全部';
  },

  exportAll: function () {
    this.beginBatch(1, this.count, null, true);
  },

  beginBatch: function (first, total, indexes, canConfirm) {
    this.batch = String(10000000 + Math.floor(Math.random() * 90000000));
    this.first = first;
    this.total = total;
    this.indexes = indexes;
    this.canConfirm = canConfirm && this.storageReady;
    this.shown = 0;
    this.screen = 'qr';
    this.qrReady = false;
    this.playing = total > 1;
    this.showFrame(0);
  },

  showFrame: function (offset) {
    var self = this;
    var seq = ++this.requestSeq;
    this.offset = offset;
    this.frameLoading = true;
    this.pageTitle = '正在读取…';
    exportFrame(this.batch, offset, this.total, this.first, this.indexes, function (error, text, end) {
      if (self.destroyed || self.requestSeq !== seq) return;
      self.frameLoading = false;
      if (error) {
        self.stopPlayback();
        self.screen = 'preparing';
        self.note = error + '，请重试';
        return;
      }
      self.qrValue = text;
      self.qrReady = true;
      self.nextOffset = end === self.total ? 0 : end;
      if (offset <= self.shown) self.shown = Math.max(self.shown, end);
      self.pageTitle = (offset + 1) + (end > offset + 1 ? '–' + end : '') + ' / ' + self.total + ' 条';
      if (end === self.total && offset === 0) {
        self.playing = false;
        self.playText = '单页';
      } else {
        self.playText = self.playing ? '暂停' : '播放';
      }
      self.scheduleFrame();
    });
  },

  scheduleFrame: function () {
    var self = this;
    if (!this.playing) return;
    this.playTimer = setTimeout(function () {
      if (!self.destroyed && self.playing) self.showFrame(self.nextOffset);
    }, 1600);
  },

  stopPlayback: function () {
    this.playing = false;
    if (this.playTimer !== null) clearTimeout(this.playTimer);
    this.playTimer = null;
  },

  togglePlay: function () {
    if (this.frameLoading || !this.qrReady || (this.offset === 0 && this.nextOffset === 0)) return;
    if (this.playing) {
      this.stopPlayback();
      this.playText = '播放';
    } else {
      this.playing = true;
      this.playText = '暂停';
      this.scheduleFrame();
    }
  },

  nextFrame: function () {
    if (this.frameLoading || !this.qrReady) return;
    this.stopPlayback();
    this.showFrame(this.nextOffset);
  },

  finishBatch: function () {
    this.stopPlayback();
    this.requestSeq += 1;
    this.qrReady = false;
    this.qrValue = '';
    if (!this.canConfirm || this.shown < this.total) {
      this.goHome();
      return;
    }
    this.screen = 'receipt';
    this.note = '批次 ' + this.batch + ' · ' + this.total + ' 条';
  },

  markReceived: function () {
    if (this.busy || this.screen !== 'receipt' || !this.canConfirm || this.shown !== this.total) return;
    var self = this;
    this.busy = true;
    confirmArchive(this.count, this.lastRecord.id, function (error) {
      if (self.destroyed) return;
      self.busy = false;
      if (!error) self.sent = self.count;
      self.openExport();
      if (error) self.note = '确认失败，请重新导出';
    });
  },

  askClear: function () {
    if (!this.canClear || this.busy) return;
    this.screen = 'clear';
    this.note = '永久删除表内 ' + this.count + ' 条记录';
  },

  clearSaved: function () {
    if (this.busy || this.screen !== 'clear' || !this.canClear) return;
    var self = this;
    this.busy = true;
    this.storageReady = false;
    this.note = '正在清理，请稍候…';
    clearArchived(this.count, this.lastRecord.id, function (error) {
      if (self.destroyed) return;
      self.busy = false;
      self.count = 0;
      self.sent = 0;
      self.lastRecord = null;
      self.goHome();
      if (error) {
        self.needsReload = true;
        self.applyStatus('清理中断，请重新读取', 'error');
      } else {
        self.storageReady = true;
        self.applyStatus('表内记录已清理', 'success');
      }
    });
  }
};