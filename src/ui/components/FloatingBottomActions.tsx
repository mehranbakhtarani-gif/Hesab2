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
              className="bh-glass-btn group inline-flex items-center gap-2 min-h-[44px] px-3 py-1.5 rounded-full border shadow-xl text-[12px] font-bold hover:border-emerald-500 cursor-pointer transition-all"
            >
              <span className="w-8 h-8 rounded-full bg-emerald-600 text-white flex items-center justify-center shrink-0 shadow">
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
                className="bh-glass-btn group inline-flex items-center gap-2 min-h-[44px] px-3 py-1.5 rounded-full border shadow-xl text-[12px] font-bold hover:border-amber-500 cursor-pointer transition-all"
              >
                <span className="w-8 h-8 rounded-full bg-amber-600 text-white flex items-center justify-center shrink-0 shadow">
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
              className="bh-glass-btn group inline-flex items-center gap-2 min-h-[44px] px-3 py-1.5 rounded-full border shadow-xl text-[12px] font-bold hover:border-light-tertiary cursor-pointer transition-all"
            >
              <span className="w-8 h-8 rounded-full bg-light-tertiary text-white flex items-center justify-center shrink-0 shadow">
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
              className="bh-glass-btn group inline-flex items-center gap-2 min-h-[44px] px-3 py-1.5 rounded-full border shadow-xl text-[12px] font-bold hover:border-indigo-500 cursor-pointer transition-all"
            >
              <span className="w-8 h-8 rounded-full bg-indigo-600 text-white flex items-center justify-center shrink-0 shadow">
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
          className={`w-12 h-12 rounded-full bg-light-primary dark:bg-dark-primary-container text-white shadow-2xl flex items-center justify-center hover:scale-105 active:scale-95 transition-transform cursor-pointer border border-white/30 ${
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
