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

export type BackgroundTexture = 'clean' | 'mesh' | 'dots' | 'diagonal';
export type CardDepthMode = 'flat' | 'soft' | 'deep';
export type HeaderShadowMode = 'none' | 'soft' | 'strong';
export type TickerSpeedMode = 'slow' | 'normal' | 'fast';
export type NavIconSizeMode = 'sm' | 'md' | 'lg';
export type DockAlignMode = 'center' | 'spread';
export type OverviewGridColsMode = 'auto' | '2col' | '3col';

export const BACKGROUND_TEXTURE_OPTIONS: Array<{ id: BackgroundTexture; label: string }> = [
  { id: 'clean', label: 'صاف' },
  { id: 'mesh', label: 'شبکه ظریف' },
  { id: 'dots', label: 'نقطه‌ای' },
  { id: 'diagonal', label: 'هاشور مورب' },
];

export const CARD_DEPTH_OPTIONS: Array<{ id: CardDepthMode; label: string }> = [
  { id: 'flat', label: 'بدون سایه' },
  { id: 'soft', label: 'ملایم' },
  { id: 'deep', label: 'عمیق' },
];

export const HEADER_SHADOW_OPTIONS: Array<{ id: HeaderShadowMode; label: string }> = [
  { id: 'none', label: 'بدون سایه' },
  { id: 'soft', label: 'ملایم' },
  { id: 'strong', label: 'برجسته' },
];

export const TICKER_SPEED_OPTIONS: Array<{ id: TickerSpeedMode; label: string }> = [
  { id: 'slow', label: 'آرام' },
  { id: 'normal', label: 'معمولی' },
  { id: 'fast', label: 'سریع' },
];

export const NAV_ICON_SIZE_OPTIONS: Array<{ id: NavIconSizeMode; label: string }> = [
  { id: 'sm', label: 'ظریف' },
  { id: 'md', label: 'متعادل' },
  { id: 'lg', label: 'درشت' },
];

export const DOCK_ALIGN_OPTIONS: Array<{ id: DockAlignMode; label: string }> = [
  { id: 'center', label: 'متمرکز' },
  { id: 'spread', label: 'پخش یکنواخت' },
];

