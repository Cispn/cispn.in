import { useEffect, useRef, useState } from 'react';
import {
  Diamond,
  Undo2,
  Redo2,
  Download,
  Upload,
  Clipboard,
  Copy,
  Scissors,
  Trash2,
  Play,
  Pause,
  Repeat,
  SkipBack,
  SkipForward,
  Plus,
  Minus,
  Layers,
  ChevronsLeft,
  ChevronsRight,
  Split,
  ArrowLeft,
  RotateCcw,
} from 'lucide-react';
import { lua, parse, round, sample, sampleClip, slice, zero, type Key, type Clip } from './motion';
import Viewport from './Viewport';
import Timeline from './Timeline';
import './studio.css';

function Field({
  value,
  change,
  label,
}: {
  value: number;
  change: (n: number) => void;
  label: string;
}) {
  const [draft, set] = useState<string | null>(null);
  return (
    <input
      aria-label={label}
      type="number"
      step="any"
      value={draft ?? +value.toFixed(5)}
      onChange={(e) => set(e.target.value)}
      onKeyDown={(e) => {
        if (e.key === 'Enter') e.currentTarget.blur();
        if (e.key === 'Escape') set(null);
      }}
      onBlur={() => {
        if (draft && Number.isFinite(+draft)) change(+draft);
        set(null);
      }}
    />
  );
}
function ordered(keys: Key[]) {
  return Array.from(new Map(keys.map((k) => [k.t, k])).values()).sort((a, b) => a.t - b.t);
}
function isR15(p: Key['p']) {
  return !!(p.LowerTorso || p.UpperTorso || p.RightUpperArm);
}
type Project = { clips: Clip[]; index: number };
export default function Studio() {
  const [project, set] = useState<Project>({ clips: [sampleClip], index: 0 });
  const { clips, index } = project;
  const clip = clips[index],
    keys = clip.keys,
    end = keys.at(-1)!.t;
  const [time, clock] = useState(1.25),
    [anchor, mark] = useState<number | null>(null);
  const [playing, play] = useState(false),
    [loop, repeat] = useState(true),
    [speed, rate] = useState(1);
  const [zoom, scale] = useState(1),
    [joint, select] = useState('Right Arm');
  const [preview, setPreview] = useState<{ axis: number; value: number } | null>(null);
  const [blend, fade] = useState(0.25);
  const [message, tell] = useState('');
  const currentClip = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const el = currentClip.current;
    if (el && el.parentElement)
      el.parentElement.scrollTop = el.offsetTop - el.parentElement.offsetTop;
  }, [index, clips.length]);
  const file = useRef<HTMLInputElement>(null),
    modal = useRef<HTMLDialogElement>(null),
    paste = useRef<HTMLTextAreaElement>(null);
  const history = useRef<Project[]>([]),
    future = useRef<Project[]>([]),
    buffer = useRef<Key[]>([]);
  const pose = { ...sample(keys, time) };
  const joints = Object.keys(pose);
  const part = pose[joint] ? joint : joints[0];
  if (preview) {
    pose[part] = [...pose[part]];
    pose[part][preview.axis] = preview.value;
  }
  const r15 = isR15(pose);
  const from = Math.min(anchor ?? time, time),
    to = Math.max(anchor ?? time, time);
  const selected = keys.filter((k) => k.t >= from && k.t <= to);
  const rest = keys.filter((k) => k.t < from || k.t > to);
  const prev = keys.filter((k) => k.t < time).at(-1)?.t ?? 0;
  const next = keys.find((k) => k.t > time)?.t ?? end;
  function seek(t: number, extend = false) {
    play(false);
    mark(extend ? (anchor ?? time) : null);
    clock(round(Math.max(0, t)));
  }
  function open(p: Project, t = 0) {
    set(p);
    seek(t);
    scale(1);
    select(Object.keys(p.clips[p.index].keys[0].p).find((j) => j !== 'HumanoidRootPart') ?? 'Head');
  }
  function commit(p: Project, t = 0) {
    history.current = [...history.current.slice(-49), project];
    future.current = [];
    if (p.index !== index || p.clips.length !== clips.length) open(p, t);
    else {
      set(p);
      seek(t);
    }
  }
  function edit(updated: Key[], t = time, name = clip.name) {
    if (!updated.length) {
      tell('Keep at least one key in the clip.');
      return;
    }
    commit({ clips: clips.map((c, i) => (i === index ? { name, keys: updated } : c)), index }, t);
  }
  function undo(back: boolean) {
    const [source, dest] = back
      ? [history.current, future.current]
      : [future.current, history.current];
    const target = source.pop();
    if (target) {
      dest.push(project);
      open(target);
    }
  }
  function add(list: Clip[]) {
    if (!list.length) return;
    const keep = clips.length === 1 && clip === sampleClip ? [] : clips;
    commit({ clips: [...keep, ...list], index: keep.length });
  }
  async function importFiles(files: File[]) {
    play(false);
    const list: Clip[] = [],
      errors: string[] = [];
    for (const f of files) {
      if (/\.rar$/i.test(f.name)) {
        errors.push('Extract the RAR first, then select Lua or DAT files.');
        continue;
      }
      try {
        list.push(parse(await f.text(), f.name.replace(/\.[^.]+$/, '')));
      } catch (e) {
        errors.push(f.name + ' · ' + (e as Error).message);
      }
    }
    add(list);
    tell(
      errors.length
        ? errors[0] + (errors.length > 1 ? ' (+' + (errors.length - 1) + ' more)' : '')
        : list.length + ' clips imported',
    );
  }
  function save(json: boolean) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(
      new Blob([json ? JSON.stringify(keys.map((k) => ({ Time: k.t, Data: k.p }))) : lua(clip)], {
        type: 'text/plain',
      }),
    );
    a.download = clip.name + (json ? '.json' : '.lua');
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  }
  function put(p = pose) {
    edit(ordered([...keys, { t: time, p }]));
  }
  function change(i: number, v: number) {
    const a = [...(pose[part] ?? zero)];
    a[i] = v;
    put({ ...pose, [part]: a });
  }
  function scrub(e: React.PointerEvent<HTMLSpanElement>, axis: number) {
    e.preventDefault();
    play(false);
    const start = e.clientX,
      base = pose[part][axis];
    const target = e.currentTarget;
    target.setPointerCapture(e.pointerId);
    const value = (event: PointerEvent) =>
      round(base + (event.clientX - start) * (axis < 3 ? 0.01 : 1) * (event.shiftKey ? 0.1 : 1));
    const drag = (event: PointerEvent) => setPreview({ axis, value: value(event) });
    function stop(event: PointerEvent) {
      target.removeEventListener('pointermove', drag);
      target.removeEventListener('pointerup', stop);
      target.removeEventListener('pointercancel', stop);
      setPreview(null);
      if (event.type === 'pointerup' && value(event) !== base) change(axis, value(event));
    }
    target.addEventListener('pointermove', drag);
    target.addEventListener('pointerup', stop);
    target.addEventListener('pointercancel', stop);
  }
  function move(t: number) {
    if (!selected.length) return;
    const delta = Math.max(-selected[0].t, round(t - time));
    const merged = ordered([...rest, ...selected.map((k) => ({ ...k, t: round(k.t + delta) }))]);
    if (merged.length !== keys.length) {
      tell('There is already a key at that time.');
      return;
    }
    edit(merged, round(time + delta));
  }
  function copy(cut = false) {
    if (!selected.length) return;
    buffer.current = selected.map((k) => ({ ...k, t: round(k.t - selected[0].t) }));
    if (cut) edit(rest, Math.min(time, rest.at(-1)?.t ?? 0));
    else tell(selected.length + ' keys copied');
  }
  function insert() {
    if (!buffer.current.length) {
      tell('Copy or cut keys first.');
      return;
    }
    const pasted = buffer.current.map((k) => ({ ...k, t: round(k.t + time) }));
    if (isR15(pasted[0].p) !== r15) {
      tell('Keys require a matching rig.');
      return;
    }
    edit(ordered([...keys, ...pasted]));
  }
  function fork(split: boolean) {
    const list = [...clips];
    if (split) list[index] = { ...clip, keys: slice(keys, 0, time) };
    list.splice(index + 1, 0, {
      name: clip.name + (split ? ' · B' : ' copy'),
      keys: split ? slice(keys, time, end) : keys,
    });
    commit({ clips: list, index: index + 1 });
  }
  function join() {
    const b = clips[index + 1];
    if (!b) return;
    const nextPose = b.keys[0].p;
    if (isR15(nextPose) !== r15) {
      tell('Choose two clips with the same rig to append.');
      return;
    }
    const offset = end + blend;
    edit(
      ordered([...keys, ...b.keys.map((k) => ({ ...k, t: round(k.t + offset) }))]),
      end,
      clip.name + ' + ' + b.name,
    );
  }
  function blank(advanced: boolean) {
    const names = advanced
      ? [
          'LowerTorso',
          'UpperTorso',
          'Head',
          ...['Left', 'Right'].flatMap((side) =>
            ['UpperArm', 'LowerArm', 'Hand', 'UpperLeg', 'LowerLeg', 'Foot'].map((j) => side + j),
          ),
        ]
      : Object.keys(sampleClip.keys[0].p);
    add([
      { name: 'Untitled', keys: [{ t: 0, p: Object.fromEntries(names.map((j) => [j, zero])) }] },
    ]);
  }
  function toggle() {
    if (!playing && time >= end) clock(0);
    mark(null);
    play(!playing);
  }
  useEffect(() => {
    function warn(event: BeforeUnloadEvent) {
      if (history.current.length) {
        event.preventDefault();
        event.returnValue = true;
      }
    }
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, []);
  useEffect(() => {
    if (!playing) return;
    let frame = 0,
      last = performance.now();
    let t = time;
    function tick(now: number) {
      t += (Math.max(0, now - last) * speed) / 1000;
      last = now;
      if (t >= end) {
        if (loop && end) t %= end;
        else {
          clock(end);
          play(false);
          return;
        }
      }
      clock(t);
      frame = requestAnimationFrame(tick);
    }
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [playing, speed, loop, end]);
  useEffect(() => {
    if (!message) return;
    const id = setTimeout(() => tell(''), 4500);
    return () => clearTimeout(id);
  }, [message]);
  useEffect(() => {
    function key(e: KeyboardEvent) {
      if (modal.current?.open || /INPUT|TEXTAREA|SELECT/.test((e.target as HTMLElement).tagName))
        return;
      const cmd = e.ctrlKey || e.metaKey;
      const actions: Record<string, () => void> = cmd
        ? {
            z: () => undo(!e.shiftKey),
            y: () => undo(false),
            c: () => copy(),
            x: () => copy(true),
            v: insert,
            s: () => save(false),
          }
        : {
            ' ': toggle,
            arrowleft: () => seek(prev, e.shiftKey),
            arrowright: () => seek(next, e.shiftKey),
            delete: () => selected.length && edit(rest, Math.min(time, rest.at(-1)?.t ?? 0)),
            i: () => put(),
          };
      const action = actions[e.key.toLowerCase()];
      if (action) {
        e.preventDefault();
        action();
      }
    }
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  });
  return (
    <main
      className="studio"
      onFocusCapture={(e) => {
        if (e.target.tagName === 'INPUT') play(false);
      }}
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => {
        e.preventDefault();
        void importFiles([...e.dataTransfer.files]);
      }}
    >
      <header>
        <a href="/" title="Profile">
          <ArrowLeft />
        </a>
        <Diamond className="accent" />
        <strong>Keyframe</strong>
        <button title="Undo · Ctrl Z" disabled={!history.current.length} onClick={() => undo(true)}>
          <Undo2 />
        </button>
        <button title="Redo" disabled={!future.current.length} onClick={() => undo(false)}>
          <Redo2 />
        </button>
        <div className="grow" />
        <input
          hidden
          ref={file}
          type="file"
          multiple
          accept=".lua,.luau,.dat,.txt,.json"
          onChange={(e) => {
            void importFiles([...e.target.files!]);
            e.target.value = '';
          }}
        />
        <button
          onClick={() => {
            play(false);
            modal.current?.showModal();
          }}
        >
          <Clipboard />
          Paste
        </button>
        <button onClick={() => file.current?.click()}>
          <Upload />
          Import
        </button>
        <button onClick={() => save(true)}>JSON</button>
        <button className="primary" title="Download the active clip" onClick={() => save(false)}>
          <Download />
          Export Lua
        </button>
      </header>
      <section className="kbody">
        <aside>
          <h3>
            <Layers />
            Clips <span>{clips.length}</span>
          </h3>
          <div className="klist">
            {clips.map((c, i) => (
              <button
                key={i}
                ref={index === i ? currentClip : null}
                className={index === i ? 'active' : ''}
                onClick={() => open({ clips, index: i })}
              >
                <Diamond />
                <div>
                  {c.name}
                  <small>
                    {c.keys.length} keys　 {c.keys.at(-1)!.t.toFixed(2)}s
                  </small>
                </div>
              </button>
            ))}
          </div>
          <div className="knew">
            <button title="New R6 clip" onClick={() => blank(false)}>
              <Plus />
              R6
            </button>
            <button title="New R15 clip" onClick={() => blank(true)}>
              <Plus />
              R15
            </button>
          </div>
          <button onClick={() => fork(false)}>
            <Copy />
            Duplicate
          </button>
          <button
            disabled={clips.length === 1}
            onClick={() =>
              commit({ clips: clips.filter((_, i) => i !== index), index: Math.max(0, index - 1) })
            }
          >
            <Trash2 />
            Remove clip
          </button>
          {clips.length > 1 && (
            <>
              <h3>Sequence</h3>
              <div>
                <button
                  disabled={!index}
                  onClick={() => {
                    const list = [...clips];
                    list.splice(index, 1);
                    list.splice(index - 1, 0, clip);
                    commit({ clips: list, index: index - 1 });
                  }}
                >
                  Move earlier
                </button>
              </div>
              <label>
                Blend (s)
                <Field label="Blend seconds" value={blend} change={(v) => fade(Math.max(0, v))} />
              </label>
              <button disabled={!clips[index + 1]} onClick={join}>
                Append next clip
              </button>
            </>
          )}
        </aside>
        <Viewport pose={pose} joint={part} select={select} r15={r15} />
        <aside>
          <h3>
            Transform <span>{keys.some((k) => k.t === time) ? 'Key' : 'Between keys'}</span>
          </h3>
          <select aria-label="Joint" value={part} onChange={(e) => select(e.target.value)}>
            {joints.map((j) => (
              <option key={j}>{j}</option>
            ))}
          </select>
          {['Position', 'Rotation (°)'].map((label, n) => (
            <div key={label}>
              <h4>{label}</h4>
              <div className="axes">
                {['X', 'Y', 'Z'].map((a, i) => (
                  <label key={a}>
                    <span
                      title="Drag to adjust � Shift for fine control"
                      onPointerDown={(e) => scrub(e, n * 3 + i)}
                    >
                      {a}
                    </span>
                    <Field
                      label={label + ' ' + a}
                      value={pose[part][n * 3 + i]}
                      change={(v) => change(n * 3 + i, v)}
                    />
                  </label>
                ))}
              </div>
            </div>
          ))}
          <button onClick={() => put({ ...pose, [part]: zero })}>
            <RotateCcw />
            Reset joint
          </button>
          <label>
            Key time (s)
            {selected.length === 1 ? (
              <Field
                label="Key time"
                value={selected[0].t}
                change={(v) => move(time + v - selected[0].t)}
              />
            ) : (
              <span>�</span>
            )}
          </label>
          <h3>Clip</h3>
          <input
            aria-label="Clip name"
            key={index + clip.name}
            defaultValue={clip.name}
            onBlur={(e) => {
              const name = e.target.value.trim();
              if (name && name !== clip.name) edit(keys, time, name);
              else e.target.value = clip.name;
            }}
          />
          <label>
            Duration (s)
            <Field
              label="Duration"
              value={end}
              change={(v) => {
                if (end && v > 0) {
                  const out = keys.map((k) => ({ ...k, t: round((k.t * v) / end) }));
                  if (ordered(out).length === keys.length) edit(out, round((time * v) / end));
                }
              }}
            />
          </label>
          <button
            onClick={() =>
              edit(
                [...keys].reverse().map((k) => ({ ...k, t: round(end - k.t) })),
                Math.max(0, end - time),
              )
            }
          >
            Reverse clip
          </button>
          <button
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(lua(clip));
                tell('Lua copied');
              } catch {
                tell('Clipboard unavailable. Use Export Lua.');
              }
            }}
          >
            Copy Lua
          </button>
        </aside>
      </section>
      <footer>
        <div className="kbar">
          <button title="Previous key" onClick={() => seek(prev)}>
            <SkipBack />
          </button>
          <button className="primary" title="Play / pause · Space" onClick={toggle}>
            {playing ? <Pause /> : <Play />}
          </button>
          <button title="Next key" onClick={() => seek(next)}>
            <SkipForward />
          </button>
          <button className={loop ? 'active' : ''} title="Loop" onClick={() => repeat(!loop)}>
            <Repeat />
          </button>
          <select aria-label="Playback speed" value={speed} onChange={(e) => rate(+e.target.value)}>
            {[0.25, 0.5, 1, 1.5, 2].map((v) => (
              <option key={v} value={v}>
                {v}×
              </option>
            ))}
          </select>
          <Field label="Playhead seconds" value={time} change={(v) => seek(v)} /> / {end.toFixed(3)}
          s
          <div className="grow" />
          <button title="Zoom out" onClick={() => scale(Math.max(1, zoom / 2))}>
            <Minus />
          </button>
          <button onClick={() => scale(1)}>Fit</button>
          <button title="Zoom in" onClick={() => scale(Math.min(256, zoom * 2))}>
            <Plus />
          </button>
        </div>
        <div className="kbar tools">
          <button className="active" onClick={() => put()}>
            <Diamond />
            Set key
          </button>
          <button title="Copy selected keys" disabled={!selected.length} onClick={() => copy()}>
            <Copy />
          </button>
          <button
            title="Cut selected keys"
            disabled={!selected.length || !rest.length}
            onClick={() => copy(true)}
          >
            <Scissors />
            Cut
          </button>
          <button title="Paste keys at playhead" onClick={insert}>
            <Clipboard />
          </button>
          <button
            title="Delete selected keys"
            disabled={!selected.length || !rest.length}
            onClick={() => edit(rest, Math.min(time, rest.at(-1)!.t))}
          >
            <Trash2 />
          </button>
          <button disabled={!time || time >= end} onClick={() => fork(true)}>
            <Split />
            Split
          </button>
          <button disabled={!time || time >= end} onClick={() => edit(slice(keys, time, end), 0)}>
            <ChevronsRight />
            Trim start
          </button>
          <button disabled={!time || time >= end} onClick={() => edit(slice(keys, 0, time))}>
            <ChevronsLeft />
            Trim end
          </button>
          <div className="grow" />
          <small>{selected.length} selected · Shift-click for range · Drag to retime</small>
        </div>
        <Timeline {...{ keys, time, zoom, anchor, seek, move }} joint={part} />
      </footer>
      <dialog ref={modal}>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            try {
              add([parse(paste.current!.value, 'Pasted take')]);
              modal.current!.close();
              paste.current!.value = '';
            } catch (err) {
              paste.current!.setCustomValidity((err as Error).message);
              paste.current!.reportValidity();
            }
          }}
        >
          <h3>Paste Lua or JSON keyframes</h3>
          <textarea
            onChange={(e) => e.target.setCustomValidity('')}
            required
            ref={paste}
            placeholder="return { … }"
          />
          <button type="button" onClick={() => modal.current?.close()}>
            Cancel
          </button>
          <button className="primary">Add clip</button>
        </form>
      </dialog>
      {message && <output>{message}</output>}
    </main>
  );
}
