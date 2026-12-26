import { posesEqual, round, sample, type Clip, type Key, type Pose } from './motion.ts';

export type Segment = {
  source: Clip;
  name: string;
  low: number;
  high: number;
  speed: number;
  reverse: boolean;
  track?: number;
  at?: number;
};
export const lengthOf = (s: Segment) => round((s.high - s.low) / s.speed);
export const limit = (source: Clip) => source.keys.at(-1)!.t || 1;
export const segment = (source: Clip, track?: number, at?: number): Segment => ({
  source,
  name: source.name,
  low: 0,
  high: limit(source),
  speed: 1,
  reverse: false,
  ...(track !== undefined ? { track } : {}),
  ...(at !== undefined ? { at: round(Math.max(0, at)) } : {}),
});
export function rigOf(source: Clip) {
  const p = source.keys[0].p;
  return p.UpperTorso || p.LowerTorso || p.RightUpperArm ? 'R15' : 'R6';
}
export function isLayered(parts: Segment[]) {
  return parts.some((p) => p.at !== undefined || (p.track ?? 0) > 0);
}
export function trackCount(parts: Segment[]) {
  return parts.length ? Math.max(...parts.map((p) => Math.max(0, p.track ?? 0))) + 1 : 0;
}
export function layout(parts: Segment[]) {
  const cursors = new Map<number, number>();
  return parts.map((part, i) => {
    const track = Math.max(0, part.track ?? 0);
    const start = part.at !== undefined ? round(Math.max(0, part.at)) : (cursors.get(track) ?? 0);
    const end = round(start + lengthOf(part));
    if (part.at === undefined) cursors.set(track, end);
    else cursors.set(track, Math.max(cursors.get(track) ?? 0, end));
    return { part, i, start, end, track };
  });
}
export function totalEnd(parts: Segment[]) {
  return layout(parts).reduce((m, r) => Math.max(m, r.end), 0);
}
export function sourceTime(s: Segment, t: number) {
  const delta = Math.max(0, Math.min(s.high - s.low, t * s.speed));
  return round(s.reverse ? s.high - delta : s.low + delta);
}
export function divide(s: Segment, t: number) {
  const point = sourceTime(s, t);
  if (point <= s.low || point >= s.high) return null;
  const meta = s.track !== undefined ? { track: s.track } : {};
  const leftBase = { ...s, high: point, ...meta };
  const rightBase = { ...s, low: point, ...meta };
  if (s.at !== undefined) {
    if (s.reverse) {
      return [
        { ...rightBase, at: s.at },
        { ...leftBase, at: round(s.at + t) },
      ];
    }
    return [
      { ...leftBase, at: s.at },
      { ...rightBase, at: round(s.at + t) },
    ];
  }
  return s.reverse ? [rightBase, leftBase] : [leftBase, rightBase];
}
export function trimEdge(s: Segment, left: boolean, delta: number) {
  const low = left !== s.reverse;
  const change = delta * s.speed * (s.reverse ? -1 : 1);
  const min = Math.min(0.001 * s.speed, s.high - s.low);
  const next = low
    ? { ...s, low: round(Math.max(0, Math.min(s.high - min, s.low + change))) }
    : { ...s, high: round(Math.min(limit(s.source), Math.max(s.low + min, s.high + change))) };
  if (left && s.at !== undefined) {
    const shift = lengthOf(s) - lengthOf(next);
    return { ...next, at: round(Math.max(0, s.at + shift)) };
  }
  return next;
}
const CUT_EPS = 0.001;
type Row = ReturnType<typeof layout>[number];
function sortActive(active: Row[]) {
  return active.sort((a, b) => a.track - b.track || a.i - b.i);
}
function mergeRows(active: Row[], time: number): Pose {
  const merged: Pose = {};
  for (const r of active) {
    Object.assign(merged, sample(r.part.source.keys, sourceTime(r.part, time - r.start)));
  }
  return merged;
}
function gapFallback(rows: Row[], time: number): Row {
  const ended = rows
    .filter((r) => r.end <= time)
    .sort((a, b) => b.end - a.end || b.track - a.track || b.i - a.i);
  if (ended.length) return ended[0];
  return [...rows].sort((a, b) => a.start - b.start || b.track - a.track || b.i - a.i)[0];
}
export function sampleLayers(parts: Segment[], time: number) {
  const rows = layout(parts);
  if (!rows.length) return {};
  const active = sortActive(rows.filter((r) => time >= r.start && time <= r.end));
  if (!active.length) {
    const fallback = gapFallback(rows, time);
    return sample(fallback.part.source.keys, sourceTime(fallback.part, time - fallback.start));
  }
  return mergeRows(active, time);
}
export function renderSequence(
  parts: Segment[],
  name: string,
  opts?: { normalizeStart?: boolean },
): Clip {
  const rows = layout(parts);
  if (!rows.length) return { name, keys: [] };
  const normalize = opts?.normalizeStart !== false;
  const minStart = normalize ? Math.min(...rows.map((r) => r.start)) : 0;
  const boundaries = [...new Set(rows.flatMap((r) => [r.start, r.end]))].sort((a, b) => a - b);
  if (boundaries.length < 2) {
    const t = boundaries[0];
    return { name, keys: [{ t: round(Math.max(0, t - minStart)), p: sampleLayers(parts, t) }] };
  }
  const out: Key[] = [];
  for (let k = 0; k < boundaries.length - 1; k++) {
    const b0 = boundaries[k];
    const b1 = boundaries[k + 1];
    if (b1 <= b0) continue;
    const active = sortActive(rows.filter((r) => r.start <= b0 && r.end >= b1));
    let segKeys: Key[];
    if (!active.length) {
      const fallback = gapFallback(rows, b0);
      const holdPose = sample(
        fallback.part.source.keys,
        sourceTime(fallback.part, b0 - fallback.start),
      );
      segKeys = [
        { t: b0, p: holdPose },
        { t: b1, p: holdPose },
      ];
    } else {
      const stamps = new Set<number>([b0, b1]);
      for (const r of active) {
        const s = r.part;
        for (const key of s.source.keys) {
          if (key.t <= s.low || key.t >= s.high) continue;
          const mapped = round(
            r.start + (s.reverse ? s.high - key.t : key.t - s.low) / s.speed,
          );
          if (mapped > b0 && mapped < b1) stamps.add(mapped);
        }
      }
      segKeys = [...stamps]
        .sort((a, b) => a - b)
        .map((t) => ({ t, p: mergeRows(active, t) }));
    }
    const last = out.at(-1);
    if (!last) {
      out.push(...segKeys);
      continue;
    }
    const first = segKeys[0];
    if (posesEqual(last.p, first.p)) {
      out.push(...segKeys.slice(1));
      continue;
    }
    // Keep the outgoing pose right up to the cut so interpolating players snap cleanly.
    const prevT = out.length >= 2 ? out[out.length - 2].t : -1;
    const holdT = round(b0 - CUT_EPS);
    if (holdT > prevT) {
      last.t = holdT;
    } else {
      const mid = round((prevT + b0) / 2);
      if (mid > prevT && mid < b0) last.t = mid;
      else out.pop();
    }
    out.push(...segKeys);
  }
  const keys: Key[] = [];
  for (const k of out) {
    const t = round(Math.max(0, k.t - minStart));
    if (keys.length && t <= keys[keys.length - 1].t) {
      keys[keys.length - 1] = { t: keys[keys.length - 1].t, p: k.p };
    } else {
      keys.push({ t, p: k.p });
    }
  }
  return { name, keys };
}
