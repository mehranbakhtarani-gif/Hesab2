import type { NavTab } from '../domain/types';

export type OverviewCardKey =
  | 'riskAlerts'
  | 'kpis'
  | 'ledgers'
  | 'hubMap'
  | 'liquidity'
  | 'calendar';

export type MotionLevel = 'full' | 'subtle' | 'off';

export type HeaderStyle = 'glass' | 'solid' | 'floating' | 'minimal';
export type BrandShape = 'circle' | 'rounded' | 'square' | 'pill';
export type NavStyle = 'pills' | 'underline' | 'minimal' | 'boxed';
export type NavSize = 'sm' | 'md' | 'lg';
export type CardDensity = 'compact' | 'normal' | 'spacious';
export type CardStyle = 'glass' | 'bordered' | 'elevated' | 'flat';

export const BRAND_ICON_OPTIONS: Array<{ id: string; label: string }> = [
  { id: '', label: 'نماد پیش‌فرض' },
  { id: 'account_balance', label: 'بانک / عمارت' },
  { id: 'analytics', label: 'نمودار مالی' },
  { id: 'auto_awesome', label: 'ستاره هوشمند' },
  { id: 'dashboard', label: 'داشبورد' },
  { id: 'payments', label: 'کارت و پرداخت' },
  { id: 'storefront', label: 'فروشگاه' },
  { id: 'inventory_2', label: 'بسته / انبار' },
  { id: 'currency_exchange', label: 'تبادل ارز' },
  { id: 'verified_user', label: 'سپر امنیتی' },
  { id: 'public', label: 'کره / بین‌الملل' },
  { id: 'bolt', label: 'صاعقه سریع' },
  { id: 'receipt_long', label: 'فاکتور / رسید' },
  { id: 'bar_chart', label: 'ستونی' },
  { id: 'calculate', label: 'ماشین‌حساب' },
  { id: 'explore', label: 'قطب‌نما' },
];

export const HEADER_STYLE_OPTIONS: Array<{ id: HeaderStyle; label: string }> = [
  { id: 'glass', label: 'شیشه‌ای' },
  { id: 'solid', label: 'یکدست' },
  { id: 'floating', label: 'شناور' },
  { id: 'minimal', label: 'مینیمال' },
];

export const BRAND_SHAPE_OPTIONS: Array<{ id: BrandShape; label: string }> = [
  { id: 'circle', label: 'دایره' },
  { id: 'rounded', label: 'گرد' },
  { id: 'square', label: 'مربعی' },
  { id: 'pill', label: 'کپسولی' },
];

export const NAV_STYLE_OPTIONS: Array<{ id: NavStyle; label: string }> = [
  { id: 'pills', label: 'کپسولی' },
  { id: 'underline', label: 'زیرخط‌دار' },
  { id: 'minimal', label: 'مینیمال' },
  { id: 'boxed', label: 'کادردار' },
];

export const NAV_SIZE_OPTIONS: Array<{ id: NavSize; label: string }> = [
  { id: 'sm', label: 'فشرده' },
  { id: 'md', label: 'استاندارد' },
  { id: 'lg', label: 'بزرگ' },
];

export const CARD_STYLE_OPTIONS: Array<{ id: CardStyle; label: string }> = [
  { id: 'glass', label: 'شیشه‌ای' },
  { id: 'bordered', label: 'خط‌دور' },
  { id: 'elevated', label: 'برجسته' },
  { id: 'flat', label: 'تخت' },
];

export const CARD_DENSITY_OPTIONS: Array<{ id: CardDensity; label: string }> = [
  { id: 'compact', label: 'فشرده' },
  { id: 'normal', label: 'عادی' },
  { id: 'spacious', label: 'جادار' },
];

export type BackgroundTexture = 'clean' | 'mesh' | 'dots';

export const BACKGROUND_TEXTURE_OPTIONS: Array<{ id: BackgroundTexture; label: string }> = [
  { id: 'clean', label: 'صاف' },
  { id: 'mesh', label: 'شبکه ظریف' },
  { id: 'dots', label: 'نقطه‌ای' },
];

export const NAV_TAB_ICON_CHOICES: Array<{ id: string; label: string }> = [
  { id: '', label: 'پیش‌فرض' },
  { id: 'dashboard', label: 'داشبورد' },
  { id: 'home', label: 'خانه' },
  { id: 'description', label: 'فاکتور' },
  { id: 'point_of_sale', label: 'فروش' },
  { id: 'inventory_2', label: 'انبار' },
  { id: 'warehouse', label: 'سوله' },
  { id: 'receipt_long', label: 'اسناد' },
  { id: 'menu_book', label: 'دفتر کل' },
  { id: 'account_balance', label: 'خزانه' },
  { id: 'payments', label: 'پرداخت' },
  { id: 'groups', label: 'مشتریان' },
  { id: 'badge', label: 'اشخاص' },
  { id: 'bar_chart', label: 'گزارش' },
  { id: 'analytics', label: 'تحلیل' },
  { id: 'account_tree', label: 'کدینگ' },
  { id: 'currency_exchange', label: 'ارز' },
  { id: 'fact_check', label: 'ممیزی' },
  { id: 'bolt', label: 'سریع' },
  { id: 'star', label: 'ستاره' },
];

export type AmbientAtmosphere =
  | 'default'
  | 'paper'
  | 'oled'
  | 'calm-aurora'
  | 'ocean-mist';

