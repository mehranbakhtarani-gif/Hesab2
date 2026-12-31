import React, { useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Icon } from './Icon';
import { AmountInput } from './UiPrimitives';
import { BH_SPRING, BH_SPRING_SOFT, BH_TRANSITION_FAST, useMotionAllowed } from './MotionPrimitives';
import { ModalPortal } from './ModalPortal';
import {
  CURRENCY_META,
  formatMoney,
  getTodayShamsi,
  toPersianDigits,
} from '../../core/domain/accountingData';
import {
  buildClosingRateMap,
  buildFxRevaluationJournal,
  previewFxRevaluation,
  resolveFxAccounts,
} from '../../core/services/fxRevaluationEngine';
import { isDateInLockedPeriod } from '../../core/domain/accountingPrimitives';
import type {
  AccountNode,
  AutoAccountMapping,
  CurrencyRate,
  CurrencyUnit,
  ForeignCurrencyCode,
  InvoiceRecord,
  JournalEntry,
} from '../../core/domain/types';

interface FxRevaluationModalProps {
  open: boolean;
  onClose: () => void;
  invoices: InvoiceRecord[];
  journals: JournalEntry[];
  currencies: CurrencyRate[];
  currencyUnit: CurrencyUnit;
  fiscalYear: string;
  isPeriodLocked?: boolean;
  lockedPeriodUntilShamsi?: string;
  accountMapping?: AutoAccountMapping;
  accounts?: AccountNode[];
  nextDocNumber: string;
  onPostJournal: (entry: JournalEntry) => void;
  onNotify?: (msg: string) => void;
}

