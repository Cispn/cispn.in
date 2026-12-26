import {
  blendPoses,
  posesEqual,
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
const BLEND_STEP = 1 / 60;
const TOUCH_EPS = 0.002;
// C2-continuous quintic smootherstep (zero velocity and acceleration at both ends).
const smootherstep = (u: number) => {
  const t = Math.max(0, Math.min(1, u));
  return t * t * t * (t * (t * 6 - 15) + 10);
};
function rawHalfSpan(s: Segment) {
  const len = lengthOf(s);
  if (len <= 0.002) return 0;
  const base = 0.28 / Math.max(1, Math.pow(s.speed, 0.25));
  return round(Math.min(len * 0.35, Math.max(0.14, Math.min(0.32, base))));
}
function layerBlendSpan(s: Segment) {
  const len = lengthOf(s);
  if (len <= 0.002) return 0;
  const base = 0.38 / Math.max(1, Math.pow(s.speed, 0.25));
  return round(Math.min(len * 0.4, Math.max(0.18, Math.min(0.42, base))));
}
export function autoBlendDuration(s: Segment) {
  return s.autoBlend ? rawHalfSpan(s) : 0;
}
type Row = ReturnType<typeof layout>[number];
function sortActive(active: Row[]) {
  return active.sort((a, b) => a.track - b.track || a.i - b.i);
}
function sampleRow(r: Row, time: number): Pose {
  return sample(r.part.source.keys, sourceTime(r.part, time - r.start));
}
type BlendWin = {
  dur: number;
  total: number;
  offset: number;
  target: Pose;
};
function edgeBlends(rows: Row[], r: Row): { inWin: BlendWin | null; outWin: BlendWin | null } {
  const touchingPrev = rows
    .filter((o) => o.i !== r.i && Math.abs(o.end - r.start) <= TOUCH_EPS && o.start < r.start)
    .sort((a, b) => b.track - a.track || b.i - a.i)[0];
  const gapPrev = !touchingPrev
    ? rows
        .filter((o) => o.i !== r.i && o.end < r.start - TOUCH_EPS)
        .sort((a, b) => b.end - a.end || b.track - a.track || b.i - a.i)[0]
    : undefined;
  const touchingNext = rows
    .filter((o) => o.i !== r.i && Math.abs(o.start - r.end) <= TOUCH_EPS && o.end > r.end)
    .sort((a, b) => b.track - a.track || b.i - a.i)[0];
  const first = [...rows].sort((a, b) => a.start - b.start || a.track - b.track || a.i - b.i)[0];
  const last = [...rows].sort((a, b) => b.end - a.end || b.track - a.track || b.i - a.i)[0];

  let inWin: BlendWin | null = null;
  if (touchingPrev && (r.part.autoBlend || touchingPrev.part.autoBlend)) {
    const dHalf = Math.min(rawHalfSpan(touchingPrev.part), rawHalfSpan(r.part));
    if (dHalf > 0.002) {
      inWin = {
        dur: dHalf,
        total: dHalf * 2,
        offset: dHalf,
        target: sampleRow(touchingPrev, touchingPrev.end),
      };
    }
  } else if (!touchingPrev && !gapPrev && last) {
    if (last.i === r.i ? r.part.autoBlend : r.part.autoBlend || last.part.autoBlend) {
      const dHalf = Math.min(rawHalfSpan(last.part), rawHalfSpan(r.part));
      if (dHalf > 0.002) {
        inWin = {
          dur: dHalf,
          total: dHalf * 2,
          offset: dHalf,
          target: sampleRow(last, last.end),
        };
      }
    }
  } else if (gapPrev && r.part.autoBlend) {
    const d = layerBlendSpan(r.part);
    if (d > 0.002) {
      inWin = {
        dur: d,
        total: d,
        offset: 0,
        target: sampleRow(gapPrev, gapPrev.end),
      };
    }
  }

  let outWin: BlendWin | null = null;
  if (touchingNext && (r.part.autoBlend || touchingNext.part.autoBlend)) {
    const dHalf = Math.min(rawHalfSpan(r.part), rawHalfSpan(touchingNext.part));
    if (dHalf > 0.002) {
      outWin = {
        dur: dHalf,
        total: dHalf * 2,
        offset: 0,
        target: sampleRow(touchingNext, touchingNext.start),
      };
    }
  } else if (!touchingNext && first) {
    if (first.i === r.i ? r.part.autoBlend : r.part.autoBlend || first.part.autoBlend) {
      const dHalf = Math.min(rawHalfSpan(r.part), rawHalfSpan(first.part));
      if (dHalf > 0.002) {
        outWin = {
          dur: dHalf,
          total: dHalf * 2,
          offset: 0,
          target: sampleRow(first, first.start),
        };
      }
    }
  }

  return { inWin, outWin };
}
function mergeRows(active: Row[], rows: Row[], time: number): Pose {
  const merged: Pose = {};
  for (let idx = 0; idx < active.length; idx++) {
    const r = active[idx];
    let pose = sampleRow(r, time);
    if (idx > 0) {
      if (r.part.autoBlend) {
        const d = layerBlendSpan(r.part);
        const inEdge = time - r.start;
        const outEdge = r.end - time;
        if (d > 0 && (inEdge < d || outEdge < d)) {
          const w = inEdge < d ? smootherstep(inEdge / d) : smootherstep(outEdge / d);
          pose = blendPoses(merged, pose, w);
        }
      }
    } else {
      const { inWin, outWin } = edgeBlends(rows, r);
      const inEdge = time - r.start;
      const outEdge = r.end - time;
      if (inWin && inEdge < inWin.dur) {
        pose = blendPoses(inWin.target, pose, smootherstep((inWin.offset + inEdge) / inWin.total));
      } else if (outWin && outEdge < outWin.dur) {
        const u = (outWin.dur - outEdge) / outWin.total;
        pose = blendPoses(pose, outWin.target, smootherstep(u));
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
  const active = sortActive(rows.filter((r) => time >= r.start && time <= r.end));
  if (!active.length) {
    const fallback = gapFallback(rows, time);
    return sampleRow(fallback, time);
  }
  return mergeRows(active, rows, time);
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
  const addWindowStamps = (stamps: Set<number>, b0: number, b1: number, w0: number, w1: number) => {
    const s = Math.max(b0, w0);
    const e = Math.min(b1, w1);
    if (e <= s) return;
    if (s > b0 && s < b1) stamps.add(round(s));
    if (e > b0 && e < b1) stamps.add(round(e));
    for (let t = s + BLEND_STEP; t < e - 0.002; t += BLEND_STEP) stamps.add(round(t));
  };
  const out: Key[] = [];
  for (let k = 0; k < boundaries.length - 1; k++) {
    const b0 = boundaries[k];
    const b1 = boundaries[k + 1];
    if (b1 <= b0) continue;
    const active = sortActive(rows.filter((r) => r.start <= b0 && r.end >= b1));
    let segKeys: Key[];
    if (!active.length) {
      const fallback = gapFallback(rows, b0);
      const holdPose = sampleRow(fallback, b0);
      segKeys = [
        { t: b0, p: holdPose },
        { t: b1, p: holdPose },
      ];
    } else {
      const stamps = new Set<number>([b0, b1]);
      for (let idx = 0; idx < active.length; idx++) {
        const r = active[idx];
        const s = r.part;
        for (const key of s.source.keys) {
          if (key.t <= s.low || key.t >= s.high) continue;
          const mapped = round(
            r.start + (s.reverse ? s.high - key.t : key.t - s.low) / s.speed,
          );
          if (mapped > b0 && mapped < b1) stamps.add(mapped);
        }
        // Sample uniform 60fps steps inside every active blend window (including yielding neighbors).
        if (idx > 0) {
          if (s.autoBlend) {
            const d = layerBlendSpan(s);
            if (d > 0) {
              addWindowStamps(stamps, b0, b1, r.start, r.start + d);
              addWindowStamps(stamps, b0, b1, r.end - d, r.end);
            }
          }
        } else {
          const { inWin, outWin } = edgeBlends(rows, r);
          if (inWin) addWindowStamps(stamps, b0, b1, r.start, r.start + inWin.dur);
          if (outWin) addWindowStamps(stamps, b0, b1, r.end - outWin.dur, r.end);
        }
      }
      segKeys = [...stamps]
        .sort((a, b) => a - b)
        .map((t) => ({ t, p: mergeRows(active, rows, t) }));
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
