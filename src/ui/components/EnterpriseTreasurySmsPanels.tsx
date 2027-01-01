import React, { useEffect, useState } from 'react';
import { HoldToConfirmButton } from './MotionPrimitives';
import { formatMoney, getTodayShamsi, toPersianDigits } from '../../core/domain/accountingData';
import { normalizeFiscalYearCode } from '../../core/domain/accountingCore';
import { isValidShamsiDate } from '../../core/domain/accountingPrimitives';
import type {
  AccountNode,
  AutoAccountMapping,
  CurrencyRate,
  CurrencyUnit,
  InvoiceRecord,
  JournalEntry,
  PartyRecord,
} from '../../core/domain/types';
import {
  buildBankPayaCsv,
  buildPayrollTimesheetJournal,
  buildPromissoryNoteJournal,
  computeMultiCurrencyBalances,
  computeTimesheetNetPay,
  DEFAULT_CHEQUE_PRINT_TEMPLATES,
  IRAN_BANK_CSV_PRESETS,
  type EnterprisePlusState,
  type PromissoryNoteRecord,
} from '../../core/services/enterprisePlusStore';
import {
  fetchSmsGatewayStatus,
  renderSmsTemplate,
  sendRealSms,
  SMS_PROVIDER_LABELS,
  type SmsGatewayStatus,
} from '../../core/services/smsGateway';
import { loadStored, saveStored, STORAGE_KEYS } from '../../core/storage/localStorage';
import { Icon } from './Icon';
import { AmountInput } from './UiPrimitives';

interface SharedProps {
  state: EnterprisePlusState;
  onUpdate: (updater: (prev: EnterprisePlusState) => EnterprisePlusState) => void;
  currencyUnit: CurrencyUnit;
  parties: PartyRecord[];
  invoices: InvoiceRecord[];
  currencies: CurrencyRate[];
  onNotify: (msg: string) => void;
  onPostJournal?: (entry: JournalEntry) => void;
  getNextDocNumber?: () => string;
  accountMapping?: AutoAccountMapping;
  lockedPeriodUntilShamsi?: string;
  accounts?: AccountNode[];
  fiscalYear?: string;
}

const inputCls =
  'px-3 py-2 rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant text-[12px] text-light-on-surface dark:text-dark-on-surface outline-none focus:border-light-primary';

const btnPrimaryCls =
  'inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-light-primary text-white text-[12px] font-semibold cursor-pointer hover:opacity-95 active:scale-[0.98] transition whitespace-nowrap shrink-0 min-h-[40px]';

const btnGhostCls =
  'inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant text-[11.5px] font-semibold cursor-pointer hover:bg-light-surface-container dark:hover:bg-dark-surface-container-high active:scale-[0.98] transition whitespace-nowrap shrink-0';

/* ============================================================================
 * 1. PROMISSORY NOTES, GUARANTEE CHEQUES & PRINT TEMPLATE DESIGNER
 * ============================================================================ */
