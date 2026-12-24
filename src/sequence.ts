import { round, sample, slice, type Clip, type Key, type Pose } from './motion.ts';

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
export function sampleLayers(parts: Segment[], time: number) {
  const rows = layout(parts);
  if (!rows.length) return {};
  const active = rows
    .filter((r) => time >= r.start && time <= r.end)
    .sort((a, b) => a.track - b.track);
  if (!active.length) {
    const fallback = [...rows].sort((a, b) => Math.abs(time - a.end) - Math.abs(time - b.end))[0];
    return sample(fallback.part.source.keys, sourceTime(fallback.part, time - fallback.start));
  }
  const merged: Pose = {};
  for (const r of active) {
    Object.assign(merged, sample(r.part.source.keys, sourceTime(r.part, time - r.start)));
  }
  return merged;
}
export function renderSequence(parts: Segment[], name: string): Clip {
  if (!isLayered(parts)) {
    const keys: Key[] = [];
    for (const { part: s, start, end } of layout(parts)) {
      const section = slice(s.source.keys, s.low, s.high);
      if (s.reverse) section.reverse();
      // Keep the outgoing pose until the cut, even for players that interpolate across keys.
      const last = keys.at(-1);
      if (last && last.t === start) {
        const incoming = sample(s.source.keys, sourceTime(s, 0));
        if (
          JSON.stringify(last.p) === JSON.stringify(incoming) ||
          (keys.at(-2)?.t ?? -1) >= round(start - 0.000001)
        )
          keys.pop();
        else last.t = round(start - 0.000001);
      }
      section.forEach(({ t, p }, i) => {
        const time =
          i === section.length - 1
            ? end
            : round(start + (s.reverse ? s.high - s.low - t : t) / s.speed);
        if (keys.at(-1)?.t === time) keys.pop();
        keys.push({ t: time, p });
      });
    }
    return { name, keys };
  }
  const stamps = new Set<number>();
  for (const r of layout(parts)) {
    const s = r.part;
    const section = slice(s.source.keys, s.low, s.high);
    if (s.reverse) section.reverse();
    section.forEach(({ t }, i) => {
      const time =
        i === section.length - 1
          ? r.end
          : round(r.start + (s.reverse ? s.high - s.low - t : t) / s.speed);
      stamps.add(time);
    });
  }
  const sorted = [...stamps].sort((a, b) => a - b);
  return { name, keys: sorted.map((t) => ({ t, p: sampleLayers(parts, t) })) };
}
