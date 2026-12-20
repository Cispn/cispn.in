import { useEffect, useRef, useState } from 'react';
import type { CSSProperties } from 'react';
import { BACKGROUNDS, DEFAULT_BG_INDEX, PROFILE, SOCIALS, TRACKS } from './config';
import type { SocialKind } from './config';

const appIconCache = new Map<string, string | null>();

/* ---------- live Discord avatar + status ---------- */

interface ActivityInfo {
  title: string | null;
  subtitle: string | null;
  icon: string | null;
  isRoblox?: boolean;
  startedAt: number | null;
}

interface LanyardState {
  status: string;
  avatar: string | null;
  username: string | null;
  activity: ActivityInfo | null;
}

const STATUS_COLORS: Record<string, string> = {
  online: '#23a55a',
  idle: '#f0b232',
  dnd: '#f23f43',
  offline: '#80848e',
};

function resolveAssetUrl(appId: string | undefined, asset: string | undefined): string | null {
  if (!asset) return null;
  if (asset.startsWith('mp:external/')) {
    return `https://media.discordapp.net/external/${asset.slice('mp:external/'.length)}`;
  }
  if (appId) {
    return `https://cdn.discordapp.com/app-assets/${appId}/${asset}.png?size=512`;
  }
  return null;
}

async function resolveActivity(data: {
  listening_to_spotify?: boolean;
  spotify?: { song?: string; artist?: string; album_art_url?: string } | null;
  activities?: Array<{
    type?: number;
    name?: string;
    application_id?: string;
    details?: string;
    state?: string;
    assets?: { large_image?: string; small_image?: string };
  }>;
}): Promise<ActivityInfo | null> {
  if (data.listening_to_spotify && data.spotify?.song) {
    return {
      title: data.spotify.song,
      subtitle: data.spotify.artist ? `by ${data.spotify.artist}` : 'Listening on Spotify',
      icon: data.spotify.album_art_url ?? null,
      startedAt: null,
    };
  }

  const game = data.activities?.find((a) => a.type !== 4 && a.name);
  if (game?.name) {
    const isRoblox =
      game.application_id === '363445589247131668' || game.name.toLowerCase() === 'roblox';
    let icon = isRoblox ? null : resolveAssetUrl(game.application_id, game.assets?.large_image);
    if (!isRoblox && !icon && game.application_id) {
      if (appIconCache.has(game.application_id)) {
        icon = appIconCache.get(game.application_id) ?? null;
      } else {
        try {
          const res = await fetch(
            `https://discord.com/api/v10/applications/${game.application_id}/rpc`
          );
          if (res.ok) {
            const app = await res.json();
            if (app?.icon) {
              icon = `https://cdn.discordapp.com/app-icons/${game.application_id}/${app.icon}.png?size=512`;
            }
          }
          appIconCache.set(game.application_id, icon);
        } catch {
          appIconCache.set(game.application_id, null);
        }
      }
    }

    const startedAt = (game as { timestamps?: { start?: number } }).timestamps?.start ?? null;

    return {
      title: game.name,
      subtitle: game.details || game.state || 'Playing',
      icon,
      isRoblox,
      startedAt,
    };
  }

  const custom = data.activities?.find((a) => a.type === 4 && a.state);
  if (custom?.state) {
    return {
      title: custom.state,
      subtitle: null,
      icon: null,
      startedAt: null,
    };
  }

  return null;
}

function isSameLanyard(prev: LanyardState | null, next: LanyardState): boolean {
  if (!prev) return false;
  if (
    prev.status !== next.status ||
    prev.avatar !== next.avatar ||
    prev.username !== next.username
  ) {
    return false;
  }
  const a = prev.activity;
  const b = next.activity;
  if (a === b) return true;
  if (!a || !b) return false;
  return (
    a.title === b.title &&
    a.subtitle === b.subtitle &&
    a.icon === b.icon &&
    a.isRoblox === b.isRoblox &&
    a.startedAt === b.startedAt
  );
}

function useLanyard(discordId: string) {
  const [state, setState] = useState<LanyardState | null>(null);

  useEffect(() => {
    let cancelled = false;
    let receivedInitial = false;
    let ws: WebSocket | null = null;
    let heartbeatTimer: number | null = null;
    let reconnectTimer: number | null = null;
    let fallbackTimer: number | null = null;
    const abort = new AbortController();

    const applyPayload = async (data: {
      discord_user?: { avatar?: string | null; username?: string | null };
      discord_status?: string;
      listening_to_spotify?: boolean;
      spotify?: { song?: string; artist?: string; album_art_url?: string } | null;
      activities?: Array<{
        type?: number;
        name?: string;
        application_id?: string;
        details?: string;
        state?: string;
        timestamps?: { start?: number };
        assets?: { large_image?: string; small_image?: string };
      }>;
    }) => {
      if (!data?.discord_user) return;
      receivedInitial = true;
      if (fallbackTimer !== null) {
        window.clearTimeout(fallbackTimer);
        fallbackTimer = null;
      }
      const activity = await resolveActivity(data);
      if (!cancelled) {
        const next: LanyardState = {
          status: data.discord_status ?? 'offline',
          avatar: data.discord_user.avatar ?? null,
          username: data.discord_user.username ?? null,
          activity,
        };
        setState((prev) => (isSameLanyard(prev, next) ? prev : next));
      }
    };

    const loadRest = async () => {
      if (receivedInitial || cancelled) return;
      try {
        const res = await fetch(`https://api.lanyard.rest/v1/users/${discordId}`, {
          signal: abort.signal,
        });
        if (!res.ok) return;
        const body = await res.json();
        if (body?.data && !receivedInitial) await applyPayload(body.data);
      } catch {
        /* keep fallback */
      }
    };

    const connect = () => {
      if (cancelled) return;
      ws = new WebSocket('wss://api.lanyard.rest/socket');

      ws.onmessage = (event) => {
        try {
          const msg = JSON.parse(event.data);
          if (msg.op === 1) {
            const interval = msg.d?.heartbeat_interval ?? 30_000;
            ws?.send(JSON.stringify({ op: 2, d: { subscribe_to_id: discordId } }));
            if (heartbeatTimer !== null) window.clearInterval(heartbeatTimer);
            heartbeatTimer = window.setInterval(() => {
              if (ws?.readyState === WebSocket.OPEN) {
                ws.send(JSON.stringify({ op: 3 }));
              }
            }, interval);
          } else if (msg.op === 0 && msg.d) {
            applyPayload(msg.d);
          }
        } catch {
          /* ignore malformed socket message */
        }
      };

      ws.onerror = () => {
        loadRest();
      };

      ws.onclose = () => {
        if (heartbeatTimer !== null) {
          window.clearInterval(heartbeatTimer);
          heartbeatTimer = null;
        }
        if (!cancelled) {
          if (!receivedInitial) loadRest();
          reconnectTimer = window.setTimeout(connect, 5000);
        }
      };
    };

    connect();
    // Only fall back to REST if WebSocket hasn't delivered initial state quickly.
    fallbackTimer = window.setTimeout(loadRest, 1800);

    return () => {
      cancelled = true;
      abort.abort();
      if (heartbeatTimer !== null) window.clearInterval(heartbeatTimer);
      if (reconnectTimer !== null) window.clearTimeout(reconnectTimer);
      if (fallbackTimer !== null) window.clearTimeout(fallbackTimer);
      ws?.close();
    };
  }, [discordId]);

  return state;
}

