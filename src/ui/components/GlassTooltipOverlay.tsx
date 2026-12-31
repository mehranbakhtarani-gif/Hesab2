import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'motion/react';
import { useMotionAllowed } from './MotionPrimitives';

interface ActiveTooltip {
  text: string;
  target: HTMLElement;
}

const SUPPRESSED_ATTR = 'data-bh-suppressed-title';
const WARM_WINDOW_MS = 450;

function restoreTitle(el: Element | null) {
  if (!el) return;
  const saved = el.getAttribute(SUPPRESSED_ATTR);
  if (saved !== null) {
    el.setAttribute('title', saved);
    el.removeAttribute(SUPPRESSED_ATTR);
  }
}

function findTitleHost(node: EventTarget | null): HTMLElement | null {
  let cur: Element | null = node instanceof Element ? node : null;
  while (cur && cur !== document.body && cur !== document.documentElement) {
    const saved = cur.getAttribute(SUPPRESSED_ATTR);
    if (saved && saved.trim()) return cur as HTMLElement;
    const raw = cur.getAttribute('title');
    if (raw && raw.trim()) return cur as HTMLElement;
    cur = cur.parentElement;
  }
  return null;
}

/**
 * Global app-themed frosted-glass tooltip engine that replaces ugly native
 * browser (Windows-98 style) `title` popups across the entire application.
 */
