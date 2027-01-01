import React, { useEffect, useRef, useState } from 'react';
import {
  AnimatePresence,
  motion,
  useReducedMotion,
  type HTMLMotionProps,
  type Transition,
} from 'motion/react';
import { Icon } from './Icon';
import { ModalPortal } from './ModalPortal';
import {
  HOLD_TO_CONFIRM_DEFAULT_MS,
  clampHoldProgress,
} from '../../core/services/uiFeedback';

/* ============================================================================
 * Shared Motion Tokens & Presets (GPU-composited transform/opacity only)
 * ============================================================================ */

export const BH_EASE: [number, number, number, number] = [0.22, 1, 0.36, 1];

export const BH_DURATION = {
  micro: 0.12,
  fast: 0.15,
  normal: 0.17,
  view: 0.22,
  holdMs: HOLD_TO_CONFIRM_DEFAULT_MS,
  toastMs: 3600,
  undoToastMs: 5600,
} as const;

export const BH_SPRING: Transition = {
  type: 'spring',
  stiffness: 440,
  damping: 34,
  mass: 0.82,
};

export const BH_SPRING_SOFT: Transition = {
  type: 'spring',
  stiffness: 320,
  damping: 30,
  mass: 0.88,
};

export const BH_TRANSITION_FAST: Transition = {
  duration: BH_DURATION.normal,
  ease: BH_EASE,
};

export const BH_TRANSITION_VIEW: Transition = {
  duration: BH_DURATION.view,
  ease: BH_EASE,
};

export function useMotionAllowed(): boolean {
  const osReduced = useReducedMotion();
  if (osReduced) return false;
  if (typeof document === 'undefined') return false;
  return document.documentElement.getAttribute('data-motion') !== 'off';
}

export function useMotionTapProps(disabled = false) {
  const allowed = useMotionAllowed();
  if (!allowed || disabled) return {};
  return {
    whileHover: { y: -1, scale: 1.015 },
    whileTap: { scale: 0.97 },
    transition: BH_TRANSITION_FAST,
  } as const;
}

/* ============================================================================
 * Reusable Motion Building Blocks
 * ============================================================================ */

interface MotionModalDialogProps {
  open: boolean;
  onClose: () => void;
  ariaLabel?: string;
  maxWidthClass?: string;
  backdropClassName?: string;
  panelClassName?: string;
  children: React.ReactNode;
}

/**
 * Smooth, accessible modal backdrop + scale/fade dialog driven by Motion.
 * Automatically honors prefers-reduced-motion and Escape key dismissal.
 */
