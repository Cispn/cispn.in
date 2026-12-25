import { useLayoutEffect, useRef, useState } from 'react';
import { Plus, GripVertical } from './Icons';
import { layout, totalEnd, trackCount, trimEdge, type Segment } from './sequence';
import { audioLength, audioTrackCount, trimAudioEdge, type AudioSegment } from './audio';
import { round } from './motion';

const RULER_H = 30;
const SINGLE_ROW_H = 82;
const ROW_H = 54;
const AUDIO_H = 48;
const ROW_GAP = 6;
const PAD_TOP = 10;
const PAD_BOTTOM = 12;

type Props = {
  preview: (v: { s: Segment; left: boolean } | null) => void;
  parts: Segment[];
  audioParts: AudioSegment[];
  time: number;
  selected: number[];
  selectedAudio: number | null;
  zoom: number;
  blade: boolean;
  markers: number[];
  seek: (t: number) => void;
  choose: (index: number, t: number, extend: boolean) => void;
  chooseAudio: (index: number, t: number) => void;
  split: (t: number) => void;
  splitAudio: (i: number, t: number) => void;
  place: (i: number, track: number, at: number) => void;
  placeAudio: (i: number, at: number, track?: number) => void;
  trim: (i: number, part: Segment) => void;
  trimAudio: (i: number, part: AudioSegment) => void;
  removeMarker: (t: number) => void;
  add: (targetTrack?: number) => void;
};
type Drag = {
  x: number;
  y: number;
  i: number;
  kind: 'clip' | 'audio';
  mode: 'start' | 'end' | 'move' | 'seek';
  px: number;
  scroll: number;
  startAt: number;
  startTrack: number;
  startRowH: number;
};

function waveformSlice(s: AudioSegment) {
  const { peaks, duration } = s.source;
  const startIdx = Math.floor((s.low / (duration || 1)) * peaks.length);
  const endIdx = Math.max(startIdx + 1, Math.ceil((s.high / (duration || 1)) * peaks.length));
  return peaks.slice(startIdx, endIdx);
}

