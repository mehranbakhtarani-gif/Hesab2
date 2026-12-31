import { Icon } from './Icon';
import React, { useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { BH_SPRING_SOFT, BH_TRANSITION_FAST, useMotionAllowed } from './MotionPrimitives';
import { ViewportPopover } from './ViewportPopover';
import { ModalPortal } from './ModalPortal';
import { formatMoney, getTodayShamsi, toPersianDigits } from '../../core/domain/accountingData';
import type { PartySummary } from '../../core/services/enterpriseEngines';
import {
  buildCollectionReminderMessage,
  buildFinancialHeatmapCells,
  computeBrokerCommissionSettlements,
} from '../../core/services/parityEngines';
import { buildCustomer360Brief } from '../../core/services/aiAdvancedCopilot';
import { loadStored, saveStored, STORAGE_KEYS } from '../../core/storage/localStorage';
import {
  ChequeItem,
  CurrencyUnit,
  InvoiceRecord,
  JournalEntry,
  PartyFollowupNote,
  PartyRecord,
} from '../../core/domain/types';

/* ============================================================================
 * 1. RECEIVABLES FOLLOWUP DRAWER
 * ============================================================================ */
export const ReceivablesFollowupDrawer: React.FC<{
  open: boolean;
  summaries: PartySummary[];
  invoices: InvoiceRecord[];
  cheques?: ChequeItem[];
  companyName: string;
  currencyUnit: CurrencyUnit;
  onNotify: (msg: string) => void;
  onClose: () => void;
}> = ({ open, summaries, invoices, cheques = [], companyName, currencyUnit, onNotify, onClose }) => {
  const [notes, setNotes] = useState<PartyFollowupNote[]>(() =>
    loadStored<PartyFollowupNote[]>(STORAGE_KEYS.followupNotes, [])
  );
  const [activePartyId, setActivePartyId] = useState<string | null>(null);
  const [briefPartyId, setBriefPartyId] = useState<string | null>(null);
  const [channel, setChannel] = useState<PartyFollowupNote['channel']>('تماس');
  const [noteText, setNoteText] = useState('');
  const motionAllowed = useMotionAllowed();

  const debtors = summaries.filter((s) => s.openReceivableIrr > 0 || s.netBalanceIrr > 0);

  const saveFollowupNote = (partyId: string) => {
    if (!noteText.trim()) return;
    const entry: PartyFollowupNote = {
      id: `fn-${Date.now()}`,
      partyId,
      date: getTodayShamsi(),
      channel,
      note: noteText.trim(),
    };
    const next = [entry, ...notes];
    setNotes(next);
    saveStored(STORAGE_KEYS.followupNotes, next);
    setNoteText('');
    onNotify('یادداشت پیگیری وصول مطالبه ثبت شد.');
  };

  return (
    <ModalPortal>
      <AnimatePresence>
        {open && (
        <motion.div
          key="receivables-followup-backdrop"
          className="fixed inset-0 z-[90] flex justify-end bg-slate-950/55 backdrop-blur-sm no-print"
          role="dialog"
          aria-modal="true"
          aria-label="پیگیری مطالبات معوق"
          onClick={onClose}
          initial={motionAllowed ? { opacity: 0 } : false}
          animate={{ opacity: 1 }}
          exit={motionAllowed ? { opacity: 0 } : undefined}
          transition={BH_TRANSITION_FAST}
        >
          <motion.div
            className="w-full max-w-lg h-full bg-light-surface-container-lowest/95 dark:bg-dark-surface-container-low/95 border-s border-light-outline-variant shadow-2xl p-4 sm:p-5 pb-[calc(1rem+env(safe-area-inset-bottom,0px))] flex flex-col gap-3 overflow-y-auto text-[12px]"
            onClick={(e) => e.stopPropagation()}
            initial={motionAllowed ? { opacity: 0, x: -28 } : false}
            animate={{ opacity: 1, x: 0 }}
            exit={motionAllowed ? { opacity: 0, x: -24 } : undefined}
            transition={BH_SPRING_SOFT}
          >
            <div className="flex items-center justify-between border-b border-light-outline-variant pb-2.5">
              <div>
                <h2 className="font-title text-[15px] font-bold">میز پیگیری مطالبات و وصول اقساط</h2>
                <p className="text-[11px] text-light-on-surface-variant">
                  {toPersianDigits(debtors.length)} طرف‌حساب دارای مانده بدهی باز
                </p>
              </div>
              <motion.button
                type="button"
                onClick={onClose}
                aria-label="بستن"
                whileTap={motionAllowed ? { scale: 0.9 } : undefined}
                className="w-9 h-9 sm:w-8 sm:h-8 flex items-center justify-center rounded-lg hover:bg-light-surface-container cursor-pointer shrink-0"
              >
                <Icon name="close" className="w-[18px] h-[18px]" />
              </motion.button>
            </div>

        <div className="space-y-2.5">
          {debtors.length === 0 ? (
            <div className="p-6 text-center rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container text-light-on-surface-variant">
              مطالبه معوقی وجود ندارد.
            </div>
          ) : (
            debtors.map((d) => {
              const partyNotes = notes.filter((n) => n.partyId === d.party.id);
              const isExpanded = activePartyId === d.party.id;
              return (
                <div
                  key={d.party.id}
                  className="p-3 rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant space-y-2"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <div className="font-bold">{d.party.name}</div>
                      <div className="text-[11px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
                        تلفن: <span className="tabular-nums">{d.party.phone ? toPersianDigits(d.party.phone) : 'ثبت‌نشده'}</span>
                      </div>
                    </div>
                    <div className="text-end">
                      <div className="font-bold text-light-primary bh-money sensitive-money">
                        {formatMoney(Math.max(d.openReceivableIrr, d.netBalanceIrr), currencyUnit)}
                      </div>
                      {d.overCreditLimit && (
                        <span className="text-[11px] font-bold text-rose-600 dark:text-rose-400">عبور از سقف اعتبار</span>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-wrap gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        const msg = buildCollectionReminderMessage(d, companyName, invoices, currencyUnit);
                        navigator.clipboard?.writeText(msg);
                        onNotify(`متن یادآوری وصول برای ${d.party.name} کپی شد.`);
                      }}
                      className="min-h-[32px] px-2.5 py-1 rounded-lg bg-emerald-600 text-white text-[11px] font-semibold cursor-pointer"
                    >
                      کپی متن یادآوری پیامکی/واتساپ
                    </button>
                    <button
                      type="button"
                      onClick={() => setActivePartyId(isExpanded ? null : d.party.id)}
                      className="min-h-[32px] px-2.5 py-1 rounded-lg bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant text-[11px] font-semibold cursor-pointer"
                    >
                      ثبت پیگیری ({toPersianDigits(partyNotes.length)})
                    </button>
                    <button
                      type="button"
                      onClick={() => setBriefPartyId(briefPartyId === d.party.id ? null : d.party.id)}
                      className="min-h-[32px] px-2.5 py-1 rounded-lg bg-[#6760FD]/12 border border-[#6760FD]/30 text-[#6760FD] dark:text-indigo-300 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Icon name="auto_awesome" className="w-3.5 h-3.5" />
                      <span>خلاصه ۱۰ ثانیه‌ای</span>
                    </button>
                  </div>

                  {briefPartyId === d.party.id && (() => {
                    const brief = buildCustomer360Brief({
                      party: d.party,
                      invoices,
                      cheques,
                      currencyUnit,
                    });
                    return (
                      <div className={`p-2.5 rounded-xl border text-[11px] space-y-1.5 ${
                        brief.riskLevel === 'high'
                          ? 'bg-rose-500/8 border-rose-500/30'
                          : brief.riskLevel === 'medium'
                          ? 'bg-amber-500/8 border-amber-500/30'
                          : 'bg-emerald-500/8 border-emerald-500/30'
                      }`}>
                        <div className="flex flex-wrap gap-2 justify-between font-bold">
                          <span>خرید کل: <span className="tabular-nums sensitive-money">{formatMoney(brief.lifetimeSalesIrr, currencyUnit)}</span></span>
                          <span>تأخیر میانگین: <span className="tabular-nums">{toPersianDigits(brief.avgDelayDays)} روز</span></span>
                          <span>چک برگشتی: <span className="tabular-nums">{toPersianDigits(brief.bouncedChequesCount)}</span></span>
                        </div>
                        {brief.favoriteSkus.length > 0 && (
                          <div className="text-[10.5px] opacity-90">
                            کالاهای پرتکرار: {brief.favoriteSkus.map((k) => `${k.name} (${toPersianDigits(k.totalQty)})`).join('، ')}
                          </div>
                        )}
                        <div className="p-2 rounded-lg bg-light-surface-container-lowest/85 dark:bg-dark-surface-container-low font-medium leading-5">
                          💡 {brief.talkingPoint}
                        </div>
                      </div>
                    );
                  })()}

                  <AnimatePresence initial={false}>
                    {isExpanded && (
                      <motion.div
                        key={`followup-notes-${d.party.id}`}
                        initial={motionAllowed ? { opacity: 0, height: 0 } : false}
                        animate={{ opacity: 1, height: 'auto' }}
                        exit={motionAllowed ? { opacity: 0, height: 0 } : undefined}
                        transition={BH_TRANSITION_FAST}
                        className="overflow-hidden pt-2 border-t border-light-outline-variant/60 space-y-2"
                      >
                        <div className="flex flex-wrap gap-1.5">
                          <select
                            value={channel}
                            onChange={(e) => setChannel(e.target.value as PartyFollowupNote['channel'])}
                            className="min-h-[32px] px-2 py-1 rounded-lg bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant text-[11px]"
                          >
                            <option value="تماس">تماس تلفنی</option>
                            <option value="پیامک">پیامک</option>
                            <option value="واتساپ">واتساپ</option>
                            <option value="حضوری">مراجعه حضوری</option>
                          </select>
                          <input
                            type="text"
                            value={noteText}
                            onChange={(e) => setNoteText(e.target.value)}
                            placeholder="نتیجه مذاکره (مثلاً قول واریز تا شنبه)..."
                            className="min-h-[32px] flex-1 min-w-[160px] px-2.5 py-1 rounded-lg bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant text-[11px]"
                          />
                          <button
                            type="button"
                            onClick={() => saveFollowupNote(d.party.id)}
                            className="min-h-[32px] px-2.5 py-1 rounded-lg bg-indigo-600 text-white text-[11px] font-semibold cursor-pointer"
                          >
                            ثبت
                          </button>
                        </div>
                        {partyNotes.map((n) => (
                          <div key={n.id} className="text-[11px] p-1.5 rounded bg-light-surface-container-lowest/80 dark:bg-dark-surface-container-low tabular-nums">
                            <span className="font-bold">{toPersianDigits(n.date)} ({n.channel}): </span>
                            <span>{n.note}</span>
                          </div>
                        ))}
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>
              );
            })
          )}
        </div>
          </motion.div>
        </motion.div>
      )}
      </AnimatePresence>
    </ModalPortal>
  );
};

/* ============================================================================
 * 2. BROKER COMMISSION SETTLEMENT PANEL
 * ============================================================================ */
export const BrokerCommissionSettlementPanel: React.FC<{
  open: boolean;
  parties: PartyRecord[];
  invoices: InvoiceRecord[];
  currencyUnit: CurrencyUnit;
  onSettleBroker: (brokerName: string, amountIrr: number) => void;
  onClose: () => void;
}> = ({ open, parties, invoices, currencyUnit, onSettleBroker, onClose }) => {
  const [settledMap, setSettledMap] = useState<Record<string, number>>({});
  const motionAllowed = useMotionAllowed();

  const rows = useMemo(
    () => computeBrokerCommissionSettlements(parties, invoices, settledMap),
    [parties, invoices, settledMap]
  );

  return (
    <ModalPortal>
      <AnimatePresence>
        {open && (
        <motion.div
          key="broker-commission-backdrop"
          className="fixed inset-0 z-[90] flex items-end sm:items-center justify-center p-0 sm:p-4 bg-slate-950/60 backdrop-blur-sm no-print"
          role="dialog"
          aria-modal="true"
          aria-label="محاسبه و تسویه پورسانت بازاریاب"
          onClick={onClose}
          initial={motionAllowed ? { opacity: 0 } : false}
          animate={{ opacity: 1 }}
          exit={motionAllowed ? { opacity: 0 } : undefined}
          transition={BH_TRANSITION_FAST}
        >
          <motion.div
            className="w-full max-w-2xl rounded-t-3xl sm:rounded-2xl bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant shadow-2xl p-4 sm:p-5 pb-[calc(1rem+env(safe-area-inset-bottom,0px))] flex flex-col gap-3 max-h-[92dvh] overflow-y-auto text-[12px]"
            onClick={(e) => e.stopPropagation()}
            initial={motionAllowed ? { opacity: 0, scale: 0.96, y: 12 } : false}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={motionAllowed ? { opacity: 0, scale: 0.97, y: 8 } : undefined}
            transition={BH_SPRING_SOFT}
          >
            <div className="sm:hidden bh-sheet-handle" aria-hidden="true" />
            <div className="flex items-center justify-between border-b border-light-outline-variant pb-2">
              <div>
                <h2 className="font-title text-[15px] font-bold">تسویه پورسانت بازاریاب‌ها و کارگزاران فروش</h2>
                <p className="text-[11px] text-light-on-surface-variant">
                  محاسبه خودکار سهم پورسانت از فاکتورهای فروش قطعی و ثبت پرداخت تسویه
                </p>
              </div>
              <motion.button
                type="button"
                onClick={onClose}
                aria-label="بستن"
                whileTap={motionAllowed ? { scale: 0.9 } : undefined}
                className="w-9 h-9 sm:w-8 sm:h-8 flex items-center justify-center rounded-lg hover:bg-light-surface-container cursor-pointer shrink-0"
              >
                <Icon name="close" className="w-[18px] h-[18px]" />
              </motion.button>
            </div>

        {rows.length === 0 ? (
          <div className="p-6 text-center rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container text-light-on-surface-variant">
            هیچ طرف‌حسابی با نقش «بازاریاب / واسطه» تعریف نشده است.
          </div>
        ) : (
          <div className="flex flex-col gap-2.5">
            {rows.some((r) => r.unattributed) && (
              <div className="p-2.5 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-800 dark:text-amber-200 text-[11.5px] leading-relaxed">
                <strong>فاقد انتساب صریح فروش:</strong> برای برخی بازاریاب‌ها هیچ فاکتور فروش با فیلد بازاریاب (<span className="font-mono">brokerId / brokerName</span>) یا جدول انتساب فروش ثبت نشده است؛ لذا فروش مبنا و پورسانت صفر لحاظ شده است.
              </div>
            )}
            <div className="overflow-x-auto">
            <table className="w-full min-w-[540px] text-right border-collapse">
              <thead>
                <tr className="border-b border-light-outline-variant text-light-on-surface-variant">
                  <th className="py-2 px-2">نام بازاریاب</th>
                  <th className="py-2 px-2 text-center">نرخ</th>
                  <th className="py-2 px-2 text-end">فروش مبنا</th>
                  <th className="py-2 px-2 text-end">پورسانت کل</th>
                  <th className="py-2 px-2 text-end">قابل پرداخت</th>
                  <th className="py-2 px-2 text-end">تسویه</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-light-outline-variant">
                {rows.map((r) => (
                  <tr key={r.brokerId}>
                    <td className="py-2.5 px-2 font-bold">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span>{r.brokerName}</span>
                        {r.unattributed && (
                          <span className="px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-800 dark:text-amber-300 text-[10.5px] font-semibold">
                            بدون انتساب
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="py-2.5 px-2 text-center tabular-nums">{toPersianDigits(r.commissionRatePct)}٪</td>
                    <td className="py-2.5 px-2 text-end sensitive-money tabular-nums">
                      {r.unattributed ? '۰ (نامشخص)' : formatMoney(r.totalSalesIrr, currencyUnit, false)}
                    </td>
                    <td className="py-2.5 px-2 text-end sensitive-money tabular-nums">{formatMoney(r.earnedCommissionIrr, currencyUnit, false)}</td>
                    <td className="py-2.5 px-2 text-end font-bold text-light-primary sensitive-money tabular-nums">
                      {formatMoney(r.payableCommissionIrr, currencyUnit)}
                    </td>
                    <td className="py-2.5 px-2 text-end">
                      <button
                        type="button"
                        disabled={r.payableCommissionIrr <= 0}
                        onClick={() => {
                          setSettledMap((prev) => ({
                            ...prev,
                            [r.brokerId]: r.earnedCommissionIrr,
                          }));
                          onSettleBroker(r.brokerName, r.payableCommissionIrr);
                        }}
                        className="min-h-[32px] px-2.5 py-1 rounded-lg bg-emerald-600 text-white text-[11px] font-semibold disabled:opacity-40 cursor-pointer"
                      >
                        {r.unattributed ? 'بدون پورسانت' : r.payableCommissionIrr > 0 ? 'تسویه پورسانت' : 'تسویه‌شده'}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            </div>
          </div>
        )}
          </motion.div>
        </motion.div>
      )}
      </AnimatePresence>
    </ModalPortal>
  );
};

const SHAMSI_MONTHS_FA = [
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

export const FinancialHeatmapCalendar: React.FC<{
  invoices: InvoiceRecord[];
  journals: JournalEntry[];
  currencyUnit: CurrencyUnit;
}> = ({ invoices, journals, currencyUnit }) => {
  const cells = useMemo(() => buildFinancialHeatmapCells(invoices, journals), [invoices, journals]);
  const currentMonthLabel = useMemo(() => {
    const parts = getTodayShamsi().split('/');
    const yr = parts[0] || '۱۴۰۴';
    const mNum = Number(String(parts[1] || '1').replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)))) || 1;
    const mName = SHAMSI_MONTHS_FA[Math.max(0, Math.min(11, mNum - 1))];
    return `${mName} ${toPersianDigits(yr)}`;
  }, []);

  const toneClasses: Record<0 | 1 | 2 | 3 | 4, string> = {
    0: 'bg-light-surface-container-low dark:bg-dark-surface-container border-light-outline-variant/50',
    1: 'bg-emerald-500/20 border-emerald-500/30',
    2: 'bg-emerald-500/40 border-emerald-500/50',
    3: 'bg-emerald-500/65 border-emerald-500/75 text-white',
    4: 'bg-emerald-600 border-emerald-700 text-white',
  };

  return (
    <div className="p-3.5 rounded-xl bg-light-surface-container-low/34 dark:bg-dark-surface-container/34 border border-light-outline-variant space-y-2 text-[11.5px]">
      <div className="flex flex-wrap items-center justify-between gap-1.5">
        <span className="font-bold">نقشه حرارتی تراکم اسناد و فاکتورهای ماه جاری ({currentMonthLabel})</span>
        <span className="text-[11px] text-light-on-surface-variant">شدت رنگ متناسب با حجم ریالی روزانه</span>
      </div>
      <div className="grid grid-cols-5 sm:grid-cols-10 xl:grid-cols-[repeat(15,minmax(0,1fr))] gap-1.5">
        {cells.map((c) => (
          <div
            key={c.dayOfMonth}
            title={`${c.dateLabel}: ${toPersianDigits(c.txCount)} سند · ${formatMoney(c.volumeIrr, currencyUnit)}`}
            className={`p-1.5 rounded-lg border text-center cursor-default transition-transform hover:scale-105 ${toneClasses[c.intensity]}`}
          >
            <div className="tabular-nums font-bold text-[11px]">{toPersianDigits(c.dayOfMonth)}</div>
            <div className="text-[10.5px] opacity-85">{c.txCount > 0 ? `${toPersianDigits(c.txCount)} سند` : '—'}</div>
          </div>
        ))}
      </div>
    </div>
  );
};

export const FinancialRatioBadge: React.FC<{
  label: string;
  valueText: string;
  formulaHint: string;
}> = ({ label, valueText, formulaHint }) => {
  const [open, setOpen] = useState(false);
  const badgeRef = useRef<HTMLDivElement>(null);
  return (
    <div ref={badgeRef} className="relative inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant text-[11px]">
      <span className="text-light-on-surface-variant">{label}:</span>
      <strong className="tabular-nums">{valueText}</strong>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-label={`توضیح ${label}`}
        aria-expanded={open}
        className="w-4 h-4 rounded-full bg-light-tertiary/15 text-light-tertiary dark:text-dark-tertiary font-bold text-[11px] flex items-center justify-center cursor-pointer"
      >
        ؟
      </button>
      <AnimatePresence>
        {open && (
          <ViewportPopover
            preferredAlign="start"
            closeOutsideRef={badgeRef}
            onClose={() => setOpen(false)}
            ariaLabel={`توضیح ${label}`}
            className="w-60 max-w-[calc(100vw-1rem)] p-2.5 rounded-xl bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant shadow-xl text-[11px] leading-5"
          >
            {formulaHint}
          </ViewportPopover>
        )}
      </AnimatePresence>
    </div>
  );
};
