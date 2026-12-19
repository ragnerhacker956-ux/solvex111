import React from 'react';
import ReactDOM from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import { App } from './App';

declare global {
  interface BeforeInstallPromptEvent extends Event {
    prompt: () => Promise<void>;
    userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
  }

  interface Window {
    __solvexDeferredPrompt?: BeforeInstallPromptEvent | null;
  }
}

if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    window.__solvexDeferredPrompt = e as BeforeInstallPromptEvent;
    window.dispatchEvent(new Event('solvex:pwa-prompt'));
  });

  window.addEventListener('appinstalled', () => {
    window.__solvexDeferredPrompt = null;
    window.dispatchEvent(new Event('solvex:pwa-prompt'));
  });

  registerSW({
    immediate: true,
    onRegisterError(err) {
      console.warn('[PWA] Falha ao registrar service worker:', err);
    },
  });
}

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