export default function Timeline({
  preview,
  parts,
  audioParts,
  time,
  selected,
  selectedAudio,
  zoom,
  blade,
  markers,
  seek,
  choose,
  chooseAudio,
  split,
  splitAudio,
  place,
  placeAudio,
  trim,
  trimAudio,
  removeMarker,
  add,
}: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(600);
  const drag = useRef<Drag | null>(null);
  const [draft, setDraft] = useState<{ i: number; part: Segment } | null>(null);
  const [audioDraft, setAudioDraft] = useState<{ i: number; part: AudioSegment } | null>(null);
  const [hoverTrack, setHoverTrack] = useState<number | null>(null);
  const [hoverAudioTrack, setHoverAudioTrack] = useState<number | null>(null);

  const previewParts = draft ? parts.map((p, i) => (i === draft.i ? draft.part : p)) : parts;
  const previewAudio = audioDraft
    ? audioParts.map((a, i) => (i === audioDraft.i ? audioDraft.part : a))
    : audioParts;
  const rows = layout(previewParts);
  const keyEnd = totalEnd(previewParts);
  const audioEnd = previewAudio.reduce((m, a) => Math.max(m, round(a.at + audioLength(a))), 0);
  const duration = Math.max(keyEnd, audioEnd);
  const hasAudio = previewAudio.length > 0;
  const usedTracks = trackCount(previewParts);
  const usedAudioTracks = audioTrackCount(previewAudio);
  const isMulti = usedTracks > 1 || (hoverTrack !== null && hoverTrack >= 1);
  const visibleTracks = Math.max(
    1,
    usedTracks + (hoverTrack !== null && hoverTrack >= usedTracks ? 1 : 0),
  );
  const visibleAudioTracks = hasAudio
    ? Math.max(usedAudioTracks, hoverAudioTrack !== null ? hoverAudioTrack + 1 : 0)
    : 0;
  const rowH = isMulti ? ROW_H : hasAudio ? ROW_H : SINGLE_ROW_H;
  const gutter = isMulti || hasAudio ? 34 : 10;
  const audioTop = RULER_H + PAD_TOP + visibleTracks * (rowH + ROW_GAP);
  const audioRowTop = (t: number) => audioTop + t * (AUDIO_H + ROW_GAP);
  const laneHeight =
    RULER_H +
    PAD_TOP +
    visibleTracks * rowH +
    (visibleTracks - 1) * ROW_GAP +
    (hasAudio
      ? ROW_GAP + visibleAudioTracks * AUDIO_H + (visibleAudioTracks - 1) * ROW_GAP
      : 0) +
    PAD_BOTTOM;

  const px = drag.current?.px ?? (Math.max(1, width - gutter - 56) * zoom) / (duration || 5);
  const interval = 10 ** Math.ceil(Math.log10(65 / px));
  const step = interval * px > 340 ? interval / 5 : interval * px > 160 ? interval / 2 : interval;
  const x = (t: number) => gutter + 6 + t * px;
  const rowTop = (track: number) => RULER_H + PAD_TOP + track * (rowH + ROW_GAP);

  useLayoutEffect(() => {
    const el = ref.current!;
    const observer = new ResizeObserver(() => setWidth(el.clientWidth));
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  useLayoutEffect(() => {
    const el = ref.current!;
    if (!drag.current && (x(time) < el.scrollLeft + gutter || x(time) > el.scrollLeft + width))
      el.scrollLeft = x(time) - width / 2;
  }, [time, zoom, width, duration, gutter]);

  const at = (e: React.PointerEvent, max?: number) => {
    const raw = (e.clientX - e.currentTarget.getBoundingClientRect().left - gutter - 6) / px;
    return Math.max(0, max !== undefined ? Math.min(max, raw) : raw);
  };

  function cancel() {
    preview(null);
    drag.current = null;
    setDraft(null);
    setAudioDraft(null);
    setHoverTrack(null);
    setHoverAudioTrack(null);
  }

  return (
    <div className="rail" ref={ref}>
      <div
        className={'lane' + (blade ? ' blade' : '')}
        style={{
          width: Math.max(width, x(duration || 5) + 52),
          height: laneHeight,
        }}
        onPointerDown={(e) => {
          if (e.button !== 0 || (!parts.length && !audioParts.length)) return;
          const el = e.target as HTMLElement;
          if (el.closest('button')) return;
          const audioEl = el.closest<HTMLElement>('[data-audio]');
          const block = el.closest<HTMLElement>('[data-segment]');
          const t = round(at(e, duration));
          if (audioEl) {
            const i = Number(audioEl.dataset.audio);
            if (blade) {
              splitAudio(i, t);
              return;
            }
            const mode =
              el.dataset.edge === 'start'
                ? 'start'
                : el.dataset.edge === 'end'
                  ? 'end'
                  : 'move';
            e.currentTarget.setPointerCapture(e.pointerId);
            drag.current = {
              x: e.clientX,
              y: e.clientY,
              i,
              kind: 'audio',
              mode,
              px,
              scroll: ref.current!.scrollLeft,
              startAt: audioParts[i].at,
              startTrack: Math.max(0, audioParts[i].track ?? 0),
              startRowH: AUDIO_H,
            };
            chooseAudio(i, t);
            return;
          }
          const i = Number(block?.dataset.segment);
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
          const row = block ? rows[i] : null;
          drag.current = {
            x: e.clientX,
            y: e.clientY,
            i,
            kind: 'clip',
            mode,
            px,
            scroll: ref.current!.scrollLeft,
            startAt: row?.start ?? 0,
            startTrack: row?.track ?? 0,
            startRowH: rowH,
          };
          if (!block) seek(t);
          else choose(i, t, e.shiftKey || e.ctrlKey || e.metaKey);
        }}
        onPointerMove={(e) => {
          const d = drag.current;
          if (!d) return;
          if (d.mode === 'seek') {
            seek(at(e, duration));
            return;
          }
          const scroller = ref.current!,
            box = scroller.getBoundingClientRect();
          if (e.clientX > box.right - 15) scroller.scrollLeft += 10;
          if (e.clientX < box.left + 15) scroller.scrollLeft -= 10;
          const deltaX = e.clientX - d.x + scroller.scrollLeft - d.scroll;
          if (d.kind === 'audio') {
            if (d.mode === 'move') {
              const laneRect = e.currentTarget.getBoundingClientRect();
              const relAudioY = e.clientY - laneRect.top - audioTop;
              const rawAudioTrack = Math.max(
                0,
                Math.min(usedAudioTracks, Math.floor(relAudioY / (AUDIO_H + ROW_GAP))),
              );
              const nextAt = round(Math.max(0, d.startAt + deltaX / d.px));
              if (Math.abs(deltaX) > 3 || rawAudioTrack !== d.startTrack) {
                setHoverAudioTrack(rawAudioTrack);
                setAudioDraft({
                  i: d.i,
                  part: { ...audioParts[d.i], at: nextAt, track: rawAudioTrack },
                });
              }
            } else {
              const left = d.mode === 'start';
              const s = trimAudioEdge(audioParts[d.i], left, deltaX / d.px);
              setAudioDraft({ i: d.i, part: s });
            }
            return;
          }
          if (d.mode === 'move') {
            const laneRect = e.currentTarget.getBoundingClientRect();
            const relY = e.clientY - laneRect.top - RULER_H - PAD_TOP;
            const rawTrack = Math.max(
              0,
              Math.min(usedTracks, Math.floor(relY / (d.startRowH + ROW_GAP))),
            );
            const nextAt = round(Math.max(0, d.startAt + deltaX / d.px));
            if (Math.abs(deltaX) > 3 || rawTrack !== d.startTrack) {
              setHoverTrack(rawTrack);
              setDraft({ i: d.i, part: { ...parts[d.i], track: rawTrack, at: nextAt } });
            }
          } else {
            const left = d.mode === 'start',
              base =
                parts[d.i].at !== undefined
                  ? parts[d.i]
                  : { ...parts[d.i], at: d.startAt, track: d.startTrack },
              s = trimEdge(base, left, deltaX / d.px);
            setDraft({ i: d.i, part: s });
            preview({ s, left });
          }
        }}
        onPointerCancel={cancel}
        onPointerUp={() => {
          const d = drag.current;
          if (d && d.kind === 'audio' && audioDraft) {
            if (d.mode === 'move')
              placeAudio(d.i, audioDraft.part.at, audioDraft.part.track ?? d.startTrack);
            else trimAudio(d.i, audioDraft.part);
          } else if (d && d.kind === 'clip' && draft) {
            if (d.mode === 'move') {
              place(d.i, draft.part.track ?? d.startTrack, draft.part.at ?? d.startAt);
            } else {
              trim(d.i, draft.part);
            }
          }
          cancel();
        }}
      >
        <div
          className="ruler"
          style={{
            height: RULER_H,
            backgroundPosition: `${gutter + 6}px bottom`,
            backgroundSize: (step * px) / 5 + 'px 5px',
          }}
        >
          {Array.from(
            { length: Math.min(2500, Math.floor((duration || 5) / step) + 1) },
            (_, i) => (
              <span key={i} style={{ left: x(i * step) }}>
                {round(i * step)}s
              </span>
            ),
          )}
        </div>

        {(isMulti || hasAudio) &&
          Array.from({ length: visibleTracks }, (_, t) => (
            <div
              key={t}
              className={'track-row' + (hoverTrack === t ? ' target' : '')}
              style={{ top: rowTop(t), height: rowH }}
            >
              <span className="track-badge" aria-hidden="true">
                {t + 1}
              </span>
            </div>
          ))}

        {rows.map(({ part, i, start, end, track }) => (
          <div
            data-segment={i}
            key={i}
            className={'piece' + (selected.includes(i) ? ' picked' : '')}
            style={{
              left: x(start),
              top: rowTop(track),
              height: rowH,
              width: Math.max(18, (end - start) * px - 2),
            }}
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

        {hasAudio &&
          Array.from({ length: visibleAudioTracks }, (_, t) => (
            <div
              key={`a-row-${t}`}
              className={'track-row audio-row' + (hoverAudioTrack === t ? ' target' : '')}
              style={{ top: audioRowTop(t), height: AUDIO_H }}
            >
              <span className="track-badge" aria-hidden="true">
                {visibleAudioTracks > 1 ? `♪${t + 1}` : '♪'}
              </span>
            </div>
          ))}

        {previewAudio.map((a, i) => {
          const len = audioLength(a);
          const wave = waveformSlice(a);
          const trackIdx = Math.max(0, a.track ?? 0);
          return (
            <div
              data-audio={i}
              key={i}
              className={'piece audio-piece' + (selectedAudio === i ? ' picked' : '')}
              style={{
                left: x(a.at),
                top: audioRowTop(trackIdx),
                height: AUDIO_H,
                width: Math.max(18, len * px - 2),
              }}
              title={`${a.name} · ${len.toFixed(2)}s · ${a.speed}× · ${Math.round(a.volume * 100)}%`}
            >
              <i data-edge="start" />
              <div className="audio-wave" aria-hidden="true">
                {wave.map((p, wi) => (
                  <span key={wi} style={{ height: `${Math.round(p * 100)}%` }} />
                ))}
              </div>
              <div className="audio-label">
                <b>{a.name}</b>
                <small>
                  {len.toFixed(2)}s · {a.speed}×
                </small>
              </div>
              <i data-edge="end" />
            </div>
          );
        })}

        {parts.length || audioParts.length ? (
          <button
            type="button"
            className="append"
            title="Add file"
            style={{
              left: x(duration) + 8,
              top: rowTop(0) + rowH / 2,
              transform: 'translateY(-50%)',
            }}
            onClick={() => add(usedTracks)}
          >
            <Plus />
          </button>
        ) : (
          <button className="drop" title="Import" aria-label="Import" onClick={() => add(0)}>
            <Plus />
          </button>
        )}
        {markers.map((m) => (
          <div key={m} className="marker" style={{ left: x(m) }}>
            <i className="marker-line" aria-hidden="true" />
            <button
              type="button"
              className="marker-pin"
              title={`${m.toFixed(2)}s · Double-click or right-click to remove`}
              aria-label={`Marker at ${m.toFixed(2)}s`}
              onClick={() => seek(m)}
              onDoubleClick={() => removeMarker(m)}
              onContextMenu={(e) => {
                e.preventDefault();
                removeMarker(m);
              }}
            />
          </div>
        ))}
        <div className="needle" style={{ left: x(time) }} />
      </div>
    </div>
  );
}
