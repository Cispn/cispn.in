import { round, sample, slice, type Clip, type Key } from './motion.ts';

export type Segment = {
  source: Clip;
  name: string;
  low: number;
  high: number;
  speed: number;
  reverse: boolean;
};
export const lengthOf = (s: Segment) => round((s.high - s.low) / s.speed);
export const limit = (source: Clip) => source.keys.at(-1)!.t || 1;
export const segment = (source: Clip): Segment => ({
  source,
  name: source.name,
  low: 0,
  high: limit(source),
  speed: 1,
  reverse: false,
});
export function rigOf(source: Clip) {
  const p = source.keys[0].p;
  return p.UpperTorso || p.LowerTorso || p.RightUpperArm ? 'R15' : 'R6';
}
export function layout(parts: Segment[]) {
  let end = 0;
  return parts.map((part, i) => {
    const start = end;
    end = round(start + lengthOf(part));
    return { part, i, start, end };
  });
}
export function sourceTime(s: Segment, t: number) {
  const delta = Math.max(0, Math.min(s.high - s.low, t * s.speed));
  return round(s.reverse ? s.high - delta : s.low + delta);
}
export function divide(s: Segment, t: number) {
  const point = sourceTime(s, t);
  if (point <= s.low || point >= s.high) return null;
  const left = { ...s, high: point },
    right = { ...s, low: point };
  return s.reverse ? [right, left] : [left, right];
}
export function trimEdge(s: Segment, left: boolean, delta: number) {
  const low = left !== s.reverse;
  const change = delta * s.speed * (s.reverse ? -1 : 1);
  const min = Math.min(0.001 * s.speed, s.high - s.low);
  return low
    ? { ...s, low: round(Math.max(0, Math.min(s.high - min, s.low + change))) }
    : { ...s, high: round(Math.min(limit(s.source), Math.max(s.low + min, s.high + change))) };
}
export function renderSequence(parts: Segment[], name: string): Clip {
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
