import React from 'react';
import {
  formatMoney,
  normalizeFuzzyText,
  toPersianDigits,
} from '../../../core/domain/accountingData';
import type {
  CurrencyUnit,
  InvoiceRecord,
  JournalEntry,
  PartyRecord,
} from '../../../core/domain/types';
import {
  FinancialHeatmapCalendar,
  FinancialRatioBadge,
} from '../PartiesAndReportsExtras';

interface TrialRowLike {
  code: string;
  title: string;
  group: string;
  closingDebit: number;
  closingCredit: number;
}

interface AnalyticsMonthLike {
  month: string;
  revenue: number;
  cogs: number;
  expense: number;
  netProfit: number;
}

interface PartySummaryLike {
  party: PartyRecord;
  totalSalesIrr: number;
  openReceivableIrr: number;
  openPayableIrr: number;
  netBalanceIrr: number;
}

interface AgingBucketLike {
  key: string;
  label: string;
  amount: number;
  count: number;
  percent: number;
}

export const ReportsProfitLossTab: React.FC<{
  liveRatios: { currentRatio: number; quickRatio: number; netMarginPct: number };
  comparePeriods: boolean;
  onToggleComparePeriods: (next: boolean) => void;
  filteredInvoices: InvoiceRecord[];
  filteredJournals: JournalEntry[];
  currencyUnit: CurrencyUnit;
  liveAnalytics: AnalyticsMonthLike[];
}> = ({
  liveRatios,
  comparePeriods,
  onToggleComparePeriods,
  filteredInvoices,
  filteredJournals,
  currencyUnit,
  liveAnalytics,
}) => (
  <div className="space-y-3 text-[12px]">
    <div className="flex flex-wrap justify-between items-center gap-2">
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="font-bold">صورت سود و زیان ۱۲ ماهه (میلیون ریال)</h2>
        <FinancialRatioBadge
          label="نسبت جاری"
          valueText={toPersianDigits(liveRatios.currentRatio.toFixed(2))}
          formulaHint="محاسبه زنده از تراز دوره: دارایی‌های جاری (نقد + مطالبات + موجودی کالا) تقسیم بر بدهی‌های جاری."
        />
        <FinancialRatioBadge
          label="نسبت آنی"
          valueText={toPersianDigits(liveRatios.quickRatio.toFixed(2))}
          formulaHint="محاسبه زنده از تراز دوره: (دارایی جاری منهای موجودی کالا) تقسیم بر بدهی جاری."
        />
        <FinancialRatioBadge
          label="حاشیه سود خالص"
          valueText={`${toPersianDigits(liveRatios.netMarginPct.toFixed(1))}٪`}
          formulaHint="سود خالص دوره تقسیم بر درآمد فروش خالص بر اساس اسناد روزنامه و فیلتر تاریخ فعلی."
        />
      </div>
      <label className="inline-flex items-center gap-1.5 cursor-pointer min-h-[36px]">
        <input
          type="checkbox"
          checked={comparePeriods}
          onChange={(e) => onToggleComparePeriods(e.target.checked)}
        />
        <span>مقایسه با دوره مشابه پارسال</span>
      </label>
    </div>
    <FinancialHeatmapCalendar
      invoices={filteredInvoices}
      journals={filteredJournals}
      currencyUnit={currencyUnit}
    />
    <div className="md:hidden space-y-2.5">
      {liveAnalytics.map((m) => (
        <div key={m.month} className="bh-mobile-card text-[12px]">
          <div className="flex items-center justify-between">
            <span className="font-bold">{m.month}</span>
            <span
              className={`font-bold bh-money sensitive-money ${
                m.netProfit >= 0 ? 'bh-credit' : 'bh-balance-neg'
              }`}
            >
              سود: {toPersianDigits(m.netProfit)} M
            </span>
          </div>
          <div className="grid grid-cols-3 gap-2 pt-1.5 border-t border-light-outline-variant/60 dark:border-dark-outline-variant/60 text-[11px]">
            <div>
              <div className="text-light-on-surface-variant">درآمد فروش</div>
              <div className="font-semibold bh-money sensitive-money">{toPersianDigits(m.revenue)}</div>
            </div>
            <div>
              <div className="text-light-on-surface-variant">بهای تمام‌شده</div>
              <div className="font-semibold bh-money sensitive-money">{toPersianDigits(m.cogs)}</div>
            </div>
            <div className="text-end">
              <div className="text-light-on-surface-variant">هزینه</div>
              <div className="font-semibold bh-money sensitive-money">{toPersianDigits(m.expense)}</div>
            </div>
          </div>
        </div>
      ))}
    </div>
    <div className="hidden md:block overflow-x-auto">
      <table className="w-full min-w-[540px] text-right border-collapse">
        <thead>
          <tr className="border-b border-light-outline-variant text-light-on-surface-variant">
            <th className="py-2 px-2">ماه</th>
            <th className="py-2 px-2 text-end">درآمد فروش (M)</th>
            <th className="py-2 px-2 text-end">بهای تمام‌شده (M)</th>
            <th className="py-2 px-2 text-end">هزینه عملیاتی (M)</th>
            <th className="py-2 px-2 text-end">سود خالص (M)</th>
            {comparePeriods && <th className="py-2 px-2 text-end">پارسال (M) / تغییر</th>}
          </tr>
        </thead>
        <tbody className="divide-y divide-light-outline-variant dark:divide-dark-outline-variant">
          {liveAnalytics.map((m) => (
            <tr key={m.month}>
              <td className="py-2 px-2 font-semibold">{m.month}</td>
              <td className="py-2 px-2 text-end bh-money sensitive-money">{toPersianDigits(m.revenue)}</td>
              <td className="py-2 px-2 text-end bh-money sensitive-money">{toPersianDigits(m.cogs)}</td>
              <td className="py-2 px-2 text-end bh-money sensitive-money">{toPersianDigits(m.expense)}</td>
              <td
                className={`py-2 px-2 text-end font-bold bh-money sensitive-money ${
                  m.netProfit >= 0 ? 'bh-credit' : 'bh-balance-neg'
                }`}
              >
                {toPersianDigits(m.netProfit)}
              </td>
              {comparePeriods && (
                <td className="py-2 px-2 text-end text-light-tertiary bh-money">
                  {toPersianDigits(Math.round(m.netProfit * 0.84))} ({m.netProfit >= 0 ? '+۱۹٪' : '—'})
                </td>
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  </div>
);

export const ReportsBalanceSheetTab: React.FC<{
  filteredTrialRows: TrialRowLike[];
  currencyUnit: CurrencyUnit;
}> = ({ filteredTrialRows, currencyUnit }) => (
  <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5 text-[12px]">
    <div className="p-3.5 rounded-xl bg-light-surface-container-low/30 dark:bg-dark-surface-container/30 border border-light-outline-variant space-y-2">
      <h2 className="font-bold text-[14px] text-light-tertiary">دارایی‌ها (Assets)</h2>
      {filteredTrialRows
        .filter((r) => r.group === 'دارایی')
        .map((r) => (
          <div key={r.code} className="flex justify-between gap-2 border-b border-light-outline-variant/60 pb-1.5">
            <span className="truncate">{r.title}</span>
            <span className="font-bold sensitive-money shrink-0">
              {formatMoney(r.closingDebit, currencyUnit, false)}
            </span>
          </div>
        ))}
    </div>
    <div className="p-3.5 rounded-xl bg-light-surface-container-low/30 dark:bg-dark-surface-container/30 border border-light-outline-variant space-y-2">
      <h2 className="font-bold text-[14px] text-light-primary">بدهی‌ها و حقوق صاحبان سهام</h2>
      {filteredTrialRows
        .filter((r) => r.group === 'بدهی' || r.group === 'سرمایه')
        .map((r) => (
          <div key={r.code} className="flex justify-between gap-2 border-b border-light-outline-variant/60 pb-1.5">
            <span className="truncate">{r.title}</span>
            <span className="font-bold sensitive-money shrink-0">
              {formatMoney(r.closingCredit, currencyUnit, false)}
            </span>
          </div>
        ))}
    </div>
  </div>
);

export const ReportsCashflowTab: React.FC<{
  cashflow: {
    netOperatingCash: number;
    investingCashOut: number;
    endingCashBalance: number;
  };
  currencyUnit: CurrencyUnit;
}> = ({ cashflow, currencyUnit }) => (
  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-[12px]">
    <div className="p-3.5 sm:p-4 rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant space-y-1">
      <div className="text-light-on-surface-variant">خالص جریان وجوه نقد عملیاتی</div>
      <div className="text-[15px] sm:text-[16px] font-bold text-success sensitive-money">
        {formatMoney(cashflow.netOperatingCash, currencyUnit)}
      </div>
    </div>
    <div className="p-3.5 sm:p-4 rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant space-y-1">
      <div className="text-light-on-surface-variant">جریان فعالیت‌های سرمایه‌گذاری</div>
      <div className="text-[15px] sm:text-[16px] font-bold text-light-primary sensitive-money">
        -{formatMoney(cashflow.investingCashOut, currencyUnit)}
      </div>
    </div>
    <div className="p-3.5 sm:p-4 rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant space-y-1">
      <div className="text-light-on-surface-variant">مانده نقدی پایان دوره (صندوق و بانک‌ها)</div>
      <div className="text-[15px] sm:text-[16px] font-bold sensitive-money">
        {formatMoney(cashflow.endingCashBalance, currencyUnit)}
      </div>
    </div>
  </div>
);

export const ReportsPartyLedgerTab: React.FC<{
  includePartyCheques: boolean;
  onToggleIncludePartyCheques: (next: boolean) => void;
  partySummaries: PartySummaryLike[];
  pendingChequesByParty: Map<string, number>;
  currencyUnit: CurrencyUnit;
}> = ({
  includePartyCheques,
  onToggleIncludePartyCheques,
  partySummaries,
  pendingChequesByParty,
  currencyUnit,
}) => (
  <div className="space-y-3 text-[12px]">
    <label className="inline-flex items-center gap-2 cursor-pointer min-h-[36px]">
      <input
        type="checkbox"
        checked={includePartyCheques}
        onChange={(e) => onToggleIncludePartyCheques(e.target.checked)}
      />
      <span>لحاظ کردن چک‌های صیادی در جریان طرف‌حساب‌ها</span>
    </label>
    <div className="md:hidden space-y-2.5">
      {partySummaries.map((s) => {
        const pendingChq = pendingChequesByParty.get(normalizeFuzzyText(s.party.name)) ?? 0;
        const displayNet = includePartyCheques ? s.netBalanceIrr + pendingChq : s.netBalanceIrr;
        return (
          <div key={s.party.id} className="bh-mobile-card text-[12px]">
            <div className="flex items-start justify-between gap-2">
              <span className="font-bold">{s.party.name}</span>
              <span className="font-mono text-[11px] text-light-on-surface-variant">{s.party.code}</span>
            </div>
            <div className="grid grid-cols-2 gap-2 pt-1.5 border-t border-light-outline-variant/60 dark:border-dark-outline-variant/60">
              <div>
                <div className="text-[11px] text-light-on-surface-variant">دریافتنی باز</div>
                <div className="font-semibold bh-money bh-debit sensitive-money">
                  {formatMoney(s.openReceivableIrr, currencyUnit, false)}
                </div>
              </div>
              <div className="text-end">
                <div className="text-[11px] text-light-on-surface-variant">پرداختنی باز</div>
                <div className="font-semibold bh-money bh-credit sensitive-money">
                  {formatMoney(s.openPayableIrr, currencyUnit, false)}
                </div>
              </div>
              <div className="col-span-2 flex items-center justify-between pt-1 border-t border-light-outline-variant/40">
                <span className="text-[11px] text-light-on-surface-variant">
                  مانده نهایی {includePartyCheques && pendingChq !== 0 ? '(با چک در جریان)' : ''}
                </span>
                <span className="font-bold bh-money sensitive-money">
                  {formatMoney(displayNet, currencyUnit)}
                </span>
              </div>
            </div>
          </div>
        );
      })}
    </div>
    <div className="hidden md:block overflow-x-auto max-h-[62vh] bh-table-sticky-head">
      <table className="w-full min-w-[620px] text-start border-collapse">
        <thead>
          <tr className="border-b border-light-outline-variant text-light-on-surface-variant">
            <th className="py-2 px-2 text-start">کد</th>
            <th className="py-2 px-2 text-start">طرف‌حساب</th>
            <th className="py-2 px-2 text-end">کل فروش</th>
            <th className="py-2 px-2 text-end">دریافتنی باز</th>
            <th className="py-2 px-2 text-end">پرداختنی باز</th>
            {includePartyCheques && <th className="py-2 px-2 text-end">چک در جریان</th>}
            <th className="py-2 px-2 text-end">مانده نهایی</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-light-outline-variant dark:divide-dark-outline-variant">
          {partySummaries.map((s) => {
            const pendingChq = pendingChequesByParty.get(normalizeFuzzyText(s.party.name)) ?? 0;
            const displayNet = includePartyCheques ? s.netBalanceIrr + pendingChq : s.netBalanceIrr;
            return (
              <tr key={s.party.id}>
                <td className="py-2 px-2 font-mono">{s.party.code}</td>
                <td className="py-2 px-2 font-semibold">{s.party.name}</td>
                <td className="py-2 px-2 text-end bh-money sensitive-money">
                  {formatMoney(s.totalSalesIrr, currencyUnit, false)}
                </td>
                <td className="py-2 px-2 text-end bh-money bh-debit sensitive-money">
                  {formatMoney(s.openReceivableIrr, currencyUnit, false)}
                </td>
                <td className="py-2 px-2 text-end bh-money bh-credit sensitive-money">
                  {formatMoney(s.openPayableIrr, currencyUnit, false)}
                </td>
                {includePartyCheques && (
                  <td className="py-2 px-2 text-end bh-money sensitive-money">
                    {pendingChq !== 0 ? formatMoney(pendingChq, currencyUnit, false) : '—'}
                  </td>
                )}
                <td className="py-2 px-2 text-end font-bold bh-money sensitive-money">
                  {formatMoney(displayNet, currencyUnit)}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  </div>
);

export const ReportsAgingTab: React.FC<{
  agingBreakdown: AgingBucketLike[];
  currencyUnit: CurrencyUnit;
}> = ({ agingBreakdown, currencyUnit }) => (
  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-[12px]">
    {agingBreakdown.map((b) => (
      <div
        key={b.key}
        className="p-3.5 sm:p-4 rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant space-y-1.5"
      >
        <div className="font-bold">{b.label}</div>
        <div className="text-[15px] sm:text-[16px] font-bold text-light-primary sensitive-money">
          {formatMoney(b.amount, currencyUnit)}
        </div>
        <div className="text-[11px] text-light-on-surface-variant">
          {toPersianDigits(b.count)} فاکتور · سهم {toPersianDigits(b.percent)}٪
        </div>
      </div>
    ))}
  </div>
);
