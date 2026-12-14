import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource-variable/inter';
import './index.css';
import App from './App';
import { startDemo } from './lib/demo';

// /try (or /try/assistant etc.) opens the HCI prototype with sample data in this tab, no account needed.
if (window.location.pathname === '/try' || window.location.pathname.startsWith('/try/')) {
  startDemo();
  window.history.replaceState(null, '', window.location.pathname.replace(/^\/try/, '') || '/');
}

createRoot(document.getElementById('root')).render(<StrictMode><App /></StrictMode>);

// PWA: the service worker caches only the static app shell, never API responses (personal data).
if ('serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', () => { navigator.serviceWorker.register('/sw.js').catch(() => {}); });
}
