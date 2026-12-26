import {
  blendPoses,
  round,
  sample,
  type Clip,
  type Key,
  type Pose,
} from './motion.ts';

export type Segment = {
  source: Clip;
  name: string;
  low: number;
  high: number;
  speed: number;
  reverse: boolean;
  autoBlend?: boolean;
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
const BLEND_STEP = 1 / 60;
// Quintic smootherstep and its exact antiderivative on [0, 1].
const smootherstep = (u: number) => {
  const t = Math.max(0, Math.min(1, u));
  return t * t * t * (t * (t * 6 - 15) + 10);
};
const smootherIntegral = (u: number) => {
  const t = Math.max(0, Math.min(1, u));
  return t * t * t * t * (t * (t - 3) + 2.5);
};
function rampFraction(s: Segment) {
  const len = lengthOf(s);
  return Math.min(0.35, Math.max(0.15, 0.5 / Math.max(0.5, len)));
}
function rampIntegral(u: number, f: number) {
  if (u <= 0) return 0;
  if (u >= 1) return 1 - f;
  if (u <= f) return f * smootherIntegral(u / f);
  if (u <= 1 - f) return 0.5 * f + (u - f);
  return 0.5 * f + (1 - 2 * f) + f * (0.5 - smootherIntegral((1 - u) / f));
}
// C2-continuous speed ramp: starts and ends smoothly (1x for fast clips) while keeping exact clip duration.
function speedRampProgress(s: Segment, u: number) {
  if (u <= 0) return 0;
  if (u >= 1) return 1;
  const v = s.speed;
  const f = rampFraction(s);
  let v0: number;
  if (v > 1) {
    v0 = 1;
  } else if (v === 1) {
    v0 = 0.35;
  } else {
    const vMin = Math.max(0.05, v * 0.25);
    v0 = Math.min(1, v + (v - vMin) * ((1 - f) / f));
  }
  const vPeak = v0 + (v - v0) / (1 - f);
  return Math.max(0, Math.min(1, (v0 * u + (vPeak - v0) * rampIntegral(u, f)) / v));
}
export function sourceTime(s: Segment, t: number) {
  const span = s.high - s.low;
  const len = lengthOf(s);
  const delta =
    s.autoBlend && len > 0.002
      ? span * speedRampProgress(s, Math.max(0, Math.min(1, t / len)))
      : Math.max(0, Math.min(span, t * s.speed));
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
export function autoBlendDuration(s: Segment) {
  if (!s.autoBlend) return 0;
  const len = lengthOf(s);
  if (len <= 0.002) return 0;
  return round(len * rampFraction(s));
}
type Row = ReturnType<typeof layout>[number];
function sortActive(active: Row[]) {
  return active.sort((a, b) => a.track - b.track || a.i - b.i);
}
function sampleRow(r: Row, time: number): Pose {
  return sample(r.part.source.keys, sourceTime(r.part, time - r.start));
}
function activeAt(rows: Row[], time: number): Row[] {
  const halfOpen = rows.filter((r) => time >= r.start && time < r.end);
  return sortActive(halfOpen.length ? halfOpen : rows.filter((r) => time >= r.start && time <= r.end));
}
function mergeRows(active: Row[], time: number): Pose {
  const merged: Pose = {};
  for (let idx = 0; idx < active.length; idx++) {
    const r = active[idx];
    let pose = sampleRow(r, time);
    if (idx > 0 && r.part.autoBlend) {
      const d = Math.min(lengthOf(r.part) * 0.4, 0.35);
      const inEdge = time - r.start;
      const outEdge = r.end - time;
      if (d > 0.002 && (inEdge < d || outEdge < d)) {
        const w = inEdge < d ? smootherstep(inEdge / d) : smootherstep(outEdge / d);
        pose = blendPoses(merged, pose, w);
      }
    }
    Object.assign(merged, pose);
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
  const active = activeAt(rows, time);
  if (!active.length) return sampleRow(gapFallback(rows, time), time);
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
  const stamps = new Set<number>();
  for (const r of rows) {
    const s = r.part;
    stamps.add(r.start);
    stamps.add(r.end);
    if (s.autoBlend) {
      // Sample smooth uniform 60fps steps so the speed ramp curve exports faithfully to Roblox.
      for (let t = r.start + BLEND_STEP; t < r.end - 0.002; t += BLEND_STEP) {
        stamps.add(round(t));
      }
    } else {
      for (const key of s.source.keys) {
        if (key.t <= s.low || key.t >= s.high) continue;
        stamps.add(round(r.start + (s.reverse ? s.high - key.t : key.t - s.low) / s.speed));
      }
    }
  }
  const sorted = [...stamps].sort((a, b) => a - b);
  const keys: Key[] = [];
  for (const rawT of sorted) {
    const t = round(Math.max(0, rawT - minStart));
    const active = activeAt(rows, rawT);
    const p = active.length ? mergeRows(active, rawT) : sampleRow(gapFallback(rows, rawT), rawT);
    if (keys.length && t <= keys[keys.length - 1].t) {
      keys[keys.length - 1] = { t: keys[keys.length - 1].t, p };
    } else {
      keys.push({ t, p });
    }
  }
  return { name, keys };
}
