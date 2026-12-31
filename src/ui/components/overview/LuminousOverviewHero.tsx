import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'motion/react';
import {
  formatCompactRial,
  normalizeDigitsToAscii,
  ROLE_OVERVIEW_FOCUS,
  toPersianDigits,
} from '../../../core/domain/accountingData';
import type { LiveOverviewMetrics, SmartRiskAlert } from '../../../core/domain/accountingCore';
import type {
  AuditLogEntry,
  BankTransaction,
  ChequeItem,
  CurrencyRate,
  CurrencyUnit,
  InventoryItem,
  InvoiceRecord,
  JournalEntry,
  NavTab,
  SimpleCashflowKind,
  UserRole,
  WarehouseMovement,
} from '../../../core/domain/types';
import { Icon } from '../Icon';
import { AnimatedMoney, BH_EASE, BH_TRANSITION_FAST, useCardGlassTilt, useMotionAllowed } from '../MotionPrimitives';
import Avatar from '@/components/ui/components-primitives-avatar';
import {
  MiniCashflowSparkline,
  type MiniSparklinePoint,
  type SparklineTone,
} from './MiniCashflowSparkline';

interface LuminousOverviewHeroProps {
  role: UserRole;
  operatorName: string;
  fiscalYear: string;
  companyName: string;
  currencyUnit: CurrencyUnit;
  metrics: LiveOverviewMetrics;
  kpiDeltas: {
    salesDeltaPct: number | null;
    postedPct: number;
    unreconciledCount: number;
  };
  riskAlerts: SmartRiskAlert[];
  journals: JournalEntry[];
  invoices: InvoiceRecord[];
  cheques: ChequeItem[];
  bankTxs: BankTransaction[];
  inventory: InventoryItem[];
  currencies: CurrencyRate[];
  movements: WarehouseMovement[];
  auditLogs: AuditLogEntry[];
  animatedJournalsCount: number;
  animatedReconcilePct: number;
  onNavigateTab: (tab: NavTab) => void;
  onSelectAccount: (code: string, title: string) => void;
  onOpenNewJournal: () => void;
  onOpenReconcile: () => void;
  onOpenQuickCashflow?: (kind?: SimpleCashflowKind) => void;
  onExpandTurnover: () => void;
  cardVisibility?: {
    riskAlerts?: boolean;
    kpis?: boolean;
    hubMap?: boolean;
  };
  cardOrder?: Array<'riskAlerts' | 'kpis' | 'ledgers' | 'hubMap' | 'liquidity' | 'calendar'>;
  secondarySection?: React.ReactNode;
  secondarySectionOrder?: number;
  interactiveTiltEnabled?: boolean;
}

interface TreasuryDeckCard {
  id: string;
  title: string;
  subtitle: string;
  badge: string;
  amountIrr: number;
  channel: string;
  statusLabel: string;
  gradientBg: string;
  textureUrl: string;
  chipTone: 'gold' | 'silver';
  accentDot: string;
  targetTab: NavTab;
}

interface UnifiedActivityRow {
  id: string;
  refCode: string;
  title: string;
  category: 'financial' | 'inventory' | 'fx';
  categoryLabel: string;
  dateStr: string;
  valueText: string;
  isPositive?: boolean;
  isNegative?: boolean;
  statusLabel: string;
  statusTone: 'success' | 'warning' | 'info' | 'danger';
  targetTab: NavTab;
  accountCode?: string;
  accountTitle?: string;
}

function getGreetingByHour(): string {
  const hr = new Date().getHours();
  if (hr < 12) return 'صبح بخیر';
  if (hr < 17) return 'عصر بخیر';
  return 'شب بخیر';
}

function sortDateKey(dateStr: string): string {
  const ascii = normalizeDigitsToAscii(dateStr || '').trim();
  const parts = ascii.split(/[/-]/).map((p) => p.padStart(2, '0'));
  if (parts.length === 3) return `${parts[0].padStart(4, '0')}/${parts[1]}/${parts[2]}`;
  return ascii;
}

function shortShamsiLabel(dateStr: string): string {
  const ascii = normalizeDigitsToAscii(dateStr || '').trim();
  const parts = ascii.split(/[/-]/);
  if (parts.length === 3) return toPersianDigits(`${parts[1]}/${parts[2]}`);
  return toPersianDigits(ascii);
}

interface KpiSummaryCardProps {
  index: number;
  label: string;
  value: number;
  icon: string;
  iconToneClass: string;
  deltaToneClass: string;
  deltaContent: React.ReactNode;
  points: MiniSparklinePoint[];
  sparklineTone: SparklineTone;
  zeroBaseline?: boolean;
  currencyUnit: CurrencyUnit;
  ariaLabel: string;
  emptyLabel?: string;
  signedScrub?: boolean;
  onClick: () => void;
}