function useDiscordBanner(discordId: string) {
  const [banner, setBanner] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    const abort = new AbortController();

    (async () => {
      try {
        const res = await fetch(`https://dcdn.dstn.to/profile/${discordId}`, {
          signal: abort.signal,
        });
        if (!res.ok) return;
        const body = await res.json();
        const hash: string | undefined = body?.user?.banner ?? body?.user_profile?.banner;
        if (!cancelled && hash) {
          const ext = hash.startsWith('a_') ? 'gif' : 'png';
          setBanner(`https://cdn.discordapp.com/banners/${discordId}/${hash}.${ext}?size=600`);
        }
      } catch {
        /* keep fallback gradient */
      }
    })();

    return () => {
      cancelled = true;
      abort.abort();
    };
  }, [discordId]);

  return banner;
}

function GamepadIcon() {
  return (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.75}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <line x1="6" x2="10" y1="11" y2="11" />
      <line x1="8" x2="8" y1="9" y2="13" />
      <line x1="15" x2="15.01" y1="12" y2="12" />
      <line x1="18" x2="18.01" y1="10" y2="10" />
      <path d="M17.32 5H6.68a4 4 0 0 0-3.978 3.59c-.006.052-.01.101-.017.152C2.604 9.416 2 14.456 2 16a3 3 0 0 0 3 3c1 0 1.5-.5 2-1l1.414-1.414A2 2 0 0 1 9.828 16h4.344a2 2 0 0 1 1.414.586L17 18c.5.5 1 1 2 1a3 3 0 0 0 3-3c0-1.545-.604-6.584-.685-7.258-.007-.05-.011-.1-.017-.151A4 4 0 0 0 17.32 5z" />
    </svg>
  );
}

function UserIcon() {
  return (
    <svg
      width="15"
      height="15"
      viewBox="3.5 3.5 17 17"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.95}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <circle cx="12" cy="8.2" r="3.4" />
      <path d="M5.6 19.4a6.4 6.4 0 0 1 12.8 0" />
    </svg>
  );
}

function SceneIcon() {
  return (
    <svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d="M1.03 4.2A4.2 4.2 0 0 1 7.32.56l13.5 7.81a4.2 4.2 0 0 1 0 7.26l-13.5 7.81a4.2 4.2 0 0 1-6.29-3.64V4.2Z" />
    </svg>
  );
}

/* ---------- helpers ---------- */