export const MotionModalDialog: React.FC<MotionModalDialogProps> = ({
  open,
  onClose,
  ariaLabel,
  maxWidthClass = 'max-w-lg',
  backdropClassName = 'fixed inset-0 z-[90] flex items-end sm:items-center justify-center p-0 sm:p-4 bg-slate-950/55 backdrop-blur-sm no-print',
  panelClassName = 'w-full rounded-t-3xl sm:rounded-2xl bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant p-4 sm:p-5 pb-[calc(1rem+env(safe-area-inset-bottom,0px))] shadow-2xl max-h-[92dvh] overflow-y-auto',
  children,
}) => {
  const allowed = useMotionAllowed();

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  return (
    <ModalPortal>
      <AnimatePresence>
        {open && (
          <motion.div
            key="motion-modal-backdrop"
            role="dialog"
            aria-modal="true"
            aria-label={ariaLabel}
            onClick={onClose}
            initial={allowed ? { opacity: 0 } : false}
            animate={{ opacity: 1 }}
            exit={allowed ? { opacity: 0 } : undefined}
            transition={{ duration: 0.16, ease: BH_EASE }}
            className={backdropClassName}
          >
            <motion.div
              key="motion-modal-panel"
              onClick={(e) => e.stopPropagation()}
              initial={allowed ? { opacity: 0, scale: 0.96, y: 10 } : false}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={allowed ? { opacity: 0, scale: 0.97, y: 6 } : undefined}
              transition={allowed ? BH_SPRING : { duration: 0 }}
              className={`${maxWidthClass} ${panelClassName}`}
            >
              {children}
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </ModalPortal>
  );
};

interface MotionButtonProps extends HTMLMotionProps<'button'> {
  disableMotionTap?: boolean;
}

export const MotionButton: React.FC<MotionButtonProps> = ({
  disableMotionTap = false,
  disabled,
  children,
  ...rest
}) => {
  const allowed = useMotionAllowed();
  const interactive = allowed && !disableMotionTap && !disabled;
  return (
    <motion.button
      disabled={disabled}
      whileHover={interactive ? { y: -1 } : undefined}
      whileTap={interactive ? { scale: 0.97 } : undefined}
      transition={BH_TRANSITION_FAST}
      {...rest}
    >
      {children}
    </motion.button>
  );
};

/* ============================================================================
 * Trigger haptic cue on supported touch devices
 * ============================================================================ */

let lastScrollAt = 0;
let lastHapticAt = 0;
let scrollGuardBound = false;

let scrollClearTimer: number | null = null;

function ensureScrollGuard(): void {
  if (scrollGuardBound || typeof window === 'undefined') return;
  scrollGuardBound = true;
  const markScroll = () => {
    lastScrollAt = Date.now();
    if (typeof document !== 'undefined') {
      if (document.documentElement.dataset.bhScrolling !== '1') {
        document.documentElement.dataset.bhScrolling = '1';
      }
      if (scrollClearTimer !== null) window.clearTimeout(scrollClearTimer);
      scrollClearTimer = window.setTimeout(() => {
        document.documentElement.dataset.bhScrolling = '0';
        scrollClearTimer = null;
      }, 240);
    }
  };
  window.addEventListener('scroll', markScroll, { passive: true, capture: true });
}

export function triggerHaptic(kind: 'light' | 'success' | 'error' = 'light'): void {
  try {
    if (typeof navigator === 'undefined' || typeof navigator.vibrate !== 'function') return;
    ensureScrollGuard();
    const now = Date.now();
    if (kind === 'light' && now - lastScrollAt < 180) return;
    if (now - lastHapticAt < 90) return;
    lastHapticAt = now;
    if (kind === 'success') {
      navigator.vibrate([12, 30, 18]);
    } else if (kind === 'error') {
      navigator.vibrate([25, 35, 25]);
    } else {
      navigator.vibrate(10);
    }
  } catch {
    // ignore unsupported vibration errors
  }
}

interface AnimatedMoneyProps {
  value: number;
  formatter: (val: number) => string;
  durationMs?: number;
  className?: string;
}

/**
 * Smooth RAF count-up animation for financial KPI values.
 * Honors prefers-reduced-motion and avoids unnecessary re-renders after settling.
 */
export const AnimatedMoney: React.FC<AnimatedMoneyProps> = ({
  value,
  formatter,
  durationMs = 420,
  className = '',
}) => {
  const [displayValue, setDisplayValue] = useState(value);
  const prevRef = useRef(value);

  useEffect(() => {
    const startVal = prevRef.current;
    prevRef.current = value;
    if (!Number.isFinite(value) || startVal === value) {
      setDisplayValue(value);
      return;
    }
    const reduced =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (reduced) {
      setDisplayValue(value);
      return;
    }

    let rafId = 0;
    const startTime = performance.now();
    const diff = value - startVal;

    const tick = (now: number) => {
      const elapsed = now - startTime;
      const t = Math.min(1, elapsed / durationMs);
      const eased = 1 - Math.pow(1 - t, 3);
      setDisplayValue(startVal + diff * eased);
      if (t < 1) {
        rafId = window.requestAnimationFrame(tick);
      } else {
        setDisplayValue(value);
      }
    };

    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [value, durationMs]);

  return <span className={className}>{formatter(Math.round(displayValue))}</span>;
};

export interface SwipeActionItem {
  id: string;
  label: string;
  icon: string;
  tone?: 'primary' | 'success' | 'neutral';
  onAction: () => void;
}

interface SwipeableActionCardProps {
  children: React.ReactNode;
  actions: SwipeActionItem[];
  className?: string;
}

/**
 * Mobile touch-friendly swipeable card revealing quick actions underneath.
 * Works seamlessly in RTL Persian layouts and gracefully stays static on desktop.
 */
export const SwipeableActionCard: React.FC<SwipeableActionCardProps> = ({
  children,
  actions,
  className = '',
}) => {
  const [offsetX, setOffsetX] = useState(0);
  const [dragging, setDragging] = useState(false);
  const startXRef = useRef<number | null>(null);
  const startYRef = useRef<number | null>(null);
  const lockedHorizontalRef = useRef(false);
  const allowed = useMotionAllowed();

  const maxReveal = Math.min(actions.length * 64, 152);

  const handleTouchStart = (e: React.TouchEvent) => {
    const touch = e.touches[0];
    if (!touch) return;
    startXRef.current = touch.clientX;
    startYRef.current = touch.clientY;
    lockedHorizontalRef.current = false;
    setDragging(true);
  };

  const handleTouchMove = (e: React.TouchEvent) => {
    if (startXRef.current === null || startYRef.current === null) return;
    const touch = e.touches[0];
    if (!touch) return;
    const dx = touch.clientX - startXRef.current;
    const dy = touch.clientY - startYRef.current;
    if (!lockedHorizontalRef.current) {
      if (Math.abs(dy) > Math.abs(dx) && Math.abs(dy) > 8) {
        setDragging(false);
        startXRef.current = null;
        return;
      }
      if (Math.abs(dx) > 10) {
        lockedHorizontalRef.current = true;
      } else {
        return;
      }
    }
    const clamped = Math.max(-maxReveal, Math.min(28, dx));
    setOffsetX(clamped);
  };

  const handleTouchEnd = () => {
    setDragging(false);
    startXRef.current = null;
    startYRef.current = null;
    if (offsetX < -42) {
      setOffsetX(-maxReveal);
      triggerHaptic('light');
    } else {
      setOffsetX(0);
    }
  };

  const isRevealed = offsetX < -8;

  return (
    <div className={`relative overflow-hidden rounded-xl ${className}`}>
      {actions.length > 0 && (
        <div
          aria-hidden={!isRevealed}
          className="absolute inset-y-0 left-0 flex items-stretch gap-1 p-1 z-0"
          style={{ width: `${maxReveal}px` }}
        >
          {actions.map((act) => (
            <motion.button
              key={act.id}
              type="button"
              whileTap={allowed ? { scale: 0.94 } : undefined}
              onClick={() => {
                triggerHaptic('light');
                setOffsetX(0);
                act.onAction();
              }}
              className={`flex-1 flex flex-col items-center justify-center gap-0.5 rounded-lg text-[10px] font-bold text-white cursor-pointer px-1 ${
                act.tone === 'success'
                  ? 'bg-emerald-600'
                  : act.tone === 'neutral'
                    ? 'bg-slate-600'
                    : 'bg-sky-600'
              }`}
            >
              <Icon name={act.icon} className="w-4 h-4" />
              <span className="whitespace-nowrap">{act.label}</span>
            </motion.button>
          ))}
        </div>
      )}

      <motion.div
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
        onTouchEnd={handleTouchEnd}
        onTouchCancel={handleTouchEnd}
        animate={{ x: offsetX }}
        transition={dragging || !allowed ? { duration: 0 } : BH_SPRING}
        className="relative z-10 bg-light-surface-container-lowest dark:bg-dark-surface-container-low"
      >
        {children}
      </motion.div>
    </div>
  );
};

interface MobileBottomSheetProps {
  open: boolean;
  onClose: () => void;
  ariaLabel: string;
  maxWidthClass?: string;
  children: React.ReactNode;
}

/**
 * Native-feeling modal powered by Motion:
 * swipe-to-dismiss bottom sheet on mobile, centered spring dialog on desktop.
 */
export const MobileBottomSheet: React.FC<MobileBottomSheetProps> = ({
  open,
  onClose,
  ariaLabel,
  maxWidthClass = 'max-w-md',
  children,
}) => {
  const [dragY, setDragY] = useState(0);
  const startYRef = useRef<number | null>(null);
  const allowed = useMotionAllowed();

  useEffect(() => {
    if (!open) {
      setDragY(0);
      return;
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  return (
    <ModalPortal>
      <AnimatePresence>
        {open && (
        <motion.div
          key="mobile-sheet-backdrop"
          className="fixed inset-0 z-[90] flex items-end md:items-center justify-center md:p-4 bg-slate-950/60 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-label={ariaLabel}
          onClick={onClose}
          initial={allowed ? { opacity: 0 } : false}
          animate={{ opacity: 1 }}
          exit={allowed ? { opacity: 0 } : undefined}
          transition={{ duration: 0.17, ease: BH_EASE }}
        >
          <motion.div
            key="mobile-sheet-panel"
            onClick={(e) => e.stopPropagation()}
            onTouchStart={(e) => {
              const target = e.currentTarget;
              if (target.scrollTop <= 0) {
                startYRef.current = e.touches[0]?.clientY ?? null;
              }
            }}
            onTouchMove={(e) => {
              if (startYRef.current === null) return;
              const dy = (e.touches[0]?.clientY ?? 0) - startYRef.current;
              if (dy > 0) setDragY(Math.min(180, dy));
            }}
            onTouchEnd={() => {
              if (dragY > 85) {
                triggerHaptic('light');
                onClose();
              }
              setDragY(0);
              startYRef.current = null;
            }}
            initial={allowed ? { opacity: 0, y: 28, scale: 0.98 } : false}
            animate={{ opacity: 1, y: dragY, scale: 1 }}
            exit={allowed ? { opacity: 0, y: 22, scale: 0.98 } : undefined}
            transition={
              dragY > 0
                ? { duration: 0 }
                : allowed
                ? BH_SPRING
                : { duration: 0 }
            }
            className={`w-full ${maxWidthClass} rounded-t-3xl md:rounded-2xl bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant p-4 sm:p-5 pb-[calc(1rem+env(safe-area-inset-bottom,0px))] max-h-[92dvh] overflow-y-auto shadow-2xl`}
          >
            <div className="md:hidden bh-sheet-handle" aria-hidden="true" />
            {children}
          </motion.div>
        </motion.div>
      )}
      </AnimatePresence>
    </ModalPortal>
  );
};

function isFullMotionActive(): boolean {
  if (typeof window === 'undefined' || typeof document === 'undefined') return false;
  if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return false;
  const level = document.documentElement.getAttribute('data-motion');
  return level !== 'off' && level !== 'subtle';
}

function isMotionEnabled(): boolean {
  if (typeof window === 'undefined' || typeof document === 'undefined') return false;
  if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return false;
  return document.documentElement.getAttribute('data-motion') !== 'off';
}

/**
 * AI-Studio-style frosted ice cursor spotlight tracking for composers & search bars.
 * Updates CSS variables (--ice-x, --ice-y) without triggering React re-renders.
 */
export function useIcePointerProps() {
  const onPointerMove = (e: React.PointerEvent<HTMLElement>) => {
    if (e.pointerType !== 'mouse' || !isMotionEnabled()) return;
    const el = e.currentTarget;
    const rect = el.getBoundingClientRect();
    const x = Math.max(0, Math.min(rect.width, e.clientX - rect.left));
    const y = Math.max(0, Math.min(rect.height, e.clientY - rect.top));
    el.style.setProperty('--ice-x', `${x.toFixed(1)}px`);
    el.style.setProperty('--ice-y', `${y.toFixed(1)}px`);
    el.style.setProperty('--ice-active', '1');
  };

  const onPointerLeave = (e: React.PointerEvent<HTMLElement>) => {
    e.currentTarget.style.setProperty('--ice-active', '0');
  };

  return { onPointerMove, onPointerLeave };
}

/**
 * Physical FLIP animation for reordered cards inside a container (`data-flip-id`).
 * Runs 100% GPU-composited transforms when card order changes (drag-drop or studio buttons).
 */
export function useFlipListAnimation(
  containerRef: React.RefObject<HTMLElement | null>,
  orderSignature: string
): void {
  const prevRectsRef = useRef<Map<string, DOMRect>>(new Map());
  const lastSigRef = useRef<string>(orderSignature);

  React.useLayoutEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const nodes = Array.from(container.querySelectorAll<HTMLElement>('[data-flip-id]'));
    const nextRects = new Map<string, DOMRect>();
    for (const node of nodes) {
      const id = node.dataset.flipId;
      if (id) nextRects.set(id, node.getBoundingClientRect());
    }

    if (lastSigRef.current !== orderSignature && isFullMotionActive()) {
      for (const node of nodes) {
        const id = node.dataset.flipId;
        if (!id) continue;
        const prev = prevRectsRef.current.get(id);
        const next = nextRects.get(id);
        if (!prev || !next) continue;
        const dx = prev.left - next.left;
        const dy = prev.top - next.top;
        if (Math.abs(dx) < 1 && Math.abs(dy) < 1) continue;

        node.style.transition = 'none';
        node.style.transform = `translate3d(${dx.toFixed(1)}px, ${dy.toFixed(1)}px, 0)`;
        node.style.willChange = 'transform';

        window.requestAnimationFrame(() => {
          node.style.transition = 'transform 420ms cubic-bezier(0.22, 1, 0.36, 1)';
          node.style.transform = 'translate3d(0, 0, 0)';
        });
      }
    }

    lastSigRef.current = orderSignature;
    prevRectsRef.current = nextRects;
  }, [containerRef, orderSignature]);
}

/**
 * Gentle pointer-tracked 3D glass tilt + Cursor Spotlight perimeter coordinates for desktop cards.
 */
export function useCardGlassTilt(disabled = false, maxDeg = 4.2) {
  const onPointerMove = (e: React.PointerEvent<HTMLElement>) => {
    if (
      disabled ||
      e.pointerType !== 'mouse' ||
      !isMotionEnabled() ||
      document.documentElement.getAttribute('data-interactive-tilt') === 'false'
    ) {
      return;
    }
    const el = e.currentTarget;
    const rect = el.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const relX = e.clientX - rect.left;
    const relY = e.clientY - rect.top;
    const px = Math.max(0, Math.min(1, relX / rect.width));
    const py = Math.max(0, Math.min(1, relY / rect.height));
    const rx = (0.5 - py) * maxDeg;
    const ry = (px - 0.5) * maxDeg;
    el.style.setProperty('--bh-rx', `${rx.toFixed(2)}deg`);
    el.style.setProperty('--bh-ry', `${ry.toFixed(2)}deg`);
    el.style.setProperty('--bh-gx', `${(px * 100).toFixed(1)}%`);
    el.style.setProperty('--bh-gy', `${(py * 100).toFixed(1)}%`);
    el.style.setProperty('--bh-px', `${relX.toFixed(1)}px`);
    el.style.setProperty('--bh-py', `${relY.toFixed(1)}px`);
    el.style.setProperty('--bh-spot-active', '1');
  };

  const onPointerLeave = (e: React.PointerEvent<HTMLElement>) => {
    const el = e.currentTarget;
    el.style.setProperty('--bh-rx', '0deg');
    el.style.setProperty('--bh-ry', '0deg');
    el.style.setProperty('--bh-spot-active', '0');
  };

  return { onPointerMove, onPointerLeave };
}

interface TactileCopyButtonProps {
  value: string;
  displayText?: string;
  label?: string;
  className?: string;
  compact?: boolean;
  onCopied?: (copiedValue: string) => void;
}

/**
 * Tactile click-to-copy pill powered by Motion that morphs smoothly into an emerald check badge.
 */
export const TactileCopyButton: React.FC<TactileCopyButtonProps> = ({
  value,
  displayText,
  label = 'کپی در حافظه',
  className = '',
  compact = false,
  onCopied,
}) => {
  const [copied, setCopied] = useState(false);
  const timerRef = useRef<number | null>(null);
  const allowed = useMotionAllowed();

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    };
  }, []);

  const handleCopy = (e: React.MouseEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    try {
      if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
        void navigator.clipboard.writeText(value);
      }
    } catch {
      // ignore clipboard restrictions
    }
    triggerHaptic('success');
    setCopied(true);
    onCopied?.(value);
    if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    timerRef.current = window.setTimeout(() => setCopied(false), 1550);
  };

  return (
    <motion.button
      type="button"
      onClick={handleCopy}
      whileHover={allowed ? { scale: 1.03 } : undefined}
      whileTap={allowed ? { scale: 0.94 } : undefined}
      transition={BH_TRANSITION_FAST}
      title={copied ? 'کپی شد' : `${label}: ${value}`}
      aria-label={copied ? 'کپی شد' : `${label}: ${value}`}
      className={`inline-flex items-center gap-1 rounded-lg border transition-colors duration-200 cursor-pointer ${
        compact ? 'px-1.5 py-0.5 text-[10.5px]' : 'px-2 py-0.5 text-[11px]'
      } ${
        copied
          ? 'bg-emerald-500/16 border-emerald-500/45 text-emerald-700 dark:text-emerald-300 shadow-xs'
          : 'bg-light-surface-container-low/70 dark:bg-dark-surface-container/70 border-light-outline-variant/65 dark:border-dark-outline-variant/65 text-light-on-surface-variant dark:text-dark-on-surface-variant hover:border-light-primary/50 hover:text-light-primary dark:hover:text-dark-primary'
      } ${className}`}
    >
      {displayText !== undefined && (
        <span className="font-mono font-semibold" dir="ltr">
          {displayText}
        </span>
      )}
      <AnimatePresence mode="wait" initial={false}>
        <motion.span
          key={copied ? 'copied' : 'idle'}
          initial={allowed ? { opacity: 0, scale: 0.7 } : false}
          animate={{ opacity: 1, scale: 1 }}
          exit={allowed ? { opacity: 0, scale: 0.7 } : undefined}
          transition={{ duration: 0.14 }}
          className="inline-flex items-center gap-1"
        >
          <Icon
            name={copied ? 'check' : 'content_copy'}
            className={`w-3 h-3 shrink-0 ${
              copied ? 'text-emerald-600 dark:text-emerald-300' : 'opacity-75'
            }`}
            aria-hidden="true"
          />
          {copied && <span className="text-[10px] font-bold">کپی شد</span>}
        </motion.span>
      </AnimatePresence>
    </motion.button>
  );
};

