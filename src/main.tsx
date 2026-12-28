import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import { initPwaInstallCapture } from './hooks/usePWAInstall';
import App from './App';
import './index.css';

initPwaInstallCapture();

if (typeof window !== 'undefined' && 'serviceWorker' in navigator) {
  if (import.meta.env.PROD) {
    registerSW({
      immediate: true,
    });
  } else {
    // Ensure stale Workbox Service Workers from prior builds cannot hijack Vite dev preview
    void navigator.serviceWorker.getRegistrations().then((regs) => {
      for (const reg of regs) {
        void reg.unregister();
      }
    });
    if ('caches' in window) {
      void caches.keys().then((keys) => {
        for (const k of keys) {
          if (k.startsWith('workbox-') || k.startsWith('bh-')) {
            void caches.delete(k);
          }
        }
      });
    }
  }
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>
);
