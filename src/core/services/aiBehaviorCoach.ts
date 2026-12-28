import type { NavTab, VoiceLaunchPageContext } from '../domain/types';

export const AI_BEHAVIOR_PROFILE_KEY = 'bh_ai_behavior_profile_v1';
export const AI_BEHAVIOR_PAUSED_KEY = 'bh_ai_behavior_paused_v1';
export const AI_BEHAVIOR_CHANGED_EVENT = 'bh-ai-behavior-changed';

export type BehaviorEventKind =
  | 'tab_visit'
  | 'ai_query'
  | 'customize_ui'
  | 'fx_check'
  | 'invoice_action'
  | 'ledger_action'
  | 'sync_action'
  | 'search_action';

export interface AiBehaviorProfile {
  tabVisits: Partial<Record<NavTab, number>>;
  actionCounts: Record<string, number>;
  lastVisitedTabs: NavTab[];
  aiQueriesCount: number;
  customizedCount: number;
  fxChecksCount: number;
  totalEvents: number;
  updatedAt: string;
}

const TAB_PERSIAN_NAMES: Partial<Record<NavTab, string>> = {
  overview: 'نمای کلی',
  invoices: 'فاکتورها',
  inventory: 'انبار FIFO',
  ledger: 'اسناد و دفاتر',
  assets: 'خزانه و چک‌ها',
  parties: 'طرف‌حساب‌ها',
  reports: 'گزارش‌های مالی',
  accounts: 'کدینگ حساب‌ها',
  currencies: 'ارز و تسعیر',
  audit: 'حسابرسی',
  commercial: 'بازرگانی',
  corporate: 'حقوق و شرکتی',
  studio: 'طراحی و فرم',
  'finance-ops': 'عملیات مالی',
  'warehouse-crm': 'لجستیک و انبار',
  'enterprise-suite': 'مجموعه جامع',
};

function createEmptyProfile(): AiBehaviorProfile {
  return {
    tabVisits: {},
    actionCounts: {},
    lastVisitedTabs: [],
    aiQueriesCount: 0,
    customizedCount: 0,
    fxChecksCount: 0,
    totalEvents: 0,
    updatedAt: new Date().toISOString(),
  };
}

export function getBehaviorProfile(): AiBehaviorProfile {
  try {
    if (typeof localStorage === 'undefined') return createEmptyProfile();
    const raw = localStorage.getItem(AI_BEHAVIOR_PROFILE_KEY);
    if (!raw) return createEmptyProfile();
    const parsed = JSON.parse(raw) as Partial<AiBehaviorProfile>;
    return {
      tabVisits: parsed.tabVisits && typeof parsed.tabVisits === 'object' ? parsed.tabVisits : {},
      actionCounts:
        parsed.actionCounts && typeof parsed.actionCounts === 'object' ? parsed.actionCounts : {},
      lastVisitedTabs: Array.isArray(parsed.lastVisitedTabs)
        ? parsed.lastVisitedTabs.slice(0, 8)
        : [],
      aiQueriesCount: Number.isFinite(parsed.aiQueriesCount) ? Number(parsed.aiQueriesCount) : 0,
      customizedCount: Number.isFinite(parsed.customizedCount) ? Number(parsed.customizedCount) : 0,
      fxChecksCount: Number.isFinite(parsed.fxChecksCount) ? Number(parsed.fxChecksCount) : 0,
      totalEvents: Number.isFinite(parsed.totalEvents) ? Number(parsed.totalEvents) : 0,
      updatedAt: typeof parsed.updatedAt === 'string' ? parsed.updatedAt : new Date().toISOString(),
    };
  } catch {
    return createEmptyProfile();
  }
}

function saveBehaviorProfile(profile: AiBehaviorProfile): AiBehaviorProfile {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(AI_BEHAVIOR_PROFILE_KEY, JSON.stringify(profile));
    }
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent(AI_BEHAVIOR_CHANGED_EVENT));
    }
  } catch {
    // ignore storage errors
  }
  return profile;
}

export function isBehaviorLearningPaused(): boolean {
  try {
    if (typeof localStorage === 'undefined') return false;
    return localStorage.getItem(AI_BEHAVIOR_PAUSED_KEY) === '1';
  } catch {
    return false;
  }
}

export function setBehaviorLearningPaused(paused: boolean): boolean {
  try {
    if (typeof localStorage !== 'undefined') {
      if (paused) localStorage.setItem(AI_BEHAVIOR_PAUSED_KEY, '1');
      else localStorage.removeItem(AI_BEHAVIOR_PAUSED_KEY);
    }
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent(AI_BEHAVIOR_CHANGED_EVENT));
    }
  } catch {
    // ignore
  }
  return paused;
}

export function resetBehaviorProfile(): AiBehaviorProfile {
  const fresh = createEmptyProfile();
  return saveBehaviorProfile(fresh);
}

