import React, { useEffect, useMemo, useState } from 'react';
import { formatMoney, toPersianDigits } from '../../core/domain/accountingData';
import type { CurrencyUnit, EmployeeRecord } from '../../core/domain/types';
import {
  buildTaminDskExport,
  buildTtmsSalaryTaxExport,
} from '../../core/services/payrollStatutoryExport';
import type { PayrollStatutoryTable } from '../../core/domain/accountingCore';
import { AnimatePresence, motion } from 'motion/react';
import { Icon } from './Icon';
import { ModalPortal } from './ModalPortal';
import { BH_SPRING, BH_SPRING_SOFT, BH_TRANSITION_FAST, useMotionAllowed } from './MotionPrimitives';

interface PayrollStatutoryExportModalProps {
  open: boolean;
  onClose: () => void;
  companyName: string;
  companyNationalId?: string;
  employees: EmployeeRecord[];
  currencyUnit: CurrencyUnit;
  statutoryYear?: number;
  statutoryTable?: PayrollStatutoryTable;
  onNotify: (msg: string) => void;
}

const PERSIAN_MONTHS = [
  'فروردین',
  'اردیبهشت',
  'خرداد',
  'تیر',
  'مرداد',
  'شهریور',
  'مهر',
  'آبان',
  'آذر',
  'دی',
  'بهمن',
  'اسفند',
];

