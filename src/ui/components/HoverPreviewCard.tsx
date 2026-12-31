import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

interface HoverPreviewAnchorProps {
  children: React.ReactNode;
  content: React.ReactNode;
  className?: string;
  widthClass?: string;
  delayMs?: number;
}

function canUseFineHover(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
  return window.matchMedia('(hover: hover) and (pointer: fine)').matches;
}

export const HoverPreviewAnchor: React.FC<HoverPreviewAnchorProps> = ({
  children,
  content,
  className = '',
  widthClass = 'w-[272px]',
  delayMs = 240,
}) => {
  const triggerRef = useRef<HTMLDivElement>(null);
  const timerRef = useRef<number | null>(null);
  const [coords, setCoords] = useState<{ left: number; top: number; placement: 'below' | 'above' } | null>(null);

  const clearTimer = () => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  };

  const hide = () => {
    clearTimer();
    setCoords(null);
  };

  const show = () => {
    if (!canUseFineHover()) return;
    clearTimer();
    timerRef.current = window.setTimeout(() => {
      const el = triggerRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const estW = 280;
      const estH = 190;

      // In RTL tables, prefer aligning to the right edge of the anchor and clamp cleanly
      let left = rect.right - estW;
      if (left < 12) left = 12;
      if (left + estW > vw - 12) left = Math.max(12, vw - estW - 12);

      const spaceBelow = vh - rect.bottom;
      const placement: 'below' | 'above' = spaceBelow < estH + 16 && rect.top > estH + 16 ? 'above' : 'below';
      const top = placement === 'below' ? Math.min(rect.bottom + 8, vh - 12) : Math.max(12, rect.top - 8);

      setCoords({ left, top, placement });
    }, delayMs);
  };

  useEffect(() => {
    if (!coords) return;
    const dismiss = () => hide();
    window.addEventListener('scroll', dismiss, true);
    window.addEventListener('resize', dismiss);
    window.addEventListener('keydown', dismiss);
    return () => {
      window.removeEventListener('scroll', dismiss, true);
      window.removeEventListener('resize', dismiss);
      window.removeEventListener('keydown', dismiss);
    };
  }, [coords]);

  useEffect(() => {
    return () => clearTimer();
  }, []);

  return (
    <div
      ref={triggerRef}
      onMouseEnter={show}
      onMouseLeave={hide}
      onFocus={() => {}}
      onBlur={hide}
      className={className}
    >
      {children}
      {coords &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            role="tooltip"
            style={{
              left: coords.left,
              top: coords.top,
              zIndex: 'var(--bh-z-tooltip, 1500)',
              transform: coords.placement === 'above' ? 'translateY(-100%)' : undefined,
            }}
            className={`fixed z-[1500] pointer-events-none ${widthClass} rounded-2xl border border-light-outline-variant/90 dark:border-dark-outline-variant/90 bg-light-surface-container-lowest/96 dark:bg-dark-surface-container-low/96 backdrop-blur-md shadow-2xl p-3 text-right text-[11.5px] text-light-on-surface dark:text-dark-on-surface bh-view-enter`}
          >
            {content}
          </div>,
          document.body
        )}
    </div>
  );
};
