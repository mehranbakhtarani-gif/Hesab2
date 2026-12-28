import React from 'react';
import { Icon } from './Icon';
import { PRIMARY_NAV_ITEMS, UI_ACCENT_PRESETS } from '../../core/services/enterpriseEngines';
import {
  HEADER_ACTION_META,
  OVERVIEW_CARD_META,
  resolveScopedUiOption,
  resolveScopedUiValue,
  type AllTargetScope,
  type OverviewCardKey,
  type UiLayoutPreferences,
} from '../../core/storage/uiLayoutPrefs';
import { toPersianDigits } from '../../core/domain/accountingData';
import type { NavTab, ThemeMode, UserPreferences } from '../../core/domain/types';

export type StudioPreviewTab = 'appearance' | 'header' | 'navigation' | 'cards';

interface StudioLivePreviewStageProps {
  activeTab: StudioPreviewTab;
  targetScope: AllTargetScope;
  layout: UiLayoutPreferences;
  themeMode: ThemeMode;
  userPrefs: UserPreferences;
  navLayoutMode: 'topbar' | 'rail';
  fullWidthMode: boolean;
  execMode: boolean;
  cardVis: Record<OverviewCardKey, boolean>;
  previewActiveTab: NavTab;
  onSelectPreviewTab: (tab: NavTab) => void;
  open: boolean;
  onToggleOpen: () => void;
  pinned?: boolean;
  onTogglePin?: () => void;
}

const SCOPE_LABELS: Record<AllTargetScope, string> = {
  all: 'نمای کلی سیستم',
  mobile: 'پیش‌نمایش موبایل',
  tablet: 'پیش‌نمایش تبلت',
  desktop: 'پیش‌نمایش دسکتاپ',
};

const TAB_TITLE_MAP: Record<StudioPreviewTab, string> = {
  appearance: 'پوسته، شیشه و دکمه‌ها',
  header: 'هدر، ابزارها و نوار ارز',
  navigation: 'ناوبری، سایدبار و داک',
  cards: 'کارت‌های واقعی داشبورد',
};

