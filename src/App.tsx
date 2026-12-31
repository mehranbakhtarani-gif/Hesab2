import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { motion, MotionConfig } from 'motion/react';
import type { ThemeMode } from './core/domain/types';
import { getLastAuthDeviceId, lockVaultSession, type AuthSessionPhase } from './core/auth';
import { getSyncDeviceInfo, type SyncDeviceId } from './core/sync/types';
import {
  getAllScopedStorageKeys,
  readPublicCompanyTitle,
  reconcileAndHydrateVault,
  type VaultHydrationReport,
} from './core/storage/localStorage';
import { BackgroundScene } from './ui/components/BackgroundScene';
import { BH_EASE } from './ui/components/MotionPrimitives';
import { LoginGate, type LoginSuccessOptions } from './ui/pages/LoginGate';
import { AppErrorBoundary, isDynamicImportError } from './ui/components/AppErrorBoundary';

type ShellModule = typeof import('./ui/AuthenticatedAppShell');

const SHELL_RELOAD_KEY = 'bh_shell_chunk_reload_at';
let shellModulePromise: Promise<ShellModule> | null = null;

function waitMs(ms: number): Promise<void> {
  return new Promise((resolve) => window.setTimeout(resolve, ms));
}

async function importShellAttempt(attempt: number): Promise<ShellModule> {
  if (import.meta.env.DEV && attempt > 0) {
    // Bypass Chromium's negative module cache for a previously failed ESM fetch in dev mode
    const url = `/src/ui/AuthenticatedAppShell.tsx?retry=${Date.now()}-${attempt}`;
    return (await import(/* @vite-ignore */ url)) as ShellModule;
  }
  return import('./ui/AuthenticatedAppShell');
}

function loadAuthenticatedShell(): Promise<ShellModule> {
  if (shellModulePromise) return shellModulePromise;

  const task = (async () => {
    const delays = [0, 450, 1100];
    let lastError: unknown;
    for (let i = 0; i < delays.length; i++) {
      if (delays[i] > 0) await waitMs(delays[i]);
      try {
        return await importShellAttempt(i);
      } catch (err) {
        lastError = err;
        if (!isDynamicImportError(err)) throw err;
      }
    }

    // In production, recover once if a fresh deploy replaced the hashed chunk
    if (!import.meta.env.DEV && typeof window !== 'undefined') {
      try {
        const lastReload = Number(window.sessionStorage.getItem(SHELL_RELOAD_KEY) || '0');
        if (!Number.isFinite(lastReload) || Date.now() - lastReload > 15_000) {
          window.sessionStorage.setItem(SHELL_RELOAD_KEY, String(Date.now()));
          window.location.reload();
        }
      } catch {
        // ignore storage errors
      }
    }

    throw lastError;
  })();

  shellModulePromise = task;
  task.catch(() => {
    if (shellModulePromise === task) {
      shellModulePromise = null;
    }
  });
  return task;
}

const DEFAULT_COMPANY_TITLE = 'شرکت بازرگانی و تولیدی بیلیون حساب';

function readInitialThemeMode(): ThemeMode {
  if (typeof window === 'undefined') return 'light';
  try {
    const raw = window.localStorage.getItem('billion_hesab_theme_mode_v2');
    if (raw) {
      const parsed = JSON.parse(raw) as unknown;
      if (parsed === 'light' || parsed === 'dark' || parsed === 'aura') return parsed;
      if (parsed && typeof parsed === 'object' && 'data' in parsed) {
        const d = (parsed as { data?: unknown }).data;
        if (d === 'light' || d === 'dark' || d === 'aura') return d;
      }
    }
    const legacy = window.localStorage.getItem('billion_hesab_theme_v2');
    if (legacy) {
      const parsedLegacy = JSON.parse(legacy) as unknown;
      if (parsedLegacy === true) return 'dark';
      if (parsedLegacy && typeof parsedLegacy === 'object' && (parsedLegacy as { data?: unknown }).data === true) {
        return 'dark';
      }
    }
  } catch {
    // ignore storage errors
  }
  return 'light';
}

