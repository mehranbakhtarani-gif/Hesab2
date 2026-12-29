import { Icon } from '../components/Icon';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { computeOverviewMetrics, computeSmartRiskAlerts } from '../../core/domain/accountingCore';
import {
  formatCompactRial,
  formatMoney,
  ROLE_OVERVIEW_FOCUS,
  toPersianDigits,
} from '../../core/domain/accountingData';
import { findDefaultActiveShamsiMonth, shiftShamsiYearMonth } from '../../core/services/parityEngines';
import {
  dismissFreshStoreOpeningCard,
  loadStored,
  saveStored,
  shouldShowFreshStoreOpeningCard,
} from '../../core/storage/localStorage';
import {
  AccountNode,
  AutoAccountMapping,
  BankTransaction,
  ChequeItem,
  CurrencyUnit,
  FixedAsset,
  InventoryItem,
  InvoiceRecord,
  JournalEntry,
  NavTab,
  PartyRecord,
  SimpleCashflowKind,
  UserRole,
  WorkspaceMode,
} from '../../core/domain/types';
import { ViewportPopover } from '../components/ViewportPopover';
import { DailyQuickActionsBar } from '../components/DailyQuickActionsBar';
import {
  AnimatedMoney,
  BH_SPRING,
  BH_TRANSITION_FAST,
  TactileCopyButton,
  triggerHaptic,
  useCardGlassTilt,
  useFlipListAnimation,
  useMotionAllowed,
} from '../components/MotionPrimitives';
import {
  DEFAULT_OVERVIEW_CARD_ORDER,
  loadUiLayoutPrefs,
  saveUiLayoutPrefs,
  UI_LAYOUT_CHANGED_EVENT,
  type OverviewCardKey,
} from '../../core/storage/uiLayoutPrefs';

interface OverviewWorkspaceProps {
  role: UserRole;
  workspaceMode?: WorkspaceMode;
  currencyUnit: CurrencyUnit;
  journals: JournalEntry[];
  invoices: InvoiceRecord[];
  cheques: ChequeItem[];
  bankTxs: BankTransaction[];
  inventory: InventoryItem[];
  assets: FixedAsset[];
  parties?: PartyRecord[];
  accountMapping?: AutoAccountMapping;
  accounts?: AccountNode[];
  onNavigateTab: (tab: NavTab) => void;
  onSelectAccount: (code: string, title: string) => void;
  onOpenNewJournal: () => void;
  onOpenReconcile: () => void;
  onOpenQuickCashflow?: (kind?: SimpleCashflowKind) => void;
  onOpenQuickSearch?: () => void;
  onOpenFreshStoreWizard?: () => void;
  onActivateDemoMode?: () => void;
}

