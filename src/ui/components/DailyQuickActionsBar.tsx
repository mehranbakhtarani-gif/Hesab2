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
        'bg-light-primary/12 border-light-primary/30 text-light-primary dark:text-dark-primary hover:bg-light-primary hover:text-white',
      onClick: () => onNavigateTab('invoices'),
    },
    {
      id: 'new-journal',
      label: 'سند جدید',
      icon: 'add',
      accentClass:
        'bg-indigo-500/12 border-indigo-500/30 text-indigo-700 dark:text-indigo-300 hover:bg-indigo-600 hover:text-white',
      onClick: onOpenNewJournal,
    },
    ...(onOpenQuickCashflow
      ? [
          {
            id: 'quick-receipt',
            label: 'دریافت سریع',
            icon: 'arrow_downward',
            accentClass:
              'bg-emerald-500/12 border-emerald-500/30 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-600 hover:text-white',
            onClick: () => onOpenQuickCashflow('receipt_from_party'),
          },
          {
            id: 'quick-payment',
            label: 'پرداخت سریع',
            icon: 'arrow_upward',
            accentClass:
              'bg-rose-500/12 border-rose-500/30 text-rose-700 dark:text-rose-300 hover:bg-rose-600 hover:text-white',
            onClick: () => onOpenQuickCashflow('payment_to_party'),
          },
        ]
      : []),
    {
      id: 'cheques',
      label: 'چک صیادی',
      icon: 'payments',
      accentClass:
        'bg-amber-500/12 border-amber-500/30 text-amber-800 dark:text-amber-300 hover:bg-amber-600 hover:text-white',
      onClick: () => onNavigateTab('assets'),
    },
    {
      id: 'inventory',
      label: 'انبار و کالا',
      icon: 'inventory_2',
      accentClass:
        'bg-sky-500/12 border-sky-500/30 text-sky-700 dark:text-sky-300 hover:bg-sky-600 hover:text-white',
      onClick: () => onNavigateTab('inventory'),
    },
    {
      id: 'reconcile',
      label: 'مغایرت بانکی',
      icon: 'account_balance',
      accentClass:
        'bg-light-surface-container-low dark:bg-dark-surface-container border-light-outline-variant text-light-on-surface dark:text-dark-on-surface hover:border-light-primary',
      onClick: onOpenReconcile,
    },
    ...(onOpenQuickSearch
      ? [
          {
            id: 'search',
            label: 'جستجوی سریع',
            icon: 'search',
            accentClass:
              'bg-light-surface-container-low dark:bg-dark-surface-container border-light-outline-variant text-light-on-surface dark:text-dark-on-surface hover:border-light-primary',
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
          className={`shrink-0 inline-flex items-center gap-1.5 min-h-[40px] px-3 py-2 rounded-xl border text-[12px] font-semibold transition-colors cursor-pointer whitespace-nowrap ${item.accentClass}`}
        >
          <Icon name={item.icon} className="w-[16px] h-[16px] shrink-0" />
          <span>{item.label}</span>
        </button>
      ))}
    </section>
  );
};
