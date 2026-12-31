import React, { useEffect, useRef, useState } from 'react';
import { motion } from 'motion/react';
import { Icon } from './Icon';
import {
  BH_SPRING_SOFT,
  BH_TRANSITION_FAST,
  triggerHaptic,
  useMotionAllowed,
} from './MotionPrimitives';
import { StudioLivePreviewStage, type StudioPreviewTab } from './StudioLivePreviewStage';
import { PRIMARY_NAV_ITEMS, UI_ACCENT_PRESETS } from '../../core/services/enterpriseEngines';
import { loadStored, saveStored } from '../../core/storage/localStorage';
import {
  AMBIENT_ATMOSPHERE_META,
  BACKGROUND_TEXTURE_OPTIONS,
  BRAND_ICON_OPTIONS,
  BRAND_SHAPE_OPTIONS,
  CARD_DENSITY_OPTIONS,
  CARD_DEPTH_OPTIONS,
  CARD_STYLE_OPTIONS,
  clearDeviceScopedOverrides,
  DEFAULT_HEADER_ACTIONS,
  DEFAULT_UI_LAYOUT_PREFS,
  DOCK_ALIGN_OPTIONS,
  DOCK_SHOW_LABELS_OPTIONS,
  getViewportDeviceScope,
  HEADER_ACTION_META,
  HEADER_SHADOW_OPTIONS,
  HEADER_STYLE_OPTIONS,
  IRAN_FX_SITE_PRESETS,
  loadUiLayoutPrefs,
  MAX_MOBILE_DOCK_TABS,
  moveItemInList,
  NAV_ICON_SIZE_OPTIONS,
  NAV_SIZE_OPTIONS,
  NAV_STYLE_OPTIONS,
  NAV_TAB_ICON_CHOICES,
  OVERVIEW_CARD_META,
  OVERVIEW_GRID_COLS_OPTIONS,
  resetUiLayoutPrefs,
  resolveScopedUiOption,
  resolveScopedUiValue,
  saveUiLayoutPrefs,
  TICKER_SPEED_OPTIONS,
  updateScopedUiPrefs,
  WORKSPACE_PRESETS,
  type AllTargetScope,
  type DeviceScopedNumericKey,
  type DeviceScopedUiOverrides,
  type DeviceTargetScope,
  type HeaderActionId,
  type MotionLevel,
  type OverviewCardKey,
  type UiLayoutPreferences,
  type WorkspacePresetDef,
} from '../../core/storage/uiLayoutPrefs';
import { toPersianDigits } from '../../core/domain/accountingData';
import type { NavTab, ThemeMode, TopBarPreferences, UserPreferences } from '../../core/domain/types';

interface CustomizationStudioDrawerProps {
  open: boolean;
  onClose: () => void;
  themeMode: ThemeMode;
  onChangeThemeMode: (mode: ThemeMode) => void;
  userPrefs: UserPreferences;
  onUpdateUserPrefs: (updater: (prev: UserPreferences) => UserPreferences) => void;
  navLayoutMode: 'topbar' | 'rail';
  onChangeNavLayoutMode: (mode: 'topbar' | 'rail') => void;
  fullWidthMode: boolean;
  onToggleFullWidthMode: () => void;
  fontScale: 'sm' | 'md' | 'lg';
  onChangeFontScale: (s: 'sm' | 'md' | 'lg') => void;
  highContrast: boolean;
  onToggleHighContrast: () => void;
  onOpenAiCustomize?: () => void;
  onOpenSpotlightTour?: () => void;
  onApplyWorkspacePreset?: (preset: WorkspacePresetDef) => void;
  onNotify: (msg: string) => void;
}

const DEFAULT_CARDS_VIS: Record<OverviewCardKey, boolean> = {
  riskAlerts: true,
  kpis: true,
  ledgers: true,
  hubMap: true,
  liquidity: true,
  calendar: true,
};

const SCOPE_OPTIONS: Array<{
  id: AllTargetScope;
  label: string;
  icon: string;
  hint: string;
}> = [
  { id: 'all', label: 'همه', icon: 'devices', hint: 'پایه سراسری برای کل دستگاه‌ها' },
  { id: 'mobile', label: 'موبایل', icon: 'smartphone', hint: 'نمایشگرهای کوچک تا ۷۶۷px' },
  { id: 'tablet', label: 'تبلت', icon: 'tablet', hint: '۷۶۸ تا ۱۰۲۳px (داک کامل)' },
  { id: 'desktop', label: 'دسکتاپ', icon: 'desktop_windows', hint: '۱۰۲۴px به بالا (منوی بالا یا کناری)' },
];

const STUDIO_TABS: Array<{ id: StudioPreviewTab; label: string; icon: string }> = [
  { id: 'appearance', label: 'فضا و پوسته', icon: 'palette' },
  { id: 'header', label: 'هدر و ارز', icon: 'web_asset' },
  { id: 'navigation', label: 'ناوبری و داک', icon: 'dock_to_bottom' },
  { id: 'cards', label: 'کارت‌ها و صفحه', icon: 'view_quilt' },
];

function formatRangeUnit(value: number, unit: 'px' | '%'): string {
  return `${toPersianDigits(value)}${unit}`;
}

