import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'motion/react';
import { BH_SPRING_SOFT, BH_TRANSITION_FAST, useMotionAllowed } from './MotionPrimitives';
import {
  formatMoney,
  getTodayShamsi,
  normalizeIranianPhoneForWhatsApp,
  toPersianDigits,
} from '../../core/domain/accountingData';
import { isValidShamsiDate, resolveAccountCode } from '../../core/domain/accountingPrimitives';
import { normalizeFiscalYearCode } from '../../core/domain/accountingCore';
import {
  buildElementImageBlob,
  buildElementPdfBlob,
  exportElementToPdf,
  shareGeneratedFile,
} from '../../core/services/exportUtils';
import type {
  AccountNode,
  AutoAccountMapping,
  CashAccountKind,
  CashAccountRecord,
  ChequeItem,
  CurrencyUnit,
  InventoryItem,
  InvoiceRecord,
  JournalEntry,
  PartyRecord,
} from '../../core/domain/types';
import {
  buildEndorsedChequeJournal,
  buildOpeningBalanceJournal,
  buildPartyStatement,
  CASH_ACCOUNT_KIND_LABELS,
  computeCashAccountBalances,
  computeChequesAverageMaturity,
  DEFAULT_CASH_ACCOUNTS,
} from '../../core/services/holooCorporateEngine';
import { loadStored, saveStored, STORAGE_KEYS } from '../../core/storage/localStorage';
import { Icon } from './Icon';
import { AmountInput, handleFormEnterKeyDown } from './UiPrimitives';

export function loadStoredCashAccounts(): CashAccountRecord[] {
  const loaded = loadStored<CashAccountRecord[]>(STORAGE_KEYS.cashAccounts, DEFAULT_CASH_ACCOUNTS);
  return Array.isArray(loaded) && loaded.length > 0 ? loaded : DEFAULT_CASH_ACCOUNTS;
}

export function saveStoredCashAccounts(list: CashAccountRecord[]): void {
  saveStored(STORAGE_KEYS.cashAccounts, list);
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('bh-cash-accounts-changed'));
  }
}

/* ============================================================================
 * 1. Multi-Bank, Cashbox, POS & Petty Cash Registry Panel
 * ============================================================================ */

