import { Icon } from "../Icon";
import React, { useEffect, useMemo, useRef, useState } from "react";
import { motion } from "motion/react";
import { getTodayShamsi, toPersianDigits } from "../../../core/domain/accountingData";
import { isValidShamsiDate, normalizeFiscalYearCode, normalizeShamsiDatePadded } from "../../../core/domain/accountingPrimitives";
import { detectDuplicateJournal } from "../../../core/services/enterpriseEngines";
import { loadAiBusinessRules, suggestAccountForDescription } from "../../../core/services/aiAdvancedCopilot";
import { AccountNode, JournalEntry, PartyRecord, VoucherType } from "../../../core/domain/types";
import { AmountInput } from "../UiPrimitives";
import { BH_SPRING, BH_TRANSITION_FAST, useMotionAllowed } from "../MotionPrimitives";
import { ModalPortal } from "../ModalPortal";

interface DraftJournalLine {
  id: string;
  accountCode: string;
  accountName: string;
  partyName: string;
  costCenter: string;
  projectCode: string;
  description: string;
  debit: string;
  credit: string;
}

/* 3. New / Edit Compound Journal Entry Modal */
export const NewJournalModal: React.FC<{
  open: boolean;
  prefill?: Partial<JournalEntry> | null;
  editJournal?: JournalEntry | null;
  existingJournals?: JournalEntry[];
  accounts?: AccountNode[];
  parties?: PartyRecord[];
  onClose: () => void;
  onCreate: (entry: JournalEntry) => void;
  onUpdate?: (entry: JournalEntry) => void;
  nextSeq: number;
  fiscalYear?: string;
}> = ({
  open,
  prefill,
  editJournal = null,
  existingJournals = [],
  accounts = [],
  parties = [],
  onClose,
  onCreate,
  onUpdate,
  nextSeq,
  fiscalYear = '1404',
}) => {
  const buildLinesFromSource = (src?: Partial<JournalEntry> | null): DraftJournalLine[] => {
    if (src?.lineItems && src.lineItems.length >= 2) {
      return src.lineItems.map((l, idx) => ({
        id: `jl-${idx}-${Date.now()}`,
        accountCode: l.accountCode,
        accountName: l.accountName,
        partyName: l.partyName ?? '',
        costCenter: l.costCenter ?? '',
        projectCode: l.projectCode ?? '',
        description: l.description ?? src.description ?? '',
        debit: String(Math.round(l.debit || 0)),
        credit: String(Math.round(l.credit || 0)),
      }));
    }
    const baseAmt = Math.round(src?.debit || src?.credit || 25_000_000);
    return [
      {
        id: `jl-0-${Date.now()}`,
        accountCode: src?.accountCode ?? '10401',
        accountName: src?.accountName ?? 'حساب‌های دریافتنی تجاری',
        partyName: src?.partyName ?? '',
        costCenter: '',
        projectCode: '',
        description: src?.description ?? '',
        debit: String(baseAmt),
        credit: '0',
      },
      {
        id: `jl-1-${Date.now()}`,
        accountCode: '60101',
        accountName: 'درآمد فروش کالا و خدمات',
        partyName: src?.partyName ?? '',
        costCenter: '',
        projectCode: '',
        description: src?.description ?? '',
        debit: '0',
        credit: String(baseAmt),
      },
    ];
  };

  const [date, setDate] = useState(() => getTodayShamsi());
  const [voucherType, setVoucherType] = useState<VoucherType>('عمومی');
  const [costCenter, setCostCenter] = useState('ستاد مرکزی');
  const [description, setDescription] = useState('');
  const [status, setStatus] = useState<'قطعی' | 'پیش‌نویس'>('پیش‌نویس');
  const [lines, setLines] = useState<DraftJournalLine[]>(() => buildLinesFromSource(null));
  const [activeLineIdx, setActiveLineIdx] = useState(1);
  const [error, setError] = useState('');
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const [balanceNotice, setBalanceNotice] = useState('');
  const [initialSnap, setInitialSnap] = useState('');
  const firstCodeInputRef = useRef<HTMLInputElement>(null);
  const motionAllowed = useMotionAllowed();

  useEffect(() => {
    if (!open) return;
    const src = editJournal ?? prefill ?? null;
    const initDate = src?.date || getTodayShamsi();
    const initType = src?.voucherType ?? 'عمومی';
    const initCC = src?.costCenter ?? 'ستاد مرکزی';
    const initDesc = src?.description ?? '';
    const initStatus = editJournal ? editJournal.status : 'پیش‌نویس';
    const initLines = buildLinesFromSource(src);
    setDate(initDate);
    setVoucherType(initType);
    setCostCenter(initCC);
    setDescription(initDesc);
    setStatus(initStatus);
    setLines(initLines);
    setActiveLineIdx(1);
    setError('');
    setConfirmDiscard(false);
    setBalanceNotice('');
    setInitialSnap(
      JSON.stringify({
        date: initDate,
        voucherType: initType,
        costCenter: initCC,
        description: initDesc,
        status: initStatus,
        lines: initLines.map((l) => [l.accountCode, l.partyName, l.costCenter, l.projectCode, l.description, l.debit, l.credit]),
      })
    );
  }, [open, editJournal, prefill]);

  const totalDebit = useMemo(
    () => lines.reduce((s, l) => s + Math.max(0, Math.round(Number(l.debit) || 0)), 0),
    [lines]
  );
  const totalCredit = useMemo(
    () => lines.reduce((s, l) => s + Math.max(0, Math.round(Number(l.credit) || 0)), 0),
    [lines]
  );
  const imbalanceDiff = totalDebit - totalCredit;
  const isBalanced = totalDebit > 0 && imbalanceDiff === 0;

  const firstAccCode = lines[0]?.accountCode ?? '10101';
  const dupMatch = useMemo(() => {
    if (editJournal) return null;
    return detectDuplicateJournal(
      {
        date,
        accountCode: firstAccCode,
        debit: totalDebit,
        credit: 0,
        description,
      },
      existingJournals
    );
  }, [editJournal, date, firstAccCode, totalDebit, description, existingJournals]);

  if (!open) return null;

  const currentSnap = JSON.stringify({
    date,
    voucherType,
    costCenter,
    description,
    status,
    lines: lines.map((l) => [l.accountCode, l.partyName, l.costCenter, l.projectCode, l.description, l.debit, l.credit]),
  });
  const isDirty = initialSnap !== '' && currentSnap !== initialSnap;

  const requestClose = () => {
    if (isDirty && !confirmDiscard) {
      setConfirmDiscard(true);
      return;
    }
    setConfirmDiscard(false);
    onClose();
  };

  const updateLine = (idx: number, patch: Partial<DraftJournalLine>) => {
    setLines((prev) => prev.map((l, i) => (i === idx ? { ...l, ...patch } : l)));
  };

  const triggerAutoBalance = () => {
    const targetIdx = Math.min(lines.length - 1, Math.max(0, activeLineIdx));
    if (totalDebit === 0 && totalCredit === 0) {
      setLines((prev) =>
        prev.map((l, i) =>
          i === 0 ? { ...l, debit: '25000000', credit: '0' } : i === 1 ? { ...l, debit: '0', credit: '25000000' } : l
        )
      );
      setBalanceNotice('مبلغ پایه ۲۵,۰۰۰,۰۰۰ ریال برای توازن دوطرفه درج شد.');
      return;
    }
    if (imbalanceDiff === 0) {
      setBalanceNotice(
        `سند هم‌اکنون متوازن است (جمع دو طرف: ${toPersianDigits(totalDebit.toLocaleString('en-US'))} ریال).`
      );
      return;
    }
    setLines((prev) =>
      prev.map((l, i) => {
        if (i !== targetIdx) return l;
        const curDr = Math.max(0, Math.round(Number(l.debit) || 0));
        const curCr = Math.max(0, Math.round(Number(l.credit) || 0));
        if (imbalanceDiff > 0) {
          // Need more credit
          return { ...l, debit: '0', credit: String(curCr + imbalanceDiff) };
        }
        // Need more debit
        return { ...l, debit: String(curDr + Math.abs(imbalanceDiff)), credit: '0' };
      })
    );
    setBalanceNotice(
      `اختلاف ${toPersianDigits(Math.abs(imbalanceDiff).toLocaleString('en-US'))} ریال در ردیف ${toPersianDigits(targetIdx + 1)} تراز شد (F9 / Alt+B).`
    );
  };

  const isEditLockedFinal = Boolean(editJournal && editJournal.status === 'قطعی');

  const submitCore = (keepOpen = false) => {
    if (isEditLockedFinal) {
      setError('سند قطعی‌شده غیرقابل ویرایش است. برای اصلاح، از «سند معکوس / برگشتی» استفاده کنید.');
      return;
    }
    const cleanDate = normalizeShamsiDatePadded(date.trim() || getTodayShamsi());
    if (!isValidShamsiDate(cleanDate)) {
      setError(`تاریخ سند (${date || 'خالی'}) از نظر تقویم شمسی معتبر نیست.`);
      return;
    }
    if (!description.trim()) {
      setError('شرح کلی سند روزنامه الزامی است.');
      return;
    }
    const cleanLines = lines
      .map((l) => ({
        accountCode: l.accountCode.trim(),
        accountName: l.accountName.trim() || `حساب ${l.accountCode.trim()}`,
        partyName: l.partyName.trim() || undefined,
        costCenter: l.costCenter.trim() || undefined,
        projectCode: l.projectCode.trim() || undefined,
        description: l.description.trim() || description.trim(),
        debit: Math.max(0, Math.round(Number(l.debit) || 0)),
        credit: Math.max(0, Math.round(Number(l.credit) || 0)),
      }))
      .filter((l) => l.accountCode.length > 0 && (l.debit > 0 || l.credit > 0));

    if (cleanLines.length < 2) {
      setError('سند حسابداری باید حداقل ۲ آرتیکل معتبر (بدهکار و بستانکار) داشته باشد.');
      return;
    }
    const sumDr = cleanLines.reduce((s, l) => s + l.debit, 0);
    const sumCr = cleanLines.reduce((s, l) => s + l.credit, 0);
    if (sumDr <= 0 || sumDr !== sumCr) {
      setError(
        `سند نامتوازن است! اختلاف بدهکار و بستانکار: ${toPersianDigits(Math.abs(sumDr - sumCr).toLocaleString('en-US'))} ریال (از کلید F9 برای تراز خودکار استفاده کنید).`
      );
      return;
    }

    if (editJournal && onUpdate) {
      onUpdate({
        ...editJournal,
        date: cleanDate,
        description: description.trim(),
        accountCode: cleanLines[0].accountCode,
        accountName: cleanLines[0].accountName,
        partyName: cleanLines[0].partyName ?? editJournal.partyName,
        costCenter,
        voucherType,
        debit: sumDr,
        credit: sumCr,
        status,
        lineItems: cleanLines,
      });
      setError('');
      setConfirmDiscard(false);
      onClose();
      return;
    }

    const maxExistingSeq = existingJournals.reduce((max, j) => {
      const ascii = (j.docNumber || '')
        .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 1776))
        .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 1632));
      const m = ascii.match(/(\d+)\s*$/);
      const n = m ? Number(m[1]) : 0;
      return Number.isFinite(n) && n > max ? n : max;
    }, Math.max(530, 528 + nextSeq - 1));
    const fyCode = normalizeFiscalYearCode(fiscalYear);
    const docNum = `DOC-${fyCode}-${String(maxExistingSeq + 1).padStart(4, '0')}`;
    onCreate({
      id: `j-${Date.now()}`,
      docNumber: docNum,
      date: cleanDate,
      description: description.trim(),
      accountCode: cleanLines[0].accountCode,
      accountName: cleanLines[0].accountName,
      partyName: cleanLines[0].partyName,
      costCenter,
      voucherType,
      debit: sumDr,
      credit: sumCr,
      status,
      reference: `REF-${nextSeq}`,
      lineItems: cleanLines,
    });
    setDescription('');
    setLines(buildLinesFromSource(null));
    setError('');
    setConfirmDiscard(false);
    setBalanceNotice(keepOpen ? `سند ${docNum} ثبت شد — آماده ورود سند بعدی.` : '');
    if (keepOpen) {
      window.setTimeout(() => firstCodeInputRef.current?.focus(), 30);
    } else {
      onClose();
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    submitCore(false);
  };

  const handleModalKeyDown = (e: React.KeyboardEvent<HTMLFormElement>) => {
    if (e.key === 'F9' || (e.altKey && e.key.toLowerCase() === 'b')) {
      e.preventDefault();
      e.stopPropagation();
      triggerAutoBalance();
    } else if (e.altKey && e.key === 'Enter' && !editJournal) {
      e.preventDefault();
      e.stopPropagation();
      submitCore(true);
    } else if (e.altKey && e.key.toLowerCase() === 's') {
      e.preventDefault();
      e.stopPropagation();
      submitCore(false);
    } else if (
      e.key === 'Enter' &&
      !(e.target instanceof HTMLTextAreaElement) &&
      !(e.target instanceof HTMLButtonElement)
    ) {
      e.preventDefault();
      const focusables = Array.from(
        e.currentTarget.querySelectorAll<HTMLElement>('input, select, textarea, button[type="submit"]')
      ).filter((el) => !el.hasAttribute('disabled'));
      const idx = focusables.indexOf(e.target as HTMLElement);
      if (idx >= 0 && idx < focusables.length - 1) {
        focusables[idx + 1].focus();
      }
    }
  };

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
      onClick={requestClose}
    >
      <motion.form
        initial={motionAllowed ? { opacity: 0, scale: 0.95, y: 12 } : false}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={motionAllowed ? { opacity: 0, scale: 0.96, y: 8 } : undefined}
        transition={BH_SPRING}
        onSubmit={handleSubmit}
        onKeyDown={handleModalKeyDown}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-4xl rounded-t-3xl sm:rounded-2xl bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant p-4 pb-[calc(1.25rem+env(safe-area-inset-bottom,0px))] sm:p-5 flex flex-col gap-3 text-[12px] max-h-[92dvh] overflow-y-auto shadow-2xl"
      >
        <div className="flex items-center justify-between gap-2 border-b border-light-outline-variant pb-2">
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className="font-title text-[15px] font-bold">
                {editJournal
                  ? `ویرایش سند مرکب ${editJournal.docNumber}`
                  : 'ثبت سند حسابداری مرکب (N آرتیکل متوازن)'}
              </h2>
              {isDirty && (
                <span className="shrink-0 inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-800 dark:text-amber-300 border border-amber-500/30 text-[11px] font-bold">
                  <span className="w-1.5 h-1.5 rounded-full bg-amber-500" aria-hidden="true" />
                  تغییرات ذخیره‌نشده
                </span>
              )}
            </div>
            <span className="text-[11px] text-light-on-surface-variant">
              توازن هوشمند: <kbd dir="ltr" className="font-mono">F9</kbd> · ذخیره: <kbd dir="ltr" className="font-mono">Alt+S</kbd>
              {!editJournal ? (
                <>
                  {' '}· ثبت و بعدی: <kbd dir="ltr" className="font-mono">Alt+Enter</kbd>
                </>
              ) : null}
            </span>
          </div>
          <button type="button" onClick={requestClose} aria-label="بستن" className="cursor-pointer shrink-0">
            <Icon name="close" className="w-[18px] h-[18px]" />
          </button>
        </div>

        {confirmDiscard && (
          <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-xl bg-amber-500/15 border border-amber-500/40 text-amber-900 dark:text-amber-200 text-[11.5px] font-semibold">
            <span>تغییرات ذخیره‌نشده دارید. مطمئن هستید که می‌خواهید بدون ذخیره خارج شوید؟</span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setConfirmDiscard(false)}
                className="px-2.5 py-1 rounded-lg bg-white/80 dark:bg-slate-800 border border-amber-500/30 text-[11px] font-bold cursor-pointer"
              >
                ادامه ویرایش
              </button>
              <button
                type="button"
                onClick={() => {
                  setConfirmDiscard(false);
                  onClose();
                }}
                className="px-2.5 py-1 rounded-lg bg-rose-600 text-white text-[11px] font-bold cursor-pointer"
              >
                بستن بدون ذخیره
              </button>
            </div>
          </div>
        )}

        <datalist id="journal-accounts-list">
          {accounts.map((acc) => (
            <option key={acc.code} value={acc.code}>
              {acc.title} ({acc.group})
            </option>
          ))}
        </datalist>

        {!editJournal && (
          <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
            <span className="text-light-on-surface-variant font-semibold">الگوی سریع متوازن:</span>
            {[
              {
                label: 'اجاره دفتر',
                type: 'عمومی' as VoucherType,
                desc: 'پرداخت اجاره ماهیانه دفتر مرکزی',
                dr: ['70401', 'هزینه‌های عمومی و اداری'],
                cr: ['10201', 'بانک و خزانه'],
              },
              {
                label: 'کارمزد بانکی',
                type: 'خزانه‌داری' as VoucherType,
                desc: 'کسر کارمزد خدمات و انتقال بانکی',
                dr: ['70405', 'هزینه کارمزد و سود بانکی'],
                cr: ['10201', 'بانک و خزانه'],
              },
              {
                label: 'شارژ تنخواه',
                type: 'خزانه‌داری' as VoucherType,
                desc: 'واریز شارژ تنخواه‌گردان دفتر',
                dr: ['10102', 'تنخواه‌گردان'],
                cr: ['10201', 'بانک و خزانه'],
              },
              {
                label: 'تسویه تامین‌کننده',
                type: 'خزانه‌داری' as VoucherType,
                desc: 'پرداخت علی‌الحساب یا تسویه تامین‌کننده',
                dr: ['30101', 'حساب‌های پرداختنی تجاری'],
                cr: ['10201', 'بانک و خزانه'],
              },
            ].map((p) => (
              <button
                key={p.label}
                type="button"
                onClick={() => {
                  setVoucherType(p.type);
                  setDescription(p.desc);
                  setLines([
                    {
                      id: `dl-p-dr-${Date.now()}`,
                      accountCode: p.dr[0],
                      accountName: p.dr[1],
                      partyName: '',
                      costCenter: '',
                      projectCode: '',
                      description: p.desc,
                      debit: '10000000',
                      credit: '0',
                    },
                    {
                      id: `dl-p-cr-${Date.now() + 1}`,
                      accountCode: p.cr[0],
                      accountName: p.cr[1],
                      partyName: '',
                      costCenter: '',
                      projectCode: '',
                      description: p.desc,
                      debit: '0',
                      credit: '10000000',
                    },
                  ]);
                  setBalanceNotice(`الگوی متوازن «${p.label}» اعمال شد؛ مبلغ دلخواه را ویرایش کنید.`);
                }}
                className="px-2 py-1 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant hover:border-light-primary font-medium cursor-pointer whitespace-nowrap"
              >
                + {p.label}
              </button>
            ))}
          </div>
        )}

        {isEditLockedFinal && (
          <div className="p-2.5 rounded-xl bg-rose-500/12 border border-rose-500/35 text-rose-800 dark:text-rose-200 text-[11.5px] font-semibold">
            🔒 سند {editJournal?.docNumber} قطعی شده و غیرقابل ویرایش است. برای اصلاح از «سند معکوس / برگشتی» استفاده کنید.
          </div>
        )}

        {error && <div className="animate-shake p-2.5 rounded-lg bg-light-error-container text-light-on-error-container font-semibold">{error}</div>}
        {balanceNotice && <div className="p-2 rounded-lg bg-emerald-500/15 text-emerald-800 dark:text-emerald-200 text-[11px] font-semibold">{balanceNotice}</div>}
        {dupMatch && (
          <div className="p-2 rounded-lg bg-amber-500/15 border border-amber-500/30 text-amber-800 dark:text-amber-300 text-[11px]">
            ⚠️ هشدار ثبت تکراری: سندی با همین تاریخ، حساب ({dupMatch.accountCode}) و مبلغ مشابه در شماره{' '}
            <strong className="font-mono">{dupMatch.docNumber}</strong> ثبت شده است.
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-4 gap-2">
          <label className="flex flex-col gap-1">
            <span className="font-semibold">تاریخ سند</span>
            <input type="text" value={date} onChange={(e) => setDate(e.target.value)} className="px-2.5 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant font-mono" />
          </label>
          <label className="flex flex-col gap-1">
            <span className="font-semibold">نوع سند</span>
            <select value={voucherType} onChange={(e) => setVoucherType(e.target.value as VoucherType)} className="px-2 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant">
              {['عمومی', 'فروش', 'خرید', 'خزانه‌داری', 'حقوق', 'استهلاک'].map((t) => (
                <option key={t} value={t}>{t}</option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1">
            <span className="font-semibold">مرکز هزینه</span>
            <input type="text" value={costCenter} onChange={(e) => setCostCenter(e.target.value)} className="px-2.5 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant" />
          </label>
          <label className="flex flex-col gap-1">
            <span className="font-semibold">وضعیت ثبت</span>
            <select value={status} onChange={(e) => setStatus(e.target.value as 'قطعی' | 'پیش‌نویس')} className="px-2.5 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant">
              <option value="پیش‌نویس">پیش‌نویس (نیازمند بررسی)</option>
              <option value="قطعی">سند قطعی</option>
            </select>
          </label>
        </div>

        <label className="flex flex-col gap-1">
          <span className="font-semibold">شرح کلی سند روزنامه *</span>
          <input
            type="text"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="شرح کامل رویداد مالی (مثلاً: ثبت هزینه اجاره و کرایه حمل با مالیات ارزش افزوده)..."
            className="px-2.5 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant"
          />
        </label>

        {description.trim().length >= 2 && (() => {
          const suggestions = suggestAccountForDescription({
            description,
            journals: existingJournals,
            rules: loadAiBusinessRules(),
            availableAccounts: accounts,
          });
          if (suggestions.length === 0) return null;
          return (
            <div className="flex flex-wrap items-center gap-1.5 text-[10.5px] -mt-1">
              <span className="inline-flex items-center gap-1 text-[#6760FD] dark:text-indigo-300 font-bold">
                <Icon name="auto_awesome" className="w-3.5 h-3.5" />
                <span>پیشنهاد کد حساب:</span>
              </span>
              {suggestions.map((sg) => (
                <button
                  key={sg.code}
                  type="button"
                  title={sg.reason}
                  onClick={() => {
                    setLines((prev) => {
                      const targetIdx = prev.findIndex((l) => !l.accountCode.trim());
                      const idx = targetIdx >= 0 ? targetIdx : 0;
                      return prev.map((l, i) =>
                        i === idx ? { ...l, accountCode: sg.code, accountName: sg.title } : l
                      );
                    });
                  }}
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#6760FD]/10 hover:bg-[#6760FD]/20 border border-[#6760FD]/25 text-[var(--aura-text-primary)] font-semibold cursor-pointer transition-colors"
                >
                  <span className="tabular-nums font-mono text-[#6760FD] dark:text-indigo-300">{sg.code}</span>
                  <span>{sg.title}</span>
                </button>
              ))}
            </div>
          );
        })()}

        {/* Compound Lines Table */}
        <div className="rounded-xl border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low/50 dark:bg-dark-surface-container/50 p-2.5 flex flex-col gap-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="font-bold text-[12px]">ردیف‌های آرتیکل سند ({toPersianDigits(lines.length)} سطر)</span>
              <span
                className={`px-2 py-0.5 rounded-full text-[11px] font-bold ${
                  isBalanced
                    ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                    : 'bg-rose-500/15 text-rose-700 dark:text-rose-300'
                }`}
              >
                {isBalanced
                  ? 'تراز دوبل برقرار است'
                  : `اختلاف تراز: ${toPersianDigits(Math.abs(imbalanceDiff).toLocaleString('en-US'))} ریال`}
              </span>
            </div>
            <button
              type="button"
              onClick={() => {
                setLines((prev) => [
                  ...prev,
                  {
                    id: `jl-${Date.now()}-${prev.length}`,
                    accountCode: '',
                    accountName: '',
                    partyName: '',
                    costCenter: '',
                    projectCode: '',
                    description: description.trim(),
                    debit: '0',
                    credit: '0',
                  },
                ]);
                setActiveLineIdx(lines.length);
              }}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-light-tertiary text-white text-[11px] font-semibold cursor-pointer"
            >
              <Icon name="add" className="w-[14px] h-[14px]" />
              افزودن آرتیکل
            </button>
          </div>

          {/* Mobile Stacked Card Editor (< md) */}
          <div className="md:hidden space-y-2.5">
            {lines.map((line, idx) => (
              <div
                key={line.id}
                onFocus={() => setActiveLineIdx(idx)}
                className={`p-3 rounded-xl border space-y-2 ${
                  activeLineIdx === idx
                    ? 'bg-light-surface-container-lowest dark:bg-dark-surface-container-low border-light-primary/50 shadow-xs'
                    : 'bg-light-surface-container-lowest/75 dark:bg-dark-surface-container-low/75 border-light-outline-variant'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono font-bold text-[11px] text-light-on-surface-variant">
                    آرتیکل #{toPersianDigits(idx + 1)}
                  </span>
                  <button
                    type="button"
                    disabled={lines.length <= 2}
                    onClick={() => setLines((prev) => prev.filter((_, i) => i !== idx))}
                    className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-rose-600 hover:bg-rose-500/15 disabled:opacity-30 cursor-pointer text-[11px] font-semibold"
                  >
                    <Icon name="delete" className="w-[14px] h-[14px]" />
                    <span>حذف</span>
                  </button>
                </div>
                <div className="grid grid-cols-3 gap-1.5">
                  <input
                    type="text"
                    inputMode="numeric"
                    list="journal-accounts-list"
                    value={line.accountCode}
                    onChange={(e) => {
                      const code = e.target.value;
                      const found = accounts.find((a) => a.code === code.trim());
                      updateLine(idx, {
                        accountCode: code,
                        accountName: found ? found.title : line.accountName,
                      });
                    }}
                    placeholder="کد حساب"
                    className="px-2 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant font-mono"
                  />
                  <input
                    type="text"
                    value={line.accountName}
                    onChange={(e) => updateLine(idx, { accountName: e.target.value })}
                    placeholder="عنوان حساب..."
                    className="col-span-2 px-2 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant"
                  />
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  <AmountInput
                    value={line.debit}
                    onValueChange={(val) => {
                      updateLine(idx, {
                        debit: val,
                        credit: Number(val) > 0 ? '0' : line.credit,
                      });
                    }}
                    placeholder="بدهکار (ریال)"
                    ariaLabel={`بدهکار ردیف ${idx + 1}`}
                    className="w-full px-2 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant text-end"
                  />
                  <AmountInput
                    value={line.credit}
                    onValueChange={(val) => {
                      updateLine(idx, {
                        credit: val,
                        debit: Number(val) > 0 ? '0' : line.debit,
                      });
                    }}
                    placeholder="بستانکار (ریال)"
                    ariaLabel={`بستانکار ردیف ${idx + 1}`}
                    className="w-full px-2 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant text-end"
                  />
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  <input
                    type="text"
                    list="journal-parties-list"
                    value={line.partyName}
                    onChange={(e) => updateLine(idx, { partyName: e.target.value })}
                    placeholder="طرف‌حساب (اختیاری)"
                    className="px-2 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant text-[11px]"
                  />
                  <input
                    type="text"
                    value={line.description}
                    onChange={(e) => updateLine(idx, { description: e.target.value })}
                    placeholder="شرح ردیف..."
                    className="px-2 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant text-[11px]"
                  />
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  <input
                    type="text"
                    list="journal-cost-centers-list"
                    value={line.costCenter}
                    onChange={(e) => updateLine(idx, { costCenter: e.target.value })}
                    placeholder={costCenter || 'مرکز هزینه سطر'}
                    className="px-2 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant text-[11px]"
                  />
                  <input
                    type="text"
                    value={line.projectCode}
                    onChange={(e) => updateLine(idx, { projectCode: e.target.value })}
                    placeholder="پروژه / کد قرارداد"
                    className="px-2 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant text-[11px]"
                  />
                </div>
              </div>
            ))}
            <div className="p-2.5 rounded-xl bg-light-surface-container/70 dark:bg-dark-surface-container/70 flex items-center justify-between text-[11.5px] font-bold">
              <span>جمع کل بدهکار / بستانکار:</span>
              <span className="font-mono tabular-nums">
                {toPersianDigits(totalDebit.toLocaleString('en-US'))} / {toPersianDigits(totalCredit.toLocaleString('en-US'))}
              </span>
            </div>
          </div>

          <datalist id="journal-parties-list">
            {parties.map((p) => (
              <option key={p.id} value={p.name}>
                {p.code}
              </option>
            ))}
          </datalist>
          <datalist id="journal-cost-centers-list">
            {Array.from(
              new Set([
                'فروش تهران',
                'انبار مرکزی FIFO',
                'دفتر مرکزی',
                'تولید و کارگاه',
                ...existingJournals.map((j) => j.costCenter).filter(Boolean),
              ])
            ).map((cc) => (
              <option key={cc} value={cc} />
            ))}
          </datalist>

          <div className="hidden md:block overflow-x-auto max-h-64">
            <table className="w-full min-w-[900px] text-start border-collapse text-[11px]">
              <thead>
                <tr className="border-b border-light-outline-variant text-light-on-surface-variant">
                  <th className="py-1.5 px-1.5 w-8">#</th>
                  <th className="py-1.5 px-1.5 w-24">کد حساب</th>
                  <th className="py-1.5 px-1.5">عنوان حساب کل / معین</th>
                  <th className="py-1.5 px-1.5 w-32">طرف‌حساب (تفصیلی)</th>
                  <th className="py-1.5 px-1.5 w-28">مرکز هزینه سطر</th>
                  <th className="py-1.5 px-1.5 w-28">پروژه / قرارداد</th>
                  <th className="py-1.5 px-1.5">شرح سطر</th>
                  <th className="py-1.5 px-1.5 w-32">بدهکار (ریال)</th>
                  <th className="py-1.5 px-1.5 w-32">بستانکار (ریال)</th>
                  <th className="py-1.5 px-1 w-9" />
                </tr>
              </thead>
              <tbody className="divide-y divide-light-outline-variant/60">
                {lines.map((line, idx) => (
                  <tr
                    key={line.id}
                    onFocus={() => setActiveLineIdx(idx)}
                    className={activeLineIdx === idx ? 'bg-light-surface-container-low/60 dark:bg-dark-surface-container/60' : ''}
                  >
                    <td className="py-1.5 px-1.5 font-mono text-center">{toPersianDigits(idx + 1)}</td>
                    <td className="py-1.5 px-1.5">
                      <input
                        ref={idx === 0 ? firstCodeInputRef : undefined}
                        type="text"
                        list="journal-accounts-list"
                        value={line.accountCode}
                        onChange={(e) => {
                          const code = e.target.value;
                          const found = accounts.find((a) => a.code === code.trim());
                          updateLine(idx, {
                            accountCode: code,
                            accountName: found ? found.title : line.accountName,
                          });
                        }}
                        placeholder="۱۰۱۰۱"
                        className="w-full px-1.5 py-1 rounded bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant font-mono"
                      />
                    </td>
                    <td className="py-1.5 px-1.5">
                      <input
                        type="text"
                        value={line.accountName}
                        onChange={(e) => updateLine(idx, { accountName: e.target.value })}
                        placeholder="عنوان حساب..."
                        className="w-full px-1.5 py-1 rounded bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant"
                      />
                    </td>
                    <td className="py-1.5 px-1.5">
                      <input
                        type="text"
                        list="journal-parties-list"
                        value={line.partyName}
                        onChange={(e) => updateLine(idx, { partyName: e.target.value })}
                        placeholder="اختیاری..."
                        className="w-full px-1.5 py-1 rounded bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant"
                      />
                    </td>
                    <td className="py-1.5 px-1.5">
                      <input
                        type="text"
                        list="journal-cost-centers-list"
                        value={line.costCenter}
                        onChange={(e) => updateLine(idx, { costCenter: e.target.value })}
                        placeholder={costCenter || 'مرکز هزینه'}
                        className="w-full px-1.5 py-1 rounded bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant"
                      />
                    </td>
                    <td className="py-1.5 px-1.5">
                      <input
                        type="text"
                        value={line.projectCode}
                        onChange={(e) => updateLine(idx, { projectCode: e.target.value })}
                        placeholder="پروژه / کد قرارداد"
                        className="w-full px-1.5 py-1 rounded bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant"
                      />
                    </td>
                    <td className="py-1.5 px-1.5">
                      <input
                        type="text"
                        value={line.description}
                        onChange={(e) => updateLine(idx, { description: e.target.value })}
                        placeholder="شرح ردیف..."
                        className="w-full px-1.5 py-1 rounded bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant"
                      />
                    </td>
                    <td className="py-1.5 px-1.5">
                      <AmountInput
                        value={line.debit}
                        onValueChange={(val) => {
                          updateLine(idx, {
                            debit: val,
                            credit: Number(val) > 0 ? '0' : line.credit,
                          });
                        }}
                        ariaLabel={`بدهکار ردیف ${idx + 1}`}
                        className="w-full px-1.5 py-1 rounded bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant text-end"
                      />
                    </td>
                    <td className="py-1.5 px-1.5">
                      <AmountInput
                        value={line.credit}
                        onValueChange={(val) => {
                          updateLine(idx, {
                            credit: val,
                            debit: Number(val) > 0 ? '0' : line.debit,
                          });
                        }}
                        ariaLabel={`بستانکار ردیف ${idx + 1}`}
                        className="w-full px-1.5 py-1 rounded bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant text-end"
                      />
                    </td>
                    <td className="py-1.5 px-1 text-center">
                      <button
                        type="button"
                        disabled={lines.length <= 2}
                        onClick={() => setLines((prev) => prev.filter((_, i) => i !== idx))}
                        className="p-1 rounded text-rose-600 hover:bg-rose-500/15 disabled:opacity-30 cursor-pointer"
                        title="حذف سطر"
                      >
                        <Icon name="delete" className="w-[15px] h-[15px]" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="border-t-2 border-light-outline-variant font-bold bg-light-surface-container/60 dark:bg-dark-surface-container/70">
                  <td colSpan={7} className="py-1.5 px-2">
                    جمع کل بدهکار و بستانکار سند
                  </td>
                  <td className="py-1.5 px-2 text-end font-mono tabular-nums">
                    {toPersianDigits(totalDebit.toLocaleString('en-US'))}
                  </td>
                  <td className="py-1.5 px-2 text-end font-mono tabular-nums">
                    {toPersianDigits(totalCredit.toLocaleString('en-US'))}
                  </td>
                  <td />
                </tr>
              </tfoot>
            </table>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
          <motion.button
            type="button"
            whileHover={motionAllowed ? { scale: 1.02 } : undefined}
            whileTap={motionAllowed ? { scale: 0.96 } : undefined}
            transition={BH_TRANSITION_FAST}
            onClick={triggerAutoBalance}
            className="min-h-[42px] md:min-h-0 px-3 py-1.5 rounded-lg bg-indigo-600/15 text-indigo-700 dark:text-indigo-300 font-semibold cursor-pointer"
          >
            توازن خودکار روی ردیف فعال (F9)
          </motion.button>
          <div className="flex flex-wrap gap-2 w-full sm:w-auto justify-end">
            <motion.button
              type="button"
              whileTap={motionAllowed ? { scale: 0.96 } : undefined}
              onClick={requestClose}
              className="min-h-[42px] md:min-h-0 px-3 py-1.5 rounded-lg bg-light-surface-container cursor-pointer"
            >
              انصراف
            </motion.button>
            {!editJournal && (
              <motion.button
                type="button"
                whileHover={motionAllowed && isBalanced ? { scale: 1.02 } : undefined}
                whileTap={motionAllowed && isBalanced ? { scale: 0.96 } : undefined}
                transition={BH_TRANSITION_FAST}
                disabled={!isBalanced}
                onClick={() => submitCore(true)}
                className="min-h-[42px] md:min-h-0 px-3.5 py-1.5 rounded-lg bg-emerald-600 text-white font-semibold disabled:opacity-50 cursor-pointer"
              >
                ثبت و سند بعدی (Alt+Enter)
              </motion.button>
            )}
            <motion.button
              type="submit"
              whileHover={motionAllowed && isBalanced && !isEditLockedFinal ? { scale: 1.02 } : undefined}
              whileTap={motionAllowed && isBalanced && !isEditLockedFinal ? { scale: 0.96 } : undefined}
              transition={BH_TRANSITION_FAST}
              disabled={!isBalanced || isEditLockedFinal}
              className="min-h-[42px] md:min-h-0 px-4 py-1.5 rounded-lg bg-light-primary text-white font-semibold disabled:opacity-50 cursor-pointer"
            >
              {editJournal ? 'ذخیره تغییرات سند' : 'ثبت سند مرکب'}
            </motion.button>
          </div>
        </div>
      </motion.form>
    </motion.div>
    </ModalPortal>
  );
};

