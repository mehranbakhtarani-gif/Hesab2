import React, { useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Icon } from './Icon';
import { BH_SPRING, BH_TRANSITION_FAST, triggerHaptic, useMotionAllowed } from './MotionPrimitives';
import { warmAiChunks, warmQuickModalChunk, warmTabChunk } from '../prefetchRegistry';

interface SmartFloatingDockProps {
  onQuickInvoice: () => void;
  onQuickCashflow: () => void;
  onNewJournal: () => void;
  onQuickSearch: () => void;
  onOpenCalculator: () => void;
  onOpenAi: () => void;
  onOpenCustomizeStudio: () => void;
}

export const SmartFloatingDock: React.FC<SmartFloatingDockProps> = ({
  onQuickInvoice,
  onQuickCashflow,
  onNewJournal,
  onQuickSearch,
  onOpenCalculator,
  onOpenAi,
  onOpenCustomizeStudio,
}) => {
  const [expanded, setExpanded] = useState(false);
  const allowed = useMotionAllowed();

  const actions = [
    {
      id: 'invoice',
      label: 'فاکتور',
      title: 'صدور فاکتور فروش / پیش‌فاکتور',
      icon: 'receipt_long',
      tone: 'text-sky-600 dark:text-sky-300',
      onClick: onQuickInvoice,
    },
    {
      id: 'cashflow',
      label: 'دریافت/پرداخت',
      title: 'ثبت سریع دریافت یا پرداخت نقدی/بانکی',
      icon: 'payments',
      tone: 'text-emerald-600 dark:text-emerald-300',
      onClick: onQuickCashflow,
    },
    {
      id: 'journal',
      label: 'سند جدید',
      title: 'ثبت سند روزنامه دوبل',
      icon: 'edit_note',
      tone: 'text-amber-600 dark:text-amber-300',
      onClick: onNewJournal,
    },
    {
      id: 'search',
      label: 'جستجو',
      title: 'جستجوی سریع اسناد و کالاها (Ctrl+K)',
      icon: 'search',
      tone: 'text-slate-700 dark:text-slate-200',
      onClick: onQuickSearch,
    },
    {
      id: 'calc',
      label: 'ماشین‌حساب',
      title: 'ماشین‌حساب مالی و درصد',
      icon: 'calculate',
      tone: 'text-cyan-600 dark:text-cyan-300',
      onClick: onOpenCalculator,
    },
    {
      id: 'ai',
      label: 'دستیار AI',
      title: 'باز کردن دستیار هوشمند بیلیون حساب',
      icon: 'auto_awesome',
      tone: 'text-indigo-600 dark:text-indigo-300',
      onClick: onOpenAi,
    },
    {
      id: 'studio',
      label: 'شخصی‌سازی',
      title: 'باز کردن استودیوی شخصی‌سازی زنده',
      icon: 'dashboard_customize',
      tone: 'text-rose-600 dark:text-rose-300',
      onClick: onOpenCustomizeStudio,
    },
  ];

  return (
    <div
      className="hidden lg:flex fixed bottom-5 end-[5.25rem] min-h-[48px] z-40 no-print items-center gap-1.5"
      role="region"
      aria-label="داک ابزار سریع دسکتاپ"
    >
      <motion.div
        layout={allowed}
        transition={allowed ? BH_SPRING : { duration: 0 }}
        className={`flex items-center gap-1 h-12 px-1.5 rounded-[24px] border border-light-outline-variant/85 dark:border-dark-outline-variant/85 bg-light-surface-container-lowest/90 dark:bg-dark-surface-container-low/92 backdrop-blur-xl shadow-xl ${
          expanded ? 'bh-floating-dock-open' : ''
        }`}
      >
        <motion.button
          type="button"
          data-spotlight="quick-dock"
          whileHover={allowed ? { y: -1 } : undefined}
          whileTap={allowed ? { scale: 0.95 } : undefined}
          transition={BH_TRANSITION_FAST}
          onPointerEnter={warmAiChunks}
          onFocus={warmAiChunks}
          onClick={() => {
            triggerHaptic('light');
            setExpanded((v) => !v);
          }}
          aria-expanded={expanded}
          title={expanded ? 'بستن داک ابزار سریع' : 'باز کردن داک ابزار سریع'}
          className={`h-9 rounded-[16px] px-2.5 inline-flex items-center gap-1.5 text-[11.5px] font-bold cursor-pointer transition-colors ${
            expanded
              ? 'bg-light-primary text-white shadow-sm'
              : 'bg-light-surface-container-low/90 dark:bg-dark-surface-container/90 text-light-on-surface dark:text-dark-on-surface hover:border-light-primary/50'
          }`}
        >
          <motion.span
            animate={{ rotate: expanded ? 90 : 0 }}
            transition={BH_TRANSITION_FAST}
            className="inline-flex items-center"
          >
            <Icon
              name={expanded ? 'close' : 'bolt'}
              className="w-4 h-4 shrink-0"
              aria-hidden="true"
            />
          </motion.span>
          <span>{expanded ? 'بستن' : 'ابزار سریع'}</span>
        </motion.button>

        <AnimatePresence initial={false}>
          {expanded && (
            <motion.div
              key="dock-items"
              initial={allowed ? { opacity: 0, x: -10 } : false}
              animate={{ opacity: 1, x: 0 }}
              exit={allowed ? { opacity: 0, x: -8 } : undefined}
              transition={allowed ? BH_SPRING : { duration: 0 }}
              className="flex items-center gap-1 ps-1 pe-0.5"
            >
              {actions.map((act, idx) => (
                <motion.button
                  key={act.id}
                  type="button"
                  title={act.title}
                  initial={allowed ? { opacity: 0, scale: 0.9 } : false}
                  animate={{ opacity: 1, scale: 1 }}
                  transition={
                    allowed
                      ? { ...BH_SPRING, delay: Math.min(idx * 0.025, 0.14) }
                      : { duration: 0 }
                  }
                  whileHover={allowed ? { y: -1.5, scale: 1.03 } : undefined}
                  whileTap={allowed ? { scale: 0.94 } : undefined}
                  onPointerEnter={() => {
                    if (act.id === 'ai') warmAiChunks();
                    else if (act.id === 'invoice') warmTabChunk('invoices');
                    else if (act.id === 'cashflow') warmQuickModalChunk('cashflow');
                    else if (act.id === 'studio') warmQuickModalChunk('studio');
                    else warmQuickModalChunk('global');
                  }}
                  onClick={() => {
                    triggerHaptic('light');
                    act.onClick();
                    setExpanded(false);
                  }}
                  className="h-9 px-2.5 rounded-[16px] inline-flex items-center gap-1.5 text-[11px] font-semibold bg-light-surface-container-low/75 dark:bg-dark-surface-container/75 hover:bg-light-surface-container dark:hover:bg-dark-surface-container-high border border-transparent hover:border-light-outline-variant/80 text-light-on-surface dark:text-dark-on-surface transition-colors cursor-pointer whitespace-nowrap"
                >
                  <Icon name={act.icon} className={`w-3.5 h-3.5 shrink-0 ${act.tone}`} aria-hidden="true" />
                  <span>{act.label}</span>
                </motion.button>
              ))}
            </motion.div>
          )}
        </AnimatePresence>
      </motion.div>
    </div>
  );
};
