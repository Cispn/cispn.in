import { useMemo, useLayoutEffect, useRef, useState } from 'react';
import type { Key } from './motion';
type Props = {
  keys: Key[];
  time: number;
  joint: string;
  zoom: number;
  anchor: number | null;
  seek: (t: number, extend?: boolean) => void;
  split?: (t: number) => void;
  move: (t: number) => void;
};
export default function Timeline({ keys, time, joint, zoom, anchor, seek, move, split }: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(600);
  const [drag, setDrag] = useState<number | null>(null);
  const duration = keys.at(-1)!.t;
  const scale = (Math.max(1, width - 36) * zoom) / Math.max(duration, 1);
  const x = (t: number) => 18 + t * scale;
  const interval = 10 ** Math.ceil(Math.log10(55 / scale));
  const step =
    interval * scale > 300 ? interval / 5 : interval * scale > 150 ? interval / 2 : interval;
  useLayoutEffect(() => {
    const el = ref.current!;
    const observer = new ResizeObserver(() => setWidth(el.clientWidth));
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  useLayoutEffect(() => {
    const el = ref.current!;
    if (x(time) < el.scrollLeft || x(time) > el.scrollLeft + width)
      el.scrollLeft = x(time) - width / 2;
  }, [time, zoom, width, duration]);
  function at(e: React.PointerEvent<SVGSVGElement>) {
    return Math.max(
      0,
      Math.min(
        Math.max(1, duration),
        (e.clientX - e.currentTarget.getBoundingClientRect().left - 18) / scale,
      ),
    );
  }
  const left = Math.min(anchor ?? time, time),
    right = Math.max(anchor ?? time, time);
  function diamond(k: Key) {
    const pos = x(k.t);
    return (
      'M' + pos + ' 47l6 6 -6 6 -6 -6z' + (k.p[joint] ? 'M' + pos + ' 89l4 4 -4 4 -4 -4z' : '')
    );
  }
  const track = useMemo(() => keys.map(diamond).join(' '), [keys, joint, scale]);
  return (
    <div className="ktracks">
      <div>
        <span>Seconds</span>
        <b>All keys</b>
        <span>{joint}</span>
      </div>
      <div ref={ref}>
        <svg
          width={Math.max(width, width * zoom)}
          height="114"
          style={{ cursor: split ? 'crosshair' : 'default' }}
          onPointerDown={(e) => {
            if (e.button !== 0) return;
            if (split) {
              split(at(e));
              return;
            }
            e.currentTarget.setPointerCapture(e.pointerId);
            const t = at(e);
            const near = keys.reduce((a, b) => (Math.abs(b.t - t) < Math.abs(a.t - t) ? b : a));
            if (e.nativeEvent.offsetY > 30 && Math.abs(t - near.t) * scale < 9) {
              seek(near.t, e.shiftKey);
              setDrag(near.t);
            } else seek(t, e.shiftKey);
          }}
          onPointerMove={(e) => {
            if (!e.currentTarget.hasPointerCapture(e.pointerId)) return;
            if (drag !== null) setDrag(at(e));
            else seek(at(e), e.shiftKey);
          }}
          onPointerCancel={() => setDrag(null)}
          onPointerUp={() => {
            if (drag !== null && drag !== time) move(drag);
            setDrag(null);
          }}
        >
          <rect y="38" x="18" width={duration * scale} height="30" rx="4" fill="#383355" />
          {Array.from({ length: Math.ceil(Math.max(duration, 1) / step) }, (_, i) => (
            <g key={i} transform={'translate(' + x(i * step) + ' 0)'}>
              <path d="M0 23V114" stroke="#ffffff16" />
              <text y="17" fill="#9799ac" fontSize="11">
                {+(i * step).toFixed(4)}
              </text>
            </g>
          ))}
          <rect x={x(left)} width={scale * (right - left)} height="114" fill="#b7aaff30" />
          <path fill="#b2a4ff" d={track} />
          <path
            fill="white"
            d={keys
              .filter((k) => k.t >= left && k.t <= right)
              .map(diamond)
              .join(' ')}
          />
          <path
            transform={'translate(' + x(drag ?? time) + ' 0)'}
            fill="#ffb16f"
            d="M-6 22h12v9l-5 5v78h-2V36l-5 -5z"
          />
        </svg>
      </div>
    </div>
  );
}
