import { Icon } from '../components/Icon';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  computeOverviewMetrics,
  computeSmartRiskAlerts,
  isDateInFiscalYear,
  normalizeFiscalYearCode,
  type LiveDueDateHeatmapItem,
} from '../../core/domain/accountingCore';
import {
  DEFAULT_CURRENCY_RATES,
  formatCompactRial,
  toPersianDigits,
} from '../../core/domain/accountingData';
import { findDefaultActiveShamsiMonth, shiftShamsiYearMonth } from '../../core/services/parityEngines';
import {
  dismissFreshStoreOpeningCard,
  getLastEncryptedBackupMeta,
  loadStored,
  shouldShowFreshStoreOpeningCard,
  type EncryptedBackupMeta,
} from '../../core/storage/localStorage';
import {
  AccountNode,
  AuditLogEntry,
  AutoAccountMapping,
  BankTransaction,
  ChequeItem,
  CurrencyRate,
  CurrencyUnit,
  FixedAsset,
  InventoryItem,
  InvoiceRecord,
  JournalEntry,
  NavTab,
  PartyRecord,
  SimpleCashflowKind,
  UserRole,
  WarehouseMovement,
  WorkspaceMode,
} from '../../core/domain/types';
import { LuminousOverviewHero } from '../components/overview/LuminousOverviewHero';
import { LuminousMaturityHeatmapCard } from '../components/overview/LuminousMaturityHeatmapCard';
import { ModalPortal } from '../components/ModalPortal';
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
  getViewportDeviceScope,
  loadUiLayoutPrefs,
  resolveScopedUiOption,
  UI_LAYOUT_CHANGED_EVENT,
  type DeviceTargetScope,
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
  currencies?: CurrencyRate[];
  movements?: WarehouseMovement[];
  auditLogs?: AuditLogEntry[];
  operatorName?: string;
  fiscalYear?: string;
  companyName?: string;
  accountMapping?: AutoAccountMapping;
  accounts?: AccountNode[];
  onNavigateTab: (tab: NavTab) => void;
  onSelectAccount: (code: string, title: string) => void;
  onOpenNewJournal: () => void;
  onOpenReconcile: () => void;
  onOpenQuickCashflow?: (kind?: SimpleCashflowKind) => void;
  onOpenQuickSearch?: () => void;
  onOpenEncryptedBackup?: () => void;
  onOpenFreshStoreWizard?: () => void;
  onActivateDemoMode?: () => void;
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
  currencies = DEFAULT_CURRENCY_RATES,
  movements = [],
  auditLogs = [],
  operatorName = 'مدیر مالی',
  fiscalYear = '۱۴۰۴',
  companyName = 'بیلیون حساب',
  accountMapping,
  accounts,
  onNavigateTab,
  onSelectAccount,
  onOpenNewJournal,
  onOpenReconcile,
  onOpenQuickCashflow,
  onOpenEncryptedBackup,
  onOpenFreshStoreWizard,
  onActivateDemoMode,
}) => {
  const [showFreshStoreCard, setShowFreshStoreCard] = useState<boolean>(() =>
    shouldShowFreshStoreOpeningCard()
  );
  const [backupMeta, setBackupMeta] = useState<EncryptedBackupMeta | null>(() =>
    getLastEncryptedBackupMeta()
  );
  const [backupReminderDismissed, setBackupReminderDismissed] = useState(false);
  const [ledgerFilter, setLedgerFilter] = useState<'all' | 'active' | 'full'>('all');
  const [selectedDayIdx, setSelectedDayIdx] = useState(4);
  const [expandedCard, setExpandedCard] = useState<'turnover' | 'calendar' | null>(null);
  const [deviceScope, setDeviceScope] = useState<DeviceTargetScope>(() => getViewportDeviceScope());
  const isDesktopViewport = deviceScope === 'desktop';
  const normalizedFy = normalizeFiscalYearCode(fiscalYear);
  const [heatmapYearMonth, setHeatmapYearMonth] = useState<string>(() =>
    findDefaultActiveShamsiMonth(
      cheques.filter((c) => isDateInFiscalYear(c.dueDate, fiscalYear)),
      invoices.filter((i) => isDateInFiscalYear(i.date, fiscalYear))
    )
  );
  const [selectedHeatmapDay, setSelectedHeatmapDay] = useState<number | null>(null);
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

  const [uiLayoutPrefs, setUiLayoutPrefs] = useState(() => loadUiLayoutPrefs());
  const resolvedGridCols = resolveScopedUiOption(uiLayoutPrefs, deviceScope, 'overviewGridCols');
  const resolvedInteractiveTilt =
    resolveScopedUiOption(uiLayoutPrefs, deviceScope, 'interactiveTiltEnabled') !== false;
  const cardOrder = uiLayoutPrefs.overviewCardOrder;
  const leftColumnRef = useRef<HTMLElement>(null);
  const rightColumnRef = useRef<HTMLElement>(null);
  const flipSignature = `${cardOrder.join(',')}|${cardVisibility.riskAlerts}|${cardVisibility.kpis}|${cardVisibility.ledgers}|${cardVisibility.hubMap}|${cardVisibility.liquidity}|${cardVisibility.calendar}|${resolvedGridCols}|${deviceScope}`;
  useFlipListAnimation(leftColumnRef, flipSignature);
  useFlipListAnimation(rightColumnRef, flipSignature);
  const cardTiltProps = useCardGlassTilt(!resolvedInteractiveTilt, 4.2);
  const getCardOrder = (key: OverviewCardKey): number => {
    const idx = cardOrder.indexOf(key);
    return idx === -1 ? DEFAULT_OVERVIEW_CARD_ORDER.indexOf(key) : idx;
  };
  const handleScheduleDuePay = (_dateStr: string, items: LiveDueDateHeatmapItem[]) => {
    if (items.some((it) => it.kind === 'cheque')) {
      onNavigateTab('assets');
      return;
    }
    if (onOpenQuickCashflow) {
      const hasPayable = items.some((it) => it.direction === 'payable');
      onOpenQuickCashflow(hasPayable ? 'payment_to_party' : 'receipt_from_party');
      return;
    }
    onNavigateTab('finance-ops');
  };

  useEffect(() => {
    const onResize = () => {
      setDeviceScope(getViewportDeviceScope());
    };
    const onOverviewPrefsChanged = () => {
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
    const onEncryptedUpdated = () => {
      setBackupMeta(getLastEncryptedBackupMeta());
      setBackupReminderDismissed(false);
    };
    window.addEventListener('resize', onResize);
    window.addEventListener('bh-overview-prefs-changed', onOverviewPrefsChanged);
    window.addEventListener(UI_LAYOUT_CHANGED_EVENT, onLayoutChanged);
    window.addEventListener('bh-real-store-started', onRealStoreStateChanged);
    window.addEventListener('bh-encrypted-backup-updated', onEncryptedUpdated);
    return () => {
      window.removeEventListener('resize', onResize);
      window.removeEventListener('bh-overview-prefs-changed', onOverviewPrefsChanged);
      window.removeEventListener(UI_LAYOUT_CHANGED_EVENT, onLayoutChanged);
      window.removeEventListener('bh-real-store-started', onRealStoreStateChanged);
      window.removeEventListener('bh-encrypted-backup-updated', onEncryptedUpdated);
    };
  }, []);

  useEffect(() => {
    const fyCheques = cheques.filter((c) => isDateInFiscalYear(c.dueDate, normalizedFy));
    const fyInvoices = invoices.filter((i) => isDateInFiscalYear(i.date, normalizedFy));
    setHeatmapYearMonth(findDefaultActiveShamsiMonth(fyCheques, fyInvoices));
    setSelectedHeatmapDay(null);
  }, [normalizedFy]);

  const scopedJournals = useMemo(
    () => journals.filter((j) => isDateInFiscalYear(j.date, normalizedFy)),
    [journals, normalizedFy]
  );

  const scopedInvoices = useMemo(
    () => invoices.filter((inv) => isDateInFiscalYear(inv.date, normalizedFy)),
    [invoices, normalizedFy]
  );

  const scopedCheques = useMemo(
    () =>
      cheques.filter(
        (c) =>
          isDateInFiscalYear(c.dueDate, normalizedFy) ||
          (c.issueDate ? isDateInFiscalYear(c.issueDate, normalizedFy) : false)
      ),
    [cheques, normalizedFy]
  );

  const scopedBankTxs = useMemo(
    () => bankTxs.filter((b) => isDateInFiscalYear(b.date, normalizedFy)),
    [bankTxs, normalizedFy]
  );

  const scopedMovements = useMemo(
    () => movements.filter((m) => isDateInFiscalYear(m.date, normalizedFy)),
    [movements, normalizedFy]
  );

  const metrics = useMemo(
    () =>
      computeOverviewMetrics({
        journals: scopedJournals,
        invoices: scopedInvoices,
        cheques: scopedCheques,
        bankTxs: scopedBankTxs,
        inventory,
        assets,
        currencyUnit,
        targetHeatmapYearMonth: heatmapYearMonth,
        accountMapping,
        accounts,
        fiscalYear: normalizedFy,
      }),
    [
      scopedJournals,
      scopedInvoices,
      scopedCheques,
      scopedBankTxs,
      inventory,
      assets,
      currencyUnit,
      heatmapYearMonth,
      accountMapping,
      accounts,
      normalizedFy,
    ]
  );

  const motionAllowed = useMotionAllowed();
  const animatedJournalsCount = metrics.totalJournalsCount;
  const animatedReconcilePct = metrics.bankReconcilePct;

  const kpiDeltas = useMemo(() => {
    // Active sales month-over-month delta
    const byMonth = new Map<string, number>();
    for (const inv of scopedInvoices) {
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
    const unreconciledCount = scopedBankTxs.filter((b) => !b.reconciled).length;
    return { salesDeltaPct, postedPct, unreconciledCount };
  }, [scopedInvoices, scopedBankTxs, metrics.totalJournalsCount, metrics.draftJournalsCount]);

  const riskAlerts = useMemo(
    () =>
      computeSmartRiskAlerts({
        cheques: scopedCheques,
        inventory,
        invoices: scopedInvoices,
        parties,
        bankTxs: scopedBankTxs,
      }),
    [scopedCheques, inventory, scopedInvoices, parties, scopedBankTxs]
  );

  const filteredLedgers = metrics.ledgerCards.filter(
    (card) => ledgerFilter === 'all' || card.status === ledgerFilter
  );
  const activeLiquidityDay = metrics.liquidity7Days[selectedDayIdx] ?? metrics.liquidity7Days[0];
  const maxTurnoverM = Math.max(
    1,
    ...metrics.sixMonthTurnover.flatMap((pt) => [pt.debitM, pt.creditM])
  );

  return (
    <div style={{ gap: 'var(--bh-section-gap, 12px)' }} className="flex flex-col">
      {workspaceMode === 'uninitialized' && onOpenFreshStoreWizard && (
        <motion.div
          initial={motionAllowed ? { opacity: 0, y: -8 } : false}
          animate={{ opacity: 1, y: 0 }}
          transition={BH_SPRING}
          className="rounded-2xl p-4 bg-amber-500/12 border border-amber-500/45 flex flex-wrap items-center justify-between gap-2.5 glass-bento"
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
          className="rounded-2xl p-4 glass-panel border border-emerald-500/35 flex flex-wrap items-center justify-between gap-2.5"
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="w-9 h-9 rounded-xl bg-emerald-500/15 text-[var(--aura-text-success)] flex items-center justify-center shrink-0">
              <Icon name="storefront" className="w-[20px] h-[20px]" aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <div className="text-[12.5px] font-bold text-[var(--aura-text-primary)]">
                حالت آزمایشی فعال است — آماده شروع حسابداری واقعی هستید؟
              </div>
              <div className="text-[11px] text-[var(--aura-text-secondary)]">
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
                className="min-h-[36px] md:min-h-[34px] px-3 rounded-full border border-[var(--aura-divider)] bg-[var(--aura-surface-subtle)] hover:bg-[var(--aura-surface-hover)] text-[var(--aura-text-primary)] text-[11.5px] font-bold cursor-pointer whitespace-nowrap"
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
              className="min-h-[36px] md:min-h-[34px] px-3.5 rounded-full bg-emerald-600 hover:bg-emerald-700 text-white text-[11.5px] font-bold cursor-pointer whitespace-nowrap shadow-sm"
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
              className="min-h-[36px] min-w-[36px] md:min-h-[34px] md:min-w-[34px] rounded-full border border-[var(--aura-divider)] bg-[var(--aura-surface-subtle)] hover:bg-[var(--aura-surface-hover)] text-[var(--aura-text-secondary)] hover:text-[var(--aura-text-primary)] flex items-center justify-center cursor-pointer"
            >
              <Icon name="close" className="w-[16px] h-[16px]" aria-hidden="true" />
            </motion.button>
          </div>
        </motion.div>
      )}
      </AnimatePresence>

      {/* Subtle backup age alert — renders ONLY when encrypted backup is missing or >= 7 days old */}
      {(() => {
        if (!onOpenEncryptedBackup || backupReminderDismissed || workspaceMode === 'uninitialized') return null;
        const ms = backupMeta?.exportedAtIso ? Date.parse(backupMeta.exportedAtIso) : NaN;
        const days = Number.isFinite(ms) ? Math.max(0, Math.floor((Date.now() - ms) / 86_400_000)) : null;
        const isStale = backupMeta !== null && days !== null && days >= 7;
        const isMissing = backupMeta === null;
        if (!isMissing && !isStale) return null;
        return (
          <div
            role="status"
            className="rounded-2xl px-3 py-2 bg-amber-500/10 border border-amber-500/30 flex items-center justify-between gap-2 text-[11.5px] text-amber-900 dark:text-amber-200"
          >
            <button
              type="button"
              onClick={onOpenEncryptedBackup}
              className="flex items-center gap-2 min-w-0 text-right cursor-pointer hover:opacity-85 transition-opacity"
            >
              <Icon name="warning" className="w-[16px] h-[16px] shrink-0 text-amber-600 dark:text-amber-400" aria-hidden="true" />
              <span className="truncate font-semibold tabular-nums">
                {isMissing
                  ? 'هنوز بکاپ رمزگذاری‌شده‌ای تهیه نشده است — برای امنیت اطلاعات کلیک کنید.'
                  : `${toPersianDigits(days ?? 0)} روز از آخرین بکاپ رمزگذاری‌شده گذشته است — پیشنهاد می‌شود نسخه جدید بگیرید.`}
              </span>
            </button>
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={onOpenEncryptedBackup}
                className="min-h-[30px] px-2.5 rounded-full bg-amber-600 hover:bg-amber-700 text-white text-[11px] font-bold cursor-pointer whitespace-nowrap"
              >
                تهیه بکاپ
              </button>
              <button
                type="button"
                onClick={() => setBackupReminderDismissed(true)}
                aria-label="بستن یادآور بکاپ"
                className="min-h-[30px] min-w-[30px] inline-flex items-center justify-center rounded-full hover:bg-amber-500/20 cursor-pointer"
              >
                <Icon name="close" className="w-[14px] h-[14px]" aria-hidden="true" />
              </button>
            </div>
          </div>
        );
      })()}

      {/* PRIMARY AURA LUMINOUS DASHBOARD (100% Live Hesab2 Data) */}
      <LuminousOverviewHero
        role={role}
        operatorName={operatorName}
        fiscalYear={fiscalYear}
        companyName={companyName}
        currencyUnit={currencyUnit}
        metrics={metrics}
        kpiDeltas={kpiDeltas}
        riskAlerts={riskAlerts}
        journals={scopedJournals}
        invoices={scopedInvoices}
        cheques={scopedCheques}
        bankTxs={scopedBankTxs}
        inventory={inventory}
        currencies={currencies}
        movements={scopedMovements}
        auditLogs={auditLogs}
        animatedJournalsCount={animatedJournalsCount}
        animatedReconcilePct={animatedReconcilePct}
        onNavigateTab={onNavigateTab}
        onSelectAccount={onSelectAccount}
        onOpenNewJournal={onOpenNewJournal}
        onOpenReconcile={onOpenReconcile}
        onOpenQuickCashflow={onOpenQuickCashflow}
        onExpandTurnover={() => setExpandedCard('turnover')}
        cardVisibility={{
          riskAlerts: cardVisibility.riskAlerts,
          kpis: cardVisibility.kpis,
          hubMap: cardVisibility.hubMap,
        }}
        cardOrder={cardOrder}
        interactiveTiltEnabled={resolvedInteractiveTilt}
        secondarySection={
          !isDesktopViewport && (cardVisibility.ledgers || cardVisibility.liquidity || cardVisibility.calendar) ? (
            <>
              {cardVisibility.ledgers && (
                <div style={{ order: getCardOrder('ledgers') }} className="min-w-0 flex flex-col">
                  <article
                    data-flip-id="ledgers"
                    {...cardTiltProps}
                    className="bh-tilt-card bh-stagger-2 glass-panel card-neon-aura interactive-card rounded-[1.5rem] p-4 flex flex-col gap-2.5"
                  >
                    <header className="flex items-center justify-between gap-2">
                      <h2 className="font-title text-[14px] font-extrabold text-[var(--aura-text-primary)]">
                        گزارش دفاتر کل و معین
                      </h2>
                      <button
                        type="button"
                        onClick={() => onNavigateTab('ledger')}
                        className="text-[11px] font-bold text-[var(--aura-text-accent)] hover:underline cursor-pointer"
                      >
                        مشاهده همه دفاتر
                      </button>
                    </header>
                    <div role="tablist" aria-label="فیلتر وضعیت دفاتر" className="flex items-center gap-1.5 flex-wrap">
                      {([
                        { id: 'all' as const, label: 'همه', dotClass: '' },
                        { id: 'active' as const, label: 'متوازن', dotClass: 'bg-emerald-500' },
                        { id: 'full' as const, label: 'نیازمند بررسی', dotClass: 'bg-[#6760FD]' },
                      ]).map((pill) => {
                        const active = ledgerFilter === pill.id;
                        return (
                          <button
                            key={pill.id}
                            role="tab"
                            type="button"
                            aria-selected={active}
                            onClick={() => setLedgerFilter(pill.id)}
                            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-[11px] font-bold cursor-pointer ${
                              active
                                ? 'bg-[var(--aura-rail-active-bg)] text-[var(--aura-rail-active-fg)] shadow-sm'
                                : 'bg-[var(--aura-surface-subtle)] text-[var(--aura-text-secondary)]'
                            }`}
                          >
                            {pill.dotClass && <span className={`w-1.5 h-1.5 rounded-full ${pill.dotClass}`} aria-hidden="true" />}
                            {pill.label}
                          </button>
                        );
                      })}
                    </div>
                    <div className="flex flex-col gap-2">
                      {filteredLedgers.map((item) => (
                        <div key={item.id} className="bg-[var(--aura-surface-subtle)] border border-[var(--aura-divider)] rounded-2xl p-2.5 flex flex-col gap-2">
                          <div className="flex items-center justify-between gap-2">
                            <button
                              type="button"
                              onClick={() => onSelectAccount(item.codeRange, item.title)}
                              className="flex items-center gap-2 text-right cursor-pointer group min-w-0"
                            >
                              <span className="w-8 h-8 rounded-xl bg-[var(--aura-surface-hover)] border border-[var(--aura-divider)] flex items-center justify-center text-[var(--aura-text-secondary)] shrink-0">
                                <Icon name={item.icon} className="w-[17px] h-[17px]" aria-hidden="true" />
                              </span>
                              <div className="flex flex-col min-w-0">
                                <span className="text-[12px] font-bold text-[var(--aura-text-primary)] truncate">{item.title}</span>
                                <span className="font-mono text-[11px] text-[var(--aura-text-muted)]" dir="ltr">{item.codeRange}</span>
                              </div>
                            </button>
                            <span className="text-[11px] font-bold text-[var(--aura-text-primary)] tabular-nums shrink-0">{toPersianDigits(item.percent)}٪</span>
                          </div>
                          <div className="w-full h-1.5 rounded-full bg-[var(--aura-divider)] overflow-hidden">
                            <div className="h-full rounded-full bg-gradient-to-l from-[#3525CD] to-[#4CB8DA]" style={{ width: `${item.percent}%` }} />
                          </div>
                        </div>
                      ))}
                    </div>
                  </article>
                </div>
              )}
              {cardVisibility.liquidity && (
                <div style={{ order: getCardOrder('liquidity'), gap: 'var(--bh-section-gap, 12px)' }} className="grid grid-cols-1 md:grid-cols-2">
                  <article {...cardTiltProps} className="bh-tilt-card bh-stagger-3 glass-panel card-neon-aura interactive-card rounded-[1.5rem] p-4 flex flex-col justify-between gap-3">
                    <header className="flex items-center justify-between gap-2">
                      <div>
                        <h2 className="font-title text-[14px] font-extrabold text-[var(--aura-text-primary)]">نوسان نقدینگی ۷ روزه</h2>
                        <p className="text-[11px] text-[var(--aura-text-muted)] mt-0.5">تفکیک روزانه ورودی و خروجی هفته جاری</p>
                      </div>
                      <button
                        type="button"
                        onClick={() => onNavigateTab('finance-ops')}
                        className="text-[11px] font-bold text-[var(--aura-text-accent)] hover:underline cursor-pointer shrink-0"
                      >
                        عملیات خزانه
                      </button>
                    </header>
                    <div className="flex items-baseline justify-between gap-2 px-3 py-2 rounded-xl bg-[var(--aura-surface-subtle)] border border-[var(--aura-divider)]">
                      <span className="text-[11px] font-semibold text-[var(--aura-text-secondary)]">{activeLiquidityDay.day}</span>
                      <AnimatedMoney value={activeLiquidityDay.amountIrr} formatter={(val) => formatCompactRial(val, currencyUnit)} className="text-sm font-black text-[var(--aura-text-success)] tabular-nums sensitive-money" />
                    </div>
                    <div className="grid grid-cols-7 gap-1 items-end h-20 select-none pt-1">
                      {(() => {
                        const maxLiqIrr = Math.max(1, ...metrics.liquidity7Days.map((item) => item.amountIrr));
                        return metrics.liquidity7Days.map((d, idx) => {
                          const active = idx === selectedDayIdx;
                          const ratio = d.amountIrr > 0 ? Math.max(0.18, Math.min(1, d.amountIrr / maxLiqIrr)) : 0.08;
                          return (
                            <button
                              key={d.day}
                              type="button"
                              onClick={() => {
                                setSelectedDayIdx(idx);
                                triggerHaptic('light');
                              }}
                              className={`relative flex flex-col items-center justify-end h-full gap-1 cursor-pointer rounded-lg p-1 ${active ? 'bg-[var(--aura-surface-hover)]' : ''}`}
                            >
                              <div className="w-full flex-1 flex items-end min-h-0">
                                <span style={{ height: `${Math.round(ratio * 100)}%` }} className={`block w-full rounded-t-md rounded-b-sm ${active ? 'bg-gradient-to-t from-[#5046E5] to-[#8C87FF]' : d.amountIrr === 0 ? 'bg-[var(--aura-divider)] opacity-60' : d.tone}`} />
                              </div>
                              <span className={`text-[10px] ${active ? 'font-extrabold text-[var(--aura-text-accent)]' : 'text-[var(--aura-text-muted)]'}`}>{d.short}</span>
                            </button>
                          );
                        });
                      })()}
                    </div>
                    <button
                      type="button"
                      onClick={() => onNavigateTab('reports')}
                      title="مشاهده تراز آزمایشی در گزارش‌ها"
                      className="w-full text-start border-t border-[var(--aura-divider)] pt-2.5 grid grid-cols-2 gap-2 text-[11px] cursor-pointer hover:opacity-85 transition-opacity"
                    >
                      <div className="min-w-0">
                        <span className="text-[var(--aura-text-muted)] block text-[10.5px]">جمع بدهکار</span>
                        <AnimatedMoney value={metrics.totalTrialDebitIrr} formatter={(v) => formatCompactRial(v, currencyUnit)} className="font-bold text-[var(--aura-text-primary)] bh-money sensitive-money" />
                      </div>
                      <div className="min-w-0 text-end">
                        <span className="text-[var(--aura-text-muted)] block text-[10.5px]">جمع بستانکار</span>
                        <AnimatedMoney value={metrics.totalTrialCreditIrr} formatter={(v) => formatCompactRial(v, currencyUnit)} className="font-bold text-[var(--aura-text-primary)] bh-money sensitive-money" />
                      </div>
                    </button>
                  </article>
                  <article {...cardTiltProps} className="bh-tilt-card bh-stagger-4 glass-panel card-neon-aura interactive-card rounded-[1.5rem] p-4 flex flex-col gap-3">
                    <header className="flex items-center justify-between gap-2">
                      <div>
                        <h2 className="font-title text-[14px] font-extrabold text-[var(--aura-text-primary)]">ماتریس کدینگ حساب‌ها</h2>
                        <p className="text-[11px] text-[var(--aura-text-muted)] mt-0.5">تراکم گردش روی گروه‌های اصلی سرفصل‌ها</p>
                      </div>
                      <button
                        type="button"
                        onClick={() => onNavigateTab('accounts')}
                        className="text-[11px] font-bold text-[var(--aura-text-accent)] hover:underline cursor-pointer shrink-0"
                      >
                        شجره حساب‌ها
                      </button>
                    </header>
                    <div className="grid grid-cols-4 gap-2 flex-1 items-center">
                      {metrics.matrixGroups.map((grp) => (
                        <button key={grp.code} type="button" onClick={() => onSelectAccount(grp.code, grp.title)} className="flex flex-col gap-1.5 text-center cursor-pointer group">
                          <span className="font-mono text-[11px] font-semibold text-[var(--aura-text-muted)]">{grp.code}</span>
                          <div className="grid grid-cols-3 gap-0.5">
                            {grp.cells.map((val, idx) => (
                              <span key={idx} className={`py-1 rounded text-[10px] font-semibold tabular-nums ${val >= 60 ? 'bg-amber-500 text-slate-950 font-bold' : val >= 20 ? 'bg-amber-500/22 text-[var(--aura-text-warning)]' : 'bg-[var(--aura-surface-subtle)] text-[var(--aura-text-muted)]'}`}>
                                {toPersianDigits(val)}
                              </span>
                            ))}
                          </div>
                        </button>
                      ))}
                    </div>
                  </article>
                </div>
              )}
              {cardVisibility.calendar && (() => {
                const availableCashIrr = Math.max(
                  0,
                  scopedBankTxs.reduce((sum, tx) => sum + (tx.type === 'واریز' ? tx.amount : -tx.amount), 0)
                );
                return (
                  <div style={{ order: getCardOrder('calendar') }} className="min-w-0">
                    <LuminousMaturityHeatmapCard
                      dataFlipId="calendar"
                      cardTiltProps={cardTiltProps}
                      className="bh-tilt-card bh-stagger-6"
                      monthTitle={metrics.dueDateHeatmap.monthTitle}
                      days={metrics.dueDateHeatmap.days}
                      totalReceivableIrr={metrics.dueDateHeatmap.totalReceivableIrr}
                      totalPayableIrr={metrics.dueDateHeatmap.totalPayableIrr}
                      availableCashIrr={availableCashIrr}
                      currencyUnit={currencyUnit}
                      selectedDay={selectedHeatmapDay}
                      onSelectDay={(day) => setSelectedHeatmapDay(day)}
                      onPrevMonth={() => {
                        setHeatmapYearMonth((prev) => shiftShamsiYearMonth(prev, -1));
                        setSelectedHeatmapDay(null);
                      }}
                      onNextMonth={() => {
                        setHeatmapYearMonth((prev) => shiftShamsiYearMonth(prev, 1));
                        setSelectedHeatmapDay(null);
                      }}
                      onNavigateTab={onNavigateTab}
                      onSchedulePay={handleScheduleDuePay}
                    />
                  </div>
                );
              })()}
            </>
          ) : undefined
        }
      />

      {/* SECONDARY ACCOUNTING DEEP-DIVE MODULES (Desktop Grid) */}
      {isDesktopViewport && (cardVisibility.ledgers || cardVisibility.liquidity || cardVisibility.calendar) && (
      <div
        style={{ gap: 'var(--bh-section-gap, 12px)' }}
        className={`grid grid-cols-1 items-stretch ${
          resolvedGridCols === '2col'
            ? 'lg:grid-cols-2'
            : resolvedGridCols === '3col'
            ? 'lg:grid-cols-3'
            : 'lg:grid-cols-12'
        }`}
      >
        {/* Ledgers Status Column */}
        {cardVisibility.ledgers && (
        <section
          ref={leftColumnRef}
          style={{
            gap: 'var(--bh-section-gap, 12px)',
            order:
              getCardOrder('ledgers') <= Math.min(getCardOrder('liquidity'), getCardOrder('calendar'))
                ? 1
                : 2,
          }}
          className={`${
            resolvedGridCols === '2col' || resolvedGridCols === '3col'
              ? ''
              : 'lg:col-span-5'
          } min-w-0 flex flex-col`}
        >
            <article
              data-flip-id="ledgers"
              {...cardTiltProps}
              style={{ order: getCardOrder('ledgers') }}
              className="bh-tilt-card bh-stagger-2 flex-1 glass-panel card-neon-aura interactive-card rounded-[1.5rem] sm:rounded-[1.75rem] p-4 flex flex-col gap-2.5"
            >
          <header className="flex items-center justify-between gap-2">
            <h2 className="font-title text-[14px] font-extrabold text-[var(--aura-text-primary)]">
              گزارش دفاتر کل و معین
            </h2>
            <button
              type="button"
              onClick={() => onNavigateTab('ledger')}
              className="text-[11px] font-bold text-[var(--aura-text-accent)] hover:underline cursor-pointer"
            >
              مشاهده همه دفاتر
            </button>
          </header>

          {/* Filter Pills */}
          <div role="tablist" aria-label="فیلتر وضعیت دفاتر" className="flex items-center gap-1.5">
            {([
              { id: 'all' as const, label: 'همه', dotClass: '' },
              { id: 'active' as const, label: 'متوازن', dotClass: 'bg-emerald-500' },
              { id: 'full' as const, label: 'نیازمند بررسی', dotClass: 'bg-[#6760FD]' },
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
                  className={`relative inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-bold cursor-pointer ${
                    active
                      ? 'text-[var(--aura-rail-active-fg)]'
                      : 'bg-[var(--aura-surface-subtle)] text-[var(--aura-text-secondary)]'
                  }`}
                >
                  {active && (
                    <motion.span
                      layoutId="overview-ledger-filter-pill"
                      transition={BH_SPRING}
                      className="absolute inset-0 rounded-full bg-[var(--aura-rail-active-bg)] shadow-sm"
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
                className="bg-[var(--aura-surface-subtle)] border border-[var(--aura-divider)] rounded-2xl p-2.5 flex flex-col gap-2"
              >
                <div className="flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => onSelectAccount(item.codeRange, item.title)}
                    className="flex items-center gap-2 text-right cursor-pointer group"
                  >
                    <span className="w-8 h-8 rounded-xl bg-[var(--aura-surface-hover)] border border-[var(--aura-divider)] flex items-center justify-center text-[var(--aura-text-secondary)] group-hover:text-[var(--aura-text-accent)]">
                      <Icon name={item.icon} className="w-[17px] h-[17px]" aria-hidden="true" />
                    </span>
                    <div className="flex flex-col">
                      <span className="text-[12px] font-bold text-[var(--aura-text-primary)] group-hover:text-[var(--aura-text-accent)]">
                        {item.title}
                      </span>
                      <span className="font-mono text-[11px] text-[var(--aura-text-muted)]" dir="ltr">
                        {item.codeRange}
                      </span>
                    </div>
                  </button>
                  <span className="text-[11px] font-bold text-[var(--aura-text-primary)] tabular-nums">
                    {toPersianDigits(item.percent)}٪
                  </span>
                </div>
                <div className="w-full h-1.5 rounded-full bg-[var(--aura-divider)] overflow-hidden">
                  <div
                    className="h-full rounded-full bg-gradient-to-l from-[#3525CD] to-[#4CB8DA] transition-all duration-300"
                    style={{ width: `${item.percent}%` }}
                  />
                </div>
                {item.subRows && (
                  <div className="bg-[var(--aura-surface-subtle)] rounded-xl border border-[var(--aura-divider)] overflow-x-auto">
                    <table className="w-full text-right text-[11px]">
                      <tbody>
                        {item.subRows.map((sub) => (
                          <tr
                            key={sub.code}
                            className="border-b last:border-b-0 border-[var(--aura-divider)]"
                          >
                            <td className="px-2 py-1 font-medium text-[var(--aura-text-primary)]">
                              <button
                                type="button"
                                onClick={() => onSelectAccount(sub.code, sub.title)}
                                className="hover:text-[var(--aura-text-accent)] cursor-pointer"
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
                                className={`inline-flex px-1.5 py-0.5 rounded-full text-[10.5px] font-bold ${
                                  sub.statusTone === 'success'
                                    ? 'bg-emerald-500/15 text-[var(--aura-text-success)]'
                                    : 'bg-rose-500/15 text-[var(--aura-text-error)]'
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
        </section>
        )}

      {/* RIGHT/CENTER COLUMN: 7-Day Liquidity + Coding Matrix + Jalali Due-Date Heatmap */}
      <section
        ref={rightColumnRef}
        style={{
          gap: 'var(--bh-section-gap, 12px)',
          order:
            getCardOrder('ledgers') <= Math.min(getCardOrder('liquidity'), getCardOrder('calendar'))
              ? 2
              : 1,
        }}
        className={`${
          resolvedGridCols === '2col'
            ? cardVisibility.ledgers
              ? ''
              : 'lg:col-span-2'
            : resolvedGridCols === '3col'
            ? cardVisibility.ledgers
              ? 'lg:col-span-2'
              : 'lg:col-span-3'
            : cardVisibility.ledgers
            ? 'lg:col-span-7'
            : 'lg:col-span-12'
        } min-w-0 flex flex-col justify-between`}
      >
        {/* 2-Card Analytical Row: Financial Trial Balance + Coding Matrix */}
        {cardVisibility.liquidity && (
        <div
          data-flip-id="liquidity"
          style={{ order: getCardOrder('liquidity'), gap: 'var(--bh-section-gap, 12px)' }}
          className="grid grid-cols-1 md:grid-cols-2"
        >
          {/* Card: 7-Day Liquidity Dynamics & Trial Totals (zero duplication with Hero KPIs) */}
          <article {...cardTiltProps} className="bh-tilt-card bh-stagger-3 glass-panel card-neon-aura interactive-card rounded-[1.5rem] sm:rounded-[1.75rem] p-4 flex flex-col justify-between gap-3">
            <header className="flex items-center justify-between gap-2">
              <div>
                <h2 className="font-title text-[14px] font-extrabold text-[var(--aura-text-primary)]">
                  نوسان نقدینگی ۷ روزه
                </h2>
                <p className="text-[11px] text-[var(--aura-text-muted)] mt-0.5">
                  تفکیک روزانه ورودی و خروجی هفته جاری
                </p>
              </div>
              <button
                type="button"
                onClick={() => onNavigateTab('finance-ops')}
                className="text-[11px] font-bold text-[var(--aura-text-accent)] hover:underline cursor-pointer shrink-0"
              >
                عملیات خزانه
              </button>
            </header>

            <div className="flex items-baseline justify-between gap-2 px-3 py-2 rounded-xl bg-[var(--aura-surface-subtle)] border border-[var(--aura-divider)]">
              <span className="text-[11px] font-semibold text-[var(--aura-text-secondary)]">
                {activeLiquidityDay.day}
              </span>
              <AnimatedMoney
                value={activeLiquidityDay.amountIrr}
                formatter={(val) => formatCompactRial(val, currencyUnit)}
                className="text-sm font-black text-[var(--aura-text-success)] tabular-nums sensitive-money"
              />
            </div>

            {/* 7-Day Interactive Liquidity Bars */}
            <div
              className="grid grid-cols-7 gap-1.5 items-end h-20 touch-pan-y select-none pt-1"
              onPointerMove={(e) => {
                const rect = e.currentTarget.getBoundingClientRect();
                const rel = (rect.right - e.clientX) / rect.width;
                const idx = Math.min(6, Math.max(0, Math.floor(rel * 7)));
                if (idx !== selectedDayIdx) {
                  setSelectedDayIdx(idx);
                }
              }}
            >
              {(() => {
                const maxLiqIrr = Math.max(1, ...metrics.liquidity7Days.map((item) => item.amountIrr));
                return metrics.liquidity7Days.map((d, idx) => {
                  const active = idx === selectedDayIdx;
                  const ratio = d.amountIrr > 0 ? Math.max(0.18, Math.min(1, d.amountIrr / maxLiqIrr)) : 0.08;
                  return (
                    <button
                      key={d.day}
                      type="button"
                      onClick={() => {
                        setSelectedDayIdx(idx);
                        triggerHaptic('light');
                      }}
                      onMouseEnter={() => setSelectedDayIdx(idx)}
                      className={`relative flex flex-col items-center justify-end h-full gap-1.5 cursor-pointer rounded-lg p-1 transition-colors duration-150 ${
                        active ? 'bg-[var(--aura-surface-hover)]' : 'hover:bg-[var(--aura-surface-subtle)]'
                      }`}
                    >
                      <div className="w-full flex-1 flex items-end min-h-0">
                        <motion.span
                          initial={motionAllowed ? { scaleY: 0, opacity: 0.4 } : false}
                          animate={{ scaleY: active ? Math.min(1, ratio + 0.04) : ratio, opacity: 1 }}
                          transition={
                            motionAllowed
                              ? { ...BH_SPRING, delay: idx * 0.03 }
                              : { duration: 0 }
                          }
                          style={{ transformOrigin: 'bottom center', height: '100%' }}
                          className={`block w-full rounded-t-md rounded-b-sm transition-[background-color,box-shadow] duration-200 ${
                            active
                              ? 'bg-gradient-to-t from-[#5046E5] to-[#8C87FF] shadow-[0_0_14px_-2px_rgba(103,96,253,0.45)]'
                              : d.amountIrr === 0
                              ? 'bg-[var(--aura-divider)] opacity-60'
                              : d.tone
                          }`}
                        />
                      </div>
                      <span
                        className={`text-[10.5px] transition-colors duration-150 ${
                          active ? 'font-extrabold text-[var(--aura-text-accent)]' : 'text-[var(--aura-text-muted)]'
                        }`}
                      >
                        {d.short}
                      </span>
                    </button>
                  );
                });
              })()}
            </div>

            <button
              type="button"
              onClick={() => onNavigateTab('reports')}
              title="مشاهده تراز آزمایشی در گزارش‌ها"
              className="w-full text-start border-t border-[var(--aura-divider)] pt-2.5 grid grid-cols-2 gap-2 text-[11px] cursor-pointer hover:opacity-85 transition-opacity"
            >
              <div className="min-w-0">
                <span className="text-[var(--aura-text-muted)] block text-[10.5px]">جمع بدهکار</span>
                <AnimatedMoney
                  value={metrics.totalTrialDebitIrr}
                  formatter={(v) => formatCompactRial(v, currencyUnit)}
                  className="font-bold text-[var(--aura-text-primary)] bh-money sensitive-money"
                />
              </div>
              <div className="min-w-0 text-end">
                <span className="text-[var(--aura-text-muted)] block text-[10.5px]">جمع بستانکار</span>
                <AnimatedMoney
                  value={metrics.totalTrialCreditIrr}
                  formatter={(v) => formatCompactRial(v, currencyUnit)}
                  className="font-bold text-[var(--aura-text-primary)] bh-money sensitive-money"
                />
              </div>
            </button>
          </article>

            {/* Card 4: Chart of Accounts Matrix */}
          <article {...cardTiltProps} className="bh-tilt-card bh-stagger-4 glass-panel card-neon-aura interactive-card rounded-[1.5rem] sm:rounded-[1.75rem] p-4 flex flex-col gap-3">
            <header className="flex items-center justify-between gap-2">
              <div>
                <h2 className="font-title text-[14px] font-extrabold text-[var(--aura-text-primary)]">
                  ماتریس کدینگ حساب‌ها
                </h2>
                <p className="text-[11px] text-[var(--aura-text-muted)] mt-0.5">
                  تراکم گردش روی گروه‌های اصلی سرفصل‌ها
                </p>
              </div>
              <button
                type="button"
                onClick={() => onNavigateTab('accounts')}
                className="text-[11px] font-bold text-[var(--aura-text-accent)] hover:underline cursor-pointer shrink-0"
              >
                شجره حساب‌ها
              </button>
            </header>

            <div className="grid grid-cols-4 gap-2 flex-1 items-center">
              {metrics.matrixGroups.map((grp) => (
                <button
                  key={grp.code}
                  type="button"
                  onClick={() => onSelectAccount(grp.code, grp.title)}
                  title={`${grp.code} — ${grp.title}`}
                  className="flex flex-col gap-1.5 text-center cursor-pointer group"
                >
                  <span className="font-mono text-[11px] font-semibold text-[var(--aura-text-muted)] group-hover:text-[var(--aura-text-accent)] transition-colors">
                    {grp.code}
                  </span>
                  <div className="grid grid-cols-3 gap-0.5">
                    {grp.cells.map((val, idx) => (
                      <span
                        key={idx}
                        title={`بازه روزانه ${toPersianDigits(idx + 1)} از ۹ — شدت نسبی ${toPersianDigits(val)}٪`}
                        className={`py-1 rounded text-[10.5px] font-semibold tabular-nums transition-transform group-hover:scale-[1.03] ${
                          val >= 60
                            ? 'bg-amber-500 text-slate-950 font-bold'
                            : val >= 20
                            ? 'bg-amber-500/22 text-[var(--aura-text-warning)]'
                            : 'bg-[var(--aura-surface-subtle)] text-[var(--aura-text-muted)]'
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
        </div>
        )}

        {/* Luminous iOS-Style Jalali Maturity Heatmap Calendar */}
        {cardVisibility.calendar && (() => {
          const availableCashIrr = Math.max(
            0,
            scopedBankTxs.reduce(
              (sum, tx) => sum + (tx.type === 'واریز' ? tx.amount : -tx.amount),
              0
            )
          );
          return (
            <LuminousMaturityHeatmapCard
              dataFlipId="calendar"
              cardTiltProps={cardTiltProps}
              style={{ order: getCardOrder('calendar') }}
              className="bh-tilt-card bh-stagger-6"
              monthTitle={metrics.dueDateHeatmap.monthTitle}
              days={metrics.dueDateHeatmap.days}
              totalReceivableIrr={metrics.dueDateHeatmap.totalReceivableIrr}
              totalPayableIrr={metrics.dueDateHeatmap.totalPayableIrr}
              availableCashIrr={availableCashIrr}
              currencyUnit={currencyUnit}
              selectedDay={selectedHeatmapDay}
              onSelectDay={(day) => setSelectedHeatmapDay(day)}
              onPrevMonth={() => {
                setHeatmapYearMonth((prev) => shiftShamsiYearMonth(prev, -1));
                setSelectedHeatmapDay(null);
              }}
              onNextMonth={() => {
                setHeatmapYearMonth((prev) => shiftShamsiYearMonth(prev, 1));
                setSelectedHeatmapDay(null);
              }}
              onNavigateTab={onNavigateTab}
              onSchedulePay={handleScheduleDuePay}
            />
          );
        })()}
      </section>
      </div>
      )}
      <AnimatePresence>
      {expandedCard && (
        <ModalPortal>
        <motion.div
          role="dialog"
          aria-modal="true"
          aria-label="نمای بزرگ‌نمایی شده نمودار"
          initial={motionAllowed ? { opacity: 0 } : false}
          animate={{ opacity: 1 }}
          exit={motionAllowed ? { opacity: 0 } : undefined}
          transition={BH_TRANSITION_FAST}
          onClick={() => setExpandedCard(null)}
          className="no-print fixed inset-0 z-[115] flex items-center justify-center p-4 bg-slate-950/65 backdrop-blur-md"
        >
          <motion.div
            initial={motionAllowed ? { opacity: 0, scale: 0.94, y: 12 } : false}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={motionAllowed ? { opacity: 0, scale: 0.96, y: 8 } : undefined}
            transition={BH_SPRING}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-2xl max-h-[92dvh] overflow-y-auto rounded-[1.75rem] border border-[var(--aura-divider)] glass-panel-strong p-5 sm:p-6 shadow-2xl space-y-4"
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
        </ModalPortal>
      )}
      </AnimatePresence>
    </div>
  );
};