export const CustomizationStudioDrawer: React.FC<CustomizationStudioDrawerProps> = ({
  open,
  onClose,
  themeMode,
  onChangeThemeMode,
  userPrefs,
  onUpdateUserPrefs,
  navLayoutMode,
  onChangeNavLayoutMode,
  fullWidthMode,
  onToggleFullWidthMode,
  fontScale,
  onChangeFontScale,
  highContrast,
  onToggleHighContrast,
  onOpenAiCustomize,
  onOpenSpotlightTour,
  onApplyWorkspacePreset,
  onNotify,
}) => {
  const [activeTab, setActiveTab] = useState<StudioPreviewTab>('appearance');
  const [layout, setLayout] = useState<UiLayoutPreferences>(() => loadUiLayoutPrefs());
  const [cardVis, setCardVis] = useState<Record<OverviewCardKey, boolean>>(() => ({
    ...DEFAULT_CARDS_VIS,
    ...loadStored<Partial<Record<OverviewCardKey, boolean>>>('bh_overview_cards', {}),
  }));
  const [draftRatesUrl, setDraftRatesUrl] = useState<string>(() => loadUiLayoutPrefs().ratesSourceUrl);
  const [livePreviewMode, setLivePreviewMode] = useState<boolean>(true);
  const [editingIconTab, setEditingIconTab] = useState<NavTab | null>(null);
  const [previewStageOpen, setPreviewStageOpen] = useState<boolean>(true);
  const [previewPinned, setPreviewPinned] = useState<boolean>(false);
  const [previewActiveTab, setPreviewActiveTab] = useState<NavTab>('overview');
  const [targetScope, setTargetScope] = useState<AllTargetScope>(() => getViewportDeviceScope());

  const asideRef = useRef<HTMLElement | null>(null);
  const bodyScrollRef = useRef<HTMLDivElement | null>(null);
  const motionAllowed = useMotionAllowed();

  useEffect(() => {
    if (!open) return;
    const loaded = loadUiLayoutPrefs();
    setLayout(loaded);
    setDraftRatesUrl(loaded.ratesSourceUrl);
    setCardVis({
      ...DEFAULT_CARDS_VIS,
      ...loadStored<Partial<Record<OverviewCardKey, boolean>>>('bh_overview_cards', {}),
    });
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  useEffect(() => {
    if (!open) return;
    const asideEl = asideRef.current;
    if (!asideEl) return;

    const findScrollableAncestor = (startEl: EventTarget | null): HTMLElement | null => {
      let node = startEl instanceof HTMLElement ? startEl : null;
      while (node && node !== asideEl) {
        const st = window.getComputedStyle(node);
        const canScrollY =
          (st.overflowY === 'auto' || st.overflowY === 'scroll') &&
          node.scrollHeight > node.clientHeight + 1;
        if (canScrollY) return node;
        node = node.parentElement;
      }
      const bodyEl = bodyScrollRef.current;
      if (bodyEl && bodyEl.scrollHeight > bodyEl.clientHeight + 1) {
        return bodyEl;
      }
      return null;
    };

    let lastTouchY = 0;

    const handleWheel = (e: WheelEvent) => {
      if (Math.abs(e.deltaY) < Math.abs(e.deltaX)) return;
      const scroller = findScrollableAncestor(e.target);
      if (!scroller) {
        e.preventDefault();
        return;
      }
      const atTop = scroller.scrollTop <= 0 && e.deltaY < 0;
      const atBottom =
        scroller.scrollTop + scroller.clientHeight >= scroller.scrollHeight - 1 && e.deltaY > 0;
      if (atTop || atBottom) {
        e.preventDefault();
      }
    };

    const handleTouchStart = (e: TouchEvent) => {
      if (e.touches.length === 1) lastTouchY = e.touches[0].clientY;
    };

    const handleTouchMove = (e: TouchEvent) => {
      if (e.touches.length !== 1) return;
      if (e.target instanceof HTMLInputElement && e.target.type === 'range') return;
      const curY = e.touches[0].clientY;
      const deltaY = lastTouchY - curY;
      lastTouchY = curY;

      const scroller = findScrollableAncestor(e.target);
      if (!scroller) {
        if (e.cancelable) e.preventDefault();
        return;
      }
      const atTop = scroller.scrollTop <= 0 && deltaY < 0;
      const atBottom =
        scroller.scrollTop + scroller.clientHeight >= scroller.scrollHeight - 1 && deltaY > 0;
      if ((atTop || atBottom) && e.cancelable) {
        e.preventDefault();
      }
    };

    asideEl.addEventListener('wheel', handleWheel, { passive: false });
    asideEl.addEventListener('touchstart', handleTouchStart, { passive: true });
    asideEl.addEventListener('touchmove', handleTouchMove, { passive: false });
    return () => {
      asideEl.removeEventListener('wheel', handleWheel);
      asideEl.removeEventListener('touchstart', handleTouchStart);
      asideEl.removeEventListener('touchmove', handleTouchMove);
    };
  }, [open, activeTab, previewPinned]);

  if (!open) return null;

  const isAll = targetScope === 'all';
  const isMobile = targetScope === 'mobile';
  const isTablet = targetScope === 'tablet';
  const isDesktop = targetScope === 'desktop';
  const activeScopeObj = SCOPE_OPTIONS.find((s) => s.id === targetScope);
  const currentScopedOverrides =
    targetScope !== 'all' ? layout.deviceOverrides?.[targetScope] : undefined;
  const scopedOverrideCount = currentScopedOverrides
    ? Object.keys(currentScopedOverrides).length
    : 0;

  const topBarPrefs: TopBarPreferences = userPrefs.topBarPrefs ?? {
    showClock: true,
    showAudioToggle: true,
    showCurrencyToggle: true,
    showQuickSearch: true,
  };

  const updateLayout = (next: UiLayoutPreferences, opts?: { silent?: boolean }) => {
    const saved = saveUiLayoutPrefs(next);
    setLayout(saved);
    if (!opts?.silent) triggerHaptic('light');
  };

  const getScopedVal = <K extends DeviceScopedNumericKey>(key: K): number =>
    resolveScopedUiValue(layout, targetScope, key);

  const getScopedOpt = <K extends keyof DeviceScopedUiOverrides>(
    key: K
  ): NonNullable<DeviceScopedUiOverrides[K]> => resolveScopedUiOption(layout, targetScope, key);

  const isKeyOverridden = (key: keyof DeviceScopedUiOverrides): boolean =>
    targetScope !== 'all' && layout.deviceOverrides?.[targetScope]?.[key] !== undefined;

  const setScopedPatch = (patch: Partial<DeviceScopedUiOverrides>, opts?: { silent?: boolean }) => {
    updateLayout(updateScopedUiPrefs(layout, targetScope, patch), opts);
  };

  const applyScopeToAllDevices = () => {
    if (targetScope === 'all') return;
    const scopedPatch = layout.deviceOverrides?.[targetScope];
    if (!scopedPatch) return;
    const nextOverrides = { ...(layout.deviceOverrides ?? {}) };
    delete nextOverrides[targetScope];
    updateLayout({
      ...layout,
      ...scopedPatch,
      deviceOverrides: Object.keys(nextOverrides).length > 0 ? nextOverrides : undefined,
    });
    onNotify(`تنظیمات ${activeScopeObj?.label ?? ''} روی همه دستگاه‌ها اعمال شد.`);
  };

  const toggleNavHidden = (tab: NavTab) => {
    if (tab === 'overview') return;
    const isHidden = layout.hiddenNavTabs.includes(tab);
    const nextHidden = isHidden
      ? layout.hiddenNavTabs.filter((t) => t !== tab)
      : [...layout.hiddenNavTabs, tab];
    updateLayout({ ...layout, hiddenNavTabs: nextHidden });
  };

  const toggleMobileDockTab = (tab: NavTab) => {
    const exists = layout.mobileDockTabs.includes(tab);
    if (exists) {
      if (layout.mobileDockTabs.length <= 1) {
        onNotify('حداقل ۱ بخش اصلی باید در نوار داک موبایل باقی بماند.');
        return;
      }
      updateLayout({
        ...layout,
        mobileDockTabs: layout.mobileDockTabs.filter((t) => t !== tab),
      });
      return;
    }
    if (layout.mobileDockTabs.length >= MAX_MOBILE_DOCK_TABS) {
      onNotify(`حداکثر ${toPersianDigits(MAX_MOBILE_DOCK_TABS)} دکمه در داک موبایل قرار می‌گیرد.`);
      return;
    }
    updateLayout({
      ...layout,
      mobileDockTabs: [...layout.mobileDockTabs, tab],
    });
  };

  const adjustDockButtonCount = (delta: 1 | -1) => {
    if (delta < 0) {
      if (layout.mobileDockTabs.length <= 1) return;
      updateLayout({
        ...layout,
        mobileDockTabs: layout.mobileDockTabs.slice(0, layout.mobileDockTabs.length - 1),
      });
      return;
    }
    if (layout.mobileDockTabs.length >= MAX_MOBILE_DOCK_TABS) return;
    const candidate = layout.navOrder.find((id) => !layout.mobileDockTabs.includes(id));
    if (!candidate) return;
    updateLayout({
      ...layout,
      mobileDockTabs: [...layout.mobileDockTabs, candidate],
    });
  };

  const toggleDashboardCard = (key: OverviewCardKey) => {
    const next = { ...cardVis, [key]: !cardVis[key] };
    setCardVis(next);
    saveStored('bh_overview_cards', next);
    window.dispatchEvent(new CustomEvent('bh-overview-prefs-changed'));
    triggerHaptic('light');
  };

  const toggleHeaderAction = (actionId: HeaderActionId) => {
    const current = layout.headerActions ?? DEFAULT_HEADER_ACTIONS;
    const exists = current.includes(actionId);
    if (exists && current.length <= 1) {
      onNotify('حداقل ۱ دکمه باید در نوار ابزار بالای صفحه باقی بماند.');
      return;
    }
    const nextActions = exists
      ? current.filter((id) => id !== actionId)
      : [...current, actionId];
    updateLayout({ ...layout, headerActions: nextActions });

    if (actionId === 'quick_search' || actionId === 'currency_toggle' || actionId === 'audio_toggle') {
      const topBarKey: keyof TopBarPreferences =
        actionId === 'quick_search'
          ? 'showQuickSearch'
          : actionId === 'currency_toggle'
          ? 'showCurrencyToggle'
          : 'showAudioToggle';
      onUpdateUserPrefs((prev) => ({
        ...prev,
        topBarPrefs: {
          ...(prev.topBarPrefs ?? topBarPrefs),
          [topBarKey]: !exists,
        },
      }));
    }
  };

  const moveHeaderAction = (actionId: HeaderActionId, dir: 'up' | 'down') => {
    const current = layout.headerActions ?? DEFAULT_HEADER_ACTIONS;
    updateLayout({
      ...layout,
      headerActions: moveItemInList(current, actionId, dir),
    });
  };

  const handleResetAll = () => {
    const reset = resetUiLayoutPrefs();
    setLayout(reset);
    setCardVis({ ...DEFAULT_CARDS_VIS });
    triggerHaptic('success');
    onNotify('تمامی تنظیمات ظاهر، هدر، ناوبری و کارت‌ها به پیش‌فرض بازگشت.');
  };

  const orderedNavItems = layout.navOrder
    .map((id) => PRIMARY_NAV_ITEMS.find((p) => p.id === id))
    .filter((x): x is (typeof PRIMARY_NAV_ITEMS)[number] => Boolean(x));

  const activeHeaderActions = (layout.headerActions ?? DEFAULT_HEADER_ACTIONS)
    .map((id) => HEADER_ACTION_META.find((m) => m.id === id))
    .filter((x): x is (typeof HEADER_ACTION_META)[number] => Boolean(x));

  const renderSectionTitle = (title: string, badge?: string) => (
    <div className="flex items-center justify-between gap-2">
      <h3 className="text-[11.5px] font-bold text-[var(--aura-text-primary)]">{title}</h3>
      {badge && (
        <span className="text-[10px] font-semibold text-[var(--aura-text-muted)] shrink-0">
          {badge}
        </span>
      )}
    </div>
  );

  const renderOverrideDot = (overridden: boolean) =>
    overridden ? (
      <span
        className="inline-block w-1.5 h-1.5 rounded-full bg-emerald-500 ms-1 align-middle"
        title="سفارشی‌شده برای این دستگاه"
      />
    ) : null;

  const renderSlider = (cfg: {
    key: DeviceScopedNumericKey;
    label: string;
    min: number;
    max: number;
    step?: number;
    unit?: 'px' | '%';
  }) => {
    const val = getScopedVal(cfg.key);
    const unit = cfg.unit ?? 'px';
    return (
      <label key={cfg.key} className="flex flex-col gap-1.5 py-1">
        <span className="flex items-center justify-between gap-2 text-[11px]">
          <span className="font-semibold text-[var(--aura-text-secondary)]">
            {cfg.label}
            {renderOverrideDot(isKeyOverridden(cfg.key))}
          </span>
          <span className="font-bold tabular-nums text-[var(--aura-text-accent)]" dir="ltr">
            {formatRangeUnit(val, unit)}
          </span>
        </span>
        <input
          type="range"
          min={cfg.min}
          max={cfg.max}
          step={cfg.step ?? 1}
          value={val}
          onChange={(e) => setScopedPatch({ [cfg.key]: Number(e.target.value) }, { silent: true })}
          className="w-full accent-[#3525CD] cursor-pointer h-1.5"
        />
      </label>
    );
  };

  const renderSwitchRow = (cfg: {
    id: string;
    label: string;
    desc?: string;
    checked: boolean;
    overridden?: boolean;
    onToggle: () => void;
  }) => (
    <button
      key={cfg.id}
      type="button"
      onClick={() => {
        cfg.onToggle();
        triggerHaptic('light');
      }}
      className="w-full py-2.5 px-1 flex items-center justify-between gap-3 text-start hover:bg-[var(--aura-surface-hover)] rounded-lg transition-colors cursor-pointer"
    >
      <div className="min-w-0 flex-1">
        <div className="text-[11.5px] font-semibold text-[var(--aura-text-primary)]">
          {cfg.label}
          {renderOverrideDot(Boolean(cfg.overridden))}
        </div>
        {cfg.desc && (
          <div className="text-[10px] text-[var(--aura-text-muted)] mt-0.5 leading-4">
            {cfg.desc}
          </div>
        )}
      </div>
      <span
        className={`w-9 h-5 rounded-full p-0.5 transition-colors flex items-center shrink-0 ${
          cfg.checked ? 'bg-emerald-600 justify-start' : 'bg-slate-400/45 justify-end'
        }`}
      >
        <span className="w-4 h-4 rounded-full bg-white shadow-sm" />
      </span>
    </button>
  );

  const renderSegmentedRow = <T extends string>(cfg: {
    label: string;
    value: T;
    overridden?: boolean;
    options: Array<{ id: T; label: string }>;
    onChange: (id: T) => void;
  }) => (
    <div className="space-y-1.5">
      <div className="text-[11px] font-semibold text-[var(--aura-text-secondary)]">
        {cfg.label}
        {renderOverrideDot(Boolean(cfg.overridden))}
      </div>
      <div
        className="grid gap-1 p-1 rounded-xl bg-[var(--aura-surface-subtle)] border border-[var(--aura-divider)]"
        style={{ gridTemplateColumns: `repeat(${cfg.options.length}, minmax(0, 1fr))` }}
      >
        {cfg.options.map((opt) => {
          const active = cfg.value === opt.id;
          return (
            <button
              key={opt.id}
              type="button"
              onClick={() => cfg.onChange(opt.id)}
              className={`min-h-[30px] px-1.5 rounded-lg text-[10.5px] font-bold transition-all cursor-pointer truncate ${
                active
                  ? 'bg-[#3525CD] text-white shadow-sm'
                  : 'text-[var(--aura-text-secondary)] hover:text-[var(--aura-text-primary)]'
              }`}
            >
              {opt.label}
            </button>
          );
        })}
      </div>
    </div>
  );

  const scopedGlassOpacity = getScopedVal('glassOpacityPct');
  const scopedGlassBlur = getScopedVal('glassBlurPx');
  const scopedAtmosphere = getScopedOpt('ambientAtmosphere');
  const scopedTexture = getScopedOpt('backgroundTexture');
  const scopedCardDepth = getScopedOpt('cardDepthMode');
  const scopedOrbs = getScopedOpt('ambientOrbsEnabled') !== false;

  const scopedHeaderStyle = getScopedOpt('headerStyle');
  const scopedHeaderShadow = getScopedOpt('headerShadow');
  const scopedStickyHeader = getScopedOpt('stickyHeader') !== false;
  const scopedShowBrandTitle = getScopedOpt('showHeaderBrandTitle') !== false;
  const scopedShowBrandSubtitle = getScopedOpt('showBrandSubtitle') !== false;
  const scopedShowCompanyBadge = Boolean(getScopedOpt('showCompanyBadge'));

  const scopedShowHeaderNav = getScopedOpt('showHeaderNav') !== false;
  const scopedCompactHeaderTabs = Boolean(getScopedOpt('compactHeaderTabs'));
  const scopedNavStyle = getScopedOpt('navStyle');
  const scopedNavSize = getScopedOpt('navSize');
  const scopedNavIconSize = getScopedOpt('navIconSize');
  const scopedDockLabels = getScopedOpt('dockShowLabels');
  const scopedDockAlign = getScopedOpt('dockAlign');
  const scopedShowFloatingDock = getScopedOpt('showFloatingActionDock') !== false;

  const scopedCardStyle = getScopedOpt('cardStyle');
  const scopedCardDensity = getScopedOpt('cardDensity');
  const scopedGridCols = getScopedOpt('overviewGridCols');
  const scopedInteractiveTilt = getScopedOpt('interactiveTiltEnabled') !== false;
  const scopedTableGridLines = Boolean(getScopedOpt('tableGridLines'));

  return (
    <motion.div
      initial={motionAllowed ? { opacity: 0 } : false}
      animate={{ opacity: 1 }}
      exit={motionAllowed ? { opacity: 0 } : undefined}
      transition={BH_TRANSITION_FAST}
      className={`fixed inset-0 z-[95] flex items-end md:items-stretch md:justify-end transition-colors duration-200 no-print ${
        livePreviewMode
          ? 'bg-transparent pointer-events-none px-2 pb-[calc(var(--bh-dock-height,54px)+var(--bh-dock-bottom-gap,10px)+10px)] pt-2 md:px-3 md:pb-[calc(var(--bh-dock-height,54px)+var(--bh-dock-bottom-gap,10px)+14px)] lg:pb-3 md:pt-[calc(var(--bh-header-height,56px)+var(--bh-header-top-gap,0px)+12px)]'
          : 'bg-slate-950/45 backdrop-blur-[2px] pointer-events-auto'
      }`}
      role="dialog"
      aria-modal={!livePreviewMode}
      aria-label="استودیوی شخصی‌سازی بیلیون حساب"
      onClick={() => {
        if (!livePreviewMode) onClose();
      }}
    >
      <motion.aside
        ref={asideRef}
        initial={motionAllowed ? { opacity: 0, x: -24, scale: 0.98 } : false}
        animate={{ opacity: 1, x: 0, scale: 1 }}
        exit={motionAllowed ? { opacity: 0, x: -20, scale: 0.98 } : undefined}
        transition={BH_SPRING_SOFT}
        onClick={(e) => e.stopPropagation()}
        className={`pointer-events-auto w-full flex flex-col overflow-hidden overscroll-contain border border-[var(--aura-popover-border)] text-[var(--aura-text-primary)] shadow-[var(--aura-popover-shadow)] ${
          livePreviewMode
            ? 'md:w-[432px] lg:w-[464px] max-h-[calc(100dvh-var(--bh-dock-height,54px)-var(--bh-dock-bottom-gap,10px)-24px)] md:max-h-[calc(100dvh-var(--bh-header-height,56px)-var(--bh-header-top-gap,0px)-var(--bh-dock-height,54px)-var(--bh-dock-bottom-gap,10px)-28px)] lg:max-h-[calc(100dvh-var(--bh-header-height,56px)-var(--bh-header-top-gap,0px)-24px)] rounded-3xl bg-[var(--aura-popover-bg)] backdrop-blur-xl'
            : 'md:w-[448px] lg:w-[480px] max-h-[92dvh] md:max-h-none md:h-full rounded-t-3xl md:rounded-none md:rounded-s-3xl bg-[var(--aura-popover-bg)] backdrop-blur-xl'
        }`}
      >
        {/* Mobile grab handle */}
        <div className="md:hidden pt-1.5 shrink-0">
          <div className="bh-sheet-handle" aria-hidden="true" />
        </div>

        {/* Clean Single-Elevation Header */}
        <header className="px-4 py-2.5 border-b border-[var(--aura-divider)] flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="w-8 h-8 rounded-xl bg-[#3525CD]/12 text-[var(--aura-text-accent)] flex items-center justify-center shrink-0">
              <Icon name="tune" className="w-[18px] h-[18px]" aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <h2 className="font-title text-[13.5px] font-extrabold text-[var(--aura-text-primary)] truncate">
                استودیوی شخصی‌سازی زنده
              </h2>
              <p className="text-[10.5px] text-[var(--aura-text-muted)] truncate">
                تنظیم مستقل موبایل، تبلت و دسکتاپ با پیش‌نمایش زنده
              </p>
            </div>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => {
                setLivePreviewMode((v) => !v);
                triggerHaptic('light');
              }}
              aria-pressed={livePreviewMode}
              title={livePreviewMode ? 'باز کردن نمای کامل پنل' : 'حالت شناور برای دیدن صفحه پشت'}
              className="h-8 px-2.5 rounded-xl border border-[var(--aura-divider)] text-[10.5px] font-bold text-[var(--aura-text-secondary)] hover:text-[var(--aura-text-primary)] hover:bg-[var(--aura-surface-hover)] inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
            >
              <Icon
                name={livePreviewMode ? 'open_in_full' : 'visibility'}
                className="w-3.5 h-3.5"
                aria-hidden="true"
              />
              <span>{livePreviewMode ? 'تمام‌قد' : 'شناور'}</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="بستن استودیوی شخصی‌سازی"
              className="w-8 h-8 rounded-xl text-[var(--aura-text-secondary)] hover:text-[var(--aura-text-primary)] hover:bg-[var(--aura-surface-hover)] flex items-center justify-center cursor-pointer"
            >
              <Icon name="close" className="w-[18px] h-[18px]" aria-hidden="true" />
            </button>
          </div>
        </header>

        {/* Category Tabs + Universal Sticky Device Scope Switcher */}
        <div className="px-4 py-2 border-b border-[var(--aura-divider)] space-y-2 shrink-0">
          <div role="tablist" aria-label="بخش‌های استودیوی شخصی‌سازی" className="grid grid-cols-4 gap-1">
            {STUDIO_TABS.map((tab) => {
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setActiveTab(tab.id)}
                  className={`py-1.5 px-1 rounded-xl text-[10.5px] font-bold flex items-center justify-center gap-1 transition-all cursor-pointer truncate ${
                    active
                      ? 'bg-[#3525CD] text-white shadow-sm'
                      : 'text-[var(--aura-text-secondary)] hover:bg-[var(--aura-surface-hover)] hover:text-[var(--aura-text-primary)]'
                  }`}
                >
                  <Icon name={tab.icon} className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  <span className="truncate">{tab.label}</span>
                </button>
              );
            })}
          </div>

          {/* Sticky Universal Device Scope Switcher across ALL tabs */}
          <div className="space-y-1.5">
            <div className="grid grid-cols-4 gap-1 p-1 rounded-xl bg-[var(--aura-surface-subtle)] border border-[var(--aura-divider)]">
              {SCOPE_OPTIONS.map((sc) => {
                const active = targetScope === sc.id;
                const hasDeviceCustom =
                  sc.id !== 'all' &&
                  Boolean(
                    layout.deviceOverrides?.[sc.id] &&
                      Object.keys(layout.deviceOverrides[sc.id]!).length > 0
                  );
                return (
                  <button
                    key={sc.id}
                    type="button"
                    onClick={() => {
                      setTargetScope(sc.id);
                      triggerHaptic('light');
                    }}
                    title={sc.hint}
                    className={`min-h-[30px] px-1.5 rounded-lg text-[10.5px] font-bold flex items-center justify-center gap-1 transition-all cursor-pointer relative ${
                      active
                        ? 'bg-[var(--aura-rail-active-bg)] text-[var(--aura-rail-active-fg)] shadow-sm'
                        : 'text-[var(--aura-text-secondary)] hover:text-[var(--aura-text-primary)]'
                    }`}
                  >
                    <Icon name={sc.icon} className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    <span>{sc.label}</span>
                    {hasDeviceCustom && (
                      <span
                        className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                          active ? 'bg-emerald-300' : 'bg-emerald-500'
                        }`}
                      />
                    )}
                  </button>
                );
              })}
            </div>

            <div className="flex items-center justify-between gap-2 text-[10px] px-0.5">
              <span className="text-[var(--aura-text-muted)] truncate">
                {activeScopeObj?.hint}
                {targetScope !== 'all' && scopedOverrideCount > 0
                  ? ` · ${toPersianDigits(scopedOverrideCount)} تنظیم اختصاصی`
                  : ''}
              </span>
              {targetScope !== 'all' && scopedOverrideCount > 0 && (
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={applyScopeToAllDevices}
                    className="font-bold text-[var(--aura-text-accent)] hover:underline cursor-pointer"
                  >
                    اعمال روی همه
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      updateLayout(clearDeviceScopedOverrides(layout, targetScope as DeviceTargetScope));
                      onNotify(`تنظیمات اختصاصی ${activeScopeObj?.label ?? ''} پاک شد.`);
                    }}
                    className="font-bold text-rose-500 hover:underline cursor-pointer"
                  >
                    بازنشانی {activeScopeObj?.label}
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Scrollable Body (Live Preview Stage + Scoped Controls) */}
        <div
          ref={bodyScrollRef}
          className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-4 py-3 space-y-5 text-[12px]"
        >
          {previewPinned && (
            <div className="sticky top-0 z-20 -mx-4 px-4 pt-0 pb-2 bg-[var(--aura-popover-bg)]/95 backdrop-blur-md">
              <StudioLivePreviewStage
                activeTab={activeTab}
                targetScope={targetScope}
                layout={layout}
                themeMode={themeMode}
                userPrefs={userPrefs}
                navLayoutMode={navLayoutMode}
                fullWidthMode={fullWidthMode}
                cardVis={cardVis}
                previewActiveTab={previewActiveTab}
                onSelectPreviewTab={setPreviewActiveTab}
                open={previewStageOpen}
                onToggleOpen={() => setPreviewStageOpen((v) => !v)}
                pinned
                onTogglePin={() => setPreviewPinned(false)}
              />
            </div>
          )}

          {!previewPinned && (
            <StudioLivePreviewStage
              activeTab={activeTab}
              targetScope={targetScope}
              layout={layout}
              themeMode={themeMode}
              userPrefs={userPrefs}
              navLayoutMode={navLayoutMode}
              fullWidthMode={fullWidthMode}
              cardVis={cardVis}
              previewActiveTab={previewActiveTab}
              onSelectPreviewTab={setPreviewActiveTab}
              open={previewStageOpen}
              onToggleOpen={() => setPreviewStageOpen((v) => !v)}
              pinned={false}
              onTogglePin={() => {
                setPreviewPinned(true);
                setPreviewStageOpen(true);
              }}
            />
          )}

          {/* ======================== TAB 1: APPEARANCE ======================== */}
          {activeTab === 'appearance' && (
            <>
              {/* Device-Scoped Atmosphere, Texture, Glass & Orbs */}
              <section className="space-y-3.5 pt-1">
                {renderSectionTitle(
                  'فضا و اتمسفر نوری',
                  isAll ? 'کل سیستم' : `اختصاصی ${activeScopeObj?.label}`
                )}

                <div className="grid grid-cols-1 gap-1.5">
                  {AMBIENT_ATMOSPHERE_META.map((atm) => {
                    const active = scopedAtmosphere === atm.id;
                    return (
                      <button
                        key={atm.id}
                        type="button"
                        onClick={() => setScopedPatch({ ambientAtmosphere: atm.id })}
                        className={`px-2.5 py-2 rounded-xl border text-start flex items-center gap-2.5 transition-all cursor-pointer ${
                          active
                            ? 'border-[#3525CD] bg-[#3525CD]/10 text-[var(--aura-text-primary)]'
                            : 'border-[var(--aura-divider)] hover:bg-[var(--aura-surface-hover)]'
                        }`}
                      >
                        <span
                          className={`w-7 h-7 rounded-lg bg-gradient-to-br ${atm.swatch} border border-black/10 shrink-0`}
                        />
                        <div className="min-w-0 flex-1">
                          <div className="text-[11.5px] font-bold flex items-center gap-1">
                            <span>{atm.label}</span>
                            {renderOverrideDot(active && isKeyOverridden('ambientAtmosphere'))}
                          </div>
                          <div className="text-[10px] text-[var(--aura-text-muted)] truncate">
                            {atm.desc}
                          </div>
                        </div>
                        {active && (
                          <Icon name="check_circle" className="w-4 h-4 text-[#3525CD] shrink-0" />
                        )}
                      </button>
                    );
                  })}
                </div>

                {renderSegmentedRow({
                  label: 'بافت ظریف پس‌زمینه',
                  value: scopedTexture,
                  overridden: isKeyOverridden('backgroundTexture'),
                  options: BACKGROUND_TEXTURE_OPTIONS,
                  onChange: (id) => setScopedPatch({ backgroundTexture: id }),
                })}

                <div className="space-y-1">
                  <div className="flex items-center justify-between text-[10.5px]">
                    <span className="font-semibold text-[var(--aura-text-secondary)]">
                      شیشه‌ای‌بودن پنل‌ها (مؤثر در حالت شیشه‌ای کارت‌ها)
                    </span>
                    {(scopedGlassOpacity !== DEFAULT_UI_LAYOUT_PREFS.glassOpacityPct ||
                      scopedGlassBlur !== DEFAULT_UI_LAYOUT_PREFS.glassBlurPx) && (
                      <button
                        type="button"
                        onClick={() =>
                          setScopedPatch({
                            glassOpacityPct: DEFAULT_UI_LAYOUT_PREFS.glassOpacityPct,
                            glassBlurPx: DEFAULT_UI_LAYOUT_PREFS.glassBlurPx,
                          })
                        }
                        className="font-bold text-[var(--aura-text-accent)] hover:underline cursor-pointer"
                      >
                        بازنشانی پیش‌فرض
                      </button>
                    )}
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    {renderSlider({
                      key: 'glassOpacityPct',
                      label: 'شفافیت شیشه',
                      min: 8,
                      max: 95,
                      step: 2,
                      unit: '%',
                    })}
                    {renderSlider({
                      key: 'glassBlurPx',
                      label: 'محوشدگی پس‌زمینه',
                      min: 0,
                      max: 24,
                      step: 1,
                      unit: 'px',
                    })}
                  </div>
                </div>

                {renderSegmentedRow({
                  label: 'عمق سایه کارت‌ها و پنل‌ها',
                  value: scopedCardDepth,
                  overridden: isKeyOverridden('cardDepthMode'),
                  options: CARD_DEPTH_OPTIONS,
                  onChange: (id) => setScopedPatch({ cardDepthMode: id }),
                })}

                <div className="divide-y divide-[var(--aura-divider)]">
                  {renderSwitchRow({
                    id: 'ambient-orbs',
                    label: 'هاله‌های نورانی متحرک پس‌زمینه',
                    desc: 'نورهای ملایم گوشه‌های بوم و اطراف داک',
                    checked: scopedOrbs,
                    overridden: isKeyOverridden('ambientOrbsEnabled'),
                    onToggle: () => setScopedPatch({ ambientOrbsEnabled: !scopedOrbs }),
                  })}
                </div>
              </section>

              {/* Global Theme, Accent & System Accessibility */}
              <section className="space-y-3.5 pt-4 border-t border-[var(--aura-divider)]">
                {renderSectionTitle('پوسته رنگی و دسترسی سریع', 'سراسری')}

                <div className="grid grid-cols-3 gap-1.5">
                  {(
                    [
                      { id: 'light', label: 'روز روشن', icon: 'light_mode' },
                      { id: 'dark', label: 'شب تاریک', icon: 'dark_mode' },
                      { id: 'aura', label: 'اورا میدنایت', icon: 'twilight_mode' },
                    ] as Array<{ id: ThemeMode; label: string; icon: string }>
                  ).map((tm) => {
                    const active = themeMode === tm.id;
                    return (
                      <button
                        key={tm.id}
                        type="button"
                        onClick={() => {
                          onChangeThemeMode(tm.id);
                          triggerHaptic('light');
                        }}
                        className={`py-2 px-2 rounded-xl border text-[11px] font-bold flex flex-col items-center gap-1 cursor-pointer transition-all ${
                          active
                            ? 'bg-[#3525CD] text-white border-[#3525CD] shadow-sm'
                            : 'border-[var(--aura-divider)] hover:bg-[var(--aura-surface-hover)]'
                        }`}
                      >
                        <Icon name={tm.icon} className="w-4 h-4" aria-hidden="true" />
                        <span>{tm.label}</span>
                      </button>
                    );
                  })}
                </div>

                {/* Accent Swatches */}
                <div className="space-y-1.5">
                  <div className="text-[11px] font-semibold text-[var(--aura-text-secondary)]">
                    رنگ تاکیدی سیستم
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {UI_ACCENT_PRESETS.map((preset) => {
                      const active = (userPrefs.uiAccentPreset ?? 'aura-luminous') === preset.id;
                      return (
                        <button
                          key={preset.id}
                          type="button"
                          onClick={() => {
                            onUpdateUserPrefs((prev) => ({ ...prev, uiAccentPreset: preset.id }));
                            triggerHaptic('light');
                          }}
                          className={`px-2.5 py-1.5 rounded-xl border text-[10.5px] font-bold flex items-center gap-1.5 cursor-pointer transition-all ${
                            active
                              ? 'border-[#3525CD] bg-[#3525CD]/10 text-[var(--aura-text-accent)]'
                              : 'border-[var(--aura-divider)] hover:bg-[var(--aura-surface-hover)]'
                          }`}
                        >
                          <span className={`w-3 h-3 rounded-full ${preset.swatchClass}`} />
                          <span>
                            {preset.label.replace(' بیلیون حساب', '').replace(' Billion.co', '')}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {renderSegmentedRow({
                  label: 'شدت حرکت و انیمیشن‌ها',
                  value: layout.motionLevel,
                  options: [
                    { id: 'full' as MotionLevel, label: 'کامل و روان' },
                    { id: 'subtle' as MotionLevel, label: 'ملایم و سریع' },
                    { id: 'off' as MotionLevel, label: 'بدون حرکت' },
                  ],
                  onChange: (ml) => updateLayout({ ...layout, motionLevel: ml }),
                })}

                {renderSegmentedRow({
                  label: 'اندازه فونت کل سامانه',
                  value: fontScale,
                  options: [
                    { id: 'sm' as const, label: 'فشرده' },
                    { id: 'md' as const, label: 'استاندارد' },
                    { id: 'lg' as const, label: 'خوانا / درشت' },
                  ],
                  onChange: (sc) => {
                    onChangeFontScale(sc);
                    triggerHaptic('light');
                  },
                })}

                <div className="divide-y divide-[var(--aura-divider)]">
                  {renderSwitchRow({
                    id: 'auto-day-night',
                    label: 'تغییر خودکار روز/شب بر اساس ساعت',
                    checked: Boolean(layout.autoDayNight),
                    onToggle: () => updateLayout({ ...layout, autoDayNight: !layout.autoDayNight }),
                  })}
                  {renderSwitchRow({
                    id: 'high-contrast',
                    label: 'کنتراست بالای متن و جداول',
                    checked: highContrast,
                    onToggle: onToggleHighContrast,
                  })}
                  {renderSwitchRow({
                    id: 'privacy-blur',
                    label: 'محو کردن مبالغ حساس (حریم خصوصی)',
                    checked: Boolean(userPrefs.privacyBlur),
                    onToggle: () =>
                      onUpdateUserPrefs((prev) => ({ ...prev, privacyBlur: !prev.privacyBlur })),
                  })}
                  {renderSwitchRow({
                    id: 'hover-coach',
                    label: 'راهنمای هوشمند روی دکمه‌ها (Hover Coach)',
                    checked: layout.hoverCoachEnabled !== false,
                    onToggle: () =>
                      updateLayout({
                        ...layout,
                        hoverCoachEnabled: layout.hoverCoachEnabled === false,
                      }),
                  })}
                  {renderSwitchRow({
                    id: 'audio-fx',
                    label: 'افکت‌های صوتی ظریف عملیات',
                    checked: userPrefs.audioFeedbackEnabled !== false,
                    onToggle: () =>
                      onUpdateUserPrefs((prev) => ({
                        ...prev,
                        audioFeedbackEnabled: prev.audioFeedbackEnabled === false,
                      })),
                  })}
                </div>

                {/* Role Workspace Profiles (Only in Global or Quick Access) */}
                {isAll && (
                  <div className="space-y-2 pt-2 border-t border-[var(--aura-divider)]">
                    <div className="text-[11px] font-semibold text-[var(--aura-text-secondary)]">
                      پروفایل‌های آماده بر اساس نقش کاری
                    </div>
                    <div className="grid grid-cols-2 gap-1.5">
                      {WORKSPACE_PRESETS.map((preset) => (
                        <button
                          key={preset.id}
                          type="button"
                          onClick={() => {
                            if (onApplyWorkspacePreset) {
                              onApplyWorkspacePreset(preset);
                            } else {
                              updateLayout({
                                ...layout,
                                ...preset.layout,
                                autoDayNight: false,
                              });
                              onChangeThemeMode(preset.themeMode);
                              onChangeNavLayoutMode(preset.navLayout);
                              onNotify(`پروفایل «${preset.label}» فعال شد.`);
                            }
                          }}
                          className="p-2 rounded-xl border border-[var(--aura-divider)] text-start hover:bg-[var(--aura-surface-hover)] flex items-start gap-2 cursor-pointer transition-colors"
                        >
                          <Icon
                            name={preset.icon}
                            className="w-4 h-4 text-[var(--aura-text-accent)] shrink-0 mt-0.5"
                            aria-hidden="true"
                          />
                          <div className="min-w-0">
                            <div className="text-[11px] font-bold truncate">{preset.label}</div>
                            <div className="text-[9.5px] text-[var(--aura-text-muted)] line-clamp-1">
                              {preset.desc}
                            </div>
                          </div>
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {(onOpenAiCustomize || onOpenSpotlightTour) && (
                  <div className="flex flex-wrap gap-2 pt-1">
                    {onOpenAiCustomize && (
                      <button
                        type="button"
                        onClick={onOpenAiCustomize}
                        className="flex-1 min-h-[36px] px-3 rounded-xl border border-[#3525CD]/30 bg-[#3525CD]/10 hover:bg-[#3525CD]/15 text-[var(--aura-text-accent)] text-[11px] font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                      >
                        <Icon name="auto_awesome" className="w-4 h-4" aria-hidden="true" />
                        <span>چیدمان هوشمند با AI</span>
                      </button>
                    )}
                    {onOpenSpotlightTour && (
                      <button
                        type="button"
                        onClick={() => {
                          onClose();
                          onOpenSpotlightTour();
                        }}
                        className="flex-1 min-h-[36px] px-3 rounded-xl border border-[var(--aura-divider)] hover:bg-[var(--aura-surface-hover)] text-[11px] font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                      >
                        <Icon name="explore" className="w-4 h-4" aria-hidden="true" />
                        <span>تور راهنمای امکانات</span>
                      </button>
                    )}
                  </div>
                )}
              </section>
            </>
          )}

          {/* ======================== TAB 2: HEADER & FX ======================== */}
          {activeTab === 'header' && (
            <>
              <section className="space-y-3.5 pt-1">
                {renderSectionTitle(
                  'سبک و هندسه هدر بالا',
                  isAll ? 'کل سیستم' : `اختصاصی ${activeScopeObj?.label}`
                )}

                {renderSegmentedRow({
                  label: 'جنس نوار بالایی (Header)',
                  value: scopedHeaderStyle,
                  overridden: isKeyOverridden('headerStyle'),
                  options: HEADER_STYLE_OPTIONS,
                  onChange: (st) => {
                    if (st === 'floating') {
                      setScopedPatch({
                        headerStyle: 'floating',
                        headerRadiusPx: Math.max(getScopedVal('headerRadiusPx'), 28),
                        headerTopGapPx: Math.max(getScopedVal('headerTopGapPx'), 10),
                        headerBottomGapPx: Math.max(getScopedVal('headerBottomGapPx'), 16),
                        headerSideInsetPx: Math.max(getScopedVal('headerSideInsetPx'), 16),
                      });
                    } else if (st === 'glass' || st === 'solid' || st === 'minimal') {
                      setScopedPatch({
                        headerStyle: st,
                        headerRadiusPx: 0,
                        headerTopGapPx: 0,
                        headerBottomGapPx: 10,
                        headerSideInsetPx: 0,
                      });
                    }
                  },
                })}

                {renderSegmentedRow({
                  label: 'سایه زیر هدر',
                  value: scopedHeaderShadow,
                  overridden: isKeyOverridden('headerShadow'),
                  options: HEADER_SHADOW_OPTIONS,
                  onChange: (sh) => setScopedPatch({ headerShadow: sh }),
                })}

                <div className="grid grid-cols-2 gap-x-3 gap-y-1">
                  {renderSlider({
                    key: 'headerHeightPx',
                    label: 'ارتفاع هدر',
                    min: 48,
                    max: 84,
                  })}
                  {renderSlider({
                    key: 'headerRadiusPx',
                    label: 'گردی گوشه هدر',
                    min: 0,
                    max: 36,
                  })}
                  {renderSlider({
                    key: 'headerTopGapPx',
                    label: 'فاصله از لبه بالا',
                    min: 0,
                    max: 28,
                  })}
                  {renderSlider({
                    key: 'headerBottomGapPx',
                    label: 'فاصله تا محتوا',
                    min: 4,
                    max: 36,
                  })}
                  {renderSlider({
                    key: 'headerSideInsetPx',
                    label: 'تورفتگی افقی',
                    min: 0,
                    max: 32,
                  })}
                  {(isAll || isTablet || isDesktop) &&
                    renderSlider({
                      key: 'headerMaxWidthPx',
                      label: 'حداکثر عرض هدر',
                      min: 920,
                      max: 1920,
                      step: 20,
                    })}
                </div>

                <div className="divide-y divide-[var(--aura-divider)]">
                  {renderSwitchRow({
                    id: 'sticky-header',
                    label: 'چسباندن هدر در بالای صفحه هنگام اسکرول',
                    checked: scopedStickyHeader,
                    overridden: isKeyOverridden('stickyHeader'),
                    onToggle: () => setScopedPatch({ stickyHeader: !scopedStickyHeader }),
                  })}
                  {renderSwitchRow({
                    id: 'header-brand-title',
                    label: 'نمایش عنوان «بیلیون حساب» کنار لوگوی برند',
                    checked: scopedShowBrandTitle,
                    overridden: isKeyOverridden('showHeaderBrandTitle'),
                    onToggle: () => setScopedPatch({ showHeaderBrandTitle: !scopedShowBrandTitle }),
                  })}
                  {(isAll || isTablet || isDesktop) &&
                    renderSwitchRow({
                      id: 'brand-subtitle',
                      label: 'نمایش سال مالی زیر عنوان برند',
                      desc: 'در تبلت و دسکتاپ کنار لوگو نمایش داده می‌شود',
                      checked: scopedShowBrandSubtitle,
                      overridden: isKeyOverridden('showBrandSubtitle'),
                      onToggle: () => setScopedPatch({ showBrandSubtitle: !scopedShowBrandSubtitle }),
                    })}
                  {(isAll || isDesktop) &&
                    renderSwitchRow({
                      id: 'company-badge',
                      label: 'نمایش نشان نام شرکت در هدر دسکتاپ',
                      checked: scopedShowCompanyBadge,
                      overridden: isKeyOverridden('showCompanyBadge'),
                      onToggle: () => setScopedPatch({ showCompanyBadge: !scopedShowCompanyBadge }),
                    })}
                </div>
              </section>

              {/* Brand Mark (Global) */}
              <section className="space-y-3 pt-4 border-t border-[var(--aura-divider)]">
                {renderSectionTitle('نشان و لوگوی برند', 'سراسری')}

                {renderSegmentedRow({
                  label: 'فرم قاب لوگو',
                  value: layout.brandShape,
                  options: BRAND_SHAPE_OPTIONS,
                  onChange: (sh) => updateLayout({ ...layout, brandShape: sh }),
                })}

                <div className="grid grid-cols-4 gap-1">
                  {BRAND_ICON_OPTIONS.map((ic) => {
                    const active = (layout.brandIconName || '') === ic.id;
                    return (
                      <button
                        key={ic.id || 'def'}
                        type="button"
                        onClick={() => updateLayout({ ...layout, brandIconName: ic.id })}
                        title={ic.label}
                        className={`p-1.5 rounded-xl border text-[10px] font-semibold flex flex-col items-center gap-1 cursor-pointer transition-all ${
                          active
                            ? 'border-[#3525CD] bg-[#3525CD]/10 text-[var(--aura-text-accent)]'
                            : 'border-[var(--aura-divider)] hover:bg-[var(--aura-surface-hover)]'
                        }`}
                      >
                        <Icon name={ic.id || 'trending_up'} className="w-4 h-4" />
                        <span className="truncate w-full text-center">{ic.label}</span>
                      </button>
                    );
                  })}
                </div>
              </section>

              {/* Header Utility Actions */}
              <section className="space-y-3 pt-4 border-t border-[var(--aura-divider)]">
                {renderSectionTitle('دکمه‌های ابزار نوار بالا', 'سراسری')}

                {activeHeaderActions.length > 0 && (
                  <div className="divide-y divide-[var(--aura-divider)] border border-[var(--aura-divider)] rounded-xl overflow-hidden">
                    {activeHeaderActions.map((act, idx) => (
                      <div
                        key={act.id}
                        className="px-2.5 py-1.5 flex items-center justify-between gap-2 text-[11px]"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <Icon
                            name={act.icon}
                            className="w-3.5 h-3.5 text-[var(--aura-text-accent)] shrink-0"
                          />
                          <span className="font-semibold truncate">{act.label}</span>
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            disabled={idx === 0}
                            onClick={() => moveHeaderAction(act.id, 'up')}
                            aria-label={`اولویت بالاتر ${act.label}`}
                            className="w-6 h-6 rounded-md border border-[var(--aura-divider)] flex items-center justify-center disabled:opacity-30 cursor-pointer"
                          >
                            <Icon name="expand_less" className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            disabled={idx === activeHeaderActions.length - 1}
                            onClick={() => moveHeaderAction(act.id, 'down')}
                            aria-label={`اولویت پایین‌تر ${act.label}`}
                            className="w-6 h-6 rounded-md border border-[var(--aura-divider)] flex items-center justify-center disabled:opacity-30 cursor-pointer"
                          >
                            <Icon name="expand_more" className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => toggleHeaderAction(act.id)}
                            aria-label={`حذف ${act.label}`}
                            className="w-6 h-6 rounded-md border border-[var(--aura-divider)] text-rose-500 flex items-center justify-center cursor-pointer"
                          >
                            <Icon name="close" className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                <div className="flex flex-wrap gap-1">
                  {HEADER_ACTION_META.filter(
                    (a) => !(layout.headerActions ?? DEFAULT_HEADER_ACTIONS).includes(a.id)
                  ).map((act) => (
                    <button
                      key={act.id}
                      type="button"
                      onClick={() => toggleHeaderAction(act.id)}
                      title={act.desc}
                      className="px-2 py-1 rounded-lg border border-[var(--aura-divider)] text-[10px] font-semibold text-[var(--aura-text-secondary)] hover:text-[var(--aura-text-accent)] hover:border-[#3525CD]/40 inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Icon name="add" className="w-3 h-3" />
                      <span>{act.label}</span>
                    </button>
                  ))}
                </div>
              </section>

              {/* Live FX Ticker */}
              <section className="space-y-3 pt-4 border-t border-[var(--aura-divider)]">
                {renderSectionTitle('نوار متحرک نرخ ارز و طلا', 'سراسری')}

                <div className="divide-y divide-[var(--aura-divider)]">
                  {renderSwitchRow({
                    id: 'rates-ticker-toggle',
                    label: 'نمایش نوار زنده نرخ ارز و طلا زیر هدر',
                    checked: Boolean(layout.showRatesTicker),
                    onToggle: () =>
                      updateLayout({ ...layout, showRatesTicker: !layout.showRatesTicker }),
                  })}
                </div>

                {layout.showRatesTicker && (
                  <div className="space-y-3">
                    {renderSegmentedRow({
                      label: 'سرعت حرکت نوار ارز',
                      value: layout.tickerSpeed ?? 'normal',
                      options: TICKER_SPEED_OPTIONS,
                      onChange: (sp) => updateLayout({ ...layout, tickerSpeed: sp }),
                    })}

                    <div className="grid grid-cols-2 gap-1.5">
                      {IRAN_FX_SITE_PRESETS.map((preset) => {
                        const active = layout.ratesSourceUrl === preset.url;
                        return (
                          <button
                            key={preset.id}
                            type="button"
                            onClick={() => {
                              setDraftRatesUrl(preset.url);
                              updateLayout({
                                ...layout,
                                showRatesTicker: true,
                                ratesSourceUrl: preset.url,
                              });
                              onNotify(`منبع نرخ روی ${preset.name} تنظیم شد.`);
                            }}
                            className={`p-2 rounded-xl border text-start cursor-pointer transition-all ${
                              active
                                ? 'border-emerald-600 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                                : 'border-[var(--aura-divider)] hover:bg-[var(--aura-surface-hover)]'
                            }`}
                          >
                            <div className="text-[11px] font-bold truncate">{preset.name}</div>
                            <div className="text-[9.5px] text-[var(--aura-text-muted)] truncate">
                              {preset.desc}
                            </div>
                          </button>
                        );
                      })}
                    </div>

                    <div className="flex items-center gap-1.5">
                      <input
                        type="url"
                        dir="ltr"
                        value={draftRatesUrl}
                        onChange={(e) => setDraftRatesUrl(e.target.value)}
                        placeholder="https://www.tgju.org/currency"
                        className="flex-1 min-w-0 h-8 px-2.5 rounded-xl border border-[var(--aura-divider)] bg-[var(--aura-surface-subtle)] text-[11px] font-mono outline-none focus:border-[#3525CD]"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          const trimmed = draftRatesUrl.trim();
                          if (!trimmed) {
                            updateLayout({ ...layout, ratesSourceUrl: '' });
                            return;
                          }
                          const normalized = /^https?:\/\//i.test(trimmed)
                            ? trimmed
                            : `https://${trimmed}`;
                          setDraftRatesUrl(normalized);
                          updateLayout({ ...layout, showRatesTicker: true, ratesSourceUrl: normalized });
                          onNotify('آدرس منبع نرخ ذخیره شد.');
                        }}
                        className="h-8 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold cursor-pointer shrink-0"
                      >
                        ذخیره
                      </button>
                    </div>
                  </div>
                )}
              </section>
            </>
          )}

          {/* ======================== TAB 3: NAVIGATION & DOCK ======================== */}
          {activeTab === 'navigation' && (
            <>
              {/* Desktop Layout Mode & Topbar/Sidebar Geometry */}
              {(isAll || isDesktop) && (
                <section className="space-y-3.5 pt-1">
                  {renderSectionTitle(
                    'ناوبری دسکتاپ',
                    isAll ? 'دسکتاپ (۱۰۲۴px+)' : 'اختصاصی دسکتاپ'
                  )}

                  {renderSegmentedRow({
                    label: 'حالت چیدمان منو در دسکتاپ',
                    value: navLayoutMode,
                    options: [
                      { id: 'topbar' as const, label: 'منوی افقی بالای صفحه' },
                      { id: 'rail' as const, label: 'سایدبار کناری ماژول‌ها' },
                    ],
                    onChange: (mode) => {
                      if (navLayoutMode !== mode) {
                        onChangeNavLayoutMode(mode);
                        triggerHaptic('light');
                      }
                    },
                  })}

                  <div className="divide-y divide-[var(--aura-divider)]">
                    {renderSwitchRow({
                      id: 'floating-action-dock',
                      label: 'نمایش نوار ابزار سریع شناور (گوشه پایین چپ)',
                      desc: 'دسترسی سریع به فاکتور، سند، جستجو و هوش مصنوعی',
                      checked: scopedShowFloatingDock,
                      overridden: isKeyOverridden('showFloatingActionDock'),
                      onToggle: () =>
                        setScopedPatch({ showFloatingActionDock: !scopedShowFloatingDock }),
                    })}

                    {(navLayoutMode === 'topbar' || isAll) && (
                      <>
                        {renderSwitchRow({
                          id: 'show-header-nav',
                          label: 'نمایش نوار منوی افقی در وسط هدر',
                          checked: scopedShowHeaderNav,
                          overridden: isKeyOverridden('showHeaderNav'),
                          onToggle: () => setScopedPatch({ showHeaderNav: !scopedShowHeaderNav }),
                        })}
                        {renderSwitchRow({
                          id: 'compact-header-tabs',
                          label: 'نمایش فشرده تب‌ها (متن فقط روی تب فعال)',
                          checked: scopedCompactHeaderTabs,
                          overridden: isKeyOverridden('compactHeaderTabs'),
                          onToggle: () =>
                            setScopedPatch({ compactHeaderTabs: !scopedCompactHeaderTabs }),
                        })}
                      </>
                    )}
                  </div>

                  {navLayoutMode === 'rail' ? (
                    <div className="space-y-2">
                      {renderSlider({
                        key: 'navWidthPx',
                        label: 'عرض سایدبار پین‌شده',
                        min: 216,
                        max: 340,
                      })}
                    </div>
                  ) : (
                    <div className="space-y-3">
                      {renderSegmentedRow({
                        label: 'اندازه تب‌های منوی بالا',
                        value: scopedNavSize,
                        overridden: isKeyOverridden('navSize'),
                        options: NAV_SIZE_OPTIONS,
                        onChange: (sz) => {
                          const presetDims =
                            sz === 'sm'
                              ? { navTabHeightPx: 28, navTabPaddingPx: 8 }
                              : sz === 'lg'
                              ? { navTabHeightPx: 38, navTabPaddingPx: 14 }
                              : { navTabHeightPx: 32, navTabPaddingPx: 10 };
                          setScopedPatch({ navSize: sz, ...presetDims });
                        },
                      })}
                      <div className="grid grid-cols-2 gap-x-3 gap-y-1">
                        {renderSlider({
                          key: 'navTabHeightPx',
                          label: 'ارتفاع دکمه تب',
                          min: 26,
                          max: 46,
                        })}
                        {renderSlider({
                          key: 'navTabPaddingPx',
                          label: 'فاصله داخلی تب',
                          min: 6,
                          max: 22,
                        })}
                      </div>
                    </div>
                  )}
                </section>
              )}

              {/* Shared Nav Visual Style & Icon Size (All scopes) */}
              <section
                className={`space-y-3.5 ${
                  isAll || isDesktop ? 'pt-4 border-t border-[var(--aura-divider)]' : 'pt-1'
                }`}
              >
                {renderSectionTitle(
                  'استایل دکمه‌ها و آیکون‌های ناوبری',
                  isAll ? 'کل سیستم' : `اختصاصی ${activeScopeObj?.label}`
                )}

                {renderSegmentedRow({
                  label: 'فرم نشانگر منوی فعال',
                  value: scopedNavStyle,
                  overridden: isKeyOverridden('navStyle'),
                  options: NAV_STYLE_OPTIONS,
                  onChange: (st) => setScopedPatch({ navStyle: st }),
                })}

                {renderSegmentedRow({
                  label: 'اندازه آیکون‌های منو',
                  value: scopedNavIconSize,
                  overridden: isKeyOverridden('navIconSize'),
                  options: NAV_ICON_SIZE_OPTIONS,
                  onChange: (sz) => setScopedPatch({ navIconSize: sz }),
                })}

                {renderSlider({
                  key: 'navItemGapPx',
                  label: 'فاصله بین دکمه‌های منو',
                  min: 2,
                  max: 14,
                })}
              </section>

              {/* Mobile & Tablet Floating Bottom Dock */}
              {(isAll || isMobile || isTablet) && (
                <section className="space-y-3.5 pt-4 border-t border-[var(--aura-divider)]">
                  {renderSectionTitle(
                    'نوار داک پایین (موبایل و تبلت)',
                    isAll ? 'زیر ۱۰۲۴px' : `اختصاصی ${activeScopeObj?.label}`
                  )}

                  {renderSegmentedRow({
                    label: 'چیدمان و کشیدگی داک پایین',
                    value: scopedDockAlign,
                    overridden: isKeyOverridden('dockAlign'),
                    options: DOCK_ALIGN_OPTIONS,
                    onChange: (al) => setScopedPatch({ dockAlign: al }),
                  })}

                  {renderSegmentedRow({
                    label: 'نمایش متن زیر آیکون‌های داک',
                    value: scopedDockLabels,
                    overridden: isKeyOverridden('dockShowLabels'),
                    options: DOCK_SHOW_LABELS_OPTIONS,
                    onChange: (dl) => setScopedPatch({ dockShowLabels: dl }),
                  })}

                  <div className="grid grid-cols-2 gap-x-3 gap-y-1">
                    {renderSlider({
                      key: 'dockWidthPct',
                      label: 'عرض داک',
                      min: 55,
                      max: 100,
                      unit: '%',
                    })}
                    {renderSlider({
                      key: 'dockHeightPx',
                      label: 'ارتفاع داک',
                      min: 44,
                      max: 78,
                    })}
                    {renderSlider({
                      key: 'dockRadiusPx',
                      label: 'گردی گوشه داک',
                      min: 10,
                      max: 34,
                    })}
                    {renderSlider({
                      key: 'dockBottomGapPx',
                      label: 'فاصله از پایین',
                      min: 4,
                      max: 36,
                    })}
                  </div>

                  {/* Mobile-only dock tab count selector */}
                  {(isAll || isMobile) && (
                    <div className="space-y-2 pt-2 border-t border-[var(--aura-divider)]">
                      <div className="flex items-center justify-between gap-2">
                        <div>
                          <div className="text-[11px] font-bold">
                            بخش‌های ثابت در داک موبایل ({toPersianDigits(layout.mobileDockTabs.length)} از{' '}
                            {toPersianDigits(MAX_MOBILE_DOCK_TABS)})
                          </div>
                          <div className="text-[10px] text-[var(--aura-text-muted)]">
                            در تبلت همه تب‌های فعال نمایش داده می‌شوند
                          </div>
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            disabled={layout.mobileDockTabs.length <= 1}
                            onClick={() => adjustDockButtonCount(-1)}
                            aria-label="کاهش تعداد دکمه داک موبایل"
                            className="w-7 h-7 rounded-lg border border-[var(--aura-divider)] flex items-center justify-center disabled:opacity-35 cursor-pointer"
                          >
                            <Icon name="remove" className="w-3.5 h-3.5" />
                          </button>
                          <span className="min-w-[20px] text-center font-bold tabular-nums">
                            {toPersianDigits(layout.mobileDockTabs.length)}
                          </span>
                          <button
                            type="button"
                            disabled={layout.mobileDockTabs.length >= MAX_MOBILE_DOCK_TABS}
                            onClick={() => adjustDockButtonCount(1)}
                            aria-label="افزایش تعداد دکمه داک موبایل"
                            className="w-7 h-7 rounded-lg border border-[var(--aura-divider)] flex items-center justify-center disabled:opacity-35 cursor-pointer"
                          >
                            <Icon name="add" className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>

                      <div className="flex flex-wrap gap-1.5">
                        {orderedNavItems.map((tab) => {
                          const selected = layout.mobileDockTabs.includes(tab.id);
                          const customIc = layout.navTabIcons?.[tab.id] || tab.icon;
                          return (
                            <button
                              key={tab.id}
                              type="button"
                              onClick={() => toggleMobileDockTab(tab.id)}
                              className={`px-2.5 py-1 rounded-xl border text-[10.5px] font-bold inline-flex items-center gap-1 cursor-pointer transition-all ${
                                selected
                                  ? 'bg-[#3525CD] text-white border-[#3525CD] shadow-sm'
                                  : 'border-[var(--aura-divider)] hover:bg-[var(--aura-surface-hover)]'
                              }`}
                            >
                              <Icon name={customIc} className="w-3.5 h-3.5" />
                              <span>{tab.label}</span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </section>
              )}

              {/* Global Navigation Order & Custom Tab Icons */}
              <section className="space-y-2.5 pt-4 border-t border-[var(--aura-divider)]">
                {renderSectionTitle('ترتیب، نمایش و آیکون بخش‌های اصلی', 'سراسری')}

                <div className="divide-y divide-[var(--aura-divider)] border border-[var(--aura-divider)] rounded-xl overflow-hidden">
                  {orderedNavItems.map((tab, idx) => {
                    const isHidden = layout.hiddenNavTabs.includes(tab.id);
                    const customIcon = layout.navTabIcons?.[tab.id] || tab.icon;
                    const isPicking = editingIconTab === tab.id;
                    return (
                      <div key={tab.id} className={isHidden ? 'opacity-55' : ''}>
                        <div className="px-2.5 py-2 flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2 min-w-0">
                            <button
                              type="button"
                              onClick={() => setEditingIconTab(isPicking ? null : tab.id)}
                              title="تغییر آیکون"
                              className={`w-7 h-7 rounded-lg border flex items-center justify-center shrink-0 cursor-pointer transition-colors ${
                                isPicking
                                  ? 'border-[#3525CD] bg-[#3525CD]/12 text-[var(--aura-text-accent)]'
                                  : 'border-[var(--aura-divider)] hover:border-[#3525CD]/45'
                              }`}
                            >
                              <Icon name={customIcon} className="w-4 h-4" aria-hidden="true" />
                            </button>
                            <span className="text-[11.5px] font-semibold truncate">{tab.label}</span>
                          </div>
                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              disabled={idx === 0}
                              onClick={() =>
                                updateLayout({
                                  ...layout,
                                  navOrder: moveItemInList(layout.navOrder, tab.id, 'up'),
                                })
                              }
                              aria-label={`انتقال به بالا ${tab.label}`}
                              className="w-6 h-6 rounded-md border border-[var(--aura-divider)] flex items-center justify-center disabled:opacity-30 cursor-pointer"
                            >
                              <Icon name="expand_less" className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              disabled={idx === orderedNavItems.length - 1}
                              onClick={() =>
                                updateLayout({
                                  ...layout,
                                  navOrder: moveItemInList(layout.navOrder, tab.id, 'down'),
                                })
                              }
                              aria-label={`انتقال به پایین ${tab.label}`}
                              className="w-6 h-6 rounded-md border border-[var(--aura-divider)] flex items-center justify-center disabled:opacity-30 cursor-pointer"
                            >
                              <Icon name="expand_more" className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              disabled={tab.id === 'overview'}
                              onClick={() => toggleNavHidden(tab.id)}
                              aria-label={isHidden ? `نمایش ${tab.label}` : `مخفی‌سازی ${tab.label}`}
                              className="w-6 h-6 rounded-md border border-[var(--aura-divider)] flex items-center justify-center disabled:opacity-30 cursor-pointer"
                            >
                              <Icon
                                name={isHidden ? 'visibility_off' : 'visibility'}
                                className="w-3.5 h-3.5"
                              />
                            </button>
                          </div>
                        </div>

                        {isPicking && (
                          <div className="px-2.5 pb-2.5 pt-1.5 border-t border-[var(--aura-divider)] bg-[var(--aura-surface-subtle)] grid grid-cols-5 gap-1">
                            {NAV_TAB_ICON_CHOICES.map((ch) => {
                              const picked = (layout.navTabIcons?.[tab.id] || '') === ch.id;
                              return (
                                <button
                                  key={ch.id || 'default'}
                                  type="button"
                                  onClick={() => {
                                    const nextIcons = { ...(layout.navTabIcons ?? {}) };
                                    if (!ch.id) delete nextIcons[tab.id];
                                    else nextIcons[tab.id] = ch.id;
                                    updateLayout({ ...layout, navTabIcons: nextIcons });
                                  }}
                                  className={`p-1 rounded-lg border text-[9.5px] font-semibold flex flex-col items-center gap-0.5 cursor-pointer ${
                                    picked
                                      ? 'border-[#3525CD] bg-[#3525CD]/12 text-[var(--aura-text-accent)]'
                                      : 'border-[var(--aura-divider)] hover:bg-[var(--aura-surface-hover)]'
                                  }`}
                                >
                                  <Icon name={ch.id || tab.icon} className="w-3.5 h-3.5" />
                                  <span className="truncate w-full text-center">{ch.label}</span>
                                </button>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </section>
            </>
          )}

          {/* ======================== TAB 4: CARDS & WORKSPACE ======================== */}
          {activeTab === 'cards' && (
            <>
              <section className="space-y-3.5 pt-1">
                {renderSectionTitle(
                  'فرم کارت‌ها، جداول و چیدمان صفحه',
                  isAll ? 'کل سیستم' : `اختصاصی ${activeScopeObj?.label}`
                )}

                {renderSegmentedRow({
                  label: 'جنس سطح کارت‌ها',
                  value: scopedCardStyle,
                  overridden: isKeyOverridden('cardStyle'),
                  options: CARD_STYLE_OPTIONS,
                  onChange: (st) => setScopedPatch({ cardStyle: st }),
                })}

                {renderSegmentedRow({
                  label: 'تراکم و حاشیه داخلی کارت‌ها',
                  value: scopedCardDensity,
                  overridden: isKeyOverridden('cardDensity'),
                  options: CARD_DENSITY_OPTIONS,
                  onChange: (dn) => setScopedPatch({ cardDensity: dn }),
                })}

                {(isAll || isDesktop) &&
                  renderSegmentedRow({
                    label: 'تعداد ستون‌های بخش تحلیل داشبورد دسکتاپ',
                    value: scopedGridCols,
                    overridden: isKeyOverridden('overviewGridCols'),
                    options: OVERVIEW_GRID_COLS_OPTIONS,
                    onChange: (cols) => setScopedPatch({ overviewGridCols: cols }),
                  })}

                <div className="grid grid-cols-2 gap-x-3 gap-y-1">
                  {renderSlider({
                    key: 'cardRadiusPx',
                    label: 'گردی گوشه کارت‌ها',
                    min: 8,
                    max: 32,
                  })}
                  {renderSlider({
                    key: 'sectionGapPx',
                    label: 'فاصله عمودی کارت‌ها',
                    min: 8,
                    max: 28,
                  })}
                  {renderSlider({
                    key: 'pagePaddingPx',
                    label: 'حاشیه چپ و راست صفحه',
                    min: 8,
                    max: 32,
                  })}
                  {(isAll || isTablet || isDesktop) &&
                    renderSlider({
                      key: 'contentMaxWidthPx',
                      label: 'حداکثر عرض محتوا',
                      min: 1000,
                      max: 1920,
                      step: 20,
                    })}
                </div>

                <div className="divide-y divide-[var(--aura-divider)]">
                  {renderSwitchRow({
                    id: 'interactive-tilt',
                    label: 'زاویه سه‌بعدی و درخشش کارت‌ها هنگام هاور/لمس',
                    checked: scopedInteractiveTilt,
                    overridden: isKeyOverridden('interactiveTiltEnabled'),
                    onToggle: () =>
                      setScopedPatch({ interactiveTiltEnabled: !scopedInteractiveTilt }),
                  })}
                  {renderSwitchRow({
                    id: 'table-grid-lines',
                    label: 'خط‌کشی عمودی بین ستون‌های جداول',
                    checked: scopedTableGridLines,
                    overridden: isKeyOverridden('tableGridLines'),
                    onToggle: () => setScopedPatch({ tableGridLines: !scopedTableGridLines }),
                  })}
                  {renderSwitchRow({
                    id: 'table-density',
                    label: 'ردیف‌های فشرده جداول (سراسری)',
                    checked: userPrefs.tableDensity === 'compact',
                    onToggle: () =>
                      onUpdateUserPrefs((prev) => ({
                        ...prev,
                        tableDensity: prev.tableDensity === 'compact' ? 'comfortable' : 'compact',
                      })),
                  })}
                  {(isAll || isDesktop) &&
                    renderSwitchRow({
                      id: 'full-width-mode',
                      label: 'نمایش تمام‌عرض بدون محدودیت کادر (دسکتاپ)',
                      checked: fullWidthMode,
                      onToggle: onToggleFullWidthMode,
                    })}
                </div>
              </section>

              <section className="space-y-2.5 pt-4 border-t border-[var(--aura-divider)]">
                {renderSectionTitle('ترتیب و نمایش ۶ بخش اصلی داشبورد', 'سراسری')}

                <div className="divide-y divide-[var(--aura-divider)] border border-[var(--aura-divider)] rounded-xl overflow-hidden">
                  {layout.overviewCardOrder.map((cardKey, idx) => {
                    const meta = OVERVIEW_CARD_META.find((c) => c.key === cardKey);
                    if (!meta) return null;
                    const visible = cardVis[cardKey] !== false;
                    return (
                      <div
                        key={cardKey}
                        className={`px-2.5 py-2 flex items-center justify-between gap-2 ${
                          visible ? '' : 'opacity-50'
                        }`}
                      >
                        <div className="min-w-0">
                          <div className="text-[11.5px] font-semibold truncate">{meta.label}</div>
                          <div className="text-[10px] text-[var(--aura-text-muted)] truncate">
                            {meta.desc}
                          </div>
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            disabled={idx === 0}
                            onClick={() =>
                              updateLayout({
                                ...layout,
                                overviewCardOrder: moveItemInList(
                                  layout.overviewCardOrder,
                                  cardKey,
                                  'up'
                                ),
                              })
                            }
                            aria-label={`بالا بردن ${meta.label}`}
                            className="w-6 h-6 rounded-md border border-[var(--aura-divider)] flex items-center justify-center disabled:opacity-30 cursor-pointer"
                          >
                            <Icon name="expand_less" className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            disabled={idx === layout.overviewCardOrder.length - 1}
                            onClick={() =>
                              updateLayout({
                                ...layout,
                                overviewCardOrder: moveItemInList(
                                  layout.overviewCardOrder,
                                  cardKey,
                                  'down'
                                ),
                              })
                            }
                            aria-label={`پایین آوردن ${meta.label}`}
                            className="w-6 h-6 rounded-md border border-[var(--aura-divider)] flex items-center justify-center disabled:opacity-30 cursor-pointer"
                          >
                            <Icon name="expand_more" className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => toggleDashboardCard(cardKey)}
                            aria-label={visible ? `مخفی‌سازی ${meta.label}` : `نمایش ${meta.label}`}
                            className="w-6 h-6 rounded-md border border-[var(--aura-divider)] flex items-center justify-center cursor-pointer"
                          >
                            <Icon
                              name={visible ? 'visibility' : 'visibility_off'}
                              className="w-3.5 h-3.5"
                            />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>
            </>
          )}
        </div>

        {/* Crisp Footer */}
        <footer className="px-4 py-2.5 border-t border-[var(--aura-divider)] flex items-center justify-between gap-2 shrink-0">
          <motion.button
            type="button"
            whileTap={motionAllowed ? { scale: 0.96 } : undefined}
            onClick={handleResetAll}
            className="min-h-[36px] px-3 rounded-xl border border-[var(--aura-divider)] text-[var(--aura-text-secondary)] hover:text-[var(--aura-text-primary)] hover:bg-[var(--aura-surface-hover)] text-[11.5px] font-semibold cursor-pointer"
          >
            بازنشانی کل تنظیمات
          </motion.button>
          <motion.button
            type="button"
            whileHover={motionAllowed ? { scale: 1.02 } : undefined}
            whileTap={motionAllowed ? { scale: 0.96 } : undefined}
            transition={BH_TRANSITION_FAST}
            onClick={onClose}
            className="min-h-[36px] px-5 rounded-xl bg-[#3525CD] hover:bg-[#2a1eb0] text-white text-[12px] font-bold cursor-pointer shadow-sm"
          >
            تأیید و بستن
          </motion.button>
        </footer>
      </motion.aside>
    </motion.div>
  );
};
