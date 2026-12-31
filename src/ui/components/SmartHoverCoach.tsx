import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Icon } from './Icon';
import {
  getBehaviorProfile,
  getContextualHoverHint,
  type HoverCoachHint,
  type HoverCoachHintId,
} from '../../core/services/aiBehaviorCoach';
import {
  loadUiLayoutPrefs,
  UI_LAYOUT_CHANGED_EVENT,
} from '../../core/storage/uiLayoutPrefs';

interface SmartHoverCoachProps {
  hintId: HoverCoachHintId;
  children: React.ReactNode;
  className?: string;
  dwellMs?: number;
}

function readHoverCoachEnabled(): boolean {
  return loadUiLayoutPrefs().hoverCoachEnabled !== false;
}

export const SmartHoverCoach: React.FC<SmartHoverCoachProps> = ({
  hintId,
  children,
  className = 'inline-flex',
  dwellMs = 460,
}) => {
  const triggerRef = useRef<HTMLSpanElement>(null);
  const cardRef = useRef<HTMLDivElement>(null);
  const timerRef = useRef<number | null>(null);

  const [enabled, setEnabled] = useState<boolean>(readHoverCoachEnabled);
  const [visible, setVisible] = useState(false);
  const [hint, setHint] = useState<HoverCoachHint | null>(null);
  const [pos, setPos] = useState<{ top: number; left: number }>({ top: 0, left: 0 });

  useEffect(() => {
    const sync = () => setEnabled(readHoverCoachEnabled());
    window.addEventListener(UI_LAYOUT_CHANGED_EVENT, sync);
    return () => window.removeEventListener(UI_LAYOUT_CHANGED_EVENT, sync);
  }, []);

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    };
  }, []);

  useLayoutEffect(() => {
    if (!visible || !triggerRef.current || !cardRef.current) return;
    const tr = triggerRef.current.getBoundingClientRect();
    const cr = cardRef.current.getBoundingClientRect();
    const pad = 10;
    const gap = 8;

    const spaceBelow = window.innerHeight - tr.bottom - pad;
    const top =
      spaceBelow >= cr.height + gap || tr.top < cr.height + pad
        ? Math.min(window.innerHeight - cr.height - pad, tr.bottom + gap)
        : Math.max(pad, tr.top - cr.height - gap);

    const idealLeft = tr.left + tr.width / 2 - cr.width / 2;
    const left = Math.min(
      Math.max(pad, idealLeft),
      Math.max(pad, window.innerWidth - cr.width - pad)
    );

    setPos({ top, left });
  }, [visible, hint]);

  const handleEnter = () => {
    if (!enabled) return;
    if (
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      !window.matchMedia('(hover: hover) and (pointer: fine)').matches
    ) {
      return;
    }
    if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    timerRef.current = window.setTimeout(() => {
      setHint(getContextualHoverHint(hintId, getBehaviorProfile()));
      setVisible(true);
    }, dwellMs);
  };

  const handleLeave = () => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    setVisible(false);
  };

  return (
    <span
      ref={triggerRef}
      onMouseEnter={handleEnter}
      onMouseLeave={handleLeave}
      onMouseDown={handleLeave}
      className={className}
    >
      {children}
      {visible &&
        hint &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            ref={cardRef}
            role="tooltip"
            style={{
              position: 'fixed',
              top: `${pos.top}px`,
              left: `${pos.left}px`,
              zIndex: 'var(--bh-z-tooltip, 1500)',
            }}
            className="z-[1500] pointer-events-none w-[240px] max-w-[calc(100vw-1.5rem)] rounded-2xl bg-light-surface-container-lowest/96 dark:bg-dark-surface-container-low/96 backdrop-blur-md border border-indigo-500/25 dark:border-indigo-400/25 shadow-xl px-3 py-2.5 text-start no-print animate-fade-in"
          >
            <div className="flex items-center justify-between gap-2 mb-1">
              <span className="inline-flex items-center gap-1.5 text-[11px] font-bold text-indigo-700 dark:text-indigo-300 truncate">
                <Icon name="tips_and_updates" className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span className="truncate">{hint.title}</span>
              </span>
              {hint.shortcut && (
                <kbd
                  dir="ltr"
                  className="px-1.5 py-0.5 rounded-md bg-light-surface-container dark:bg-dark-surface-container text-[9.5px] font-mono font-bold text-light-on-surface-variant dark:text-dark-on-surface-variant shrink-0"
                >
                  {hint.shortcut}
                </kbd>
              )}
            </div>
            <p className="text-[10.5px] leading-relaxed text-light-on-surface-variant dark:text-dark-on-surface-variant">
              {hint.tip}
            </p>
          </div>,
          document.body
        )}
    </span>
  );
};
