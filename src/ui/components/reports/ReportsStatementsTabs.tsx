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
import type {
  ConsolidatedTrialBalanceResult,
  IndirectCashFlowStatement,
} from '../../../core/services/enterpriseParityChecks';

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

import type {
  FinancialStatementsFromGL,
  SubsidiaryReconciliationReport,
} from '../../../core/services/enterpriseParityChecks';

export const ReportsProfitLossTab: React.FC<{
  liveRatios: { currentRatio: number; quickRatio: number; netMarginPct: number };
  comparePeriods: boolean;
  onToggleComparePeriods: (next: boolean) => void;
  filteredInvoices: InvoiceRecord[];
  filteredJournals: JournalEntry[];
  currencyUnit: CurrencyUnit;
  liveAnalytics: AnalyticsMonthLike[];
  glStatements?: FinancialStatementsFromGL;
}> = ({
  liveRatios,
  comparePeriods,
  onToggleComparePeriods,
  filteredInvoices,
  filteredJournals,
  currencyUnit,
  liveAnalytics,
  glStatements,
}) => (
  <div className="space-y-3 text-[12px]">
    <div className="flex flex-wrap justify-between items-center gap-2">
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="font-bold">
          صورت سود و زیان ۱۲ ماهه (میلیون ریال)
        </h2>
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
    {glStatements && (
      <div className="bh-surface-inset overflow-hidden">
        <div className="px-4 py-2.5 border-b border-light-outline-variant/60 dark:border-dark-outline-variant/60 flex flex-wrap items-center justify-between gap-2">
          <span className="font-bold text-[12.5px]">صورت سود و زیان رسمی (مبتنی بر دفتر کل)</span>
          <span className="text-[11px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
            ارقام بر حسب {currencyUnit === 'IRT' ? 'تومان' : 'ریال'}
          </span>
        </div>
        <div className="grid grid-cols-2 md:grid-cols-4 divide-y md:divide-y-0 md:divide-x md:divide-x-reverse divide-light-outline-variant/55 dark:divide-dark-outline-variant/55">
          <div className="p-3.5 space-y-0.5">
            <div className="text-[11px] text-light-on-surface-variant">درآمد فروش ناخالص</div>
            <div className="text-[13.5px] font-bold bh-money sensitive-money">
              {formatMoney(glStatements.profitAndLoss.grossRevenueIrr, currencyUnit)}
            </div>
          </div>
          <div className="p-3.5 space-y-0.5">
            <div className="text-[11px] text-light-on-surface-variant">برگشت از فروش</div>
            <div className="text-[13.5px] font-bold bh-money sensitive-money text-amber-700 dark:text-amber-300">
              {formatMoney(glStatements.profitAndLoss.salesReturnsIrr, currencyUnit)}
            </div>
          </div>
          <div className="p-3.5 space-y-0.5">
            <div className="text-[11px] text-light-on-surface-variant">درآمد خالص (GL)</div>
            <div className="text-[13.5px] font-bold bh-money sensitive-money">
              {formatMoney(glStatements.profitAndLoss.netRevenueIrr, currencyUnit)}
            </div>
          </div>
          <div className="p-3.5 space-y-0.5">
            <div className="text-[11px] text-light-on-surface-variant">بهای تمام‌شده (COGS)</div>
            <div className="text-[13.5px] font-bold bh-money sensitive-money">
              {formatMoney(glStatements.profitAndLoss.cogsIrr, currencyUnit)}
            </div>
          </div>
        </div>
        <div className="grid grid-cols-2 md:grid-cols-4 border-t border-light-outline-variant/55 dark:border-dark-outline-variant/55 divide-y md:divide-y-0 md:divide-x md:divide-x-reverse divide-light-outline-variant/55 dark:divide-dark-outline-variant/55">
          <div className="p-3.5 space-y-0.5">
            <div className="text-[11px] text-light-on-surface-variant">سود ناخالص</div>
            <div className={`text-[13.5px] font-bold bh-money sensitive-money ${glStatements.profitAndLoss.grossProfitIrr >= 0 ? 'bh-credit' : 'bh-balance-neg'}`}>
              {formatMoney(glStatements.profitAndLoss.grossProfitIrr, currencyUnit)}
            </div>
          </div>
          <div className="p-3.5 space-y-0.5">
            <div className="text-[11px] text-light-on-surface-variant">هزینه‌های عملیاتی (GL)</div>
            <div className="text-[13.5px] font-bold bh-money sensitive-money">
              {formatMoney(glStatements.profitAndLoss.operatingExpensesIrr, currencyUnit)}
            </div>
          </div>
          <div className="col-span-2 p-3.5 flex items-center justify-between gap-3 bg-light-surface-container-lowest/55 dark:bg-dark-surface-container-low/45">
            <span className="text-[11.5px] font-semibold text-light-on-surface-variant">سود / زیان خالص دوره (دفتر کل)</span>
            <span className={`text-[15.5px] font-bold bh-money sensitive-money ${glStatements.profitAndLoss.netIncomeIrr >= 0 ? 'bh-credit' : 'bh-balance-neg'}`}>
              {formatMoney(glStatements.profitAndLoss.netIncomeIrr, currencyUnit)}
            </span>
          </div>
        </div>
      </div>
    )}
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
            {comparePeriods && <th className="py-2 px-2 text-end">وضعیت سال قبل</th>}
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
                <td className="py-2 px-2 text-end text-light-on-surface-variant text-[11px]">
                  داده سال قبل ثبت نشده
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
  glStatements?: FinancialStatementsFromGL;
  subReconciliation?: SubsidiaryReconciliationReport;
}> = ({ filteredTrialRows, currencyUnit, glStatements, subReconciliation }) => (
  <div className="space-y-3 text-[12px]">
    {glStatements && (
      <div className="space-y-3">
        <div className="bh-surface-inset grid grid-cols-1 sm:grid-cols-3 divide-y sm:divide-y-0 sm:divide-x sm:divide-x-reverse divide-light-outline-variant/60 dark:divide-dark-outline-variant/60">
          <div className="p-3.5 space-y-0.5">
            <div className="text-[11px] text-light-on-surface-variant">جمع کل دارایی‌ها (دفتر کل)</div>
            <div className="font-bold text-[15px] bh-money sensitive-money text-light-tertiary">
              {formatMoney(glStatements.balanceSheet.totalAssetsIrr, currencyUnit)}
            </div>
            <div className="text-[10.5px] text-light-on-surface-variant sensitive-money">
              جاری: {formatMoney(glStatements.balanceSheet.currentAssetsIrr, currencyUnit, false)} · غیرجاری: {formatMoney(glStatements.balanceSheet.nonCurrentAssetsIrr, currencyUnit, false)}
            </div>
          </div>
          <div className="p-3.5 space-y-0.5">
            <div className="text-[11px] text-light-on-surface-variant">بدهی + سرمایه + سود دوره</div>
            <div className="font-bold text-[15px] bh-money sensitive-money text-light-primary">
              {formatMoney(
                glStatements.balanceSheet.totalLiabilitiesIrr +
                  glStatements.balanceSheet.totalEquityWithIncomeIrr,
                currencyUnit
              )}
            </div>
            <div className="text-[10.5px] text-light-on-surface-variant sensitive-money">
              بدهی جاری: {formatMoney(glStatements.balanceSheet.currentLiabilitiesIrr, currencyUnit, false)} · غیرجاری: {formatMoney(glStatements.balanceSheet.nonCurrentLiabilitiesIrr, currencyUnit, false)} · حقوق صاحبان سهام: {formatMoney(glStatements.balanceSheet.equityBeforeIncomeIrr, currencyUnit, false)}
            </div>
          </div>
          <div className="p-3.5 space-y-0.5">
            <div className="text-[11px] text-light-on-surface-variant">کنترل معادله حسابداری و معین</div>
            <div className={`font-bold text-[13px] ${glStatements.balanceSheet.isBalanced ? 'text-emerald-700 dark:text-emerald-400' : 'text-rose-700 dark:text-rose-400'}`}>
              {glStatements.balanceSheet.isBalanced
                ? 'ترازنامه کاملاً متوازن است'
                : `مغایرت ترازنامه: ${formatMoney(glStatements.balanceSheet.differenceIrr, currencyUnit)}`}
            </div>
            {subReconciliation && (
              <div className={`text-[10.5px] ${subReconciliation.isReconciled ? 'text-emerald-700 dark:text-emerald-400' : 'text-amber-700 dark:text-amber-400'}`}>
                {subReconciliation.isReconciled
                  ? `معین اشخاص با کل ${toPersianDigits(subReconciliation.arControlCode)} و ${toPersianDigits(subReconciliation.apControlCode)} منطبق است`
                  : 'مغایرت بین کل و معین اشخاص مشاهده شد'}
              </div>
            )}
          </div>
        </div>
        {subReconciliation && (
          <div className="bh-surface-inset overflow-hidden">
            <div className="px-4 py-2.5 border-b border-light-outline-variant/60 dark:border-dark-outline-variant/60 flex flex-wrap items-center justify-between gap-2">
              <div className="font-bold text-[12px]">
                گزارش تطبیق حساب‌های کل و معین اشخاص ({toPersianDigits(subReconciliation.arControlCode)} / {toPersianDigits(subReconciliation.apControlCode)})
              </div>
              <span
                className={`text-[11px] font-bold ${
                  subReconciliation.isReconciled
                    ? 'text-emerald-700 dark:text-emerald-400'
                    : 'text-amber-700 dark:text-amber-300'
                }`}
              >
                {subReconciliation.isReconciled ? '● منطبق' : '● نیاز به بررسی'}
              </span>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-5 divide-y sm:divide-y-0 sm:divide-x sm:divide-x-reverse divide-light-outline-variant/55 dark:divide-dark-outline-variant/55 text-[11px]">
              <div className="p-3 space-y-0.5">
                <div className="text-light-on-surface-variant">کل دریافتنی ({toPersianDigits(subReconciliation.arControlCode)})</div>
                <div className="font-bold text-[12.5px] bh-money sensitive-money">{formatMoney(subReconciliation.arGlNetDebitIrr, currencyUnit, false)}</div>
              </div>
              <div className="p-3 space-y-0.5">
                <div className="text-light-on-surface-variant">کل پرداختنی ({toPersianDigits(subReconciliation.apControlCode)})</div>
                <div className="font-bold text-[12.5px] bh-money sensitive-money">{formatMoney(subReconciliation.apGlNetCreditIrr, currencyUnit, false)}</div>
              </div>
              <div className="p-3 space-y-0.5">
                <div className="text-light-on-surface-variant">خالص معین اشخاص</div>
                <div className="font-bold text-[12.5px] bh-money sensitive-money">{formatMoney(subReconciliation.partySubLedgerNetDebitIrr, currencyUnit, false)}</div>
              </div>
              <div className="p-3 space-y-0.5">
                <div className="text-light-on-surface-variant">دریافتنی بی‌نام</div>
                <div className={`font-bold text-[12.5px] bh-money sensitive-money ${subReconciliation.unassignedArIrr !== 0 ? 'text-amber-700 dark:text-amber-300' : ''}`}>
                  {formatMoney(subReconciliation.unassignedArIrr, currencyUnit, false)}
                </div>
              </div>
              <div className="p-3 space-y-0.5">
                <div className="text-light-on-surface-variant">پرداختنی بی‌نام</div>
                <div className={`font-bold text-[12.5px] bh-money sensitive-money ${subReconciliation.unassignedApIrr !== 0 ? 'text-amber-700 dark:text-amber-300' : ''}`}>
                  {formatMoney(subReconciliation.unassignedApIrr, currencyUnit, false)}
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    )}
    <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
      <div className="p-3.5 rounded-xl bg-light-surface-container-low/30 dark:bg-dark-surface-container/30 border border-light-outline-variant space-y-2">
        <h2 className="font-bold text-[14px] text-light-tertiary">دارایی‌ها (Assets)</h2>
        {filteredTrialRows
          .filter((r) => r.group === 'دارایی')
          .map((r) => (
            <div key={r.code} className="flex justify-between gap-2 border-b border-light-outline-variant/60 pb-1.5">
              <span className="truncate">{r.title}</span>
              <span className="font-bold sensitive-money shrink-0">
                {formatMoney(r.closingDebit - r.closingCredit, currencyUnit, false)}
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
                {formatMoney(r.closingCredit - r.closingDebit, currencyUnit, false)}
              </span>
            </div>
          ))}
        {glStatements && glStatements.balanceSheet.netIncomeIrr !== 0 && (
          <div className="flex justify-between gap-2 border-b border-light-outline-variant/60 pb-1.5 font-semibold text-light-primary">
            <span>سود (زیان) خالص دوره جاری</span>
            <span className="sensitive-money shrink-0">
              {formatMoney(glStatements.balanceSheet.netIncomeIrr, currencyUnit, false)}
            </span>
          </div>
        )}
      </div>
    </div>
  </div>
);

export const ReportsCashflowTab: React.FC<{
  cashflow: {
    openingCashBalance?: number;
    operatingCashIn?: number;
    operatingCashOut?: number;
    netOperatingCash: number;
    investingCashIn?: number;
    investingCashOut: number;
    netInvestingCash?: number;
    financingCashIn?: number;
    financingCashOut?: number;
    netFinancingCash?: number;
    netCashChange?: number;
    endingCashBalance: number;
    reconciliationDiffIrr?: number;
    isReconciled?: boolean;
  };
  indirectCashflow?: IndirectCashFlowStatement;
  currencyUnit: CurrencyUnit;
}> = ({ cashflow, indirectCashflow, currencyUnit }) => {
  const [method, setMethod] = React.useState<'direct' | 'indirect'>('direct');

  return (
    <div className="space-y-3 text-[12px]">
      {indirectCashflow && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="inline-flex rounded-xl border border-light-outline-variant bg-light-surface-container-low/60 dark:bg-dark-surface-container/60 p-0.5">
            <button
              type="button"
              onClick={() => setMethod('direct')}
              className={`px-3 py-1 rounded-lg text-[11.5px] font-semibold cursor-pointer transition ${
                method === 'direct'
                  ? 'bg-light-primary text-white shadow-sm'
                  : 'text-light-on-surface-variant hover:text-light-on-surface'
              }`}
            >
              روش مستقیم
            </button>
            <button
              type="button"
              onClick={() => setMethod('indirect')}
              className={`px-3 py-1 rounded-lg text-[11.5px] font-semibold cursor-pointer transition ${
                method === 'indirect'
                  ? 'bg-light-primary text-white shadow-sm'
                  : 'text-light-on-surface-variant hover:text-light-on-surface'
              }`}
            >
              روش غیرمستقیم (تطبیق سود تا نقد)
            </button>
          </div>
          <span className="text-[11px] text-light-on-surface-variant">
            مبتنی بر گردش واقعی دفتر کل (GL)
          </span>
        </div>
      )}

      {method === 'direct' || !indirectCashflow ? (
        <div className="bh-surface-inset grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x sm:divide-x-reverse divide-light-outline-variant/60 dark:divide-dark-outline-variant/60">
          <div className="p-4 space-y-1">
            <div className="text-[11px] text-light-on-surface-variant">خالص جریان نقد عملیاتی</div>
            <div className={`text-[16px] font-bold bh-money sensitive-money ${cashflow.netOperatingCash >= 0 ? 'text-emerald-700 dark:text-emerald-400' : 'text-rose-700 dark:text-rose-400'}`}>
              {formatMoney(cashflow.netOperatingCash, currencyUnit)}
            </div>
            {(cashflow.operatingCashIn !== undefined || cashflow.operatingCashOut !== undefined) && (
              <div className="text-[10.5px] text-light-on-surface-variant sensitive-money">
                ورود: {formatMoney(cashflow.operatingCashIn ?? 0, currencyUnit, false)} · خروج: {formatMoney(cashflow.operatingCashOut ?? 0, currencyUnit, false)}
              </div>
            )}
          </div>
          <div className="p-4 space-y-1">
            <div className="text-[11px] text-light-on-surface-variant">خالص جریان سرمایه‌گذاری</div>
            <div className="text-[16px] font-bold text-light-primary bh-money sensitive-money">
              {formatMoney(cashflow.netInvestingCash ?? -cashflow.investingCashOut, currencyUnit)}
            </div>
            <div className="text-[10.5px] text-light-on-surface-variant sensitive-money">
              ورود: {formatMoney(cashflow.investingCashIn ?? 0, currencyUnit, false)} · خروج: {formatMoney(cashflow.investingCashOut, currencyUnit, false)}
            </div>
          </div>
          <div className="p-4 space-y-1">
            <div className="text-[11px] text-light-on-surface-variant">خالص جریان تامین مالی</div>
            <div className="text-[16px] font-bold bh-money sensitive-money">
              {formatMoney(cashflow.netFinancingCash ?? cashflow.financingCashIn ?? 0, currencyUnit)}
            </div>
            <div className="text-[10.5px] text-light-on-surface-variant sensitive-money">
              ورود: {formatMoney(cashflow.financingCashIn ?? 0, currencyUnit, false)} · خروج: {formatMoney(cashflow.financingCashOut ?? 0, currencyUnit, false)}
            </div>
          </div>
          <div className="p-4 space-y-1 bg-light-surface-container-lowest/45 dark:bg-dark-surface-container-low/40">
            <div className="text-[11px] text-light-on-surface-variant">مانده نقدی پایان دوره (صندوق و بانک‌ها)</div>
            <div className="text-[16px] font-bold bh-money sensitive-money">
              {formatMoney(cashflow.endingCashBalance, currencyUnit)}
            </div>
            <div className="text-[10.5px] text-light-on-surface-variant sensitive-money">
              ابتدای دوره: {formatMoney(cashflow.openingCashBalance ?? 0, currencyUnit, false)} · تغییر خالص: {formatMoney(cashflow.netCashChange ?? 0, currencyUnit, false)}
            </div>
            {cashflow.isReconciled !== undefined && (
              <div className={`text-[10.5px] font-semibold ${cashflow.isReconciled ? 'text-emerald-700 dark:text-emerald-400' : 'text-amber-700 dark:text-amber-400'}`}>
                {cashflow.isReconciled
                  ? 'اول دوره + تغییرات = پایان دوره (منطبق)'
                  : `اختلاف تطبیق: ${formatMoney(cashflow.reconciliationDiffIrr ?? 0, currencyUnit)}`}
              </div>
            )}
          </div>
        </div>
      ) : (
        <div className="space-y-3">
          <div className="bh-surface-inset p-4 space-y-3">
            <div>
              <div className="text-[12px] font-bold mb-1.5 text-light-primary">
                ۱. فعالیت‌های عملیاتی (تعدیل سود خالص به جریان نقد)
              </div>
              <div className="divide-y divide-light-outline-variant/40 dark:divide-dark-outline-variant/40">
                {indirectCashflow.operatingItems.map((item) => (
                  <div key={item.id} className="flex items-center justify-between gap-2 py-1.5">
                    <span className="text-light-on-surface-variant">{item.label}</span>
                    <span className={`font-semibold bh-money sensitive-money ${item.amountIrr < 0 ? 'text-rose-700 dark:text-rose-400' : ''}`}>
                      {formatMoney(item.amountIrr, currencyUnit)}
                    </span>
                  </div>
                ))}
                <div className="flex items-center justify-between gap-2 pt-2 font-bold">
                  <span>خالص جریان نقد عملیاتی</span>
                  <span className={`bh-money sensitive-money ${indirectCashflow.netOperatingCashIrr >= 0 ? 'text-emerald-700 dark:text-emerald-400' : 'text-rose-700 dark:text-rose-400'}`}>
                    {formatMoney(indirectCashflow.netOperatingCashIrr, currencyUnit)}
                  </span>
                </div>
              </div>
            </div>

            <div className="border-t border-light-outline-variant/60 pt-2.5">
              <div className="text-[12px] font-bold mb-1.5 text-light-primary">
                ۲. فعالیت‌های سرمایه‌گذاری
              </div>
              {indirectCashflow.investingItems.map((item) => (
                <div key={item.id} className="flex items-center justify-between gap-2 py-1">
                  <span className="text-light-on-surface-variant">{item.label}</span>
                  <span className="font-semibold bh-money sensitive-money">
                    {formatMoney(item.amountIrr, currencyUnit)}
                  </span>
                </div>
              ))}
            </div>

            <div className="border-t border-light-outline-variant/60 pt-2.5">
              <div className="text-[12px] font-bold mb-1.5 text-light-primary">
                ۳. فعالیت‌های تامین مالی
              </div>
              <div className="divide-y divide-light-outline-variant/40 dark:divide-dark-outline-variant/40">
                {indirectCashflow.financingItems.map((item) => (
                  <div key={item.id} className="flex items-center justify-between gap-2 py-1.5">
                    <span className="text-light-on-surface-variant">{item.label}</span>
                    <span className="font-semibold bh-money sensitive-money">
                      {formatMoney(item.amountIrr, currencyUnit)}
                    </span>
                  </div>
                ))}
                <div className="flex items-center justify-between gap-2 pt-2 font-bold">
                  <span>خالص جریان نقد تامین مالی</span>
                  <span className="bh-money sensitive-money">
                    {formatMoney(indirectCashflow.netFinancingCashIrr, currencyUnit)}
                  </span>
                </div>
              </div>
            </div>

            <div className="border-t-2 border-light-outline-variant/80 pt-3 grid grid-cols-1 sm:grid-cols-3 gap-2">
              <div className="rounded-lg bg-light-surface-container-low/60 dark:bg-dark-surface-container/60 p-2.5">
                <div className="text-[10.5px] text-light-on-surface-variant">خالص تغییر وجه نقد (روش غیرمستقیم)</div>
                <div className="text-[14px] font-bold bh-money sensitive-money">
                  {formatMoney(indirectCashflow.netCashChangeIrr, currencyUnit)}
                </div>
              </div>
              <div className="rounded-lg bg-light-surface-container-low/60 dark:bg-dark-surface-container/60 p-2.5">
                <div className="text-[10.5px] text-light-on-surface-variant">مانده نقدی پایان دوره (صندوق و بانک‌ها)</div>
                <div className="text-[14px] font-bold bh-money sensitive-money">
                  {formatMoney(indirectCashflow.closingCashAndBankIrr, currencyUnit)}
                </div>
              </div>
              <div className={`rounded-lg p-2.5 border ${indirectCashflow.isReconciled ? 'bg-emerald-500/8 border-emerald-500/30 text-emerald-800 dark:text-emerald-200' : 'bg-amber-500/10 border-amber-500/30 text-amber-800 dark:text-amber-200'}`}>
                <div className="text-[10.5px]">وضعیت تطبیق با دفتر کل</div>
                <div className="text-[12.5px] font-bold">
                  {indirectCashflow.isReconciled
                    ? 'منطبق (اختلاف صفر)'
                    : `اختلاف: ${formatMoney(indirectCashflow.reconciliationDiffIrr, currencyUnit)}`}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export const ReportsConsolidatedTab: React.FC<{
  activeCompanyName: string;
  subsidiaries: Array<{ id: string; label: string; rowCount: number }>;
  intercompanyPrefixes: string;
  onChangeIntercompanyPrefixes: (val: string) => void;
  onImportSubsidiaryFile: (file: File) => void;
  onRemoveSubsidiary: (id: string) => void;
  result: ConsolidatedTrialBalanceResult;
  currencyUnit: CurrencyUnit;
}> = ({
  activeCompanyName,
  subsidiaries,
  intercompanyPrefixes,
  onChangeIntercompanyPrefixes,
  onImportSubsidiaryFile,
  onRemoveSubsidiary,
  result,
  currencyUnit,
}) => {
  const inputRef = React.useRef<HTMLInputElement | null>(null);

  return (
    <div className="space-y-3 text-[12px]">
      <div className="bh-surface-inset p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="text-[13px] font-bold">تراز آزمایشی تلفیقی چندشرکتی (۶ ستونی)</div>
            <div className="text-[11px] text-light-on-surface-variant">
              شرکت اصلی: {activeCompanyName} · می‌توانید فایل پشتیبان JSON شرکت‌های زیرمجموعه را اضافه و حساب‌های بین‌شرکتی را حذف (Eliminate) کنید.
            </div>
          </div>
          <div className="flex items-center gap-2">
            <input
              ref={inputRef}
              type="file"
              accept=".json,application/json"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                e.target.value = '';
                if (file) onImportSubsidiaryFile(file);
              }}
            />
            <button
              type="button"
              onClick={() => inputRef.current?.click()}
              className="px-3 py-1.5 rounded-xl bg-light-primary text-white text-[11.5px] font-semibold cursor-pointer hover:opacity-90"
            >
              افزودن فایل JSON زیرمجموعه
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <label className="flex flex-col gap-1">
            <span className="text-[11px] font-semibold text-light-on-surface-variant">
              پیشوند کد حساب‌های بین‌شرکتی برای حذف در تلفیق (با کاما جدا کنید)
            </span>
            <input
              type="text"
              dir="ltr"
              value={intercompanyPrefixes}
              onChange={(e) => onChangeIntercompanyPrefixes(e.target.value)}
              placeholder="مثال: 10409, 30109"
              className="rounded-xl border border-light-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container px-3 py-1.5 text-[12px] font-mono"
            />
          </label>
          <div className="flex flex-wrap items-center gap-2 pt-4">
            <span className={`px-2.5 py-1 rounded-lg border text-[11px] font-bold ${result.isBalanced ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-800 dark:text-emerald-200' : 'bg-rose-500/10 border-rose-500/30 text-rose-800 dark:text-rose-200'}`}>
              {result.isBalanced ? 'تراز تلفیقی متوازن است' : 'تراز تلفیقی نامتوازن است'}
            </span>
            <span className="text-[11px] text-light-on-surface-variant">
              تعداد شرکت‌ها: {toPersianDigits(result.companyIds.length)}
            </span>
            {result.eliminatedAccountCodes.length > 0 && (
              <span className="text-[11px] text-amber-700 dark:text-amber-300">
                حساب‌های حذف‌شده: {result.eliminatedAccountCodes.join('، ')}
              </span>
            )}
          </div>
        </div>

        {subsidiaries.length > 0 && (
          <div className="flex flex-wrap gap-2 pt-1">
            {subsidiaries.map((sub) => (
              <div
                key={sub.id}
                className="inline-flex items-center gap-2 px-2.5 py-1 rounded-lg border border-light-outline-variant bg-light-surface-container-low/70 dark:bg-dark-surface-container/70 text-[11px]"
              >
                <span className="font-semibold">{sub.label}</span>
                <span className="text-light-on-surface-variant">({toPersianDigits(sub.rowCount)} سرفصل)</span>
                <button
                  type="button"
                  onClick={() => onRemoveSubsidiary(sub.id)}
                  className="text-rose-600 dark:text-rose-400 hover:underline font-bold cursor-pointer"
                >
                  حذف
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="bh-surface-inset overflow-x-auto">
        <table className="w-full min-w-[680px] text-right border-collapse">
          <thead>
            <tr className="bg-light-surface-container-low/70 dark:bg-dark-surface-container/70 border-b border-light-outline-variant text-[11px]">
              <th className="p-2.5">کد حساب</th>
              <th className="p-2.5">نام سرفصل</th>
              <th className="p-2.5">اول دوره بد</th>
              <th className="p-2.5">اول دوره بس</th>
              <th className="p-2.5">گردش بد</th>
              <th className="p-2.5">گردش بس</th>
              <th className="p-2.5">مانده بد</th>
              <th className="p-2.5">مانده بس</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-light-outline-variant/40 dark:divide-dark-outline-variant/40">
            {result.rows.map((r) => (
              <tr key={r.code}>
                <td className="p-2 tabular-nums">{toPersianDigits(r.code)}</td>
                <td className="p-2 font-medium">{r.title}</td>
                <td className="p-2 bh-money sensitive-money">{r.openingDebit > 0 ? formatMoney(r.openingDebit, currencyUnit, false) : '—'}</td>
                <td className="p-2 bh-money sensitive-money">{r.openingCredit > 0 ? formatMoney(r.openingCredit, currencyUnit, false) : '—'}</td>
                <td className="p-2 bh-money sensitive-money">{r.turnoverDebit > 0 ? formatMoney(r.turnoverDebit, currencyUnit, false) : '—'}</td>
                <td className="p-2 bh-money sensitive-money">{r.turnoverCredit > 0 ? formatMoney(r.turnoverCredit, currencyUnit, false) : '—'}</td>
                <td className="p-2 bh-money sensitive-money font-semibold">{r.closingDebit > 0 ? formatMoney(r.closingDebit, currencyUnit, false) : '—'}</td>
                <td className="p-2 bh-money sensitive-money font-semibold">{r.closingCredit > 0 ? formatMoney(r.closingCredit, currencyUnit, false) : '—'}</td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr className="bg-light-surface-container-low/80 dark:bg-dark-surface-container/80 border-t-2 border-light-outline-variant font-bold">
              <td colSpan={6} className="p-2.5">جمع کل مانده‌های تلفیقی</td>
              <td className="p-2.5 bh-money sensitive-money">{formatMoney(result.totalClosingDebitIrr, currencyUnit)}</td>
              <td className="p-2.5 bh-money sensitive-money">{formatMoney(result.totalClosingCreditIrr, currencyUnit)}</td>
            </tr>
          </tfoot>
        </table>
      </div>
    </div>
  );
};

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
  <div className="bh-surface-inset grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x sm:divide-x-reverse divide-light-outline-variant/60 dark:divide-dark-outline-variant/60 text-[12px]">
    {agingBreakdown.map((b) => (
      <div key={b.key} className="p-4 space-y-1.5">
        <div className="font-bold text-light-on-surface dark:text-dark-on-surface">{b.label}</div>
        <div className="text-[16px] font-bold text-light-primary bh-money sensitive-money">
          {formatMoney(b.amount, currencyUnit)}
        </div>
        <div className="text-[11px] text-light-on-surface-variant">
          {toPersianDigits(b.count)} فاکتور · سهم {toPersianDigits(b.percent)}٪
        </div>
      </div>
    ))}
  </div>
);
