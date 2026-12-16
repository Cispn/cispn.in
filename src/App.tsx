import { useEffect, useRef, useState } from 'react';
import { Gamepad2 } from 'lucide-react';
import { PROFILE } from './config';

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
      try {
        const res = await fetch(`https://discord.com/api/v10/applications/${game.application_id}/rpc`);
        if (res.ok) {
          const app = await res.json();
          if (app?.icon) {
            icon = `https://cdn.discordapp.com/app-icons/${game.application_id}/${app.icon}.png?size=512`;
          }
        }
      } catch {
        /* ignore icon fetch failure */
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

function useLanyard(discordId: string) {
  const [state, setState] = useState<LanyardState | null>(null);

  useEffect(() => {
    let cancelled = false;
    let ws: WebSocket | null = null;
    let heartbeatTimer: number | null = null;
    let reconnectTimer: number | null = null;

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
      const activity = await resolveActivity(data);
      if (!cancelled) {
        setState({
          status: data.discord_status ?? 'offline',
          avatar: data.discord_user.avatar ?? null,
          username: data.discord_user.username ?? null,
          activity,
        });
      }
    };

    const loadRest = async () => {
      try {
        const res = await fetch(`https://api.lanyard.rest/v1/users/${discordId}`);
        if (!res.ok) return;
        const body = await res.json();
        if (body?.data) await applyPayload(body.data);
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

      ws.onclose = () => {
        if (heartbeatTimer !== null) {
          window.clearInterval(heartbeatTimer);
          heartbeatTimer = null;
        }
        if (!cancelled) {
          reconnectTimer = window.setTimeout(connect, 5000);
        }
      };
    };

    loadRest();
    connect();

    return () => {
      cancelled = true;
      if (heartbeatTimer !== null) window.clearInterval(heartbeatTimer);
      if (reconnectTimer !== null) window.clearTimeout(reconnectTimer);
      ws?.close();
    };
  }, [discordId]);

  return state;
}

function useDiscordBanner(discordId: string) {
  const [banner, setBanner] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;

    (async () => {
      try {
        const res = await fetch(`https://dcdn.dstn.to/profile/${discordId}`);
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
    };
  }, [discordId]);

  return banner;
}

/* ---------- helpers ---------- */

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

export default function App() {
  const [entered, setEntered] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [profileExpanded, setProfileExpanded] = useState(false);
  const [current, setCurrent] = useState(0);
  const [duration, setDuration] = useState(0);
  const [now, setNow] = useState(() => Date.now());
  const touchRef = useRef(false);
  const hoverRef = useRef(false);
  const introTimerRef = useRef<number | null>(null);
  const profileTouchRef = useRef(false);
  const profileHoverRef = useRef(false);
  const profileIntroTimerRef = useRef<number | null>(null);
  const audioRef = useRef<HTMLAudioElement>(null);
  const lanyard = useLanyard(PROFILE.discordId);
  const banner = useDiscordBanner(PROFILE.discordId);

  useEffect(() => {
    return () => {
      if (introTimerRef.current !== null) window.clearTimeout(introTimerRef.current);
      if (profileIntroTimerRef.current !== null) window.clearTimeout(profileIntroTimerRef.current);
    };
  }, []);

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
    setEntered(true);
    setExpanded(true);
    setProfileExpanded(true);
    if (introTimerRef.current !== null) window.clearTimeout(introTimerRef.current);
    introTimerRef.current = window.setTimeout(() => {
      if (!hoverRef.current) setExpanded(false);
    }, 2400);
    if (profileIntroTimerRef.current !== null) window.clearTimeout(profileIntroTimerRef.current);
    profileIntroTimerRef.current = window.setTimeout(() => {
      if (!profileHoverRef.current) setProfileExpanded(false);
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
        <article
          className={`card${profileExpanded ? ' is-expanded' : ''}`}
          tabIndex={0}
          aria-label={`${PROFILE.displayName} profile`}
          aria-expanded={profileExpanded}
          onPointerEnter={(e) => {
            if (e.pointerType !== 'touch') {
              profileHoverRef.current = true;
              setProfileExpanded(true);
            }
          }}
          onPointerLeave={(e) => {
            if (e.pointerType !== 'touch') {
              profileHoverRef.current = false;
              setProfileExpanded(false);
            }
          }}
          onPointerDown={(e) => {
            if (e.pointerType === 'touch') {
              profileTouchRef.current = true;
              setProfileExpanded((v) => !v);
            }
          }}
          onFocus={() => setProfileExpanded(true)}
          onBlur={() => setProfileExpanded(false)}
          onKeyDown={(e) => {
            if (e.key === 'Escape') {
              setProfileExpanded(false);
              e.currentTarget.blur();
            }
          }}
        >
          <div className="card-collapsed" aria-hidden={profileExpanded}>
            <div className="card-pill-avatar-wrap">
              <img className="card-pill-avatar" src={avatar} alt="" draggable={false} />
              <span
                className="card-pill-dot"
                style={{ background: STATUS_COLORS[status] ?? STATUS_COLORS.offline }}
              />
            </div>
            <span className="card-pill-name">{PROFILE.displayName}</span>
          </div>

          <div className="card-expanded">
            <div
              className="card-banner"
              style={banner ? { backgroundImage: `url(${banner})` } : undefined}
              aria-hidden="true"
            />
            <div className="card-body">
              <div className="card-activity">
                <div className="card-activity-left">
                  {activity.icon ? (
                    <img
                      className="card-activity-icon"
                      src={activity.icon}
                      alt={activity.title ?? 'Activity'}
                      draggable={false}
                    />
                  ) : activity.isRoblox ? (
                    <span className="card-activity-fallback card-activity-roblox" aria-hidden="true">
                      <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor">
                        <path d="M5.164 0L0 18.627 18.836 24 24 5.373 5.164 0zm8.613 13.704l-3.481-.995.995-3.482 3.482.996-.996 3.481z" />
                      </svg>
                    </span>
                  ) : (
                    <span className="card-activity-fallback" aria-hidden="true">
                      <Gamepad2 size={18} strokeWidth={1.75} />
                    </span>
                  )}
                  <div className="card-activity-info">
                    {activity.title && <span className="card-activity-title">{activity.title}</span>}
                    {activitySub && <span className="card-activity-sub">{activitySub}</span>}
                  </div>
                </div>

                <div className="avatar-wrap">
                  <img className="avatar" src={avatar} alt={PROFILE.name} draggable={false} />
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