export const AMBIENT_ATMOSPHERE_META: Array<{
  id: AmbientAtmosphere;
  label: string;
  desc: string;
  swatch: string;
}> = [
  { id: 'default', label: 'استاندارد', desc: 'نورپردازی پیش‌فرض تم فعلی', swatch: 'from-slate-200 to-slate-400' },
  { id: 'paper', label: 'کاغذ گرم', desc: 'کرم ملایم مناسب مطالعه طولانی', swatch: 'from-amber-50 to-orange-100' },
  { id: 'oled', label: 'شب عمیق OLED', desc: 'مشکی مطلق با کنتراست بالا', swatch: 'from-zinc-950 to-slate-900' },
  { id: 'calm-aurora', label: 'شفق آرام', desc: 'هاله ملایم نیلی و زمردی', swatch: 'from-indigo-500/40 via-sky-400/30 to-emerald-400/40' },
  { id: 'ocean-mist', label: 'مه اقیانوسی', desc: 'طراوت آبی-سبز شفاف و خلوت', swatch: 'from-cyan-500/35 to-teal-500/40' },
];

export interface IranFxSitePreset {
  id: 'tgju' | 'alanchand' | 'bonbast' | 'tala';
  name: string;
  domain: string;
  url: string;
  desc: string;
}

export const IRAN_FX_SITE_PRESETS: IranFxSitePreset[] = [
  {
    id: 'tgju',
    name: 'TGJU (طلا و ارز)',
    domain: 'tgju.org',
    url: 'https://www.tgju.org/currency',
    desc: 'مرجع رسمی نرخ ارز، طلا و سکه',
  },
  {
    id: 'alanchand',
    name: 'آلان چند',
    domain: 'alanchand.com',
    url: 'https://alanchand.com',
    desc: 'نرخ لحظه‌ای ارزهای آزاد و تتر',
  },
  {
    id: 'bonbast',
    name: 'بن‌بست',
    domain: 'bonbast.com',
    url: 'https://www.bonbast.com',
    desc: 'نرخ بازار آزاد ارز تهران',
  },
  {
    id: 'tala',
    name: 'سایت طلا',
    domain: 'tala.ir',
    url: 'https://www.tala.ir',
    desc: 'نرخ لحظه‌ای طلا، سکه و دلار',
  },
];

export type DeviceTargetScope = 'mobile' | 'tablet' | 'desktop';
export type AllTargetScope = 'all' | DeviceTargetScope;
export type DockShowLabelsMode = 'active' | 'always' | 'icons';

export const MAX_MOBILE_DOCK_TABS = 7;

export const DOCK_SHOW_LABELS_OPTIONS: Array<{ id: DockShowLabelsMode; label: string }> = [
  { id: 'active', label: 'فقط تب فعال' },
  { id: 'always', label: 'همیشه نمایان' },
  { id: 'icons', label: 'فقط آیکون' },
];

export interface DeviceScopedUiOverrides {
  headerHeightPx?: number;
  headerRadiusPx?: number;
  headerTopGapPx?: number;
  headerBottomGapPx?: number;
  headerSideInsetPx?: number;
  dockWidthPct?: number;
  dockHeightPx?: number;
  dockRadiusPx?: number;
  dockBottomGapPx?: number;
  cardRadiusPx?: number;
  sectionGapPx?: number;
  pagePaddingPx?: number;
  navItemGapPx?: number;
}

export interface UiLayoutPreferences {
  navOrder: NavTab[];
  hiddenNavTabs: NavTab[];
  mobileDockTabs: NavTab[];
  overviewCardOrder: OverviewCardKey[];
  motionLevel: MotionLevel;
  ambientAtmosphere: AmbientAtmosphere;
  autoDayNight: boolean;
  showRatesTicker: boolean;
  ratesSourceUrl: string;
  headerHeightPx: number;
  headerStyle: HeaderStyle;
  headerRadiusPx: number;
  headerTopGapPx: number;
  headerBottomGapPx: number;
  headerSideInsetPx: number;
  showBrandSubtitle: boolean;
  brandIconName: string;
  brandShape: BrandShape;
  navWidthPx: number;
  navStyle: NavStyle;
  navSize: NavSize;
  navItemGapPx: number;
  navTabIcons: Partial<Record<NavTab, string>>;
  dockWidthPct: number;
  dockRadiusPx: number;
  dockHeightPx: number;
  dockBottomGapPx: number;
  dockShowLabels: DockShowLabelsMode;
  hoverCoachEnabled: boolean;
  cardRadiusPx: number;
  cardDensity: CardDensity;
  cardStyle: CardStyle;
  sectionGapPx: number;
  pagePaddingPx: number;
  glassBlurPx: number;
  glassOpacityPct: number;
  backgroundTexture: BackgroundTexture;
  deviceOverrides?: Partial<Record<DeviceTargetScope, DeviceScopedUiOverrides>>;
}

export interface WorkspacePresetDef {
  id: 'balanced' | 'cfo' | 'sales' | 'warehouse';
  label: string;
  desc: string;
  icon: string;
  themeMode: 'light' | 'dark' | 'aura';
  density: 'comfortable' | 'compact';
  execMode: boolean;
  navLayout: 'topbar' | 'rail';
  layout: Pick<
    UiLayoutPreferences,
    'navOrder' | 'mobileDockTabs' | 'overviewCardOrder' | 'motionLevel' | 'ambientAtmosphere'
  >;
}