/* ============================================================================
 * Loading: Skeleton Block & Smooth Handoff
 * ============================================================================ */

export const SkeletonBlock: React.FC<{ className?: string }> = ({ className = 'h-4 w-full rounded-lg' }) => (
  <div className={`bh-shimmer ${className}`} aria-hidden="true" />
);

interface SkeletonHandoffProps {
  loading: boolean;
  skeleton: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}

/**
 * Cross-fades smoothly from skeleton placeholder to live accounting data
 * without layout jumps. Never delays rendering when loading is false.
 */
export const SkeletonHandoff: React.FC<SkeletonHandoffProps> = ({
  loading,
  skeleton,
  children,
  className = '',
}) => {
  const allowed = useMotionAllowed();
  return (
    <AnimatePresence mode="wait" initial={false}>
      {loading ? (
        <motion.div
          key="bh-skeleton"
          initial={allowed ? { opacity: 0 } : false}
          animate={{ opacity: 1 }}
          exit={allowed ? { opacity: 0 } : undefined}
          transition={{ duration: BH_DURATION.micro, ease: BH_EASE }}
          className={className}
          aria-busy="true"
        >
          {skeleton}
        </motion.div>
      ) : (
        <motion.div
          key="bh-content"
          initial={allowed ? { opacity: 0, y: 4 } : false}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: BH_DURATION.fast, ease: BH_EASE }}
          className={className}
        >
          {children}
        </motion.div>
      )}
    </AnimatePresence>
  );
};

