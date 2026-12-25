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

export const audioSegment = (source: AudioClip, at = 0): AudioSegment => ({
  source,
  name: source.name,
  low: 0,
  high: round(source.duration),
  speed: 1,
  volume: 1,
  at: round(Math.max(0, at)),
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

function encodeWav(buffer: AudioBuffer) {
  const channels = buffer.numberOfChannels;
  const sampleRate = buffer.sampleRate;
  const frames = buffer.length;
  const bytesPerSample = 2;
  const blockAlign = channels * bytesPerSample;
  const dataSize = frames * blockAlign;
  const out = new ArrayBuffer(44 + dataSize);
  const view = new DataView(out);
  const writeStr = (off: number, str: string) => {
    for (let i = 0; i < str.length; i++) view.setUint8(off + i, str.charCodeAt(i));
  };
  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + dataSize, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, channels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * blockAlign, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, 16, true);
  writeStr(36, 'data');
  view.setUint32(40, dataSize, true);

  const channelData = Array.from({ length: channels }, (_, c) => buffer.getChannelData(c));
  let pos = 44;
  for (let i = 0; i < frames; i++) {
    for (let c = 0; c < channels; c++) {
      const sample = Math.max(-1, Math.min(1, channelData[c][i]));
      view.setInt16(pos, sample < 0 ? sample * 0x8000 : sample * 0x7fff, true);
      pos += 2;
    }
  }
  return new Blob([out], { type: 'audio/wav' });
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
  return encodeWav(rendered);
}
