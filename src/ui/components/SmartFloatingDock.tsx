import React, { useState } from 'react';
import { Icon } from './Icon';
import { triggerHaptic } from './MotionPrimitives';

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
      className="hidden lg:flex fixed bottom-5 end-5 z-40 no-print items-center gap-1.5"
      role="region"
      aria-label="داک ابزار سریع دسکتاپ"
    >
      <div
        className={`flex items-center gap-1 p-1.5 rounded-[22px] border border-light-outline-variant/85 dark:border-dark-outline-variant/85 bg-light-surface-container-lowest/90 dark:bg-dark-surface-container-low/92 backdrop-blur-xl shadow-xl transition-all duration-300 ${
          expanded ? 'bh-floating-dock-open' : ''
        }`}
      >
        <button
          type="button"
          onClick={() => {
            triggerHaptic('light');
            setExpanded((v) => !v);
          }}
          aria-expanded={expanded}
          title={expanded ? 'بستن داک ابزار سریع' : 'باز کردن داک ابزار سریع'}
          className={`h-9 rounded-[16px] px-2.5 inline-flex items-center gap-1.5 text-[11.5px] font-bold cursor-pointer transition-all active:scale-95 ${
            expanded
              ? 'bg-light-primary text-white shadow-sm'
              : 'bg-light-surface-container-low/90 dark:bg-dark-surface-container/90 text-light-on-surface dark:text-dark-on-surface hover:border-light-primary/50'
          }`}
        >
          <Icon
            name={expanded ? 'close' : 'bolt'}
            className="w-4 h-4 shrink-0"
            aria-hidden="true"
          />
          <span>{expanded ? 'بستن' : 'ابزار سریع'}</span>
        </button>

        {expanded && (
          <div className="flex items-center gap-1 ps-1 pe-0.5 bh-dock-items-enter">
            {actions.map((act) => (
              <button
                key={act.id}
                type="button"
                title={act.title}
                onClick={() => {
                  triggerHaptic('light');
                  act.onClick();
                  setExpanded(false);
                }}
                className="h-9 px-2.5 rounded-[16px] inline-flex items-center gap-1.5 text-[11px] font-semibold bg-light-surface-container-low/75 dark:bg-dark-surface-container/75 hover:bg-light-surface-container dark:hover:bg-dark-surface-container-high border border-transparent hover:border-light-outline-variant/80 text-light-on-surface dark:text-dark-on-surface transition-all cursor-pointer active:scale-95 whitespace-nowrap"
              >
                <Icon name={act.icon} className={`w-3.5 h-3.5 shrink-0 ${act.tone}`} aria-hidden="true" />
                <span>{act.label}</span>
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