export const GlassTooltipOverlay: React.FC = () => {
  const [active, setActive] = useState<ActiveTooltip | null>(null);
  const [pos, setPos] = useState<{
    left: number;
    top: number;
    caretLeft: number;
    above: boolean;
    ready: boolean;
  }>({ left: 0, top: 0, caretLeft: 16, above: true, ready: false });

  const tipRef = useRef<HTMLDivElement>(null);
  const showTimerRef = useRef<number | null>(null);
  const currentHostRef = useRef<HTMLElement | null>(null);
  const lastClosedAtRef = useRef<number>(0);
  const motionAllowed = useMotionAllowed();

  useEffect(() => {
    const isFinePointer = () =>
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(hover: hover) and (pointer: fine)').matches;

    const clearTimer = () => {
      if (showTimerRef.current !== null) {
        window.clearTimeout(showTimerRef.current);
        showTimerRef.current = null;
      }
    };

    const hide = (restore = true) => {
      clearTimer();
      const prev = currentHostRef.current;
      if (prev) {
        if (restore) restoreTitle(prev);
        currentHostRef.current = null;
        lastClosedAtRef.current = Date.now();
      }
      setActive((cur) => (cur ? null : cur));
    };

    const showFor = (host: HTMLElement, instant = false) => {
      const text = (host.getAttribute(SUPPRESSED_ATTR) ?? host.getAttribute('title') ?? '').trim();
      if (!text) return;

      // Suppress native browser title popup immediately
      if (host.hasAttribute('title')) {
        host.setAttribute(SUPPRESSED_ATTR, text);
        host.removeAttribute('title');
      }

      if (currentHostRef.current && currentHostRef.current !== host) {
        restoreTitle(currentHostRef.current);
      }
      currentHostRef.current = host;
      clearTimer();

      const isWarm = Date.now() - lastClosedAtRef.current < WARM_WINDOW_MS;
      const delay = instant || isWarm ? 60 : 280;

      showTimerRef.current = window.setTimeout(() => {
        showTimerRef.current = null;
        if (!host.isConnected) {
          hide(false);
          return;
        }
        const liveText = (host.getAttribute(SUPPRESSED_ATTR) ?? host.getAttribute('title') ?? text).trim();
        if (!liveText) {
          hide();
          return;
        }
        setPos((p) => ({ ...p, ready: false }));
        setActive({ text: liveText, target: host });
      }, delay);
    };

    const onPointerOver = (e: PointerEvent) => {
      if (e.pointerType === 'touch' || !isFinePointer()) return;
      const host = findTitleHost(e.target);
      if (!host) {
        if (currentHostRef.current) hide();
        return;
      }
      if (host === currentHostRef.current) return;
      showFor(host);
    };

    const onPointerOut = (e: PointerEvent) => {
      const cur = currentHostRef.current;
      if (!cur) return;
      const related = e.relatedTarget as Node | null;
      if (related && cur.contains(related)) return;
      hide();
    };

    const onFocusIn = (e: FocusEvent) => {
      const target = e.target;
      if (!(target instanceof HTMLElement)) return;
      try {
        if (!target.matches(':focus-visible')) return;
      } catch {
        // ignore unsupported selector
      }
      const host = findTitleHost(target);
      if (host) showFor(host, true);
    };

    const onFocusOut = () => hide();
    const onPointerDown = () => hide();
    const onScroll = () => hide();
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') hide();
    };

    document.addEventListener('pointerover', onPointerOver, { passive: true, capture: true });
    document.addEventListener('pointerout', onPointerOut, { passive: true, capture: true });
    document.addEventListener('pointerdown', onPointerDown, { passive: true, capture: true });
    document.addEventListener('focusin', onFocusIn, { passive: true, capture: true });
    document.addEventListener('focusout', onFocusOut, { passive: true, capture: true });
    document.addEventListener('keydown', onKeyDown, { passive: true });
    window.addEventListener('scroll', onScroll, { passive: true, capture: true });
    window.addEventListener('blur', onFocusOut, { passive: true });

    return () => {
      clearTimer();
      restoreTitle(currentHostRef.current);
      currentHostRef.current = null;
      document.removeEventListener('pointerover', onPointerOver, { capture: true });
      document.removeEventListener('pointerout', onPointerOut, { capture: true });
      document.removeEventListener('pointerdown', onPointerDown, { capture: true });
      document.removeEventListener('focusin', onFocusIn, { capture: true });
      document.removeEventListener('focusout', onFocusOut, { capture: true });
      document.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('scroll', onScroll, { capture: true });
      window.removeEventListener('blur', onFocusOut);
    };
  }, []);

  useLayoutEffect(() => {
    if (!active || !tipRef.current || !active.target.isConnected) return;
    const tip = tipRef.current;
    const rect = active.target.getBoundingClientRect();
    if (rect.width === 0 && rect.height === 0) return;

    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const margin = 10;
    const gap = 9;
    const tipW = tip.offsetWidth;
    const tipH = tip.offsetHeight;

    const targetCenterX = rect.left + rect.width / 2;
    const rawLeft = targetCenterX - tipW / 2;
    const left = Math.max(margin, Math.min(rawLeft, Math.max(margin, vw - tipW - margin)));

    const spaceAbove = rect.top - margin;
    const spaceBelow = vh - rect.bottom - margin;
    const above = spaceAbove >= tipH + gap || spaceAbove >= spaceBelow;
    const rawTop = above ? rect.top - tipH - gap : rect.bottom + gap;
    const top = Math.max(margin, Math.min(rawTop, Math.max(margin, vh - tipH - margin)));

    const caretLeft = Math.max(12, Math.min(tipW - 12, targetCenterX - left));

    setPos({
      left: Math.round(left),
      top: Math.round(top),
      caretLeft: Math.round(caretLeft),
      above,
      ready: true,
    });
  }, [active]);

  if (typeof document === 'undefined') return null;

  return createPortal(
    <AnimatePresence>
      {active && (
        <motion.div
          key={`${active.text}-${active.target.tagName}`}
          ref={tipRef}
          role="tooltip"
          dir="rtl"
          initial={
            motionAllowed
              ? { opacity: 0, scale: 0.92, y: pos.above ? 4 : -4 }
              : false
          }
          animate={{ opacity: pos.ready ? 1 : 0, scale: 1, y: 0 }}
          exit={motionAllowed ? { opacity: 0, scale: 0.94, y: pos.above ? 3 : -3 } : undefined}
          transition={{ duration: 0.14, ease: [0.22, 1, 0.36, 1] }}
          style={{
            position: 'fixed',
            left: `${pos.left}px`,
            top: `${pos.top}px`,
            zIndex: 'var(--bh-z-tooltip, 1500)',
            visibility: pos.ready ? 'visible' : 'hidden',
            transformOrigin: `${pos.caretLeft}px ${pos.above ? 'bottom' : 'top'}`,
          }}
          className="bh-glass-tooltip z-[1500] pointer-events-none no-print max-w-[min(280px,calc(100vw-20px))] px-3 py-1.5 rounded-xl text-[11.5px] font-semibold leading-snug text-center"
        >
          <span className="relative z-10 block">{active.text}</span>
          <span
            aria-hidden="true"
            style={{ left: `${pos.caretLeft}px` }}
            className={`bh-glass-tooltip-caret ${pos.above ? 'is-bottom' : 'is-top'}`}
          />
        </motion.div>
      )}
    </AnimatePresence>,
    document.body
  );
};
