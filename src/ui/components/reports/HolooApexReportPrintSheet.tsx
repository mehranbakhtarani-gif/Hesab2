import React from 'react';
import {
  formatMoney,
  normalizeFuzzyText,
  toPersianDigits,
} from '../../../core/domain/accountingData';
import type {
  CompanySettings,
  CurrencyUnit,
  PartyRecord,
  TrialBalanceRow,
} from '../../../core/domain/types';
import type {
  ConsolidatedTrialBalanceResult,
  FinancialStatementsFromGL,
  IndirectCashFlowStatement,
} from '../../../core/services/enterpriseParityChecks';
import {
  SHAMSI_SEASON_QUARTERS,
  type SeasonalTaxReportResult,
} from '../../../core/services/holooCorporateEngine';

export interface PrintableJournalBookRow {
  id: string;
  docNumber: string;
  date: string;
  accountCode: string;
  accountTitle: string;
  partyOrTafsil: string;
  description: string;
  debit: number;
  credit: number;
}

export type HolooApexPrintTheme = 'holoo_classic' | 'executive_minimal' | 'audit_compact';

export interface PrintableTrialColumn {
  key:
    | 'code'
    | 'title'
    | 'group'
    | 'openingDebit'
    | 'openingCredit'
    | 'turnoverDebit'
    | 'turnoverCredit'
    | 'sumDebit'
    | 'sumCredit'
    | 'closingDebit'
    | 'closingCredit';
  label: string;
  visible: boolean;
}

export interface HolooApexReportPrintSheetProps {
  sheetRef: React.RefObject<HTMLDivElement | null>;
  reportKind: string;
  reportTitle: string;
  customTitle?: string;
  printTheme: HolooApexPrintTheme;
  orientation: 'portrait' | 'landscape';
  company: CompanySettings;
  currencyUnit: CurrencyUnit;
  dateFrom: string;
  dateTo: string;
  showRowNumbers: boolean;
  showSignatures: boolean;
  showPrintFooter: boolean;
  watermarkText: string;
  visibleColumns: PrintableTrialColumn[];
  trialRows: TrialBalanceRow[];
  glStatements: FinancialStatementsFromGL;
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
  indirectCashflow: IndirectCashFlowStatement;
  cashflowPrintMode: 'direct' | 'indirect';
  partySummaries: Array<{
    party: PartyRecord;
    totalSalesIrr: number;
    openReceivableIrr: number;
    openPayableIrr: number;
    netBalanceIrr: number;
  }>;
  pendingChequesByParty: Map<string, number>;
  includePartyCheques: boolean;
  agingBuckets: Array<{
    key: string;
    label: string;
    amount: number;
    count: number;
  }>;
  consolidatedResult: ConsolidatedTrialBalanceResult;
  journalBookRows?: PrintableJournalBookRow[];
  seasonalTaxReport?: SeasonalTaxReportResult;
}