export const OVERVIEW_GRID_COLS_OPTIONS: Array<{ id: OverviewGridColsMode; label: string }> = [
  { id: 'auto', label: 'هوشمند' },
  { id: '2col', label: '۲ ستون' },
  { id: '3col', label: '۳ ستون' },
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
  { id: 'default', label: 'استاندارد اورا', desc: 'نورپردازی متعادل مطابق تم روز، شب و میدنایت', swatch: 'from-slate-200 to-slate-400' },
  { id: 'paper', label: 'کاغذ گرم', desc: 'کرم گرم در روز و قهوه‌ای ملایم در شب', swatch: 'from-amber-100 via-orange-100 to-amber-200' },
  { id: 'oled', label: 'کنتراست OLED', desc: 'مشکی مطلق در شب و فریم شفاف در روز', swatch: 'from-zinc-950 to-slate-800' },
  { id: 'calm-aurora', label: 'شفق آرام', desc: 'هاله نورانی نیلی و زمردی در پس‌زمینه', swatch: 'from-indigo-500/75 via-sky-400/65 to-emerald-400/75' },
  { id: 'ocean-mist', label: 'مه اقیانوسی', desc: 'طراوت فیروزه‌ای و آبی شفاف در کل بوم', swatch: 'from-cyan-500/75 to-teal-500/75' },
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

export type HeaderActionId =
  | 'quick_search'
  | 'currency_toggle'
  | 'privacy_blur'
  | 'theme_cycle'
  | 'tools_menu'
  | 'customize_studio'
  | 'notifications'
  | 'cloud_sync'
  | 'settings'
  | 'calculator'
  | 'ai_assistant'
  | 'quick_entry'
  | 'action_palette'
  | 'audio_toggle'
  | 'rates_ticker_toggle';

export const HEADER_ACTION_META: Array<{
  id: HeaderActionId;
  label: string;
  icon: string;
  desc: string;
}> = [
  { id: 'quick_search', label: 'جستجوی سریع', icon: 'search', desc: 'جستجو و پرش فوری بین کل اسناد (Ctrl+K)' },
  { id: 'currency_toggle', label: 'ریال / تومان', icon: 'payments', desc: 'تغییر سریع واحد نمایش مبالغ در سامانه' },
  { id: 'privacy_blur', label: 'حریم مبالغ', icon: 'visibility', desc: 'مخفی‌سازی یا نمایش فوری مبالغ حساس' },
  { id: 'theme_cycle', label: 'تغییر پوسته', icon: 'light_mode', desc: 'جابه‌جایی بین روز روشن، شب و میدنایت' },
  { id: 'tools_menu', label: 'جعبه ابزار', icon: 'tune', desc: 'دسترسی یکجا به ماشین‌حساب، ممیزی و تنظیمات' },
  { id: 'customize_studio', label: 'استودیوی ظاهر', icon: 'dashboard_customize', desc: 'باز کردن استودیوی شخصی‌سازی زنده' },
  { id: 'notifications', label: 'مرکز اعلان‌ها', icon: 'notifications', desc: 'نمایش پیام‌ها و هشدارهای سررسید' },
  { id: 'cloud_sync', label: 'همگام‌سازی زنده', icon: 'cloud_sync', desc: 'وضعیت پایگاه محلی، ابری و انتخاب دستگاه' },
  { id: 'settings', label: 'تنظیمات سیستم', icon: 'settings', desc: 'تنظیمات شرکت، قالب فاکتور، نقش‌ها و پشتیبان' },
  { id: 'calculator', label: 'ماشین‌حساب', icon: 'calculate', desc: 'دکمه مستقیم باز کردن ماشین‌حساب مالی' },
  { id: 'ai_assistant', label: 'دستیار هوشمند', icon: 'auto_awesome', desc: 'دسترسی مستقیم به چت و فرمان صوتی هوش مصنوعی' },
  { id: 'quick_entry', label: 'ثبت سریع', icon: 'bolt', desc: 'پنجره ثبت فوری فاکتور یا سند در ۱ کلیک' },
  { id: 'action_palette', label: 'پالت دستورات', icon: 'terminal', desc: 'باز کردن فهرست سریع میانبرها و دستورات' },
  { id: 'audio_toggle', label: 'افکت صدا', icon: 'volume_up', desc: 'قطع و وصل سریع بازخورد صوتی عملیات' },
  { id: 'rates_ticker_toggle', label: 'نوار نرخ ارز', icon: 'currency_exchange', desc: 'نمایش یا مخفی‌سازی نوار متحرک نرخ ارز و طلا' },
];

export const DEFAULT_HEADER_ACTIONS: HeaderActionId[] = [
  'quick_search',
  'currency_toggle',
  'privacy_blur',
  'theme_cycle',
  'tools_menu',
  'customize_studio',
  'notifications',
  'cloud_sync',
  'settings',
];

export type DeviceScopedNumericKey =
  | 'headerHeightPx'
  | 'headerRadiusPx'
  | 'headerTopGapPx'
  | 'headerBottomGapPx'
  | 'headerSideInsetPx'
  | 'headerMaxWidthPx'
  | 'navWidthPx'
  | 'navTabHeightPx'
  | 'navTabPaddingPx'
  | 'dockWidthPct'
  | 'dockHeightPx'
  | 'dockRadiusPx'
  | 'dockBottomGapPx'
  | 'cardRadiusPx'
  | 'sectionGapPx'
  | 'pagePaddingPx'
  | 'contentMaxWidthPx'
  | 'navItemGapPx'
  | 'glassBlurPx'
  | 'glassOpacityPct';

export interface DeviceScopedUiOverrides {
  headerHeightPx?: number;
  headerRadiusPx?: number;
  headerTopGapPx?: number;
  headerBottomGapPx?: number;
  headerSideInsetPx?: number;
  headerMaxWidthPx?: number;
  headerStyle?: HeaderStyle;
  headerShadow?: HeaderShadowMode;
  stickyHeader?: boolean;
  showHeaderBrandTitle?: boolean;
  showBrandSubtitle?: boolean;
  showCompanyBadge?: boolean;
  showHeaderNav?: boolean;
  compactHeaderTabs?: boolean;
  navWidthPx?: number;
  navStyle?: NavStyle;
  navSize?: NavSize;
  navIconSize?: NavIconSizeMode;
  navTabHeightPx?: number;
  navTabPaddingPx?: number;
  dockWidthPct?: number;
  dockHeightPx?: number;
  dockRadiusPx?: number;
  dockBottomGapPx?: number;
  dockShowLabels?: DockShowLabelsMode;
  dockAlign?: DockAlignMode;
  showFloatingActionDock?: boolean;
  cardRadiusPx?: number;
  cardDensity?: CardDensity;
  cardStyle?: CardStyle;
  cardDepthMode?: CardDepthMode;
  sectionGapPx?: number;
  pagePaddingPx?: number;
  contentMaxWidthPx?: number;
  navItemGapPx?: number;
  glassBlurPx?: number;
  glassOpacityPct?: number;
  ambientAtmosphere?: AmbientAtmosphere;
  backgroundTexture?: BackgroundTexture;
  ambientOrbsEnabled?: boolean;
  interactiveTiltEnabled?: boolean;
  overviewGridCols?: OverviewGridColsMode;
  tableGridLines?: boolean;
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
  headerMaxWidthPx: number;
  showBrandSubtitle: boolean;
  showHeaderBrandTitle: boolean;
  showHeaderNav: boolean;
  compactHeaderTabs: boolean;
  headerActions: HeaderActionId[];
  brandIconName: string;
  brandShape: BrandShape;
  navWidthPx: number;
  navStyle: NavStyle;
  navSize: NavSize;
  navItemGapPx: number;
  navTabHeightPx: number;
  navTabPaddingPx: number;
  navTabIcons: Partial<Record<NavTab, string>>;
  dockWidthPct: number;
  dockRadiusPx: number;
  dockHeightPx: number;
  dockBottomGapPx: number;
  dockShowLabels: DockShowLabelsMode;
  hoverCoachEnabled: boolean;
  showFloatingActionDock: boolean;
  cardRadiusPx: number;
  cardDensity: CardDensity;
  cardStyle: CardStyle;
  sectionGapPx: number;
  pagePaddingPx: number;
  contentMaxWidthPx: number;
  glassBlurPx: number;
  glassOpacityPct: number;
  backgroundTexture: BackgroundTexture;
  ambientOrbsEnabled: boolean;
  cardDepthMode: CardDepthMode;
  interactiveTiltEnabled: boolean;
  headerShadow: HeaderShadowMode;
  stickyHeader: boolean;
  showCompanyBadge: boolean;
  tickerSpeed: TickerSpeedMode;
  navIconSize: NavIconSizeMode;
  dockAlign: DockAlignMode;
  overviewGridCols: OverviewGridColsMode;
  tableGridLines: boolean;
  deviceOverrides?: Partial<Record<DeviceTargetScope, DeviceScopedUiOverrides>>;
}

export interface WorkspacePresetDef {
  id: 'balanced' | 'cfo' | 'sales' | 'warehouse';
  label: string;
  desc: string;
  icon: string;
  themeMode: 'light' | 'dark' | 'aura';
  density: 'comfortable' | 'compact';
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
    desc: 'نقدینگی در بالا، شفق آرام و جدول فشرده',
    icon: 'analytics',
    themeMode: 'dark',
    density: 'compact',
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
  { key: 'riskAlerts', label: 'پایش هوشمند اورا', desc: 'هشدارهای ریسک، چک‌های نزدیک سررسید و کمبود موجودی' },
  { key: 'kpis', label: 'شاخص‌های کلیدی (۴ کارت)', desc: 'تراز گردش، جریان نقدی، ارزش انبار و صف تایید' },
  { key: 'ledgers', label: 'گزارش دفاتر کل و معین', desc: 'وضعیت سرفصل‌ها و دسترسی سریع به دفتر حساب' },
  { key: 'hubMap', label: 'کارت‌های انبار مرکزی', desc: 'نمایش ۳ کارت متالیک موجودی کالا و آستانه سفارش FIFO' },
  { key: 'liquidity', label: 'خلاصه مالی و ماتریس کدینگ', desc: 'تراز آزمایشی، نقدینگی ۷ روزه و سرفصل‌ها' },
  { key: 'calendar', label: 'تقویم گرمایی سررسیدها', desc: 'نقشه حرارتی دریافت و پرداخت جلالی' },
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
  headerMaxWidthPx: 1600,
  showBrandSubtitle: true,
  showHeaderBrandTitle: true,
  showHeaderNav: true,
  compactHeaderTabs: false,
  headerActions: [...DEFAULT_HEADER_ACTIONS],
  brandIconName: '',
  brandShape: 'circle',
  navWidthPx: 248,
  navStyle: 'pills',
  navSize: 'md',
  navItemGapPx: 4,
  navTabHeightPx: 32,
  navTabPaddingPx: 10,
  navTabIcons: {},
  dockWidthPct: 92,
  dockRadiusPx: 28,
  dockHeightPx: 54,
  dockBottomGapPx: 10,
  dockShowLabels: 'active',
  hoverCoachEnabled: true,
  showFloatingActionDock: true,
  cardRadiusPx: 20,
  cardDensity: 'normal',
  cardStyle: 'glass',
  sectionGapPx: 12,
  pagePaddingPx: 16,
  contentMaxWidthPx: 1600,
  glassBlurPx: 2,
  glassOpacityPct: 18,
  backgroundTexture: 'clean',
  ambientOrbsEnabled: true,
  cardDepthMode: 'soft',
  interactiveTiltEnabled: true,
  headerShadow: 'soft',
  stickyHeader: true,
  showCompanyBadge: false,
  tickerSpeed: 'normal',
  navIconSize: 'md',
  dockAlign: 'center',
  overviewGridCols: 'auto',
  tableGridLines: false,
  deviceOverrides: {},
};

export function clampUiNumber(value: unknown, min: number, max: number, fallback: number): number {
  const n = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.round(Math.min(max, Math.max(min, n)));
}

export function getViewportDeviceScope(): DeviceTargetScope {
  if (typeof window === 'undefined') return 'desktop';
  if (window.innerWidth < 768) return 'mobile';
  if (window.innerWidth < 1024) return 'tablet';
  return 'desktop';
}

const VALID_HEADER_STYLES: ReadonlySet<HeaderStyle> = new Set(['glass', 'solid', 'floating', 'minimal']);
const VALID_BRAND_SHAPES: ReadonlySet<BrandShape> = new Set(['circle', 'rounded', 'square', 'pill']);
const VALID_NAV_STYLES: ReadonlySet<NavStyle> = new Set(['pills', 'underline', 'minimal', 'boxed']);
const VALID_NAV_SIZES: ReadonlySet<NavSize> = new Set(['sm', 'md', 'lg']);
const VALID_CARD_DENSITIES: ReadonlySet<CardDensity> = new Set(['compact', 'normal', 'spacious']);
const VALID_CARD_STYLES: ReadonlySet<CardStyle> = new Set(['glass', 'bordered', 'elevated', 'flat']);
const VALID_BG_TEXTURES: ReadonlySet<BackgroundTexture> = new Set(['clean', 'mesh', 'dots', 'diagonal']);
const VALID_ATMOSPHERES: ReadonlySet<AmbientAtmosphere> = new Set([
  'default',
  'paper',
  'oled',
  'calm-aurora',
  'ocean-mist',
]);
const VALID_CARD_DEPTHS: ReadonlySet<CardDepthMode> = new Set(['flat', 'soft', 'deep']);
const VALID_HEADER_SHADOWS: ReadonlySet<HeaderShadowMode> = new Set(['none', 'soft', 'strong']);
const VALID_TICKER_SPEEDS: ReadonlySet<TickerSpeedMode> = new Set(['slow', 'normal', 'fast']);
const VALID_NAV_ICON_SIZES: ReadonlySet<NavIconSizeMode> = new Set(['sm', 'md', 'lg']);
const VALID_DOCK_ALIGNS: ReadonlySet<DockAlignMode> = new Set(['center', 'spread']);
const VALID_OVERVIEW_GRID_COLS: ReadonlySet<OverviewGridColsMode> = new Set(['auto', '2col', '3col']);
const VALID_DOCK_LABELS: ReadonlySet<DockShowLabelsMode> = new Set(['active', 'always', 'icons']);
const VALID_BRAND_ICONS: ReadonlySet<string> = new Set(BRAND_ICON_OPTIONS.map((o) => o.id));
const VALID_TAB_ICONS: ReadonlySet<string> = new Set(
  [...NAV_TAB_ICON_CHOICES.map((o) => o.id), ...BRAND_ICON_OPTIONS.map((o) => o.id)].filter(Boolean)
);
const VALID_HEADER_ACTIONS: ReadonlySet<HeaderActionId> = new Set(HEADER_ACTION_META.map((a) => a.id));

function sanitizeHeaderActions(raw: unknown): HeaderActionId[] {
  if (!Array.isArray(raw)) return [...DEFAULT_HEADER_ACTIONS];
  const filtered = Array.from(
    new Set(raw.filter((x): x is HeaderActionId => typeof x === 'string' && VALID_HEADER_ACTIONS.has(x as HeaderActionId)))
  );
  if (filtered.length === 0) return ['tools_menu'];
  return filtered;
}

const SCOPED_BOUNDS: Record<DeviceScopedNumericKey, [number, number]> = {
  headerHeightPx: [48, 84],
  headerRadiusPx: [0, 36],
  headerTopGapPx: [0, 28],
  headerBottomGapPx: [4, 36],
  headerSideInsetPx: [0, 32],
  headerMaxWidthPx: [920, 1920],
  navWidthPx: [216, 340],
  navTabHeightPx: [26, 46],
  navTabPaddingPx: [6, 22],
  dockWidthPct: [55, 100],
  dockHeightPx: [44, 78],
  dockRadiusPx: [10, 34],
  dockBottomGapPx: [4, 36],
  cardRadiusPx: [8, 32],
  sectionGapPx: [8, 28],
  pagePaddingPx: [8, 32],
  contentMaxWidthPx: [1000, 1920],
  navItemGapPx: [2, 14],
  glassBlurPx: [0, 24],
  glassOpacityPct: [8, 95],
};

function sanitizeSingleScopeOverrides(raw: unknown): DeviceScopedUiOverrides | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const r = raw as Record<string, unknown>;
  const out: DeviceScopedUiOverrides = {};
  let hasAny = false;
  for (const [k, bounds] of Object.entries(SCOPED_BOUNDS) as Array<
    [DeviceScopedNumericKey, [number, number]]
  >) {
    const val = r[k];
    if (typeof val === 'number' && Number.isFinite(val)) {
      out[k] = clampUiNumber(val, bounds[0], bounds[1], bounds[0]);
      hasAny = true;
    }
  }
  if (typeof r.headerStyle === 'string' && VALID_HEADER_STYLES.has(r.headerStyle as HeaderStyle)) {
    out.headerStyle = r.headerStyle as HeaderStyle;
    hasAny = true;
  }
  if (typeof r.headerShadow === 'string' && VALID_HEADER_SHADOWS.has(r.headerShadow as HeaderShadowMode)) {
    out.headerShadow = r.headerShadow as HeaderShadowMode;
    hasAny = true;
  }
  if (typeof r.stickyHeader === 'boolean') {
    out.stickyHeader = r.stickyHeader;
    hasAny = true;
  }
  if (typeof r.showHeaderBrandTitle === 'boolean') {
    out.showHeaderBrandTitle = r.showHeaderBrandTitle;
    hasAny = true;
  }
  if (typeof r.showBrandSubtitle === 'boolean') {
    out.showBrandSubtitle = r.showBrandSubtitle;
    hasAny = true;
  }
  if (typeof r.showCompanyBadge === 'boolean') {
    out.showCompanyBadge = r.showCompanyBadge;
    hasAny = true;
  }
  if (typeof r.showHeaderNav === 'boolean') {
    out.showHeaderNav = r.showHeaderNav;
    hasAny = true;
  }
  if (typeof r.compactHeaderTabs === 'boolean') {
    out.compactHeaderTabs = r.compactHeaderTabs;
    hasAny = true;
  }
  if (typeof r.navStyle === 'string' && VALID_NAV_STYLES.has(r.navStyle as NavStyle)) {
    out.navStyle = r.navStyle as NavStyle;
    hasAny = true;
  }
  if (typeof r.navSize === 'string' && VALID_NAV_SIZES.has(r.navSize as NavSize)) {
    out.navSize = r.navSize as NavSize;
    hasAny = true;
  }
  if (typeof r.navIconSize === 'string' && VALID_NAV_ICON_SIZES.has(r.navIconSize as NavIconSizeMode)) {
    out.navIconSize = r.navIconSize as NavIconSizeMode;
    hasAny = true;
  }
  if (typeof r.dockShowLabels === 'string' && VALID_DOCK_LABELS.has(r.dockShowLabels as DockShowLabelsMode)) {
    out.dockShowLabels = r.dockShowLabels as DockShowLabelsMode;
    hasAny = true;
  }
  if (typeof r.dockAlign === 'string' && VALID_DOCK_ALIGNS.has(r.dockAlign as DockAlignMode)) {
    out.dockAlign = r.dockAlign as DockAlignMode;
    hasAny = true;
  }
  if (typeof r.showFloatingActionDock === 'boolean') {
    out.showFloatingActionDock = r.showFloatingActionDock;
    hasAny = true;
  }
  if (typeof r.cardDensity === 'string' && VALID_CARD_DENSITIES.has(r.cardDensity as CardDensity)) {
    out.cardDensity = r.cardDensity as CardDensity;
    hasAny = true;
  }
  if (typeof r.cardStyle === 'string' && VALID_CARD_STYLES.has(r.cardStyle as CardStyle)) {
    out.cardStyle = r.cardStyle as CardStyle;
    hasAny = true;
  }
  if (typeof r.cardDepthMode === 'string' && VALID_CARD_DEPTHS.has(r.cardDepthMode as CardDepthMode)) {
    out.cardDepthMode = r.cardDepthMode as CardDepthMode;
    hasAny = true;
  }
  if (typeof r.ambientAtmosphere === 'string' && VALID_ATMOSPHERES.has(r.ambientAtmosphere as AmbientAtmosphere)) {
    out.ambientAtmosphere = r.ambientAtmosphere as AmbientAtmosphere;
    hasAny = true;
  }
  if (typeof r.backgroundTexture === 'string' && VALID_BG_TEXTURES.has(r.backgroundTexture as BackgroundTexture)) {
    out.backgroundTexture = r.backgroundTexture as BackgroundTexture;
    hasAny = true;
  }
  if (typeof r.ambientOrbsEnabled === 'boolean') {
    out.ambientOrbsEnabled = r.ambientOrbsEnabled;
    hasAny = true;
  }
  if (typeof r.interactiveTiltEnabled === 'boolean') {
    out.interactiveTiltEnabled = r.interactiveTiltEnabled;
    hasAny = true;
  }
  if (
    typeof r.overviewGridCols === 'string' &&
    VALID_OVERVIEW_GRID_COLS.has(r.overviewGridCols as OverviewGridColsMode)
  ) {
    out.overviewGridCols = r.overviewGridCols as OverviewGridColsMode;
    hasAny = true;
  }
  if (typeof r.tableGridLines === 'boolean') {
    out.tableGridLines = r.tableGridLines;
    hasAny = true;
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
      parsed.ambientAtmosphere && VALID_ATMOSPHERES.has(parsed.ambientAtmosphere)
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
      headerMaxWidthPx: clampUiNumber(parsed.headerMaxWidthPx, 920, 1920, 1600),
      showBrandSubtitle: parsed.showBrandSubtitle !== false,
      showHeaderBrandTitle: parsed.showHeaderBrandTitle !== false,
      showHeaderNav: parsed.showHeaderNav !== false,
      compactHeaderTabs: Boolean(parsed.compactHeaderTabs),
      headerActions: sanitizeHeaderActions(parsed.headerActions),
      brandIconName,
      brandShape,
      navWidthPx: clampUiNumber(parsed.navWidthPx, 216, 340, 248),
      navStyle,
      navSize,
      navItemGapPx: clampUiNumber(parsed.navItemGapPx, 2, 14, 4),
      navTabHeightPx: clampUiNumber(parsed.navTabHeightPx, 26, 46, 32),
      navTabPaddingPx: clampUiNumber(parsed.navTabPaddingPx, 6, 22, 10),
      navTabIcons: sanitizeNavTabIcons(parsed.navTabIcons),
      dockWidthPct: clampUiNumber(parsed.dockWidthPct, 55, 100, 92),
      dockRadiusPx: clampUiNumber(parsed.dockRadiusPx, 10, 34, 28),
      dockHeightPx: clampUiNumber(parsed.dockHeightPx, 44, 78, 54),
      dockBottomGapPx: clampUiNumber(parsed.dockBottomGapPx, 4, 36, 10),
      dockShowLabels,
      hoverCoachEnabled: parsed.hoverCoachEnabled !== false,
      showFloatingActionDock: parsed.showFloatingActionDock !== false,
      cardRadiusPx: clampUiNumber(parsed.cardRadiusPx, 8, 32, 20),
      cardDensity,
      cardStyle,
      sectionGapPx: clampUiNumber(parsed.sectionGapPx, 8, 28, 12),
      pagePaddingPx: clampUiNumber(parsed.pagePaddingPx, 8, 32, 16),
      contentMaxWidthPx: clampUiNumber(parsed.contentMaxWidthPx, 1000, 1920, 1600),
      glassBlurPx: clampUiNumber(parsed.glassBlurPx, 0, 24, 2),
      glassOpacityPct: clampUiNumber(parsed.glassOpacityPct, 8, 95, 18),
      backgroundTexture,
      ambientOrbsEnabled: parsed.ambientOrbsEnabled !== false,
      cardDepthMode:
        parsed.cardDepthMode && VALID_CARD_DEPTHS.has(parsed.cardDepthMode) ? parsed.cardDepthMode : 'soft',
      interactiveTiltEnabled: parsed.interactiveTiltEnabled !== false,
      headerShadow:
        parsed.headerShadow && VALID_HEADER_SHADOWS.has(parsed.headerShadow) ? parsed.headerShadow : 'soft',
      stickyHeader: parsed.stickyHeader !== false,
      showCompanyBadge: Boolean(parsed.showCompanyBadge),
      tickerSpeed:
        parsed.tickerSpeed && VALID_TICKER_SPEEDS.has(parsed.tickerSpeed) ? parsed.tickerSpeed : 'normal',
      navIconSize:
        parsed.navIconSize && VALID_NAV_ICON_SIZES.has(parsed.navIconSize) ? parsed.navIconSize : 'md',
      dockAlign:
        parsed.dockAlign && VALID_DOCK_ALIGNS.has(parsed.dockAlign) ? parsed.dockAlign : 'center',
      overviewGridCols:
        parsed.overviewGridCols && VALID_OVERVIEW_GRID_COLS.has(parsed.overviewGridCols)
          ? parsed.overviewGridCols
          : 'auto',
      tableGridLines: Boolean(parsed.tableGridLines),
      deviceOverrides: sanitizeDeviceOverrides(parsed.deviceOverrides),
    };
  } catch {
    return {
      ...DEFAULT_UI_LAYOUT_PREFS,
      navOrder: [...DEFAULT_PRIMARY_NAV_ORDER],
      hiddenNavTabs: [],
      mobileDockTabs: [...DEFAULT_MOBILE_DOCK_TABS],
      overviewCardOrder: [...DEFAULT_OVERVIEW_CARD_ORDER],
      headerActions: [...DEFAULT_HEADER_ACTIONS],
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

const SURFACE_SELECTORS =
  '.glass-panel:not(.bh-viewport-popover), .glass-panel-strong:not(.bh-viewport-popover), .glass-bento:not(.bh-open-stage):not(.bh-bottom-dock)';
const DENSITY_SURFACE_SELECTORS =
  '.glass-panel:not(.bh-viewport-popover):not(aside):not(.rounded-full), .glass-panel-strong:not(.bh-viewport-popover):not(aside):not(.rounded-full), .glass-bento:not(.bh-open-stage):not(.bh-bottom-dock):not(aside)';

export function buildDeviceMediaCssBlock(
  scope: DeviceTargetScope,
  overrides: DeviceScopedUiOverrides,
  basePrefs: UiLayoutPreferences = DEFAULT_UI_LAYOUT_PREFS
): string {
  const vars: string[] = [];
  const rules: string[] = [];
  if (typeof overrides.headerHeightPx === 'number') vars.push(`--bh-header-height: ${overrides.headerHeightPx}px;`);
  if (typeof overrides.headerMaxWidthPx === 'number') vars.push(`--bh-header-max-w: ${overrides.headerMaxWidthPx}px;`);
  if (typeof overrides.contentMaxWidthPx === 'number') vars.push(`--bh-content-max-w: ${overrides.contentMaxWidthPx}px;`);
  if (typeof overrides.navWidthPx === 'number') vars.push(`--bh-sidebar-width: ${overrides.navWidthPx}px;`);
  if (typeof overrides.navTabHeightPx === 'number') vars.push(`--bh-nav-tab-h: ${overrides.navTabHeightPx}px;`);
  if (typeof overrides.navTabPaddingPx === 'number') vars.push(`--bh-nav-tab-px: ${overrides.navTabPaddingPx}px;`);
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
  if (typeof overrides.glassBlurPx === 'number') vars.push(`--bh-glass-blur: ${overrides.glassBlurPx}px;`);
  if (typeof overrides.glassOpacityPct === 'number') vars.push(`--bh-glass-opacity: ${overrides.glassOpacityPct}%;`);

  // Header geometry & style
  const effStyle = overrides.headerStyle ?? basePrefs.headerStyle;
  const hasHeaderOverride =
    overrides.headerStyle !== undefined ||
    typeof overrides.headerRadiusPx === 'number' ||
    typeof overrides.headerTopGapPx === 'number' ||
    typeof overrides.headerBottomGapPx === 'number' ||
    typeof overrides.headerSideInsetPx === 'number' ||
    typeof overrides.headerMaxWidthPx === 'number';

  if (hasHeaderOverride) {
    const rawR = overrides.headerRadiusPx ?? basePrefs.headerRadiusPx;
    const rawTop = overrides.headerTopGapPx ?? basePrefs.headerTopGapPx;
    const rawBottom = overrides.headerBottomGapPx ?? basePrefs.headerBottomGapPx;
    const rawInset = overrides.headerSideInsetPx ?? basePrefs.headerSideInsetPx;
    const rawMaxW = overrides.headerMaxWidthPx ?? basePrefs.headerMaxWidthPx ?? 1600;
    const isScopedFloating = effStyle === 'floating';
    const effR = isScopedFloating ? Math.max(rawR, 26) : rawR;
    const effTop = isScopedFloating ? Math.max(rawTop, 8) : rawTop;
    const effInset =
      isScopedFloating || effR > 0 ? Math.max(rawInset, isScopedFloating ? 16 : 12) : rawInset;
    const effBottom = isScopedFloating ? Math.max(rawBottom, 14) : rawBottom;

    vars.push(`--bh-header-radius: ${effR}px;`);
    vars.push(`--bh-header-top-gap: ${effTop}px;`);
    vars.push(`--bh-header-bottom-gap: ${effBottom}px;`);
    vars.push(`--bh-header-inset: ${effInset}px;`);

    if (isScopedFloating || effR > 0) {
      const capW = Math.min(rawMaxW, 1584);
      rules.push(
        `.bh-header-shell { max-width: min(${capW}px, calc(100% - ${effInset * 2}px)) !important; background-color: color-mix(in srgb, var(--color-light-surface-container-lowest) 88%, transparent) !important; backdrop-filter: blur(18px) saturate(150%) !important; -webkit-backdrop-filter: blur(18px) saturate(150%) !important; border: 1px solid rgba(15, 23, 42, 0.14) !important; box-shadow: 0 10px 26px -12px rgba(15, 23, 42, 0.22) !important; }`
      );
      rules.push(
        `.bh-header-shell[data-full-width="true"] { max-width: calc(100% - ${effInset * 2}px) !important; }`
      );
      rules.push(
        `html.dark .bh-header-shell, html.aura .bh-header-shell { background-color: color-mix(in srgb, var(--color-dark-surface-container-low) 90%, transparent) !important; border-color: rgba(226, 232, 240, 0.18) !important; box-shadow: 0 12px 30px -12px rgba(2, 6, 23, 0.62) !important; }`
      );
    } else if (overrides.headerStyle === 'solid') {
      rules.push(
        `.bh-header-shell { max-width: none !important; background-color: var(--color-light-surface-container-lowest) !important; backdrop-filter: none !important; -webkit-backdrop-filter: none !important; border: none !important; border-bottom: 1px solid rgba(15, 23, 42, 0.12) !important; box-shadow: 0 2px 10px -4px rgba(15, 23, 42, 0.14) !important; }`
      );
      rules.push(
        `html.dark .bh-header-shell, html.aura .bh-header-shell { background-color: var(--color-dark-surface-container-low) !important; border-bottom-color: rgba(226, 232, 240, 0.14) !important; box-shadow: 0 4px 16px -6px rgba(2, 6, 23, 0.65) !important; }`
      );
    } else if (overrides.headerStyle === 'minimal') {
      rules.push(
        `.bh-header-shell { max-width: none !important; background-color: transparent !important; backdrop-filter: blur(4px) !important; -webkit-backdrop-filter: blur(4px) !important; border: none !important; box-shadow: none !important; }`
      );
    } else if (overrides.headerStyle === 'glass') {
      rules.push(
        `.bh-header-shell { max-width: none !important; background-color: color-mix(in srgb, var(--aura-nav-pill-bg) 56%, transparent) !important; backdrop-filter: blur(12px) saturate(132%) !important; -webkit-backdrop-filter: blur(12px) saturate(132%) !important; border: none !important; border-bottom: 1px solid rgba(15, 23, 42, 0.10) !important; }`
      );
      rules.push(
        `html.dark .bh-header-shell, html.aura .bh-header-shell { border-bottom-color: rgba(226, 232, 240, 0.12) !important; }`
      );
    }
  }

  if (overrides.stickyHeader === false) {
    rules.push(`.bh-header-shell { position: static !important; }`);
    rules.push(`.bh-desktop-sidebar-aside { top: 14px !important; max-height: calc(100vh - 28px) !important; }`);
  } else if (overrides.stickyHeader === true) {
    rules.push(`.bh-header-shell { position: sticky !important; }`);
  }

  if (overrides.headerShadow === 'none') {
    rules.push(`.bh-header-shell { box-shadow: none !important; }`);
  } else if (overrides.headerShadow === 'soft') {
    rules.push(`.bh-header-shell.bh-header-scrolled { box-shadow: 0 8px 24px -16px rgba(15, 23, 42, 0.22) !important; }`);
  } else if (overrides.headerShadow === 'strong') {
    rules.push(`.bh-header-shell { box-shadow: 0 14px 36px -14px rgba(15, 23, 42, 0.28) !important; }`);
    rules.push(`html.dark .bh-header-shell, html.aura .bh-header-shell { box-shadow: 0 16px 40px -14px rgba(2, 6, 23, 0.72) !important; }`);
  }

  // Bottom dock scoped label, align & icon controls
  if (overrides.dockShowLabels === 'always') {
    rules.push(`.bh-bottom-dock .bh-dock-label { max-width: 78px !important; opacity: 1 !important; }`);
  } else if (overrides.dockShowLabels === 'icons') {
    rules.push(`.bh-bottom-dock .bh-dock-label { max-width: 0 !important; opacity: 0 !important; }`);
  } else if (overrides.dockShowLabels === 'active') {
    rules.push(`.bh-bottom-dock [aria-selected="false"] .bh-dock-label { max-width: 0 !important; opacity: 0 !important; }`);
    rules.push(`.bh-bottom-dock [aria-selected="true"] .bh-dock-label { max-width: 78px !important; opacity: 1 !important; }`);
  }

  if (overrides.dockAlign === 'spread') {
    rules.push(`.bh-bottom-dock { width: min(calc(var(--bh-dock-width, 92) * 1vw), 760px) !important; }`);
    rules.push(`.bh-bottom-dock > div { width: 100% !important; justify-content: space-between !important; }`);
  } else if (overrides.dockAlign === 'center') {
    rules.push(`.bh-bottom-dock { width: fit-content !important; }`);
  }

  // Card density scoped to ALL card surfaces (.glass-panel, .glass-panel-strong, .glass-bento)
  if (overrides.cardDensity === 'compact') {
    rules.push(`${DENSITY_SURFACE_SELECTORS} { padding: 0.65rem !important; }`);
  } else if (overrides.cardDensity === 'normal') {
    rules.push(`${DENSITY_SURFACE_SELECTORS} { padding: 0.95rem !important; }`);
  } else if (overrides.cardDensity === 'spacious') {
    rules.push(`${DENSITY_SURFACE_SELECTORS} { padding: 1.35rem !important; }`);
  }

  // Card surface style scoped to ALL card surfaces (.glass-panel, .glass-panel-strong, .glass-bento)
  const effectiveCardStyle = overrides.cardStyle ?? basePrefs.cardStyle;
  if (overrides.cardStyle === 'flat') {
    rules.push(
      `${SURFACE_SELECTORS} { background: color-mix(in srgb, #f1f5ff 88%, transparent) !important; backdrop-filter: none !important; -webkit-backdrop-filter: none !important; border-color: transparent !important; box-shadow: none !important; }`
    );
    rules.push(`.glass-panel::before { display: none !important; }`);
    rules.push(
      `html.dark ${SURFACE_SELECTORS.split(',').join(', html.dark ')}, html.aura ${SURFACE_SELECTORS.split(',').join(', html.aura ')} { background: color-mix(in srgb, #101627 86%, transparent) !important; }`
    );
  } else if (overrides.cardStyle === 'bordered') {
    rules.push(
      `${SURFACE_SELECTORS} { background: color-mix(in srgb, #ffffff 78%, transparent) !important; border-width: 1.5px !important; border-color: rgba(15, 23, 42, 0.24) !important; box-shadow: none !important; }`
    );
    rules.push(`.glass-panel::before { display: none !important; }`);
    rules.push(
      `html.dark ${SURFACE_SELECTORS.split(',').join(', html.dark ')}, html.aura ${SURFACE_SELECTORS.split(',').join(', html.aura ')} { background: color-mix(in srgb, #141c30 78%, transparent) !important; border-color: rgba(195, 192, 255, 0.28) !important; }`
    );
  } else if (overrides.cardStyle === 'elevated') {
    rules.push(
      `${SURFACE_SELECTORS} { background: color-mix(in srgb, #ffffff 90%, transparent) !important; border-color: rgba(15, 23, 42, 0.08) !important; box-shadow: 0 16px 34px -14px rgba(15, 23, 42, 0.22), 0 4px 10px -2px rgba(15, 23, 42, 0.08) !important; }`
    );
    rules.push(
      `html.dark ${SURFACE_SELECTORS.split(',').join(', html.dark ')}, html.aura ${SURFACE_SELECTORS.split(',').join(', html.aura ')} { background: color-mix(in srgb, #141c30 90%, transparent) !important; border-color: rgba(195, 192, 255, 0.16) !important; box-shadow: 0 20px 40px -14px rgba(2, 6, 23, 0.68) !important; }`
    );
  } else if (
    effectiveCardStyle === 'glass' &&
    (overrides.cardStyle === 'glass' ||
      typeof overrides.glassOpacityPct === 'number' ||
      typeof overrides.glassBlurPx === 'number')
  ) {
    rules.push(
      `html:not(.high-contrast):not(.render-performance) ${SURFACE_SELECTORS} { background: color-mix(in srgb, #ffffff var(--bh-glass-opacity, 18%), transparent) !important; backdrop-filter: blur(var(--bh-glass-blur, 2px)) saturate(130%) !important; -webkit-backdrop-filter: blur(var(--bh-glass-blur, 2px)) saturate(130%) !important; border-width: 1px !important; }`
    );
    rules.push(
      `html.dark:not(.aura):not(.high-contrast):not(.render-performance) ${SURFACE_SELECTORS} { background: color-mix(in srgb, #24314d var(--bh-glass-opacity, 18%), transparent) !important; }`
    );
    rules.push(
      `html.aura:not(.high-contrast):not(.render-performance) ${SURFACE_SELECTORS} { background: color-mix(in srgb, #080b14 var(--bh-glass-opacity, 18%), transparent) !important; }`
    );
  }

  // Card depth scoped
  if (overrides.cardDepthMode === 'flat') {
    rules.push(`${SURFACE_SELECTORS} { box-shadow: none !important; }`);
  } else if (overrides.cardDepthMode === 'deep') {
    rules.push(
      `${SURFACE_SELECTORS} { box-shadow: 0 22px 48px -16px rgba(15, 23, 42, 0.28), 0 6px 16px -4px rgba(15, 23, 42, 0.12) !important; }`
    );
    rules.push(
      `html.dark ${SURFACE_SELECTORS.split(',').join(', html.dark ')}, html.aura ${SURFACE_SELECTORS.split(',').join(', html.aura ')} { box-shadow: 0 26px 52px -16px rgba(2, 6, 23, 0.80), inset 0 1px 0 rgba(255, 255, 255, 0.10) !important; }`
    );
  }

  // Nav sizing & style
  if (overrides.navSize === 'sm') {
    rules.push(`.bh-header-shell [role="tab"] { font-size: 10.5px; }`);
  } else if (overrides.navSize === 'md') {
    rules.push(`.bh-header-shell [role="tab"] { font-size: 11.5px; }`);
  } else if (overrides.navSize === 'lg') {
    rules.push(`.bh-header-shell [role="tab"] { font-size: 12.5px; }`);
  }

  if (overrides.navIconSize === 'sm') {
    rules.push(
      `.bh-header-shell nav [role="tab"] svg, .bh-bottom-dock [role="tab"] svg, .bh-bottom-dock .dock-nav-item svg { width: 14px !important; height: 14px !important; }`
    );
  } else if (overrides.navIconSize === 'md') {
    rules.push(
      `.bh-header-shell nav [role="tab"] svg { width: 14px !important; height: 14px !important; } .bh-bottom-dock [role="tab"] svg, .bh-bottom-dock .dock-nav-item svg { width: 18px !important; height: 18px !important; }`
    );
  } else if (overrides.navIconSize === 'lg') {
    rules.push(
      `.bh-header-shell nav [role="tab"] svg, .bh-bottom-dock [role="tab"] svg, .bh-bottom-dock .dock-nav-item svg { width: 20px !important; height: 20px !important; }`
    );
  }

  if (overrides.navStyle === 'underline') {
    rules.push(`.bh-header-shell [role="tablist"] { background-color: transparent !important; border-color: transparent !important; box-shadow: none !important; }`);
    rules.push(`.bh-header-shell .bh-sliding-pill { top: auto; bottom: 0; height: 3px !important; border: none !important; border-radius: 9999px !important; }`);
    rules.push(`.bh-bottom-dock .dock-glass-pill { background: transparent !important; border: none !important; border-bottom: 2px solid var(--color-light-primary, #3525CD) !important; border-radius: 0 !important; box-shadow: none !important; }`);
  } else if (overrides.navStyle === 'minimal') {
    rules.push(`.bh-header-shell [role="tablist"] { background-color: transparent !important; border-color: transparent !important; box-shadow: none !important; }`);
    rules.push(`.bh-bottom-dock .dock-glass-pill { background: transparent !important; border-color: transparent !important; box-shadow: none !important; }`);
  } else if (overrides.navStyle === 'boxed') {
    rules.push(`.bh-header-shell [role="tablist"], .bh-header-shell .bh-sliding-pill, .bh-header-shell [role="tab"], .bh-bottom-dock, .bh-bottom-dock .dock-glass-pill, .bh-bottom-dock [role="tab"], .bh-bottom-dock .dock-nav-item { border-radius: 0.65rem !important; }`);
  } else if (overrides.navStyle === 'pills') {
    rules.push(`.bh-header-shell [role="tablist"], .bh-header-shell .bh-sliding-pill, .bh-header-shell [role="tab"], .bh-bottom-dock .dock-glass-pill, .bh-bottom-dock [role="tab"], .bh-bottom-dock .dock-nav-item { border-radius: 9999px !important; }`);
  }

  // Per-device background texture & ambient orbs & tilt & table grid lines
  if (overrides.backgroundTexture === 'clean') {
    rules.push(`.bh-texture-layer { background-image: none !important; }`);
  } else if (overrides.backgroundTexture === 'mesh') {
    rules.push(`.bh-texture-layer { background-image: linear-gradient(to right, rgba(15, 23, 42, 0.06) 1px, transparent 1px), linear-gradient(to bottom, rgba(15, 23, 42, 0.06) 1px, transparent 1px) !important; background-size: 28px 28px !important; }`);
    rules.push(`html.dark .bh-texture-layer, html.aura .bh-texture-layer { background-image: linear-gradient(to right, rgba(226, 232, 240, 0.06) 1px, transparent 1px), linear-gradient(to bottom, rgba(226, 232, 240, 0.06) 1px, transparent 1px) !important; }`);
  } else if (overrides.backgroundTexture === 'dots') {
    rules.push(`.bh-texture-layer { background-image: radial-gradient(rgba(15, 23, 42, 0.14) 1px, transparent 1px) !important; background-size: 16px 16px !important; }`);
    rules.push(`html.dark .bh-texture-layer, html.aura .bh-texture-layer { background-image: radial-gradient(rgba(226, 232, 240, 0.12) 1px, transparent 1px) !important; }`);
  } else if (overrides.backgroundTexture === 'diagonal') {
    rules.push(`.bh-texture-layer { background-image: repeating-linear-gradient(135deg, rgba(15, 23, 42, 0.045) 0, rgba(15, 23, 42, 0.045) 1px, transparent 1px, transparent 14px) !important; }`);
    rules.push(`html.dark .bh-texture-layer, html.aura .bh-texture-layer { background-image: repeating-linear-gradient(135deg, rgba(226, 232, 240, 0.05) 0, rgba(226, 232, 240, 0.05) 1px, transparent 1px, transparent 14px) !important; }`);
  }

  if (overrides.ambientOrbsEnabled === false) {
    rules.push(`.bh-aurora-orb, .ambient-orb, .aura-section-glow { display: none !important; animation: none !important; }`);
  } else if (overrides.ambientOrbsEnabled === true) {
    rules.push(`.bh-aurora-orb, .ambient-orb, .aura-section-glow { display: block !important; }`);
  }

  if (overrides.interactiveTiltEnabled === false) {
    rules.push(`.bh-tilt-card, .bh-tilt-card:hover, .payer-card-tilt-surface { transform: none !important; } .bh-tilt-card:hover::before, .payer-card-glare { display: none !important; }`);
  }

  if (overrides.tableGridLines === true) {
    rules.push(`main table th, main table td { border-inline-end: 1px solid rgba(100, 116, 139, 0.14); }`);
  } else if (overrides.tableGridLines === false) {
    rules.push(`main table th, main table td { border-inline-end: none; }`);
  }

  if (vars.length === 0 && rules.length === 0) return '';
  const query =
    scope === 'mobile'
      ? '@media (max-width: 767px)'
      : scope === 'tablet'
      ? '@media (min-width: 768px) and (max-width: 1023px)'
      : '@media (min-width: 1024px)';
  const inner = [vars.length > 0 ? `:root { ${vars.join(' ')} }` : '', ...rules].filter(Boolean).join(' ');
  return `${query} { ${inner} }`;
}

export function applyCustomUiTokens(prefs: UiLayoutPreferences): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  const headerH = clampUiNumber(prefs.headerHeightPx, 48, 84, 56);
  const headerR = clampUiNumber(prefs.headerRadiusPx, 0, 36, 0);
  const headerTop = clampUiNumber(prefs.headerTopGapPx, 0, 28, 0);
  const headerBottom = clampUiNumber(prefs.headerBottomGapPx, 4, 36, 10);
  const headerInset = clampUiNumber(prefs.headerSideInsetPx, 0, 32, 0);
  const headerMaxW = clampUiNumber(prefs.headerMaxWidthPx, 920, 1920, 1600);
  const navW = clampUiNumber(prefs.navWidthPx, 216, 340, 248);
  const navGap = clampUiNumber(prefs.navItemGapPx, 2, 14, 4);
  const navTabH = clampUiNumber(prefs.navTabHeightPx, 26, 46, 32);
  const navTabPx = clampUiNumber(prefs.navTabPaddingPx, 6, 22, 10);
  const cardR = clampUiNumber(prefs.cardRadiusPx, 8, 32, 20);
  const dockW = clampUiNumber(prefs.dockWidthPct, 55, 100, 92);
  const dockR = clampUiNumber(prefs.dockRadiusPx, 10, 34, 28);
  const dockH = clampUiNumber(prefs.dockHeightPx, 44, 78, 54);
  const dockBottom = clampUiNumber(prefs.dockBottomGapPx, 4, 36, 10);
  const sectionGap = clampUiNumber(prefs.sectionGapPx, 8, 28, 12);
  const pagePad = clampUiNumber(prefs.pagePaddingPx, 8, 32, 16);
  const contentMaxW = clampUiNumber(prefs.contentMaxWidthPx, 1000, 1920, 1600);
  const glassBlur = clampUiNumber(prefs.glassBlurPx, 0, 24, 2);
  const glassOpacity = clampUiNumber(prefs.glassOpacityPct, 8, 95, 18);

  const isFloating = prefs.headerStyle === 'floating';
  const effectiveHeaderR = isFloating ? Math.max(headerR, 26) : headerR;
  const effectiveHeaderTop = isFloating ? Math.max(headerTop, 8) : headerTop;
  const effectiveHeaderInset =
    isFloating || effectiveHeaderR > 0 ? Math.max(headerInset, isFloating ? 16 : 12) : headerInset;
  const effectiveHeaderBottom = isFloating ? Math.max(headerBottom, 14) : headerBottom;

  const tickerDuration =
    prefs.tickerSpeed === 'slow' ? '52s' : prefs.tickerSpeed === 'fast' ? '18s' : '34s';

  root.style.setProperty('--bh-header-height', `${headerH}px`);
  root.style.setProperty('--bh-header-radius', `${effectiveHeaderR}px`);
  root.style.setProperty('--bh-header-top-gap', `${effectiveHeaderTop}px`);
  root.style.setProperty('--bh-header-bottom-gap', `${effectiveHeaderBottom}px`);
  root.style.setProperty('--bh-header-inset', `${effectiveHeaderInset}px`);
  root.style.setProperty('--bh-header-max-w', `${headerMaxW}px`);
  root.style.setProperty('--bh-sidebar-width', `${navW}px`);
  root.style.setProperty('--bh-nav-gap', `${navGap}px`);
  root.style.setProperty('--bh-nav-tab-h', `${navTabH}px`);
  root.style.setProperty('--bh-nav-tab-px', `${navTabPx}px`);
  root.style.setProperty('--bh-card-radius', `${cardR}px`);
  root.style.setProperty('--radius-card', `${cardR}px`);
  root.style.setProperty('--bh-dock-width', `${dockW}`);
  root.style.setProperty('--bh-dock-radius', `${dockR}px`);
  root.style.setProperty('--bh-dock-height', `${dockH}px`);
  root.style.setProperty('--bh-dock-bottom-gap', `${dockBottom}px`);
  root.style.setProperty('--bh-section-gap', `${sectionGap}px`);
  root.style.setProperty('--bh-page-px', `${pagePad}px`);
  root.style.setProperty('--bh-content-max-w', `${contentMaxW}px`);
  root.style.setProperty('--bh-glass-blur', `${glassBlur}px`);
  root.style.setProperty('--bh-glass-opacity', `${glassOpacity}%`);
  root.style.setProperty('--bh-ticker-duration', tickerDuration);

  root.setAttribute('data-header-style', prefs.headerStyle);
  root.setAttribute('data-header-rounded', effectiveHeaderR > 0 ? 'true' : 'false');
  root.setAttribute('data-header-shadow', prefs.headerShadow ?? 'soft');
  root.setAttribute('data-header-sticky', prefs.stickyHeader !== false ? 'true' : 'false');
  root.setAttribute('data-nav-style', prefs.navStyle);
  root.setAttribute('data-nav-size', prefs.navSize);
  root.setAttribute('data-nav-icon-size', prefs.navIconSize ?? 'md');
  root.setAttribute('data-dock-labels', prefs.dockShowLabels ?? 'active');
  root.setAttribute('data-dock-align', prefs.dockAlign ?? 'center');
  root.setAttribute('data-card-style', prefs.cardStyle);
  root.setAttribute('data-card-density', prefs.cardDensity);
  root.setAttribute('data-card-depth', prefs.cardDepthMode ?? 'soft');
  root.setAttribute('data-bg-texture', prefs.backgroundTexture);
  root.setAttribute('data-ambient-orbs', prefs.ambientOrbsEnabled !== false ? 'true' : 'false');
  root.setAttribute('data-interactive-tilt', prefs.interactiveTiltEnabled !== false ? 'true' : 'false');
  root.setAttribute('data-table-grid', prefs.tableGridLines ? 'lines' : 'clean');
  const isGlassCustomized =
    glassOpacity !== DEFAULT_UI_LAYOUT_PREFS.glassOpacityPct ||
    glassBlur !== DEFAULT_UI_LAYOUT_PREFS.glassBlurPx;
  root.setAttribute('data-glass-custom', isGlassCustomized ? 'true' : 'false');

  // Inject media-query scoped device overrides (mobile / tablet / desktop)
  let styleEl = document.getElementById('bh-device-scoped-vars') as HTMLStyleElement | null;
  const blocks: string[] = [];
  if (prefs.deviceOverrides) {
    for (const scope of ['mobile', 'tablet', 'desktop'] as const) {
      const ov = prefs.deviceOverrides[scope];
      if (ov) {
        const block = buildDeviceMediaCssBlock(scope, ov, prefs);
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

export function resolveScopedUiValue<K extends DeviceScopedNumericKey>(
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

export function resolveScopedUiOption<K extends keyof DeviceScopedUiOverrides>(
  prefs: UiLayoutPreferences,
  scope: AllTargetScope,
  key: K
): NonNullable<DeviceScopedUiOverrides[K]> {
  if (scope !== 'all') {
    const ov = prefs.deviceOverrides?.[scope]?.[key];
    if (ov !== undefined) return ov as NonNullable<DeviceScopedUiOverrides[K]>;
  }
  return prefs[key as keyof UiLayoutPreferences] as NonNullable<DeviceScopedUiOverrides[K]>;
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
    ambientAtmosphere: VALID_ATMOSPHERES.has(next.ambientAtmosphere) ? next.ambientAtmosphere : 'default',
    autoDayNight: Boolean(next.autoDayNight),
    showRatesTicker: Boolean(next.showRatesTicker),
    ratesSourceUrl: typeof next.ratesSourceUrl === 'string' ? next.ratesSourceUrl.trim().slice(0, 500) : '',
    headerHeightPx: clampUiNumber(next.headerHeightPx, 48, 84, 56),
    headerStyle: VALID_HEADER_STYLES.has(next.headerStyle) ? next.headerStyle : 'glass',
    headerRadiusPx: clampUiNumber(next.headerRadiusPx, 0, 36, 0),
    headerTopGapPx: clampUiNumber(next.headerTopGapPx, 0, 28, 0),
    headerBottomGapPx: clampUiNumber(next.headerBottomGapPx, 4, 36, 10),
    headerSideInsetPx: clampUiNumber(next.headerSideInsetPx, 0, 32, 0),
    headerMaxWidthPx: clampUiNumber(next.headerMaxWidthPx, 920, 1920, 1600),
    showBrandSubtitle: next.showBrandSubtitle !== false,
    showHeaderBrandTitle: next.showHeaderBrandTitle !== false,
    showHeaderNav: next.showHeaderNav !== false,
    compactHeaderTabs: Boolean(next.compactHeaderTabs),
    headerActions: sanitizeHeaderActions(next.headerActions),
    brandIconName: VALID_BRAND_ICONS.has(next.brandIconName) ? next.brandIconName : '',
    brandShape: VALID_BRAND_SHAPES.has(next.brandShape) ? next.brandShape : 'circle',
    navWidthPx: clampUiNumber(next.navWidthPx, 216, 340, 248),
    navStyle: VALID_NAV_STYLES.has(next.navStyle) ? next.navStyle : 'pills',
    navSize: VALID_NAV_SIZES.has(next.navSize) ? next.navSize : 'md',
    navItemGapPx: clampUiNumber(next.navItemGapPx, 2, 14, 4),
    navTabHeightPx: clampUiNumber(next.navTabHeightPx, 26, 46, 32),
    navTabPaddingPx: clampUiNumber(next.navTabPaddingPx, 6, 22, 10),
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
    showFloatingActionDock: next.showFloatingActionDock !== false,
    cardRadiusPx: clampUiNumber(next.cardRadiusPx, 8, 32, 20),
    cardDensity: VALID_CARD_DENSITIES.has(next.cardDensity) ? next.cardDensity : 'normal',
    cardStyle: VALID_CARD_STYLES.has(next.cardStyle) ? next.cardStyle : 'glass',
    sectionGapPx: clampUiNumber(next.sectionGapPx, 8, 28, 12),
    pagePaddingPx: clampUiNumber(next.pagePaddingPx, 8, 32, 16),
    contentMaxWidthPx: clampUiNumber(next.contentMaxWidthPx, 1000, 1920, 1600),
    glassBlurPx: clampUiNumber(next.glassBlurPx, 0, 24, 2),
    glassOpacityPct: clampUiNumber(next.glassOpacityPct, 8, 95, 18),
    backgroundTexture: VALID_BG_TEXTURES.has(next.backgroundTexture) ? next.backgroundTexture : 'clean',
    ambientOrbsEnabled: next.ambientOrbsEnabled !== false,
    cardDepthMode: VALID_CARD_DEPTHS.has(next.cardDepthMode) ? next.cardDepthMode : 'soft',
    interactiveTiltEnabled: next.interactiveTiltEnabled !== false,
    headerShadow: VALID_HEADER_SHADOWS.has(next.headerShadow) ? next.headerShadow : 'soft',
    stickyHeader: next.stickyHeader !== false,
    showCompanyBadge: Boolean(next.showCompanyBadge),
    tickerSpeed: VALID_TICKER_SPEEDS.has(next.tickerSpeed) ? next.tickerSpeed : 'normal',
    navIconSize: VALID_NAV_ICON_SIZES.has(next.navIconSize) ? next.navIconSize : 'md',
    dockAlign: VALID_DOCK_ALIGNS.has(next.dockAlign) ? next.dockAlign : 'center',
    overviewGridCols: VALID_OVERVIEW_GRID_COLS.has(next.overviewGridCols) ? next.overviewGridCols : 'auto',
    tableGridLines: Boolean(next.tableGridLines),
    deviceOverrides: sanitizeDeviceOverrides(next.deviceOverrides),
  };
  try {
    localStorage.setItem(UI_LAYOUT_STORAGE_KEY, JSON.stringify(safe));
  } catch {
    // ignore storage quota errors
  }
  applyMotionLevelAttribute(safe.motionLevel);
  const currentScope = getViewportDeviceScope();
  applyAtmosphereAttribute(resolveScopedUiOption(safe, currentScope, 'ambientAtmosphere'));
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
  } catch {
    // ignore
  }
  return saveUiLayoutPrefs({
    ...DEFAULT_UI_LAYOUT_PREFS,
    navOrder: [...DEFAULT_PRIMARY_NAV_ORDER],
    hiddenNavTabs: [],
    mobileDockTabs: [...DEFAULT_MOBILE_DOCK_TABS],
    overviewCardOrder: [...DEFAULT_OVERVIEW_CARD_ORDER],
    headerActions: [...DEFAULT_HEADER_ACTIONS],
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
