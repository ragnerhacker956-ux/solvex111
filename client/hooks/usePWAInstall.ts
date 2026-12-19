import { useCallback, useEffect, useState } from 'react';

export type PWAInstallOutcome = 'installed' | 'dismissed' | 'shared' | 'guide';

export interface PWAInstallState {
  isInstallable: boolean;
  isInstalled: boolean;
  isIOS: boolean;
  isAndroid: boolean;
  isInAppBrowser: boolean;
  isInIframe: boolean;
  canNativeShare: boolean;
  install: () => Promise<boolean>;
  triggerInstantInstall: () => Promise<PWAInstallOutcome>;
  openIOSShareSheet: () => Promise<boolean>;
}

function detectStandalone(): boolean {
  if (typeof window === 'undefined') return false;
  return (
    window.matchMedia('(display-mode: standalone)').matches ||
    window.matchMedia('(display-mode: minimal-ui)').matches ||
    window.matchMedia('(display-mode: fullscreen)').matches ||
    (window.navigator as unknown as { standalone?: boolean }).standalone === true
  );
}

function detectIframe(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.self !== window.top;
  } catch {
    return true;
  }
}

export function usePWAInstall(): PWAInstallState {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(() =>
    typeof window !== 'undefined' ? (window.__solvexDeferredPrompt ?? null) : null
  );
  const [isInstalled, setIsInstalled] = useState<boolean>(detectStandalone);
  const [isIOS, setIsIOS] = useState(false);
  const [isAndroid, setIsAndroid] = useState(false);
  const [isInAppBrowser, setIsInAppBrowser] = useState(false);
  const [isInIframe, setIsInIframe] = useState<boolean>(detectIframe);
  const [canNativeShare, setCanNativeShare] = useState(false);

  useEffect(() => {
    setIsInstalled(detectStandalone());
    setIsInIframe(detectIframe());

    const ua = window.navigator.userAgent.toLowerCase();
    const iosDevice =
      /iphone|ipad|ipod/.test(ua) ||
      (window.navigator.platform === 'MacIntel' && window.navigator.maxTouchPoints > 1);
    setIsIOS(iosDevice);
    setIsAndroid(/android/.test(ua));
    setIsInAppBrowser(/fban|fbav|instagram|whatsapp|micromessenger|line\//.test(ua));
    setCanNativeShare(typeof window.navigator.share === 'function');

    const syncFromWindow = () => {
      setDeferredPrompt(window.__solvexDeferredPrompt ?? null);
      if (detectStandalone()) setIsInstalled(true);
    };

    syncFromWindow();

    const handleBeforeInstallPrompt = (e: Event) => {
      e.preventDefault();
      const promptEvt = e as BeforeInstallPromptEvent;
      window.__solvexDeferredPrompt = promptEvt;
      setDeferredPrompt(promptEvt);
    };

    const handleAppInstalled = () => {
      setIsInstalled(true);
      window.__solvexDeferredPrompt = null;
      setDeferredPrompt(null);
    };

    const mq = window.matchMedia('(display-mode: standalone)');
    const handleDisplayChange = (evt: MediaQueryListEvent) => {
      if (evt.matches) setIsInstalled(true);
    };

    window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
    window.addEventListener('appinstalled', handleAppInstalled);
    window.addEventListener('solvex:pwa-prompt', syncFromWindow);
    mq.addEventListener?.('change', handleDisplayChange);

    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
      window.removeEventListener('appinstalled', handleAppInstalled);
      window.removeEventListener('solvex:pwa-prompt', syncFromWindow);
      mq.removeEventListener?.('change', handleDisplayChange);
    };
  }, []);

  const install = useCallback(async () => {
    const promptEvt = deferredPrompt || window.__solvexDeferredPrompt;
    if (!promptEvt) return false;
    try {
      await promptEvt.prompt();
      const { outcome } = await promptEvt.userChoice;
      window.__solvexDeferredPrompt = null;
      setDeferredPrompt(null);
      if (outcome === 'accepted') {
        setIsInstalled(true);
        return true;
      }
      return false;
    } catch {
      return false;
    }
  }, [deferredPrompt]);

  const openIOSShareSheet = useCallback(async () => {
    if (typeof window === 'undefined' || typeof window.navigator.share !== 'function') {
      return false;
    }
    try {
      await window.navigator.share({
        title: 'Solvex Cybersecurity',
        text: 'Escolha "Adicionar à Tela de Início" para instalar o app Solvex.',
        url: window.location.origin,
      });
      return true;
    } catch {
      return false;
    }
  }, []);

  const triggerInstantInstall = useCallback(async (): Promise<PWAInstallOutcome> => {
    // 1. Android / Chromium / Edge: trigger native OS installation dialog immediately
    const promptEvt = deferredPrompt || window.__solvexDeferredPrompt;
    if (promptEvt) {
      const accepted = await install();
      return accepted ? 'installed' : 'dismissed';
    }

    // 2. iPhone / iPad Safari (top-level): trigger native iOS Share sheet right on click
    if (isIOS && !isInIframe && !isInAppBrowser && canNativeShare) {
      const shared = await openIOSShareSheet();
      return shared ? 'shared' : 'guide';
    }

    // 3. Fallback when previewed inside iframe, in-app browser, or desktop Safari/Firefox
    return 'guide';
  }, [deferredPrompt, install, isIOS, isInIframe, isInAppBrowser, canNativeShare, openIOSShareSheet]);

  return {
    isInstallable: Boolean(deferredPrompt),
    isInstalled,
    isIOS,
    isAndroid,
    isInAppBrowser,
    isInIframe,
    canNativeShare,
    install,
    triggerInstantInstall,
    openIOSShareSheet,
  };
}
