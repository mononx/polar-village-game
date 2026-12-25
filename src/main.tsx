/// <reference types="vite/client" />
import React from 'react';
import ReactDOM from 'react-dom/client';
import { App } from './App';
import './index.css';

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);

if (typeof window !== 'undefined') {
  window.addEventListener('vite:preloadError', (event) => {
    const reloadKey = 'polar_chunk_preload_reloaded_at';
    try {
      const last = Number(sessionStorage.getItem(reloadKey) || '0');
      if (Date.now() - last < 15_000) return;
      sessionStorage.setItem(reloadKey, String(Date.now()));
    } catch {
      // ignore storage errors
    }
    event.preventDefault();
    window.location.reload();
  });
}

if ('serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js', { updateViaCache: 'none' }).catch(() => {
      // ignore service worker registration failures in restricted environments
    });
  });
}