export const WORKSPACE_PRESETS: WorkspacePresetDef[] = [
  {
    id: 'cfo',
    label: 'مدیر مالی',
    desc: 'نمای خلاصه، نقدینگی در بالا، شفق آرام و جدول فشرده',
    icon: 'analytics',
    themeMode: 'dark',
    density: 'compact',
    execMode: true,
    navLayout: 'rail',
    layout: {
      navOrder: ['overview', 'reports', 'ledger', 'assets', 'invoices', 'parties', 'inventory'],
      mobileDockTabs: ['overview', 'reports', 'ledger', 'assets'],
      overviewCardOrder: ['liquidity', 'riskAlerts', 'kpis', 'calendar', 'ledgers', 'hubMap'],
      motionLevel: 'subtle',
      ambientAtmosphere: 'calm-aurora',
    },
  },
  {
    id: 'sales',
    label: 'فروشنده سریع',
    desc: 'فاکتورها اول، کاغذ گرم روشن و جدول راحت لمسی',
    icon: 'point_of_sale',
    themeMode: 'light',
    density: 'comfortable',
    execMode: false,
    navLayout: 'topbar',
    layout: {
      navOrder: ['invoices', 'parties', 'inventory', 'overview', 'assets', 'ledger', 'reports'],
      mobileDockTabs: ['invoices', 'parties', 'inventory', 'overview'],
      overviewCardOrder: ['kpis', 'calendar', 'riskAlerts', 'liquidity', 'ledgers', 'hubMap'],
      motionLevel: 'full',
      ambientAtmosphere: 'paper',
    },
  },
  {
    id: 'warehouse',
    label: 'انباردار',
    desc: 'انبار و هشدار کمبود اول، مه اقیانوسی و حرکت سبک',
    icon: 'inventory_2',
    themeMode: 'light',
    density: 'compact',
    execMode: false,
    navLayout: 'rail',
    layout: {
      navOrder: ['inventory', 'invoices', 'parties', 'overview', 'assets', 'ledger', 'reports'],
      mobileDockTabs: ['inventory', 'invoices', 'overview', 'parties'],
      overviewCardOrder: ['riskAlerts', 'kpis', 'ledgers', 'hubMap', 'liquidity', 'calendar'],
      motionLevel: 'subtle',
      ambientAtmosphere: 'ocean-mist',
    },
  },
  {
    id: 'balanced',
    label: 'متوازن پیش‌فرض',
    desc: 'چیدمان استاندارد و همه‌منظوره بیلیون حساب',
    icon: 'dashboard',
    themeMode: 'light',
    density: 'comfortable',
    execMode: false,
    navLayout: 'topbar',
    layout: {
      navOrder: ['overview', 'invoices', 'inventory', 'ledger', 'assets', 'parties', 'reports'],
      mobileDockTabs: ['overview', 'invoices', 'inventory', 'ledger'],
      overviewCardOrder: ['riskAlerts', 'kpis', 'ledgers', 'hubMap', 'liquidity', 'calendar'],
      motionLevel: 'full',
      ambientAtmosphere: 'default',
    },
  },
];

export function resolveAutoDayNightMode(date = new Date()): {
  themeMode: 'light' | 'dark';
  atmosphere: AmbientAtmosphere;
} {
  const hour = date.getHours();
  if (hour >= 6 && hour < 19) {
    return { themeMode: 'light', atmosphere: 'paper' };
  }
  return { themeMode: 'dark', atmosphere: 'calm-aurora' };
}

export const UI_LAYOUT_STORAGE_KEY = 'bh_ui_layout_prefs_v1';
export const UI_LAYOUT_CHANGED_EVENT = 'bh-ui-layout-changed';

export const DEFAULT_PRIMARY_NAV_ORDER: NavTab[] = [
  'overview',
  'invoices',
  'inventory',
  'ledger',
  'assets',
  'parties',
  'reports',
];

export const DEFAULT_MOBILE_DOCK_TABS: NavTab[] = [
  'overview',
  'invoices',
  'inventory',
  'ledger',
];

export const DEFAULT_OVERVIEW_CARD_ORDER: OverviewCardKey[] = [
  'riskAlerts',
  'kpis',
  'ledgers',
  'hubMap',
  'liquidity',
  'calendar',
];

export const OVERVIEW_CARD_META: Array<{
  key: OverviewCardKey;
  label: string;
  desc: string;
}> = [
  { key: 'riskAlerts', label: 'هشدارهای هوشمند ریسک', desc: 'چک‌های نزدیک سررسید، کمبود موجودی و مغایرت‌ها' },
  { key: 'kpis', label: 'شاخص‌های کلیدی و نقدینگی', desc: 'اسناد روزنامه، تطبیق بانکی و نمودارهای کوچک' },
  { key: 'ledgers', label: 'دفاتر کل و معین', desc: 'وضعیت سرفصل‌ها و دسترسی سریع به دفتر حساب' },
  { key: 'hubMap', label: 'نقشه عملیاتی انبارها', desc: 'نمایش تعاملی موجودی و نقاط کلیدی سیستم' },
  { key: 'liquidity', label: 'خلاصه مالی و ماتریس کدینگ', desc: 'تراز آزمایشی، نقدینگی ۷ روزه و سرفصل‌ها' },
  { key: 'calendar', label: 'تقویم جریان نقدی و چک‌ها', desc: 'نقشه حرارتی دریافت و پرداخت ماهانه' },
];

