import React, { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  getFiscalYearEndDate,
  isValidShamsiDate,
  normalizeAndValidateSayadiId,
  normalizeFiscalYearCode,
  normalizeShamsiDatePadded,
  SHOP_EXPENSE_CATEGORIES,
} from '../../core/domain/accountingCore';
import {
  formatMoney,
  getTodayShamsi,
  normalizeFuzzyText,
  toPersianDigits,
} from '../../core/domain/accountingData';
import type {
  CashAccountRecord,
  CurrencyUnit,
  InvoiceRecord,
  PartyRecord,
  SimpleCashflowChannel,
  SimpleCashflowEntryInput,
  SimpleCashflowKind,
} from '../../core/domain/types';
import { Icon } from './Icon';
import { AmountInput, BottomSheetGrabHandle, handleFormEnterKeyDown } from './UiPrimitives';
import { BH_SPRING, BH_SPRING_SOFT, BH_TRANSITION_FAST, useMotionAllowed } from './MotionPrimitives';
import { ModalPortal } from './ModalPortal';
import { loadStoredCashAccounts } from './HolooCorporatePanels';

interface QuickCashflowModalProps {
  open: boolean;
  initialKind?: SimpleCashflowKind;
  currencyUnit: CurrencyUnit;
  fiscalYear?: string;
  parties: PartyRecord[];
  invoices: InvoiceRecord[];
  onClose: () => void;
  onSubmit: (input: SimpleCashflowEntryInput) => void;
}

