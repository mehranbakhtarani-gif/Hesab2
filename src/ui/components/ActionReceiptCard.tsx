import React, { useEffect } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Icon } from './Icon';
import { BH_EASE, BH_SPRING, BH_TRANSITION_FAST, useMotionAllowed } from './MotionPrimitives';

export interface ActionReceiptPayload {
  id: string;
  title: string;
  subtitle: string;
  amountLabel?: string;
  onPrint?: () => void;
  onSend?: () => void;
}

interface ActionReceiptCardProps {
  receipt: ActionReceiptPayload | null;
  onClose: () => void;
}

const BURST_DOTS = [
  { bx: '-22px', by: '-18px', color: '#10b981' },
  { bx: '24px', by: '-16px', color: '#6366f1' },
  { bx: '-26px', by: '12px', color: '#f59e0b' },
  { bx: '22px', by: '18px', color: '#0ea5e9' },
  { bx: '0px', by: '-24px', color: '#34d399' },
  { bx: '0px', by: '24px', color: '#818cf8' },
];

export const ActionReceiptCard: React.FC<ActionReceiptCardProps> = ({
  receipt,
  onClose,
}) => {
  const allowed = useMotionAllowed();

  useEffect(() => {
    if (!receipt) return;
    const timer = window.setTimeout(onClose, 6500);
    return () => window.clearTimeout(timer);
  }, [receipt, onClose]);

  return (
    <AnimatePresence>
      {receipt && (
        <motion.div
          key={receipt.id}
          role="status"
          aria-live="polite"
          initial={allowed ? { opacity: 0, y: 20, scale: 0.94 } : false}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={allowed ? { opacity: 0, y: 14, scale: 0.95 } : undefined}
          transition={allowed ? BH_SPRING : { duration: 0 }}
          className="no-print fixed bottom-[calc(5.2rem+env(safe-area-inset-bottom,0px))] md:bottom-6 left-1/2 -translate-x-1/2 z-[98] w-[calc(100vw-1.5rem)] max-w-[400px]"
        >
          <div className="rounded-2xl border border-emerald-500/40 bg-light-surface-container-lowest/95 dark:bg-dark-surface-container/95 backdrop-blur-xl shadow-2xl p-3.5 flex items-start gap-3">
            {/* Animated Checkmark + Soft Dot Burst */}
            <div className="relative w-10 h-10 rounded-full bg-emerald-500/15 border border-emerald-500/35 flex items-center justify-center shrink-0">
              <span className="bh-confirm-halo" aria-hidden="true" />
              {BURST_DOTS.map((d, i) => (
                <span
                  key={i}
                  aria-hidden="true"
                  className="bh-burst-dot"
                  style={
                    {
                      '--bx': d.bx,
                      '--by': d.by,
                      backgroundColor: d.color,
                    } as React.CSSProperties
                  }
                />
              ))}
              <svg
                viewBox="0 0 24 24"
                fill="none"
                className="w-5 h-5 text-emerald-600 dark:text-emerald-300"
                aria-hidden="true"
              >
                <motion.path
                  d="M5 12.5l4.2 4.2L19 7"
                  stroke="currentColor"
                  strokeWidth="2.6"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  initial={allowed ? { pathLength: 0 } : false}
                  animate={{ pathLength: 1 }}
                  transition={{ duration: 0.36, ease: BH_EASE, delay: 0.08 }}
                />
              </svg>
            </div>

            <div className="min-w-0 flex-1 space-y-1.5">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-[12.5px] font-bold text-light-on-surface dark:text-dark-on-surface truncate">
                    {receipt.title}
                  </div>
                  <div className="text-[11px] text-light-on-surface-variant dark:text-dark-on-surface-variant truncate">
                    {receipt.subtitle}
                  </div>
                </div>
                <motion.button
                  type="button"
                  whileTap={allowed ? { scale: 0.88 } : undefined}
                  onClick={onClose}
                  aria-label="بستن رسید تایید"
                  className="w-7 h-7 rounded-lg inline-flex items-center justify-center text-light-on-surface-variant dark:text-dark-on-surface-variant hover:text-light-on-surface dark:hover:text-dark-on-surface hover:bg-light-surface-container dark:hover:bg-dark-surface-container-high cursor-pointer shrink-0"
                >
                  <Icon name="close" className="w-[15px] h-[15px]" aria-hidden="true" />
                </motion.button>
              </div>

              {receipt.amountLabel && (
                <div className="text-[12px] font-bold text-emerald-700 dark:text-emerald-300 tabular-nums sensitive-money">
                  {receipt.amountLabel}
                </div>
              )}

              {(receipt.onPrint || receipt.onSend) && (
                <div className="flex items-center gap-1.5 pt-0.5">
                  {receipt.onPrint && (
                    <motion.button
                      type="button"
                      whileHover={allowed ? { y: -1 } : undefined}
                      whileTap={allowed ? { scale: 0.96 } : undefined}
                      transition={BH_TRANSITION_FAST}
                      onClick={() => {
                        receipt.onPrint?.();
                        onClose();
                      }}
                      className="inline-flex items-center gap-1 px-2.5 h-8 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant text-light-on-surface dark:text-dark-on-surface text-[11px] font-bold hover:border-light-primary dark:hover:border-dark-primary cursor-pointer"
                    >
                      <Icon name="print" className="w-[13px] h-[13px]" aria-hidden="true" />
                      چاپ سریع
                    </motion.button>
                  )}
                  {receipt.onSend && (
                    <motion.button
                      type="button"
                      whileHover={allowed ? { y: -1 } : undefined}
                      whileTap={allowed ? { scale: 0.96 } : undefined}
                      transition={BH_TRANSITION_FAST}
                      onClick={() => {
                        receipt.onSend?.();
                        onClose();
                      }}
                      className="inline-flex items-center gap-1 px-2.5 h-8 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold cursor-pointer"
                    >
                      <Icon name="send" className="w-[13px] h-[13px]" aria-hidden="true" />
                      ارسال به مشتری
                    </motion.button>
                  )}
                </div>
              )}
            </div>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