/* ============================================================================
 * Processing: Button to Progress (prevents duplicate submissions)
 * ============================================================================ */

interface ProgressButtonProps extends Omit<HTMLMotionProps<'button'>, 'onClick' | 'children'> {
  loading?: boolean;
  loadingLabel?: string;
  onClick?: (e: React.MouseEvent<HTMLButtonElement>) => void | Promise<unknown>;
  children: React.ReactNode;
}

/**
 * Locks interaction while an async financial or export action is genuinely running.
 * Displays an inline spinner only during real pending execution — never fakes success.
 */
export const ProgressButton: React.FC<ProgressButtonProps> = ({
  loading = false,
  loadingLabel,
  disabled = false,
  onClick,
  children,
  className = '',
  type = 'button',
  ...rest
}) => {
  const allowed = useMotionAllowed();
  const [internalBusy, setInternalBusy] = useState(false);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const isBusy = loading || internalBusy;
  const isDisabled = disabled || isBusy;

  const handleClick = (e: React.MouseEvent<HTMLButtonElement>) => {
    if (isDisabled || !onClick) return;
    const maybePromise = onClick(e);
    if (maybePromise && typeof (maybePromise as Promise<unknown>).then === 'function') {
      setInternalBusy(true);
      (maybePromise as Promise<unknown>).finally(() => {
        if (mountedRef.current) setInternalBusy(false);
      });
    }
  };

  return (
    <motion.button
      type={type}
      disabled={isDisabled}
      aria-busy={isBusy}
      onClick={handleClick}
      whileHover={allowed && !isDisabled ? { y: -1 } : undefined}
      whileTap={allowed && !isDisabled ? { scale: 0.97 } : undefined}
      transition={BH_TRANSITION_FAST}
      className={`inline-flex items-center justify-center gap-1.5 ${isBusy ? 'opacity-85 cursor-wait' : ''} ${className}`}
      {...rest}
    >
      {isBusy ? (
        <>
          <motion.span
            aria-hidden="true"
            animate={allowed ? { rotate: 360 } : undefined}
            transition={allowed ? { repeat: Infinity, duration: 0.85, ease: 'linear' } : undefined}
            className="inline-flex shrink-0"
          >
            <Icon name="sync" className="w-4 h-4" />
          </motion.span>
          {loadingLabel ? <span>{loadingLabel}</span> : children}
        </>
      ) : (
        children
      )}
    </motion.button>
  );
};