function SocialIcon({ kind }: { kind: SocialKind }) {
  switch (kind) {
    case 'discord':
      return (
        <svg width="18" height="18" viewBox="0 0 48 48" fill="currentColor" aria-hidden="true">
          <path d="M40,12c0,0-4.585-3.588-10-4l-0.488,0.976C34.408,10.174,36.654,11.891,39,14c-4.045-2.065-8.039-4-15-4s-10.955,1.935-15,4c2.346-2.109,5.018-4.015,9.488-5.024L18,8c-5.681,0.537-10,4-10,4s-5.121,7.425-6,22c5.162,5.953,13,6,13,6l1.639-2.185C13.857,36.848,10.715,35.121,8,32c3.238,2.45,8.125,5,16,5s12.762-2.55,16-5c-2.715,3.121-5.857,4.848-8.639,5.815L33,40c0,0,7.838-0.047,13-6C45.121,19.425,40,12,40,12z M17.5,30c-1.933,0-3.5-1.791-3.5-4c0-2.209,1.567-4,3.5-4s3.5,1.791,3.5,4C21,28.209,19.433,30,17.5,30z M30.5,30c-1.933,0-3.5-1.791-3.5-4c0-2.209,1.567-4,3.5-4s3.5,1.791,3.5,4C34,28.209,32.433,30,30.5,30z" />
        </svg>
      );
    case 'github':
      return (
        <svg width="18" height="18" viewBox="0 0 30 30" fill="currentColor" aria-hidden="true">
          <path d="M15,3C8.373,3,3,8.373,3,15c0,5.623,3.872,10.328,9.092,11.63C12.036,26.468,12,26.28,12,26.047v-2.051 c-0.487,0-1.303,0-1.508,0c-0.821,0-1.551-0.353-1.905-1.009c-0.393-0.729-0.461-1.844-1.435-2.526 c-0.289-0.227-0.069-0.486,0.264-0.451c0.615,0.174,1.125,0.596,1.605,1.222c0.478,0.627,0.703,0.769,1.596,0.769 c0.433,0,1.081-0.025,1.691-0.121c0.328-0.833,0.895-1.6,1.588-1.962c-3.996-0.411-5.903-2.399-5.903-5.098 c0-1.162,0.495-2.286,1.336-3.233C9.053,10.647,8.706,8.73,9.435,8c1.798,0,2.885,1.166,3.146,1.481C13.477,9.174,14.461,9,15.495,9 c1.036,0,2.024,0.174,2.922,0.483C18.675,9.17,19.763,8,21.565,8c0.732,0.731,0.381,2.656,0.102,3.594 c0.836,0.945,1.328,2.066,1.328,3.226c0,2.697-1.904,4.684-5.894,5.097C18.199,20.49,19,22.1,19,23.313v2.734 c0,0.104-0.023,0.179-0.035,0.268C23.641,24.676,27,20.236,27,15C27,8.373,21.627,3,15,3z" />
        </svg>
      );
    case 'instagram':
      return (
        <svg width="18" height="18" viewBox="0 0 550 550" fill="currentColor" aria-hidden="true">
          <path d="M224.1 141c-63.6 0-114.9 51.3-114.9 114.9s51.3 114.9 114.9 114.9S339 319.5 339 255.9 287.7 141 224.1 141zm0 189.6c-41.1 0-74.7-33.5-74.7-74.7s33.5-74.7 74.7-74.7 74.7 33.5 74.7 74.7-33.6 74.7-74.7 74.7zm146.4-194.3c0 14.9-12 26.8-26.8 26.8-14.9 0-26.8-12-26.8-26.8s12-26.8 26.8-26.8 26.8 12 26.8 26.8zm76.1 27.2c-1.7-35.9-9.9-67.7-36.2-93.9-26.2-26.2-58-34.4-93.9-36.2-37-2.1-147.9-2.1-184.9 0-35.8 1.7-67.6 9.9-93.9 36.1s-34.4 58-36.2 93.9c-2.1 37-2.1 147.9 0 184.9 1.7 35.9 9.9 67.7 36.2 93.9s58 34.4 93.9 36.2c37 2.1 147.9 2.1 184.9 0 35.9-1.7 67.7-9.9 93.9-36.2 26.2-26.2 34.4-58 36.2-93.9 2.1-37 2.1-147.8 0-184.8zM398.8 388c-7.8 19.6-22.9 34.7-42.6 42.6-29.5 11.7-99.5 9-132.1 9s-102.7 2.6-132.1-9c-19.6-7.8-34.7-22.9-42.6-42.6-11.7-29.5-9-99.5-9-132.1s-2.6-102.7 9-132.1c7.8-19.6 22.9-34.7 42.6-42.6 29.5-11.7 99.5-9 132.1-9s102.7-2.6 132.1 9c19.6 7.8 34.7 22.9 42.6 42.6 11.7 29.5 9 99.5 9 132.1s2.7 102.7-9 132.1z" />
        </svg>
      );
    case 'spotify':
      return (
        <svg
          width="18"
          height="18"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth={2}
          strokeLinecap="round"
          aria-hidden="true"
        >
          <circle cx="12" cy="12" r="10" />
          <path d="M7.4 14.6c3-1.1 6.1-1.1 9.2 0" />
          <path d="M6.7 11.4c3.5-1.3 7.1-1.3 10.6 0" />
          <path d="M7.1 8.2c3-1.1 6.8-1.1 9.8 0" />
        </svg>
      );
    case 'youtube':
      return (
        <svg
          width="18"
          height="18"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth={2}
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M2.5 17a24.12 24.12 0 0 1 0-10 2 2 0 0 1 1.4-1.4 49.56 49.56 0 0 1 16.2 0A2 2 0 0 1 21.5 7a24.12 24.12 0 0 1 0 10 2 2 0 0 1-1.4 1.4 49.55 49.55 0 0 1-16.2 0A2 2 0 0 1 2.5 17" />
          <path d="m10 15 5-3-5-3z" />
        </svg>
      );
    case 'tiktok':
      return (
        <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
          <path d="M16.6 5.82A4.28 4.28 0 0 1 15.54 3h-3.09v12.4a2.59 2.59 0 0 1-2.59 2.5c-1.42 0-2.6-1.16-2.6-2.6 0-1.72 1.66-3.01 3.37-2.48V9.66c-3.45-.46-6.47 2.22-6.47 5.64 0 3.33 2.76 5.7 5.69 5.7 3.14 0 5.69-2.55 5.69-5.7V9.01a7.35 7.35 0 0 0 4.3 1.38V7.3s-1.88.09-3.24-1.48z" />
        </svg>
      );
    case 'roblox':
      return (
        <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
          <path d="M5.164 0L0 18.627 18.836 24 24 5.373 5.164 0zm8.613 13.704l-3.481-.995.995-3.482 3.482.996-.996 3.481z" />
        </svg>
      );
    default:
      return null;
  }
}

function formatTime(seconds: number) {
  if (!Number.isFinite(seconds) || seconds < 0) return '0:00';
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  return `${m}:${String(s).padStart(2, '0')}`;
}

