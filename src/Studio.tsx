import { useEffect, useRef, useState, type CSSProperties } from 'react';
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
import { lua, parse, round, sample, sampleClip, type Clip } from './motion';
import {
  divide,
  layout,
  lengthOf,
  limit,
  renderSequence,
  rigOf,
  segment,
  sourceTime,
  type Segment,
} from './sequence';
import Viewport from './Viewport';
import Timeline from './Timeline';
import KeybindDialog from './KeybindDialog';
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
const initial = segment(sampleClip);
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
  const [parts, setParts] = useState([initial]),
    [selected, select] = useState([0]),
    [time, clock] = useState(0);
  const [busy, loading] = useState(false);
  const [library, store] = useState<Clip[]>([sampleClip]);
  const [panel, tab] = useState<'clip' | 'library'>('clip');
  const [playing, play] = useState(false),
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
    buffer = useRef<Segment[]>([]);
  const rows = layout(parts),
    end = rows.at(-1)?.end ?? 0;
  const index = selected[0],
    current = parts[index];
  const [edgePose, setEdgePose] = useState<{ s: Segment; left: boolean } | null>(null);
  const active = rows.find((r) => time < r.end) ?? rows.at(-1);
  const pose = edgePose
    ? sample(
        edgePose.s.source.keys,
        sourceTime(edgePose.s, edgePose.left ? 0 : lengthOf(edgePose.s)),
      )
    : active
      ? sample(active.part.source.keys, sourceTime(active.part, time - active.start))
      : {};
  const auto = active ? rigOf(active.part.source) : 'R6';
  const state = { parts, selected, time };
  const pristine = parts.length === 1 && parts[0] === initial && past.current.length === 0;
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
  function restore(s: State) {
    play(false);
    setParts(s.parts);
    select(s.selected);
    clock(s.time);
    tab(s.parts.length ? 'clip' : 'library');
  }
  function commit(list: Segment[], i: number, t?: number, selection = [i]) {
    const next = layout(list);
    past.current = [...past.current.slice(-59), state];
    future.current = [];
    restore({
      parts: list,
      selected: list.length ? selection : [],
      time: round(Math.max(0, Math.min(t ?? next[i]?.start ?? 0, next.at(-1)?.end ?? 0))),
    });
  }
  function undo(back = true) {
    const [a, b] = back ? [past.current, future.current] : [future.current, past.current];
    const prev = a.pop();
    if (prev) {
      b.push(state);
      restore(prev);
    }
  }
  function insert(items: Segment[], pos = parts.length, replace = false, group = false) {
    if (!items.length) return;
    const list = replace ? [] : [...parts];
    const i = Math.min(list.length, pos);
    list.splice(i, 0, ...items);
    commit(list, i, undefined, group ? items.map((_, n) => i + n) : [i]);
  }
  function add(clips: Clip[]) {
    if (!clips.length) return;
    scale(1);
    setBlade(false);
    store((old) => [...old, ...clips]);
    insert(clips.map(segment), parts.length, pristine);
  }
  async function importFiles(files: File[]) {
    if (busy) return;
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
    add(clips);
    loading(false);
    if (errors.length) tell(errors[0]);
  }
  function split(t = time) {
    const r = rows.find((r) => r.start < t && r.end > t);
    if (!r) return;
    const pair = divide(r.part, t - r.start);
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
    insert(
      selected.map((i) => ({ ...parts[i] })),
      after,
      false,
      true,
    );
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
    const cuts = rows.map((r) => r.start);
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
  }, [playing, direction, end, loop]);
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
        import: () => file.current?.click(),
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
          add([parse(raw, 'Pasted take')]);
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
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => {
        e.preventDefault();
        void importFiles([...e.dataTransfer.files]);
      }}
      onFocusCapture={(e) => {
        if (e.target.tagName === 'INPUT') play(false);
      }}
    >
      <header>
        <div className="grow" />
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
        <input
          ref={file}
          type="file"
          multiple
          hidden
          accept=".lua,.luau,.json,.txt,.dat"
          onChange={(e) => {
            void importFiles([...e.target.files!]);
            e.target.value = '';
          }}
        />
        <button className="soft" onClick={() => dialog(modal.current)}>
          <Copy />
          Paste
        </button>
        <button className="primary" disabled={!end} onClick={() => output('lua')}>
          <Download />
          Export
        </button>
      </header>
      {busy && <div className="busy">Importing clips…</div>}
      <section className="workspace">
        <div className="stage">
          <Viewport pose={pose} r15={(rig === 'Auto' ? auto : rig) === 'R15'} follow={follow} />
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
            <button className={panel === 'clip' ? 'on' : ''} onClick={() => tab('clip')}>
              Clip
            </button>
          </nav>
          <div className="inspector">
            {panel === 'library' ? (
              <>
                <button className="soft wide" onClick={() => file.current?.click()}>
                  <Plus />
                  Import files
                </button>
                {library.map((c, i) => (
                  <button
                    className="media"
                    key={i}
                    onClick={() => insert([segment(c)], parts.length, pristine && c !== sampleClip)}
                  >
                    <Film />
                    <div>
                      <b>{c.name}</b>
                      <small>
                        {rigOf(c)} · {limit(c).toFixed(2)}s
                      </small>
                    </div>
                    <Plus />
                  </button>
                ))}
              </>
            ) : single ? (
              <section key={index} className="clip-panel">
                <div className="speed-card">
                  <div className="speed-row">
                    <div
                      className="glass-slider speed-slider"
                      style={
                        {
                          '--r': Math.max(
                            0,
                            Math.min(1, (Math.log2(speedDraft ?? current.speed) + 2) / 4),
                          ),
                        } as CSSProperties
                      }
                    >
                      <div className="glass-track" aria-hidden="true">
                        <div className="glass-fill" />
                      </div>
                      <div className="glass-knob" aria-hidden="true" />
                      <input
                        aria-label="Clip speed"
                        type="range"
                        min={-2}
                        max={2}
                        step={0.05}
                        value={Math.max(-2, Math.min(2, Math.log2(speedDraft ?? current.speed)))}
                        onChange={(e) => {
                          const raw = 2 ** +e.target.value;
                          const snapped = Math.round(raw * 20) / 20;
                          setSpeedDraft(snapped);
                        }}
                        onPointerUp={() => {
                          if (speedDraft !== null && speedDraft !== current.speed) {
                            replace(index, { ...current, speed: speedDraft });
                          }
                          setSpeedDraft(null);
                        }}
                        onKeyUp={() => {
                          if (speedDraft !== null && speedDraft !== current.speed) {
                            replace(index, { ...current, speed: speedDraft });
                          }
                          setSpeedDraft(null);
                        }}
                        onBlur={() => {
                          if (speedDraft !== null && speedDraft !== current.speed) {
                            replace(index, { ...current, speed: speedDraft });
                          }
                          setSpeedDraft(null);
                        }}
                      />
                    </div>
                    <Field
                      compact
                      suffix="×"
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
                        <span className="unit">×</span>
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
              <div
                className="glass-slider"
                style={{ '--r': Math.log2(zoom) / 7 } as CSSProperties}
              >
                <div className="glass-track" aria-hidden="true">
                  <div className="glass-fill" />
                </div>
                <div className="glass-knob" aria-hidden="true" />
                <input
                  aria-label="Timeline zoom"
                  type="range"
                  min={0}
                  max={7}
                  step={0.05}
                  value={Math.log2(zoom)}
                  onChange={(e) => scale(2 ** +e.target.value)}
                />
              </div>
            </div>
          </div>
        </div>
        <Timeline
          preview={setEdgePose}
          seek={scrub}
          {...{ parts, time, selected, zoom, blade, choose, split, move }}
          trim={replace}
          add={() => file.current?.click()}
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
