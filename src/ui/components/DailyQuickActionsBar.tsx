import React from 'react';
import { motion } from 'motion/react';
import type { NavTab, SimpleCashflowKind } from '../../core/domain/types';
import { Icon } from './Icon';
import { BH_TRANSITION_FAST, useMotionAllowed } from './MotionPrimitives';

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
  isPrimary?: boolean;
  iconTintClass: string;
  onClick: () => void;
}

export const DailyQuickActionsBar: React.FC<DailyQuickActionsBarProps> = ({
  onNavigateTab,
  onOpenNewJournal,
  onOpenReconcile,
  onOpenQuickCashflow,
  onOpenQuickSearch,
}) => {
  const allowed = useMotionAllowed();

  const actions: QuickActionItem[] = [
    {
      id: 'new-invoice',
      label: 'فاکتور فروش',
      icon: 'point_of_sale',
      isPrimary: true,
      iconTintClass: 'bg-white/18 text-white',
      onClick: () => onNavigateTab('invoices'),
    },
    {
      id: 'new-journal',
      label: 'سند جدید',
      icon: 'add',
      iconTintClass: 'bg-indigo-500/12 text-indigo-700 dark:bg-indigo-400/18 dark:text-indigo-300',
      onClick: onOpenNewJournal,
    },
    ...(onOpenQuickCashflow
      ? [
          {
            id: 'quick-receipt',
            label: 'دریافت سریع',
            icon: 'arrow_downward',
            iconTintClass: 'bg-emerald-500/12 text-emerald-700 dark:bg-emerald-400/18 dark:text-emerald-300',
            onClick: () => onOpenQuickCashflow('receipt_from_party'),
          },
          {
            id: 'quick-payment',
            label: 'پرداخت سریع',
            icon: 'arrow_upward',
            iconTintClass: 'bg-rose-500/12 text-rose-700 dark:bg-rose-400/18 dark:text-rose-300',
            onClick: () => onOpenQuickCashflow('payment_to_party'),
          },
        ]
      : []),
    {
      id: 'cheques',
      label: 'چک صیادی',
      icon: 'payments',
      iconTintClass: 'bg-amber-500/14 text-amber-800 dark:bg-amber-400/18 dark:text-amber-300',
      onClick: () => onNavigateTab('assets'),
    },
    {
      id: 'inventory',
      label: 'انبار و کالا',
      icon: 'inventory_2',
      iconTintClass: 'bg-sky-500/12 text-sky-700 dark:bg-sky-400/18 dark:text-sky-300',
      onClick: () => onNavigateTab('inventory'),
    },
    {
      id: 'reconcile',
      label: 'مغایرت بانکی',
      icon: 'account_balance',
      iconTintClass: 'bg-slate-500/12 text-slate-700 dark:bg-slate-400/18 dark:text-slate-200',
      onClick: onOpenReconcile,
    },
    ...(onOpenQuickSearch
      ? [
          {
            id: 'search',
            label: 'جستجوی سریع',
            icon: 'search',
            iconTintClass: 'bg-slate-500/12 text-slate-700 dark:bg-slate-400/18 dark:text-slate-200',
            onClick: onOpenQuickSearch,
          },
        ]
      : []),
  ];

  return (
    <section
      aria-label="دسترسی سریع عملیات روزانه"
      className="flex items-center gap-2 overflow-x-auto no-scrollbar py-0.5 sm:flex-wrap"
    >
      {actions.map((item) =>
        item.isPrimary ? (
          <motion.button
            key={item.id}
            type="button"
            whileHover={allowed ? { y: -1.5, scale: 1.02 } : undefined}
            whileTap={allowed ? { scale: 0.96 } : undefined}
            transition={BH_TRANSITION_FAST}
            onClick={item.onClick}
            className="bh-btn-primary group inline-flex items-center gap-2 min-h-[38px] md:min-h-[34px] ps-1.5 pe-3.5 py-1 rounded-full text-[11.5px] font-bold cursor-pointer whitespace-nowrap shrink-0"
          >
            <span
              className={`w-6 h-6 rounded-full flex items-center justify-center shrink-0 transition-transform duration-150 group-hover:scale-105 ${item.iconTintClass}`}
            >
              <Icon name={item.icon} className="w-[14px] h-[14px]" aria-hidden="true" />
            </span>
            <span>{item.label}</span>
          </motion.button>
        ) : (
          <motion.button
            key={item.id}
            type="button"
            whileHover={allowed ? { y: -1.5, scale: 1.02 } : undefined}
            whileTap={allowed ? { scale: 0.96 } : undefined}
            transition={BH_TRANSITION_FAST}
            onClick={item.onClick}
            className="bh-quick-action-pill group inline-flex items-center gap-2 min-h-[38px] md:min-h-[34px] ps-1.5 pe-3 py-1 rounded-full border text-[11.5px] font-semibold cursor-pointer whitespace-nowrap shrink-0"
          >
            <span
              className={`w-6 h-6 rounded-full flex items-center justify-center shrink-0 transition-transform duration-150 group-hover:scale-105 ${item.iconTintClass}`}
            >
              <Icon name={item.icon} className="w-[13.5px] h-[13.5px]" aria-hidden="true" />
            </span>
            <span>{item.label}</span>
          </motion.button>
        )
      )}
    </section>
  );
};
