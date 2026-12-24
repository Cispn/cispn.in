import { useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent } from 'react';

type Props = {
  value: number;
  min: number;
  max: number;
  step?: number;
  label: string;
  dots?: number[];
  className?: string;
  onChange: (value: number) => void;
  onCommit?: (value: number) => void;
};

function clamp(n: number, min: number, max: number) {
  return Math.min(max, Math.max(min, n));
}

export default function GlassSlider({
  value,
  min,
  max,
  step = 0.01,
  label,
  dots = [0.25, 0.5, 0.75],
  className,
  onChange,
  onCommit,
}: Props) {
  const trackRef = useRef<HTMLDivElement>(null);
  const draggingRef = useRef(false);
  const [dragging, setDragging] = useState(false);
  const lastRef = useRef(value);

  const ratio = max > min ? clamp((value - min) / (max - min), 0, 1) : 0;

  function valueFromClientX(clientX: number) {
    const el = trackRef.current;
    if (!el) return value;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0) return value;
    // Match the handle travel inset (keep handle fully inside capsule ends).
    const pad = Math.min(12, Math.round(rect.height * 0.4));
    const usable = Math.max(1, rect.width - pad * 2);
    const r = clamp((clientX - rect.left - pad) / usable, 0, 1);
    const raw = min + r * (max - min);
    const snapped = step > 0 ? Math.round((raw - min) / step) * step + min : raw;
    return clamp(snapped, min, max);
  }

  function handlePointerDown(e: PointerEvent<HTMLDivElement>) {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    draggingRef.current = true;
    setDragging(true);
    const next = valueFromClientX(e.clientX);
    lastRef.current = next;
    onChange(next);
  }

  function handlePointerMove(e: PointerEvent<HTMLDivElement>) {
    if (!draggingRef.current) return;
    const next = valueFromClientX(e.clientX);
    if (next !== lastRef.current) {
      lastRef.current = next;
      onChange(next);
    }
  }

  function finishDrag(e: PointerEvent<HTMLDivElement>) {
    if (!draggingRef.current) return;
    draggingRef.current = false;
    setDragging(false);
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      /* ignore if already released */
    }
    onCommit?.(lastRef.current);
  }

  function handleKeyDown(e: KeyboardEvent<HTMLDivElement>) {
    let next: number | null = null;
    const delta = e.shiftKey ? step * 5 : step;
    if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') next = clamp(value - delta, min, max);
    else if (e.key === 'ArrowRight' || e.key === 'ArrowUp') next = clamp(value + delta, min, max);
    else if (e.key === 'Home') next = min;
    else if (e.key === 'End') next = max;
    if (next === null) return;
    e.preventDefault();
    lastRef.current = next;
    onChange(next);
    onCommit?.(next);
  }

  return (
    <div
      ref={trackRef}
      role="slider"
      tabIndex={0}
      aria-label={label}
      aria-valuemin={min}
      aria-valuemax={max}
      aria-valuenow={Number(value.toFixed(3))}
      className={`glass-slider${dragging ? ' dragging' : ''}${className ? ` ${className}` : ''}`}
      style={{ '--r': ratio } as CSSProperties}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={finishDrag}
      onPointerCancel={finishDrag}
      onKeyDown={handleKeyDown}
    >
      <div className="glass-track" aria-hidden="true">
        {dots.map((d) => (
          <span
            key={d}
            className="glass-dot"
            style={{ left: `calc(var(--inset) + (100% - var(--inset) * 2) * ${d})` }}
          />
        ))}
        <div className="glass-fill" />
      </div>
      <div className="glass-knob" aria-hidden="true" />
    </div>
  );
}
