import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { motion } from 'motion/react';
import { Icon } from './Icon';
import { BH_SPRING, BH_TRANSITION_FAST, useMotionAllowed } from './MotionPrimitives';

export interface ContextMenuItem {
  id: string;
  label: string;
  icon: string;
  tone?: 'default' | 'primary' | 'success' | 'danger';
  onClick: () => void;
}

interface ContextMenuPortalProps {
  x: number;
  y: number;
  title?: string;
  items: ContextMenuItem[];
  onClose: () => void;
}

export const ContextMenuPortal: React.FC<ContextMenuPortalProps> = ({
  x,
  y,
  title,
  items,
  onClose,
}) => {
  const allowed = useMotionAllowed();
  const menuRef = useRef<HTMLDivElement>(null);
  const [coords, setCoords] = useState<{ left: number; top: number; origin: string }>({
    left: x,
    top: y,
    origin: 'top center',
  });

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    const onScroll = () => onClose();
    window.addEventListener('keydown', onKey);
    window.addEventListener('scroll', onScroll, true);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('scroll', onScroll, true);
    };
  }, [onClose]);

  useLayoutEffect(() => {
    const vv = window.visualViewport;
    const vw = vv ? vv.width : window.innerWidth;
    const vh = vv ? vv.height : window.innerHeight;
    const ox = vv ? vv.offsetLeft : 0;
    const oy = vv ? vv.offsetTop : 0;
    const el = menuRef.current;
    const menuW = el?.offsetWidth || 220;
    const menuH = el?.offsetHeight || Math.min(340, items.length * 40 + (title ? 40 : 16));
    const margin = 8;
    const flipX = x + menuW > ox + vw - margin;
    const flipY = y + menuH > oy + vh - margin;
    const rawLeft = flipX ? x - menuW : x;
    const rawTop = flipY ? y - menuH : y;
    const left = Math.min(Math.max(ox + margin, rawLeft), Math.max(ox + margin, ox + vw - menuW - margin));
    const top = Math.min(Math.max(oy + margin, rawTop), Math.max(oy + margin, oy + vh - menuH - margin));
    setCoords({
      left: Math.round(left),
      top: Math.round(top),
      origin: `${flipY ? 'bottom' : 'top'} ${flipX ? 'right' : 'left'}`,
    });
  }, [x, y, items.length, title]);

  const node = (
    <div
      style={{ zIndex: 'var(--bh-z-context-menu, 1250)' }}
      className="no-print fixed inset-0 z-[1250]"
      onClick={onClose}
      onContextMenu={(e) => {
        e.preventDefault();
        onClose();
      }}
    >
      <motion.div
        ref={menuRef}
        role="menu"
        onClick={(e) => e.stopPropagation()}
        initial={allowed ? { opacity: 0, scale: 0.93, y: -4 } : false}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={allowed ? BH_SPRING : { duration: 0 }}
        className="fixed w-[224px] max-w-[calc(100vw-16px)] max-h-[calc(100dvh-16px)] overflow-y-auto rounded-2xl border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest/96 dark:bg-dark-surface-container/96 backdrop-blur-md shadow-2xl p-1.5 flex flex-col gap-0.5 text-[12px]"
        style={{ left: coords.left, top: coords.top, transformOrigin: coords.origin }}
      >
        {title && (
          <div className="px-2.5 py-1.5 text-[11px] font-bold text-light-on-surface-variant dark:text-dark-on-surface-variant border-b border-light-outline-variant/60 dark:border-dark-outline-variant/60 truncate">
            {title}
          </div>
        )}
        {items.map((item) => (
          <motion.button
            key={item.id}
            role="menuitem"
            type="button"
            whileHover={allowed ? { x: -2 } : undefined}
            whileTap={allowed ? { scale: 0.97 } : undefined}
            transition={BH_TRANSITION_FAST}
            onClick={() => {
              item.onClick();
              onClose();
            }}
            className={`w-full text-right px-2.5 py-2 rounded-xl flex items-center gap-2 font-medium cursor-pointer transition-colors ${
              item.tone === 'danger'
                ? 'text-rose-600 dark:text-rose-400 hover:bg-rose-500/12'
                : item.tone === 'success'
                ? 'text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/12'
                : item.tone === 'primary'
                ? 'text-light-primary dark:text-dark-primary hover:bg-light-primary/10'
                : 'text-light-on-surface dark:text-dark-on-surface hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container-low'
            }`}
          >
            <Icon name={item.icon} className="w-[16px] h-[16px] shrink-0" aria-hidden="true" />
            <span className="truncate">{item.label}</span>
          </motion.button>
        ))}
      </motion.div>
    </div>
  );

  return typeof document !== 'undefined' ? createPortal(node, document.body) : node;
};