function useAnimatedNumber(target: number, durationMs = 380): number {
  const [display, setDisplay] = useState(target);
  const prevRef = useRef(target);

  useEffect(() => {
    const startVal = prevRef.current;
    prevRef.current = target;
    if (startVal === target) {
      setDisplay(target);
      return;
    }
    const reduced =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (reduced) {
      setDisplay(target);
      return;
    }
    let rafId = 0;
    const startTime = performance.now();
    const tick = (now: number) => {
      const elapsed = now - startTime;
      const t = Math.min(1, elapsed / durationMs);
      const eased = 1 - Math.pow(1 - t, 3);
      setDisplay(Math.round(startVal + (target - startVal) * eased));
      if (t < 1) {
        rafId = requestAnimationFrame(tick);
      }
    };
    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [target, durationMs]);

  return display;
}

export const OverviewWorkspace: React.FC<OverviewWorkspaceProps> = ({
  role,
  workspaceMode = 'demo',
  currencyUnit,
  journals,
  invoices,
  cheques,
  bankTxs,
  inventory,
  assets,
  parties = [],
  accountMapping,
  accounts,
  onNavigateTab,
  onSelectAccount,
  onOpenNewJournal,
  onOpenReconcile,
  onOpenQuickCashflow,
  onOpenQuickSearch,
  onOpenFreshStoreWizard,
  onActivateDemoMode,
}) => {
  const [showFreshStoreCard, setShowFreshStoreCard] = useState<boolean>(() =>
    shouldShowFreshStoreOpeningCard()
  );
  const [cashflowId, setCashflowId] = useState<'inflow' | 'outflow' | 'net'>('net');
  const [ledgerFilter, setLedgerFilter] = useState<'all' | 'active' | 'full'>('all');
  const [selectedDayIdx, setSelectedDayIdx] = useState(4);
  const [selectedTurnoverIdx, setSelectedTurnoverIdx] = useState<number | null>(null);
  const [expandedCard, setExpandedCard] = useState<'turnover' | 'calendar' | null>(null);
  const [editLayoutMode, setEditLayoutMode] = useState(false);
  const [draggingCard, setDraggingCard] = useState<OverviewCardKey | null>(null);
  const [dragOverCard, setDragOverCard] = useState<OverviewCardKey | null>(null);
  const [activeHotspotId, setActiveHotspotId] = useState<string | null>(null);
  const [heatmapYearMonth, setHeatmapYearMonth] = useState<string>(() =>
    findDefaultActiveShamsiMonth(cheques, invoices)
  );
  const [heatmapDirection, setHeatmapDirection] = useState<'all' | 'receivable' | 'payable'>('all');
  const [selectedHeatmapDay, setSelectedHeatmapDay] = useState<number | null>(null);
  const [layoutMenuOpen, setLayoutMenuOpen] = useState(false);
  const [showAllAlerts, setShowAllAlerts] = useState(false);
  const layoutMenuRef = useRef<HTMLDivElement>(null);
  const hotspotRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const [executiveMode, setExecutiveMode] = useState<boolean>(() =>
    loadStored<boolean>('bh_overview_exec_mode', false)
  );
  const toggleExecutiveMode = () => {
    setExecutiveMode((prev) => {
      const next = !prev;
      saveStored('bh_overview_exec_mode', next);
      return next;
    });
  };
  const DEFAULT_CARD_VISIBILITY = {
    riskAlerts: true,
    kpis: true,
    ledgers: true,
    hubMap: true,
    liquidity: true,
    calendar: true,
  };
  const [cardVisibility, setCardVisibility] = useState<typeof DEFAULT_CARD_VISIBILITY>(() => ({
    ...DEFAULT_CARD_VISIBILITY,
    ...loadStored<Partial<typeof DEFAULT_CARD_VISIBILITY>>('bh_overview_cards', {}),
  }));
  const toggleCard = (key: keyof typeof DEFAULT_CARD_VISIBILITY) => {
    setCardVisibility((prev) => {
      const next = { ...prev, [key]: !prev[key] };
      saveStored('bh_overview_cards', next);
      return next;
    });
  };

  const [uiLayoutPrefs, setUiLayoutPrefs] = useState(() => loadUiLayoutPrefs());
  const cardOrder = uiLayoutPrefs.overviewCardOrder;
  const leftColumnRef = useRef<HTMLElement>(null);
  const rightColumnRef = useRef<HTMLElement>(null);
  const flipSignature = `${cardOrder.join(',')}|${executiveMode}|${cardVisibility.riskAlerts}|${cardVisibility.kpis}|${cardVisibility.ledgers}|${cardVisibility.hubMap}|${cardVisibility.liquidity}|${cardVisibility.calendar}|${uiLayoutPrefs.overviewGridCols}`;
  useFlipListAnimation(leftColumnRef, flipSignature);
  useFlipListAnimation(rightColumnRef, flipSignature);
  const cardTiltProps = useCardGlassTilt(
    editLayoutMode || uiLayoutPrefs.interactiveTiltEnabled === false
  );
  const getCardOrder = (key: OverviewCardKey): number => {
    const idx = cardOrder.indexOf(key);
    return idx === -1 ? DEFAULT_OVERVIEW_CARD_ORDER.indexOf(key) : idx;
  };
  const swapCardOrder = (source: OverviewCardKey, target: OverviewCardKey) => {
    if (source === target) return;
    const prefs = loadUiLayoutPrefs();
    const list = [...prefs.overviewCardOrder];
    const fromIdx = list.indexOf(source);
    const toIdx = list.indexOf(target);
    if (fromIdx === -1 || toIdx === -1) return;
    const [moved] = list.splice(fromIdx, 1);
    list.splice(toIdx, 0, moved);
    const saved = saveUiLayoutPrefs({ ...prefs, overviewCardOrder: list });
    setUiLayoutPrefs(saved);
    triggerHaptic('success');
  };
  const getDragProps = (key: OverviewCardKey) =>
    editLayoutMode
      ? {
          draggable: true,
          onDragStart: () => setDraggingCard(key),
          onDragEnd: () => {
            setDraggingCard(null);
            setDragOverCard(null);
          },
          onDragOver: (e: React.DragEvent) => {
            e.preventDefault();
            if (draggingCard && draggingCard !== key && dragOverCard !== key) {
              setDragOverCard(key);
            }
          },
          onDragLeave: () => {
            if (dragOverCard === key) setDragOverCard(null);
          },
          onDrop: (e: React.DragEvent) => {
            e.preventDefault();
            if (draggingCard && draggingCard !== key) {
              swapCardOrder(draggingCard, key);
            }
            setDraggingCard(null);
            setDragOverCard(null);
          },
        }
      : {};
  const getDragClass = (key: OverviewCardKey) =>
    editLayoutMode
      ? `bh-drag-editable ${dragOverCard === key ? 'bh-drag-over' : ''} ${draggingCard === key ? 'opacity-70' : ''}`
      : '';

  useEffect(() => {
    const onOverviewPrefsChanged = () => {
      setExecutiveMode(loadStored<boolean>('bh_overview_exec_mode', false));
      setCardVisibility({
        ...DEFAULT_CARD_VISIBILITY,
        ...loadStored<Partial<typeof DEFAULT_CARD_VISIBILITY>>('bh_overview_cards', {}),
      });
      setUiLayoutPrefs(loadUiLayoutPrefs());
    };
    const onLayoutChanged = () => {
      setUiLayoutPrefs(loadUiLayoutPrefs());
    };
    const onRealStoreStateChanged = () => setShowFreshStoreCard(shouldShowFreshStoreOpeningCard());
    window.addEventListener('bh-overview-prefs-changed', onOverviewPrefsChanged);
    window.addEventListener(UI_LAYOUT_CHANGED_EVENT, onLayoutChanged);
    window.addEventListener('bh-real-store-started', onRealStoreStateChanged);
    return () => {
      window.removeEventListener('bh-overview-prefs-changed', onOverviewPrefsChanged);
      window.removeEventListener(UI_LAYOUT_CHANGED_EVENT, onLayoutChanged);
      window.removeEventListener('bh-real-store-started', onRealStoreStateChanged);
    };
  }, []);

  const metrics = useMemo(
    () =>
      computeOverviewMetrics({
        journals,
        invoices,
        cheques,
        bankTxs,
        inventory,
        assets,
        currencyUnit,
        targetHeatmapYearMonth: heatmapYearMonth,
        accountMapping,
        accounts,
      }),
    [journals, invoices, cheques, bankTxs, inventory, assets, currencyUnit, heatmapYearMonth, accountMapping, accounts]
  );

  const motionAllowed = useMotionAllowed();
  const animatedJournalsCount = useAnimatedNumber(metrics.totalJournalsCount);
  const animatedReconcilePct = useAnimatedNumber(metrics.bankReconcilePct);

  const kpiDeltas = useMemo(() => {
    // Active sales month-over-month delta
    const byMonth = new Map<string, number>();
    for (const inv of invoices) {
      if (inv.invoiceType !== 'sale' || inv.status === 'ابطال‌شده') continue;
      const ym = inv.date.slice(0, 7);
      if (ym.length === 7) byMonth.set(ym, (byMonth.get(ym) ?? 0) + inv.amount);
    }
    const months = Array.from(byMonth.keys()).sort();
    let salesDeltaPct: number | null = null;
    if (months.length >= 2) {
      const curr = byMonth.get(months[months.length - 1]) ?? 0;
      const prev = byMonth.get(months[months.length - 2]) ?? 0;
      if (prev > 0) salesDeltaPct = Math.round(((curr - prev) / prev) * 100);
    }
    const postedPct =
      metrics.totalJournalsCount > 0
        ? Math.round(
            ((metrics.totalJournalsCount - metrics.draftJournalsCount) /
              metrics.totalJournalsCount) *
              100
          )
        : 100;
    const unreconciledCount = bankTxs.filter((b) => !b.reconciled).length;
    return { salesDeltaPct, postedPct, unreconciledCount };
  }, [invoices, bankTxs, metrics.totalJournalsCount, metrics.draftJournalsCount]);

  const riskAlerts = useMemo(
    () =>
      computeSmartRiskAlerts({
        cheques,
        inventory,
        invoices,
        parties,
        bankTxs,
      }),
    [cheques, inventory, invoices, parties, bankTxs]
  );

  const baseRoleFocus = ROLE_OVERVIEW_FOCUS[role];
  const liveRoleMetricValue =
    role === 'cfo'
      ? formatCompactRial(metrics.openReceivablesIrr, currencyUnit)
      : role === 'warehouse'
      ? `${toPersianDigits(metrics.hotspots.fifoQty.toLocaleString('en-US'))} واحد`
      : role === 'auditor'
      ? metrics.isTrialBalanced
        ? 'متوازن (۰ مغایرت)'
        : 'نیازمند بررسی'
      : `${toPersianDigits(metrics.draftJournalsCount)} سند پیش‌نویس`;

  const activeCashflow =
    metrics.cashflowModes.find((c) => c.id === cashflowId) ?? metrics.cashflowModes[2];
  const filteredLedgers = metrics.ledgerCards.filter(
    (card) => ledgerFilter === 'all' || card.status === ledgerFilter
  );
  const activeLiquidityDay = metrics.liquidity7Days[selectedDayIdx] ?? metrics.liquidity7Days[0];
  const maxTurnoverM = Math.max(
    1,
    ...metrics.sixMonthTurnover.flatMap((pt) => [pt.debitM, pt.creditM])
  );

  const hotspots: {
    id: string;
    label: string;
    badge: string;
    detail: string;
    positionClass: string;
    targetTab: NavTab;
    icon: string;
  }[] = [
    {
      id: 'fifo',
      label: 'انبار مرکزی FIFO',
      badge:
        metrics.hotspots.lowStockCount > 0
          ? `${toPersianDigits(metrics.hotspots.lowStockCount)} قلم کمبود`
          : `${toPersianDigits(metrics.hotspots.fifoQty.toLocaleString('en-US'))} واحد`,
      detail: `ارزش موجودی لایه‌ای FIFO: ${formatMoney(metrics.hotspots.fifoValueIrr, currencyUnit)} · ${toPersianDigits(inventory.length)} قلم کالا`,
      positionClass: 'top-[14%] start-[6%]',
      targetTab: 'inventory',
      icon: 'inventory_2',
    },
    {
      id: 'customs',
      label: 'ارزی و ترخیص گمرک',
      badge: `${toPersianDigits(metrics.hotspots.fxCustomsCount)} پرونده فعال`,
      detail: `${toPersianDigits(metrics.hotspots.customsQty.toLocaleString('en-US'))} واحد موجودی در انبار گمرکی و اسناد ارزی آماده تسعیر`,
      positionClass: 'top-[22%] lg:top-[32%] end-[3%]',
      targetTab: 'invoices',
      icon: 'directions_boat',
    },
    {
      id: 'fleet',
      label: 'خزانه، چک و دارایی ثابت',
      badge: `${toPersianDigits(metrics.hotspots.nearDueChequesCount)} چک سررسید`,
      detail: `${toPersianDigits(metrics.hotspots.activeAssetsCount)} دارایی ثابت فعال آماده استهلاک و ${toPersianDigits(cheques.length)} فقره چک ثبت‌شده`,
      positionClass: 'bottom-[14%] end-[22%]',
      targetTab: 'assets',
      icon: 'local_shipping',
    },
  ];

  const defaultSelectedDayObj =
    metrics.dueDateHeatmap.days.find((d) => d.day === selectedHeatmapDay) ??
    metrics.dueDateHeatmap.days.find((d) => d.items.length > 0) ??
    null;

  return (
    <div className="flex flex-col gap-3">
      {uiLayoutPrefs.showQuickActionsBar !== false && (
        <DailyQuickActionsBar
          onNavigateTab={onNavigateTab}
          onOpenNewJournal={onOpenNewJournal}
          onOpenReconcile={onOpenReconcile}
          onOpenQuickCashflow={onOpenQuickCashflow}
          onOpenQuickSearch={onOpenQuickSearch}
        />
      )}
      {workspaceMode === 'uninitialized' && onOpenFreshStoreWizard && (
        <motion.div
          initial={motionAllowed ? { opacity: 0, y: -8 } : false}
          animate={{ opacity: 1, y: 0 }}
          transition={BH_SPRING}
          className="rounded-2xl p-3 sm:px-4 bg-amber-500/12 border border-amber-500/45 flex flex-wrap items-center justify-between gap-2.5 glass-bento"
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="w-9 h-9 rounded-xl bg-amber-500/20 text-amber-800 dark:text-amber-300 flex items-center justify-center shrink-0">
              <Icon name="lock_clock" className="w-[20px] h-[20px]" aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <div className="text-[12.5px] font-bold text-light-on-surface dark:text-dark-on-surface">
                دفتر حسابداری هنوز انتخاب نشده است (ثبت سند تا انتخاب حالت مسدود است)
              </div>
              <div className="text-[11px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
                برای شروع کار، حالت «دفتر واقعی تمیز» را راه‌اندازی کنید یا وارد «حالت آزمایشی» با داده‌های نمونه شوید.
              </div>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0 flex-wrap">
            {onActivateDemoMode && (
              <motion.button
                type="button"
                whileHover={motionAllowed ? { scale: 1.02 } : undefined}
                whileTap={motionAllowed ? { scale: 0.96 } : undefined}
                transition={BH_TRANSITION_FAST}
                onClick={onActivateDemoMode}
                className="min-h-[38px] md:min-h-[34px] px-3 rounded-xl border border-amber-500/40 bg-white/80 dark:bg-dark-surface-container text-[11.5px] font-bold cursor-pointer whitespace-nowrap"
              >
                ورود به حالت آزمایشی (نمونه)
              </motion.button>
            )}
            <motion.button
              type="button"
              whileHover={motionAllowed ? { scale: 1.02 } : undefined}
              whileTap={motionAllowed ? { scale: 0.96 } : undefined}
              transition={BH_TRANSITION_FAST}
              onClick={onOpenFreshStoreWizard}
              className="min-h-[38px] md:min-h-[34px] px-3.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-[11.5px] font-bold cursor-pointer whitespace-nowrap shadow-sm"
            >
              راه‌اندازی دفتر واقعی (تمیز)
            </motion.button>
          </div>
        </motion.div>
      )}

      <AnimatePresence>
      {workspaceMode === 'demo' && showFreshStoreCard && onOpenFreshStoreWizard && (
        <motion.div
          initial={motionAllowed ? { opacity: 0, y: -8 } : false}
          animate={{ opacity: 1, y: 0 }}
          exit={motionAllowed ? { opacity: 0, y: -6, scale: 0.98 } : undefined}
          transition={BH_SPRING}
          className="rounded-2xl p-3 sm:px-4 bg-light-surface-container-lowest/42 dark:bg-dark-surface-container-lowest/42 border border-emerald-500/35 flex flex-wrap items-center justify-between gap-2.5 glass-bento"
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="w-9 h-9 rounded-xl bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 flex items-center justify-center shrink-0">
              <Icon name="storefront" className="w-[20px] h-[20px]" aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <div className="text-[12.5px] font-bold text-light-on-surface dark:text-dark-on-surface">
                حالت آزمایشی فعال است — آماده شروع حسابداری واقعی هستید؟
              </div>
              <div className="text-[11px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
                اسناد و فاکتورهای نمونه را پاک کنید، کدینگ حساب‌ها را نگه دارید و موجودی اول دوره صندوق و بانک را ثبت نمایید.
              </div>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0 flex-wrap">
            {onOpenQuickCashflow && (
              <motion.button
                type="button"
                whileHover={motionAllowed ? { scale: 1.02 } : undefined}
                whileTap={motionAllowed ? { scale: 0.96 } : undefined}
                transition={BH_TRANSITION_FAST}
                onClick={() => onOpenQuickCashflow('receipt_from_party')}
                className="min-h-[38px] md:min-h-[34px] px-3 rounded-xl border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low dark:bg-dark-surface-container text-[11.5px] font-bold cursor-pointer whitespace-nowrap"
              >
                + دریافت / پرداخت و هزینه
              </motion.button>
            )}
            <motion.button
              type="button"
              whileHover={motionAllowed ? { scale: 1.02 } : undefined}
              whileTap={motionAllowed ? { scale: 0.96 } : undefined}
              transition={BH_TRANSITION_FAST}
              onClick={onOpenFreshStoreWizard}
              className="min-h-[38px] md:min-h-[34px] px-3.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-[11.5px] font-bold cursor-pointer whitespace-nowrap shadow-sm"
            >
              شروع تمیز دفتر واقعی
            </motion.button>
            <motion.button
              type="button"
              whileHover={motionAllowed ? { scale: 1.05 } : undefined}
              whileTap={motionAllowed ? { scale: 0.93 } : undefined}
              transition={BH_TRANSITION_FAST}
              onClick={() => {
                dismissFreshStoreOpeningCard();
                setShowFreshStoreCard(false);
              }}
              aria-label="بستن پیشنهاد افتتاح حساب"
              title="بستن (در تنظیمات سیستم همیشه در دسترس است)"
              className="min-h-[38px] min-w-[38px] md:min-h-[34px] md:min-w-[34px] rounded-xl border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low dark:bg-dark-surface-container text-light-on-surface-variant hover:text-light-on-surface flex items-center justify-center cursor-pointer"
            >
              <Icon name="close" className="w-[16px] h-[16px]" aria-hidden="true" />
            </motion.button>
          </div>
        </motion.div>
      )}
      </AnimatePresence>

      <div
        style={{ gap: 'var(--bh-section-gap, 14px)' }}
        className="grid grid-cols-1 lg:grid-cols-12 items-stretch"
      >
        {/* RIGHT COLUMN: Priority Focus + KPIs + Ledgers */}
        <section
          ref={leftColumnRef}
          style={{ gap: 'var(--bh-section-gap, 14px)' }}
          className={`${
            executiveMode
              ? 'lg:col-span-5'
              : uiLayoutPrefs.overviewGridCols === '2col'
              ? 'lg:col-span-6'
              : uiLayoutPrefs.overviewGridCols === '3col'
              ? 'lg:col-span-3'
              : 'lg:col-span-4'
          } min-w-0 order-2 lg:order-1 flex flex-col`}
        >
        {/* Role-Adaptive Priority Focus Card */}
        <article
          data-flip-id="priorityFocus"
          {...cardTiltProps}
          style={{ order: -1 }}
          className="bh-tilt-card relative bg-light-surface-container-lowest/35 dark:bg-dark-surface-container-lowest/35 border border-light-outline-variant dark:border-dark-outline-variant rounded-2xl p-4 glass-bento flex flex-col gap-2.5"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-[11px] font-bold text-light-primary dark:text-dark-primary">
              {baseRoleFocus.badge}
              <span className="mx-1.5 text-light-outline dark:text-dark-outline">·</span>
              <span className="text-on-success-container dark:text-emerald-300 tabular-nums sensitive-money">
                {baseRoleFocus.metricLabel}: {liveRoleMetricValue}
              </span>
            </span>

            {/* Integrated Compact View Mode & Layout Customizer */}
            <div ref={layoutMenuRef} className="flex items-center gap-1 relative shrink-0">
              <motion.button
                type="button"
                whileHover={motionAllowed ? { scale: 1.03 } : undefined}
                whileTap={motionAllowed ? { scale: 0.96 } : undefined}
                transition={BH_TRANSITION_FAST}
                onClick={toggleExecutiveMode}
                title={executiveMode ? 'بازگشت به نمای کامل داشبورد' : 'نمایش خلاصه مدیریتی (بدون شلوغی)'}
                className={`inline-flex items-center gap-1 px-2.5 min-h-[36px] md:min-h-[32px] rounded-xl text-[11px] font-semibold cursor-pointer border transition-colors whitespace-nowrap ${
                  executiveMode
                    ? 'bh-btn-primary'
                    : 'bh-btn-secondary'
                }`}
              >
                <Icon name={executiveMode ? 'visibility' : 'filter_center_focus'} className="w-[14px] h-[14px] md:w-[13px] md:h-[13px]" aria-hidden="true" />
                <span>{executiveMode ? 'نمای خلاصه' : 'خلاصه'}</span>
              </motion.button>
              <motion.button
                type="button"
                whileHover={motionAllowed ? { scale: 1.03 } : undefined}
                whileTap={motionAllowed ? { scale: 0.96 } : undefined}
                transition={BH_TRANSITION_FAST}
                onClick={() => {
                  setEditLayoutMode((v) => !v);
                  triggerHaptic('light');
                }}
                aria-pressed={editLayoutMode}
                title={editLayoutMode ? 'پایان جابه‌جایی کارت‌ها' : 'جابه‌جایی مستقیم کارت‌ها با کشیدن و رها کردن'}
                className={`inline-flex items-center gap-1 px-2.5 min-h-[36px] md:min-h-[32px] rounded-xl text-[11px] font-semibold cursor-pointer border transition-colors whitespace-nowrap ${
                  editLayoutMode
                    ? 'bg-emerald-600 border-emerald-600 text-white shadow-sm'
                    : 'bh-btn-secondary'
                }`}
              >
                <Icon name={editLayoutMode ? 'check' : 'swap_vert'} className="w-[14px] h-[14px] md:w-[13px] md:h-[13px]" aria-hidden="true" />
                <span>{editLayoutMode ? 'ذخیره چیدمان' : 'جابه‌جایی'}</span>
              </motion.button>
              <motion.button
                type="button"
                whileHover={motionAllowed ? { scale: 1.05 } : undefined}
                whileTap={motionAllowed ? { scale: 0.94 } : undefined}
                transition={BH_TRANSITION_FAST}
                onClick={() => setLayoutMenuOpen((v) => !v)}
                aria-expanded={layoutMenuOpen}
                aria-label="تنظیم چیدمان داشبورد"
                title="نمایش یا پنهان‌کردن کارت‌های داشبورد"
                className="bh-btn-secondary inline-flex items-center justify-center w-9 h-9 md:w-8 md:h-8 rounded-xl cursor-pointer"
              >
                <Icon name="dashboard_customize" className="w-[16px] h-[16px] md:w-[15px] md:h-[15px]" aria-hidden="true" />
              </motion.button>
              {layoutMenuOpen && (
                <ViewportPopover
                  preferredAlign="end"
                  closeOutsideRef={layoutMenuRef}
                  onClose={() => setLayoutMenuOpen(false)}
                  ariaLabel="تنظیم نمایش کارت‌های نمای کلی"
                  className="w-60 max-w-[calc(100vw-1rem)] rounded-2xl bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant shadow-2xl p-3 z-50 space-y-1.5 text-[11.5px]"
                >
                  <div className="font-bold pb-1.5 border-b border-light-outline-variant dark:border-dark-outline-variant flex items-center justify-between">
                    <span>نمایش کارت‌های نمای کلی</span>
                    <button
                      type="button"
                      onClick={() => setLayoutMenuOpen(false)}
                      className="text-light-on-surface-variant hover:text-light-primary cursor-pointer"
                      aria-label="بستن"
                    >
                      <Icon name="close" className="w-[15px] h-[15px]" />
                    </button>
                  </div>
                  {(
                    [
                      ['riskAlerts', 'هشدارهای هوشمند ریسک'],
                      ['kpis', 'شاخص‌های کلیدی حسابداری'],
                      ['ledgers', 'گزارش دفاتر کل و معین'],
                      ['hubMap', 'نمای سه‌بعدی عملیات'],
                      ['liquidity', 'نمای کلی مالی، ماتریس و گردش'],
                      ['calendar', 'تقویم گرمایی سررسیدها'],
                    ] as const
                  ).map(([k, label]) => (
                    <label key={k} className="flex items-center gap-2 py-1 px-1.5 rounded-lg hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container cursor-pointer">
                      <input
                        type="checkbox"
                        checked={cardVisibility[k]}
                        onChange={() => toggleCard(k)}
                        className="w-3.5 h-3.5 rounded"
                      />
                      <span>{label}</span>
                    </label>
                  ))}
                </ViewportPopover>
              )}
            </div>
          </div>
          <h2 className="font-title text-[15px] font-bold text-light-on-surface dark:text-dark-on-surface leading-snug">
            {baseRoleFocus.title}
          </h2>
          <p className="text-[12px] text-light-on-surface-variant dark:text-dark-on-surface-variant leading-relaxed">
            {baseRoleFocus.summary}
          </p>
          <div className="flex flex-wrap items-center gap-2 pt-0.5">
            <motion.button
              type="button"
              whileHover={motionAllowed ? { y: -1, scale: 1.02 } : undefined}
              whileTap={motionAllowed ? { scale: 0.97 } : undefined}
              transition={BH_TRANSITION_FAST}
              onClick={() => onNavigateTab(baseRoleFocus.targetTab)}
              className="bh-btn-primary min-h-[38px] md:min-h-[34px] px-4 rounded-xl text-[12px] font-bold cursor-pointer whitespace-nowrap"
            >
              {baseRoleFocus.ctaLabel}
            </motion.button>
            {onOpenQuickCashflow && (
              <motion.button
                type="button"
                whileHover={motionAllowed ? { y: -1, scale: 1.02 } : undefined}
                whileTap={motionAllowed ? { scale: 0.97 } : undefined}
                transition={BH_TRANSITION_FAST}
                onClick={() => onOpenQuickCashflow('receipt_from_party')}
                className="bh-btn-secondary min-h-[38px] md:min-h-[34px] px-3.5 rounded-xl text-[12px] font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
              >
                <Icon name="payments" className="w-[15px] h-[15px] text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
                <span>دریافت / هزینه ساده</span>
              </motion.button>
            )}
            <motion.button
              type="button"
              whileHover={motionAllowed ? { y: -1, scale: 1.02 } : undefined}
              whileTap={motionAllowed ? { scale: 0.97 } : undefined}
              transition={BH_TRANSITION_FAST}
              onClick={onOpenNewJournal}
              className="bh-btn-secondary min-h-[38px] md:min-h-[34px] px-3.5 rounded-xl text-[12px] font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <Icon name="add" className="w-[15px] h-[15px]" aria-hidden="true" />
              <span>سند دستی</span>
            </motion.button>
          </div>
        </article>

        {/* Smart Risk & Alert Center */}
        {cardVisibility.riskAlerts && riskAlerts.length > 0 && (
          <article
            data-flip-id="riskAlerts"
            {...cardTiltProps}
            {...getDragProps('riskAlerts')}
            style={{ order: getCardOrder('riskAlerts') }}
            className={`bh-tilt-card bg-light-surface-container-lowest/34 dark:bg-dark-surface-container-lowest/34 border border-light-outline-variant dark:border-dark-outline-variant rounded-2xl p-3 glass-bento flex flex-col gap-2 ${getDragClass('riskAlerts')}`}
          >
            <div className="flex items-center justify-between">
              <span className="font-title text-[12.5px] font-bold flex items-center gap-1.5">
                <Icon name="notifications_active" className="w-[16px] h-[16px] text-amber-600 dark:text-amber-400" />
                هشدارهای هوشمند ریسک مالی
              </span>
              <button
                type="button"
                onClick={() => onNavigateTab('audit')}
                className="text-[10.5px] font-semibold text-light-primary dark:text-dark-primary hover:underline cursor-pointer"
              >
                مرکز کنترل داخلی
              </button>
            </div>
            <div className="flex flex-col gap-1.5">
              <AnimatePresence initial={false}>
              {(showAllAlerts ? riskAlerts.slice(0, 6) : riskAlerts.slice(0, 2)).map((al) => (
                <motion.button
                  key={al.id}
                  type="button"
                  initial={motionAllowed ? { opacity: 0, y: 6 } : false}
                  animate={{ opacity: 1, y: 0 }}
                  exit={motionAllowed ? { opacity: 0, height: 0, marginBottom: 0 } : undefined}
                  whileHover={motionAllowed ? { x: -2 } : undefined}
                  whileTap={motionAllowed ? { scale: 0.99 } : undefined}
                  transition={BH_TRANSITION_FAST}
                  onClick={() => onNavigateTab(al.targetTab)}
                  className={`w-full text-right px-2.5 py-2 rounded-xl border flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                    al.tone === 'danger'
                      ? 'bg-rose-500/10 border-rose-500/25 hover:bg-rose-500/15'
                      : al.tone === 'warning'
                      ? 'bg-amber-500/10 border-amber-500/25 hover:bg-amber-500/15'
                      : 'bg-sky-500/10 border-sky-500/25 hover:bg-sky-500/15'
                  }`}
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <Icon name={al.icon} className={`w-[16px] h-[16px] shrink-0 ${ al.tone === 'danger' ? 'text-rose-600 dark:text-rose-300' : al.tone === 'warning' ? 'text-amber-700 dark:text-amber-300' : 'text-sky-700 dark:text-sky-300' }`} />
                    <div className="min-w-0">
                      <div className="text-[11.5px] font-bold truncate">{al.title}</div>
                      <div className="text-[10.5px] text-light-on-surface-variant truncate">{al.detail}</div>
                    </div>
                  </div>
                  <Icon name="chevron_left" className="w-[15px] h-[15px] text-light-on-surface-variant shrink-0" />
                </motion.button>
              ))}
              </AnimatePresence>
              {riskAlerts.length > 2 && (
                <button
                  type="button"
                  onClick={() => setShowAllAlerts((v) => !v)}
                  className="self-start text-[11px] font-semibold text-light-on-surface-variant hover:text-light-primary px-1 py-0.5 cursor-pointer"
                >
                  {showAllAlerts
                    ? 'نمایش کمتر'
                    : `مشاهده ${toPersianDigits(Math.min(riskAlerts.length, 6) - 2)} هشدار دیگر`}
                </button>
              )}
            </div>
          </article>
        )}

        {/* Card 1: Core Accounting & Journal Entries KPIs */}
        {cardVisibility.kpis && (
        <article
          data-flip-id="kpis"
          {...cardTiltProps}
          {...getDragProps('kpis')}
          style={{ order: getCardOrder('kpis') }}
          className={`bh-tilt-card bh-stagger-1 bg-light-surface-container-lowest/38 dark:bg-dark-surface-container-lowest/42 border border-light-outline-variant dark:border-dark-outline-variant rounded-2xl p-3.5 glass-bento flex flex-col gap-2.5 ${executiveMode ? 'flex-1 justify-between' : ''} ${getDragClass('kpis')}`}
        >
          <header className="flex items-center justify-between gap-2">
            <h2 className="font-title text-[14px] font-bold text-light-on-surface dark:text-dark-on-surface">
              شاخص‌های حسابداری و اسناد روزنامه
            </h2>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => onNavigateTab('ledger')}
                aria-label="فیلتر اسناد"
                className="w-9 h-9 md:w-7 md:h-7 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container text-light-on-surface-variant dark:text-dark-on-surface-variant flex items-center justify-center hover:text-light-primary cursor-pointer"
              >
                <Icon name="tune" className="w-[17px] h-[17px] md:w-[15px] md:h-[15px]" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={() => onNavigateTab('reports')}
                aria-label="بازه تقویم شمسی"
                className="w-9 h-9 md:w-7 md:h-7 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container text-light-on-surface-variant dark:text-dark-on-surface-variant flex items-center justify-center hover:text-light-primary cursor-pointer"
              >
                <Icon name="calendar_today" className="w-[17px] h-[17px] md:w-[15px] md:h-[15px]" aria-hidden="true" />
              </button>
            </div>
          </header>

          <div className="grid grid-cols-2 gap-3 items-end">
            <div className="flex flex-col gap-0.5">
              <span className="text-[11px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
                اسناد روزنامه ثبت‌شده
              </span>
              <div className="flex items-baseline flex-wrap gap-1.5">
                <span className="font-headline text-[24px] font-bold text-light-primary dark:text-dark-primary tabular-nums">
                  {toPersianDigits(animatedJournalsCount)}
                </span>
                <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full text-[11px] font-bold bg-emerald-500/12 text-emerald-700 dark:text-emerald-300 tabular-nums">
                  {toPersianDigits(kpiDeltas.postedPct)}٪ قطعی
                </span>
                <span className="text-[11px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  ({toPersianDigits(metrics.draftJournalsCount)} پیش‌نویس)
                </span>
              </div>
            </div>

            <div className="flex flex-col gap-0.5">
              <span className="text-[11px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
                نرخ تطبیق بانکی
              </span>
              <div className="flex items-baseline flex-wrap gap-1.5">
                <span className="font-headline text-[24px] font-bold text-on-success-container dark:text-emerald-300 tabular-nums">
                  {toPersianDigits(animatedReconcilePct)}٪
                </span>
                {kpiDeltas.unreconciledCount > 0 ? (
                  <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full text-[11px] font-bold bg-amber-500/15 text-amber-800 dark:text-amber-300 tabular-nums">
                    {toPersianDigits(kpiDeltas.unreconciledCount)} باز
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full text-[11px] font-bold bg-emerald-500/12 text-emerald-700 dark:text-emerald-300">
                    کامل
                  </span>
                )}
                {kpiDeltas.salesDeltaPct !== null && (
                  <span
                    className={`inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full text-[11px] font-bold tabular-nums ${
                      kpiDeltas.salesDeltaPct >= 0
                        ? 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300'
                        : 'bg-rose-500/12 text-rose-700 dark:text-rose-300'
                    }`}
                    title="تغییر فروش نسبت به ماه فعال قبلی"
                  >
                    {kpiDeltas.salesDeltaPct >= 0 ? '↑' : '↓'}
                    {toPersianDigits(Math.abs(kpiDeltas.salesDeltaPct))}٪ فروش
                  </span>
                )}
                <button
                  type="button"
                  onClick={onOpenReconcile}
                  className="text-[11px] text-light-tertiary dark:text-dark-tertiary hover:underline cursor-pointer"
                >
                  تطبیق فوری
                </button>
              </div>
            </div>
          </div>

          {/* 3 Interactive Cashflow Mini-Sparklines */}
          <div className="flex overflow-x-auto snap-x snap-mandatory gap-2 sm:grid sm:grid-cols-3 pt-2 border-t border-light-outline-variant dark:border-dark-outline-variant no-scrollbar">
            {metrics.cashflowModes.map((mode) => {
              const selected = cashflowId === mode.id;
              return (
                <motion.button
                  key={mode.id}
                  type="button"
                  aria-pressed={selected}
                  whileHover={motionAllowed ? { y: -1 } : undefined}
                  whileTap={motionAllowed ? { scale: 0.97 } : undefined}
                  transition={BH_TRANSITION_FAST}
                  onClick={() => setCashflowId(mode.id)}
                  onMouseEnter={() => setCashflowId(mode.id)}
                      className={`min-w-[68%] sm:min-w-0 snap-start bh-card-interactive text-right rounded-xl p-2 transition-colors cursor-pointer flex flex-col gap-1 border ${
                        selected
                          ? 'bg-light-surface-container-lowest/60 dark:bg-dark-surface-container/60 border-light-outline-variant dark:border-dark-outline-variant shadow-sm'
                          : 'bg-light-surface-container-low/26 dark:bg-dark-surface-container-low/28 border-transparent hover:bg-light-surface-container-lowest/42'
                      }`}
                    >
                      <span className="text-[11px] font-medium text-light-on-surface dark:text-dark-on-surface">
                        {mode.label}
                      </span>
                      <div className="flex items-center justify-between gap-1 w-full">
                        <AnimatedMoney
                          value={mode.valueIrr}
                          formatter={(val) => formatCompactRial(val, currencyUnit)}
                          className={`text-[11.5px] font-bold tabular-nums sensitive-money ${mode.tone}`}
                        />
                        <svg className={`w-10 h-5 shrink-0 ${mode.tone}`} viewBox="0 0 44 24" fill="none" aria-hidden="true">
                          <path d={mode.area} fill="currentColor" fillOpacity="0.16" />
                          <path d={mode.path} stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
                          <circle cx={mode.cx} cy={mode.cy} r="2.2" fill="currentColor" />
                        </svg>
                      </div>
                    </motion.button>
                  );
                })}
              </div>

              <AnimatePresence mode="wait" initial={false}>
              <motion.div
                key={cashflowId}
                initial={motionAllowed ? { opacity: 0, y: 4 } : false}
                animate={{ opacity: 1, y: 0 }}
                exit={motionAllowed ? { opacity: 0, y: -4 } : undefined}
                transition={BH_TRANSITION_FAST}
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-light-surface-container-low/32 dark:bg-dark-surface-container-low/35 border border-light-outline-variant dark:border-dark-outline-variant px-2.5 py-1.5"
              >
                <span className="inline-flex items-center gap-1.5 text-[11px] text-light-on-surface dark:text-dark-on-surface font-medium">
                  <span className="w-2 h-2 rounded-full bg-success live-dot-success" aria-hidden="true" />
                  <span className="sensitive-money inline-flex items-center gap-1">
                    <span>{activeCashflow.label}:</span>
                    <AnimatedMoney
                      value={activeCashflow.valueIrr}
                      formatter={(val) => formatCompactRial(val, currencyUnit)}
                      className="font-bold tabular-nums"
                    />
                  </span>
                </span>
                <div className="flex items-center gap-2">
                  <svg className={`w-12 h-4 shrink-0 ${activeCashflow.tone}`} viewBox="0 0 44 24" fill="none" aria-hidden="true">
                    <path
                      d={activeCashflow.area}
                      fill="currentColor"
                      fillOpacity="0.18"
                      style={{ transition: 'd 320ms cubic-bezier(0.22, 1, 0.36, 1)' }}
                    />
                    <path
                      d={activeCashflow.path}
                      stroke="currentColor"
                      strokeWidth="1.9"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      style={{ transition: 'd 320ms cubic-bezier(0.22, 1, 0.36, 1)' }}
                    />
                    <circle
                      cx={activeCashflow.cx}
                      cy={activeCashflow.cy}
                      r="2.3"
                      fill="currentColor"
                      style={{ transition: 'cx 280ms ease, cy 280ms ease' }}
                    />
                  </svg>
                  <span className="text-[11px] font-medium text-on-success-container dark:text-emerald-300">
                    {activeCashflow.delta}
                  </span>
                </div>
              </motion.div>
              </AnimatePresence>
            </article>
            )}

            {/* Card 2: Ledgers & General Accounts Status */}
            {!executiveMode && cardVisibility.ledgers && (
            <article
              data-flip-id="ledgers"
              {...cardTiltProps}
              {...getDragProps('ledgers')}
              style={{ order: getCardOrder('ledgers') }}
              className={`bh-tilt-card bh-stagger-2 flex-1 bg-light-surface-container-lowest/38 dark:bg-dark-surface-container-lowest/42 border border-light-outline-variant dark:border-dark-outline-variant rounded-2xl p-3.5 glass-bento flex flex-col gap-2.5 ${getDragClass('ledgers')}`}
            >
          <header className="flex items-center justify-between gap-2">
            <h2 className="font-title text-[14px] font-bold text-light-on-surface dark:text-dark-on-surface">
              گزارش دفاتر کل و معین
            </h2>
            <button
              type="button"
              onClick={() => onNavigateTab('ledger')}
              className="text-[11px] font-semibold text-light-primary dark:text-dark-primary hover:underline cursor-pointer"
            >
              مشاهده همه دفاتر
            </button>
          </header>

          {/* Filter Pills */}
          <div role="tablist" aria-label="فیلتر وضعیت دفاتر" className="flex items-center gap-1.5">
            {([
              { id: 'all' as const, label: 'همه', dotClass: '' },
              { id: 'active' as const, label: 'متوازن', dotClass: 'bg-success' },
              { id: 'full' as const, label: 'نیازمند بررسی', dotClass: 'bg-light-primary' },
            ]).map((pill) => {
              const active = ledgerFilter === pill.id;
              return (
                <motion.button
                  key={pill.id}
                  role="tab"
                  type="button"
                  aria-selected={active}
                  whileTap={motionAllowed ? { scale: 0.95 } : undefined}
                  onClick={() => setLedgerFilter(pill.id)}
                  className={`relative inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-semibold cursor-pointer ${
                    active
                      ? 'text-light-on-surface dark:text-dark-on-surface'
                      : 'bg-light-surface-container-low/70 dark:bg-dark-surface-container-low text-light-on-surface-variant dark:text-dark-on-surface-variant'
                  }`}
                >
                  {active && (
                    <motion.span
                      layoutId="overview-ledger-filter-pill"
                      transition={BH_SPRING}
                      className="absolute inset-0 rounded-full bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant shadow-sm"
                    />
                  )}
                  <span className="relative z-10 inline-flex items-center gap-1.5">
                    {pill.dotClass && (
                      <span className={`w-1.5 h-1.5 rounded-full ${pill.dotClass}`} aria-hidden="true" />
                    )}
                    {pill.label}
                  </span>
                </motion.button>
              );
            })}
          </div>

          <div className="flex flex-col gap-2">
            <AnimatePresence initial={false}>
            {filteredLedgers.map((item) => (
              <motion.div
                key={item.id}
                initial={motionAllowed ? { opacity: 0, y: 6 } : false}
                animate={{ opacity: 1, y: 0 }}
                exit={motionAllowed ? { opacity: 0, scale: 0.97 } : undefined}
                transition={BH_TRANSITION_FAST}
                className="bg-light-surface-container-low/28 dark:bg-dark-surface-container-low/32 border border-light-outline-variant dark:border-dark-outline-variant rounded-xl p-2.5 glass-bento-inner flex flex-col gap-2"
              >
                <div className="flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => onSelectAccount(item.codeRange, item.title)}
                    className="flex items-center gap-2 text-right cursor-pointer group"
                  >
                    <span className="w-8 h-8 rounded-lg bg-light-surface-container-lowest/45 dark:bg-dark-surface-container/45 border border-light-outline-variant dark:border-dark-outline-variant flex items-center justify-center text-light-on-surface-variant dark:text-dark-on-surface-variant group-hover:text-light-primary">
                      <Icon name={item.icon} className="w-[17px] h-[17px]" aria-hidden="true" />
                    </span>
                    <div className="flex flex-col">
                      <span className="text-[12px] font-bold text-light-on-surface dark:text-dark-on-surface group-hover:text-light-primary">
                        {item.title}
                      </span>
                      <span className="font-mono text-[11px] text-light-on-surface-variant dark:text-dark-on-surface-variant" dir="ltr">
                        {item.codeRange}
                      </span>
                    </div>
                  </button>
                  <span className="text-[11px] font-bold text-light-on-surface dark:text-dark-on-surface tabular-nums">
                    {toPersianDigits(item.percent)}٪
                  </span>
                </div>
                <div className="w-full h-1.5 rounded-full bg-light-surface-container/50 dark:bg-dark-surface-container/50 overflow-hidden">
                  <div
                    className="h-full rounded-full bg-light-primary/85 dark:bg-dark-primary-container transition-all duration-300"
                    style={{ width: `${item.percent}%` }}
                  />
                </div>
                {item.subRows && (
                  <div className="bg-light-surface-container-lowest/42 dark:bg-dark-surface-container/42 rounded-lg border border-light-outline-variant dark:border-dark-outline-variant overflow-x-auto">
                    <table className="w-full text-right text-[11px]">
                      <tbody>
                        {item.subRows.map((sub) => (
                          <tr
                            key={sub.code}
                            className="border-b last:border-b-0 border-light-outline-variant dark:border-dark-outline-variant"
                          >
                            <td className="px-2 py-1 font-medium text-light-on-surface dark:text-dark-on-surface">
                              <button
                                type="button"
                                onClick={() => onSelectAccount(sub.code, sub.title)}
                                className="hover:text-light-primary cursor-pointer"
                              >
                                {sub.title}
                              </button>
                            </td>
                            <td className="px-2 py-1">
                              <TactileCopyButton
                                value={sub.code}
                                displayText={sub.code}
                                label="کپی کد سرفصل"
                                compact
                              />
                            </td>
                            <td className="px-2 py-1 bh-money text-end sensitive-money" dir="ltr">
                              {sub.balance}
                            </td>
                            <td className="px-2 py-1 text-end">
                              <span
                                className={`inline-flex px-1.5 py-0.5 rounded text-[11px] font-semibold ${
                                  sub.statusTone === 'success'
                                    ? 'bg-success-container text-on-success-container'
                                    : 'bg-light-error-container text-light-on-error-container'
                                }`}
                              >
                                {sub.status}
                              </span>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </motion.div>
            ))}
            </AnimatePresence>
          </div>
        </article>
        )}
      </section>

      {/* CENTER & LEFT AREA: Spatial 3D Isometric Stage + Bottom 3-Card Row + Jalali Due-Date Heatmap */}
      <section
        ref={rightColumnRef}
        style={{ gap: 'var(--bh-section-gap, 14px)' }}
        className={`${
          executiveMode
            ? 'lg:col-span-7'
            : uiLayoutPrefs.overviewGridCols === '2col'
            ? 'lg:col-span-6'
            : uiLayoutPrefs.overviewGridCols === '3col'
            ? 'lg:col-span-9'
            : 'lg:col-span-8'
        } min-w-0 order-1 lg:order-2 flex flex-col justify-between`}
      >
        {/* Open Isometric Stage: own card Day/Night background on mobile/tablet, transparent open stage over app BackgroundScene on desktop */}
        {!executiveMode && cardVisibility.hubMap && (
        <div
          data-flip-id="hubMap"
          {...getDragProps('hubMap')}
          style={{ order: getCardOrder('hubMap') }}
          className={`bh-open-stage flex-1 min-h-[240px] sm:min-h-[300px] lg:min-h-[280px] relative flex items-center justify-center p-3 rounded-2xl border border-light-outline-variant dark:border-dark-outline-variant glass-bento lg:border-0 lg:outline-none lg:shadow-none lg:bg-transparent lg:dark:bg-transparent lg:backdrop-blur-none lg:rounded-none ${getDragClass('hubMap')}`}
        >
          {/* Card's Own Day / Night / Aura Background (Mobile Only) */}
          <div
            className="lg:hidden absolute inset-0 z-0 rounded-2xl overflow-hidden pointer-events-none select-none"
            aria-hidden="true"
          >
            <img
              src="/assets/aistudio/warehouse-day.webp"
              alt="نمای سه‌بعدی ایزومتریک زنجیره تامین و انبار در روز"
              loading="lazy"
              decoding="async"
              className="w-full h-full object-cover object-center warehouse-day-img"
            />
            <img
              src="/assets/aistudio/warehouse-night.webp"
              alt="نمای سه‌بعدی ایزومتریک زنجیره تامین و انبار در شب"
              loading="lazy"
              decoding="async"
              className="w-full h-full object-cover object-center warehouse-night-img"
            />
            <div className="absolute inset-0 bg-gradient-to-b from-light-surface/20 via-transparent to-light-surface/30 dark:from-dark-surface/35 dark:via-transparent dark:to-dark-surface/45 warehouse-bg-scrim" />
          </div>

          {/* Top-Right Callout */}
          <motion.button
            type="button"
            whileHover={motionAllowed ? { y: -2, scale: 1.02 } : undefined}
            whileTap={motionAllowed ? { scale: 0.97 } : undefined}
            transition={BH_TRANSITION_FAST}
            onClick={() => onNavigateTab('ledger')}
            className="hidden md:flex items-center gap-2.5 bh-glass-btn bg-light-surface-container-lowest/90 dark:bg-dark-surface-container-low/90 border rounded-xl px-3 py-2 absolute top-2.5 end-2.5 z-10 cursor-pointer hover:border-light-primary"
          >
            <Icon name="receipt_long" className="w-[18px] h-[18px] text-light-primary dark:text-dark-primary" aria-hidden="true" />
            <div className="flex flex-col text-right">
              <span className="text-[12px] font-bold text-light-on-surface dark:text-dark-on-surface">
                اسناد حسابداری در جریان
              </span>
              <span className="text-[11px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
                {toPersianDigits(metrics.draftJournalsCount)} سند پیش‌نویس · {toPersianDigits(metrics.postedJournalsCount)} قطعی
              </span>
            </div>
          </motion.button>

          {/* Bottom-Left Callout */}
          <motion.button
            type="button"
            whileHover={motionAllowed ? { y: -2, scale: 1.02 } : undefined}
            whileTap={motionAllowed ? { scale: 0.97 } : undefined}
            transition={BH_TRANSITION_FAST}
            onClick={onOpenReconcile}
            className="hidden md:flex items-center gap-2.5 bh-glass-btn bg-light-surface-container-lowest/90 dark:bg-dark-surface-container-low/90 border rounded-xl px-3 py-2 absolute bottom-3 start-3 z-10 cursor-pointer hover:border-success"
          >
            <Icon name="account_balance_wallet" className="w-[18px] h-[18px] text-on-success-container dark:text-emerald-300" aria-hidden="true" />
            <div className="flex flex-col text-right">
              <span className="text-[12px] font-bold text-light-on-surface dark:text-dark-on-surface">
                تطبیق حساب‌های بانکی
              </span>
              <span className="text-[11px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
                {toPersianDigits(metrics.bankReconcilePct)}٪ تطبیق · {toPersianDigits(metrics.activeBankAccountsCount)} حساب فعال
              </span>
            </div>
          </motion.button>

          {/* 3 Interactive Spatial Hotspots */}
          {hotspots.map((spot) => {
            const isOpen = activeHotspotId === spot.id;
            return (
              <div
                key={spot.id}
                ref={(node) => {
                  hotspotRefs.current[spot.id] = node;
                }}
                className={`hidden sm:block absolute ${isOpen ? 'z-40' : 'z-20'} ${spot.positionClass}`}
              >
                <motion.button
                  type="button"
                  whileHover={motionAllowed ? { y: -1, scale: 1.03 } : undefined}
                  whileTap={motionAllowed ? { scale: 0.96 } : undefined}
                  transition={BH_TRANSITION_FAST}
                  onClick={() => setActiveHotspotId(isOpen ? null : spot.id)}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-full bh-glass-btn bg-light-surface-container-lowest/92 dark:bg-dark-surface-container-low/92 border text-[11px] font-semibold text-light-on-surface dark:text-dark-on-surface hover:border-light-primary cursor-pointer"
                >
                  <span className="w-2 h-2 rounded-full bg-light-primary live-dot-primary" />
                  <Icon name={spot.icon} className="w-[15px] h-[15px] text-light-primary dark:text-dark-primary" aria-hidden="true" />
                  <span>{spot.label}</span>
                  <span className="text-[11px] px-1.5 py-0.5 rounded bg-light-surface-container dark:bg-dark-surface-container text-light-on-surface-variant dark:text-dark-on-surface-variant">
                    {spot.badge}
                  </span>
                </motion.button>
                {isOpen && (
                  <ViewportPopover
                    preferredAlign={spot.id === 'fifo' ? 'start' : 'end'}
                    gap={8}
                    closeOutsideRef={{ current: hotspotRefs.current[spot.id] }}
                    onClose={() => setActiveHotspotId(null)}
                    ariaLabel={spot.label}
                    className="w-64 max-w-[calc(100vw-1rem)] rounded-xl bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant shadow-xl p-3 text-right z-50"
                  >
                    <div className="flex items-center justify-between mb-1">
                      <span className="text-[12px] font-bold text-light-on-surface dark:text-dark-on-surface">
                        {spot.label}
                      </span>
                      <button
                        type="button"
                        onClick={() => setActiveHotspotId(null)}
                        className="text-light-on-surface-variant hover:text-light-primary cursor-pointer"
                        aria-label="بستن جزئیات"
                      >
                        <Icon name="close" className="w-[15px] h-[15px]" />
                      </button>
                    </div>
                    <p className="text-[11px] text-light-on-surface-variant dark:text-dark-on-surface-variant mb-2">
                      {spot.detail}
                    </p>
                    <button
                      type="button"
                      onClick={() => onNavigateTab(spot.targetTab)}
                      className="w-full py-1.5 rounded-lg bg-light-primary/90 dark:bg-dark-primary-container text-white text-[11px] font-semibold cursor-pointer"
                    >
                      ورود به بخش {spot.label}
                    </button>
                  </ViewportPopover>
                )}
              </div>
            );
          })}
        </div>
        )}

        {/* Bottom 3-Card Core Accounting Row */}
        {cardVisibility.liquidity && (
        <div
          data-flip-id="liquidity"
          {...getDragProps('liquidity')}
          style={{ order: getCardOrder('liquidity'), gap: 'var(--bh-section-gap, 14px)' }}
          className={`grid ${
            uiLayoutPrefs.overviewGridCols === '2col'
              ? 'grid-cols-1 md:grid-cols-2'
              : uiLayoutPrefs.overviewGridCols === '3col'
              ? 'grid-cols-1 md:grid-cols-3'
              : 'grid-cols-1 md:grid-cols-2 xl:grid-cols-3'
          } ${getDragClass('liquidity')}`}
        >
          {/* Card 3: Financial Summary & Trial Balance */}
          <article {...cardTiltProps} className="bh-tilt-card bh-stagger-3 bg-light-surface-container-lowest/38 dark:bg-dark-surface-container-lowest/42 border border-light-outline-variant dark:border-dark-outline-variant rounded-2xl p-3.5 glass-bento flex flex-col gap-2.5">
            <header className="flex items-center justify-between">
              <h2 className="font-title text-[14px] font-bold text-light-on-surface dark:text-dark-on-surface">
                نمای کلی مالی و تراز
              </h2>
              <Icon name="balance" className="w-[17px] h-[17px] text-light-on-surface-variant dark:text-dark-on-surface-variant" aria-hidden="true" />
            </header>

            <dl className="flex flex-col gap-1.5 text-[12px]">
              <div className="flex items-center justify-between">
                <dt className="text-light-on-surface-variant dark:text-dark-on-surface-variant">اسناد روزنامه معوق</dt>
                <dd className="font-bold tabular-nums">{toPersianDigits(metrics.draftJournalsCount)}</dd>
              </div>
              <div className="flex items-center justify-between">
                <dt className="text-light-on-surface-variant dark:text-dark-on-surface-variant">فاکتورهای ثبت‌شده</dt>
                <dd className="font-bold tabular-nums">{toPersianDigits(metrics.invoicesCount)}</dd>
              </div>
              <div className="flex items-center justify-between">
                <dt className="text-light-on-surface-variant dark:text-dark-on-surface-variant">تراز آزمایشی</dt>
                <dd>
                  <span
                    className={`inline-flex px-2 py-0.5 rounded text-[11px] font-semibold ${
                      metrics.isTrialBalanced
                        ? 'bg-success-container text-on-success-container'
                        : 'bg-light-error-container text-light-on-error-container'
                    }`}
                  >
                    {metrics.isTrialBalanced ? 'متوازن' : 'دارای مغایرت'}
                  </span>
                </dd>
              </div>
            </dl>

            {/* 7-Day Interactive Liquidity Bars */}
            <div className="border-t border-light-outline-variant dark:border-dark-outline-variant pt-2.5 flex flex-col gap-1.5">
              <div className="flex items-center justify-between text-[11px]">
                <span className="text-light-on-surface dark:text-dark-on-surface font-medium">
                  نوسان نقدینگی ۷ روزه
                </span>
                <span className="font-bold text-on-success-container dark:text-emerald-300 tabular-nums sensitive-money inline-flex items-center gap-1">
                  <span>{activeLiquidityDay.day}:</span>
                  <AnimatedMoney
                    value={activeLiquidityDay.amountIrr}
                    formatter={(val) => formatCompactRial(val, currencyUnit)}
                  />
                </span>
              </div>
              <div
                className="grid grid-cols-7 gap-1 items-end h-10 touch-pan-y select-none"
                onPointerMove={(e) => {
                  const rect = e.currentTarget.getBoundingClientRect();
                  const rel = (rect.right - e.clientX) / rect.width;
                  const idx = Math.min(6, Math.max(0, Math.floor(rel * 7)));
                  if (idx !== selectedDayIdx) {
                    setSelectedDayIdx(idx);
                  }
                }}
              >
                {metrics.liquidity7Days.map((d, idx) => {
                  const active = idx === selectedDayIdx;
                  return (
                    <button
                      key={d.day}
                      type="button"
                      onClick={() => {
                        setSelectedDayIdx(idx);
                        triggerHaptic('light');
                      }}
                      onMouseEnter={() => setSelectedDayIdx(idx)}
                      className={`relative flex flex-col items-center justify-end h-full gap-0.5 cursor-pointer rounded-md transition-colors ${
                        active ? 'bg-light-primary/10 dark:bg-dark-primary/12' : ''
                      }`}
                    >
                      <span
                        className={`w-full rounded-sm transition-[height,transform,background-color] duration-300 ease-[cubic-bezier(0.22,1.24,0.36,1)] ${d.heightClass} ${
                          active ? 'bg-light-primary dark:bg-dark-primary scale-x-105 shadow-sm' : d.tone
                        }`}
                      />
                      <span className={`text-[10.5px] ${active ? 'font-bold text-light-primary dark:text-dark-primary' : 'text-light-on-surface-variant dark:text-dark-on-surface-variant'}`}>
                        {d.short}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="border-t border-light-outline-variant dark:border-dark-outline-variant pt-2 flex flex-col gap-1 text-[11px]">
              <div className="flex items-center justify-between">
                <span className="text-light-on-surface-variant dark:text-dark-on-surface-variant">جمع بدهکار کل</span>
                <AnimatedMoney
                  value={metrics.totalTrialDebitIrr}
                  formatter={(v) => formatMoney(v, currencyUnit)}
                  className="font-bold bh-money sensitive-money"
                />
              </div>
              <div className="flex items-center justify-between">
                <span className="text-light-on-surface-variant dark:text-dark-on-surface-variant">جمع بستانکار کل</span>
                <AnimatedMoney
                  value={metrics.totalTrialCreditIrr}
                  formatter={(v) => formatMoney(v, currencyUnit)}
                  className="font-bold bh-money sensitive-money"
                />
              </div>
            </div>
          </article>

          {/* Card 4: Chart of Accounts Matrix */}
          <article {...cardTiltProps} className="bh-tilt-card bh-stagger-4 bg-light-surface-container-lowest/38 dark:bg-dark-surface-container-lowest/42 border border-light-outline-variant dark:border-dark-outline-variant rounded-2xl p-3.5 glass-bento flex flex-col gap-2.5">
            <header className="flex items-center justify-between gap-2">
              <h2 className="font-title text-[14px] font-bold text-light-on-surface dark:text-dark-on-surface">
                ماتریس کدینگ حساب‌ها
              </h2>
              <div className="flex items-center gap-2 text-[11px]">
                <span className="inline-flex items-center gap-1">
                  <span className="w-2 h-0.5 bg-warning inline-block" />
                  پرتراکنش
                </span>
                <span className="inline-flex items-center gap-1 text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  <span className="w-2 h-0.5 bg-light-surface-container-highest dark:bg-dark-surface-container-highest inline-block" />
                  کم‌گردش
                </span>
              </div>
            </header>

            <div className="grid grid-cols-4 gap-1.5 flex-1 items-center">
              {metrics.matrixGroups.map((grp) => (
                <button
                  key={grp.code}
                  type="button"
                  onClick={() => onSelectAccount(grp.code, grp.title)}
                  title={`${grp.code} — ${grp.title}`}
                  className="flex flex-col gap-1 text-center cursor-pointer group"
                >
                  <span className="font-mono text-[11px] text-light-on-surface-variant dark:text-dark-on-surface-variant group-hover:text-light-primary">
                    {grp.code}
                  </span>
                  <div className="grid grid-cols-3 gap-0.5">
                    {grp.cells.map((val, idx) => (
                      <span
                        key={idx}
                        title={`بازه روزانه ${toPersianDigits(idx + 1)} از ۹ — شدت نسبی ${toPersianDigits(val)}٪`}
                        className={`py-0.5 rounded-sm text-[11px] font-semibold tabular-nums ${
                          val >= 60
                            ? 'bg-warning text-white'
                            : val >= 20
                            ? 'bg-warning-container text-on-warning-container'
                            : 'bg-light-surface-container/60 dark:bg-dark-surface-container/60 text-light-on-surface-variant dark:text-dark-on-surface-variant'
                        }`}
                      >
                        {toPersianDigits(val)}
                      </span>
                    ))}
                  </div>
                </button>
              ))}
            </div>
          </article>

          {/* Card 5: Journal & Ledger Debit/Credit Chart */}
          <article {...cardTiltProps} className="bh-tilt-card bh-stagger-5 md:col-span-2 xl:col-span-1 bg-light-surface-container-lowest/32 dark:bg-dark-surface-container-lowest/34 border border-light-outline-variant dark:border-dark-outline-variant rounded-2xl p-3.5 glass-bento flex flex-col gap-2.5">
            <header className="flex items-center justify-between gap-2">
              <h2 className="font-title text-[14px] font-bold text-light-on-surface dark:text-dark-on-surface">
                گردش اسناد و دفاتر (۶ ماهه)
              </h2>
              <div className="flex items-center gap-2 text-[11px]">
                <span className="inline-flex items-center gap-1">
                  <span className="w-2 h-2 rounded-sm bg-light-tertiary dark:bg-dark-tertiary inline-block" />
                  بدهکار
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="w-2 h-2 rounded-sm bg-warning inline-block" />
                  بستانکار
                </span>
                <button
                  type="button"
                  onClick={() => setExpandedCard('turnover')}
                  title="نمای تمرکز بزرگ‌نمایی"
                  aria-label="بزرگ‌نمایی نمودار گردش ۶ ماهه"
                  className="w-7 h-7 rounded-lg inline-flex items-center justify-center hover:bg-light-surface-container text-light-on-surface-variant hover:text-light-primary cursor-pointer"
                >
                  <Icon name="open_in_full" className="w-[14px] h-[14px]" aria-hidden="true" />
                </button>
              </div>
            </header>

            <AnimatePresence>
            {selectedTurnoverIdx !== null && metrics.sixMonthTurnover[selectedTurnoverIdx] && (
              <motion.div
                initial={motionAllowed ? { opacity: 0, y: -4, scale: 0.97 } : false}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={motionAllowed ? { opacity: 0, y: -3, scale: 0.97 } : undefined}
                transition={BH_TRANSITION_FAST}
                className="flex items-center justify-between gap-2 px-2.5 py-1 rounded-lg bg-light-surface-container-low/90 dark:bg-dark-surface-container/90 border border-light-outline-variant/70 text-[10.5px] tabular-nums"
              >
                <span className="font-bold text-light-on-surface dark:text-dark-on-surface">
                  {metrics.sixMonthTurnover[selectedTurnoverIdx].month}
                </span>
                <span className="text-light-tertiary dark:text-dark-tertiary font-semibold sensitive-money">
                  بدهکار: {toPersianDigits(metrics.sixMonthTurnover[selectedTurnoverIdx].debitM)}M
                </span>
                <span className="text-warning font-semibold sensitive-money">
                  بستانکار: {toPersianDigits(metrics.sixMonthTurnover[selectedTurnoverIdx].creditM)}M
                </span>
              </motion.div>
            )}
            </AnimatePresence>

            <div
              className="grid grid-cols-6 gap-1.5 items-end h-24 pt-1 flex-1 touch-pan-y select-none"
              onPointerLeave={() => setSelectedTurnoverIdx(null)}
              onPointerMove={(e) => {
                const count = metrics.sixMonthTurnover.length;
                if (count === 0) return;
                const rect = e.currentTarget.getBoundingClientRect();
                const rel = (rect.right - e.clientX) / rect.width;
                const idx = Math.min(count - 1, Math.max(0, Math.floor(rel * count)));
                if (idx !== selectedTurnoverIdx) {
                  setSelectedTurnoverIdx(idx);
                }
              }}
            >
              {metrics.sixMonthTurnover.map((pt, idx) => {
                const debPct = Math.max(8, Math.round((pt.debitM / maxTurnoverM) * 100));
                const credPct = Math.max(8, Math.round((pt.creditM / maxTurnoverM) * 100));
                const active = selectedTurnoverIdx === idx;
                return (
                  <div
                    key={pt.month}
                    onClick={() => {
                      setSelectedTurnoverIdx(idx);
                      triggerHaptic('light');
                    }}
                    className={`flex flex-col items-center justify-end gap-1 h-full rounded-lg px-0.5 cursor-pointer transition-colors ${
                      active ? 'bg-light-primary/10 dark:bg-dark-primary/12' : ''
                    }`}
                  >
                    <div className="flex items-end gap-0.5 flex-1 w-full justify-center min-h-0">
                      <span
                        className={`w-2 rounded-t-sm bg-light-tertiary dark:bg-dark-tertiary transition-all ${active ? 'scale-x-125 shadow-sm' : ''}`}
                        style={{ height: `${debPct}%` }}
                        title={`بدهکار: ${toPersianDigits(pt.debitM)}M`}
                      />
                      <span
                        className={`w-2 rounded-t-sm bg-warning transition-all ${active ? 'scale-x-125 shadow-sm' : ''}`}
                        style={{ height: `${credPct}%` }}
                        title={`بستانکار: ${toPersianDigits(pt.creditM)}M`}
                      />
                    </div>
                    <span className={`text-[11px] shrink-0 ${active ? 'font-bold text-light-primary dark:text-dark-primary' : 'text-light-on-surface-variant dark:text-dark-on-surface-variant'}`}>
                      {pt.month}
                    </span>
                  </div>
                );
              })}
            </div>
          </article>
        </div>
        )}

        {/* Interactive Jalali Receivable / Payable Due-Date Heatmap */}
        {!executiveMode && cardVisibility.calendar && (
        <article
          data-flip-id="calendar"
          {...cardTiltProps}
          {...getDragProps('calendar')}
          style={{ order: getCardOrder('calendar') }}
          className={`bh-tilt-card bh-stagger-6 bg-light-surface-container-lowest/34 dark:bg-dark-surface-container-lowest/34 border border-light-outline-variant dark:border-dark-outline-variant rounded-2xl p-3.5 glass-bento flex flex-col gap-2.5 ${getDragClass('calendar')}`}
        >
          <header className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-title text-[14px] font-bold text-light-on-surface dark:text-dark-on-surface">
                تقویم گرمایی سررسیدهای جلالی — {metrics.dueDateHeatmap.monthTitle}
              </h2>
              <p className="text-[11px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
                ورودی دریافتنی ماه: <AnimatedMoney value={metrics.dueDateHeatmap.totalReceivableIrr} formatter={(v) => formatMoney(v, currencyUnit)} className="font-bold text-emerald-700 dark:text-emerald-300 tabular-nums sensitive-money" /> · خروجی پرداختنی ماه: <AnimatedMoney value={metrics.dueDateHeatmap.totalPayableIrr} formatter={(v) => formatMoney(v, currencyUnit)} className="font-bold text-rose-700 dark:text-rose-300 tabular-nums sensitive-money" />
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
              <div className="inline-flex rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant p-0.5">
                {(['all', 'receivable', 'payable'] as const).map((dir) => (
                  <button
                    key={dir}
                    type="button"
                    onClick={() => setHeatmapDirection(dir)}
                    className={`px-2 py-1 rounded-md font-semibold cursor-pointer ${
                      heatmapDirection === dir
                        ? 'bg-light-primary text-white'
                        : 'text-light-on-surface-variant dark:text-dark-on-surface-variant'
                    }`}
                  >
                    {dir === 'all' ? 'همه' : dir === 'receivable' ? 'دریافتنی' : 'پرداختنی'}
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={() => {
                  setHeatmapYearMonth((prev) => shiftShamsiYearMonth(prev, -1));
                  setSelectedHeatmapDay(null);
                }}
                className="px-2 py-1 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant font-semibold cursor-pointer hover:border-light-primary"
              >
                ماه قبل
              </button>
              <button
                type="button"
                onClick={() => {
                  setHeatmapYearMonth((prev) => shiftShamsiYearMonth(prev, 1));
                  setSelectedHeatmapDay(null);
                }}
                className="px-2 py-1 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant font-semibold cursor-pointer hover:border-light-primary"
              >
                ماه بعد
              </button>
            </div>
          </header>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 items-start">
            <div className="lg:col-span-7 grid grid-cols-7 sm:grid-cols-10 gap-1">
              {metrics.dueDateHeatmap.days.map((d) => {
                const relevantAmt =
                  heatmapDirection === 'receivable'
                    ? d.receivableIrr
                    : heatmapDirection === 'payable'
                    ? d.payableIrr
                    : d.receivableIrr + d.payableIrr;
                const filteredItems = d.items.filter(
                  (it) => heatmapDirection === 'all' || it.direction === heatmapDirection
                );
                const isSelected = defaultSelectedDayObj?.day === d.day;
                const hasReceivable = d.receivableIrr > 0;
                const hasPayable = d.payableIrr > 0;

                return (
                  <button
                    key={d.day}
                    type="button"
                    onClick={() => setSelectedHeatmapDay(d.day)}
                    title={`${d.dateStr}: ${toPersianDigits(filteredItems.length)} سررسید`}
                    className={`p-1.5 rounded-lg border text-center transition-all cursor-pointer flex flex-col items-center gap-0.5 ${
                      isSelected
                        ? 'ring-2 ring-light-primary border-light-primary bg-light-primary/10 dark:bg-dark-primary-container/25'
                        : relevantAmt === 0
                        ? 'border-light-outline-variant/50 dark:border-dark-outline-variant/50 bg-light-surface-container-low/40 dark:bg-dark-surface-container-low/40 text-light-on-surface-variant'
                        : heatmapDirection === 'payable' || (!hasReceivable && hasPayable)
                        ? 'border-rose-500/40 bg-rose-500/15 text-rose-800 dark:text-rose-200 font-bold'
                        : hasReceivable && hasPayable
                        ? 'border-amber-500/50 bg-amber-500/15 text-amber-900 dark:text-amber-200 font-bold'
                        : 'border-emerald-500/40 bg-emerald-500/15 text-emerald-800 dark:text-emerald-200 font-bold'
                    }`}
                  >
                    <span className="text-[11px] tabular-nums">{toPersianDigits(d.day)}</span>
                    <span className="text-[10.5px] leading-none">
                      {filteredItems.length > 0 ? `${toPersianDigits(filteredItems.length)} مورد` : '·'}
                    </span>
                  </button>
                );
              })}
            </div>

            <AnimatePresence mode="wait" initial={false}>
            <motion.div
              key={`${defaultSelectedDayObj?.dateStr ?? 'none'}-${heatmapDirection}`}
              initial={motionAllowed ? { opacity: 0, y: 4 } : false}
              animate={{ opacity: 1, y: 0 }}
              exit={motionAllowed ? { opacity: 0, y: -3 } : undefined}
              transition={BH_TRANSITION_FAST}
              className="lg:col-span-5 rounded-xl bg-light-surface-container-low/32 dark:bg-dark-surface-container/34 border border-light-outline-variant p-2.5 flex flex-col gap-2 text-[11px]"
            >
              <div className="flex items-center justify-between border-b border-light-outline-variant/60 pb-1.5">
                <span className="font-bold">
                  {defaultSelectedDayObj
                    ? `جزئیات سررسید ${defaultSelectedDayObj.dateStr}`
                    : 'سررسیدی در این ماه ثبت نشده است'}
                </span>
                {defaultSelectedDayObj && (
                  <span className="text-[11px] bh-money sensitive-money">
                    خالص: {defaultSelectedDayObj.netIrr >= 0 ? '+' : ''}
                    {formatCompactRial(defaultSelectedDayObj.netIrr, currencyUnit)}
                  </span>
                )}
              </div>

              {!defaultSelectedDayObj ||
              defaultSelectedDayObj.items.filter(
                (it) => heatmapDirection === 'all' || it.direction === heatmapDirection
              ).length === 0 ? (
                <div className="py-4 text-center text-light-on-surface-variant">
                  در این روز چک یا فاکتور سررسیدداری وجود ندارد. روی روزهای رنگی تقویم کلیک کنید.
                </div>
              ) : (
                <div className="space-y-1.5 max-h-36 overflow-y-auto">
                  {defaultSelectedDayObj.items
                    .filter((it) => heatmapDirection === 'all' || it.direction === heatmapDirection)
                    .map((it) => (
                      <motion.button
                        key={it.id}
                        type="button"
                        whileHover={motionAllowed ? { x: -2 } : undefined}
                        whileTap={motionAllowed ? { scale: 0.99 } : undefined}
                        transition={BH_TRANSITION_FAST}
                        onClick={() => onNavigateTab(it.targetTab)}
                        className="w-full text-right p-2 rounded-lg bh-glass-btn bg-light-surface-container-lowest/85 dark:bg-dark-surface-container-low/85 border border-light-outline-variant/75 hover:border-light-primary cursor-pointer flex items-center justify-between gap-2"
                      >
                        <div className="min-w-0">
                          <div className="font-semibold truncate">{it.partyName}</div>
                          <div className="text-[11px] text-light-on-surface-variant truncate">
                            {it.title} · {it.status}
                          </div>
                        </div>
                        <span
                          className={`font-bold tabular-nums sensitive-money shrink-0 ${
                            it.direction === 'receivable'
                              ? 'text-emerald-700 dark:text-emerald-300'
                              : 'text-rose-700 dark:text-rose-300'
                          }`}
                        >
                          {it.direction === 'receivable' ? '+' : '-'}
                          {formatCompactRial(it.amountIrr, currencyUnit)}
                        </span>
                      </motion.button>
                    ))}
                </div>
              )}
            </motion.div>
            </AnimatePresence>
          </div>
        </article>
        )}
      </section>
      </div>
      <AnimatePresence>
      {expandedCard && (
        <motion.div
          role="dialog"
          aria-modal="true"
          aria-label="نمای بزرگ‌نمایی شده نمودار"
          initial={motionAllowed ? { opacity: 0 } : false}
          animate={{ opacity: 1 }}
          exit={motionAllowed ? { opacity: 0 } : undefined}
          transition={BH_TRANSITION_FAST}
          onClick={() => setExpandedCard(null)}
          className="no-print fixed inset-0 z-[115] flex items-center justify-center p-4 bg-slate-950/65 backdrop-blur-sm"
        >
          <motion.div
            initial={motionAllowed ? { opacity: 0, scale: 0.94, y: 12 } : false}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={motionAllowed ? { opacity: 0, scale: 0.96, y: 8 } : undefined}
            transition={BH_SPRING}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-2xl rounded-3xl border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container p-5 shadow-2xl space-y-4"
          >
            <div className="flex items-center justify-between border-b border-light-outline-variant/70 pb-2.5">
              <h3 className="font-title text-[16px] font-bold">
                {expandedCard === 'turnover'
                  ? 'تحلیل بزرگ‌نمایی گردش اسناد (۶ ماهه)'
                  : `نمای تفصیلی تقویم سررسیدها — ${metrics.dueDateHeatmap.monthTitle}`}
              </h3>
              <motion.button
                type="button"
                whileHover={motionAllowed ? { scale: 1.08 } : undefined}
                whileTap={motionAllowed ? { scale: 0.92 } : undefined}
                transition={BH_TRANSITION_FAST}
                onClick={() => setExpandedCard(null)}
                aria-label="بستن نمای بزرگ‌نمایی"
                className="w-9 h-9 rounded-full hover:bg-light-surface-container flex items-center justify-center cursor-pointer"
              >
                <Icon name="close_fullscreen" className="w-[18px] h-[18px]" aria-hidden="true" />
              </motion.button>
            </div>

            {expandedCard === 'turnover' && (
              <div className="space-y-4">
                <div className="grid grid-cols-6 gap-3 items-end h-56 pt-2">
                  {metrics.sixMonthTurnover.map((pt, barIdx) => {
                    const debPct = Math.max(8, Math.round((pt.debitM / maxTurnoverM) * 100));
                    const credPct = Math.max(8, Math.round((pt.creditM / maxTurnoverM) * 100));
                    return (
                      <div key={pt.month} className="flex flex-col items-center justify-end gap-2 h-full">
                        <div className="text-[10px] font-semibold tabular-nums text-light-on-surface-variant">
                          {toPersianDigits(pt.debitM)}M
                        </div>
                        <div className="flex items-end gap-1.5 flex-1 w-full justify-center min-h-0">
                          <motion.span
                            initial={motionAllowed ? { scaleY: 0 } : false}
                            animate={{ scaleY: 1 }}
                            transition={{ ...BH_SPRING, delay: motionAllowed ? barIdx * 0.04 : 0 }}
                            className="w-5 rounded-t-md bg-light-tertiary dark:bg-dark-tertiary origin-bottom"
                            style={{ height: `${debPct}%` }}
                          />
                          <motion.span
                            initial={motionAllowed ? { scaleY: 0 } : false}
                            animate={{ scaleY: 1 }}
                            transition={{ ...BH_SPRING, delay: motionAllowed ? barIdx * 0.04 + 0.03 : 0 }}
                            className="w-5 rounded-t-md bg-warning origin-bottom"
                            style={{ height: `${credPct}%` }}
                          />
                        </div>
                        <span className="text-[12px] font-bold">{pt.month}</span>
                      </div>
                    );
                  })}
                </div>
                <div className="flex items-center justify-center gap-4 text-[12px]">
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-3 h-3 rounded-sm bg-light-tertiary dark:bg-dark-tertiary inline-block" />
                    بدهکار
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-3 h-3 rounded-sm bg-warning inline-block" />
                    بستانکار
                  </span>
                </div>
              </div>
            )}
          </motion.div>
        </motion.div>
      )}
      </AnimatePresence>
    </div>
  );
};
