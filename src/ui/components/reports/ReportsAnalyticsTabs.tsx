import React from 'react';
import { formatMoney, toPersianDigits } from '../../../core/domain/accountingData';
import type { CurrencyUnit, InvoiceRecord, PartyRecord } from '../../../core/domain/types';

export interface AbcRowItem {
  sku: string;
  productName: string;
  revenueIrr: number;
  sharePct: number;
  cumulativePct: number;
  abcClass: 'A' | 'B' | 'C';
}

interface CommissionsTabProps {
  parties: PartyRecord[];
  filteredInvoices: InvoiceRecord[];
  currencyUnit: CurrencyUnit;
  onSettleCommission?: (payload: {
    brokerName: string;
    amountIrr: number;
    ratePct: number;
  }) => void;
}

export const ReportsCommissionsTab: React.FC<CommissionsTabProps> = ({
  parties,
  filteredInvoices,
  currencyUnit,
  onSettleCommission,
}) => {
  const brokers = parties.filter((p) => p.partyType === 'broker');
  const totalAssigned = filteredInvoices
    .filter((i) => i.invoiceType === 'sale' && i.status !== 'ابطال‌شده')
    .reduce((s, i) => s + i.amount, 0);

  return (
    <>
      <div className="md:hidden space-y-2.5">
        {brokers.map((b) => {
          const rate = b.commissionRate ?? 1.5;
          const commissionIrr = Math.round((totalAssigned * rate) / 100);
          return (
            <div key={b.id} className="bh-mobile-card">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="font-bold text-[13px] truncate">{b.name}</div>
                  <div className="text-[11px] font-mono text-light-on-surface-variant">{b.code}</div>
                </div>
                <span className="shrink-0 px-2 py-0.5 rounded-full bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant text-[11px] font-bold tabular-nums">
                  نرخ {toPersianDigits(rate)}٪
                </span>
              </div>
              <div className="grid grid-cols-2 gap-2 text-[11.5px] pt-1 border-t border-light-outline-variant/60 dark:border-dark-outline-variant/60">
                <div>
                  <div className="text-[11px] text-light-on-surface-variant">فروش منتسب</div>
                  <div className="font-semibold tabular-nums sensitive-money">
                    {formatMoney(totalAssigned, currencyUnit, false)}
                  </div>
                </div>
                <div className="text-end">
                  <div className="text-[11px] text-light-on-surface-variant">پورسانت قابل پرداخت</div>
                  <div className="font-bold text-success tabular-nums sensitive-money">
                    {formatMoney(commissionIrr, currencyUnit)}
                  </div>
                </div>
              </div>
              {onSettleCommission && (
                <button
                  type="button"
                  disabled={commissionIrr <= 0}
                  onClick={() =>
                    onSettleCommission({
                      brokerName: b.name,
                      amountIrr: commissionIrr,
                      ratePct: rate,
                    })
                  }
                  className="w-full h-9 rounded-lg bg-indigo-600 text-white text-[11.5px] font-semibold cursor-pointer disabled:opacity-40"
                >
                  ثبت سند تسویه پورسانت
                </button>
              )}
            </div>
          );
        })}
      </div>
      <div className="hidden md:block overflow-x-auto max-h-[62vh] bh-table-sticky-head">
        <table className="w-full min-w-[540px] text-right border-collapse text-[12px]">
          <thead>
            <tr className="border-b border-light-outline-variant text-light-on-surface-variant">
              <th className="py-2 px-2">کد کارگزار / بازاریاب</th>
              <th className="py-2 px-2">نام</th>
              <th className="py-2 px-2 text-end">نرخ پورسانت</th>
              <th className="py-2 px-2 text-end">فروش منتسب</th>
              <th className="py-2 px-2 text-end">پورسانت قابل پرداخت</th>
              {onSettleCommission && <th className="py-2 px-2 text-center">تسویه حسابداری</th>}
            </tr>
          </thead>
          <tbody className="divide-y divide-light-outline-variant">
            {brokers.map((b) => {
              const rate = b.commissionRate ?? 1.5;
              const commissionIrr = Math.round((totalAssigned * rate) / 100);
              return (
                <tr key={b.id}>
                  <td className="py-2 px-2 font-mono">{b.code}</td>
                  <td className="py-2 px-2 font-semibold">{b.name}</td>
                  <td className="py-2 px-2 text-end">{toPersianDigits(rate)}٪</td>
                  <td className="py-2 px-2 text-end sensitive-money">
                    {formatMoney(totalAssigned, currencyUnit, false)}
                  </td>
                  <td className="py-2 px-2 text-end font-bold text-success sensitive-money">
                    {formatMoney(commissionIrr, currencyUnit)}
                  </td>
                  {onSettleCommission && (
                    <td className="py-2 px-2 text-center">
                      <button
                        type="button"
                        disabled={commissionIrr <= 0}
                        onClick={() =>
                          onSettleCommission({
                            brokerName: b.name,
                            amountIrr: commissionIrr,
                            ratePct: rate,
                          })
                        }
                        className="px-2.5 py-1 rounded-lg bg-indigo-600 text-white text-[11px] font-semibold cursor-pointer disabled:opacity-40 whitespace-nowrap min-h-[32px]"
                      >
                        ثبت سند تسویه پورسانت
                      </button>
                    </td>
                  )}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </>
  );
};

interface AbcTabProps {
  abcRows: AbcRowItem[];
  currencyUnit: CurrencyUnit;
}

export const ReportsAbcAnalysisTab: React.FC<AbcTabProps> = ({ abcRows, currencyUnit }) => (
  <>
    <div className="md:hidden space-y-2.5">
      {abcRows.map((r) => (
        <div key={r.sku} className="bh-mobile-card">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <div className="font-bold text-[13px] truncate">{r.productName}</div>
              <div className="text-[11px] font-mono text-light-on-surface-variant">{r.sku}</div>
            </div>
            <span
              className={`shrink-0 px-2 py-0.5 rounded-full font-bold text-[11px] ${
                r.abcClass === 'A'
                  ? 'bg-success-container text-on-success-container'
                  : r.abcClass === 'B'
                  ? 'bg-warning-container text-on-warning-container'
                  : 'bg-light-surface-container'
              }`}
            >
              کلاس {r.abcClass}
            </span>
          </div>
          <div className="flex items-center justify-between gap-2 text-[11.5px] pt-1 border-t border-light-outline-variant/60 dark:border-dark-outline-variant/60 tabular-nums">
            <span className="text-light-on-surface-variant">
              سهم: {toPersianDigits(r.sharePct)}٪ (انباشته: {toPersianDigits(r.cumulativePct)}٪)
            </span>
            <span className="font-bold sensitive-money">
              {formatMoney(r.revenueIrr, currencyUnit, false)}
            </span>
          </div>
        </div>
      ))}
    </div>
    <div className="hidden md:block overflow-x-auto max-h-[62vh] bh-table-sticky-head">
      <table className="w-full min-w-[540px] text-right border-collapse text-[12px]">
        <thead>
          <tr className="border-b border-light-outline-variant text-light-on-surface-variant">
            <th className="py-2 px-2">کد SKU</th>
            <th className="py-2 px-2">نام کالا</th>
            <th className="py-2 px-2 text-end">فروش تجمعی</th>
            <th className="py-2 px-2 text-end">سهم از فروش</th>
            <th className="py-2 px-2 text-center">کلاس پارتو (ABC)</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-light-outline-variant">
          {abcRows.map((r) => (
            <tr key={r.sku}>
              <td className="py-2 px-2 font-mono">{r.sku}</td>
              <td className="py-2 px-2 font-semibold">{r.productName}</td>
              <td className="py-2 px-2 text-end sensitive-money">
                {formatMoney(r.revenueIrr, currencyUnit, false)}
              </td>
              <td className="py-2 px-2 text-end tabular-nums">
                {toPersianDigits(r.sharePct)}٪ (انباشته: {toPersianDigits(r.cumulativePct)}٪)
              </td>
              <td className="py-2 px-2 text-center">
                <span
                  className={`px-2 py-0.5 rounded-full font-bold text-[11px] ${
                    r.abcClass === 'A'
                      ? 'bg-success-container text-on-success-container'
                      : r.abcClass === 'B'
                      ? 'bg-warning-container text-on-warning-container'
                      : 'bg-light-surface-container'
                  }`}
                >
                  کلاس {r.abcClass}
                </span>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  </>
);
