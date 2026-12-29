import React, { useEffect, useRef, useState } from 'react';
import { motion } from 'motion/react';
import { Icon } from './Icon';
import {
  BH_SPRING,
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
  BG_SCENE_MODE_OPTIONS,
  BRAND_ICON_OPTIONS,
  BRAND_SHAPE_OPTIONS,
  CARD_DENSITY_OPTIONS,
  CARD_DEPTH_OPTIONS,
  CARD_STYLE_OPTIONS,
  clearDeviceScopedOverrides,
  DEFAULT_HEADER_ACTIONS,
  DOCK_ALIGN_OPTIONS,
  DOCK_SHOW_LABELS_OPTIONS,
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
  type AmbientAtmosphere,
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
  { id: 'all', label: 'همه', icon: 'devices', hint: 'مقادیر پایه سراسری' },
  { id: 'mobile', label: 'موبایل', icon: 'smartphone', hint: 'تا ۷۶۷px' },
  { id: 'tablet', label: 'تبلت', icon: 'tablet', hint: '۷۶۸ تا ۱۰۲۳px' },
  { id: 'desktop', label: 'دسکتاپ', icon: 'desktop_windows', hint: '۱۰۲۴px به بالا' },
];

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
  const [execMode, setExecMode] = useState<boolean>(() =>
    loadStored<boolean>('bh_overview_exec_mode', false)
  );
  const [draftRatesUrl, setDraftRatesUrl] = useState<string>(() => loadUiLayoutPrefs().ratesSourceUrl);
  const [livePreviewMode, setLivePreviewMode] = useState<boolean>(true);
  const [editingIconTab, setEditingIconTab] = useState<NavTab | null>(null);
  const [previewStageOpen, setPreviewStageOpen] = useState<boolean>(true);
  const [previewPinned, setPreviewPinned] = useState<boolean>(false);
  const [previewActiveTab, setPreviewActiveTab] = useState<NavTab>('overview');
  const [targetScope, setTargetScope] = useState<AllTargetScope>(() => {
    if (typeof window === 'undefined') return 'all';
    if (window.innerWidth < 768) return 'mobile';
    if (window.innerWidth < 1024) return 'tablet';
    return 'desktop';
  });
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
    setExecMode(loadStored<boolean>('bh_overview_exec_mode', false));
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
      if (e.touches.length === 1) {
        lastTouchY = e.touches[0].clientY;
      }
    };

    const handleTouchMove = (e: TouchEvent) => {
      if (e.touches.length !== 1) return;
      if (e.target instanceof HTMLInputElement && e.target.type === 'range') {
        return;
      }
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

  const topBarPrefs: TopBarPreferences = userPrefs.topBarPrefs ?? {
    showClock: true,
    showAudioToggle: true,
    showCurrencyToggle: true,
    showQuickSearch: true,
  };

  const updateLayout = (next: UiLayoutPreferences, opts?: { silent?: boolean }) => {
    const saved = saveUiLayoutPrefs(next);
    setLayout(saved);
    if (!opts?.silent) {
      triggerHaptic('light');
    }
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

  const toggleTopBarWidget = (key: keyof TopBarPreferences) => {
    onUpdateUserPrefs((prev) => ({
      ...prev,
      topBarPrefs: {
        ...(prev.topBarPrefs ?? topBarPrefs),
        [key]: !topBarPrefs[key],
      },
    }));
    triggerHaptic('light');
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
        onNotify('حداقل ۱ بخش اصلی باید در نوار ناوبری پایین باقی بماند.');
        return;
      }
      updateLayout({
        ...layout,
        mobileDockTabs: layout.mobileDockTabs.filter((t) => t !== tab),
      });
      return;
    }
    if (layout.mobileDockTabs.length >= MAX_MOBILE_DOCK_TABS) {
      onNotify(`در نوار پایین حداکثر ${toPersianDigits(MAX_MOBILE_DOCK_TABS)} دکمه اصلی قرار می‌گیرد.`);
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

  const toggleExecutive = () => {
    const next = !execMode;
    setExecMode(next);
    saveStored('bh_overview_exec_mode', next);
    window.dispatchEvent(new CustomEvent('bh-overview-prefs-changed'));
    triggerHaptic('light');
  };

  const handleResetAll = () => {
    const reset = resetUiLayoutPrefs();
    setLayout(reset);
    setCardVis({ ...DEFAULT_CARDS_VIS });
    setExecMode(false);
    triggerHaptic('success');
    onNotify('تمامی تنظیمات ظاهر، هدر، ناوبری و کارت‌ها به حالت پیش‌فرض بازگشت.');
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

  const orderedNavItems = layout.navOrder
    .map((id) => PRIMARY_NAV_ITEMS.find((p) => p.id === id))
    .filter((x): x is (typeof PRIMARY_NAV_ITEMS)[number] => Boolean(x));

  const activeHeaderActions = (layout.headerActions ?? DEFAULT_HEADER_ACTIONS)
    .map((id) => HEADER_ACTION_META.find((m) => m.id === id))
    .filter((x): x is (typeof HEADER_ACTION_META)[number] => Boolean(x));

  const activeScopeObj = SCOPE_OPTIONS.find((s) => s.id === targetScope);

  return (
    <motion.div
      initial={motionAllowed ? { opacity: 0 } : false}
      animate={{ opacity: 1 }}
      exit={motionAllowed ? { opacity: 0 } : undefined}
      transition={BH_TRANSITION_FAST}
      className={`fixed inset-0 z-[80] flex items-end md:items-stretch md:justify-end transition-colors duration-200 no-print ${
        livePreviewMode
          ? 'bg-transparent pointer-events-none px-2 pb-[calc(var(--bh-dock-height,54px)+var(--bh-dock-bottom-gap,10px)+10px)] pt-2 md:px-3 md:pb-3 md:pt-[calc(var(--bh-header-height,56px)+var(--bh-header-top-gap,0px)+12px)]'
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
        className={`pointer-events-auto w-full flex flex-col overflow-hidden overscroll-contain border border-light-outline-variant dark:border-dark-outline-variant shadow-2xl ${
          livePreviewMode
            ? 'md:w-[424px] lg:w-[452px] max-h-[calc(100dvh-var(--bh-dock-height,54px)-var(--bh-dock-bottom-gap,10px)-24px)] md:max-h-[calc(100dvh-var(--bh-header-height,56px)-var(--bh-header-top-gap,0px)-24px)] rounded-3xl bg-light-surface-container-lowest/96 dark:bg-dark-surface-container-low/96 backdrop-blur-xl ring-1 ring-light-primary/20'
            : 'md:w-[440px] lg:w-[472px] max-h-[92dvh] md:max-h-none md:h-full rounded-t-3xl md:rounded-none md:rounded-s-3xl bg-light-surface-container-lowest/98 dark:bg-dark-surface-container-low/98 backdrop-blur-xl'
        }`}
      >
        {/* Mobile grab handle */}
        <div className="md:hidden pt-1.5 shrink-0">
          <div className="bh-sheet-handle" aria-hidden="true" />
        </div>

        {/* Clean Harmonized Header (Zero awkward flip buttons) */}
        <header className="px-4 py-2.5 border-b border-light-outline-variant/80 dark:border-dark-outline-variant/80 flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <span className="w-8 h-8 rounded-xl bg-light-primary/12 text-light-primary dark:text-dark-primary flex items-center justify-center shrink-0">
              <Icon name="tune" className="w-[18px] h-[18px]" aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <h2 className="font-title text-[14px] font-bold text-light-on-surface dark:text-dark-on-surface truncate">
                استودیوی شخصی‌سازی بیلیون حساب
              </h2>
              <p className="text-[10.5px] text-light-on-surface-variant dark:text-dark-on-surface-variant truncate">
                تغییرات در لحظه روی پیش‌نمایش و برنامه اعمال می‌شود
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
              title={livePreviewMode ? 'باز کردن نمای کامل پنل' : 'کوچک کردن پنل برای دیدن صفحه پشت'}
              className="bh-header-pill-btn h-8 px-2.5 rounded-xl border text-[10.5px] font-bold inline-flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0"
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
              aria-label="بستن پنل شخصی‌سازی"
              className="bh-header-pill-btn w-8 h-8 rounded-full border flex items-center justify-center cursor-pointer shrink-0"
            >
              <Icon name="close" className="w-[16px] h-[16px]" />
            </button>
          </div>
        </header>

        {/* Compact Sticky Top Tabs Only (keeps maximum viewport space for scrolling!) */}
        <div className="px-3.5 pt-2 pb-2 shrink-0 border-b border-light-outline-variant/70 dark:border-dark-outline-variant/70 bg-light-surface-container-low/45 dark:bg-dark-surface-container/45">
          {/* 4 Categorized Logical Tabs */}
          <div className="grid grid-cols-4 gap-1 p-1 rounded-xl bg-light-surface-container dark:bg-dark-surface-container text-[10.5px]">
            {(
              [
                { id: 'appearance', label: 'پوسته و رنگ' },
                { id: 'header', label: 'هدر و ارز' },
                { id: 'navigation', label: 'ناوبری و داک' },
                { id: 'cards', label: 'کارت‌ها' },
              ] as Array<{ id: StudioPreviewTab; label: string }>
            ).map((tab) => {
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`relative min-h-[34px] px-1 rounded-lg font-bold transition-colors cursor-pointer truncate ${
                    active
                      ? 'text-light-primary dark:text-dark-primary'
                      : 'text-light-on-surface-variant dark:text-dark-on-surface-variant hover:text-light-on-surface'
                  }`}
                >
                  {active && (
                    <motion.span
                      layoutId="studio-active-tab-pill"
                      transition={BH_SPRING}
                      className="absolute inset-0 rounded-lg bg-light-surface-container-lowest dark:bg-dark-surface-container-low shadow-sm"
                    />
                  )}
                  <span className="relative z-10">{tab.label}</span>
                </button>
              );
            })}
          </div>

          {previewPinned && (
            <div className="mt-2">
              <StudioLivePreviewStage
                activeTab={activeTab}
                targetScope={targetScope}
                layout={layout}
                themeMode={themeMode}
                userPrefs={userPrefs}
                navLayoutMode={navLayoutMode}
                fullWidthMode={fullWidthMode}
                execMode={execMode}
                cardVis={cardVis}
                previewActiveTab={previewActiveTab}
                onSelectPreviewTab={setPreviewActiveTab}
                open={previewStageOpen}
                onToggleOpen={() => setPreviewStageOpen((v) => !v)}
                pinned={previewPinned}
                onTogglePin={() => setPreviewPinned((v) => !v)}
              />
            </div>
          )}
        </div>

        {/* Scrollable Body (AI Banner + Scope Bar + Live Preview + Categorized Controls) */}
        <div
          ref={bodyScrollRef}
          className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-4 pb-5 pt-2.5 space-y-3.5 text-[12px]"
        >
          {onOpenAiCustomize && (
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenAiCustomize();
              }}
              className="w-full px-3 py-1.5 rounded-xl border border-indigo-500/30 bg-indigo-500/[0.08] hover:bg-indigo-500/[0.14] dark:bg-indigo-500/[0.14] dark:hover:bg-indigo-500/[0.2] flex items-center justify-between gap-2 cursor-pointer transition-colors"
            >
              <span className="flex items-center gap-2 min-w-0">
                <span className="w-6 h-6 rounded-lg bg-indigo-600 text-white flex items-center justify-center shrink-0">
                  <Icon name="auto_awesome" className="w-3.5 h-3.5" aria-hidden="true" />
                </span>
                <span className="text-[11px] font-bold text-light-on-surface dark:text-dark-on-surface truncate">
                  سفارش تغییر ظاهر یا چیدمان با هوش مصنوعی
                </span>
              </span>
              <span className="px-2 py-0.5 rounded-lg bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-indigo-500/30 text-[10px] font-bold text-indigo-700 dark:text-indigo-300 shrink-0 whitespace-nowrap">
                باز کردن دستیار
              </span>
            </button>
          )}

          {/* Universal Device Scope Bar (Shown cleanly on Header, Navigation & Cards) */}
          {activeTab !== 'appearance' && (
            <div className="flex flex-col gap-1.5">
              <div className="grid grid-cols-4 gap-1">
                {SCOPE_OPTIONS.map((sc) => {
                  const active = targetScope === sc.id;
                  const hasCustom =
                    sc.id !== 'all' &&
                    Boolean(layout.deviceOverrides?.[sc.id as DeviceTargetScope]);
                  return (
                    <button
                      key={sc.id}
                      type="button"
                      title={sc.hint}
                      onClick={() => setTargetScope(sc.id)}
                      className={`relative min-h-[32px] px-1.5 rounded-xl border flex items-center justify-center gap-1 text-[10.5px] font-bold cursor-pointer transition-all whitespace-nowrap ${
                        active
                          ? 'bg-indigo-600 text-white border-indigo-600 shadow-xs'
                          : 'bg-light-surface-container-lowest dark:bg-dark-surface-container-low border-light-outline-variant dark:border-dark-outline-variant text-light-on-surface-variant hover:border-indigo-500/50'
                      }`}
                    >
                      <Icon name={sc.icon} className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                      <span>{sc.label}</span>
                      {hasCustom && (
                        <span
                          aria-hidden="true"
                          className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                            active ? 'bg-amber-300' : 'bg-indigo-500'
                          }`}
                        />
                      )}
                    </button>
                  );
                })}
              </div>
              {targetScope !== 'all' && (
                <div className="flex flex-wrap items-center justify-between gap-2 px-1 text-[10px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  <span className="truncate">
                    تنظیمات فقط روی <strong className="text-indigo-600 dark:text-indigo-400">{activeScopeObj?.label}</strong> ({activeScopeObj?.hint}) اعمال می‌شود.
                  </span>
                  {layout.deviceOverrides?.[targetScope] && (
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={applyScopeToAllDevices}
                        className="text-indigo-600 dark:text-indigo-400 font-bold hover:underline cursor-pointer whitespace-nowrap"
                      >
                        اعمال روی همه دستگاه‌ها
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          updateLayout(clearDeviceScopedOverrides(layout, targetScope));
                          onNotify(`تنظیمات اختصاصی ${activeScopeObj?.label ?? ''} به حالت سراسری برگشت.`);
                        }}
                        className="text-rose-600 dark:text-rose-400 font-bold hover:underline cursor-pointer whitespace-nowrap"
                      >
                        بازگشت به سراسری
                      </button>
                    </div>
                  )}
                </div>
              )}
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
              execMode={execMode}
              cardVis={cardVis}
              previewActiveTab={previewActiveTab}
              onSelectPreviewTab={setPreviewActiveTab}
              open={previewStageOpen}
              onToggleOpen={() => setPreviewStageOpen((v) => !v)}
              pinned={previewPinned}
              onTogglePin={() => setPreviewPinned((v) => !v)}
            />
          )}
          {/* ======================== TAB 1: APPEARANCE ======================== */}
          {activeTab === 'appearance' && (
            <>
              <section className="space-y-2">
                <h3 className="text-[11.5px] font-bold text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  پروفایل‌های آماده کاری (اعمال یک‌کلیکی)
                </h3>
                <div className="grid grid-cols-2 gap-2">
                  {WORKSPACE_PRESETS.map((preset) => (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => {
                        if (onApplyWorkspacePreset) {
                          onApplyWorkspacePreset(preset);
                        } else {
                          const next = saveUiLayoutPrefs({
                            ...layout,
                            ...preset.layout,
                          });
                          setLayout(next);
                          onChangeThemeMode(preset.themeMode);
                          onChangeNavLayoutMode(preset.navLayout);
                          saveStored('bh_overview_exec_mode', preset.execMode);
                          setExecMode(preset.execMode);
                          window.dispatchEvent(new CustomEvent('bh-overview-prefs-changed'));
                          onNotify(`پروفایل کاری «${preset.label}» اعمال شد.`);
                        }
                        setLayout(loadUiLayoutPrefs());
                        setExecMode(preset.execMode);
                        triggerHaptic('success');
                      }}
                      className="p-2.5 rounded-xl border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low/65 dark:bg-dark-surface-container/65 hover:border-light-primary/50 hover:bg-light-primary/6 text-start transition-all cursor-pointer flex flex-col gap-1"
                    >
                      <div className="flex items-center gap-1.5 text-light-primary dark:text-dark-primary">
                        <Icon name={preset.icon} className="w-4 h-4 shrink-0" aria-hidden="true" />
                        <span className="text-[11.5px] font-bold text-light-on-surface dark:text-dark-on-surface truncate">
                          {preset.label}
                        </span>
                      </div>
                      <span className="text-[10px] leading-snug text-light-on-surface-variant dark:text-dark-on-surface-variant line-clamp-2">
                        {preset.desc}
                      </span>
                    </button>
                  ))}
                </div>
              </section>

              <section className="space-y-2">
                <h3 className="text-[11.5px] font-bold text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  حالت نمایش (تم)
                </h3>
                <div className="grid grid-cols-3 gap-2">
                  {(
                    [
                      { id: 'light', label: 'روز روشن', icon: 'light_mode' },
                      { id: 'dark', label: 'شب تیره', icon: 'dark_mode' },
                      { id: 'aura', label: 'شیشه‌ای اورا', icon: 'twilight_mode' },
                    ] as Array<{ id: ThemeMode; label: string; icon: string }>
                  ).map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => {
                        if (layout.autoDayNight) {
                          updateLayout({ ...layout, autoDayNight: false });
                        }
                        onChangeThemeMode(m.id);
                        triggerHaptic('light');
                      }}
                      className={`min-h-[56px] p-2 rounded-xl border flex flex-col items-center justify-center gap-1 cursor-pointer transition-all ${
                        themeMode === m.id
                          ? 'bg-light-primary/14 border-light-primary text-light-primary dark:text-dark-primary font-bold shadow-xs'
                          : 'border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low/60 dark:bg-dark-surface-container/60'
                      }`}
                    >
                      <Icon name={m.icon} className="w-[18px] h-[18px]" />
                      <span className="text-[11px]">{m.label}</span>
                    </button>
                  ))}
                </div>
              </section>

              <section className="space-y-2">
                <h3 className="text-[11.5px] font-bold text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  رنگ اصلی برنامه
                </h3>
                <div className="flex flex-wrap gap-1.5">
                  {UI_ACCENT_PRESETS.map((preset) => {
                    const active = (userPrefs.uiAccentPreset ?? 'billion-crimson') === preset.id;
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() => {
                          onUpdateUserPrefs((prev) => ({ ...prev, uiAccentPreset: preset.id }));
                          triggerHaptic('light');
                        }}
                        className={`min-h-[34px] px-2.5 py-1 rounded-xl border inline-flex items-center gap-1.5 text-[11px] font-semibold cursor-pointer ${
                          active
                            ? 'border-light-primary bg-light-primary/12 text-light-on-surface dark:text-dark-on-surface shadow-xs'
                            : 'border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low/55 dark:bg-dark-surface-container/55'
                        }`}
                      >
                        <span className={`w-3.5 h-3.5 rounded-full ${preset.swatchClass}`} />
                        <span>{preset.label.replace(' بیلیون حساب', '').replace(' Billion.co', '')}</span>
                      </button>
                    );
                  })}
                </div>
              </section>

              <section className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-[11.5px] font-bold text-light-on-surface-variant dark:text-dark-on-surface-variant">
                    پوسته و نورپردازی محیطی
                  </h3>
                  <span className="text-[9.5px] text-indigo-600 dark:text-indigo-300 font-semibold">
                    فعال روی هر ۳ تم (روز / شب / اورا)
                  </span>
                </div>
                <p className="text-[10px] leading-relaxed text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  این گزینه‌ها هاله نوری، رنگ‌مایه شیشه کارت‌ها و عمق کنتراست را روی کل صفحه تنظیم می‌کنند؛ با تغییر «بوم پس‌زمینه» یا کاهش شفافیت تصویر انبار، جلوه آن‌ها چندبرابر واضح‌تر می‌شود.
                </p>
                <div className="grid grid-cols-1 gap-1.5">
                  {AMBIENT_ATMOSPHERE_META.map(
                    (atm: { id: AmbientAtmosphere; label: string; desc: string; swatch: string }) => {
                      const active = (layout.ambientAtmosphere ?? 'default') === atm.id;
                      return (
                        <button
                          key={atm.id}
                          type="button"
                          onClick={() =>
                            updateLayout({
                              ...layout,
                              ambientAtmosphere: atm.id,
                              autoDayNight: false,
                            })
                          }
                          className={`flex items-center gap-2.5 p-2 rounded-xl border text-right cursor-pointer transition-all ${
                            active
                              ? 'bg-light-primary/10 border-light-primary/50 text-light-primary dark:text-dark-primary shadow-sm'
                              : 'border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low/45 dark:bg-dark-surface-container/45 hover:border-light-primary/35'
                          }`}
                        >
                          <span
                            className={`w-8 h-8 rounded-lg bg-gradient-to-br ${atm.swatch} border border-black/10 dark:border-white/15 shrink-0`}
                          />
                          <div className="min-w-0 flex-1">
                            <div className="text-[11.5px] font-bold">{atm.label}</div>
                            <div className="text-[10px] text-light-on-surface-variant dark:text-dark-on-surface-variant truncate">
                              {atm.desc}
                            </div>
                          </div>
                          {active && <Icon name="check" className="w-[15px] h-[15px] shrink-0" aria-hidden="true" />}
                        </button>
                      );
                    }
                  )}
                </div>
              </section>

              <section className="space-y-3 p-3 rounded-2xl border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low/55 dark:bg-dark-surface-container/55">
                <h3 className="text-[11.5px] font-bold text-light-on-surface dark:text-dark-on-surface">
                  پس‌زمینه، شفافیت شیشه و بافت بوم
                </h3>
                <div className="space-y-1.5">
                  <div className="text-[10.5px] font-semibold text-light-on-surface-variant dark:text-dark-on-surface-variant">
                    نوع پس‌زمینه برنامه
                  </div>
                  <div className="grid grid-cols-3 gap-1">
                    {BG_SCENE_MODE_OPTIONS.map((sc) => (
                      <button
                        key={sc.id}
                        type="button"
                        onClick={() => updateLayout({ ...layout, bgSceneMode: sc.id })}
                        className={`min-h-[36px] px-1.5 rounded-xl text-[10px] font-bold border inline-flex items-center justify-center gap-1 transition-all cursor-pointer ${
                          (layout.bgSceneMode ?? 'warehouse') === sc.id
                            ? 'bg-light-primary text-white border-light-primary shadow-sm'
                            : 'bg-light-surface-container-lowest dark:bg-dark-surface-container-low border-light-outline-variant dark:border-dark-outline-variant hover:border-light-primary/50'
                        }`}
                      >
                        <Icon name={sc.icon} className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                        <span className="truncate">{sc.label}</span>
                      </button>
                    ))}
                  </div>
                </div>

                {(layout.bgSceneMode ?? 'warehouse') === 'warehouse' && (
                  <div className="grid grid-cols-2 gap-3">
                    <label className="flex flex-col gap-1">
                      <span className="flex items-center justify-between text-[10.5px] font-semibold">
                        <span>شفافیت تصویر صحنه</span>
                        <span className="tabular-nums font-bold text-light-primary dark:text-dark-primary">
                          {toPersianDigits(layout.bgOpacityPct ?? 100)}%
                        </span>
                      </span>
                      <input
                        type="range"
                        min={15}
                        max={100}
                        step={5}
                        value={layout.bgOpacityPct ?? 100}
                        onChange={(e) =>
                          updateLayout({ ...layout, bgOpacityPct: Number(e.target.value) }, { silent: true })
                        }
                        className="w-full accent-light-primary cursor-pointer"
                      />
                    </label>
                    <label className="flex flex-col gap-1">
                      <span className="flex items-center justify-between text-[10.5px] font-semibold">
                        <span>تاری تصویر پس‌زمینه</span>
                        <span className="tabular-nums font-bold text-light-primary dark:text-dark-primary">
                          {toPersianDigits(layout.bgBlurPx ?? 0)}px
                        </span>
                      </span>
                      <input
                        type="range"
                        min={0}
                        max={18}
                        step={1}
                        value={layout.bgBlurPx ?? 0}
                        onChange={(e) =>
                          updateLayout({ ...layout, bgBlurPx: Number(e.target.value) }, { silent: true })
                        }
                        className="w-full accent-light-primary cursor-pointer"
                      />
                    </label>
                  </div>
                )}

                <div className="space-y-1.5">
                  <div className="text-[10.5px] font-semibold text-light-on-surface-variant dark:text-dark-on-surface-variant">
                    بافت ظریف روی پس‌زمینه
                  </div>
                  <div className="grid grid-cols-4 gap-1">
                    {BACKGROUND_TEXTURE_OPTIONS.map((tex) => (
                      <button
                        key={tex.id}
                        type="button"
                        onClick={() => updateLayout({ ...layout, backgroundTexture: tex.id })}
                        className={`min-h-[34px] px-1 rounded-xl text-[10px] font-bold border transition-all cursor-pointer truncate ${
                          layout.backgroundTexture === tex.id
                            ? 'bg-light-primary text-white border-light-primary shadow-sm'
                            : 'bg-light-surface-container-lowest dark:bg-dark-surface-container-low border-light-outline-variant dark:border-dark-outline-variant hover:border-light-primary/50'
                        }`}
                      >
                        {tex.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <label className="flex flex-col gap-1">
                    <span className="flex items-center justify-between text-[10.5px] font-semibold">
                      <span>شفافیت کارت‌ها</span>
                      <span className="tabular-nums font-bold text-light-primary dark:text-dark-primary">
                        {toPersianDigits(layout.glassOpacityPct)}%
                      </span>
                    </span>
                    <input
                      type="range"
                      min={8}
                      max={95}
                      step={2}
                      value={layout.glassOpacityPct}
                      onChange={(e) =>
                        updateLayout({ ...layout, glassOpacityPct: Number(e.target.value) }, { silent: true })
                      }
                      className="w-full accent-light-primary cursor-pointer"
                    />
                  </label>
                  <label className="flex flex-col gap-1">
                    <span className="flex items-center justify-between text-[10.5px] font-semibold">
                      <span>محوشدگی شیشه</span>
                      <span className="tabular-nums font-bold text-light-primary dark:text-dark-primary">
                        {toPersianDigits(layout.glassBlurPx)}px
                      </span>
                    </span>
                    <input
                      type="range"
                      min={0}
                      max={24}
                      step={1}
                      value={layout.glassBlurPx}
                      onChange={(e) =>
                        updateLayout({ ...layout, glassBlurPx: Number(e.target.value) }, { silent: true })
                      }
                      className="w-full accent-light-primary cursor-pointer"
                    />
                  </label>
                </div>

                <div className="space-y-1.5">
                  <div className="text-[10.5px] font-semibold text-light-on-surface-variant dark:text-dark-on-surface-variant">
                    عمق سایه و برجستگی سطوح
                  </div>
                  <div className="grid grid-cols-3 gap-1">
                    {CARD_DEPTH_OPTIONS.map((dp) => (
                      <button
                        key={dp.id}
                        type="button"
                        onClick={() => updateLayout({ ...layout, cardDepthMode: dp.id })}
                        className={`min-h-[34px] rounded-xl text-[10.5px] font-bold border transition-all cursor-pointer ${
                          (layout.cardDepthMode ?? 'soft') === dp.id
                            ? 'bg-light-primary text-white border-light-primary shadow-sm'
                            : 'bg-light-surface-container-lowest dark:bg-dark-surface-container-low border-light-outline-variant dark:border-dark-outline-variant hover:border-light-primary/50'
                        }`}
                      >
                        {dp.label}
                      </button>
                    ))}
                  </div>
                </div>
              </section>

              <section className="space-y-3 p-3 rounded-2xl border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low/55 dark:bg-dark-surface-container/55">
                <div className="space-y-1.5">
                  <div className="text-[11px] font-bold text-light-on-surface-variant dark:text-dark-on-surface-variant">
                    شدت انیمیشن‌های سیستم
                  </div>
                  <div className="grid grid-cols-3 gap-1">
                    {(
                      [
                        { id: 'full', label: 'کامل و روان' },
                        { id: 'subtle', label: 'ملایم و سریع' },
                        { id: 'off', label: 'بدون حرکت' },
                      ] as Array<{ id: MotionLevel; label: string }>
                    ).map((ml) => (
                      <button
                        key={ml.id}
                        type="button"
                        onClick={() => updateLayout({ ...layout, motionLevel: ml.id })}
                        className={`min-h-[34px] rounded-xl border text-[10.5px] font-bold cursor-pointer ${
                          layout.motionLevel === ml.id
                            ? 'bg-light-primary text-white border-light-primary shadow-sm'
                            : 'border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-low'
                        }`}
                      >
                        {ml.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-1.5">
                  <div className="text-[11px] font-bold text-light-on-surface-variant dark:text-dark-on-surface-variant">
                    اندازه فونت
                  </div>
                  <div className="grid grid-cols-3 gap-1">
                    {(
                      [
                        { id: 'sm', label: 'فشرده' },
                        { id: 'md', label: 'استاندارد' },
                        { id: 'lg', label: 'خوانا / درشت' },
                      ] as Array<{ id: 'sm' | 'md' | 'lg'; label: string }>
                    ).map((sc) => (
                      <button
                        key={sc.id}
                        type="button"
                        onClick={() => {
                          onChangeFontScale(sc.id);
                          triggerHaptic('light');
                        }}
                        className={`min-h-[34px] rounded-xl border text-[10.5px] font-bold cursor-pointer ${
                          fontScale === sc.id
                            ? 'bg-light-primary text-white border-light-primary shadow-sm'
                            : 'border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-low'
                        }`}
                      >
                        {sc.label}
                      </button>
                    ))}
                  </div>
                </div>
              </section>

              <section className="divide-y divide-light-outline-variant/60 dark:divide-dark-outline-variant/60 border border-light-outline-variant dark:border-dark-outline-variant/75 rounded-2xl overflow-hidden">
                {[
                  {
                    label: 'هاله‌های نورانی متحرک پس‌زمینه (Aurora Orbs)',
                    checked: layout.ambientOrbsEnabled !== false,
                    onToggle: () =>
                      updateLayout({ ...layout, ambientOrbsEnabled: layout.ambientOrbsEnabled === false }),
                  },
                  {
                    label: 'زاویه سه‌بعدی و نور نشانگر موس روی کارت‌ها (Tilt)',
                    checked: layout.interactiveTiltEnabled !== false,
                    onToggle: () =>
                      updateLayout({ ...layout, interactiveTiltEnabled: layout.interactiveTiltEnabled === false }),
                  },
                  {
                    label: 'تغییر خودکار روز/شب بر اساس ساعت',
                    checked: Boolean(layout.autoDayNight),
                    onToggle: () => updateLayout({ ...layout, autoDayNight: !layout.autoDayNight }),
                  },
                  {
                    label: 'کنتراست بالای متن و جداول',
                    checked: highContrast,
                    onToggle: onToggleHighContrast,
                  },
                  {
                    label: 'محو کردن مبالغ حساس (حریم خصوصی)',
                    checked: Boolean(userPrefs.privacyBlur),
                    onToggle: () =>
                      onUpdateUserPrefs((prev) => ({ ...prev, privacyBlur: !prev.privacyBlur })),
                  },
                  {
                    label: 'یادگیری رفتار کاربر و راهنمای هوشمند (Hover Coach)',
                    checked: layout.hoverCoachEnabled !== false,
                    onToggle: () =>
                      updateLayout({ ...layout, hoverCoachEnabled: layout.hoverCoachEnabled === false }),
                  },
                  {
                    label: 'افکت‌های صوتی ظریف عملیات',
                    checked: userPrefs.audioFeedbackEnabled !== false,
                    onToggle: () =>
                      onUpdateUserPrefs((prev) => ({
                        ...prev,
                        audioFeedbackEnabled: prev.audioFeedbackEnabled === false,
                      })),
                  },
                ].map((row) => (
                  <button
                    key={row.label}
                    type="button"
                    onClick={() => {
                      row.onToggle();
                      triggerHaptic('light');
                    }}
                    className="w-full px-3 py-2.5 min-h-[42px] flex items-center justify-between gap-2 hover:bg-light-surface-container-low/70 dark:hover:bg-dark-surface-container/70 cursor-pointer"
                  >
                    <span className="font-medium text-start text-[11.5px]">{row.label}</span>
                    <span
                      className={`w-9 h-5 rounded-full p-0.5 transition-colors flex items-center shrink-0 ${
                        row.checked ? 'bg-emerald-600 justify-start' : 'bg-slate-400/50 justify-end'
                      }`}
                    >
                      <span className="w-4 h-4 rounded-full bg-white shadow-sm" />
                    </span>
                  </button>
                ))}
              </section>

              {onOpenSpotlightTour && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenSpotlightTour();
                  }}
                  className="w-full min-h-[40px] rounded-xl border border-indigo-500/35 bg-indigo-500/10 hover:bg-indigo-500/16 text-indigo-700 dark:text-indigo-300 text-[11.5px] font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Icon name="explore" className="w-[16px] h-[16px]" aria-hidden="true" />
                  <span>شروع راهنمای نقطه‌ای امکانات جدید</span>
                </button>
              )}
            </>
          )}

          {/* ======================== TAB 2: HEADER & FX ======================== */}
          {activeTab === 'header' && (
            <>
              <section className="space-y-3 p-3 rounded-2xl border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low/55 dark:bg-dark-surface-container/55">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-[12px] font-bold text-light-on-surface dark:text-dark-on-surface">
                    ابعاد و استایل هدر بالایی
                  </h3>
                  {targetScope !== 'all' && (
                    <span className="text-[9.5px] font-bold px-2 py-0.5 rounded-full bg-indigo-500/14 text-indigo-700 dark:text-indigo-300">
                      {activeScopeObj?.label}
                    </span>
                  )}
                </div>

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-[11px] font-semibold text-light-on-surface-variant dark:text-dark-on-surface-variant">
                    <span>استایل هدر</span>
                    {isKeyOverridden('headerStyle') && (
                      <span className="text-[10px] font-bold text-indigo-600 dark:text-indigo-400">سفارشی‌سازی شده *</span>
                    )}
                  </div>
                  <div className="grid grid-cols-4 gap-1">
                    {HEADER_STYLE_OPTIONS.map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setScopedPatch({ headerStyle: opt.id })}
                        className={`min-h-[34px] rounded-xl text-[11px] font-bold border transition-all cursor-pointer ${
                          getScopedOpt('headerStyle') === opt.id
                            ? 'bg-light-primary text-white border-light-primary shadow-sm'
                            : 'bg-light-surface-container-lowest dark:bg-dark-surface-container-low border-light-outline-variant dark:border-dark-outline-variant hover:border-light-primary/50'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <label className="flex flex-col gap-1">
                    <span className="flex items-center justify-between text-[10.5px] font-semibold">
                      <span>ارتفاع هدر بالایی</span>
                      <span className="tabular-nums font-bold text-light-primary dark:text-dark-primary">
                        {getScopedVal('headerHeightPx')}px{isKeyOverridden('headerHeightPx') ? ' *' : ''}
                      </span>
                    </span>
                    <input
                      type="range"
                      min={48}
                      max={84}
                      step={2}
                      value={getScopedVal('headerHeightPx')}
                      onChange={(e) => setScopedPatch({ headerHeightPx: Number(e.target.value) }, { silent: true })}
                      className="w-full accent-light-primary cursor-pointer"
                    />
                  </label>

                  <label className="flex flex-col gap-1">
                    <span className="flex items-center justify-between text-[10.5px] font-semibold">
                      <span>گردی گوشه هدر</span>
                      <span className="tabular-nums font-bold text-light-primary dark:text-dark-primary">
                        {getScopedVal('headerRadiusPx')}px{isKeyOverridden('headerRadiusPx') ? ' *' : ''}
                      </span>
                    </span>
                    <input
                      type="range"
                      min={0}
                      max={36}
                      step={2}
                      value={getScopedVal('headerRadiusPx')}
                      onChange={(e) => setScopedPatch({ headerRadiusPx: Number(e.target.value) }, { silent: true })}
                      className="w-full accent-light-primary cursor-pointer"
                    />
                  </label>

                  <label className="flex flex-col gap-1">
                    <span className="flex items-center justify-between text-[10.5px] font-semibold">
                      <span>فاصله از لبه بالا</span>
                      <span className="tabular-nums font-bold text-light-primary dark:text-dark-primary">
                        {getScopedVal('headerTopGapPx')}px{isKeyOverridden('headerTopGapPx') ? ' *' : ''}
                      </span>
                    </span>
                    <input
                      type="range"
                      min={0}
                      max={28}
                      step={2}
                      value={getScopedVal('headerTopGapPx')}
                      onChange={(e) => setScopedPatch({ headerTopGapPx: Number(e.target.value) }, { silent: true })}
                      className="w-full accent-light-primary cursor-pointer"
                    />
                  </label>

                  <label className="flex flex-col gap-1">
                    <span className="flex items-center justify-between text-[10.5px] font-semibold">
                      <span>فاصله از کارت‌های پایین</span>
                      <span className="tabular-nums font-bold text-light-primary dark:text-dark-primary">
                        {getScopedVal('headerBottomGapPx')}px{isKeyOverridden('headerBottomGapPx') ? ' *' : ''}
                      </span>
                    </span>
                    <input
                      type="range"
                      min={4}
                      max={36}
                      step={2}
                      value={getScopedVal('headerBottomGapPx')}
                      onChange={(e) => setScopedPatch({ headerBottomGapPx: Number(e.target.value) }, { silent: true })}
                      className="w-full accent-light-primary cursor-pointer"
                    />
                  </label>
                </div>

                <label className="flex flex-col gap-1">
                  <span className="flex items-center justify-between text-[10.5px] font-semibold">
                    <span>فاصله هدر از کناره‌های صفحه</span>
                    <span className="tabular-nums font-bold text-light-primary dark:text-dark-primary">
                      {getScopedVal('headerSideInsetPx')}px{isKeyOverridden('headerSideInsetPx') ? ' *' : ''}
                    </span>
                  </span>
                  <input
                    type="range"
                    min={0}
                    max={32}
                    step={2}
                    value={getScopedVal('headerSideInsetPx')}
                    onChange={(e) => setScopedPatch({ headerSideInsetPx: Number(e.target.value) }, { silent: true })}
                    className="w-full accent-light-primary cursor-pointer"
                  />
                </label>

                {targetScope !== 'mobile' && (
                  <label className="flex flex-col gap-1">
                    <span className="flex items-center justify-between text-[10.5px] font-semibold">
                      <span>حداکثر عرض هدر (دسکتاپ و تبلت)</span>
                      <span className="tabular-nums font-bold text-light-primary dark:text-dark-primary">
                        {getScopedVal('headerMaxWidthPx')}px{isKeyOverridden('headerMaxWidthPx') ? ' *' : ''}
                      </span>
                    </span>
                    <input
                      type="range"
                      min={920}
                      max={1920}
                      step={20}
                      value={getScopedVal('headerMaxWidthPx')}
                      onChange={(e) => setScopedPatch({ headerMaxWidthPx: Number(e.target.value) }, { silent: true })}
                      className="w-full accent-light-primary cursor-pointer"
                    />
                  </label>
                )}

                <div className="space-y-1.5">
                  <div className="text-[11px] font-semibold text-light-on-surface-variant dark:text-dark-on-surface-variant">
                    شدت سایه هدر
                  </div>
                  <div className="grid grid-cols-3 gap-1">
                    {HEADER_SHADOW_OPTIONS.map((sh) => (
                      <button
                        key={sh.id}
                        type="button"
                        onClick={() => updateLayout({ ...layout, headerShadow: sh.id })}
                        className={`min-h-[32px] rounded-xl text-[10.5px] font-bold border transition-all cursor-pointer ${
                          (layout.headerShadow ?? 'soft') === sh.id
                            ? 'bg-light-primary text-white border-light-primary shadow-sm'
                            : 'bg-light-surface-container-lowest dark:bg-dark-surface-container-low border-light-outline-variant dark:border-dark-outline-variant hover:border-light-primary/50'
                        }`}
                      >
                        {sh.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="divide-y divide-light-outline-variant/60 dark:divide-dark-outline-variant/60 border border-light-outline-variant/80 dark:border-dark-outline-variant/80 rounded-xl overflow-hidden bg-light-surface-container-lowest/80 dark:bg-dark-surface-container-low/80">
                  {[
                    {
                      label: 'چسباندن هدر به بالای صفحه هنگام اسکرول (Sticky)',
                      checked: layout.stickyHeader !== false,
                      onToggle: () =>
                        updateLayout({ ...layout, stickyHeader: layout.stickyHeader === false }),
                    },
                    {
                      label: 'نمایش نام برند (بیلیون حساب) در هدر',
                      checked: layout.showHeaderBrandTitle !== false,
                      onToggle: () =>
                        updateLayout({
                          ...layout,
                          showHeaderBrandTitle: layout.showHeaderBrandTitle === false,
                        }),
                    },
                    {
                      label: 'نمایش زیرعنوان سال مالی در هدر',
                      checked: layout.showBrandSubtitle,
                      onToggle: () =>
                        updateLayout({ ...layout, showBrandSubtitle: !layout.showBrandSubtitle }),
                    },
                    {
                      label: 'نمایش نشان نام شرکت کنار برند (دسکتاپ)',
                      checked: Boolean(layout.showCompanyBadge),
                      onToggle: () =>
                        updateLayout({ ...layout, showCompanyBadge: !layout.showCompanyBadge }),
                    },
                    ...(targetScope !== 'mobile'
                      ? [
                          {
                            label: 'نمایش نوار تب‌های میانی هدر (دسکتاپ و تبلت)',
                            checked: layout.showHeaderNav !== false,
                            onToggle: () =>
                              updateLayout({ ...layout, showHeaderNav: layout.showHeaderNav === false }),
                          },
                          {
                            label: 'حالت فشرده تب‌های هدر (فقط آیکون غیرفعال)',
                            checked: Boolean(layout.compactHeaderTabs),
                            onToggle: () =>
                              updateLayout({ ...layout, compactHeaderTabs: !layout.compactHeaderTabs }),
                          },
                        ]
                      : []),
                    {
                      label: 'نمایش ساعت زنده در منوی ابزار سریع',
                      checked: topBarPrefs.showClock !== false,
                      onToggle: () => toggleTopBarWidget('showClock'),
                    },
                  ].map((opt) => (
                    <button
                      key={opt.label}
                      type="button"
                      onClick={opt.onToggle}
                      className="w-full px-2.5 py-2 flex items-center justify-between gap-2 hover:bg-light-surface-container-low/70 dark:hover:bg-dark-surface-container/70 cursor-pointer"
                    >
                      <span className="text-[11px] font-semibold text-start">{opt.label}</span>
                      <span
                        className={`w-8 h-4.5 rounded-full p-0.5 transition-colors flex items-center shrink-0 ${
                          opt.checked ? 'bg-emerald-600 justify-start' : 'bg-slate-400/50 justify-end'
                        }`}
                      >
                        <span className="w-3.5 h-3.5 rounded-full bg-white shadow-sm" />
                      </span>
                    </button>
                  ))}
                </div>
              </section>

              {/* Brand Mark Shape & Icon */}
              <section className="space-y-3 p-3 rounded-2xl border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low/55 dark:bg-dark-surface-container/55">
                <h3 className="text-[12px] font-bold text-light-on-surface dark:text-dark-on-surface">
                  شکل قاب و آیکون برند (سمت راست هدر)
                </h3>
                <div className="grid grid-cols-4 gap-1">
                  {BRAND_SHAPE_OPTIONS.map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => updateLayout({ ...layout, brandShape: opt.id })}
                      className={`min-h-[34px] rounded-xl text-[11px] font-bold border transition-all cursor-pointer ${
                        layout.brandShape === opt.id
                          ? 'bg-light-primary text-white border-light-primary shadow-sm'
                          : 'bg-light-surface-container-lowest dark:bg-dark-surface-container-low border-light-outline-variant dark:border-dark-outline-variant hover:border-light-primary/50'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>

                <div className="grid grid-cols-4 gap-1.5">
                  {BRAND_ICON_OPTIONS.map((opt) => {
                    const active = layout.brandIconName === opt.id;
                    return (
                      <button
                        key={opt.id || '__default__'}
                        type="button"
                        title={opt.label}
                        aria-label={opt.label}
                        onClick={() => updateLayout({ ...layout, brandIconName: opt.id })}
                        className={`min-h-[42px] px-1 rounded-xl border flex flex-col items-center justify-center gap-0.5 transition-all cursor-pointer ${
                          active
                            ? 'bg-light-primary/14 border-light-primary text-light-primary dark:text-dark-primary'
                            : 'bg-light-surface-container-lowest dark:bg-dark-surface-container-low border-light-outline-variant dark:border-dark-outline-variant text-light-on-surface-variant dark:text-dark-on-surface-variant hover:border-light-primary/45'
                        }`}
                      >
                        {opt.id ? (
                          <Icon name={opt.id} className="w-4 h-4" />
                        ) : (
                          <span className="text-[11px] font-extrabold">BH</span>
                        )}
                        <span className="text-[9.5px] truncate max-w-full">{opt.label.split(' ')[0]}</span>
                      </button>
                    );
                  })}
                </div>
              </section>

              {/* Header Utility Action Buttons Manager */}
              <section className="space-y-2.5 p-3 rounded-2xl border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low/55 dark:bg-dark-surface-container/55">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <h3 className="text-[12px] font-bold text-light-on-surface dark:text-dark-on-surface">
                      دکمه‌های نوار ابزار هدر بالایی
                    </h3>
                    <p className="text-[10px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
                      دکمه اضافه یا کم کنید و ترتیب نمایش را در هدر تغییر دهید
                    </p>
                  </div>
                  <span className="text-[10.5px] font-bold px-2 py-0.5 rounded-full bg-light-primary/12 text-light-primary dark:text-dark-primary tabular-nums shrink-0">
                    {toPersianDigits(activeHeaderActions.length)} از {toPersianDigits(HEADER_ACTION_META.length)} فعال
                  </span>
                </div>

                <div className="flex flex-wrap gap-1.5">
                  {HEADER_ACTION_META.map((act) => {
                    const enabled = (layout.headerActions ?? DEFAULT_HEADER_ACTIONS).includes(act.id);
                    return (
                      <button
                        key={`hdr-chip-${act.id}`}
                        type="button"
                        title={act.desc}
                        onClick={() => toggleHeaderAction(act.id)}
                        className={`min-h-[30px] px-2 rounded-xl border text-[10.5px] font-bold inline-flex items-center gap-1 cursor-pointer transition-all ${
                          enabled
                            ? 'bg-emerald-600 text-white border-emerald-600 shadow-xs'
                            : 'bg-light-surface-container-lowest dark:bg-dark-surface-container-low border-light-outline-variant dark:border-dark-outline-variant text-light-on-surface-variant hover:border-light-primary/50'
                        }`}
                      >
                        <Icon name={act.icon} className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                        <span>{act.label}</span>
                      </button>
                    );
                  })}
                </div>

                <div className="space-y-1 pt-1 border-t border-light-outline-variant/50 dark:border-dark-outline-variant/50">
                  <div className="text-[10px] font-semibold text-light-on-surface-variant dark:text-dark-on-surface-variant">
                    ترتیب دکمه‌های فعال در هدر (از راست به چپ):
                  </div>
                  <div className="space-y-1 max-h-[180px] overflow-y-auto pe-0.5">
                    {activeHeaderActions.map((act, idx) => (
                      <div
                        key={`hdr-ord-${act.id}`}
                        className="px-2 py-1.5 rounded-xl border border-light-outline-variant/75 dark:border-dark-outline-variant/75 bg-light-surface-container-lowest/85 dark:bg-dark-surface-container-low/85 flex items-center justify-between gap-2"
                      >
                        <div className="flex items-center gap-1.5 min-w-0">
                          <Icon name={act.icon} className="w-3.5 h-3.5 text-light-primary dark:text-dark-primary shrink-0" />
                          <span className="text-[11px] font-bold truncate">{act.label}</span>
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            disabled={idx === 0}
                            onClick={() => moveHeaderAction(act.id, 'up')}
                            aria-label={`انتقال ${act.label} به جلو`}
                            className="w-6 h-6 rounded-lg border border-light-outline-variant dark:border-dark-outline-variant flex items-center justify-center disabled:opacity-35 cursor-pointer"
                          >
                            <Icon name="expand_less" className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            disabled={idx === activeHeaderActions.length - 1}
                            onClick={() => moveHeaderAction(act.id, 'down')}
                            aria-label={`انتقال ${act.label} به عقب`}
                            className="w-6 h-6 rounded-lg border border-light-outline-variant dark:border-dark-outline-variant flex items-center justify-center disabled:opacity-35 cursor-pointer"
                          >
                            <Icon name="expand_more" className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            disabled={activeHeaderActions.length <= 1}
                            onClick={() => toggleHeaderAction(act.id)}
                            aria-label={`حذف ${act.label} از هدر`}
                            className="w-6 h-6 rounded-lg border border-rose-500/30 text-rose-600 dark:text-rose-400 flex items-center justify-center disabled:opacity-35 cursor-pointer hover:bg-rose-500/10"
                          >
                            <Icon name="close" className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </section>

              {/* Live FX & Gold Ticker Source Manager (Grouped cleanly under Header) */}
              <section className="space-y-2 p-3 rounded-2xl border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low/55 dark:bg-dark-surface-container/55">
                <button
                  type="button"
                  onClick={() =>
                    updateLayout({ ...layout, showRatesTicker: !layout.showRatesTicker })
                  }
                  className="w-full flex items-center justify-between gap-2 cursor-pointer"
                >
                  <div className="text-start">
                    <div className="font-bold flex items-center gap-1.5">
                      <Icon name="currency_exchange" className="w-4 h-4 text-light-primary dark:text-dark-primary" aria-hidden="true" />
                      <span>نوار زنده نرخ ارز و طلا (زیر هدر)</span>
                    </div>
                    <div className="text-[10.5px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
                      انتخاب از سایت‌های معروف بازار ایران یا آدرس دلخواه
                    </div>
                  </div>
                  <span
                    className={`w-9 h-5 rounded-full p-0.5 transition-colors flex items-center shrink-0 ${
                      layout.showRatesTicker ? 'bg-emerald-600 justify-start' : 'bg-slate-400/50 justify-end'
                    }`}
                  >
                    <span className="w-4 h-4 rounded-full bg-white shadow-sm" />
                  </span>
                </button>

                <div className="space-y-1.5 pt-1">
                  <div className="text-[10.5px] font-semibold text-light-on-surface-variant dark:text-dark-on-surface-variant">
                    سرعت حرکت نوار نرخ ارز و طلا
                  </div>
                  <div className="grid grid-cols-3 gap-1">
                    {TICKER_SPEED_OPTIONS.map((sp) => (
                      <button
                        key={sp.id}
                        type="button"
                        onClick={() => updateLayout({ ...layout, tickerSpeed: sp.id })}
                        className={`min-h-[30px] rounded-xl text-[10.5px] font-bold border transition-all cursor-pointer ${
                          (layout.tickerSpeed ?? 'normal') === sp.id
                            ? 'bg-light-primary text-white border-light-primary shadow-sm'
                            : 'bg-light-surface-container-lowest dark:bg-dark-surface-container-low border-light-outline-variant dark:border-dark-outline-variant hover:border-light-primary/50'
                        }`}
                      >
                        {sp.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-1.5 pt-1">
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
                            ? 'border-light-primary bg-light-primary/10 dark:bg-dark-primary/15'
                            : 'border-light-outline-variant/80 dark:border-dark-outline-variant/80 bg-light-surface-container-lowest/75 dark:bg-dark-surface-container-low/75 hover:border-light-primary/50'
                        }`}
                      >
                        <div className="text-[11px] font-bold flex items-center justify-between gap-1">
                          <span className="truncate">{preset.name}</span>
                          {active && <Icon name="check_circle" className="w-3.5 h-3.5 text-light-primary shrink-0" />}
                        </div>
                        <div className="text-[9.5px] text-light-on-surface-variant dark:text-dark-on-surface-variant truncate mt-0.5">
                          {preset.desc}
                        </div>
                      </button>
                    );
                  })}
                </div>

                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    const trimmed = draftRatesUrl.trim();
                    if (!trimmed) {
                      updateLayout({ ...layout, ratesSourceUrl: '' });
                      onNotify('آدرس منبع نرخ پاک شد.');
                      return;
                    }
                    const normalized = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
                    setDraftRatesUrl(normalized);
                    updateLayout({
                      ...layout,
                      showRatesTicker: true,
                      ratesSourceUrl: normalized,
                    });
                    onNotify('آدرس منبع نرخ ذخیره شد و نوار نرخ زنده فعال گردید.');
                  }}
                  className="flex items-center gap-1.5 pt-1"
                >
                  <input
                    type="url"
                    dir="ltr"
                    value={draftRatesUrl}
                    onChange={(e) => setDraftRatesUrl(e.target.value)}
                    placeholder="https://example.com/rates.json"
                    aria-label="آدرس وب‌سایت منبع نرخ ارز و طلا"
                    className="flex-1 min-w-0 h-8 px-2.5 rounded-xl border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-low text-light-on-surface dark:text-dark-on-surface text-[11px] focus:outline-none focus:ring-2 focus:ring-light-primary/40"
                  />
                  <button
                    type="submit"
                    className="h-8 px-3 rounded-xl bg-light-primary text-white text-[11px] font-bold shrink-0 cursor-pointer"
                  >
                    ذخیره
                  </button>
                </form>
              </section>
            </>
          )}

          {/* ======================== TAB 3: NAVIGATION & DOCK ======================== */}
          {activeTab === 'navigation' && (
            <>
              {/* Desktop & Tablet Menu Layout Mode + Sidebar Width */}
              {targetScope !== 'mobile' && (
                <section className="space-y-3 p-3 rounded-2xl border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low/55 dark:bg-dark-surface-container/55">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-[12px] font-bold text-light-on-surface dark:text-dark-on-surface">
                      چیدمان منوی دسکتاپ و سایدبار کناری
                    </h3>
                    {targetScope !== 'all' && (
                      <span className="text-[9.5px] font-bold px-2 py-0.5 rounded-full bg-indigo-500/14 text-indigo-700 dark:text-indigo-300">
                        {activeScopeObj?.label}
                      </span>
                    )}
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        onChangeNavLayoutMode('topbar');
                        triggerHaptic('light');
                      }}
                      className={`min-h-[40px] rounded-xl border font-bold text-[11px] cursor-pointer ${
                        navLayoutMode === 'topbar'
                          ? 'bg-light-primary text-white border-light-primary shadow-sm'
                          : 'border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-low'
                      }`}
                    >
                      نوار بالای صفحه
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        onChangeNavLayoutMode('rail');
                        triggerHaptic('light');
                      }}
                      className={`min-h-[40px] rounded-xl border font-bold text-[11px] cursor-pointer ${
                        navLayoutMode === 'rail'
                          ? 'bg-light-primary text-white border-light-primary shadow-sm'
                          : 'border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-low'
                      }`}
                    >
                      سایدبار کناری
                    </button>
                  </div>

                  {(targetScope === 'all' || targetScope === 'desktop') && (
                    <>
                      <label className="flex flex-col gap-1">
                        <span className="flex items-center justify-between text-[10.5px] font-semibold">
                          <span>عرض سایدبار کناری (دسکتاپ)</span>
                          <span className="tabular-nums font-bold text-light-primary dark:text-dark-primary">
                            {getScopedVal('navWidthPx')}px{isKeyOverridden('navWidthPx') ? ' *' : ''}
                          </span>
                        </span>
                        <input
                          type="range"
                          min={216}
                          max={340}
                          step={4}
                          value={getScopedVal('navWidthPx')}
                          onChange={(e) => setScopedPatch({ navWidthPx: Number(e.target.value) }, { silent: true })}
                          className="w-full accent-light-primary cursor-pointer"
                        />
                      </label>

                      <button
                        type="button"
                        onClick={() =>
                          updateLayout({
                            ...layout,
                            showFloatingActionDock: layout.showFloatingActionDock === false,
                          })
                        }
                        className="w-full px-2.5 py-2 rounded-xl border border-light-outline-variant/80 dark:border-dark-outline-variant/80 bg-light-surface-container-lowest/80 dark:bg-dark-surface-container-low/80 flex items-center justify-between gap-2 cursor-pointer"
                      >
                        <span className="text-[11px] font-semibold">داک ابزار سریع شناور دسکتاپ</span>
                        <span
                          className={`w-8 h-4.5 rounded-full p-0.5 transition-colors flex items-center shrink-0 ${
                            layout.showFloatingActionDock !== false
                              ? 'bg-emerald-600 justify-start'
                              : 'bg-slate-400/50 justify-end'
                          }`}
                        >
                          <span className="w-3.5 h-3.5 rounded-full bg-white shadow-sm" />
                        </span>
                      </button>
                    </>
                  )}
                </section>
              )}

              {/* Nav Button Style, Size & Gap (Scoped Across Mobile/Tablet/Desktop) */}
              <section className="space-y-3 p-3 rounded-2xl border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low/55 dark:bg-dark-surface-container/55">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-[12px] font-bold text-light-on-surface dark:text-dark-on-surface">
                    استایل، اندازه و فاصله دکمه‌های منو
                  </h3>
                  {targetScope !== 'all' && (
                    <span className="text-[9.5px] font-bold px-2 py-0.5 rounded-full bg-indigo-500/14 text-indigo-700 dark:text-indigo-300">
                      {activeScopeObj?.label}
                    </span>
                  )}
                </div>

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-[11px] font-semibold text-light-on-surface-variant dark:text-dark-on-surface-variant">
                    <span>ظاهر دکمه‌های منو</span>
                    {isKeyOverridden('navStyle') && (
                      <span className="text-[10px] font-bold text-indigo-600 dark:text-indigo-400">سفارشی‌سازی شده *</span>
                    )}
                  </div>
                  <div className="grid grid-cols-4 gap-1">
                    {NAV_STYLE_OPTIONS.map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setScopedPatch({ navStyle: opt.id })}
                        className={`min-h-[34px] rounded-xl text-[11px] font-bold border transition-all cursor-pointer ${
                          getScopedOpt('navStyle') === opt.id
                            ? 'bg-light-primary text-white border-light-primary shadow-sm'
                            : 'bg-light-surface-container-lowest dark:bg-dark-surface-container-low border-light-outline-variant dark:border-dark-outline-variant hover:border-light-primary/50'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                {targetScope !== 'mobile' && (
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-[11px] font-semibold text-light-on-surface-variant dark:text-dark-on-surface-variant">
                      <span>اندازه دکمه‌های منوی بالایی</span>
                      {isKeyOverridden('navSize') && (
                        <span className="text-[10px] font-bold text-indigo-600 dark:text-indigo-400">سفارشی‌سازی شده *</span>
                      )}
                    </div>
                    <div className="grid grid-cols-3 gap-1">
                      {NAV_SIZE_OPTIONS.map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => {
                            const presetDims =
                              opt.id === 'sm'
                                ? { navTabHeightPx: 28, navTabPaddingPx: 7 }
                                : opt.id === 'lg'
                                ? { navTabHeightPx: 38, navTabPaddingPx: 14 }
                                : { navTabHeightPx: 32, navTabPaddingPx: 10 };
                            setScopedPatch({ navSize: opt.id, ...presetDims });
                          }}
                          className={`min-h-[34px] rounded-xl text-[11px] font-bold border transition-all cursor-pointer ${
                            getScopedOpt('navSize') === opt.id
                              ? 'bg-light-primary text-white border-light-primary shadow-sm'
                              : 'bg-light-surface-container-lowest dark:bg-dark-surface-container-low border-light-outline-variant dark:border-dark-outline-variant hover:border-light-primary/50'
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                <div className="grid grid-cols-2 gap-3">
                  <label className="flex flex-col gap-1">
                    <span className="flex items-center justify-between text-[10.5px] font-semibold">
                      <span>ارتفاع دکمه تب منو</span>
                      <span className="tabular-nums font-bold text-light-primary dark:text-dark-primary">
                        {getScopedVal('navTabHeightPx')}px{isKeyOverridden('navTabHeightPx') ? ' *' : ''}
                      </span>
                    </span>
                    <input
                      type="range"
                      min={26}
                      max={46}
                      step={2}
                      value={getScopedVal('navTabHeightPx')}
                      onChange={(e) => setScopedPatch({ navTabHeightPx: Number(e.target.value) }, { silent: true })}
                      className="w-full accent-light-primary cursor-pointer"
                    />
                  </label>

                  <label className="flex flex-col gap-1">
                    <span className="flex items-center justify-between text-[10.5px] font-semibold">
                      <span>عرض افقی دکمه تب</span>
                      <span className="tabular-nums font-bold text-light-primary dark:text-dark-primary">
                        {getScopedVal('navTabPaddingPx')}px{isKeyOverridden('navTabPaddingPx') ? ' *' : ''}
                      </span>
                    </span>
                    <input
                      type="range"
                      min={6}
                      max={22}
                      step={1}
                      value={getScopedVal('navTabPaddingPx')}
                      onChange={(e) => setScopedPatch({ navTabPaddingPx: Number(e.target.value) }, { silent: true })}
                      className="w-full accent-light-primary cursor-pointer"
                    />
                  </label>
                </div>

                <label className="flex flex-col gap-1">
                  <span className="flex items-center justify-between text-[10.5px] font-semibold">
                    <span>فاصله بین دکمه‌های منو</span>
                    <span className="tabular-nums font-bold text-light-primary dark:text-dark-primary">
                      {getScopedVal('navItemGapPx')}px{isKeyOverridden('navItemGapPx') ? ' *' : ''}
                    </span>
                  </span>
                  <input
                    type="range"
                    min={2}
                    max={14}
                    step={1}
                    value={getScopedVal('navItemGapPx')}
                    onChange={(e) => setScopedPatch({ navItemGapPx: Number(e.target.value) }, { silent: true })}
                    className="w-full accent-light-primary cursor-pointer"
                  />
                </label>

                <div className="space-y-1.5">
                  <div className="text-[11px] font-semibold text-light-on-surface-variant dark:text-dark-on-surface-variant">
                    اندازه آیکون‌های ناوبری و داک
                  </div>
                  <div className="grid grid-cols-3 gap-1">
                    {NAV_ICON_SIZE_OPTIONS.map((icSize) => (
                      <button
                        key={icSize.id}
                        type="button"
                        onClick={() => updateLayout({ ...layout, navIconSize: icSize.id })}
                        className={`min-h-[32px] rounded-xl text-[10.5px] font-bold border transition-all cursor-pointer ${
                          (layout.navIconSize ?? 'md') === icSize.id
                            ? 'bg-light-primary text-white border-light-primary shadow-sm'
                            : 'bg-light-surface-container-lowest dark:bg-dark-surface-container-low border-light-outline-variant dark:border-dark-outline-variant hover:border-light-primary/50'
                        }`}
                      >
                        {icSize.label}
                      </button>
                    ))}
                  </div>
                </div>
              </section>

              {/* Mobile & Tablet Bottom Dock Controls (Hidden only when strictly Desktop is selected) */}
              {targetScope !== 'desktop' && (
                <section className="space-y-3 p-3 rounded-2xl border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low/55 dark:bg-dark-surface-container/55">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <h3 className="text-[12px] font-bold text-light-on-surface dark:text-dark-on-surface">
                        نوار ناوبری پایین (موبایل و تبلت)
                      </h3>
                      <p className="text-[10px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
                        تعداد ۱ تا {toPersianDigits(MAX_MOBILE_DOCK_TABS)} دکمه، ابعاد و نمایش برچسب‌ها
                      </p>
                    </div>
                    <div className="inline-flex items-center gap-1 shrink-0 rounded-xl border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-low p-0.5">
                      <button
                        type="button"
                        disabled={layout.mobileDockTabs.length <= 1}
                        onClick={() => adjustDockButtonCount(-1)}
                        aria-label="کاهش تعداد دکمه نوار پایین"
                        className="w-7 h-7 rounded-lg flex items-center justify-center hover:bg-light-surface-container dark:hover:bg-dark-surface-container disabled:opacity-35 cursor-pointer"
                      >
                        <Icon name="remove" className="w-4 h-4" />
                      </button>
                      <span className="px-2 text-[11px] font-bold tabular-nums text-light-primary dark:text-dark-primary">
                        {toPersianDigits(layout.mobileDockTabs.length)} / {toPersianDigits(MAX_MOBILE_DOCK_TABS)}
                      </span>
                      <button
                        type="button"
                        disabled={layout.mobileDockTabs.length >= MAX_MOBILE_DOCK_TABS}
                        onClick={() => adjustDockButtonCount(1)}
                        aria-label="افزایش تعداد دکمه نوار پایین"
                        className="w-7 h-7 rounded-lg flex items-center justify-center hover:bg-light-surface-container dark:hover:bg-dark-surface-container disabled:opacity-35 cursor-pointer"
                      >
                        <Icon name="add" className="w-4 h-4" />
                      </button>
                    </div>
                  </div>

                  <div className="flex flex-wrap gap-1.5">
                    {orderedNavItems.map((item) => {
                      const selected = layout.mobileDockTabs.includes(item.id);
                      const iconName = layout.navTabIcons?.[item.id] || item.icon;
                      return (
                        <button
                          key={`dock-${item.id}`}
                          type="button"
                          onClick={() => toggleMobileDockTab(item.id)}
                          className={`min-h-[30px] px-2.5 rounded-xl border text-[10.5px] font-bold inline-flex items-center gap-1 cursor-pointer transition-all ${
                            selected
                              ? 'bg-sky-600 text-white border-sky-600 shadow-xs'
                              : 'bg-light-surface-container-lowest dark:bg-dark-surface-container-low border-light-outline-variant dark:border-dark-outline-variant text-light-on-surface-variant'
                          }`}
                        >
                          <Icon name={iconName} className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>{item.label}</span>
                        </button>
                      );
                    })}
                  </div>

                  <div className="grid grid-cols-2 gap-3 pt-1">
                    <label className="flex flex-col gap-1">
                      <span className="flex items-center justify-between text-[10.5px] font-semibold">
                        <span>حداکثر عرض داک پایین</span>
                        <span className="tabular-nums font-bold text-light-primary dark:text-dark-primary">
                          {getScopedVal('dockWidthPct')}%{isKeyOverridden('dockWidthPct') ? ' *' : ''}
                        </span>
                      </span>
                      <input
                        type="range"
                        min={55}
                        max={100}
                        step={1}
                        value={getScopedVal('dockWidthPct')}
                        onChange={(e) => setScopedPatch({ dockWidthPct: Number(e.target.value) }, { silent: true })}
                        className="w-full accent-light-primary cursor-pointer"
                      />
                    </label>

                    <label className="flex flex-col gap-1">
                      <span className="flex items-center justify-between text-[10.5px] font-semibold">
                        <span>ارتفاع داک پایین</span>
                        <span className="tabular-nums font-bold text-light-primary dark:text-dark-primary">
                          {getScopedVal('dockHeightPx')}px{isKeyOverridden('dockHeightPx') ? ' *' : ''}
                        </span>
                      </span>
                      <input
                        type="range"
                        min={44}
                        max={78}
                        step={2}
                        value={getScopedVal('dockHeightPx')}
                        onChange={(e) => setScopedPatch({ dockHeightPx: Number(e.target.value) }, { silent: true })}
                        className="w-full accent-light-primary cursor-pointer"
                      />
                    </label>

                    <label className="flex flex-col gap-1">
                      <span className="flex items-center justify-between text-[10.5px] font-semibold">
                        <span>گردی گوشه داک</span>
                        <span className="tabular-nums font-bold text-light-primary dark:text-dark-primary">
                          {getScopedVal('dockRadiusPx')}px{isKeyOverridden('dockRadiusPx') ? ' *' : ''}
                        </span>
                      </span>
                      <input
                        type="range"
                        min={10}
                        max={34}
                        step={2}
                        value={getScopedVal('dockRadiusPx')}
                        onChange={(e) => setScopedPatch({ dockRadiusPx: Number(e.target.value) }, { silent: true })}
                        className="w-full accent-light-primary cursor-pointer"
                      />
                    </label>

                    <label className="flex flex-col gap-1">
                      <span className="flex items-center justify-between text-[10.5px] font-semibold">
                        <span>فاصله از لبه پایین</span>
                        <span className="tabular-nums font-bold text-light-primary dark:text-dark-primary">
                          {getScopedVal('dockBottomGapPx')}px{isKeyOverridden('dockBottomGapPx') ? ' *' : ''}
                        </span>
                      </span>
                      <input
                        type="range"
                        min={4}
                        max={36}
                        step={2}
                        value={getScopedVal('dockBottomGapPx')}
                        onChange={(e) => setScopedPatch({ dockBottomGapPx: Number(e.target.value) }, { silent: true })}
                        className="w-full accent-light-primary cursor-pointer"
                      />
                    </label>
                  </div>

                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-[11px] font-semibold text-light-on-surface-variant dark:text-dark-on-surface-variant">
                      <span>نمایش متن دکمه‌های داک پایین</span>
                      {isKeyOverridden('dockShowLabels') && (
                        <span className="text-[10px] font-bold text-indigo-600 dark:text-indigo-400">سفارشی‌سازی شده *</span>
                      )}
                    </div>
                    <div className="grid grid-cols-3 gap-1">
                      {DOCK_SHOW_LABELS_OPTIONS.map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => setScopedPatch({ dockShowLabels: opt.id })}
                          className={`min-h-[32px] rounded-xl text-[10.5px] font-bold border transition-all cursor-pointer ${
                            getScopedOpt('dockShowLabels') === opt.id
                              ? 'bg-light-primary text-white border-light-primary shadow-sm'
                              : 'bg-light-surface-container-lowest dark:bg-dark-surface-container-low border-light-outline-variant dark:border-dark-outline-variant hover:border-light-primary/50'
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <div className="text-[11px] font-semibold text-light-on-surface-variant dark:text-dark-on-surface-variant">
                      چیدمان دکمه‌ها داخل داک پایین
                    </div>
                    <div className="grid grid-cols-2 gap-1">
                      {DOCK_ALIGN_OPTIONS.map((al) => (
                        <button
                          key={al.id}
                          type="button"
                          onClick={() => updateLayout({ ...layout, dockAlign: al.id })}
                          className={`min-h-[32px] rounded-xl text-[10.5px] font-bold border transition-all cursor-pointer ${
                            (layout.dockAlign ?? 'center') === al.id
                              ? 'bg-light-primary text-white border-light-primary shadow-sm'
                              : 'bg-light-surface-container-lowest dark:bg-dark-surface-container-low border-light-outline-variant dark:border-dark-outline-variant hover:border-light-primary/50'
                          }`}
                        >
                          {al.label}
                        </button>
                      ))}
                    </div>
                  </div>
                </section>
              )}

              {/* Tab Ordering, Custom Tab Icons & Visibility */}
              <section className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-[11.5px] font-bold text-light-on-surface-variant dark:text-dark-on-surface-variant">
                    ترتیب تب‌ها و تغییر آیکون اختصاصی هر بخش
                  </h3>
                  <span className="text-[10px] font-semibold text-light-primary dark:text-dark-primary tabular-nums">
                    {toPersianDigits(Object.keys(layout.navTabIcons ?? {}).length)} آیکون سفارشی
                  </span>
                </div>
                <div className="space-y-1.5">
                  {orderedNavItems.map((item, idx) => {
                    const isHidden = layout.hiddenNavTabs.includes(item.id);
                    const inMobileDock = layout.mobileDockTabs.includes(item.id);
                    const activeIcon = layout.navTabIcons?.[item.id] || item.icon;
                    const hasCustomIcon = Boolean(layout.navTabIcons?.[item.id]);
                    const isEditingIcon = editingIconTab === item.id;
                    return (
                      <div
                        key={item.id}
                        className={`p-2 rounded-xl border flex flex-col gap-2 ${
                          isHidden
                            ? 'border-light-outline-variant dark:border-dark-outline-variant/50 opacity-55 bg-light-surface-container-low/30'
                            : 'border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low/65 dark:bg-dark-surface-container/65'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-1.5">
                          <div className="flex items-center gap-2 min-w-0">
                            <button
                              type="button"
                              onClick={() => setEditingIconTab(isEditingIcon ? null : item.id)}
                              title="تغییر آیکون اختصاصی این بخش"
                              aria-label={`تغییر آیکون ${item.label}`}
                              className={`min-h-[30px] px-2 rounded-lg border flex items-center gap-1 shrink-0 cursor-pointer transition-colors ${
                                isEditingIcon
                                  ? 'bg-light-primary text-white border-light-primary'
                                  : hasCustomIcon
                                  ? 'bg-light-primary/14 border-light-primary/50 text-light-primary dark:text-dark-primary'
                                  : 'border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-low text-light-primary dark:text-dark-primary hover:border-light-primary/60'
                              }`}
                            >
                              <Icon name={activeIcon} className="w-4 h-4" />
                              <span className="text-[10px] font-bold">آیکون</span>
                            </button>
                            <span className="font-semibold truncate">{item.label}</span>
                          </div>
                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              onClick={() => toggleMobileDockTab(item.id)}
                              title={
                                inMobileDock
                                  ? 'حذف از نوار پایین موبایل/تبلت'
                                  : 'افزودن به نوار پایین موبایل/تبلت'
                              }
                              className={`min-h-[30px] px-1.5 rounded-lg text-[10px] font-bold border cursor-pointer ${
                                inMobileDock
                                  ? 'bg-sky-600/15 border-sky-500/40 text-sky-700 dark:text-sky-300'
                                  : 'border-light-outline-variant dark:border-dark-outline-variant text-light-on-surface-variant dark:text-dark-on-surface-variant'
                              }`}
                            >
                              داک پایین
                            </button>
                            <button
                              type="button"
                              disabled={idx === 0}
                              onClick={() =>
                                updateLayout({
                                  ...layout,
                                  navOrder: moveItemInList(layout.navOrder, item.id, 'up'),
                                })
                              }
                              aria-label={`جابه‌جایی ${item.label} به جلو`}
                              className="w-7 h-7 rounded-lg border border-light-outline-variant dark:border-dark-outline-variant flex items-center justify-center disabled:opacity-35 cursor-pointer"
                            >
                              <Icon name="expand_less" className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              disabled={idx === orderedNavItems.length - 1}
                              onClick={() =>
                                updateLayout({
                                  ...layout,
                                  navOrder: moveItemInList(layout.navOrder, item.id, 'down'),
                                })
                              }
                              aria-label={`جابه‌جایی ${item.label} به عقب`}
                              className="w-7 h-7 rounded-lg border border-light-outline-variant dark:border-dark-outline-variant flex items-center justify-center disabled:opacity-35 cursor-pointer"
                            >
                              <Icon name="expand_more" className="w-4 h-4" />
                            </button>
                            {item.id !== 'overview' && (
                              <button
                                type="button"
                                onClick={() => toggleNavHidden(item.id)}
                                aria-label={isHidden ? `نمایش ${item.label}` : `مخفی‌سازی ${item.label}`}
                                className="w-7 h-7 rounded-lg border border-light-outline-variant dark:border-dark-outline-variant flex items-center justify-center cursor-pointer"
                              >
                                <Icon name={isHidden ? 'visibility_off' : 'visibility'} className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        </div>

                        {isEditingIcon && (
                          <div className="pt-1.5 border-t border-light-outline-variant/60 dark:border-dark-outline-variant/60 grid grid-cols-5 gap-1">
                            {NAV_TAB_ICON_CHOICES.map((ic) => {
                              const iconValue = ic.id || item.icon;
                              const selected =
                                (ic.id === '' && !layout.navTabIcons?.[item.id]) ||
                                layout.navTabIcons?.[item.id] === ic.id;
                              return (
                                <button
                                  key={ic.id || '__default__'}
                                  type="button"
                                  title={ic.label}
                                  onClick={() => {
                                    const nextIcons = { ...(layout.navTabIcons ?? {}) };
                                    if (!ic.id) {
                                      delete nextIcons[item.id];
                                    } else {
                                      nextIcons[item.id] = ic.id;
                                    }
                                    updateLayout({ ...layout, navTabIcons: nextIcons });
                                  }}
                                  className={`h-8 rounded-lg border flex items-center justify-center cursor-pointer transition-colors ${
                                    selected
                                      ? 'bg-light-primary text-white border-light-primary'
                                      : 'border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-low text-light-on-surface-variant hover:border-light-primary/60'
                                  }`}
                                >
                                  <Icon name={iconValue} className="w-4 h-4" />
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

          {/* ======================== TAB 4: CARDS & DASHBOARD ======================== */}
          {activeTab === 'cards' && (
            <>
              <section className="space-y-3 p-3 rounded-2xl border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low/55 dark:bg-dark-surface-container/55">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-[12px] font-bold text-light-on-surface dark:text-dark-on-surface">
                    شکل، استایل، فاصله و تراکم کارت‌ها
                  </h3>
                  {targetScope !== 'all' && (
                    <span className="text-[9.5px] font-bold px-2 py-0.5 rounded-full bg-indigo-500/14 text-indigo-700 dark:text-indigo-300">
                      {activeScopeObj?.label}
                    </span>
                  )}
                </div>

                <label className="flex flex-col gap-1.5">
                  <span className="flex items-center justify-between text-[11px] font-semibold">
                    <span>انحنای گوشه کارت‌ها</span>
                    <span className="tabular-nums font-bold text-light-primary dark:text-dark-primary">
                      {getScopedVal('cardRadiusPx')}px{isKeyOverridden('cardRadiusPx') ? ' *' : ''}
                    </span>
                  </span>
                  <input
                    type="range"
                    min={8}
                    max={32}
                    step={2}
                    value={getScopedVal('cardRadiusPx')}
                    onChange={(e) => setScopedPatch({ cardRadiusPx: Number(e.target.value) }, { silent: true })}
                    className="w-full accent-light-primary cursor-pointer"
                  />
                </label>

                <div className="grid grid-cols-2 gap-3">
                  <label className="flex flex-col gap-1">
                    <span className="flex items-center justify-between text-[10.5px] font-semibold">
                      <span>فاصله بین کارت‌ها</span>
                      <span className="tabular-nums font-bold text-light-primary dark:text-dark-primary">
                        {getScopedVal('sectionGapPx')}px{isKeyOverridden('sectionGapPx') ? ' *' : ''}
                      </span>
                    </span>
                    <input
                      type="range"
                      min={8}
                      max={28}
                      step={2}
                      value={getScopedVal('sectionGapPx')}
                      onChange={(e) => setScopedPatch({ sectionGapPx: Number(e.target.value) }, { silent: true })}
                      className="w-full accent-light-primary cursor-pointer"
                    />
                  </label>

                  <label className="flex flex-col gap-1">
                    <span className="flex items-center justify-between text-[10.5px] font-semibold">
                      <span>حاشیه کناری صفحه</span>
                      <span className="tabular-nums font-bold text-light-primary dark:text-dark-primary">
                        {getScopedVal('pagePaddingPx')}px{isKeyOverridden('pagePaddingPx') ? ' *' : ''}
                      </span>
                    </span>
                    <input
                      type="range"
                      min={8}
                      max={32}
                      step={2}
                      value={getScopedVal('pagePaddingPx')}
                      onChange={(e) => setScopedPatch({ pagePaddingPx: Number(e.target.value) }, { silent: true })}
                      className="w-full accent-light-primary cursor-pointer"
                    />
                  </label>
                </div>

                {targetScope !== 'mobile' && (
                  <label className="flex flex-col gap-1">
                    <span className="flex items-center justify-between text-[10.5px] font-semibold">
                      <span>حداکثر عرض محتوای صفحه</span>
                      <span className="tabular-nums font-bold text-light-primary dark:text-dark-primary">
                        {getScopedVal('contentMaxWidthPx')}px{isKeyOverridden('contentMaxWidthPx') ? ' *' : ''}
                      </span>
                    </span>
                    <input
                      type="range"
                      min={1000}
                      max={1920}
                      step={20}
                      value={getScopedVal('contentMaxWidthPx')}
                      onChange={(e) => setScopedPatch({ contentMaxWidthPx: Number(e.target.value) }, { silent: true })}
                      className="w-full accent-light-primary cursor-pointer"
                    />
                  </label>
                )}

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-[11px] font-semibold text-light-on-surface-variant dark:text-dark-on-surface-variant">
                    <span>استایل سطح کارت‌ها</span>
                    {isKeyOverridden('cardStyle') && (
                      <span className="text-[10px] font-bold text-indigo-600 dark:text-indigo-400">سفارشی‌سازی شده *</span>
                    )}
                  </div>
                  <div className="grid grid-cols-4 gap-1">
                    {CARD_STYLE_OPTIONS.map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setScopedPatch({ cardStyle: opt.id })}
                        className={`min-h-[34px] rounded-xl text-[11px] font-bold border transition-all cursor-pointer ${
                          getScopedOpt('cardStyle') === opt.id
                            ? 'bg-light-primary text-white border-light-primary shadow-sm'
                            : 'bg-light-surface-container-lowest dark:bg-dark-surface-container-low border-light-outline-variant dark:border-dark-outline-variant hover:border-light-primary/50'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-[11px] font-semibold text-light-on-surface-variant dark:text-dark-on-surface-variant">
                    <span>فاصله داخلی (تراکم) کارت‌ها</span>
                    {isKeyOverridden('cardDensity') && (
                      <span className="text-[10px] font-bold text-indigo-600 dark:text-indigo-400">سفارشی‌سازی شده *</span>
                    )}
                  </div>
                  <div className="grid grid-cols-3 gap-1">
                    {CARD_DENSITY_OPTIONS.map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setScopedPatch({ cardDensity: opt.id })}
                        className={`min-h-[34px] rounded-xl text-[11px] font-bold border transition-all cursor-pointer ${
                          getScopedOpt('cardDensity') === opt.id
                            ? 'bg-light-primary text-white border-light-primary shadow-sm'
                            : 'bg-light-surface-container-lowest dark:bg-dark-surface-container-low border-light-outline-variant dark:border-dark-outline-variant hover:border-light-primary/50'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                {targetScope !== 'mobile' && (
                  <div className="space-y-1.5">
                    <div className="text-[11px] font-semibold text-light-on-surface-variant dark:text-dark-on-surface-variant">
                      چینش ستون‌های نمای کلی (دسکتاپ و تبلت)
                    </div>
                    <div className="grid grid-cols-3 gap-1">
                      {OVERVIEW_GRID_COLS_OPTIONS.map((colOpt) => (
                        <button
                          key={colOpt.id}
                          type="button"
                          onClick={() => updateLayout({ ...layout, overviewGridCols: colOpt.id })}
                          className={`min-h-[32px] px-1 rounded-xl text-[10px] font-bold border transition-all cursor-pointer truncate ${
                            (layout.overviewGridCols ?? 'auto') === colOpt.id
                              ? 'bg-light-primary text-white border-light-primary shadow-sm'
                              : 'bg-light-surface-container-lowest dark:bg-dark-surface-container-low border-light-outline-variant dark:border-dark-outline-variant hover:border-light-primary/50'
                          }`}
                        >
                          {colOpt.label}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </section>

              {/* Table Density, Full Width & Executive Mode */}
              <section className="divide-y divide-light-outline-variant/60 dark:divide-dark-outline-variant/60 border border-light-outline-variant dark:border-dark-outline-variant/75 rounded-2xl overflow-hidden">
                <button
                  type="button"
                  onClick={() =>
                    updateLayout({ ...layout, showQuickActionsBar: layout.showQuickActionsBar === false })
                  }
                  className="w-full px-3 py-2.5 min-h-[42px] flex items-center justify-between gap-2 hover:bg-light-surface-container-low/70 dark:hover:bg-dark-surface-container/70 cursor-pointer"
                >
                  <span className="font-medium text-start text-[11.5px]">نوار دسترسی سریع بالای داشبورد</span>
                  <span
                    className={`w-9 h-5 rounded-full p-0.5 transition-colors flex items-center shrink-0 ${
                      layout.showQuickActionsBar !== false
                        ? 'bg-emerald-600 justify-start'
                        : 'bg-slate-400/50 justify-end'
                    }`}
                  >
                    <span className="w-4 h-4 rounded-full bg-white shadow-sm" />
                  </span>
                </button>

                <button
                  type="button"
                  onClick={toggleExecutive}
                  className="w-full px-3 py-2.5 min-h-[44px] flex items-center justify-between gap-2 hover:bg-light-surface-container-low/70 dark:hover:bg-dark-surface-container/70 cursor-pointer"
                >
                  <div className="text-start">
                    <div className="font-bold text-[11.5px]">نمای خلاصه مدیریتی (کارت‌های کلیدی)</div>
                    <div className="text-[10px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
                      مخفی‌سازی کارت‌های فرعی برای دید سریع‌تر مدیر
                    </div>
                  </div>
                  <span
                    className={`w-9 h-5 rounded-full p-0.5 transition-colors flex items-center shrink-0 ${
                      execMode ? 'bg-emerald-600 justify-start' : 'bg-slate-400/50 justify-end'
                    }`}
                  >
                    <span className="w-4 h-4 rounded-full bg-white shadow-sm" />
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    onUpdateUserPrefs((prev) => ({
                      ...prev,
                      tableDensity: prev.tableDensity === 'compact' ? 'comfortable' : 'compact',
                    }));
                    triggerHaptic('light');
                  }}
                  className="w-full px-3 py-2.5 min-h-[42px] flex items-center justify-between gap-2 hover:bg-light-surface-container-low/70 dark:hover:bg-dark-surface-container/70 cursor-pointer"
                >
                  <span className="font-medium text-start text-[11.5px]">جداول فشرده (ردیف‌های بیشتر در کارت‌ها)</span>
                  <span
                    className={`w-9 h-5 rounded-full p-0.5 transition-colors flex items-center shrink-0 ${
                      userPrefs.tableDensity === 'compact'
                        ? 'bg-emerald-600 justify-start'
                        : 'bg-slate-400/50 justify-end'
                    }`}
                  >
                    <span className="w-4 h-4 rounded-full bg-white shadow-sm" />
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => updateLayout({ ...layout, tableGridLines: !layout.tableGridLines })}
                  className="w-full px-3 py-2.5 min-h-[42px] flex items-center justify-between gap-2 hover:bg-light-surface-container-low/70 dark:hover:bg-dark-surface-container/70 cursor-pointer"
                >
                  <span className="font-medium text-start text-[11.5px]">خط‌کشی عمودی بین ستون‌های جداول</span>
                  <span
                    className={`w-9 h-5 rounded-full p-0.5 transition-colors flex items-center shrink-0 ${
                      layout.tableGridLines
                        ? 'bg-emerald-600 justify-start'
                        : 'bg-slate-400/50 justify-end'
                    }`}
                  >
                    <span className="w-4 h-4 rounded-full bg-white shadow-sm" />
                  </span>
                </button>

                {(targetScope === 'all' || targetScope === 'desktop') && (
                  <button
                    type="button"
                    onClick={() => {
                      onToggleFullWidthMode();
                      triggerHaptic('light');
                    }}
                    className="w-full px-3 py-2.5 min-h-[42px] flex items-center justify-between gap-2 hover:bg-light-surface-container-low/70 dark:hover:bg-dark-surface-container/70 cursor-pointer"
                  >
                    <span className="font-medium text-start text-[11.5px]">حالت تمام‌عرض صفحه (دسکتاپ)</span>
                    <span
                      className={`w-9 h-5 rounded-full p-0.5 transition-colors flex items-center shrink-0 ${
                        fullWidthMode ? 'bg-emerald-600 justify-start' : 'bg-slate-400/50 justify-end'
                      }`}
                    >
                      <span className="w-4 h-4 rounded-full bg-white shadow-sm" />
                    </span>
                  </button>
                )}
              </section>

              {/* Overview Card Order & Visibility */}
              <section className="space-y-1.5">
                <h3 className="text-[11.5px] font-bold text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  ترتیب و نمایش ۶ کارت داشبورد
                </h3>
                <div className="space-y-1.5">
                  {layout.overviewCardOrder.map((cardKey, idx) => {
                    const meta = OVERVIEW_CARD_META.find((c) => c.key === cardKey);
                    if (!meta) return null;
                    const visible = cardVis[cardKey] !== false;
                    return (
                      <div
                        key={cardKey}
                        className={`p-2.5 rounded-xl border flex items-center justify-between gap-2 ${
                          visible
                            ? 'border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low/65 dark:bg-dark-surface-container/65'
                            : 'border-light-outline-variant dark:border-dark-outline-variant/50 opacity-55'
                        }`}
                      >
                        <div className="min-w-0">
                          <div className="font-semibold truncate">{meta.label}</div>
                          <div className="text-[10.5px] text-light-on-surface-variant dark:text-dark-on-surface-variant truncate">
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
                            className="w-7 h-7 rounded-lg border border-light-outline-variant dark:border-dark-outline-variant flex items-center justify-center disabled:opacity-35 cursor-pointer"
                          >
                            <Icon name="expand_less" className="w-4 h-4" />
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
                            className="w-7 h-7 rounded-lg border border-light-outline-variant dark:border-dark-outline-variant flex items-center justify-center disabled:opacity-35 cursor-pointer"
                          >
                            <Icon name="expand_more" className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => toggleDashboardCard(cardKey)}
                            aria-label={visible ? `مخفی‌سازی ${meta.label}` : `نمایش ${meta.label}`}
                            className="w-7 h-7 rounded-lg border border-light-outline-variant dark:border-dark-outline-variant flex items-center justify-center cursor-pointer"
                          >
                            <Icon name={visible ? 'visibility' : 'visibility_off'} className="w-3.5 h-3.5" />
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

        {/* Footer */}
        <footer className="px-4 py-2.5 border-t border-light-outline-variant/80 dark:border-dark-outline-variant/80 flex items-center justify-between gap-2 shrink-0 bg-light-surface-container-low/55 dark:bg-dark-surface-container/55">
          <motion.button
            type="button"
            whileTap={motionAllowed ? { scale: 0.96 } : undefined}
            onClick={handleResetAll}
            className="min-h-[36px] px-3 rounded-xl border border-light-outline-variant dark:border-dark-outline-variant text-light-on-surface dark:text-dark-on-surface text-[11.5px] font-semibold cursor-pointer hover:bg-light-surface-container dark:hover:bg-dark-surface-container-high"
          >
            بازنشانی چیدمان
          </motion.button>
          <motion.button
            type="button"
            whileHover={motionAllowed ? { scale: 1.02 } : undefined}
            whileTap={motionAllowed ? { scale: 0.96 } : undefined}
            transition={BH_TRANSITION_FAST}
            onClick={onClose}
            className="min-h-[36px] px-4 rounded-xl bg-light-primary text-white text-[12px] font-bold cursor-pointer"
          >
            تأیید و بستن
          </motion.button>
        </footer>
      </motion.aside>
    </motion.div>
  );
};
