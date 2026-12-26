import { Euler, Matrix4, Quaternion } from 'three';

export type Pose = Record<string, number[]>;
export type Key = { t: number; p: Pose };
export type Clip = { name: string; keys: Key[] };
export const zero = [0, 0, 0, 0, 0, 0];
export const round = (v: number) => Math.round(v * 1e6) / 1e6;
const rad = Math.PI / 180;
const quat = (a: number[]) =>
  new Quaternion().setFromEuler(new Euler(a[3] * rad, a[4] * rad, a[5] * rad));
function degrees(e: Euler) {
  return [e.x, e.y, e.z].map((angle) => (angle === 0 ? 0 : angle / rad));
}
function matrix(a: number[]) {
  const m = new Matrix4();
  m.set(a[3], a[4], a[5], 0, a[6], a[7], a[8], 0, a[9], a[10], a[11], 0, 0, 0, 0, 1);
  return [...a.slice(0, 3), ...degrees(new Euler().setFromRotationMatrix(m))];
}
function transform(value: unknown) {
  if (!Array.isArray(value) || ![3, 6, 12].includes(value.length) || !value.every(Number.isFinite))
    throw Error('Expected 3, 6 or 12 numbers per joint.');
  return value.length === 12 ? matrix(value) : value.length === 3 ? [...value, 0, 0, 0] : value;
}
function parseLua(source: string) {
  const clean = source.replace(/--[^\n]*/g, '');
  const rows = clean.split(/\bTime\s*=/g).slice(1);
  return rows.map((row) => {
    const match = row.match(/^\s*([^,]+),\s*Data\s*=\s*\{([^}]*)\}/);
    if (!match) throw Error('Expected Time and Data in every keyframe.');
    const p: Pose = Object.create(null);
    for (const entry of match[2].split(/,\s*(?=\[|$)/).filter((s) => s.trim())) {
      const m = entry
        .trim()
        .match(
          /^\[\s*["']([^"']+)["']\s*\]\s*=\s*CFrame\.new\(([^)]*)\)(?:\s*\*\s*CFrame\.Angles\(([\s\S]*)\))?$/,
        );
      if (!m) throw Error('Unsupported Lua joint expression.');
      const values = m[2].split(',').map(Number);
      if (m[3]) {
        const angles = m[3].split(',').map((s) => {
          const deg = s.trim().match(/^math\.rad\(([^)]+)\)$/);
          return deg ? Number(deg[1]) : Number(s) / rad;
        });
        if (values.length !== 3 || angles.length !== 3) throw Error('Invalid rotation.');
        values.push(...angles);
      }
      p[m[1]] = transform(values);
    }
    return { t: Number(match[1]), p };
  });
}
export function parse(source: string, name: string): Clip {
  const raw = source.trim();
  let keys: Key[];
  if (/^[\[{]/.test(raw)) {
    const obj = JSON.parse(raw);
    const rows = Array.isArray(obj) ? obj : (obj.keys ?? obj.Keyframes ?? Object.values(obj)[0]);
    if (!Array.isArray(rows)) throw Error('Expected an array of keyframes.');
    keys = rows.map((k) => ({
      t: k.Time ?? k.t,
      p: Object.fromEntries(Object.entries(k.Data ?? k.p).map(([j, a]) => [j, transform(a)])),
    }));
  } else keys = parseLua(raw);
  if (!keys.length)
    throw Error('No keyframes found. Extract the RAR and choose a Lua or JSON file.');
  const times = new Map<number, Pose>();
  for (const { t, p } of keys) {
    if (
      !Number.isFinite(t) ||
      t < 0 ||
      !Object.keys(p).length ||
      Object.keys(p).some((j) => !/^[-\w .]+$/.test(j) || j in Object.prototype)
    )
      throw Error('Invalid time or joint data.');
    times.set(round(t), { ...times.get(round(t)), ...p });
  }
  keys = Array.from(times, ([t, p]) => ({ t, p })).sort((a, b) => a.t - b.t);
  return { name, keys };
}
const fmt = (x: number, digits = 6) => {
  const s = x.toFixed(digits).replace(/\.?0+$/, '');
  return s === '-0' || s === '' ? '0' : s;
};
export function posesEqual(a: Pose, b: Pose) {
  const keysA = Object.keys(a);
  if (keysA.length !== Object.keys(b).length) return false;
  for (const j of keysA) {
    const x = a[j],
      y = b[j];
    if (!y) return false;
    if (
      Math.abs(x[0] - y[0]) > 1e-4 ||
      Math.abs(x[1] - y[1]) > 1e-4 ||
      Math.abs(x[2] - y[2]) > 1e-4
    )
      return false;
    if (Math.abs(quat(x).dot(quat(y))) < 0.999999) return false;
  }
  return true;
}
export function blendPoses(a: Pose, b: Pose, alpha: number): Pose {
  if (alpha <= 0) return a;
  if (alpha >= 1) return b;
  const p: Pose = { ...a, ...b };
  for (const j in a) {
    const x = a[j],
      y = b[j];
    if (y)
      p[j] = [
        x[0] + (y[0] - x[0]) * alpha,
        x[1] + (y[1] - x[1]) * alpha,
        x[2] + (y[2] - x[2]) * alpha,
        ...degrees(new Euler().setFromQuaternion(quat(x).slerp(quat(y), alpha))),
      ];
  }
  return p;
}
export function lua({ name, keys }: Clip) {
  const lines = keys.map(({ t, p }) => {
    const joints = Object.entries(p).map(([j, a]) => {
      const e = new Matrix4().makeRotationFromQuaternion(quat(a)).elements;
      const v = [...a.slice(0, 3), ...[0, 4, 8, 1, 5, 9, 2, 6, 10].map((i) => e[i])];
      return '      ["' + j + '"] = CFrame.new(' + v.map((x) => fmt(x, 10)).join(', ') + '),';
    });
    return '    {Time = ' + fmt(t, 6) + ', Data = {\n' + joints.join('\n') + '\n    }},';
  });
  return (
    'return {\n  [' +
    JSON.stringify(name.replace(/[\x00-\x1f]/g, '')) +
    '] = {\n' +
    lines.join('\n') +
    '\n  }\n}'
  );
}
export function sample(keys: Key[], t: number): Pose {
  let l = 0,
    h = keys.length - 1;
  while (l < h) {
    const i = (l + h) >> 1;
    if (keys[i].t < t) l = i + 1;
    else h = i;
  }
  const b = keys[l],
    a = keys[l - 1];
  if (!a || t >= b.t) return b.p;
  const f = (t - a.t) / (b.t - a.t);
  const p = { ...a.p, ...b.p };
  for (const j in a.p) {
    const x = a.p[j],
      y = b.p[j];
    if (y)
      p[j] = [
        ...x.slice(0, 3).map((v, i) => v + (y[i] - v) * f),
        ...degrees(new Euler().setFromQuaternion(quat(x).slerp(quat(y), f))),
      ];
  }
  return p;
}
export function slice(keys: Key[], from: number, to: number) {
  const out = [
    { t: 0, p: sample(keys, from) },
    ...keys.filter((k) => k.t > from && k.t < to).map((k) => ({ ...k, t: round(k.t - from) })),
  ];
  if (to > from) out.push({ t: round(to - from), p: sample(keys, to) });
  return out;
}
export const sampleClip: Clip = {
  name: 'Wave',
  keys: Array.from({ length: 13 }, (_, i) => {
    const w = Math.sin((i * Math.PI) / 12),
      s = Math.sin((i * Math.PI) / 2) * w;
    return {
      t: i / 4,
      p: {
        Torso: [0, 0.12 * w, 0, 0, -14 * w, 5 * w],
        Head: [0, 0, 0, 3 * w, 12 * w, -9 * w],
        'Right Arm': [0, 0, 0, 15 * w, 0, 140 * w + 24 * s],
        'Left Arm': [0, 0, 0, 0, 0, -10 * w],
        'Left Leg': [0, 0, 0, 0, 0, -7 * w],
        'Right Leg': [0, 0, 0, 0, 0, 4 * w],
      },
    };
  }),
};