/* ============================================================================
 * Interactive: Toggle Squash, Tap Pill Glide, Directional Tab Slide, Accordion
 * ============================================================================ */

interface ToggleSquashProps {
  checked: boolean;
  onChange: (checked: boolean) => void;
  disabled?: boolean;
  label?: string;
  ariaLabel?: string;
  size?: 'sm' | 'md';
  className?: string;
}

/**
 * Accessible switch toggle with subtle tactile thumb squash driven by Motion springs.
 */
export const ToggleSquash: React.FC<ToggleSquashProps> = ({
  checked,
  onChange,
  disabled = false,
  label,
  ariaLabel,
  size = 'md',
  className = '',
}) => {
  const allowed = useMotionAllowed();
  const [pressed, setPressed] = useState(false);

  const trackCls = size === 'sm' ? 'w-9 h-5 p-0.5' : 'w-11 h-6 p-0.5';
  const thumbSize = size === 'sm' ? 16 : 20;
  const travel = size === 'sm' ? 16 : 20;
  const squashW = pressed && allowed ? (size === 'sm' ? 20 : 24) : thumbSize;

  const toggleBtn = (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={ariaLabel || label || 'تغییر وضعیت'}
      disabled={disabled}
      onPointerDown={() => !disabled && setPressed(true)}
      onPointerUp={() => setPressed(false)}
      onPointerLeave={() => setPressed(false)}
      onPointerCancel={() => setPressed(false)}
      onClick={() => {
        if (disabled) return;
        triggerHaptic('light');
        onChange(!checked);
      }}
      className={`relative inline-flex items-center shrink-0 rounded-full border transition-colors duration-150 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary/50 ${trackCls} ${
        checked
          ? 'bg-light-primary border-light-primary'
          : 'bg-light-surface-container-high dark:bg-dark-surface-container-high border-light-outline-variant dark:border-dark-outline-variant'
      }`}
    >
      <motion.span
        layout
        initial={false}
        animate={{
          width: squashW,
          x: checked ? -travel : 0,
        }}
        transition={allowed ? { type: 'spring', stiffness: 520, damping: 32, mass: 0.7 } : { duration: 0 }}
        style={{ height: thumbSize }}
        className={`rounded-full shadow-sm ${
          checked
            ? 'bg-white'
            : 'bg-light-surface-container-lowest dark:bg-dark-on-surface-variant'
        }`}
      />
    </button>
  );

  if (!label) return <span className={className}>{toggleBtn}</span>;

  return (
    <label className={`inline-flex items-center gap-2.5 cursor-pointer select-none ${disabled ? 'opacity-60 cursor-not-allowed' : ''} ${className}`}>
      {toggleBtn}
      <span className="text-[12.5px] font-semibold text-light-on-surface dark:text-dark-on-surface">
        {label}
      </span>
    </label>
  );
};