export const DEFAULT_UI_LAYOUT_PREFS: UiLayoutPreferences = {
  navOrder: [...DEFAULT_PRIMARY_NAV_ORDER],
  hiddenNavTabs: [],
  mobileDockTabs: [...DEFAULT_MOBILE_DOCK_TABS],
  overviewCardOrder: [...DEFAULT_OVERVIEW_CARD_ORDER],
  motionLevel: 'full',
  ambientAtmosphere: 'default',
  autoDayNight: false,
  showRatesTicker: false,
  ratesSourceUrl: '',
  headerHeightPx: 56,
  headerStyle: 'glass',
  headerRadiusPx: 0,
  headerTopGapPx: 0,
  headerBottomGapPx: 10,
  headerSideInsetPx: 0,
  showBrandSubtitle: true,
  brandIconName: '',
  brandShape: 'circle',
  navWidthPx: 248,
  navStyle: 'pills',
  navSize: 'md',
  navItemGapPx: 4,
  navTabIcons: {},
  dockWidthPct: 92,
  dockRadiusPx: 28,
  dockHeightPx: 54,
  dockBottomGapPx: 10,
  dockShowLabels: 'active',
  hoverCoachEnabled: true,
  cardRadiusPx: 20,
  cardDensity: 'normal',
  cardStyle: 'glass',
  sectionGapPx: 14,
  pagePaddingPx: 16,
  glassBlurPx: 4,
  glassOpacityPct: 18,
  backgroundTexture: 'clean',
  deviceOverrides: {},
};

export function clampUiNumber(value: unknown, min: number, max: number, fallback: number): number {
  const n = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.round(Math.min(max, Math.max(min, n)));
}

const VALID_HEADER_STYLES: ReadonlySet<HeaderStyle> = new Set(['glass', 'solid', 'floating', 'minimal']);
const VALID_BRAND_SHAPES: ReadonlySet<BrandShape> = new Set(['circle', 'rounded', 'square', 'pill']);
const VALID_NAV_STYLES: ReadonlySet<NavStyle> = new Set(['pills', 'underline', 'minimal', 'boxed']);
const VALID_NAV_SIZES: ReadonlySet<NavSize> = new Set(['sm', 'md', 'lg']);
const VALID_CARD_DENSITIES: ReadonlySet<CardDensity> = new Set(['compact', 'normal', 'spacious']);
const VALID_CARD_STYLES: ReadonlySet<CardStyle> = new Set(['glass', 'bordered', 'elevated', 'flat']);
const VALID_BG_TEXTURES: ReadonlySet<BackgroundTexture> = new Set(['clean', 'mesh', 'dots']);
const VALID_DOCK_LABELS: ReadonlySet<DockShowLabelsMode> = new Set(['active', 'always', 'icons']);
const VALID_BRAND_ICONS: ReadonlySet<string> = new Set(BRAND_ICON_OPTIONS.map((o) => o.id));
const VALID_TAB_ICONS: ReadonlySet<string> = new Set(
  [...NAV_TAB_ICON_CHOICES.map((o) => o.id), ...BRAND_ICON_OPTIONS.map((o) => o.id)].filter(Boolean)
);

const SCOPED_BOUNDS: Record<keyof DeviceScopedUiOverrides, [number, number]> = {
  headerHeightPx: [48, 84],
  headerRadiusPx: [0, 36],
  headerTopGapPx: [0, 28],
  headerBottomGapPx: [4, 36],
  headerSideInsetPx: [0, 32],
  dockWidthPct: [55, 100],
  dockHeightPx: [44, 78],
  dockRadiusPx: [10, 34],
  dockBottomGapPx: [4, 36],
  cardRadiusPx: [8, 32],
  sectionGapPx: [8, 28],
  pagePaddingPx: [8, 32],
  navItemGapPx: [2, 14],
};

function sanitizeSingleScopeOverrides(raw: unknown): DeviceScopedUiOverrides | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const out: DeviceScopedUiOverrides = {};
  let hasAny = false;
  for (const [k, bounds] of Object.entries(SCOPED_BOUNDS) as Array<
    [keyof DeviceScopedUiOverrides, [number, number]]
  >) {
    const val = (raw as Record<string, unknown>)[k];
    if (typeof val === 'number' && Number.isFinite(val)) {
      out[k] = clampUiNumber(val, bounds[0], bounds[1], bounds[0]);
      hasAny = true;
    }
  }
  return hasAny ? out : undefined;
}

function sanitizeDeviceOverrides(
  raw: unknown
): Partial<Record<DeviceTargetScope, DeviceScopedUiOverrides>> {
  if (!raw || typeof raw !== 'object') return {};
  const result: Partial<Record<DeviceTargetScope, DeviceScopedUiOverrides>> = {};
  for (const scope of ['mobile', 'tablet', 'desktop'] as const) {
    const cleaned = sanitizeSingleScopeOverrides((raw as Record<string, unknown>)[scope]);
    if (cleaned) result[scope] = cleaned;
  }
  return result;
}

function sanitizeNavTabIcons(raw: unknown): Partial<Record<NavTab, string>> {
  if (!raw || typeof raw !== 'object') return {};
  const result: Partial<Record<NavTab, string>> = {};
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (typeof v === 'string' && VALID_TAB_ICONS.has(v)) {
      result[k as NavTab] = v;
    }
  }
  return result;
}

function isValidOverviewCardKey(k: unknown): k is OverviewCardKey {
  return (
    k === 'riskAlerts' ||
    k === 'kpis' ||
    k === 'ledgers' ||
    k === 'hubMap' ||
    k === 'liquidity' ||
    k === 'calendar'
  );
}

