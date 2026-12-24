import { useLayoutEffect, useRef, useState } from 'react';
import { Plus, GripVertical } from 'lucide-react';
import { layout, trimEdge, type Segment } from './sequence';
import { round } from './motion';

type Props = {
  preview: (v: { s: Segment; left: boolean } | null) => void;
  parts: Segment[];
  time: number;
  selected: number[];
  zoom: number;
  blade: boolean;
  seek: (t: number) => void;
  choose: (index: number, t: number, extend: boolean) => void;
  split: (t: number) => void;
  move: (i: number, to: number) => void;
  trim: (i: number, part: Segment) => void;
  add: () => void;
};
type Drag = {
  x: number;
  i: number;
  mode: 'start' | 'end' | 'move' | 'seek';
  px: number;
  scroll: number;
};
export default function Timeline({
  preview,
  parts,
  time,
  selected,
  zoom,
  blade,
  seek,
  choose,
  split,
  move,
  trim,
  add,
}: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(600);
  const drag = useRef<Drag | null>(null);
  const [target, setTarget] = useState<number | null>(null);
  const [draft, setDraft] = useState<{ i: number; part: Segment } | null>(null);
  const rows = layout(draft ? parts.map((p, i) => (i === draft.i ? draft.part : p)) : parts);
  const duration = rows.at(-1)?.end ?? 0;
  const px = drag.current?.px ?? (Math.max(1, width - 70) * zoom) / (duration || 5);
  const interval = 10 ** Math.ceil(Math.log10(65 / px));
  const step = interval * px > 340 ? interval / 5 : interval * px > 160 ? interval / 2 : interval;
  const x = (t: number) => 16 + t * px;
  useLayoutEffect(() => {
    const el = ref.current!;
    const observer = new ResizeObserver(() => setWidth(el.clientWidth));
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  useLayoutEffect(() => {
    const el = ref.current!;
    if (!drag.current && (x(time) < el.scrollLeft || x(time) > el.scrollLeft + width))
      el.scrollLeft = x(time) - width / 2;
  }, [time, zoom, width, duration]);
  const at = (e: React.PointerEvent) =>
    Math.max(
      0,
      Math.min(duration, (e.clientX - e.currentTarget.getBoundingClientRect().left - 16) / px),
    );
  function cancel() {
    preview(null);
    drag.current = null;
    setTarget(null);
    setDraft(null);
  }
  return (
    <div className="rail" ref={ref}>
      <div
        className={'lane' + (blade ? ' blade' : '')}
        style={{ width: Math.max(width, x(duration || 5) + 50) }}
        onPointerDown={(e) => {
          if (e.button !== 0 || !parts.length) return;
          const el = e.target as HTMLElement;
          if (el.closest('button')) return;
          const block = el.closest<HTMLElement>('[data-segment]');
          const i = Number(block?.dataset.segment),
            t = round(at(e));
          if (blade && block) {
            split(t);
            return;
          }
          const mode = !block
            ? 'seek'
            : el.dataset.edge === 'start'
              ? 'start'
              : el.dataset.edge === 'end'
                ? 'end'
                : 'move';
          e.currentTarget.setPointerCapture(e.pointerId);
          drag.current = { x: e.clientX, i, mode, px, scroll: ref.current!.scrollLeft };
          if (!block) seek(t);
          else choose(i, t, e.shiftKey || e.ctrlKey || e.metaKey);
        }}
        onPointerMove={(e) => {
          const d = drag.current;
          if (!d) return;
          if (d.mode === 'seek') {
            seek(at(e));
            return;
          }
          const scroller = ref.current!,
            box = scroller.getBoundingClientRect();
          if (e.clientX > box.right - 15) scroller.scrollLeft += 10;
          if (e.clientX < box.left + 15) scroller.scrollLeft -= 10;
          const delta = e.clientX - d.x + scroller.scrollLeft - d.scroll;
          if (d.mode === 'move') {
            if (Math.abs(delta) > 4)
              setTarget(rows.find((r) => at(e) < (r.start + r.end) / 2)?.i ?? parts.length);
          } else {
            const left = d.mode === 'start',
              s = trimEdge(parts[d.i], left, delta / d.px);
            setDraft({ i: d.i, part: s });
            preview({ s, left });
          }
        }}
        onPointerCancel={cancel}
        onPointerUp={() => {
          const d = drag.current;
          if (d && draft) trim(d.i, draft.part);
          if (d && target !== null) move(d.i, target > d.i ? target - 1 : target);
          cancel();
        }}
      >
        <div className="ruler" style={{ backgroundSize: (step * px) / 5 + 'px 5px' }}>
          {Array.from(
            { length: Math.min(2500, Math.floor((duration || 5) / step) + 1) },
            (_, i) => (
              <span key={i} style={{ left: x(i * step) }}>
                {round(i * step)}s
              </span>
            ),
          )}
        </div>
        {rows.map(({ part, i, start, end }) => (
          <div
            data-segment={i}
            key={i}
            className={'piece' + (selected.includes(i) ? ' picked' : '')}
            style={{ left: x(start), width: Math.max(1, (end - start) * px - 2) }}
            title={part.name + ' · ' + round(end - start) + 's · ' + part.speed + '×'}
          >
            <i data-edge="start" />
            <GripVertical />
            <div>
              <b>{part.name}</b>
              <small>
                {(end - start).toFixed(2)}s · {part.reverse ? '↶ ' : ''}
                {part.speed}×
              </small>
            </div>
            <i data-edge="end" />
          </div>
        ))}
        {target !== null && (
          <div className="dropLine" style={{ left: x(rows[target]?.start ?? duration) }} />
        )}
        {parts.length ? (
          <button
            className="append"
            title="Add clip"
            style={{ left: x(duration) + 7 }}
            onClick={add}
          >
            <Plus />
          </button>
        ) : (
          <button className="drop" onClick={add}>
            <Plus /> Drop animation files here or click to import
          </button>
        )}
        <div className="needle" style={{ left: x(time) }} />
      </div>
    </div>
  );
}