export const CashAccountsRegistryPanel: React.FC<{
  journals?: JournalEntry[];
  currencyUnit: CurrencyUnit;
  canManage: boolean;
  onNotify?: (msg: string) => void;
}> = ({ journals = [], currencyUnit, canManage, onNotify }) => {
  const [accounts, setAccounts] = useState<CashAccountRecord[]>(() => loadStoredCashAccounts());
  const [formOpen, setFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [kind, setKind] = useState<CashAccountKind>('bank');
  const [code, setCode] = useState('');
  const [bankName, setBankName] = useState('');
  const [terminalOrAcc, setTerminalOrAcc] = useState('');
  const [openingBal, setOpeningBal] = useState('0');

  useEffect(() => {
    const refresh = () => setAccounts(loadStoredCashAccounts());
    window.addEventListener('bh-cash-accounts-changed', refresh);
    return () => window.removeEventListener('bh-cash-accounts-changed', refresh);
  }, []);

  const liveBalances = useMemo(
    () => computeCashAccountBalances(accounts, journals),
    [accounts, journals]
  );

  const resetForm = () => {
    setEditingId(null);
    setTitle('');
    setKind('bank');
    setCode('');
    setBankName('');
    setTerminalOrAcc('');
    setOpeningBal('0');
    setFormOpen(false);
  };

  const startEdit = (acc: CashAccountRecord) => {
    setEditingId(acc.id);
    setTitle(acc.title);
    setKind(acc.kind);
    setCode(acc.code);
    setBankName(acc.bankName ?? '');
    setTerminalOrAcc(acc.kind === 'pos' ? acc.terminalId ?? '' : acc.accountNumber ?? '');
    const displayOpening =
      currencyUnit === 'IRT' ? Math.round((acc.openingBalanceIrr || 0) / 10) : Math.round(acc.openingBalanceIrr || 0);
    setOpeningBal(String(displayOpening));
    setFormOpen(true);
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    const nextCode =
      code.trim() ||
      (kind === 'cashbox'
        ? `1010${accounts.length + 1}`
        : kind === 'petty_cash'
        ? `1011${accounts.length + 1}`
        : `1020${accounts.length + 1}`);
    const openingIrr =
      currencyUnit === 'IRT'
        ? Math.round((Number(openingBal) || 0) * 10)
        : Math.round(Number(openingBal) || 0);

    if (editingId) {
      const next = accounts.map((acc) =>
        acc.id === editingId
          ? {
              ...acc,
              code: nextCode,
              title: title.trim(),
              kind,
              bankName: kind === 'bank' || kind === 'pos' ? bankName.trim() || undefined : undefined,
              accountNumber: kind === 'bank' ? terminalOrAcc.trim() || undefined : undefined,
              terminalId: kind === 'pos' ? terminalOrAcc.trim() || undefined : undefined,
              openingBalanceIrr: openingIrr,
            }
          : acc
      );
      setAccounts(next);
      saveStoredCashAccounts(next);
      onNotify?.(`حساب «${title.trim()}» به‌روزرسانی شد.`);
      resetForm();
      return;
    }

    const created: CashAccountRecord = {
      id: `ca-${Date.now()}`,
      code: nextCode,
      title: title.trim(),
      kind,
      bankName: kind === 'bank' || kind === 'pos' ? bankName.trim() || undefined : undefined,
      accountNumber: kind === 'bank' ? terminalOrAcc.trim() || undefined : undefined,
      terminalId: kind === 'pos' ? terminalOrAcc.trim() || undefined : undefined,
      openingBalanceIrr: openingIrr,
      active: true,
    };
    const next = [...accounts, created];
    setAccounts(next);
    saveStoredCashAccounts(next);
    resetForm();
    onNotify?.(`حساب «${created.title}» به خزانه‌داری اضافه شد.`);
  };

  const handleToggleActive = (acc: CashAccountRecord) => {
    const next = accounts.map((item) =>
      item.id === acc.id ? { ...item, active: item.active === false } : item
    );
    setAccounts(next);
    saveStoredCashAccounts(next);
    onNotify?.(
      acc.active === false
        ? `حساب «${acc.title}» مجدداً فعال شد.`
        : `حساب «${acc.title}» غیرفعال شد.`
    );
  };

  const handleDelete = (acc: CashAccountRecord) => {
    if (acc.code === '10101' || accounts.length <= 1) {
      onNotify?.('صندوق اصلی (۱۰۱۰۱) یا تنها حساب فعال خزانه قابل حذف نیست.');
      return;
    }
    const next = accounts.filter((item) => item.id !== acc.id);
    setAccounts(next);
    saveStoredCashAccounts(next);
    if (editingId === acc.id) resetForm();
    onNotify?.(`حساب «${acc.title}» از فهرست خزانه‌داری حذف شد.`);
  };

  const totalIrr = liveBalances.reduce((s, r) => s + (r.account.active === false ? 0 : r.balanceIrr), 0);

  return (
    <article className="bg-light-surface-container-lowest/36 dark:bg-dark-surface-container-lowest/36 border border-light-outline-variant dark:border-dark-outline-variant rounded-2xl p-4 glass-bento flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="font-title text-[13.5px] font-bold flex items-center gap-1.5">
            <Icon name="account_balance" className="w-[17px] h-[17px] text-emerald-600" />
            <span>بانک‌ها، صندوق‌ها، کارت‌خوان (POS) و تنخواه‌گردان</span>
          </h3>
          <p className="text-[11px] text-light-on-surface-variant">
            مجموع نقدینگی فعال: <strong className="sensitive-money font-mono">{formatMoney(totalIrr, currencyUnit)}</strong>
          </p>
        </div>
        {canManage && (
          <button
            type="button"
            onClick={() => {
              if (formOpen) resetForm();
              else setFormOpen(true);
            }}
            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-600 text-white text-[11.5px] font-semibold cursor-pointer"
          >
            <Icon name={formOpen ? 'close' : 'add'} className="w-[15px] h-[15px]" />
            {formOpen ? 'بستن فرم' : 'افزودن حساب / صندوق / POS'}
          </button>
        )}
      </div>

      {formOpen && (
        <form data-enter-nav="true" onKeyDown={(e) => handleFormEnterKeyDown(e)} onSubmit={handleSave} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2 p-3 rounded-xl bg-light-surface-container-low/36 dark:bg-dark-surface-container/36 border border-light-outline-variant text-[11.5px]">
          <select
            aria-label="نوع حساب خزانه"
            value={kind}
            onChange={(e) => setKind(e.target.value as CashAccountKind)}
            className="px-2.5 py-1.5 rounded-lg bg-white dark:bg-dark-surface-container-low border border-light-outline-variant"
          >
            {(Object.keys(CASH_ACCOUNT_KIND_LABELS) as CashAccountKind[]).map((k) => (
              <option key={k} value={k}>{CASH_ACCOUNT_KIND_LABELS[k]}</option>
            ))}
          </select>
          <input
            type="text"
            required
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="عنوان (مثلاً بانک ملی شعبه بازار)"
            className="px-2.5 py-1.5 rounded-lg bg-white dark:bg-dark-surface-container-low border border-light-outline-variant lg:col-span-2"
          />
          <input
            type="text"
            dir="ltr"
            value={code}
            onChange={(e) => setCode(e.target.value)}
            placeholder="کد معین (اختیاری)"
            className="px-2.5 py-1.5 rounded-lg bg-white dark:bg-dark-surface-container-low border border-light-outline-variant font-mono"
          />
          <input
            type="text"
            value={bankName}
            onChange={(e) => setBankName(e.target.value)}
            placeholder={kind === 'pos' ? 'نام بانک پایانه' : 'نام بانک'}
            className="px-2.5 py-1.5 rounded-lg bg-white dark:bg-dark-surface-container-low border border-light-outline-variant"
          />
          <AmountInput
            ariaLabel="مانده اول دوره"
            value={openingBal}
            onValueChange={setOpeningBal}
            placeholder={`اول دوره (${currencyUnit === 'IRT' ? 'تومان' : 'ریال'})`}
            className="px-2.5 py-1.5 rounded-lg bg-white dark:bg-dark-surface-container-low border border-light-outline-variant"
          />
          <input
            type="text"
            dir="ltr"
            value={terminalOrAcc}
            onChange={(e) => setTerminalOrAcc(e.target.value)}
            placeholder={kind === 'pos' ? 'شماره ترمینال POS' : 'شماره حساب / شبا'}
            className="px-2.5 py-1.5 rounded-lg bg-white dark:bg-dark-surface-container-low border border-light-outline-variant font-mono sm:col-span-2 lg:col-span-4"
          />
          <button
            type="submit"
            className="py-1.5 px-3 rounded-lg bg-light-primary text-white font-bold cursor-pointer sm:col-span-2"
          >
            {editingId ? 'ذخیره تغییرات حساب' : 'ثبت حساب در خزانه‌داری'}
          </button>
        </form>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
        {liveBalances.map(({ account, balanceIrr }) => (
          <div
            key={account.id}
            className={`p-3 rounded-xl border border-light-outline-variant/80 bg-white/70 dark:bg-dark-surface-container/60 flex flex-col gap-1 ${
              account.active === false ? 'opacity-60' : ''
            }`}
          >
            <div className="flex items-center justify-between gap-1 text-[11px]">
              <span className="px-1.5 py-0.5 rounded-full bg-emerald-500/12 text-emerald-700 dark:text-emerald-300 font-bold">
                {CASH_ACCOUNT_KIND_LABELS[account.kind]}
              </span>
              <span className="font-mono text-light-on-surface-variant">{account.code}</span>
            </div>
            <div className="font-bold text-[12px] truncate">{account.title}</div>
            {(account.terminalId || account.accountNumber) && (
              <div className="text-[11px] font-mono text-light-on-surface-variant truncate" dir="ltr">
                {account.terminalId || account.accountNumber}
              </div>
            )}
            <div className="text-[13px] font-extrabold bh-money sensitive-money text-emerald-700 dark:text-emerald-300 pt-0.5">
              {formatMoney(balanceIrr, currencyUnit)}
            </div>
            {canManage && (
              <div className="flex flex-wrap items-center gap-1 pt-1.5 mt-auto border-t border-light-outline-variant/50 text-[10.5px]">
                <button
                  type="button"
                  onClick={() => startEdit(account)}
                  className="px-2 py-0.5 rounded bg-indigo-500/12 text-indigo-700 dark:text-indigo-300 font-semibold cursor-pointer"
                >
                  ویرایش
                </button>
                <button
                  type="button"
                  onClick={() => handleToggleActive(account)}
                  className="px-2 py-0.5 rounded bg-light-surface-container dark:bg-dark-surface-container text-light-on-surface-variant font-semibold cursor-pointer"
                >
                  {account.active === false ? 'فعال‌سازی' : 'غیرفعال'}
                </button>
                {account.code !== '10101' && accounts.length > 1 && (
                  <button
                    type="button"
                    onClick={() => handleDelete(account)}
                    className="px-2 py-0.5 rounded bg-rose-500/12 text-rose-700 dark:text-rose-300 font-semibold cursor-pointer ms-auto"
                  >
                    حذف
                  </button>
                )}
              </div>
            )}
          </div>
        ))}
      </div>
    </article>
  );
};

/* ============================================================================
 * 2. Endorse Cheque to Third-Party Modal (fixes خرج کردن چک bug!)
 * ============================================================================ */

export const EndorseChequeModal: React.FC<{
  cheque: ChequeItem | null;
  currencyUnit: CurrencyUnit;
  invoices?: InvoiceRecord[];
  accountMapping?: AutoAccountMapping;
  accounts?: AccountNode[];
  lockedPeriodUntilShamsi?: string;
  onConfirm: (
    cheque: ChequeItem,
    recipientParty: string,
    recipientCode?: string,
    endorsedJournal?: JournalEntry,
    meta?: { amountIrr: number; linkedInvoiceNumber?: string }
  ) => void;
  onClose: () => void;
}> = ({
  cheque,
  currencyUnit,
  invoices = [],
  accountMapping,
  accounts,
  lockedPeriodUntilShamsi,
  onConfirm,
  onClose,
}) => {
  const [recipient, setRecipient] = useState('');
  const [recipientCode, setRecipientCode] = useState('');
  const [partialAmount, setPartialAmount] = useState<number>(0);
  const [linkedInvoiceNumber, setLinkedInvoiceNumber] = useState('');
  const [err, setErr] = useState('');
  const motionAllowed = useMotionAllowed();

  const availableAmount = cheque ? Math.max(0, Math.round(cheque.remainingAmount ?? cheque.amount)) : 0;

  useEffect(() => {
    if (cheque) {
      setPartialAmount(Math.max(0, Math.round(cheque.remainingAmount ?? cheque.amount)));
      setLinkedInvoiceNumber(cheque.linkedInvoiceNumber ?? '');
      setRecipient(cheque.endorsedToParty ?? '');
      setRecipientCode(cheque.endorsedToPartyCode ?? '');
      setErr('');
    }
  }, [cheque]);

  const openPurchaseInvoices = useMemo(
    () =>
      invoices.filter(
        (inv) =>
          inv.invoiceType === 'purchase' &&
          inv.status !== 'ابطال‌شده' &&
          inv.status !== 'پیش‌نویس' &&
          inv.status !== 'تسویه شده'
      ),
    [invoices]
  );

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!cheque) return;
    if (!recipient.trim()) {
      setErr('لطفاً نام تأمین‌کننده یا شخص ثالث گیرنده چک را وارد کنید.');
      return;
    }
    const cleanAmt = Math.round(Number(partialAmount) || availableAmount);
    try {
      const journal = buildEndorsedChequeJournal({
        cheque,
        recipientParty: recipient.trim(),
        recipientPartyCode: recipientCode.trim() || undefined,
        docNumber: `DOC-END-${String(Date.now()).slice(-4)}`,
        amountIrr: cleanAmt,
        linkedInvoiceNumber: linkedInvoiceNumber.trim() || undefined,
        accountMapping,
        accounts,
        lockedPeriodUntilShamsi,
      });
      onConfirm(cheque, recipient.trim(), recipientCode.trim() || undefined, journal, {
        amountIrr: cleanAmt,
        linkedInvoiceNumber: linkedInvoiceNumber.trim() || undefined,
      });
      setRecipient('');
      setRecipientCode('');
      setLinkedInvoiceNumber('');
      setErr('');
      onClose();
    } catch (error) {
      setErr(error instanceof Error ? error.message : 'ثبت خرج چک با خطا مواجه شد.');
    }
  };

  const dialog = (
    <AnimatePresence>
      {cheque && (
        <motion.div
          key="endorse-cheque-backdrop"
          className="fixed inset-0 z-[95] bh-dialog-child flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-sm no-print"
          role="dialog"
          aria-modal="true"
          aria-label="خرج کردن چک به شخص ثالث"
          onClick={onClose}
          initial={motionAllowed ? { opacity: 0 } : false}
          animate={{ opacity: 1 }}
          exit={motionAllowed ? { opacity: 0 } : undefined}
          transition={BH_TRANSITION_FAST}
        >
          <motion.form
            onSubmit={handleSubmit}
            onClick={(e) => e.stopPropagation()}
            initial={motionAllowed ? { opacity: 0, scale: 0.96, y: 12 } : false}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={motionAllowed ? { opacity: 0, scale: 0.97, y: 8 } : undefined}
            transition={BH_SPRING_SOFT}
            className="w-full max-w-md rounded-2xl bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant shadow-2xl p-4 flex flex-col gap-3 text-[12px]"
          >
            <div className="flex items-center justify-between border-b border-light-outline-variant pb-2">
              <h3 className="font-title text-[14.5px] font-bold">خرج کردن چک به شخص ثالث</h3>
              <motion.button
                type="button"
                onClick={onClose}
                aria-label="بستن"
                whileTap={motionAllowed ? { scale: 0.9 } : undefined}
                className="cursor-pointer shrink-0"
              >
                <Icon name="close" className="w-[18px] h-[18px]" />
              </motion.button>
            </div>

        <div className="p-2.5 rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container text-[11px] space-y-0.5">
          <div>شماره چک: <strong className="font-mono">{cheque.chequeNumber}</strong> ({cheque.bank})</div>
          <div>صاحب اصلی چک (واگذارنده): <strong>{cheque.party}</strong></div>
          <div>
            مبلغ کل: <strong className="font-mono sensitive-money">{formatMoney(cheque.amount, currencyUnit)}</strong>
            {availableAmount < cheque.amount && (
              <span className="ms-2 text-amber-700 dark:text-amber-300 font-semibold">
                (مانده قابل‌خرج: {formatMoney(availableAmount, currencyUnit)})
              </span>
            )}
          </div>
        </div>

        <label className="flex flex-col gap-1">
          <span className="font-semibold">نام تأمین‌کننده / شخص ثالث گیرنده چک *</span>
          <input
            type="text"
            autoFocus
            value={recipient}
            onChange={(e) => {
              setRecipient(e.target.value);
              setErr('');
            }}
            placeholder="مثلاً: کارخانه نخ‌ریسی کاشان"
            className="px-3 py-2 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant"
          />
        </label>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          <label className="flex flex-col gap-1">
            <span className="font-semibold">کد تفصیلی گیرنده (اختیاری)</span>
            <input
              type="text"
              dir="ltr"
              value={recipientCode}
              onChange={(e) => setRecipientCode(e.target.value)}
              placeholder="مثلاً 20014"
              className="px-3 py-2 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant font-mono"
            />
          </label>
          <label className="flex flex-col gap-1">
            <span className="font-semibold">مبلغ خرج‌کرد (ریال)</span>
            <AmountInput
              ariaLabel="مبلغ خرج‌کرد چک"
              value={partialAmount}
              onValueChange={(raw) => {
                setPartialAmount(Math.max(0, Number(raw) || 0));
                setErr('');
              }}
              className="px-3 py-2 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant font-mono text-end tabular-nums"
            />
          </label>
        </div>

        <label className="flex flex-col gap-1">
          <span className="font-semibold">اتصال به فاکتور خرید باز (اختیاری)</span>
          <select
            value={linkedInvoiceNumber}
            onChange={(e) => {
              const val = e.target.value;
              setLinkedInvoiceNumber(val);
              const inv = openPurchaseInvoices.find((i) => i.invoiceNumber === val);
              if (inv && !recipient.trim()) setRecipient(inv.partyName);
            }}
            className="px-3 py-2 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant"
          >
            <option value="">بدون اتصال مستقیم به فاکتور خرید</option>
            {openPurchaseInvoices.map((inv) => (
              <option key={inv.id} value={inv.invoiceNumber}>
                {inv.invoiceNumber} — {inv.partyName} ({formatMoney(Math.max(0, inv.amount - inv.paidAmount), currencyUnit, false)})
              </option>
            ))}
          </select>
        </label>

        {err && <div className="text-[11px] text-rose-600 font-semibold">{err}</div>}

        <div className="text-[11px] text-emerald-700 dark:text-emerald-300 bg-emerald-500/10 border border-emerald-500/25 rounded-lg p-2">
          سند دوبل به‌صورت صحیح صادر می‌شود: حساب پرداختنی به نام <strong>گیرنده جدید</strong> بدهکار و اسناد دریافتنی از حساب <strong>{cheque.party}</strong> بستانکار می‌گردد.
        </div>

        <div className="flex items-center justify-end gap-2 pt-1">
          <motion.button
            type="button"
            onClick={onClose}
            whileTap={motionAllowed ? { scale: 0.97 } : undefined}
            className="min-h-[44px] md:min-h-[36px] px-3 py-1.5 rounded-lg border border-light-outline-variant font-semibold cursor-pointer"
          >
            انصراف
          </motion.button>
          <motion.button
            type="submit"
            whileHover={motionAllowed ? { y: -1 } : undefined}
            whileTap={motionAllowed ? { scale: 0.97 } : undefined}
            className="min-h-[44px] md:min-h-[36px] px-4 py-1.5 rounded-lg bg-indigo-600 text-white font-bold cursor-pointer"
          >
            تأیید خرج‌کرد و ثبت سند
          </motion.button>
        </div>
          </motion.form>
        </motion.div>
      )}
    </AnimatePresence>
  );

  return typeof document !== 'undefined' ? createPortal(dialog, document.body) : dialog;
};

/* ============================================================================
 * 3. Party Running Statement Modal (صورت‌حساب ریز گردش مانده‌دار)
 * ============================================================================ */

export const PartyStatementModal: React.FC<{
  party: PartyRecord | null;
  invoices: InvoiceRecord[];
  journals?: JournalEntry[];
  currencyUnit: CurrencyUnit;
  companyName?: string;
  accountMapping?: AutoAccountMapping;
  onClose: () => void;
  onNotify?: (msg: string) => void;
}> = ({ party, invoices, journals = [], currencyUnit, companyName = 'بیلیون حساب', accountMapping, onClose, onNotify }) => {
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [recipientPhone, setRecipientPhone] = useState(party?.phone ?? '');
  const [busyAction, setBusyAction] = useState<'image' | 'pdf-share' | 'pdf-download' | null>(null);
  const offscreenSheetRef = useRef<HTMLDivElement>(null);
  const motionAllowed = useMotionAllowed();

  useEffect(() => {
    setRecipientPhone(party?.phone ?? '');
    setBusyAction(null);
  }, [party]);

  const statement = useMemo(() => {
    if (!party) return null;
    return buildPartyStatement({ party, invoices, journals, fromDate, toDate, accountMapping });
  }, [party, invoices, journals, fromDate, toDate, accountMapping]);

  if (!party || !statement) {
    return typeof document !== 'undefined'
      ? createPortal(<AnimatePresence />, document.body)
      : null;
  }

  const closingStatusLabel =
    statement.closingBalance === 0
      ? 'تسویه'
      : `${formatMoney(Math.abs(statement.closingBalance), currencyUnit)} ${
          statement.closingBalance > 0 ? '(بدهکار)' : '(بستانکار)'
        }`;
  const shortCaption = `${companyName} — صورت‌حساب ${party.name} · مانده نهایی: ${closingStatusLabel}`;
  const cleanPhoneDigits = recipientPhone.replace(/[^\d+]/g, '');
  const waDigits = normalizeIranianPhoneForWhatsApp(recipientPhone);
  const whatsappUrl = waDigits
    ? `https://wa.me/${waDigits}?text=${encodeURIComponent(shortCaption)}`
    : `https://wa.me/?text=${encodeURIComponent(shortCaption)}`;
  const smsBody = [
    `با سلام (${companyName})`,
    `صورت‌حساب ${party.name} تا تاریخ ${getTodayShamsi()}:`,
    `مانده نهایی: ${closingStatusLabel}`,
    `جمع کل گردش بدهکار: ${formatMoney(statement.totalDebit, currencyUnit)}`,
    `جمع کل گردش بستانکار: ${formatMoney(statement.totalCredit, currencyUnit)}`,
  ].join('\n');
  const smsHref = `sms:${cleanPhoneDigits}?body=${encodeURIComponent(smsBody)}`;
  const safeBaseName = `statement-${party.code || party.id}`;

  const handleCopyText = async () => {
    const lines = [
      `${companyName} — صورت‌حساب ریز گردش ${party.name}`,
      fromDate || toDate ? `بازه: ${fromDate || 'ابتدا'} تا ${toDate || 'امروز'}` : 'بازه: کل گردش ثبت‌شده',
      '-----------------------------',
      ...statement.rows.map(
        (r) =>
          `${r.date} | ${r.docNumber} | ${r.description} | بد: ${toPersianDigits(r.debit.toLocaleString('en-US'))} | بس: ${toPersianDigits(r.credit.toLocaleString('en-US'))} | مانده: ${toPersianDigits(Math.abs(r.runningBalance).toLocaleString('en-US'))} ${r.runningBalance > 0 ? 'بد' : r.runningBalance < 0 ? 'بس' : ''}`
      ),
      '-----------------------------',
      `مانده نهایی: ${closingStatusLabel}`,
    ];
    try {
      await navigator.clipboard.writeText(lines.join('\n'));
      onNotify?.('متن صورت‌حساب ریز گردش جهت ارسال به مشتری کپی شد.');
    } catch {
      onNotify?.('دسترسی به کلیپ‌بورد مسدود است.');
    }
  };

  const handleShareStatementFile = async (format: 'png' | 'pdf') => {
    if (!offscreenSheetRef.current) return;
    setBusyAction(format === 'png' ? 'image' : 'pdf-share');
    try {
      const { file } =
        format === 'png'
          ? await buildElementImageBlob(offscreenSheetRef.current, `${safeBaseName}.png`, 'image/png')
          : await buildElementPdfBlob(offscreenSheetRef.current, `${safeBaseName}.pdf`, 'portrait');
      const result = await shareGeneratedFile({
        file,
        title: `صورت‌حساب ${party.name}`,
        text: shortCaption,
        fallbackMessengerUrl: whatsappUrl,
      });
      onNotify?.(result.message);
    } catch {
      onNotify?.(`خطا در تولید ${format === 'png' ? 'تصویر' : 'فایل PDF'} صورت‌حساب.`);
    } finally {
      setBusyAction(null);
    }
  };

  const handleDownloadPdf = async () => {
    if (!offscreenSheetRef.current) return;
    setBusyAction('pdf-download');
    try {
      await exportElementToPdf(offscreenSheetRef.current, `${safeBaseName}.pdf`, 'portrait');
      onNotify?.(`فایل PDF صورت‌حساب «${party.name}» دانلود شد.`);
    } catch {
      onNotify?.('خطا در ساخت فایل PDF صورت‌حساب.');
    } finally {
      setBusyAction(null);
    }
  };

  const dialog = (
    <motion.div
      key={`party-statement-backdrop-${party.id}`}
      className="fixed inset-0 z-[95] bh-dialog-child flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-sm print-only-container"
      role="dialog"
      aria-modal="true"
      aria-label="صورت‌حساب ریز گردش طرف حساب"
      onClick={onClose}
      initial={motionAllowed ? { opacity: 0 } : false}
      animate={{ opacity: 1 }}
      exit={motionAllowed ? { opacity: 0 } : undefined}
      transition={BH_TRANSITION_FAST}
    >
      {/* Crisp white A4 statement sheet for sharp PNG/PDF capture regardless of active theme */}
      <div
        aria-hidden="true"
        className="fixed -left-[12000px] top-0 w-[820px] pointer-events-none z-[-1] opacity-100"
      >
        <div
          ref={offscreenSheetRef}
          dir="rtl"
          className="bg-white text-slate-900 p-8 font-sans border border-slate-200"
          style={{ width: '820px' }}
        >
          <div className="flex items-start justify-between gap-4 border-b-2 border-slate-800 pb-4 mb-4">
            <div>
              <div className="text-[18px] font-extrabold text-slate-900">{companyName}</div>
              <div className="text-[13px] font-bold text-slate-700 mt-1">
                صورت‌حساب ریز گردش مشتری / طرف‌حساب: {party.name}
              </div>
              <div className="text-[11px] text-slate-500 mt-1">
                کد تفصیلی: <span className="font-mono">{party.code || '—'}</span> · موبایل:{' '}
                <span dir="ltr" className="tabular-nums">{recipientPhone ? toPersianDigits(recipientPhone) : 'ثبت‌نشده'}</span>
              </div>
            </div>
            <div className="text-left text-[11px] text-slate-600 space-y-1 tabular-nums">
              <div>تاریخ صدور گزارش: {toPersianDigits(getTodayShamsi())}</div>
              <div>
                بازه گزارش:{' '}
                {fromDate || toDate
                  ? `${fromDate ? toPersianDigits(fromDate) : 'ابتدا'} تا ${toDate ? toPersianDigits(toDate) : 'امروز'}`
                  : 'کل گردش ثبت‌شده'}
              </div>
            </div>
          </div>

          <table className="w-full text-right border-collapse text-[11px]">
            <thead>
              <tr className="bg-slate-100 text-slate-800 border-y border-slate-300">
                <th className="py-2 px-2">تاریخ</th>
                <th className="py-2 px-2">شماره سند</th>
                <th className="py-2 px-2">شرح عملیات</th>
                <th className="py-2 px-2 text-end">بدهکار</th>
                <th className="py-2 px-2 text-end">بستانکار</th>
                <th className="py-2 px-2 text-end">مانده</th>
              </tr>
            </thead>
            <tbody>
              {statement.rows.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-6 text-center text-slate-500 border-b border-slate-200">
                    هیچ گردشی در این بازه زمانی برای «{party.name}» ثبت نشده است.
                  </td>
                </tr>
              ) : (
                statement.rows.map((r, i) => (
                  <tr key={`off-${r.docNumber}-${i}`} className="border-b border-slate-200 break-inside-avoid">
                    <td className="py-2 px-2 tabular-nums whitespace-nowrap">{toPersianDigits(r.date)}</td>
                    <td className="py-2 px-2 font-mono whitespace-nowrap">{r.docNumber}</td>
                    <td className="py-2 px-2">{r.description}</td>
                    <td className="py-2 px-2 text-end tabular-nums">
                      {r.debit > 0 ? formatMoney(r.debit, currencyUnit, false) : '—'}
                    </td>
                    <td className="py-2 px-2 text-end tabular-nums">
                      {r.credit > 0 ? formatMoney(r.credit, currencyUnit, false) : '—'}
                    </td>
                    <td className="py-2 px-2 text-end font-bold tabular-nums whitespace-nowrap">
                      {r.runningBalance === 0
                        ? '۰'
                        : `${formatMoney(Math.abs(r.runningBalance), currencyUnit, false)} ${
                            r.runningBalance > 0 ? 'بد' : 'بس'
                          }`}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>

          <div className="mt-5 p-3.5 rounded-xl bg-slate-100 border border-slate-300 flex items-center justify-between text-[12px] font-bold tabular-nums break-inside-avoid">
            <span>جمع بدهکار: {formatMoney(statement.totalDebit, currencyUnit)}</span>
            <span>جمع بستانکار: {formatMoney(statement.totalCredit, currencyUnit)}</span>
            <span className="text-slate-900">مانده نهایی: {closingStatusLabel}</span>
          </div>
        </div>
      </div>

      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-4xl rounded-2xl bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant shadow-2xl bh-dialog-shell print-sheet print:shadow-none print:border-0 print:max-h-none print:overflow-visible print:rounded-none"
      >
        <div className="bh-dialog-header p-4 border-b border-light-outline-variant flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-title text-[15px] font-bold">صورت‌حساب ریز گردش — {party.name}</h2>
            <p className="text-[11px] text-light-on-surface-variant tabular-nums">
              {companyName} · کد تفصیلی: <span className="font-mono">{party.code}</span> · تاریخ گزارش: {toPersianDigits(getTodayShamsi())}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-1.5 no-print">
            <input
              type="text"
              value={fromDate}
              onChange={(e) => setFromDate(e.target.value)}
              placeholder="از ۱۴۰۴/۰۱/۰۱"
              className="w-28 px-2 py-1 rounded-lg border border-light-outline-variant text-[11px] font-mono bg-light-surface-container-low dark:bg-dark-surface-container"
            />
            <input
              type="text"
              value={toDate}
              onChange={(e) => setToDate(e.target.value)}
              placeholder="تا ۱۴۰۴/۱۲/۲۹"
              className="w-28 px-2 py-1 rounded-lg border border-light-outline-variant text-[11px] font-mono bg-light-surface-container-low dark:bg-dark-surface-container"
            />
            <input
              type="text"
              dir="ltr"
              value={recipientPhone}
              onChange={(e) => setRecipientPhone(e.target.value)}
              placeholder="09123456789"
              aria-label="شماره موبایل مشتری"
              className="w-28 px-2 py-1 rounded-lg border border-light-outline-variant text-[11px] font-mono bg-light-surface-container-low dark:bg-dark-surface-container"
            />
            <button type="button" onClick={onClose} className="p-1.5 rounded-full hover:bg-light-surface-container cursor-pointer" aria-label="بستن">
              <Icon name="close" className="w-[17px] h-[17px]" />
            </button>
          </div>
        </div>

        {/* Rich Image / PDF / Messenger / SMS Action Strip */}
        <div className="px-4 py-2.5 border-b border-light-outline-variant/70 bg-light-surface-container-low/45 dark:bg-dark-surface-container/45 flex flex-wrap items-center gap-2 no-print">
          <button
            type="button"
            disabled={busyAction !== null}
            onClick={() => void handleShareStatementFile('png')}
            className="inline-flex items-center gap-1.5 min-h-[38px] px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-[11.5px] font-bold disabled:opacity-60 cursor-pointer"
          >
            <Icon name="image" className="w-[15px] h-[15px]" />
            <span>{busyAction === 'image' ? 'در حال ساخت تصویر...' : 'ارسال تصویر (واتساپ / تلگرام)'}</span>
          </button>
          <button
            type="button"
            disabled={busyAction !== null}
            onClick={() => void handleShareStatementFile('pdf')}
            className="inline-flex items-center gap-1.5 min-h-[38px] px-3 py-1.5 rounded-xl bg-light-primary hover:opacity-95 text-white text-[11.5px] font-bold disabled:opacity-60 cursor-pointer"
          >
            <Icon name="picture_as_pdf" className="w-[15px] h-[15px]" />
            <span>{busyAction === 'pdf-share' ? 'در حال ساخت PDF...' : 'اشتراک فایل PDF'}</span>
          </button>
          <button
            type="button"
            disabled={busyAction !== null}
            onClick={() => void handleDownloadPdf()}
            className="inline-flex items-center gap-1.5 min-h-[38px] px-2.5 py-1.5 rounded-xl bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant text-[11.5px] font-semibold cursor-pointer"
          >
            <Icon name="download" className="w-[15px] h-[15px]" />
            <span>{busyAction === 'pdf-download' ? 'دانلود...' : 'دانلود PDF'}</span>
          </button>
          <a
            href={smsHref}
            onClick={() => onNotify?.(`اپلیکیشن پیامک برای مانده حساب «${party.name}» باز شد.`)}
            className="inline-flex items-center gap-1.5 min-h-[38px] px-2.5 py-1.5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-[11.5px] font-semibold"
          >
            <Icon name="sms" className="w-[15px] h-[15px]" />
            <span>پیامک مانده (SMS)</span>
          </a>
          <button
            type="button"
            onClick={() => void handleCopyText()}
            className="inline-flex items-center gap-1.5 min-h-[38px] px-2.5 py-1.5 rounded-xl bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant text-[11.5px] font-semibold cursor-pointer"
          >
            <Icon name="content_copy" className="w-[15px] h-[15px]" />
            <span>کپی متن</span>
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 min-h-[38px] px-2.5 py-1.5 rounded-xl bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant text-[11.5px] font-semibold cursor-pointer"
          >
            <Icon name="print" className="w-[15px] h-[15px]" />
            <span>چاپ</span>
          </button>
        </div>

        <div className="bh-dialog-body p-4 flex flex-col gap-3 text-[11.5px]">
          <div className="overflow-x-auto">
            <table className="w-full text-right border-collapse">
              <thead>
                <tr className="border-b border-light-outline-variant text-[11px] text-light-on-surface-variant bg-light-surface-container-low/60 dark:bg-dark-surface-container/60">
                  <th className="py-2 px-2">تاریخ</th>
                  <th className="py-2 px-2">شماره سند/فاکتور</th>
                  <th className="py-2 px-2">شرح عملیات</th>
                  <th className="py-2 px-2 text-end">بدهکار</th>
                  <th className="py-2 px-2 text-end">بستانکار</th>
                  <th className="py-2 px-2 text-end">مانده</th>
                </tr>
              </thead>
              <tbody>
                {statement.rows.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-6 text-center text-light-on-surface-variant">
                      هیچ گردشی در این بازه زمانی برای «{party.name}» ثبت نشده است.
                    </td>
                  </tr>
                ) : (
                  statement.rows.map((r, i) => (
                    <tr key={`${r.docNumber}-${i}`} className="border-b border-light-outline-variant/50 break-inside-avoid">
                      <td className="py-2 px-2 tabular-nums whitespace-nowrap">{toPersianDigits(r.date)}</td>
                      <td className="py-2 px-2 font-mono whitespace-nowrap">{r.docNumber}</td>
                      <td className="py-2 px-2">{r.description}</td>
                      <td className="py-2 px-2 text-end tabular-nums">
                        {r.debit > 0 ? formatMoney(r.debit, currencyUnit, false) : '—'}
                      </td>
                      <td className="py-2 px-2 text-end tabular-nums">
                        {r.credit > 0 ? formatMoney(r.credit, currencyUnit, false) : '—'}
                      </td>
                      <td className="py-2 px-2 text-end font-bold tabular-nums whitespace-nowrap">
                        {r.runningBalance === 0
                          ? '۰'
                          : `${formatMoney(Math.abs(r.runningBalance), currencyUnit, false)} ${
                              r.runningBalance > 0 ? 'بد' : 'بس'
                            }`}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 p-3 rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container font-bold tabular-nums break-inside-avoid">
            <span>جمع بدهکار: {formatMoney(statement.totalDebit, currencyUnit)}</span>
            <span>جمع بستانکار: {formatMoney(statement.totalCredit, currencyUnit)}</span>
            <span className="text-light-primary dark:text-dark-primary">
              مانده نهایی: {closingStatusLabel}
            </span>
          </div>
        </div>
      </div>
    </motion.div>
  );

  return typeof document !== 'undefined'
    ? createPortal(<AnimatePresence>{dialog}</AnimatePresence>, document.body)
    : dialog;
};

/* ============================================================================
 * 4. Unified Opening Balance Wizard Modal (مانده اول دوره اشخاص، کالا، صندوق/بانک)
 * ============================================================================ */

export const OpeningBalanceWizardModal: React.FC<{
  open: boolean;
  parties: PartyRecord[];
  inventory: InventoryItem[];
  currencyUnit: CurrencyUnit;
  accountMapping?: AutoAccountMapping;
  lockedPeriodUntilShamsi?: string;
  accounts?: AccountNode[];
  fiscalYear?: string;
  onEmitOpeningJournal: (journal: JournalEntry) => void;
  onClose: () => void;
}> = ({
  open,
  parties,
  inventory,
  currencyUnit,
  accountMapping,
  lockedPeriodUntilShamsi,
  accounts,
  fiscalYear = '1404',
  onEmitOpeningJournal,
  onClose,
}) => {
  const defaultOpeningDate = `${toPersianDigits(normalizeFiscalYearCode(fiscalYear))}/01/01`;
  const [date, setDate] = useState(defaultOpeningDate);
  const [cashAccounts, setCashAccounts] = useState<CashAccountRecord[]>(() => loadStoredCashAccounts());
  const [errorMsg, setErrorMsg] = useState('');
  const capitalCode = resolveAccountCode('capital', accountMapping);

  useEffect(() => {
    if (open) {
      setDate(`${toPersianDigits(normalizeFiscalYearCode(fiscalYear))}/01/01`);
      setCashAccounts(loadStoredCashAccounts());
      setErrorMsg('');
    }
  }, [open, fiscalYear]);

  const previewResult = useMemo<{ journal: JournalEntry | null; error: string }>(() => {
    try {
      const journal = buildOpeningBalanceJournal({
        parties: parties.map((p) => ({
          name: p.name,
          code: p.code,
          openingBalanceIrr: p.openingBalance,
        })),
        inventory: inventory.map((i) => ({
          name: i.name,
          sku: i.sku,
          totalValueIrr: i.totalValue,
        })),
        cashAccounts: cashAccounts.map((ca) => ({
          title: ca.title,
          code: ca.code,
          openingBalanceIrr: ca.openingBalanceIrr,
        })),
        docNumber: `OPEN-${date.replace(/\//g, '').slice(0, 4)}`,
        date,
        accountMapping,
        lockedPeriodUntilShamsi,
        accounts,
      });
      return { journal, error: '' };
    } catch (err) {
      return {
        journal: null,
        error: err instanceof Error ? err.message : 'تاریخ یا دوره مالی سند افتتاحیه معتبر نیست.',
      };
    }
  }, [parties, inventory, cashAccounts, date, accountMapping, lockedPeriodUntilShamsi, accounts]);

  const previewJournal = previewResult.journal;
  const activeError = errorMsg || previewResult.error;
  const motionAllowed = useMotionAllowed();

  const dialog = (
    <AnimatePresence>
      {open && (
        <motion.div
          key="opening-balance-wizard-backdrop"
          className="fixed inset-0 z-[95] bh-dialog-child flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-sm no-print"
          role="dialog"
          aria-modal="true"
          aria-label="ویزارد ثبت سند مانده اول دوره"
          onClick={onClose}
          initial={motionAllowed ? { opacity: 0 } : false}
          animate={{ opacity: 1 }}
          exit={motionAllowed ? { opacity: 0 } : undefined}
          transition={BH_TRANSITION_FAST}
        >
          <motion.div
            onClick={(e) => e.stopPropagation()}
            initial={motionAllowed ? { opacity: 0, scale: 0.96, y: 12 } : false}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={motionAllowed ? { opacity: 0, scale: 0.97, y: 8 } : undefined}
            transition={BH_SPRING_SOFT}
            className="w-full max-w-2xl rounded-2xl bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant shadow-2xl bh-dialog-shell"
          >
        <div className="bh-dialog-header p-4 border-b border-light-outline-variant flex items-center justify-between">
          <div>
            <h3 className="font-title text-[15px] font-bold">ویزارد یکپارچه مانده اول دوره (سند افتتاحیه)</h3>
            <p className="text-[11px] text-light-on-surface-variant">
              تلفیق صندوق/بانک/POS، موجودی کالا و مانده اشخاص با تراز خودکار به سرمایه اول دوره ({toPersianDigits(capitalCode)})
            </p>
          </div>
          <button type="button" onClick={onClose} aria-label="بستن" className="cursor-pointer shrink-0">
            <Icon name="close" className="w-[18px] h-[18px]" />
          </button>
        </div>
        <div className="bh-dialog-body p-4 flex flex-col gap-3 text-[11.5px]">
          <label className="flex items-center gap-2">
            <span className="font-semibold">تاریخ سند افتتاحیه:</span>
            <input
              type="text"
              value={date}
              onChange={(e) => {
                setErrorMsg('');
                setDate(e.target.value);
              }}
              className="w-32 px-2.5 py-1 rounded-lg border border-light-outline-variant font-mono bg-light-surface-container-low dark:bg-dark-surface-container"
            />
          </label>
          {activeError && (
            <div
              role="alert"
              className="p-2.5 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-700 dark:text-rose-300 text-[11.5px] font-semibold"
            >
              {activeError}
            </div>
          )}
          <div className="p-3 rounded-xl bg-light-surface-container-low/34 dark:bg-dark-surface-container/34 border border-light-outline-variant space-y-1">
            <div>تعداد آرتیکل‌های سند: <strong>{toPersianDigits(previewJournal?.lineItems?.length ?? 0)}</strong></div>
            <div>جمع کل بدهکار / بستانکار (تراز کامل): <strong className="font-mono">{formatMoney(previewJournal?.debit ?? 0, currencyUnit)}</strong></div>
          </div>
          <div className="max-h-60 overflow-y-auto border border-light-outline-variant rounded-xl">
            <table className="w-full text-right text-[11px]">
              <thead className="bg-light-surface-container-low dark:bg-dark-surface-container sticky top-0">
                <tr>
                  <th className="py-1.5 px-2">کد</th>
                  <th className="py-1.5 px-2">شرح آرتیکل</th>
                  <th className="py-1.5 px-2 text-end">بدهکار</th>
                  <th className="py-1.5 px-2 text-end">بستانکار</th>
                </tr>
              </thead>
              <tbody>
                {(previewJournal?.lineItems ?? []).map((ln, idx) => (
                  <tr key={idx} className="border-t border-light-outline-variant/50">
                    <td className="py-1.5 px-2 font-mono">{ln.accountCode}</td>
                    <td className="py-1.5 px-2">{ln.description}</td>
                    <td className="py-1.5 px-2 text-end font-mono">{ln.debit > 0 ? formatMoney(ln.debit, currencyUnit, false) : '—'}</td>
                    <td className="py-1.5 px-2 text-end font-mono">{ln.credit > 0 ? formatMoney(ln.credit, currencyUnit, false) : '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="flex items-center justify-end gap-2">
            <button type="button" onClick={onClose} className="px-3 py-1.5 rounded-lg border border-light-outline-variant font-semibold cursor-pointer">
              بستن
            </button>
            <button
              type="button"
              disabled={Boolean(activeError) || !previewJournal}
              onClick={() => {
                setErrorMsg('');
                try {
                  const validated = buildOpeningBalanceJournal({
                    parties: parties.map((p) => ({
                      name: p.name,
                      code: p.code,
                      openingBalanceIrr: p.openingBalance,
                    })),
                    inventory: inventory.map((i) => ({
                      name: i.name,
                      sku: i.sku,
                      totalValueIrr: i.totalValue,
                    })),
                    cashAccounts: cashAccounts.map((ca) => ({
                      title: ca.title,
                      code: ca.code,
                      openingBalanceIrr: ca.openingBalanceIrr,
                    })),
                    docNumber: `OPEN-${date.replace(/\//g, '').slice(0, 4)}`,
                    date,
                    accountMapping,
                    lockedPeriodUntilShamsi,
                    accounts,
                  });
                  onEmitOpeningJournal(validated);
                  onClose();
                } catch (err) {
                  setErrorMsg(
                    err instanceof Error ? err.message : 'ثبت سند افتتاحیه در دوره قفل یا با تاریخ نامعتبر مجاز نیست.'
                  );
                }
              }}
              className="px-4 py-1.5 rounded-lg bg-emerald-600 text-white font-bold cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
            >
              صدور قطعی سند افتتاحیه
            </button>
          </div>
        </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );

  return typeof document !== 'undefined' ? createPortal(dialog, document.body) : dialog;
};

/* ============================================================================
 * 5. CHEQUE WEIGHTED AVERAGE MATURITY CALCULATOR (رأس‌گیری چک و فاکتور)
 * ============================================================================ */

export const ChequeAverageMaturityModal: React.FC<{
  open: boolean;
  cheques: ChequeItem[];
  currencyUnit: CurrencyUnit;
  onClose: () => void;
}> = ({ open, cheques, currencyUnit, onClose }) => {
  const [baseDate, setBaseDate] = useState<string>(() => getTodayShamsi());
  const [monthlyRate, setMonthlyRate] = useState<string>('0');
  const [direction, setDirection] = useState<'دریافتنی' | 'پرداختنی' | 'all'>('دریافتنی');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [manualRows, setManualRows] = useState<Array<{ id: string; label: string; dueDate: string; amount: string }>>([]);
  const [newLabel, setNewLabel] = useState('');
  const [newDate, setNewDate] = useState(() => getTodayShamsi());
  const [newAmt, setNewAmt] = useState('');
  const [manualErr, setManualErr] = useState('');
  const motionAllowed = useMotionAllowed();

  const candidateCheques = useMemo(() => {
    return cheques.filter((c) => {
      if (
        c.status === 'پاس شده' ||
        c.status === 'برگشتی' ||
        c.status === 'باطل شده' ||
        c.status === 'خرج شده' ||
        c.status === 'تضمینی'
      ) {
        return false;
      }
      if (direction === 'all') return true;
      return c.type === direction;
    });
  }, [cheques, direction]);

  useEffect(() => {
    if (!open) return;
    setSelectedIds(candidateCheques.map((c) => c.id));
  }, [open, direction, candidateCheques.length]);

  const result = useMemo(() => {
    const pickedCheques = candidateCheques
      .filter((c) => selectedIds.includes(c.id))
      .map((c) => ({
        id: c.id,
        label: `چک ${c.chequeNumber} — ${c.party}`,
        dueDate: c.dueDate,
        amountIrr: c.amount,
      }));
    const custom = manualRows
      .filter((r) => Number(r.amount) > 0)
      .map((r) => ({
        id: r.id,
        label: r.label || 'ردیف دستی',
        dueDate: r.dueDate,
        amountIrr: Number(r.amount) || 0,
      }));
    return computeChequesAverageMaturity({
      items: [...pickedCheques, ...custom],
      baseDateShamsi: baseDate,
      monthlyProfitRatePct: Number(monthlyRate) || 0,
    });
  }, [candidateCheques, selectedIds, manualRows, baseDate, monthlyRate]);

  const toggleId = (id: string) => {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const addManual = () => {
    setManualErr('');
    const amt = Number(newAmt);
    if (!Number.isFinite(amt) || amt <= 0) {
      setManualErr('مبلغ ردیف دستی باید بزرگ‌تر از صفر باشد.');
      return;
    }
    const due = newDate.trim() || baseDate;
    if (!isValidShamsiDate(due)) {
      setManualErr('تاریخ سررسید ردیف دستی نامعتبر است (فرمت صحیح: ۱۴۰۴/۱۲/۲۰).');
      return;
    }
    setManualRows((prev) => [
      ...prev,
      { id: `m-${Date.now()}`, label: newLabel.trim() || `فاکتور/چک دستی ${prev.length + 1}`, dueDate: due, amount: newAmt },
    ]);
    setNewLabel('');
    setNewAmt('');
  };

  const dialog = (
    <AnimatePresence>
      {open && (
        <motion.div
          key="cheque-avg-maturity-backdrop"
          className="fixed inset-0 z-[95] bh-dialog-child flex items-center justify-center p-3 sm:p-4 bg-slate-950/60 backdrop-blur-sm no-print"
          role="dialog"
          aria-modal="true"
          aria-label="ماشین‌حساب رأس‌گیری چک و فاکتور"
          onClick={onClose}
          initial={motionAllowed ? { opacity: 0 } : false}
          animate={{ opacity: 1 }}
          exit={motionAllowed ? { opacity: 0 } : undefined}
          transition={BH_TRANSITION_FAST}
        >
          <motion.div
            onClick={(e) => e.stopPropagation()}
            initial={motionAllowed ? { opacity: 0, scale: 0.96, y: 12 } : false}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={motionAllowed ? { opacity: 0, scale: 0.97, y: 8 } : undefined}
            transition={BH_SPRING_SOFT}
            className="w-full max-w-3xl rounded-2xl bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant shadow-2xl p-4 sm:p-5 max-h-[90dvh] overflow-y-auto flex flex-col gap-3 text-[12px]"
          >
        <div className="flex items-center justify-between gap-2 pb-2 border-b border-light-outline-variant dark:border-dark-outline-variant">
          <div>
            <h2 className="font-title text-[15px] font-bold">رأس‌گیری چک‌ها و فاکتورها (میانگین وزنی سررسید)</h2>
            <p className="text-[11px] text-light-on-surface-variant">محاسبه دقیق تاریخ سررسید معادل، تعداد روز میانگین و سود/بهره ماهانه</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="بستن"
            className="w-9 h-9 rounded-xl border border-light-outline-variant dark:border-dark-outline-variant flex items-center justify-center cursor-pointer"
          >
            <Icon name="close" className="w-[18px] h-[18px]" />
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
          <label className="flex flex-col gap-1">
            <span className="font-semibold text-[11px]">تاریخ مبدأ (شمسی)</span>
            <input
              type="text"
              value={baseDate}
              onChange={(e) => setBaseDate(e.target.value)}
              className="px-2.5 py-2 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant font-mono"
            />
          </label>
          <label className="flex flex-col gap-1">
            <span className="font-semibold text-[11px]">نرخ بهره / تنزیل ماهانه (٪)</span>
            <input
              type="number"
              step="0.1"
              min="0"
              value={monthlyRate}
              onChange={(e) => setMonthlyRate(e.target.value)}
              className="px-2.5 py-2 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant font-mono"
            />
          </label>
          <label className="flex flex-col gap-1">
            <span className="font-semibold text-[11px]">نوع چک‌های در جریان</span>
            <select
              value={direction}
              onChange={(e) => setDirection(e.target.value as 'دریافتنی' | 'پرداختنی' | 'all')}
              className="px-2.5 py-2 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant"
            >
              <option value="دریافتنی">چک‌های دریافتنی</option>
              <option value="پرداختنی">چک‌های پرداختنی</option>
              <option value="all">همه چک‌های در جریان</option>
            </select>
          </label>
        </div>

        {/* Summary KPI Strip */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
          <div className="p-2.5 rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant">
            <div className="text-[11px] text-light-on-surface-variant">تاریخ رأس (معادل)</div>
            <div className="text-[15px] font-bold text-emerald-700 dark:text-emerald-300 font-mono tabular-nums">
              {result.lines.length > 0 ? result.averageDueDateShamsi : '—'}
            </div>
          </div>
          <div className="p-2.5 rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant">
            <div className="text-[11px] text-light-on-surface-variant">میانگین مدت (از مبدأ)</div>
            <div className="text-[15px] font-bold tabular-nums">
              {result.lines.length > 0 ? `${toPersianDigits(result.avgDaysFromBase)} روز` : '—'}
            </div>
          </div>
          <div className="p-2.5 rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant">
            <div className="text-[11px] text-light-on-surface-variant">جمع مبالغ انتخابی</div>
            <div className="text-[13.5px] font-bold tabular-nums sensitive-money">
              {formatMoney(result.totalAmountIrr, currencyUnit)}
            </div>
          </div>
          <div className="p-2.5 rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant">
            <div className="text-[11px] text-light-on-surface-variant">سود / تنزیل تخمینی</div>
            <div className="text-[13.5px] font-bold text-amber-700 dark:text-amber-300 tabular-nums sensitive-money">
              {formatMoney(result.estimatedInterestIrr, currencyUnit)}
            </div>
          </div>
        </div>

        {/* Add Custom Invoice/Cheque Line */}
        {manualErr && (
          <div role="alert" className="p-2 rounded-lg bg-rose-500/10 border border-rose-500/30 text-rose-700 dark:text-rose-300 text-[11px] font-semibold">
            {manualErr}
          </div>
        )}
        <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 p-2.5 rounded-xl border border-dashed border-light-outline-variant dark:border-dark-outline-variant">
          <input
            type="text"
            value={newLabel}
            onChange={(e) => setNewLabel(e.target.value)}
            placeholder="شرح ردیف دستی (مثلاً چک جدید یا فاکتور)"
            className="sm:col-span-5 px-2.5 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant"
          />
          <input
            type="text"
            value={newDate}
            onChange={(e) => setNewDate(e.target.value)}
            placeholder="۱۴۰۴/۱۲/۲۰"
            className="sm:col-span-3 px-2.5 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant font-mono"
          />
          <div className="sm:col-span-3">
            <AmountInput
              value={newAmt}
              onValueChange={setNewAmt}
              placeholder="مبلغ (ریال)"
              className="w-full px-2.5 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant"
            />
          </div>
          <button
            type="button"
            onClick={addManual}
            className="sm:col-span-1 px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold cursor-pointer"
          >
            +
          </button>
        </div>

        {/* Selection Table */}
        <div className="overflow-x-auto max-h-64 border border-light-outline-variant dark:border-dark-outline-variant rounded-xl">
          <table className="w-full min-w-[520px] text-start border-collapse text-[11.5px]">
            <thead className="sticky top-0 bg-light-surface-container-low dark:bg-dark-surface-container">
              <tr className="border-b border-light-outline-variant dark:border-dark-outline-variant text-light-on-surface-variant">
                <th className="py-2 px-2 w-8 text-center">✓</th>
                <th className="py-2 px-2 text-start">چک / فاکتور</th>
                <th className="py-2 px-2 text-start">سررسید</th>
                <th className="py-2 px-2 text-end">مبلغ</th>
                <th className="py-2 px-2 text-end">اختلاف (روز)</th>
                <th className="py-2 px-2 text-center w-10" />
              </tr>
            </thead>
            <tbody className="divide-y divide-light-outline-variant/60 dark:divide-dark-outline-variant/60">
              {candidateCheques.map((c) => {
                const checked = selectedIds.includes(c.id);
                const detail = result.lines.find((l) => l.id === c.id);
                return (
                  <tr key={c.id} className={checked ? '' : 'opacity-50'}>
                    <td className="py-1.5 px-2 text-center">
                      <input type="checkbox" checked={checked} onChange={() => toggleId(c.id)} />
                    </td>
                    <td className="py-1.5 px-2 font-semibold">
                      چک {c.chequeNumber} — {c.party}
                    </td>
                    <td className="py-1.5 px-2 font-mono tabular-nums">{c.dueDate}</td>
                    <td className="py-1.5 px-2 text-end font-semibold tabular-nums sensitive-money">
                      {formatMoney(c.amount, currencyUnit, false)}
                    </td>
                    <td className="py-1.5 px-2 text-end tabular-nums">
                      {detail ? `${toPersianDigits(detail.daysFromBase)} روز` : '—'}
                    </td>
                    <td className="py-1.5 px-2 text-center text-light-on-surface-variant">—</td>
                  </tr>
                );
              })}
              {manualRows.map((m) => {
                const detail = result.lines.find((l) => l.id === m.id);
                return (
                  <tr key={m.id}>
                    <td className="py-1.5 px-2 text-center text-emerald-600 font-bold">●</td>
                    <td className="py-1.5 px-2 font-semibold">{m.label}</td>
                    <td className="py-1.5 px-2 font-mono tabular-nums">{m.dueDate}</td>
                    <td className="py-1.5 px-2 text-end font-semibold tabular-nums sensitive-money">
                      {formatMoney(Number(m.amount) || 0, currencyUnit, false)}
                    </td>
                    <td className="py-1.5 px-2 text-end tabular-nums">
                      {detail ? `${toPersianDigits(detail.daysFromBase)} روز` : '—'}
                    </td>
                    <td className="py-1.5 px-2 text-center">
                      <button
                        type="button"
                        onClick={() => setManualRows((prev) => prev.filter((x) => x.id !== m.id))}
                        className="text-rose-600 hover:underline cursor-pointer"
                        aria-label="حذف ردیف"
                      >
                        ×
                      </button>
                    </td>
                  </tr>
                );
              })}
              {candidateCheques.length === 0 && manualRows.length === 0 && (
                <tr>
                  <td colSpan={6} className="py-6 text-center text-light-on-surface-variant">
                    هیچ چکی در جریان برای این فیلتر یافت نشد؛ می‌توانید ردیف دستی اضافه کنید.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );

  return typeof document !== 'undefined' ? createPortal(dialog, document.body) : dialog;
};

