import { Icon } from './Icon';
import { SmartHoverCoach } from './SmartHoverCoach';
import React, { useEffect, useRef, useState } from 'react';

interface FloatingBottomActionsProps {
  aiOpen?: boolean;
  onOpenAi: () => void;
  onOpenNewInvoice: () => void;
  onOpenNewJournal: () => void;
  onOpenParties: () => void;
  onOpenQuickCashflow?: () => void;
}

export const FloatingBottomActions: React.FC<FloatingBottomActionsProps> = ({
  aiOpen = false,
  onOpenAi,
  onOpenNewInvoice,
  onOpenNewJournal,
  onOpenParties,
  onOpenQuickCashflow,
}) => {
  const [radialOpen, setRadialOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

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
      {/* Bottom-Start: Radial Quick-Add Floating Menu (Mobile & Tablet only — desktop uses Sidebar / Ctrl+K) */}
      <div className="lg:hidden fixed bottom-[calc(5.25rem+env(safe-area-inset-bottom,0px))] start-3 sm:start-5 z-[65] no-print" ref={containerRef}>
        {radialOpen && (
          <div className="absolute bottom-14 start-0 flex flex-col items-start gap-2 animate-dropdown-up">
            {/* Action 1: New Invoice */}
            <button
              type="button"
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
            </button>

            {/* Action 2: Simple Receipt / Payment / Expense */}
            {onOpenQuickCashflow && (
              <button
                type="button"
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
              </button>
            )}

            {/* Action 3: New Journal Entry */}
            <button
              type="button"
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
            </button>

            {/* Action 4: New Party */}
            <button
              type="button"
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
            </button>
          </div>
        )}

        <button
          type="button"
          onClick={() => setRadialOpen((v) => !v)}
          aria-expanded={radialOpen}
          aria-label="ثبت سند یا فاکتور جدید"
          title="ثبت سند و عملیات جدید"
          className={`bh-btn-primary w-12 h-12 rounded-full flex items-center justify-center shadow-lg cursor-pointer ${
            radialOpen ? 'rotate-45' : ''
          }`}
        >
          <Icon name="add" className="w-[24px] h-[24px]" aria-hidden="true" />
        </button>
      </div>

      {/* Bottom-End: Circular AI Assistant Button (Desktop only — hides while docked popup is open) */}
      <div
        className={`hidden lg:block fixed bottom-5 end-5 z-[65] no-print transition-[opacity,transform] duration-200 ${
          aiOpen ? 'opacity-0 scale-90 pointer-events-none' : 'opacity-100 scale-100'
        }`}
      >
        <SmartHoverCoach hintId="ai_assistant">
          <button
            type="button"
            data-spotlight="ai-fab"
            onClick={onOpenAi}
            aria-label="دستیار هوشمند"
            aria-expanded={aiOpen}
            className="group flex items-center justify-center w-12 h-12 rounded-full bg-gradient-to-tr from-indigo-600 via-sky-500 to-teal-500 hover:brightness-110 text-white shadow-xl shadow-indigo-950/30 hover:scale-105 active:scale-95 transition-all cursor-pointer border border-white/25"
          >
            <Icon name="auto_awesome" className="w-[22px] h-[22px] transition-transform duration-200 group-hover:-translate-y-0.5" aria-hidden="true" />
          </button>
        </SmartHoverCoach>
      </div>
    </>
  );
};
