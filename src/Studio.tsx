import { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Undo2,
  Redo2,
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
  Bookmark,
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
import {
  audioLength,
  audioSegment,
  audioTrackCount,
  divideAudio,
  getAudioContext,
  isAudioFile,
  loadAudio,
  renderAudioMix,
  type AudioClip,
  type AudioSegment,
} from './audio';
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

type DropEntry = {
  isFile: boolean;
  isDirectory: boolean;
  name: string;
  file?: (ok: (f: File) => void, fail?: (e: unknown) => void) => void;
  createReader?: () => {
    readEntries: (ok: (entries: DropEntry[]) => void, fail?: (e: unknown) => void) => void;
  };
};
const SUPPORTED_EXT = /\.(lua|luau|json|txt|dat|mp3|wav|ogg|m4a|aac|flac|webm)$/i;
async function readDropEntry(entry: DropEntry, depth = 0): Promise<File[]> {
  if (depth > 3) return [];
  if (entry.isFile && entry.file) {
    if (!SUPPORTED_EXT.test(entry.name)) return [];
    return new Promise((resolve) => {
      entry.file!(
        (f) => resolve([f]),
        () => resolve([]),
      );
    });
  }
  if (entry.isDirectory && entry.createReader) {
    const reader = entry.createReader();
    const all: DropEntry[] = [];
    // readEntries may return batches of <= 100 entries.
    while (true) {
      const batch = await new Promise<DropEntry[]>((resolve) => {
        reader.readEntries(resolve, () => resolve([]));
      });
      if (!batch.length) break;
      all.push(...batch);
    }
    const out: File[] = [];
    for (const child of all) out.push(...(await readDropEntry(child, depth + 1)));
    return out;
  }
  return [];
}
type State = {
  parts: Segment[];
  audioParts: AudioSegment[];
  selected: number[];
  selectedAudio: number | null;
  time: number;
};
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
    [audioParts, setAudioParts] = useState<AudioSegment[]>([]),
    [selected, select] = useState<number[]>([]),
    [selectedAudio, selectAudio] = useState<number | null>(null),
    [time, clock] = useState(0);
  const [busy, loading] = useState(false);
  const [dropZone, setDropZone] = useState<'library' | 'timeline' | null>(null);
  const [library, store] = useState<Clip[]>([]);
  const [audioLibrary, storeAudio] = useState<AudioClip[]>([]);
  const [panel, tab] = useState<'clip' | 'current' | 'library'>('library');
  const [playing, play] = useState(false),
    [playEpoch, bumpPlay] = useState(0),
    [direction, dir] = useState(1),
    [loop, repeat] = useState(true);
  const [blade, setBlade] = useState(false),
    [zoom, scale] = useState(1),
    [follow, track] = useState(true);
  const [markers, setMarkers] = useState<number[]>([]);
  const [rig, setRig] = useState('Auto');
  const [speedDraft, setSpeedDraft] = useState<number | null>(null);
  const [volDraft, setVolDraft] = useState<number | null>(null);
  const [saveName, setSaveName] = useState('Sequence');
  const [saveKeyframes, setSaveKeyframes] = useState(true);
  const [saveMusic, setSaveMusic] = useState(true);
  const [saving, setSaving] = useState(false);
  const [bindings, setBindings] = useState<KeybindMap>(() => loadKeybinds());
  function updateBindings(next: KeybindMap) {
    setBindings(next);
    return saveKeybinds(next);
  }
  const hint = (id: ActionId, label: string) =>
    bindings[id][0] ? `${label} · ${formatCombo(bindings[id][0])}` : label;
  const file = useRef<HTMLInputElement>(null),
    modal = useRef<HTMLDialogElement>(null),
    saveModal = useRef<HTMLDialogElement>(null),
    help = useRef<HTMLDialogElement>(null),
    text = useRef<HTMLTextAreaElement>(null),
    saveInput = useRef<HTMLInputElement>(null);
  const past = useRef<State[]>([]),
    future = useRef<State[]>([]),
    buffer = useRef<Segment[]>([]),
    pendingTrack = useRef<number | null>(null),
    dragDepth = useRef(0),
    audioNodes = useRef<{ node: AudioBufferSourceNode; gain: GainNode }[]>([]),
    timeRef = useRef(0);
  timeRef.current = time;
  const rows = layout(parts),
    audioEnd = audioParts.reduce((m, a) => Math.max(m, round(a.at + audioLength(a))), 0),
    end = Math.max(totalEnd(parts), audioEnd);
  const index = selected[0],
    current = parts[index],
    currentAudio = selectedAudio !== null ? audioParts[selectedAudio] : undefined;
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
  const state: State = { parts, audioParts, selected, selectedAudio, time };
  function seek(t: number) {
    play(false);
    const next = round(Math.min(end, Math.max(0, t)));
    timeRef.current = next;
    clock(next);
  }
  function scrub(t: number) {
    seek(t);
    const row = rows.find((r) => t < r.end) ?? rows.at(-1);
    if (row) {
      select([row.i]);
      selectAudio(null);
    }
  }
  function choose(i: number, t = rows[i].start, extend = false) {
    seek(t);
    tab('clip');
    selectAudio(null);
    select(
      extend && selected.length
        ? rows.filter((r) => r.i >= Math.min(i, index) && r.i <= Math.max(i, index)).map((r) => r.i)
        : [i],
    );
  }
  function chooseAudio(i: number, t = audioParts[i]?.at ?? 0) {
    seek(t);
    tab('clip');
    select([]);
    selectAudio(i);
  }
  function restore(s: State, nextTab?: 'clip' | 'current' | 'library') {
    play(false);
    setParts(s.parts);
    setAudioParts(s.audioParts);
    select(s.selected);
    selectAudio(s.selectedAudio);
    timeRef.current = s.time;
    clock(s.time);
    tab(nextTab ?? (s.parts.length || s.audioParts.length ? 'clip' : 'library'));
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
    const nextEnd = Math.max(totalEnd(list), audioEnd);
    restore(
      {
        parts: list,
        audioParts,
        selected: list.length ? selection : [],
        selectedAudio: list.length ? null : selectedAudio,
        time: round(Math.max(0, Math.min(t ?? next[i]?.start ?? 0, nextEnd))),
      },
      nextTab,
    );
  }
  function commitAudio(
    list: AudioSegment[],
    sel: number | null,
    t?: number,
    nextTab?: 'clip' | 'current' | 'library',
  ) {
    past.current = [...past.current.slice(-59), state];
    future.current = [];
    const nextAudioEnd = list.reduce((m, a) => Math.max(m, round(a.at + audioLength(a))), 0);
    const nextEnd = Math.max(totalEnd(parts), nextAudioEnd);
    restore(
      {
        parts,
        audioParts: list,
        selected: sel !== null ? [] : selected,
        selectedAudio: list.length ? sel : null,
        time: round(Math.max(0, Math.min(t ?? (sel !== null ? list[sel]?.at : time) ?? 0, nextEnd))),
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
    const clips: Clip[] = [];
    const audios: AudioClip[] = [];
    for (const f of files) {
      if (/\.rar$/i.test(f.name)) continue;
      if (isAudioFile(f)) {
        try {
          audios.push(await loadAudio(f));
        } catch {
          // Ignore unreadable audio files.
        }
        continue;
      }
      try {
        clips.push(parse(await f.text(), f.name.replace(/\.[^.]+$/, '')));
      } catch {
        // Ignore invalid files.
      }
    }
    if (audios.length) {
      storeAudio((old) => {
        const seen = new Set(old.map((a) => a.name));
        return [...old, ...audios.filter((a) => mode !== 'library' || !seen.has(a.name))];
      });
    }
    if (clips.length || audios.length) {
      if (mode === 'drop') {
        pendingTrack.current = null;
        scale(1);
        setBlade(false);
        if (clips.length) store((old) => [...old, ...clips]);
        const nextParts = [...parts];
        const baseTrack = parts.length ? trackCount(parts) : 0;
        if (clips.length) {
          nextParts.push(...clips.map((c, n) => segment(c, baseTrack + n, 0)));
        }
        const nextAudio = [...audioParts];
        if (audios.length) {
          const baseAudioTrack = audioTrackCount(audioParts);
          audios.forEach((a, n) => {
            nextAudio.push(audioSegment(a, 0, baseAudioTrack + n));
          });
        }
        past.current = [...past.current.slice(-59), state];
        future.current = [];
        restore(
          {
            parts: nextParts,
            audioParts: nextAudio,
            selected: clips.length ? [parts.length] : [],
            selectedAudio: !clips.length && audios.length ? audioParts.length : null,
            time: 0,
          },
          'library',
        );
        dir(1);
        bumpPlay((n) => n + 1);
        play(true);
      } else if (mode === 'library' && pendingTrack.current === null) {
        if (clips.length) {
          store((old) => {
            const seen = new Set(old.map((c) => c.name));
            return [...old, ...clips.filter((c) => !seen.has(c.name))];
          });
        }
        tab('library');
      } else if (clips.length) {
        add(clips);
      } else if (audios.length) {
        const baseAudioTrack = audioTrackCount(audioParts);
        const nextAudio = [
          ...audioParts,
          ...audios.map((a, n) => audioSegment(a, 0, baseAudioTrack + n)),
        ];
        commitAudio(nextAudio, audioParts.length, 0);
      }
    }
    loading(false);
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
    if (currentAudio && selectedAudio !== null && canSplitAudio) {
      const pair = divideAudio(currentAudio, time - currentAudio.at);
      if (!pair) return;
      commitAudio(
        audioParts.map((a, i) => (i === selectedAudio ? pair[left ? 1 : 0] : a)),
        selectedAudio,
        left ? currentAudio.at : time,
      );
      return;
    }
    if (!active || !canSplit) return;
    const pair = divide(active.part, time - active.start);
    if (!pair) return;
    commit(
      parts.map((p, i) => (i === active.i ? pair[left ? 1 : 0] : p)),
      active.i,
      left ? active.start : time,
    );
  }
  function replaceAudio(i: number, a: AudioSegment) {
    commitAudio(
      audioParts.map((x, n) => (n === i ? a : x)),
      i,
      time,
    );
  }
  function splitAudio(i: number, t = time) {
    const target = audioParts[i];
    if (!target) return;
    const len = audioLength(target);
    if (t <= target.at || t >= target.at + len) return;
    const pair = divideAudio(target, t - target.at);
    if (!pair) return;
    const list = [...audioParts];
    list.splice(i, 1, ...pair);
    commitAudio(list, i + 1, t);
  }
  function placeAudio(i: number, targetAt: number, targetTrack?: number) {
    if (!audioParts[i]) return;
    commitAudio(
      audioParts.map((a, n) =>
        n === i
          ? {
              ...a,
              at: round(Math.max(0, targetAt)),
              ...(targetTrack !== undefined ? { track: Math.max(0, targetTrack) } : {}),
            }
          : a,
      ),
      i,
      time,
    );
  }
  function remove() {
    if (selectedAudio !== null && audioParts[selectedAudio]) {
      const list = audioParts.filter((_, i) => i !== selectedAudio);
      commitAudio(list, list.length ? Math.max(0, selectedAudio - 1) : null);
      return;
    }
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
  }
  const after = (selected.at(-1) ?? parts.length - 1) + 1;
  function duplicate() {
    if (selectedAudio !== null && currentAudio) {
      const copyItem = {
        ...currentAudio,
        track: audioTrackCount(audioParts),
      };
      commitAudio([...audioParts, copyItem], audioParts.length);
      return;
    }
    if (!selected.length) return;
    const nextTrack = trackCount(parts);
    const copies = selected.map((i, n) => {
      const r = rows[i];
      return { ...parts[i], track: nextTrack + n, at: r?.start ?? 0 };
    });
    insert(copies, parts.length, false, true);
  }
  function downloadBlob(blob: Blob, filename: string) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = filename;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  }
  function openSave() {
    if (!end) return;
    setSaveKeyframes(parts.length > 0);
    setSaveMusic(audioParts.length > 0);
    dialog(saveModal.current);
    setTimeout(() => saveInput.current?.select(), 0);
  }
  async function handleSave() {
    if (saving) return;
    const baseName =
      saveName.trim().replace(/[<>:"/\\|?*\x00-\x1f]/g, '_') || 'Sequence';
    const wantKeys = saveKeyframes && parts.length > 0;
    const wantMusic = saveMusic && audioParts.length > 0;
    if (!wantKeys && !wantMusic) return;
    setSaving(true);
    try {
      if (wantKeys && !parts.some((p) => rigOf(p.source) !== rigOf(parts[0].source))) {
        const audioMinStart =
          wantMusic && audioParts.length ? Math.min(...audioParts.map((a) => a.at)) : Infinity;
        const keysMinStart = Math.min(...rows.map((r) => r.start));
        const result = renderSequence(parts, baseName, {
          normalizeStart: keysMinStart <= audioMinStart,
        });
        downloadBlob(new Blob([lua(result)], { type: 'text/plain' }), `${baseName}.lua`);
      }
      if (wantMusic) {
        const mp3 = await renderAudioMix(audioParts, audioEnd);
        downloadBlob(mp3, `${baseName}.mp3`);
      }
      saveModal.current?.close();
    } finally {
      setSaving(false);
    }
  }
  function shuttle(sign: number) {
    if (!end) return;
    if (sign > 0 && timeRef.current >= end - 0.001) {
      timeRef.current = 0;
      clock(0);
    }
    if (sign < 0 && timeRef.current <= 0.001) {
      timeRef.current = end;
      clock(end);
    }
    dir(sign);
    bumpPlay((n) => n + 1);
    play(true);
  }
  function toggle() {
    if (playing) play(false);
    else shuttle(1);
  }
  function step(n: number) {
    seek(time + n / 60);
  }
  function toggleMark(t = time) {
    if (!end) return;
    const clamped = round(Math.max(0, Math.min(end, t)));
    setMarkers((prev) => {
      const hit = prev.findIndex((m) => Math.abs(m - clamped) < 0.025);
      if (hit >= 0) return prev.filter((_, i) => i !== hit);
      return [...prev, clamped].sort((a, b) => a - b);
    });
  }
  function removeMarker(t: number) {
    setMarkers((prev) => prev.filter((m) => Math.abs(m - t) > 0.0001));
  }
  function jump(sign: number) {
    const cuts = [...new Set([...rows.map((r) => r.start), ...markers])].sort((a, b) => a - b);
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
      t = timeRef.current;
    function tick(now: number) {
      t += (direction * Math.max(0, now - last)) / 1000;
      last = now;
      if (direction > 0 ? t >= end : t <= 0) {
        if (loop && end) {
          t = ((t % end) + end) % end;
          timeRef.current = t;
          clock(t);
          bumpPlay((n) => n + 1);
          return;
        } else {
          const stopAt = direction === 1 ? end : 0;
          timeRef.current = stopAt;
          clock(stopAt);
          play(false);
          return;
        }
      }
      timeRef.current = t;
      clock(t);
      id = requestAnimationFrame(tick);
    }
    id = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(id);
  }, [playing, playEpoch, direction, end, loop]);
  useEffect(() => {
    const stopAll = () => {
      for (const { node, gain } of audioNodes.current) {
        try {
          node.stop();
          node.disconnect();
          gain.disconnect();
        } catch {
          // Node already stopped.
        }
      }
      audioNodes.current = [];
    };
    stopAll();
    if (!playing || direction <= 0 || !audioParts.length) return stopAll;
    const ctx = getAudioContext();
    void ctx.resume();
    const now = ctx.currentTime;
    const playhead = timeRef.current;
    const activeNodes: { node: AudioBufferSourceNode; gain: GainNode }[] = [];
    for (const a of audioParts) {
      const segEnd = a.at + audioLength(a);
      if (segEnd <= playhead) continue;
      const node = ctx.createBufferSource();
      node.buffer = a.source.buffer;
      node.playbackRate.value = a.speed;
      const gain = ctx.createGain();
      gain.gain.value = a.volume;
      node.connect(gain);
      gain.connect(ctx.destination);
      if (a.at >= playhead) {
        node.start(now + (a.at - playhead), a.low, a.high - a.low);
      } else {
        const srcOffset = a.low + (playhead - a.at) * a.speed;
        const remaining = a.high - srcOffset;
        if (remaining <= 0) continue;
        node.start(now, srcOffset, remaining);
      }
      activeNodes.push({ node, gain });
    }
    audioNodes.current = activeNodes;
    return stopAll;
  }, [playing, playEpoch, direction, audioParts]);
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
        e.isComposing ||
        modal.current?.open ||
        saveModal.current?.open ||
        help.current?.open ||
        /^(INPUT|TEXTAREA|SELECT)$/.test((e.target as HTMLElement).tagName)
      )
        return;
      const combo = eventToCombo(e);
      if (!combo) return;
      const def = findAction(bindings, combo);
      if (!def) {
        if (e.defaultPrevented) return;
        if (combo === 'escape' && blade) {
          e.preventDefault();
          setBlade(false);
        }
        return;
      }
      if (e.defaultPrevented && def.id !== 'playPause') return;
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
        moveLeft: () =>
          currentAudio && selectedAudio !== null
            ? placeAudio(selectedAudio, Math.max(0, currentAudio.at - 0.1))
            : move(index, index - 1),
        moveRight: () =>
          currentAudio && selectedAudio !== null
            ? placeAudio(selectedAudio, currentAudio.at + 0.1)
            : move(index, index + 1),
        mark: () => toggleMark(),
        split: () =>
          currentAudio && selectedAudio !== null ? splitAudio(selectedAudio) : split(),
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
        export: openSave,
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
        saveModal.current?.open ||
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
        } catch {
          // Ignore non-animation clipboard text.
        }
    }
    function keyup(e: KeyboardEvent) {
      if (
        modal.current?.open ||
        saveModal.current?.open ||
        help.current?.open ||
        /^(INPUT|TEXTAREA|SELECT)$/.test((e.target as HTMLElement).tagName)
      )
        return;
      const combo = eventToCombo(e);
      if (combo && findAction(bindings, combo)?.id === 'playPause') {
        // Prevent focused buttons from firing a duplicate click on Space release.
        e.preventDefault();
      }
    }
    window.addEventListener('keydown', key);
    window.addEventListener('keyup', keyup);
    window.addEventListener('paste', paste);
    return () => {
      window.removeEventListener('keydown', key);
      window.removeEventListener('keyup', keyup);
      window.removeEventListener('paste', paste);
    };
  });
  const single = selected.length === 1 && current;
  const canSplitAudio =
    currentAudio !== undefined &&
    time > currentAudio.at &&
    time < currentAudio.at + audioLength(currentAudio);
  const canSplit = Boolean((active && time > active.start && time < active.end) || canSplitAudio);
  return (
    <main
      className="studio"
      onDragEnter={(e) => {
        if (!e.dataTransfer.types.includes('Files')) return;
        e.preventDefault();
        dragDepth.current += 1;
        const inMedia = e.target instanceof Element && Boolean(e.target.closest('aside'));
        setDropZone(inMedia ? 'library' : 'timeline');
      }}
      onDragOver={(e) => {
        if (!e.dataTransfer.types.includes('Files')) return;
        e.preventDefault();
        const inMedia = e.target instanceof Element && Boolean(e.target.closest('aside'));
        const next = inMedia ? 'library' : 'timeline';
        if (dropZone !== next) setDropZone(next);
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
          dragDepth.current = 0;
          setDropZone(null);
          return;
        }
        dragDepth.current = Math.max(0, dragDepth.current - 1);
        if (dragDepth.current === 0) setDropZone(null);
      }}
      onDrop={(e) => {
        e.preventDefault();
        const inMedia = e.target instanceof Element && Boolean(e.target.closest('aside'));
        dragDepth.current = 0;
        setDropZone(null);
        pendingTrack.current = null;
        const mode = inMedia ? 'library' : 'drop';
        // Capture DataTransfer entries synchronously before any await.
        const entries = Array.from(e.dataTransfer.items ?? [])
          .map(
            (item) =>
              (item as unknown as { webkitGetAsEntry?: () => DropEntry | null })
                .webkitGetAsEntry?.() ?? null,
          )
          .filter((x): x is DropEntry => x !== null);
        if (entries.some((en) => en.isDirectory)) {
          void (async () => {
            const collected: File[] = [];
            for (const en of entries) collected.push(...(await readDropEntry(en)));
            if (collected.length) void importFiles(collected, mode);
          })();
        } else {
          void importFiles([...e.dataTransfer.files], mode);
        }
      }}
      onFocusCapture={(e) => {
        if (e.target.tagName === 'INPUT') play(false);
      }}
    >
      {dropZone && (
        <div className="drop-overlay" aria-hidden="true">
          <div className="drop-pill">
            <Plus />
            <span>
              {dropZone === 'library' ? 'Drop to add to Media' : 'Drop to add layer'}
            </span>
          </div>
        </div>
      )}
      <input
        ref={file}
        type="file"
        multiple
        hidden
        accept=".lua,.luau,.json,.txt,.dat,.mp3,.wav,.ogg,.m4a,.aac,.flac,.webm,audio/*"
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
            <button className="primary" disabled={!end} onClick={openSave}>
              Save as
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
          <nav aria-label="Inspector tabs">
            <button
              className={`rail-text${panel === 'library' ? ' on' : ''}`}
              onClick={() => tab('library')}
            >
              Media
            </button>
            <button
              className={`rail-text${panel === 'current' ? ' on' : ''}`}
              onClick={() => tab('current')}
            >
              Chosen
            </button>
            <button
              className={`rail-text${panel === 'clip' ? ' on' : ''}`}
              onClick={() => tab('clip')}
            >
              Speed
            </button>
          </nav>
          <div className="inspector">
            {panel === 'library' ? (
              <div className="clip-list">
                {library.map((c, i) => {
                  const r = rigOf(c);
                  return (
                    <button
                      className="media"
                      key={`k-${i}`}
                      onClick={() => {
                        const nextTrack = parts.length ? trackCount(parts) : 0;
                        selectAudio(null);
                        insert([segment(c, nextTrack, 0)], parts.length, false, false, 'library');
                      }}
                    >
                      <div className="media-left">
                        <b>{c.name}</b>
                        <div className="media-sub">
                          <span className={`media-rig ${r.toLowerCase()}`}>{r}</span>
                          <small>{c.keys.length} keys</small>
                        </div>
                      </div>
                      <span className="media-dur">{limit(c).toFixed(2)}s</span>
                    </button>
                  );
                })}
                {audioLibrary.map((a) => (
                  <button
                    className="media"
                    key={`a-${a.id}`}
                    onClick={() => {
                      const nextAudio = [
                        ...audioParts,
                        audioSegment(a, 0, audioTrackCount(audioParts)),
                      ];
                      commitAudio(nextAudio, audioParts.length, 0, 'library');
                    }}
                  >
                    <div className="media-left">
                      <b>{a.name}</b>
                      <div className="media-sub">
                        <span className="media-rig audio">AUDIO</span>
                        <small>{a.duration.toFixed(2)}s</small>
                      </div>
                    </div>
                    <span className="media-dur">{a.duration.toFixed(2)}s</span>
                  </button>
                ))}
              </div>
            ) : panel === 'current' ? null : currentAudio && selectedAudio !== null ? (
              <section key={`audio-${selectedAudio}`} className="clip-panel">
                <div className="speed-card">
                  <div className="speed-hero">
                    <Field
                      compact
                      value={speedDraft ?? currentAudio.speed}
                      change={(v) => {
                        setSpeedDraft(null);
                        replaceAudio(selectedAudio, {
                          ...currentAudio,
                          speed: Math.max(0.25, Math.min(4, v)),
                        });
                      }}
                    />
                    <button
                      className={`speed-reset${currentAudio.speed !== 1 ? ' show' : ''}`}
                      title="Reset speed"
                      disabled={currentAudio.speed === 1}
                      onClick={() => {
                        setSpeedDraft(null);
                        replaceAudio(selectedAudio, { ...currentAudio, speed: 1 });
                      }}
                    >
                      <RotateCcw />
                    </button>
                  </div>
                  <GlassSlider
                    className="speed-slider"
                    label="Audio speed"
                    min={-2}
                    max={2}
                    step={0.05}
                    dots={[0.25, 0.5, 0.75]}
                    value={Math.max(-2, Math.min(2, Math.log2(speedDraft ?? currentAudio.speed)))}
                    onChange={(logVal) => {
                      const raw = 2 ** logVal;
                      setSpeedDraft(Math.round(raw * 20) / 20);
                    }}
                    onCommit={(logVal) => {
                      const next = Math.round(2 ** logVal * 20) / 20;
                      setSpeedDraft(null);
                      if (next !== currentAudio.speed)
                        replaceAudio(selectedAudio, { ...currentAudio, speed: next });
                    }}
                  />
                  <div className="rates-grid" role="group" aria-label="Speed presets">
                    {[0.25, 0.5, 1, 1.5, 2, 4].map((v) => (
                      <button
                        key={v}
                        className={(speedDraft ?? currentAudio.speed) === v ? 'on' : ''}
                        onClick={() => {
                          setSpeedDraft(null);
                          replaceAudio(selectedAudio, { ...currentAudio, speed: v });
                        }}
                      >
                        {v}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="vol-card">
                  <div className="vol-head">
                    <span>Volume</span>
                    <b>{Math.round((volDraft ?? currentAudio.volume) * 100)}%</b>
                  </div>
                  <GlassSlider
                    className="vol-slider"
                    label="Volume"
                    min={0}
                    max={1.5}
                    step={0.02}
                    dots={[0.33, 0.66]}
                    value={volDraft ?? currentAudio.volume}
                    onChange={(v) => setVolDraft(v)}
                    onCommit={(v) => {
                      setVolDraft(null);
                      replaceAudio(selectedAudio, { ...currentAudio, volume: round(v) });
                    }}
                  />
                </div>
              </section>
            ) : single ? (
              <section key={index} className="clip-panel">
                <div className="speed-card">
                  <div className="speed-hero">
                    <Field
                      compact
                      value={speedDraft ?? current.speed}
                      change={(v) => {
                        setSpeedDraft(null);
                        const speed = Math.max(0.1, Math.min(10, v));
                        replace(index, {
                          ...current,
                          speed,
                          ...(current.autoBlend === undefined && speed > 1
                            ? { autoBlend: true }
                            : {}),
                        });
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
                      if (next !== current.speed)
                        replace(index, {
                          ...current,
                          speed: next,
                          ...(current.autoBlend === undefined && next > 1
                            ? { autoBlend: true }
                            : {}),
                        });
                    }}
                  />
                  <div className="rates-grid" role="group" aria-label="Speed presets">
                    {[0.25, 0.5, 1, 1.5, 2, 4].map((v) => (
                      <button
                        key={v}
                        className={(speedDraft ?? current.speed) === v ? 'on' : ''}
                        onClick={() => {
                          setSpeedDraft(null);
                          replace(index, {
                            ...current,
                            speed: v,
                            ...(current.autoBlend === undefined && v > 1
                              ? { autoBlend: true }
                              : {}),
                          });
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
                <button
                  type="button"
                  role="switch"
                  aria-checked={Boolean(current.autoBlend)}
                  className={`blend-toggle${current.autoBlend ? ' on' : ''}`}
                  onClick={() =>
                    replace(index, { ...current, autoBlend: !current.autoBlend })
                  }
                >
                  <span>Auto blend</span>
                  <span className="switch-track" aria-hidden="true">
                    <span className="switch-thumb" />
                  </span>
                </button>
              </section>
            ) : selected.length > 0 ? (
              <div className="multi">
                {selected.length + ' clips selected'}
                <button className="soft" onClick={remove}>
                  <Trash2 />
                  Delete selected
                </button>
              </div>
            ) : null}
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
          <button
            title={hint('split', 'Split')}
            disabled={!canSplit}
            onClick={() =>
              currentAudio && selectedAudio !== null ? splitAudio(selectedAudio) : split()
            }
          >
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
          <button
            title={hint('duplicate', 'Duplicate')}
            disabled={!current && !currentAudio}
            onClick={duplicate}
          >
            <Copy />
          </button>
          <button
            title={hint('delete', 'Delete')}
            disabled={!current && !currentAudio}
            onClick={remove}
          >
            <Trash2 />
          </button>
          <span aria-hidden="true" className="divider" />
          <button
            title={hint('moveLeft', 'Move earlier')}
            disabled={(!single || index === 0) && !currentAudio}
            onClick={() =>
              currentAudio && selectedAudio !== null
                ? placeAudio(selectedAudio, Math.max(0, currentAudio.at - 0.1))
                : move(index, index - 1)
            }
          >
            <ArrowLeft />
          </button>
          <button
            title={hint('moveRight', 'Move later')}
            disabled={(!single || index === parts.length - 1) && !currentAudio}
            onClick={() =>
              currentAudio && selectedAudio !== null
                ? placeAudio(selectedAudio, currentAudio.at + 0.1)
                : move(index, index + 1)
            }
          >
            <ArrowRight />
          </button>
          <span aria-hidden="true" className="divider" />
          <button
            title={hint('mark', 'Mark')}
            className={markers.some((m) => Math.abs(m - time) < 0.025) ? 'on' : ''}
            disabled={!end}
            onClick={() => toggleMark()}
          >
            <Bookmark />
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
          {...{
            parts,
            audioParts,
            time,
            selected,
            selectedAudio,
            zoom,
            blade,
            markers,
            choose,
            chooseAudio,
            split,
            splitAudio,
            place,
            placeAudio,
          }}
          removeMarker={removeMarker}
          trim={replace}
          trimAudio={replaceAudio}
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
      <dialog ref={saveModal} className="save-dialog">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void handleSave();
          }}
        >
          <input
            ref={saveInput}
            type="text"
            className="save-name"
            value={saveName}
            placeholder="File name"
            aria-label="File name"
            onChange={(e) => setSaveName(e.target.value)}
          />
          <div className="save-options" role="group" aria-label="Save options">
            <button
              type="button"
              className={saveKeyframes && parts.length > 0 ? 'on' : ''}
              disabled={!parts.length}
              onClick={() => setSaveKeyframes((v) => !v)}
            >
              Keyframes
            </button>
            <button
              type="button"
              className={saveMusic && audioParts.length > 0 ? 'on' : ''}
              disabled={!audioParts.length}
              onClick={() => setSaveMusic((v) => !v)}
            >
              Music
            </button>
          </div>
          <div className="dialog-actions">
            <button type="button" className="soft" onClick={() => saveModal.current?.close()}>
              Cancel
            </button>
            <button
              className="primary"
              disabled={
                saving ||
                !((saveKeyframes && parts.length > 0) || (saveMusic && audioParts.length > 0))
              }
            >
              {saving ? 'Saving…' : 'Save'}
            </button>
          </div>
        </form>
      </dialog>
      <KeybindDialog dialogRef={help} bindings={bindings} onChange={updateBindings} />
    </main>
  );
}
