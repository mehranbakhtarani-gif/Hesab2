import React, { useMemo, useState } from 'react';
import { formatMoney, toPersianDigits } from '../../core/domain/accountingData';
import type {
  ChequeItem,
  CurrencyUnit,
  InventoryItem,
  InvoiceRecord,
  JournalEntry,
  NavTab,
  PartyRecord,
} from '../../core/domain/types';
import {
  buildCashflowForecast,
  buildCollectionCallPlan,
  buildMorningBriefing,
  buildProfitabilityInsights,
  buildSlowMoverDiscountAndBundlePlan,
  buildSmartDebtReminder,
  buildSmartRestockPlan,
  buildSupplierNegotiationInsights,
  buildWeeklyComparisonReport,
  detectCustomerBehaviorShifts,
  detectPreCloseAnomalies,
  getDebtReminderCandidates,
  type DebtReminderTone,
} from '../../core/services/aiBusinessInsights';
import {
  getRulePreferredTone,
  loadAiBusinessRules,
} from '../../core/services/aiAdvancedCopilot';
import { AiAdvancedToolsPanel } from './AiAdvancedToolsPanel';
import { Icon } from './Icon';

type InsightSection =
  | 'briefing'
  | 'weekly'
  | 'calls'
  | 'cashflow'
  | 'reminders'
  | 'restock'
  | 'negotiation'
  | 'bundles'
  | 'profit'
  | 'shifts'
  | 'anomalies';

export interface AiBusinessInsightsPanelProps {
  journals: JournalEntry[];
  invoices: InvoiceRecord[];
  inventory: InventoryItem[];
  cheques: ChequeItem[];
  parties: PartyRecord[];
  currencyUnit: CurrencyUnit;
  onNavigateTab: (tab: NavTab) => void;
  onCloseModal: () => void;
  onNotify: (msg: string) => void;
  onCreateInvoiceFromAi?: (inv: InvoiceRecord) => void;
  onCreateJournalFromAi?: (entry: JournalEntry) => void;
}

const SECTION_TABS: { id: InsightSection; label: string; icon: string }[] = [
  { id: 'briefing', label: 'گزارش امروز', icon: 'auto_awesome' },
  { id: 'weekly', label: 'هفته به هفته', icon: 'compare_arrows' },
  { id: 'calls', label: 'برنامه تماس', icon: 'call' },
  { id: 'cashflow', label: 'نقدینگی ۳۰/۶۰ روز', icon: 'trending_up' },
  { id: 'reminders', label: 'پیام بدهی', icon: 'chat' },
  { id: 'restock', label: 'پیشنهاد خرید', icon: 'inventory_2' },
  { id: 'negotiation', label: 'مذاکره خرید', icon: 'sell' },
  { id: 'bundles', label: 'تخفیف راکد', icon: 'sparkles' },
  { id: 'profit', label: 'سودآوری', icon: 'analytics' },
  { id: 'shifts', label: 'تغییر رفتار', icon: 'group_off' },
  { id: 'anomalies', label: 'قبل بستن ماه', icon: 'warning' },
];

const TONE_OPTIONS: { id: DebtReminderTone; label: string }[] = [
  { id: 'polite', label: 'محترمانه' },
  { id: 'friendly', label: 'دوستانه' },
  { id: 'formal', label: 'رسمی' },
];