export function recordUserBehaviorEvent(
  kind: BehaviorEventKind,
  detail?: string
): AiBehaviorProfile {
  const current = getBehaviorProfile();
  if (isBehaviorLearningPaused()) return current;
  const next: AiBehaviorProfile = {
    ...current,
    tabVisits: { ...current.tabVisits },
    actionCounts: { ...current.actionCounts },
    lastVisitedTabs: [...current.lastVisitedTabs],
    totalEvents: current.totalEvents + 1,
    updatedAt: new Date().toISOString(),
  };

  next.actionCounts[kind] = (next.actionCounts[kind] ?? 0) + 1;

  if (kind === 'tab_visit' && detail) {
    const tab = detail as NavTab;
    next.tabVisits[tab] = (next.tabVisits[tab] ?? 0) + 1;
    next.lastVisitedTabs = [tab, ...next.lastVisitedTabs.filter((t) => t !== tab)].slice(0, 8);
  } else if (kind === 'ai_query') {
    next.aiQueriesCount += 1;
  } else if (kind === 'customize_ui') {
    next.customizedCount += 1;
  } else if (kind === 'fx_check') {
    next.fxChecksCount += 1;
  }

  return saveBehaviorProfile(next);
}

export interface ProficiencySummary {
  level: 'beginner' | 'intermediate' | 'pro';
  levelLabel: string;
  topModules: Array<{ tab: NavTab; label: string; visits: number }>;
  insightText: string;
}

export function getProficiencySummary(profile: AiBehaviorProfile = getBehaviorProfile()): ProficiencySummary {
  const entries = (Object.entries(profile.tabVisits) as Array<[NavTab, number]>)
    .filter(([, v]) => typeof v === 'number' && v > 0)
    .sort((a, b) => b[1] - a[1]);

  const topModules = entries.slice(0, 2).map(([tab, visits]) => ({
    tab,
    label: TAB_PERSIAN_NAMES[tab] ?? tab,
    visits,
  }));

  const score = profile.totalEvents + profile.aiQueriesCount * 2 + profile.customizedCount * 2;
  const level: ProficiencySummary['level'] =
    score >= 35 ? 'pro' : score >= 12 ? 'intermediate' : 'beginner';

  const levelLabel =
    level === 'pro' ? 'کاربر حرفه‌ای' : level === 'intermediate' ? 'کاربر آشنا' : 'تازه‌وارد';

  const focusStr =
    topModules.length > 0
      ? `بیشترین تمرکز شما روی «${topModules.map((m) => m.label).join('» و «')}» است.`
      : 'با کار در بخش‌های فاکتور، انبار و اسناد، دستیار رفتار شما را می‌آموزد.';

  const insightText =
    level === 'pro'
      ? `الگوی کاری فعال (${focusStr}) — پیشنهادها و میانبرهای سریع بر اساس عادت شما تنظیم شده‌اند.`
      : level === 'intermediate'
      ? `${focusStr} برای سرعت بیشتر از کلیدهای میانبر و فرمان صوتی هم استفاده کنید.`
      : focusStr;

  return { level, levelLabel, topModules, insightText };
}

export interface AdaptiveSignals {
  draftJournalsCount: number;
  overdueInvoicesCount: number;
  lowStockCount: number;
  fxInvoicesCount: number;
}

export function getAdaptiveStarterPrompts(
  context: VoiceLaunchPageContext,
  basePrompts: string[],
  signals: AdaptiveSignals,
  profile: AiBehaviorProfile = getBehaviorProfile()
): string[] {
  const prioritized: string[] = [];

  if (signals.draftJournalsCount > 0) {
    prioritized.push('اسناد پیش‌نویس آماده قطعی‌سازی را بررسی کن');
  }
  if (signals.overdueInvoicesCount > 0) {
    prioritized.push('فاکتورهای معوق و متن یادآوری بدهکاران را بساز');
  }
  if (signals.lowStockCount > 0) {
    prioritized.push('کالاهای زیر نقطه سفارش انبار را لیست کن');
  }
  if (signals.fxInvoicesCount > 0 || profile.fxChecksCount > 0) {
    prioritized.push('وضعیت فاکتورهای ارزی و نیاز به تسعیر پایان دوره را تحلیل کن');
  }

  const topTab = (Object.entries(profile.tabVisits) as Array<[NavTab, number]>).sort(
    (a, b) => b[1] - a[1]
  )[0]?.[0];

  if (topTab === 'ledger' && context !== 'reports') {
    prioritized.push('جمع سود و زیان و تراز آزمایشی الان چقدر است؟');
  } else if (topTab === 'invoices' && context !== 'invoices') {
    prioritized.push('فروش نقدی و نسیه این ماه چقدر بوده؟');
  } else if (topTab === 'inventory' && context !== 'inventory') {
    prioritized.push('ارزش موجودی انبار FIFO چقدر است؟');
  }

  if (profile.customizedCount > 0) {
    prioritized.push('پوست و چیدمان فعلی را با سلیقه من بهینه‌تر کن');
  }

  const combined = Array.from(new Set([...prioritized, ...basePrompts]));
  return combined.slice(0, 6);
}

