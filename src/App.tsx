import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import type { ThemeMode } from './core/domain/types';
import { getLastAuthDeviceId, type AuthSessionPhase } from './core/auth';
import { getSyncDeviceInfo, type SyncDeviceId } from './core/sync/types';
import { BackgroundScene } from './ui/components/BackgroundScene';
import { LoginGate } from './ui/pages/LoginGate';

const loadAuthenticatedShell = () => import('./ui/AuthenticatedAppShell');
const AuthenticatedAppShell = lazy(loadAuthenticatedShell);

const DEFAULT_COMPANY_TITLE = 'شرکت بازرگانی و تولیدی بیلیون حساب';

function readInitialThemeMode(): ThemeMode {
  if (typeof window === 'undefined') return 'light';
  try {
    const raw = window.localStorage.getItem('billion_hesab_theme_mode_v2');
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed === 'light' || parsed === 'dark' || parsed === 'aura') return parsed;
    }
    const legacy = window.localStorage.getItem('billion_hesab_theme_v2');
    if (legacy && JSON.parse(legacy) === true) return 'dark';
  } catch {
    // ignore storage errors
  }
  return 'light';
}

function readInitialCompanyName(): string {
  if (typeof window === 'undefined') return DEFAULT_COMPANY_TITLE;
  try {
    const raw = window.localStorage.getItem('billion_hesab_company_v2');
    if (raw) {
      const parsed = JSON.parse(raw) as { companyName?: unknown };
      if (typeof parsed?.companyName === 'string' && parsed.companyName.trim()) {
        return parsed.companyName.trim();
      }
    }
  } catch {
    // ignore
  }
  return DEFAULT_COMPANY_TITLE;
}

export default function App() {
  const [authPhase, setAuthPhase] = useState<AuthSessionPhase>('locked');
  const [activeDeviceId, setActiveDeviceId] = useState<SyncDeviceId>(() => getLastAuthDeviceId());
  const [loginNotice, setLoginNotice] = useState<string | null>(null);
  const [themeMode, setThemeMode] = useState<ThemeMode>(readInitialThemeMode);
  const [companyName, setCompanyName] = useState<string>(readInitialCompanyName);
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
    // Preload main workspace chunk silently while the user signs in so the transition has zero stutter
    const timer = window.setTimeout(() => {
      void loadAuthenticatedShell().catch(() => {});
    }, 350);
    return () => {
      window.clearTimeout(timer);
      if (revealTimerRef.current !== null) {
        window.clearTimeout(revealTimerRef.current);
      }
    };
  }, []);

  const handleCycleThemeMode = useCallback(() => {
    setThemeMode((prev) => (prev === 'light' ? 'dark' : 'light'));
  }, []);

  const handleAuthenticated = useCallback(
    (deviceId: SyncDeviceId, options: { firstTimeEnrolled: boolean }) => {
      const label = getSyncDeviceInfo(deviceId).labelFa;
      setActiveDeviceId(deviceId);
      setLoginNotice(
        options.firstTimeEnrolled
          ? `رمز شخصی دستگاه «${label}» ثبت و ذخیره شد.`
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
    setCompanyName(readInitialCompanyName());
    setAuthPhase('locked');
  }, []);

  if (authPhase === 'locked') {
    return (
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
    );
  }

  return (
    <>
      <div className={authPhase === 'revealing' ? 'bh-shell-enter' : ''}>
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
            onSyncThemeMode={setThemeMode}
            onLockRequested={handleLockRequested}
          />
        </Suspense>
      </div>

      {authPhase === 'revealing' && (
        <div className="fixed inset-0 z-[120] pointer-events-none" aria-hidden="true">
          <LoginGate
            companyName={companyName}
            themeMode={themeMode}
            onCycleThemeMode={handleCycleThemeMode}
            exiting={true}
            onAuthenticated={handleAuthenticated}
          />
        </div>
      )}
    </>
  );
}