export function loadUiLayoutPrefs(): UiLayoutPreferences {
  try {
    const raw = localStorage.getItem(UI_LAYOUT_STORAGE_KEY);
    if (!raw) {
      return {
        ...DEFAULT_UI_LAYOUT_PREFS,
        navOrder: [...DEFAULT_PRIMARY_NAV_ORDER],
        hiddenNavTabs: [],
        mobileDockTabs: [...DEFAULT_MOBILE_DOCK_TABS],
        overviewCardOrder: [...DEFAULT_OVERVIEW_CARD_ORDER],
        navTabIcons: {},
      };
    }
    const parsed = JSON.parse(raw) as Partial<UiLayoutPreferences>;
    const navOrder = Array.isArray(parsed.navOrder)
      ? Array.from(new Set(parsed.navOrder.filter((x): x is NavTab => typeof x === 'string')))
      : [...DEFAULT_PRIMARY_NAV_ORDER];
    for (const defTab of DEFAULT_PRIMARY_NAV_ORDER) {
      if (!navOrder.includes(defTab)) navOrder.push(defTab);
    }

    const hiddenNavTabs = Array.isArray(parsed.hiddenNavTabs)
      ? parsed.hiddenNavTabs.filter((x): x is NavTab => typeof x === 'string' && x !== 'overview')
      : [];

    const mobileDockTabs = Array.isArray(parsed.mobileDockTabs)
      ? Array.from(new Set(parsed.mobileDockTabs.filter((x): x is NavTab => typeof x === 'string'))).slice(
          0,
          MAX_MOBILE_DOCK_TABS
        )
      : [...DEFAULT_MOBILE_DOCK_TABS];
    if (mobileDockTabs.length === 0) {
      mobileDockTabs.push('overview');
    }

    const overviewCardOrder = Array.isArray(parsed.overviewCardOrder)
      ? Array.from(new Set(parsed.overviewCardOrder.filter(isValidOverviewCardKey)))
      : [...DEFAULT_OVERVIEW_CARD_ORDER];
    for (const defCard of DEFAULT_OVERVIEW_CARD_ORDER) {
      if (!overviewCardOrder.includes(defCard)) overviewCardOrder.push(defCard);
    }

    const motionLevel: MotionLevel =
      parsed.motionLevel === 'subtle' || parsed.motionLevel === 'off' ? parsed.motionLevel : 'full';

    const ambientAtmosphere: AmbientAtmosphere =
      parsed.ambientAtmosphere === 'paper' ||
      parsed.ambientAtmosphere === 'oled' ||
      parsed.ambientAtmosphere === 'calm-aurora' ||
      parsed.ambientAtmosphere === 'ocean-mist'
        ? parsed.ambientAtmosphere
        : 'default';

    const headerStyle: HeaderStyle =
      parsed.headerStyle && VALID_HEADER_STYLES.has(parsed.headerStyle) ? parsed.headerStyle : 'glass';
    const brandShape: BrandShape =
      parsed.brandShape && VALID_BRAND_SHAPES.has(parsed.brandShape) ? parsed.brandShape : 'circle';
    const brandIconName =
      typeof parsed.brandIconName === 'string' && VALID_BRAND_ICONS.has(parsed.brandIconName)
        ? parsed.brandIconName
        : '';
    const navStyle: NavStyle =
      parsed.navStyle && VALID_NAV_STYLES.has(parsed.navStyle) ? parsed.navStyle : 'pills';
    const navSize: NavSize =
      parsed.navSize && VALID_NAV_SIZES.has(parsed.navSize) ? parsed.navSize : 'md';
    const cardDensity: CardDensity =
      parsed.cardDensity && VALID_CARD_DENSITIES.has(parsed.cardDensity) ? parsed.cardDensity : 'normal';
    const cardStyle: CardStyle =
      parsed.cardStyle && VALID_CARD_STYLES.has(parsed.cardStyle) ? parsed.cardStyle : 'glass';
    const backgroundTexture: BackgroundTexture =
      parsed.backgroundTexture && VALID_BG_TEXTURES.has(parsed.backgroundTexture)
        ? parsed.backgroundTexture
        : 'clean';
    const dockShowLabels: DockShowLabelsMode =
      parsed.dockShowLabels && VALID_DOCK_LABELS.has(parsed.dockShowLabels)
        ? parsed.dockShowLabels
        : 'active';

    return {
      navOrder,
      hiddenNavTabs,
      mobileDockTabs,
      overviewCardOrder,
      motionLevel,
      ambientAtmosphere,
      autoDayNight: Boolean(parsed.autoDayNight),
      showRatesTicker: Boolean(parsed.showRatesTicker),
      ratesSourceUrl: typeof parsed.ratesSourceUrl === 'string' ? parsed.ratesSourceUrl.trim().slice(0, 500) : '',
      headerHeightPx: clampUiNumber(parsed.headerHeightPx, 48, 84, 56),
      headerStyle,
      headerRadiusPx: clampUiNumber(parsed.headerRadiusPx, 0, 36, 0),
      headerTopGapPx: clampUiNumber(parsed.headerTopGapPx, 0, 28, 0),
      headerBottomGapPx: clampUiNumber(parsed.headerBottomGapPx, 4, 36, 10),
      headerSideInsetPx: clampUiNumber(parsed.headerSideInsetPx, 0, 32, 0),
      showBrandSubtitle: parsed.showBrandSubtitle !== false,
      brandIconName,
      brandShape,
      navWidthPx: clampUiNumber(parsed.navWidthPx, 216, 340, 248),
      navStyle,
      navSize,
      navItemGapPx: clampUiNumber(parsed.navItemGapPx, 2, 14, 4),
      navTabIcons: sanitizeNavTabIcons(parsed.navTabIcons),
      dockWidthPct: clampUiNumber(parsed.dockWidthPct, 55, 100, 92),
      dockRadiusPx: clampUiNumber(parsed.dockRadiusPx, 10, 34, 28),
      dockHeightPx: clampUiNumber(parsed.dockHeightPx, 44, 78, 54),
      dockBottomGapPx: clampUiNumber(parsed.dockBottomGapPx, 4, 36, 10),
      dockShowLabels,
      hoverCoachEnabled: parsed.hoverCoachEnabled !== false,
      cardRadiusPx: clampUiNumber(parsed.cardRadiusPx, 8, 32, 20),
      cardDensity,
      cardStyle,
      sectionGapPx: clampUiNumber(parsed.sectionGapPx, 8, 28, 14),
      pagePaddingPx: clampUiNumber(parsed.pagePaddingPx, 8, 32, 16),
      glassBlurPx: clampUiNumber(parsed.glassBlurPx, 0, 24, 4),
      glassOpacityPct: clampUiNumber(parsed.glassOpacityPct, 8, 95, 18),
      backgroundTexture,
      deviceOverrides: sanitizeDeviceOverrides(parsed.deviceOverrides),
    };
  } catch {
    return {
      ...DEFAULT_UI_LAYOUT_PREFS,
      navOrder: [...DEFAULT_PRIMARY_NAV_ORDER],
      hiddenNavTabs: [],
      mobileDockTabs: [...DEFAULT_MOBILE_DOCK_TABS],
      overviewCardOrder: [...DEFAULT_OVERVIEW_CARD_ORDER],
      navTabIcons: {},
      deviceOverrides: {},
    };
  }
}

