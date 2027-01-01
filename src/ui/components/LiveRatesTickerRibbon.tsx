import React, { useCallback, useEffect, useState } from 'react';
import { Icon } from './Icon';
import { toPersianDigits } from '../../core/domain/accountingData';
import {
  IRAN_FX_SITE_PRESETS,
  loadUiLayoutPrefs,
  saveUiLayoutPrefs,
  UI_LAYOUT_CHANGED_EVENT,
} from '../../core/storage/uiLayoutPrefs';

interface RateItem {
  key: string;
  label: string;
  value: number;
  raw: string;
}

type RateTrend = 'up' | 'down' | 'flat';

interface RateWithDelta extends RateItem {
  trend: RateTrend;
  delta: number;
}

interface RatesResponse {
  ok: boolean;
  cached?: boolean;
  sourceHost?: string;
  fetchedAt?: string;
  items?: RateItem[];
  error?: string;
}

const RATES_LOCAL_CACHE_KEY = 'bh_live_rates_cache_v1';

interface LocalCacheData {
  url: string;
  sourceHost: string;
  fetchedAt: string;
  items: RateItem[];
  prevValues?: Record<string, number>;
  trends?: Record<string, RateTrend>;
  deltas?: Record<string, number>;
  collapsed?: boolean;
}

function readLocalCache(url: string): LocalCacheData | null {
  try {
    const raw = localStorage.getItem(RATES_LOCAL_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as LocalCacheData;
    if (!parsed || parsed.url !== url || !Array.isArray(parsed.items)) return null;
    return parsed;
  } catch {
    return null;
  }
}

function readAnyCache(): LocalCacheData | null {
  try {
    const raw = localStorage.getItem(RATES_LOCAL_CACHE_KEY);
    if (!raw) return null;
    return JSON.parse(raw) as LocalCacheData;
  } catch {
    return null;
  }
}

function writeLocalCache(data: LocalCacheData): void {
  try {
    localStorage.setItem(RATES_LOCAL_CACHE_KEY, JSON.stringify(data));
  } catch {
    // ignore quota
  }
}

function formatRateValue(val: number): string {
  const formatted = Number.isInteger(val)
    ? val.toLocaleString('en-US')
    : val.toLocaleString('en-US', { maximumFractionDigits: 3 });
  return toPersianDigits(formatted);
}

function formatClock(iso?: string): string {
  if (!iso) return '';
  try {
    const d = new Date(iso);
    const hh = String(d.getHours()).padStart(2, '0');
    const mm = String(d.getMinutes()).padStart(2, '0');
    return toPersianDigits(`${hh}:${mm}`);
  } catch {
    return '';
  }
}

function mergeRateTrends(
  incoming: RateItem[],
  prevValues: Record<string, number>,
  prevTrends: Record<string, RateTrend>,
  prevDeltas: Record<string, number>
): {
  enriched: RateWithDelta[];
  nextValues: Record<string, number>;
  nextTrends: Record<string, RateTrend>;
  nextDeltas: Record<string, number>;
} {
  const nextValues: Record<string, number> = { ...prevValues };
  const nextTrends: Record<string, RateTrend> = { ...prevTrends };
  const nextDeltas: Record<string, number> = { ...prevDeltas };

  const enriched: RateWithDelta[] = incoming.map((item) => {
    const previous = prevValues[item.key];
    let trend: RateTrend = prevTrends[item.key] ?? 'flat';
    let delta = prevDeltas[item.key] ?? 0;

    if (typeof previous === 'number' && Number.isFinite(previous) && previous > 0) {
      const diff = item.value - previous;
      if (Math.abs(diff) > 0.0001) {
        trend = diff > 0 ? 'up' : 'down';
        delta = diff;
      }
    }
    nextValues[item.key] = item.value;
    nextTrends[item.key] = trend;
    nextDeltas[item.key] = delta;
    return { ...item, trend, delta };
  });

  return { enriched, nextValues, nextTrends, nextDeltas };
}

interface LiveRatesTickerRibbonProps {
  onNotify?: (msg: string) => void;
}

export const LiveRatesTickerRibbon: React.FC<LiveRatesTickerRibbonProps> = ({ onNotify }) => {
  const initialPrefs = loadUiLayoutPrefs();
  const initialCache = initialPrefs.ratesSourceUrl
    ? readLocalCache(initialPrefs.ratesSourceUrl)
    : readAnyCache();

  const [sourceUrl, setSourceUrl] = useState<string>(() => initialPrefs.ratesSourceUrl);
  const [draftUrl, setDraftUrl] = useState<string>(() => initialPrefs.ratesSourceUrl);
  const [drawerOpen, setDrawerOpen] = useState<boolean>(() => !initialPrefs.ratesSourceUrl);
  const [collapsed, setCollapsed] = useState<boolean>(() => Boolean(initialCache?.collapsed));
  const [marqueePaused, setMarqueePaused] = useState<boolean>(false);
  const [marqueeHovered, setMarqueeHovered] = useState<boolean>(false);
  const marqueeTrackRef = React.useRef<HTMLDivElement | null>(null);
  const marqueeGroupARef = React.useRef<HTMLDivElement | null>(null);
  const marqueeOffsetRef = React.useRef<number>(0);
  const [loading, setLoading] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [items, setItems] = useState<RateWithDelta[]>(() => {
    if (!initialCache?.items) return [];
    const trends = initialCache.trends ?? {};
    const deltas = initialCache.deltas ?? {};
    return initialCache.items.map((it) => ({
      ...it,
      trend: trends[it.key] ?? 'flat',
      delta: deltas[it.key] ?? 0,
    }));
  });
  const [sourceHost, setSourceHost] = useState<string>(() => initialCache?.sourceHost ?? '');
  const [fetchedAt, setFetchedAt] = useState<string>(() => initialCache?.fetchedAt ?? '');

  const fetchRates = useCallback(async (targetUrl: string, force = false) => {
    const trimmed = targetUrl.trim();
    if (!trimmed) {
      setErrorMsg(null);
      setItems([]);
      setSourceHost('');
      setFetchedAt('');
      return;
    }
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      const cached = readLocalCache(trimmed);
      if (cached?.items?.length && !force) {
        setErrorMsg(null);
        return;
      }
      if (force) {
        setErrorMsg('حالت آفلاین فعال است؛ بروزرسانی نرخ آنلاین پس از اتصال اینترنت انجام می‌شود.');
        return;
      }
      return;
    }
    setLoading(true);
    setErrorMsg(null);
    try {
      const resp = await fetch('/api/rates/fetch', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: trimmed, force }),
      });
      const data = (await resp.json()) as RatesResponse;
      if (!resp.ok || !data.ok || !Array.isArray(data.items)) {
        setErrorMsg(data.error || 'دریافت نرخ از این آدرس انجام نشد.');
        return;
      }

      const existing = readLocalCache(trimmed);
      const { enriched, nextValues, nextTrends, nextDeltas } = mergeRateTrends(
        data.items,
        existing?.prevValues ?? {},
        existing?.trends ?? {},
        existing?.deltas ?? {}
      );

      const stamp = data.fetchedAt ?? new Date().toISOString();
      setItems(enriched);
      setSourceHost(data.sourceHost ?? '');
      setFetchedAt(stamp);
      writeLocalCache({
        url: trimmed,
        sourceHost: data.sourceHost ?? '',
        fetchedAt: stamp,
        items: data.items,
        prevValues: nextValues,
        trends: nextTrends,
        deltas: nextDeltas,
        collapsed: existing?.collapsed,
      });
      setDrawerOpen(false);
    } catch {
      setErrorMsg('ارتباط با سرور برای دریافت نرخ برقرار نشد.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const sync = () => {
      const next = loadUiLayoutPrefs().ratesSourceUrl;
      setSourceUrl((prev) => {
        if (prev !== next) {
          setDraftUrl(next);
          if (!next) {
            setDrawerOpen(true);
            setItems([]);
            setSourceHost('');
            setFetchedAt('');
            setErrorMsg(null);
          } else {
            const cached = readLocalCache(next);
            if (cached) {
              setItems(
                cached.items.map((it) => ({
                  ...it,
                  trend: cached.trends?.[it.key] ?? 'flat',
                  delta: cached.deltas?.[it.key] ?? 0,
                }))
              );
              setSourceHost(cached.sourceHost);
              setFetchedAt(cached.fetchedAt);
            }
            void fetchRates(next, false);
          }
        }
        return next;
      });
    };
    window.addEventListener(UI_LAYOUT_CHANGED_EVENT, sync);
    return () => window.removeEventListener(UI_LAYOUT_CHANGED_EVENT, sync);
  }, [fetchRates]);

  useEffect(() => {
    if (!sourceUrl) return;
    void fetchRates(sourceUrl, false);
    const timer = window.setInterval(() => {
      void fetchRates(sourceUrl, true);
    }, 3 * 60_000);
    return () => window.clearInterval(timer);
  }, [sourceUrl, fetchRates]);

  useEffect(() => {
    if (collapsed || items.length === 0) return;
    let rafId = 0;
    let lastTs = performance.now();
    let cachedLoopWidth = 0;
    let cachedDurationMs = 34000;

    const readMetrics = () => {
      const groupA = marqueeGroupARef.current;
      if (groupA) {
        cachedLoopWidth = groupA.offsetWidth;
      }
      const rawDur = getComputedStyle(document.documentElement)
        .getPropertyValue('--bh-ticker-duration')
        .trim();
      const sec = parseFloat(rawDur);
      cachedDurationMs = Number.isFinite(sec) && sec > 2 ? sec * 1000 : 34000;
    };

    readMetrics();
    const ro =
      typeof ResizeObserver !== 'undefined' && marqueeGroupARef.current
        ? new ResizeObserver(() => {
            if (marqueeGroupARef.current) {
              cachedLoopWidth = marqueeGroupARef.current.offsetWidth;
            }
          })
        : null;
    if (ro && marqueeGroupARef.current) {
      ro.observe(marqueeGroupARef.current);
    }
    window.addEventListener(UI_LAYOUT_CHANGED_EVENT, readMetrics);

    const step = (now: number) => {
      const dt = Math.min(80, Math.max(0, now - lastTs));
      lastTs = now;
      if (typeof document !== 'undefined' && document.hidden) {
        rafId = window.requestAnimationFrame(step);
        return;
      }
      const track = marqueeTrackRef.current;
      if (track && cachedLoopWidth > 10 && !marqueePaused && !marqueeHovered) {
        const pxPerMs = cachedLoopWidth / cachedDurationMs;
        // Minimum comfortable speed even when there are only a few rates
        const speed = Math.max(pxPerMs, 0.032);
        marqueeOffsetRef.current = (marqueeOffsetRef.current + dt * speed) % cachedLoopWidth;
        track.style.transform = `translate3d(-${marqueeOffsetRef.current.toFixed(2)}px, 0, 0)`;
      }
      rafId = window.requestAnimationFrame(step);
    };

    rafId = window.requestAnimationFrame(step);
    return () => {
      window.cancelAnimationFrame(rafId);
      ro?.disconnect();
      window.removeEventListener(UI_LAYOUT_CHANGED_EVENT, readMetrics);
    };
  }, [collapsed, items.length, marqueePaused, marqueeHovered]);

  const applyRateSource = (targetUrl: string) => {
    const current = loadUiLayoutPrefs();
    saveUiLayoutPrefs({ ...current, showRatesTicker: true, ratesSourceUrl: targetUrl });
    setSourceUrl(targetUrl);
    setDraftUrl(targetUrl);
    setCollapsed(false);
    void fetchRates(targetUrl, true);
  };

  const handleSaveUrl = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = draftUrl.trim();
    if (!trimmed) {
      setErrorMsg('ابتدا آدرس سایت منبع نرخ را وارد کنید یا یکی از منابع پیشنهادی را انتخاب کنید.');
      return;
    }
    const normalized = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
    applyRateSource(normalized);
  };

  const toggleCollapsed = () => {
    setCollapsed((prev) => {
      const next = !prev;
      const existing = readAnyCache();
      if (existing) {
        writeLocalCache({ ...existing, collapsed: next });
      }
      return next;
    });
  };

  const handleDisableTicker = () => {
    const current = loadUiLayoutPrefs();
    saveUiLayoutPrefs({ ...current, showRatesTicker: false });
    onNotify?.('نوار زنده نرخ ارز و طلا غیرفعال شد. از استودیوی شخصی‌سازی می‌توانید دوباره آن را روشن کنید.');
  };

  const renderRateChip = (item: RateWithDelta, dupPrefix: string) => {
    const isUp = item.trend === 'up';
    const isDown = item.trend === 'down';
    return (
      <div
        key={`${dupPrefix}-${item.key}`}
        className={`inline-flex items-center gap-1.5 h-7 px-2.5 rounded-full border shrink-0 transition-colors select-none ${
          isUp
            ? 'bg-emerald-500/12 border-emerald-500/30 text-[var(--aura-text-success)]'
            : isDown
            ? 'bg-rose-500/12 border-rose-500/30 text-[var(--aura-text-error)]'
            : 'bg-[var(--aura-surface-subtle)] border-[var(--aura-glass-border-subtle)] text-[var(--aura-text-primary)]'
        }`}
      >
        {isUp ? (
          <Icon name="trending_up" className="w-[13px] h-[13px] shrink-0" aria-hidden="true" />
        ) : isDown ? (
          <Icon name="trending_down" className="w-[13px] h-[13px] shrink-0" aria-hidden="true" />
        ) : (
          <Icon name="remove" className="w-[13px] h-[13px] text-[var(--aura-text-info)] shrink-0" aria-hidden="true" />
        )}
        <span className="text-[10.5px] font-semibold opacity-85 whitespace-nowrap">{item.label}:</span>
        <span className="font-bold tabular-nums text-[11px] whitespace-nowrap">
          {formatRateValue(item.value)}
        </span>
        {(isUp || isDown) && Math.abs(item.delta) > 0 && (
          <span
            dir="ltr"
            className="text-[10px] font-extrabold tabular-nums whitespace-nowrap opacity-90"
          >
            {isUp ? '▲' : '▼'} {formatRateValue(Math.abs(item.delta))}
          </span>
        )}
      </div>
    );
  };

  if (collapsed) {
    return (
      <div className="no-print mb-1.5 flex justify-start">
        <button
          type="button"
          onClick={toggleCollapsed}
          aria-expanded={false}
          className="nav-pill-elevated inline-flex items-center gap-1.5 h-8 px-3 rounded-full text-[10.5px] font-bold text-[var(--aura-text-primary)] hover:bg-[var(--aura-surface-hover)] cursor-pointer transition-colors"
        >
          <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" aria-hidden="true" />
          <Icon name="currency_exchange" className="w-[13px] h-[13px] text-[var(--aura-text-accent)]" aria-hidden="true" />
          <span>نوار زنده نرخ ارز ({items.length > 0 ? toPersianDigits(items.length) : 'زنده'})</span>
          <Icon name="expand_more" className="w-[13px] h-[13px] opacity-75" aria-hidden="true" />
        </button>
      </div>
    );
  }

  return (
    <section
      aria-label="نوار زنده نرخ ارز و طلا"
      className="no-print mb-1.5 flex flex-col gap-1.5 text-[11px]"
    >
      {/* Floating Glass Capsule matching WorkspaceTabsBar */}
      <div className="nav-pill-elevated flex items-center justify-between gap-1 p-0.5 rounded-full w-full min-w-0">
        {/* Live badge pill */}
        <div className="inline-flex items-center gap-1 h-7 px-2.5 rounded-full bg-[var(--aura-rail-active-bg)] text-[var(--aura-rail-active-fg)] font-bold shrink-0 text-[10.5px] shadow-sm">
          <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 live-dot-success shrink-0" aria-hidden="true" />
          <Icon name="currency_exchange" className="w-[13px] h-[13px] shrink-0" aria-hidden="true" />
          <span className="whitespace-nowrap">نرخ زنده</span>
        </div>

        {/* Continuous Animated Marquee Track */}
        <div className="flex-1 min-w-0">
          {items.length > 0 ? (
            <div
              className="bh-fx-marquee-mask w-full"
              dir="ltr"
              onMouseEnter={() => setMarqueeHovered(true)}
              onMouseLeave={() => setMarqueeHovered(false)}
            >
              <div
                ref={marqueeTrackRef}
                data-js-marquee="true"
                className={`bh-fx-marquee-track ${marqueePaused ? 'bh-fx-paused' : ''}`}
              >
                <div ref={marqueeGroupARef} className="flex items-center gap-1.5 shrink-0 pe-1.5" dir="rtl">
                  {items.map((item) => renderRateChip(item, 'a'))}
                </div>
                <div className="flex items-center gap-1.5 shrink-0 pe-1.5" dir="rtl" aria-hidden="true">
                  {items.map((item) => renderRateChip(item, 'b'))}
                </div>
                <div className="flex items-center gap-1.5 shrink-0 pe-1.5" dir="rtl" aria-hidden="true">
                  {items.map((item) => renderRateChip(item, 'c'))}
                </div>
              </div>
            </div>
          ) : (
            <div className="px-2.5 text-[10.5px] text-[var(--aura-text-secondary)] truncate">
              {loading
                ? 'در حال دریافت نرخ‌های زنده از منبع انتخاب‌شده...'
                : 'منبع نرخ ارز هنوز انتخاب نشده است؛ از دکمه تنظیم منبع دلخواه را انتخاب کنید.'}
            </div>
          )}
        </div>

        {/* Compact Pill Controls */}
        <div className="flex items-center gap-0.5 shrink-0">
          {sourceHost && (
            <span
              className="hidden md:inline-flex items-center gap-1 h-7 px-2.5 rounded-full bg-[var(--aura-surface-subtle)] text-[10px] font-medium text-[var(--aura-text-secondary)]"
              dir="ltr"
              title={fetchedAt ? `بروزرسانی: ${formatClock(fetchedAt)}` : undefined}
            >
              <Icon name="public" className="w-[12px] h-[12px] opacity-80" aria-hidden="true" />
              <span className="max-w-[105px] truncate">{sourceHost}</span>
              {fetchedAt && <span className="opacity-75">· {formatClock(fetchedAt)}</span>}
            </span>
          )}

          {items.length > 0 && (
            <button
              type="button"
              onClick={() => setMarqueePaused((p) => !p)}
              title={marqueePaused ? 'شروع حرکت خودکار' : 'توقف موقت حرکت'}
              aria-label={marqueePaused ? 'شروع حرکت خودکار' : 'توقف موقت حرکت'}
              className="w-7 h-7 rounded-full hover:bg-[var(--aura-surface-hover)] text-[var(--aura-text-secondary)] hover:text-[var(--aura-text-primary)] flex items-center justify-center cursor-pointer transition-colors"
            >
              <Icon name={marqueePaused ? 'play_arrow' : 'pause'} className="w-[13px] h-[13px]" aria-hidden="true" />
            </button>
          )}

          <button
            type="button"
            onClick={() => {
              setDraftUrl(sourceUrl);
              setDrawerOpen((o) => !o);
            }}
            aria-expanded={drawerOpen}
            title="منبع نرخ، بروزرسانی و تنظیمات"
            className={`inline-flex items-center gap-1 h-7 px-2.5 rounded-full text-[10.5px] font-bold cursor-pointer transition-colors ${
              drawerOpen
                ? 'bg-[var(--aura-rail-active-bg)] text-[var(--aura-rail-active-fg)] shadow-sm'
                : 'text-[var(--aura-text-secondary)] hover:text-[var(--aura-text-primary)] hover:bg-[var(--aura-surface-hover)]'
            }`}
          >
            <Icon name="tune" className="w-[13px] h-[13px]" aria-hidden="true" />
            <span className="hidden sm:inline whitespace-nowrap">منبع و تنظیم</span>
            <Icon name={drawerOpen ? 'expand_less' : 'expand_more'} className="w-[13px] h-[13px]" aria-hidden="true" />
          </button>

          <button
            type="button"
            onClick={toggleCollapsed}
            aria-label="جمع‌کردن موقت نوار نرخ زنده"
            title="جمع‌کردن کشویی"
            className="w-7 h-7 rounded-full hover:bg-[var(--aura-surface-hover)] text-[var(--aura-text-secondary)] hover:text-[var(--aura-text-primary)] flex items-center justify-center cursor-pointer transition-colors"
          >
            <Icon name="keyboard_arrow_up" className="w-[15px] h-[15px]" aria-hidden="true" />
          </button>
        </div>
      </div>

      {/* Separate Floating Glass Settings & Source Selection Panel */}
      {drawerOpen && (
        <div className="nav-pill-elevated rounded-3xl px-3 py-2.5 flex flex-col gap-2 animate-accordion">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5 text-[10.5px]">
              <span className="font-semibold text-[var(--aura-text-secondary)]">
                سایت‌های معروف نرخ ارز ایران:
              </span>
              {IRAN_FX_SITE_PRESETS.map((preset) => {
                const active = sourceUrl === preset.url || draftUrl.trim() === preset.url;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    disabled={loading}
                    onClick={() => applyRateSource(preset.url)}
                    title={preset.desc}
                    className={`h-7 px-2.5 rounded-full border font-bold cursor-pointer transition-colors disabled:opacity-50 ${
                      active
                        ? 'bg-[var(--aura-rail-active-bg)] text-[var(--aura-rail-active-fg)] border-transparent shadow-sm'
                        : 'bg-[var(--aura-surface-subtle)] border-[var(--aura-glass-border-subtle)] text-[var(--aura-text-primary)] hover:bg-[var(--aura-surface-hover)]'
                    }`}
                  >
                    {preset.name}
                  </button>
                );
              })}
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              {sourceUrl && (
                <button
                  type="button"
                  onClick={() => void fetchRates(sourceUrl, true)}
                  disabled={loading}
                  className="inline-flex items-center gap-1 h-7 px-2.5 rounded-full bg-[var(--aura-surface-subtle)] border border-[var(--aura-glass-border-subtle)] text-[var(--aura-text-primary)] hover:bg-[var(--aura-surface-hover)] text-[10.5px] font-semibold cursor-pointer transition-colors disabled:opacity-50"
                >
                  <Icon name="refresh" className={`w-[13px] h-[13px] ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
                  <span>بروزرسانی الان</span>
                </button>
              )}
              <button
                type="button"
                onClick={handleDisableTicker}
                className="inline-flex items-center gap-1 h-7 px-2.5 rounded-full border border-rose-500/30 bg-rose-500/10 text-[var(--aura-text-error)] text-[10.5px] font-semibold cursor-pointer hover:bg-rose-500/18 transition-colors"
              >
                <Icon name="visibility_off" className="w-[13px] h-[13px]" aria-hidden="true" />
                <span>غیرفعال‌سازی نوار</span>
              </button>
            </div>
          </div>

          <form onSubmit={handleSaveUrl} className="flex flex-wrap sm:flex-nowrap items-center gap-1.5 max-w-2xl">
            <input
              type="url"
              dir="ltr"
              value={draftUrl}
              onChange={(e) => setDraftUrl(e.target.value)}
              placeholder="https://example.com/rates.json یا آدرس سایت دلخواه نرخ"
              aria-label="آدرس وب‌سایت منبع نرخ"
              className="flex-1 min-w-[180px] h-8 px-3 rounded-full border border-[var(--aura-glass-border-subtle)] bg-[var(--aura-surface-subtle)] text-[var(--aura-text-primary)] placeholder:text-[var(--aura-text-muted)] text-[11px] focus:outline-none focus:ring-2 focus:ring-[var(--aura-text-accent)]/35"
            />
            <button
              type="submit"
              disabled={loading}
              className="h-8 px-4 rounded-full bg-[var(--aura-rail-active-bg)] text-[var(--aura-rail-active-fg)] font-bold text-[10.5px] shrink-0 cursor-pointer shadow-sm transition-opacity hover:opacity-90 disabled:opacity-50"
            >
              {loading ? 'در حال دریافت...' : 'ثبت و دریافت نرخ'}
            </button>
          </form>
        </div>
      )}

      {errorMsg && (
        <div
          role="alert"
          className="px-3 py-1.5 rounded-full backdrop-blur-xl bg-rose-500/12 border border-rose-500/30 shadow-sm text-[var(--aura-text-error)] text-[10.5px] font-medium flex items-center justify-between gap-2"
        >
          <span>{errorMsg}</span>
          <button
            type="button"
            onClick={() => setErrorMsg(null)}
            className="text-[10.5px] font-bold underline cursor-pointer shrink-0"
          >
            بستن
          </button>
        </div>
      )}
    </section>
  );
};