export default function App() {
  const [authPhase, setAuthPhase] = useState<AuthSessionPhase>('locked');
  const [activeDeviceId, setActiveDeviceId] = useState<SyncDeviceId>(() => getLastAuthDeviceId());
  const [loginNotice, setLoginNotice] = useState<string | null>(null);
  const [themeMode, setThemeMode] = useState<ThemeMode>(readInitialThemeMode);
  const [companyName, setCompanyName] = useState<string>(() =>
    readPublicCompanyTitle(DEFAULT_COMPANY_TITLE)
  );
  const [hydrationReport, setHydrationReport] = useState<VaultHydrationReport | null>(null);
  const [shellRetryVersion, setShellRetryVersion] = useState(0);
  const revealTimerRef = useRef<number | null>(null);

  const AuthenticatedAppShell = useMemo(
    () => lazy(loadAuthenticatedShell),
    [shellRetryVersion]
  );

  useEffect(() => {
    const isDarkVisual = themeMode === 'dark' || themeMode === 'aura';
    document.documentElement.classList.toggle('dark', isDarkVisual);
    document.documentElement.classList.toggle('aura', themeMode === 'aura');
    try {
      window.localStorage.setItem('billion_hesab_theme_mode_v2', JSON.stringify(themeMode));
      window.localStorage.setItem('billion_hesab_theme_v2', JSON.stringify(isDarkVisual));
    } catch {
      // ignore
    }
  }, [themeMode]);

  useEffect(() => {
    // Wait until page finishes loading before gently prefetching the main workspace chunk
    let idleId: number | null = null;
    let timerId: number | null = null;
    const w = window as Window & {
      requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
      cancelIdleCallback?: (id: number) => void;
    };
    const startPrefetch = () => {
      if (typeof w.requestIdleCallback === 'function') {
        idleId = w.requestIdleCallback(
          () => {
            void loadAuthenticatedShell().catch(() => {});
          },
          { timeout: 2500 }
        );
      } else {
        timerId = window.setTimeout(() => {
          void loadAuthenticatedShell().catch(() => {});
        }, 1200);
      }
    };

    if (document.readyState === 'complete') {
      startPrefetch();
    } else {
      window.addEventListener('load', startPrefetch, { once: true });
    }

    return () => {
      window.removeEventListener('load', startPrefetch);
      if (idleId !== null && typeof w.cancelIdleCallback === 'function') {
        w.cancelIdleCallback(idleId);
      }
      if (timerId !== null) {
        window.clearTimeout(timerId);
      }
      if (revealTimerRef.current !== null) {
        window.clearTimeout(revealTimerRef.current);
      }
    };
  }, []);

  const handleCycleThemeMode = useCallback(() => {
    setThemeMode((prev) => (prev === 'light' ? 'dark' : prev === 'dark' ? 'aura' : 'light'));
  }, []);

  const handleAuthenticated = useCallback(
    async (deviceId: SyncDeviceId, options: LoginSuccessOptions) => {
      const report = await reconcileAndHydrateVault(getAllScopedStorageKeys());
      const label = getSyncDeviceInfo(deviceId).labelFa;
      setHydrationReport(report);
      setActiveDeviceId(deviceId);
      setCompanyName(readPublicCompanyTitle(DEFAULT_COMPANY_TITLE));
      setLoginNotice(
        options.firstTimeEnrolled
          ? `رمز شخصی دستگاه «${label}» ثبت و داده‌ها رمزنگاری شدند.`
          : `خوش آمدید — دستگاه فعال: ${label}`
      );
      setAuthPhase('revealing');
      if (revealTimerRef.current !== null) {
        window.clearTimeout(revealTimerRef.current);
      }
      revealTimerRef.current = window.setTimeout(() => {
        setAuthPhase('authenticated');
        revealTimerRef.current = null;
      }, 400);
    },
    []
  );

  const handleLockRequested = useCallback(() => {
    if (revealTimerRef.current !== null) {
      window.clearTimeout(revealTimerRef.current);
      revealTimerRef.current = null;
    }
    lockVaultSession();
    setHydrationReport(null);
    setCompanyName(readPublicCompanyTitle(DEFAULT_COMPANY_TITLE));
    setAuthPhase('locked');
  }, []);

  if (authPhase === 'locked') {
    return (
      <MotionConfig reducedMotion="user">
        <div
          dir="rtl"
          className="relative min-h-[100dvh] w-full overflow-x-clip bg-light-surface dark:bg-dark-surface text-light-on-surface dark:text-dark-on-surface"
        >
          <BackgroundScene />
          <LoginGate
            companyName={companyName}
            themeMode={themeMode}
            onCycleThemeMode={handleCycleThemeMode}
            exiting={false}
            onAuthenticated={handleAuthenticated}
          />
        </div>
      </MotionConfig>
    );
  }

  return (
    <MotionConfig reducedMotion="user">
      <motion.div
        initial={authPhase === 'revealing' ? { opacity: 0.72, scale: 0.992 } : false}
        animate={{ opacity: 1, scale: 1 }}
        transition={{ duration: 0.36, ease: BH_EASE }}
        className={authPhase === 'revealing' ? 'bh-shell-enter' : ''}
      >
        <AppErrorBoundary
          onRetry={() => {
            shellModulePromise = null;
            setShellRetryVersion((v) => v + 1);
          }}
        >
          <Suspense
            fallback={
              <div
                dir="rtl"
                className="min-h-[100dvh] w-full flex items-center justify-center bg-light-surface dark:bg-dark-surface text-light-on-surface dark:text-dark-on-surface text-[13px] font-semibold"
              >
                در حال آماده‌سازی فضای کار حسابداری...
              </div>
            }
          >
            <AuthenticatedAppShell
              revealing={authPhase === 'revealing'}
              authenticatedDeviceId={activeDeviceId}
              initialNotice={loginNotice}
              initialThemeMode={themeMode}
              hydrationReport={hydrationReport}
              onSyncThemeMode={setThemeMode}
              onLockRequested={handleLockRequested}
            />
          </Suspense>
        </AppErrorBoundary>
      </motion.div>

      {authPhase === 'revealing' && (
        <motion.div
          initial={{ opacity: 1, scale: 1 }}
          animate={{ opacity: 0, scale: 1.015 }}
          transition={{ duration: 0.38, ease: BH_EASE }}
          className="fixed inset-0 z-[120] pointer-events-none"
          aria-hidden="true"
        >
          <LoginGate
            companyName={companyName}
            themeMode={themeMode}
            onCycleThemeMode={handleCycleThemeMode}
            exiting={true}
            onAuthenticated={handleAuthenticated}
          />
        </motion.div>
      )}
    </MotionConfig>
  );
}
