import { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Undo2,
  Redo2,
  Download,
  Copy,
  Scissors,
  Trash2,
  Play,
  Pause,
  Repeat,
  SkipBack,
  SkipForward,
  Plus,
  Keyboard,
  PanelRightClose,
  PanelLeftClose,
  SplitSquareHorizontal,
  RotateCcw,
  MousePointer2,
  Layers,
  Film,
  ChevronLeft,
  ChevronRight,
} from './Icons';
import { lua, parse, round, sample, type Clip } from './motion';
import {
  divide,
  layout,
  lengthOf,
  limit,
  renderSequence,
  rigOf,
  sampleLayers,
  segment,
  sourceTime,
  totalEnd,
  trackCount,
  type Segment,
} from './sequence';
import Viewport from './Viewport';
import Timeline from './Timeline';
import KeybindDialog from './KeybindDialog';
import GlassSlider from './GlassSlider';
import {
  eventToCombo,
  findAction,
  formatCombo,
  loadKeybinds,
  saveKeybinds,
  type ActionId,
  type KeybindMap,
} from './keybinds';
import './studio.css';

type State = { parts: Segment[]; selected: number[]; time: number };
const stamp = (t: number) =>
  Math.floor(Math.round(t * 100) / 6000) +
  ':' +
  ((Math.round(t * 100) % 6000) / 100).toFixed(2).padStart(5, '0');