export function applyMotionLevelAttribute(level: MotionLevel): void {
  if (typeof document === 'undefined') return;
  document.documentElement.setAttribute('data-motion', level);
}

export function applyAtmosphereAttribute(atmosphere: AmbientAtmosphere): void {
  if (typeof document === 'undefined') return;
  document.documentElement.setAttribute('data-atmosphere', atmosphere);
}

function buildDeviceMediaCssBlock(
  scope: DeviceTargetScope,
  overrides: DeviceScopedUiOverrides
): string {
  const vars: string[] = [];
  if (typeof overrides.headerHeightPx === 'number') vars.push(`--bh-header-height: ${overrides.headerHeightPx}px;`);
  if (typeof overrides.headerRadiusPx === 'number') vars.push(`--bh-header-radius: ${overrides.headerRadiusPx}px;`);
  if (typeof overrides.headerTopGapPx === 'number') vars.push(`--bh-header-top-gap: ${overrides.headerTopGapPx}px;`);
  if (typeof overrides.headerBottomGapPx === 'number') vars.push(`--bh-header-bottom-gap: ${overrides.headerBottomGapPx}px;`);
  if (typeof overrides.headerSideInsetPx === 'number') vars.push(`--bh-header-inset: ${overrides.headerSideInsetPx}px;`);
  if (typeof overrides.dockWidthPct === 'number') vars.push(`--bh-dock-width: ${overrides.dockWidthPct};`);
  if (typeof overrides.dockRadiusPx === 'number') vars.push(`--bh-dock-radius: ${overrides.dockRadiusPx}px;`);
  if (typeof overrides.dockHeightPx === 'number') vars.push(`--bh-dock-height: ${overrides.dockHeightPx}px;`);
  if (typeof overrides.dockBottomGapPx === 'number') vars.push(`--bh-dock-bottom-gap: ${overrides.dockBottomGapPx}px;`);
  if (typeof overrides.cardRadiusPx === 'number') {
    vars.push(`--bh-card-radius: ${overrides.cardRadiusPx}px;`);
    vars.push(`--radius-card: ${overrides.cardRadiusPx}px;`);
  }
  if (typeof overrides.sectionGapPx === 'number') vars.push(`--bh-section-gap: ${overrides.sectionGapPx}px;`);
  if (typeof overrides.pagePaddingPx === 'number') vars.push(`--bh-page-px: ${overrides.pagePaddingPx}px;`);
  if (typeof overrides.navItemGapPx === 'number') vars.push(`--bh-nav-gap: ${overrides.navItemGapPx}px;`);
  if (vars.length === 0) return '';
  const query =
    scope === 'mobile'
      ? '@media (max-width: 767px)'
      : scope === 'tablet'
      ? '@media (min-width: 768px) and (max-width: 1023px)'
      : '@media (min-width: 1024px)';
  return `${query} { :root { ${vars.join(' ')} } }`;
}

