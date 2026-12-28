import React, { useEffect, useRef, useState } from 'react';
import { Icon } from './Icon';
import { triggerHaptic } from './MotionPrimitives';

const EDGE_ZONE_PX = 34;
const SWIPE_TRIGGER_PX = 76;
const SHEET_PULL_TRIGGER_PX = 82;

function isInsideExcludedScroller(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  if (
    target.closest(
      'input, textarea, select, [contenteditable="true"], input[type="range"], .recharts-wrapper'
    )
  ) {
    return true;
  }
  const scroller = target.closest('.overflow-x-auto, .bh-keep-x-scroll');
  if (scroller && scroller.scrollWidth > scroller.clientWidth + 4) {
    return true;
  }
  return false;
}

function dismissTopmostDialog(): boolean {
  const dialogs = Array.from(document.querySelectorAll<HTMLElement>('[role="dialog"]')).filter(
    (el) => el.offsetParent !== null || getComputedStyle(el).position === 'fixed'
  );
  if (dialogs.length === 0) return false;

  const esc = new KeyboardEvent('keydown', {
    key: 'Escape',
    code: 'Escape',
    bubbles: true,
    cancelable: true,
  });
  window.dispatchEvent(esc);
  document.dispatchEvent(esc);

  // Fallback: if a dialog ignores Escape, click its close button if present
  window.setTimeout(() => {
    const remaining = Array.from(document.querySelectorAll<HTMLElement>('[role="dialog"]')).filter(
      (el) => el.offsetParent !== null || getComputedStyle(el).position === 'fixed'
    );
    if (remaining.length >= dialogs.length) {
      const top = remaining[remaining.length - 1];
      const closeBtn = top?.querySelector<HTMLButtonElement>('button[aria-label*="بستن"]');
      closeBtn?.click();
    }
  }, 45);

  return true;
}

export const MobileSwipeBackGesture: React.FC = () => {
  const [indicator, setIndicator] = useState<{
    side: 'left' | 'right';
    progress: number;
    y: number;
  } | null>(null);

  const gestureRef = useRef<{
    mode: 'edge' | 'sheet';
    side: 'left' | 'right';
    startX: number;
    startY: number;
    active: boolean;
  } | null>(null);

  useEffect(() => {
    if (typeof window === 'undefined') return;

    const onTouchStart = (e: TouchEvent) => {
      if (e.touches.length !== 1) return;
      if (window.innerWidth >= 1024) return;
      const openDialogs = document.querySelectorAll('[role="dialog"]').length;
      if (openDialogs === 0) return;

      const touch = e.touches[0];
      const target = e.target as HTMLElement | null;

      // Mode 1: pulling down from bottom sheet handle bar
      if (target?.closest('.bh-sheet-handle')) {
        gestureRef.current = {
          mode: 'sheet',
          side: 'right',
          startX: touch.clientX,
          startY: touch.clientY,
          active: true,
        };
        return;
      }

      if (isInsideExcludedScroller(target)) return;

      // Mode 2: horizontal edge-swipe inward from either left or right bezel
      const fromLeftEdge = touch.clientX <= EDGE_ZONE_PX;
      const fromRightEdge = touch.clientX >= window.innerWidth - EDGE_ZONE_PX;
      if (!fromLeftEdge && !fromRightEdge) return;

      gestureRef.current = {
        mode: 'edge',
        side: fromRightEdge ? 'right' : 'left',
        startX: touch.clientX,
        startY: touch.clientY,
        active: true,
      };
    };

    const onTouchMove = (e: TouchEvent) => {
      const g = gestureRef.current;
      if (!g || !g.active || e.touches.length !== 1) return;
      const touch = e.touches[0];

      if (g.mode === 'sheet') {
        const dy = touch.clientY - g.startY;
        if (dy > 16) {
          setIndicator({
            side: 'right',
            progress: Math.min(1, dy / SHEET_PULL_TRIGGER_PX),
            y: Math.min(window.innerHeight - 80, Math.max(80, touch.clientY)),
          });
        }
        return;
      }

      const dx = g.side === 'right' ? g.startX - touch.clientX : touch.clientX - g.startX;
      const dy = Math.abs(touch.clientY - g.startY);
      if (dy > 48 && dy > dx) {
        gestureRef.current = null;
        setIndicator(null);
        return;
      }
      if (dx > 12) {
        setIndicator({
          side: g.side,
          progress: Math.min(1, dx / SWIPE_TRIGGER_PX),
          y: Math.min(window.innerHeight - 96, Math.max(96, touch.clientY)),
        });
      }
    };

    const onTouchEnd = (e: TouchEvent) => {
      const g = gestureRef.current;
      gestureRef.current = null;
      if (!g || !g.active) {
        setIndicator(null);
        return;
      }

      const touch = e.changedTouches[0];
      if (!touch) {
        setIndicator(null);
        return;
      }

      let shouldDismiss = false;
      if (g.mode === 'sheet') {
        shouldDismiss = touch.clientY - g.startY >= SHEET_PULL_TRIGGER_PX;
      } else {
        const dx = g.side === 'right' ? g.startX - touch.clientX : touch.clientX - g.startX;
        const dy = Math.abs(touch.clientY - g.startY);
        shouldDismiss = dx >= SWIPE_TRIGGER_PX && dy < 90;
      }

      setIndicator(null);
      if (shouldDismiss) {
        triggerHaptic('light');
        dismissTopmostDialog();
      }
    };

    const onTouchCancel = () => {
      gestureRef.current = null;
      setIndicator(null);
    };

    window.addEventListener('touchstart', onTouchStart, { passive: true });
    window.addEventListener('touchmove', onTouchMove, { passive: true });
    window.addEventListener('touchend', onTouchEnd, { passive: true });
    window.addEventListener('touchcancel', onTouchCancel, { passive: true });
    return () => {
      window.removeEventListener('touchstart', onTouchStart);
      window.removeEventListener('touchmove', onTouchMove);
      window.removeEventListener('touchend', onTouchEnd);
      window.removeEventListener('touchcancel', onTouchCancel);
    };
  }, []);

  if (!indicator) return null;

  const ready = indicator.progress >= 1;
  const offsetPx = Math.round(indicator.progress * 38);

  return (
    <div
      aria-hidden="true"
      className="no-print lg:hidden fixed z-[160] pointer-events-none transition-transform duration-75"
      style={{
        top: indicator.y - 22,
        ...(indicator.side === 'right'
          ? { right: -14, transform: `translate3d(-${offsetPx}px, 0, 0) scale(${0.8 + indicator.progress * 0.25})` }
          : { left: -14, transform: `translate3d(${offsetPx}px, 0, 0) scale(${0.8 + indicator.progress * 0.25})` }),
      }}
    >
      <div
        className={`w-11 h-11 rounded-full flex items-center justify-center border shadow-xl backdrop-blur-md transition-colors ${
          ready
            ? 'bg-light-primary border-light-primary text-white'
            : 'bg-light-surface-container-lowest/92 dark:bg-dark-surface-container/92 border-light-outline-variant dark:border-dark-outline-variant text-light-on-surface dark:text-dark-on-surface'
        }`}
      >
        <Icon
          name="chevron_left"
          className={`w-5 h-5 ${indicator.side === 'left' ? 'rotate-180' : ''}`}
        />
      </div>
    </div>
  );
};
