import { memo, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { PointerEvent } from 'react';
import { wgs84ToGcj02 } from '../../map/coordinate';
import { formatLocalDateTime } from '../../utils/format';
import { project } from '../../map/cities';
import type { Atlas, City, Point, Visit } from '../../map/cities';

const BaseMap = memo(function BaseMap({ atlas }: { atlas: Atlas }) {
  return (
    <g className="base-geography" pointerEvents="none">
      <path d={atlas.land} fill="var(--land)" stroke="var(--coast)" />
      <path d={atlas.borders} fill="none" stroke="var(--border)" />
      <path d={atlas.provinces} fill="var(--province)" />
      {atlas.cities.map(city => <path key={city.code} d={city.outline} fill="none" stroke="var(--city-line)" strokeWidth=".65" />)}
      <path d={atlas.provinces} stroke="var(--province-line)" fill="none" strokeWidth="1.1" />
    </g>
  );
});

interface Camera {
  center: Point;
  zoom: number;
}

const national: Camera = { center: [0, 0], zoom: 1 };
const contextLabels: [string, number, number][] = [
  ['蒙古', 104, 46.5], ['俄罗斯', 124, 55.5], ['哈萨克斯坦', 73, 48],
  ['印度', 79, 23], ['缅甸', 96, 20], ['越南', 106, 16], ['泰国', 101, 15],
  ['朝鲜', 127, 40.5], ['韩国', 128.5, 36], ['日本', 137.5, 36], ['南海', 115, 15],
  ['东海', 125.5, 28], ['日本海', 134, 41]
];

function cameraFor(city: City | null, width: number, height: number, scale: number): Camera {
  if (!city) return national;
  const zoom = Math.min(width / city.width, height / city.height) * .55 / scale;
  return { center: city.midpoint, zoom: Math.min(22, Math.max(2, zoom)) };
}

interface Props {
  atlas: Atlas;
  visits: Visit[];
  selected: City | null;
  onChoose: (city: City | null) => void;
  onRecord: (id: string) => void;
}

export function CityMap({ atlas, visits, selected, onChoose, onRecord }: Props) {
  const container = useRef<HTMLDivElement>(null);
  const [{ width, height }, setSize] = useState({ width: 0, height: 0 });
  const [camera, setCamera] = useState<Camera>(national);
  const [hover, setHover] = useState<number | null>(null);
  const pointers = useRef(new Map<number, Point>());
  const moved = useRef(false);
  const start = useRef<Point>([0, 0]);
  const scale = Math.max(.001, Math.min(width / 6900, height / 5000));
  const unit = scale * camera.zoom;
  const left = width / 2 - camera.center[0] * unit;
  const top = height / 2 - camera.center[1] * unit;

  useLayoutEffect(() => {
    const { clientWidth: width, clientHeight: height } = container.current!;
    setSize({ width, height });
    const observer = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect;
      setSize({ width, height });
    });
    observer.observe(container.current!);
    return () => observer.disconnect();
  }, []);

  useLayoutEffect(() => {
    setCamera(cameraFor(selected, width, height, scale));
  }, [selected, width, height, scale]);

  function move(factor: number, x = width / 2, y = height / 2, dx = 0, dy = 0) {
    setCamera(previous => {
      const zoom = Math.max(.8, Math.min(48, previous.zoom * factor));
      const delta = (1 / previous.zoom - 1 / zoom) / scale;
      const cx = previous.center[0] + (x - width / 2) * delta - dx / (zoom * scale);
      const cy = previous.center[1] + (y - height / 2) * delta - dy / (zoom * scale);
      return { zoom, center: [Math.max(-3200, Math.min(3200, cx)), Math.max(-2300, Math.min(3900, cy))] };
    });
  }

  function drag(event: PointerEvent<HTMLDivElement>) {
    const points = pointers.current;
    const previous = points.get(event.pointerId);
    if (!previous) return;
    const { clientX: x, clientY: y } = event;
    if (!moved.current && Math.hypot(x - start.current[0], y - start.current[1]) < 5) return;
    moved.current = true;
    event.currentTarget.setPointerCapture(event.pointerId);
    points.set(event.pointerId, [x, y]);
    const other = [...points.entries()].find(([id]) => id !== event.pointerId)?.[1];
    if (other) {
      const before = Math.hypot(previous[0] - other[0], previous[1] - other[1]);
      const after = Math.hypot(x - other[0], y - other[1]);
      const rect = event.currentTarget.getBoundingClientRect();
      if (before) move(after / before, other[0] - rect.left, other[1] - rect.top);
    } else {
      move(1, width / 2, height / 2, x - previous[0], y - previous[1]);
    }
  }

  function screen(position: Point) {
    const [x, y] = project(position);
    return { x: left + x * unit, y: top + y * unit };
  }

  const locations = useMemo(() => {
    const visit = visits.find(item => item.city === selected);
    return visit?.records.map(record => {
      const { lng, lat } = wgs84ToGcj02(record.longitude, record.latitude);
      return { record, position: project([lng, lat]) };
    }) ?? [];
  }, [visits, selected]);

  // Keep the newest record clickable where positions coincide. The list contains every visit.
  const cells = new Set<string>();
  const dots = locations.map(({ record, position }) => {
    const x = left + position[0] * unit;
    const y = top + position[1] * unit;
    if (x < 0 || y < 0 || x >= width || y >= height) return null;
    const cell = Math.floor(x / 12) + ',' + Math.floor(y / 12);
    if (cells.has(cell)) return null;
    cells.add(cell);
    const time = formatLocalDateTime(record.recorded_at);
    return (
      <button className="record-dot" key={record.id} title={time} aria-label={'查看打卡 ' + time}
        style={{ left: x, top: y }} onClick={() => onRecord(record.id)} />
    );
  });

  const markers = visits.filter(item => width > 0 && item.city !== selected).map(({ city, records }) => ({
    city, count: records.length, ...screen(city.center)
  })).filter(({ x, y }) => x > -6 && x < width + 6 && y > -6 && y < height + 6);


  // Reserve all dots first, then place names around them in order of recency.
  const occupied = markers.map(({ x, y }) => ({ x, y, half: 6, h: 6 }));
  const labels = markers.map(({ city, x, y, count }) => {
    const half = city.label.length * (width < 600 ? 6 : 7) + 3;
    const offsets = [[half + 8, 0], [-half - 8, 0], [0, -19], [0, 19],
      [half + 6, 16], [-half - 6, -16], [half + 6, -16], [-half - 6, 16]];
    const offset = offsets.find(([dx, dy]) =>
      x + dx >= half && x + dx <= width - half && y + dy > 10 && y + dy < height - 15 &&
      !occupied.some(box => Math.abs(box.x - x - dx) < half + box.half && Math.abs(box.y - y - dy) < 10 + box.h)
    );
    if (offset) occupied.push({ x: x + offset[0], y: y + offset[1], half, h: 10 });
    return (
      <button key={city.code} className="city-marker" aria-label={city.name + '，打卡 ' + count + ' 次'}
        data-hover={hover === city.code}
        style={{ left: x, top: y }} onClick={() => onChoose(city)}
        onPointerEnter={() => setHover(city.code)} onPointerLeave={() => setHover(null)}>
        <i />
        {offset && <span style={{ left: 9 + offset[0], top: 9 + offset[1] }}>{city.label}</span>}
      </button>
    );
  });

  return (
    <section className="city-map" aria-label="中国城市足迹" data-testid="city-map">
      <div className="map-surface" ref={container}
        onWheel={e => {
          const rect = e.currentTarget.getBoundingClientRect();
          move(Math.exp(-Math.max(-300, Math.min(300, e.deltaY)) * .002), e.clientX - rect.left, e.clientY - rect.top);
        }}
        onPointerDown={e => {
          if (e.button !== 0) return;
          start.current = [e.clientX, e.clientY];
          pointers.current.set(e.pointerId, start.current);
          moved.current = pointers.current.size > 1;
        }}
        onPointerMove={drag}
        onPointerUp={e => pointers.current.delete(e.pointerId)}
        onPointerCancel={e => pointers.current.delete(e.pointerId)}
        onPointerLeave={e => pointers.current.delete(e.pointerId)}
        onClickCapture={e => { if (moved.current && e.detail) e.stopPropagation(); }}>
        <svg width="100%" height="100%" aria-hidden="true">
          <g transform={`translate(${left},${top}) scale(${unit})`} fillRule="evenodd">
            {width > 0 && <BaseMap atlas={atlas} />}
            {visits.map(({ city }) => (
              <path key={city.code} d={city.outline} className="lit-area" data-city={city.name}
                data-active={hover === city.code || selected === city} onClick={() => onChoose(city)}
                onPointerEnter={() => setHover(city.code)} onPointerLeave={() => setHover(null)} />
            ))}
          </g>
          {contextLabels.map(([name, lng, lat]) => {
            const { x, y } = screen([lng, lat]);
            const radius = name.length * 8;
            if (x < radius || x > width - radius || y < 15 || y > height - 10 ||
                occupied.some(box => Math.abs(box.x - x) < radius + box.half && Math.abs(box.y - y) < 23)) return null;
            return <text key={name} x={x} y={y} textAnchor="middle">{name}</text>;
          })}
        </svg>
        {labels}
        {dots}
      </div>
      <div className="map-buttons">
        <button aria-label="放大" onClick={() => move(1.5)}>+</button>
        <button aria-label="缩小" onClick={() => move(1 / 1.5)}>−</button>
        <button aria-label="回到全国" title="回到全国" onClick={() => { setCamera(national); onChoose(null); }}>
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7">
            <path d="M3 9V4h5m8 0h5v5m0 6v5h-5M8 20H3v-5" /><circle cx="12" cy="12" r="3" />
          </svg>
        </button>
      </div>
      <div className="city-legend"><span>已点亮</span><span>未点亮</span>{selected && <span>打卡位置</span>}</div>
      <small className="credits">DataV · Natural Earth</small>
    </section>
  );
}