export const PromissoryAndChequeTemplatesPanel: React.FC<SharedProps> = ({
  state,
  onUpdate,
  currencyUnit,
  parties,
  onNotify,
  onPostJournal,
  getNextDocNumber,
  lockedPeriodUntilShamsi,
  fiscalYear = '1404',
}) => {
  const fy = normalizeFiscalYearCode(fiscalYear);
  const [kind, setKind] = useState<PromissoryNoteRecord['kind']>('سفته');
  const [direction, setDirection] = useState<'پرداختنی' | 'دریافتنی'>('پرداختنی');
  const [serial, setSerial] = useState('');
  const [party, setParty] = useState(parties[0]?.name ?? '');
  const [amount, setAmount] = useState('200000000');
  const [dueDate, setDueDate] = useState(() => `${toPersianDigits(fy)}/12/25`);
  const [purpose, setPurpose] = useState('ضمانت حسن انجام تعهدات');
  const [selectedTplId, setSelectedTplId] = useState(state.chequeTemplates[0]?.id ?? 'mellat');
  const [globalCal, setGlobalCal] = useState<{ offsetXMm: number; offsetYMm: number; recipientNationalId: string; sayadiId: string; unit: 'IRR' | 'IRT' }>(() =>
    loadStored(STORAGE_KEYS.chequeCalibration, {
      offsetXMm: 0,
      offsetYMm: 0,
      recipientNationalId: '',
      sayadiId: '',
      unit: 'IRR',
    })
  );

  useEffect(() => {
    const sync = () => {
      setGlobalCal(
        loadStored(STORAGE_KEYS.chequeCalibration, {
          offsetXMm: 0,
          offsetYMm: 0,
          recipientNationalId: '',
          sayadiId: '',
          unit: 'IRR',
        })
      );
    };
    window.addEventListener('bh-cheque-cal-updated', sync);
    return () => window.removeEventListener('bh-cheque-cal-updated', sync);
  }, []);

  const updateGlobalOffset = (patch: { offsetXMm?: number; offsetYMm?: number }) => {
    setGlobalCal((prev) => {
      const next = { ...prev, ...patch };
      saveStored(STORAGE_KEYS.chequeCalibration, next);
      window.dispatchEvent(new Event('bh-cheque-cal-updated'));
      return next;
    });
  };

  const tpl = state.chequeTemplates.find((t) => t.id === selectedTplId) ?? state.chequeTemplates[0];

  const handleAddNote = (e: React.FormEvent) => {
    e.preventDefault();
    if (!serial.trim()) return;
    if (dueDate.trim() && !isValidShamsiDate(dueDate.trim())) {
      onNotify('تاریخ سررسید سفته/چک معتبر نیست (فرمت صحیح: ۱۴۰۴/۱۲/۲۵).');
      return;
    }
    const rec: PromissoryNoteRecord = {
      id: `pn-${Date.now()}`,
      serialNumber: serial.trim(),
      kind,
      direction,
      partyName: party.trim() || 'طرف حساب',
      faceValueIrr: Math.max(0, Number(amount) || 0),
      issueDate: getTodayShamsi(),
      dueDate: dueDate.trim(),
      purpose: purpose.trim(),
      status: direction === 'پرداختنی' ? 'فعال نزد طرف' : 'فعال نزد صندوق',
    };
    let entry: JournalEntry | null = null;
    if (onPostJournal && getNextDocNumber && rec.faceValueIrr > 0) {
      try {
        entry = buildPromissoryNoteJournal({
          note: rec,
          docNumber: getNextDocNumber(),
          date: rec.issueDate,
          lockedPeriodUntilShamsi,
        });
      } catch (err) {
        onNotify(err instanceof Error ? err.message : 'ثبت سند انتظامی سفته در دوره قفل یا با تاریخ نامعتبر مجاز نیست.');
        return;
      }
    }
    onUpdate((prev) => ({ ...prev, promissoryNotes: [rec, ...prev.promissoryNotes] }));
    setSerial('');
    if (entry && onPostJournal) {
      onPostJournal(entry);
      onNotify(`${rec.kind} شماره ${rec.serialNumber} ثبت و سند انتظامی ${entry.docNumber} صادر شد.`);
      return;
    }
    onNotify(`${rec.kind} شماره ${rec.serialNumber} ثبت شد.`);
  };

  const updateOffset = (
    field: keyof typeof tpl.fields,
    axis: 'xMm' | 'yMm' | 'fontSizePt',
    val: number
  ) => {
    onUpdate((prev) => ({
      ...prev,
      chequeTemplates: prev.chequeTemplates.map((t) =>
        t.id === tpl.id
          ? { ...t, fields: { ...t.fields, [field]: { ...t.fields[field], [axis]: val } } }
          : t
      ),
    }));
  };

  return (
    <div className="space-y-6">
      <div className="space-y-3">
        <h3 className="text-[14px] font-bold">دفتر سفته، چک‌های تضمینی و اسناد امانی</h3>
        <form onSubmit={handleAddNote} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2.5 items-end">
          <label className="flex flex-col gap-1">
            <span className="text-[11px] font-semibold">نوع سند</span>
            <select value={kind} onChange={(e) => setKind(e.target.value as PromissoryNoteRecord['kind'])} className={inputCls}>
              <option value="سفته">سفته</option>
              <option value="چک تضمینی">چک تضمینی</option>
              <option value="چک امانی">چک امانی</option>
            </select>
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-[11px] font-semibold">جهت</span>
            <select value={direction} onChange={(e) => setDirection(e.target.value as 'پرداختنی' | 'دریافتنی')} className={inputCls}>
              <option value="پرداختنی">پرداختنی (تعهد ما)</option>
              <option value="دریافتنی">دریافتنی (نزد ما)</option>
            </select>
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-[11px] font-semibold">شماره سریال</span>
            <input value={serial} onChange={(e) => setSerial(e.target.value)} placeholder="SFT-99012" className={`${inputCls} font-mono`} dir="ltr" />
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-[11px] font-semibold">طرف حساب</span>
            <input value={party} onChange={(e) => setParty(e.target.value)} className={inputCls} />
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-[11px] font-semibold">مبلغ اسمی</span>
            <AmountInput value={amount} onValueChange={setAmount} className={inputCls} ariaLabel="مبلغ اسمی سفته یا چک تضمینی" />
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-[11px] font-semibold">تاریخ سررسید</span>
            <input value={dueDate} onChange={(e) => setDueDate(e.target.value)} className={inputCls} />
          </label>
          <label className="flex flex-col gap-1 sm:col-span-2 lg:col-span-5">
            <span className="text-[11px] font-semibold">بابت / موضوع تضمین</span>
            <input value={purpose} onChange={(e) => setPurpose(e.target.value)} className={inputCls} />
          </label>
          <button type="submit" className={btnPrimaryCls}>ثبت سند تضمینی</button>
        </form>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[680px] text-right border-collapse text-[12px]">
            <thead>
              <tr className="border-b border-light-outline-variant text-light-on-surface-variant">
                <th className="py-2 px-2">سریال</th>
                <th className="py-2 px-2">نوع / جهت</th>
                <th className="py-2 px-2">طرف حساب</th>
                <th className="py-2 px-2">بابت</th>
                <th className="py-2 px-2 text-end">مبلغ اسمی</th>
                <th className="py-2 px-2">سررسید</th>
                <th className="py-2 px-2 text-center">وضعیت</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-light-outline-variant/60">
              {state.promissoryNotes.map((n) => (
                <tr key={n.id}>
                  <td className="py-2 px-2 font-mono font-semibold">{n.serialNumber}</td>
                  <td className="py-2 px-2">{n.kind} · {n.direction}</td>
                  <td className="py-2 px-2">{n.partyName}</td>
                  <td className="py-2 px-2 text-light-on-surface-variant">{n.purpose}</td>
                  <td className="py-2 px-2 text-end tabular-nums font-semibold sensitive-money">{formatMoney(n.faceValueIrr, currencyUnit, false)}</td>
                  <td className="py-2 px-2 tabular-nums">{n.dueDate}</td>
                  <td className="py-2 px-2 text-center">
                    <div className="inline-flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => {
                          const releasing = n.status !== 'آزاد شده';
                          let entry: JournalEntry | null = null;
                          if (onPostJournal && getNextDocNumber && n.faceValueIrr > 0) {
                            try {
                              entry = buildPromissoryNoteJournal({
                                note: n,
                                docNumber: getNextDocNumber(),
                                isRelease: releasing,
                                date: getTodayShamsi(),
                                lockedPeriodUntilShamsi,
                              });
                            } catch (err) {
                              onNotify(err instanceof Error ? err.message : 'ثبت سند انتظامی آزادسازی در دوره قفل مجاز نیست.');
                              return;
                            }
                          }
                          onUpdate((prev) => ({
                            ...prev,
                            promissoryNotes: prev.promissoryNotes.map((x) =>
                              x.id === n.id ? { ...x, status: releasing ? 'آزاد شده' : 'فعال نزد طرف' } : x
                            ),
                          }));
                          if (entry && onPostJournal) {
                            onPostJournal(entry);
                            onNotify(`وضعیت ${n.serialNumber} به‌روزرسانی و سند انتظامی ${entry.docNumber} ثبت شد.`);
                          } else {
                            onNotify(`وضعیت ${n.serialNumber} به‌روزرسانی شد.`);
                          }
                        }}
                        className={btnGhostCls}
                      >
                        {n.status}
                      </button>
                      <HoldToConfirmButton
                        label="حذف"
                        holdLabel="حذف..."
                        onConfirm={() => {
                          onUpdate((prev) => ({
                            ...prev,
                            promissoryNotes: prev.promissoryNotes.filter((x) => x.id !== n.id),
                          }));
                          onNotify(`سفته/ضمانت‌نامه ${n.serialNumber} حذف شد.`);
                        }}
                        className="px-2 py-1 rounded bg-rose-500/12 text-rose-700 dark:text-rose-300 text-[10.5px] font-semibold cursor-pointer"
                      />
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Cheque Print Template Designer */}
      <div className="pt-4 border-t border-light-outline-variant/60 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-[14px] font-bold">طراح قالب چاپ چک به تفکیک بانک (میلی‌متری)</h3>
          <div className="flex items-center gap-2">
            <select value={selectedTplId} onChange={(e) => setSelectedTplId(e.target.value)} className={inputCls}>
              {state.chequeTemplates.map((t) => <option key={t.id} value={t.id}>{t.bankName}</option>)}
            </select>
            <button
              type="button"
              onClick={() => {
                onUpdate((prev) => ({ ...prev, chequeTemplates: DEFAULT_CHEQUE_PRINT_TEMPLATES }));
                updateGlobalOffset({ offsetXMm: 0, offsetYMm: 0 });
                onNotify('قالب‌ها و آفست مشترک چاپگر به پیش‌فرض بازنشانی شدند.');
              }}
              className={btnGhostCls}
            >
              بازنشانی پیش‌فرض
            </button>
          </div>
        </div>

        {/* Shared Hardware Printer Offset (synced with CalibratedChequePrintModal) */}
        <div className="p-2.5 rounded-xl bg-light-surface-container-low/40 dark:bg-dark-surface-container/40 border border-light-outline-variant/60 flex flex-wrap items-center justify-between gap-2 text-[11.5px]">
          <span className="font-semibold">آفست مشترک چاپگر چک (همگام با پنجره چاپ صیادی)</span>
          <div className="flex flex-wrap items-center gap-2">
            <label className="inline-flex items-center gap-1.5">
              <span>افقی X (mm)</span>
              <input
                type="number"
                step="0.5"
                value={globalCal.offsetXMm}
                onChange={(e) => updateGlobalOffset({ offsetXMm: Number(e.target.value) || 0 })}
                className={`${inputCls} w-20 font-mono`}
              />
            </label>
            <label className="inline-flex items-center gap-1.5">
              <span>عمودی Y (mm)</span>
              <input
                type="number"
                step="0.5"
                value={globalCal.offsetYMm}
                onChange={(e) => updateGlobalOffset({ offsetYMm: Number(e.target.value) || 0 })}
                className={`${inputCls} w-20 font-mono`}
              />
            </label>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-start">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11.5px]">
            {(
              [
                ['date', 'تاریخ'],
                ['amountWords', 'مبلغ به حروف'],
                ['payee', 'در وجه'],
                ['amountNumeric', 'مبلغ عددی'],
                ['sayadiId', 'شناسه صیادی'],
              ] as const
            ).map(([key, label]) => (
              <div key={key} className="p-2.5 rounded-xl bg-light-surface-container-low/40 dark:bg-dark-surface-container/40 border border-light-outline-variant/60 space-y-1.5">
                <div className="font-bold">{label}</div>
                <div className="flex gap-1.5">
                  <input type="number" value={tpl.fields[key].xMm} onChange={(e) => updateOffset(key, 'xMm', Number(e.target.value) || 0)} className={`${inputCls} w-16`} title="X (mm)" />
                  <input type="number" value={tpl.fields[key].yMm} onChange={(e) => updateOffset(key, 'yMm', Number(e.target.value) || 0)} className={`${inputCls} w-16`} title="Y (mm)" />
                  <input type="number" value={tpl.fields[key].fontSizePt} onChange={(e) => updateOffset(key, 'fontSizePt', Number(e.target.value) || 9)} className={`${inputCls} w-16`} title="فونت (pt)" />
                </div>
              </div>
            ))}
          </div>

          <div
            className="relative w-full max-w-[460px] h-[216px] rounded-xl border border-dashed border-light-outline-variant bg-amber-50/60 dark:bg-slate-900/60 overflow-hidden text-slate-900 dark:text-slate-100 select-none"
            dir="rtl"
          >
            <div className="absolute bottom-2 start-3 text-[10px] text-light-on-surface-variant">{tpl.bankName} — پیش‌نمایش مقیاس‌شده (با آفست چاپگر)</div>
            <div className="absolute font-mono" style={{ left: `${((tpl.fields.sayadiId.xMm + globalCal.offsetXMm) / tpl.widthMm) * 100}%`, top: `${((tpl.fields.sayadiId.yMm + globalCal.offsetYMm) / tpl.heightMm) * 100}%`, fontSize: `${tpl.fields.sayadiId.fontSizePt}px` }}>{fy}882910044112</div>
            <div className="absolute font-semibold" style={{ left: `${((tpl.fields.date.xMm + globalCal.offsetXMm) / tpl.widthMm) * 100}%`, top: `${((tpl.fields.date.yMm + globalCal.offsetYMm) / tpl.heightMm) * 100}%`, fontSize: `${tpl.fields.date.fontSizePt}px` }}>{toPersianDigits(fy)}/10/25</div>
            <div className="absolute font-semibold" style={{ left: `${((tpl.fields.amountWords.xMm + globalCal.offsetXMm) / tpl.widthMm) * 100}%`, top: `${((tpl.fields.amountWords.yMm + globalCal.offsetYMm) / tpl.heightMm) * 100}%`, fontSize: `${tpl.fields.amountWords.fontSizePt}px` }}>دویست میلیون ریال تمام</div>
            <div className="absolute font-semibold" style={{ left: `${((tpl.fields.payee.xMm + globalCal.offsetXMm) / tpl.widthMm) * 100}%`, top: `${((tpl.fields.payee.yMm + globalCal.offsetYMm) / tpl.heightMm) * 100}%`, fontSize: `${tpl.fields.payee.fontSizePt}px` }}>شرکت نمونه کاوه</div>
            <div className="absolute font-mono font-bold" style={{ left: `${((tpl.fields.amountNumeric.xMm + globalCal.offsetXMm) / tpl.widthMm) * 100}%`, top: `${((tpl.fields.amountNumeric.yMm + globalCal.offsetYMm) / tpl.heightMm) * 100}%`, fontSize: `${tpl.fields.amountNumeric.fontSizePt}px` }}>200,000,000</div>
          </div>
        </div>
      </div>
    </div>
  );
};