function formatElapsed(startedAt: number, now: number) {
  const total = Math.max(0, Math.floor((now - startedAt) / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  if (h > 0) {
    return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }
  return `${m}:${String(s).padStart(2, '0')}`;
}

/* ---------- page ---------- */

const SONG_VOLUME = 0.85;
const PRE_FX_VOLUME = 0.36;
const TARGET_RMS = 0.095;
const MIN_LEVEL_GAIN = 0.16;
const MAX_LEVEL_GAIN = 0.52;
const INITIAL_LEVEL_GAIN = 0.36;
const BG_FADE_MS = 750;
const BG_READY_DELAY_MS = 180;
const BG_FALLBACK_MS = 2500;

interface AudioFx {
  ctx: AudioContext;
  analyser: AnalyserNode;
  gain: GainNode;
  data: Float32Array<ArrayBuffer>;
}

const audioFxMap = new WeakMap<HTMLAudioElement, AudioFx>();
const audioFxPending = new WeakSet<HTMLAudioElement>();

function getTargetVolume(audio: HTMLAudioElement) {
  return audioFxMap.has(audio) ? SONG_VOLUME : PRE_FX_VOLUME;
}

function isInsideCorner(el: HTMLElement, x: number, y: number, isLeft: boolean): boolean {
  const r = el.getBoundingClientRect();
  const size = 48;
  const inY = y >= r.bottom - size && y <= r.bottom + 6;
  const inX = isLeft ? x >= r.left - 6 && x <= r.left + size : x >= r.right - size && x <= r.right + 6;
  return inX && inY;
}

function buildShuffledPlaylist() {
  if (TRACKS.length <= 1) return [...TRACKS];
  const defaultIdx = Math.max(
    0,
    TRACKS.findIndex((t) => t.title.toLowerCase() === PROFILE.defaultTrack.toLowerCase())
  );
  const defaultTrack = TRACKS[defaultIdx];
  const rest = TRACKS.filter((_, i) => i !== defaultIdx);
  for (let i = rest.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [rest[i], rest[j]] = [rest[j], rest[i]];
  }
  return [defaultTrack, ...rest];
}

type EntryStage = 'ready' | 'leaving' | 'entered';

export default function App() {
  const [stage, setStage] = useState<EntryStage>('ready');
  const entered = stage === 'leaving' || stage === 'entered';
  const [playing, setPlaying] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [profileShown, setProfileShown] = useState(false);
  const [profileExpanded, setProfileExpanded] = useState(false);
  const [current, setCurrent] = useState(0);
  const [duration, setDuration] = useState(0);
  const [playlist, setPlaylist] = useState(() => buildShuffledPlaylist());
  const [trackIndex, setTrackIndex] = useState(0);
  const [bgIndex, setBgIndex] = useState(DEFAULT_BG_INDEX);
  const [bgLayers, setBgLayers] = useState<Array<{ id: number; index: number; visible: boolean }>>([
    { id: 0, index: DEFAULT_BG_INDEX, visible: true },
  ]);
  const [now, setNow] = useState(() => Date.now());
  const touchRef = useRef(false);
  const lastTouchAtRef = useRef(0);
  const hoverRef = useRef(false);
  const focusVisibleRef = useRef(false);
  const islandClosingUntilRef = useRef(0);
  const enteredRef = useRef(false);
  const stageRef = useRef<EntryStage>('ready');
  const errorCountRef = useRef(0);
  const curtainTimerRef = useRef<number | null>(null);

  useEffect(() => {
    stageRef.current = stage;
  }, [stage]);
  const introTimerRef = useRef<number | null>(null);
  const islandLeaveTimerRef = useRef<number | null>(null);
  const profileTouchRef = useRef(false);
  const profileLastTouchAtRef = useRef(0);
  const profileHoverRef = useRef(false);
  const profileFocusVisibleRef = useRef(false);
  const profileClosingUntilRef = useRef(0);
  const profileIntroTimerRef = useRef<number | null>(null);
  const profileShowTimerRef = useRef<number | null>(null);
  const profileLeaveTimerRef = useRef<number | null>(null);
  const bgLayerIdRef = useRef(1);
  const bgLayersRef = useRef(bgLayers);
  const bgReadyTimerRef = useRef<number | null>(null);
  const bgClearTimerRef = useRef<number | null>(null);
  const bgFallbackTimerRef = useRef<number | null>(null);
  const cardRef = useRef<HTMLElement>(null);
  const islandRef = useRef<HTMLElement>(null);
  const audioRef = useRef<HTMLAudioElement>(null);

  useEffect(() => {
    bgLayersRef.current = bgLayers;
  }, [bgLayers]);
  const lanyard = useLanyard(PROFILE.discordId);
  const banner = useDiscordBanner(PROFILE.discordId);

  const ensureAudioFx = (fromUserGesture = false) => {
    const audio = audioRef.current;
    if (!audio) return null;

    const existing = audioFxMap.get(audio);
    if (existing) {
      if (existing.ctx.state === 'suspended' && !document.hidden) {
        existing.ctx.resume().catch(() => {});
      }
      return existing;
    }

    // Only attach MediaElementAudioSource after a real user gesture AND once
    // AudioContext is actually running. Routing <audio> into a suspended
    // AudioContext before gesture causes complete silence on page load.
    if (!fromUserGesture || audioFxPending.has(audio)) return null;

    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;

      const ctx = new AudioCtx();
      audioFxPending.add(audio);

      const attach = () => {
        if (audioFxMap.has(audio) || ctx.state !== 'running') {
          audioFxPending.delete(audio);
          return;
        }
        try {
          const source = ctx.createMediaElementSource(audio);

          // Gently soften booming sub-bass and harsh high-frequency sharpness.
          const lowShelf = ctx.createBiquadFilter();
          lowShelf.type = 'lowshelf';
          lowShelf.frequency.value = 80;
          lowShelf.gain.value = -1.5;

          const highShelf = ctx.createBiquadFilter();
          highShelf.type = 'highshelf';
          highShelf.frequency.value = 4200;
          highShelf.gain.value = -2.5;

          // Gentle soft-knee compressor: smooths sudden loud drops/peaks.
          const smooth = ctx.createDynamicsCompressor();
          smooth.threshold.value = -22;
          smooth.knee.value = 30;
          smooth.ratio.value = 3;
          smooth.attack.value = 0.015;
          smooth.release.value = 0.3;

          // Subtle safety ceiling to prevent harsh peaks or clipping.
          const limiter = ctx.createDynamicsCompressor();
          limiter.threshold.value = -6;
          limiter.knee.value = 6;
          limiter.ratio.value = 12;
          limiter.attack.value = 0.003;
          limiter.release.value = 0.18;

          // Measure post-compressor loudness so Chromium's built-in makeup gain
          // is automatically cancelled out by outputGain.
          const analyser = ctx.createAnalyser();
          analyser.fftSize = 1024;
          const data = new Float32Array(new ArrayBuffer(analyser.fftSize * 4));

          const gain = ctx.createGain();
          gain.gain.value = INITIAL_LEVEL_GAIN;

          source.connect(lowShelf);
          lowShelf.connect(highShelf);
          highShelf.connect(smooth);
          smooth.connect(limiter);
          limiter.connect(analyser);
          analyser.connect(gain);
          gain.connect(ctx.destination);

          audioFxMap.set(audio, { ctx, analyser, gain, data });
          audio.volume = SONG_VOLUME;
        } catch {
          ctx.close().catch(() => {});
        } finally {
          audioFxPending.delete(audio);
        }
      };

      if (ctx.state === 'running') {
        attach();
        return audioFxMap.get(audio) ?? null;
      }

      ctx
        .resume()
        .then(attach)
        .catch(() => {
          audioFxPending.delete(audio);
          ctx.close().catch(() => {});
        });
    } catch {
      audioFxPending.delete(audio);
    }

    return null;
  };

  useEffect(() => {
    document.title = PROFILE.displayName;
    return () => {
      if (introTimerRef.current !== null) window.clearTimeout(introTimerRef.current);
      if (profileIntroTimerRef.current !== null) window.clearTimeout(profileIntroTimerRef.current);
      if (profileShowTimerRef.current !== null) window.clearTimeout(profileShowTimerRef.current);
      if (islandLeaveTimerRef.current !== null) window.clearTimeout(islandLeaveTimerRef.current);
      if (profileLeaveTimerRef.current !== null) window.clearTimeout(profileLeaveTimerRef.current);
      if (bgReadyTimerRef.current !== null) window.clearTimeout(bgReadyTimerRef.current);
      if (bgClearTimerRef.current !== null) window.clearTimeout(bgClearTimerRef.current);
      if (bgFallbackTimerRef.current !== null) window.clearTimeout(bgFallbackTimerRef.current);
      if (curtainTimerRef.current !== null) window.clearTimeout(curtainTimerRef.current);
    };
  }, []);

  const clearIslandTimers = () => {
    if (introTimerRef.current !== null) {
      window.clearTimeout(introTimerRef.current);
      introTimerRef.current = null;
    }
    if (islandLeaveTimerRef.current !== null) {
      window.clearTimeout(islandLeaveTimerRef.current);
      islandLeaveTimerRef.current = null;
    }
  };

  const clearProfileTimers = () => {
    if (profileIntroTimerRef.current !== null) {
      window.clearTimeout(profileIntroTimerRef.current);
      profileIntroTimerRef.current = null;
    }
    if (profileLeaveTimerRef.current !== null) {
      window.clearTimeout(profileLeaveTimerRef.current);
      profileLeaveTimerRef.current = null;
    }
  };

  const scheduleIslandCollapse = () => {
    if (islandLeaveTimerRef.current !== null) window.clearTimeout(islandLeaveTimerRef.current);
    islandLeaveTimerRef.current = window.setTimeout(() => {
      islandLeaveTimerRef.current = null;
      hoverRef.current = false;
      if (!focusVisibleRef.current) {
        islandClosingUntilRef.current = Date.now() + 440;
        setExpanded(false);
      }
    }, 90);
  };

  const scheduleProfileCollapse = () => {
    if (profileLeaveTimerRef.current !== null) window.clearTimeout(profileLeaveTimerRef.current);
    profileLeaveTimerRef.current = window.setTimeout(() => {
      profileLeaveTimerRef.current = null;
      profileHoverRef.current = false;
      if (!profileFocusVisibleRef.current) {
        profileClosingUntilRef.current = Date.now() + 440;
        setProfileExpanded(false);
      }
    }, 90);
  };

  const status = lanyard?.status ?? 'offline';
  const activity: ActivityInfo = lanyard?.activity ?? {
    title: null,
    subtitle: status === 'offline' ? 'Not active' : status,
    icon: null,
    startedAt: null,
  };

  useEffect(() => {
    if (!activity.startedAt) return;
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [activity.startedAt]);

  const activitySub =
    activity.subtitle && activity.startedAt
      ? `${activity.subtitle} · ${formatElapsed(activity.startedAt, now)}`
      : activity.subtitle;
  const avatar = lanyard?.avatar
    ? `https://cdn.discordapp.com/avatars/${PROFILE.discordId}/${lanyard.avatar}.png?size=256`
    : PROFILE.avatarFallback;

  const enter = () => {
    enteredRef.current = true;
    // Step 1: show music pill expanded first.
    setExpanded(true);
    setProfileShown(false);
    setProfileExpanded(false);

    if (introTimerRef.current !== null) window.clearTimeout(introTimerRef.current);
    introTimerRef.current = window.setTimeout(() => {
      introTimerRef.current = null;
      if (!hoverRef.current && !focusVisibleRef.current) setExpanded(false);
    }, 2400);

    // Step 2: once music minimizes, smoothly reveal and expand profile card.
    if (profileShowTimerRef.current !== null) window.clearTimeout(profileShowTimerRef.current);
    if (profileIntroTimerRef.current !== null) window.clearTimeout(profileIntroTimerRef.current);
    profileShowTimerRef.current = window.setTimeout(() => {
      profileShowTimerRef.current = null;
      setProfileShown(true);
      setProfileExpanded(true);
      profileIntroTimerRef.current = window.setTimeout(() => {
        profileIntroTimerRef.current = null;
        if (!profileHoverRef.current && !profileFocusVisibleRef.current) {
          setProfileExpanded(false);
        }
      }, 2400);
    }, 2950);
  };

  const handleEnter = () => {
    if (stage !== 'ready') return;
    stageRef.current = 'leaving';
    setStage('leaving');
    enter();

    // Unlock audio and Web Audio mastering chain synchronously inside the click gesture.
    const audio = audioRef.current;
    if (audio) {
      audio.muted = false;
      audio.volume = getTargetVolume(audio);
      if (!document.hidden) {
        ensureAudioFx(true);
        audio.play().catch(() => {});
      }
    }

    if (curtainTimerRef.current !== null) window.clearTimeout(curtainTimerRef.current);
    curtainTimerRef.current = window.setTimeout(() => {
      curtainTimerRef.current = null;
      stageRef.current = 'entered';
      setStage('entered');
    }, 720);
  };

  useEffect(() => {
    const keepPlaying = () => {
      if (stageRef.current === 'ready') return;
      const audio = audioRef.current;
      if (!audio) return;
      if (audio.muted) audio.muted = false;
      const targetVol = getTargetVolume(audio);
      if (Math.abs(audio.volume - targetVol) > 0.001) audio.volume = targetVol;
      if (!document.hidden) {
        ensureAudioFx(true);
        if (audio.paused) {
          audio.play().catch(() => {});
        }
      }
    };

    const handleVisibility = () => {
      const audio = audioRef.current;
      if (!audio) return;
      if (document.hidden) {
        audio.pause();
        const fx = audioFxMap.get(audio);
        if (fx && fx.ctx.state === 'running') {
          fx.ctx.suspend().catch(() => {});
        }
      } else if (enteredRef.current) {
        const fx = audioFxMap.get(audio);
        if (fx) {
          if (fx.ctx.state === 'suspended') {
            fx.ctx.resume().catch(() => {});
          }
          const t = fx.ctx.currentTime;
          fx.gain.gain.cancelScheduledValues(t);
          fx.gain.gain.setValueAtTime(0.001, t);
          fx.gain.gain.setTargetAtTime(INITIAL_LEVEL_GAIN, t, 0.12);
        }
        audio.muted = false;
        audio.volume = getTargetVolume(audio);
        audio.play().catch(() => {});
      }
    };

    const handlePageHide = () => {
      const audio = audioRef.current;
      if (!audio) return;
      audio.pause();
      const fx = audioFxMap.get(audio);
      if (fx && fx.ctx.state === 'running') {
        fx.ctx.suspend().catch(() => {});
      }
    };

    // Use capture phase so buttons that call stopPropagation() (like the bg
    // switcher) still unlock audio and attach the Web Audio FX chain.
    const captureOpts: AddEventListenerOptions = { capture: true, passive: true };
    // Native mouseenter/mouseleave never bubble across children or fire during
    // pointer-events swaps, eliminating multi-open bounce glitches on re-hover.
    const cardEl = cardRef.current;
    const islandEl = islandRef.current;

    const onCardEnter = (e: MouseEvent) => {
      if (Date.now() - profileLastTouchAtRef.current < 500) return;
      if (
        cardEl &&
        Date.now() < profileClosingUntilRef.current &&
        !isInsideCorner(cardEl, e.clientX, e.clientY, true)
      ) {
        return;
      }
      profileClosingUntilRef.current = 0;
      clearProfileTimers();
      profileHoverRef.current = true;
      setProfileExpanded(true);
    };

    const onCardLeave = (e: MouseEvent) => {
      if (Date.now() - profileLastTouchAtRef.current < 500) return;
      if (e.relatedTarget instanceof Node && cardEl?.contains(e.relatedTarget)) return;
      profileHoverRef.current = false;
      scheduleProfileCollapse();
    };

    const onIslandEnter = (e: MouseEvent) => {
      if (Date.now() - lastTouchAtRef.current < 500) return;
      if (
        islandEl &&
        Date.now() < islandClosingUntilRef.current &&
        !isInsideCorner(islandEl, e.clientX, e.clientY, false)
      ) {
        return;
      }
      islandClosingUntilRef.current = 0;
      clearIslandTimers();
      hoverRef.current = true;
      setExpanded(true);
    };

    const onIslandLeave = (e: MouseEvent) => {
      if (Date.now() - lastTouchAtRef.current < 500) return;
      if (e.relatedTarget instanceof Node && islandEl?.contains(e.relatedTarget)) return;
      hoverRef.current = false;
      scheduleIslandCollapse();
    };

    const handlePointerExit = () => {
      if (hoverRef.current) {
        hoverRef.current = false;
        scheduleIslandCollapse();
      }
      if (profileHoverRef.current) {
        profileHoverRef.current = false;
        scheduleProfileCollapse();
      }
    };

    const handleWindowBlur = () => {
      hoverRef.current = false;
      profileHoverRef.current = false;
      focusVisibleRef.current = false;
      profileFocusVisibleRef.current = false;
      islandClosingUntilRef.current = Date.now() + 440;
      profileClosingUntilRef.current = Date.now() + 440;
      clearIslandTimers();
      clearProfileTimers();
      setExpanded(false);
      setProfileExpanded(false);
    };

    cardEl?.addEventListener('mouseenter', onCardEnter);
    cardEl?.addEventListener('mouseleave', onCardLeave);
    islandEl?.addEventListener('mouseenter', onIslandEnter);
    islandEl?.addEventListener('mouseleave', onIslandLeave);
    window.addEventListener('pointerdown', keepPlaying, captureOpts);
    window.addEventListener('click', keepPlaying, captureOpts);
    window.addEventListener('keydown', keepPlaying, captureOpts);
    window.addEventListener('blur', handleWindowBlur);
    document.documentElement.addEventListener('mouseleave', handlePointerExit);
    document.addEventListener('visibilitychange', handleVisibility);
    window.addEventListener('pagehide', handlePageHide);
    return () => {
      cardEl?.removeEventListener('mouseenter', onCardEnter);
      cardEl?.removeEventListener('mouseleave', onCardLeave);
      islandEl?.removeEventListener('mouseenter', onIslandEnter);
      islandEl?.removeEventListener('mouseleave', onIslandLeave);
      window.removeEventListener('pointerdown', keepPlaying, captureOpts);
      window.removeEventListener('click', keepPlaying, captureOpts);
      window.removeEventListener('keydown', keepPlaying, captureOpts);
      window.removeEventListener('blur', handleWindowBlur);
      document.documentElement.removeEventListener('mouseleave', handlePointerExit);
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('pagehide', handlePageHide);
    };
  }, []);

  // Only run the RMS loudness leveler while audio is actively playing.
  useEffect(() => {
    if (!playing) return;
    const levelTimer = window.setInterval(() => {
      const audio = audioRef.current;
      if (!audio || audio.paused || document.hidden) return;
      const fx = audioFxMap.get(audio);
      if (!fx || fx.ctx.state !== 'running') return;
      fx.analyser.getFloatTimeDomainData(fx.data);
      let sum = 0;
      for (let i = 0; i < fx.data.length; i++) {
        const s = fx.data[i];
        sum += s * s;
      }
      const rms = Math.sqrt(sum / fx.data.length);
      if (rms < 0.01) return;
      const desired = Math.min(MAX_LEVEL_GAIN, Math.max(MIN_LEVEL_GAIN, TARGET_RMS / rms));
      const currentGain = fx.gain.gain.value;
      if (Math.abs(desired - currentGain) < 0.008) return;
      const timeConstant = desired < currentGain ? 0.08 : 0.55;
      fx.gain.gain.setTargetAtTime(desired, fx.ctx.currentTime, timeConstant);
    }, 80);

    return () => window.clearInterval(levelTimer);
  }, [playing]);

  const currentTrack = playlist[trackIndex];
  const nextBg = BACKGROUNDS[(bgIndex + 1) % BACKGROUNDS.length];

  const nextTrack = () => {
    if (playlist.length <= 1) return;
    setCurrent(0);
    setDuration(0);
    const nextIdx = trackIndex + 1;
    if (nextIdx >= playlist.length) {
      setPlaylist(buildShuffledPlaylist());
      setTrackIndex(0);
    } else {
      setTrackIndex(nextIdx);
    }
  };

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;
    audio.muted = false;
    audio.volume = getTargetVolume(audio);
    if (!enteredRef.current || document.hidden) return;
    audio.play().catch(() => {});
  }, [trackIndex]);

  const revealBgLayer = (layerId: number) => {
    if (bgFallbackTimerRef.current !== null) {
      window.clearTimeout(bgFallbackTimerRef.current);
      bgFallbackTimerRef.current = null;
    }
    if (bgReadyTimerRef.current !== null) {
      window.clearTimeout(bgReadyTimerRef.current);
    }
    bgReadyTimerRef.current = window.setTimeout(() => {
      if (bgLayersRef.current.length > 0 && bgLayersRef.current.some((l) => l.id === layerId && l.visible)) {
        return;
      }
      setBgLayers((prev) => {
        if (!prev.some((l) => l.id === layerId)) return prev;
        return prev.map((l) => (l.id === layerId ? { ...l, visible: true } : l));
      });
      if (bgClearTimerRef.current !== null) window.clearTimeout(bgClearTimerRef.current);
      bgClearTimerRef.current = window.setTimeout(() => {
        setBgLayers((prev) => {
          const target = prev.find((l) => l.id === layerId);
          return target ? [target] : prev;
        });
      }, BG_FADE_MS + 100);
    }, BG_READY_DELAY_MS);
  };

  const cycleBackground = () => {
    if (BACKGROUNDS.length <= 1) return;
    if (bgReadyTimerRef.current !== null) {
      window.clearTimeout(bgReadyTimerRef.current);
      bgReadyTimerRef.current = null;
    }
    if (bgClearTimerRef.current !== null) {
      window.clearTimeout(bgClearTimerRef.current);
      bgClearTimerRef.current = null;
    }
    if (bgFallbackTimerRef.current !== null) {
      window.clearTimeout(bgFallbackTimerRef.current);
      bgFallbackTimerRef.current = null;
    }

    const nextIndex = (bgIndex + 1) % BACKGROUNDS.length;
    const newId = bgLayerIdRef.current++;
    setBgIndex(nextIndex);
    setBgLayers((prev) => {
      const base = [...prev].reverse().find((l) => l.visible) ?? prev[prev.length - 1];
      return [...(base ? [base] : []), { id: newId, index: nextIndex, visible: false }];
    });

    bgFallbackTimerRef.current = window.setTimeout(() => {
      revealBgLayer(newId);
    }, BG_FALLBACK_MS);
  };

  const progress = duration > 0 ? Math.min(100, (current / duration) * 100) : 0;

  return (
    <div className={`page${entered ? ' is-entered' : ''}`}>
      <svg className="svg-defs" width="0" height="0" aria-hidden="true">
        <defs>
          <linearGradient id="icon-silver" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#b8b8bc" />
            <stop offset="100%" stopColor="#6e6e73" />
          </linearGradient>
          <linearGradient
            id="icon-silver-24"
            gradientUnits="userSpaceOnUse"
            x1="0"
            y1="3"
            x2="0"
            y2="21"
          >
            <stop offset="0%" stopColor="#b8b8bc" />
            <stop offset="100%" stopColor="#6e6e73" />
          </linearGradient>
        </defs>
      </svg>

      <div className="bg">
        {bgLayers.map((layer, pos) => {
          const bg = BACKGROUNDS[layer.index];
          const isTop = pos === bgLayers.length - 1;
          return (
            <div
              key={layer.id}
              className={`bg-layer${isTop ? ' bg-layer-front' : ''}${layer.visible ? ' is-visible' : ''}`}
              aria-hidden={!isTop}
            >
              <iframe
                className={`bg-frame${bg.cropUi ? ' bg-frame-crop' : ''}`}
                src={bg.url}
                title={`${bg.name} background`}
                loading="eager"
                tabIndex={isTop ? 0 : -1}
                style={isTop ? undefined : { pointerEvents: 'none' }}
                onLoad={isTop && !layer.visible ? () => revealBgLayer(layer.id) : undefined}
              />
            </div>
          );
        })}
      </div>

      <main className="frame">
        <article
          ref={cardRef}
          className={`card${profileShown ? ' is-shown' : ''}${profileExpanded ? ' is-expanded' : ''}`}
          tabIndex={profileShown ? 0 : -1}
          aria-hidden={!profileShown}
          aria-label={`${PROFILE.displayName} profile`}
          aria-expanded={profileExpanded}
          onPointerDown={(e) => {
            if (e.pointerType === 'touch') {
              profileLastTouchAtRef.current = Date.now();
              clearProfileTimers();
              profileTouchRef.current = true;
              setProfileExpanded((v) => !v);
            } else {
              profileTouchRef.current = false;
            }
          }}
          onPointerCancel={() => {
            profileTouchRef.current = false;
          }}
          onFocus={(e) => {
            const target = e.target as HTMLElement;
            if (target.matches(':focus-visible')) {
              clearProfileTimers();
              profileFocusVisibleRef.current = true;
              setProfileExpanded(true);
            }
          }}
          onBlur={(e) => {
            if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
              profileFocusVisibleRef.current = false;
              if (!profileHoverRef.current) {
                scheduleProfileCollapse();
              }
            }
          }}
          onKeyDown={(e) => {
            if (e.key === 'Escape') {
              profileFocusVisibleRef.current = false;
              profileHoverRef.current = false;
              clearProfileTimers();
              setProfileExpanded(false);
              e.currentTarget.blur();
            }
          }}
        >
          <div className="card-collapsed" aria-hidden={profileExpanded}>
            <span className="card-min-icon">
              <UserIcon />
              <span
                className="card-pill-dot"
                style={{ background: STATUS_COLORS[status] ?? STATUS_COLORS.offline }}
              />
            </span>
          </div>

          <div className="card-expanded">
            <div
              className="card-banner"
              style={banner ? { backgroundImage: `url(${banner})` } : undefined}
              aria-hidden="true"
            />
            <button
              type="button"
              className="card-bg-toggle"
              aria-label={`Change background to ${nextBg.name}`}
              data-name={nextBg.name}
              onPointerDown={(e) => e.stopPropagation()}
              onClick={(e) => {
                e.stopPropagation();
                cycleBackground();
              }}
            >
              <span className="card-bg-icon" aria-hidden="true">
                <SceneIcon />
              </span>
            </button>
            <div className="card-body">
              <nav className="card-socials" aria-label="Socials">
                {SOCIALS.map((social) => (
                  <a
                    key={social.name}
                    className="card-social"
                    href={social.url}
                    target="_blank"
                    rel="noreferrer"
                    aria-label={social.name}
                    style={{ '--tile-bg': social.bg } as CSSProperties}
                  >
                    <span className="card-social-window" aria-hidden="true">
                      <span className="card-social-slot card-social-slot-base">
                        <SocialIcon kind={social.icon} />
                      </span>
                      <span className="card-social-slot card-social-slot-fill">
                        <SocialIcon kind={social.icon} />
                      </span>
                    </span>
                  </a>
                ))}
              </nav>

              <div className="card-activity">
                <div className="mini-tv">
                  <span className="mini-tv-antennas" aria-hidden="true">
                    <i className="mini-tv-ant mini-tv-ant-l" />
                    <i className="mini-tv-ant mini-tv-ant-r" />
                  </span>
                  <div className="mini-tv-body">
                    <div
                      className={`mini-tv-screen${!activity.icon && !activity.isRoblox ? ' is-idle' : ''}`}
                    >
                      {activity.icon ? (
                        <img
                          className="card-activity-icon"
                          src={activity.icon}
                          alt={activity.title ?? 'Activity'}
                          draggable={false}
                          decoding="async"
                        />
                      ) : activity.isRoblox ? (
                        <span className="card-activity-fallback card-activity-roblox" aria-hidden="true">
                          <svg width="15" height="15" viewBox="0 0 24 24" fill="currentColor">
                            <path d="M5.164 0L0 18.627 18.836 24 24 5.373 5.164 0zm8.613 13.704l-3.481-.995.995-3.482 3.482.996-.996 3.481z" />
                          </svg>
                        </span>
                      ) : (
                        <span className="card-activity-fallback" aria-hidden="true">
                          <GamepadIcon />
                        </span>
                      )}
                      <div className="card-activity-info">
                        {activity.title && <span className="card-activity-title">{activity.title}</span>}
                        {activitySub && <span className="card-activity-sub">{activitySub}</span>}
                      </div>
                    </div>
                    <div className="mini-tv-controls" aria-hidden="true">
                      <span className="mini-tv-dial" />
                      <span className="mini-tv-dial mini-tv-dial-b" />
                      <span className="mini-tv-grille">
                        <i />
                        <i />
                      </span>
                      <span
                        className="mini-tv-led"
                        style={{ background: STATUS_COLORS[status] ?? STATUS_COLORS.offline }}
                      />
                    </div>
                  </div>
                  <span className="mini-tv-feet" aria-hidden="true">
                    <i />
                    <i />
                  </span>
                </div>

                <div className="avatar-wrap">
                  <img className="avatar" src={avatar} alt={PROFILE.name} draggable={false} decoding="async" />
                  <span
                    className="status-dot"
                    style={{ background: STATUS_COLORS[status] ?? STATUS_COLORS.offline }}
                    title={status}
                  />
                </div>
              </div>
            </div>
          </div>
        </article>

        <section
          ref={islandRef}
          className={`island${playing ? ' is-playing' : ''}${expanded ? ' is-expanded' : ''}`}
          role="button"
          tabIndex={0}
          aria-label={`Now playing ${currentTrack.title} by ${currentTrack.artists}. Click for next song`}
          aria-expanded={expanded}
          onPointerDown={(e) => {
            if (e.pointerType === 'touch') {
              lastTouchAtRef.current = Date.now();
              clearIslandTimers();
              touchRef.current = true;
              setExpanded((v) => !v);
            } else {
              touchRef.current = false;
            }
          }}
          onPointerCancel={() => {
            touchRef.current = false;
          }}
          onFocus={(e) => {
            const target = e.target as HTMLElement;
            if (target.matches(':focus-visible')) {
              clearIslandTimers();
              focusVisibleRef.current = true;
              setExpanded(true);
            }
          }}
          onBlur={(e) => {
            if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
              focusVisibleRef.current = false;
              if (!hoverRef.current) {
                scheduleIslandCollapse();
              }
            }
          }}
          onClick={() => {
            if (touchRef.current) {
              touchRef.current = false;
              return;
            }
            nextTrack();
          }}
          onKeyDown={(e) => {
            if (e.key === 'Escape') {
              focusVisibleRef.current = false;
              hoverRef.current = false;
              clearIslandTimers();
              setExpanded(false);
              e.currentTarget.blur();
            }
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              nextTrack();
            }
          }}
        >
          <div className="island-collapsed" aria-hidden="true">
            <span className="eq-icon">
              <i />
              <i />
              <i />
              <i />
            </span>
          </div>

            <div className="island-expanded">
              <div className="island-music">
                <div className="island-main">
                  <img
                    className="island-expanded-cover"
                    src={currentTrack.cover}
                    alt={currentTrack.title}
                    draggable={false}
                    decoding="async"
                  />
                  <div className="island-info">
                    <div className="island-heading">
                      <h2 className="island-title">{currentTrack.title}</h2>
                      {currentTrack.explicit && <span className="island-explicit">E</span>}
                    </div>
                    <div className="island-sub">
                      <p className="island-artist">{currentTrack.artists}</p>
                      {currentTrack.artistBadge && (
                        <span className="island-explicit island-explicit-sub" aria-hidden="true">
                          {currentTrack.artistBadge}
                        </span>
                      )}
                    </div>
                  </div>
                  <span className="island-wave island-wave-large" aria-hidden="true">
                    <i />
                    <i />
                    <i />
                    <i />
                    <i />
                    <i />
                  </span>
                </div>

                <div
                  className="island-progress"
                  role="progressbar"
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-valuenow={Math.round(progress)}
                >
                  <span className="island-time">{formatTime(current)}</span>
                  <div className="island-track">
                    <span className="island-fill" style={{ width: `${progress}%` }} />
                  </div>
                  <span className="island-time island-time-right">
                    {`\u2212${formatTime(Math.max(0, duration - current))}`}
                  </span>
                </div>
              </div>
            </div>
          </section>
      </main>

      <audio
        ref={audioRef}
        src={currentTrack.src}
        loop={playlist.length <= 1}
        preload="auto"
        onPlay={() => {
          errorCountRef.current = 0;
          setPlaying(true);
        }}
        onPause={(e) => {
          setPlaying(false);
          if (
            enteredRef.current &&
            !document.hidden &&
            !e.currentTarget.ended &&
            e.currentTarget.readyState >= 2
          ) {
            e.currentTarget.muted = false;
            e.currentTarget.volume = getTargetVolume(e.currentTarget);
            e.currentTarget.play().catch(() => {});
          }
        }}
        onEnded={nextTrack}
        onError={() => {
          if (errorCountRef.current < playlist.length) {
            errorCountRef.current += 1;
            nextTrack();
          }
        }}
        onCanPlay={(e) => {
          if (enteredRef.current && !document.hidden && e.currentTarget.paused) {
            e.currentTarget.muted = false;
            e.currentTarget.volume = getTargetVolume(e.currentTarget);
            e.currentTarget.play().catch(() => {});
          }
        }}
        onVolumeChange={(e) => {
          if (e.currentTarget.muted) e.currentTarget.muted = false;
          const targetVol = getTargetVolume(e.currentTarget);
          if (Math.abs(e.currentTarget.volume - targetVol) > 0.001) {
            e.currentTarget.volume = targetVol;
          }
        }}
        onTimeUpdate={(e) => {
          const sec = Math.floor(e.currentTarget.currentTime);
          setCurrent((prev) => (prev === sec ? prev : sec));
        }}
        onLoadedMetadata={(e) => {
          const nextDur = e.currentTarget.duration;
          if (Number.isFinite(nextDur)) {
            setDuration((prev) => (prev === nextDur ? prev : nextDur));
          }
        }}
      />

      {stage !== 'entered' && (
        <button
          type="button"
          className={`overlay${stage === 'leaving' ? ' is-leaving' : ''}`}
          onClick={handleEnter}
          aria-label={`Enter ${PROFILE.displayName}`}
        />
      )}

    </div>
  );
}
