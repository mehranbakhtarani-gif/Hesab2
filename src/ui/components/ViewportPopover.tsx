import React, { useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { motion } from 'motion/react';
import { BH_TRANSITION_FAST, useMotionAllowed } from './MotionPrimitives';

interface ViewportPopoverProps {
  children: React.ReactNode;
  className?: string;
  preferredAlign?: 'start' | 'end' | 'center';
  placement?: 'bottom' | 'top';
  gap?: number;
  margin?: number;
  role?: React.AriaRole;
  ariaLabel?: string;
  onClose?: () => void;
  closeOutsideRef?: React.RefObject<HTMLElement | null>;
}

interface PopoverGeometry {
  left: number;
  top: number;
  maxWidth: number;
  maxHeight: number;
  originX: number;
  useTop: boolean;
  needsScroll: boolean;
  ready: boolean;
}

/**
 * Resolves the tightest visible trigger button inside an anchor wrapper so
 * popovers always hug the exact button the user clicked.
 */
function resolveTightTrigger(anchor: HTMLElement): HTMLElement {
  const expanded = anchor.querySelector<HTMLElement>('[aria-expanded="true"]');
  if (expanded) {
    const er = expanded.getBoundingClientRect();
    if (er.width > 0 && er.height > 0) return expanded;
  }
  const directBtn = anchor.querySelector<HTMLElement>(':scope > button, :scope > span > button');
  if (directBtn) {
    const br = directBtn.getBoundingClientRect();
    const ar = anchor.getBoundingClientRect();
    if (br.width > 0 && br.height > 0 && br.width <= ar.width + 2) return directBtn;
  }
  return anchor;
}

/**
 * Renders a viewport-clamped popover via a body portal using `position: fixed`
 * with React-managed geometry so popovers ALWAYS anchor accurately next to
 * their exact trigger button and can never jump or get clipped.
 */
export const ViewportPopover: React.FC<ViewportPopoverProps> = ({
  children,
  className = '',
  preferredAlign = 'end',
  placement = 'bottom',
  gap = 8,
  margin = 12,
  role,
  ariaLabel,
  onClose,
  closeOutsideRef,
}) => {
  const anchorRef = useRef<HTMLSpanElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);
  const [geom, setGeom] = useState<PopoverGeometry>({
    left: 0,
    top: 0,
    maxWidth: 420,
    maxHeight: 520,
    originX: 24,
    useTop: placement === 'top',
    needsScroll: false,
    ready: false,
  });
  const motionAllowed = useMotionAllowed();

  useLayoutEffect(() => {
    const anchorEl = anchorRef.current;
    const el = popoverRef.current;
    if (!anchorEl || !el) return;

    const getAnchorElement = (): HTMLElement | null => {
      if (closeOutsideRef?.current && closeOutsideRef.current.isConnected) {
        const rect = closeOutsideRef.current.getBoundingClientRect();
        if (rect.width > 0 || rect.height > 0) {
          return resolveTightTrigger(closeOutsideRef.current);
        }
      }
      const parent = anchorEl.parentElement;
      return parent ? resolveTightTrigger(parent) : null;
    };

    const updatePosition = () => {
      const parent = getAnchorElement();
      if (!parent) {
        setGeom((g) => (g.ready ? { ...g, ready: false } : g));
        return;
      }

      const parentRect = parent.getBoundingClientRect();
      const isAnchorHidden =
        parent.getClientRects().length === 0 || (parentRect.width === 0 && parentRect.height === 0);
      if (isAnchorHidden) {
        setGeom((g) => (g.ready ? { ...g, ready: false } : g));
        return;
      }

      const vv = window.visualViewport;
      const useVv = vv && Math.abs((vv.scale ?? 1) - 1) > 0.01;
      const vw = useVv ? vv.width : window.innerWidth;
      const vh = useVv ? vv.height : window.innerHeight;
      const vvOffsetX = useVv ? vv.offsetLeft : 0;
      const vvOffsetY = useVv ? vv.offsetTop : 0;
      const isRtl =
        getComputedStyle(parent).direction === 'rtl' ||
        getComputedStyle(document.documentElement).direction === 'rtl';
      const effectiveMargin = vw < 420 ? Math.min(margin, 8) : margin;
      const safeMaxW = Math.floor(Math.max(180, vw - effectiveMargin * 2));

      // Temporarily ensure width constraint during measurement
      const prevMaxW = el.style.maxWidth;
      el.style.maxWidth = `${safeMaxW}px`;
      const width = Math.min(el.offsetWidth || el.scrollWidth || 0, safeMaxW);
      const rawHeight = el.scrollHeight || el.offsetHeight || 0;
      if (prevMaxW !== `${safeMaxW}px`) {
        el.style.maxWidth = `${safeMaxW}px`;
      }

      // Horizontal alignment candidates in viewport coordinates
      const startLeft = isRtl ? parentRect.right - width : parentRect.left;
      const endLeft = isRtl ? parentRect.left : parentRect.right - width;
      const centerLeft = parentRect.left + parentRect.width / 2 - width / 2;

      const minLeft = vvOffsetX + effectiveMargin;
      const maxLeft = Math.max(minLeft, vvOffsetX + vw - width - effectiveMargin);
      const overflowAmount = (left: number) =>
        Math.max(0, minLeft - left) + Math.max(0, left + width - (vvOffsetX + vw - effectiveMargin));

      let chosenLeft: number;
      if (preferredAlign === 'center') {
        chosenLeft = centerLeft;
      } else {
        const preferredLeft = preferredAlign === 'start' ? startLeft : endLeft;
        const alternateLeft = preferredAlign === 'start' ? endLeft : startLeft;
        chosenLeft =
          overflowAmount(preferredLeft) <= overflowAmount(alternateLeft)
            ? preferredLeft
            : alternateLeft;
      }

      chosenLeft = Math.round(Math.max(minLeft, Math.min(chosenLeft, maxLeft)));

      // Vertical placement respecting floating header & mobile bottom dock
      const rootStyles = getComputedStyle(document.documentElement);
      const parseCssPx = (prop: string, fb: number) => {
        const val = parseFloat(rootStyles.getPropertyValue(prop));
        return Number.isFinite(val) ? val : fb;
      };
      const dockReserve =
        vw < 1024
          ? parseCssPx('--bh-dock-height', 54) + parseCssPx('--bh-dock-bottom-gap', 10) + 14
          : effectiveMargin;
      const headerReserve =
        placement === 'top' || vw >= 1024
          ? Math.max(
              effectiveMargin,
              parseCssPx('--bh-header-height', 56) + parseCssPx('--bh-header-top-gap', 0) + 8
            )
          : effectiveMargin;

      const bottomSafeReserve =
        vw < 1024 && placement === 'bottom' && parentRect.top > vh * 0.55 ? dockReserve : effectiveMargin;
      const spaceBelow = Math.max(0, vvOffsetY + vh - parentRect.bottom - bottomSafeReserve - gap);
      const spaceAbove = Math.max(0, parentRect.top - (vvOffsetY + headerReserve) - gap);

      const useTop =
        placement === 'top'
          ? !(rawHeight > spaceAbove && spaceBelow > spaceAbove)
          : rawHeight > spaceBelow && spaceAbove > spaceBelow;

      const rawAvailableH = useTop ? spaceAbove : spaceBelow;
      const availableH = Math.floor(Math.max(120, Math.min(vh - effectiveMargin * 2, rawAvailableH)));

      const renderedH = Math.min(rawHeight, availableH);
      let topPx = useTop ? parentRect.top - gap - renderedH : parentRect.bottom + gap;
      const minTop = vvOffsetY + effectiveMargin;
      const maxTop = Math.max(minTop, vvOffsetY + vh - effectiveMargin - renderedH);
      topPx = Math.round(Math.max(minTop, Math.min(topPx, maxTop)));

      const originX = Math.round(
        Math.max(12, Math.min(Math.max(24, width - 12), parentRect.left + parentRect.width / 2 - chosenLeft))
      );
      const needsScroll = rawHeight > availableH + 1;

      setGeom((prev) =>
        prev.ready &&
        prev.left === chosenLeft &&
        prev.top === topPx &&
        prev.maxWidth === safeMaxW &&
        prev.maxHeight === availableH &&
        prev.originX === originX &&
        prev.useTop === useTop &&
        prev.needsScroll === needsScroll
          ? prev
          : {
              left: chosenLeft,
              top: topPx,
              maxWidth: safeMaxW,
              maxHeight: availableH,
              originX,
              useTop,
              needsScroll,
              ready: true,
            }
      );
    };

    let scheduledRaf = 0;
    const scheduleUpdate = () => {
      if (scheduledRaf) return;
      scheduledRaf = window.requestAnimationFrame(() => {
        scheduledRaf = 0;
        updatePosition();
      });
    };

    updatePosition();
    scheduleUpdate();

    const onScroll = (e: Event) => {
      if (e.target instanceof Node && el.contains(e.target)) return;
      scheduleUpdate();
    };
    const ro =
      typeof ResizeObserver !== 'undefined'
        ? new ResizeObserver(() => scheduleUpdate())
        : null;
    if (ro) {
      ro.observe(el);
      const anchorTarget = getAnchorElement();
      if (anchorTarget) ro.observe(anchorTarget);
    }
    const mo =
      typeof MutationObserver !== 'undefined'
        ? new MutationObserver(() => scheduleUpdate())
        : null;
    mo?.observe(el, { childList: true, subtree: true, characterData: true });
    let disposed = false;
    if (typeof document !== 'undefined' && document.fonts?.ready) {
      void document.fonts.ready.then(() => {
        if (!disposed) scheduleUpdate();
      });
    }
    window.addEventListener('resize', scheduleUpdate, { passive: true });
    window.addEventListener('scroll', onScroll, { passive: true, capture: true });
    window.visualViewport?.addEventListener('resize', scheduleUpdate, { passive: true });
    window.visualViewport?.addEventListener('scroll', scheduleUpdate, { passive: true });

    return () => {
      disposed = true;
      if (scheduledRaf) window.cancelAnimationFrame(scheduledRaf);
      ro?.disconnect();
      mo?.disconnect();
      window.removeEventListener('resize', scheduleUpdate);
      window.removeEventListener('scroll', onScroll, { capture: true });
      window.visualViewport?.removeEventListener('resize', scheduleUpdate);
      window.visualViewport?.removeEventListener('scroll', scheduleUpdate);
    };
  }, [preferredAlign, placement, gap, margin, closeOutsideRef]);

  useLayoutEffect(() => {
    if (!onClose) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    const onPointerDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (popoverRef.current?.contains(target)) return;
      if (
        closeOutsideRef?.current &&
        closeOutsideRef.current.getClientRects().length > 0 &&
        closeOutsideRef.current.contains(target)
      ) {
        return;
      }
      onClose();
    };
    document.addEventListener('keydown', onKeyDown);
    if (closeOutsideRef) {
      document.addEventListener('mousedown', onPointerDown);
    }
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      if (closeOutsideRef) {
        document.removeEventListener('mousedown', onPointerDown);
      }
    };
  }, [onClose, closeOutsideRef]);

  const popoverNode = (
    <motion.div
      ref={popoverRef}
      data-bh-popover="true"
      dir="rtl"
      role={role}
      aria-label={ariaLabel}
      initial={
        motionAllowed
          ? { opacity: 0, scale: 0.96, y: geom.useTop ? 6 : -6 }
          : false
      }
      animate={{ opacity: geom.ready ? 1 : 0, scale: 1, y: 0 }}
      transition={motionAllowed ? BH_TRANSITION_FAST : { duration: 0 }}
      style={{
        left: `${geom.left}px`,
        top: `${geom.top}px`,
        right: 'auto',
        bottom: 'auto',
        maxWidth: `${geom.maxWidth}px`,
        maxHeight: `${geom.maxHeight}px`,
        overflowX: 'hidden',
        overflowY: geom.needsScroll ? 'auto' : undefined,
        transformOrigin: `${geom.originX}px ${geom.useTop ? 'bottom' : 'top'}`,
        visibility: geom.ready ? 'visible' : 'hidden',
        pointerEvents: geom.ready ? 'auto' : 'none',
        zIndex: 'var(--bh-z-popover, 1200)',
      }}
      className={`bh-viewport-popover fixed z-[1200] ${className}`}
    >
      {children}
    </motion.div>
  );

  return (
    <>
      <span
        ref={anchorRef}
        aria-hidden="true"
        style={{
          position: 'absolute',
          width: 0,
          height: 0,
          overflow: 'hidden',
          pointerEvents: 'none',
        }}
      />
      {typeof document !== 'undefined' ? createPortal(popoverNode, document.body) : popoverNode}
    </>
  );
};
