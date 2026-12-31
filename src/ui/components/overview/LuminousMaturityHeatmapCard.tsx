import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Icon } from '../Icon';
import type { LiveDueDateHeatmapDay, LiveDueDateHeatmapItem } from '../../../core/domain/accountingCore';
import { formatCompactRial, toPersianDigits } from '../../../core/domain/accountingData';
import type { CurrencyUnit, NavTab } from '../../../core/domain/types';

type HeatmapFilter = 'all' | 'receivable' | 'payable' | 'cheque';

const FILTER_OPTIONS: { id: HeatmapFilter; label: string }[] = [
  { id: 'all', label: 'همه' },
  { id: 'receivable', label: 'دریافتنی' },
  { id: 'payable', label: 'پرداختنی' },
  { id: 'cheque', label: 'چک صیادی' },
];

const WEEKDAYS = ['ش', 'ی', 'د', 'س', 'چ', 'پ', 'ج'];

const LEVEL_LABELS: Record<0 | 1 | 2 | 3 | 4, string> = {
  0: 'بدون سررسید',
  1: 'ترافیک سبک',
  2: 'ترافیک متعادل',
  3: 'هشدار تراکم',
  4: 'اوج سررسید',
};

const LEVEL_DOTS: Record<0 | 1 | 2 | 3 | 4, string> = {
  0: 'bg-slate-400',
  1: 'bg-emerald-500',
  2: 'bg-cyan-400',
  3: 'bg-amber-500',
  4: 'bg-rose-600',
};

function matchesFilter(item: LiveDueDateHeatmapItem, filter: HeatmapFilter): boolean {
  if (filter === 'all') return true;
  if (filter === 'cheque') return item.kind === 'cheque';
  return item.direction === filter;
}

function getItemToneClass(item: LiveDueDateHeatmapItem): string {
  if (item.status === 'پاس شده' || item.status === 'تسویه شده' || item.status === 'تامین شده') {
    return 'text-[var(--lhm-text-success)]';
  }
  if (item.status === 'برگشتی' || item.status === 'سررسید گذشته' || item.direction === 'payable') {
    return 'text-[var(--lhm-text-error)]';
  }
  return item.direction === 'receivable' ? 'text-[var(--lhm-text-success)]' : 'text-[var(--lhm-text-accent)]';
}

function getItemIconMeta(item: LiveDueDateHeatmapItem): { icon: string; bg: string } {
  if (item.kind === 'cheque') {
    return {
      icon: 'payments',
      bg: 'bg-cyan-500/18 text-[var(--lhm-text-accent)]',
    };
  }
  return item.direction === 'receivable'
    ? {
        icon: 'account_balance',
        bg: 'bg-emerald-500/18 text-[var(--lhm-text-success)]',
      }
    : {
        icon: 'receipt_long',
        bg: 'bg-amber-500/18 text-[var(--lhm-text-warning)]',
      };
}

function splitCompactAmount(formatted: string): { value: string; unit: string } {
  const trimmed = formatted.trim();
  const idx = trimmed.indexOf(' ');
  if (idx === -1) return { value: trimmed, unit: '' };
  return {
    value: trimmed.slice(0, idx),
    unit: trimmed.slice(idx + 1),
  };
}

interface LuminousMaturityHeatmapCardProps {
  monthTitle: string;
  days: LiveDueDateHeatmapDay[];
  totalReceivableIrr: number;
  totalPayableIrr: number;
  availableCashIrr: number;
  currencyUnit: CurrencyUnit;
  selectedDay: number | null;
  onSelectDay: (day: number) => void;
  onPrevMonth: () => void;
  onNextMonth: () => void;
  onNavigateTab: (tab: NavTab) => void;
  onSchedulePay?: (dateStr: string, items: LiveDueDateHeatmapItem[]) => void;
  className?: string;
  style?: React.CSSProperties;
  dataFlipId?: string;
  cardTiltProps?: React.HTMLAttributes<HTMLElement>;
}

