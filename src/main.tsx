import { StrictMode, lazy, Suspense } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import './index.css';

const legacy = /^\/keyframe\/?$/.test(location.pathname);
if (legacy) history.replaceState(null, '', '/editor');
const editor = legacy || /^\/editor\/?$/.test(location.pathname);
const Studio = lazy(() => import('./Studio'));
if (editor) {
  document.title = 'Cispn Studio & / editor';
  document.documentElement.style.background = '#0c0c0e';
  document.body.style.background = '#0c0c0e';
  let icon = document.querySelector<HTMLLinkElement>('link[rel="icon"]');
  if (!icon) {
    icon = document.createElement('link');
    icon.rel = 'icon';
    document.head.appendChild(icon);
  }
  icon.type = 'image/png';
  icon.href = '/studio-icon.png';
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    {editor ? (
      <Suspense fallback={null}>
        <Studio />
      </Suspense>
    ) : (
      <App />
    )}
  </StrictMode>,
);
