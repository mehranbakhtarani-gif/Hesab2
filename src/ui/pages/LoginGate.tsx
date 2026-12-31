import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import type { ThemeMode } from '../../core/domain/types';
import {
  enrollDevicePasscode,
  getAllDeviceCredentialMeta,
  getLastAuthDeviceId,
  hasWrappedDekVault,
  MIN_PASSCODE_LENGTH,
  normalizePasscode,
  setLastAuthDeviceId,
  toPersianDigits,
  validatePasscodeFormat,
  verifyDevicePasscode,
  type DeviceCredentialMeta,
} from '../../core/auth';
import type { SyncDeviceId } from '../../core/sync/types';
import { BH_EASE, BH_SPRING, BH_SPRING_SOFT, BH_TRANSITION_FAST } from '../components/MotionPrimitives';
import { PWAInstallButton } from '../components/PWAInstallButton';

export interface LoginSuccessOptions {
  firstTimeEnrolled: boolean;
}

export interface LoginGateProps {
  companyName: string;
  themeMode: ThemeMode;
  onCycleThemeMode: () => void;
  exiting: boolean;
  onAuthenticated: (deviceId: SyncDeviceId, options: LoginSuccessOptions) => void;
}

type AccentKey = 'gold' | 'emerald' | 'sapphire';

interface ManagerConfig {
  id: SyncDeviceId;
  avatarKey: string;
  name: string;
  accent: AccentKey;
  orbColor: string;
}

const MANAGERS: ManagerConfig[] = [
  {
    id: 'mehran-mobile',
    avatarKey: '1',
    name: 'مهران',
    accent: 'gold',
    orbColor: 'rgba(212, 175, 55, 0.34)',
  },
  {
    id: 'ehsan-mobile',
    avatarKey: '2',
    name: 'احسان',
    accent: 'emerald',
    orbColor: 'rgba(16, 185, 129, 0.32)',
  },
  {
    id: 'shop-laptop',
    avatarKey: '3',
    name: 'مغازه',
    accent: 'sapphire',
    orbColor: 'rgba(99, 102, 241, 0.35)',
  },
];

const B_GRADIENTS: Record<AccentKey, [string, string, string, string]> = {
  gold: ['#FFF5CC', '#E5C158', '#C89B2B', '#8A6112'],
  emerald: ['#D1FAE5', '#34D399', '#10B981', '#047857'],
  sapphire: ['#E0E7FF', '#818CF8', '#6366F1', '#3730A3'],
};

const ACCENT_PARTICLE_RGB: Record<AccentKey, { dark: string; light: string }> = {
  gold: { dark: '244, 223, 150', light: '181, 137, 29' },
  emerald: { dark: '110, 231, 183', light: '5, 150, 105' },
  sapphire: { dark: '165, 180, 252', light: '79, 70, 229' },
};

const NOTE_FREQ: Record<string, number> = {
  C3: 130.81,
  D4: 293.66,
  A4: 440.0,
  C5: 523.25,
  D5: 587.33,
  E5: 659.25,
  'F#5': 739.99,
  G5: 783.99,
  'G#5': 830.61,
  A5: 880.0,
  B5: 987.77,
  C6: 1046.5,
};

const TYPING_NOTES = ['C5', 'D5', 'E5', 'G5', 'A5', 'B5'] as const;

function getTimeGreeting(): string {
  const hour = new Date().getHours();
  if (hour >= 5 && hour < 12) return 'صبح بخیر';
  if (hour >= 12 && hour < 17) return 'ظهر بخیر';
  if (hour >= 17 && hour < 21) return 'عصر بخیر';
  return 'شب بخیر';
}

function formatClockAndDate(): { timeText: string; dateText: string } {
  const now = new Date();
  try {
    return {
      timeText: new Intl.DateTimeFormat('fa-IR', {
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
      }).format(now),
      dateText: new Intl.DateTimeFormat('fa-IR', {
        weekday: 'long',
        day: 'numeric',
        month: 'long',
      }).format(now),
    };
  } catch {
    return {
      timeText: now.toTimeString().slice(0, 5),
      dateText: now.toLocaleDateString(),
    };
  }
}

function loadSavedAvatars(): Record<string, string> {
  const out: Record<string, string> = {};
  if (typeof window === 'undefined') return out;
  for (const mgr of MANAGERS) {
    try {
      const saved = window.localStorage.getItem(`luxury_admin_avatar_${mgr.avatarKey}`);
      if (saved) out[mgr.id] = saved;
    } catch {
      // ignore storage quota errors
    }
  }
  return out;
}