interface TapPillGlideProps {
  layoutId: string;
  className?: string;
}

/**
 * Shared-element sliding active pill for segmented tabs and filter switchers.
 * Place inside a `position: relative` active button (`aria-selected="true"`).
 */
export const TapPillGlide: React.FC<TapPillGlideProps> = ({
  layoutId,
  className = 'bg-light-primary shadow-sm',
}) => {
  const allowed = useMotionAllowed();
  return (
    <motion.span
      layoutId={allowed ? layoutId : undefined}
      aria-hidden="true"
      transition={allowed ? BH_SPRING : { duration: 0 }}
      className={`pointer-events-none absolute inset-0 rounded-[inherit] -z-0 ${className}`}
    />
  );
};

interface DirectionalTabSlideProps {
  activeKey: string;
  direction: -1 | 0 | 1;
  children: React.ReactNode;
  className?: string;
}

/**
 * RTL-aware directional horizontal cross-slide for workspace sub-tabs.
 * Uses transform/opacity only and finishes in ~180ms for crisp daily workflow.
 */
export const DirectionalTabSlide: React.FC<DirectionalTabSlideProps> = ({
  activeKey,
  direction,
  children,
  className = '',
}) => {
  const allowed = useMotionAllowed();
  const offset = allowed && direction !== 0 ? direction * 18 : 0;

  return (
    <AnimatePresence mode="wait" initial={false}>
      <motion.div
        key={activeKey}
        initial={allowed ? { opacity: 0, x: offset } : false}
        animate={{ opacity: 1, x: 0 }}
        exit={allowed ? { opacity: 0, x: -offset * 0.6 } : undefined}
        transition={{ duration: BH_DURATION.fast, ease: BH_EASE }}
        className={className}
      >
        {children}
      </motion.div>
    </AnimatePresence>
  );
};

