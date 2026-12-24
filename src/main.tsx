import { StrictMode, lazy, Suspense } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import './index.css';

const editor = /^\/keyframe\/?$/.test(location.pathname);
const Studio = lazy(() => import('./Studio'));
if (editor) document.title = 'Keyframe · Cispn';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    {editor ? (
      <Suspense fallback="Loading Keyframe…">
        <Studio />
      </Suspense>
    ) : (
      <App />
    )}
  </StrictMode>,
);