/* ============================================================================
 * 2. PAYROLL TIMESHEET & BANK PAYA BATCH FILE (NO TAX / STATUTORY)
 * ============================================================================ */
export const PayrollPayaPanel: React.FC<SharedProps> = ({
  state,
  onUpdate,
  currencyUnit,
  onNotify,
  onPostJournal,
  getNextDocNumber,
  accountMapping,
  lockedPeriodUntilShamsi,
  fiscalYear = '1404',
}) => {
  const fy = normalizeFiscalYearCode(fiscalYear);
  const [period, setPeriod] = useState(() => `دی ${toPersianDigits(fy)}`);
  useEffect(() => {
    setPeriod(`دی ${toPersianDigits(fy)}`);
  }, [fy]);

  const updateRow = (employeeId: string, field: 'overtimeHours' | 'shiftHours' | 'missionDays' | 'loanDeductionIrr', val: number) => {
    onUpdate((prev) => ({
      ...prev,
      timesheets: prev.timesheets.map((r) =>
        r.employeeId === employeeId ? { ...r, [field]: Math.max(0, val) } : r
      ),
    }));
  };

  const handleDownloadPaya = () => {
    const csv = buildBankPayaCsv(state.timesheets, period);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `paya-payroll-${Date.now()}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    onNotify('فایل پرداخت گروهی بانک (پایا CSV) دانلود شد.');
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-[14px] font-bold">کارکرد، اضافه‌کاری، نوبت‌کاری، کسورات وام و فایل پایا</h3>
          <p className="text-[11.5px] text-light-on-surface-variant">محاسبه داخلی حقوق و خروجی پرداخت بانکی (بدون بخش مالیات و تکالیف قانونی)</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <input value={period} onChange={(e) => setPeriod(e.target.value)} className={`${inputCls} w-28`} aria-label="دوره حقوق" />
          <button
            type="button"
            onClick={() => {
              if (state.timesheets.length === 0) return;
              if (onPostJournal && getNextDocNumber) {
                let entry: JournalEntry;
                try {
                  entry = buildPayrollTimesheetJournal({
                    rows: state.timesheets,
                    periodLabel: period,
                    docNumber: getNextDocNumber(),
                    date: getTodayShamsi(),
                    accountMapping,
                    lockedPeriodUntilShamsi,
                  });
                } catch (err) {
                  onNotify(err instanceof Error ? err.message : 'ثبت سند حقوق و دستمزد در دوره قفل یا با اطلاعات نامعتبر مجاز نیست.');
                  return;
                }
                onPostJournal(entry);
                onNotify(`سند حقوق دوره «${period}» به شماره ${entry.docNumber} در دفتر روزنامه ثبت شد.`);
              }
            }}
            className={btnGhostCls}
          >
            <Icon name="receipt_long" className="w-4 h-4" />
            ثبت سند حقوق
          </button>
          <button type="button" onClick={handleDownloadPaya} className={btnPrimaryCls}>
            <Icon name="download" className="w-4 h-4" />
            دریافت فایل پایا (CSV)
          </button>
        </div>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full min-w-[760px] text-right border-collapse text-[12px]">
          <thead>
            <tr className="border-b border-light-outline-variant text-light-on-surface-variant">
              <th className="py-2 px-2">پرسنل</th>
              <th className="py-2 px-2">شبا</th>
              <th className="py-2 px-2 text-center">اضافه‌کاری (س)</th>
              <th className="py-2 px-2 text-center">نوبت‌کاری (س)</th>
              <th className="py-2 px-2 text-center">ماموریت (روز)</th>
              <th className="py-2 px-2 text-center">کسر وام</th>
              <th className="py-2 px-2 text-end">خالص پرداختی</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-light-outline-variant/60">
            {state.timesheets.map((row) => {
              const calc = computeTimesheetNetPay(row);
              return (
                <tr key={row.employeeId}>
                  <td className="py-2 px-2 font-semibold">{row.fullName}</td>
                  <td className="py-2 px-2 font-mono text-[11px]">{row.iban}</td>
                  <td className="py-1.5 px-1 text-center">
                    <input type="number" min={0} value={row.overtimeHours} onChange={(e) => updateRow(row.employeeId, 'overtimeHours', Number(e.target.value) || 0)} className="w-16 px-2 py-1 rounded-lg bg-white dark:bg-slate-900 border border-light-outline-variant text-center tabular-nums" />
                  </td>
                  <td className="py-1.5 px-1 text-center">
                    <input type="number" min={0} value={row.shiftHours} onChange={(e) => updateRow(row.employeeId, 'shiftHours', Number(e.target.value) || 0)} className="w-16 px-2 py-1 rounded-lg bg-white dark:bg-slate-900 border border-light-outline-variant text-center tabular-nums" />
                  </td>
                  <td className="py-1.5 px-1 text-center">
                    <input type="number" min={0} value={row.missionDays} onChange={(e) => updateRow(row.employeeId, 'missionDays', Number(e.target.value) || 0)} className="w-16 px-2 py-1 rounded-lg bg-white dark:bg-slate-900 border border-light-outline-variant text-center tabular-nums" />
                  </td>
                  <td className="py-1.5 px-1 text-center">
                    <input type="number" min={0} value={row.loanDeductionIrr} onChange={(e) => updateRow(row.employeeId, 'loanDeductionIrr', Number(e.target.value) || 0)} className="w-28 px-2 py-1 rounded-lg bg-white dark:bg-slate-900 border border-light-outline-variant text-center tabular-nums" />
                  </td>
                  <td className="py-2 px-2 text-end font-bold tabular-nums sensitive-money text-emerald-700 dark:text-emerald-400">
                    {formatMoney(calc.netPayableIrr, currencyUnit, false)}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
};

/* ============================================================================
 * 3. REAL SMS GATEWAY PANEL (CONNECTED TO /api/sms/* PROXY)
 * ============================================================================ */
export const RealSmsGatewayPanel: React.FC<SharedProps> = ({
  state,
  onUpdate,
  parties,
  onNotify,
  fiscalYear = '1404',
}) => {
  const fy = normalizeFiscalYearCode(fiscalYear);
  const [status, setStatus] = useState<SmsGatewayStatus | null>(null);
  const [receptorsText, setReceptorsText] = useState(parties[0]?.phone ?? '');
  const [selectedTplId, setSelectedTplId] = useState(state.smsTemplates[0]?.id ?? '');
  const [message, setMessage] = useState(
    renderSmsTemplate(state.smsTemplates[0]?.body ?? '', {
      party: parties[0]?.name ?? 'مشتری',
      ref: `${fy}-01`,
      amount: '۵۰,۰۰۰,۰۰۰ ریال',
      date: getTodayShamsi(),
    })
  );
  const [sending, setSending] = useState(false);

  useEffect(() => {
    void fetchSmsGatewayStatus().then(setStatus);
  }, []);

  const handleApplyTemplate = (id: string) => {
    setSelectedTplId(id);
    const tpl = state.smsTemplates.find((t) => t.id === id);
    if (!tpl) return;
    setMessage(
      renderSmsTemplate(tpl.body, {
        party: parties[0]?.name ?? 'مشتری گرامی',
        ref: `${fy}-101`,
        amount: '۵۰,۰۰۰,۰۰۰ ریال',
        date: getTodayShamsi(),
      })
    );
  };

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    const recipients = receptorsText
      .split(/[\s,;،]+/)
      .map((s) => s.trim())
      .filter(Boolean);
    if (recipients.length === 0 || !message.trim()) {
      onNotify('شماره گیرنده و متن پیامک را وارد کنید.');
      return;
    }
    setSending(true);
    const res = await sendRealSms({ recipients, message: message.trim() });
    setSending(false);

    onUpdate((prev) => ({
      ...prev,
      smsLogs: [
        {
          id: `sms-${Date.now()}`,
          timestamp: new Date().toLocaleString('fa-IR'),
          recipients,
          message: message.trim(),
          provider: res.provider,
          ok: res.ok,
          detail: res.ok
            ? `${toPersianDigits(res.sentCount)} پیامک با موفقیت ارسال شد.`
            : res.error || 'ارسال پیامک ناموفق بود.',
        },
        ...prev.smsLogs,
      ].slice(0, 50),
    }));

    if (res.ok) {
      onNotify(`${toPersianDigits(res.sentCount)} پیامک واقعی ارسال شد.`);
    } else {
      onNotify(res.error || 'ارسال پیامک ناموفق بود.');
    }
  };

  return (
    <div className="space-y-4">
      <div className="p-3.5 rounded-xl bg-light-surface-container-low/50 dark:bg-dark-surface-container/50 border border-light-outline-variant/60 flex flex-wrap items-center justify-between gap-2 text-[12px]">
        <div>
          <strong className="text-[13px]">وضعیت اتصال درگاه پیامک واقعی سرور</strong>
          <p className="text-[11.5px] text-light-on-surface-variant mt-0.5">
            {status?.configured && status.provider
              ? `متصل به ${SMS_PROVIDER_LABELS[status.provider]} ${status.senderMasked ? `(خط: ${status.senderMasked})` : ''}`
              : 'کلید پنل پیامک روی سرور تنظیم نشده است. متغیرهای SMS_PROVIDER، SMS_API_KEY و SMS_SENDER_NUMBER را در تنظیمات سرور قرار دهید.'}
          </p>
        </div>
        <button
          type="button"
          onClick={() => void fetchSmsGatewayStatus().then((st) => { setStatus(st); onNotify('وضعیت درگاه پیامک بررسی شد.'); })}
          className={btnGhostCls}
        >
          بررسی اتصال
        </button>
      </div>

      <form onSubmit={handleSend} className="space-y-3">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <label className="flex flex-col gap-1">
            <span className="text-[11px] font-semibold">شماره موبایل گیرندگان (با کاما یا فاصله جدا کنید)</span>
            <input
              value={receptorsText}
              onChange={(e) => setReceptorsText(e.target.value)}
              placeholder="09121234567, 09131234567"
              dir="ltr"
              className={`${inputCls} font-mono`}
            />
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-[11px] font-semibold">انتخاب قالب پیامک</span>
            <select value={selectedTplId} onChange={(e) => handleApplyTemplate(e.target.value)} className={inputCls}>
              {state.smsTemplates.map((t) => (
                <option key={t.id} value={t.id}>{t.category} — {t.title}</option>
              ))}
            </select>
          </label>
        </div>

        <label className="flex flex-col gap-1">
          <span className="text-[11px] font-semibold">متن پیامک ({toPersianDigits(message.length)} / ۱۰۰۰ کاراکتر)</span>
          <textarea
            rows={3}
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            maxLength={1000}
            className={`${inputCls} resize-y`}
          />
        </label>

        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-[11px] text-light-on-surface-variant">
            پشتیبانی از کاوه‌نگار، SMS.ir، ملی‌پیامک و فراز اس‌ام‌اس (IPPanel) بدون ذخیره کلید در مرورگر
          </span>
          <button type="submit" disabled={sending} className={`${btnPrimaryCls} disabled:opacity-60`}>
            <Icon name="send" className="w-4 h-4" />
            {sending ? 'در حال ارسال...' : 'ارسال پیامک واقعی'}
          </button>
        </div>
      </form>

      <div className="pt-3 border-t border-light-outline-variant/60 space-y-2">
        <h4 className="text-[13px] font-bold">تاریخچه ارسال پیامک</h4>
        {state.smsLogs.length === 0 ? (
          <p className="text-[12px] text-light-on-surface-variant py-4 text-center">هنوز پیامکی ارسال نشده است.</p>
        ) : (
          <div className="divide-y divide-light-outline-variant/50 text-[12px]">
            {state.smsLogs.map((log) => (
              <div key={log.id} className="py-2 flex flex-wrap items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="font-mono text-[11px] text-light-on-surface-variant">
                    {log.timestamp} · {log.recipients.join('، ')}
                  </div>
                  <div className="truncate max-w-xl">{log.message}</div>
                </div>
                <span className={`text-[11.5px] font-semibold ${log.ok ? 'text-emerald-700 dark:text-emerald-400' : 'text-rose-600'}`}>
                  {log.detail}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};

/* ============================================================================
 * 4. HARDWARE ADAPTERS & IRANIAN BANK CSV PRESETS
 * ============================================================================ */
export const HardwareAndBankPresetsPanel: React.FC<SharedProps> = ({
  state,
  onUpdate,
  onNotify,
}) => {
  const hasWebSerial = typeof navigator !== 'undefined' && 'serial' in navigator;
  const hasWebUsb = typeof navigator !== 'undefined' && 'usb' in navigator;

  const toggleDevice = (id: string) => {
    onUpdate((prev) => ({
      ...prev,
      hardwareDevices: prev.hardwareDevices.map((d) =>
        d.id === id ? { ...d, enabled: !d.enabled } : d
      ),
    }));
  };

  const updateEndpoint = (id: string, endpoint: string) => {
    onUpdate((prev) => ({
      ...prev,
      hardwareDevices: prev.hardwareDevices.map((d) =>
        d.id === id ? { ...d, endpoint } : d
      ),
    }));
  };

  const testSerialRequest = async () => {
    if (!hasWebSerial) {
      onNotify('این مرورگر از Web Serial پشتیبانی نمی‌کند (کروم یا اج دسکتاپ پیشنهاد می‌شود).');
      return;
    }
    try {
      const serialApi = (navigator as unknown as { serial: { requestPort: () => Promise<unknown> } }).serial;
      await serialApi.requestPort();
      onNotify('پورت سریال سخت‌افزار انتخاب و آماده اتصال شد.');
    } catch {
      onNotify('انتخاب پورت سریال لغو شد.');
    }
  };

  return (
    <div className="space-y-6">
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-[14px] font-bold">پیکربندی سخت‌افزارهای فروشگاهی و انبار</h3>
            <p className="text-[11.5px] text-light-on-surface-variant">
              قابلیت مرورگر: Web Serial ({hasWebSerial ? 'پشتیبانی می‌شود' : 'غیرفعال'}) · WebUSB ({hasWebUsb ? 'پشتیبانی می‌شود' : 'غیرفعال'})
            </p>
          </div>
          <button type="button" onClick={() => void testSerialRequest()} className={btnGhostCls}>
            انتخاب پورت سریال (Web Serial)
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-[12px]">
          {state.hardwareDevices.map((hw) => (
            <div key={hw.id} className="p-3.5 rounded-xl bg-light-surface-container-low/40 dark:bg-dark-surface-container/40 border border-light-outline-variant/60 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <div className="font-bold">{hw.label}</div>
                  <div className="text-[11px] text-light-on-surface-variant">{hw.vendor}</div>
                </div>
                <button
                  type="button"
                  onClick={() => toggleDevice(hw.id)}
                  className={`px-3 py-1 rounded-lg text-[11px] font-semibold cursor-pointer ${hw.enabled ? 'bg-emerald-600 text-white' : 'bg-light-surface-container dark:bg-dark-surface-container-high'}`}
                >
                  {hw.enabled ? 'فعال' : 'غیرفعال'}
                </button>
              </div>
              <div className="flex items-center gap-2">
                <span className="text-[11px] text-light-on-surface-variant shrink-0">آدرس / پورت:</span>
                <input
                  value={hw.endpoint}
                  onChange={(e) => updateEndpoint(hw.id, e.target.value)}
                  dir="ltr"
                  className={`${inputCls} font-mono flex-1 py-1`}
                />
              </div>
            </div>
          ))}
        </div>
      </div>

      <div className="pt-4 border-t border-light-outline-variant/60 space-y-3">
        <h3 className="text-[14px] font-bold">قالب‌های آماده مبدل صورت‌حساب بانک‌های ایران (CSV/Excel)</h3>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[600px] text-right border-collapse text-[12px]">
            <thead>
              <tr className="border-b border-light-outline-variant text-light-on-surface-variant">
                <th className="py-2 px-2">بانک</th>
                <th className="py-2 px-2">ستون تاریخ</th>
                <th className="py-2 px-2">ستون شرح</th>
                <th className="py-2 px-2">برداشت / بدهکار</th>
                <th className="py-2 px-2">واریز / بستانکار</th>
                <th className="py-2 px-2">کد پیگیری</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-light-outline-variant/60">
              {IRAN_BANK_CSV_PRESETS.map((b) => (
                <tr key={b.id}>
                  <td className="py-2 px-2 font-semibold">{b.bankName}</td>
                  <td className="py-2 px-2">{b.dateCol}</td>
                  <td className="py-2 px-2">{b.descCol}</td>
                  <td className="py-2 px-2">{b.debitCol}</td>
                  <td className="py-2 px-2">{b.creditCol}</td>
                  <td className="py-2 px-2">{b.refCol}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};

/* ============================================================================
 * 5. MULTI-CURRENCY BALANCE REPORT (تراز ارزی تفکیکی)
 * ============================================================================ */
export const MultiCurrencyBalancePanel: React.FC<SharedProps> = ({
  invoices,
  currencies,
  currencyUnit,
}) => {
  const rows = computeMultiCurrencyBalances(invoices, currencies);

  return (
    <div className="space-y-3">
      <h3 className="text-[14px] font-bold">تراز ارزی تفکیکی طرف‌حساب‌ها و سود/زیان تسعیر</h3>
      {rows.length === 0 ? (
        <p className="py-8 text-center text-[12px] text-light-on-surface-variant">
          فاکتور ارزی باز برای محاسبه تراز ارزی یافت نشد.
        </p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[680px] text-right border-collapse text-[12px]">
            <thead>
              <tr className="border-b border-light-outline-variant text-light-on-surface-variant">
                <th className="py-2 px-2">ارز</th>
                <th className="py-2 px-2">طرف حساب</th>
                <th className="py-2 px-2 text-end">مانده ارزی</th>
                <th className="py-2 px-2 text-end">ارزش دفتری</th>
                <th className="py-2 px-2 text-end">ارزش تسعیرشده</th>
                <th className="py-2 px-2 text-end">تفاوت تسعیر</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-light-outline-variant/60">
              {rows.map((r, i) => (
                <tr key={i}>
                  <td className="py-2 px-2 font-mono font-bold">{r.currencyCode}</td>
                  <td className="py-2 px-2 font-semibold">{r.partyName}</td>
                  <td className="py-2 px-2 text-end font-mono tabular-nums">{r.foreignOpenAmount.toLocaleString('en-US')}</td>
                  <td className="py-2 px-2 text-end tabular-nums sensitive-money">{formatMoney(r.bookValueIrr, currencyUnit, false)}</td>
                  <td className="py-2 px-2 text-end tabular-nums sensitive-money">{formatMoney(r.revaluedIrr, currencyUnit, false)}</td>
                  <td className={`py-2 px-2 text-end tabular-nums font-bold sensitive-money ${r.unrealizedDiffIrr >= 0 ? 'text-emerald-700 dark:text-emerald-400' : 'text-rose-600'}`}>
                    {formatMoney(r.unrealizedDiffIrr, currencyUnit, false)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};
