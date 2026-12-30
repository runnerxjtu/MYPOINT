import { useEffect, useRef, useState } from 'react';
import { WatchTransfer } from '../../data/watch-transfer';

interface Props {
  onComplete: (text: string, batch: string) => void;
  onBack: () => void;
}

async function readQR(source: HTMLVideoElement | HTMLImageElement, canvas: HTMLCanvasElement) {
  const width = source instanceof HTMLVideoElement ? source.videoWidth : source.naturalWidth;
  const height = source instanceof HTMLVideoElement ? source.videoHeight : source.naturalHeight;
  if (!width || !height) return;
  const scale = Math.min(1100 / Math.max(width, height), Math.max(1, 600 / Math.max(width, height)));
  canvas.width = Math.round(width * scale);
  canvas.height = Math.round(height * scale);
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) throw new Error('浏览器无法读取画面');
  ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
  const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const { default: jsQR } = await import('jsqr');
  return jsQR(pixels.data, pixels.width, pixels.height, { inversionAttempts: 'dontInvert' })?.data;
}

export function WatchScanner({ onComplete, onBack }: Props) {
  const video = useRef<HTMLVideoElement>(null);
  const transfer = useRef(new WatchTransfer());
  const mounted = useRef(true);
  const finished = useRef(false);
  const [camera, setCamera] = useState(true);
  const [reading, setReading] = useState(false);
  const [progress, setProgress] = useState('');
  const [message, setMessage] = useState('');

  function accept(text: string) {
    if (!mounted.current || finished.current) return;
    const current = transfer.current;
    try {
      current.accept(text);
      setMessage('');
      setProgress('批次 ' + current.batch + ' · 已收 ' + current.count + ' / ' + current.total + ' 条');
      if (current.count === current.total) {
        const payload = current.toJSONText();
        finished.current = true;
        onComplete(payload, current.batch);
      }
    } catch (error) {
      setMessage(error instanceof SyntaxError ? '无法解析此页，请重扫' : (error as Error).message);
    }
  }

  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);

  useEffect(() => {
    if (!camera) return;
    let stopped = false;
    let stream: MediaStream | undefined;
    let timer: number | undefined;
    const canvas = document.createElement('canvas');
    const player = video.current!;

    async function scan() {
      if (stopped || finished.current) return;
      try {
        const text = await readQR(player, canvas);
        if (text && !stopped) accept(text);
      } catch {
        if (!stopped) setMessage('画面读取失败，请重试或选取照片');
      }
      if (!stopped && !finished.current) timer = window.setTimeout(scan, 180);
    }

    async function start() {
      try {
        if (!navigator.mediaDevices?.getUserMedia) throw new Error();
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 } }, audio: false
        });
        if (stopped) {
          stream.getTracks().forEach(track => track.stop());
          return;
        }
        player.srcObject = stream;
        await player.play();
        void scan();
      } catch {
        if (stopped) return;
        setCamera(false);
        setMessage(window.isSecureContext ? '无法使用摄像头，请允许相机权限或选取照片' : '相机需要 HTTPS，请选取照片');
      }
    }
    void start();
    return () => {
      stopped = true;
      window.clearTimeout(timer);
      stream?.getTracks().forEach(track => track.stop());
      player.srcObject = null;
    };
  }, [camera]);

  async function readPhotos(files: File[]) {
    setCamera(false);
    setReading(true);
    const canvas = document.createElement('canvas');
    let failed = 0;
    for (const file of files) {
      if (finished.current || !mounted.current) break;
      const url = URL.createObjectURL(file);
      try {
        const photo = new Image();
        photo.src = url;
        await photo.decode();
        const text = await readQR(photo, canvas);
        if (text) accept(text);
        else failed++;
      } catch {
        failed++;
      } finally {
        URL.revokeObjectURL(url);
      }
    }
    if (mounted.current) {
      setReading(false);
      if (failed) setMessage(failed + ' 张照片未识别，请拍清完整二维码后补扫');
    }
  }

  return (
    <div className="watch-scanner">
      <p>打开手表「导出」，选择新增或全部。把完整二维码对准镜头，漏扫的记录可在下一轮补齐。</p>
      {camera && <video ref={video} muted playsInline />}
      <strong role="status">{progress || '等待手表二维码'}</strong>
      {message && <span role="alert">{message}</span>}
      <div className="scan-controls">
        <button className="btn btn-secondary" disabled={reading}
          onClick={() => { setMessage(''); setCamera(!camera); }}>{camera ? '暂停相机' : '打开相机'}</button>
        <label className="btn btn-secondary">
          {reading ? '正在识别…' : '选取二维码照片'}
          <input className="file-input" type="file" multiple accept="image/*" disabled={reading}
            aria-label="选取二维码照片" onChange={event => {
              const files = Array.from(event.target.files ?? []);
              if (files.length) void readPhotos(files);
              event.target.value = '';
            }} />
        </label>
        {progress && <button className="btn btn-ghost" disabled={reading} onClick={() => {
          transfer.current = new WatchTransfer();
          setProgress('');
          setMessage('');
        }}>重新开始</button>}
        <button className="btn btn-ghost" onClick={onBack}>返回导入</button>
      </div>
    </div>
  );
}