export const LuminousMaturityHeatmapCard: React.FC<LuminousMaturityHeatmapCardProps> = ({
  monthTitle,
  days,
  totalReceivableIrr,
  totalPayableIrr,
  availableCashIrr,
  currencyUnit,
  selectedDay,
  onSelectDay,
  onPrevMonth,
  onNextMonth,
  onNavigateTab,
  onSchedulePay,
  className = '',
  style,
  dataFlipId,
  cardTiltProps,
}) => {
  const [activeFilter, setActiveFilter] = useState<HeatmapFilter>('all');
  const [rippleState, setRippleState] = useState<{ day: number; seq: number } | null>(null);
  const [toastText, setToastText] = useState<string | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  const trackRef = useRef<HTMLDivElement>(null);
  const thumbRef = useRef<HTMLSpanElement>(null);
  const tabRefs = useRef<Record<HeatmapFilter, HTMLButtonElement | null>>({
    all: null,
    receivable: null,
    payable: null,
    cheque: null,
  });

  const positionThumb = useCallback(() => {
    const thumb = thumbRef.current;
    const btn = tabRefs.current[activeFilter];
    if (!thumb || !btn) return;
    thumb.style.width = `${btn.offsetWidth}px`;
    thumb.style.transform = `translateX(${btn.offsetLeft}px)`;
  }, [activeFilter]);

  useLayoutEffect(() => {
    positionThumb();
  }, [positionThumb]);

  useEffect(() => {
    const onResize = () => positionThumb();
    window.addEventListener('resize', onResize);
    const fontsReady = document.fonts?.ready;
    if (fontsReady) {
      fontsReady.then(() => positionThumb()).catch(() => undefined);
    }
    const ro =
      typeof ResizeObserver !== 'undefined' && trackRef.current
        ? new ResizeObserver(() => positionThumb())
        : null;
    if (ro && trackRef.current) ro.observe(trackRef.current);
    return () => {
      window.removeEventListener('resize', onResize);
      ro?.disconnect();
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
      }
    };
  }, [positionThumb]);

  const computed = useMemo(() => {
    const dayRows = days.map((d) => {
      const items = d.items.filter((it) => matchesFilter(it, activeFilter));
      const volumeIrr = items.reduce((sum, it) => sum + it.amountIrr, 0);
      const payableIrr = items
        .filter((it) => it.direction === 'payable')
        .reduce((sum, it) => sum + it.amountIrr, 0);
      return { day: d, items, volumeIrr, payableIrr };
    });

    const maxVolume = Math.max(1, ...dayRows.map((r) => r.volumeIrr));
    const enriched = dayRows.map((r) => {
      const ratio = r.volumeIrr > 0 ? r.volumeIrr / maxVolume : 0;
      const level: 0 | 1 | 2 | 3 | 4 =
        r.volumeIrr === 0 ? 0 : ratio > 0.72 ? 4 : ratio > 0.45 ? 3 : ratio > 0.18 ? 2 : 1;
      return { ...r, level };
    });

    const totalVolumeIrr = enriched.reduce((sum, r) => sum + r.volumeIrr, 0);
    const totalFilteredPayableIrr = enriched.reduce((sum, r) => sum + r.payableIrr, 0);
    const peakDaysCount = enriched.filter((r) => r.level >= 3).length;
    const allMonthVolumeIrr = totalReceivableIrr + totalPayableIrr;

    let ringPct = 100;
    let ringCaption = 'نقدینگی آزاد و پایدار';
    if (activeFilter === 'receivable') {
      ringPct =
        allMonthVolumeIrr > 0 ? Math.min(100, Math.round((totalVolumeIrr / allMonthVolumeIrr) * 100)) : 0;
      ringCaption = `${toPersianDigits(ringPct)}٪ سهم دریافتنی از کل`;
    } else if (totalFilteredPayableIrr > 0) {
      ringPct = Math.min(
        100,
        Math.round((Math.max(0, availableCashIrr) / totalFilteredPayableIrr) * 100)
      );
      ringCaption =
        activeFilter === 'cheque'
          ? `${toPersianDigits(ringPct)}٪ پوشش چک صیادی`
          : activeFilter === 'payable'
          ? `${toPersianDigits(ringPct)}٪ پوشش پرداختنی`
          : `${toPersianDigits(ringPct)}٪ پوشش نقدینگی`;
    } else if (totalVolumeIrr > 0) {
      ringPct = 100;
      ringCaption = '۱۰۰٪ پوشش نقدینگی';
    }

    return { enriched, totalVolumeIrr, peakDaysCount, ringPct, ringCaption };
  }, [days, activeFilter, availableCashIrr, totalReceivableIrr, totalPayableIrr]);

  const activeRow = useMemo(() => {
    if (selectedDay !== null) {
      const exact = computed.enriched.find((r) => r.day.day === selectedDay);
      if (exact) return exact;
    }
    return (
      computed.enriched.find((r) => r.level === 4) ??
      computed.enriched.find((r) => r.items.length > 0) ??
      computed.enriched[0] ??
      null
    );
  }, [computed.enriched, selectedDay]);

  const circumference = 2 * Math.PI * 18;
  const ringOffset = circumference * (1 - computed.ringPct / 100);
  const heroAmount = splitCompactAmount(formatCompactRial(computed.totalVolumeIrr, currencyUnit));
  const activeLevel: 0 | 1 | 2 | 3 | 4 = activeRow?.level ?? 0;

  const handleCellClick = (dayNum: number) => {
    onSelectDay(dayNum);
    setRippleState({ day: dayNum, seq: Date.now() });
  };

  const handleScheduleClick = () => {
    if (!activeRow) return;
    if (onSchedulePay) {
      onSchedulePay(activeRow.day.dateStr, activeRow.items);
      return;
    }
    const msg = `زمان‌بندی تسویه برای ${activeRow.day.dateStr} در صف خزانه ثبت شد.`;
    setToastText(msg);
    if (toastTimerRef.current !== null) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToastText(null), 3200);
  };

  return (
    <article
      data-flip-id={dataFlipId}
      {...cardTiltProps}
      style={style}
      className={`bh-lhm-shell ${className}`}
    >
      <div className="bh-lhm-orb-1" aria-hidden="true" />
      <div className="bh-lhm-orb-2" aria-hidden="true" />

      <section className="bh-lhm-glass-card p-4 relative z-10 flex flex-col gap-3">
        {/* Minimal iOS Top Header */}
        <header className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <h2 className="font-title text-[17px] font-extrabold text-[var(--lhm-text-primary)] tracking-tight truncate">
              تقویم سررسیدها
            </h2>
            <span className="px-2.5 py-0.5 rounded-full text-[10.5px] font-bold bg-[var(--lhm-track-bg)] text-[var(--lhm-text-accent)] shrink-0">
              {monthTitle}
            </span>
          </div>

          <div className="inline-flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={onPrevMonth}
              title="ماه قبل"
              aria-label="ماه قبل"
              className="w-8 h-8 rounded-full bg-[var(--lhm-btn-ghost)] border border-[var(--lhm-divider)] flex items-center justify-center text-[var(--lhm-text-primary)] cursor-pointer transition-transform hover:scale-105 active:scale-90"
            >
              <Icon name="chevron_right" className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={onNextMonth}
              title="ماه بعد"
              aria-label="ماه بعد"
              className="w-8 h-8 rounded-full bg-[var(--lhm-btn-ghost)] border border-[var(--lhm-divider)] flex items-center justify-center text-[var(--lhm-text-primary)] cursor-pointer transition-transform hover:scale-105 active:scale-90"
            >
              <Icon name="chevron_left" className="w-4 h-4" />
            </button>
          </div>
        </header>

        {/* Responsive Split: Stacked on mobile like iOS sheet, balanced 2-column on desktop */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 items-start">
          {/* Right Column (RTL first): Hero Strip + Sliding Segmented Control + Pillowy Heat Grid */}
          <div className="lg:col-span-7 flex flex-col gap-3 min-w-0">
            {/* Apple Stocks / Activity Hero Strip */}
            <div className="flex items-center justify-between gap-3 px-0.5">
              <div className="min-w-0">
                <div className="flex items-baseline gap-1.5 flex-wrap">
                  <span className="font-mono text-[26px] font-extrabold leading-none tracking-tight text-[var(--lhm-text-primary)] tabular-nums sensitive-money">
                    {heroAmount.value}
                  </span>
                  {heroAmount.unit && (
                    <span className="text-[12px] font-semibold text-[var(--lhm-text-muted)]">
                      {heroAmount.unit}
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-2 mt-1.5 text-[11px] text-[var(--lhm-text-secondary)] flex-wrap">
                  <span className="truncate">{computed.ringCaption}</span>
                  <span className="opacity-40">·</span>
                  <span className="inline-flex items-center gap-1 font-semibold text-[var(--lhm-text-error)] shrink-0">
                    <span className="w-1.5 h-1.5 rounded-full bg-rose-600 animate-pulse" aria-hidden="true" />
                    <span className="tabular-nums">{toPersianDigits(computed.peakDaysCount)} روز اوج</span>
                  </span>
                </div>
              </div>

              {/* Apple Watch Activity Ring */}
              <div className="relative w-12 h-12 shrink-0 flex items-center justify-center">
                <svg className="w-12 h-12 -rotate-90" viewBox="0 0 48 48" aria-hidden="true">
                  <defs>
                    <linearGradient id="bhLhmActivityGrad" x1="0%" y1="0%" x2="100%" y2="100%">
                      <stop offset="0%" stopColor="#6EE7B7" />
                      <stop offset="50%" stopColor="#4CB8DA" />
                      <stop offset="100%" stopColor="#6760FD" />
                    </linearGradient>
                  </defs>
                  <circle
                    cx="24"
                    cy="24"
                    r="18"
                    fill="none"
                    stroke="var(--lhm-ring-track)"
                    strokeWidth="5"
                  />
                  <circle
                    className="bh-lhm-activity-ring-progress"
                    cx="24"
                    cy="24"
                    r="18"
                    fill="none"
                    stroke="url(#bhLhmActivityGrad)"
                    strokeWidth="5"
                    strokeLinecap="round"
                    strokeDasharray={circumference.toFixed(2)}
                    strokeDashoffset={ringOffset.toFixed(2)}
                  />
                </svg>
                <span className="absolute font-mono text-[10px] font-bold text-[var(--lhm-text-primary)] tabular-nums">
                  {toPersianDigits(computed.ringPct)}٪
                </span>
              </div>
            </div>

            {/* iOS Sliding Segmented Control */}
            <div
              ref={trackRef}
              className="bh-lhm-segmented-track w-full"
              role="tablist"
              aria-label="فیلتر نوع سررسید"
            >
              <span ref={thumbRef} className="bh-lhm-segmented-thumb" aria-hidden="true" />
              {FILTER_OPTIONS.map((opt) => {
                const isActive = activeFilter === opt.id;
                return (
                  <button
                    key={opt.id}
                    ref={(el) => {
                      tabRefs.current[opt.id] = el;
                    }}
                    type="button"
                    role="tab"
                    aria-selected={isActive}
                    onClick={() => setActiveFilter(opt.id)}
                    className={`bh-lhm-filter-pill flex-1 px-2 py-1.5 rounded-full text-[11px] font-semibold text-center cursor-pointer ${
                      isActive ? 'is-active' : 'text-[var(--lhm-text-secondary)]'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>

            {/* Borderless Pillowy Calendar Heatmap */}
            <div>
              <div className="grid grid-cols-7 gap-2 mb-2 text-center text-[10px] font-semibold text-[var(--lhm-text-muted)]">
                {WEEKDAYS.map((wd) => (
                  <span key={wd}>{wd}</span>
                ))}
              </div>

              <div className="grid grid-cols-7 gap-2">
                {computed.enriched.map((row, idx) => {
                  const isSelected = activeRow?.day.day === row.day.day;
                  const showRipple = rippleState?.day === row.day.day;
                  return (
                    <button
                      key={`${monthTitle}-${activeFilter}-${row.day.day}`}
                      type="button"
                      data-level={String(row.level)}
                      style={{ ['--idx' as string]: idx }}
                      onClick={() => handleCellClick(row.day.day)}
                      aria-label={`${row.day.dateStr} - ${LEVEL_LABELS[row.level]}`}
                      className={`bh-lhm-heat-cell h-10 flex items-center justify-center ${
                        isSelected ? 'is-selected' : ''
                      }`}
                    >
                      <span className="font-mono text-[13px] font-bold leading-none tabular-nums">
                        {toPersianDigits(row.day.day)}
                      </span>
                      {showRipple && (
                        <span
                          key={rippleState.seq}
                          className="bh-lhm-heat-cell-ripple"
                          aria-hidden="true"
                        />
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Left Column (RTL second): Apple Wallet Style Selected Day Sheet */}
          <div className="lg:col-span-5 flex flex-col gap-3 min-w-0 lg:self-stretch">
            <div
              key={`${activeRow?.day.dateStr ?? 'none'}-${activeFilter}`}
              className="bh-lhm-ios-sheet bh-lhm-detail-enter overflow-hidden flex flex-col flex-1"
            >
              <div className="px-4 py-3 flex items-center justify-between gap-2 border-b border-[var(--lhm-divider)]">
                <div className="flex items-center gap-2 min-w-0">
                  <span
                    className={`w-2 h-2 rounded-full shrink-0 ${LEVEL_DOTS[activeLevel]}`}
                    aria-hidden="true"
                  />
                  <span className="text-[12px] font-bold text-[var(--lhm-text-primary)] truncate">
                    {activeRow
                      ? `${activeRow.day.dateStr} · ${LEVEL_LABELS[activeLevel]}`
                      : 'سررسیدی انتخاب نشده'}
                  </span>
                </div>
                <span className="font-mono text-[13px] font-bold tabular-nums text-[var(--lhm-text-accent)] shrink-0 sensitive-money">
                  {activeRow && activeRow.volumeIrr > 0
                    ? formatCompactRial(activeRow.volumeIrr, currencyUnit)
                    : toPersianDigits('0')}
                </span>
              </div>

              <div className="divide-y divide-[var(--lhm-divider)] flex-1 max-h-[260px] overflow-y-auto">
                {!activeRow || activeRow.items.length === 0 ? (
                  <div className="px-4 py-5 text-[11.5px] text-[var(--lhm-text-muted)] leading-relaxed">
                    هیچ سند یا چک سررسیدداری در این تاریخ ثبت نشده است.
                  </div>
                ) : (
                  activeRow.items.map((item) => {
                    const iconMeta = getItemIconMeta(item);
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => onNavigateTab(item.targetTab)}
                        className="w-full px-4 py-2.5 flex items-center justify-between gap-2.5 text-start cursor-pointer transition-colors hover:bg-white/10"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <div
                            className={`w-8 h-8 rounded-xl ${iconMeta.bg} flex items-center justify-center shrink-0`}
                          >
                            <Icon name={iconMeta.icon} className="w-4 h-4" />
                          </div>
                          <div className="min-w-0">
                            <div className="text-[12px] font-semibold text-[var(--lhm-text-primary)] truncate">
                              {item.partyName || item.title}
                            </div>
                            <div className="font-mono text-[10px] text-[var(--lhm-text-muted)] truncate">
                              {item.title}
                            </div>
                          </div>
                        </div>
                        <div className="text-left shrink-0">
                          <div className="font-mono text-[12px] font-bold text-[var(--lhm-text-primary)] tabular-nums sensitive-money">
                            {formatCompactRial(item.amountIrr, currencyUnit)}
                          </div>
                          <div className={`text-[10px] font-semibold ${getItemToneClass(item)}`}>
                            {item.status}
                          </div>
                        </div>
                      </button>
                    );
                  })
                )}
              </div>

              <div className="px-4 py-2.5 border-t border-[var(--lhm-divider)] flex items-center justify-between gap-2">
                <span className="text-[11px] text-[var(--lhm-text-muted)]">
                  {activeRow && activeRow.items.length > 0
                    ? `${toPersianDigits(activeRow.items.length)} سند در نوبت تسویه`
                    : 'نقدینگی آزاد و پایدار'}
                </span>
                <button
                  type="button"
                  onClick={handleScheduleClick}
                  className="bh-lhm-cta-btn px-3.5 py-1.5 rounded-full text-white text-[11px] font-semibold flex items-center gap-1 cursor-pointer shrink-0"
                >
                  <Icon name="bolt" className="w-3.5 h-3.5" />
                  <span>زمان‌بندی تسویه</span>
                </button>
              </div>
            </div>

            {toastText && (
              <div
                role="status"
                aria-live="polite"
                className="rounded-2xl px-3.5 py-2.5 bg-emerald-500/18 text-[var(--lhm-text-success)] text-[11px] font-semibold flex items-center gap-2 border border-emerald-500/30 shadow-sm bh-lhm-detail-enter"
              >
                <Icon name="check_circle" className="w-4 h-4 shrink-0" />
                <span>{toastText}</span>
              </div>
            )}
          </div>
        </div>
      </section>
    </article>
  );
};
