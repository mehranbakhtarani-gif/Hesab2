import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { motion, MotionConfig } from 'motion/react';
import type { ThemeMode } from './core/domain/types';
import { getLastAuthDeviceId, lockVaultSession, type AuthSessionPhase } from './core/auth';
import {
  readPublicCompanyTitle,
  reconcileAndHydrateVault,
  STORAGE_KEYS,
  type VaultHydrationReport,
} from './core/storage/localStorage';
import { getSyncDeviceInfo, type SyncDeviceId } from './core/sync/types';
import { BackgroundScene } from './ui/components/BackgroundScene';
import { BH_EASE } from './ui/components/MotionPrimitives';
import { LoginGate } from './ui/pages/LoginGate';

const loadAuthenticatedShell = () => import('./ui/AuthenticatedAppShell');
const AuthenticatedAppShell = lazy(loadAuthenticatedShell);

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
  const revealTimerRef = useRef<number | null>(null);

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
    // Preload main workspace chunk gently during browser idle time so initial LoginGate renders smoothly
    let idleId: number | null = null;
    let timerId: number | null = null;
    const prefetch = () => {
      void loadAuthenticatedShell().catch(() => {});
    };
    const w = window as Window & {
      requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
      cancelIdleCallback?: (id: number) => void;
    };
    if (typeof w.requestIdleCallback === 'function') {
      idleId = w.requestIdleCallback(prefetch, { timeout: 2400 });
    } else {
      timerId = window.setTimeout(prefetch, 1400);
    }
    return () => {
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
    setThemeMode((prev) => (prev === 'light' ? 'dark' : 'light'));
  }, []);

  const handleAuthenticated = useCallback(
    async (deviceId: SyncDeviceId, options: { firstTimeEnrolled: boolean }) => {
      const report = await reconcileAndHydrateVault(Object.values(STORAGE_KEYS));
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
      }, 620);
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
        transition={{ duration: 0.45, ease: BH_EASE }}
        className={authPhase === 'revealing' ? 'bh-shell-enter' : ''}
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
      </motion.div>

      {authPhase === 'revealing' && (
        <motion.div
          initial={{ opacity: 1, scale: 1 }}
          animate={{ opacity: 0, scale: 1.015 }}
          transition={{ duration: 0.56, ease: BH_EASE }}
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
