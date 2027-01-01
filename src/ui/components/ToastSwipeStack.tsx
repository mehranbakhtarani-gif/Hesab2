import React from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Icon } from './Icon';
import {
  BH_SPRING,
  BH_TRANSITION_FAST,
  UndoCountdownRing,
  useMotionAllowed,
} from './MotionPrimitives';
import type { ToastQueueItem, ToastTone, ToastUndoPayloadLike } from '../../core/services/uiFeedback';

interface ToastSwipeStackProps<TUndo extends ToastUndoPayloadLike> {
  toasts: ToastQueueItem<TUndo>[];
  onDismiss: (id?: string) => void;
  onUndo: (undo?: TUndo | null, toastId?: string) => void;
}

const TONE_META: Record<
  ToastTone,
  {
    icon: string;
    container: string;
    iconBg: string;
    ring: string;
  }
> = {
  success: {
    icon: 'check_circle',
    container:
      'bg-slate-900/95 dark:bg-slate-50/95 text-white dark:text-slate-900 border-emerald-400/45 dark:border-emerald-600/45',
    iconBg: 'bg-emerald-500/20 text-emerald-300 dark:bg-emerald-600/15 dark:text-emerald-700',
    ring: 'text-emerald-300 dark:text-emerald-600',
  },
  warning: {
    icon: 'warning',
    container:
      'bg-slate-900/95 dark:bg-slate-50/95 text-white dark:text-slate-900 border-amber-400/50 dark:border-amber-600/45',
    iconBg: 'bg-amber-500/22 text-amber-300 dark:bg-amber-600/15 dark:text-amber-700',
    ring: 'text-amber-300 dark:text-amber-600',
  },
  error: {
    icon: 'warning',
    container:
      'bg-rose-950/95 dark:bg-rose-50/95 text-rose-50 dark:text-rose-950 border-rose-400/55 dark:border-rose-500/45',
    iconBg: 'bg-rose-500/25 text-rose-200 dark:bg-rose-600/15 dark:text-rose-700',
    ring: 'text-rose-200 dark:text-rose-600',
  },
  info: {
    icon: 'schedule',
    container:
      'bg-slate-900/95 dark:bg-white/95 text-white dark:text-slate-900 border-sky-400/40 dark:border-sky-500/35',
    iconBg: 'bg-sky-500/20 text-sky-300 dark:bg-sky-600/15 dark:text-sky-700',
    ring: 'text-amber-300 dark:text-amber-600',
  },
};

/**
 * Stacked notification host with swipe-to-dismiss, semantic icons,
 * and a synchronized circular countdown ring for undoable operations.
 */
export function ToastSwipeStack<TUndo extends ToastUndoPayloadLike>({
  toasts,
  onDismiss,
  onUndo,
}: ToastSwipeStackProps<TUndo>): React.ReactElement | null {
  const allowed = useMotionAllowed();

  if (toasts.length === 0) return null;

  return (
    <div
      className="fixed top-[calc(4.4rem+env(safe-area-inset-top,0px))] md:top-auto md:bottom-[8.5rem] lg:bottom-20 end-3 sm:end-5 z-[95] flex flex-col gap-2 items-end max-w-[min(calc(100vw-1.5rem),26rem)] pointer-events-none no-print"
      aria-live="polite"
      aria-relevant="additions"
    >
      <AnimatePresence initial={false} mode="popLayout">
        {toasts.map((toast, idx) => {
          const meta = TONE_META[toast.tone] || TONE_META.info;
          const isOld = toasts.length - idx > 2;
          return (
            <motion.div
              key={toast.id}
              layout={allowed}
              role={toast.tone === 'error' ? 'alert' : 'status'}
              initial={allowed ? { opacity: 0, y: 14, scale: 0.96 } : false}
              animate={{
                opacity: isOld ? 0.88 : 1,
                y: 0,
                scale: isOld ? 0.97 : 1,
              }}
              exit={allowed ? { opacity: 0, x: -36, scale: 0.94 } : undefined}
              transition={allowed ? BH_SPRING : { duration: 0 }}
              drag={allowed ? 'x' : false}
              dragConstraints={{ left: -160, right: 160 }}
              dragElastic={0.35}
              onDragEnd={(_, info) => {
                if (Math.abs(info.offset.x) > 72 || Math.abs(info.velocity.x) > 420) {
                  onDismiss(toast.id);
                }
              }}
              className={`pointer-events-auto w-full px-3.5 py-2.5 rounded-2xl border backdrop-blur-md text-[12px] font-semibold shadow-xl flex items-center gap-2.5 cursor-grab active:cursor-grabbing ${meta.container}`}
            >
              <span
                aria-hidden="true"
                className={`w-6 h-6 rounded-lg inline-flex items-center justify-center shrink-0 ${meta.iconBg}`}
              >
                <Icon name={meta.icon} className="w-3.5 h-3.5" />
              </span>

              <span className="leading-relaxed flex-1 min-w-0 break-words">
                {toast.message}
              </span>

              {toast.undo && (
                <motion.button
                  type="button"
                  whileHover={allowed ? { scale: 1.03 } : undefined}
                  whileTap={allowed ? { scale: 0.95 } : undefined}
                  transition={BH_TRANSITION_FAST}
                  onClick={() => onUndo(toast.undo, toast.id)}
                  className="min-h-[30px] px-2.5 py-0.5 rounded-lg bg-amber-400 text-slate-950 font-bold text-[11px] cursor-pointer hover:bg-amber-300 whitespace-nowrap inline-flex items-center gap-1.5 shrink-0"
                >
                  <UndoCountdownRing
                    durationMs={toast.durationMs}
                    size={15}
                    strokeWidth={2}
                    className="text-slate-900"
                  />
                  <span>بازگردانی</span>
                </motion.button>
              )}

              <motion.button
                type="button"
                whileHover={allowed ? { scale: 1.08 } : undefined}
                whileTap={allowed ? { scale: 0.9 } : undefined}
                transition={BH_TRANSITION_FAST}
                onClick={() => onDismiss(toast.id)}
                aria-label="بستن اعلان"
                className="w-7 h-7 rounded-lg inline-flex items-center justify-center opacity-70 hover:opacity-100 hover:bg-white/12 dark:hover:bg-slate-900/10 cursor-pointer shrink-0"
              >
                <Icon name="close" className="w-3.5 h-3.5" />
              </motion.button>
            </motion.div>
          );
        })}
      </AnimatePresence>
    </div>
  );
}