export function applyCustomUiTokens(prefs: UiLayoutPreferences): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  const headerH = clampUiNumber(prefs.headerHeightPx, 48, 84, 56);
  const headerR = clampUiNumber(prefs.headerRadiusPx, 0, 36, 0);
  const headerTop = clampUiNumber(prefs.headerTopGapPx, 0, 28, 0);
  const headerBottom = clampUiNumber(prefs.headerBottomGapPx, 4, 36, 10);
  const headerInset = clampUiNumber(prefs.headerSideInsetPx, 0, 32, 0);
  const navW = clampUiNumber(prefs.navWidthPx, 216, 340, 248);
  const navGap = clampUiNumber(prefs.navItemGapPx, 2, 14, 4);
  const cardR = clampUiNumber(prefs.cardRadiusPx, 8, 32, 20);
  const dockW = clampUiNumber(prefs.dockWidthPct, 55, 100, 92);
  const dockR = clampUiNumber(prefs.dockRadiusPx, 10, 34, 28);
  const dockH = clampUiNumber(prefs.dockHeightPx, 44, 78, 54);
  const dockBottom = clampUiNumber(prefs.dockBottomGapPx, 4, 36, 10);
  const sectionGap = clampUiNumber(prefs.sectionGapPx, 8, 28, 14);
  const pagePad = clampUiNumber(prefs.pagePaddingPx, 8, 32, 16);
  const glassBlur = clampUiNumber(prefs.glassBlurPx, 0, 24, 4);
  const glassOpacity = clampUiNumber(prefs.glassOpacityPct, 8, 95, 18);

  const isFloating = prefs.headerStyle === 'floating';
  const effectiveHeaderR = isFloating ? Math.max(headerR, 26) : headerR;
  const effectiveHeaderTop = isFloating ? Math.max(headerTop, 8) : headerTop;
  const effectiveHeaderInset =
    isFloating || effectiveHeaderR > 0 ? Math.max(headerInset, isFloating ? 16 : 12) : headerInset;
  const effectiveHeaderBottom = isFloating ? Math.max(headerBottom, 14) : headerBottom;

  root.style.setProperty('--bh-header-height', `${headerH}px`);
  root.style.setProperty('--bh-header-radius', `${effectiveHeaderR}px`);
  root.style.setProperty('--bh-header-top-gap', `${effectiveHeaderTop}px`);
  root.style.setProperty('--bh-header-bottom-gap', `${effectiveHeaderBottom}px`);
  root.style.setProperty('--bh-header-inset', `${effectiveHeaderInset}px`);
  root.style.setProperty('--bh-sidebar-width', `${navW}px`);
  root.style.setProperty('--bh-nav-gap', `${navGap}px`);
  root.style.setProperty('--bh-card-radius', `${cardR}px`);
  root.style.setProperty('--radius-card', `${cardR}px`);
  root.style.setProperty('--bh-dock-width', `${dockW}`);
  root.style.setProperty('--bh-dock-radius', `${dockR}px`);
  root.style.setProperty('--bh-dock-height', `${dockH}px`);
  root.style.setProperty('--bh-dock-bottom-gap', `${dockBottom}px`);
  root.style.setProperty('--bh-section-gap', `${sectionGap}px`);
  root.style.setProperty('--bh-page-px', `${pagePad}px`);
  root.style.setProperty('--bh-glass-blur', `${glassBlur}px`);
  root.style.setProperty('--bh-glass-opacity', `${glassOpacity}%`);

  root.setAttribute('data-header-style', prefs.headerStyle);
  root.setAttribute('data-header-rounded', effectiveHeaderR > 0 ? 'true' : 'false');
  root.setAttribute('data-nav-style', prefs.navStyle);
  root.setAttribute('data-nav-size', prefs.navSize);
  root.setAttribute('data-dock-labels', prefs.dockShowLabels ?? 'active');
  root.setAttribute('data-card-style', prefs.cardStyle);
  root.setAttribute('data-card-density', prefs.cardDensity);
  root.setAttribute('data-bg-texture', prefs.backgroundTexture);

  // Inject media-query scoped device overrides (mobile / tablet / desktop)
  let styleEl = document.getElementById('bh-device-scoped-vars') as HTMLStyleElement | null;
  const blocks: string[] = [];
  if (prefs.deviceOverrides) {
    for (const scope of ['mobile', 'tablet', 'desktop'] as const) {
      const ov = prefs.deviceOverrides[scope];
      if (ov) {
        const block = buildDeviceMediaCssBlock(scope, ov);
        if (block) blocks.push(block);
      }
    }
  }
  if (blocks.length > 0) {
    if (!styleEl) {
      styleEl = document.createElement('style');
      styleEl.id = 'bh-device-scoped-vars';
      document.head.appendChild(styleEl);
    }
    styleEl.textContent = blocks.join('\n');
  } else if (styleEl) {
    styleEl.textContent = '';
  }
}

export function resolveScopedUiValue<K extends keyof DeviceScopedUiOverrides>(
  prefs: UiLayoutPreferences,
  scope: AllTargetScope,
  key: K
): number {
  if (scope !== 'all') {
    const ov = prefs.deviceOverrides?.[scope]?.[key];
    if (typeof ov === 'number' && Number.isFinite(ov)) return ov;
  }
  return prefs[key];
}

export function updateScopedUiPrefs(
  prefs: UiLayoutPreferences,
  scope: AllTargetScope,
  patch: Partial<DeviceScopedUiOverrides>
): UiLayoutPreferences {
  if (scope === 'all') {
    return { ...prefs, ...patch };
  }
  const prevScoped = prefs.deviceOverrides ?? {};
  return {
    ...prefs,
    deviceOverrides: {
      ...prevScoped,
      [scope]: {
        ...(prevScoped[scope] ?? {}),
        ...patch,
      },
    },
  };
}

export function clearDeviceScopedOverrides(
  prefs: UiLayoutPreferences,
  scope: DeviceTargetScope
): UiLayoutPreferences {
  if (!prefs.deviceOverrides?.[scope]) return prefs;
  const next = { ...prefs.deviceOverrides };
  delete next[scope];
  return { ...prefs, deviceOverrides: next };
}

