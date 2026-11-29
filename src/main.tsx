import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import './lib/driveReturn'; // must run before the router reads the URL
import './index.css';

// Ask the browser not to evict IndexedDB (best effort; granted automatically
// for installed PWAs on most platforms).
navigator.storage?.persist?.().catch(() => {});

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