export const QuickCashflowModal: React.FC<QuickCashflowModalProps> = ({
  open,
  initialKind = 'receipt_from_party',
  currencyUnit,
  fiscalYear = '1404',
  parties,
  invoices,
  onClose,
  onSubmit,
}) => {
  const defaultDueDate = getFiscalYearEndDate(normalizeFiscalYearCode(fiscalYear));
  const [kind, setKind] = useState<SimpleCashflowKind>(initialKind);
  const [channel, setChannel] = useState<SimpleCashflowChannel>('bank');
  const motionAllowed = useMotionAllowed();
  const [partyName, setPartyName] = useState('');
  const [amountStr, setAmountStr] = useState('');
  const [date, setDate] = useState(() => getTodayShamsi());
  const [note, setNote] = useState('');
  const [expenseCode, setExpenseCode] = useState(SHOP_EXPENSE_CATEGORIES[0].code);
  const [chequeNumber, setChequeNumber] = useState('');
  const [chequeSayadiId, setChequeSayadiId] = useState('');
  const [chequeBank, setChequeBank] = useState('بانک ملت');
  const [chequeDueDate, setChequeDueDate] = useState(defaultDueDate);
  const [autoSettle, setAutoSettle] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');
  const [cashAccounts, setCashAccounts] = useState<CashAccountRecord[]>(() => loadStoredCashAccounts());
  const [selectedCashAccountId, setSelectedCashAccountId] = useState('');

  useEffect(() => {
    const syncAccounts = () => setCashAccounts(loadStoredCashAccounts());
    window.addEventListener('bh-cash-accounts-changed', syncAccounts);
    return () => window.removeEventListener('bh-cash-accounts-changed', syncAccounts);
  }, []);

  const filteredChannelAccounts = useMemo(() => {
    const active = cashAccounts.filter((a) => a.active !== false);
    if (channel === 'cash') {
      return active.filter((a) => a.kind === 'cashbox' || a.kind === 'petty_cash');
    }
    if (channel === 'bank') {
      return active.filter((a) => a.kind === 'bank' || a.kind === 'pos');
    }
    return [];
  }, [cashAccounts, channel]);

  useEffect(() => {
    if (filteredChannelAccounts.length === 0) {
      setSelectedCashAccountId('');
      return;
    }
    if (!filteredChannelAccounts.some((a) => a.id === selectedCashAccountId)) {
      setSelectedCashAccountId(filteredChannelAccounts[0].id);
    }
  }, [filteredChannelAccounts, selectedCashAccountId]);

  useEffect(() => {
    if (!open) return;
    setCashAccounts(loadStoredCashAccounts());
    setKind(initialKind);
    setChannel(initialKind === 'shop_expense' ? 'cash' : 'bank');
    setDate(getTodayShamsi());
    setChequeDueDate(defaultDueDate);
    setAmountStr('');
    setNote('');
    setChequeNumber('');
    setChequeSayadiId('');
    setErrorMsg('');
  }, [open, initialKind, defaultDueDate]);

  const unitLabel = currencyUnit === 'IRT' ? 'تومان' : 'ریال';

  const matchedPartyStats = useMemo(() => {
    const q = normalizeFuzzyText(partyName);
    if (!q) return null;
    const party = parties.find((p) => normalizeFuzzyText(p.name) === q);
    const openInvoices = invoices.filter(
      (inv) =>
        normalizeFuzzyText(inv.partyName) === q &&
        inv.status !== 'ابطال‌شده' &&
        inv.creditAmount > 0 &&
        (kind === 'receipt_from_party'
          ? inv.invoiceType === 'sale' || inv.invoiceType === 'purchase_return'
          : inv.invoiceType === 'purchase' || inv.invoiceType === 'sale_return')
    );
    const openInvoicesIrr = openInvoices.reduce((s, inv) => s + inv.creditAmount, 0);
    return {
      party,
      openCount: openInvoices.length,
      openInvoicesIrr,
    };
  }, [partyName, parties, invoices, kind]);

  if (!open) return null;

  const rawDisplayAmount = Math.max(0, Math.round(Number(amountStr) || 0));
  const amountIrr = currencyUnit === 'IRT' ? rawDisplayAmount * 10 : rawDisplayAmount;

  const handleSubmit = (e?: React.FormEvent) => {
    e?.preventDefault();
    setErrorMsg('');
    if (amountIrr <= 0) {
      setErrorMsg('لطفاً مبلغ معتبر بزرگ‌تر از صفر وارد کنید.');
      return;
    }
    if (kind !== 'shop_expense' && !partyName.trim()) {
      setErrorMsg('نام مشتری یا طرف‌حساب را وارد یا انتخاب کنید.');
      return;
    }
    const cleanDate = normalizeShamsiDatePadded(date.trim() || getTodayShamsi());
    if (!isValidShamsiDate(cleanDate)) {
      setErrorMsg('تاریخ سند از نظر تقویم شمسی معتبر نیست.');
      return;
    }
    const effectiveChannel = kind === 'shop_expense' && channel === 'cheque' ? 'bank' : channel;
    let normalizedSayadi: string | undefined;
    let cleanDueDate: string | undefined;
    if (effectiveChannel === 'cheque') {
      cleanDueDate = normalizeShamsiDatePadded(chequeDueDate.trim() || defaultDueDate);
      if (!isValidShamsiDate(cleanDueDate)) {
        setErrorMsg('تاریخ سررسید چک از نظر تقویم شمسی معتبر نیست.');
        return;
      }
      try {
        normalizedSayadi = normalizeAndValidateSayadiId(chequeSayadiId);
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : 'شناسه صیادی واردشده معتبر نیست.');
        return;
      }
    }
    const expCat = SHOP_EXPENSE_CATEGORIES.find((c) => c.code === expenseCode);
    const chosenAccount =
      effectiveChannel === 'cash' || effectiveChannel === 'bank'
        ? filteredChannelAccounts.find((a) => a.id === selectedCashAccountId) ?? filteredChannelAccounts[0]
        : undefined;
    onSubmit({
      kind,
      channel: effectiveChannel,
      amountIrr,
      date: cleanDate,
      partyName: partyName.trim() || undefined,
      expenseCategoryCode: kind === 'shop_expense' ? expenseCode : undefined,
      expenseCategoryTitle: kind === 'shop_expense' ? expCat?.title : undefined,
      note: note.trim() || undefined,
      bankTitle: effectiveChannel === 'bank' ? chosenAccount?.title : undefined,
      cashAccountCode: chosenAccount?.code,
      cashAccountTitle: chosenAccount?.title,
      chequeNumber: effectiveChannel === 'cheque' ? chequeNumber.trim() || undefined : undefined,
      chequeSayadiId: effectiveChannel === 'cheque' ? normalizedSayadi : undefined,
      chequeBank: effectiveChannel === 'cheque' ? chequeBank.trim() || undefined : undefined,
      chequeDueDate: effectiveChannel === 'cheque' ? cleanDueDate : undefined,
      autoSettleOpenInvoices: kind !== 'shop_expense' ? autoSettle : false,
    });
    onClose();
  };

  const applyOpenBalanceToAmount = () => {
    if (!matchedPartyStats || matchedPartyStats.openInvoicesIrr <= 0) return;
    const displayVal =
      currencyUnit === 'IRT'
        ? Math.round(matchedPartyStats.openInvoicesIrr / 10)
        : matchedPartyStats.openInvoicesIrr;
    setAmountStr(String(displayVal));
  };

  const kindMeta: Record<SimpleCashflowKind, { title: string; shortTitle: string; submitLabel: string; accent: string }> = {
    receipt_from_party: {
      title: 'دریافت از مشتری',
      shortTitle: 'دریافت',
      submitLabel: 'ثبت دریافتی',
      accent: 'bg-emerald-600 hover:bg-emerald-700',
    },
    payment_to_party: {
      title: 'پرداخت به طرف‌حساب',
      shortTitle: 'پرداخت',
      submitLabel: 'ثبت پرداختی',
      accent: 'bg-sky-600 hover:bg-sky-700',
    },
    shop_expense: {
      title: 'هزینه روزانه مغازه',
      shortTitle: 'هزینه مغازه',
      submitLabel: 'ثبت هزینه مغازه',
      accent: 'bg-amber-600 hover:bg-amber-700',
    },
  };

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
      aria-label="ثبت سریع دریافت، پرداخت و هزینه مغازه"
      onClick={onClose}
    >
      <motion.form
        initial={motionAllowed ? { opacity: 0, y: 24, scale: 0.97 } : false}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        exit={motionAllowed ? { opacity: 0, y: 18, scale: 0.97 } : undefined}
        transition={BH_SPRING_SOFT}
        data-enter-nav="true"
        onKeyDown={(e) => handleFormEnterKeyDown(e, () => handleSubmit())}
        onSubmit={handleSubmit}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-lg rounded-t-3xl md:rounded-2xl bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant shadow-2xl p-4 sm:p-5 pb-[calc(1.1rem+env(safe-area-inset-bottom,0px))] max-h-[92dvh] overflow-y-auto flex flex-col gap-3.5 text-[12px]"
      >
        <BottomSheetGrabHandle />

        <div className="flex items-start justify-between gap-2 border-b border-light-outline-variant dark:border-dark-outline-variant pb-2.5">
          <div>
            <h2 className="font-title text-[15.5px] font-bold text-light-on-surface dark:text-dark-on-surface">
              ثبت سریع دریافت، پرداخت و هزینه مغازه
            </h2>
            <p className="text-[11px] text-light-on-surface-variant dark:text-dark-on-surface-variant mt-0.5">
              بدون نیاز به کدینگ حسابداری — سند دوبل، مانده طرف‌حساب و چک به‌صورت خودکار ثبت می‌شود
            </p>
          </div>
          <motion.button
            type="button"
            whileHover={motionAllowed ? { scale: 1.08 } : undefined}
            whileTap={motionAllowed ? { scale: 0.92 } : undefined}
            onClick={onClose}
            aria-label="بستن پنجره ثبت سریع"
            className="min-h-[40px] min-w-[40px] md:min-h-[32px] md:min-w-[32px] flex items-center justify-center rounded-lg hover:bg-light-surface-container dark:hover:bg-dark-surface-container cursor-pointer"
          >
            <Icon name="close" className="w-[18px] h-[18px]" />
          </motion.button>
        </div>

        {/* 3-Tab Operation Switcher */}
        <div
          className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant/60 dark:border-dark-outline-variant/60"
          role="tablist"
          aria-label="نوع عملیات مالی"
        >
          {(['receipt_from_party', 'payment_to_party', 'shop_expense'] as SimpleCashflowKind[]).map(
            (itemKind) => {
              const active = kind === itemKind;
              return (
                <button
                  key={itemKind}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => {
                    setKind(itemKind);
                    setErrorMsg('');
                    if (itemKind === 'shop_expense' && channel === 'cheque') {
                      setChannel('cash');
                    }
                  }}
                  className={`relative min-h-[42px] md:min-h-[34px] px-2 rounded-lg text-[11.5px] font-bold transition-colors duration-150 cursor-pointer whitespace-nowrap truncate ${
                    active
                      ? 'text-light-primary dark:text-dark-primary'
                      : 'text-light-on-surface-variant dark:text-dark-on-surface-variant hover:text-light-on-surface'
                  }`}
                >
                  {active && (
                    <motion.span
                      layoutId="quick-cashflow-tab-pill"
                      transition={BH_SPRING}
                      className="absolute inset-0 rounded-lg bg-light-surface-container-lowest dark:bg-dark-surface-container-lowest shadow-sm ring-1 ring-slate-900/5 dark:ring-slate-100/10"
                    />
                  )}
                  <span className="relative z-10 sm:hidden">{kindMeta[itemKind].shortTitle}</span>
                  <span className="relative z-10 hidden sm:inline">{kindMeta[itemKind].title}</span>
                </button>
              );
            }
          )}
        </div>

        {/* Party Selection OR Expense Category */}
        {kind !== 'shop_expense' ? (
          <div className="flex flex-col gap-1.5">
            <label className="flex flex-col gap-1">
              <span className="font-semibold text-[11.5px]">
                {kind === 'receipt_from_party' ? 'نام مشتری / پرداخت‌کننده *' : 'نام تأمین‌کننده / گیرنده وجه *'}
              </span>
              <input
                type="text"
                list="quick-cashflow-parties-list"
                autoFocus
                value={partyName}
                onChange={(e) => {
                  setPartyName(e.target.value);
                  setErrorMsg('');
                }}
                placeholder="نام طرف‌حساب را بنویسید یا انتخاب کنید..."
                className="min-h-[44px] md:min-h-[38px] px-3 rounded-xl bg-white dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant text-[13px] md:text-[12px]"
              />
              <datalist id="quick-cashflow-parties-list">
                {parties.map((p) => (
                  <option key={p.id} value={p.name} />
                ))}
              </datalist>
            </label>

            {matchedPartyStats && (
              <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-xl bg-light-surface-container-low/70 dark:bg-dark-surface-container/70 border border-light-outline-variant/60 text-[11px]">
                <span className="text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  {matchedPartyStats.openCount > 0 ? (
                    <>
                      مانده فاکتورهای باز:{' '}
                      <strong className="font-bold text-light-on-surface dark:text-dark-on-surface bh-money">
                        {formatMoney(matchedPartyStats.openInvoicesIrr, currencyUnit)}
                      </strong>{' '}
                      · {toPersianDigits(matchedPartyStats.openCount)} فاکتور
                    </>
                  ) : (
                    'فاکتور نسیه باز برای این نام ثبت نشده است.'
                  )}
                </span>
                {matchedPartyStats.openInvoicesIrr > 0 && (
                  <button
                    type="button"
                    onClick={applyOpenBalanceToAmount}
                    className="min-h-[34px] md:min-h-[28px] px-2.5 rounded-lg bg-light-primary/12 text-light-primary dark:text-dark-primary font-bold cursor-pointer whitespace-nowrap"
                  >
                    ثبت کل مانده
                  </button>
                )}
              </div>
            )}
          </div>
        ) : (
          <div className="flex flex-col gap-1.5">
            <span className="font-semibold text-[11.5px]">نوع هزینه مغازه</span>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
              {SHOP_EXPENSE_CATEGORIES.map((cat) => {
                const selected = expenseCode === cat.code;
                return (
                  <button
                    key={cat.code}
                    type="button"
                    onClick={() => setExpenseCode(cat.code)}
                    className={`min-h-[42px] md:min-h-[34px] px-3 py-1.5 rounded-xl border text-right text-[11.5px] font-semibold transition-colors cursor-pointer ${
                      selected
                        ? 'border-amber-500 bg-amber-500/12 text-amber-900 dark:text-amber-200 font-bold'
                        : 'border-light-outline-variant/70 dark:border-dark-outline-variant/70 bg-white/70 dark:bg-dark-surface-container/60 hover:border-amber-400'
                    }`}
                  >
                    {cat.title}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Payment Method / Channel */}
        <div className="flex flex-col gap-1.5">
          <span className="font-semibold text-[11.5px]">روش پرداخت / دریافت</span>
          <div className={`grid gap-1.5 ${kind === 'shop_expense' ? 'grid-cols-2' : 'grid-cols-3'}`}>
            {(
              [
                { id: 'cash', label: 'نقدی صندوق' },
                { id: 'bank', label: 'کارتخوان / بانک' },
                ...(kind !== 'shop_expense' ? [{ id: 'cheque', label: 'چک صیادی' }] : []),
              ] as { id: SimpleCashflowChannel; label: string }[]
            ).map((ch) => {
              const active = channel === ch.id;
              return (
                <button
                  key={ch.id}
                  type="button"
                  onClick={() => setChannel(ch.id)}
                  className={`min-h-[44px] md:min-h-[36px] px-1.5 sm:px-2.5 rounded-xl border text-[11px] sm:text-[12px] font-bold transition-colors cursor-pointer whitespace-nowrap ${
                    active
                      ? 'border-light-primary bg-light-primary/12 text-light-primary dark:text-dark-primary'
                      : 'border-light-outline-variant dark:border-dark-outline-variant bg-white/70 dark:bg-dark-surface-container/60'
                  }`}
                >
                  {ch.label}
                </button>
              );
            })}
          </div>
          {channel !== 'cheque' && filteredChannelAccounts.length > 0 && (
            <label className="flex flex-col gap-1 pt-0.5">
              <span className="text-[11px] font-semibold text-light-on-surface-variant">
                {channel === 'cash' ? 'انتخاب صندوق یا تنخواه‌گردان' : 'انتخاب حساب بانکی یا کارتخوان (POS)'}
              </span>
              <select
                value={selectedCashAccountId}
                onChange={(e) => setSelectedCashAccountId(e.target.value)}
                className="min-h-[40px] md:min-h-[34px] px-2.5 rounded-xl bg-white dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant text-[12px]"
              >
                {filteredChannelAccounts.map((acc) => (
                  <option key={acc.id} value={acc.id}>
                    {acc.title} ({toPersianDigits(acc.code)})
                  </option>
                ))}
              </select>
            </label>
          )}
        </div>

        {/* Amount & Date */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
          <label className="sm:col-span-2 flex flex-col gap-1">
            <span className="font-semibold text-[11.5px]">مبلغ ({unitLabel}) *</span>
            <AmountInput
              ariaLabel={`مبلغ به ${unitLabel}`}
              value={amountStr}
              onValueChange={(v) => {
                setAmountStr(v);
                setErrorMsg('');
              }}
              showWords
              wordsUnit={unitLabel}
              placeholder="مثلاً 25,000,000"
              className="min-h-[44px] md:min-h-[38px] px-3 rounded-xl bg-white dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant text-[14px] md:text-[13px] font-bold"
            />
          </label>
          <label className="flex flex-col gap-1">
            <span className="font-semibold text-[11.5px]">تاریخ شمسی</span>
            <input
              type="text"
              dir="ltr"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className="min-h-[44px] md:min-h-[38px] px-3 rounded-xl bg-white dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant font-mono text-[13px] md:text-[12px] text-center"
            />
          </label>
        </div>

        {/* Conditional Cheque Details */}
        <AnimatePresence initial={false}>
        {channel === 'cheque' && kind !== 'shop_expense' && (
          <motion.div
            initial={motionAllowed ? { opacity: 0, y: -6, scale: 0.98 } : false}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={motionAllowed ? { opacity: 0, y: -4, scale: 0.98 } : undefined}
            transition={BH_TRANSITION_FAST}
            className="grid grid-cols-1 sm:grid-cols-2 gap-2 p-3 rounded-xl bg-light-surface-container-low/70 dark:bg-dark-surface-container/70 border border-light-outline-variant"
          >
            <label className="flex flex-col gap-1">
              <span className="text-[11px] font-semibold">شماره سریال چک</span>
              <input
                type="text"
                dir="ltr"
                value={chequeNumber}
                onChange={(e) => setChequeNumber(e.target.value)}
                placeholder="مثلاً 489210"
                className="min-h-[40px] md:min-h-[34px] px-2.5 rounded-lg bg-white dark:bg-dark-surface-container-low border border-light-outline-variant font-mono text-[12px]"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-[11px] font-semibold">شناسه صیادی ۱۶ رقمی (اختیاری)</span>
              <input
                type="text"
                dir="ltr"
                inputMode="numeric"
                maxLength={20}
                value={chequeSayadiId}
                onChange={(e) => {
                  setChequeSayadiId(e.target.value);
                  setErrorMsg('');
                }}
                placeholder="مثلاً 1404882910044112"
                className="min-h-[40px] md:min-h-[34px] px-2.5 rounded-lg bg-white dark:bg-dark-surface-container-low border border-light-outline-variant font-mono text-[12px]"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-[11px] font-semibold">نام بانک</span>
              <input
                type="text"
                value={chequeBank}
                onChange={(e) => setChequeBank(e.target.value)}
                className="min-h-[40px] md:min-h-[34px] px-2.5 rounded-lg bg-white dark:bg-dark-surface-container-low border border-light-outline-variant text-[12px]"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-[11px] font-semibold">تاریخ سررسید</span>
              <input
                type="text"
                dir="ltr"
                value={chequeDueDate}
                onChange={(e) => setChequeDueDate(e.target.value)}
                className="min-h-[40px] md:min-h-[34px] px-2.5 rounded-lg bg-white dark:bg-dark-surface-container-low border border-light-outline-variant font-mono text-[12px] text-center"
              />
            </label>
          </motion.div>
        )}
        </AnimatePresence>

        {/* Note & Auto-settle Option */}
        <label className="flex flex-col gap-1">
          <span className="font-semibold text-[11.5px]">توضیحات یا بابت (اختیاری)</span>
          <input
            type="text"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder={
              kind === 'shop_expense'
                ? 'مثلاً کرایه پیک سفارش مشتری، تعمیرات قفسه...'
                : 'مثلاً علی‌الحساب فاکتور هفته گذشته...'
            }
            className="min-h-[44px] md:min-h-[38px] px-3 rounded-xl bg-white dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant text-[12.5px] md:text-[12px]"
          />
        </label>

        {kind !== 'shop_expense' && (
          <label className="inline-flex items-center gap-2 text-[11.5px] cursor-pointer select-none">
            <input
              type="checkbox"
              checked={autoSettle}
              onChange={(e) => setAutoSettle(e.target.checked)}
              className="w-4 h-4 accent-emerald-600"
            />
            <span>تسویه خودکار فاکتورهای باز همین طرف‌حساب به ترتیب قدیمی‌تر</span>
          </label>
        )}

        {errorMsg && (
          <div className="px-3 py-2 rounded-xl bg-rose-500/12 border border-rose-500/35 text-rose-700 dark:text-rose-300 text-[11.5px] font-semibold">
            {errorMsg}
          </div>
        )}

        <div className="sticky bottom-0 -mx-4 sm:-mx-5 px-4 sm:px-5 pt-2.5 pb-1 bg-light-surface-container-lowest/95 dark:bg-dark-surface-container-low/95 backdrop-blur-sm flex items-center justify-end gap-2 border-t border-light-outline-variant dark:border-dark-outline-variant">
          <motion.button
            type="button"
            whileTap={motionAllowed ? { scale: 0.96 } : undefined}
            onClick={onClose}
            className="min-h-[44px] md:min-h-[36px] px-4 rounded-xl border border-light-outline-variant dark:border-dark-outline-variant font-semibold cursor-pointer whitespace-nowrap"
          >
            انصراف
          </motion.button>
          <motion.button
            type="submit"
            whileHover={motionAllowed ? { scale: 1.02 } : undefined}
            whileTap={motionAllowed ? { scale: 0.96 } : undefined}
            transition={BH_TRANSITION_FAST}
            className={`min-h-[44px] md:min-h-[36px] px-5 rounded-xl text-white font-bold cursor-pointer whitespace-nowrap shadow-sm ${kindMeta[kind].accent}`}
          >
            {kindMeta[kind].submitLabel}
          </motion.button>
        </div>
      </motion.form>
    </motion.div>
    </ModalPortal>
  );
};