function Field({
  value,
  change,
  suffix,
  compact,
}: {
  value: number;
  change: (v: number) => void;
  suffix?: string;
  compact?: boolean;
}) {
  const [draft, set] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const cancelledRef = useRef(false);
  const commit = () => {
    if (!cancelledRef.current && draft !== null) {
      const cleaned = draft.trim().replace(/[x×]$/i, '');
      if (cleaned !== '' && Number.isFinite(+cleaned)) change(+cleaned);
    }
    cancelledRef.current = false;
    set(null);
  };
  return (
    <label
      className={compact ? 'field-chip' : undefined}
      onMouseDown={(e) => {
        if (e.target !== inputRef.current) {
          e.preventDefault();
          inputRef.current?.focus();
          inputRef.current?.select();
        }
      }}
    >
      <input
        ref={inputRef}
        type="text"
        inputMode="decimal"
        size={Math.max(1, String(draft ?? value).length)}
        aria-label="Speed"
        value={draft ?? value}
        onFocus={(e) => {
          cancelledRef.current = false;
          set(String(value));
          const el = e.currentTarget;
          requestAnimationFrame(() => el.select());
        }}
        onChange={(e) => set(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault();
            e.currentTarget.blur();
          } else if (e.key === 'Escape') {
            e.preventDefault();
            cancelledRef.current = true;
            set(null);
            e.currentTarget.blur();
          }
        }}
        onBlur={commit}
      />
      {suffix && <em>{suffix}</em>}
    </label>
  );
}
export default function Studio() {
  const [parts, setParts] = useState<Segment[]>([]),
    [selected, select] = useState<number[]>([]),
    [time, clock] = useState(0);
  const [busy, loading] = useState(false);
  const [draggingOver, setDraggingOver] = useState(false);
  const [library, store] = useState<Clip[]>([]);
  const [panel, tab] = useState<'clip' | 'current' | 'library'>('library');
  const [playing, play] = useState(false),
    [playEpoch, bumpPlay] = useState(0),
    [direction, dir] = useState(1),
    [loop, repeat] = useState(true);
  const [blade, setBlade] = useState(false),
    [zoom, scale] = useState(1),
    [follow, track] = useState(true);
  const [message, tell] = useState('');
  const [rig, setRig] = useState('Auto');
  const [speedDraft, setSpeedDraft] = useState<number | null>(null);
  const [bindings, setBindings] = useState<KeybindMap>(() => loadKeybinds());
  function updateBindings(next: KeybindMap) {
    setBindings(next);
    return saveKeybinds(next);
  }
  const hint = (id: ActionId, label: string) =>
    bindings[id][0] ? `${label} · ${formatCombo(bindings[id][0])}` : label;
  const file = useRef<HTMLInputElement>(null),
    modal = useRef<HTMLDialogElement>(null),
    help = useRef<HTMLDialogElement>(null),
    text = useRef<HTMLTextAreaElement>(null);
  const past = useRef<State[]>([]),
    future = useRef<State[]>([]),
    buffer = useRef<Segment[]>([]),
    pendingTrack = useRef<number | null>(null),
    dragDepth = useRef(0);
  const rows = layout(parts),
    end = totalEnd(parts);
  const index = selected[0],
    current = parts[index];
  const [edgePose, setEdgePose] = useState<{ s: Segment; left: boolean } | null>(null);
  const covering = rows.filter((r) => time >= r.start && time < r.end);
  const active =
    covering.find((r) => r.i === index) ??
    covering.sort((a, b) => a.track - b.track)[0] ??
    rows.find((r) => r.i === index) ??
    rows.at(-1);
  const pose = edgePose
    ? sample(
        edgePose.s.source.keys,
        sourceTime(edgePose.s, edgePose.left ? 0 : lengthOf(edgePose.s)),
      )
    : sampleLayers(parts, time);
  const auto = active ? rigOf(active.part.source) : 'R6';
  const state = { parts, selected, time };
  function seek(t: number) {
    play(false);
    clock(round(Math.min(end, Math.max(0, t))));
  }
  function scrub(t: number) {
    seek(t);
    const row = rows.find((r) => t < r.end) ?? rows.at(-1);
    if (row) select([row.i]);
  }
  function choose(i: number, t = rows[i].start, extend = false) {
    seek(t);
    tab('clip');
    select(
      extend && selected.length
        ? rows.filter((r) => r.i >= Math.min(i, index) && r.i <= Math.max(i, index)).map((r) => r.i)
        : [i],
    );
  }
  function restore(s: State, nextTab?: 'clip' | 'current' | 'library') {
    play(false);
    setParts(s.parts);
    select(s.selected);
    clock(s.time);
    tab(nextTab ?? (s.parts.length ? 'clip' : 'library'));
  }
  function commit(
    list: Segment[],
    i: number,
    t?: number,
    selection = [i],
    nextTab?: 'clip' | 'current' | 'library',
  ) {
    const next = layout(list);
    past.current = [...past.current.slice(-59), state];
    future.current = [];
    restore(
      {
        parts: list,
        selected: list.length ? selection : [],
        time: round(Math.max(0, Math.min(t ?? next[i]?.start ?? 0, totalEnd(list)))),
      },
      nextTab,
    );
  }
  function undo(back = true) {
    const [a, b] = back ? [past.current, future.current] : [future.current, past.current];
    const prev = a.pop();
    if (prev) {
      b.push(state);
      restore(prev);
    }
  }
  function insert(
    items: Segment[],
    pos = parts.length,
    replace = false,
    group = false,
    nextTab?: 'clip' | 'current' | 'library',
  ) {
    if (!items.length) return;
    const list = replace ? [] : [...parts];
    const i = Math.min(list.length, pos);
    list.splice(i, 0, ...items);
    commit(list, i, undefined, group ? items.map((_, n) => i + n) : [i], nextTab);
  }
  function add(clips: Clip[], opts?: { autoPlay?: boolean; stayInLibrary?: boolean }) {
    if (!clips.length) return;
    scale(1);
    setBlade(false);
    store((old) => [...old, ...clips]);
    const baseTrack = parts.length ? (pendingTrack.current ?? trackCount(parts)) : 0;
    pendingTrack.current = null;
    const items = clips.map((c, n) => segment(c, baseTrack + n, 0));
    insert(
      items,
      parts.length,
      false,
      items.length > 1,
      opts?.stayInLibrary ? 'library' : undefined,
    );
    if (opts?.autoPlay) {
      dir(1);
      bumpPlay((n) => n + 1);
      play(true);
    }
  }
  async function importFiles(files: File[], mode: 'track' | 'library' | 'drop' = 'track') {
    if (busy || !files.length) return;
    play(false);
    loading(true);
    const clips: Clip[] = [],
      errors: string[] = [];
    for (const f of files) {
      if (/\.rar$/i.test(f.name)) {
        errors.push('Extract the RAR first, then choose Lua or DAT files.');
        continue;
      }
      try {
        clips.push(parse(await f.text(), f.name.replace(/\.[^.]+$/, '')));
      } catch (e) {
        errors.push(f.name + ' · ' + (e as Error).message);
      }
    }
    if (clips.length) {
      const c = clips[0];
      const addedText =
        clips.length === 1
          ? `Added "${c.name}" · ${rigOf(c)} · ${c.keys.length} ${c.keys.length === 1 ? 'keyframe' : 'keyframes'}`
          : `Added ${clips.length} clips to Media`;
      if (mode === 'drop') {
        pendingTrack.current = null;
        add(clips, { autoPlay: true, stayInLibrary: true });
        tell(addedText);
      } else if (mode === 'library' && pendingTrack.current === null) {
        store((old) => [...old, ...clips]);
        tab('library');
        tell(addedText);
      } else {
        add(clips);
      }
    }
    loading(false);
    if (errors.length) tell(errors[0]);
  }
  function split(t = time) {
    const r =
      rows.find((r) => r.i === index && r.start < t && r.end > t) ??
      rows.find((r) => r.start < t && r.end > t);
    if (!r) return;
    const pinned = r.part.at !== undefined ? r.part : { ...r.part, track: r.track, at: r.start };
    const pair = divide(pinned, t - r.start);
    if (!pair) return;
    const list = [...parts];
    list.splice(r.i, 1, ...pair);
    commit(list, r.i + 1, t);
  }
  function replace(i: number, s: Segment) {
    const ratio = Math.max(0, Math.min(1, (time - rows[i].start) / lengthOf(parts[i])));
    commit(
      parts.map((p, n) => (n === i ? s : p)),
      i,
      rows[i].start + ratio * lengthOf(s),
    );
  }
  function trim(left: boolean) {
    if (!active || !canSplit) return;
    const pair = divide(active.part, time - active.start);
    if (!pair) return;
    commit(
      parts.map((p, i) => (i === active.i ? pair[left ? 1 : 0] : p)),
      active.i,
      left ? active.start : time,
    );
  }
  function remove() {
    if (!selected.length) return;
    const list = parts.filter((_, i) => !selected.includes(i));
    commit(list, Math.max(0, Math.min(index, list.length - 1)));
  }
  function place(i: number, targetTrack: number, targetAt: number) {
    if (!parts[i]) return;
    const pinned = rows.map((r) =>
      r.i === i
        ? { ...r.part, track: Math.max(0, targetTrack), at: round(Math.max(0, targetAt)) }
        : { ...r.part, track: r.track, at: r.start },
    );
    commit(pinned, i, Math.max(0, Math.min(time, totalEnd(pinned))));
  }
  function move(i: number, to: number) {
    if (!parts[i] || i === to || to < 0 || to >= parts.length) return;
    const list = [...parts];
    list.splice(i, 1);
    list.splice(to, 0, parts[i]);
    commit(list, to);
  }
  function copy(cut = false) {
    if (!selected.length) return;
    buffer.current = selected.map((i) => parts[i]);
    if (cut) remove();
    else tell('Copied ' + selected.length + (selected.length === 1 ? ' clip' : ' clips'));
  }
  const after = (selected.at(-1) ?? parts.length - 1) + 1;
  function duplicate() {
    const nextTrack = trackCount(parts);
    const copies = selected.map((i, n) => {
      const r = rows[i];
      return { ...parts[i], track: nextTrack + n, at: r?.start ?? 0 };
    });
    insert(copies, parts.length, false, true);
  }
  async function output(kind: 'lua' | 'json' | 'copy') {
    if (!parts.length) return;
    if (parts.some((p) => rigOf(p.source) !== rigOf(parts[0].source))) {
      tell('Use one rig type per export. This sequence contains R6 and R15 clips.');
      return;
    }
    const result = renderSequence(parts, 'Sequence');
    const body =
      kind === 'json'
        ? JSON.stringify(result.keys.map((k) => ({ Time: k.t, Data: k.p })))
        : lua(result);
    if (kind === 'copy') {
      try {
        await navigator.clipboard.writeText(body);
        tell('Sequence copied as Lua');
      } catch {
        tell('Clipboard unavailable. Use Export Lua.');
      }
      return;
    }
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([body], { type: 'text/plain' }));
    a.download = result.name + '.' + kind;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  }
  function shuttle(sign: number) {
    if (!end) return;
    if (sign > 0 && time >= end) clock(0);
    if (sign < 0 && time <= 0) clock(end);
    dir(sign);
    play(true);
  }
  function toggle() {
    if (playing) play(false);
    else shuttle(1);
  }
  function step(n: number) {
    seek(time + n / 60);
  }
  function jump(sign: number) {
    const cuts = [...new Set(rows.map((r) => r.start))].sort((a, b) => a - b);
    seek(
      sign < 0
        ? (cuts.filter((t) => t < time - 0.00001).at(-1) ?? 0)
        : (cuts.find((t) => t > time + 0.00001) ?? end),
    );
  }
  function dialog(el: HTMLDialogElement | null) {
    play(false);
    el?.showModal();
  }
  useEffect(() => {
    if (!playing) return;
    let id = 0,
      last = performance.now(),
      t = time;
    function tick(now: number) {
      t += (direction * Math.max(0, now - last)) / 1000;
      last = now;
      if (direction > 0 ? t >= end : t <= 0) {
        if (loop && end) t = ((t % end) + end) % end;
        else {
          clock(direction === 1 ? end : 0);
          play(false);
          return;
        }
      }
      clock(t);
      id = requestAnimationFrame(tick);
    }
    id = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(id);
  }, [playing, playEpoch, direction, end, loop]);
  useEffect(() => {
    if (!message) return;
    const id = setTimeout(() => tell(''), 4000);
    return () => clearTimeout(id);
  }, [message]);
  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => {
      if (past.current.length) {
        e.preventDefault();
        e.returnValue = true;
      }
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, []);
  useEffect(() => {
    function key(e: KeyboardEvent) {
      if (
        busy ||
        e.defaultPrevented ||
        e.isComposing ||
        modal.current?.open ||
        help.current?.open ||
        /^(INPUT|TEXTAREA|SELECT)$/.test((e.target as HTMLElement).tagName)
      )
        return;
      const combo = eventToCombo(e);
      if (!combo) return;
      const def = findAction(bindings, combo);
      if (!def) {
        if (combo === 'escape' && blade) {
          e.preventDefault();
          setBlade(false);
        }
        return;
      }
      if (def.id === 'paste') {
        if (buffer.current.length) {
          e.preventDefault();
          insert(buffer.current, after, false, true);
        }
        return;
      }
      const handlers: Record<Exclude<ActionId, 'paste'>, () => void> = {
        playPause: toggle,
        shuttleBack: () => shuttle(-1),
        shuttlePause: () => play(false),
        shuttleForward: () => shuttle(1),
        goStart: () => seek(0),
        goEnd: () => seek(end),
        stepBack: () => step(-1),
        stepForward: () => step(1),
        stepBack5: () => step(-5),
        stepForward5: () => step(5),
        prevCut: () => jump(-1),
        nextCut: () => jump(1),
        moveLeft: () => move(index, index - 1),
        moveRight: () => move(index, index + 1),
        split: () => split(),
        bladeMode: () => setBlade(true),
        selectMode: () => setBlade(false),
        trimLeft: () => trim(true),
        trimRight: () => trim(false),
        delete: remove,
        undo: () => undo(),
        redo: () => undo(false),
        cut: () => copy(true),
        copy: () => copy(),
        duplicate,
        selectAll: () => select(rows.map((r) => r.i)),
        import: () => {
      pendingTrack.current = null;
      file.current?.click();
    },
        export: () => output('lua'),
        zoomIn: () => scale(Math.min(128, zoom * 2)),
        zoomOut: () => scale(Math.max(1, zoom / 2)),
        zoomFit: () => scale(1),
        shortcuts: () => dialog(help.current),
      };
      e.preventDefault();
      if (!e.repeat || def.repeatable) handlers[def.id]();
    }
    function paste(e: ClipboardEvent) {
      if (
        modal.current?.open ||
        help.current?.open ||
        /INPUT|TEXTAREA/.test((e.target as HTMLElement).tagName)
      )
        return;
      const raw = e.clipboardData?.getData('text');
      if (raw)
        try {
          const clip = parse(raw, 'Pasted take');
          pendingTrack.current = null;
          add([clip], { autoPlay: true, stayInLibrary: true });
          tell(
            `Added "${clip.name}" · ${rigOf(clip)} · ${clip.keys.length} ${clip.keys.length === 1 ? 'keyframe' : 'keyframes'}`,
          );
        } catch {
          tell('Paste Lua or JSON animation data.');
        }
    }
    window.addEventListener('keydown', key);
    window.addEventListener('paste', paste);
    return () => {
      window.removeEventListener('keydown', key);
      window.removeEventListener('paste', paste);
    };
  });
  const single = selected.length === 1 && current;
  const canSplit = active && time > active.start && time < active.end;
  return (
    <main
      className="studio"
      onDragEnter={(e) => {
        if (!e.dataTransfer.types.includes('Files')) return;
        e.preventDefault();
        dragDepth.current += 1;
        setDraggingOver(true);
      }}
      onDragOver={(e) => {
        if (e.dataTransfer.types.includes('Files')) e.preventDefault();
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
          dragDepth.current = 0;
          setDraggingOver(false);
          return;
        }
        dragDepth.current = Math.max(0, dragDepth.current - 1);
        if (dragDepth.current === 0) setDraggingOver(false);
      }}
      onDrop={(e) => {
        e.preventDefault();
        dragDepth.current = 0;
        setDraggingOver(false);
        pendingTrack.current = null;
        void importFiles([...e.dataTransfer.files], 'drop');
      }}
      onFocusCapture={(e) => {
        if (e.target.tagName === 'INPUT') play(false);
      }}
    >
      {draggingOver && (
        <div className="drop-overlay" aria-hidden="true">
          <div className="drop-pill">
            <Plus />
            <span>Drop animation files to add to Media</span>
          </div>
        </div>
      )}
      <input
        ref={file}
        type="file"
        multiple
        hidden
        accept=".lua,.luau,.json,.txt,.dat"
        onChange={(e) => {
          void importFiles(
            [...e.target.files!],
            pendingTrack.current === null ? 'library' : 'track',
          );
          e.target.value = '';
        }}
      />
      {busy && <div className="busy">Importing clips…</div>}
      <section className="workspace">
        <div className="stage">
          <Viewport pose={pose} r15={(rig === 'Auto' ? auto : rig) === 'R15'} follow={follow} />
          <div className="stage-actions">
            <button
              title={hint('undo', 'Undo')}
              disabled={!past.current.length}
              onClick={() => undo()}
            >
              <Undo2 />
            </button>
            <button
              title={hint('redo', 'Redo')}
              disabled={!future.current.length}
              onClick={() => undo(false)}
            >
              <Redo2 />
            </button>
            <button
              title={hint('shortcuts', 'Keyboard shortcuts')}
              onClick={() => dialog(help.current)}
            >
              <Keyboard />
            </button>
            <button className="soft" onClick={() => dialog(modal.current)}>
              <Copy />
              Paste
            </button>
            <button className="primary" disabled={!end} onClick={() => output('lua')}>
              <Download />
              Export
            </button>
          </div>
          <div className="rig">
            <div className="rigModes" role="group" aria-label="Preview rig">
              {['Auto', 'R6', 'R15'].map((mode) => (
                <button
                  key={mode}
                  title={mode === 'Auto' ? 'Auto · ' + auto : mode}
                  aria-pressed={mode === rig}
                  className={mode === rig ? 'on' : ''}
                  onClick={() => setRig(mode)}
                >
                  {mode}
                </button>
              ))}
            </div>
            <button
              aria-pressed={follow}
              title="Follow body movement"
              className={follow ? 'on' : ''}
              onClick={() => track(!follow)}
            >
              Follow
            </button>
          </div>
          <div className="transport">
            <span>
              {stamp(time)} <small>/ {stamp(end)}</small>
            </span>
            <button title={hint('prevCut', 'Previous cut')} onClick={() => jump(-1)}>
              <SkipBack />
            </button>
            <button title={hint('stepBack', 'Previous frame')} onClick={() => step(-1)}>
              <ChevronLeft />
            </button>
            <button
              title={hint('playPause', 'Play / pause')}
              className="primary"
              disabled={!end}
              onClick={toggle}
            >
              {playing ? <Pause /> : <Play />}
            </button>
            <button title={hint('stepForward', 'Next frame')} onClick={() => step(1)}>
              <ChevronRight />
            </button>
            <button title={hint('nextCut', 'Next cut')} onClick={() => jump(1)}>
              <SkipForward />
            </button>
            <button title="Loop" className={loop ? 'on' : ''} onClick={() => repeat(!loop)}>
              <Repeat />
            </button>
          </div>
        </div>
        <aside>
          <nav>
            <button className={panel === 'library' ? 'on' : ''} onClick={() => tab('library')}>
              <Layers />
              Media
            </button>
            <button className={panel === 'current' ? 'on' : ''} onClick={() => tab('current')}>
              Chosen
            </button>
            <button className={panel === 'clip' ? 'on' : ''} onClick={() => tab('clip')}>
              Speed
            </button>
          </nav>
          <div className="inspector">
            {panel === 'library' ? (
              library.length ? (
                <>
                  {library.map((c, i) => (
                    <button
                      className="media"
                      key={i}
                      onClick={() => {
                        const nextTrack = parts.length ? trackCount(parts) : 0;
                        insert([segment(c, nextTrack, 0)], parts.length, false);
                      }}
                    >
                      <Film />
                      <div>
                        <b>{c.name}</b>
                        <small>
                          {rigOf(c)} · {limit(c).toFixed(2)}s · {c.keys.length}{' '}
                          {c.keys.length === 1 ? 'keyframe' : 'keyframes'}
                        </small>
                      </div>
                      <Plus />
                    </button>
                  ))}
                </>
              ) : (
                <div className="multi">
                  <small>No media yet</small>
                </div>
              )
            ) : panel === 'current' ? (
              rows.length ? (
                <>
                  {rows.map((r) => (
                    <button
                      className={`media${selected.includes(r.i) ? ' on' : ''}`}
                      key={r.i}
                      onClick={() => {
                        select([r.i]);
                        seek(r.start);
                      }}
                    >
                      <Film />
                      <div>
                        <b>{r.part.name}</b>
                        <small>
                          {rigOf(r.part.source)} · {lengthOf(r.part).toFixed(2)}s ·{' '}
                          {r.part.source.keys.length}{' '}
                          {r.part.source.keys.length === 1 ? 'keyframe' : 'keyframes'}
                        </small>
                      </div>
                    </button>
                  ))}
                </>
              ) : (
                <div className="multi">
                  <small>No clips on timeline</small>
                </div>
              )
            ) : single ? (
              <section key={index} className="clip-panel">
                <div className="speed-card">
                  <div className="speed-hero">
                    <Field
                      compact
                      value={speedDraft ?? current.speed}
                      change={(v) => {
                        setSpeedDraft(null);
                        replace(index, { ...current, speed: Math.max(0.1, Math.min(10, v)) });
                      }}
                    />
                    <button
                      className={`speed-reset${current.speed !== 1 ? ' show' : ''}`}
                      title="Reset speed"
                      disabled={current.speed === 1}
                      onClick={() => {
                        setSpeedDraft(null);
                        replace(index, { ...current, speed: 1 });
                      }}
                    >
                      <RotateCcw />
                    </button>
                  </div>
                  <GlassSlider
                    className="speed-slider"
                    label="Clip speed"
                    min={-2}
                    max={2}
                    step={0.05}
                    dots={[0.25, 0.5, 0.75]}
                    value={Math.max(-2, Math.min(2, Math.log2(speedDraft ?? current.speed)))}
                    onChange={(logVal) => {
                      const raw = 2 ** logVal;
                      setSpeedDraft(Math.round(raw * 20) / 20);
                    }}
                    onCommit={(logVal) => {
                      const next = Math.round(2 ** logVal * 20) / 20;
                      setSpeedDraft(null);
                      if (next !== current.speed) replace(index, { ...current, speed: next });
                    }}
                  />
                  <div className="rates-grid" role="group" aria-label="Speed presets">
                    {[0.25, 0.5, 1, 1.5, 2, 4].map((v) => (
                      <button
                        key={v}
                        className={(speedDraft ?? current.speed) === v ? 'on' : ''}
                        onClick={() => {
                          setSpeedDraft(null);
                          replace(index, { ...current, speed: v });
                        }}
                      >
                        {v}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="direction-tabs" role="group" aria-label="Playback direction">
                  <button
                    type="button"
                    className={!current.reverse ? 'on' : ''}
                    onClick={() => {
                      if (current.reverse) replace(index, { ...current, reverse: false });
                    }}
                  >
                    Forward
                  </button>
                  <button
                    type="button"
                    className={current.reverse ? 'on' : ''}
                    onClick={() => {
                      if (!current.reverse) replace(index, { ...current, reverse: true });
                    }}
                  >
                    Reverse
                  </button>
                </div>
              </section>
            ) : (
              <div className="multi">
                {selected.length ? selected.length + ' clips selected' : 'Select a timeline clip'}
                {selected.length > 0 && (
                  <button className="soft" onClick={remove}>
                    <Trash2 />
                    Delete selected
                  </button>
                )}
              </div>
            )}
          </div>
          <div className="outputs">
            <button disabled={!end} onClick={() => output('copy')}>
              <Copy />
              Copy Lua
            </button>
            <button disabled={!end} onClick={() => output('json')}>
              <Download />
              JSON
            </button>
          </div>
        </aside>
      </section>
      <footer>
        <div className="bar">
          <button
            title={hint('selectMode', 'Select')}
            className={!blade ? 'on' : ''}
            onClick={() => setBlade(false)}
          >
            <MousePointer2 />
          </button>
          <button
            title={hint('bladeMode', 'Split mode')}
            className={blade ? 'on' : ''}
            onClick={() => setBlade(true)}
          >
            <Scissors />
          </button>
          <span aria-hidden="true" className="divider" />
          <button title={hint('split', 'Split')} disabled={!canSplit} onClick={() => split()}>
            <SplitSquareHorizontal /> Split
          </button>
          <button
            title={hint('trimLeft', 'Trim left')}
            disabled={!canSplit}
            onClick={() => trim(true)}
          >
            <PanelLeftClose />
          </button>
          <button
            title={hint('trimRight', 'Trim right')}
            disabled={!canSplit}
            onClick={() => trim(false)}
          >
            <PanelRightClose />
          </button>
          <span aria-hidden="true" className="divider" />
          <button title={hint('duplicate', 'Duplicate')} disabled={!current} onClick={duplicate}>
            <Copy />
          </button>
          <button title={hint('delete', 'Delete')} disabled={!current} onClick={remove}>
            <Trash2 />
          </button>
          <span aria-hidden="true" className="divider" />
          <button
            title={hint('moveLeft', 'Move earlier')}
            disabled={!single || index === 0}
            onClick={() => move(index, index - 1)}
          >
            <ArrowLeft />
          </button>
          <button
            title={hint('moveRight', 'Move later')}
            disabled={!single || index === parts.length - 1}
            onClick={() => move(index, index + 1)}
          >
            <ArrowRight />
          </button>
          <div className="grow" />
          <div className="bar-meta">
            <div className="zoom-group" role="group" aria-label="Timeline zoom">
              <GlassSlider
                label="Timeline zoom"
                min={0}
                max={7}
                step={0.05}
                dots={[0.25, 0.5, 0.75]}
                value={Math.log2(zoom)}
                onChange={(logZoom) => scale(2 ** logZoom)}
              />
            </div>
          </div>
        </div>
        <Timeline
          preview={setEdgePose}
          seek={scrub}
          {...{ parts, time, selected, zoom, blade, choose, split, place }}
          trim={replace}
          add={(targetTrack) => {
            pendingTrack.current = targetTrack ?? null;
            file.current?.click();
          }}
        />
      </footer>
      <dialog ref={modal}>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            try {
              add([parse(text.current!.value, 'Pasted take')]);
              modal.current!.close();
              text.current!.value = '';
            } catch (err) {
              text.current!.setCustomValidity((err as Error).message);
              text.current!.reportValidity();
            }
          }}
        >
          <h3>Paste Lua or JSON</h3>
          <textarea
            ref={text}
            required
            onChange={(e) => e.target.setCustomValidity('')}
            placeholder="return { … }"
          />
          <div className="dialog-actions">
            <button type="button" className="soft" onClick={() => modal.current?.close()}>
              Cancel
            </button>
            <button className="primary">Add clip</button>
          </div>
        </form>
      </dialog>
      <KeybindDialog dialogRef={help} bindings={bindings} onChange={updateBindings} />
      {message && <output onClick={() => tell('')}>{message}</output>}
    </main>
  );
}
