import React, { useEffect, useState } from 'react';
import { Icon } from './Icon';
import { triggerHaptic } from './MotionPrimitives';
import { PRIMARY_NAV_ITEMS, UI_ACCENT_PRESETS } from '../../core/services/enterpriseEngines';
import { loadStored, saveStored } from '../../core/storage/localStorage';
import {
  AMBIENT_ATMOSPHERE_META,
  BACKGROUND_TEXTURE_OPTIONS,
  BRAND_ICON_OPTIONS,
  BRAND_SHAPE_OPTIONS,
  CARD_DENSITY_OPTIONS,
  CARD_STYLE_OPTIONS,
  clearDeviceScopedOverrides,
  DOCK_SHOW_LABELS_OPTIONS,
  HEADER_STYLE_OPTIONS,
  IRAN_FX_SITE_PRESETS,
  loadUiLayoutPrefs,
  MAX_MOBILE_DOCK_TABS,
  moveItemInList,
  NAV_SIZE_OPTIONS,
  NAV_STYLE_OPTIONS,
  NAV_TAB_ICON_CHOICES,
  OVERVIEW_CARD_META,
  resetUiLayoutPrefs,
  resolveScopedUiValue,
  saveUiLayoutPrefs,
  updateScopedUiPrefs,
  WORKSPACE_PRESETS,
  type AllTargetScope,
  type AmbientAtmosphere,
  type DeviceScopedUiOverrides,
  type DeviceTargetScope,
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

type StudioTab = 'appearance' | 'sizing' | 'navigation' | 'dashboard';

const DEFAULT_CARDS_VIS: Record<OverviewCardKey, boolean> = {
  riskAlerts: true,
  kpis: true,
  ledgers: true,
  hubMap: true,
  liquidity: true,
  calendar: true,
};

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
  const [activeTab, setActiveTab] = useState<StudioTab>('appearance');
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
  const [drawerFlipped, setDrawerFlipped] = useState<boolean>(false);
  const [editingIconTab, setEditingIconTab] = useState<NavTab | null>(null);
  const [targetScope, setTargetScope] = useState<AllTargetScope>(() => {
    if (typeof window === 'undefined') return 'all';
    if (window.innerWidth < 768) return 'mobile';
    if (window.innerWidth < 1024) return 'tablet';
    return 'desktop';
  });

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

  if (!open) return null;

  const topBarPrefs: TopBarPreferences = userPrefs.topBarPrefs ?? {
    showClock: true,
    showAudioToggle: true,
    showCurrencyToggle: true,
    showQuickSearch: true,
  };

  const updateLayout = (next: UiLayoutPreferences) => {
    const saved = saveUiLayoutPrefs(next);
    setLayout(saved);
    triggerHaptic('light');
  };

  const getScopedVal = <K extends keyof DeviceScopedUiOverrides>(key: K): number =>
    resolveScopedUiValue(layout, targetScope, key);

  const isKeyOverridden = (key: keyof DeviceScopedUiOverrides): boolean =>
    targetScope !== 'all' &&
    typeof layout.deviceOverrides?.[targetScope]?.[key] === 'number';

  const setScopedVal = (patch: Partial<DeviceScopedUiOverrides>) => {
    updateLayout(updateScopedUiPrefs(layout, targetScope, patch));
  };

  const currentDeviceLabel =
    typeof window === 'undefined'
      ? 'دسکتاپ'
      : window.innerWidth < 768
      ? 'موبایل'
      : window.innerWidth < 1024
      ? 'تبلت'
      : 'دسکتاپ';

  const SCOPE_OPTIONS: Array<{
    id: AllTargetScope;
    label: string;
    icon: string;
    hint: string;
  }> = [
    { id: 'all', label: 'همه', icon: 'devices', hint: 'مقادیر پایه سراسری' },
    { id: 'mobile', label: 'موبایل', icon: 'smartphone', hint: 'تا ۷۶۷px' },
    { id: 'tablet', label: 'تبلت', icon: 'tablet', hint: '۷۶۸ تا ۱۰۲۳px' },
    { id: 'desktop', label: 'دسکتاپ', icon: 'desktop_windows', hint: '۱۰۲۴px و بالاتر' },
  ];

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
    onNotify('چیدمان نوار ناوبری و کارت‌های داشبورد به حالت پیش‌فرض بازگشت.');
  };

  const orderedNavItems = layout.navOrder
    .map((id) => PRIMARY_NAV_ITEMS.find((p) => p.id === id))
    .filter((x): x is (typeof PRIMARY_NAV_ITEMS)[number] => Boolean(x));

  return (
    <div
      className={`fixed inset-0 z-[80] flex transition-colors duration-200 no-print ${
        drawerFlipped
          ? 'items-start md:items-stretch md:justify-start'
          : 'items-end md:items-stretch md:justify-end'
      } ${
        livePreviewMode
          ? 'bg-transparent pointer-events-none p-2 md:p-3'
          : 'bg-slate-950/45 backdrop-blur-[2px] pointer-events-auto'
      }`}
      role="dialog"
      aria-modal={!livePreviewMode}
      aria-label="استودیوی شخصی‌سازی بیلیون حساب"
      onClick={() => {
        if (!livePreviewMode) onClose();
      }}
    >
      <aside
        onClick={(e) => e.stopPropagation()}
        className={`pointer-events-auto w-full flex flex-col overflow-hidden border border-light-outline-variant dark:border-dark-outline-variant shadow-2xl transition-all duration-250 ${
          livePreviewMode
            ? `md:w-[372px] lg:w-[392px] max-h-[45dvh] md:max-h-[calc(100dvh-1.5rem)] rounded-3xl bg-light-surface-container-lowest/90 dark:bg-dark-surface-container-low/92 backdrop-blur-xl ring-1 ring-light-primary/20`
            : `md:w-[400px] lg:w-[420px] max-h-[88dvh] md:max-h-none md:h-full ${
                drawerFlipped
                  ? 'rounded-b-3xl md:rounded-none md:rounded-e-3xl'
                  : 'rounded-t-3xl md:rounded-none md:rounded-s-3xl'
              } bg-light-surface-container-lowest/96 dark:bg-dark-surface-container-low/96 backdrop-blur-xl bh-bottom-sheet md:bh-drawer-in`
        }`}
      >
        {!drawerFlipped && (
          <div className="md:hidden pt-2">
            <div className="bh-sheet-handle" aria-hidden="true" />
          </div>
        )}

        {/* Header */}
        <header className="px-3.5 py-2.5 border-b border-light-outline-variant/80 dark:border-dark-outline-variant/80 flex items-center justify-between gap-1.5 shrink-0">
          <div className="min-w-0">
            <h2 className="font-title text-[14px] font-bold flex items-center gap-1.5 text-light-on-surface dark:text-dark-on-surface">
              <Icon name="tune" className="w-[17px] h-[17px] text-light-primary dark:text-dark-primary shrink-0" />
              <span className="truncate">شخصی‌سازی زنده</span>
            </h2>
            <p className="text-[10.5px] text-light-on-surface-variant dark:text-dark-on-surface-variant truncate">
              {livePreviewMode ? 'اسکرول و مشاهده آنی روی صفحه فعال است' : 'همه تغییرات بلافاصله اعمال می‌شوند'}
            </p>
          </div>
          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={() => {
                setLivePreviewMode((v) => !v);
                triggerHaptic('light');
              }}
              aria-pressed={livePreviewMode}
              title={livePreviewMode ? 'بزرگ‌نمایی پنل تنظیمات' : 'نمای شفاف برای مشاهده زنده تغییرات'}
              className={`min-h-[32px] px-2 rounded-xl border text-[10.5px] font-bold inline-flex items-center gap-1 cursor-pointer transition-colors ${
                livePreviewMode
                  ? 'bg-emerald-500/14 border-emerald-500/40 text-emerald-700 dark:text-emerald-300'
                  : 'border-light-outline-variant dark:border-dark-outline-variant text-light-on-surface-variant hover:text-light-on-surface'
              }`}
            >
              <Icon name={livePreviewMode ? 'visibility' : 'open_in_full'} className="w-3.5 h-3.5" aria-hidden="true" />
              <span className="hidden sm:inline">{livePreviewMode ? 'پیش‌نمایش' : 'پنل باز'}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setDrawerFlipped((v) => !v);
                triggerHaptic('light');
              }}
              title="جابه‌جایی محل پنل (بالا/پایین در موبایل و چپ/راست در دسکتاپ)"
              aria-label="جابه‌جایی محل پنل"
              className="w-8 h-8 rounded-xl border border-light-outline-variant dark:border-dark-outline-variant text-light-on-surface-variant hover:text-light-primary dark:hover:text-dark-primary flex items-center justify-center cursor-pointer"
            >
              <Icon name="swap_vert" className="w-4 h-4 md:hidden" aria-hidden="true" />
              <Icon name="swap_horiz" className="w-4 h-4 hidden md:inline" aria-hidden="true" />
            </button>
            {onOpenAiCustomize && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenAiCustomize();
                }}
                title="شخصی‌سازی با دستیار هوش مصنوعی"
                className="min-h-[32px] px-2 rounded-xl bg-gradient-to-l from-indigo-600 to-sky-600 text-white text-[10.5px] font-bold inline-flex items-center gap-1 cursor-pointer"
              >
                <Icon name="auto_awesome" className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">هوش مصنوعی</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="بستن پنل شخصی‌سازی"
              className="w-8 h-8 rounded-full hover:bg-light-surface-container dark:hover:bg-dark-surface-container-high text-light-on-surface dark:text-dark-on-surface flex items-center justify-center cursor-pointer"
            >
              <Icon name="close" className="w-[17px] h-[17px]" />
            </button>
          </div>
        </header>

        {/* Segmented Tabs */}
        <div className="px-4 pt-3 pb-2 shrink-0">
          <div className="grid grid-cols-4 gap-1 p-1 rounded-xl bg-light-surface-container dark:bg-dark-surface-container text-[10.5px]">
            {(
              [
                { id: 'appearance', label: 'ظاهر و تم' },
                { id: 'sizing', label: 'هدر و ابعاد' },
                { id: 'navigation', label: 'ناوبری' },
                { id: 'dashboard', label: 'کارت‌ها' },
              ] as Array<{ id: StudioTab; label: string }>
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`min-h-[36px] px-1 rounded-lg font-bold transition-all cursor-pointer truncate ${
                  activeTab === tab.id
                    ? 'bg-light-surface-container-lowest dark:bg-dark-surface-container-low text-light-primary dark:text-dark-primary shadow-sm'
                    : 'text-light-on-surface-variant dark:text-dark-on-surface-variant hover:text-light-on-surface'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto px-4 pb-5 pt-2 space-y-4 text-[12px]">
          {activeTab === 'appearance' && (
            <>
              <section className="space-y-2">
                <h3 className="text-[11.5px] font-bold text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  پروفایل‌های آماده کاری (تغییر یک‌کلیکی)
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
                      className="p-2.5 rounded-xl border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low/60 dark:bg-dark-surface-container/60 hover:border-light-primary/50 hover:bg-light-primary/6 text-start transition-all cursor-pointer flex flex-col gap-1"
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
                <h3 className="text-[11.5px] font-bold text-light-on-surface-variant dark:text-dark-on-surface-variant">حالت نمایش (تم)</h3>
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
                      className={`min-h-[60px] p-2 rounded-xl border flex flex-col items-center justify-center gap-1 cursor-pointer transition-all ${
                        themeMode === m.id
                          ? 'bg-light-primary/12 border-light-primary text-light-primary dark:text-dark-primary font-bold'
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
                <h3 className="text-[11.5px] font-bold text-light-on-surface-variant dark:text-dark-on-surface-variant">رنگ اصلی برنامه</h3>
                <div className="flex flex-wrap gap-2">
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
                        className={`min-h-[36px] px-2.5 py-1.5 rounded-xl border inline-flex items-center gap-2 text-[11px] font-semibold cursor-pointer ${
                          active
                            ? 'border-light-primary bg-light-primary/10 text-light-on-surface dark:text-dark-on-surface'
                            : 'border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low/50 dark:bg-dark-surface-container/50'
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
                <h3 className="text-[11.5px] font-bold text-light-on-surface-variant dark:text-dark-on-surface-variant">پوسته و نورپردازی محیطی</h3>
                <div className="grid grid-cols-1 gap-1.5">
                  {AMBIENT_ATMOSPHERE_META.map((atm: { id: AmbientAtmosphere; label: string; desc: string; swatch: string }) => {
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
                            : 'border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low/40 dark:bg-dark-surface-container/40 hover:border-light-primary/35'
                        }`}
                      >
                        <span className={`w-8 h-8 rounded-lg bg-gradient-to-br ${atm.swatch} border border-black/10 dark:border-white/15 shrink-0`} />
                        <div className="min-w-0 flex-1">
                          <div className="text-[11.5px] font-bold">{atm.label}</div>
                          <div className="text-[10px] text-light-on-surface-variant dark:text-dark-on-surface-variant truncate">{atm.desc}</div>
                        </div>
                        {active && <Icon name="check" className="w-[15px] h-[15px] shrink-0" aria-hidden="true" />}
                      </button>
                    );
                  })}
                </div>
              </section>

              <section className="space-y-3 p-3 rounded-2xl border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low/55 dark:bg-dark-surface-container/55">
                <h3 className="text-[11.5px] font-bold text-light-on-surface dark:text-dark-on-surface">
                  پوست برنامه، شفافیت و بافت پس‌زمینه
                </h3>
                <div className="space-y-1.5">
                  <div className="text-[11px] font-semibold text-light-on-surface-variant dark:text-dark-on-surface-variant">
                    بافت ظریف پس‌زمینه
                  </div>
                  <div className="grid grid-cols-3 gap-1">
                    {BACKGROUND_TEXTURE_OPTIONS.map((tex) => (
                      <button
                        key={tex.id}
                        type="button"
                        onClick={() => updateLayout({ ...layout, backgroundTexture: tex.id })}
                        className={`min-h-[34px] rounded-xl text-[11px] font-bold border transition-all cursor-pointer ${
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
                      <span className="tabular-nums text-light-primary dark:text-dark-primary">
                        {layout.glassOpacityPct}%
                      </span>
                    </span>
                    <input
                      type="range"
                      min={8}
                      max={95}
                      step={2}
                      value={layout.glassOpacityPct}
                      onChange={(e) =>
                        updateLayout({ ...layout, glassOpacityPct: Number(e.target.value) })
                      }
                      className="w-full accent-light-primary cursor-pointer"
                    />
                  </label>
                  <label className="flex flex-col gap-1">
                    <span className="flex items-center justify-between text-[10.5px] font-semibold">
                      <span>محوشدگی شیشه</span>
                      <span className="tabular-nums text-light-primary dark:text-dark-primary">
                        {layout.glassBlurPx}px
                      </span>
                    </span>
                    <input
                      type="range"
                      min={0}
                      max={24}
                      step={1}
                      value={layout.glassBlurPx}
                      onChange={(e) =>
                        updateLayout({ ...layout, glassBlurPx: Number(e.target.value) })
                      }
                      className="w-full accent-light-primary cursor-pointer"
                    />
                  </label>
                </div>
              </section>

              <section className="space-y-2">
                <h3 className="text-[11.5px] font-bold text-light-on-surface-variant dark:text-dark-on-surface-variant">شدت انیمیشن‌ها</h3>
                <div className="grid grid-cols-3 gap-1.5">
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
                      className={`min-h-[38px] rounded-xl border text-[11px] font-semibold cursor-pointer ${
                        layout.motionLevel === ml.id
                          ? 'bg-light-primary text-white border-light-primary'
                          : 'border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low/50 dark:bg-dark-surface-container/50'
                      }`}
                    >
                      {ml.label}
                    </button>
                  ))}
                </div>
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

              <section className="space-y-2">
                <h3 className="text-[11.5px] font-bold text-light-on-surface-variant dark:text-dark-on-surface-variant">اندازه فونت</h3>
                <div className="grid grid-cols-3 gap-1.5">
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
                      className={`min-h-[38px] rounded-xl border text-[11px] font-semibold cursor-pointer ${
                        fontScale === sc.id
                          ? 'bg-light-primary text-white border-light-primary'
                          : 'border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low/50 dark:bg-dark-surface-container/50'
                      }`}
                    >
                      {sc.label}
                    </button>
                  ))}
                </div>
              </section>

              <section className="divide-y divide-light-outline-variant/60 dark:divide-dark-outline-variant/60 border border-light-outline-variant dark:border-dark-outline-variant/70 rounded-2xl overflow-hidden">
                {[
                  {
                    label: 'تغییر خودکار روز/شب بر اساس ساعت',
                    checked: Boolean(layout.autoDayNight),
                    onToggle: () => updateLayout({ ...layout, autoDayNight: !layout.autoDayNight }),
                  },
                  {
                    label: 'راهنمای هوشمند هنگام نگه داشتن موس (Hover Coach)',
                    checked: layout.hoverCoachEnabled !== false,
                    onToggle: () =>
                      updateLayout({ ...layout, hoverCoachEnabled: layout.hoverCoachEnabled === false }),
                  },
                  {
                    label: 'حالت تمام‌عرض صفحه (دسکتاپ)',
                    checked: fullWidthMode,
                    onToggle: onToggleFullWidthMode,
                  },
                  {
                    label: 'کنتراست بالای متن و جداول',
                    checked: highContrast,
                    onToggle: onToggleHighContrast,
                  },
                  {
                    label: 'جداول فشرده (ردیف‌های بیشتر)',
                    checked: userPrefs.tableDensity === 'compact',
                    onToggle: () =>
                      onUpdateUserPrefs((prev) => ({
                        ...prev,
                        tableDensity: prev.tableDensity === 'compact' ? 'comfortable' : 'compact',
                      })),
                  },
                  {
                    label: 'محو کردن مبالغ حساس (حریم خصوصی)',
                    checked: Boolean(userPrefs.privacyBlur),
                    onToggle: () =>
                      onUpdateUserPrefs((prev) => ({ ...prev, privacyBlur: !prev.privacyBlur })),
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
                    className="w-full px-3 py-2.5 min-h-[44px] flex items-center justify-between gap-2 hover:bg-light-surface-container-low/70 dark:hover:bg-dark-surface-container/70 cursor-pointer"
                  >
                    <span className="font-medium text-start">{row.label}</span>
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
            </>
          )}

          {activeTab === 'navigation' && (
            <>
              <section className="space-y-2">
                <h3 className="text-[11.5px] font-bold text-light-on-surface-variant dark:text-dark-on-surface-variant">نوع منوی دسکتاپ</h3>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      onChangeNavLayoutMode('topbar');
                      triggerHaptic('light');
                    }}
                    className={`min-h-[44px] rounded-xl border font-semibold cursor-pointer ${
                      navLayoutMode === 'topbar'
                        ? 'bg-light-primary text-white border-light-primary'
                        : 'border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low/50 dark:bg-dark-surface-container/50'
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
                    className={`min-h-[44px] rounded-xl border font-semibold cursor-pointer ${
                      navLayoutMode === 'rail'
                        ? 'bg-light-primary text-white border-light-primary'
                        : 'border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low/50 dark:bg-dark-surface-container/50'
                    }`}
                  >
                    سایدبار کناری
                  </button>
                </div>
              </section>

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
                      <span>نوار زنده نرخ ارز و طلا</span>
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

              <section className="space-y-1.5">
                <h3 className="text-[11.5px] font-bold text-light-on-surface-variant dark:text-dark-on-surface-variant">اجزای نوار ابزار بالا</h3>
                <div className="divide-y divide-light-outline-variant/60 dark:divide-dark-outline-variant/60 border border-light-outline-variant dark:border-dark-outline-variant/70 rounded-2xl overflow-hidden">
                  {(
                    [
                      { key: 'showClock', label: 'نمایش ساعت زنده' },
                      { key: 'showQuickSearch', label: 'دکمه جستجوی سریع' },
                      { key: 'showCurrencyToggle', label: 'دکمه تغییر ریال / تومان' },
                      { key: 'showAudioToggle', label: 'دکمه قطع و وصل صدا' },
                    ] as Array<{ key: keyof TopBarPreferences; label: string }>
                  ).map((w) => (
                    <button
                      key={w.key}
                      type="button"
                      onClick={() => toggleTopBarWidget(w.key)}
                      className="w-full px-3 py-2.5 min-h-[42px] flex items-center justify-between gap-2 hover:bg-light-surface-container-low/70 dark:hover:bg-dark-surface-container/70 cursor-pointer"
                    >
                      <span>{w.label}</span>
                      <span
                        className={`w-9 h-5 rounded-full p-0.5 transition-colors flex items-center shrink-0 ${
                          topBarPrefs[w.key] !== false
                            ? 'bg-emerald-600 justify-start'
                            : 'bg-slate-400/50 justify-end'
                        }`}
                      >
                        <span className="w-4 h-4 rounded-full bg-white shadow-sm" />
                      </span>
                    </button>
                  ))}
                </div>
              </section>

              <section className="space-y-2.5 p-3 rounded-2xl border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low/55 dark:bg-dark-surface-container/55">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <h3 className="text-[11.5px] font-bold text-light-on-surface dark:text-dark-on-surface">
                      تعداد و دکمه‌های نوار پایین (موبایل و تبلت)
                    </h3>
                    <p className="text-[10px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
                      بین ۱ تا {toPersianDigits(MAX_MOBILE_DOCK_TABS)} دکمه اصلی دلخواه برای داک پایین انتخاب کنید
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
                        className={`min-h-[32px] px-2.5 rounded-xl border text-[10.5px] font-bold inline-flex items-center gap-1.5 cursor-pointer transition-all ${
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
              </section>

              <section className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-[11.5px] font-bold text-light-on-surface-variant dark:text-dark-on-surface-variant">
                    ترتیب، آیکون اختصاصی و نمایش تب‌ها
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
                              title={inMobileDock ? 'حذف از نوار پایین موبایل/تبلت' : 'افزودن به نوار پایین موبایل/تبلت'}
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
                <p className="text-[10.5px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  با دکمه «آیکون» شکل هر بخش را در منوهای موبایل، تبلت و دسکتاپ تغییر دهید. با «داک پایین» بین ۱ تا {toPersianDigits(MAX_MOBILE_DOCK_TABS)} دکمه نوار پایین انتخاب کنید.
                </p>
              </section>
            </>
          )}

          {activeTab === 'dashboard' && (
            <>
              <button
                type="button"
                onClick={toggleExecutive}
                className="w-full p-3 rounded-2xl border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low/65 dark:bg-dark-surface-container/65 flex items-center justify-between gap-2 cursor-pointer"
              >
                <div className="text-start">
                  <div className="font-bold">نمای خلاصه مدیریتی</div>
                  <div className="text-[10.5px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
                    مخفی‌سازی بخش‌های فرعی برای دید سریع‌تر مدیر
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

              <section className="space-y-1.5">
                <h3 className="text-[11.5px] font-bold text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  جابه‌جایی و نمایش کارت‌های داشبورد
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

          {activeTab === 'sizing' && (
            <>
              {/* Device Target Scope Switcher (Mobile vs Tablet vs Desktop vs Global) */}
              <section className="space-y-2 p-2.5 rounded-2xl border border-indigo-500/30 bg-indigo-500/[0.06] dark:bg-indigo-500/[0.08]">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-bold text-indigo-700 dark:text-indigo-300 flex items-center gap-1.5">
                    <Icon name="devices" className="w-4 h-4" aria-hidden="true" />
                    <span>محدوده دستگاه (تفکیک مستقل)</span>
                  </span>
                  <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-light-surface-container-lowest dark:bg-dark-surface-container text-light-on-surface-variant">
                    نمایشگر فعلی: {currentDeviceLabel}
                  </span>
                </div>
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
                        className={`relative min-h-[42px] px-1 py-1 rounded-xl border flex flex-col items-center justify-center gap-0.5 text-[10.5px] font-bold cursor-pointer transition-all ${
                          active
                            ? 'bg-indigo-600 text-white border-indigo-600 shadow-sm'
                            : 'bg-light-surface-container-lowest dark:bg-dark-surface-container-low border-light-outline-variant dark:border-dark-outline-variant text-light-on-surface-variant hover:border-indigo-500/50'
                        }`}
                      >
                        <Icon name={sc.icon} className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>{sc.label}</span>
                        {hasCustom && (
                          <span
                            aria-hidden="true"
                            className={`absolute top-1 end-1 w-1.5 h-1.5 rounded-full ${
                              active ? 'bg-amber-300' : 'bg-indigo-500'
                            }`}
                          />
                        )}
                      </button>
                    );
                  })}
                </div>
                <div className="flex items-center justify-between gap-2 text-[10px] text-light-on-surface-variant dark:text-dark-on-surface-variant px-0.5">
                  <span>
                    {targetScope === 'all'
                      ? 'تغییرات روی هر سه اندازه (موبایل، تبلت و دسکتاپ) اعمال می‌شود.'
                      : targetScope === 'mobile'
                      ? 'تغییرات ابعاد فقط روی صفحه موبایل (کمتر از ۷۶۸px) اعمال می‌شود.'
                      : targetScope === 'tablet'
                      ? 'تغییرات ابعاد فقط روی صفحه تبلت (۷۶۸ تا ۱۰۲۳px) اعمال می‌شود.'
                      : 'تغییرات ابعاد فقط روی صفحه دسکتاپ (۱۰۲۴px به بالا) اعمال می‌شود.'}
                  </span>
                  {targetScope !== 'all' && layout.deviceOverrides?.[targetScope] && (
                    <button
                      type="button"
                      onClick={() => {
                        updateLayout(clearDeviceScopedOverrides(layout, targetScope));
                        onNotify(`تنظیمات اختصاصی ${SCOPE_OPTIONS.find((x) => x.id === targetScope)?.label ?? ''} پاک شد و به حالت سراسری برگشت.`);
                      }}
                      className="text-rose-600 dark:text-rose-400 font-bold hover:underline shrink-0 cursor-pointer"
                    >
                      بازگشت به سراسری
                    </button>
                  )}
                </div>
              </section>

              {/* Header Geometry, Style & Brand Icon */}
              <section className="space-y-3 p-3 rounded-2xl border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low/55 dark:bg-dark-surface-container/55">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-[12px] font-bold text-light-on-surface dark:text-dark-on-surface">
                    شخصی‌سازی هدر و نماد برند
                  </h3>
                  {targetScope !== 'all' && (
                    <span className="text-[9.5px] font-bold px-2 py-0.5 rounded-full bg-indigo-500/12 text-indigo-700 dark:text-indigo-300">
                      {SCOPE_OPTIONS.find((s) => s.id === targetScope)?.label}
                    </span>
                  )}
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
                      onChange={(e) => setScopedVal({ headerHeightPx: Number(e.target.value) })}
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
                      onChange={(e) => setScopedVal({ headerRadiusPx: Number(e.target.value) })}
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
                      onChange={(e) => setScopedVal({ headerTopGapPx: Number(e.target.value) })}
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
                      onChange={(e) => setScopedVal({ headerBottomGapPx: Number(e.target.value) })}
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
                    onChange={(e) => setScopedVal({ headerSideInsetPx: Number(e.target.value) })}
                    className="w-full accent-light-primary cursor-pointer"
                  />
                </label>

                <button
                  type="button"
                  onClick={() =>
                    updateLayout({ ...layout, showBrandSubtitle: !layout.showBrandSubtitle })
                  }
                  className="w-full px-2.5 py-2 rounded-xl border border-light-outline-variant/80 dark:border-dark-outline-variant/80 bg-light-surface-container-lowest/70 dark:bg-dark-surface-container-low/70 flex items-center justify-between gap-2 cursor-pointer"
                >
                  <span className="text-[11px] font-semibold">نمایش زیرعنوان سال مالی در هدر</span>
                  <span
                    className={`w-8 h-4.5 rounded-full p-0.5 transition-colors flex items-center shrink-0 ${
                      layout.showBrandSubtitle ? 'bg-emerald-600 justify-start' : 'bg-slate-400/50 justify-end'
                    }`}
                  >
                    <span className="w-3.5 h-3.5 rounded-full bg-white shadow-sm" />
                  </span>
                </button>

                <div className="space-y-1.5">
                  <div className="text-[11px] font-semibold text-light-on-surface-variant dark:text-dark-on-surface-variant">
                    استایل هدر
                  </div>
                  <div className="grid grid-cols-4 gap-1">
                    {HEADER_STYLE_OPTIONS.map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => updateLayout({ ...layout, headerStyle: opt.id })}
                        className={`min-h-[34px] rounded-xl text-[11px] font-bold border transition-all cursor-pointer ${
                          layout.headerStyle === opt.id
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
                    شکل قاب آیکون برند (سمت راست هدر)
                  </div>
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
                </div>

                <div className="space-y-1.5">
                  <div className="text-[11px] font-semibold text-light-on-surface-variant dark:text-dark-on-surface-variant">
                    انتخاب آیکون بالای صفحه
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
                </div>
              </section>

              {/* Bottom Dock & Navigation Bar Sizing (Width, Height, Radius, Gap, Button Count, Labels) */}
              <section className="space-y-3 p-3 rounded-2xl border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low/55 dark:bg-dark-surface-container/55">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-[12px] font-bold text-light-on-surface dark:text-dark-on-surface">
                    نوار ناوبری پایین و منوها
                  </h3>
                  <span className="text-[9.5px] font-bold px-2 py-0.5 rounded-full bg-sky-500/12 text-sky-700 dark:text-sky-300">
                    {targetScope === 'desktop' ? 'سایدبار و منوی دسکتاپ' : 'داک پایین موبایل/تبلت'}
                  </span>
                </div>

                {targetScope !== 'desktop' && (
                  <>
                    <div className="flex items-center justify-between gap-2 px-2.5 py-2 rounded-xl border border-light-outline-variant/80 dark:border-dark-outline-variant/80 bg-light-surface-container-lowest/75 dark:bg-dark-surface-container-low/75">
                      <span className="text-[11px] font-semibold">تعداد دکمه‌های اصلی نوار پایین</span>
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          disabled={layout.mobileDockTabs.length <= 1}
                          onClick={() => adjustDockButtonCount(-1)}
                          aria-label="کم کردن دکمه نوار پایین"
                          className="w-7 h-7 rounded-lg border border-light-outline-variant dark:border-dark-outline-variant flex items-center justify-center disabled:opacity-35 cursor-pointer"
                        >
                          <Icon name="remove" className="w-3.5 h-3.5" />
                        </button>
                        <span className="px-2 text-[11px] font-bold tabular-nums text-light-primary dark:text-dark-primary">
                          {toPersianDigits(layout.mobileDockTabs.length)} / {toPersianDigits(MAX_MOBILE_DOCK_TABS)}
                        </span>
                        <button
                          type="button"
                          disabled={layout.mobileDockTabs.length >= MAX_MOBILE_DOCK_TABS}
                          onClick={() => adjustDockButtonCount(1)}
                          aria-label="اضافه کردن دکمه نوار پایین"
                          className="w-7 h-7 rounded-lg border border-light-outline-variant dark:border-dark-outline-variant flex items-center justify-center disabled:opacity-35 cursor-pointer"
                        >
                          <Icon name="add" className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-3">
                      <label className="flex flex-col gap-1">
                        <span className="flex items-center justify-between text-[10.5px] font-semibold">
                          <span>حداکثر عرض نوار پایین</span>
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
                          onChange={(e) => setScopedVal({ dockWidthPct: Number(e.target.value) })}
                          className="w-full accent-light-primary cursor-pointer"
                        />
                      </label>

                      <label className="flex flex-col gap-1">
                        <span className="flex items-center justify-between text-[10.5px] font-semibold">
                          <span>ارتفاع (طول عمودی) داک</span>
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
                          onChange={(e) => setScopedVal({ dockHeightPx: Number(e.target.value) })}
                          className="w-full accent-light-primary cursor-pointer"
                        />
                      </label>

                      <label className="flex flex-col gap-1">
                        <span className="flex items-center justify-between text-[10.5px] font-semibold">
                          <span>گردی گوشه داک پایین</span>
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
                          onChange={(e) => setScopedVal({ dockRadiusPx: Number(e.target.value) })}
                          className="w-full accent-light-primary cursor-pointer"
                        />
                      </label>

                      <label className="flex flex-col gap-1">
                        <span className="flex items-center justify-between text-[10.5px] font-semibold">
                          <span>فاصله داک از لبه پایین</span>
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
                          onChange={(e) => setScopedVal({ dockBottomGapPx: Number(e.target.value) })}
                          className="w-full accent-light-primary cursor-pointer"
                        />
                      </label>
                    </div>

                    <div className="space-y-1.5">
                      <div className="text-[11px] font-semibold text-light-on-surface-variant dark:text-dark-on-surface-variant">
                        نمایش متن دکمه‌های نوار پایین
                      </div>
                      <div className="grid grid-cols-3 gap-1">
                        {DOCK_SHOW_LABELS_OPTIONS.map((opt) => (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() => updateLayout({ ...layout, dockShowLabels: opt.id })}
                            className={`min-h-[32px] rounded-xl text-[10.5px] font-bold border transition-all cursor-pointer ${
                              (layout.dockShowLabels ?? 'active') === opt.id
                                ? 'bg-light-primary text-white border-light-primary shadow-sm'
                                : 'bg-light-surface-container-lowest dark:bg-dark-surface-container-low border-light-outline-variant dark:border-dark-outline-variant hover:border-light-primary/50'
                            }`}
                          >
                            {opt.label}
                          </button>
                        ))}
                      </div>
                    </div>
                  </>
                )}

                <div className="grid grid-cols-2 gap-3 pt-1 border-t border-light-outline-variant/50 dark:border-dark-outline-variant/50">
                  {(targetScope === 'all' || targetScope === 'desktop') && (
                    <label className="flex flex-col gap-1">
                      <span className="flex items-center justify-between text-[10.5px] font-semibold">
                        <span>عرض نوار کناری (دسکتاپ)</span>
                        <span className="tabular-nums font-bold text-light-primary dark:text-dark-primary">
                          {layout.navWidthPx}px
                        </span>
                      </span>
                      <input
                        type="range"
                        min={216}
                        max={340}
                        step={4}
                        value={layout.navWidthPx}
                        onChange={(e) =>
                          updateLayout({ ...layout, navWidthPx: Number(e.target.value) })
                        }
                        className="w-full accent-light-primary cursor-pointer"
                      />
                    </label>
                  )}

                  <label className={`flex flex-col gap-1 ${targetScope !== 'all' && targetScope !== 'desktop' ? 'col-span-2' : ''}`}>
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
                      onChange={(e) => setScopedVal({ navItemGapPx: Number(e.target.value) })}
                      className="w-full accent-light-primary cursor-pointer"
                    />
                  </label>
                </div>

                <div className="space-y-1.5">
                  <div className="text-[11px] font-semibold text-light-on-surface-variant dark:text-dark-on-surface-variant">
                    ظاهر دکمه‌های منو
                  </div>
                  <div className="grid grid-cols-4 gap-1">
                    {NAV_STYLE_OPTIONS.map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => updateLayout({ ...layout, navStyle: opt.id })}
                        className={`min-h-[34px] rounded-xl text-[11px] font-bold border transition-all cursor-pointer ${
                          layout.navStyle === opt.id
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
                    اندازه منوی ناوبری بالایی
                  </div>
                  <div className="grid grid-cols-3 gap-1">
                    {NAV_SIZE_OPTIONS.map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => updateLayout({ ...layout, navSize: opt.id })}
                        className={`min-h-[34px] rounded-xl text-[11px] font-bold border transition-all cursor-pointer ${
                          layout.navSize === opt.id
                            ? 'bg-light-primary text-white border-light-primary shadow-sm'
                            : 'bg-light-surface-container-lowest dark:bg-dark-surface-container-low border-light-outline-variant dark:border-dark-outline-variant hover:border-light-primary/50'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>
              </section>

              {/* Cards Style & Sizing */}
              <section className="space-y-3 p-3 rounded-2xl border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low/55 dark:bg-dark-surface-container/55">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-[12px] font-bold text-light-on-surface dark:text-dark-on-surface">
                    شکل، فاصله و تراکم کارت‌ها و صفحه
                  </h3>
                  {targetScope !== 'all' && (
                    <span className="text-[9.5px] font-bold px-2 py-0.5 rounded-full bg-indigo-500/12 text-indigo-700 dark:text-indigo-300">
                      {SCOPE_OPTIONS.find((s) => s.id === targetScope)?.label}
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
                    onChange={(e) => setScopedVal({ cardRadiusPx: Number(e.target.value) })}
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
                      onChange={(e) => setScopedVal({ sectionGapPx: Number(e.target.value) })}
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
                      onChange={(e) => setScopedVal({ pagePaddingPx: Number(e.target.value) })}
                      className="w-full accent-light-primary cursor-pointer"
                    />
                  </label>
                </div>

                <div className="space-y-1.5">
                  <div className="text-[11px] font-semibold text-light-on-surface-variant dark:text-dark-on-surface-variant">
                    استایل سطح کارت‌ها
                  </div>
                  <div className="grid grid-cols-4 gap-1">
                    {CARD_STYLE_OPTIONS.map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => updateLayout({ ...layout, cardStyle: opt.id })}
                        className={`min-h-[34px] rounded-xl text-[11px] font-bold border transition-all cursor-pointer ${
                          layout.cardStyle === opt.id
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
                    فاصله داخلی (تراکم) کارت‌ها
                  </div>
                  <div className="grid grid-cols-3 gap-1">
                    {CARD_DENSITY_OPTIONS.map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => updateLayout({ ...layout, cardDensity: opt.id })}
                        className={`min-h-[34px] rounded-xl text-[11px] font-bold border transition-all cursor-pointer ${
                          layout.cardDensity === opt.id
                            ? 'bg-light-primary text-white border-light-primary shadow-sm'
                            : 'bg-light-surface-container-lowest dark:bg-dark-surface-container-low border-light-outline-variant dark:border-dark-outline-variant hover:border-light-primary/50'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>
              </section>
            </>
          )}
        </div>

        {/* Footer */}
        <footer className="px-4 py-3 border-t border-light-outline-variant/80 dark:border-dark-outline-variant/80 flex items-center justify-between gap-2 shrink-0 bg-light-surface-container-low/50 dark:bg-dark-surface-container/50">
          <button
            type="button"
            onClick={handleResetAll}
            className="min-h-[38px] px-3 rounded-xl border border-light-outline-variant dark:border-dark-outline-variant text-light-on-surface dark:text-dark-on-surface text-[11.5px] font-semibold cursor-pointer hover:bg-light-surface-container dark:hover:bg-dark-surface-container-high"
          >
            بازنشانی چیدمان
          </button>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[38px] px-4 rounded-xl bg-light-primary text-white text-[12px] font-bold cursor-pointer"
          >
            تأیید و بستن
          </button>
        </footer>
      </aside>
    </div>
  );
};
