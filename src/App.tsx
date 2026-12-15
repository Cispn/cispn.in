import { useEffect, useRef, useState } from 'react';
import type { CSSProperties } from 'react';
import { Eye, Gamepad2 } from 'lucide-react';
import { PROFILE, SOCIALS } from './config';
import type { SocialKind } from './config';
import LoadingScreen from './LoadingScreen';
import EnterSwitch from './EnterSwitch';

/* ---------- live Discord avatar + status ---------- */

interface LanyardState {
  status: string;
  avatar: string | null;
  username: string | null;
}

const STATUS_COLORS: Record<string, string> = {
  online: '#23a55a',
  idle: '#f0b232',
  dnd: '#f23f43',
  offline: '#80848e',
};

function useLanyard(discordId: string) {
  const [state, setState] = useState<LanyardState | null>(null);

  useEffect(() => {
    let cancelled = false;

    const load = async () => {
      try {
        const res = await fetch(`https://api.lanyard.rest/v1/users/${discordId}`);
        if (!res.ok) return;
        const body = await res.json();
        if (!cancelled && body?.data?.discord_user) {
          setState({
            status: body.data.discord_status ?? 'offline',
            avatar: body.data.discord_user.avatar ?? null,
            username: body.data.discord_user.username ?? null,
          });
        }
      } catch {
        /* keep fallback avatar */
      }
    };

    load();
    const timer = setInterval(load, 60_000);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [discordId]);

  return state;
}

/* ---------- view counter ---------- */

function useViews(namespace: string, key: string) {
  const [views, setViews] = useState<number | null>(null);

  useEffect(() => {
    let cancelled = false;

    (async () => {
      try {
        const res = await fetch(`https://abacus.jasoncameron.dev/hit/${namespace}/${key}`);
        if (!res.ok) return;
        const body = await res.json();
        if (!cancelled && typeof body?.value === 'number') setViews(body.value);
      } catch {
        /* counter unavailable */
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [namespace, key]);

  return views;
}

/* ---------- icons ---------- */

interface IconProps {
  size?: number;
}

function DiscordIcon({ size = 17 }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d="M20.317 4.369a19.79 19.79 0 0 0-4.885-1.515.074.074 0 0 0-.079.037c-.21.375-.444.864-.608 1.249a18.27 18.27 0 0 0-5.487 0 12.64 12.64 0 0 0-.617-1.25.077.077 0 0 0-.079-.036 19.736 19.736 0 0 0-4.885 1.515.07.07 0 0 0-.032.027C.533 9.046-.32 13.58.099 18.057a.082.082 0 0 0 .031.057 19.9 19.9 0 0 0 5.993 3.03.078.078 0 0 0 .084-.028c.462-.63.874-1.295 1.226-1.994a.076.076 0 0 0-.041-.106 13.107 13.107 0 0 1-1.872-.892.077.077 0 0 1-.008-.128c.126-.094.252-.192.372-.291a.074.074 0 0 1 .077-.01c3.928 1.793 8.18 1.793 12.062 0a.074.074 0 0 1 .078.01c.12.099.246.198.373.292a.077.077 0 0 1-.006.127 12.299 12.299 0 0 1-1.873.892.077.077 0 0 0-.041.107c.36.698.772 1.362 1.225 1.993a.076.076 0 0 0 .084.028 19.839 19.839 0 0 0 6.002-3.03.077.077 0 0 0 .032-.054c.5-5.177-.838-9.674-3.549-13.66a.061.061 0 0 0-.031-.03zM8.02 15.33c-1.183 0-2.157-1.085-2.157-2.419 0-1.333.956-2.419 2.157-2.419 1.21 0 2.176 1.096 2.157 2.42 0 1.333-.956 2.418-2.157 2.418zm7.975 0c-1.183 0-2.157-1.085-2.157-2.419 0-1.333.955-2.419 2.157-2.419 1.21 0 2.176 1.096 2.157 2.42 0 1.333-.946 2.418-2.157 2.418z" />
    </svg>
  );
}

function GithubIcon({ size = 17 }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d="M12 .5C5.65.5.5 5.65.5 12c0 5.08 3.29 9.39 7.86 10.91.58.11.79-.25.79-.56 0-.28-.01-1.02-.02-2-3.2.7-3.88-1.54-3.88-1.54-.52-1.33-1.28-1.68-1.28-1.68-1.04-.71.08-.7.08-.7 1.15.08 1.76 1.18 1.76 1.18 1.02 1.75 2.68 1.25 3.33.96.1-.74.4-1.25.72-1.54-2.55-.29-5.24-1.28-5.24-5.69 0-1.26.45-2.29 1.18-3.1-.12-.29-.51-1.46.11-3.05 0 0 .97-.31 3.18 1.18a11.1 11.1 0 0 1 5.8 0c2.2-1.49 3.17-1.18 3.17-1.18.63 1.59.24 2.76.12 3.05.74.81 1.18 1.84 1.18 3.1 0 4.42-2.7 5.39-5.26 5.67.41.36.78 1.06.78 2.14 0 1.55-.01 2.8-.01 3.18 0 .31.21.68.8.56A11.52 11.52 0 0 0 23.5 12C23.5 5.65 18.35.5 12 .5z" />
    </svg>
  );
}

function InstagramIcon({ size = 17 }: IconProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.75}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <rect x="2" y="2" width="20" height="20" rx="5" ry="5" />
      <path d="M16 11.37A4 4 0 1 1 12.63 8 4 4 0 0 1 16 11.37z" />
      <line x1="17.5" y1="6.5" x2="17.51" y2="6.5" />
    </svg>
  );
}

function SpotifyIcon({ size = 17 }: IconProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.75}
      strokeLinecap="round"
      aria-hidden="true"
    >
      <circle cx="12" cy="12" r="10" />
      <path d="M7.4 14.6c3-1.1 6.1-1.1 9.2 0" />
      <path d="M6.7 11.4c3.5-1.3 7.1-1.3 10.6 0" />
      <path d="M7.1 8.2c3-1.1 6.8-1.1 9.8 0" />
    </svg>
  );
}