interface AccordionRevealProps {
  open: boolean;
  children: React.ReactNode;
  className?: string;
}

/**
 * Smooth accordion reveal/collapse for expandable transaction & ledger details.
 * Uses opacity + slight vertical shift without animating layout thrashing props.
 */
export const AccordionReveal: React.FC<AccordionRevealProps> = ({
  open,
  children,
  className = '',
}) => {
  const allowed = useMotionAllowed();

  return (
    <AnimatePresence initial={false}>
      {open && (
        <motion.div
          key="bh-accordion-body"
          initial={allowed ? { opacity: 0, height: 0, y: -4 } : false}
          animate={{ opacity: 1, height: 'auto', y: 0 }}
          exit={allowed ? { opacity: 0, height: 0, y: -4 } : undefined}
          transition={{ duration: BH_DURATION.fast, ease: BH_EASE }}
          style={{ overflow: 'hidden' }}
          className={className}
        >
          {children}
        </motion.div>
      )}
    </AnimatePresence>
  );
};

/* ============================================================================
 * Financial Safety: Hold to Confirm & Undo Countdown Ring
 * ============================================================================ */

interface HoldToConfirmButtonProps {
  onConfirm: () => void | Promise<unknown>;
  label: string;
  holdLabel?: string;
  durationMs?: number;
  icon?: string;
  tone?: 'danger' | 'warning' | 'primary';
  disabled?: boolean;
  className?: string;
  title?: string;
}

/**
 * Requires a deliberate press-and-hold (pointer or Enter/Space) to trigger
 * sensitive/irreversible accounting operations. Releases early cancel cleanly.
 */
export const HoldToConfirmButton: React.FC<HoldToConfirmButtonProps> = ({
  onConfirm,
  label,
  holdLabel = 'نگه دارید...',
  durationMs = BH_DURATION.holdMs,
  icon = 'warning',
  tone = 'danger',
  disabled = false,
  className = '',
  title,
}) => {
  const [progress, setProgress] = useState(0);
  const [holding, setHolding] = useState(false);
  const [busy, setBusy] = useState(false);
  const rafRef = useRef<number | null>(null);
  const startAtRef = useRef<number | null>(null);
  const firedRef = useRef(false);
  const allowed = useMotionAllowed();

  const stopHold = (reset = true) => {
    if (rafRef.current !== null) {
      window.cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    startAtRef.current = null;
    setHolding(false);
    if (reset) setProgress(0);
  };

  useEffect(() => {
    return () => stopHold(false);
  }, []);

  const triggerConfirm = () => {
    if (firedRef.current || disabled || busy) return;
    firedRef.current = true;
    stopHold(false);
    setProgress(1);
    triggerHaptic('error');
    const result = onConfirm();
    if (result && typeof (result as Promise<unknown>).then === 'function') {
      setBusy(true);
      (result as Promise<unknown>).finally(() => {
        setBusy(false);
        setProgress(0);
        firedRef.current = false;
      });
    } else {
      window.setTimeout(() => {
        setProgress(0);
        firedRef.current = false;
      }, 180);
    }
  };

  const beginHold = () => {
    if (disabled || busy || holding) return;
    firedRef.current = false;
    setHolding(true);
    startAtRef.current = performance.now();

    const step = (now: number) => {
      if (startAtRef.current === null) return;
      const pct = clampHoldProgress(now - startAtRef.current, durationMs);
      setProgress(pct);
      if (pct >= 1) {
        triggerConfirm();
        return;
      }
      rafRef.current = window.requestAnimationFrame(step);
    };
    rafRef.current = window.requestAnimationFrame(step);
  };

  const toneClasses =
    tone === 'warning'
      ? 'border-amber-500/45 bg-amber-500/10 text-amber-800 dark:text-amber-300 hover:bg-amber-500/18'
      : tone === 'primary'
        ? 'border-light-primary/45 bg-light-primary/10 text-light-primary hover:bg-light-primary/18'
        : 'border-rose-500/45 bg-rose-500/10 text-rose-700 dark:text-rose-300 hover:bg-rose-500/18';

  const fillClass =
    tone === 'warning'
      ? 'bg-amber-500/35'
      : tone === 'primary'
        ? 'bg-light-primary/28'
        : 'bg-rose-500/35';

  return (
    <motion.button
      type="button"
      disabled={disabled || busy}
      title={title || `${label} (برای تایید ${Math.round(durationMs / 100) / 10} ثانیه نگه دارید)`}
      aria-label={`${label} — برای اجرا نگه دارید`}
      onPointerDown={(e) => {
        if (e.button !== 0 && e.pointerType === 'mouse') return;
        e.currentTarget.setPointerCapture?.(e.pointerId);
        beginHold();
      }}
      onPointerUp={() => stopHold(true)}
      onPointerLeave={() => stopHold(true)}
      onPointerCancel={() => stopHold(true)}
      onKeyDown={(e) => {
        if ((e.key === 'Enter' || e.key === ' ') && !e.repeat) {
          e.preventDefault();
          beginHold();
        }
      }}
      onKeyUp={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          stopHold(true);
        }
      }}
      whileTap={allowed && !disabled ? { scale: 0.98 } : undefined}
      transition={BH_TRANSITION_FAST}
      className={`relative overflow-hidden select-none touch-none inline-flex items-center justify-center gap-1.5 rounded-xl border px-3 py-1.5 text-[12px] font-bold transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500/50 ${toneClasses} ${className}`}
    >
      <span
        aria-hidden="true"
        className={`pointer-events-none absolute inset-y-0 right-0 origin-right ${fillClass}`}
        style={{
          width: '100%',
          transform: `scaleX(${progress})`,
          transition: holding ? 'none' : 'transform 160ms ease-out',
        }}
      />
      <span className="relative z-10 inline-flex items-center gap-1.5 whitespace-nowrap">
        <Icon name={busy ? 'sync' : icon} className={`w-3.5 h-3.5 shrink-0 ${busy ? 'animate-spin' : ''}`} />
        <span>{busy ? 'در حال اجرا...' : holding ? holdLabel : label}</span>
      </span>
    </motion.button>
  );
};

