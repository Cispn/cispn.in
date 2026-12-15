import { useEffect, useState } from 'react';
import './loading.css';

const MIN_DISPLAY_MS = 2400;
const MAX_DISPLAY_MS = 3800;
const FADE_DURATION_MS = 600;

/** Fullscreen Lego loading screen shown on initial page open. */
export default function LoadingScreen() {
  const [fading, setFading] = useState(false);
  const [mounted, setMounted] = useState(true);

  useEffect(() => {
    let minElapsed = false;
    let pageLoaded = document.readyState === 'complete';
    let dismissed = false;

    const dismiss = () => {
      if (dismissed) return;
      dismissed = true;
      setFading(true);
    };

    const tryDismiss = () => {
      if (minElapsed && pageLoaded) dismiss();
    };

    const onLoad = () => {
      pageLoaded = true;
      tryDismiss();
    };

    if (!pageLoaded) {
      window.addEventListener('load', onLoad, { once: true });
    }

    const minTimer = setTimeout(() => {
      minElapsed = true;
      tryDismiss();
    }, MIN_DISPLAY_MS);

    const maxTimer = setTimeout(dismiss, MAX_DISPLAY_MS);

    return () => {
      window.removeEventListener('load', onLoad);
      clearTimeout(minTimer);
      clearTimeout(maxTimer);
    };
  }, []);

  useEffect(() => {
    if (!fading) return;
    const unmountTimer = setTimeout(() => setMounted(false), FADE_DURATION_MS);
    return () => clearTimeout(unmountTimer);
  }, [fading]);

  if (!mounted) return null;

  return (
    <div
      className={`loading-screen${fading ? ' is-done' : ''}`}
      role="status"
      aria-label="Loading"
    >
      <div className="legos" aria-hidden="true">
        <div className="lego blue" />
        <div className="lego red" />
        <div className="lego yellow" />
      </div>
    </div>
  );
}
