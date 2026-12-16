import { useEffect, useRef, useState } from 'react';
import { Crown, Eye, Flame, Snowflake, Sparkles } from 'lucide-react';
import { PROFILE, SOCIALS } from './config';
import SocialsRedes from './SocialsRedes';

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

/* ---------- helpers ---------- */

function formatTime(seconds: number) {
  if (!Number.isFinite(seconds) || seconds < 0) return '0:00';
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  return `${m}:${String(s).padStart(2, '0')}`;
}

/* ---------- page ---------- */

export default function App() {
  const [entered, setEntered] = useState(false);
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

  useEffect(() => {
    let minElapsed = false;
    let pageLoaded = document.readyState === 'complete';
    let done = false;

    const finish = () => {
      if (done) return;
      done = true;
      enter();
    };

    const tryFinish = () => {
      if (minElapsed && pageLoaded) finish();
    };

    const onLoad = () => {
      pageLoaded = true;
      tryFinish();
    };

    if (!pageLoaded) window.addEventListener('load', onLoad, { once: true });
    const minTimer = window.setTimeout(() => {
      minElapsed = true;
      tryFinish();
    }, 1000);
    const maxTimer = window.setTimeout(finish, 1800);

    return () => {
      window.removeEventListener('load', onLoad);
      window.clearTimeout(minTimer);
      window.clearTimeout(maxTimer);
    };
  }, []);

  useEffect(() => {
    const unlockAudio = (e: Event) => {
      if ((e.target as HTMLElement | null)?.closest('.island')) return;
      const audio = audioRef.current;
      if (audio && audio.paused) {
        audio.volume = 0.5;
        audio.play().catch(() => {});
      }
      window.removeEventListener('pointerdown', unlockAudio);
      window.removeEventListener('keydown', unlockAudio);
    };

    window.addEventListener('pointerdown', unlockAudio);
    window.addEventListener('keydown', unlockAudio);
    return () => {
      window.removeEventListener('pointerdown', unlockAudio);
      window.removeEventListener('keydown', unlockAudio);
    };
  }, []);

  const toggleTrack = () => {
    const audio = audioRef.current;
    if (!audio) return;
    if (audio.paused) audio.play().catch(() => {});
    else audio.pause();
  };

  const progress = duration > 0 ? Math.min(100, (current / duration) * 100) : 0;

  return (
    <div className={`page${entered ? ' is-entered' : ''}`}>
      <div className="bg">
        <iframe
          className="bg-frame"
          src="https://webgpu.toys/specimen/?clean"
          title="Specimen background"
          loading="eager"
        />
      </div>

      <main className="frame">
        <article className="card">
          <div className="card-banner" aria-hidden="true" />
          <div className="card-body">
            <div className="avatar-wrap">
              <img className="avatar" src={avatar} alt={PROFILE.name} draggable={false} />
              <svg
                className="santa-hat"
                viewBox="0 0 64 64"
                fill="none"
                aria-hidden="true"
              >
                <path
                  d="M12 40C14 21 28 11 45 14C50 15 53 19 53 24C46 21 38 23 36 30L44 40H12Z"
                  fill="#dc2626"
                />
                <path
                  d="M14 38C16 24 27 16 40 16C34 19 26 26 22 38H14Z"
                  fill="#ef4444"
                  opacity="0.65"
                />
                <circle cx="53" cy="24" r="6" fill="#ffffff" />
                <rect x="8" y="37" width="40" height="10" rx="5" fill="#ffffff" />
              </svg>
              <span
                className="status-dot"
                style={{ background: STATUS_COLORS[status] ?? STATUS_COLORS.offline }}
                title={status}
              />
            </div>

            <h1 className="name">{PROFILE.displayName}</h1>

            <div className="card-badges">
              <span className="badge badge--purple" aria-hidden="true">
                <Crown size={14} strokeWidth={2} />
              </span>
              <span className="badge badge--blue" aria-hidden="true">
                <Snowflake size={14} strokeWidth={2} />
              </span>
              <span className="badge badge--amber" aria-hidden="true">
                <Sparkles size={14} strokeWidth={2} />
              </span>
              <span className="badge badge--red" aria-hidden="true">
                <Flame size={14} strokeWidth={2} />
              </span>
              <div className="views" aria-label="Profile views">
                <Eye size={13} strokeWidth={2} aria-hidden="true" />
                <span>{views === null ? '—' : views.toLocaleString('en-US')}</span>
              </div>
            </div>

            <p className="bio">{PROFILE.bio}</p>
          </div>
        </article>

        <SocialsRedes socials={SOCIALS} />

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

      <div className="overlay" aria-hidden={entered}>
        <div className="overlay-inner">
          <span className="overlay-spinner" role="status" aria-label="Loading" />
        </div>
      </div>

    </div>
  );
}