export const AiBusinessInsightsPanel: React.FC<AiBusinessInsightsPanelProps> = ({
  journals,
  invoices,
  inventory,
  cheques,
  parties,
  currencyUnit,
  onNavigateTab,
  onCloseModal,
  onNotify,
  onCreateInvoiceFromAi,
  onCreateJournalFromAi,
}) => {
  const [section, setSection] = useState<InsightSection>('briefing');
  const [selectedPartyName, setSelectedPartyName] = useState<string>('');
  const [tone, setTone] = useState<DebtReminderTone>(
    () => getRulePreferredTone(loadAiBusinessRules()) ?? 'polite'
  );
  const [copiedMsg, setCopiedMsg] = useState(false);

  const briefing = useMemo(
    () => buildMorningBriefing({ journals, invoices, inventory, cheques }),
    [journals, invoices, inventory, cheques]
  );

  const forecast = useMemo(
    () => buildCashflowForecast({ journals, invoices, cheques }),
    [journals, invoices, cheques]
  );

  const reminderCandidates = useMemo(
    () => getDebtReminderCandidates(invoices, cheques, parties),
    [invoices, cheques, parties]
  );

  const activeCandidate = useMemo(() => {
    if (reminderCandidates.length === 0) return null;
    return (
      reminderCandidates.find((c) => c.partyName === selectedPartyName) ??
      reminderCandidates[0]
    );
  }, [reminderCandidates, selectedPartyName]);

  const reminderMessage = useMemo(() => {
    if (!activeCandidate) return '';
    return buildSmartDebtReminder(activeCandidate, tone, currencyUnit);
  }, [activeCandidate, tone, currencyUnit]);

  const restock = useMemo(
    () => buildSmartRestockPlan({ inventory, invoices }),
    [inventory, invoices]
  );

  const profitability = useMemo(
    () => buildProfitabilityInsights({ invoices, inventory, parties }),
    [invoices, inventory, parties]
  );

  const anomalies = useMemo(
    () => detectPreCloseAnomalies({ journals, invoices, cheques, currencyUnit }),
    [journals, invoices, cheques, currencyUnit]
  );

  const weekly = useMemo(
    () => buildWeeklyComparisonReport({ journals, invoices }),
    [journals, invoices]
  );

  const callPlan = useMemo(
    () => buildCollectionCallPlan({ invoices, cheques, parties }),
    [invoices, cheques, parties]
  );

  const negotiations = useMemo(
    () => buildSupplierNegotiationInsights({ invoices, inventory, currencyUnit }),
    [invoices, inventory, currencyUnit]
  );

  const bundleOffers = useMemo(
    () => buildSlowMoverDiscountAndBundlePlan({ inventory, invoices, currencyUnit }),
    [inventory, invoices, currencyUnit]
  );

  const behaviorShifts = useMemo(
    () => detectCustomerBehaviorShifts({ invoices, cheques, parties }),
    [invoices, cheques, parties]
  );

  const goTo = (tab: NavTab) => {
    onNavigateTab(tab);
    onCloseModal();
  };

  const handleCopyText = async (text: string, toast: string) => {
    if (!text) return;
    try {
      await navigator.clipboard?.writeText(text);
      onNotify(toast);
    } catch {
      onNotify('امکان کپی خودکار فراهم نشد؛ متن را انتخاب و کپی کنید.');
    }
  };

  const handleCopyReminder = async () => {
    if (!reminderMessage) return;
    try {
      await navigator.clipboard?.writeText(reminderMessage);
      setCopiedMsg(true);
      onNotify('متن یادآوری وصول در کلیپ‌بورد کپی شد.');
      setTimeout(() => setCopiedMsg(false), 1800);
    } catch {
      onNotify('امکان کپی خودکار فراهم نشد؛ متن را انتخاب و کپی کنید.');
    }
  };

  return (
    <div className="space-y-3 text-[12px]">
      {/* Sub-navigation pills */}
      <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
        {SECTION_TABS.map((tb) => {
          const active = section === tb.id;
          const badge =
            tb.id === 'anomalies' && anomalies.length > 0
              ? anomalies.length
              : tb.id === 'calls' && callPlan.length > 0
                ? callPlan.length
                : tb.id === 'shifts' && behaviorShifts.length > 0
                  ? behaviorShifts.length
                  : 0;
          return (
            <button
              key={tb.id}
              type="button"
              onClick={() => setSection(tb.id)}
              className={`inline-flex items-center gap-1.5 px-2.5 min-h-[32px] rounded-xl text-[11px] font-semibold whitespace-nowrap shrink-0 border transition-colors cursor-pointer ${
                active
                  ? 'bg-light-primary text-white border-transparent shadow-sm'
                  : 'bg-light-surface-container-low dark:bg-dark-surface-container border-light-outline-variant dark:border-dark-outline-variant text-light-on-surface-variant dark:text-dark-on-surface-variant hover:border-light-primary/40'
              }`}
            >
              <Icon name={tb.icon} className="w-[13px] h-[13px] shrink-0" />
              <span>{tb.label}</span>
              {badge > 0 && (
                <span
                  className={`px-1.5 rounded-full text-[10px] font-bold tabular-nums ${
                    active ? 'bg-white/25 text-white' : 'bg-amber-500 text-white'
                  }`}
                >
                  {toPersianDigits(badge)}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* 1. Morning CEO Briefing */}
      {section === 'briefing' && (
        <div className="space-y-2.5">
          <div
            className={`p-3 rounded-2xl border ${
              briefing.healthTone === 'danger'
                ? 'bg-rose-500/10 border-rose-500/35 text-rose-900 dark:text-rose-200'
                : briefing.healthTone === 'warning'
                  ? 'bg-amber-500/10 border-amber-500/35 text-amber-900 dark:text-amber-200'
                  : 'bg-emerald-500/10 border-emerald-500/35 text-emerald-900 dark:text-emerald-200'
            }`}
          >
            <div className="flex items-center justify-between gap-2 mb-1">
              <strong className="text-[12.5px]">گزارش صبحگاهی مدیرعامل</strong>
              <span className="text-[10.5px] opacity-80 tabular-nums">
                {toPersianDigits(briefing.todayShamsi)}
              </span>
            </div>
            <p className="text-[11.5px] leading-relaxed">{briefing.headline}</p>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div className="p-3 rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant/70">
              <div className="text-[10.5px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
                نقدینگی فعلی (صندوق + بانک)
              </div>
              <div className="font-bold text-[13px] mt-0.5 tabular-nums sensitive-money">
                {formatMoney(briefing.liquidCashIrr, currencyUnit)}
              </div>
            </div>
            <div className="p-3 rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant/70">
              <div className="text-[10.5px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
                چک پرداختی ۷ روز آینده
              </div>
              <div className="font-bold text-[13px] mt-0.5 tabular-nums sensitive-money">
                {toPersianDigits(briefing.payableChequesDueSoon.length)} فقره ·{' '}
                {formatMoney(briefing.totalPayableDueIrr, currencyUnit)}
              </div>
            </div>
            <div className="p-3 rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant/70">
              <div className="text-[10.5px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
                مطالبات معوق
              </div>
              <div className="font-bold text-[13px] mt-0.5 tabular-nums sensitive-money text-amber-700 dark:text-amber-300">
                {toPersianDigits(briefing.overdueInvoices.length)} فاکتور ·{' '}
                {formatMoney(briefing.totalOverdueIrr, currencyUnit)}
              </div>
            </div>
            <div className="p-3 rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant/70">
              <div className="text-[10.5px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
                کالاهای در آستانه اتمام
              </div>
              <div className="font-bold text-[13px] mt-0.5 tabular-nums">
                {toPersianDigits(briefing.lowStockItems.length)} قلم کالا
              </div>
            </div>
          </div>

          <div className="flex flex-wrap gap-1.5 pt-0.5">
            <button
              type="button"
              onClick={() => goTo('assets')}
              className="min-h-[34px] px-3 rounded-xl bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant font-semibold text-[11px] cursor-pointer hover:border-light-primary/50"
            >
              مدیریت چک‌ها
            </button>
            <button
              type="button"
              onClick={() => setSection('reminders')}
              className="min-h-[34px] px-3 rounded-xl bg-emerald-600 text-white font-semibold text-[11px] cursor-pointer"
            >
              نوشتن پیام پیگیری بدهی
            </button>
            <button
              type="button"
              onClick={() => setSection('restock')}
              className="min-h-[34px] px-3 rounded-xl bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant font-semibold text-[11px] cursor-pointer hover:border-light-primary/50"
            >
              بررسی پیشنهاد خرید
            </button>
          </div>
        </div>
      )}

      {/* 2. 30 & 60-Day Cashflow Forecast */}
      {section === 'cashflow' && (
        <div className="space-y-2.5">
          <div className="p-3 rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant/70 flex items-center justify-between">
            <span className="text-[11.5px] font-semibold">نقدینگی فعلی صندوق و بانک</span>
            <strong className="text-[13.5px] tabular-nums sensitive-money">
              {formatMoney(forecast.currentCashIrr, currencyUnit)}
            </strong>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {[forecast.window30, forecast.window60].map((w) => (
              <div
                key={w.days}
                className={`p-3 rounded-2xl border space-y-2 ${
                  w.hasShortfall
                    ? 'bg-rose-500/8 border-rose-500/35'
                    : 'bg-light-surface-container-lowest/90 dark:bg-dark-surface-container-low border-light-outline-variant'
                }`}
              >
                <div className="flex items-center justify-between">
                  <strong className="text-[12.5px]">
                    افق {toPersianDigits(w.days)} روز آینده
                  </strong>
                  <span
                    className={`px-2 py-0.5 rounded-lg text-[10px] font-bold ${
                      w.hasShortfall
                        ? 'bg-rose-500/15 text-rose-700 dark:text-rose-300'
                        : 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                    }`}
                  >
                    {w.hasShortfall ? 'نیاز به مراقبت' : 'ایمن'}
                  </span>
                </div>
                <div className="space-y-1 text-[11px] tabular-nums">
                  <div className="flex justify-between">
                    <span className="text-light-on-surface-variant dark:text-dark-on-surface-variant">چک دریافتی:</span>
                    <span className="text-emerald-700 dark:text-emerald-300 font-semibold sensitive-money">
                      +{formatMoney(w.inflowChequesIrr, currencyUnit)}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-light-on-surface-variant dark:text-dark-on-surface-variant">فاکتور فروش باز:</span>
                    <span className="text-emerald-700 dark:text-emerald-300 sensitive-money">
                      +{formatMoney(w.inflowInvoicesIrr, currencyUnit)}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-light-on-surface-variant dark:text-dark-on-surface-variant">چک پرداختی:</span>
                    <span className="text-rose-600 dark:text-rose-400 font-semibold sensitive-money">
                      −{formatMoney(w.outflowChequesIrr, currencyUnit)}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-light-on-surface-variant dark:text-dark-on-surface-variant">بدهی خرید باز:</span>
                    <span className="text-rose-600 dark:text-rose-400 sensitive-money">
                      −{formatMoney(w.outflowInvoicesIrr, currencyUnit)}
                    </span>
                  </div>
                </div>
                <div className="pt-1.5 border-t border-light-outline-variant/60 flex items-center justify-between">
                  <span className="text-[11px] font-semibold">مانده پیش‌بینی‌شده:</span>
                  <strong
                    className={`text-[12.5px] tabular-nums sensitive-money ${
                      w.projectedCashIrr < 0
                        ? 'text-rose-600 dark:text-rose-400'
                        : 'text-emerald-700 dark:text-emerald-300'
                    }`}
                  >
                    {formatMoney(w.projectedCashIrr, currencyUnit)}
                  </strong>
                </div>
                <p className="text-[10.5px] leading-relaxed text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  {w.recommendation}
                </p>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 3. Smart Debt Reminder Composer */}
      {section === 'reminders' && (
        <div className="space-y-2.5">
          {!activeCandidate ? (
            <div className="p-6 text-center rounded-2xl border border-dashed border-light-outline-variant text-light-on-surface-variant dark:text-dark-on-surface-variant">
              همه فاکتورهای فروش تسویه شده‌اند و بدهی بازی برای پیگیری وجود ندارد.
            </div>
          ) : (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <label className="flex flex-col gap-1">
                  <span className="text-[11px] font-semibold">انتخاب مشتری بدهکار</span>
                  <select
                    value={activeCandidate.partyName}
                    onChange={(e) => setSelectedPartyName(e.target.value)}
                    className="min-h-[36px] px-2.5 rounded-xl bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant text-[11.5px]"
                  >
                    {reminderCandidates.map((c) => (
                      <option key={c.partyName} value={c.partyName}>
                        {c.partyName} ({formatMoney(c.overdueAmountIrr, currencyUnit)})
                      </option>
                    ))}
                  </select>
                </label>
                <div className="flex flex-col gap-1">
                  <span className="text-[11px] font-semibold">لحن پیام</span>
                  <div className="grid grid-cols-3 gap-1 p-0.5 rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant/60">
                    {TONE_OPTIONS.map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setTone(opt.id)}
                        className={`min-h-[30px] rounded-lg text-[11px] font-semibold cursor-pointer transition-colors ${
                          tone === opt.id
                            ? 'bg-light-primary text-white'
                            : 'text-light-on-surface-variant dark:text-dark-on-surface-variant'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 text-[11px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
                <span>
                  سابقه:{' '}
                  <strong
                    className={
                      activeCandidate.reliabilityLabel === 'پرریسک'
                        ? 'text-rose-600 dark:text-rose-400'
                        : activeCandidate.reliabilityLabel === 'نیازمند پیگیری'
                          ? 'text-amber-700 dark:text-amber-300'
                          : 'text-emerald-700 dark:text-emerald-300'
                    }
                  >
                    {activeCandidate.reliabilityLabel}
                  </strong>
                </span>
                <span className="tabular-nums">
                  · تأخیر: {toPersianDigits(activeCandidate.maxDaysOverdue)} روز
                </span>
                {activeCandidate.bouncedChequesCount > 0 && (
                  <span className="text-rose-600 dark:text-rose-400 font-semibold tabular-nums">
                    · {toPersianDigits(activeCandidate.bouncedChequesCount)} چک برگشتی
                  </span>
                )}
              </div>

              <textarea
                readOnly
                rows={4}
                value={reminderMessage}
                className="w-full p-3 rounded-xl bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant text-[11.5px] leading-relaxed"
              />

              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => void handleCopyReminder()}
                  className="min-h-[36px] px-3.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-[11.5px] inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Icon name={copiedMsg ? 'check_circle' : 'content_copy'} className="w-4 h-4" />
                  <span>{copiedMsg ? 'کپی شد!' : 'کپی متن پیام'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => goTo('parties')}
                  className="min-h-[36px] px-3 rounded-xl bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant font-semibold text-[11.5px] cursor-pointer"
                >
                  رفتن به طرف‌حساب‌ها
                </button>
              </div>
            </>
          )}
        </div>
      )}

      {/* 4. Smart Restock & Slow Movers */}
      {section === 'restock' && (
        <div className="space-y-3">
          {restock.urgentOrders.length === 0 ? (
            <div className="p-4 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-800 dark:text-emerald-200 text-[11.5px]">
              همه کالاهای انبار فعلاً موجودی مناسب و بالاتر از نقطه سفارش دارند.
            </div>
          ) : (
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <strong className="text-[12px]">
                  کالاهای پیشنهادی برای شارژ ({toPersianDigits(restock.urgentOrders.length)})
                </strong>
                <span className="text-[10.5px] text-light-on-surface-variant dark:text-dark-on-surface-variant tabular-nums sensitive-money">
                  برآورد خرید: {formatMoney(restock.totalEstimatedOrderCostIrr, currencyUnit)}
                </span>
              </div>
              {restock.urgentOrders.slice(0, 6).map((item) => (
                <div
                  key={item.sku}
                  className="p-2.5 rounded-xl bg-light-surface-container-lowest/90 dark:bg-dark-surface-container-low border border-light-outline-variant flex flex-wrap items-center justify-between gap-2"
                >
                  <div className="min-w-0">
                    <div className="font-bold text-[12px] truncate">{item.name}</div>
                    <div className="text-[10.5px] text-light-on-surface-variant dark:text-dark-on-surface-variant tabular-nums">
                      موجودی: {toPersianDigits(item.qtyOnHand)} {item.unit}
                      {item.estimatedDaysLeft !== null
                        ? ` · اتمام تقریبی تا ${toPersianDigits(item.estimatedDaysLeft)} روز`
                        : ' · زیر نقطه سفارش'}
                    </div>
                  </div>
                  <div className="text-end shrink-0">
                    <div className="font-bold text-[11.5px] text-light-primary tabular-nums">
                      سفارش: {toPersianDigits(item.suggestedOrderQty)} {item.unit}
                    </div>
                    <div className="text-[10px] text-light-on-surface-variant dark:text-dark-on-surface-variant tabular-nums sensitive-money">
                      حدود {formatMoney(item.estimatedCostIrr, currencyUnit)}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}

          {restock.slowMovers.length > 0 && (
            <div className="space-y-1.5 pt-2 border-t border-light-outline-variant/60">
              <div className="font-bold text-[11.5px] text-amber-800 dark:text-amber-300">
                کالاهای راکد / بدون فروش اخیر ({toPersianDigits(restock.slowMovers.length)})
              </div>
              {restock.slowMovers.slice(0, 4).map((sm) => (
                <div
                  key={sm.sku}
                  className="p-2 rounded-xl bg-amber-500/8 border border-amber-500/25 flex items-center justify-between text-[11px]"
                >
                  <span className="font-semibold truncate">{sm.name}</span>
                  <span className="tabular-nums text-amber-800 dark:text-amber-200 shrink-0 sensitive-money">
                    سرمایه درگیر: {formatMoney(sm.tiedCapitalIrr, currencyUnit)}
                  </span>
                </div>
              ))}
            </div>
          )}

          <button
            type="button"
            onClick={() => goTo('inventory')}
            className="min-h-[34px] px-3.5 rounded-xl bg-light-primary text-white font-semibold text-[11.5px] cursor-pointer"
          >
            رفتن به انبار و کالا
          </button>
        </div>
      )}

      {/* 5. Customer & Product Profitability */}
      {section === 'profit' && (
        <div className="space-y-3">
          <div className="space-y-1.5">
            <div className="font-bold text-[12px]">مشتریان برتر بر اساس فروش</div>
            {profitability.topCustomers.length === 0 ? (
              <div className="text-[11px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
                هنوز فاکتور فروشی ثبت نشده است.
              </div>
            ) : (
              profitability.topCustomers.map((c) => (
                <div
                  key={c.partyName}
                  className="p-2.5 rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant/60 flex items-center justify-between gap-2 text-[11.5px]"
                >
                  <div className="min-w-0">
                    <div className="font-bold truncate">{c.partyName}</div>
                    <div className="text-[10.5px] text-light-on-surface-variant dark:text-dark-on-surface-variant tabular-nums">
                      {toPersianDigits(c.invoiceCount)} فاکتور · تخفیف: {toPersianDigits(c.discountRatePct)}٪
                      {c.maxDaysOverdue >= 30 ? ' · بدحساب / تأخیر بالا' : ''}
                    </div>
                  </div>
                  <strong className="tabular-nums sensitive-money shrink-0">
                    {formatMoney(c.totalSalesIrr, currencyUnit)}
                  </strong>
                </div>
              ))
            )}
          </div>

          <div className="space-y-1.5 pt-2 border-t border-light-outline-variant/60">
            <div className="font-bold text-[12px]">پرسودترین کالاها (برآورد سود ناخالص)</div>
            {profitability.topProducts.length === 0 ? (
              <div className="text-[11px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
                داده کافی برای محاسبه حاشیه سود کالاها وجود ندارد.
              </div>
            ) : (
              profitability.topProducts.map((p) => (
                <div
                  key={p.sku}
                  className="p-2.5 rounded-xl bg-light-surface-container-lowest/90 dark:bg-dark-surface-container-low border border-light-outline-variant/70 flex items-center justify-between gap-2 text-[11.5px]"
                >
                  <div className="min-w-0">
                    <div className="font-bold truncate">{p.name}</div>
                    <div className="text-[10.5px] text-light-on-surface-variant dark:text-dark-on-surface-variant tabular-nums">
                      فروش: {toPersianDigits(p.soldQty)} · حاشیه سود: {toPersianDigits(p.marginPct)}٪
                    </div>
                  </div>
                  <strong
                    className={`tabular-nums sensitive-money shrink-0 ${
                      p.grossProfitIrr >= 0
                        ? 'text-emerald-700 dark:text-emerald-300'
                        : 'text-rose-600 dark:text-rose-400'
                    }`}
                  >
                    {formatMoney(p.grossProfitIrr, currencyUnit)}
                  </strong>
                </div>
              ))
            )}
          </div>

          {profitability.dormantCustomers.length > 0 && (
            <div className="p-2.5 rounded-xl bg-amber-500/8 border border-amber-500/25 text-[11px] space-y-1">
              <div className="font-bold text-amber-800 dark:text-amber-300">
                مشتریان بدون خرید در ۶۰ روز اخیر:
              </div>
              <div className="text-light-on-surface-variant dark:text-dark-on-surface-variant">
                {profitability.dormantCustomers.join('، ')}
              </div>
            </div>
          )}
        </div>
      )}

      {/* 6. Pre-Close Anomaly Scanner */}
      {section === 'anomalies' && (
        <div className="space-y-2">
          {anomalies.length === 0 ? (
            <div className="p-5 text-center rounded-2xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-800 dark:text-emerald-200 space-y-1">
              <Icon name="check_circle" className="w-7 h-7 mx-auto" />
              <div className="font-bold text-[12.5px]">همه کنترل‌های قبل از بستن ماه سالم است</div>
              <p className="text-[11px] opacity-85">
                فاکتور تکراری، چک بدون شناسه صیادی، جهش قیمت یا هزینه غیرمعمولی شناسایی نشد.
              </p>
            </div>
          ) : (
            anomalies.map((an) => (
              <div
                key={an.id}
                className={`p-3 rounded-xl border flex flex-wrap items-start justify-between gap-2 ${
                  an.severity === 'high'
                    ? 'bg-rose-500/8 border-rose-500/35'
                    : an.severity === 'medium'
                      ? 'bg-amber-500/8 border-amber-500/35'
                      : 'bg-light-surface-container-low dark:bg-dark-surface-container border-light-outline-variant'
                }`}
              >
                <div className="min-w-0 flex-1 space-y-0.5">
                  <div className="font-bold text-[12px]">{an.title}</div>
                  <div className="text-[11px] text-light-on-surface-variant dark:text-dark-on-surface-variant leading-relaxed">
                    {an.detail}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => goTo(an.navigateTab)}
                  className="min-h-[30px] px-2.5 rounded-lg bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant font-semibold text-[11px] cursor-pointer shrink-0"
                >
                  بررسی
                </button>
              </div>
            ))
          )}
        </div>
      )}

      {/* 7. This Week vs Last Week Comparison */}
      {section === 'weekly' && (
        <div className="space-y-2.5">
          <div
            className={`p-3 rounded-2xl border ${
              weekly.tone === 'good'
                ? 'bg-emerald-500/10 border-emerald-500/35 text-emerald-900 dark:text-emerald-200'
                : weekly.tone === 'warning'
                  ? 'bg-amber-500/10 border-amber-500/35 text-amber-900 dark:text-amber-200'
                  : 'bg-light-surface-container-low dark:bg-dark-surface-container border-light-outline-variant'
            }`}
          >
            <div className="flex items-center justify-between gap-2 mb-1">
              <strong className="text-[12.5px]">مقایسه این هفته با هفته قبل</strong>
              <span className="text-[10.5px] opacity-80 tabular-nums">
                {toPersianDigits(weekly.currentInvoiceCount)} فاکتور فروش
              </span>
            </div>
            <p className="text-[11.5px] leading-relaxed">{weekly.summary}</p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            {[weekly.sales, weekly.collections, weekly.expenses].map((m) => {
              const isPositiveChange = m.deltaIrr > 0;
              const isGood =
                m.deltaIrr === 0 ? null : m.goodWhenUp ? isPositiveChange : !isPositiveChange;
              return (
                <div
                  key={m.label}
                  className="p-3 rounded-xl bg-light-surface-container-lowest/90 dark:bg-dark-surface-container-low border border-light-outline-variant space-y-1.5"
                >
                  <div className="flex items-center justify-between gap-1">
                    <span className="text-[11px] font-semibold text-light-on-surface-variant dark:text-dark-on-surface-variant">
                      {m.label}
                    </span>
                    {m.deltaPct !== null && (
                      <span
                        className={`px-1.5 py-0.5 rounded-md text-[10px] font-bold tabular-nums ${
                          isGood === true
                            ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                            : isGood === false
                              ? 'bg-rose-500/15 text-rose-700 dark:text-rose-300'
                              : 'bg-light-surface-container-high dark:bg-dark-surface-container text-light-on-surface-variant'
                        }`}
                      >
                        {m.deltaPct >= 0 ? '+' : ''}
                        {toPersianDigits(m.deltaPct)}٪
                      </span>
                    )}
                  </div>
                  <div className="font-bold text-[13px] tabular-nums sensitive-money">
                    {formatMoney(m.currentIrr, currencyUnit)}
                  </div>
                  <div className="text-[10.5px] text-light-on-surface-variant dark:text-dark-on-surface-variant tabular-nums sensitive-money">
                    هفته قبل: {formatMoney(m.previousIrr, currencyUnit)}
                  </div>
                </div>
              );
            })}
          </div>
          <button
            type="button"
            onClick={() => goTo('reports')}
            className="min-h-[34px] px-3.5 rounded-xl bg-light-primary text-white font-semibold text-[11.5px] cursor-pointer"
          >
            مشاهده گزارش‌های کامل
          </button>
        </div>
      )}

      {/* 8. Prioritized Weekly/Daily Collection Call Planner */}
      {section === 'calls' && (
        <div className="space-y-2">
          {callPlan.length === 0 ? (
            <div className="p-5 text-center rounded-2xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-800 dark:text-emerald-200 space-y-1">
              <Icon name="check_circle" className="w-7 h-7 mx-auto" />
              <div className="font-bold text-[12.5px]">برنامه تماس وصول امروز خالی است</div>
              <p className="text-[11px] opacity-85">
                فاکتور معوق یا چک دریافتی نزدیک سررسید در ۷ روز آینده ثبت نشده است.
              </p>
            </div>
          ) : (
            callPlan.map((c, idx) => (
              <div
                key={c.partyName}
                className={`p-3 rounded-xl border space-y-2 ${
                  c.urgency === 'فوری'
                    ? 'bg-rose-500/8 border-rose-500/35'
                    : c.urgency === 'اولویت بالا'
                      ? 'bg-amber-500/8 border-amber-500/35'
                      : 'bg-light-surface-container-low dark:bg-dark-surface-container border-light-outline-variant'
                }`}
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="w-5 h-5 rounded-md bg-light-primary/15 text-light-primary text-[10.5px] font-bold inline-flex items-center justify-center tabular-nums">
                        {toPersianDigits(idx + 1)}
                      </span>
                      <strong className="text-[12px] truncate">{c.partyName}</strong>
                      <span
                        className={`px-1.5 py-0.5 rounded-md text-[10px] font-bold ${
                          c.urgency === 'فوری'
                            ? 'bg-rose-500/20 text-rose-700 dark:text-rose-300'
                            : c.urgency === 'اولویت بالا'
                              ? 'bg-amber-500/20 text-amber-800 dark:text-amber-300'
                              : 'bg-sky-500/15 text-sky-700 dark:text-sky-300'
                        }`}
                      >
                        {c.urgency}
                      </span>
                    </div>
                    <div className="text-[10.5px] text-light-on-surface-variant dark:text-dark-on-surface-variant mt-1">
                      {c.reasons.join(' · ')}
                      {c.partyPhone ? ` · تلفن: ${toPersianDigits(c.partyPhone)}` : ''}
                    </div>
                  </div>
                  <strong className="text-[12.5px] tabular-nums sensitive-money shrink-0">
                    {formatMoney(c.totalAmountIrr, currencyUnit)}
                  </strong>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      const msg = buildSmartDebtReminder(
                        {
                          partyName: c.partyName,
                          partyPhone: c.partyPhone,
                          overdueAmountIrr: c.totalAmountIrr,
                          openInvoiceNumbers: c.openInvoiceNumbers,
                          maxDaysOverdue: c.maxDaysOverdue,
                          bouncedChequesCount: c.bouncedChequesCount,
                          reliabilityLabel:
                            c.urgency === 'فوری'
                              ? 'پرریسک'
                              : c.urgency === 'اولویت بالا'
                                ? 'نیازمند پیگیری'
                                : 'خوش‌حساب',
                        },
                        c.suggestedTone,
                        currencyUnit
                      );
                      void handleCopyText(msg, `پیام یادآوری «${c.partyName}» کپی شد.`);
                    }}
                    className="min-h-[30px] px-2.5 rounded-lg bg-emerald-600 text-white font-semibold text-[11px] inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Icon name="content_copy" className="w-3.5 h-3.5" />
                    <span>کپی متن تماس/پیامک</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => goTo(c.chequeAmountIrr > c.invoiceAmountIrr ? 'assets' : 'parties')}
                    className="min-h-[30px] px-2.5 rounded-lg bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant font-semibold text-[11px] cursor-pointer"
                  >
                    مشاهده پرونده
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {/* 9. Supplier Negotiation & Price Comparison */}
      {section === 'negotiation' && (
        <div className="space-y-2.5">
          {negotiations.length === 0 ? (
            <div className="p-5 text-center rounded-2xl border border-dashed border-light-outline-variant text-light-on-surface-variant dark:text-dark-on-surface-variant">
              برای مقایسه نرخ خرید تأمین‌کننده‌ها، حداقل یک فاکتور خرید دارای اقلام کالا لازم است.
            </div>
          ) : (
            negotiations.slice(0, 8).map((item) => (
              <div
                key={item.sku}
                className="p-3 rounded-xl bg-light-surface-container-lowest/90 dark:bg-dark-surface-container-low border border-light-outline-variant space-y-2"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="font-bold text-[12px] truncate">{item.name}</div>
                    <div className="text-[10.5px] text-light-on-surface-variant dark:text-dark-on-surface-variant tabular-nums">
                      بهترین نرخ: {formatMoney(item.minUnitPriceIrr, currencyUnit)} ({item.bestSupplierName})
                      {item.spreadPct > 0 ? ` · اختلاف تا ${toPersianDigits(item.spreadPct)}٪` : ''}
                    </div>
                  </div>
                  <div className="text-end shrink-0">
                    <div className="text-[10.5px] text-emerald-700 dark:text-emerald-300 font-bold tabular-nums sensitive-money">
                      هدف مذاکره: {formatMoney(item.targetPriceIrr, currencyUnit)}
                    </div>
                    {item.potentialSavingPct > 0 && (
                      <div className="text-[10px] text-light-on-surface-variant dark:text-dark-on-surface-variant tabular-nums">
                        صرفه‌جویی تا {toPersianDigits(item.potentialSavingPct)}٪
                      </div>
                    )}
                  </div>
                </div>
                {item.suppliers.length > 1 && (
                  <div className="flex flex-wrap gap-1.5 text-[10.5px]">
                    {item.suppliers.slice(0, 4).map((sup) => (
                      <span
                        key={sup.partyName}
                        className="px-2 py-0.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant/60 tabular-nums sensitive-money"
                      >
                        {sup.partyName}: {formatMoney(sup.lastUnitPriceIrr, currencyUnit)}
                      </span>
                    ))}
                  </div>
                )}
                <p className="text-[11px] text-light-on-surface-variant dark:text-dark-on-surface-variant leading-relaxed">
                  {item.negotiationTip}
                </p>
              </div>
            ))
          )}
        </div>
      )}

      {/* 10. Slow-Mover Discount & Bundle Advisor */}
      {section === 'bundles' && (
        <div className="space-y-2.5">
          {bundleOffers.length === 0 ? (
            <div className="p-5 text-center rounded-2xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-800 dark:text-emerald-200 space-y-1">
              <Icon name="check_circle" className="w-7 h-7 mx-auto" />
              <div className="font-bold text-[12.5px]">کالای راکد برای تخفیف یا باندل پیدا نشد</div>
              <p className="text-[11px] opacity-85">
                همه کالاهای موجود در انبار گردش فروش فعال دارند.
              </p>
            </div>
          ) : (
            bundleOffers.slice(0, 8).map((o) => (
              <div
                key={o.sku}
                className="p-3 rounded-xl bg-light-surface-container-lowest/90 dark:bg-dark-surface-container-low border border-light-outline-variant space-y-1.5"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="font-bold text-[12px] truncate">{o.name}</div>
                    <div className="text-[10.5px] text-light-on-surface-variant dark:text-dark-on-surface-variant tabular-nums sensitive-money">
                      سرمایه درگیر: {formatMoney(o.tiedCapitalIrr, currencyUnit)} · حداقل سربه‌سر:{' '}
                      {formatMoney(o.minSafeUnitPriceIrr, currencyUnit)}
                    </div>
                  </div>
                  <div className="text-end shrink-0 tabular-nums">
                    <div className="font-bold text-[11.5px] text-indigo-700 dark:text-indigo-300">
                      تخفیف امن: {toPersianDigits(o.recommendedDiscountPct)}٪
                    </div>
                    <div className="text-[10px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
                      سقف بی‌ضرر: {toPersianDigits(o.breakEvenMaxDiscountPct)}٪
                    </div>
                  </div>
                </div>
                {o.bundlePartnerName && (
                  <div className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-300">
                    پیشنهاد باندل با کالای پرفروش: «{o.bundlePartnerName}»
                  </div>
                )}
                <p className="text-[11px] text-light-on-surface-variant dark:text-dark-on-surface-variant leading-relaxed">
                  {o.offerSummary}
                </p>
              </div>
            ))
          )}
        </div>
      )}

      {/* 11. Customer Behavior Shift Warnings */}
      {section === 'shifts' && (
        <div className="space-y-2">
          {behaviorShifts.length === 0 ? (
            <div className="p-5 text-center rounded-2xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-800 dark:text-emerald-200 space-y-1">
              <Icon name="check_circle" className="w-7 h-7 mx-auto" />
              <div className="font-bold text-[12.5px]">رفتار خرید مشتریان خوش‌حساب پایدار است</div>
              <p className="text-[11px] opacity-85">
                افت ناگهانی سفارش یا تغییر مشکوک در خوش‌حسابی مشتریان قدیمی شناسایی نشد.
              </p>
            </div>
          ) : (
            behaviorShifts.map((sh) => (
              <div
                key={sh.partyName}
                className={`p-3 rounded-xl border space-y-1.5 ${
                  sh.severity === 'high'
                    ? 'bg-rose-500/8 border-rose-500/35'
                    : 'bg-amber-500/8 border-amber-500/35'
                }`}
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <strong className="text-[12px]">{sh.partyName}</strong>
                      <span
                        className={`px-1.5 py-0.5 rounded-md text-[10px] font-bold ${
                          sh.severity === 'high'
                            ? 'bg-rose-500/20 text-rose-700 dark:text-rose-300'
                            : 'bg-amber-500/20 text-amber-800 dark:text-amber-300'
                        }`}
                      >
                        {sh.shiftKind === 'both'
                          ? 'افت سفارش + تأخیر پرداخت'
                          : sh.shiftKind === 'order_drop'
                            ? 'کم‌سفارش شده'
                            : 'تأخیر پرداخت'}
                      </span>
                    </div>
                    <div className="text-[11.5px] font-medium mt-0.5">{sh.headline}</div>
                    <div className="text-[10.5px] text-light-on-surface-variant dark:text-dark-on-surface-variant mt-0.5 leading-relaxed">
                      {sh.suggestedAction}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => goTo('parties')}
                    className="min-h-[30px] px-2.5 rounded-lg bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant font-semibold text-[11px] cursor-pointer shrink-0"
                  >
                    بررسی
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      )}

      <AiAdvancedToolsPanel
        journals={journals}
        invoices={invoices}
        inventory={inventory}
        parties={parties}
        currencyUnit={currencyUnit}
        onCreateInvoiceFromAi={onCreateInvoiceFromAi}
        onCreateJournalFromAi={onCreateJournalFromAi}
        onNotify={onNotify}
      />
    </div>
  );
};