function triggerTextDownload(filename: string, content: string): void {
  const blob = new Blob([content], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export const PayrollStatutoryExportModal: React.FC<PayrollStatutoryExportModalProps> = ({
  open,
  onClose,
  companyName,
  companyNationalId = '14008812345',
  employees,
  currencyUnit,
  statutoryYear = 1404,
  statutoryTable,
  onNotify,
}) => {
  const [periodYear, setPeriodYear] = useState(statutoryYear);
  const [periodMonth, setPeriodMonth] = useState(10);
  const [workshopCode, setWorkshopCode] = useState('0123456789');
  const [employerName, setEmployerName] = useState(companyName);
  const [workDaysDefault, setWorkDaysDefault] = useState(30);
  const [previewKind, setPreviewKind] = useState<'none' | 'dsk_wor' | 'dsk_kar' | 'ttms'>('none');
  const motionAllowed = useMotionAllowed();

  useEffect(() => {
    if (open) {
      setPeriodYear(statutoryYear);
    }
  }, [open, statutoryYear]);

  const dsk = useMemo(
    () =>
      buildTaminDskExport({
        companyName,
        workshopCode,
        employerName,
        periodYear,
        periodMonth,
        employees,
        workDaysDefault,
        statutoryYear: periodYear,
        statutoryTable: periodYear === statutoryYear ? statutoryTable : undefined,
      }),
    [companyName, workshopCode, employerName, periodYear, periodMonth, employees, workDaysDefault, statutoryYear, statutoryTable]
  );

  const ttms = useMemo(
    () =>
      buildTtmsSalaryTaxExport({
        companyName,
        nationalId: companyNationalId,
        periodYear,
        periodMonth,
        employees,
        statutoryYear: periodYear,
        statutoryTable: periodYear === statutoryYear ? statutoryTable : undefined,
      }),
    [companyName, companyNationalId, periodYear, periodMonth, employees, statutoryYear, statutoryTable]
  );

  if (!open) return null;

  const previewText =
    previewKind === 'dsk_wor'
      ? dsk.workshopContent
      : previewKind === 'dsk_kar'
      ? dsk.workersContent
      : previewKind === 'ttms'
      ? ttms.content
      : '';

  const downloadWithGuard = (filename: string, content: string, blocking: number, label: string) => {
    triggerTextDownload(filename, content);
    if (blocking > 0) {
      onNotify(
        `فایل ${label} دانلود شد، اما ${toPersianDigits(blocking)} خطای اعتبارسنجی دارد؛ پیش از ارسال به سامانه برطرف کنید.`
      );
    } else {
      onNotify(`فایل ${label} (${filename}) بدون خطا آماده و دانلود شد.`);
    }
  };

  return (
    <ModalPortal>
    <motion.div
      initial={motionAllowed ? { opacity: 0 } : false}
      animate={{ opacity: 1 }}
      exit={motionAllowed ? { opacity: 0 } : undefined}
      transition={BH_TRANSITION_FAST}
      className="fixed inset-0 z-[90] flex items-end sm:items-center justify-center p-0 sm:p-4 bg-slate-950/65 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label="خروجی رسمی دیسکت بیمه تأمین اجتماعی و مالیات حقوق"
      onClick={onClose}
    >
      <motion.div
        initial={motionAllowed ? { opacity: 0, y: 18, scale: 0.96 } : false}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        exit={motionAllowed ? { opacity: 0, y: 12, scale: 0.96 } : undefined}
        transition={BH_SPRING_SOFT}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-3xl max-h-[92dvh] flex flex-col rounded-t-3xl sm:rounded-2xl bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant shadow-2xl overflow-hidden text-[12px] pb-[env(safe-area-inset-bottom,0px)]"
      >
        <div className="sm:hidden bh-sheet-handle mt-2 mb-0" aria-hidden="true" />
        <div className="shrink-0 flex items-center justify-between gap-2 px-4 py-3 border-b border-light-outline-variant">
          <div className="flex items-center gap-2 min-w-0">
            <Icon name="assignment_turned_in" className="w-5 h-5 text-light-primary shrink-0" />
            <div className="min-w-0">
              <h2 className="font-title text-[14.5px] font-bold truncate">
                خروجی رسمی بیمه تأمین اجتماعی (DSK) و مالیات حقوق (TTMS)
              </h2>
              <p className="text-[11px] text-light-on-surface-variant truncate">
                مبنای محاسبه سال {toPersianDigits(periodYear)} — بیمه {toPersianDigits(Math.round((statutoryTable?.employeeInsuranceRate ?? 0.07) * 1000) / 10)}٪ / {toPersianDigits(Math.round((statutoryTable?.employerInsuranceRate ?? 0.23) * 1000) / 10)}٪ و مالیات پلکانی
              </p>
            </div>
          </div>
          <motion.button
            type="button"
            whileTap={motionAllowed ? { scale: 0.9 } : undefined}
            onClick={onClose}
            aria-label="بستن"
            className="w-8 h-8 rounded-full bg-light-surface-container dark:bg-dark-surface-container flex items-center justify-center cursor-pointer"
          >
            <Icon name="close" className="w-4 h-4" />
          </motion.button>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
            <label className="flex flex-col gap-1">
              <span className="font-semibold text-[11px]">سال مالی (شمسی)</span>
              <input
                type="number"
                value={periodYear}
                onChange={(e) => setPeriodYear(Number(e.target.value) || 1404)}
                className="px-2.5 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant font-mono"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="font-semibold text-[11px]">ماه عملکرد</span>
              <select
                value={periodMonth}
                onChange={(e) => setPeriodMonth(Number(e.target.value))}
                className="px-2.5 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant"
              >
                {PERSIAN_MONTHS.map((m, idx) => (
                  <option key={m} value={idx + 1}>
                    {toPersianDigits(String(idx + 1).padStart(2, '0'))} — {m}
                  </option>
                ))}
              </select>
            </label>
            <label className="flex flex-col gap-1">
              <span className="font-semibold text-[11px]">کد کارگاه بیمه (۱۰ رقمی)</span>
              <input
                type="text"
                dir="ltr"
                inputMode="numeric"
                value={workshopCode}
                onChange={(e) => setWorkshopCode(e.target.value)}
                placeholder="0123456789"
                className="px-2.5 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant font-mono tabular-nums"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="font-semibold text-[11px]">روز کارکرد پایه ماه</span>
              <input
                type="number"
                min={1}
                max={31}
                value={workDaysDefault}
                onChange={(e) => setWorkDaysDefault(Number(e.target.value) || 30)}
                className="px-2.5 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant font-mono"
              />
            </label>
            <label className="flex flex-col gap-1 sm:col-span-2 lg:col-span-4">
              <span className="font-semibold text-[11px]">نام کارفرما در فایل کارگاه (DSKWOR00)</span>
              <input
                type="text"
                value={employerName}
                onChange={(e) => setEmployerName(e.target.value)}
                className="px-2.5 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant"
              />
            </label>
          </div>

          {/* Totals Strip */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 tabular-nums">
            <div className="rounded-xl p-2.5 bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant">
              <div className="text-[10.5px] text-light-on-surface-variant">تعداد پرسنل فعال</div>
              <div className="font-bold text-[14px]">{toPersianDigits(dsk.totals.employeeCount)} نفر</div>
            </div>
            <div className="rounded-xl p-2.5 bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant">
              <div className="text-[10.5px] text-light-on-surface-variant">جمع ناخالص مشمول</div>
              <div className="font-bold text-[12.5px] sensitive-money">{formatMoney(dsk.totals.grossPayIrr, currencyUnit)}</div>
            </div>
            <div className="rounded-xl p-2.5 bg-sky-500/10 border border-sky-500/25">
              <div className="text-[10.5px] text-sky-800 dark:text-sky-200">
                بیمه کل ({toPersianDigits(Math.round((statutoryTable?.employeeInsuranceRate ?? 0.07) * 1000) / 10)}٪ + {toPersianDigits(Math.round((statutoryTable?.employerInsuranceRate ?? 0.23) * 1000) / 10)}٪)
              </div>
              <div className="font-bold text-[12.5px] sensitive-money">{formatMoney(dsk.totals.totalInsuranceIrr, currencyUnit)}</div>
            </div>
            <div className="rounded-xl p-2.5 bg-amber-500/10 border border-amber-500/25">
              <div className="text-[10.5px] text-amber-800 dark:text-amber-200">مالیات حقوق ماهانه</div>
              <div className="font-bold text-[12.5px] sensitive-money">{formatMoney(ttms.totals.incomeTaxIrr, currencyUnit)}</div>
            </div>
          </div>

          {/* Validation Summary */}
          <div className="rounded-xl border border-light-outline-variant overflow-hidden">
            <div
              className={`px-3 py-2 font-bold flex items-center justify-between text-[11.5px] ${
                dsk.blockingErrors > 0
                  ? 'bg-rose-500/15 text-rose-800 dark:text-rose-200'
                  : 'bg-emerald-500/15 text-emerald-800 dark:text-emerald-200'
              }`}
            >
              <span>
                {dsk.blockingErrors > 0
                  ? `${toPersianDigits(dsk.blockingErrors)} خطای اعتبارسنجی شناسایی شد (پیشنهاد می‌شود پیش از ارسال اصلاح شوند)`
                  : 'اعتبارسنجی کد ملی، کد کارگاه و مبالغ پرسنل بدون خطا تایید شد.'}
              </span>
              <span className="tabular-nums text-[10.5px]">
                {toPersianDigits(dsk.issues.length)} مورد
              </span>
            </div>
            {dsk.issues.length > 0 && (
              <ul className="max-h-36 overflow-y-auto divide-y divide-light-outline-variant/60 text-[11px]">
                {dsk.issues.map((issue, i) => (
                  <li key={i} className="px-3 py-1.5 flex items-start justify-between gap-2">
                    <div>
                      <span
                        className={`inline-block px-1.5 py-0.5 rounded font-bold text-[9.5px] me-1.5 ${
                          issue.severity === 'error'
                            ? 'bg-rose-600 text-white'
                            : 'bg-amber-500/20 text-amber-800 dark:text-amber-200'
                        }`}
                      >
                        {issue.severity === 'error' ? 'خطا' : 'هشدار'}
                      </span>
                      <strong>{issue.fullName}</strong> ({issue.personnelCode}): {issue.message}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>

          {/* Compact 3-Step Export Guide */}
          <div className="p-2.5 rounded-xl bg-light-surface-container-low/80 dark:bg-dark-surface-container/75 border border-light-outline-variant/70 dark:border-dark-outline-variant/70 text-[11px] leading-relaxed text-light-on-surface-variant dark:text-dark-on-surface-variant flex items-start gap-2">
            <Icon name="lightbulb" className="w-4 h-4 shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" />
            <span>
              <strong className="text-light-on-surface dark:text-dark-on-surface">راهنمای سریع ارسال:</strong>{' '}
              ۱. کد کارگاه ۱۰ رقمی را تکمیل و خطاهای قرمز بالا را رفع کنید ← ۲. هر دو فایل <code className="font-mono">DSKWOR00</code> و <code className="font-mono">DSKKAR00</code> را برای سامانه تأمین اجتماعی دریافت کنید ← ۳. فایل <code className="font-mono">TTMS</code> را برای سامانه مالیات حقوق بارگذاری نمایید.
            </span>
          </div>

          {/* Action Buttons */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <div className="rounded-xl p-3 border border-light-outline-variant bg-light-surface-container-low/50 dark:bg-dark-surface-container/50 space-y-2">
              <div className="font-bold text-[12.5px]">دیسکت بیمه تأمین اجتماعی (DSK)</div>
              <p className="text-[11px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
                شامل فایل کارگاه (<code className="font-mono">DSKWOR00</code>) و لیست پرسنل (<code className="font-mono">DSKKAR00</code>) با محاسبه {toPersianDigits(Math.round((statutoryTable?.employeeInsuranceRate ?? 0.07) * 1000) / 10)}٪ کارمند و {toPersianDigits(Math.round((statutoryTable?.employerInsuranceRate ?? 0.23) * 1000) / 10)}٪ کارفرما.
              </p>
              <div className="flex flex-wrap gap-1.5">
                <button
                  type="button"
                  onClick={() =>
                    downloadWithGuard(dsk.workshopFilename, dsk.workshopContent, dsk.blockingErrors, 'کارگاه DSKWOR00')
                  }
                  className="min-h-[34px] px-2.5 py-1.5 rounded-lg bg-light-primary text-white font-semibold cursor-pointer text-[11px]"
                >
                  دانلود DSKWOR00
                </button>
                <button
                  type="button"
                  onClick={() =>
                    downloadWithGuard(dsk.workersFilename, dsk.workersContent, dsk.blockingErrors, 'لیست کارکنان DSKKAR00')
                  }
                  className="min-h-[34px] px-2.5 py-1.5 rounded-lg bg-sky-700 text-white font-semibold cursor-pointer text-[11px]"
                >
                  دانلود DSKKAR00
                </button>
                <button
                  type="button"
                  onClick={() => setPreviewKind((k) => (k === 'dsk_kar' ? 'none' : 'dsk_kar'))}
                  className="min-h-[34px] px-2.5 py-1.5 rounded-lg border border-light-outline-variant font-semibold cursor-pointer text-[11px]"
                >
                  پیش‌نمایش
                </button>
              </div>
            </div>

            <div className="rounded-xl p-3 border border-light-outline-variant bg-light-surface-container-low/50 dark:bg-dark-surface-container/50 space-y-2">
              <div className="font-bold text-[12.5px]">لیست مالیات حقوق (TTMS)</div>
              <p className="text-[11px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
                خروجی ساختاریافته ماهانه (UTF-8 BOM) با تفکیک حقوق پایه، مزایا، بیمه {toPersianDigits(Math.round((statutoryTable?.employeeInsuranceRate ?? 0.07) * 1000) / 10)}٪ و مالیات پلکانی سال {toPersianDigits(periodYear)}.
              </p>
              <div className="flex flex-wrap gap-1.5">
                <button
                  type="button"
                  onClick={() =>
                    downloadWithGuard(ttms.filename, ttms.content, ttms.blockingErrors, 'مالیات حقوق TTMS')
                  }
                  className="min-h-[34px] px-2.5 py-1.5 rounded-lg bg-emerald-700 text-white font-semibold cursor-pointer text-[11px]"
                >
                  دانلود لیست TTMS
                </button>
                <button
                  type="button"
                  onClick={() => setPreviewKind((k) => (k === 'ttms' ? 'none' : 'ttms'))}
                  className="min-h-[34px] px-2.5 py-1.5 rounded-lg border border-light-outline-variant font-semibold cursor-pointer text-[11px]"
                >
                  پیش‌نمایش
                </button>
              </div>
            </div>
          </div>

          <AnimatePresence initial={false}>
            {previewKind !== 'none' && (
              <motion.div
                key="statutory-preview"
                initial={motionAllowed ? { opacity: 0, height: 0 } : false}
                animate={{ opacity: 1, height: 'auto' }}
                exit={motionAllowed ? { opacity: 0, height: 0 } : undefined}
                transition={BH_SPRING}
                className="overflow-hidden space-y-1.5"
              >
                <div className="flex items-center justify-between text-[11px]">
                  <span className="font-bold">پیش‌نمایش محتوای فایل خروجی</span>
                  <div className="flex gap-1.5">
                    <button type="button" onClick={() => setPreviewKind('dsk_wor')} className="underline cursor-pointer">
                      DSKWOR00
                    </button>
                    <button type="button" onClick={() => setPreviewKind('dsk_kar')} className="underline cursor-pointer">
                      DSKKAR00
                    </button>
                    <button type="button" onClick={() => setPreviewKind('ttms')} className="underline cursor-pointer">
                      TTMS
                    </button>
                  </div>
                </div>
                <pre
                  dir="ltr"
                  className="p-3 rounded-xl bg-slate-950 text-slate-100 text-[10.5px] font-mono overflow-x-auto max-h-48 whitespace-pre"
                >
                  {previewText.replace(/^\uFEFF/, '')}
                </pre>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </motion.div>
    </motion.div>
    </ModalPortal>
  );
};