export const FxRevaluationModal: React.FC<FxRevaluationModalProps> = ({
  open,
  onClose,
  invoices,
  journals,
  currencies,
  currencyUnit,
  fiscalYear,
  isPeriodLocked = false,
  lockedPeriodUntilShamsi,
  accountMapping,
  accounts,
  nextDocNumber,
  onPostJournal,
  onNotify,
}) => {
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [rateOverrides, setRateOverrides] = useState<Partial<Record<ForeignCurrencyCode, number>>>({});
  const [fetchingLive, setFetchingLive] = useState(false);
  const [voucherDate, setVoucherDate] = useState(() => getTodayShamsi());
  const [errorMsg, setErrorMsg] = useState('');
  const motionAllowed = useMotionAllowed();

  const closingRates = useMemo(
    () => buildClosingRateMap(currencies, rateOverrides),
    [currencies, rateOverrides]
  );

  const preview = useMemo(
    () =>
      previewFxRevaluation({
        invoices,
        existingJournals: journals,
        closingRates,
        fiscalYear,
      }),
    [invoices, journals, closingRates, fiscalYear]
  );

  const fxAccounts = useMemo(
    () => resolveFxAccounts(accountMapping, accounts),
    [accountMapping, accounts]
  );

  const isEffectiveDateLocked = useMemo(
    () => isPeriodLocked || isDateInLockedPeriod(voucherDate, lockedPeriodUntilShamsi),
    [isPeriodLocked, voucherDate, lockedPeriodUntilShamsi]
  );

  const draftVoucher = useMemo(() => {
    if (preview.alreadyRevalued || isEffectiveDateLocked) return null;
    try {
      return buildFxRevaluationJournal({
        preview,
        docNumber: nextDocNumber,
        date: voucherDate,
        isPeriodLocked: false,
        lockedPeriodUntilShamsi,
        accountMapping,
        accounts,
      });
    } catch {
      return null;
    }
  }, [preview, nextDocNumber, voucherDate, isEffectiveDateLocked, lockedPeriodUntilShamsi, accountMapping, accounts]);

  if (!open) return null;

  const handleFetchLiveRates = async () => {
    setFetchingLive(true);
    setErrorMsg('');
    try {
      const resp = await fetch('/api/live-fx');
      if (!resp.ok) throw new Error('دریافت نرخ لحظه‌ای ناموفق بود');
      const data = (await resp.json()) as {
        rates?: Array<{ code: string; rateToIrr: number }>;
      };
      if (Array.isArray(data.rates) && data.rates.length > 0) {
        const next: Partial<Record<ForeignCurrencyCode, number>> = { ...rateOverrides };
        for (const r of data.rates) {
          if (r.code !== 'IRR' && Number.isFinite(r.rateToIrr) && r.rateToIrr > 0) {
            next[r.code as ForeignCurrencyCode] = Math.round(r.rateToIrr);
          }
        }
        setRateOverrides(next);
        onNotify?.('نرخ‌های روز ارز با موفقیت از سرور دریافت و جایگزین شدند.');
      }
    } catch {
      setErrorMsg('دسترسی به نرخ لحظه‌ای در دسترس نیست؛ می‌توانید نرخ پایان دوره را دستی وارد کنید.');
    } finally {
      setFetchingLive(false);
    }
  };

  const handlePost = () => {
    setErrorMsg('');
    try {
      const entry = buildFxRevaluationJournal({
        preview,
        docNumber: nextDocNumber,
        date: voucherDate,
        isPeriodLocked: isEffectiveDateLocked,
        lockedPeriodUntilShamsi,
        accountMapping,
        accounts,
      });
      if (!entry) {
        setErrorMsg('تفاوت تسعیری برای ثبت سند وجود ندارد (همه نرخ‌ها برابر با نرخ دفتری هستند).');
        return;
      }
      onPostJournal(entry);
      onNotify?.(
        `سند تسعیر ارز پایان دوره ${toPersianDigits(entry.docNumber)} با موفقیت صادر و تراز ثبت شد.`
      );
      setStep(1);
      onClose();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'خطا در صدور سند تسعیر ارز.');
    }
  };

  const activeCurrencyCodes = Array.from(
    new Set(preview.positions.map((p) => p.currencyCode))
  ) as Exclude<ForeignCurrencyCode, 'IRR'>[];

  return (
    <ModalPortal>
      <motion.div
        initial={motionAllowed ? { opacity: 0 } : false}
      animate={{ opacity: 1 }}
      exit={motionAllowed ? { opacity: 0 } : undefined}
      transition={BH_TRANSITION_FAST}
      className="fixed inset-0 z-[90] flex items-end md:items-center justify-center md:p-4 bg-slate-950/60 backdrop-blur-sm no-print"
      role="dialog"
      aria-modal="true"
      aria-label="ویزارد تسعیر ارز پایان دوره"
      onClick={onClose}
    >
      <motion.div
        initial={motionAllowed ? { opacity: 0, y: 24, scale: 0.97 } : false}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        exit={motionAllowed ? { opacity: 0, y: 18, scale: 0.97 } : undefined}
        transition={BH_SPRING_SOFT}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-3xl max-h-[90dvh] rounded-t-3xl md:rounded-2xl bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant shadow-2xl flex flex-col overflow-hidden bh-dialog-shell"
      >
        {/* Header */}
        <header className="px-4 sm:px-5 py-3.5 border-b border-light-outline-variant dark:border-dark-outline-variant flex items-center justify-between gap-3 bh-dialog-header">
          <div className="min-w-0">
            <h2 className="font-title text-[15px] sm:text-[16px] font-bold flex items-center gap-2">
              <Icon name="currency_exchange" className="w-5 h-5 text-light-primary dark:text-dark-primary" />
              <span>تسعیر خودکار ارز پایان دوره (استاندارد ۱۶)</span>
            </h2>
            <p className="text-[11px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
              سال مالی {toPersianDigits(fiscalYear)} · محاسبه سود و زیان تسعیر دارایی‌ها و بدهی‌های ارزی
            </p>
          </div>
          <motion.button
            type="button"
            whileTap={motionAllowed ? { scale: 0.9 } : undefined}
            onClick={onClose}
            aria-label="بستن ویزارد تسعیر ارز"
            className="w-9 h-9 rounded-full flex items-center justify-center cursor-pointer"
          >
            <Icon name="close" className="w-4 h-4" />
          </motion.button>
        </header>

        {/* Stepper */}
        <div className="px-4 sm:px-5 pt-3 pb-2 border-b border-light-outline-variant/60 dark:border-dark-outline-variant/60 shrink-0">
          <div className="grid grid-cols-3 gap-2 text-[11px]">
            {[
              { id: 1 as const, label: '۱. مانده‌های ارزی باز' },
              { id: 2 as const, label: '۲. نرخ پایان دوره و سود/زیان' },
              { id: 3 as const, label: '۳. پیش‌نمایش و ثبت سند' },
            ].map((s) => {
              const active = step === s.id;
              return (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => setStep(s.id)}
                  className={`relative min-h-[34px] rounded-xl font-bold px-2 border transition-colors cursor-pointer truncate ${
                    active
                      ? 'text-white border-transparent'
                      : 'bg-light-surface-container-low dark:bg-dark-surface-container border-light-outline-variant dark:border-dark-outline-variant text-light-on-surface-variant dark:text-dark-on-surface-variant'
                  }`}
                >
                  {active && (
                    <motion.span
                      layoutId={motionAllowed ? 'fx-reval-step-pill' : undefined}
                      transition={BH_SPRING}
                      className="absolute inset-0 rounded-xl bg-light-primary shadow-sm"
                    />
                  )}
                  <span className="relative z-10">{s.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Body */}
        <div className="p-4 sm:p-5 space-y-4 text-[12px] bh-dialog-body">
          {preview.alreadyRevalued && (
            <div className="p-3 rounded-xl bg-amber-500/12 border border-amber-500/40 text-amber-800 dark:text-amber-200 flex items-start gap-2">
              <Icon name="warning" className="w-4 h-4 shrink-0 mt-0.5" />
              <div>
                <strong>تسعیر ارز سال مالی {toPersianDigits(fiscalYear)} قبلاً انجام شده است</strong>
                <div className="text-[11px] opacity-90">
                  سند قطعی شماره <span className="font-mono font-bold">{preview.existingDocNumber}</span> با مرجع{' '}
                  <span className="font-mono">{preview.reference}</span> ثبت شده و امکان صدور تکراری وجود ندارد.
                </div>
              </div>
            </div>
          )}

          {isEffectiveDateLocked && (
            <div className="p-3 rounded-xl bg-rose-500/12 border border-rose-500/40 text-rose-800 dark:text-rose-200 flex items-start gap-2">
              <Icon name="lock" className="w-4 h-4 shrink-0 mt-0.5" />
              <span>
                دوره مالی برای تاریخ انتخاب‌شده ({toPersianDigits(voucherDate)}) قفل است. برای صدور سند تسعیر ابتدا تاریخ معتبر وارد کنید یا قفل دوره مالی را باز کنید.
              </span>
            </div>
          )}

          {errorMsg && (
            <div className="p-3 rounded-xl bg-rose-500/12 border border-rose-500/40 text-rose-700 dark:text-rose-200">
              {errorMsg}
            </div>
          )}

          <AnimatePresence mode="wait" initial={false}>

          {/* STEP 1: Review Open Foreign Balances */}
          {step === 1 && (
            <motion.div
              key="fx-step-1"
              initial={motionAllowed ? { opacity: 0, y: 8 } : false}
              animate={{ opacity: 1, y: 0 }}
              exit={motionAllowed ? { opacity: 0, y: -6 } : undefined}
              transition={BH_TRANSITION_FAST}
              className="space-y-3"
            >
              <div className="p-2.5 rounded-xl bg-light-surface-container-low/80 dark:bg-dark-surface-container/75 border border-light-outline-variant/70 dark:border-dark-outline-variant/70 text-[11.5px] leading-relaxed text-light-on-surface-variant dark:text-dark-on-surface-variant flex items-start gap-2">
                <Icon name="help_outline" className="w-4 h-4 shrink-0 mt-0.5 text-light-primary" />
                <span>
                  در این بخش فقط فاکتورهای ارزی <strong className="text-light-on-surface dark:text-dark-on-surface">تسویه‌نشده</strong> با نرخ پایان دوره تسعیر می‌شوند و سود یا زیان غیرتحقق‌یافته محاسبه می‌گردد. پس از صدور سند قطعی برای هر سال مالی، امکان ثبت مجدد آن سال قفل می‌شود.
                </span>
              </div>
              {preview.positions.length === 0 ? (
                <div className="p-8 text-center rounded-2xl border border-dashed border-light-outline-variant dark:border-dark-outline-variant text-light-on-surface-variant dark:text-dark-on-surface-variant space-y-2">
                  <Icon name="currency_exchange" className="w-8 h-8 mx-auto opacity-50" />
                  <div className="font-bold text-[13px]">هیچ مانده ارزی باز برای تسعیر یافت نشد</div>
                  <p className="text-[11.5px]">
                    هنگامی که فاکتور فروش یا خرید ارزی (دلار، یورو، درهم، یوان، تتر و...) صادر و تسویه نشده باشد، به‌طور خودکار در این دفتر چندارزی نمایش داده می‌شود.
                  </p>
                </div>
              ) : (
                <>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                    {preview.byCurrency.map((row) => (
                      <div
                        key={row.currencyCode}
                        className="p-3 rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant space-y-1"
                      >
                        <div className="flex items-center justify-between">
                          <span className="font-mono font-bold text-[13px]">
                            {row.currencyCode} {CURRENCY_META[row.currencyCode]?.symbol || ''}
                          </span>
                          <span className="text-[10.5px] text-light-on-surface-variant dark:text-dark-on-surface-variant">خالص ارزی</span>
                        </div>
                        <div className="font-bold tabular-nums text-[14px]">
                          {row.netForeignExposure.toLocaleString('en-US')}
                        </div>
                        <div className="text-[10.5px] text-light-on-surface-variant dark:text-dark-on-surface-variant tabular-nums">
                          میانگین دفتری: {row.weightedHistoricalRate.toLocaleString('en-US')} ریال
                        </div>
                      </div>
                    ))}
                  </div>

                  <div className="overflow-x-auto rounded-xl border border-light-outline-variant dark:border-dark-outline-variant">
                    <table className="w-full min-w-[540px] text-right border-collapse text-[11.5px]">
                      <thead className="bg-light-surface-container-low dark:bg-dark-surface-container text-light-on-surface-variant">
                        <tr>
                          <th className="py-2 px-2.5">فاکتور</th>
                          <th className="py-2 px-2.5">طرف‌حساب</th>
                          <th className="py-2 px-2.5">نوع</th>
                          <th className="py-2 px-2.5 text-end">مانده ارزی</th>
                          <th className="py-2 px-2.5 text-end">نرخ دفتری (ریال)</th>
                          <th className="py-2 px-2.5 text-end">مبلغ دفتری</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-light-outline-variant/60 dark:divide-dark-outline-variant/60">
                        {preview.positions.map((pos) => (
                          <tr key={pos.id}>
                            <td className="py-2 px-2.5 font-mono font-semibold">{pos.invoiceNumber}</td>
                            <td className="py-2 px-2.5">{pos.partyName}</td>
                            <td className="py-2 px-2.5">
                              <span
                                className={
                                  pos.direction === 'receivable'
                                    ? 'text-emerald-700 dark:text-emerald-300 font-semibold'
                                    : 'text-amber-700 dark:text-amber-300 font-semibold'
                                }
                              >
                                {pos.direction === 'receivable' ? 'دریافتنی' : 'پرداختنی'}
                              </span>
                            </td>
                            <td className="py-2 px-2.5 text-end tabular-nums font-mono font-semibold">
                              {pos.openForeignAmount.toLocaleString('en-US')} {pos.currencyCode}
                            </td>
                            <td className="py-2 px-2.5 text-end tabular-nums">
                              {pos.historicalRateToIrr.toLocaleString('en-US')}
                            </td>
                            <td className="py-2 px-2.5 text-end tabular-nums">
                              {formatMoney(pos.carryingIrr, currencyUnit)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </>
              )}
            </motion.div>
          )}

          {/* STEP 2: Closing Rates & Impact */}
          {step === 2 && (
            <motion.div
              key="fx-step-2"
              initial={motionAllowed ? { opacity: 0, y: 8 } : false}
              animate={{ opacity: 1, y: 0 }}
              exit={motionAllowed ? { opacity: 0, y: -6 } : undefined}
              transition={BH_TRANSITION_FAST}
              className="space-y-4"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="text-[12px] font-bold">نرخ تسعیر پایان دوره (ریال)</div>
                <button
                  type="button"
                  disabled={fetchingLive}
                  onClick={() => void handleFetchLiveRates()}
                  className="min-h-[36px] px-3 rounded-xl border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low dark:bg-dark-surface-container text-[11px] font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                >
                  <Icon name="refresh" className={`w-3.5 h-3.5 ${fetchingLive ? 'animate-spin' : ''}`} />
                  <span>{fetchingLive ? 'در حال دریافت...' : 'دریافت نرخ روز از سرور'}</span>
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {(activeCurrencyCodes.length > 0
                  ? activeCurrencyCodes
                  : (currencies.map((c) => c.code).filter((c) => c !== 'IRR') as Exclude<ForeignCurrencyCode, 'IRR'>[])
                ).map((code) => {
                  const meta = currencies.find((c) => c.code === code);
                  const val = closingRates[code] ?? meta?.rateToIrr ?? 0;
                  return (
                    <label
                      key={code}
                      className="p-2.5 rounded-xl border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low/65 dark:bg-dark-surface-container/65 flex items-center justify-between gap-2"
                    >
                      <span className="font-bold text-[12px]">
                        {code} — {meta?.title || code}
                      </span>
                      <AmountInput
                        ariaLabel={`نرخ پایان دوره ${code}`}
                        value={val}
                        onValueChange={(raw) =>
                          setRateOverrides((prev) => ({
                            ...prev,
                            [code]: Math.max(1, Number(raw) || 0),
                          }))
                        }
                        className="w-32 min-h-[34px] px-2 rounded-lg border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-low text-end tabular-nums font-bold"
                      />
                    </label>
                  );
                })}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 pt-1">
                <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/30">
                  <div className="text-[11px] text-emerald-800 dark:text-emerald-200">
                    جمع سود تسعیر ({toPersianDigits(fxAccounts.gain.code)})
                  </div>
                  <div className="font-bold text-[14px] text-emerald-700 dark:text-emerald-300 tabular-nums mt-0.5">
                    {formatMoney(preview.totalGainIrr, currencyUnit)}
                  </div>
                </div>
                <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30">
                  <div className="text-[11px] text-rose-800 dark:text-rose-200">
                    جمع زیان تسعیر ({toPersianDigits(fxAccounts.loss.code)})
                  </div>
                  <div className="font-bold text-[14px] text-rose-700 dark:text-rose-300 tabular-nums mt-0.5">
                    {formatMoney(preview.totalLossIrr, currencyUnit)}
                  </div>
                </div>
                <div className="p-3 rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant">
                  <div className="text-[11px] text-light-on-surface-variant">اثر خالص سود و زیان</div>
                  <div
                    className={`font-bold text-[14px] tabular-nums mt-0.5 ${
                      preview.netImpactIrr >= 0
                        ? 'text-emerald-700 dark:text-emerald-300'
                        : 'text-rose-700 dark:text-rose-300'
                    }`}
                  >
                    {preview.netImpactIrr >= 0 ? '+' : '−'}
                    {formatMoney(Math.abs(preview.netImpactIrr), currencyUnit)}
                  </div>
                </div>
              </div>
            </motion.div>
          )}

          {/* STEP 3: Balanced Double-Entry Voucher Preview */}
          {step === 3 && (
            <motion.div
              key="fx-step-3"
              initial={motionAllowed ? { opacity: 0, y: 8 } : false}
              animate={{ opacity: 1, y: 0 }}
              exit={motionAllowed ? { opacity: 0, y: -6 } : undefined}
              transition={BH_TRANSITION_FAST}
              className="space-y-3"
            >
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <label className="flex flex-col gap-1">
                  <span className="text-[11px] font-semibold">تاریخ سند تسعیر</span>
                  <input
                    type="text"
                    value={voucherDate}
                    onChange={(e) => setVoucherDate(e.target.value)}
                    className="min-h-[36px] px-2.5 rounded-xl border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low dark:bg-dark-surface-container font-mono"
                  />
                </label>
                <div className="p-2.5 rounded-xl border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low/65 dark:bg-dark-surface-container/65 flex items-center justify-between">
                  <span className="text-[11px] text-light-on-surface-variant">شماره سند و مرجع</span>
                  <span className="font-mono font-bold text-[11.5px]">
                    {nextDocNumber} · {preview.reference}
                  </span>
                </div>
              </div>

              {!draftVoucher ? (
                <div className="p-6 text-center rounded-xl border border-dashed border-light-outline-variant dark:border-dark-outline-variant text-light-on-surface-variant">
                  {preview.alreadyRevalued
                    ? 'سند این سال مالی قبلاً صادر شده است.'
                    : 'تفاوت تسعیری بین نرخ‌های دفتری و پایان دوره وجود ندارد.'}
                </div>
              ) : (
                <div className="overflow-x-auto rounded-xl border border-light-outline-variant dark:border-dark-outline-variant">
                  <table className="w-full min-w-[540px] text-right border-collapse text-[11.5px]">
                    <thead className="bg-light-surface-container-low dark:bg-dark-surface-container text-light-on-surface-variant">
                      <tr>
                        <th className="py-2 px-2.5">کد معین</th>
                        <th className="py-2 px-2.5">نام حساب</th>
                        <th className="py-2 px-2.5">شرح ردیف</th>
                        <th className="py-2 px-2.5 text-end">بدهکار</th>
                        <th className="py-2 px-2.5 text-end">بستانکار</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-light-outline-variant/60 dark:divide-dark-outline-variant/60">
                      {draftVoucher.lineItems?.map((li, i) => (
                        <tr key={`${li.accountCode}-${i}`}>
                          <td className="py-2 px-2.5 font-mono font-bold">{li.accountCode}</td>
                          <td className="py-2 px-2.5">{li.accountName}</td>
                          <td className="py-2 px-2.5 text-light-on-surface-variant dark:text-dark-on-surface-variant">
                            {li.description}
                          </td>
                          <td className="py-2 px-2.5 text-end tabular-nums bh-debit font-semibold">
                            {li.debit > 0 ? formatMoney(li.debit, currencyUnit) : '—'}
                          </td>
                          <td className="py-2 px-2.5 text-end tabular-nums bh-credit font-semibold">
                            {li.credit > 0 ? formatMoney(li.credit, currencyUnit) : '—'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                    <tfoot className="bg-light-surface-container-low dark:bg-dark-surface-container font-bold border-t border-light-outline-variant dark:border-dark-outline-variant">
                      <tr>
                        <td colSpan={3} className="py-2 px-2.5">
                          جمع کل (تراز قطعی: بدهکار = بستانکار)
                        </td>
                        <td className="py-2 px-2.5 text-end tabular-nums bh-debit">
                          {formatMoney(draftVoucher.debit, currencyUnit)}
                        </td>
                        <td className="py-2 px-2.5 text-end tabular-nums bh-credit">
                          {formatMoney(draftVoucher.credit, currencyUnit)}
                        </td>
                      </tr>
                    </tfoot>
                  </table>
                </div>
              )}
            </motion.div>
          )}
          </AnimatePresence>
        </div>

        {/* Footer */}
        <footer className="px-4 sm:px-5 py-3 border-t border-light-outline-variant dark:border-dark-outline-variant flex items-center justify-between gap-2 bg-light-surface-container-low/50 dark:bg-dark-surface-container/50 shrink-0">
          <motion.button
            type="button"
            whileTap={motionAllowed ? { scale: 0.96 } : undefined}
            transition={BH_TRANSITION_FAST}
            onClick={() => (step === 1 ? onClose() : setStep((s) => (s === 3 ? 2 : 1)))}
            className="min-h-[38px] px-3.5 rounded-xl border border-light-outline-variant dark:border-dark-outline-variant font-semibold text-[12px] cursor-pointer"
          >
            {step === 1 ? 'بستن' : 'مرحله قبل'}
          </motion.button>

          {step < 3 ? (
            <motion.button
              type="button"
              whileHover={motionAllowed ? { scale: 1.015 } : undefined}
              whileTap={motionAllowed ? { scale: 0.97 } : undefined}
              transition={BH_TRANSITION_FAST}
              onClick={() => setStep((s) => (s === 1 ? 2 : 3))}
              className="min-h-[38px] px-4 rounded-xl bg-light-primary text-white font-bold text-[12px] cursor-pointer"
            >
              مرحله بعد
            </motion.button>
          ) : (
            <motion.button
              type="button"
              disabled={!draftVoucher || preview.alreadyRevalued || isEffectiveDateLocked}
              whileHover={motionAllowed && Boolean(draftVoucher) && !preview.alreadyRevalued && !isEffectiveDateLocked ? { scale: 1.015 } : undefined}
              whileTap={motionAllowed && Boolean(draftVoucher) && !preview.alreadyRevalued && !isEffectiveDateLocked ? { scale: 0.97 } : undefined}
              transition={BH_TRANSITION_FAST}
              onClick={handlePost}
              className="min-h-[38px] px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-[12px] inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-45 disabled:pointer-events-none"
            >
              <Icon name="check" className="w-4 h-4" />
              <span>صدور و ثبت قطعی سند تسعیر ارز</span>
            </motion.button>
          )}
        </footer>
      </motion.div>
      </motion.div>
    </ModalPortal>
  );
};
