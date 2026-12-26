import React, { useMemo, useState } from 'react';
import {
  formatMoney,
  getTodayShamsi,
  toPersianDigits,
} from '../../core/domain/accountingData';
import type {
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
  DEFAULT_CASH_ACCOUNTS,
} from '../../core/services/holooCorporateEngine';
import { Icon } from './Icon';

const CASH_ACCOUNTS_STORAGE_KEY = 'bh_cash_accounts_v1';

export function loadStoredCashAccounts(): CashAccountRecord[] {
  if (typeof window === 'undefined') return DEFAULT_CASH_ACCOUNTS;
  try {
    const raw = window.localStorage.getItem(CASH_ACCOUNTS_STORAGE_KEY);
    if (!raw) return DEFAULT_CASH_ACCOUNTS;
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) && parsed.length > 0 ? parsed : DEFAULT_CASH_ACCOUNTS;
  } catch {
    return DEFAULT_CASH_ACCOUNTS;
  }
}

export function saveStoredCashAccounts(list: CashAccountRecord[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(CASH_ACCOUNTS_STORAGE_KEY, JSON.stringify(list));
  } catch {
    // ignore storage quota errors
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
  const [title, setTitle] = useState('');
  const [kind, setKind] = useState<CashAccountKind>('bank');
  const [code, setCode] = useState('');
  const [bankName, setBankName] = useState('');
  const [terminalOrAcc, setTerminalOrAcc] = useState('');
  const [openingBal, setOpeningBal] = useState('0');

  const liveBalances = useMemo(
    () => computeCashAccountBalances(accounts, journals),
    [accounts, journals]
  );

  const handleAdd = (e: React.FormEvent) => {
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
    setTitle('');
    setCode('');
    setBankName('');
    setTerminalOrAcc('');
    setOpeningBal('0');
    setFormOpen(false);
    onNotify?.(`حساب «${created.title}» به خزانه‌داری اضافه شد.`);
  };

  const totalIrr = liveBalances.reduce((s, r) => s + r.balanceIrr, 0);

  return (
    <article className="bg-light-surface-container-lowest/80 dark:bg-dark-surface-container-lowest/80 border border-light-outline-variant dark:border-dark-outline-variant rounded-2xl p-4 glass-bento flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="font-title text-[13.5px] font-bold flex items-center gap-1.5">
            <Icon name="account_balance" className="w-[17px] h-[17px] text-emerald-600" />
            <span>بانک‌ها، صندوق‌ها، کارت‌خوان (POS) و تنخواه‌گردان</span>
          </h3>
          <p className="text-[11px] text-light-on-surface-variant">
            مجموع نقدینگی کل: <strong className="sensitive-money font-mono">{formatMoney(totalIrr, currencyUnit)}</strong>
          </p>
        </div>
        {canManage && (
          <button
            type="button"
            onClick={() => setFormOpen((v) => !v)}
            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-600 text-white text-[11.5px] font-semibold cursor-pointer"
          >
            <Icon name={formOpen ? 'close' : 'add'} className="w-[15px] h-[15px]" />
            {formOpen ? 'بستن فرم' : 'افزودن حساب / صندوق / POS'}
          </button>
        )}
      </div>

      {formOpen && (
        <form onSubmit={handleAdd} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2 p-3 rounded-xl bg-light-surface-container-low/80 dark:bg-dark-surface-container/80 border border-light-outline-variant text-[11.5px]">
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
          <input
            type="number"
            dir="ltr"
            value={openingBal}
            onChange={(e) => setOpeningBal(e.target.value)}
            placeholder={`اول دوره (${currencyUnit === 'IRT' ? 'تومان' : 'ریال'})`}
            className="px-2.5 py-1.5 rounded-lg bg-white dark:bg-dark-surface-container-low border border-light-outline-variant font-mono"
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
            ثبت حساب در خزانه‌داری
          </button>
        </form>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
        {liveBalances.map(({ account, balanceIrr }) => (
          <div
            key={account.id}
            className="p-3 rounded-xl border border-light-outline-variant/80 bg-white/70 dark:bg-dark-surface-container/60 flex flex-col gap-1"
          >
            <div className="flex items-center justify-between gap-1 text-[10.5px]">
              <span className="px-1.5 py-0.5 rounded-full bg-emerald-500/12 text-emerald-700 dark:text-emerald-300 font-bold">
                {CASH_ACCOUNT_KIND_LABELS[account.kind]}
              </span>
              <span className="font-mono text-light-on-surface-variant">{account.code}</span>
            </div>
            <div className="font-bold text-[12px] truncate">{account.title}</div>
            {(account.terminalId || account.accountNumber) && (
              <div className="text-[10px] font-mono text-light-on-surface-variant truncate" dir="ltr">
                {account.terminalId || account.accountNumber}
              </div>
            )}
            <div className="text-[13px] font-extrabold font-mono sensitive-money text-emerald-700 dark:text-emerald-300 pt-0.5">
              {formatMoney(balanceIrr, currencyUnit)}
            </div>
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
  onConfirm: (cheque: ChequeItem, recipientParty: string, recipientCode?: string, endorsedJournal?: JournalEntry) => void;
  onClose: () => void;
}> = ({ cheque, currencyUnit, onConfirm, onClose }) => {
  const [recipient, setRecipient] = useState('');
  const [recipientCode, setRecipientCode] = useState('');
  const [err, setErr] = useState('');

  if (!cheque) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!recipient.trim()) {
      setErr('لطفاً نام تأمین‌کننده یا شخص ثالث گیرنده چک را وارد کنید.');
      return;
    }
    const journal = buildEndorsedChequeJournal({
      cheque,
      recipientParty: recipient.trim(),
      recipientPartyCode: recipientCode.trim() || undefined,
      docNumber: `DOC-END-${String(Date.now()).slice(-4)}`,
    });
    onConfirm(cheque, recipient.trim(), recipientCode.trim() || undefined, journal);
    setRecipient('');
    setRecipientCode('');
    setErr('');
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-sm no-print"
      role="dialog"
      aria-modal="true"
      aria-label="خرج کردن چک به شخص ثالث"
      onClick={onClose}
    >
      <form
        onSubmit={handleSubmit}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md rounded-2xl bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant shadow-2xl p-4 flex flex-col gap-3 text-[12px]"
      >
        <div className="flex items-center justify-between border-b border-light-outline-variant pb-2">
          <h3 className="font-title text-[14.5px] font-bold">خرج کردن چک به شخص ثالث</h3>
          <button type="button" onClick={onClose} className="p-1 rounded-full hover:bg-light-surface-container cursor-pointer">
            <Icon name="close" className="w-[17px] h-[17px]" />
          </button>
        </div>

        <div className="p-2.5 rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container text-[11px] space-y-0.5">
          <div>شماره چک: <strong className="font-mono">{cheque.chequeNumber}</strong> ({cheque.bank})</div>
          <div>صاحب اصلی چک (واگذارنده): <strong>{cheque.party}</strong></div>
          <div>مبلغ: <strong className="font-mono sensitive-money">{formatMoney(cheque.amount, currencyUnit)}</strong></div>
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

        {err && <div className="text-[11px] text-rose-600 font-semibold">{err}</div>}

        <div className="text-[10.5px] text-emerald-700 dark:text-emerald-300 bg-emerald-500/10 border border-emerald-500/25 rounded-lg p-2">
          سند دوبل به‌صورت صحیح صادر می‌شود: حساب پرداختنی به نام <strong>گیرنده جدید</strong> بدهکار و اسناد دریافتنی از حساب <strong>{cheque.party}</strong> بستانکار می‌گردد.
        </div>

        <div className="flex items-center justify-end gap-2 pt-1">
          <button type="button" onClick={onClose} className="px-3 py-1.5 rounded-lg border border-light-outline-variant font-semibold cursor-pointer">
            انصراف
          </button>
          <button type="submit" className="px-4 py-1.5 rounded-lg bg-indigo-600 text-white font-bold cursor-pointer">
            تأیید خرج‌کرد و ثبت سند
          </button>
        </div>
      </form>
    </div>
  );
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
  onClose: () => void;
  onNotify?: (msg: string) => void;
}> = ({ party, invoices, journals = [], currencyUnit, companyName = 'بیلیون حساب', onClose, onNotify }) => {
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');

  const statement = useMemo(() => {
    if (!party) return null;
    return buildPartyStatement({ party, invoices, journals, fromDate, toDate });
  }, [party, invoices, journals, fromDate, toDate]);

  if (!party || !statement) return null;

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
      `مانده نهایی: ${formatMoney(Math.abs(statement.closingBalance), currencyUnit)} ${statement.closingBalance > 0 ? '(بدهکار)' : statement.closingBalance < 0 ? '(بستانکار)' : '(تسویه)'}`,
    ];
    try {
      await navigator.clipboard.writeText(lines.join('\n'));
      onNotify?.('متن صورت‌حساب ریز گردش جهت ارسال به مشتری کپی شد.');
    } catch {
      onNotify?.('دسترسی به کلیپ‌بورد مسدود است.');
    }
  };

  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-sm print-only-container"
      role="dialog"
      aria-modal="true"
      aria-label="صورت‌حساب ریز گردش طرف حساب"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-4xl rounded-2xl bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant shadow-2xl bh-dialog-shell print-sheet"
      >
        <div className="bh-dialog-header p-4 border-b border-light-outline-variant flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-title text-[15px] font-bold">صورت‌حساب ریز گردش — {party.name}</h2>
            <p className="text-[11px] text-light-on-surface-variant">
              {companyName} · کد تفصیلی: <span className="font-mono">{party.code}</span> · تاریخ گزارش: {getTodayShamsi()}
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
            <button
              type="button"
              onClick={() => void handleCopyText()}
              className="px-2.5 py-1 rounded-lg bg-emerald-600 text-white text-[11px] font-semibold cursor-pointer"
            >
              کپی برای مشتری
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="px-2.5 py-1 rounded-lg bg-light-primary text-white text-[11px] font-semibold cursor-pointer"
            >
              چاپ / PDF
            </button>
            <button type="button" onClick={onClose} className="p-1 rounded-full hover:bg-light-surface-container cursor-pointer">
              <Icon name="close" className="w-[17px] h-[17px]" />
            </button>
          </div>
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
                    <tr key={`${r.docNumber}-${i}`} className="border-b border-light-outline-variant/50">
                      <td className="py-2 px-2 font-mono whitespace-nowrap">{r.date}</td>
                      <td className="py-2 px-2 font-mono whitespace-nowrap">{r.docNumber}</td>
                      <td className="py-2 px-2">{r.description}</td>
                      <td className="py-2 px-2 text-end font-mono tabular-nums">
                        {r.debit > 0 ? formatMoney(r.debit, currencyUnit, false) : '—'}
                      </td>
                      <td className="py-2 px-2 text-end font-mono tabular-nums">
                        {r.credit > 0 ? formatMoney(r.credit, currencyUnit, false) : '—'}
                      </td>
                      <td className="py-2 px-2 text-end font-mono font-bold tabular-nums whitespace-nowrap">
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

          <div className="flex flex-wrap items-center justify-between gap-2 p-3 rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container font-bold">
            <span>جمع بدهکار: {formatMoney(statement.totalDebit, currencyUnit)}</span>
            <span>جمع بستانکار: {formatMoney(statement.totalCredit, currencyUnit)}</span>
            <span className="text-light-primary dark:text-dark-primary">
              مانده نهایی:{' '}
              {statement.closingBalance === 0
                ? 'تسویه'
                : `${formatMoney(Math.abs(statement.closingBalance), currencyUnit)} ${
                    statement.closingBalance > 0 ? '(بدهکار)' : '(بستانکار)'
                  }`}
            </span>
          </div>
        </div>
      </div>
    </div>
  );
};

/* ============================================================================
 * 4. Unified Opening Balance Wizard Modal (مانده اول دوره اشخاص، کالا، صندوق/بانک)
 * ============================================================================ */

export const OpeningBalanceWizardModal: React.FC<{
  open: boolean;
  parties: PartyRecord[];
  inventory: InventoryItem[];
  currencyUnit: CurrencyUnit;
  onEmitOpeningJournal: (journal: JournalEntry) => void;
  onClose: () => void;
}> = ({ open, parties, inventory, currencyUnit, onEmitOpeningJournal, onClose }) => {
  const [date, setDate] = useState('۱۴۰۴/۰۱/۰۱');
  const [cashAccounts] = useState<CashAccountRecord[]>(() => loadStoredCashAccounts());

  const previewJournal = useMemo(
    () =>
      buildOpeningBalanceJournal({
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
      }),
    [parties, inventory, cashAccounts, date]
  );

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-[75] flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-sm no-print"
      role="dialog"
      aria-modal="true"
      aria-label="ویزارد ثبت سند مانده اول دوره"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-2xl rounded-2xl bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant shadow-2xl bh-dialog-shell"
      >
        <div className="bh-dialog-header p-4 border-b border-light-outline-variant flex items-center justify-between">
          <div>
            <h3 className="font-title text-[15px] font-bold">ویزارد یکپارچه مانده اول دوره (سند افتتاحیه)</h3>
            <p className="text-[11px] text-light-on-surface-variant">
              تلفیق صندوق/بانک/POS، موجودی کالا و مانده اشخاص با تراز خودکار به سرمایه اول دوره (۵۰۱۰۱)
            </p>
          </div>
          <button type="button" onClick={onClose} className="p-1 rounded-full hover:bg-light-surface-container cursor-pointer">
            <Icon name="close" className="w-[17px] h-[17px]" />
          </button>
        </div>
        <div className="bh-dialog-body p-4 flex flex-col gap-3 text-[11.5px]">
          <label className="flex items-center gap-2">
            <span className="font-semibold">تاریخ سند افتتاحیه:</span>
            <input
              type="text"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className="w-32 px-2.5 py-1 rounded-lg border border-light-outline-variant font-mono bg-light-surface-container-low dark:bg-dark-surface-container"
            />
          </label>
          <div className="p-3 rounded-xl bg-light-surface-container-low/75 dark:bg-dark-surface-container/75 border border-light-outline-variant space-y-1">
            <div>تعداد آرتیکل‌های سند: <strong>{toPersianDigits(previewJournal.lineItems?.length ?? 0)}</strong></div>
            <div>جمع کل بدهکار / بستانکار (تراز کامل): <strong className="font-mono">{formatMoney(previewJournal.debit, currencyUnit)}</strong></div>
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
                {(previewJournal.lineItems ?? []).map((ln, idx) => (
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
              onClick={() => {
                onEmitOpeningJournal(previewJournal);
                onClose();
              }}
              className="px-4 py-1.5 rounded-lg bg-emerald-600 text-white font-bold cursor-pointer"
            >
              صدور قطعی سند افتتاحیه
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
