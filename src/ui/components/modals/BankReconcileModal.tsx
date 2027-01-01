import { Icon } from "../Icon";
import React, { useMemo, useRef, useState } from "react";
import { motion } from "motion/react";
import { formatMoney, getTodayShamsi, toPersianDigits } from "../../../core/domain/accountingData";
import {
  computeBankReconciliationSummary,
  matchBankTransactionsToLedger,
} from "../../../core/domain/accountingBankReconcile";
import { exportBulkImportTemplateXlsx, parseSpreadsheetOrCsvRows } from "../../../core/services/exportUtils";
import { parseHolooBankTxRows } from "../../../core/services/holooExcelImport";
import { BankTransaction, ChequeItem, CurrencyUnit, JournalEntry } from "../../../core/domain/types";
import { AmountInput, handleFormEnterKeyDown } from "../UiPrimitives";
import { BH_SPRING, BH_TRANSITION_FAST, useMotionAllowed } from "../MotionPrimitives";
import { ModalPortal } from "../ModalPortal";

/* 4. Bank Reconciliation Modal */
export const BankReconcileModal: React.FC<{
  open: boolean;
  transactions: BankTransaction[];
  journals?: JournalEntry[];
  cheques?: ChequeItem[];
  currencyUnit: CurrencyUnit;
  defaultBankAccountCode?: string;
  onReconcile: (
    id: string,
    matchedDocNumber?: string,
    autoAdjustmentKind?: 'bank_fee' | 'unmatched_clearing',
    bankAccountCode?: string
  ) => void;
  onBatchReconcile?: (pairs: { id: string; matchedDocNumber: string }[]) => void;
  onAddBankTx?: (tx: BankTransaction) => void;
  onImportBankTxs?: (txs: BankTransaction[]) => void;
  onUnreconcile?: (id: string) => void;
  onDeleteTx?: (id: string) => void;
  onClose: () => void;
}> = ({
  open,
  transactions,
  journals = [],
  cheques = [],
  currencyUnit,
  defaultBankAccountCode = '10201',
  onReconcile,
  onBatchReconcile,
  onAddBankTx,
  onImportBankTxs,
  onUnreconcile,
  onDeleteTx,
  onClose,
}) => {
  const [txBank, setTxBank] = useState('بانک ملت');
  const [txDesc, setTxDesc] = useState('');
  const [txAmount, setTxAmount] = useState('25000000');
  const [txType, setTxType] = useState<'واریز' | 'برداشت'>('واریز');
  const [selectedRefByTx, setSelectedRefByTx] = useState<Record<string, string>>({});
  const [importMsg, setImportMsg] = useState('');
  const [txFilter, setTxFilter] = useState<'all' | 'open' | 'suggested' | 'matched'>('all');
  const [txQuery, setTxQuery] = useState('');
  const fileInputRef = useRef<HTMLInputElement>(null);
  const motionAllowed = useMotionAllowed();

  const [bankAccountCode, setBankAccountCode] = useState(defaultBankAccountCode);
  const [statementBalanceInput, setStatementBalanceInput] = useState('');
  const [amountTolerancePct, setAmountTolerancePct] = useState<number>(() => {
    try {
      const saved = window.localStorage.getItem('bh_bank_reconcile_tol_pct');
      if (saved !== null) {
        const parsed = Number(saved);
        if (Number.isFinite(parsed) && parsed >= 0 && parsed <= 25) {
          return Math.round(parsed * 10) / 10;
        }
      }
    } catch {
      // ignore storage errors
    }
    return 2.5;
  });

  const updateTolerancePct = (nextVal: number) => {
    if (!Number.isFinite(nextVal)) return;
    const clamped = Math.min(25, Math.max(0, Math.round(nextVal * 10) / 10));
    setAmountTolerancePct(clamped);
    try {
      window.localStorage.setItem('bh_bank_reconcile_tol_pct', String(clamped));
    } catch {
      // ignore storage errors
    }
  };

  const matchMap = useMemo(
    () =>
      matchBankTransactionsToLedger({
        bankTxs: transactions,
        journals,
        cheques,
        bankAccountCode,
        amountTolerancePct,
      }),
    [transactions, journals, cheques, bankAccountCode, amountTolerancePct]
  );

  const reconSummary = useMemo(() => {
    const stmtBal = Number(statementBalanceInput.replace(/[^\d.-]/g, '')) || 0;
    return computeBankReconciliationSummary({
      bankAccountCode,
      bankNameFilter: txBank.trim() || undefined,
      statementEndingBalanceIrr: stmtBal,
      bankTxs: transactions,
      journals,
      cheques,
    });
  }, [bankAccountCode, txBank, statementBalanceInput, transactions, journals, cheques]);

  const manualEligibleJournals = useMemo(() => {
    const settledDocs = new Set(
      transactions
        .filter((b) => b.reconciled && b.matchedDocNumber)
        .map((b) => String(b.matchedDocNumber).trim().toUpperCase())
    );
    return journals
      .filter((j) => j.status === 'قطعی' && !settledDocs.has(j.docNumber.trim().toUpperCase()))
      .slice(0, 8);
  }, [transactions, journals]);

  const highConfidenceMatches = useMemo(() => {
    const pairs: { id: string; matchedDocNumber: string }[] = [];
    for (const bt of transactions) {
      if (bt.reconciled) continue;
      const best = matchMap[bt.id]?.bestMatch;
      if (best && best.score >= 65) {
        pairs.push({ id: bt.id, matchedDocNumber: best.refCode });
      }
    }
    return pairs;
  }, [transactions, matchMap]);

  const filteredTransactions = useMemo(() => {
    const q = txQuery.trim().toLowerCase();
    return transactions.filter((bt) => {
      if (txFilter === 'open' && bt.reconciled) return false;
      if (txFilter === 'matched' && !bt.reconciled) return false;
      if (txFilter === 'suggested') {
        if (bt.reconciled) return false;
        const best = matchMap[bt.id]?.bestMatch;
        if (!best || best.score < 65) return false;
      }
      if (!q) return true;
      const bestRef = matchMap[bt.id]?.bestMatch?.refCode ?? '';
      return `${bt.description} ${bt.bankName} ${bt.date} ${bt.matchedDocNumber ?? ''} ${bestRef} ${bt.amount}`
        .toLowerCase()
        .includes(q);
    });
  }, [transactions, txFilter, txQuery, matchMap]);

  if (!open) return null;

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !onImportBankTxs) return;
    try {
      const rows = await parseSpreadsheetOrCsvRows(file);
      const parsed = parseHolooBankTxRows(rows);
      if (parsed.items.length === 0) {
        setImportMsg('ردیف معتبری در فایل صورتحساب پیدا نشد. ستون‌های استاندارد: تاریخ، بانک، شرح، واریز/برداشت.');
        return;
      }
      onImportBankTxs(parsed.items);
      setImportMsg(
        `${toPersianDigits(parsed.items.length)} تراکنش از فایل «${file.name}» بارگذاری شد.${
          parsed.usedHeaderMapping ? ` (${parsed.matchedColumns.join(' · ')})` : ''
        }`
      );
    } catch (err) {
      setImportMsg(
        err instanceof Error && err.message
          ? err.message
          : 'خطا در خواندن فایل CSV/Excel. لطفاً فایل استاندارد XLSX یا CSV انتخاب کنید.'
      );
    }
  };

  const unmatchedCount = transactions.filter((t) => !t.reconciled).length;

  return (
    <ModalPortal>
    <motion.div
      initial={motionAllowed ? { opacity: 0 } : false}
      animate={{ opacity: 1 }}
      exit={motionAllowed ? { opacity: 0 } : undefined}
      transition={BH_TRANSITION_FAST}
      className="fixed inset-0 z-[90] flex items-end sm:items-center justify-center p-0 sm:p-4 bg-slate-950/55 backdrop-blur-sm no-print"
      role="dialog"
      aria-modal="true"
      onClick={onClose}
    >
      <motion.div
        initial={motionAllowed ? { opacity: 0, scale: 0.95, y: 12 } : false}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={motionAllowed ? { opacity: 0, scale: 0.96, y: 8 } : undefined}
        transition={BH_SPRING}
        className="w-full max-w-4xl rounded-t-3xl sm:rounded-2xl bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant p-4 pb-[calc(1rem+env(safe-area-inset-bottom,0px))] sm:p-5 flex flex-col gap-3 max-h-[92dvh] overflow-y-auto shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex flex-col gap-2.5 border-b border-light-outline-variant dark:border-dark-outline-variant pb-3">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <h2 className="font-title text-[15px] font-bold">تطبیق هوشمند صورتحساب بانکی و خزانه</h2>
              <div className="text-[11px] text-light-on-surface-variant dark:text-dark-on-surface-variant mt-0.5">
                {toPersianDigits(unmatchedCount)} تراکنش باز از {toPersianDigits(transactions.length)} مورد ·{' '}
                {toPersianDigits(highConfidenceMatches.length)} تطبیق با اطمینان بالا آماده ثبت
              </div>
            </div>
            <div className="flex flex-wrap items-center justify-end gap-1.5 shrink-0">
              {onImportBankTxs && (
                <>
                  <button
                    type="button"
                    onClick={() => void exportBulkImportTemplateXlsx('bank_txs')}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-600/15 text-emerald-800 dark:text-emerald-200 border border-emerald-500/30 text-[11px] font-bold cursor-pointer whitespace-nowrap shrink-0"
                  >
                    <Icon name="download" className="w-[15px] h-[15px]" aria-hidden="true" />
                    نمونه اکسل (.xlsx)
                  </button>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept=".xlsx,.csv,.tsv,.txt"
                    onChange={handleFileUpload}
                    className="hidden"
                  />
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant text-[11px] font-semibold hover:border-light-primary cursor-pointer whitespace-nowrap shrink-0"
                  >
                    <Icon name="upload_file" className="w-[15px] h-[15px]" aria-hidden="true" />
                    بارگذاری Excel/CSV
                  </button>
                </>
              )}
              {highConfidenceMatches.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    if (onBatchReconcile) {
                      onBatchReconcile(highConfidenceMatches);
                    } else {
                      for (const pair of highConfidenceMatches) {
                        onReconcile(pair.id, pair.matchedDocNumber);
                      }
                    }
                  }}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-600 text-white text-[11px] font-bold cursor-pointer hover:opacity-95 whitespace-nowrap shrink-0"
                >
                  <Icon name="done_all" className="w-[15px] h-[15px]" aria-hidden="true" />
                  تطبیق هوشمند گروهی ({toPersianDigits(highConfidenceMatches.length)})
                </button>
              )}
              <button
                type="button"
                onClick={onClose}
                aria-label="بستن پنجره تطبیق"
                className="w-8 h-8 rounded-lg inline-flex items-center justify-center hover:bg-light-surface-container dark:hover:bg-dark-surface-container cursor-pointer shrink-0"
              >
                <Icon name="close" className="w-[18px] h-[18px]" />
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 p-2.5 rounded-xl bg-light-surface-container-low/75 dark:bg-dark-surface-container/75 border border-light-outline-variant/60 text-[11px]">
            <label className="inline-flex items-center gap-1">
              <span className="text-light-on-surface-variant">حساب بانک (GL):</span>
              <input
                value={bankAccountCode}
                onChange={(e) => setBankAccountCode(e.target.value)}
                className="w-20 px-2 py-1 rounded border border-light-outline-variant bg-transparent tabular-nums text-[11px]"
                aria-label="کد حساب بانک"
              />
            </label>
            <label className="inline-flex items-center gap-1">
              <span className="text-light-on-surface-variant dark:text-dark-on-surface-variant">مانده صورتحساب:</span>
              <input
                value={statementBalanceInput}
                onChange={(e) => setStatementBalanceInput(e.target.value)}
                placeholder="ریال"
                className="w-28 px-2 py-1 rounded border border-light-outline-variant bg-transparent tabular-nums text-[11px]"
                aria-label="مانده پایان دوره صورتحساب"
              />
              {currencyUnit === 'IRT' && (Number(statementBalanceInput.replace(/[^\d.-]/g, '')) || 0) !== 0 && (
                <span className="text-[10.5px] text-light-on-surface-variant dark:text-dark-on-surface-variant tabular-nums">
                  ({formatMoney(Number(statementBalanceInput.replace(/[^\d.-]/g, '')) || 0, 'IRT')})
                </span>
              )}
            </label>
            <label className="inline-flex items-center gap-1">
              <span className="text-light-on-surface-variant">تلرانس مبلغ (٪):</span>
              <input
                type="number"
                min={0}
                max={25}
                step={0.5}
                value={amountTolerancePct}
                onChange={(e) => updateTolerancePct(Number(e.target.value) || 0)}
                className="w-16 px-2 py-1 rounded border border-light-outline-variant bg-transparent tabular-nums text-[11px]"
                aria-label="درصد تلرانس مبلغ تطبیق بانکی"
              />
            </label>
            <button
              type="button"
              onClick={() => updateTolerancePct(0)}
              className={`px-2 py-1 rounded border text-[11px] font-semibold cursor-pointer ${
                amountTolerancePct === 0
                  ? 'bg-emerald-600/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/40'
                  : 'border-light-outline-variant text-light-on-surface-variant'
              }`}
            >
              تطبیق دقیق (۰٪)
            </button>
            <span className="text-[11px] text-light-on-surface-variant">
              دامنه فعلی: {amountTolerancePct === 0 ? 'دقیق (۰٪)' : `±${toPersianDigits(amountTolerancePct)}٪`}
            </span>
            <span className="sensitive-money">مانده دفاتر: <strong>{formatMoney(reconSummary.bookEndingBalanceIrr, currencyUnit)}</strong></span>
            <span className="sensitive-money">چک‌های در جریان: <strong>{formatMoney(reconSummary.outstandingChequesIrr, currencyUnit)}</strong></span>
            <span className="sensitive-money">واریز در راه: <strong>{formatMoney(reconSummary.depositsInTransitIrr, currencyUnit)}</strong></span>
            {statementBalanceInput.trim() && (
              <span className={reconSummary.isMatched ? 'text-emerald-700 dark:text-emerald-400 font-bold' : 'text-amber-700 dark:text-amber-400 font-bold'}>
                {reconSummary.isMatched ? 'منطبق' : `اختلاف: ${formatMoney(reconSummary.differenceIrr, currencyUnit)}`}
              </span>
            )}
          </div>
        </div>

        {importMsg && (
          <div className="px-3 py-2 rounded-lg bg-light-tertiary/10 text-light-tertiary dark:text-dark-tertiary text-[11.5px] font-semibold">
            {importMsg}
          </div>
        )}

        {onAddBankTx && (
          <form
            data-enter-nav
            onKeyDown={(e) => handleFormEnterKeyDown(e)}
            onSubmit={(e) => {
              e.preventDefault();
              const amt = Number(txAmount) || 0;
              if (!txDesc.trim() || amt <= 0) return;
              onAddBankTx({
                id: `btx-${Date.now()}`,
                date: getTodayShamsi(),
                bankName: txBank,
                description: txDesc.trim(),
                amount: amt,
                type: txType,
                reconciled: false,
              });
              setTxDesc('');
            }}
            className="p-2.5 rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant flex flex-wrap gap-2 text-[11px]"
          >
            <input type="text" value={txBank} onChange={(e) => setTxBank(e.target.value)} placeholder="نام بانک" className="w-full sm:w-28 px-2 py-1 rounded bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant" />
            <input type="text" value={txDesc} onChange={(e) => setTxDesc(e.target.value)} placeholder="شرح گردش بانکی..." className="flex-1 min-w-[140px] px-2 py-1 rounded bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant" />
            <div className="flex flex-col gap-0.5 w-full sm:w-32">
              <AmountInput
                value={txAmount}
                onValueChange={setTxAmount}
                placeholder="مبلغ (ریال)"
                ariaLabel="مبلغ تراکنش بانکی به ریال"
                className="w-full px-2 py-1 rounded bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant"
              />
              {currencyUnit === 'IRT' && (Number(txAmount) || 0) > 0 && (
                <span className="text-[10px] text-light-on-surface-variant dark:text-dark-on-surface-variant tabular-nums px-0.5">
                  معادل {formatMoney(Number(txAmount) || 0, 'IRT')}
                </span>
              )}
            </div>
            <select value={txType} onChange={(e) => setTxType(e.target.value as 'واریز' | 'برداشت')} className="px-2 py-1 rounded bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant">
              <option value="واریز">واریز</option>
              <option value="برداشت">برداشت</option>
            </select>
            <button type="submit" className="px-3 py-1 min-h-[36px] rounded bg-emerald-600 text-white font-semibold cursor-pointer whitespace-nowrap shrink-0">
              + افزودن گردش بانکی
            </button>
          </form>
        )}

        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
          <div className="flex flex-wrap items-center gap-1">
            {(
              [
                { id: 'all', label: `همه (${toPersianDigits(transactions.length)})` },
                { id: 'open', label: `باز (${toPersianDigits(unmatchedCount)})` },
                { id: 'suggested', label: `پیشنهاد آماده (${toPersianDigits(highConfidenceMatches.length)})` },
                { id: 'matched', label: `تطبیق‌شده (${toPersianDigits(transactions.length - unmatchedCount)})` },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setTxFilter(opt.id)}
                className={`min-h-[32px] px-2.5 py-1 rounded-full border font-semibold cursor-pointer transition-colors whitespace-nowrap tabular-nums ${
                  txFilter === opt.id
                    ? 'bg-light-primary text-white border-light-primary'
                    : 'bg-light-surface-container-low dark:bg-dark-surface-container border-light-outline-variant dark:border-dark-outline-variant text-light-on-surface-variant hover:border-light-primary/60'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
          <div className="relative flex-1 min-w-[180px] max-w-xs">
            <Icon name="search" className="w-3.5 h-3.5 text-light-on-surface-variant absolute top-1/2 -translate-y-1/2 start-2.5 pointer-events-none" aria-hidden="true" />
            <input
              type="text"
              value={txQuery}
              onChange={(e) => setTxQuery(e.target.value)}
              placeholder="جستجوی شرح، بانک، سند یا مبلغ..."
              className="w-full min-h-[34px] ps-8 pe-7 rounded-full bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant text-[11px] outline-none focus:border-light-primary"
            />
            {txQuery && (
              <button
                type="button"
                onClick={() => setTxQuery('')}
                aria-label="پاک کردن جستجو"
                className="absolute top-1/2 -translate-y-1/2 end-2 text-light-on-surface-variant hover:text-light-on-surface cursor-pointer"
              >
                <Icon name="close" className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>

        <div className="space-y-2 text-[12px]">
          {filteredTransactions.length === 0 ? (
            <div className="py-6 text-center rounded-xl border border-dashed border-light-outline-variant dark:border-dark-outline-variant text-light-on-surface-variant text-[12px]">
              تراکنشی مطابق با فیلتر فعلی یافت نشد.
            </div>
          ) : (
          filteredTransactions.map((bt) => {
            const matchInfo = matchMap[bt.id];
            const best = matchInfo?.bestMatch;
            const chosenRef = selectedRefByTx[bt.id] ?? best?.refCode ?? '';
            return (
              <div
                key={bt.id}
                className="p-3 rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant flex flex-col gap-2"
              >
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="font-bold flex flex-wrap items-center gap-1.5">
                      <span>{bt.description}</span>
                      {!bt.reconciled && best && (
                        <span
                          className={`px-1.5 py-0.5 rounded text-[11px] font-bold tabular-nums ${
                            best.score >= 80
                              ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                              : best.score >= 65
                                ? 'bg-sky-500/15 text-sky-700 dark:text-sky-300'
                                : 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                          }`}
                        >
                          پیشنهاد: {best.refCode} · اطمینان {toPersianDigits(best.score)}٪
                        </span>
                      )}
                    </div>
                    <div className="text-[11px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
                      {bt.bankName} · {bt.date} · {bt.type}
                      {!bt.reconciled && best ? ` · ${best.reason}` : ''}
                      {!bt.reconciled && !best && amountTolerancePct > 0
                        ? ` · در تلرانس ±${toPersianDigits(amountTolerancePct)}٪ سندی یافت نشد`
                        : ''}
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center justify-between sm:justify-end gap-2 shrink-0">
                    <span className="font-bold tabular-nums sensitive-money">{formatMoney(bt.amount, currencyUnit)}</span>
                    {bt.reconciled && (
                      <div className="flex items-center gap-1.5">
                        <span className="px-2 py-1 rounded bg-success-container text-on-success-container text-[11px] font-semibold whitespace-nowrap">
                          تطبیق‌شده ({bt.matchedDocNumber || 'ثبت‌شده'})
                        </span>
                        {onUnreconcile && (
                          <button
                            type="button"
                            onClick={() => onUnreconcile(bt.id)}
                            className="px-2 py-1 rounded border border-rose-500/35 bg-rose-500/10 text-rose-700 dark:text-rose-300 text-[10.5px] font-semibold hover:bg-rose-600 hover:text-white cursor-pointer whitespace-nowrap"
                          >
                            لغو تطبیق
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                </div>

                {!bt.reconciled && (
                  <div className="flex flex-wrap items-center gap-2 pt-1.5 border-t border-light-outline-variant/60 dark:border-dark-outline-variant/60">
                    <select
                      aria-label={`انتخاب سند یا چک متناظر برای ${bt.description}`}
                      value={chosenRef}
                      onChange={(e) =>
                        setSelectedRefByTx((prev) => ({ ...prev, [bt.id]: e.target.value }))
                      }
                      className="flex-1 min-w-[200px] min-h-[34px] px-2.5 py-1 rounded-lg bg-white dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant text-[11px]"
                    >
                      <option value="">انتخاب دستی سند یا چک متناظر...</option>
                      {(matchInfo?.candidates ?? []).map((c) => (
                        <option key={`${c.sourceKind}-${c.refCode}`} value={c.refCode}>
                          [{toPersianDigits(c.score)}٪] {c.title} ({c.date})
                        </option>
                      ))}
                      {manualEligibleJournals
                        .filter((j) => !(matchInfo?.candidates ?? []).some((c) => c.refCode === j.docNumber))
                        .map((j) => (
                          <option key={`j-${j.id}`} value={j.docNumber}>
                            سند {j.docNumber} — {j.description.slice(0, 40)}
                          </option>
                        ))}
                    </select>
                    <button
                      type="button"
                      onClick={() => onReconcile(bt.id, chosenRef || undefined)}
                      className="min-h-[34px] px-3 py-1.5 rounded-lg bg-light-primary text-white text-[11px] font-semibold cursor-pointer whitespace-nowrap shrink-0"
                    >
                      تایید تطبیق
                    </button>
                    {bt.type === 'برداشت' && (
                      <button
                        type="button"
                        onClick={() => onReconcile(bt.id, undefined, 'bank_fee', bankAccountCode)}
                        className="min-h-[34px] px-3 py-1.5 rounded-lg bg-amber-600/15 text-amber-800 dark:text-amber-300 text-[11px] font-semibold cursor-pointer whitespace-nowrap shrink-0"
                      >
                        ثبت سند کارمزد
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => onReconcile(bt.id, undefined, 'unmatched_clearing', bankAccountCode)}
                      className="min-h-[34px] px-3 py-1.5 rounded-lg bg-light-tertiary/15 text-light-tertiary dark:text-dark-tertiary text-[11px] font-semibold cursor-pointer whitespace-nowrap shrink-0"
                    >
                      سند تسویه مغایرت
                    </button>
                    {onDeleteTx && (
                      <button
                        type="button"
                        onClick={() => onDeleteTx(bt.id)}
                        title="حذف ردیف تطبیق‌نشده"
                        aria-label={`حذف تراکنش ${bt.description}`}
                        className="min-h-[34px] px-2.5 py-1.5 rounded-lg bg-rose-500/10 text-rose-700 dark:text-rose-300 border border-rose-500/30 text-[11px] font-semibold hover:bg-rose-600 hover:text-white cursor-pointer whitespace-nowrap shrink-0"
                      >
                        حذف
                      </button>
                    )}
                  </div>
                )}
              </div>
            );
          })
          )}
        </div>
      </motion.div>
    </motion.div>
    </ModalPortal>
  );
};

