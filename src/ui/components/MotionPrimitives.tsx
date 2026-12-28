import React, { useEffect, useRef, useState } from 'react';
import { Icon } from './Icon';

/**
 * Trigger a subtle native haptic cue on supported touch devices.
 * Safely no-ops on desktop browsers or devices without vibration support.
 */
let lastScrollAt = 0;
let lastHapticAt = 0;
let scrollGuardBound = false;

function ensureScrollGuard(): void {
  if (scrollGuardBound || typeof window === 'undefined') return;
  scrollGuardBound = true;
  const markScroll = () => {
    lastScrollAt = Date.now();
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
      // easeOutCubic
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
    // Allow swiping left OR right slightly to reveal trailing quick actions smoothly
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
            <button
              key={act.id}
              type="button"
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
            </button>
          ))}
        </div>
      )}

      <div
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
        onTouchEnd={handleTouchEnd}
        onTouchCancel={handleTouchEnd}
        style={{
          transform: `translate3d(${offsetX}px, 0, 0)`,
          transition: dragging ? 'none' : 'transform 220ms cubic-bezier(0.22, 1, 0.36, 1)',
        }}
        className="relative z-10 bg-light-surface-container-lowest dark:bg-dark-surface-container-low"
      >
        {children}
      </div>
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
 * Native-feeling modal: swipe-to-dismiss bottom sheet on mobile, centered scale dialog on desktop.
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

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end md:items-center justify-center md:p-4 bg-slate-950/60 backdrop-blur-sm animate-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label={ariaLabel}
      onClick={onClose}
    >
      <div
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
        style={{
          transform: dragY > 0 ? `translate3d(0, ${dragY}px, 0)` : undefined,
          transition: dragY > 0 ? 'none' : 'transform 200ms cubic-bezier(0.22, 1, 0.36, 1)',
        }}
        className={`w-full ${maxWidthClass} rounded-t-3xl md:rounded-2xl bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant p-4 sm:p-5 pb-[calc(1rem+env(safe-area-inset-bottom,0px))] max-h-[92dvh] overflow-y-auto shadow-2xl bh-bottom-sheet md:bh-dialog-pop`}
      >
        <div className="md:hidden bh-sheet-handle" aria-hidden="true" />
        {children}
      </div>
    </div>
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
 * Gentle pointer-tracked 3D glass tilt + Cursor Spotlight perimeter coordinates for desktop bento cards.
 */
export function useCardGlassTilt(disabled = false) {
  const onPointerMove = (e: React.PointerEvent<HTMLElement>) => {
    if (disabled || e.pointerType !== 'mouse' || !isFullMotionActive()) return;
    const el = e.currentTarget;
    const rect = el.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const relX = e.clientX - rect.left;
    const relY = e.clientY - rect.top;
    const px = relX / rect.width;
    const py = relY / rect.height;
    const rx = (0.5 - py) * 2.6;
    const ry = (px - 0.5) * 2.6;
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
 * Tactile click-to-copy pill that morphs cleanly into an emerald confirmation check badge.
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
    <button
      type="button"
      onClick={handleCopy}
      title={copied ? 'کپی شد' : `${label}: ${value}`}
      aria-label={copied ? 'کپی شد' : `${label}: ${value}`}
      className={`inline-flex items-center gap-1 rounded-lg border transition-all duration-200 cursor-pointer active:scale-95 ${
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
      <Icon
        name={copied ? 'check' : 'content_copy'}
        className={`w-3 h-3 shrink-0 transition-transform duration-200 ${
          copied ? 'scale-110 text-emerald-600 dark:text-emerald-300' : 'opacity-75'
        }`}
        aria-hidden="true"
      />
      {copied && <span className="text-[10px] font-bold">کپی شد</span>}
    </button>
  );
};