const KpiSummaryCard: React.FC<KpiSummaryCardProps> = ({
  index,
  label,
  value,
  icon,
  iconToneClass,
  deltaToneClass,
  deltaContent,
  points,
  sparklineTone,
  zeroBaseline = false,
  currencyUnit,
  ariaLabel,
  emptyLabel,
  signedScrub = false,
  onClick,
}) => {
  const allowed = useMotionAllowed();
  const [scrubPoint, setScrubPoint] = useState<MiniSparklinePoint | null>(null);

  const handleScrub = useCallback((pt: MiniSparklinePoint | null) => {
    setScrubPoint(pt);
  }, []);

  const scrubValueTone =
    signedScrub && scrubPoint
      ? scrubPoint.value >= 0
        ? 'text-[var(--aura-text-success)]'
        : 'text-[var(--aura-text-error)]'
      : deltaToneClass;

  return (
    <motion.button
      type="button"
      onClick={onClick}
      initial={allowed ? { opacity: 0, y: 12, scale: 0.985 } : false}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      whileHover={
        allowed
          ? {
              y: -3,
              transition: { type: 'spring', stiffness: 400, damping: 28, mass: 0.8 },
            }
          : undefined
      }
      whileTap={
        allowed
          ? {
              scale: 0.985,
              y: -1,
              transition: { duration: 0.12, ease: BH_EASE },
            }
          : undefined
      }
      transition={
        allowed
          ? { duration: 0.42, delay: index * 0.055, ease: BH_EASE }
          : { duration: 0 }
      }
      className="group relative text-start flex flex-col justify-between gap-2 p-4 rounded-2xl bg-[var(--aura-surface-subtle)] hover:bg-[var(--aura-surface-hover)] border border-[var(--aura-glass-border-subtle)] hover:border-[#6760FD]/35 hover:shadow-[0_12px_28px_-12px_rgba(103,96,253,0.22)] transition-[background-color,border-color,box-shadow] duration-200 cursor-pointer min-w-0 overflow-hidden"
    >
      {/* Top Row: Label + Icon */}
      <div className="flex items-center justify-between gap-2 w-full">
        <span className="text-[11px] sm:text-[11.5px] font-semibold text-[var(--aura-text-muted)] group-hover:text-[var(--aura-text-secondary)] transition-colors truncate">
          {label}
        </span>
        <span
          className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 transition-transform duration-200 group-hover:scale-105 ${iconToneClass}`}
          aria-hidden="true"
        >
          <Icon name={icon} className="w-3.5 h-3.5" />
        </span>
      </div>

      {/* Main Value + Cross-Fading Delta / Hover Scrub Readout */}
      <div className="min-w-0 w-full">
        <div className="text-[17px] sm:text-[19px] xl:text-[21px] font-black text-[var(--aura-text-primary)] tracking-tight leading-tight tabular-nums luminous-figure sensitive-money truncate">
          <AnimatedMoney
            value={value}
            formatter={(val) => formatCompactRial(val, currencyUnit)}
          />
        </div>
        <div className="h-5 flex items-center mt-1 overflow-hidden">
          <AnimatePresence mode="wait" initial={false}>
            {scrubPoint ? (
              <motion.span
                key={`scrub-${scrubPoint.label}`}
                initial={allowed ? { opacity: 0, y: 4 } : false}
                animate={{ opacity: 1, y: 0 }}
                exit={allowed ? { opacity: 0, y: -4 } : undefined}
                transition={{ duration: 0.14, ease: BH_EASE }}
                className={`inline-flex items-center gap-1.5 text-[10.5px] font-bold tabular-nums truncate w-full sensitive-money ${scrubValueTone}`}
              >
                <span className="text-[var(--aura-text-muted)] font-semibold shrink-0">
                  {scrubPoint.label}:
                </span>
                <span dir="ltr" className="shrink-0">
                  {signedScrub && scrubPoint.value > 0 ? '+' : ''}
                  {formatCompactRial(scrubPoint.value, currencyUnit)}
                </span>
                {scrubPoint.subLabel && (
                  <span className="text-[var(--aura-text-muted)] font-medium truncate">
                    · {scrubPoint.subLabel}
                  </span>
                )}
              </motion.span>
            ) : (
              <motion.span
                key="rest"
                initial={allowed ? { opacity: 0, y: 4 } : false}
                animate={{ opacity: 1, y: 0 }}
                exit={allowed ? { opacity: 0, y: -4 } : undefined}
                transition={{ duration: 0.14, ease: BH_EASE }}
                className={`inline-flex items-center gap-1 text-[10.5px] font-bold truncate w-full ${deltaToneClass}`}
              >
                {deltaContent}
              </motion.span>
            )}
          </AnimatePresence>
        </div>
      </div>

      {/* Full-width Responsive Miniature Cashflow Chart */}
      <div className="w-full pt-1.5 mt-0.5 border-t border-[var(--aura-divider)]/70">
        <MiniCashflowSparkline
          points={points}
          tone={sparklineTone}
          zeroBaseline={zeroBaseline}
          delay={0.08 + index * 0.06}
          heightClass="h-11 sm:h-12"
          ariaLabel={ariaLabel}
          emptyLabel={emptyLabel}
          onActivePointChange={handleScrub}
        />
      </div>
    </motion.button>
  );
};

export const LuminousOverviewHero: React.FC<LuminousOverviewHeroProps> = ({
  role,
  operatorName,
  companyName,
  currencyUnit,
  metrics,
  kpiDeltas,
  riskAlerts,
  journals,
  invoices,
  cheques,
  bankTxs,
  inventory,
  currencies,
  movements,
  animatedJournalsCount,
  animatedReconcilePct,
  onNavigateTab,
  onSelectAccount,
  onOpenReconcile,
  onExpandTurnover,
  cardVisibility,
  cardOrder,
  secondarySection,
  secondarySectionOrder,
  interactiveTiltEnabled = true,
}) => {
  const showKpis = cardVisibility?.kpis !== false;
  const showRiskAlerts = cardVisibility?.riskAlerts !== false;
  const showWarehouseCards = cardVisibility?.hubMap !== false;
  const getOrder = (key: 'riskAlerts' | 'kpis' | 'ledgers' | 'hubMap' | 'liquidity' | 'calendar', fallback: number) => {
    if (!cardOrder || cardOrder.length === 0) return fallback;
    const idx = cardOrder.indexOf(key);
    return idx === -1 ? fallback : idx;
  };
  const allowed = useMotionAllowed();
  const heroTiltProps = useCardGlassTilt(!interactiveTiltEnabled, 4.2);
  const bankCardTiltProps = useCardGlassTilt(!interactiveTiltEnabled, 11);
  const [activeCardIdx, setActiveCardIdx] = useState(0);
  const [leavingCardIdx, setLeavingCardIdx] = useState<number | null>(null);
  const [leaveDir, setLeaveDir] = useState<1 | -1>(1);
  const [isDeckHovered, setIsDeckHovered] = useState(false);
  const leavingTimerRef = useRef<number | null>(null);
  const cardSurfaceRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const [feedSyncPulse, setFeedSyncPulse] = useState(false);
  const [selectedBarIdx, setSelectedBarIdx] = useState<number | null>(null);
  const [barTip, setBarTip] = useState<{ label: string; left: number; top: number } | null>(null);
  useEffect(() => {
    if (!barTip) return;
    const dismiss = () => setBarTip(null);
    window.addEventListener('scroll', dismiss, { passive: true, capture: true });
    window.addEventListener('resize', dismiss, { passive: true });
    return () => {
      window.removeEventListener('scroll', dismiss, { capture: true });
      window.removeEventListener('resize', dismiss);
    };
  }, [barTip]);
  const [activityFilter, setActivityFilter] = useState<'all' | 'financial' | 'inventory' | 'fx'>('all');
  const [activityQuery, setActivityQuery] = useState('');
  const [showAllAlerts, setShowAllAlerts] = useState(false);
  const [isMobileDeck, setIsMobileDeck] = useState(false);

  useEffect(() => {
    return () => {
      if (leavingTimerRef.current !== null) {
        window.clearTimeout(leavingTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    // Reset stale 3D tilt/glare CSS variables whenever the active front card changes
    Object.values(cardSurfaceRefs.current).forEach((el) => {
      if (!el) return;
      el.style.setProperty('--bh-rx', '0deg');
      el.style.setProperty('--bh-ry', '0deg');
      el.style.setProperty('--bh-spot-active', '0');
    });
  }, [activeCardIdx]);

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia('(max-width: 639px)');
    const sync = () => setIsMobileDeck(mq.matches);
    sync();
    mq.addEventListener?.('change', sync);
    return () => mq.removeEventListener?.('change', sync);
  }, []);

  const greeting = useMemo(() => getGreetingByHour(), []);
  const netCashflow = useMemo(
    () => metrics.cashflowModes.find((m) => m.id === 'net') ?? metrics.cashflowModes[0],
    [metrics.cashflowModes]
  );
  const inflowCashflow = useMemo(
    () => metrics.cashflowModes.find((m) => m.id === 'inflow') ?? metrics.cashflowModes[0],
    [metrics.cashflowModes]
  );

  // 4 Interactive Fanned Photorealistic Metal Bank & Treasury Cards (100% live Hesab2 data + local /assets/cards/*.webp textures)
  const treasuryDeckCards = useMemo<TreasuryDeckCard[]>(() => {
    const netAmount = netCashflow?.valueIrr ?? 0;
    const inflowAmount = inflowCashflow?.valueIrr ?? 0;
    const primaryBank = bankTxs.find((b) => b.bankName)?.bankName || `خزانه ${companyName.slice(0, 12)}`;
    const primaryRefDigits = (bankTxs[0]?.matchedDocNumber || bankTxs[0]?.id || '6782').replace(/\D/g, '').slice(-4).padStart(4, '2');
    const receivableCount = cheques.filter((c) => c.type === 'دریافتنی').length;
    const payableCount = cheques.filter((c) => c.type === 'پرداختنی').length;
    return [
      {
        id: 'treasury-main',
        title: `حساب تسویه · ${primaryBank}`,
        subtitle: `IRR •••• •••• ${primaryRefDigits}`,
        badge: 'حساب اصلی',
        amountIrr: netAmount !== 0 ? netAmount : metrics.totalTrialDebitIrr,
        channel: `${toPersianDigits(metrics.reconciledBankCount)} / ${toPersianDigits(metrics.totalBankCount)} تطبیق`,
        statusLabel: 'متصل به خزانه',
        gradientBg: 'linear-gradient(155deg, rgba(16, 20, 62, 0.56) 0%, rgba(16, 36, 78, 0.28) 48%, rgba(8, 16, 44, 0.72) 100%)',
        textureUrl: '/assets/cards/sapphire.webp',
        chipTone: 'gold',
        accentDot: '#6EE7B7',
        targetTab: 'finance-ops',
      },
      {
        id: 'receivables-open',
        title: 'مطالبات باز و فروش تاییدشده',
        subtitle: `AR •••• •••• ${String(metrics.invoicesCount).padStart(4, '0')}`,
        badge: 'دریافتنی',
        amountIrr: metrics.openReceivablesIrr > 0 ? metrics.openReceivablesIrr : inflowAmount,
        channel: `${toPersianDigits(receivableCount)} چک دریافتنی`,
        statusLabel: 'جریان وصولی',
        gradientBg: 'linear-gradient(155deg, rgba(48, 10, 18, 0.56) 0%, rgba(88, 22, 26, 0.24) 48%, rgba(30, 6, 12, 0.72) 100%)',
        textureUrl: '/assets/cards/crimson.webp',
        chipTone: 'gold',
        accentDot: '#FCD34D',
        targetTab: 'invoices',
      },
      {
        id: 'inventory-fifo',
        title: 'ارزش لایه‌ای انبار (FIFO)',
        subtitle: `WH •••• •••• ${String(inventory.length).padStart(4, '0')}`,
        badge: 'انبار مرکزی',
        amountIrr: metrics.hotspots.fifoValueIrr,
        channel: `${toPersianDigits(metrics.hotspots.fifoQty.toLocaleString('en-US'))} واحد موجودی`,
        statusLabel: metrics.hotspots.lowStockCount > 0 ? `${toPersianDigits(metrics.hotspots.lowStockCount)} قلم کمبود` : 'موجودی پایدار',
        gradientBg: 'linear-gradient(155deg, rgba(4, 34, 42, 0.56) 0%, rgba(6, 62, 58, 0.24) 48%, rgba(2, 22, 26, 0.72) 100%)',
        textureUrl: '/assets/cards/emerald.webp',
        chipTone: 'silver',
        accentDot: '#6EE7B7',
        targetTab: 'inventory',
      },
      {
        id: 'payables-balance',
        title: 'بدهی‌ها و چک‌های پرداختی',
        subtitle: `AP •••• •••• ${String(payableCount).padStart(4, '0')}`,
        badge: 'پرداختنی',
        amountIrr: metrics.openPayablesIrr,
        channel: `${toPersianDigits(metrics.hotspots.nearDueChequesCount)} سررسید نزدیک`,
        statusLabel: 'تحت پایش خزانه',
        gradientBg: 'linear-gradient(155deg, rgba(10, 12, 20, 0.56) 0%, rgba(22, 24, 42, 0.26) 48%, rgba(6, 8, 16, 0.74) 100%)',
        textureUrl: '/assets/cards/obsidian.webp',
        chipTone: 'silver',
        accentDot: '#A5B4FC',
        targetTab: 'assets',
      },
    ];
  }, [
    netCashflow,
    inflowCashflow,
    metrics,
    companyName,
    bankTxs,
    cheques,
    inventory.length,
  ]);

  const activeDeckCard = treasuryDeckCards[activeCardIdx] ?? treasuryDeckCards[0];

  const selectDeckCard = useCallback(
    (nextIdx: number, dir: 1 | -1 = 1) => {
      if (nextIdx === activeCardIdx) return;
      if (allowed) {
        setLeaveDir(dir);
        setLeavingCardIdx(activeCardIdx);
        if (leavingTimerRef.current !== null) {
          window.clearTimeout(leavingTimerRef.current);
        }
        leavingTimerRef.current = window.setTimeout(() => {
          setLeavingCardIdx(null);
          leavingTimerRef.current = null;
        }, 280);
      } else {
        setLeavingCardIdx(null);
      }
      setActiveCardIdx(nextIdx);
    },
    [activeCardIdx, allowed]
  );

  const handleCycleDeckCard = useCallback(() => {
    selectDeckCard((activeCardIdx + 1) % treasuryDeckCards.length, 1);
  }, [activeCardIdx, selectDeckCard, treasuryDeckCards.length]);

  const handlePrevDeckCard = useCallback(() => {
    selectDeckCard((activeCardIdx - 1 + treasuryDeckCards.length) % treasuryDeckCards.length, -1);
  }, [activeCardIdx, selectDeckCard, treasuryDeckCards.length]);

  // Top 4 Currencies from live Hesab2 currencies array
  const topCurrencies = useMemo(() => {
    const preferred = ['USD', 'EUR', 'AED', 'CNY'];
    const sorted = preferred
      .map((code) => currencies.find((c) => c.code === code))
      .filter((c): c is CurrencyRate => Boolean(c));
    if (sorted.length >= 4) return sorted;
    return currencies.slice(0, 4);
  }, [currencies]);

  // Live Settlement & Voucher Feed (real bankTxs + invoices + journals)
  const liveFeedItems = useMemo(() => {
    const items: Array<{
      id: string;
      title: string;
      sub: string;
      amountIrr: number;
      isInflow: boolean;
      icon: string;
      toneClass: string;
      targetTab: NavTab;
    }> = [];

    for (const tx of bankTxs.slice(0, 3)) {
      const isIn = tx.type === 'واریز';
      items.push({
        id: `tx-${tx.id}`,
        title: tx.description || tx.bankName,
        sub: `${tx.bankName} · ${toPersianDigits(tx.date)}`,
        amountIrr: tx.amount,
        isInflow: isIn,
        icon: isIn ? 'south_west' : 'local_shipping',
        toneClass: isIn
          ? 'bg-emerald-500/15 text-[var(--aura-text-success)]'
          : 'bg-amber-500/15 text-[var(--aura-text-warning)]',
        targetTab: 'finance-ops',
      });
    }

    for (const inv of invoices.slice(0, 2)) {
      const isSale = inv.invoiceType === 'sale';
      items.push({
        id: `inv-${inv.id}`,
        title: `${inv.invoiceNumber} · ${inv.partyName}`,
        sub: `${inv.status} · ${toPersianDigits(inv.date)}`,
        amountIrr: inv.amount,
        isInflow: isSale,
        icon: isSale ? 'receipt_long' : 'inventory_2',
        toneClass: isSale
          ? 'bg-[#6760FD]/15 text-[var(--aura-text-accent)]'
          : 'bg-sky-500/15 text-[var(--aura-text-info)]',
        targetTab: 'invoices',
      });
    }

    return items.slice(0, 4);
  }, [bankTxs, invoices]);

  // Real chronological series for the 4 financial summary miniature charts (zero synthetic data)
  const turnoverSeries = useMemo<MiniSparklinePoint[]>(() => {
    const fromMonths = metrics.sixMonthTurnover
      .filter((m) => m.debitM > 0 || m.creditM > 0)
      .map((m) => ({
        label: m.month,
        value: Math.round(m.debitM * 1_000_000),
        subLabel: m.creditM > 0 ? `بستانکار ${toPersianDigits(m.creditM)}M` : undefined,
      }));
    if (fromMonths.length >= 2) return fromMonths;

    const byDate = new Map<string, { label: string; value: number; count: number }>();
    for (const j of journals) {
      const key = sortDateKey(j.date);
      const amt = Math.max(j.debit, j.credit);
      if (amt <= 0) continue;
      const cur = byDate.get(key) ?? { label: shortShamsiLabel(j.date), value: 0, count: 0 };
      cur.value += amt;
      cur.count += 1;
      byDate.set(key, cur);
    }
    return [...byDate.entries()]
      .sort(([a], [b]) => a.localeCompare(b))
      .slice(-10)
      .map(([, v]) => ({
        label: v.label,
        value: v.value,
        subLabel: `${toPersianDigits(v.count)} سند`,
      }));
  }, [metrics.sixMonthTurnover, journals]);

  const cashflowSeries = useMemo<MiniSparklinePoint[]>(() => {
    const buckets = new Map<string, { label: string; inflow: number; outflow: number }>();
    const pushFlow = (dateStr: string, amount: number, isIn: boolean) => {
      if (!Number.isFinite(amount) || amount <= 0) return;
      const key = sortDateKey(dateStr);
      const cur = buckets.get(key) ?? { label: shortShamsiLabel(dateStr), inflow: 0, outflow: 0 };
      if (isIn) cur.inflow += amount;
      else cur.outflow += amount;
      buckets.set(key, cur);
    };

    for (const tx of bankTxs) {
      pushFlow(tx.date, tx.amount, tx.type === 'واریز');
    }
    for (const ch of cheques) {
      if (ch.status !== 'پاس شده') continue;
      pushFlow(ch.dueDate, ch.amount, ch.type === 'دریافتنی');
    }

    return [...buckets.entries()]
      .sort(([a], [b]) => a.localeCompare(b))
      .slice(-10)
      .map(([, b]) => ({
        label: b.label,
        value: b.inflow - b.outflow,
        subLabel:
          b.inflow > 0 && b.outflow > 0
            ? 'ورودی/خروجی'
            : b.inflow > 0
            ? 'ورودی نقد'
            : 'خروجی نقد',
      }));
  }, [bankTxs, cheques]);

  const inventorySeries = useMemo<MiniSparklinePoint[]>(() => {
    const buckets = new Map<string, { label: string; delta: number; count: number }>();
    for (const mv of movements) {
      if (mv.type === 'انتقال') continue;
      const key = sortDateKey(mv.date);
      const val = Math.max(0, mv.qty) * Math.max(0, mv.unitCost);
      const cur = buckets.get(key) ?? { label: shortShamsiLabel(mv.date), delta: 0, count: 0 };
      cur.delta += mv.type === 'ورود' ? val : -val;
      cur.count += 1;
      buckets.set(key, cur);
    }

    const sorted = [...buckets.entries()].sort(([a], [b]) => a.localeCompare(b)).slice(-10);
    if (sorted.length >= 2) {
      const totalDelta = sorted.reduce((acc, [, v]) => acc + v.delta, 0);
      let running = Math.max(0, metrics.hotspots.fifoValueIrr - totalDelta);
      return sorted.map(([, v]) => {
        running = Math.max(0, running + v.delta);
        return {
          label: v.label,
          value: running,
          subLabel: `${toPersianDigits(v.count)} حواله`,
        };
      });
    }

    const itemByDate = new Map<string, { label: string; value: number; count: number }>();
    for (const it of inventory) {
      const val =
        typeof it.totalValue === 'number' && it.totalValue > 0
          ? it.totalValue
          : it.qtyOnHand * (it.fifoUnitCost || 0);
      if (val <= 0) continue;
      const key = sortDateKey(it.lastBatchDate || it.sku);
      const cur = itemByDate.get(key) ?? {
        label: shortShamsiLabel(it.lastBatchDate || it.name.slice(0, 8)),
        value: 0,
        count: 0,
      };
      cur.value += val;
      cur.count += 1;
      itemByDate.set(key, cur);
    }
    return [...itemByDate.entries()]
      .sort(([a], [b]) => a.localeCompare(b))
      .slice(-10)
      .map(([, v]) => ({
        label: v.label,
        value: v.value,
        subLabel: `${toPersianDigits(v.count)} قلم`,
      }));
  }, [movements, inventory, metrics.hotspots.fifoValueIrr]);

  const pendingSeries = useMemo<MiniSparklinePoint[]>(() => {
    const buckets = new Map<string, { label: string; value: number; count: number }>();
    const addPending = (dateStr: string, amount: number) => {
      if (!Number.isFinite(amount) || amount <= 0) return;
      const key = sortDateKey(dateStr);
      const cur = buckets.get(key) ?? { label: shortShamsiLabel(dateStr), value: 0, count: 0 };
      cur.value += amount;
      cur.count += 1;
      buckets.set(key, cur);
    };

    for (const j of journals) {
      if (j.status !== 'پیش‌نویس') continue;
      addPending(j.date, Math.max(j.debit, j.credit));
    }
    for (const b of bankTxs) {
      if (b.reconciled) continue;
      addPending(b.date, b.amount);
    }

    return [...buckets.entries()]
      .sort(([a], [b]) => a.localeCompare(b))
      .slice(-10)
      .map(([, v]) => ({
        label: v.label,
        value: v.value,
        subLabel: `${toPersianDigits(v.count)} مورد`,
      }));
  }, [journals, bankTxs]);

  // Pending / Draft amount estimate
  const pendingAmountIrr = useMemo(() => {
    const draftSum = journals
      .filter((j) => j.status === 'پیش‌نویس')
      .reduce((acc, j) => acc + Math.max(j.debit, j.credit), 0);
    const unreconciledSum = bankTxs
      .filter((b) => !b.reconciled)
      .reduce((acc, b) => acc + b.amount, 0);
    return draftSum + unreconciledSum;
  }, [journals, bankTxs]);

  // 6-Month P&L / Turnover chart data
  const maxTurnoverM = Math.max(
    1,
    ...metrics.sixMonthTurnover.flatMap((pt) => [pt.debitM, pt.creditM])
  );

  // Arc Gauge stroke offset (viewBox 200x115, r=80 semi-circle length = 251.3)
  const clampedGaugePct = Math.max(0, Math.min(100, animatedReconcilePct));
  const gaugeArcLength = 251.3;
  const gaugeDashOffset = Math.round(gaugeArcLength - (clampedGaugePct / 100) * gaugeArcLength);

  // Top 3 Critical / Active Inventory Cards
  const topInventoryCards = useMemo(() => {
    const ranked = [...inventory].sort((a, b) => {
      const ratioA = a.reorderPoint > 0 ? a.qtyOnHand / a.reorderPoint : 999;
      const ratioB = b.reorderPoint > 0 ? b.qtyOnHand / b.reorderPoint : 999;
      return ratioA - ratioB;
    });
    return ranked.slice(0, 3);
  }, [inventory]);

  // Unified Ledger / Activities Rows
  const unifiedRows = useMemo<UnifiedActivityRow[]>(() => {
    const rows: UnifiedActivityRow[] = [];

    for (const inv of invoices) {
      const isFx = inv.currencyCode && inv.currencyCode !== 'IRR';
      const isSale = inv.invoiceType === 'sale';
      rows.push({
        id: `u-inv-${inv.id}`,
        refCode: inv.invoiceNumber,
        title: `${isSale ? 'فروش' : 'خرید / برگشتی'} · ${inv.partyName}`,
        category: isFx ? 'fx' : 'financial',
        categoryLabel: isFx ? `ارزی (${inv.currencyCode})` : isSale ? 'فروش و درآمد' : 'تامین و خرید',
        dateStr: toPersianDigits(inv.date),
        valueText: `${isSale ? '+' : '-'}${formatCompactRial(inv.amount, currencyUnit)}`,
        isPositive: isSale,
        isNegative: !isSale,
        statusLabel: inv.status,
        statusTone:
          inv.status === 'تسویه شده' || inv.status === 'تایید شده'
            ? 'success'
            : inv.status === 'نیازمند اقدام' || inv.status === 'ابطال‌شده'
            ? 'danger'
            : 'info',
        targetTab: 'invoices',
      });
    }

    for (const mv of movements) {
      rows.push({
        id: `u-mv-${mv.id}`,
        refCode: mv.referenceDoc || mv.sku,
        title: `${mv.warehouse} · ${mv.itemName}`,
        category: 'inventory',
        categoryLabel: mv.type === 'ورود' ? 'رسید انبار' : mv.type === 'انتقال' ? 'انتقال بین انبار' : 'حواله خروج',
        dateStr: toPersianDigits(mv.date),
        valueText: `${toPersianDigits(mv.qty.toLocaleString('en-US'))} واحد`,
        statusLabel: mv.type === 'ورود' ? 'پایدار' : 'ثبت حواله',
        statusTone: mv.type === 'ورود' ? 'success' : 'warning',
        targetTab: 'inventory',
      });
    }

    for (const j of journals.slice(0, 8)) {
      rows.push({
        id: `u-j-${j.id}`,
        refCode: j.docNumber,
        title: j.description || j.accountName,
        category: 'financial',
        categoryLabel: j.accountName,
        dateStr: toPersianDigits(j.date),
        valueText: formatCompactRial(Math.max(j.debit, j.credit), currencyUnit),
        statusLabel: j.status,
        statusTone: j.status === 'قطعی' ? 'success' : 'warning',
        targetTab: 'ledger',
        accountCode: j.accountCode,
        accountTitle: j.accountName,
      });
    }

    const q = activityQuery.trim().toLowerCase();
    return rows
      .filter((r) => activityFilter === 'all' || r.category === activityFilter)
      .filter(
        (r) =>
          !q ||
          r.title.toLowerCase().includes(q) ||
          r.refCode.toLowerCase().includes(q) ||
          r.categoryLabel.toLowerCase().includes(q)
      )
      .slice(0, 7);
  }, [invoices, movements, journals, currencyUnit, activityFilter, activityQuery]);

  const topAlert = riskAlerts[0] ?? null;

  return (
    <div style={{ gap: 'var(--bh-section-gap, 12px)' }} className="flex flex-col">
      {/* Greeting Header (clean, uncluttered typography) */}
      <header style={{ order: -2 }} className="relative z-20 flex flex-col sm:flex-row sm:items-end justify-between gap-2.5">
        <div aria-hidden="true" className="aura-section-glow aura-glow-indigo w-80 h-32 -top-10 right-4" />
        <div aria-hidden="true" className="aura-section-glow aura-glow-cyan w-72 h-32 -top-10 left-4" />
        <div className="relative z-10 space-y-1">
          <h1 className="text-2xl sm:text-[30px] font-black text-[var(--aura-text-primary)] tracking-tight leading-snug">
            {greeting}، {operatorName}
          </h1>
          <p className="text-xs sm:text-[13px] font-medium text-[var(--aura-text-muted)]">
            {ROLE_OVERVIEW_FOCUS[role].badge} · {companyName}
          </p>
        </div>
      </header>

      {/* HERO ROW: 7-col Stacked Treasury Cards + 5-col Live Settlement & FX */}
      <section style={{ order: -1, gap: 'var(--bh-section-gap, 12px)' }} className="relative grid grid-cols-1 lg:grid-cols-12">
        <div aria-hidden="true" className="aura-section-glow aura-glow-indigo w-96 h-96 -top-16 right-4" />
        <div aria-hidden="true" className="aura-section-glow aura-glow-cyan w-80 h-80 -bottom-16 left-8" />
        {/* 7-col Interactive Stacked Fanned Treasury Deck */}
        <article className="relative z-10 lg:col-span-7 glass-panel card-neon-aura interactive-card rounded-[1.5rem] sm:rounded-[1.75rem] p-4 flex flex-col justify-between min-h-[320px] sm:min-h-[372px] overflow-x-clip bg-gradient-to-br from-[#6760FD]/12 via-transparent to-[#4CB8DA]/18">
          <div
            aria-hidden="true"
            className="absolute -top-24 -left-24 w-96 h-96 rounded-full pointer-events-none"
            style={{ background: 'radial-gradient(closest-side, rgba(103,96,253,0.26), rgba(103,96,253,0.08) 55%, transparent 100%)' }}
          />
          <div
            aria-hidden="true"
            className="absolute -bottom-24 right-0 w-80 h-80 rounded-full pointer-events-none"
            style={{ background: 'radial-gradient(closest-side, rgba(76,184,218,0.28), rgba(76,184,218,0.08) 55%, transparent 100%)' }}
          />
          <div className="relative z-10 flex items-start justify-between gap-3">
            <div>
              <h2 className="text-[15px] sm:text-base font-extrabold text-[var(--aura-text-primary)]">
                کارت‌های بانکی، نقدینگی و وضعیت حساب‌ها
              </h2>
              <p className="text-[11px] sm:text-xs text-[var(--aura-text-muted)] mt-0.5">
                برای جابجایی و مشاهده موجودی واقعی هر بخش روی کارت کلیک کنید
              </p>
            </div>
            <div className="flex items-center gap-1.5 pt-1" role="tablist" aria-label="انتخاب کارت خزانه">
              {treasuryDeckCards.map((c, idx) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => selectDeckCard(idx)}
                  aria-label={c.title}
                  className={`h-2 rounded-full transition-[width,background-color] duration-200 cursor-pointer ${
                    idx === activeCardIdx
                      ? 'w-6 bg-[#6760FD] shadow-sm'
                      : 'w-2 bg-[var(--aura-divider)] hover:bg-[#4CB8DA]/60'
                  }`}
                />
              ))}
            </div>
          </div>

          <div
            onClick={handleCycleDeckCard}
            onMouseEnter={() => setIsDeckHovered(true)}
            onMouseLeave={() => setIsDeckHovered(false)}
            className="relative flex-1 flex items-center justify-center my-4 min-h-[196px] sm:min-h-[232px] payer-card-stage select-none cursor-pointer"
          >
            {treasuryDeckCards.map((card, idx) => {
              const offset = (idx - activeCardIdx + treasuryDeckCards.length) % treasuryDeckCards.length;
              const isFront = offset === 0;
              const isLeaving = leavingCardIdx === idx && !isFront && allowed;
              const fanBoost = isDeckHovered && !isMobileDeck ? 14 : 0;
              const tx = isMobileDeck ? -(offset * 16 - 12) : -(offset * (28 + fanBoost * 0.65) - 22);
              const ty = isMobileDeck ? offset * 8 : offset * (isDeckHovered ? 13 : 10);
              const scale = 1 - offset * (isDeckHovered ? 0.045 : 0.055);
              const rotate = isMobileDeck
                ? -(offset * 1.8 - 0.8)
                : -(offset * (isDeckHovered ? 3.4 : 2.2) - (isDeckHovered ? 1.4 : 1));
              const restingOpacity = isFront ? 1 : offset === 1 ? 0.93 : offset === 2 ? 0.82 : 0.68;
              const cardStyle: React.CSSProperties = {
                color: '#FFFFFF',
                zIndex: isLeaving ? treasuryDeckCards.length + 2 : treasuryDeckCards.length - offset,
              };

              const isGoldChip = card.chipTone === 'gold';

              return (
                <motion.div
                  key={card.id}
                  data-offset={offset}
                  style={cardStyle}
                  initial={false}
                  animate={
                    isLeaving
                      ? {
                          x: leaveDir * (isMobileDeck ? 112 : 168),
                          y: -24,
                          scale: 0.92,
                          rotateZ: leaveDir * 9,
                          rotateY: leaveDir * -16,
                          opacity: 0,
                        }
                      : {
                          x: tx,
                          y: ty,
                          scale,
                          rotateZ: rotate,
                          rotateY: 0,
                          opacity: restingOpacity,
                        }
                  }
                  whileHover={
                    allowed && !isLeaving
                      ? {
                          x: isFront ? tx : tx - 10,
                          y: isFront ? ty - 8 : ty - 16,
                          scale: scale + (isFront ? 0.025 : 0.035),
                          rotateZ: isFront ? 0 : rotate * 0.4,
                          opacity: isFront ? 1 : Math.min(0.98, restingOpacity + 0.14),
                          transition: { type: 'spring', stiffness: 380, damping: 24 },
                        }
                      : undefined
                  }
                  whileTap={allowed ? { scale: scale * 0.972, y: ty - 2 } : undefined}
                  transition={
                    allowed
                      ? isLeaving
                        ? { duration: 0.28, ease: BH_EASE }
                        : { type: 'spring', stiffness: 260, damping: 24, mass: 0.82 }
                      : { duration: 0 }
                  }
                  onClick={(e) => {
                    e.stopPropagation();
                    if (!isFront) {
                      selectDeckCard(idx, 1);
                    } else {
                      handleCycleDeckCard();
                    }
                  }}
                  className={`payer-card ${
                    isFront ? 'is-front' : ''
                  } w-[264px] sm:w-[356px] h-[168px] sm:h-[206px] rounded-[18px] sm:rounded-[22px]`}
                >
                  <div
                    ref={(el) => {
                      cardSurfaceRefs.current[card.id] = el;
                    }}
                    {...(isFront && interactiveTiltEnabled ? bankCardTiltProps : {})}
                    className={`payer-card-tilt-surface w-full h-full rounded-[inherit] p-4 border flex flex-col justify-between text-white overflow-hidden bg-slate-900 ${
                      isFront ? 'border-white/42' : 'border-white/22'
                    }`}
                  >
                    {/* Local photorealistic brushed-metal card texture */}
                    <img
                      src={card.textureUrl}
                      alt=""
                      aria-hidden="true"
                      loading="eager"
                      decoding="async"
                      fetchPriority={isFront ? 'high' : 'low'}
                      className="absolute inset-0 w-full h-full object-cover object-center pointer-events-none select-none"
                    />
                    {/* Legibility scrim & satin bevel overlay */}
                    <div
                      aria-hidden="true"
                      className="absolute inset-0 pointer-events-none"
                      style={{ background: card.gradientBg }}
                    />
                    {/* Fine engraved guilloché security wave curves */}
                    <svg
                      viewBox="0 0 360 210"
                      preserveAspectRatio="none"
                      aria-hidden="true"
                      className="absolute inset-0 w-full h-full pointer-events-none opacity-[0.16]"
                    >
                      <g fill="none" stroke="rgba(255,255,255,0.65)" strokeWidth="0.9">
                        <path d="M-20,165 C60,110 150,205 245,140 C300,102 335,128 380,96" />
                        <path d="M-20,178 C68,122 158,216 254,152 C308,116 340,138 380,108" />
                        <path d="M-20,191 C76,134 166,226 262,164 C316,128 346,148 380,120" />
                        <path d="M-20,152 C52,98 142,194 236,128 C292,90 328,116 380,84" />
                        <circle cx="296" cy="54" r="56" strokeDasharray="3 5" opacity="0.55" />
                        <circle cx="296" cy="54" r="78" strokeDasharray="2 7" opacity="0.35" />
                      </g>
                    </svg>
                    {/* Physical specular light sweep across anodized metal */}
                    <div
                      aria-hidden="true"
                      className="absolute inset-0 pointer-events-none"
                      style={{
                        background:
                          'linear-gradient(125deg, rgba(255,255,255,0.24) 0%, rgba(255,255,255,0.05) 30%, transparent 48%, rgba(255,255,255,0.03) 78%, rgba(255,255,255,0.14) 100%)',
                      }}
                    />
                    {/* Gentle idle shimmer sweep, holographic foil & anodized rim */}
                    {isFront && <div aria-hidden="true" className="payer-card-sheen" />}
                    {isFront && <div aria-hidden="true" className="payer-card-holo" />}
                    {isFront && <div aria-hidden="true" className="payer-card-glare" />}
                    <div aria-hidden="true" className="payer-card-rim" />

                  {/* Top Row: Bank Title + Chip & Badge */}
                  <div className={`relative z-10 flex items-start justify-between gap-2 transition-opacity duration-200 ${isFront ? 'opacity-100' : 'opacity-80'}`}>
                    <div className="min-w-0">
                      <span className="text-[11px] sm:text-xs font-extrabold text-white block truncate [text-shadow:0_1px_2px_rgba(0,0,0,0.65)]">
                        {card.title}
                      </span>
                      <div className={`flex items-center gap-2 mt-1.5 transition-opacity duration-200 ${isFront ? 'opacity-100' : 'opacity-0'}`}>
                        {/* Realistic Beveled EMV Smart Chip */}
                        <svg
                          viewBox="0 0 42 30"
                          className="w-8 h-[22px] sm:w-9 sm:h-[25px] shrink-0 drop-shadow-[0_1px_2px_rgba(0,0,0,0.55)]"
                          aria-hidden="true"
                        >
                          <defs>
                            <linearGradient id={`chipGrad-${card.id}`} x1="0%" y1="0%" x2="100%" y2="100%">
                              {isGoldChip ? (
                                <>
                                  <stop offset="0%" stopColor="#FDE68A" />
                                  <stop offset="45%" stopColor="#D4A449" />
                                  <stop offset="100%" stopColor="#9A6F22" />
                                </>
                              ) : (
                                <>
                                  <stop offset="0%" stopColor="#F1F5F9" />
                                  <stop offset="48%" stopColor="#CBD5E1" />
                                  <stop offset="100%" stopColor="#64748B" />
                                </>
                              )}
                            </linearGradient>
                          </defs>
                          <rect
                            x="1"
                            y="1"
                            width="40"
                            height="28"
                            rx="5"
                            fill={`url(#chipGrad-${card.id})`}
                            stroke="rgba(255,255,255,0.45)"
                            strokeWidth="1"
                          />
                          <path
                            d="M1 11 H14 V19 H1 M41 11 H28 V19 H41 M14 1 V29 M28 1 V29 M14 15 H28"
                            stroke="rgba(30,25,18,0.42)"
                            strokeWidth="1.2"
                            fill="none"
                          />
                          <rect
                            x="14"
                            y="10"
                            width="14"
                            height="10"
                            rx="2.5"
                            fill="none"
                            stroke="rgba(255,255,255,0.38)"
                            strokeWidth="0.9"
                          />
                        </svg>
                        {/* Contactless NFC wave mark */}
                        <svg
                          viewBox="0 0 24 24"
                          className="w-4 h-4 sm:w-[18px] sm:h-[18px] text-white/80 shrink-0 drop-shadow-[0_1px_1px_rgba(0,0,0,0.4)]"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="2"
                          strokeLinecap="round"
                          aria-hidden="true"
                        >
                          <path d="M8.5 14.5a4 4 0 0 1 0-5" />
                          <path d="M12 16.5a7 7 0 0 1 0-9" />
                          <path d="M15.5 18.5a10 10 0 0 1 0-13" />
                        </svg>
                      </div>
                    </div>

                    <div className="flex flex-col items-end gap-1.5 shrink-0">
                      <span className="px-2 sm:px-2.5 py-0.5 rounded-full bg-black/45 text-white border border-white/28 text-[9.5px] sm:text-[10px] font-bold whitespace-nowrap shadow-sm">
                        {card.badge}
                      </span>
                      {/* Subtle interlocking dual-ring network emblem */}
                      <span className="inline-flex items-center opacity-90" aria-hidden="true">
                        <span className="w-4 h-4 rounded-full bg-white/40 border border-white/45" />
                        <span className="w-4 h-4 rounded-full bg-white/24 border border-white/40 -ms-2" />
                      </span>
                    </div>
                  </div>

                  {/* Middle Row: Embossed Card Number & Real Available Balance */}
                  <div className={`relative z-10 flex items-end justify-between gap-2 transition-opacity duration-200 ${isFront ? 'opacity-100' : 'opacity-0 pointer-events-none'}`}>
                    <div className="min-w-0">
                      <span className="text-[10px] sm:text-[10.5px] font-medium text-white/85 block mb-0.5 [text-shadow:0_1px_2px_rgba(0,0,0,0.6)]">
                        موجودی در دسترس
                      </span>
                      <div className="text-[19px] sm:text-[23px] font-black tracking-tight tabular-nums text-white sensitive-money payer-card-embossed leading-tight">
                        <AnimatedMoney
                          value={card.amountIrr}
                          formatter={(val) => formatCompactRial(val, currencyUnit)}
                        />
                      </div>
                    </div>
                    <span
                      className="text-[10.5px] sm:text-[11.5px] font-mono font-bold text-white/95 tracking-[0.14em] shrink-0 payer-card-embossed"
                      dir="ltr"
                    >
                      {card.subtitle}
                    </span>
                  </div>

                  {/* Bottom Row: Live Connection & Channel */}
                  <div className={`relative z-10 flex items-center justify-between text-[10px] sm:text-[11px] font-semibold text-white/95 pt-1.5 border-t border-white/20 transition-opacity duration-200 ${isFront ? 'opacity-100' : 'opacity-0 pointer-events-none'}`}>
                    <span className="flex items-center gap-1.5 truncate [text-shadow:0_1px_2px_rgba(0,0,0,0.6)]">
                      <span
                        className="w-1.5 h-1.5 sm:w-2 sm:h-2 rounded-full animate-pulse shrink-0 shadow-[0_0_8px_rgba(110,231,183,0.9)]"
                        style={{ backgroundColor: card.accentDot }}
                      />
                      {card.statusLabel}
                    </span>
                    <span className="font-mono whitespace-nowrap opacity-90 [text-shadow:0_1px_2px_rgba(0,0,0,0.6)]">
                      {card.channel}
                    </span>
                  </div>
                  </div>
                </motion.div>
              );
            })}
          </div>

          <div className="relative z-10 flex items-center justify-between gap-2 pt-3 border-t border-[var(--aura-divider)] text-xs">
            <button
              type="button"
              onClick={() => onNavigateTab(activeDeckCard.targetTab)}
              className="inline-flex items-center gap-2 font-bold text-[var(--aura-text-primary)] hover:text-[var(--aura-text-accent)] truncate cursor-pointer transition-colors min-w-0"
            >
              <span className="truncate">{activeDeckCard.title}</span>
              <Icon name="chevron_left" className="w-3.5 h-3.5 shrink-0 opacity-70" />
            </button>
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => onNavigateTab(activeDeckCard.targetTab)}
                className="hidden sm:inline-flex items-center gap-1 px-3 py-2 rounded-full bg-[#6760FD]/12 hover:bg-[#6760FD]/20 text-[var(--aura-text-accent)] font-bold text-[11px] cursor-pointer transition-colors shrink-0"
              >
                <span>مشاهده بخش</span>
              </button>
              <motion.button
                type="button"
                whileTap={allowed ? { scale: 0.92 } : undefined}
                transition={BH_TRANSITION_FAST}
                onClick={(e) => {
                  e.stopPropagation();
                  handlePrevDeckCard();
                }}
                aria-label="کارت قبلی"
                title="کارت قبلی"
                className="inline-flex items-center justify-center w-8 h-8 rounded-full bg-[var(--aura-surface-subtle)] hover:bg-[var(--aura-surface-hover)] border border-[var(--aura-glass-border-subtle)] text-[var(--aura-text-primary)] cursor-pointer transition-colors shrink-0"
              >
                <Icon name="chevron_right" className="w-4 h-4" />
              </motion.button>
              <motion.button
                type="button"
                whileTap={allowed ? { scale: 0.94 } : undefined}
                transition={BH_TRANSITION_FAST}
                onClick={(e) => {
                  e.stopPropagation();
                  handleCycleDeckCard();
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-[var(--aura-surface-subtle)] hover:bg-[var(--aura-surface-hover)] border border-[var(--aura-glass-border-subtle)] text-[var(--aura-text-primary)] font-bold text-[11px] cursor-pointer transition-colors shrink-0"
              >
                <Icon name="chevron_left" className="w-3.5 h-3.5" />
                <span>کارت بعدی</span>
              </motion.button>
            </div>
          </div>
        </article>

        {/* 5-col Live Settlement & FX Reference Feed */}
        <article {...heroTiltProps} className="bh-tilt-card relative z-10 lg:col-span-5 glass-panel card-neon-aura interactive-card rounded-[1.5rem] sm:rounded-[1.75rem] p-4 flex flex-col justify-between">
          <div className="flex items-center justify-between gap-2 mb-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-9 h-9 rounded-full bg-[#4CB8DA]/15 text-[var(--aura-text-info)] flex items-center justify-center shrink-0">
                <Icon name="currency_exchange" className="w-[18px] h-[18px]" />
              </div>
              <div className="min-w-0">
                <h2 className="text-sm sm:text-base font-extrabold text-[var(--aura-text-primary)] truncate">
                  رصد زنده تسویه و نرخ مرجع ارز
                </h2>
                <p className="text-[11px] text-[var(--aura-text-muted)] truncate">
                  تراکنش‌های بانکی، فاکتورها و نرخ تسعیر لحظه‌ای
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                setFeedSyncPulse(true);
                window.setTimeout(() => setFeedSyncPulse(false), 550);
                onOpenReconcile();
              }}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full bg-gradient-to-tr from-[#3525CD] to-[#6760FD] hover:brightness-110 text-white text-[11px] font-bold shadow-sm transition-[transform,opacity] cursor-pointer shrink-0"
            >
              <Icon name="sync" className={`w-3.5 h-3.5 ${feedSyncPulse ? 'animate-spin' : ''}`} />
              <span>تطبیق</span>
            </button>
          </div>

          {/* 4-column FX Strip (live CurrencyRate props — centered Stitch layout with crisp currency dots) */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 mb-3">
            {topCurrencies.map((fx) => {
              const dotColor =
                fx.code === 'USD'
                  ? 'bg-sky-500'
                  : fx.code === 'EUR'
                  ? 'bg-[#6760FD]'
                  : fx.code === 'AED'
                  ? 'bg-emerald-500'
                  : 'bg-rose-500';
              return (
                <button
                  key={fx.code}
                  type="button"
                  onClick={() => onNavigateTab('currencies')}
                  className="interactive-subcard text-center rounded-xl bg-[var(--aura-surface-subtle)] hover:bg-[var(--aura-surface-hover)] border border-[var(--aura-glass-border-subtle)] shadow-[inset_0_1px_0_rgba(255,255,255,0.45)] p-2 cursor-pointer flex flex-col items-center justify-center"
                >
                  <span className="inline-flex items-center gap-1 text-[10.5px] font-bold text-[var(--aura-text-muted)]">
                    <span className={`w-1.5 h-1.5 rounded-full ${dotColor}`} aria-hidden="true" />
                    {fx.code}
                  </span>
                  <span className="font-mono text-[11.5px] font-bold text-[var(--aura-text-primary)] tabular-nums luminous-figure mt-0.5 truncate max-w-full">
                    {toPersianDigits(
                      (currencyUnit === 'IRT' ? Math.round(fx.rateToIrr / 10) : fx.rateToIrr).toLocaleString('en-US')
                    )}
                  </span>
                  <span className="text-[9.5px] text-[var(--aura-text-muted)]">
                    {currencyUnit === 'IRT' ? 'تومان' : 'ریال'}
                  </span>
                </button>
              );
            })}
          </div>

          {/* Live Settlement Feed List */}
          <div className="space-y-2 max-h-[260px] overflow-y-auto pl-0.5 flex-1 flex flex-col justify-center">
            {liveFeedItems.length === 0 ? (
              <div className="rounded-xl bg-[var(--aura-surface-subtle)] border border-[var(--aura-glass-border-subtle)] p-4 text-center text-xs text-[var(--aura-text-muted)]">
                هنوز تراکنش یا فاکتوری ثبت نشده است. اولین سند را ثبت کنید.
              </div>
            ) : (
              liveFeedItems.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onNavigateTab(item.targetTab)}
                  className="feed-item-new interactive-subcard w-full text-start flex items-center justify-between gap-2.5 p-2.5 rounded-xl bg-[var(--aura-surface-subtle)] hover:bg-[var(--aura-surface-hover)] border border-[var(--aura-glass-border-subtle)] cursor-pointer"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${item.toneClass}`}>
                      <Icon name={item.icon} className="w-4 h-4" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-[var(--aura-text-primary)] truncate">
                        {item.title}
                      </p>
                      <p className="text-[10.5px] text-[var(--aura-text-muted)] truncate">
                        {item.sub}
                      </p>
                    </div>
                  </div>
                  <span
                    className={`text-xs font-black tabular-nums whitespace-nowrap sensitive-money ${
                      item.isInflow ? 'text-[var(--aura-text-success)]' : 'text-[var(--aura-text-primary)]'
                    }`}
                  >
                    {item.isInflow ? '+' : '-'}
                    {formatCompactRial(item.amountIrr, currencyUnit)}
                  </span>
                </button>
              ))
            )}
          </div>
        </article>
      </section>

      {/* UNIFIED 4-KPI GLASS STRIP (2x2 mobile / 4-col desktop — animated real miniature cashflow charts) */}
      {showKpis && (
      <div style={{ order: getOrder('kpis', 1) }} className="relative">
        <div aria-hidden="true" className="aura-section-glow aura-glow-mint w-72 h-36 -top-6 right-4" />
        <div aria-hidden="true" className="aura-section-glow aura-glow-indigo w-72 h-36 -bottom-6 left-4" />
        <section
          aria-label="خلاصه وضعیت مالی"
          className="relative z-10 glass-panel rounded-[1.5rem] sm:rounded-[1.75rem] p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3"
        >
          {/* KPI 1: Total Trial / Treasury Volume */}
          <KpiSummaryCard
            index={0}
            label="تراز گردش مالی کل"
            value={metrics.totalTrialDebitIrr}
            icon="account_balance"
            iconToneClass="bg-[#6760FD]/14 text-[var(--aura-text-accent)]"
            deltaToneClass="text-[var(--aura-text-success)]"
            deltaContent={
              <>
                <Icon name="trending_up" className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">
                  {kpiDeltas.salesDeltaPct !== null ? (
                    `${kpiDeltas.salesDeltaPct >= 0 ? '+' : ''}${toPersianDigits(kpiDeltas.salesDeltaPct)}٪ ماه جاری`
                  ) : (
                    <AnimatedMoney
                      value={animatedJournalsCount}
                      durationMs={380}
                      formatter={(val) => `${toPersianDigits(val)} سند ثبت‌شده`}
                    />
                  )}
                </span>
              </>
            }
            points={turnoverSeries}
            sparklineTone="accent"
            currencyUnit={currencyUnit}
            ariaLabel="نمودار مینیاتوری گردش مالی کل"
            emptyLabel="بدون سند ثبت‌شده"
            onClick={() => onNavigateTab('ledger')}
          />

          {/* KPI 2: Net Cashflow with zero-baseline positive/negative miniature chart */}
          <KpiSummaryCard
            index={1}
            label="جریان نقدی خالص"
            value={netCashflow?.valueIrr ?? 0}
            icon="swap_vert"
            iconToneClass={
              (netCashflow?.valueIrr ?? 0) >= 0
                ? 'bg-emerald-500/14 text-[var(--aura-text-success)]'
                : 'bg-rose-500/14 text-[var(--aura-text-error)]'
            }
            deltaToneClass={
              (netCashflow?.valueIrr ?? 0) >= 0
                ? 'text-[var(--aura-text-success)]'
                : 'text-[var(--aura-text-error)]'
            }
            deltaContent={
              <>
                <Icon
                  name={(netCashflow?.valueIrr ?? 0) >= 0 ? 'check_circle' : 'trending_down'}
                  className="w-3.5 h-3.5 shrink-0"
                />
                <span className="truncate">
                  {toPersianDigits(metrics.reconciledBankCount)} تراکنش تطبیق‌یافته
                </span>
              </>
            }
            points={cashflowSeries}
            sparklineTone="cashflow"
            zeroBaseline
            signedScrub
            currencyUnit={currencyUnit}
            ariaLabel="نمودار مینیاتوری گردش نقدی ورودی و خروجی"
            emptyLabel="بدون تراکنش نقدی"
            onClick={() => onNavigateTab('finance-ops')}
          />

          {/* KPI 3: FIFO Inventory Value */}
          <KpiSummaryCard
            index={2}
            label="ارزش موجودی انبار (FIFO)"
            value={metrics.hotspots.fifoValueIrr}
            icon="inventory_2"
            iconToneClass="bg-sky-500/14 text-[var(--aura-text-info)]"
            deltaToneClass="text-[var(--aura-text-info)]"
            deltaContent={
              <>
                <Icon name="warehouse" className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">
                  {toPersianDigits(metrics.hotspots.fifoQty.toLocaleString('en-US'))} واحد در انبار
                </span>
              </>
            }
            points={inventorySeries}
            sparklineTone="cyan"
            currencyUnit={currencyUnit}
            ariaLabel="نمودار مینیاتوری روند ارزش موجودی انبار"
            emptyLabel="بدون حواله انبار"
            onClick={() => onNavigateTab('inventory')}
          />

          {/* KPI 4: Pending Approvals & Unreconciled */}
          <KpiSummaryCard
            index={3}
            label="پیش‌نویس و در انتظار تطبیق"
            value={pendingAmountIrr}
            icon="pending_actions"
            iconToneClass="bg-amber-500/14 text-[var(--aura-text-warning)]"
            deltaToneClass="text-[var(--aura-text-warning)]"
            deltaContent={
              <>
                <Icon name="warning" className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">
                  {toPersianDigits(metrics.draftJournalsCount + kpiDeltas.unreconciledCount)} مورد در صف تایید
                </span>
              </>
            }
            points={pendingSeries}
            sparklineTone="amber"
            currencyUnit={currencyUnit}
            ariaLabel="نمودار مینیاتوری اسناد پیش‌نویس و در انتظار تطبیق"
            emptyLabel="صف تطبیق خالی است"
            onClick={() => onNavigateTab('audit')}
          />
        </section>
      </div>
      )}

      {/* ANALYTICS ROW: 6-col 6-Month P&L Chart + 3-col Arc Gauge + 3-col Aura AI Insight */}
      <section style={{ order: getOrder('riskAlerts', 0), gap: 'var(--bh-section-gap, 12px)' }} className="relative grid grid-cols-1 md:grid-cols-2 lg:grid-cols-12">
          <div aria-hidden="true" className="aura-section-glow aura-glow-indigo w-96 h-80 -top-12 right-4" />
          <div aria-hidden="true" className="aura-section-glow aura-glow-mint w-72 h-72 -bottom-6 left-1/2 -translate-x-1/2" />
          <div aria-hidden="true" className="aura-section-glow aura-glow-cyan w-80 h-80 -top-12 left-4" />
          {/* 6-col Interactive 6-Month Turnover Chart (expands to 9-col if Risk Radar is hidden) */}
          <article {...heroTiltProps} className={`bh-tilt-card relative z-10 hover:z-30 focus-within:z-30 md:col-span-2 ${showRiskAlerts ? 'lg:col-span-6' : 'lg:col-span-9'} glass-panel card-neon-aura interactive-card rounded-[1.5rem] sm:rounded-[1.75rem] p-4 flex flex-col justify-between`}>
            <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
              <div>
                <h2 className="text-sm sm:text-base font-extrabold text-[var(--aura-text-primary)]">
                  روند ۶ ماهه گردش مالی و فروش ({currencyUnit === 'IRT' ? 'تومان' : 'ریال'})
                </h2>
                <p className="text-[11px] text-[var(--aura-text-muted)]">
                  برای مشاهده جزئیات هر ماه روی ستون‌ها حرکت کنید یا کلیک نمایید
                </p>
              </div>
              <div className="flex items-center gap-3 text-[11px] font-bold">
                <span className="flex items-center gap-1.5 text-[var(--aura-text-secondary)]">
                  <span className="w-2.5 h-2.5 rounded-full bg-[#6760FD]" /> بدهکار
                </span>
                <span className="flex items-center gap-1.5 text-[var(--aura-text-secondary)]">
                  <span className="w-2.5 h-2.5 rounded-full bg-[#4CB8DA]" /> بستانکار
                </span>
                <span className="flex items-center gap-1.5 text-[var(--aura-text-secondary)]">
                  <span className="w-2.5 h-2.5 rounded-full bg-[#0D9488]" /> تراز خالص
                </span>
                <button
                  type="button"
                  onClick={() => onNavigateTab('reports')}
                  className="text-[11px] font-bold text-[var(--aura-text-accent)] hover:underline cursor-pointer whitespace-nowrap"
                >
                  گزارش‌ها
                </button>
                <button
                  type="button"
                  onClick={onExpandTurnover}
                  aria-label="بزرگ‌نمایی نمودار"
                  title="بزرگ‌نمایی نمودار"
                  className="w-7 h-7 rounded-full bg-[var(--aura-surface-subtle)] hover:bg-[var(--aura-surface-hover)] border border-[var(--aura-divider)] inline-flex items-center justify-center cursor-pointer text-[var(--aura-text-muted)] hover:text-[var(--aura-text-primary)]"
                >
                  <Icon name="open_in_full" className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            <div className="relative h-[168px] sm:h-[205px] flex items-end justify-between gap-2 sm:gap-4 pt-12 pb-1">
              {metrics.sixMonthTurnover.map((pt, idx) => {
                const debPct = Math.max(14, Math.round((pt.debitM / maxTurnoverM) * 100));
                const credPct = Math.max(12, Math.round((pt.creditM / maxTurnoverM) * 100));
                const netM = Math.max(8, Math.round(Math.abs(pt.debitM - pt.creditM) + Math.min(pt.debitM, pt.creditM) * 0.45));
                const netPct = Math.max(10, Math.min(96, Math.round((netM / maxTurnoverM) * 100)));
                const isSelected = selectedBarIdx === idx;
                const barLabel = `بدهکار: ${toPersianDigits(pt.debitM)}M · بستانکار: ${toPersianDigits(pt.creditM)}M`;
                const showBarTip = (el: HTMLElement | null) => {
                  if (!el || typeof window === 'undefined') return;
                  const r = el.getBoundingClientRect();
                  const left = Math.max(96, Math.min(window.innerWidth - 96, r.left + r.width / 2));
                  const top = Math.max(44, r.top - 8);
                  setBarTip({ label: barLabel, left, top });
                };
                return (
                  <div
                    key={pt.month}
                    onClick={(e) => {
                      const next = isSelected ? null : idx;
                      setSelectedBarIdx(next);
                      if (next === null) setBarTip(null);
                      else showBarTip(e.currentTarget);
                    }}
                    onMouseEnter={(e) => showBarTip(e.currentTarget)}
                    onMouseLeave={() => {
                      if (!isSelected) setBarTip(null);
                    }}
                    className={`bar-group relative flex-1 flex flex-col items-center h-full justify-end ${
                      isSelected ? 'is-selected' : ''
                    }`}
                  >
                    <div className="flex items-end gap-1 sm:gap-1.5 w-full justify-center flex-1 min-h-0">
                      <div
                        className="bar-col w-3.5 sm:w-4 rounded-t-full bg-gradient-to-t from-[#6760FD] to-[#A5B4FC] luminous-spark"
                        style={{ height: `${debPct}%` }}
                      />
                      <div
                        className="bar-col w-3.5 sm:w-4 rounded-t-full bg-gradient-to-t from-[#0EA5E9] to-[#7DD3FC] luminous-spark"
                        style={{ height: `${credPct}%` }}
                      />
                      <div
                        className="bar-col w-3 sm:w-3.5 rounded-t-full bg-gradient-to-t from-[#0D9488] to-[#6EE7B7] luminous-spark"
                        style={{ height: `${netPct}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
            {barTip &&
              typeof document !== 'undefined' &&
              createPortal(
                <div
                  role="tooltip"
                  dir="rtl"
                  style={{
                    position: 'fixed',
                    left: `${Math.round(barTip.left)}px`,
                    top: `${Math.round(barTip.top)}px`,
                    transform: 'translate(-50%, -100%)',
                    zIndex: 'var(--bh-z-tooltip, 1500)',
                    background: 'var(--aura-tooltip-bg)',
                    color: 'var(--aura-tooltip-fg)',
                  }}
                  className="pointer-events-none no-print text-[10px] font-bold px-2.5 py-1.5 rounded-lg whitespace-nowrap shadow-xl"
                >
                  {barTip.label}
                </div>,
                document.body
              )}

            <div className="grid grid-cols-6 gap-2 text-center text-[11px] sm:text-xs font-bold text-[var(--aura-text-muted)] pt-3">
              {metrics.sixMonthTurnover.map((pt, idx) => (
                <button
                  key={pt.month}
                  type="button"
                  onClick={() => setSelectedBarIdx(selectedBarIdx === idx ? null : idx)}
                  className={`cursor-pointer transition-colors ${
                    selectedBarIdx === idx
                      ? 'text-[var(--aura-text-accent)] font-black'
                      : 'hover:text-[var(--aura-text-primary)]'
                  }`}
                >
                  {pt.month}
                </button>
              ))}
            </div>
          </article>

          {/* 3-col Reconciliation & Posting Health Arc Gauge */}
          <article {...heroTiltProps} className={`bh-tilt-card relative z-10 ${showRiskAlerts ? 'md:col-span-1' : 'md:col-span-2'} lg:col-span-3 glass-panel card-neon-aura interactive-card rounded-[1.5rem] sm:rounded-[1.75rem] p-4 flex flex-col justify-between items-center text-center`}>
            <div className="w-full flex items-center justify-between gap-2">
              <h2 className="text-sm sm:text-base font-extrabold text-[var(--aura-text-primary)]">
                شاخص سلامت تطبیق
              </h2>
              <span className="px-2 py-0.5 rounded-full bg-emerald-500/15 text-[var(--aura-text-success)] text-[10px] font-bold">
                {metrics.isTrialBalanced ? 'تراز متعادل' : 'در حال پایش'}
              </span>
            </div>

            <div className="relative w-44 h-28 flex items-end justify-center my-2">
              <svg className="w-full h-full overflow-visible luminous-spark" viewBox="0 0 200 115">
                <defs>
                  <linearGradient id="bhArcGrad" x1="0%" y1="0%" x2="100%" y2="0%">
                    <stop offset="0%" stopColor="#6760FD" />
                    <stop offset="55%" stopColor="#4CB8DA" />
                    <stop offset="100%" stopColor="#6EE7B7" />
                  </linearGradient>
                </defs>
                <path
                  d="M 20 100 A 80 80 0 0 1 180 100"
                  fill="none"
                  stroke="var(--aura-divider)"
                  strokeWidth="16"
                  strokeLinecap="round"
                />
                <path
                  d="M 20 100 A 80 80 0 0 1 180 100"
                  fill="none"
                  stroke="url(#bhArcGrad)"
                  strokeWidth="16"
                  strokeLinecap="round"
                  strokeDasharray={gaugeArcLength}
                  strokeDashoffset={gaugeDashOffset}
                  style={{ transition: 'stroke-dashoffset 0.7s cubic-bezier(0.22, 1, 0.36, 1)' }}
                />
              </svg>
              <div className="absolute bottom-2 flex flex-col items-center">
                <span className="text-3xl font-black text-[var(--aura-text-primary)] tracking-tight tabular-nums luminous-figure-light">
                  <AnimatedMoney
                    value={animatedReconcilePct}
                    durationMs={380}
                    formatter={(val) => `${toPersianDigits(val)}٪`}
                  />
                </span>
                <span className="text-[11px] font-bold text-[var(--aura-text-success)]">
                  {toPersianDigits(kpiDeltas.postedPct)}٪ اسناد قطعی
                </span>
              </div>
            </div>

            <div className="w-full grid grid-cols-2 gap-2 pt-3 border-t border-[var(--aura-divider)] text-xs">
              <button
                type="button"
                onClick={() => onNavigateTab('ledger')}
                className="text-start rounded-xl bg-[var(--aura-surface-subtle)] hover:bg-[var(--aura-surface-hover)] border border-[var(--aura-divider)] p-2.5 cursor-pointer transition-colors"
              >
                <span className="text-[10px] text-[var(--aura-text-muted)] block">اسناد قطعی</span>
                <span className="font-black text-[var(--aura-text-primary)] tabular-nums">
                  {toPersianDigits(metrics.postedJournalsCount)} از {toPersianDigits(metrics.totalJournalsCount)}
                </span>
              </button>
              <button
                type="button"
                onClick={onOpenReconcile}
                className="text-start rounded-xl bg-[var(--aura-surface-subtle)] hover:bg-[var(--aura-surface-hover)] border border-[var(--aura-divider)] p-2.5 cursor-pointer transition-colors"
              >
                <span className="text-[10px] text-[var(--aura-text-muted)] block">حساب بانکی فعال</span>
                <span className="font-black text-[var(--aura-text-primary)] tabular-nums">
                  {toPersianDigits(metrics.activeBankAccountsCount)} بانک متصل
                </span>
              </button>
            </div>
          </article>

          {/* 3-col Aura AI Insight & Risk Radar */}
          {showRiskAlerts && (
          <article {...heroTiltProps} className="bh-tilt-card relative z-10 md:col-span-1 lg:col-span-3 glass-panel-strong card-neon-aura interactive-card rounded-[1.5rem] sm:rounded-[1.75rem] p-4 flex flex-col justify-between bg-gradient-to-b from-[#6760FD]/16 via-[#6760FD]/4 to-[#4CB8DA]/14">
            <div>
              <div className="flex items-center justify-between gap-2 mb-3">
                <div className="inline-flex items-center gap-2">
                  <Avatar size="sm" color="indigo" shape="circle" interactive={false} decorative className="size-7" />
                  <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[#3525CD]/15 text-[var(--aura-text-accent)] text-[10.5px] font-black">
                    <Icon name="auto_awesome" className="w-3.5 h-3.5" />
                    پایش هوشمند اورا
                  </span>
                </div>
                {riskAlerts.length > 1 && (
                  <button
                    type="button"
                    onClick={() => setShowAllAlerts((v) => !v)}
                    className="text-[10.5px] font-bold text-[var(--aura-text-accent)] hover:underline cursor-pointer"
                  >
                    {showAllAlerts ? 'خلاصه' : `${toPersianDigits(riskAlerts.length)} هشدار`}
                  </button>
                )}
              </div>

              {topAlert ? (
                <div className="space-y-2">
                  <h3 className="text-sm font-black text-[var(--aura-text-primary)] leading-snug">
                    {topAlert.title}
                  </h3>
                  <p className="text-xs text-[var(--aura-text-secondary)] leading-relaxed">
                    {topAlert.detail}
                  </p>
                  {showAllAlerts && riskAlerts.length > 1 && (
                    <div className="space-y-1.5 pt-1 max-h-24 overflow-y-auto">
                      {riskAlerts.slice(1).map((al) => (
                        <button
                          key={al.id}
                          type="button"
                          onClick={() => onNavigateTab(al.targetTab)}
                          className="w-full text-start p-2 rounded-xl bg-[var(--aura-surface-subtle)] hover:bg-[var(--aura-surface-hover)] border border-[var(--aura-divider)] text-[11px] font-semibold text-[var(--aura-text-primary)] cursor-pointer"
                        >
                          {al.title}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              ) : (
                <div className="space-y-2">
                  <h3 className="text-sm font-black text-[var(--aura-text-primary)] leading-snug">
                    وضعیت کل سیستم و تراز متعادل است
                  </h3>
                  <p className="text-xs text-[var(--aura-text-secondary)] leading-relaxed">
                    هیچ مغایرت بانکی بحرانی، چک برگشتی یا کسری موجودی فوری در انبار مشاهده نشد.
                  </p>
                </div>
              )}
            </div>

            <div className="space-y-2.5 pt-3 border-t border-[var(--aura-divider)] mt-3">
              <button
                type="button"
                onClick={() => onNavigateTab('inventory')}
                className="w-full flex items-center justify-between text-xs p-2.5 rounded-xl bg-[var(--aura-surface-subtle)] hover:bg-[var(--aura-surface-hover)] border border-[var(--aura-divider)] cursor-pointer transition-colors"
              >
                <span className="text-[var(--aura-text-secondary)] font-semibold">کمبود / آستانه انبار</span>
                <span className="font-black text-[var(--aura-text-warning)] tabular-nums">
                  {toPersianDigits(metrics.hotspots.lowStockCount)} قلم
                </span>
              </button>
              <button
                type="button"
                onClick={() => onNavigateTab('assets')}
                className="w-full flex items-center justify-between text-xs p-2.5 rounded-xl bg-[var(--aura-surface-subtle)] hover:bg-[var(--aura-surface-hover)] border border-[var(--aura-divider)] cursor-pointer transition-colors"
              >
                <span className="text-[var(--aura-text-secondary)] font-semibold">چک‌های نزدیک سررسید</span>
                <span className="font-black text-[var(--aura-text-success)] tabular-nums">
                  {toPersianDigits(metrics.hotspots.nearDueChequesCount)} فقره
                </span>
              </button>
              <button
                type="button"
                onClick={() => onNavigateTab(topAlert ? topAlert.targetTab : 'audit')}
                className="w-full py-2.5 rounded-full bg-gradient-to-l from-[#3525CD] to-[#6760FD] text-white text-xs font-extrabold shadow-lg shadow-[#3525CD]/30 hover:brightness-110 transition-[transform,opacity] cursor-pointer flex items-center justify-center gap-1.5"
              >
                <Icon name="bolt" className="w-4 h-4" />
                <span>{topAlert ? 'بررسی و اقدام فوری' : 'بررسی گزارش حسابرسی'}</span>
              </button>
            </div>
          </article>
          )}
        </section>

      {/* 3-COLUMN CLEAN GLASS WAREHOUSE INVENTORY CARDS (Authentic ERP design, matching Aura theme) */}
      {showWarehouseCards && (
      <section style={{ order: getOrder('hubMap', 3), gap: 'var(--bh-section-gap, 12px)' }} aria-label="وضعیت انبار مرکزی" className="grid grid-cols-1 md:grid-cols-3">
        {topInventoryCards.length === 0 ? (
          <article
            onClick={() => onNavigateTab('inventory')}
            className="md:col-span-3 glass-panel interactive-card rounded-[1.5rem] p-4 flex flex-wrap items-center justify-between gap-4 cursor-pointer"
          >
            <div className="flex items-center gap-3.5 min-w-0">
              <span className="w-11 h-11 rounded-2xl bg-[var(--aura-surface-subtle)] border border-[var(--aura-glass-border-subtle)] text-[var(--aura-text-info)] flex items-center justify-center shrink-0">
                <Icon name="inventory_2" className="w-5 h-5" />
              </span>
              <div className="min-w-0">
                <h3 className="text-sm sm:text-[15px] font-extrabold text-[var(--aura-text-primary)]">
                  انبار مرکزی آماده تعریف کالا و لات‌های FIFO
                </h3>
                <p className="text-xs text-[var(--aura-text-muted)] mt-0.5">
                  با ثبت اولین قلم کالا، موجودی سالن‌ها و وضعیت نقطه سفارش در این بخش نمایش داده می‌شود.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onNavigateTab('inventory');
              }}
              className="px-4 py-2 rounded-full bg-[var(--aura-rail-active-bg)] text-[var(--aura-rail-active-fg)] text-xs font-bold cursor-pointer shrink-0 transition-opacity hover:opacity-90"
            >
              مدیریت انبار
            </button>
          </article>
        ) : (
          topInventoryCards.map((item) => {
            const isCritical = item.qtyOnHand <= item.reorderPoint;
            const isMedium = !isCritical && item.qtyOnHand <= item.reorderPoint * 1.6;
            const maxRef = Math.max(item.reorderPoint * 3, item.qtyOnHand, 100);
            const pct = Math.max(8, Math.min(100, Math.round((item.qtyOnHand / maxRef) * 100)));
            const reorderPct = Math.max(10, Math.min(90, Math.round((item.reorderPoint / maxRef) * 100)));

            const statusLabel = isCritical ? 'نیاز به سفارش' : isMedium ? 'در حال مصرف' : 'موجودی پایدار';
            const statusTextClass = isCritical
              ? 'text-[var(--aura-text-warning)]'
              : isMedium
              ? 'text-[var(--aura-text-info)]'
              : 'text-[var(--aura-text-success)]';
            const iconBoxClass = isCritical
              ? 'bg-amber-500/12 text-[var(--aura-text-warning)] border-amber-500/25'
              : isMedium
              ? 'bg-sky-500/12 text-[var(--aura-text-info)] border-sky-500/25'
              : 'bg-emerald-500/12 text-[var(--aura-text-success)] border-emerald-500/25';
            const barClass = isCritical
              ? 'bg-gradient-to-l from-amber-500 to-amber-300'
              : isMedium
              ? 'bg-gradient-to-l from-sky-500 to-indigo-400'
              : 'bg-gradient-to-l from-emerald-500 to-teal-300';

            const fifoTotalIrr =
              typeof item.totalValue === 'number' && item.totalValue > 0
                ? item.totalValue
                : item.qtyOnHand * (item.fifoUnitCost || 0);

            const stockRatioPct =
              item.reorderPoint > 0
                ? Math.round((item.qtyOnHand / item.reorderPoint) * 100)
                : 100;

            return (
              <motion.article
                key={item.id}
                {...heroTiltProps}
                whileHover={allowed ? { y: -3 } : undefined}
                whileTap={allowed ? { scale: 0.99 } : undefined}
                transition={allowed ? { type: 'spring', stiffness: 360, damping: 28 } : { duration: 0 }}
                onClick={() => onNavigateTab('inventory')}
                className="bh-tilt-card glass-panel interactive-card rounded-[1.5rem] p-4 flex flex-col justify-between gap-4 cursor-pointer min-w-0"
              >
                {/* Top Row: Clean product icon, title, unboxed warehouse · SKU metadata */}
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <span className={`w-10 h-10 rounded-xl border flex items-center justify-center shrink-0 ${iconBoxClass}`}>
                      <Icon
                        name={isCritical ? 'warning' : 'inventory_2'}
                        className="w-[18px] h-[18px]"
                        aria-hidden="true"
                      />
                    </span>
                    <div className="min-w-0">
                      <h3 className="text-[13.5px] sm:text-sm font-extrabold text-[var(--aura-text-primary)] truncate">
                        {item.name}
                      </h3>
                      <div className="flex items-center gap-1.5 text-[11px] text-[var(--aura-text-muted)] mt-0.5 truncate">
                        <span className="truncate">{item.warehouse || 'انبار مرکزی'}</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono text-[10.5px]" dir="ltr">{item.sku}</span>
                      </div>
                    </div>
                  </div>
                  <span className={`text-[10.5px] font-bold whitespace-nowrap shrink-0 ${statusTextClass}`}>
                    {statusLabel}
                  </span>
                </div>

                {/* Middle Row: Primary Stock Quantity & FIFO Valuation */}
                <div className="flex items-baseline justify-between gap-3 pt-1">
                  <div className="min-w-0">
                    <span className="text-[10.5px] font-medium text-[var(--aura-text-muted)] block mb-0.5">
                      موجودی در دسترس
                    </span>
                    <div className="text-xl sm:text-[22px] font-black tracking-tight tabular-nums text-[var(--aura-text-primary)] leading-tight">
                      {toPersianDigits(item.qtyOnHand.toLocaleString('en-US'))}{' '}
                      <span className="text-xs font-semibold text-[var(--aura-text-muted)]">{item.unit || 'واحد'}</span>
                    </div>
                  </div>
                  <div className="text-end shrink-0">
                    <span className="text-[10.5px] font-medium text-[var(--aura-text-muted)] block mb-0.5">
                      ارزش FIFO
                    </span>
                    <span className="text-xs sm:text-[13px] font-bold tabular-nums text-[var(--aura-text-secondary)] sensitive-money">
                      {formatCompactRial(fifoTotalIrr, currencyUnit)}
                    </span>
                  </div>
                </div>

                {/* Bottom Row: Clean Linear Stock Gauge with Reorder Threshold Marker */}
                <div className="pt-3 border-t border-[var(--aura-divider)] space-y-1.5">
                  <div className="relative w-full h-1.5 rounded-full bg-[var(--aura-surface-subtle)] overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-[width] duration-500 ease-out ${barClass}`}
                      style={{ width: `${pct}%` }}
                    />
                    <span
                      aria-hidden="true"
                      title={`آستانه سفارش: ${toPersianDigits(item.reorderPoint)}`}
                      style={{ right: `${reorderPct}%` }}
                      className="absolute top-0 bottom-0 w-[2px] bg-[var(--aura-text-primary)] opacity-55"
                    />
                  </div>
                  <div className="flex items-center justify-between text-[10.5px] text-[var(--aura-text-muted)]">
                    <span className="tabular-nums">
                      آستانه سفارش: <strong className="text-[var(--aura-text-secondary)]">{toPersianDigits(item.reorderPoint.toLocaleString('en-US'))}</strong>
                    </span>
                    <span className={`font-bold tabular-nums ${statusTextClass}`}>
                      {toPersianDigits(stockRatioPct)}٪ از حداقل
                    </span>
                  </div>
                </div>
              </motion.article>
            );
          })
        )}
      </section>
      )}

      {/* Secondary Overview Modules when ordered natively inside vertical mobile/tablet flow */}
      {secondarySection}

      {/* UNIFIED ACTIVITIES & LEDGER TABLE */}
      <div style={{ order: secondarySectionOrder ?? 99 }} className="relative">
        <div aria-hidden="true" className="aura-section-glow aura-glow-indigo w-96 h-64 -top-10 right-4" />
        <div aria-hidden="true" className="aura-section-glow aura-glow-cyan w-80 h-56 -bottom-10 left-4" />
      <section className="relative z-10 glass-panel card-neon-aura rounded-[1.5rem] sm:rounded-[1.75rem] p-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 mb-4">
          <div>
            <h2 className="text-base font-extrabold text-[var(--aura-text-primary)]">
              فعالیت‌ها و دفتر کل مالی و انبار
            </h2>
            <p className="text-[11px] text-[var(--aura-text-muted)]">
              اسناد حسابداری، فاکتورهای فروش و حواله‌های انبار با جستجوی زنده
            </p>
          </div>
          <div className="flex flex-col-reverse sm:flex-row sm:items-center gap-2 w-full md:w-auto">
            <div className="grid grid-cols-4 sm:flex items-center gap-1 p-1 rounded-full bg-[var(--aura-surface-subtle)] border border-[var(--aura-glass-border-subtle)] text-xs font-bold w-full sm:w-auto">
              {(
                [
                  { id: 'all', label: 'همه' },
                  { id: 'financial', label: 'مالی' },
                  { id: 'inventory', label: 'انبار' },
                  { id: 'fx', label: 'ارزی' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActivityFilter(tab.id)}
                  className={`px-3 py-1.5 sm:py-1 rounded-full transition-colors cursor-pointer whitespace-nowrap ${
                    activityFilter === tab.id
                      ? 'bg-[var(--aura-rail-active-bg)] text-[var(--aura-rail-active-fg)] shadow-sm'
                      : 'text-[var(--aura-text-secondary)] hover:text-[var(--aura-text-primary)]'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
            <div className="relative w-full sm:w-auto">
              <Icon
                name="search"
                className="w-4 h-4 text-[var(--aura-text-muted)] absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none"
              />
              <input
                type="text"
                value={activityQuery}
                onChange={(e) => setActivityQuery(e.target.value)}
                placeholder="جستجوی کد سند، طرف‌حساب یا کالا..."
                className="pr-9 pl-4 py-2 sm:py-1.5 rounded-full bg-[var(--aura-surface-subtle)] border border-[var(--aura-glass-border-subtle)] text-xs text-[var(--aura-text-primary)] placeholder:text-[var(--aura-text-muted)] focus:outline-none focus:ring-2 focus:ring-[#6760FD]/40 w-full sm:w-56"
              />
            </div>
          </div>
        </div>

        {unifiedRows.length === 0 ? (
          <div className="py-8 text-center text-xs text-[var(--aura-text-muted)]">
            رکوردی با فیلتر یا عبارت جستجوی فعلی یافت نشد.
          </div>
        ) : (
          <>
            {/* Desktop Table */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-right border-collapse">
                <thead>
                  <tr className="border-b border-[var(--aura-divider)] text-[11px] font-bold text-[var(--aura-text-muted)]">
                    <th className="py-3 px-3">کد مرجع</th>
                    <th className="py-3 px-3">شرح / سرفصل</th>
                    <th className="py-3 px-3">دسته‌بندی</th>
                    <th className="py-3 px-3">تاریخ</th>
                    <th className="py-3 px-3">مبلغ / مقدار</th>
                    <th className="py-3 px-3 text-left">وضعیت</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--aura-divider)] text-xs font-semibold">
                  {unifiedRows.map((row) => {
                    const pillTone =
                      row.statusTone === 'success'
                        ? 'bg-emerald-500/15 text-[var(--aura-text-success)]'
                        : row.statusTone === 'warning'
                        ? 'bg-amber-500/15 text-[var(--aura-text-warning)]'
                        : row.statusTone === 'danger'
                        ? 'bg-rose-500/15 text-[var(--aura-text-error)]'
                        : 'bg-[#6760FD]/15 text-[var(--aura-text-accent)]';
                    return (
                      <tr
                        key={row.id}
                        onClick={() => {
                          if (row.accountCode && row.accountTitle) {
                            onSelectAccount(row.accountCode, row.accountTitle);
                          } else {
                            onNavigateTab(row.targetTab);
                          }
                        }}
                        className="hover:bg-[var(--aura-surface-hover)] transition-colors cursor-pointer"
                      >
                        <td className="py-3 px-3 font-mono text-[var(--aura-text-accent)] whitespace-nowrap">
                          {row.refCode}
                        </td>
                        <td className="py-3 px-3 font-bold text-[var(--aura-text-primary)] max-w-[260px] truncate">
                          {row.title}
                        </td>
                        <td className="py-3 px-3 text-[var(--aura-text-secondary)] max-w-[180px] truncate">
                          {row.categoryLabel}
                        </td>
                        <td className="py-3 px-3 text-[var(--aura-text-muted)] tabular-nums whitespace-nowrap">
                          {row.dateStr}
                        </td>
                        <td
                          className={`py-3 px-3 font-black tabular-nums whitespace-nowrap sensitive-money ${
                            row.isPositive
                              ? 'text-[var(--aura-text-success)]'
                              : row.isNegative
                              ? 'text-[var(--aura-text-error)]'
                              : 'text-[var(--aura-text-primary)]'
                          }`}
                        >
                          {row.valueText}
                        </td>
                        <td className="py-3 px-3 text-left whitespace-nowrap">
                          <span className={`px-2.5 py-1 rounded-full text-[10px] font-bold ${pillTone}`}>
                            {row.statusLabel}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Mobile Card List (matching Stitch rounded tinted subcards) */}
            <div className="md:hidden flex flex-col gap-2">
              {unifiedRows.map((row) => {
                const pillTone =
                  row.statusTone === 'success'
                    ? 'bg-emerald-500/15 text-[var(--aura-text-success)]'
                    : row.statusTone === 'warning'
                    ? 'bg-amber-500/15 text-[var(--aura-text-warning)]'
                    : row.statusTone === 'danger'
                    ? 'bg-rose-500/15 text-[var(--aura-text-error)]'
                    : 'bg-[#6760FD]/15 text-[var(--aura-text-accent)]';
                return (
                  <button
                    key={row.id}
                    type="button"
                    onClick={() => {
                      if (row.accountCode && row.accountTitle) {
                        onSelectAccount(row.accountCode, row.accountTitle);
                      } else {
                        onNavigateTab(row.targetTab);
                      }
                    }}
                    className="interactive-subcard w-full text-start p-3 rounded-xl bg-[var(--aura-surface-subtle)] border border-[var(--aura-glass-border-subtle)] flex items-center justify-between gap-2 cursor-pointer"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-[11px] font-bold text-[var(--aura-text-accent)]" dir="ltr">
                          {row.refCode}
                        </span>
                        <span className="text-[10.5px] text-[var(--aura-text-muted)]">{row.dateStr}</span>
                      </div>
                      <p className="text-xs font-extrabold text-[var(--aura-text-primary)] truncate mt-0.5">
                        {row.title}
                      </p>
                    </div>
                    <div className="flex flex-col items-end gap-1 shrink-0">
                      <span
                        className={`text-xs font-black tabular-nums sensitive-money ${
                          row.isPositive
                            ? 'text-[var(--aura-text-success)]'
                            : row.isNegative
                            ? 'text-[var(--aura-text-error)]'
                            : 'text-[var(--aura-text-primary)]'
                        }`}
                      >
                        {row.valueText}
                      </span>
                      <span className={`px-2 py-0.5 rounded-full text-[9.5px] font-bold ${pillTone}`}>
                        {row.statusLabel}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          </>
        )}
      </section>
      </div>

    </div>
  );
};
