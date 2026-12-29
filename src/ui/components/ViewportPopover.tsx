import React, { useLayoutEffect, useRef } from 'react';
import { motion } from 'motion/react';
import { BH_TRANSITION_FAST, useMotionAllowed } from './MotionPrimitives';

interface ViewportPopoverProps {
  children: React.ReactNode;
  className?: string;
  preferredAlign?: 'start' | 'end';
  placement?: 'bottom' | 'top';
  gap?: number;
  margin?: number;
  role?: React.AriaRole;
  ariaLabel?: string;
  onClose?: () => void;
  closeOutsideRef?: React.RefObject<HTMLElement | null>;
}

/**
 * Renders an absolutely positioned popover/dropdown that automatically flips
 * and clamps inside the visible viewport on every screen size (RTL & LTR)
 * using Motion transforms without disturbing layout measurement.
 */
export const ViewportPopover: React.FC<ViewportPopoverProps> = ({
  children,
  className = '',
  preferredAlign = 'end',
  placement = 'bottom',
  gap = 6,
  margin = 12,
  role,
  ariaLabel,
  onClose,
  closeOutsideRef,
}) => {
  const ref = useRef<HTMLDivElement>(null);
  const [resolvedTop, setResolvedTop] = React.useState(placement === 'top');
  const motionAllowed = useMotionAllowed();

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;

    const updatePosition = () => {
      const parent = el.offsetParent as HTMLElement | null;
      if (!parent) return;

      const vw = document.documentElement.clientWidth || window.innerWidth;
      const vh = document.documentElement.clientHeight || window.innerHeight;
      const parentRect = parent.getBoundingClientRect();
      const isRtl = getComputedStyle(el).direction === 'rtl';
      const effectiveMargin = vw < 420 ? Math.min(margin, 8) : margin;

      // Clear any conflicting Tailwind inset/top/bottom utilities before measuring
      el.style.right = 'auto';
      el.style.insetInlineStart = 'auto';
      el.style.insetInlineEnd = 'auto';

      // Cap width before measuring so narrow mobile screens wrap properly
      const safeMaxW = Math.max(200, vw - effectiveMargin * 2);
      el.style.maxWidth = `${safeMaxW}px`;

      // Measure unscaled layout size (ignores transform)
      const width = Math.min(el.offsetWidth || el.scrollWidth || 0, safeMaxW);
      const rawHeight = el.scrollHeight || el.offsetHeight || 0;

      // Compute horizontal position candidates in viewport coordinates
      const startLeft = isRtl ? parentRect.right - width : parentRect.left;
      const endLeft = isRtl ? parentRect.left : parentRect.right - width;

      const overflowAmount = (left: number) =>
        Math.max(0, effectiveMargin - left) + Math.max(0, left + width - (vw - effectiveMargin));

      const preferredLeft = preferredAlign === 'start' ? startLeft : endLeft;
      const alternateLeft = preferredAlign === 'start' ? endLeft : startLeft;

      let chosenLeft =
        overflowAmount(preferredLeft) <= overflowAmount(alternateLeft)
          ? preferredLeft
          : alternateLeft;

      // Strictly clamp inside [effectiveMargin, vw - width - effectiveMargin]
      const maxAllowedLeft = Math.max(effectiveMargin, vw - width - effectiveMargin);
      chosenLeft = Math.max(effectiveMargin, Math.min(chosenLeft, maxAllowedLeft));

      const parentClientLeft = parent.clientLeft || 0;
      el.style.left = `${chosenLeft - parentRect.left - parentClientLeft}px`;
      el.style.right = 'auto';

      // Compute vertical flip / max-height clamping dynamically using floating header & custom bottom dock vars
      const rootStyles = getComputedStyle(document.documentElement);
      const parseCssPx = (prop: string, fb: number) => {
        const val = parseFloat(rootStyles.getPropertyValue(prop));
        return Number.isFinite(val) ? val : fb;
      };
      const dockReserve =
        vw < 1024
          ? parseCssPx('--bh-dock-height', 54) + parseCssPx('--bh-dock-bottom-gap', 10) + 18
          : effectiveMargin;
      const headerReserve =
        placement === 'top' && vw < 1024
          ? Math.max(effectiveMargin, parseCssPx('--bh-header-height', 56) + parseCssPx('--bh-header-top-gap', 0) + 10)
          : effectiveMargin;

      const bottomSafeReserve =
        vw < 1024 && placement === 'bottom' && parentRect.top < 150 ? dockReserve : effectiveMargin;
      const spaceBelow = Math.max(0, vh - parentRect.bottom - bottomSafeReserve - gap);
      const spaceAbove = Math.max(0, parentRect.top - headerReserve - gap);

      const useTop =
        placement === 'top'
          ? !(rawHeight > spaceAbove && spaceBelow > spaceAbove)
          : rawHeight > spaceBelow && spaceAbove > spaceBelow;

      const rawAvailableH = useTop ? spaceAbove : spaceBelow;
      const availableH = Math.max(120, Math.min(vh - effectiveMargin * 2, rawAvailableH));

      if (useTop) {
        el.style.top = 'auto';
        el.style.bottom = '100%';
        el.style.marginTop = '0px';
        el.style.marginBottom = `${gap}px`;
      } else {
        el.style.top = '100%';
        el.style.bottom = 'auto';
        el.style.marginBottom = '0px';
        el.style.marginTop = `${gap}px`;
      }

      setResolvedTop((prev) => (prev === useTop ? prev : useTop));
      el.style.maxHeight = `${availableH}px`;
      el.style.overflowX = 'hidden';
      if (rawHeight > availableH) {
        el.style.overflowY = 'auto';
      }
    };

    updatePosition();

    const onScroll = (e: Event) => {
      if (e.target instanceof Node && el.contains(e.target)) return;
      updatePosition();
    };
    const rafId = window.requestAnimationFrame(updatePosition);
    const ro =
      typeof ResizeObserver !== 'undefined'
        ? new ResizeObserver(() => {
            updatePosition();
          })
        : null;
    if (ro) {
      ro.observe(el);
      if (el.offsetParent instanceof HTMLElement) {
        ro.observe(el.offsetParent);
      }
    }
    window.addEventListener('resize', updatePosition, { passive: true });
    window.addEventListener('scroll', onScroll, { passive: true, capture: true });

    return () => {
      window.cancelAnimationFrame(rafId);
      ro?.disconnect();
      window.removeEventListener('resize', updatePosition);
      window.removeEventListener('scroll', onScroll, { capture: true });
    };
  }, [preferredAlign, placement, gap, margin]);

  useLayoutEffect(() => {
    if (!onClose) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    const onPointerDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (ref.current?.contains(target)) return;
      if (closeOutsideRef?.current?.contains(target)) return;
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

  return (
    <motion.div
      ref={ref}
      role={role}
      aria-label={ariaLabel}
      initial={
        motionAllowed
          ? { opacity: 0, scale: 0.96, y: resolvedTop ? 6 : -6 }
          : false
      }
      animate={{ opacity: 1, scale: 1, y: 0 }}
      transition={motionAllowed ? BH_TRANSITION_FAST : { duration: 0 }}
      style={{ transformOrigin: resolvedTop ? 'bottom center' : 'top center' }}
      className={`bh-viewport-popover absolute z-[110] ${className}`}
    >
      {children}
    </motion.div>
  );
};
