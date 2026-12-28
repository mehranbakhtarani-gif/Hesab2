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
        className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl border shrink-0 transition-colors ${
          isUp
            ? 'bg-emerald-500/12 border-emerald-500/40 text-emerald-800 dark:text-emerald-200'
            : isDown
            ? 'bg-rose-500/12 border-rose-500/40 text-rose-800 dark:text-rose-200'
            : 'bg-light-surface-container-low/85 dark:bg-dark-surface-container-low/85 border-light-outline-variant/65 dark:border-dark-outline-variant/65 text-light-on-surface dark:text-dark-on-surface'
        }`}
      >
        {isUp ? (
          <Icon name="trending_up" className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" aria-hidden="true" />
        ) : isDown ? (
          <Icon name="trending_down" className="w-3.5 h-3.5 text-rose-600 dark:text-rose-400 shrink-0" aria-hidden="true" />
        ) : (
          <Icon name="remove" className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400 shrink-0" aria-hidden="true" />
        )}
        <span className="text-[11px] font-semibold opacity-85 whitespace-nowrap">{item.label}:</span>
        <span className="font-bold tabular-nums text-[11.5px] whitespace-nowrap">
          {formatRateValue(item.value)}
        </span>
        {(isUp || isDown) && Math.abs(item.delta) > 0 && (
          <span
            dir="ltr"
            className={`text-[10px] font-extrabold tabular-nums whitespace-nowrap ${
              isUp ? 'text-emerald-700 dark:text-emerald-300' : 'text-rose-700 dark:text-rose-300'
            }`}
          >
            {isUp ? '▲' : '▼'} {formatRateValue(Math.abs(item.delta))}
          </span>
        )}
      </div>
    );
  };

  if (collapsed) {
    return (
      <div className="no-print mb-2 flex justify-start">
        <button
          type="button"
          onClick={toggleCollapsed}
          aria-expanded={false}
          className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full border border-light-outline-variant/85 dark:border-dark-outline-variant/85 bg-light-surface-container-lowest/88 dark:bg-dark-surface-container/88 backdrop-blur-md shadow-xs text-[11px] font-bold text-light-primary dark:text-dark-primary hover:border-light-primary/60 cursor-pointer transition-all"
        >
          <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" aria-hidden="true" />
          <Icon name="currency_exchange" className="w-3.5 h-3.5" aria-hidden="true" />
          <span>نمایش نوار زنده نرخ ارز ({items.length > 0 ? toPersianDigits(items.length) : 'زنده'})</span>
          <Icon name="expand_more" className="w-3.5 h-3.5" aria-hidden="true" />
        </button>
      </div>
    );
  }

  return (
    <section
      aria-label="نوار زنده نرخ ارز و طلا"
      className="no-print mb-2 rounded-2xl border border-light-outline-variant/80 dark:border-dark-outline-variant/80 bg-light-surface-container-lowest/86 dark:bg-dark-surface-container/86 backdrop-blur-md shadow-xs px-2.5 sm:px-3 py-1.5 text-[11.5px]"
    >
      <div className="flex items-center justify-between gap-2 min-w-0">
        {/* Live badge */}
        <div className="inline-flex items-center gap-1.5 px-2 py-1 rounded-xl bg-light-primary/10 dark:bg-dark-primary/15 text-light-primary dark:text-dark-primary font-bold shrink-0 text-[11px]">
          <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 live-dot-success" aria-hidden="true" />
          <Icon name="currency_exchange" className="w-3.5 h-3.5" aria-hidden="true" />
          <span className="whitespace-nowrap">نرخ زنده</span>
        </div>

        {/* Continuous Animated Marquee Track */}
        <div className="flex-1 min-w-0">
          {items.length > 0 ? (
            <div className="bh-fx-marquee-mask w-full" dir="ltr">
              <div
                className={`bh-fx-marquee-track gap-2 py-0.5 ${marqueePaused ? 'bh-fx-paused' : ''}`}
              >
                <div className="flex items-center gap-2 shrink-0 pe-2" dir="rtl">
                  {items.map((item) => renderRateChip(item, 'a'))}
                </div>
                <div className="flex items-center gap-2 shrink-0 pe-2" dir="rtl" aria-hidden="true">
                  {items.map((item) => renderRateChip(item, 'b'))}
                </div>
              </div>
            </div>
          ) : (
            <div className="px-2 text-[11px] text-light-on-surface-variant dark:text-dark-on-surface-variant truncate">
              {loading
                ? 'در حال دریافت نرخ‌های زنده از منبع انتخاب‌شده...'
                : 'منبع نرخ ارز هنوز انتخاب نشده است؛ از منوی تنظیمات سمت چپ منبع دلخواه را انتخاب کنید.'}
            </div>
          )}
        </div>

        {/* Collapsible Pull-Tab & Dropdown Trigger Controls */}
        <div className="flex items-center gap-1 shrink-0">
          {sourceHost && (
            <span
              className="hidden md:inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container-high text-[10.5px] text-light-on-surface-variant dark:text-dark-on-surface-variant"
              dir="ltr"
              title={fetchedAt ? `بروزرسانی: ${formatClock(fetchedAt)}` : undefined}
            >
              <Icon name="public" className="w-3 h-3" aria-hidden="true" />
              <span className="max-w-[115px] truncate">{sourceHost}</span>
              {fetchedAt && <span className="opacity-75">· {formatClock(fetchedAt)}</span>}
            </span>
          )}

          {items.length > 0 && (
            <button
              type="button"
              onClick={() => setMarqueePaused((p) => !p)}
              title={marqueePaused ? 'شروع حرکت خودکار' : 'توقف موقت حرکت'}
              aria-label={marqueePaused ? 'شروع حرکت خودکار' : 'توقف موقت حرکت'}
              className="w-7 h-7 rounded-lg hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container-high text-light-on-surface-variant dark:text-dark-on-surface-variant flex items-center justify-center cursor-pointer"
            >
              <Icon name={marqueePaused ? 'play_arrow' : 'pause'} className="w-3.5 h-3.5" aria-hidden="true" />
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
            className={`inline-flex items-center gap-1 h-7 px-2 rounded-lg border text-[10.5px] font-bold cursor-pointer transition-colors ${
              drawerOpen
                ? 'bg-light-primary text-white border-light-primary'
                : 'border-light-outline-variant/80 dark:border-dark-outline-variant/80 bg-light-surface-container-low/80 dark:bg-dark-surface-container/80 text-light-on-surface dark:text-dark-on-surface hover:border-light-primary/60'
            }`}
          >
            <Icon name="tune" className="w-3.5 h-3.5" aria-hidden="true" />
            <span className="hidden sm:inline">منبع و تنظیم</span>
            <Icon name={drawerOpen ? 'expand_less' : 'expand_more'} className="w-3.5 h-3.5" aria-hidden="true" />
          </button>

          <button
            type="button"
            onClick={toggleCollapsed}
            aria-label="جمع‌کردن موقت نوار نرخ زنده"
            title="جمع‌کردن کشویی"
            className="w-7 h-7 rounded-lg hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container-high text-light-on-surface-variant dark:text-dark-on-surface-variant flex items-center justify-center cursor-pointer"
          >
            <Icon name="keyboard_arrow_up" className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>
      </div>

      {/* Collapsible Settings & Source Selection Drawer */}
      {drawerOpen && (
        <div className="mt-2 pt-2 border-t border-light-outline-variant/65 dark:border-dark-outline-variant/65 flex flex-col gap-2 animate-accordion">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5 text-[10.5px]">
              <span className="font-semibold text-light-on-surface-variant dark:text-dark-on-surface-variant">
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
                    className={`px-2.5 py-1 rounded-xl border font-bold cursor-pointer transition-all disabled:opacity-50 ${
                      active
                        ? 'bg-light-primary text-white border-light-primary shadow-xs'
                        : 'bg-light-surface-container-low dark:bg-dark-surface-container border-light-outline-variant/80 dark:border-dark-outline-variant/80 text-light-on-surface dark:text-dark-on-surface hover:border-light-primary/60'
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
                  className="inline-flex items-center gap-1 h-7 px-2.5 rounded-xl border border-light-outline-variant dark:border-dark-outline-variant text-[10.5px] font-semibold cursor-pointer hover:border-light-primary/60 disabled:opacity-50"
                >
                  <Icon name="refresh" className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
                  <span>بروزرسانی الان</span>
                </button>
              )}
              <button
                type="button"
                onClick={handleDisableTicker}
                className="inline-flex items-center gap-1 h-7 px-2.5 rounded-xl border border-rose-500/35 bg-rose-500/10 text-rose-700 dark:text-rose-300 text-[10.5px] font-semibold cursor-pointer hover:bg-rose-500/18"
              >
                <Icon name="visibility_off" className="w-3.5 h-3.5" aria-hidden="true" />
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
              className="flex-1 min-w-[180px] h-8 px-2.5 rounded-xl border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low dark:bg-dark-surface-container-low text-light-on-surface dark:text-dark-on-surface text-[11.5px] focus:outline-none focus:ring-2 focus:ring-light-primary/40"
            />
            <button
              type="submit"
              disabled={loading}
              className="h-8 px-3.5 rounded-xl bg-light-primary text-white font-bold text-[11px] shrink-0 cursor-pointer disabled:opacity-50"
            >
              {loading ? 'در حال دریافت...' : 'ثبت و دریافت نرخ'}
            </button>
          </form>
        </div>
      )}

      {errorMsg && (
        <div
          role="alert"
          className="mt-1.5 px-2.5 py-1 rounded-xl bg-rose-500/10 border border-rose-500/25 text-rose-700 dark:text-rose-300 text-[11px] flex items-center justify-between gap-2"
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