function YoutubeIcon({ size = 17 }: IconProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.75}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M2.5 17a24.12 24.12 0 0 1 0-10 2 2 0 0 1 1.4-1.4 49.56 49.56 0 0 1 16.2 0A2 2 0 0 1 21.5 7a24.12 24.12 0 0 1 0 10 2 2 0 0 1-1.4 1.4 49.55 49.55 0 0 1-16.2 0A2 2 0 0 1 2.5 17" />
      <path d="m10 15 5-3-5-3z" />
    </svg>
  );
}

function SocialIcon({ kind }: { kind: SocialKind }) {
  switch (kind) {
    case 'discord':
      return <DiscordIcon />;
    case 'github':
      return <GithubIcon />;
    case 'instagram':
      return <InstagramIcon />;
    case 'spotify':
      return <SpotifyIcon />;
    case 'youtube':
      return <YoutubeIcon />;
    case 'roblox':
      return <Gamepad2 size={17} strokeWidth={1.75} aria-hidden="true" />;
  }
}

/* ---------- helpers ---------- */

function formatTime(seconds: number) {
  if (!Number.isFinite(seconds) || seconds < 0) return '0:00';
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  return `${m}:${String(s).padStart(2, '0')}`;
}

/* ---------- cursor ---------- */

function ArrowCursor() {
  const ref = useRef<HTMLElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (window.matchMedia('(pointer: coarse)').matches) return;

    const root = document.documentElement;
    root.classList.add('has-cursor');

    let lx = 0;
    let ly = 0;
    let angle = -2.0071;
    let has = false;

    const onMove = (e: PointerEvent) => {
      const x = e.clientX;
      const y = e.clientY;

      if (has) {
        const dx = x - lx;
        const dy = y - ly;
        if (Math.hypot(dx, dy) > 1) {
          let next = Math.atan2(dy, dx);
          while (next - angle > Math.PI) next -= Math.PI * 2;
          while (next - angle < -Math.PI) next += Math.PI * 2;
          angle = next;
          el.style.setProperty('--angle', `${angle.toFixed(3)}rad`);
        }
      }

      el.style.setProperty('--x', `${x.toFixed(1)}px`);
      el.style.setProperty('--y', `${y.toFixed(1)}px`);
      el.classList.add('is-on');
      lx = x;
      ly = y;
      has = true;
    };

    const onLeave = () => el.classList.remove('is-on');
    const onDown = () => el.classList.add('is-down');
    const onUp = () => el.classList.remove('is-down');

    window.addEventListener('pointermove', onMove, { passive: true });
    window.addEventListener('pointerdown', onDown);
    window.addEventListener('pointerup', onUp);
    document.addEventListener('pointerleave', onLeave);
    window.addEventListener('blur', onLeave);

    return () => {
      root.classList.remove('has-cursor');
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerdown', onDown);
      window.removeEventListener('pointerup', onUp);
      document.removeEventListener('pointerleave', onLeave);
      window.removeEventListener('blur', onLeave);
    };
  }, []);

  return (
    <i className="cursor-arrow" ref={ref} aria-hidden="true">
      <img src="/cursor.png" alt="" draggable={false} />
    </i>
  );
}

/* ---------- page ---------- */

