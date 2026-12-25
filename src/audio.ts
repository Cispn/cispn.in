import { round } from './motion';

export type AudioClip = {
  id: string;
  name: string;
  duration: number;
  buffer: AudioBuffer;
  peaks: number[];
};

export type AudioSegment = {
  source: AudioClip;
  name: string;
  low: number;
  high: number;
  speed: number;
  volume: number;
  at: number;
  track?: number;
};

let sharedCtx: AudioContext | null = null;
export function getAudioContext() {
  if (!sharedCtx) {
    const Ctor =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    sharedCtx = new Ctor();
  }
  return sharedCtx;
}

export function isAudioFile(file: File) {
  return (
    file.type.startsWith('audio/') ||
    /\.(mp3|wav|ogg|m4a|aac|flac|webm)$/i.test(file.name)
  );
}

function extractPeaks(buffer: AudioBuffer, count = 64) {
  const ch0 = buffer.getChannelData(0);
  const ch1 = buffer.numberOfChannels > 1 ? buffer.getChannelData(1) : null;
  const block = Math.max(1, Math.floor(ch0.length / count));
  const peaks: number[] = [];
  let max = 0;
  for (let i = 0; i < count; i++) {
    const start = i * block;
    const end = Math.min(ch0.length, start + block);
    let peak = 0;
    for (let j = start; j < end; j += Math.max(1, Math.floor(block / 64))) {
      const s = ch1 ? (Math.abs(ch0[j]) + Math.abs(ch1[j])) * 0.5 : Math.abs(ch0[j]);
      if (s > peak) peak = s;
    }
    peaks.push(peak);
    if (peak > max) max = peak;
  }
  const norm = max || 1;
  return peaks.map((p) => Math.max(0.08, p / norm));
}

export async function loadAudio(file: File): Promise<AudioClip> {
  const raw = await file.arrayBuffer();
  const ctx = getAudioContext();
  const buffer = await ctx.decodeAudioData(raw.slice(0));
  return {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    name: file.name.replace(/\.[^.]+$/, ''),
    duration: round(buffer.duration),
    buffer,
    peaks: extractPeaks(buffer, 64),
  };
}

export const audioLength = (s: AudioSegment) => round((s.high - s.low) / s.speed);

export const audioTrackCount = (list: AudioSegment[]) =>
  list.length ? Math.max(...list.map((a) => Math.max(0, a.track ?? 0))) + 1 : 0;

export const audioSegment = (source: AudioClip, at = 0, track = 0): AudioSegment => ({
  source,
  name: source.name,
  low: 0,
  high: round(source.duration),
  speed: 1,
  volume: 1,
  at: round(Math.max(0, at)),
  track: Math.max(0, track),
});

export function divideAudio(s: AudioSegment, offset: number): [AudioSegment, AudioSegment] | null {
  const point = round(s.low + offset * s.speed);
  if (point <= s.low + 0.01 || point >= s.high - 0.01) return null;
  return [
    { ...s, high: point },
    { ...s, low: point, at: round(s.at + offset) },
  ];
}

export function trimAudioEdge(s: AudioSegment, left: boolean, delta: number): AudioSegment {
  const min = Math.min(0.05 * s.speed, s.high - s.low);
  if (left) {
    const low = round(Math.max(0, Math.min(s.high - min, s.low + delta * s.speed)));
    const shift = (low - s.low) / s.speed;
    return { ...s, low, at: round(Math.max(0, s.at + shift)) };
  }
  const high = round(Math.min(s.source.duration, Math.max(s.low + min, s.high + delta * s.speed)));
  return { ...s, high };
}

type LameEncoder = {
  encodeBuffer: (left: Int16Array, right?: Int16Array) => Int8Array;
  flush: () => Int8Array;
};
type LameGlobal = {
  Mp3Encoder: new (channels: number, sampleRate: number, kbps: number) => LameEncoder;
};

let lamePromise: Promise<LameGlobal> | null = null;
function loadLame(): Promise<LameGlobal> {
  const existing = (window as unknown as { lamejs?: LameGlobal }).lamejs;
  if (existing) return Promise.resolve(existing);
  if (!lamePromise) {
    lamePromise = new Promise<LameGlobal>((resolve, reject) => {
      const s = document.createElement('script');
      s.src = '/lame.min.js';
      s.onload = () => {
        const lib = (window as unknown as { lamejs?: LameGlobal }).lamejs;
        if (lib) resolve(lib);
        else reject(new Error('MP3 encoder failed to initialize.'));
      };
      s.onerror = () => {
        lamePromise = null;
        reject(new Error('Failed to load MP3 encoder.'));
      };
      document.head.appendChild(s);
    });
  }
  return lamePromise;
}

function toInt16(input: Float32Array) {
  const out = new Int16Array(input.length);
  for (let i = 0; i < input.length; i++) {
    const v = Math.max(-1, Math.min(1, input[i]));
    out[i] = v < 0 ? v * 0x8000 : v * 0x7fff;
  }
  return out;
}

async function encodeMp3(buffer: AudioBuffer): Promise<Blob> {
  const lamejs = await loadLame();
  const channels = buffer.numberOfChannels >= 2 ? 2 : 1;
  const encoder = new lamejs.Mp3Encoder(channels, buffer.sampleRate, 192);
  const left = toInt16(buffer.getChannelData(0));
  const right = channels === 2 ? toInt16(buffer.getChannelData(1)) : undefined;
  const chunkSize = 1152;
  const parts: BlobPart[] = [];
  for (let i = 0; i < left.length; i += chunkSize) {
    const lChunk = left.subarray(i, i + chunkSize);
    const rChunk = right ? right.subarray(i, i + chunkSize) : undefined;
    const data = rChunk ? encoder.encodeBuffer(lChunk, rChunk) : encoder.encodeBuffer(lChunk);
    if (data.length > 0) parts.push(new Uint8Array(data));
  }
  const end = encoder.flush();
  if (end.length > 0) parts.push(new Uint8Array(end));
  return new Blob(parts, { type: 'audio/mpeg' });
}

export async function renderAudioMix(segments: AudioSegment[], duration: number): Promise<Blob> {
  const sampleRate = 44100;
  const safeDur = Math.max(0.1, duration);
  const offline = new OfflineAudioContext(2, Math.ceil(safeDur * sampleRate), sampleRate);
  for (const s of segments) {
    const srcLen = Math.max(0, s.high - s.low);
    if (srcLen <= 0 || s.volume <= 0) continue;
    const node = offline.createBufferSource();
    node.buffer = s.source.buffer;
    node.playbackRate.value = s.speed;
    const gain = offline.createGain();
    gain.gain.value = s.volume;
    node.connect(gain);
    gain.connect(offline.destination);
    node.start(Math.max(0, s.at), Math.max(0, s.low), srcLen);
  }
  const rendered = await offline.startRendering();
  return encodeMp3(rendered);
}