export function saveUiLayoutPrefs(next: UiLayoutPreferences): UiLayoutPreferences {
  const safe: UiLayoutPreferences = {
    navOrder: Array.from(new Set(next.navOrder)),
    hiddenNavTabs: Array.from(new Set(next.hiddenNavTabs.filter((t) => t !== 'overview'))),
    mobileDockTabs:
      next.mobileDockTabs.length > 0
        ? Array.from(new Set(next.mobileDockTabs)).slice(0, MAX_MOBILE_DOCK_TABS)
        : [...DEFAULT_MOBILE_DOCK_TABS],
    overviewCardOrder: Array.from(new Set(next.overviewCardOrder)),
    motionLevel: next.motionLevel,
    ambientAtmosphere: next.ambientAtmosphere ?? 'default',
    autoDayNight: Boolean(next.autoDayNight),
    showRatesTicker: Boolean(next.showRatesTicker),
    ratesSourceUrl: typeof next.ratesSourceUrl === 'string' ? next.ratesSourceUrl.trim().slice(0, 500) : '',
    headerHeightPx: clampUiNumber(next.headerHeightPx, 48, 84, 56),
    headerStyle: VALID_HEADER_STYLES.has(next.headerStyle) ? next.headerStyle : 'glass',
    headerRadiusPx: clampUiNumber(next.headerRadiusPx, 0, 36, 0),
    headerTopGapPx: clampUiNumber(next.headerTopGapPx, 0, 28, 0),
    headerBottomGapPx: clampUiNumber(next.headerBottomGapPx, 4, 36, 10),
    headerSideInsetPx: clampUiNumber(next.headerSideInsetPx, 0, 32, 0),
    showBrandSubtitle: next.showBrandSubtitle !== false,
    brandIconName: VALID_BRAND_ICONS.has(next.brandIconName) ? next.brandIconName : '',
    brandShape: VALID_BRAND_SHAPES.has(next.brandShape) ? next.brandShape : 'circle',
    navWidthPx: clampUiNumber(next.navWidthPx, 216, 340, 248),
    navStyle: VALID_NAV_STYLES.has(next.navStyle) ? next.navStyle : 'pills',
    navSize: VALID_NAV_SIZES.has(next.navSize) ? next.navSize : 'md',
    navItemGapPx: clampUiNumber(next.navItemGapPx, 2, 14, 4),
    navTabIcons: sanitizeNavTabIcons(next.navTabIcons),
    dockWidthPct: clampUiNumber(next.dockWidthPct, 55, 100, 92),
    dockRadiusPx: clampUiNumber(next.dockRadiusPx, 10, 34, 28),
    dockHeightPx: clampUiNumber(next.dockHeightPx, 44, 78, 54),
    dockBottomGapPx: clampUiNumber(next.dockBottomGapPx, 4, 36, 10),
    dockShowLabels:
      next.dockShowLabels && VALID_DOCK_LABELS.has(next.dockShowLabels)
        ? next.dockShowLabels
        : 'active',
    hoverCoachEnabled: next.hoverCoachEnabled !== false,
    cardRadiusPx: clampUiNumber(next.cardRadiusPx, 8, 32, 20),
    cardDensity: VALID_CARD_DENSITIES.has(next.cardDensity) ? next.cardDensity : 'normal',
    cardStyle: VALID_CARD_STYLES.has(next.cardStyle) ? next.cardStyle : 'glass',
    sectionGapPx: clampUiNumber(next.sectionGapPx, 8, 28, 14),
    pagePaddingPx: clampUiNumber(next.pagePaddingPx, 8, 32, 16),
    glassBlurPx: clampUiNumber(next.glassBlurPx, 0, 24, 4),
    glassOpacityPct: clampUiNumber(next.glassOpacityPct, 8, 95, 18),
    backgroundTexture: VALID_BG_TEXTURES.has(next.backgroundTexture) ? next.backgroundTexture : 'clean',
    deviceOverrides: sanitizeDeviceOverrides(next.deviceOverrides),
  };
  try {
    localStorage.setItem(UI_LAYOUT_STORAGE_KEY, JSON.stringify(safe));
  } catch {
    // ignore storage quota errors
  }
  applyMotionLevelAttribute(safe.motionLevel);
  applyAtmosphereAttribute(safe.ambientAtmosphere);
  applyCustomUiTokens(safe);
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(UI_LAYOUT_CHANGED_EVENT));
    window.dispatchEvent(new CustomEvent('bh-overview-prefs-changed'));
  }
  return safe;
}

export function resetUiLayoutPrefs(): UiLayoutPreferences {
  try {
    localStorage.removeItem('bh_overview_cards');
    localStorage.removeItem('bh_overview_exec_mode');
  } catch {
    // ignore
  }
  return saveUiLayoutPrefs({
    ...DEFAULT_UI_LAYOUT_PREFS,
    navOrder: [...DEFAULT_PRIMARY_NAV_ORDER],
    hiddenNavTabs: [],
    mobileDockTabs: [...DEFAULT_MOBILE_DOCK_TABS],
    overviewCardOrder: [...DEFAULT_OVERVIEW_CARD_ORDER],
    navTabIcons: {},
    deviceOverrides: {},
  });
}

export function moveItemInList<T>(
  list: T[],
  item: T,
  direction: 'up' | 'down' | 'first' | 'last'
): T[] {
  const idx = list.indexOf(item);
  if (idx === -1) return list;
  const copy = [...list];
  if (direction === 'first') {
    copy.splice(idx, 1);
    copy.unshift(item);
    return copy;
  }
  if (direction === 'last') {
    copy.splice(idx, 1);
    copy.push(item);
    return copy;
  }
  const targetIdx = direction === 'up' ? idx - 1 : idx + 1;
  if (targetIdx < 0 || targetIdx >= copy.length) return list;
  [copy[idx], copy[targetIdx]] = [copy[targetIdx], copy[idx]];
  return copy;
}