export default function App() {
  const [entered, setEntered] = useState(false);
  const [switching, setSwitching] = useState(false);
  const [videoReady, setVideoReady] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [current, setCurrent] = useState(0);
  const [duration, setDuration] = useState(0);
  const touchRef = useRef(false);
  const hoverRef = useRef(false);
  const introTimerRef = useRef<number | null>(null);
  const audioRef = useRef<HTMLAudioElement>(null);
  const lanyard = useLanyard(PROFILE.discordId);
  const views = useViews(PROFILE.views.namespace, PROFILE.views.key);

  useEffect(() => {
    return () => {
      if (introTimerRef.current !== null) window.clearTimeout(introTimerRef.current);
    };
  }, []);

  const status = lanyard?.status ?? 'offline';
  const handle = `@${lanyard?.username ?? PROFILE.handle}`;
  const avatar = lanyard?.avatar
    ? `https://cdn.discordapp.com/avatars/${PROFILE.discordId}/${lanyard.avatar}.png?size=256`
    : PROFILE.avatarFallback;

  const enter = () => {
    setEntered(true);
    setExpanded(true);
    if (introTimerRef.current !== null) window.clearTimeout(introTimerRef.current);
    introTimerRef.current = window.setTimeout(() => {
      if (!hoverRef.current) setExpanded(false);
    }, 2400);
    const audio = audioRef.current;
    if (audio) {
      audio.volume = 0.5;
      audio.play().catch(() => {});
    }
  };

  const toggleTrack = () => {
    const audio = audioRef.current;
    if (!audio) return;
    if (audio.paused) audio.play().catch(() => {});
    else audio.pause();
  };

  const progress = duration > 0 ? Math.min(100, (current / duration) * 100) : 0;

  return (
    <div className={`page${entered ? ' is-entered' : ''}`}>
      <div className="bg" aria-hidden="true">
        <video
          className={`bg-video${videoReady ? ' is-ready' : ''}`}
          src={PROFILE.background}
          autoPlay
          muted
          loop
          playsInline
          onCanPlay={() => setVideoReady(true)}
        />
        <div className="bg-veil" />
      </div>

      <main className="frame">
        <article className="card">
          <header className="card-head">
            <div className="avatar-wrap">
              <img className="avatar" src={avatar} alt={PROFILE.name} draggable={false} />
              <span
                className="status-dot"
                style={{ background: STATUS_COLORS[status] ?? STATUS_COLORS.offline }}
                title={status}
              />
            </div>

            <div className="identity">
              <h1 className="name">{PROFILE.displayName}</h1>
              <p className="handle">{handle}</p>
            </div>

            <div className="views" aria-label="Profile views">
              <Eye size={14} strokeWidth={1.75} aria-hidden="true" />
              <span>{views === null ? '—' : views.toLocaleString('en-US')}</span>
            </div>
          </header>

          <p className="bio">{PROFILE.bio}</p>

          <nav className="card-foot" aria-label="Socials">
            {SOCIALS.map((social) => (
              <a
                key={social.name}
                className="social"
                href={social.url}
                target="_blank"
                rel="noreferrer"
                aria-label={social.name}
                data-name={social.name}
                style={{ '--glow': social.glow } as CSSProperties}
              >
                <SocialIcon kind={social.icon} />
              </a>
            ))}
          </nav>
        </article>

        <div className="pill-wrap">
          <section
            className={`island${playing ? ' is-playing' : ''}${expanded ? ' is-expanded' : ''}`}
            role="button"
            tabIndex={0}
            aria-label={`${playing ? 'Pause' : 'Play'} ${PROFILE.track.title} by ${PROFILE.track.artists}`}
            aria-pressed={playing}
            aria-expanded={expanded}
            onPointerEnter={(e) => {
              if (e.pointerType !== 'touch') {
                hoverRef.current = true;
                setExpanded(true);
              }
            }}
            onPointerLeave={(e) => {
              if (e.pointerType !== 'touch') {
                hoverRef.current = false;
                setExpanded(false);
              }
            }}
            onPointerDown={(e) => {
              if (e.pointerType === 'touch') {
                touchRef.current = true;
                setExpanded((v) => !v);
              }
            }}
            onFocus={() => setExpanded(true)}
            onBlur={() => setExpanded(false)}
            onClick={() => {
              if (touchRef.current) {
                touchRef.current = false;
                return;
              }
              toggleTrack();
            }}
            onKeyDown={(e) => {
              if (e.key === 'Escape') {
                setExpanded(false);
                e.currentTarget.blur();
              }
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                toggleTrack();
              }
            }}
          >
            <div className="island-collapsed" aria-hidden="true">
              <div className="island-summary">
                <img
                  className="island-cover"
                  src={PROFILE.track.cover}
                  alt=""
                  draggable={false}
                />
                <span className="island-wave">
                  <i />
                  <i />
                  <i />
                  <i />
                  <i />
                  <i />
                </span>
              </div>
            </div>

            <div className="island-expanded">
              <div className="island-music">
                <div className="island-main">
                  <img
                    className="island-expanded-cover"
                    src={PROFILE.track.cover}
                    alt={PROFILE.track.title}
                    draggable={false}
                  />
                  <div className="island-info">
                    <div className="island-heading">
                      <h2 className="island-title">{PROFILE.track.title}</h2>
                      {PROFILE.track.explicit && <span className="island-explicit">E</span>}
                    </div>
                    <p className="island-artist">{PROFILE.track.artists}</p>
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
        </div>
      </main>

      <audio
        ref={audioRef}
        src={PROFILE.track.src}
        loop
        preload="auto"
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        onTimeUpdate={(e) => setCurrent(e.currentTarget.currentTime)}
        onLoadedMetadata={(e) => setDuration(e.currentTarget.duration)}
      />

      <div className={`overlay${switching ? ' is-switching' : ''}`}>
        <div className="overlay-inner">
          <EnterSwitch onToggle={() => setSwitching(true)} onEnter={enter} />
        </div>
      </div>

      <LoadingScreen />
      <ArrowCursor />
    </div>
  );
}