export const HolooApexReportPrintSheet: React.FC<HolooApexReportPrintSheetProps> = ({
  sheetRef,
  reportKind,
  reportTitle,
  customTitle,
  printTheme,
  orientation,
  company,
  currencyUnit,
  dateFrom,
  dateTo,
  showRowNumbers,
  showSignatures,
  showPrintFooter,
  watermarkText,
  visibleColumns,
  trialRows,
  glStatements,
  cashflow,
  indirectCashflow,
  cashflowPrintMode,
  partySummaries,
  pendingChequesByParty,
  includePartyCheques,
  agingBuckets,
  consolidatedResult,
  journalBookRows = [],
  seasonalTaxReport,
}) => {
  const isClassic = printTheme === 'holoo_classic';
  const isCompact = printTheme === 'audit_compact';
  const cellPad = isCompact ? 'px-1.5 py-1 text-[10px]' : 'p-2 text-[11px]';
  const headerAccentClass = isClassic
    ? 'border-b-2 border-[#B50C08] bg-slate-50/80'
    : printTheme === 'executive_minimal'
      ? 'border-b border-slate-400'
      : 'border-b-2 border-slate-900 bg-slate-100';
  const tableHeaderBg = isClassic
    ? 'bg-slate-800 text-white'
    : 'bg-slate-100 text-slate-900';
  const titleText = (customTitle || '').trim() || reportTitle;

  const totalTrialClosingDr = trialRows.reduce((s, r) => s + (r.closingDebit || 0), 0);
  const totalTrialClosingCr = trialRows.reduce((s, r) => s + (r.closingCredit || 0), 0);
  const trialBalanced = Math.abs(totalTrialClosingDr - totalTrialClosingCr) <= 1;

  const pl = glStatements.profitAndLoss;
  const bs = glStatements.balanceSheet;
  const totalAgingIrr = agingBuckets.reduce((s, b) => s + b.amount, 0);
  const nowStr = new Date().toLocaleString('fa-IR');

  return (
    <div
      ref={sheetRef}
      className={`print-sheet relative w-full ${
        orientation === 'landscape' ? 'max-w-[1060px]' : 'max-w-[800px]'
      } bg-white text-slate-900 rounded-xl shadow-2xl ${isCompact ? 'p-3 sm:p-5' : 'p-4 sm:p-8'} min-w-0 overflow-hidden`}
      dir="rtl"
    >
      {watermarkText.trim() && (
        <div className="pointer-events-none select-none absolute inset-0 flex items-center justify-center z-10 opacity-12">
          <span className="text-[44px] sm:text-[72px] font-black text-slate-900 -rotate-24 tracking-wider border-4 border-slate-900 px-6 py-2 rounded-2xl text-center">
            {watermarkText}
          </span>
        </div>
      )}

      {/* Official Header */}
      <div className={`${headerAccentClass} rounded-t-lg px-3 py-3 mb-4 flex flex-wrap justify-between items-start gap-2`}>
        <div>
          <h1 className={`${isCompact ? 'text-[14px]' : 'text-[16px]'} font-extrabold text-slate-900`}>
            {company.companyName}
          </h1>
          <p className="text-[10.5px] text-slate-600">
            شناسه ملی: {toPersianDigits(company.nationalId || '-')} | کد اقتصادی: {toPersianDigits(company.economicCode || '-')}
          </p>
          {company.phone && (
            <p className="text-[10px] text-slate-500">تلفن: {toPersianDigits(company.phone)}</p>
          )}
        </div>
        <div className="text-center">
          <div className={`${isCompact ? 'text-[13px]' : 'text-[15px]'} font-extrabold ${isClassic ? 'text-[#B50C08]' : 'text-slate-900'}`}>
            {titleText}
          </div>
          <div className="text-[10.5px] text-slate-600">
            بازه گزارش: {toPersianDigits(dateFrom)} تا {toPersianDigits(dateTo)}
          </div>
          {isClassic && (
            <div className="text-[9.5px] text-slate-500 mt-0.5">فرم استاندارد حسابداری رسمی</div>
          )}
        </div>
        <div className="text-end text-[10.5px] space-y-0.5">
          <div>سال مالی: <strong>{toPersianDigits(company.fiscalYear)}</strong></div>
          <div>واحد مبالغ: <strong>{currencyUnit === 'IRR' ? 'ریال' : 'تومان'}</strong></div>
          <div>تاریخ چاپ: {nowStr}</div>
        </div>
      </div>

      {/* Specialized Body per Report Type */}
      {reportKind === 'profit_loss' ? (
        <div className="overflow-x-auto mb-5">
          <table className="w-full text-right border-collapse border border-slate-300">
            <thead>
              <tr className={`${tableHeaderBg} border-b border-slate-300`}>
                {showRowNumbers && <th className={`${cellPad} border-e border-slate-300 w-12`}>ردیف</th>}
                <th className={`${cellPad} border-e border-slate-300`}>شرح سرفصل صورت سود و زیان</th>
                <th className={`${cellPad} w-44 text-end`}>مبلغ ({currencyUnit === 'IRR' ? 'ریال' : 'تومان'})</th>
              </tr>
            </thead>
            <tbody>
              {[
                { label: 'درآمد فروش ناخالص و خدمات', val: pl.grossRevenueIrr, bold: false },
                { label: 'کسر می‌شود: برگشت از فروش و تخفیفات نقدی', val: -pl.salesReturnsIrr, bold: false },
                { label: 'فروش خالص دوره', val: pl.netRevenueIrr, bold: true, hi: 'bg-slate-100' },
                { label: 'کسر می‌شود: بهای تمام‌شده کالای فروش‌رفته (COGS)', val: -pl.cogsIrr, bold: false },
                { label: 'سود (زیان) ناخالص', val: pl.grossProfitIrr, bold: true, hi: 'bg-slate-100' },
                { label: 'کسر می‌شود: هزینه‌های عمومی، اداری، فروش و مالی', val: -pl.operatingExpensesIrr, bold: false },
                {
                  label: pl.netIncomeIrr >= 0 ? 'سود خالص دوره مالی' : 'زیان خالص دوره مالی',
                  val: pl.netIncomeIrr,
                  bold: true,
                  hi: pl.netIncomeIrr >= 0 ? 'bg-emerald-50 border-t-2 border-slate-700' : 'bg-rose-50 border-t-2 border-slate-700',
                },
              ].map((line, idx) => (
                <tr key={line.label} className={`border-b border-slate-200 ${line.hi ?? ''}`}>
                  {showRowNumbers && <td className={`${cellPad} border-e border-slate-200 tabular-nums`}>{toPersianDigits(idx + 1)}</td>}
                  <td className={`${cellPad} border-e border-slate-200 ${line.bold ? 'font-bold' : ''}`}>{line.label}</td>
                  <td className={`${cellPad} text-end tabular-nums ${line.bold ? 'font-bold' : ''}`}>
                    {formatMoney(line.val, currencyUnit, false)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : reportKind === 'balance_sheet' ? (
        <div className="space-y-3 mb-5">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <table className="w-full text-right border-collapse border border-slate-300">
              <thead>
                <tr className={`${tableHeaderBg} border-b border-slate-300`}>
                  <th className={`${cellPad} border-e border-slate-300`}>دارایی‌ها (Assets)</th>
                  <th className={`${cellPad} text-end w-36`}>مبلغ</th>
                </tr>
              </thead>
              <tbody>
                <tr className="border-b border-slate-200">
                  <td className={`${cellPad} border-e border-slate-200`}>دارایی‌های جاری</td>
                  <td className={`${cellPad} text-end tabular-nums`}>{formatMoney(bs.currentAssetsIrr, currencyUnit, false)}</td>
                </tr>
                <tr className="border-b border-slate-200">
                  <td className={`${cellPad} border-e border-slate-200`}>دارایی‌های غیرجاری (خالص)</td>
                  <td className={`${cellPad} text-end tabular-nums`}>{formatMoney(bs.nonCurrentAssetsIrr, currencyUnit, false)}</td>
                </tr>
                <tr className="bg-slate-100 border-t-2 border-slate-700 font-bold">
                  <td className={`${cellPad} border-e border-slate-300`}>جمع کل دارایی‌ها</td>
                  <td className={`${cellPad} text-end tabular-nums`}>{formatMoney(bs.totalAssetsIrr, currencyUnit, false)}</td>
                </tr>
              </tbody>
            </table>

            <table className="w-full text-right border-collapse border border-slate-300">
              <thead>
                <tr className={`${tableHeaderBg} border-b border-slate-300`}>
                  <th className={`${cellPad} border-e border-slate-300`}>بدهی‌ها و حقوق مالکانه</th>
                  <th className={`${cellPad} text-end w-36`}>مبلغ</th>
                </tr>
              </thead>
              <tbody>
                <tr className="border-b border-slate-200">
                  <td className={`${cellPad} border-e border-slate-200`}>بدهی‌های جاری</td>
                  <td className={`${cellPad} text-end tabular-nums`}>{formatMoney(bs.currentLiabilitiesIrr, currencyUnit, false)}</td>
                </tr>
                <tr className="border-b border-slate-200">
                  <td className={`${cellPad} border-e border-slate-200`}>بدهی‌های غیرجاری و بلندمدت</td>
                  <td className={`${cellPad} text-end tabular-nums`}>{formatMoney(bs.nonCurrentLiabilitiesIrr, currencyUnit, false)}</td>
                </tr>
                <tr className="border-b border-slate-200">
                  <td className={`${cellPad} border-e border-slate-200`}>سرمایه و اندوخته‌ها</td>
                  <td className={`${cellPad} text-end tabular-nums`}>{formatMoney(bs.equityBeforeIncomeIrr, currencyUnit, false)}</td>
                </tr>
                <tr className="border-b border-slate-200">
                  <td className={`${cellPad} border-e border-slate-200`}>سود (زیان) جاری دوره</td>
                  <td className={`${cellPad} text-end tabular-nums`}>{formatMoney(bs.netIncomeIrr, currencyUnit, false)}</td>
                </tr>
                <tr className="bg-slate-100 border-t-2 border-slate-700 font-bold">
                  <td className={`${cellPad} border-e border-slate-300`}>جمع بدهی‌ها و حقوق مالکانه</td>
                  <td className={`${cellPad} text-end tabular-nums`}>
                    {formatMoney(bs.totalLiabilitiesIrr + bs.totalEquityWithIncomeIrr, currencyUnit, false)}
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
          <div className={`text-[11px] font-bold px-3 py-1.5 rounded border ${bs.isBalanced ? 'bg-emerald-50 border-emerald-300 text-emerald-900' : 'bg-amber-50 border-amber-300 text-amber-900'}`}>
            {bs.isBalanced
              ? 'وضعیت توازن ترازنامه: کاملاً متوازن (دارایی‌ها = بدهی‌ها + حقوق مالکانه)'
              : `اختلاف ترازنامه: ${formatMoney(bs.differenceIrr, currencyUnit)}`}
          </div>
        </div>
      ) : reportKind === 'cashflow' ? (
        <div className="overflow-x-auto mb-5">
          {cashflowPrintMode === 'indirect' ? (
            <table className="w-full text-right border-collapse border border-slate-300">
              <thead>
                <tr className={`${tableHeaderBg} border-b border-slate-300`}>
                  <th className={`${cellPad} border-e border-slate-300`}>شرح گردش وجوه نقد (روش غیرمستقیم)</th>
                  <th className={`${cellPad} text-end w-44`}>مبلغ</th>
                </tr>
              </thead>
              <tbody>
                {indirectCashflow.operatingItems.map((it) => (
                  <tr key={it.id} className="border-b border-slate-200">
                    <td className={`${cellPad} border-e border-slate-200`}>{it.label}</td>
                    <td className={`${cellPad} text-end tabular-nums`}>{formatMoney(it.amountIrr, currencyUnit, false)}</td>
                  </tr>
                ))}
                <tr className="bg-slate-100 font-bold border-b border-slate-300">
                  <td className={`${cellPad} border-e border-slate-300`}>خالص جریان نقد عملیاتی</td>
                  <td className={`${cellPad} text-end tabular-nums`}>{formatMoney(indirectCashflow.netOperatingCashIrr, currencyUnit, false)}</td>
                </tr>
                {indirectCashflow.investingItems.map((it) => (
                  <tr key={it.id} className="border-b border-slate-200">
                    <td className={`${cellPad} border-e border-slate-200`}>{it.label}</td>
                    <td className={`${cellPad} text-end tabular-nums`}>{formatMoney(it.amountIrr, currencyUnit, false)}</td>
                  </tr>
                ))}
                {indirectCashflow.financingItems.map((it) => (
                  <tr key={it.id} className="border-b border-slate-200">
                    <td className={`${cellPad} border-e border-slate-200`}>{it.label}</td>
                    <td className={`${cellPad} text-end tabular-nums`}>{formatMoney(it.amountIrr, currencyUnit, false)}</td>
                  </tr>
                ))}
                <tr className="bg-slate-100 font-bold border-t-2 border-slate-700">
                  <td className={`${cellPad} border-e border-slate-300`}>خالص تغییر نقد و بانک دوره</td>
                  <td className={`${cellPad} text-end tabular-nums`}>{formatMoney(indirectCashflow.netCashChangeIrr, currencyUnit, false)}</td>
                </tr>
                <tr className="font-bold border-b border-slate-300">
                  <td className={`${cellPad} border-e border-slate-300`}>
                    مانده نقد و بانک پایان دوره ({indirectCashflow.isReconciled ? 'منطبق با دفتر کل' : `اختلاف ${formatMoney(indirectCashflow.reconciliationDiffIrr, currencyUnit)}`})
                  </td>
                  <td className={`${cellPad} text-end tabular-nums`}>{formatMoney(indirectCashflow.closingCashAndBankIrr, currencyUnit, false)}</td>
                </tr>
              </tbody>
            </table>
          ) : (
            <table className="w-full text-right border-collapse border border-slate-300">
              <thead>
                <tr className={`${tableHeaderBg} border-b border-slate-300`}>
                  <th className={`${cellPad} border-e border-slate-300`}>بخش جریان وجوه نقد (روش مستقیم)</th>
                  <th className={`${cellPad} text-end w-44`}>مبلغ</th>
                </tr>
              </thead>
              <tbody>
                <tr className="border-b border-slate-200">
                  <td className={`${cellPad} border-e border-slate-200`}>مانده نقد و بانک ابتدای دوره</td>
                  <td className={`${cellPad} text-end tabular-nums`}>{formatMoney(cashflow.openingCashBalance ?? 0, currencyUnit, false)}</td>
                </tr>
                <tr className="border-b border-slate-200">
                  <td className={`${cellPad} border-e border-slate-200`}>خالص جریان نقد حاصل از فعالیت‌های عملیاتی</td>
                  <td className={`${cellPad} text-end tabular-nums`}>{formatMoney(cashflow.netOperatingCash, currencyUnit, false)}</td>
                </tr>
                <tr className="border-b border-slate-200">
                  <td className={`${cellPad} border-e border-slate-200`}>خالص جریان نقد فعالیت‌های سرمایه‌گذاری</td>
                  <td className={`${cellPad} text-end tabular-nums`}>{formatMoney(cashflow.netInvestingCash ?? -cashflow.investingCashOut, currencyUnit, false)}</td>
                </tr>
                <tr className="border-b border-slate-200">
                  <td className={`${cellPad} border-e border-slate-200`}>خالص جریان نقد فعالیت‌های تامین مالی</td>
                  <td className={`${cellPad} text-end tabular-nums`}>{formatMoney(cashflow.netFinancingCash ?? cashflow.financingCashIn ?? 0, currencyUnit, false)}</td>
                </tr>
                <tr className="bg-slate-100 border-t-2 border-slate-700 font-bold">
                  <td className={`${cellPad} border-e border-slate-300`}>مانده نقد و بانک پایان دوره</td>
                  <td className={`${cellPad} text-end tabular-nums`}>{formatMoney(cashflow.endingCashBalance, currencyUnit, false)}</td>
                </tr>
              </tbody>
            </table>
          )}
        </div>
      ) : reportKind === 'party_ledger' ? (
        <div className="overflow-x-auto mb-5">
          <table className="w-full min-w-[560px] text-right border-collapse border border-slate-300">
            <thead>
              <tr className={`${tableHeaderBg} border-b border-slate-300`}>
                {showRowNumbers && <th className={`${cellPad} border-e border-slate-300 w-10`}>ردیف</th>}
                <th className={`${cellPad} border-e border-slate-300`}>طرف حساب</th>
                <th className={`${cellPad} border-e border-slate-300`}>مجموع فروش</th>
                <th className={`${cellPad} border-e border-slate-300`}>مطالبه باز</th>
                <th className={`${cellPad} border-e border-slate-300`}>بدهی باز</th>
                {includePartyCheques && <th className={`${cellPad} border-e border-slate-300`}>چک در جریان</th>}
                <th className={`${cellPad}`}>مانده خالص</th>
              </tr>
            </thead>
            <tbody>
              {partySummaries.map((row, idx) => {
                const chq = pendingChequesByParty.get(normalizeFuzzyText(row.party.name)) ?? 0;
                const net = includePartyCheques ? row.netBalanceIrr - chq : row.netBalanceIrr;
                return (
                  <tr key={row.party.id} className="border-b border-slate-200 break-inside-avoid">
                    {showRowNumbers && <td className={`${cellPad} border-e border-slate-200 tabular-nums`}>{toPersianDigits(idx + 1)}</td>}
                    <td className={`${cellPad} border-e border-slate-200 font-semibold`}>{row.party.name}</td>
                    <td className={`${cellPad} border-e border-slate-200 tabular-nums`}>{formatMoney(row.totalSalesIrr, currencyUnit, false)}</td>
                    <td className={`${cellPad} border-e border-slate-200 tabular-nums`}>{formatMoney(row.openReceivableIrr, currencyUnit, false)}</td>
                    <td className={`${cellPad} border-e border-slate-200 tabular-nums`}>{formatMoney(row.openPayableIrr, currencyUnit, false)}</td>
                    {includePartyCheques && <td className={`${cellPad} border-e border-slate-200 tabular-nums`}>{formatMoney(chq, currencyUnit, false)}</td>}
                    <td className={`${cellPad} tabular-nums font-bold`}>{formatMoney(net, currencyUnit, false)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : reportKind === 'aging' ? (
        <div className="overflow-x-auto mb-5">
          <table className="w-full text-right border-collapse border border-slate-300">
            <thead>
              <tr className={`${tableHeaderBg} border-b border-slate-300`}>
                {showRowNumbers && <th className={`${cellPad} border-e border-slate-300 w-12`}>ردیف</th>}
                <th className={`${cellPad} border-e border-slate-300`}>بازه سررسید مطالبات</th>
                <th className={`${cellPad} border-e border-slate-300`}>تعداد فاکتور</th>
                <th className={`${cellPad} border-e border-slate-300`}>سهم درصدی</th>
                <th className={`${cellPad} text-end`}>مبلغ ({currencyUnit === 'IRR' ? 'ریال' : 'تومان'})</th>
              </tr>
            </thead>
            <tbody>
              {agingBuckets.map((b, idx) => (
                <tr key={b.key} className="border-b border-slate-200">
                  {showRowNumbers && <td className={`${cellPad} border-e border-slate-200 tabular-nums`}>{toPersianDigits(idx + 1)}</td>}
                  <td className={`${cellPad} border-e border-slate-200 font-semibold`}>{b.label}</td>
                  <td className={`${cellPad} border-e border-slate-200 tabular-nums`}>{toPersianDigits(b.count)}</td>
                  <td className={`${cellPad} border-e border-slate-200 tabular-nums`}>
                    {toPersianDigits(totalAgingIrr > 0 ? Math.round((b.amount / totalAgingIrr) * 100) : 0)}٪
                  </td>
                  <td className={`${cellPad} text-end tabular-nums font-semibold`}>{formatMoney(b.amount, currencyUnit, false)}</td>
                </tr>
              ))}
              <tr className="bg-slate-100 border-t-2 border-slate-700 font-bold">
                <td colSpan={showRowNumbers ? 4 : 3} className={`${cellPad} border-e border-slate-300`}>جمع کل مطالبات باز</td>
                <td className={`${cellPad} text-end tabular-nums`}>{formatMoney(totalAgingIrr, currencyUnit, false)}</td>
              </tr>
            </tbody>
          </table>
        </div>
      ) : reportKind === 'consolidated' ? (
        <div className="space-y-2 mb-5 overflow-x-auto">
          <div className="text-[10.5px] text-slate-600">
            شرکت‌های تلفیق‌شده: {consolidatedResult.companyIds.join('، ')}
            {consolidatedResult.eliminatedAccountCodes.length > 0
              ? ` | حساب‌های بین‌شرکتی حذف‌شده: ${consolidatedResult.eliminatedAccountCodes.join('، ')}`
              : ''}
          </div>
          <table className="w-full min-w-[600px] text-right border-collapse border border-slate-300">
            <thead>
              <tr className={`${tableHeaderBg} border-b border-slate-300`}>
                {showRowNumbers && <th className={`${cellPad} border-e border-slate-300 w-10`}>ردیف</th>}
                <th className={`${cellPad} border-e border-slate-300`}>کد حساب</th>
                <th className={`${cellPad} border-e border-slate-300`}>نام سرفصل</th>
                <th className={`${cellPad} border-e border-slate-300`}>گردش بد</th>
                <th className={`${cellPad} border-e border-slate-300`}>گردش بس</th>
                <th className={`${cellPad} border-e border-slate-300`}>مانده بد</th>
                <th className={`${cellPad}`}>مانده بس</th>
              </tr>
            </thead>
            <tbody>
              {consolidatedResult.rows.map((r, idx) => (
                <tr key={r.code} className="border-b border-slate-200 break-inside-avoid">
                  {showRowNumbers && <td className={`${cellPad} border-e border-slate-200 tabular-nums`}>{toPersianDigits(idx + 1)}</td>}
                  <td className={`${cellPad} border-e border-slate-200 font-mono`}>{toPersianDigits(r.code)}</td>
                  <td className={`${cellPad} border-e border-slate-200`}>{r.title}</td>
                  <td className={`${cellPad} border-e border-slate-200 tabular-nums`}>{r.turnoverDebit > 0 ? formatMoney(r.turnoverDebit, currencyUnit, false) : '—'}</td>
                  <td className={`${cellPad} border-e border-slate-200 tabular-nums`}>{r.turnoverCredit > 0 ? formatMoney(r.turnoverCredit, currencyUnit, false) : '—'}</td>
                  <td className={`${cellPad} border-e border-slate-200 tabular-nums font-semibold`}>{r.closingDebit > 0 ? formatMoney(r.closingDebit, currencyUnit, false) : '—'}</td>
                  <td className={`${cellPad} tabular-nums font-semibold`}>{r.closingCredit > 0 ? formatMoney(r.closingCredit, currencyUnit, false) : '—'}</td>
                </tr>
              ))}
              <tr className="bg-slate-100 border-t-2 border-slate-700 font-bold">
                <td colSpan={showRowNumbers ? 5 : 4} className={`${cellPad} border-e border-slate-300`}>
                  جمع کل تلفیقی ({consolidatedResult.isBalanced ? 'متوازن' : 'نامتوازن'})
                </td>
                <td className={`${cellPad} border-e border-slate-300 tabular-nums`}>{formatMoney(consolidatedResult.totalClosingDebitIrr, currencyUnit, false)}</td>
                <td className={`${cellPad} tabular-nums`}>{formatMoney(consolidatedResult.totalClosingCreditIrr, currencyUnit, false)}</td>
              </tr>
            </tbody>
          </table>
        </div>
      ) : reportKind === 'journal_book' ? (
        <div className="overflow-x-auto mb-5">
          {(() => {
            const totalDr = journalBookRows.reduce((s, r) => s + r.debit, 0);
            const totalCr = journalBookRows.reduce((s, r) => s + r.credit, 0);
            const isBalanced = Math.abs(totalDr - totalCr) <= 10;
            return (
              <table className="w-full min-w-[660px] text-right border-collapse border border-slate-300">
                <thead>
                  <tr className={`${tableHeaderBg} border-b border-slate-300`}>
                    {showRowNumbers && <th className={`${cellPad} border-e border-slate-300 w-10`}>ردیف</th>}
                    <th className={`${cellPad} border-e border-slate-300`}>شماره سند</th>
                    <th className={`${cellPad} border-e border-slate-300`}>تاریخ</th>
                    <th className={`${cellPad} border-e border-slate-300`}>کد حساب</th>
                    <th className={`${cellPad} border-e border-slate-300`}>عنوان حساب</th>
                    <th className={`${cellPad} border-e border-slate-300`}>تفصیلی / طرف حساب</th>
                    <th className={`${cellPad} border-e border-slate-300`}>شرح آرتیکل</th>
                    <th className={`${cellPad} border-e border-slate-300 text-end`}>بدهکار</th>
                    <th className={`${cellPad} text-end`}>بستانکار</th>
                  </tr>
                </thead>
                <tbody>
                  {journalBookRows.map((row, idx) => (
                    <tr key={row.id} className="border-b border-slate-200 break-inside-avoid">
                      {showRowNumbers && <td className={`${cellPad} border-e border-slate-200 tabular-nums`}>{toPersianDigits(idx + 1)}</td>}
                      <td className={`${cellPad} border-e border-slate-200 font-mono`}>{toPersianDigits(row.docNumber)}</td>
                      <td className={`${cellPad} border-e border-slate-200 tabular-nums`}>{toPersianDigits(row.date)}</td>
                      <td className={`${cellPad} border-e border-slate-200 font-mono`}>{toPersianDigits(row.accountCode)}</td>
                      <td className={`${cellPad} border-e border-slate-200`}>{row.accountTitle}</td>
                      <td className={`${cellPad} border-e border-slate-200 text-slate-600`}>{row.partyOrTafsil || '—'}</td>
                      <td className={`${cellPad} border-e border-slate-200`}>{row.description}</td>
                      <td className={`${cellPad} border-e border-slate-200 text-end tabular-nums`}>{row.debit > 0 ? formatMoney(row.debit, currencyUnit, false) : '—'}</td>
                      <td className={`${cellPad} text-end tabular-nums`}>{row.credit > 0 ? formatMoney(row.credit, currencyUnit, false) : '—'}</td>
                    </tr>
                  ))}
                  {journalBookRows.length === 0 && (
                    <tr>
                      <td colSpan={showRowNumbers ? 9 : 8} className={`${cellPad} text-center text-slate-500`}>
                        آرتیکلی در این بازه ثبت نشده است.
                      </td>
                    </tr>
                  )}
                  <tr className="bg-slate-100 border-t-2 border-slate-700 font-bold">
                    <td colSpan={showRowNumbers ? 7 : 6} className={`${cellPad} border-e border-slate-300`}>
                      جمع دفتر روزنامه ({toPersianDigits(journalBookRows.length)} آرتیکل · {isBalanced ? 'متوازن' : 'نامتوازن'})
                    </td>
                    <td className={`${cellPad} border-e border-slate-300 text-end tabular-nums`}>{formatMoney(totalDr, currencyUnit, false)}</td>
                    <td className={`${cellPad} text-end tabular-nums`}>{formatMoney(totalCr, currencyUnit, false)}</td>
                  </tr>
                </tbody>
              </table>
            );
          })()}
        </div>
      ) : reportKind === 'seasonal_tax' && seasonalTaxReport ? (
        <div className="space-y-4 mb-5">
          {(() => {
            const quarterInfo = SHAMSI_SEASON_QUARTERS.find((q) => q.id === seasonalTaxReport.quarter);
            return (
              <div className="border border-slate-300 rounded p-2.5 bg-slate-50 text-[10.5px] flex flex-wrap justify-between gap-2">
                <span>فصل گزارش: <strong>{quarterInfo?.label ?? 'کل دوره'}</strong> ({quarterInfo?.monthsLabel})</span>
                <span>مالیات فروش: <strong className="tabular-nums">{formatMoney(seasonalTaxReport.salesVatIrr, currencyUnit, false)}</strong></span>
                <span>مالیات خرید: <strong className="tabular-nums">{formatMoney(seasonalTaxReport.purchaseVatIrr, currencyUnit, false)}</strong></span>
                <span>
                  {seasonalTaxReport.netVatPayableIrr >= 0 ? 'خالص ارزش افزوده پرداختنی:' : 'خالص ارزش افزوده بستانکار:'}{' '}
                  <strong className="tabular-nums">{formatMoney(Math.abs(seasonalTaxReport.netVatPayableIrr), currencyUnit, false)}</strong>
                </span>
              </div>
            );
          })()}
          {[
            { title: 'بخش اول: معاملات فصلی فروش و ارائه خدمات', rows: seasonalTaxReport.saleRows },
            { title: 'بخش دوم: معاملات فصلی خرید و دریافت خدمات', rows: seasonalTaxReport.purchaseRows },
          ].map((sec) => {
            const totGross = sec.rows.reduce((s, r) => s + r.grossIrr, 0);
            const totDisc = sec.rows.reduce((s, r) => s + r.discountIrr, 0);
            const totTaxable = sec.rows.reduce((s, r) => s + r.netTaxableIrr, 0);
            const totVat = sec.rows.reduce((s, r) => s + r.vatIrr, 0);
            const totGrand = sec.rows.reduce((s, r) => s + r.grandTotalIrr, 0);
            return (
              <div key={sec.title} className="overflow-x-auto">
                <div className="text-[11px] font-bold text-slate-800 mb-1.5">{sec.title}</div>
                <table className="w-full min-w-[680px] text-right border-collapse border border-slate-300">
                  <thead>
                    <tr className={`${tableHeaderBg} border-b border-slate-300`}>
                      {showRowNumbers && <th className={`${cellPad} border-e border-slate-300 w-9`}>ردیف</th>}
                      <th className={`${cellPad} border-e border-slate-300`}>نام طرف حساب</th>
                      <th className={`${cellPad} border-e border-slate-300`}>شناسه/کد ملی</th>
                      <th className={`${cellPad} border-e border-slate-300`}>کد اقتصادی</th>
                      <th className={`${cellPad} border-e border-slate-300`}>کدپستی</th>
                      <th className={`${cellPad} border-e border-slate-300 text-end`}>مبلغ ناخالص</th>
                      <th className={`${cellPad} border-e border-slate-300 text-end`}>تخفیف</th>
                      <th className={`${cellPad} border-e border-slate-300 text-end`}>مشمول مالیات</th>
                      <th className={`${cellPad} border-e border-slate-300 text-end`}>ارزش افزوده</th>
                      <th className={`${cellPad} text-end`}>جمع کل</th>
                    </tr>
                  </thead>
                  <tbody>
                    {sec.rows.map((r, idx) => (
                      <tr key={r.key} className="border-b border-slate-200 break-inside-avoid">
                        {showRowNumbers && <td className={`${cellPad} border-e border-slate-200 tabular-nums`}>{toPersianDigits(idx + 1)}</td>}
                        <td className={`${cellPad} border-e border-slate-200 font-semibold`}>{r.partyName}</td>
                        <td className={`${cellPad} border-e border-slate-200 font-mono`}>{r.nationalId ? toPersianDigits(r.nationalId) : '—'}</td>
                        <td className={`${cellPad} border-e border-slate-200 font-mono`}>{r.economicCode ? toPersianDigits(r.economicCode) : '—'}</td>
                        <td className={`${cellPad} border-e border-slate-200 font-mono`}>{r.postalCode ? toPersianDigits(r.postalCode) : '—'}</td>
                        <td className={`${cellPad} border-e border-slate-200 text-end tabular-nums`}>{formatMoney(r.grossIrr, currencyUnit, false)}</td>
                        <td className={`${cellPad} border-e border-slate-200 text-end tabular-nums`}>{formatMoney(r.discountIrr, currencyUnit, false)}</td>
                        <td className={`${cellPad} border-e border-slate-200 text-end tabular-nums`}>{formatMoney(r.netTaxableIrr, currencyUnit, false)}</td>
                        <td className={`${cellPad} border-e border-slate-200 text-end tabular-nums`}>{formatMoney(r.vatIrr, currencyUnit, false)}</td>
                        <td className={`${cellPad} text-end tabular-nums font-bold`}>{formatMoney(r.grandTotalIrr, currencyUnit, false)}</td>
                      </tr>
                    ))}
                    {sec.rows.length === 0 && (
                      <tr>
                        <td colSpan={showRowNumbers ? 10 : 9} className={`${cellPad} text-center text-slate-500`}>
                          فاکتور قطعی در این بخش و فصل ثبت نشده است.
                        </td>
                      </tr>
                    )}
                    <tr className="bg-slate-100 border-t-2 border-slate-700 font-bold">
                      <td colSpan={showRowNumbers ? 5 : 4} className={`${cellPad} border-e border-slate-300`}>جمع کل</td>
                      <td className={`${cellPad} border-e border-slate-300 text-end tabular-nums`}>{formatMoney(totGross, currencyUnit, false)}</td>
                      <td className={`${cellPad} border-e border-slate-300 text-end tabular-nums`}>{formatMoney(totDisc, currencyUnit, false)}</td>
                      <td className={`${cellPad} border-e border-slate-300 text-end tabular-nums`}>{formatMoney(totTaxable, currencyUnit, false)}</td>
                      <td className={`${cellPad} border-e border-slate-300 text-end tabular-nums`}>{formatMoney(totVat, currencyUnit, false)}</td>
                      <td className={`${cellPad} text-end tabular-nums`}>{formatMoney(totGrand, currencyUnit, false)}</td>
                    </tr>
                  </tbody>
                </table>
              </div>
            );
          })}
        </div>
      ) : (
        <div className="overflow-x-auto mb-5">
          <table className="w-full min-w-[540px] text-right border-collapse border border-slate-300">
            <thead>
              <tr className={`${tableHeaderBg} border-b border-slate-300`}>
                {showRowNumbers && <th className={`${cellPad} border-e border-slate-300 w-10`}>ردیف</th>}
                {visibleColumns.map((col) => (
                  <th key={col.key} className={`${cellPad} border-e border-slate-300 last:border-e-0`}>{col.label}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {trialRows.map((row, idx) => (
                <tr key={row.code} className="border-b border-slate-200 break-inside-avoid">
                  {showRowNumbers && <td className={`${cellPad} border-e border-slate-200 tabular-nums`}>{toPersianDigits(idx + 1)}</td>}
                  {visibleColumns.map((col) => {
                    const val =
                      col.key === 'sumDebit'
                        ? row.openingDebit + row.turnoverDebit
                        : col.key === 'sumCredit'
                          ? row.openingCredit + row.turnoverCredit
                          : row[col.key];
                    return (
                      <td key={col.key} className={`${cellPad} border-e border-slate-200 last:border-e-0 tabular-nums`}>
                        {typeof val === 'number' ? (val > 0 ? formatMoney(val, currencyUnit, false) : '—') : String(val)}
                      </td>
                    );
                  })}
                </tr>
              ))}
              <tr className="bg-slate-100 border-t-2 border-slate-700 font-bold">
                <td colSpan={Math.max(1, (showRowNumbers ? 1 : 0) + visibleColumns.filter((c) => c.key === 'code' || c.key === 'title' || c.key === 'group').length)} className={`${cellPad} border-e border-slate-300`}>
                  جمع کل ({trialBalanced ? 'متوازن' : 'نامتوازن'})
                </td>
                {visibleColumns
                  .filter((c) => c.key !== 'code' && c.key !== 'title' && c.key !== 'group')
                  .map((col) => {
                    const sumVal = (() => {
                      switch (col.key) {
                        case 'closingDebit':
                          return totalTrialClosingDr;
                        case 'closingCredit':
                          return totalTrialClosingCr;
                        case 'sumDebit':
                          return trialRows.reduce((s, r) => s + r.openingDebit + r.turnoverDebit, 0);
                        case 'sumCredit':
                          return trialRows.reduce((s, r) => s + r.openingCredit + r.turnoverCredit, 0);
                        case 'openingDebit':
                          return trialRows.reduce((s, r) => s + r.openingDebit, 0);
                        case 'openingCredit':
                          return trialRows.reduce((s, r) => s + r.openingCredit, 0);
                        case 'turnoverDebit':
                          return trialRows.reduce((s, r) => s + r.turnoverDebit, 0);
                        case 'turnoverCredit':
                          return trialRows.reduce((s, r) => s + r.turnoverCredit, 0);
                        default:
                          return 0;
                      }
                    })();
                    return (
                      <td key={col.key} className={`${cellPad} border-e border-slate-300 last:border-e-0 tabular-nums`}>
                        {formatMoney(sumVal, currencyUnit, false)}
                      </td>
                    );
                  })}
              </tr>
            </tbody>
          </table>
        </div>
      )}

      {showSignatures && (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 sm:gap-4 pt-3 text-center text-[10.5px] break-inside-avoid">
          <div className="border border-slate-300 rounded p-2.5 pb-10 font-bold">تنظیم‌کننده / حسابدار</div>
          <div className="border border-slate-300 rounded p-2.5 pb-10 font-bold">رئیس حسابداری / مدیر مالی</div>
          <div className="border border-slate-300 rounded p-2.5 pb-10 font-bold">مدیرعامل / مهر شرکت</div>
        </div>
      )}

      {showPrintFooter && (
        <div className="mt-4 pt-2 border-t border-slate-200 flex flex-wrap justify-between gap-2 text-[9.5px] text-slate-500">
          <span>تهیه‌شده در {company.companyName} · فرم رسمی حسابداری</span>
          <span>تاریخ و زمان استخراج: {nowStr}</span>
        </div>
      )}
    </div>
  );
};
