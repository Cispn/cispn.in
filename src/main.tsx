import { StrictMode, lazy, Suspense } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import './index.css';

const editor = /^\/keyframe\/?$/.test(location.pathname);
const Studio = lazy(() => import('./Studio'));
if (editor) {
  document.title = 'Keyframe · Cispn';
  document.documentElement.style.background = '#0c0c0e';
  document.body.style.background = '#0c0c0e';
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