export const LoginGate: React.FC<LoginGateProps> = ({
  companyName,
  themeMode,
  onCycleThemeMode,
  exiting,
  onAuthenticated,
}) => {
  const effectiveTheme: 'light' | 'dark' | 'midnight' =
    themeMode === 'light' ? 'light' : themeMode === 'aura' ? 'midnight' : 'dark';

  const [selectedDeviceId, setSelectedDeviceId] = useState<SyncDeviceId>(() => getLastAuthDeviceId());
  const [credentialMeta, setCredentialMeta] = useState<Record<SyncDeviceId, DeviceCredentialMeta>>(() =>
    getAllDeviceCredentialMeta()
  );

  const selectedManager = useMemo(
    () => MANAGERS.find((m) => m.id === selectedDeviceId) ?? MANAGERS[0],
    [selectedDeviceId]
  );
  const activeAccent = selectedManager.accent;
  const isEnrolled = credentialMeta[selectedDeviceId]?.enrolled ?? false;
  const otherEnrolledNames = useMemo(
    () =>
      MANAGERS.filter((m) => m.id !== selectedDeviceId && credentialMeta[m.id]?.enrolled).map(
        (m) => m.name
      ),
    [credentialMeta, selectedDeviceId]
  );
  const needsExistingManagerAuth = !isEnrolled && otherEnrolledNames.length > 0 && hasWrappedDekVault();

  const [soundEnabled, setSoundEnabled] = useState(true);
  const [panelClosing, setPanelClosing] = useState(false);
  const [closedOverlayOpen, setClosedOverlayOpen] = useState(false);
  const [viewMode, setViewMode] = useState<'login' | 'success'>('login');
  const [unlockingB, setUnlockingB] = useState(false);

  const [passcode, setPasscode] = useState('');
  const [confirmPasscode, setConfirmPasscode] = useState('');
  const [authorizingPasscode, setAuthorizingPasscode] = useState('');
  const [forceManagerAuthField, setForceManagerAuthField] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [rememberSession, setRememberSession] = useState(true);
  const [isLoading, setIsLoading] = useState(false);
  const [shaking, setShaking] = useState(false);
  const [typingPulse, setTypingPulse] = useState(false);
  const [cooldownSec, setCooldownSec] = useState(0);
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);

  const [avatars, setAvatars] = useState<Record<string, string>>(() => loadSavedAvatars());
  const [clockState, setClockState] = useState<{ timeText: string; dateText: string }>(() =>
    formatClockAndDate()
  );

  const audioCtxRef = useRef<AudioContext | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const burstRef = useRef<{ x: number; y: number; vx: number; vy: number; r: number; life: number }[]>([]);
  const cardStageRef = useRef<HTMLDivElement | null>(null);
  const cardShellRef = useRef<HTMLDivElement | null>(null);
  const orbRefs = useRef<(HTMLDivElement | null)[]>([]);
  const passwordInputRef = useRef<HTMLInputElement | null>(null);
  const confirmInputRef = useRef<HTMLInputElement | null>(null);
  const avatarInputRef = useRef<HTMLInputElement | null>(null);
  const uploadTargetIdRef = useRef<SyncDeviceId | null>(null);
  const pulseTimerRef = useRef<number | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const authProceedTimerRef = useRef<number | null>(null);
  const closeOverlayTimerRef = useRef<number | null>(null);

  const themeAccentRef = useRef<{ theme: 'light' | 'dark' | 'midnight'; accent: AccentKey }>({
    theme: effectiveTheme,
    accent: activeAccent,
  });
  themeAccentRef.current = { theme: effectiveTheme, accent: activeAccent };

  const osReducedMotion = useReducedMotion();
  const prefersReducedMotion = Boolean(osReducedMotion);

  const playCrystalTone = useCallback(
    (notes: string[], durationSec = 0.14) => {
      if (!soundEnabled || typeof window === 'undefined') return;
      try {
        const Ctx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (!Ctx) return;
        if (!audioCtxRef.current || audioCtxRef.current.state === 'closed') {
          audioCtxRef.current = new Ctx();
        }
        const ctx = audioCtxRef.current;
        if (ctx.state === 'suspended') {
          void ctx.resume().catch(() => {});
        }
        const now = ctx.currentTime;
        notes.forEach((note, idx) => {
          const freq = NOTE_FREQ[note] ?? 523.25;
          const osc = ctx.createOscillator();
          const gain = ctx.createGain();
          osc.type = 'sine';
          osc.frequency.setValueAtTime(freq, now + idx * 0.02);
          gain.gain.setValueAtTime(0.0001, now + idx * 0.02);
          gain.gain.linearRampToValueAtTime(0.065, now + idx * 0.02 + 0.006);
          gain.gain.exponentialRampToValueAtTime(0.0008, now + idx * 0.02 + durationSec + 0.22);
          osc.connect(gain);
          gain.connect(ctx.destination);
          osc.start(now + idx * 0.02);
          osc.stop(now + idx * 0.02 + durationSec + 0.24);
        });
      } catch {
        // Ignore browser audio autoplay restrictions
      }
    },
    [soundEnabled]
  );

  const showToast = useCallback((message: string) => {
    setToastMsg(message);
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setToastMsg(null);
      toastTimerRef.current = null;
    }, 3000);
  }, []);

  // Live Persian clock every second
  useEffect(() => {
    const id = window.setInterval(() => {
      setClockState(formatClockAndDate());
    }, 1000);
    return () => window.clearInterval(id);
  }, []);

  // Cleanup timers on unmount
  useEffect(() => {
    return () => {
      if (pulseTimerRef.current !== null) window.clearTimeout(pulseTimerRef.current);
      if (toastTimerRef.current !== null) window.clearTimeout(toastTimerRef.current);
      if (authProceedTimerRef.current !== null) window.clearTimeout(authProceedTimerRef.current);
      if (closeOverlayTimerRef.current !== null) window.clearTimeout(closeOverlayTimerRef.current);
    };
  }, []);

  // Cooldown countdown
  useEffect(() => {
    if (cooldownSec <= 0) return;
    const id = window.setInterval(() => {
      setCooldownSec((prev) => {
        if (prev <= 1) {
          setErrorBanner(null);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [cooldownSec]);

  // Ambient floating + burst particles canvas loop
  useEffect(() => {
    if (prefersReducedMotion) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    interface Particle {
      x: number;
      y: number;
      r: number;
      vx: number;
      vy: number;
      alpha: number;
    }

    let particles: Particle[] = [];
    let rafId = 0;

    const initParticles = () => {
      const count = Math.min(44, Math.max(14, Math.floor((canvas.width * canvas.height) / 26000)));
      particles = Array.from({ length: count }, () => ({
        x: Math.random() * canvas.width,
        y: Math.random() * canvas.height,
        r: Math.random() * 2 + 0.6,
        vx: (Math.random() - 0.5) * 0.28,
        vy: -(Math.random() * 0.4 + 0.1),
        alpha: Math.random() * 0.55 + 0.15,
      }));
    };

    const resizeCanvas = () => {
      canvas.width = window.innerWidth;
      canvas.height = window.innerHeight;
      initParticles();
    };

    const animate = () => {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      const { theme, accent } = themeAccentRef.current;
      const palette = ACCENT_PARTICLE_RGB[accent] ?? ACCENT_PARTICLE_RGB.gold;
      const rgb = theme === 'light' ? palette.light : palette.dark;

      for (let i = 0; i < particles.length; i += 1) {
        const p = particles[i];
        p.x += p.vx;
        p.y += p.vy;
        if (p.y < -10) {
          p.y = canvas.height + 10;
          p.x = Math.random() * canvas.width;
        }
        if (p.x < -10) p.x = canvas.width + 10;
        if (p.x > canvas.width + 10) p.x = -10;

        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(${rgb}, ${p.alpha})`;
        ctx.fill();
      }

      const burst = burstRef.current;
      for (let i = burst.length - 1; i >= 0; i -= 1) {
        const b = burst[i];
        b.x += b.vx;
        b.y += b.vy;
        b.vx *= 0.96;
        b.vy *= 0.96;
        b.life -= 0.02;
        if (b.life <= 0) {
          burst.splice(i, 1);
          continue;
        }
        ctx.beginPath();
        ctx.arc(b.x, b.y, b.r * b.life, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(${rgb}, ${b.life})`;
        ctx.fill();
      }

      rafId = window.requestAnimationFrame(animate);
    };

    resizeCanvas();
    rafId = window.requestAnimationFrame(animate);
    window.addEventListener('resize', resizeCanvas);
    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener('resize', resizeCanvas);
    };
  }, [prefersReducedMotion]);

  const triggerGoldBurst = useCallback(() => {
    if (prefersReducedMotion) return;
    const canvas = canvasRef.current;
    const cx = (canvas?.width || window.innerWidth) / 2;
    const cy = (canvas?.height || window.innerHeight) / 2;
    for (let i = 0; i < 48; i += 1) {
      const angle = (Math.PI * 2 * i) / 48 + (Math.random() - 0.5) * 0.2;
      const speed = Math.random() * 5.5 + 2.2;
      burstRef.current.push({
        x: cx,
        y: cy,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        r: Math.random() * 2.8 + 1.2,
        life: 1,
      });
    }
  }, [prefersReducedMotion]);

  const handleRootMouseMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType !== 'mouse' || prefersReducedMotion || exiting) return;
    const cx = e.clientX - window.innerWidth / 2;
    const cy = e.clientY - window.innerHeight / 2;
    const speeds = [0.02, -0.025, 0.015, -0.018];
    orbRefs.current.forEach((orb, idx) => {
      if (!orb) return;
      const s = speeds[idx] ?? 0.02;
      orb.style.marginLeft = `${(cx * s).toFixed(1)}px`;
      orb.style.marginTop = `${(cy * s).toFixed(1)}px`;
    });
  };

  const handleCardMouseMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType !== 'mouse' || prefersReducedMotion || exiting) return;
    const shell = cardShellRef.current;
    if (!shell) return;
    const rect = shell.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    shell.style.setProperty('--mouse-x', `${x}px`);
    shell.style.setProperty('--mouse-y', `${y}px`);
    shell.style.setProperty('--spotlight-opacity', '1');
  };

  const handleCardMouseLeave = () => {
    const shell = cardShellRef.current;
    if (shell) shell.style.setProperty('--spotlight-opacity', '0');
  };

  const triggerShakeFeedback = (msg: string) => {
    setErrorBanner(msg);
    setShaking(false);
    window.requestAnimationFrame(() => {
      setShaking(true);
    });
    playCrystalTone(['C3'], 0.22);
    showToast(msg);
  };

  const handleSelectManager = (mgr: ManagerConfig) => {
    if (mgr.id === selectedDeviceId || isLoading || viewMode !== 'login' || exiting) return;
    setSelectedDeviceId(mgr.id);
    setLastAuthDeviceId(mgr.id);
    setPasscode('');
    setConfirmPasscode('');
    setAuthorizingPasscode('');
    setForceManagerAuthField(false);
    setErrorBanner(null);
    setShaking(false);
    playCrystalTone(
      mgr.accent === 'gold' ? ['E5'] : mgr.accent === 'emerald' ? ['F#5'] : ['G#5'],
      0.1
    );
  };

  const handleAvatarUploadChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    const targetDeviceId = uploadTargetIdRef.current;
    e.target.value = '';
    if (!file || !targetDeviceId) return;
    if (!file.type.startsWith('image/')) {
      showToast('لطفاً یک فایل تصویری معتبر انتخاب کنید');
      return;
    }
    const targetMgr = MANAGERS.find((m) => m.id === targetDeviceId);
    const reader = new FileReader();
    reader.onload = (ev) => {
      const dataUrl = typeof ev.target?.result === 'string' ? ev.target.result : '';
      if (!dataUrl) return;
      setAvatars((prev) => ({ ...prev, [targetDeviceId]: dataUrl }));
      if (targetMgr) {
        try {
          window.localStorage.setItem(`luxury_admin_avatar_${targetMgr.avatarKey}`, dataUrl);
        } catch {
          // ignore localStorage limits
        }
      }
      playCrystalTone(['G5', 'C6'], 0.12);
      showToast('عکس پروفایل با موفقیت به‌روزرسانی شد');
    };
    reader.readAsDataURL(file);
  };

  const triggerPinFeedback = (valLength: number) => {
    setTypingPulse(true);
    if (pulseTimerRef.current !== null) window.clearTimeout(pulseTimerRef.current);
    pulseTimerRef.current = window.setTimeout(() => setTypingPulse(false), 160);
    if (valLength > 0) {
      playCrystalTone([TYPING_NOTES[valLength % TYPING_NOTES.length]], 0.08);
    }
  };

  const handlePasswordChange = (val: string) => {
    setPasscode(val);
    setShaking(false);
    if (errorBanner && cooldownSec === 0) setErrorBanner(null);
    triggerPinFeedback(val.length);
  };

  const handleClosePanel = () => {
    playCrystalTone(['D4'], 0.18);
    setPanelClosing(true);
    if (closeOverlayTimerRef.current !== null) window.clearTimeout(closeOverlayTimerRef.current);
    closeOverlayTimerRef.current = window.setTimeout(() => {
      setClosedOverlayOpen(true);
    }, 380);
  };

  const handleReopenPanel = () => {
    setClosedOverlayOpen(false);
    setPanelClosing(false);
    playCrystalTone(['G5'], 0.12);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isLoading || viewMode !== 'login' || exiting) return;

    if (cooldownSec > 0) {
      triggerShakeFeedback(`لطفاً ${toPersianDigits(cooldownSec)} ثانیه صبر کنید`);
      return;
    }

    if (!passcode.trim()) {
      triggerShakeFeedback('لطفاً رمز عبور را وارد کنید');
      passwordInputRef.current?.focus();
      return;
    }

    const formatCheck = validatePasscodeFormat(passcode);
    if (!formatCheck.ok) {
      triggerShakeFeedback(formatCheck.errorFa ?? 'رمز عبور باید حداقل ۴ کاراکتر باشد');
      passwordInputRef.current?.focus();
      return;
    }

    const normalizedPass = normalizePasscode(passcode);
    const normalizedConf = normalizePasscode(confirmPasscode);
    if (!isEnrolled) {
      if (!normalizedConf) {
        triggerShakeFeedback('لطفاً تکرار رمز عبور را وارد کنید');
        confirmInputRef.current?.focus();
        return;
      }
      if (normalizedPass !== normalizedConf) {
        triggerShakeFeedback('رمز عبور و تکرار آن یکسان نیستند');
        setConfirmPasscode('');
        confirmInputRef.current?.focus();
        return;
      }
    }

    setErrorBanner(null);
    setIsLoading(true);
    playCrystalTone(['A4', 'E5'], 0.18);

    const startedAt = performance.now();
    const res = isEnrolled
      ? await verifyDevicePasscode(selectedDeviceId, passcode)
      : await enrollDevicePasscode(selectedDeviceId, passcode, {
          authorizingManagerPasscode: authorizingPasscode || undefined,
        });
    const elapsed = performance.now() - startedAt;
    if (elapsed < 420) {
      await new Promise((r) => window.setTimeout(r, 420 - elapsed));
    }

    if (!res.ok) {
      setIsLoading(false);
      if (res.cooldownSeconds && res.cooldownSeconds > 0) {
        setCooldownSec(res.cooldownSeconds);
      }
      if (res.requiresExistingManagerAuth) {
        setForceManagerAuthField(true);
      }
      triggerShakeFeedback(res.errorFa ?? 'رمز عبور صحیح نیست');
      if (isEnrolled) {
        setPasscode('');
        passwordInputRef.current?.focus();
      }
      return;
    }

    setIsLoading(false);
    setCredentialMeta(getAllDeviceCredentialMeta());
    setUnlockingB(true);
    setViewMode('success');
    playCrystalTone(['C5', 'E5', 'G5', 'C6'], 0.45);
    triggerGoldBurst();

    if (authProceedTimerRef.current !== null) {
      window.clearTimeout(authProceedTimerRef.current);
    }
    authProceedTimerRef.current = window.setTimeout(() => {
      onAuthenticated(selectedDeviceId, {
        firstTimeEnrolled: !isEnrolled,
      });
    }, 780);
  };

  const handleResetToLogin = () => {
    if (authProceedTimerRef.current !== null) {
      window.clearTimeout(authProceedTimerRef.current);
      authProceedTimerRef.current = null;
    }
    setUnlockingB(false);
    setViewMode('login');
    setPasscode('');
    setConfirmPasscode('');
    setErrorBanner(null);
    playCrystalTone(['E5'], 0.12);
    window.setTimeout(() => passwordInputRef.current?.focus(), 60);
  };

  const passLen = passcode.length;
  const maxBeads = 12;

  return (
    <div
      dir="rtl"
      data-theme={effectiveTheme}
      data-accent={activeAccent}
      onPointerMove={handleRootMouseMove}
      className={`bh-luxury-login fixed inset-0 z-[120] h-[100dvh] w-full overflow-y-auto overflow-x-hidden flex flex-col items-center justify-start px-4 pt-6 pb-10 sm:pt-[max(1.5rem,calc(50dvh-295px))] sm:pb-10 sm:px-6 select-none ${
        exiting ? 'bh-login-gate-exit' : ''
      }`}
    >
      {/* Mesh Ambient Orbs (stacked primary orb layers cross-fade smoothly via opacity) */}
      <div className="lux-mesh-bg" aria-hidden="true">
        <div
          ref={(el) => {
            orbRefs.current[0] = el;
          }}
          className="lux-orb lux-orb-1"
        >
          {MANAGERS.map((mgr) => (
            <div
              key={mgr.id}
              className="absolute inset-0 rounded-full"
              style={{
                background: `radial-gradient(circle, ${mgr.orbColor} 0%, transparent 70%)`,
                opacity: mgr.id === selectedDeviceId ? 1 : 0,
                transition: 'opacity 650ms cubic-bezier(0.22, 1, 0.36, 1)',
              }}
            />
          ))}
        </div>
        <div
          ref={(el) => {
            orbRefs.current[1] = el;
          }}
          className="lux-orb lux-orb-2"
        />
        <div
          ref={(el) => {
            orbRefs.current[2] = el;
          }}
          className="lux-orb lux-orb-3"
        />
        <div
          ref={(el) => {
            orbRefs.current[3] = el;
          }}
          className="lux-orb lux-orb-4"
        />
      </div>

      {/* Glowing Silk Waves */}
      <div className="lux-silk-waves" aria-hidden="true">
        <svg className="lux-silk-wave-svg" viewBox="0 0 1440 800" preserveAspectRatio="none">
          <path
            className="lux-silk-path-1"
            d="M-100,480 C240,320 480,660 820,420 C1120,210 1320,520 1560,360"
          />
          <path
            className="lux-silk-path-2"
            d="M-100,560 C280,690 540,260 900,480 C1180,650 1360,310 1560,440"
          />
        </svg>
      </div>

      {/* Floating & Burst Particles Canvas */}
      <canvas
        ref={canvasRef}
        className="fixed inset-0 z-[1] pointer-events-none"
        aria-hidden="true"
      />

      {/* Subtle Grain Overlay */}
      <div className="lux-noise-overlay" aria-hidden="true" />

      {/* Closed Overlay State (zero leakage of dashboard) */}
      <AnimatePresence>
        {closedOverlayOpen && (
          <motion.div
            key="login-closed-overlay"
            initial={prefersReducedMotion ? false : { opacity: 0, scale: 0.96 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={prefersReducedMotion ? undefined : { opacity: 0, scale: 0.96 }}
            transition={BH_SPRING_SOFT}
            className="fixed inset-0 z-30 flex flex-col items-center justify-center gap-4 px-4 text-center"
          >
            <p className="text-sm font-light" style={{ color: 'var(--text-secondary)' }}>
              پنجره ورود بسته شد
            </p>
            <motion.button
              type="button"
              onClick={handleReopenPanel}
              whileHover={prefersReducedMotion ? undefined : { y: -1, scale: 1.02 }}
              whileTap={prefersReducedMotion ? undefined : { scale: 0.97 }}
              transition={BH_TRANSITION_FAST}
              className="lux-btn-secondary px-6 py-2.5 text-xs font-medium min-h-[44px]"
            >
              باز کردن مجدد پنجره ورود
            </motion.button>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Floating Toast */}
      <AnimatePresence>
        {toastMsg && (
          <motion.div
            key={toastMsg}
            role="status"
            aria-live="polite"
            initial={prefersReducedMotion ? false : { opacity: 0, y: 14, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={prefersReducedMotion ? undefined : { opacity: 0, y: 10, scale: 0.96 }}
            transition={BH_SPRING}
            className="lux-toast-box show fixed bottom-6 left-1/2 z-40 flex items-center gap-2.5 px-4 py-3 rounded-full text-sm max-w-[90vw] sm:max-w-xs whitespace-nowrap"
          >
            <span className="w-2 h-2 rounded-full shrink-0" style={{ background: 'var(--gold-primary)' }} />
            <span className="truncate">{toastMsg}</span>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Hidden Avatar File Picker */}
      <input
        ref={avatarInputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={handleAvatarUploadChange}
      />

      {/* Main Sculptural Login Container */}
      <main className="lux-perspective-wrap relative z-10 w-full max-w-[436px] mx-auto">
        <div
          ref={cardStageRef}
          className={`lux-card-stage lux-reveal lux-reveal-1 ${panelClosing ? 'panel-closing' : ''}`}
        >
          {/* Floating B Monogram Medallion on Top Crown */}
          <div className="lux-b-floating-anchor lux-reveal lux-reveal-2">
            <div className={`lux-b-monogram-stage ${unlockingB ? 'unlocking' : ''}`}>
              <div className="lux-b-orbit-ring" />
              <div className="lux-b-medallion">
                <div className="relative w-12 h-12 z-10">
                  {(['gold', 'emerald', 'sapphire'] as const).map((accentKey) => {
                    const stops = B_GRADIENTS[accentKey];
                    const gradId = `luxuryBGrad-${accentKey}`;
                    const glowId = `bGlow-${accentKey}`;
                    return (
                      <svg
                        key={accentKey}
                        className="absolute inset-0 w-12 h-12 pointer-events-none"
                        style={{
                          opacity: activeAccent === accentKey ? 1 : 0,
                          transition: 'opacity 450ms cubic-bezier(0.22, 1, 0.36, 1)',
                        }}
                        viewBox="0 0 64 64"
                        fill="none"
                        xmlns="http://www.w3.org/2000/svg"
                        aria-hidden={activeAccent !== accentKey}
                        aria-label={activeAccent === accentKey ? 'لوگوی B بیلیون حساب' : undefined}
                      >
                        <defs>
                          <linearGradient
                            id={gradId}
                            x1="12"
                            y1="8"
                            x2="54"
                            y2="58"
                            gradientUnits="userSpaceOnUse"
                          >
                            <stop offset="0%" stopColor={stops[0]} />
                            <stop offset="45%" stopColor={stops[1]} />
                            <stop offset="80%" stopColor={stops[2]} />
                            <stop offset="100%" stopColor={stops[3]} />
                          </linearGradient>
                          <filter id={glowId} x="-20%" y="-20%" width="140%" height="140%">
                            <feDropShadow
                              dx="0"
                              dy="2"
                              stdDeviation="2.5"
                              floodColor={stops[2]}
                              floodOpacity="0.45"
                            />
                          </filter>
                        </defs>
                        <path
                          filter={`url(#${glowId})`}
                          d="M17 12H35.5C43.2 12 48.2 16.2 48.2 22.3C48.2 26.8 45.4 30.1 40.9 31.3C46.7 32.5 50.4 36.4 50.4 42.1C50.4 49.1 44.8 53.5 36.2 53.5H17V12ZM24.8 28.6H34.4C38.4 28.6 40.6 26.6 40.6 23.4C40.6 20.1 38.4 18.3 34.4 18.3H24.8V28.6ZM24.8 47.1H35.5C40.1 47.1 42.6 45 42.6 41.4C42.6 37.8 40 35.7 35.4 35.7H24.8V47.1Z"
                          fill={`url(#${gradId})`}
                        />
                        <path
                          d="M19.5 14.5V51"
                          stroke="#FFF8DC"
                          strokeOpacity="0.55"
                          strokeWidth="1.2"
                          strokeLinecap="round"
                        />
                      </svg>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>

          <div
            ref={cardShellRef}
            onPointerMove={handleCardMouseMove}
            onPointerLeave={handleCardMouseLeave}
            className="lux-card-shell"
          >
            <div className="lux-glass-card px-5 pt-16 pb-7 sm:px-9 sm:pt-[74px] sm:pb-9">
              {/* Integrated Top Bar Inside Glass Panel */}
              <div className="absolute top-6 right-7 left-5 z-20 flex items-center justify-between">
                <button
                  type="button"
                  onClick={handleClosePanel}
                  aria-label="بستن پنجره ورود"
                  title="بستن"
                  className="lux-panel-ctrl-btn lux-panel-close-btn"
                >
                  <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="M6 18 18 6M6 6l12 12" />
                  </svg>
                </button>

                <div className="flex items-center gap-1.5">
                  <PWAInstallButton compact className="h-8" />
                  <button
                    type="button"
                    onClick={() => {
                      const next = !soundEnabled;
                      setSoundEnabled(next);
                      if (next) playCrystalTone(['C5', 'G5'], 0.14);
                    }}
                    aria-label="قطع یا وصل افکت صوتی"
                    title="افکت صوتی کریستالی"
                    className="lux-panel-ctrl-btn"
                  >
                    {soundEnabled ? (
                      <svg
                        className="w-4 h-4"
                        style={{ color: 'var(--gold-primary)' }}
                        fill="none"
                        viewBox="0 0 24 24"
                        stroke="currentColor"
                        strokeWidth={1.9}
                      >
                        <path
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          d="M19.114 5.636a9 9 0 0 1 0 12.728M16.463 8.288a5.25 5.25 0 0 1 0 7.424M6.75 8.25l4.72-4.72a.75.75 0 0 1 1.28.53v15.88a.75.75 0 0 1-1.28.53l-4.72-4.72H4.51c-.88 0-1.704-.507-1.938-1.354A9.009 9.009 0 0 1 2.25 12c0-.83.112-1.633.322-2.396C2.806 8.756 3.63 8.25 4.51 8.25H6.75Z"
                        />
                      </svg>
                    ) : (
                      <svg
                        className="w-4 h-4 opacity-60"
                        fill="none"
                        viewBox="0 0 24 24"
                        stroke="currentColor"
                        strokeWidth={1.9}
                      >
                        <path
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          d="M17.25 9.75 19.5 12m0 0 2.25 2.25M19.5 12l2.25-2.25M19.5 12l-2.25 2.25m-10.5-6 4.72-4.72a.75.75 0 0 1 1.28.53v15.88a.75.75 0 0 1-1.28.53l-4.72-4.72H4.51c-.88 0-1.704-.507-1.938-1.354A9.009 9.009 0 0 1 2.25 12c0-.83.112-1.633.322-2.396C2.806 8.756 3.63 8.25 4.51 8.25H6.75Z"
                        />
                      </svg>
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      onCycleThemeMode();
                      playCrystalTone(['E5'], 0.12);
                    }}
                    aria-label="تغییر تم تاریک و روشن"
                    title={
                      effectiveTheme === 'light'
                        ? 'حالت شب'
                        : effectiveTheme === 'dark'
                        ? 'حالت میدنایت'
                        : 'حالت روز'
                    }
                    className="lux-panel-ctrl-btn"
                  >
                    <span className="relative w-4 h-4 flex items-center justify-center">
                      <svg
                        className={`lux-theme-icon w-4 h-4 text-[#f4df96] absolute ${
                          effectiveTheme === 'light' ? 'opacity-0 scale-50 rotate-90' : ''
                        }`}
                        fill="none"
                        viewBox="0 0 24 24"
                        stroke="currentColor"
                        strokeWidth={1.9}
                      >
                        <path
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          d="M12 3v2.25m6.364.386-1.591 1.591M21 12h-2.25m-.386 6.364-1.591-1.591M12 18.75V21m-4.773-4.227-1.591 1.591M5.25 12H3m4.227-4.773L5.636 5.636M15.75 12a3.75 3.75 0 1 1-7.5 0 3.75 3.75 0 0 1 7.5 0Z"
                        />
                      </svg>
                      <svg
                        className={`lux-theme-icon w-4 h-4 text-[#b5891d] absolute ${
                          effectiveTheme !== 'light' ? 'opacity-0 scale-50 -rotate-90' : ''
                        }`}
                        fill="none"
                        viewBox="0 0 24 24"
                        stroke="currentColor"
                        strokeWidth={1.9}
                      >
                        <path
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          d="M21.752 15.002A9.72 9.72 0 0 1 18 15.75c-5.385 0-9.75-4.365-9.75-9.75 0-1.33.266-2.597.748-3.752A9.753 9.753 0 0 0 3 11.25C3 16.635 7.365 21 12.75 21a9.753 9.753 0 0 0 9.002-5.998Z"
                        />
                      </svg>
                    </span>
                  </button>
                </div>
              </div>

              {viewMode === 'login' ? (
                <div>
                  <div className="flex flex-col items-center text-center mb-5 lux-reveal lux-reveal-2">
                    {/* Integrated Live Clock & Jalali Date Capsule */}
                    <div className="lux-clock-pill inline-flex items-center gap-2 px-3.5 py-1 rounded-full text-[11px] mb-3">
                      <span className="font-bold tracking-wider tabular-nums" dir="ltr">
                        {clockState.timeText}
                      </span>
                      <span aria-hidden="true" className="opacity-35">·</span>
                      <span className="font-light" style={{ color: 'var(--text-secondary)' }}>
                        {clockState.dateText}
                      </span>
                    </div>

                    <h1 className="text-2xl font-bold tracking-tight mb-1 transition-colors duration-300">
                      {getTimeGreeting()}، {selectedManager.name}
                    </h1>
                    {companyName && (
                      <div
                        className="text-[11px] font-medium h-5 leading-5 max-w-full truncate mb-0.5 transition-colors duration-300"
                        style={{ color: 'var(--gold-light)' }}
                      >
                        {companyName}
                      </div>
                    )}
                    <p
                      className="text-xs sm:text-sm font-light h-[3rem] leading-6 overflow-hidden flex items-center justify-center transition-colors duration-300"
                      style={{ color: 'var(--text-secondary)' }}
                    >
                      {isEnrolled
                        ? `لطفاً رمز عبور مدیریتی ${selectedManager.name} را وارد کنید`
                        : `نخستین ورود ${selectedManager.name} — رمز شخصی جدید تعیین کنید`}
                    </p>
                  </div>

                  {/* Circular Arc Selector for 3 Managers: مهران، احسان، مغازه */}
                  <div className="mb-6 lux-reveal lux-reveal-3">
                    <div className="flex items-center justify-between mb-4 px-1">
                      <span className="text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
                        انتخاب مدیر
                      </span>
                      <span className="text-[10px]" style={{ color: 'var(--text-muted)' }}>
                        برای تغییر عکس روی آیکون دوربین بزنید
                      </span>
                    </div>

                    <div className="grid grid-cols-3 gap-2 pt-3 items-end" role="radiogroup" aria-label="انتخاب مدیر">
                      {MANAGERS.map((mgr, idx) => {
                        const isSelected = mgr.id === selectedDeviceId;
                        const photoUrl = avatars[mgr.id];
                        return (
                          <div key={mgr.id} className={idx === 1 ? '-translate-y-2' : ''}>
                            <div
                              role="radio"
                              tabIndex={0}
                              aria-checked={isSelected}
                              onMouseDown={(e) => e.preventDefault()}
                              onClick={() => handleSelectManager(mgr)}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter' || e.key === ' ') {
                                  e.preventDefault();
                                  handleSelectManager(mgr);
                                } else if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
                                  e.preventDefault();
                                  const delta = e.key === 'ArrowLeft' ? 1 : -1;
                                  const nextMgr = MANAGERS[(idx + delta + MANAGERS.length) % MANAGERS.length];
                                  if (nextMgr) handleSelectManager(nextMgr);
                                }
                              }}
                              className={`lux-user-orbit-item ${isSelected ? 'active' : ''}`}
                            >
                              <div className="lux-user-avatar-shell">
                                <span className="lux-user-pulse-ring" />
                                <div className="lux-user-avatar-inner">
                                {photoUrl ? (
                                  <img
                                    src={photoUrl}
                                    alt={`عکس پروفایل ${mgr.name}`}
                                    className="lux-user-avatar-img"
                                  />
                                ) : mgr.avatarKey === '1' ? (
                                  <svg
                                    className="w-6 h-6 transition-colors duration-300"
                                    style={{
                                      color: isSelected ? 'var(--gold-primary)' : 'var(--text-secondary)',
                                    }}
                                    fill="none"
                                    viewBox="0 0 24 24"
                                    stroke="currentColor"
                                    strokeWidth={1.7}
                                  >
                                    <path
                                      strokeLinecap="round"
                                      strokeLinejoin="round"
                                      d="M11.48 3.499a.562.562 0 0 1 1.04 0l2.125 5.111a.563.563 0 0 0 .475.345l5.518.442c.499.04.701.663.321.988l-4.204 3.602a.563.563 0 0 0-.182.557l1.285 5.385a.562.562 0 0 1-.84.61l-4.725-2.885a.562.562 0 0 0-.586 0L6.982 20.54a.562.562 0 0 1-.84-.61l1.285-5.386a.562.562 0 0 0-.182-.557l-4.204-3.602a.562.562 0 0 1 .321-.988l5.518-.442a.563.563 0 0 0 .475-.345L11.48 3.5Z"
                                    />
                                  </svg>
                                ) : mgr.avatarKey === '2' ? (
                                  <svg
                                    className="w-6 h-6 transition-colors duration-300"
                                    style={{
                                      color: isSelected ? 'var(--gold-primary)' : 'var(--text-secondary)',
                                    }}
                                    fill="none"
                                    viewBox="0 0 24 24"
                                    stroke="currentColor"
                                    strokeWidth={1.7}
                                  >
                                    <path
                                      strokeLinecap="round"
                                      strokeLinejoin="round"
                                      d="M9 12.75 11.25 15 15 9.75m-3-7.036A11.959 11.959 0 0 1 3.598 6 11.99 11.99 0 0 0 3 9.749c0 5.592 3.824 10.29 9 11.623 5.176-1.332 9-6.03 9-11.622 0-1.31-.21-2.571-.598-3.751h-.152c-3.196 0-6.1-1.248-8.25-3.285Z"
                                    />
                                  </svg>
                                ) : (
                                  <svg
                                    className="w-6 h-6 transition-colors duration-300"
                                    style={{
                                      color: isSelected ? 'var(--gold-primary)' : 'var(--text-secondary)',
                                    }}
                                    fill="none"
                                    viewBox="0 0 24 24"
                                    stroke="currentColor"
                                    strokeWidth={1.7}
                                  >
                                    <path
                                      strokeLinecap="round"
                                      strokeLinejoin="round"
                                      d="M13.5 21v-7.5a.75.75 0 0 1 .75-.75h3a.75.75 0 0 1 .75.75V21m-4.5 0H2.36m11.14 0H18m0 0h3.64m-1.39 0V9.349M3.75 21V9.349m0 0a3.001 3.001 0 0 0 3.75-.615A2.993 2.993 0 0 0 9.75 9.75c.896 0 1.7-.393 2.25-1.016a2.993 2.993 0 0 0 2.25 1.016c.896 0 1.7-.393 2.25-1.015a3.001 3.001 0 0 0 3.75.614m-16.5 0a3.004 3.004 0 0 1-.621-4.72l1.189-1.19A1.5 1.5 0 0 1 5.378 3h13.243a1.5 1.5 0 0 1 1.06.44l1.19 1.189a3 3 0 0 1-.621 4.72M6.75 18h3.75a.75.75 0 0 0 .75-.75V13.5a.75.75 0 0 0-.75-.75H6.75a.75.75 0 0 0-.75.75v3.75c0 .414.336.75.75.75Z"
                                    />
                                  </svg>
                                )}
                              </div>
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  uploadTargetIdRef.current = mgr.id;
                                  if (avatarInputRef.current) {
                                    avatarInputRef.current.value = '';
                                    avatarInputRef.current.click();
                                  }
                                }}
                                title={`بارگذاری عکس پروفایل ${mgr.name}`}
                                aria-label={`بارگذاری عکس پروفایل ${mgr.name}`}
                                className="lux-avatar-upload-btn"
                              >
                                <svg className="w-3 h-3" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.3}>
                                  <path
                                    strokeLinecap="round"
                                    strokeLinejoin="round"
                                    d="M6.827 6.175A2.31 2.31 0 0 1 5.186 7.23c-.38.054-.757.112-1.134.175C2.999 7.58 2.25 8.507 2.25 9.574V18a2.25 2.25 0 0 0 2.25 2.25h15A2.25 2.25 0 0 0 21.75 18V9.574c0-1.067-.75-1.994-1.802-2.169a47.865 47.865 0 0 0-1.134-.175 2.31 2.31 0 0 1-1.64-1.055l-.822-1.316a2.192 2.192 0 0 0-1.736-1.039 48.774 48.774 0 0 0-5.232 0 2.192 2.192 0 0 0-1.736 1.039l-.821 1.316Z"
                                  />
                                  <path
                                    strokeLinecap="round"
                                    strokeLinejoin="round"
                                    d="M16.5 12.75a4.5 4.5 0 1 1-9 0 4.5 4.5 0 0 1 9 0Z"
                                  />
                                </svg>
                              </button>
                            </div>
                            <span className="lux-user-name-pill">{mgr.name}</span>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  {/* Capsule Passcode Form & Live Glowing Beads */}
                  <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4 lux-reveal lux-reveal-4" noValidate>
                    <div>
                      <div
                        className={`lux-input-wrap ${typingPulse ? 'typing-pulse' : ''} ${
                          shaking ? 'lux-shake' : ''
                        }`}
                      >
                        <span
                          className="lux-input-icon pr-4 pl-1 flex items-center transition-all duration-300"
                          style={{ color: 'var(--text-muted)' }}
                        >
                          <svg width="19" height="19" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.7}>
                            <path
                              strokeLinecap="round"
                              strokeLinejoin="round"
                              d="M16.5 10.5V6.75a4.5 4.5 0 1 0-9 0v3.75m-.75 11.25h10.5a2.25 2.25 0 0 0 2.25-2.25v-6.75a2.25 2.25 0 0 0-2.25-2.25H6.75a2.25 2.25 0 0 0-2.25 2.25v6.75a2.25 2.25 0 0 0 2.25 2.25Z"
                            />
                          </svg>
                        </span>
                        <input
                          ref={passwordInputRef}
                          type={showPassword ? 'text' : 'password'}
                          autoComplete={!isEnrolled && passcode.length > 0 ? 'new-password' : 'current-password'}
                          enterKeyHint={isEnrolled ? 'done' : 'next'}
                          aria-invalid={Boolean(errorBanner)}
                          value={passcode}
                          onChange={(e) => handlePasswordChange(e.target.value)}
                          disabled={isLoading || exiting}
                          placeholder={
                            isEnrolled
                              ? 'رمز عبور را وارد کنید...'
                              : `رمز جدید (حداقل ${toPersianDigits(MIN_PASSCODE_LENGTH)} کاراکتر)...`
                          }
                          className="lux-input"
                        />
                        <button
                          type="button"
                          onClick={() => setShowPassword((v) => !v)}
                          aria-label="نمایش یا مخفی کردن رمز عبور"
                          className="min-w-[44px] min-h-[44px] pl-3 pr-2 flex items-center justify-center cursor-pointer transition-opacity hover:opacity-100 opacity-70"
                          style={{ color: 'var(--text-secondary)' }}
                        >
                          {showPassword ? (
                            <svg width="18" height="18" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.7}>
                              <path
                                strokeLinecap="round"
                                strokeLinejoin="round"
                                d="M3.98 8.223A10.477 10.477 0 0 0 1.934 12C3.226 16.338 7.244 19.5 12 19.5c.993 0 1.953-.138 2.863-.395M6.228 6.228A10.451 10.451 0 0 1 12 4.5c4.756 0 8.773 3.162 10.065 7.498a10.522 10.522 0 0 1-4.293 5.774M6.228 6.228 3 3m3.228 3.228 3.65 3.65m7.894 7.894L21 21m-3.228-3.228-3.65-3.65m0 0a3 3 0 1 0-4.243-4.243m4.242 4.242L9.88 9.88"
                              />
                            </svg>
                          ) : (
                            <svg width="18" height="18" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.7}>
                              <path
                                strokeLinecap="round"
                                strokeLinejoin="round"
                                d="M2.036 12.322a1.012 1.012 0 0 1 0-.639C3.423 7.51 7.36 4.5 12 4.5c4.638 0 8.573 3.007 9.963 7.178.07.207.07.431 0 .639C20.577 16.49 16.64 19.5 12 19.5c-4.638 0-8.573-3.007-9.963-7.178Z"
                              />
                              <path strokeLinecap="round" strokeLinejoin="round" d="M15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z" />
                            </svg>
                          )}
                        </button>
                      </div>

                      <AnimatePresence initial={false}>
                        {!isEnrolled && passcode.length > 0 && (
                          <motion.div
                            key="confirm-passcode-field"
                            initial={prefersReducedMotion ? false : { opacity: 0, height: 0, marginTop: 0 }}
                            animate={{ opacity: 1, height: 'auto', marginTop: 10 }}
                            exit={prefersReducedMotion ? undefined : { opacity: 0, height: 0, marginTop: 0 }}
                            transition={{ duration: 0.24, ease: BH_EASE }}
                            className="overflow-hidden"
                          >
                            <div className="lux-input-wrap">
                              <span
                                className="lux-input-icon pr-4 pl-1 flex items-center transition-all duration-300"
                                style={{ color: 'var(--text-muted)' }}
                              >
                                <svg width="18" height="18" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.7}>
                                  <path strokeLinecap="round" strokeLinejoin="round" d="m4.5 12.75 6 6 9-13.5" />
                                </svg>
                              </span>
                              <input
                                ref={confirmInputRef}
                                type={showPassword ? 'text' : 'password'}
                                autoComplete="new-password"
                                value={confirmPasscode}
                                onChange={(e) => {
                                  const nextVal = e.target.value;
                                  setConfirmPasscode(nextVal);
                                  setShaking(false);
                                  if (errorBanner) setErrorBanner(null);
                                  triggerPinFeedback(nextVal.length);
                                }}
                                disabled={isLoading || exiting}
                                placeholder="تکرار رمز عبور جدید..."
                                className="lux-input"
                              />
                            </div>
                          </motion.div>
                        )}
                      </AnimatePresence>

                      <AnimatePresence initial={false}>
                        {!isEnrolled && (passcode.length > 0 || forceManagerAuthField) && (needsExistingManagerAuth || forceManagerAuthField) && (
                          <motion.div
                            key="manager-auth-field"
                            initial={prefersReducedMotion ? false : { opacity: 0, height: 0, marginTop: 0 }}
                            animate={{ opacity: 1, height: 'auto', marginTop: 10 }}
                            exit={prefersReducedMotion ? undefined : { opacity: 0, height: 0, marginTop: 0 }}
                            transition={{ duration: 0.24, ease: BH_EASE }}
                            className="overflow-hidden"
                          >
                            <div className="lux-input-wrap">
                              <span
                                className="lux-input-icon pr-4 pl-1 flex items-center transition-all duration-300"
                                style={{ color: 'var(--gold-primary)' }}
                              >
                                <svg width="18" height="18" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.7}>
                                  <path strokeLinecap="round" strokeLinejoin="round" d="M15.75 5.25a3 3 0 0 1 3 3m3 0a6 6 0 0 1-7.029 5.912c-.563-.097-1.159.026-1.563.43L10.5 17.25H8.25v2.25H6v2.25H2.25v-2.818c0-.597.237-1.17.659-1.591l6.499-6.499c.404-.404.527-1 .43-1.563A6 6 0 1 1 21.75 8.25Z" />
                                </svg>
                              </span>
                              <input
                                type={showPassword ? 'text' : 'password'}
                                autoComplete="off"
                                value={authorizingPasscode}
                                onChange={(e) => {
                                  const nextVal = e.target.value;
                                  setAuthorizingPasscode(nextVal);
                                  setShaking(false);
                                  if (errorBanner) setErrorBanner(null);
                                  triggerPinFeedback(nextVal.length);
                                }}
                                disabled={isLoading || exiting}
                                placeholder={`رمز تایید مدیر فعلی (${otherEnrolledNames.join(' یا ') || 'مدیر ثبت‌شده'})...`}
                                className="lux-input"
                              />
                            </div>
                          </motion.div>
                        )}
                      </AnimatePresence>

                      {/* Animated Glowing Code Beads Track */}
                      <div className="lux-code-beads-track" aria-hidden="true">
                        {passLen === 0 ? (
                          <span className="lux-code-bead-hint">
                            با تایپ رمز، نشانگرهای نورانی فعال می‌شوند
                          </span>
                        ) : (
                          <>
                            {Array.from({ length: Math.min(passLen, maxBeads) }).map((_, i) => (
                              <motion.span
                                key={`bead-${i}`}
                                initial={prefersReducedMotion ? false : { scale: 0.4, opacity: 0 }}
                                animate={{ scale: 1, opacity: 1 }}
                                transition={{ duration: 0.14, ease: BH_EASE }}
                                className="lux-code-bead"
                                style={i < Math.min(passLen, maxBeads) - 1 ? { animation: 'none' } : undefined}
                              />
                            ))}
                            {passLen > maxBeads && (
                              <span
                                className="text-[11px] font-semibold mr-1"
                                style={{ color: 'var(--gold-primary)' }}
                              >
                                +{toPersianDigits(passLen - maxBeads)}
                              </span>
                            )}
                          </>
                        )}
                      </div>

                      <AnimatePresence>
                        {errorBanner && (
                          <motion.p
                            key={errorBanner}
                            role="alert"
                            initial={prefersReducedMotion ? false : { opacity: 0, y: -4 }}
                            animate={{ opacity: 1, y: 0 }}
                            exit={prefersReducedMotion ? undefined : { opacity: 0, y: -4 }}
                            transition={BH_TRANSITION_FAST}
                            className="text-[11.5px] font-semibold text-rose-400 text-center mt-1"
                          >
                            {errorBanner}
                          </motion.p>
                        )}
                      </AnimatePresence>
                    </div>

                    {/* Save Session + Active Secure Connection Indicator */}
                    <div className="flex items-center justify-between px-2 pt-0.5 text-xs">
                      <label
                        className="flex items-center gap-2 cursor-pointer select-none min-h-[36px]"
                        style={{ color: 'var(--text-secondary)' }}
                      >
                        <input
                          type="checkbox"
                          className="lux-custom-checkbox"
                          checked={rememberSession}
                          onChange={(e) => setRememberSession(e.target.checked)}
                        />
                        <span>ذخیره نشست ورود</span>
                      </label>
                      <span className="text-[11px] flex items-center gap-1.5" style={{ color: 'var(--text-muted)' }}>
                        <svg className="w-3.5 h-3.5 shrink-0 text-emerald-500" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2} aria-hidden="true">
                          <path strokeLinecap="round" strokeLinejoin="round" d="M9 12.75 11.25 15 15 9.75m-3-7.036A11.959 11.959 0 0 1 3.598 6 11.99 11.99 0 0 0 3 9.749c0 5.592 3.824 10.29 9 11.623 5.176-1.332 9-6.03 9-11.622 0-1.31-.21-2.571-.598-3.751h-.152c-3.196 0-6.1-1.248-8.25-3.285Z" />
                        </svg>
                        اتصال امن فعال
                      </span>
                    </div>

                    {/* Primary Capsule CTA */}
                    <div className="pt-1.5 lux-reveal lux-reveal-5">
                      <motion.button
                        type="submit"
                        disabled={isLoading || exiting || cooldownSec > 0}
                        whileHover={prefersReducedMotion || isLoading || exiting || cooldownSec > 0 ? undefined : { y: -1, scale: 1.01 }}
                        whileTap={prefersReducedMotion || isLoading || exiting || cooldownSec > 0 ? undefined : { scale: 0.98 }}
                        transition={BH_TRANSITION_FAST}
                        className="lux-btn-primary w-full min-h-[48px] py-3.5 px-6 text-sm flex items-center justify-center gap-2.5"
                      >
                        {isLoading && (
                          <span className="w-4 h-4 border-2 border-current/30 border-t-current rounded-full animate-spin" />
                        )}
                        <span className="whitespace-nowrap">
                          {isLoading
                            ? 'در حال بررسی رمز عبور...'
                            : isEnrolled
                              ? `ورود به حساب ${selectedManager.name}`
                              : `ثبت رمز و ورود (${selectedManager.name})`}
                        </span>
                      </motion.button>
                    </div>
                  </form>
                </div>
              ) : (
                /* View 2: Celebratory Success View */
                <motion.div
                  initial={prefersReducedMotion ? false : { opacity: 0, scale: 0.95 }}
                  animate={{ opacity: 1, scale: 1 }}
                  transition={BH_SPRING_SOFT}
                  className="flex flex-col items-center text-center py-8"
                >
                  <div className="w-24 h-24 mb-5 flex items-center justify-center relative">
                    <svg className="w-24 h-24" viewBox="0 0 52 52">
                      <circle
                        className="lux-checkmark-circle"
                        cx="26"
                        cy="26"
                        r="24"
                        fill="none"
                        stroke="var(--gold-primary)"
                        strokeWidth="2.2"
                      />
                      <path
                        className="lux-checkmark-check"
                        fill="none"
                        stroke="var(--gold-primary)"
                        strokeWidth="2.6"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        d="M15 27l7 7 15-15"
                      />
                    </svg>
                  </div>
                  <h2 className="text-xl font-bold mb-2">
                    {getTimeGreeting()}، {selectedManager.name}
                  </h2>
                  <p className="text-sm font-light mb-7 max-w-xs" style={{ color: 'var(--text-secondary)' }}>
                    احراز هویت مدیریتی با موفقیت انجام شد. در حال ورود به پنل...
                  </p>
                  <motion.button
                    type="button"
                    onClick={handleResetToLogin}
                    whileHover={prefersReducedMotion ? undefined : { y: -1 }}
                    whileTap={prefersReducedMotion ? undefined : { scale: 0.97 }}
                    transition={BH_TRANSITION_FAST}
                    className="lux-btn-secondary px-7 py-2.5 text-xs font-medium min-h-[44px]"
                  >
                    تغییر مدیر و بازگشت
                  </motion.button>
                </motion.div>
              )}
            </div>
          </div>
        </div>
      </main>
    </div>
  );
};