export const StudioLivePreviewStage: React.FC<StudioLivePreviewStageProps> = ({
  activeTab,
  targetScope,
  layout,
  themeMode,
  userPrefs,
  navLayoutMode,
  fullWidthMode,
  execMode,
  cardVis,
  previewActiveTab,
  onSelectPreviewTab,
  open,
  onToggleOpen,
  pinned = false,
  onTogglePin,
}) => {
  const isDarkSurface =
    themeMode === 'dark' || themeMode === 'aura' || layout.ambientAtmosphere === 'oled';

  const accentDef =
    UI_ACCENT_PRESETS.find((p) => p.id === (userPrefs.uiAccentPreset ?? 'billion-crimson')) ??
    UI_ACCENT_PRESETS[0];
  const accentHex = isDarkSurface ? accentDef.darkPrimaryHex : accentDef.primaryHex;

  // Resolve device-scoped geometry and visual styles
  const headerH = resolveScopedUiValue(layout, targetScope, 'headerHeightPx');
  const headerR = resolveScopedUiValue(layout, targetScope, 'headerRadiusPx');
  const headerTop = resolveScopedUiValue(layout, targetScope, 'headerTopGapPx');
  const headerBottom = resolveScopedUiValue(layout, targetScope, 'headerBottomGapPx');
  const headerInset = resolveScopedUiValue(layout, targetScope, 'headerSideInsetPx');
  const headerMaxW = resolveScopedUiValue(layout, targetScope, 'headerMaxWidthPx');
  const headerStyle = resolveScopedUiOption(layout, targetScope, 'headerStyle');

  const navWidth = resolveScopedUiValue(layout, targetScope, 'navWidthPx');
  const navStyle = resolveScopedUiOption(layout, targetScope, 'navStyle');
  const navSize = resolveScopedUiOption(layout, targetScope, 'navSize');
  const navTabH = resolveScopedUiValue(layout, targetScope, 'navTabHeightPx');
  const navTabPx = resolveScopedUiValue(layout, targetScope, 'navTabPaddingPx');
  const navGap = resolveScopedUiValue(layout, targetScope, 'navItemGapPx');
  const contentMaxW = resolveScopedUiValue(layout, targetScope, 'contentMaxWidthPx');

  const dockWidth = resolveScopedUiValue(layout, targetScope, 'dockWidthPct');
  const dockHeight = resolveScopedUiValue(layout, targetScope, 'dockHeightPx');
  const dockRadius = resolveScopedUiValue(layout, targetScope, 'dockRadiusPx');
  const dockBottom = resolveScopedUiValue(layout, targetScope, 'dockBottomGapPx');
  const dockShowLabels = resolveScopedUiOption(layout, targetScope, 'dockShowLabels');

  const cardRadius = resolveScopedUiValue(layout, targetScope, 'cardRadiusPx');
  const sectionGap = resolveScopedUiValue(layout, targetScope, 'sectionGapPx');
  const pagePadding = resolveScopedUiValue(layout, targetScope, 'pagePaddingPx');
  const cardStyle = resolveScopedUiOption(layout, targetScope, 'cardStyle');
  const cardDensity = resolveScopedUiOption(layout, targetScope, 'cardDensity');

  const isMobileFrame = targetScope === 'mobile';
  const isTabletFrame = targetScope === 'tablet';
  const showMiniSidebar = !isMobileFrame && !isTabletFrame && navLayoutMode === 'rail';
  const showMiniDock = isMobileFrame || isTabletFrame || activeTab === 'navigation';
  const showMiniHeaderNav = !isMobileFrame && !showMiniSidebar && layout.showHeaderNav !== false;

  const effectiveHeaderR = headerStyle === 'floating' ? Math.max(headerR, 24) : headerR;
  const effectiveHeaderInset =
    headerStyle === 'floating' || effectiveHeaderR > 0
      ? Math.max(headerInset, headerStyle === 'floating' ? 14 : 10)
      : headerInset;
  const effectiveHeaderTop = headerStyle === 'floating' ? Math.max(headerTop, 6) : headerTop;
  const effectiveHeaderBottom = headerStyle === 'floating' ? Math.max(headerBottom, 12) : headerBottom;

  const orderedNavItems = layout.navOrder
    .map((id) => PRIMARY_NAV_ITEMS.find((p) => p.id === id))
    .filter(
      (x): x is (typeof PRIMARY_NAV_ITEMS)[number] =>
        Boolean(x) && (x!.id === 'overview' || !layout.hiddenNavTabs.includes(x!.id))
    );

  const activeHeaderActions = (layout.headerActions ?? [])
    .map((id) => HEADER_ACTION_META.find((m) => m.id === id))
    .filter((x): x is (typeof HEADER_ACTION_META)[number] => Boolean(x));

  const visibleCards = layout.overviewCardOrder.filter((key) => {
    if (cardVis[key] === false) return false;
    if (execMode && (key === 'hubMap' || key === 'ledgers')) return false;
    return true;
  });

  const bgSceneMode = layout.bgSceneMode ?? 'warehouse';
  const bgOpacity = Math.max(0.15, Math.min(1, (layout.bgOpacityPct ?? 100) / 100));
  const showAmbientOrbs = layout.ambientOrbsEnabled !== false && layout.motionLevel !== 'off';
  const headerShadow = layout.headerShadow ?? 'soft';
  const cardDepth = layout.cardDepthMode ?? 'soft';
  const dockAlign = layout.dockAlign ?? 'center';
  const navIconSize = layout.navIconSize ?? 'md';
  const miniIconCls =
    navIconSize === 'sm' ? 'w-2 h-2' : navIconSize === 'lg' ? 'w-3.5 h-3.5' : 'w-2.5 h-2.5';
  const miniDockIconCls =
    navIconSize === 'sm' ? 'w-2.5 h-2.5' : navIconSize === 'lg' ? 'w-4 h-4' : 'w-3 h-3';

  // Canvas background matching themeMode + bgSceneMode + ambientAtmosphere + texture
  const canvasGradient =
    layout.ambientAtmosphere === 'oled' && isDarkSurface
      ? 'linear-gradient(155deg, #020306 0%, #070a14 100%)'
      : layout.ambientAtmosphere === 'paper'
      ? isDarkSurface
        ? 'linear-gradient(145deg, #1d1610 0%, #2a2016 100%)'
        : 'linear-gradient(145deg, #fcf5e8 0%, #f1e2c9 100%)'
      : layout.ambientAtmosphere === 'calm-aurora'
      ? isDarkSurface
        ? 'linear-gradient(145deg, #0c1228 0%, #192444 55%, #0e2926 100%)'
        : 'linear-gradient(145deg, #e7ecff 0%, #dff2ff 55%, #d3fae8 100%)'
      : layout.ambientAtmosphere === 'ocean-mist'
      ? isDarkSurface
        ? 'linear-gradient(145deg, #071b28 0%, #0d2e3d 100%)'
        : 'linear-gradient(145deg, #daf1ff 0%, #c8fbf0 100%)'
      : bgSceneMode === 'studio-clean'
      ? isDarkSurface
        ? '#0b1120'
        : '#f1f5f9'
      : isDarkSurface
      ? 'linear-gradient(145deg, #0d1526 0%, #17233b 100%)'
      : 'linear-gradient(145deg, #eef2f7 0%, #dde6f2 100%)';

  const textureOverlay =
    layout.backgroundTexture === 'mesh'
      ? {
          backgroundImage: isDarkSurface
            ? 'linear-gradient(to right, rgba(226,232,240,0.065) 1px, transparent 1px), linear-gradient(to bottom, rgba(226,232,240,0.065) 1px, transparent 1px)'
            : 'linear-gradient(to right, rgba(15,23,42,0.065) 1px, transparent 1px), linear-gradient(to bottom, rgba(15,23,42,0.065) 1px, transparent 1px)',
          backgroundSize: '18px 18px',
        }
      : layout.backgroundTexture === 'dots'
      ? {
          backgroundImage: isDarkSurface
            ? 'radial-gradient(rgba(226,232,240,0.14) 1px, transparent 1px)'
            : 'radial-gradient(rgba(15,23,42,0.15) 1px, transparent 1px)',
          backgroundSize: '12px 12px',
        }
      : layout.backgroundTexture === 'diagonal'
      ? {
          backgroundImage: isDarkSurface
            ? 'repeating-linear-gradient(135deg, rgba(226,232,240,0.06) 0, rgba(226,232,240,0.06) 1px, transparent 1px, transparent 10px)'
            : 'repeating-linear-gradient(135deg, rgba(15,23,42,0.055) 0, rgba(15,23,42,0.055) 1px, transparent 1px, transparent 10px)',
        }
      : undefined;

  const resolvedShadow =
    cardDepth === 'flat'
      ? 'none'
      : cardDepth === 'deep'
      ? isDarkSurface
        ? '0 10px 24px -8px rgba(2, 6, 23, 0.72)'
        : '0 10px 22px -8px rgba(15, 23, 42, 0.28)'
      : cardStyle === 'elevated'
      ? '0 8px 18px -8px rgba(15, 23, 42, 0.35)'
      : cardStyle === 'glass'
      ? '0 4px 12px -6px rgba(15, 23, 42, 0.18)'
      : 'none';

  const cardSurfaceStyle: React.CSSProperties = {
    borderRadius: `${Math.max(5, Math.round(cardRadius * 0.55))}px`,
    padding:
      cardDensity === 'compact'
        ? '5px 7px'
        : cardDensity === 'spacious'
        ? '10px 11px'
        : '7px 9px',
    backdropFilter: cardStyle === 'flat' ? 'none' : `blur(${Math.min(14, layout.glassBlurPx)}px)`,
    backgroundColor:
      cardStyle === 'flat'
        ? isDarkSurface
          ? 'rgba(20, 30, 50, 0.88)'
          : 'rgba(241, 245, 249, 0.9)'
        : cardStyle === 'elevated'
        ? isDarkSurface
          ? 'rgba(18, 27, 46, 0.94)'
          : 'rgba(255, 255, 255, 0.94)'
        : cardStyle === 'bordered'
        ? isDarkSurface
          ? 'rgba(18, 27, 46, 0.84)'
          : 'rgba(255, 255, 255, 0.84)'
        : isDarkSurface
        ? `rgba(17, 25, 42, ${Math.min(0.95, Math.max(0.28, layout.glassOpacityPct / 100 + 0.16))})`
        : `rgba(255, 255, 255, ${Math.min(0.96, Math.max(0.28, layout.glassOpacityPct / 100 + 0.2))})`,
    border:
      cardStyle === 'flat'
        ? '1px solid transparent'
        : cardStyle === 'bordered'
        ? `1.5px solid ${isDarkSurface ? 'rgba(226,232,240,0.3)' : 'rgba(15,23,42,0.24)'}`
        : `1px solid ${isDarkSurface ? 'rgba(226,232,240,0.16)' : 'rgba(15,23,42,0.1)'}`,
    boxShadow: resolvedShadow,
  };

  const renderMiniCardBody = (cardKey: OverviewCardKey) => {
    const label = OVERVIEW_CARD_META.find((m) => m.key === cardKey)?.label ?? cardKey;
    const isDenseTable = userPrefs.tableDensity === 'compact';

    if (cardKey === 'riskAlerts') {
      return (
        <div className="space-y-1">
          <div className="flex items-center justify-between gap-1">
            <span className="text-[8.5px] font-bold truncate flex items-center gap-1">
              <span className="w-1.5 h-1.5 rounded-full bg-rose-500 shrink-0" />
              <span>{label}</span>
            </span>
            <span className="px-1.5 py-0.5 rounded-full bg-rose-500/15 text-rose-600 dark:text-rose-300 text-[7.5px] font-extrabold tabular-nums">
              {toPersianDigits(2)} فوری
            </span>
          </div>
          <div className="flex items-center justify-between text-[7.5px] opacity-80">
            <span className="truncate">چک سررسید نزدیک (صادرات)</span>
            <span className="font-bold tabular-nums shrink-0">{toPersianDigits('48.5')}M</span>
          </div>
        </div>
      );
    }

    if (cardKey === 'kpis') {
      return (
        <div className="space-y-1">
          <div className="flex items-center justify-between gap-1">
            <span className="text-[8px] font-semibold opacity-75">فروش کل ماه</span>
            <span className="text-[7.5px] font-extrabold text-emerald-600 dark:text-emerald-400 tabular-nums">
              +{toPersianDigits(18)}٪
            </span>
          </div>
          <div className="flex items-end justify-between gap-1.5">
            <span className="text-[10px] font-extrabold tabular-nums" style={{ color: accentHex }}>
              {toPersianDigits('1,420')}M
            </span>
            <div className="flex items-end gap-0.5 h-3.5" aria-hidden="true">
              {[42, 65, 52, 85, 70, 100].map((h, idx) => (
                <span
                  key={idx}
                  className="w-1 rounded-t-xs"
                  style={{
                    height: `${h}%`,
                    backgroundColor: idx === 5 ? accentHex : isDarkSurface ? 'rgba(148,163,184,0.4)' : 'rgba(100,116,139,0.35)',
                  }}
                />
              ))}
            </div>
          </div>
        </div>
      );
    }

    if (cardKey === 'ledgers') {
      return (
        <div className="space-y-0.5">
          <div className="text-[8px] font-bold opacity-80 mb-0.5">{label}</div>
          {[
            { name: 'صندوق و بانک', val: '812M' },
            { name: 'حساب دریافتنی', val: '435M' },
          ].map((row) => (
            <div
              key={row.name}
              className={`flex items-center justify-between text-[7.5px] border-t ${
                isDarkSurface ? 'border-white/10' : 'border-slate-900/8'
              } ${isDenseTable ? 'py-0.5' : 'py-1'}`}
            >
              <span className="truncate opacity-85">{row.name}</span>
              <span className="font-bold tabular-nums">{toPersianDigits(row.val)}</span>
            </div>
          ))}
        </div>
      );
    }

    if (cardKey === 'hubMap') {
      return (
        <div className="space-y-1">
          <div className="text-[8px] font-bold opacity-85 truncate">{label}</div>
          <div className="grid grid-cols-3 gap-1 text-[7px] font-bold">
            {[
              { name: 'مرکزی', ok: true },
              { name: 'غرب', ok: true },
              { name: 'تهرانپارس', ok: false },
            ].map((w) => (
              <span
                key={w.name}
                className={`px-1 py-0.5 rounded-md flex items-center justify-center gap-0.5 truncate ${
                  w.ok
                    ? 'bg-emerald-500/14 text-emerald-700 dark:text-emerald-300'
                    : 'bg-amber-500/18 text-amber-700 dark:text-amber-300'
                }`}
              >
                <span className={`w-1 h-1 rounded-full ${w.ok ? 'bg-emerald-500' : 'bg-amber-500'}`} />
                <span className="truncate">{w.name}</span>
              </span>
            ))}
          </div>
        </div>
      );
    }

    if (cardKey === 'liquidity') {
      return (
        <div className="space-y-1">
          <div className="flex items-center justify-between gap-1 text-[8px] font-bold">
            <span className="truncate">تراز نقدینگی ۷ روزه</span>
            <span className="tabular-nums text-sky-600 dark:text-sky-400">{toPersianDigits('94')}٪</span>
          </div>
          <div className="h-1.5 rounded-full bg-slate-400/25 overflow-hidden flex">
            <span className="h-full rounded-full" style={{ width: '68%', backgroundColor: accentHex }} />
          </div>
        </div>
      );
    }

    // calendar heatmap
    return (
      <div className="space-y-1">
        <div className="text-[8px] font-bold opacity-80 truncate">{label}</div>
        <div className="grid grid-cols-7 gap-0.5">
          {[1, 2, 1, 3, 2, 0, 2].map((lvl, idx) => (
            <span
              key={idx}
              className={`h-2.5 rounded-[3px] ${
                lvl === 3
                  ? 'bg-emerald-500'
                  : lvl === 2
                  ? 'bg-emerald-500/55'
                  : lvl === 1
                  ? 'bg-rose-400/50'
                  : 'bg-slate-400/20'
              }`}
            />
          ))}
        </div>
      </div>
    );
  };

  return (
    <div className="rounded-2xl border border-light-outline-variant/85 dark:border-dark-outline-variant/85 bg-light-surface-container/80 dark:bg-dark-surface-container/80 overflow-hidden shadow-sm">
      {/* Stage Top Pill Header */}
      <div className="px-3 py-1.5 flex items-center justify-between gap-2 border-b border-light-outline-variant/65 dark:border-dark-outline-variant/65 bg-light-surface-container-lowest/90 dark:bg-dark-surface-container-low/90">
        <div className="flex items-center gap-1.5 min-w-0">
          <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse shrink-0" aria-hidden="true" />
          <span className="text-[10.5px] font-bold text-light-on-surface dark:text-dark-on-surface truncate">
            پیش‌نمایش زنده: {TAB_TITLE_MAP[activeTab]}
          </span>
          <span className="px-1.5 py-0.5 rounded-md bg-light-primary/12 text-light-primary dark:text-dark-primary text-[9px] font-bold shrink-0 whitespace-nowrap">
            {SCOPE_LABELS[targetScope]}
          </span>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          {onTogglePin && (
            <button
              type="button"
              onClick={onTogglePin}
              aria-pressed={pinned}
              className={`px-1.5 py-0.5 rounded-md text-[9.5px] font-bold inline-flex items-center gap-0.5 cursor-pointer transition-colors whitespace-nowrap ${
                pinned
                  ? 'bg-indigo-600 text-white'
                  : 'bg-light-surface-container dark:bg-dark-surface-container text-light-on-surface-variant hover:text-light-on-surface'
              }`}
            >
              <Icon name="push_pin" className="w-3 h-3" aria-hidden="true" />
              <span>{pinned ? 'سنجاق شده' : 'سنجاق'}</span>
            </button>
          )}
          <button
            type="button"
            onClick={onToggleOpen}
            className="text-[10px] font-bold text-light-primary dark:text-dark-primary hover:underline cursor-pointer inline-flex items-center gap-0.5 shrink-0 whitespace-nowrap"
          >
            <span>{open ? 'جمع کردن' : 'نمایش زنده'}</span>
            <Icon name={open ? 'expand_less' : 'expand_more'} className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        </div>
      </div>

      {open && (
        <div
          className={`p-2 bg-slate-900/[0.04] dark:bg-black/25 ${
            pinned ? 'max-h-[148px] overflow-y-auto overscroll-contain' : ''
          }`}
        >
          {/* Device Viewport Silhouette Frame */}
          <div
            className={`mx-auto transition-all duration-200 overflow-hidden border shadow-md relative ${
              isDarkSurface
                ? 'border-white/18 text-slate-100'
                : 'border-slate-900/16 text-slate-900'
            } ${
              isMobileFrame
                ? 'w-[228px] max-w-full rounded-[22px]'
                : isTabletFrame
                ? 'w-[298px] max-w-full rounded-[18px]'
                : 'w-full rounded-xl'
            }`}
            style={{ background: canvasGradient }}
          >
            {bgSceneMode === 'warehouse' && (
              <div
                aria-hidden="true"
                className="absolute inset-0 pointer-events-none"
                style={{
                  background: isDarkSurface
                    ? 'radial-gradient(circle at 60% 45%, rgba(56, 189, 248, 0.14), rgba(15, 23, 42, 0.3) 65%)'
                    : 'radial-gradient(circle at 60% 45%, rgba(14, 165, 233, 0.1), rgba(255, 255, 255, 0.22) 65%)',
                  opacity: bgOpacity,
                  filter: (layout.bgBlurPx ?? 0) > 0 ? `blur(${Math.min(6, Math.round((layout.bgBlurPx ?? 0) / 3))}px)` : undefined,
                }}
              />
            )}
            {showAmbientOrbs && (
              <>
                <span
                  aria-hidden="true"
                  className="absolute -top-6 -start-6 w-24 h-24 rounded-full pointer-events-none blur-xl"
                  style={{
                    backgroundColor:
                      layout.ambientAtmosphere === 'paper'
                        ? 'rgba(245, 158, 11, 0.25)'
                        : layout.ambientAtmosphere === 'ocean-mist'
                        ? 'rgba(6, 182, 212, 0.28)'
                        : 'rgba(99, 102, 241, 0.28)',
                  }}
                />
                <span
                  aria-hidden="true"
                  className="absolute -bottom-6 -end-6 w-24 h-24 rounded-full pointer-events-none blur-xl"
                  style={{
                    backgroundColor:
                      layout.ambientAtmosphere === 'paper'
                        ? 'rgba(217, 119, 6, 0.22)'
                        : 'rgba(16, 185, 129, 0.24)',
                  }}
                />
              </>
            )}
            {textureOverlay && (
              <div
                aria-hidden="true"
                className="absolute inset-0 pointer-events-none"
                style={textureOverlay}
              />
            )}

            {/* Simulated Device Chrome Top Strip */}
            {isMobileFrame ? (
              <div
                className={`relative z-10 h-3.5 px-3 flex items-center justify-between text-[7.5px] font-bold ${
                  isDarkSurface ? 'bg-black/35 text-slate-300' : 'bg-white/45 text-slate-700'
                }`}
              >
                <span className="tabular-nums">{toPersianDigits('09:41')}</span>
                <span className="w-10 h-1.5 rounded-full bg-current opacity-35" />
                <span className="tabular-nums">{toPersianDigits('5G')}</span>
              </div>
            ) : (
              <div
                className={`relative z-10 h-4 px-2.5 flex items-center justify-between border-b ${
                  isDarkSurface
                    ? 'bg-slate-950/45 border-white/10 text-slate-300'
                    : 'bg-white/60 border-slate-900/10 text-slate-600'
                }`}
              >
                <div className="flex items-center gap-1" aria-hidden="true">
                  <span className="w-1.5 h-1.5 rounded-full bg-rose-400" />
                  <span className="w-1.5 h-1.5 rounded-full bg-amber-400" />
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
                </div>
                <span className="text-[8px] font-semibold opacity-75">
                  {isTabletFrame ? 'نمایشگر تبلت · ۷۶۸px+' : 'Billion Hesab ERP · دسکتاپ'}
                </span>
              </div>
            )}

            {/* Inner Viewport Surface */}
            <div className="relative z-10 flex flex-col">
              {/* Mini Header Wrapper respecting topGap / bottomGap / sideInset */}
              <div
                className="transition-all"
                style={{
                  paddingTop: `${Math.round(effectiveHeaderTop * 0.45)}px`,
                  paddingBottom: `${Math.max(3, Math.round(effectiveHeaderBottom * 0.4))}px`,
                  paddingInline: `${Math.round(effectiveHeaderInset * 0.4)}px`,
                }}
              >
                <div
                  className="mx-auto flex items-center justify-between gap-1 px-2 transition-all border"
                  style={{
                    width:
                      !isMobileFrame && !fullWidthMode
                        ? `${Math.max(60, Math.min(100, Math.round((headerMaxW / 1600) * 100)))}%`
                        : '100%',
                    minHeight: `${Math.max(26, Math.round(headerH * 0.56))}px`,
                    borderRadius: `${Math.min(20, Math.round(effectiveHeaderR * 0.65))}px`,
                    backdropFilter: headerStyle === 'solid' ? 'none' : 'blur(12px)',
                    borderColor:
                      headerStyle === 'minimal'
                        ? 'transparent'
                        : isDarkSurface
                        ? 'rgba(226,232,240,0.2)'
                        : 'rgba(15,23,42,0.14)',
                    backgroundColor:
                      headerStyle === 'minimal'
                        ? 'transparent'
                        : headerStyle === 'solid'
                        ? isDarkSurface
                          ? '#131d31'
                          : '#ffffff'
                        : isDarkSurface
                        ? 'rgba(18, 27, 46, 0.84)'
                        : 'rgba(255, 255, 255, 0.86)',
                    boxShadow:
                      headerShadow === 'none'
                        ? 'none'
                        : headerShadow === 'strong'
                        ? '0 10px 22px -6px rgba(15, 23, 42, 0.36)'
                        : headerStyle === 'floating'
                        ? '0 6px 14px -6px rgba(15, 23, 42, 0.28)'
                        : headerStyle === 'solid'
                        ? '0 2px 6px -3px rgba(15, 23, 42, 0.16)'
                        : 'none',
                  }}
                >
                  {/* Brand Mark */}
                  <div className="flex items-center gap-1 min-w-0 shrink-0">
                    <span
                      className={`h-4.5 text-white flex items-center justify-center shrink-0 transition-all ${
                        layout.brandShape === 'square'
                          ? 'w-4.5 rounded-[3px]'
                          : layout.brandShape === 'rounded'
                          ? 'w-4.5 rounded-md'
                          : layout.brandShape === 'pill'
                          ? 'w-6 rounded-full'
                          : 'w-4.5 rounded-full'
                      }`}
                      style={{ backgroundColor: accentHex }}
                    >
                      <Icon name={layout.brandIconName || 'trending_up'} className="w-2.5 h-2.5" />
                    </span>
                    {layout.showHeaderBrandTitle !== false && (
                      <div className="leading-none">
                        <div className="text-[8.5px] font-extrabold truncate">بیلیون حساب</div>
                        {layout.showBrandSubtitle && !isMobileFrame && (
                          <div className="text-[6.8px] opacity-65">۱۴۰۴ · ERP</div>
                        )}
                      </div>
                    )}
                    {layout.showCompanyBadge && !isMobileFrame && (
                      <span
                        className={`px-1 py-0.5 rounded-full text-[6.5px] font-bold border truncate max-w-[44px] ${
                          isDarkSurface ? 'bg-slate-800/80 border-white/15' : 'bg-slate-100 border-slate-900/12'
                        }`}
                      >
                        بازرگانی
                      </span>
                    )}
                  </div>

                  {/* Mini Desktop Center Header Nav */}
                  {showMiniHeaderNav && (
                    <div
                      className={`flex items-center px-1 py-0.5 border transition-all overflow-hidden ${
                        navStyle === 'underline' || navStyle === 'minimal'
                          ? 'bg-transparent border-transparent'
                          : isDarkSurface
                          ? 'bg-slate-900/75 border-white/15'
                          : 'bg-white/90 border-slate-900/12'
                      } ${navStyle === 'boxed' ? 'rounded-md' : 'rounded-full'}`}
                      style={{ gap: `${Math.max(1, Math.round(navGap * 0.55))}px` }}
                    >
                      {orderedNavItems.slice(0, isTabletFrame ? 3 : 4).map((item) => {
                        const isAct = previewActiveTab === item.id;
                        const ic = layout.navTabIcons?.[item.id] || item.icon;
                        const showLabel = !layout.compactHeaderTabs || isAct;
                        return (
                          <button
                            key={`stage-top-${item.id}`}
                            type="button"
                            onClick={() => onSelectPreviewTab(item.id)}
                            className={`inline-flex items-center gap-0.5 cursor-pointer transition-all whitespace-nowrap font-bold ${
                              navSize === 'sm'
                                ? 'px-1 py-0.5 text-[7px]'
                                : navSize === 'lg'
                                ? 'px-2 py-1 text-[8.5px]'
                                : 'px-1.5 py-0.5 text-[7.5px]'
                            } ${navStyle === 'boxed' ? 'rounded-[4px]' : 'rounded-full'}`}
                            style={{
                              height: `${Math.max(16, Math.round(navTabH * 0.58))}px`,
                              paddingInline: `${Math.max(4, Math.round(navTabPx * 0.58))}px`,
                              ...(navStyle === 'underline'
                                ? {
                                    borderBottom: isAct
                                      ? `2px solid ${accentHex}`
                                      : '2px solid transparent',
                                    color: isAct ? accentHex : undefined,
                                    borderRadius: 0,
                                  }
                                : isAct
                                ? { backgroundColor: accentHex, color: '#ffffff' }
                                : {}),
                            }}
                          >
                            <Icon name={ic} className={`${miniIconCls} shrink-0`} />
                            {showLabel && <span>{item.label}</span>}
                          </button>
                        );
                      })}
                    </div>
                  )}

                  {/* Mini Utility Actions */}
                  <div className="flex items-center gap-0.5 shrink-0">
                    {activeHeaderActions.slice(0, isMobileFrame ? 3 : 5).map((act) => (
                      <span
                        key={`stage-act-${act.id}`}
                        title={act.label}
                        className={`w-4.5 h-4.5 rounded-full border inline-flex items-center justify-center ${
                          isDarkSurface
                            ? 'bg-slate-800/90 border-white/25 text-slate-100'
                            : 'bg-white/95 border-slate-900/20 text-slate-800'
                        }`}
                      >
                        <Icon name={act.icon} className="w-2.5 h-2.5" />
                      </span>
                    ))}
                    {activeHeaderActions.length > (isMobileFrame ? 3 : 5) && (
                      <span
                        className="text-[7px] font-extrabold px-1 rounded-full"
                        style={{
                          backgroundColor: `${accentHex}22`,
                          color: accentHex,
                        }}
                      >
                        +{toPersianDigits(activeHeaderActions.length - (isMobileFrame ? 3 : 5))}
                      </span>
                    )}
                  </div>
                </div>
              </div>

              {/* Mini FX Ticker Strip when enabled */}
              {layout.showRatesTicker && (
                <div className="px-2 pb-1">
                  <div
                    className={`px-2 py-0.5 rounded-lg border flex items-center justify-between gap-1 text-[7.5px] font-bold ${
                      isDarkSurface
                        ? 'bg-slate-900/80 border-white/15 text-slate-200'
                        : 'bg-white/88 border-slate-900/12 text-slate-800'
                    }`}
                  >
                    <span className="inline-flex items-center gap-1" style={{ color: accentHex }}>
                      <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                      <span>
                        نرخ زنده{' '}
                        <em className="not-italic opacity-75">
                          ({layout.tickerSpeed === 'slow' ? 'آرام' : layout.tickerSpeed === 'fast' ? 'سریع' : 'عادی'})
                        </em>
                      </span>
                    </span>
                    <div className="flex items-center gap-2 tabular-nums">
                      <span>دلار: {toPersianDigits('82,400')} ▲</span>
                      {!isMobileFrame && <span>طلا ۱۸: {toPersianDigits('5,980')} ▲</span>}
                    </div>
                  </div>
                </div>
              )}

              {/* Mini Content Body (Optional Sidebar + Realistic Cards Grid) */}
              <div
                className="flex items-stretch transition-all mx-auto"
                style={{
                  width:
                    !isMobileFrame && !isTabletFrame && !fullWidthMode
                      ? `${Math.max(62, Math.min(100, Math.round((contentMaxW / 1600) * 100)))}%`
                      : '100%',
                  gap: `${Math.max(4, Math.round(sectionGap * 0.4))}px`,
                  paddingInline: `${Math.max(5, Math.round(pagePadding * 0.4))}px`,
                  paddingBottom: showMiniDock ? '4px' : '8px',
                }}
              >
                {showMiniSidebar && (
                  <div
                    className="shrink-0 p-1 flex flex-col gap-1 border transition-all"
                    style={{
                      width: `${Math.round(navWidth * 0.28)}px`,
                      borderRadius: `${Math.max(6, Math.round(cardRadius * 0.45))}px`,
                      backgroundColor: isDarkSurface
                        ? 'rgba(18, 27, 46, 0.85)'
                        : 'rgba(255, 255, 255, 0.86)',
                      borderColor: isDarkSurface ? 'rgba(226,232,240,0.16)' : 'rgba(15,23,42,0.12)',
                    }}
                  >
                    {orderedNavItems.slice(0, 4).map((item) => {
                      const isAct = previewActiveTab === item.id;
                      const ic = layout.navTabIcons?.[item.id] || item.icon;
                      return (
                        <button
                          key={`stage-rail-${item.id}`}
                          type="button"
                          onClick={() => onSelectPreviewTab(item.id)}
                          className="w-full px-1.5 py-1 rounded-md flex items-center gap-1 text-[7.5px] font-bold cursor-pointer truncate"
                          style={isAct ? { backgroundColor: accentHex, color: '#fff' } : undefined}
                        >
                          <Icon name={ic} className="w-2.5 h-2.5 shrink-0" />
                          <span className="truncate">{item.label}</span>
                        </button>
                      );
                    })}
                  </div>
                )}

                <div className="flex-1 min-w-0 space-y-1.5">
                  {/* Quick actions & appearance bar strip */}
                  {(activeTab === 'appearance' || (activeTab === 'cards' && layout.showQuickActionsBar !== false)) && (
                    <div
                      className="flex items-center justify-between gap-1.5 px-2 py-1 rounded-xl border"
                      style={{
                        backgroundColor: isDarkSurface
                          ? 'rgba(22, 33, 56, 0.88)'
                          : 'rgba(255, 255, 255, 0.88)',
                        borderColor: isDarkSurface
                          ? 'rgba(226, 232, 240, 0.25)'
                          : 'rgba(15, 23, 42, 0.18)',
                      }}
                    >
                      <span className="text-[7.5px] font-bold opacity-85 truncate">
                        {activeTab === 'cards' ? 'نوار دسترسی سریع داشبورد' : 'کنتراست دکمه‌های شیشه‌ای و اقدام سریع'}
                      </span>
                      <div className="flex items-center gap-1 shrink-0">
                        <span className="bh-glass-btn px-1.5 py-0.5 rounded-full text-[7.5px] inline-flex items-center gap-0.5">
                          <Icon name="bolt" className="w-2.5 h-2.5" style={{ color: accentHex }} />
                          <span>فاکتور سریع</span>
                        </span>
                      </div>
                    </div>
                  )}

                  {/* Real Bento Cards Preview Grid */}
                  <div
                    className={`grid ${
                      isMobileFrame
                        ? 'grid-cols-1'
                        : layout.overviewGridCols === '3col' && !isTabletFrame
                        ? 'grid-cols-3'
                        : 'grid-cols-2'
                    }`}
                    style={{ gap: `${Math.max(4, Math.round(sectionGap * 0.35))}px` }}
                  >
                    {visibleCards.slice(0, isMobileFrame ? 2 : layout.overviewGridCols === '3col' ? 3 : 4).map((ck) => (
                      <div key={`stage-card-${ck}`} style={cardSurfaceStyle} className="min-w-0">
                        {renderMiniCardBody(ck)}
                      </div>
                    ))}
                  </div>
                </div>
              </div>

              {/* Mini Mobile/Tablet Interactive Bottom Dock */}
              {showMiniDock && (
                <div
                  className="px-2 transition-all"
                  style={{ paddingBottom: `${Math.max(4, Math.round(dockBottom * 0.45))}px` }}
                >
                  <div
                    className={`mx-auto flex items-center px-1 border shadow-md transition-all overflow-hidden ${
                      dockAlign === 'spread' ? 'justify-between px-2' : 'justify-around'
                    }`}
                    style={{
                      width: `${dockWidth}%`,
                      minHeight: `${Math.max(28, Math.round(dockHeight * 0.56))}px`,
                      borderRadius: `${Math.min(24, Math.round(dockRadius * 0.72))}px`,
                      gap: `${Math.max(1, Math.round(navGap * 0.5))}px`,
                      backgroundColor: isDarkSurface
                        ? 'rgba(14, 21, 38, 0.94)'
                        : 'rgba(255, 255, 255, 0.94)',
                      borderColor: isDarkSurface
                        ? 'rgba(226, 232, 240, 0.22)'
                        : 'rgba(15, 23, 42, 0.16)',
                    }}
                  >
                    {layout.mobileDockTabs.map((tabId) => {
                      const meta = PRIMARY_NAV_ITEMS.find((p) => p.id === tabId);
                      if (!meta) return null;
                      const isAct = previewActiveTab === tabId;
                      const ic = layout.navTabIcons?.[tabId] || meta.icon;
                      const showLbl =
                        dockShowLabels === 'always' || (dockShowLabels !== 'icons' && isAct);
                      return (
                        <button
                          key={`stage-dock-${tabId}`}
                          type="button"
                          onClick={() => onSelectPreviewTab(tabId)}
                          className={`flex items-center justify-center gap-0.5 py-0.5 px-1.5 cursor-pointer transition-all min-w-0 ${
                            navStyle === 'boxed' ? 'rounded-md' : 'rounded-full'
                          }`}
                          style={isAct ? { backgroundColor: accentHex, color: '#ffffff' } : undefined}
                        >
                          <Icon name={ic} className={`${miniDockIconCls} shrink-0`} />
                          {showLbl && (
                            <span className="text-[7.5px] font-bold leading-tight truncate max-w-[40px]">
                              {meta.label}
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
