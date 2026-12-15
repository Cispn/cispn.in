import { useEffect, useState } from 'react';
import type { CSSProperties } from 'react';
import { Gamepad2 } from 'lucide-react';
import { PROFILE, SOCIALS } from './config';
import type { SocialKind } from './config';

/* ---------- live Discord avatar + status ---------- */

interface LanyardState {
  status: string;
  avatar: string | null;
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

/* ---------- icons ---------- */

interface IconProps {
  size?: number;
}

function GithubIcon({ size = 18 }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d="M12 .5C5.65.5.5 5.65.5 12c0 5.08 3.29 9.39 7.86 10.91.58.11.79-.25.79-.56 0-.28-.01-1.02-.02-2-3.2.7-3.88-1.54-3.88-1.54-.52-1.33-1.28-1.68-1.28-1.68-1.04-.71.08-.7.08-.7 1.15.08 1.76 1.18 1.76 1.18 1.02 1.75 2.68 1.25 3.33.96.1-.74.4-1.25.72-1.54-2.55-.29-5.24-1.28-5.24-5.69 0-1.26.45-2.29 1.18-3.1-.12-.29-.51-1.46.11-3.05 0 0 .97-.31 3.18 1.18a11.1 11.1 0 0 1 5.8 0c2.2-1.49 3.17-1.18 3.17-1.18.63 1.59.24 2.76.12 3.05.74.81 1.18 1.84 1.18 3.1 0 4.42-2.7 5.39-5.26 5.67.41.36.78 1.06.78 2.14 0 1.55-.01 2.8-.01 3.18 0 .31.21.68.8.56A11.52 11.52 0 0 0 23.5 12C23.5 5.65 18.35.5 12 .5z" />
    </svg>
  );
}

function InstagramIcon({ size = 18 }: IconProps) {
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

function SpotifyIcon({ size = 18 }: IconProps) {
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

function YoutubeIcon({ size = 18 }: IconProps) {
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
    case 'github':
      return <GithubIcon />;
    case 'instagram':
      return <InstagramIcon />;
    case 'spotify':
      return <SpotifyIcon />;
    case 'youtube':
      return <YoutubeIcon />;
    case 'roblox':
      return <Gamepad2 size={18} strokeWidth={1.75} aria-hidden="true" />;
  }
}

/* ---------- page ---------- */

export default function App() {
  const [entered, setEntered] = useState(false);
  const [videoReady, setVideoReady] = useState(false);
  const lanyard = useLanyard(PROFILE.discordId);

  const status = lanyard?.status ?? 'offline';
  const avatar = lanyard?.avatar
    ? `https://cdn.discordapp.com/avatars/${PROFILE.discordId}/${lanyard.avatar}.png?size=256`
    : PROFILE.avatarFallback;

  const enter = () => setEntered(true);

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
        <div className="profile">
          <div className="avatar-wrap">
            <img className="avatar" src={avatar} alt={PROFILE.name} draggable={false} />
            <span
              className="status-dot"
              style={{ background: STATUS_COLORS[status] ?? STATUS_COLORS.offline }}
              title={status}
            />
          </div>

          <h1 className="name">{PROFILE.displayName}</h1>
          <p className="tagline">{PROFILE.tagline}</p>

          <nav className="socials" aria-label="Socials">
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
        </div>

        <footer className="footer">
          © {new Date().getFullYear()} {PROFILE.name}
        </footer>
      </main>

      <div
        className="overlay"
        onClick={enter}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            enter();
          }
        }}
        role="button"
        tabIndex={0}
        aria-label="Enter site"
      >
        <div className="overlay-inner">
          <span className="overlay-mark">[ CISPN ]</span>
          <span className="overlay-hint">click to enter</span>
        </div>
      </div>
    </div>
  );
}
