import React from 'react';
import {
  formatMoney,
  INVOICE_TYPE_LABELS,
  toPersianDigits,
} from '../../../core/domain/accountingData';
import type {
  AgingBucketKey,
  CurrencyUnit,
  InvoiceType,
} from '../../../core/domain/types';

interface AgingBucketItem {
  key: AgingBucketKey;
  label: string;
  count: number;
  amount: number;
}

interface InvoiceAgingStripProps {
  agingBreakdown: AgingBucketItem[];
  agingBucket: AgingBucketKey;
  onSelectAgingBucket: (bucket: AgingBucketKey) => void;
  invoiceTypes: ('all' | InvoiceType)[];
  filterType: 'all' | InvoiceType;
  onSelectFilterType: (type: 'all' | InvoiceType) => void;
  currencyUnit: CurrencyUnit;
}

export const InvoiceAgingStrip: React.FC<InvoiceAgingStripProps> = ({
  agingBreakdown,
  agingBucket,
  onSelectAgingBucket,
  invoiceTypes,
  filterType,
  onSelectFilterType,
  currencyUnit,
}) => (
  <>
    <div className="grid grid-cols-2 lg:grid-cols-4 gap-2 pt-2 border-t border-light-outline-variant dark:border-dark-outline-variant">
      {agingBreakdown.map((b) => {
        const active = agingBucket === b.key;
        return (
          <button
            key={b.key}
            type="button"
            onClick={() => onSelectAgingBucket(active ? 'all' : b.key)}
            className={`text-right rounded-xl p-2.5 sm:p-3 border transition-all cursor-pointer min-h-[56px] ${
              active
                ? 'bg-light-primary/10 dark:bg-dark-primary-container/25 border-light-primary'
                : 'bg-light-surface-container-low/55 dark:bg-dark-surface-container-low/65 border-light-outline-variant dark:border-dark-outline-variant hover:border-light-primary/40'
            }`}
          >
            <div className="flex items-center justify-between gap-1 text-[11px] mb-1">
              <span className="font-semibold truncate">{b.label}</span>
              <span className="font-bold tabular-nums shrink-0">
                {toPersianDigits(b.count)} سند
              </span>
            </div>
            <div className="text-[12px] font-bold tabular-nums sensitive-money">
              {formatMoney(b.amount, currencyUnit)}
            </div>
          </button>
        );
      })}
    </div>

    <div className="pt-2 border-t border-light-outline-variant dark:border-dark-outline-variant">
      <div className="flex items-center gap-1.5 overflow-x-auto p-1 rounded-full bg-light-surface-container-low/65 dark:bg-dark-surface-container/65 border border-light-outline-variant/55 dark:border-dark-outline-variant/55 no-scrollbar">
        {invoiceTypes.map((tp) => {
          const active = filterType === tp;
          return (
            <button
              key={tp}
              type="button"
              onClick={() => onSelectFilterType(tp)}
              className={`min-h-[34px] px-3 py-1 rounded-full text-[11px] font-semibold whitespace-nowrap shrink-0 cursor-pointer ${
                active
                  ? 'bg-light-primary dark:bg-dark-primary-container text-white'
                  : 'bg-light-surface-container-low dark:bg-dark-surface-container text-light-on-surface-variant dark:text-dark-on-surface-variant'
              }`}
            >
              {tp === 'all' ? 'همه فاکتورها' : INVOICE_TYPE_LABELS[tp]}
            </button>
          );
        })}
      </div>
    </div>
  </>
);
