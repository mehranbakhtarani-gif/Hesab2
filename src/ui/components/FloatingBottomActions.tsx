import { Icon } from './Icon';
import { SmartHoverCoach } from './SmartHoverCoach';
import React, { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { BH_SPRING, BH_TRANSITION_FAST, useMotionAllowed } from './MotionPrimitives';
import Avatar from '@/components/ui/components-primitives-avatar';
import { warmAiChunks, warmQuickModalChunk, warmTabChunk } from '../prefetchRegistry';
import { useSmartViewportLayout } from '../../hooks/useSmartViewportLayout';

interface FloatingBottomActionsProps {
  aiOpen?: boolean;
  hideDesktopAiFab?: boolean;
  onOpenAi: () => void;
  onOpenNewInvoice: () => void;
  onOpenNewJournal: () => void;
  onOpenParties: () => void;
  onOpenQuickCashflow?: () => void;
}

export const FloatingBottomActions: React.FC<FloatingBottomActionsProps> = ({
  aiOpen = false,
  hideDesktopAiFab = false,
  onOpenAi,
  onOpenNewInvoice,
  onOpenNewJournal,
  onOpenParties,
  onOpenQuickCashflow,
}) => {
  const [radialOpen, setRadialOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const allowed = useMotionAllowed();
  const smartLayout = useSmartViewportLayout();

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setRadialOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setRadialOpen(false);
      }
    };
    document.addEventListener('click', onDocClick);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('click', onDocClick);
      document.removeEventListener('keydown', onKey);
    };
  }, []);

  return (
    <>
      {/* Bottom-Start: Radial Quick-Add Floating Menu (Mobile & Tablet only — smartly aligns beside centered tablet dock when space allows) */}
      <div
        style={{
          bottom: `calc(${smartLayout.fabBottomPx}px + env(safe-area-inset-bottom, 0px))`,
        }}
        className="lg:hidden fixed start-3 sm:start-5 z-[65] no-print transition-[bottom] duration-200 ease-out"
        ref={containerRef}
      >
        <AnimatePresence>
          {radialOpen && (
            <motion.div
              key="radial-menu"
              initial={allowed ? { opacity: 0, y: 12, scale: 0.94 } : false}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={allowed ? { opacity: 0, y: 10, scale: 0.94 } : undefined}
              transition={allowed ? BH_SPRING : { duration: 0 }}
              className="absolute bottom-14 start-0 flex flex-col items-start gap-2"
            >
              {/* Action 1: New Invoice */}
              <motion.button
                type="button"
                whileTap={allowed ? { scale: 0.96 } : undefined}
                onClick={() => {
                  setRadialOpen(false);
                  onOpenNewInvoice();
                }}
                title="صدور فاکتور فروش جدید"
                className="bh-quick-action-pill group inline-flex items-center gap-2.5 min-h-[44px] ps-1.5 pe-3.5 py-1.5 rounded-full border text-[12px] font-bold cursor-pointer"
              >
                <span className="w-8 h-8 rounded-full bg-emerald-500/14 text-emerald-700 dark:bg-emerald-400/20 dark:text-emerald-300 flex items-center justify-center shrink-0 transition-transform duration-150 group-hover:scale-105">
                  <Icon name="point_of_sale" className="w-[17px] h-[17px]" />
                </span>
                <span className="whitespace-nowrap">فاکتور فروش جدید</span>
              </motion.button>

              {/* Action 2: Simple Receipt / Payment / Expense */}
              {onOpenQuickCashflow && (
                <motion.button
                  type="button"
                  whileTap={allowed ? { scale: 0.96 } : undefined}
                  onClick={() => {
                    setRadialOpen(false);
                    onOpenQuickCashflow();
                  }}
                  title="ثبت دریافت، پرداخت یا هزینه ساده"
                  className="bh-quick-action-pill group inline-flex items-center gap-2.5 min-h-[44px] ps-1.5 pe-3.5 py-1.5 rounded-full border text-[12px] font-bold cursor-pointer"
                >
                  <span className="w-8 h-8 rounded-full bg-amber-500/14 text-amber-800 dark:bg-amber-400/20 dark:text-amber-300 flex items-center justify-center shrink-0 transition-transform duration-150 group-hover:scale-105">
                    <Icon name="payments" className="w-[17px] h-[17px]" />
                  </span>
                  <span className="whitespace-nowrap">دریافت / پرداخت و هزینه</span>
                </motion.button>
              )}

              {/* Action 3: New Journal Entry */}
              <motion.button
                type="button"
                whileTap={allowed ? { scale: 0.96 } : undefined}
                onClick={() => {
                  setRadialOpen(false);
                  onOpenNewJournal();
                }}
                title="ثبت سند حسابداری جدید"
                className="bh-quick-action-pill group inline-flex items-center gap-2.5 min-h-[44px] ps-1.5 pe-3.5 py-1.5 rounded-full border text-[12px] font-bold cursor-pointer"
              >
                <span className="w-8 h-8 rounded-full bg-sky-500/14 text-sky-700 dark:bg-sky-400/20 dark:text-sky-300 flex items-center justify-center shrink-0 transition-transform duration-150 group-hover:scale-105">
                  <Icon name="receipt_long" className="w-[17px] h-[17px]" />
                </span>
                <span className="whitespace-nowrap">ثبت سند حسابداری</span>
              </motion.button>

              {/* Action 4: New Party */}
              <motion.button
                type="button"
                whileTap={allowed ? { scale: 0.96 } : undefined}
                onClick={() => {
                  setRadialOpen(false);
                  onOpenParties();
                }}
                title="مدیریت طرف‌حساب‌ها"
                className="bh-quick-action-pill group inline-flex items-center gap-2.5 min-h-[44px] ps-1.5 pe-3.5 py-1.5 rounded-full border text-[12px] font-bold cursor-pointer"
              >
                <span className="w-8 h-8 rounded-full bg-indigo-500/14 text-indigo-700 dark:bg-indigo-400/20 dark:text-indigo-300 flex items-center justify-center shrink-0 transition-transform duration-150 group-hover:scale-105">
                  <Icon name="person_add" className="w-[17px] h-[17px]" />
                </span>
                <span className="whitespace-nowrap">طرف‌حساب جدید</span>
              </motion.button>
            </motion.div>
          )}
        </AnimatePresence>

        <motion.button
          type="button"
          onPointerEnter={() => {
            warmTabChunk('invoices');
            warmQuickModalChunk('cashflow');
            warmQuickModalChunk('global');
          }}
          onClick={() => setRadialOpen((v) => !v)}
          animate={{ rotate: radialOpen ? 45 : 0 }}
          whileTap={allowed ? { scale: 0.92 } : undefined}
          transition={allowed ? BH_SPRING : { duration: 0 }}
          aria-expanded={radialOpen}
          aria-label="ثبت سند یا فاکتور جدید"
          title="ثبت سند و عملیات جدید"
          className="bh-btn-primary w-12 h-12 rounded-full flex items-center justify-center shadow-lg cursor-pointer"
        >
          <Icon name="add" className="w-[24px] h-[24px]" aria-hidden="true" />
        </motion.button>
      </div>

      {/* Bottom-End: Circular AI Assistant Button (Desktop only when SmartFloatingDock is disabled) */}
      {!hideDesktopAiFab && (
        <motion.div
          animate={
            aiOpen
              ? { opacity: 0, scale: 0.86 }
              : { opacity: 1, scale: 1 }
          }
          transition={BH_TRANSITION_FAST}
          className={`hidden lg:block fixed bottom-5 end-5 z-[65] no-print ${
            aiOpen ? 'pointer-events-none' : ''
          }`}
        >
          <SmartHoverCoach hintId="ai_assistant">
            <motion.button
              type="button"
              data-spotlight="ai-fab"
              onPointerEnter={warmAiChunks}
              onTouchStart={warmAiChunks}
              onFocus={warmAiChunks}
              onClick={onOpenAi}
              whileHover={allowed ? { scale: 1.07, y: -2 } : undefined}
              whileTap={allowed ? { scale: 0.94 } : undefined}
              transition={BH_SPRING}
              aria-label="دستیار هوشمند"
              aria-expanded={aiOpen}
              className="group flex items-center justify-center w-12 h-12 rounded-full cursor-pointer"
            >
              <Avatar size="md" color="indigo" shape="circle" interactive={false} decorative />
            </motion.button>
          </SmartHoverCoach>
        </motion.div>
      )}
    </>
  );
};