export interface HoverCoachHint {
  title: string;
  tip: string;
  shortcut?: string;
}

export type HoverCoachHintId =
  | 'quick_search'
  | 'theme_cycle'
  | 'tools_menu'
  | 'customize_studio'
  | 'cloud_sync'
  | 'ai_assistant'
  | 'nav_overview'
  | 'nav_invoices'
  | 'nav_inventory'
  | 'nav_ledger'
  | 'nav_assets'
  | 'nav_parties'
  | 'nav_reports';

export function getContextualHoverHint(
  hintId: HoverCoachHintId,
  profile: AiBehaviorProfile = getBehaviorProfile()
): HoverCoachHint {
  const { level } = getProficiencySummary(profile);
  const topTab = (Object.entries(profile.tabVisits) as Array<[NavTab, number]>).sort(
    (a, b) => b[1] - a[1]
  )[0]?.[0];

  switch (hintId) {
    case 'quick_search':
      return {
        title: 'جستجو و فرمان فوری',
        tip:
          level === 'pro'
            ? 'پرش مستقیم بین اسناد، فاکتورها، کدینگ حساب و دستورات سریع.'
            : 'با یک کلیک در کل فاکتورها، اسناد و کالاها جستجو کنید.',
        shortcut: 'Ctrl+K',
      };
    case 'theme_cycle':
      return {
        title: 'تغییر سریع پوسته',
        tip:
          profile.customizedCount > 0
            ? 'تغییر بین روز، شب و شیشه‌ای؛ نورپردازی پس‌زمینه در استودیو قابل تنظیم است.'
            : 'بین حالت روز روشن، شب تیره و شیشه‌ای اورا جابه‌جا شوید.',
      };
    case 'tools_menu':
      return {
        title: 'جعبه ابزار سریع',
        tip: 'ماشین‌حساب مالی، تراکم جدول، ماشین زمان اسنپ‌شات، لاگ ممیزی و تور راهنما.',
        shortcut: 'Alt+P',
      };
    case 'customize_studio':
      return {
        title: 'استودیوی شخصی‌سازی زنده',
        tip:
          profile.customizedCount >= 3
            ? 'تنظیم مستقل ابعاد موبایل، تبلت و دسکتاپ، آیکون هر تب و نوار نرخ ارز.'
            : 'رنگ، هدر، نوار ناوبری پایین، آیکون تب‌ها و کارت‌ها را زنده تغییر دهید.',
      };
    case 'cloud_sync':
      return {
        title: 'همگام‌سازی و پایگاه داده زنده',
        tip: 'وضعیت اتصال بین دستگاه‌ها، بکاپ رمزگذاری‌شده AES-256 و سوئیچ نقش کاربری.',
      };
    case 'ai_assistant':
      return {
        title: 'دستیار هوشمند حسابداری',
        tip:
          profile.aiQueriesCount >= 3
            ? `آماده اجرای فرمان صوتی، تحلیل تصویر و تنظیم ظاهر${topTab ? ` (${TAB_PERSIAN_NAMES[topTab] ?? ''})` : ''}.`
            : 'پرسش مالی، صدور فاکتور با صدا، خواندن عکس قبض یا تغییر چیدمان با فارسی ساده.',
        shortcut: 'Ctrl+J',
      };
    case 'nav_invoices':
      return {
        title: 'مدیریت فروش و فاکتور',
        tip: 'صدور فاکتور رسمی/پیش‌فاکتور، کسر خودکار FIFO و تسویه نقد/چک.',
      };
    case 'nav_inventory':
      return {
        title: 'انبارداری FIFO و کاردکس',
        tip: 'کنترل موجودی لحظه‌ای، انبارگردانی و هشدار نقطه سفارش کالا.',
      };
    case 'nav_ledger':
      return {
        title: 'دفاتر و اسناد روزنامه',
        tip: 'ثبت سند دوبل تراز، قطعی‌سازی اسناد و بررسی گردش سرفصل‌ها.',
      };
    case 'nav_assets':
      return {
        title: 'خزانه، چک‌ها و دارایی',
        tip: 'مدیریت چک‌های صیادی، تطبیق بانکی و ثبت دریافت/پرداخت.',
      };
    case 'nav_parties':
      return {
        title: 'طرف‌حساب‌ها و مانده‌گیری',
        tip: 'مانده بدهکاران/بستانکاران، اعتبار مشتریان و گزارش ریزحساب.',
      };
    case 'nav_reports':
      return {
        title: 'گزارش‌های مالی و تراز',
        tip: 'تراز آزمایشی، سود و زیان، جریان نقدی و صورت مالی پایان دوره.',
      };
    default:
      return {
        title: 'نمای کلی و داشبورد',
        tip: 'خلاصه نقدینگی، هشدارهای ریسک و تقویم سررسید چک‌ها.',
      };
  }
}
