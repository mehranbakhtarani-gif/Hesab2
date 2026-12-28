import { useCallback, useEffect, useState } from 'react';

export interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

interface PwaInstallSnapshot {
  deferredPrompt: BeforeInstallPromptEvent | null;
  isInstalled: boolean;
  isIOS: boolean;
  isInIframe: boolean;
}

const listeners = new Set<() => void>();
let initialized = false;

function detectIsStandalone(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return (
      window.matchMedia?.('(display-mode: standalone)').matches === true ||
      (window.navigator as unknown as { standalone?: boolean }).standalone === true
    );
  } catch {
    return false;
  }
}

function detectIsIOS(): boolean {
  if (typeof window === 'undefined') return false;
  const ua = (window.navigator?.userAgent || '').toLowerCase();
  const isTouchMac =
    ua.includes('macintosh') &&
    typeof window.navigator?.maxTouchPoints === 'number' &&
    window.navigator.maxTouchPoints > 1;
  return /iphone|ipad|ipod/.test(ua) || isTouchMac;
}

function detectIsInIframe(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.self !== window.top;
  } catch {
    return true;
  }
}

const store: PwaInstallSnapshot = {
  deferredPrompt: null,
  isInstalled: false,
  isIOS: false,
  isInIframe: false,
};

function notifyAll() {
  for (const listener of listeners) {
    listener();
  }
}

export function initPwaInstallCapture(): void {
  if (initialized || typeof window === 'undefined') return;
  initialized = true;

  store.isInstalled = detectIsStandalone();
  store.isIOS = detectIsIOS();
  store.isInIframe = detectIsInIframe();

  const onBeforeInstallPrompt = (e: Event) => {
    e.preventDefault();
    store.deferredPrompt = e as BeforeInstallPromptEvent;
    notifyAll();
  };

  const onAppInstalled = () => {
    store.isInstalled = true;
    store.deferredPrompt = null;
    notifyAll();
  };

  window.addEventListener('beforeinstallprompt', onBeforeInstallPrompt);
  window.addEventListener('appinstalled', onAppInstalled);

  try {
    const mq = window.matchMedia?.('(display-mode: standalone)');
    if (mq?.addEventListener) {
      mq.addEventListener('change', (ev) => {
        if (ev.matches) {
          store.isInstalled = true;
          store.deferredPrompt = null;
          notifyAll();
        }
      });
    }
  } catch {
    // ignore environments without matchMedia listener support
  }
}

// Initialize immediately on client bundle load so beforeinstallprompt fired during LoginGate is never missed
if (typeof window !== 'undefined') {
  initPwaInstallCapture();
}

export async function triggerPwaInstall(): Promise<boolean> {
  const promptEvt = store.deferredPrompt;
  if (!promptEvt) return false;
  try {
    await promptEvt.prompt();
    const { outcome } = await promptEvt.userChoice;
    store.deferredPrompt = null;
    if (outcome === 'accepted') {
      store.isInstalled = true;
      notifyAll();
      return true;
    }
    notifyAll();
    return false;
  } catch {
    return false;
  }
}

export function clearCapturedPwaPrompt(): void {
  if (!store.deferredPrompt) return;
  store.deferredPrompt = null;
  notifyAll();
}

export function usePWAInstall() {
  const [, setVersion] = useState(0);

  useEffect(() => {
    initPwaInstallCapture();
    const sync = () => setVersion((v) => v + 1);
    listeners.add(sync);
    return () => {
      listeners.delete(sync);
    };
  }, []);

  const install = useCallback(() => triggerPwaInstall(), []);

  return {
    deferredPrompt: store.deferredPrompt,
    isInstallable: Boolean(store.deferredPrompt),
    isInstalled: store.isInstalled,
    isIOS: store.isIOS,
    isInIframe: store.isInIframe,
    install,
  };
}