interface UndoCountdownRingProps {
  durationMs: number;
  size?: number;
  strokeWidth?: number;
  className?: string;
}

/**
 * Circular SVG countdown ring synchronized to the undo toast expiry window.
 */
export const UndoCountdownRing: React.FC<UndoCountdownRingProps> = ({
  durationMs,
  size = 18,
  strokeWidth = 2.2,
  className = 'text-amber-400',
}) => {
  const allowed = useMotionAllowed();
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;

  return (
    <svg
      width={size}
      height={size}
      viewBox={`0 0 ${size} ${size}`}
      aria-hidden="true"
      className={`shrink-0 -rotate-90 ${className}`}
    >
      <circle
        cx={size / 2}
        cy={size / 2}
        r={radius}
        fill="none"
        stroke="currentColor"
        strokeOpacity={0.25}
        strokeWidth={strokeWidth}
      />
      <motion.circle
        cx={size / 2}
        cy={size / 2}
        r={radius}
        fill="none"
        stroke="currentColor"
        strokeWidth={strokeWidth}
        strokeLinecap="round"
        strokeDasharray={circumference}
        initial={{ strokeDashoffset: 0 }}
        animate={{ strokeDashoffset: allowed ? circumference : 0 }}
        transition={
          allowed
            ? { duration: Math.max(0.5, durationMs / 1000), ease: 'linear' }
            : { duration: 0 }
        }
      />
    </svg>
  );
};

/* ============================================================================
 * Tables & KPI Grids: Restrained Staggered Cascade (capped for 60fps lists)
 * ============================================================================ */

interface StaggeredItemProps {
  index: number;
  maxAnimatedIndex?: number;
  children: React.ReactNode;
  className?: string;
}

/**
 * Subtle stagger entrance capped at the first 8 visible items so large
 * accounting ledgers and tables remain immediate and responsive.
 */
export const StaggeredItem: React.FC<StaggeredItemProps> = ({
  index,
  maxAnimatedIndex = 8,
  children,
  className = '',
}) => {
  const allowed = useMotionAllowed();
  if (!allowed || index > maxAnimatedIndex) {
    return <div className={className}>{children}</div>;
  }
  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{
        duration: BH_DURATION.fast,
        delay: Math.min(index, maxAnimatedIndex) * 0.025,
        ease: BH_EASE,
      }}
      className={className}
    >
      {children}
    </motion.div>
  );
};

interface MagneticButtonProps extends HTMLMotionProps<'button'> {
  strength?: number;
  disabled?: boolean;
}

/**
 * Subtle desktop pointer-responsive magnetic displacement (<= 3.5px) for select
 * primary dashboard CTAs. Disabled automatically on touch devices & reduced motion.
 */
export const MagneticButton: React.FC<MagneticButtonProps> = ({
  strength = 0.14,
  disabled = false,
  onPointerMove,
  onPointerLeave,
  children,
  ...rest
}) => {
  const allowed = useMotionAllowed();
  const [offset, setOffset] = useState({ x: 0, y: 0 });

  const handleMove = (e: React.PointerEvent<HTMLButtonElement>) => {
    onPointerMove?.(e);
    if (!allowed || disabled || e.pointerType !== 'mouse') return;
    const rect = e.currentTarget.getBoundingClientRect();
    const dx = e.clientX - (rect.left + rect.width / 2);
    const dy = e.clientY - (rect.top + rect.height / 2);
    const clamp = (v: number) => Math.max(-3.5, Math.min(3.5, v));
    setOffset({ x: clamp(dx * strength), y: clamp(dy * strength) });
  };

  const handleLeave = (e: React.PointerEvent<HTMLButtonElement>) => {
    onPointerLeave?.(e);
    if (offset.x !== 0 || offset.y !== 0) setOffset({ x: 0, y: 0 });
  };

  return (
    <motion.button
      disabled={disabled}
      onPointerMove={handleMove}
      onPointerLeave={handleLeave}
      animate={allowed ? { x: offset.x, y: offset.y } : undefined}
      whileTap={allowed && !disabled ? { scale: 0.97 } : undefined}
      transition={allowed ? { type: 'spring', stiffness: 460, damping: 28, mass: 0.6 } : { duration: 0 }}
      {...rest}
    >
      {children}
    </motion.button>
  );
};


