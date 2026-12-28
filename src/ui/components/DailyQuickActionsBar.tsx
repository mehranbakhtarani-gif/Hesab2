import React from 'react';
import type { NavTab, SimpleCashflowKind } from '../../core/domain/types';
import { Icon } from './Icon';

interface DailyQuickActionsBarProps {
  onNavigateTab: (tab: NavTab) => void;
  onOpenNewJournal: () => void;
  onOpenReconcile: () => void;
  onOpenQuickCashflow?: (kind?: SimpleCashflowKind) => void;
  onOpenQuickSearch?: () => void;
}

interface QuickActionItem {
  id: string;
  label: string;
  icon: string;
  accentClass: string;
  iconBgClass: string;
  onClick: () => void;
}

export const DailyQuickActionsBar: React.FC<DailyQuickActionsBarProps> = ({
  onNavigateTab,
  onOpenNewJournal,
  onOpenReconcile,
  onOpenQuickCashflow,
  onOpenQuickSearch,
}) => {
  const actions: QuickActionItem[] = [
    {
      id: 'new-invoice',
      label: 'فاکتور فروش',
      icon: 'point_of_sale',
      accentClass:
        'border-light-primary/45 text-rose-800 dark:text-rose-200 hover:bg-light-primary hover:border-light-primary hover:text-white',
      iconBgClass: 'bg-light-primary/14 text-light-primary dark:bg-rose-500/22 dark:text-rose-300 group-hover:bg-white/20 group-hover:text-white',
      onClick: () => onNavigateTab('invoices'),
    },
    {
      id: 'new-journal',
      label: 'سند جدید',
      icon: 'add',
      accentClass:
        'border-indigo-500/45 text-indigo-800 dark:text-indigo-200 hover:bg-indigo-600 hover:border-indigo-600 hover:text-white',
      iconBgClass: 'bg-indigo-500/14 text-indigo-700 dark:bg-indigo-500/24 dark:text-indigo-300 group-hover:bg-white/20 group-hover:text-white',
      onClick: onOpenNewJournal,
    },
    ...(onOpenQuickCashflow
      ? [
          {
            id: 'quick-receipt',
            label: 'دریافت سریع',
            icon: 'arrow_downward',
            accentClass:
              'border-emerald-500/45 text-emerald-800 dark:text-emerald-200 hover:bg-emerald-600 hover:border-emerald-600 hover:text-white',
            iconBgClass: 'bg-emerald-500/15 text-emerald-700 dark:bg-emerald-500/24 dark:text-emerald-300 group-hover:bg-white/20 group-hover:text-white',
            onClick: () => onOpenQuickCashflow('receipt_from_party'),
          },
          {
            id: 'quick-payment',
            label: 'پرداخت سریع',
            icon: 'arrow_upward',
            accentClass:
              'border-rose-500/45 text-rose-800 dark:text-rose-200 hover:bg-rose-600 hover:border-rose-600 hover:text-white',
            iconBgClass: 'bg-rose-500/15 text-rose-700 dark:bg-rose-500/24 dark:text-rose-300 group-hover:bg-white/20 group-hover:text-white',
            onClick: () => onOpenQuickCashflow('payment_to_party'),
          },
        ]
      : []),
    {
      id: 'cheques',
      label: 'چک صیادی',
      icon: 'payments',
      accentClass:
        'border-amber-500/50 text-amber-900 dark:text-amber-200 hover:bg-amber-600 hover:border-amber-600 hover:text-white',
      iconBgClass: 'bg-amber-500/18 text-amber-800 dark:bg-amber-500/25 dark:text-amber-300 group-hover:bg-white/20 group-hover:text-white',
      onClick: () => onNavigateTab('assets'),
    },
    {
      id: 'inventory',
      label: 'انبار و کالا',
      icon: 'inventory_2',
      accentClass:
        'border-sky-500/45 text-sky-800 dark:text-sky-200 hover:bg-sky-600 hover:border-sky-600 hover:text-white',
      iconBgClass: 'bg-sky-500/15 text-sky-700 dark:bg-sky-500/24 dark:text-sky-300 group-hover:bg-white/20 group-hover:text-white',
      onClick: () => onNavigateTab('inventory'),
    },
    {
      id: 'reconcile',
      label: 'مغایرت بانکی',
      icon: 'account_balance',
      accentClass:
        'border-slate-400/55 dark:border-slate-500/60 text-slate-900 dark:text-slate-100 hover:border-light-primary hover:text-light-primary dark:hover:text-dark-primary',
      iconBgClass: 'bg-slate-500/12 text-slate-700 dark:bg-slate-500/24 dark:text-slate-200',
      onClick: onOpenReconcile,
    },
    ...(onOpenQuickSearch
      ? [
          {
            id: 'search',
            label: 'جستجوی سریع',
            icon: 'search',
            accentClass:
              'border-slate-400/55 dark:border-slate-500/60 text-slate-900 dark:text-slate-100 hover:border-light-primary hover:text-light-primary dark:hover:text-dark-primary',
            iconBgClass: 'bg-slate-500/12 text-slate-700 dark:bg-slate-500/24 dark:text-slate-200',
            onClick: onOpenQuickSearch,
          },
        ]
      : []),
  ];

  return (
    <section
      aria-label="دسترسی سریع عملیات روزانه"
      className="flex items-center gap-2 overflow-x-auto pb-1 scrollbar-thin"
    >
      {actions.map((item) => (
        <button
          key={item.id}
          type="button"
          onClick={item.onClick}
          className={`bh-quick-action-pill group shrink-0 inline-flex items-center gap-2 min-h-[40px] ps-1.5 pe-3 py-1.5 rounded-xl border-[1.5px] text-[12px] font-bold cursor-pointer whitespace-nowrap ${item.accentClass}`}
        >
          <span
            className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 transition-colors ${item.iconBgClass}`}
          >
            <Icon name={item.icon} className="w-[15px] h-[15px]" aria-hidden="true" />
          </span>
          <span>{item.label}</span>
        </button>
      ))}
    </section>
  );
};
