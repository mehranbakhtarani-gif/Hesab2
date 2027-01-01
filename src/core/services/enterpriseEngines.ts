import {
  AccountNode,
  AutoAccountMapping,
  BankLoanRecord,
  BomFormulaRecord,
  ChequeItem,
  CostCenterRecord,
  CurrencyUnit,
  DyeLotRecord,
  EmployeeRecord,
  FifoCostLayer,
  FixedAsset,
  ImportDossier,
  InstallmentPlanRecord,
  InventoryItem,
  InvoiceRecord,
  JournalEntry,
  LocalAiModelConfig,
  NavTab,
  PartyRecord,
  PettyCashFund,
  PriceTierKey,
  RbacOperatorRecord,
  RecurringVoucherRule,
  SubcontractJob,
  ThemeMode,
  TrialBalanceRow,
  UserRole,
  VoucherTemplateRecord,
  WarehouseSlipRecord,
} from '../domain/types';
import {
  computeLiveTrialBalance,
  DEFAULT_PAYROLL_STATUTORY_1404,
  type PayrollStatutoryTable,
} from '../domain/accountingCore';
import {
  normalizeShamsiDatePadded,
  resolveAccountCode,
} from '../domain/accountingPrimitives';
import {
  formatCompactRial,
  formatMoney,
  getTodayShamsi,
  isDateInShamsiRange,
  normalizeDigitsToAscii,
  normalizeFuzzyText,
  RBAC_ROLE_PRESETS,
  toPersianDigits,
} from '../domain/accountingData';

export const ROLE_ALLOWED_TABS: Record<UserRole, NavTab[]> = {
  chief_accountant: [
    'overview',
    'ledger',
    'invoices',
    'inventory',
    'assets',
    'parties',
    'reports',
    'accounts',
    'currencies',
    'audit',
    'commercial',
    'corporate',
    'finance-ops',
    'warehouse-crm',
    'studio',
    'enterprise-suite',
    'settings',
  ],
  cfo: [
    'overview',
    'ledger',
    'invoices',
    'inventory',
    'assets',
    'parties',
    'reports',
    'accounts',
    'currencies',
    'audit',
    'commercial',
    'corporate',
    'finance-ops',
    'warehouse-crm',
    'studio',
    'enterprise-suite',
    'settings',
  ],
  warehouse: [
    'overview',
    'inventory',
    'invoices',
    'warehouse-crm',
    'parties',
    'reports',
    'settings',
  ],
  auditor: [
    'overview',
    'ledger',
    'reports',
    'audit',
    'accounts',
    'invoices',
    'parties',
    'settings',
  ],
};

export function isTabAllowedForRole(
  tab: NavTab,
  role: UserRole,
  showAllModules?: boolean
): boolean {
  if (showAllModules) return true;
  return ROLE_ALLOWED_TABS[role].includes(tab);
}

/* ============================================================================
 * UI THEME PRESETS & NAV LABELS (Exact parity with billion-stable-2)
 * ============================================================================ */

export interface UiAccentPresetItem {
  id: string;
  label: string;
  primaryHex: string;
  darkPrimaryHex: string;
  swatchClass: string;
}

export const UI_ACCENT_PRESETS: UiAccentPresetItem[] = [
  {
    id: 'aura-luminous',
    label: 'اورا لومینوس (نیلی و فیروزه‌ای)',
    primaryHex: '#3525CD',
    darkPrimaryHex: '#6760FD',
    swatchClass: 'bg-[#4F46E5]',
  },
  {
    id: 'billion-crimson',
    label: 'زرشکی کلاسیک بیلیون حساب',
    primaryHex: '#B50C08',
    darkPrimaryHex: '#D92D20',
    swatchClass: 'bg-[#B50C08]',
  },
  {
    id: 'apex-indigo',
    label: 'نیلی کلاسیک Billion.co',
    primaryHex: '#4F46E5',
    darkPrimaryHex: '#6366F1',
    swatchClass: 'bg-indigo-600',
  },
  {
    id: 'emerald-treasury',
    label: 'زمردی خزانه‌داری',
    primaryHex: '#0F766E',
    darkPrimaryHex: '#14B8A6',
    swatchClass: 'bg-teal-700',
  },
  {
    id: 'royal-sapphire',
    label: 'لاجوردی بانکی',
    primaryHex: '#2563EB',
    darkPrimaryHex: '#3B82F6',
    swatchClass: 'bg-blue-600',
  },
  {
    id: 'executive-amber',
    label: 'کهربایی اجرایی',
    primaryHex: '#B45309',
    darkPrimaryHex: '#D97706',
    swatchClass: 'bg-amber-700',
  },
];

export const PRICE_TIER_LABELS: Record<PriceTierKey, string> = {
  wholesale: 'قیمت عمده (پایه)',
  partner: 'قیمت همکاری / بنکداری',
  retail: 'قیمت مصرف‌کننده',
  vip: 'قیمت مشتریان ویژه (VIP)',
};

export const PRIMARY_NAV_ITEMS: { id: NavTab; label: string; icon: string }[] = [
  { id: 'overview', label: 'داشبورد', icon: 'dashboard' },
  { id: 'parties', label: 'طرف حساب‌ها', icon: 'groups' },
  { id: 'inventory', label: 'انبار و کالا', icon: 'inventory_2' },
  { id: 'invoices', label: 'کالا و فاکتورها', icon: 'point_of_sale' },
  { id: 'assets', label: 'امور مالی', icon: 'account_balance_wallet' },
  { id: 'ledger', label: 'عملیات حسابداری', icon: 'receipt_long' },
  { id: 'reports', label: 'گزارشات', icon: 'analytics' },
];

export const SECONDARY_NAV_ITEMS: { id: NavTab; label: string; icon: string; desc: string }[] = [
  { id: 'accounts', label: 'کدینگ حساب‌ها (کل و معین)', icon: 'account_tree', desc: 'درختواره گروه، کل و معین اشخاص' },
  { id: 'currencies', label: 'ارز و تسعیر', icon: 'currency_exchange', desc: 'نرخ لحظه‌ای و تسعیر پایان دوره' },
  { id: 'audit', label: 'حسابرسی و کنترل', icon: 'verified_user', desc: '۱۲ کنترل هوشمند ممیزی و مرتب‌سازی' },
  { id: 'commercial', label: 'بازرگانی و واردات', icon: 'directions_boat', desc: 'پرونده کوتاژ، ترخیص و کارمزدی' },
  { id: 'corporate', label: 'حقوق و دارایی ثابت', icon: 'badge', desc: 'فیش حقوقی، مراکز هزینه و دارایی ثابت' },
  { id: 'finance-ops', label: 'عملیات خزانه و وام', icon: 'account_balance', desc: 'تنخواه، اسناد تکرارشونده، وام و سال مالی' },
  { id: 'warehouse-crm', label: 'تولید، لات رنگ و اقساط', icon: 'precision_manufacturing', desc: 'لات رنگرزی، حواله انبار، فرمول BOM و اقساط' },
  { id: 'studio', label: 'استودیو سربرگ و چاپ', icon: 'palette', desc: 'سربرگ اختصاصی، لوگو و طراحی برگه چاپ' },
  { id: 'enterprise-suite', label: 'پیمانکاری، کارتابل و پیامک', icon: 'apps', desc: 'پیمانکاری، سفارش فروش، امانی، انبارگردانی، کدینگ ۳سطحی، سفته، سخت‌افزار و پیامک واقعی' },
  { id: 'settings', label: 'تنظیمات و امکانات', icon: 'settings', desc: 'مشخصات مجموعه، سال مالی، بکاپ محلی، همگام‌سازی ۳ دستگاه' },
];

/* ============================================================================
 * WEB AUDIO SOUND FEEDBACK (Zero external files needed)
 * ============================================================================ */

let sharedAudioCtx: AudioContext | null = null;
let lastAudioCueAt = 0;

function getSharedAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) return null;
  if (!sharedAudioCtx || sharedAudioCtx.state === 'closed') {
    sharedAudioCtx = new AudioCtx();
  }
  if (sharedAudioCtx.state === 'suspended') {
    void sharedAudioCtx.resume().catch(() => {
      // Ignore autoplay resume blocks
    });
  }
  return sharedAudioCtx;
}

export function playAudioCue(
  kind: 'success' | 'click' | 'warning' | 'settle' | 'error' | 'nav',
  enabled = true
): void {
  if (!enabled || typeof window === 'undefined') return;
  const nowMs = Date.now();
  if (nowMs - lastAudioCueAt < 55) return;
  lastAudioCueAt = nowMs;
  try {
    const ctx = getSharedAudioContext();
    if (!ctx) return;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.connect(gain);
    gain.connect(ctx.destination);

    const now = ctx.currentTime;
    if (kind === 'success') {
      osc.type = 'sine';
      osc.frequency.setValueAtTime(587.33, now);
      osc.frequency.exponentialRampToValueAtTime(880, now + 0.12);
      gain.gain.setValueAtTime(0.05, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
      osc.start(now);
      osc.stop(now + 0.19);
    } else if (kind === 'settle') {
      osc.type = 'sine';
      osc.frequency.setValueAtTime(523.25, now);
      osc.frequency.setValueAtTime(659.25, now + 0.06);
      osc.frequency.exponentialRampToValueAtTime(1046.5, now + 0.16);
      gain.gain.setValueAtTime(0.045, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.28);
      osc.start(now);
      osc.stop(now + 0.29);
    } else if (kind === 'error') {
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(210, now);
      osc.frequency.exponentialRampToValueAtTime(145, now + 0.18);
      gain.gain.setValueAtTime(0.04, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
      osc.start(now);
      osc.stop(now + 0.23);
    } else if (kind === 'warning') {
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(340, now);
      osc.frequency.exponentialRampToValueAtTime(240, now + 0.14);
      gain.gain.setValueAtTime(0.06, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
      osc.start(now);
      osc.stop(now + 0.19);
    } else if (kind === 'nav') {
      osc.type = 'sine';
      osc.frequency.setValueAtTime(520, now);
      gain.gain.setValueAtTime(0.016, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.045);
      osc.start(now);
      osc.stop(now + 0.05);
    } else {
      osc.type = 'sine';
      osc.frequency.setValueAtTime(660, now);
      gain.gain.setValueAtTime(0.025, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.06);
      osc.start(now);
      osc.stop(now + 0.07);
    }
  } catch {
    // Ignore audio context autoplay blocks
  }
}

/* ============================================================================
 * SEED DATASETS FOR NEW MODULES (Parties, Accounts, Corporate, Commercial)
 * ============================================================================ */

export const INITIAL_PARTIES: PartyRecord[] = [
  {
    id: 'p-1',
    code: 'C-1042',
    name: 'مجتمع صنعتی کاوه',
    partyType: 'customer',
    nationalId: '10103847192',
    economicCode: '411138471920',
    phone: '09123184590',
    email: 'finance@kaveh-ind.ir',
    city: 'تهران',
    address: 'شهرک صنعتی شمس‌آباد، بلوار سرو، پلاک ۴۲',
    creditLimit: 120_000_000,
    priceTier: 'wholesale',
    discountPct: 2,
    openingBalance: 0,
    status: 'فعال',
  },
  {
    id: 'p-2',
    code: 'C-1088',
    name: 'پتروشیمی پارس شرق',
    partyType: 'customer',
    nationalId: '10104920184',
    economicCode: '411149201842',
    phone: '09127458120',
    email: 'ap@parsshargh.ir',
    city: 'بندرعباس',
    address: 'منطقه ویژه اقتصادی خلیج فارس، فاز ۲',
    creditLimit: 250_000_000,
    priceTier: 'vip',
    discountPct: 4,
    openingBalance: 0,
    status: 'فعال',
  },
  {
    id: 'p-3',
    code: 'S-2015',
    name: 'تامین‌کننده آسیا تجارت',
    partyType: 'vendor',
    nationalId: '14008912345',
    economicCode: '411589123450',
    phone: '09128904321',
    email: 'billing@asiatrade.ae',
    city: 'دبی / بندرعباس',
    address: 'اسکله شهید رجایی، زون وارداتی ۳',
    creditLimit: 400_000_000,
    priceTier: 'wholesale',
    discountPct: 0,
    openingBalance: 0,
    status: 'فعال',
  },
  {
    id: 'p-4',
    code: 'C-1102',
    name: 'فولاد گستر سپاهان',
    partyType: 'both',
    nationalId: '10260481923',
    economicCode: '411304819231',
    phone: '09132091842',
    email: 'info@sepahansteel.ir',
    city: 'اصفهان',
    address: 'کیلومتر ۱۲ جاده ذوب‌آهن، مجتمع صنعتی فولاد',
    creditLimit: 300_000_000,
    priceTier: 'partner',
    discountPct: 5,
    openingBalance: 0,
    status: 'فعال',
  },
  {
    id: 'p-5',
    code: 'C-1140',
    name: 'شرکت نساجی زرین‌بافت یزد',
    partyType: 'customer',
    nationalId: '10860192837',
    economicCode: '411401928374',
    phone: '09153219876',
    email: 'orders@zarinbaft.ir',
    city: 'یزد',
    address: 'شهرک صنعتی یزد، فاز نساجی، کوچه امید',
    creditLimit: 50_000_000,
    priceTier: 'wholesale',
    discountPct: 3,
    openingBalance: 0,
    status: 'اعتبار محدود',
  },
  {
    id: 'p-6',
    code: 'C-1094',
    name: 'پخش سراسری البرز',
    partyType: 'customer',
    nationalId: '10105508743',
    economicCode: '411155087432',
    phone: '09125508743',
    email: 'accounts@alborzpakhsh.ir',
    city: 'کرج',
    address: 'منطقه صنعتی سیمین‌دشت، خیابان نهم',
    creditLimit: 80_000_000,
    priceTier: 'retail',
    discountPct: 0,
    openingBalance: 0,
    status: 'فعال',
  },
  {
    id: 'p-7',
    code: 'B-3001',
    name: 'دفتر کارگزاری تجاری مهرداد رادمهر',
    partyType: 'broker',
    nationalId: '0079182736',
    economicCode: '411191827361',
    phone: '09121948572',
    email: 'broker.radmehr@billionhesab.ir',
    city: 'تهران',
    address: 'بازار بزرگ تهران، سرای امیر، حجره ۱۸',
    creditLimit: 0,
    priceTier: 'wholesale',
    discountPct: 0,
    commissionRate: 1.5,
    openingBalance: 0,
    status: 'فعال',
  },
];

export const INITIAL_ACCOUNTS: AccountNode[] = [
  { code: '1', title: 'دارایی‌های جاری', level: 'group', group: 'دارایی', normalSide: 'بد' },
  { code: '101', title: 'وجوه نقد و تنخواه‌گردان', level: 'kol', parentCode: '1', group: 'دارایی', normalSide: 'بد' },
  { code: '10101', title: 'صندوق مرکزی', level: 'moein', parentCode: '101', group: 'دارایی', normalSide: 'بد' },
  { code: '10102', title: 'تنخواه‌گردان عملیات', level: 'moein', parentCode: '101', group: 'دارایی', normalSide: 'بد' },
  { code: '102', title: 'بانک‌ها و سپرده‌ها', level: 'kol', parentCode: '1', group: 'دارایی', normalSide: 'بد' },
  { code: '10201', title: 'بانک ملت — جاری ۲۴۸۹', level: 'moein', parentCode: '102', group: 'دارایی', normalSide: 'بد' },
  { code: '10202', title: 'کارتخوان (POS) و درگاه بانکی', level: 'moein', parentCode: '102', group: 'دارایی', normalSide: 'بد' },
  { code: '103', title: 'اسناد دریافتنی تجاری', level: 'kol', parentCode: '1', group: 'دارایی', normalSide: 'بد', requiresParty: true },
  { code: '10301', title: 'اسناد دریافتنی (چک صیادی نزد صندوق)', level: 'moein', parentCode: '103', group: 'دارایی', normalSide: 'بد', requiresParty: true },
  { code: '10302', title: 'اسناد دریافتنی در جریان وصول', level: 'moein', parentCode: '103', group: 'دارایی', normalSide: 'بد', requiresParty: true },
  { code: '10303', title: 'اسناد دریافتنی تضمینی', level: 'moein', parentCode: '103', group: 'دارایی', normalSide: 'بد', requiresParty: true },
  { code: '104', title: 'دریافتنی‌های تجاری و پیش‌پرداخت‌ها', level: 'kol', parentCode: '1', group: 'دارایی', normalSide: 'بد', requiresParty: true },
  { code: '10401', title: 'حساب‌های دریافتنی تجاری', level: 'moein', parentCode: '104', group: 'دارایی', normalSide: 'بد', requiresParty: true },
  { code: '10402', title: 'پیش‌پرداخت به تامین‌کنندگان و پیمانکاران', level: 'moein', parentCode: '104', group: 'دارایی', normalSide: 'بد', requiresParty: true },
  { code: '10403', title: 'مساعده و وام کارکنان', level: 'moein', parentCode: '104', group: 'دارایی', normalSide: 'بد', requiresParty: true },
  { code: '10405', title: 'مالیات بر ارزش افزوده خرید (اعتبار مالیاتی)', level: 'moein', parentCode: '104', group: 'دارایی', normalSide: 'بد' },
  { code: '10406', title: 'سپرده بیمه نزد کارفرما', level: 'moein', parentCode: '104', group: 'دارایی', normalSide: 'بد', requiresParty: true },
  { code: '10407', title: 'سپرده حسن انجام کار نزد کارفرما', level: 'moein', parentCode: '104', group: 'دارایی', normalSide: 'بد', requiresParty: true },
  { code: '105', title: 'موجودی کالا و مواد', level: 'kol', parentCode: '1', group: 'دارایی', normalSide: 'بد' },
  { code: '10501', title: 'موجودی کالا (انبار مرکزی FIFO)', level: 'moein', parentCode: '105', group: 'دارایی', normalSide: 'بد' },
  { code: '10502', title: 'کالای در راه و سفارشات وارداتی', level: 'moein', parentCode: '105', group: 'دارایی', normalSide: 'بد' },
  { code: '10503', title: 'موجودی مواد اولیه تولید', level: 'moein', parentCode: '105', group: 'دارایی', normalSide: 'بد' },
  { code: '10504', title: 'موجودی کالای ساخته‌شده', level: 'moein', parentCode: '105', group: 'دارایی', normalSide: 'بد' },
  { code: '10505', title: 'موجودی کالای در جریان ساخت (WIP)', level: 'moein', parentCode: '105', group: 'دارایی', normalSide: 'بد' },
  { code: '106', title: 'دارایی‌های ثابت (حساب کنترلی)', level: 'kol', parentCode: '2', group: 'دارایی', normalSide: 'بد' },
  { code: '10601', title: 'بهای تمام‌شده دارایی‌های ثابت مشهود', level: 'moein', parentCode: '106', group: 'دارایی', normalSide: 'بد' },
  { code: '10602', title: 'استهلاک انباشته دارایی‌ها (واگذاری)', level: 'moein', parentCode: '106', group: 'دارایی', normalSide: 'بس' },
  { code: '2', title: 'دارایی‌های غیرجاری', level: 'group', group: 'دارایی', normalSide: 'بد' },
  { code: '201', title: 'دارایی‌های ثابت مشهود', level: 'kol', parentCode: '2', group: 'دارایی', normalSide: 'بد' },
  { code: '20101', title: 'ماشین‌آلات، سوله و ناوگان', level: 'moein', parentCode: '201', group: 'دارایی', normalSide: 'بد' },
  { code: '20199', title: 'استهلاک انباشته دارایی‌های ثابت', level: 'moein', parentCode: '201', group: 'دارایی', normalSide: 'بس' },
  { code: '3', title: 'بدهی‌های جاری و غیرجاری', level: 'group', group: 'بدهی', normalSide: 'بس' },
  { code: '301', title: 'پرداختنی‌های تجاری', level: 'kol', parentCode: '3', group: 'بدهی', normalSide: 'بس', requiresParty: true },
  { code: '30101', title: 'حساب‌های پرداختنی تجاری', level: 'moein', parentCode: '301', group: 'بدهی', normalSide: 'بس', requiresParty: true },
  { code: '30102', title: 'حساب واسط هزینه‌های جانبی خرید (کرایه، گمرک، بیمه)', level: 'moein', parentCode: '301', group: 'بدهی', normalSide: 'بس' },
  { code: '302', title: 'اسناد پرداختنی و چک‌ها', level: 'kol', parentCode: '3', group: 'بدهی', normalSide: 'بس', requiresParty: true },
  { code: '30201', title: 'اسناد پرداختنی (چک‌های صیادی)', level: 'moein', parentCode: '302', group: 'بدهی', normalSide: 'بس', requiresParty: true },
  { code: '303', title: 'تسهیلات مالی دریافتی', level: 'kol', parentCode: '3', group: 'بدهی', normalSide: 'بس' },
  { code: '30301', title: 'تسهیلات و وام‌های بانکی پرداختنی', level: 'moein', parentCode: '303', group: 'بدهی', normalSide: 'بس' },
  { code: '304', title: 'مالیات و ذخایر قانونی', level: 'kol', parentCode: '3', group: 'بدهی', normalSide: 'بس' },
  { code: '30401', title: 'مالیات بر ارزش افزوده فروش (۱۰٪)', level: 'moein', parentCode: '304', group: 'بدهی', normalSide: 'بس' },
  { code: '30402', title: 'سپرده حسن انجام کار پیمانکاری', level: 'moein', parentCode: '304', group: 'بدهی', normalSide: 'بس', requiresParty: true },
  { code: '305', title: 'سایر پرداختنی‌های پرسنلی و دولتی', level: 'kol', parentCode: '3', group: 'بدهی', normalSide: 'بس' },
  { code: '30501', title: 'حقوق و دستمزد پرداختنی پرسنل', level: 'moein', parentCode: '305', group: 'بدهی', normalSide: 'بس', requiresParty: true },
  { code: '30502', title: 'سازمان تامین اجتماعی پرداختنی (۳۰٪)', level: 'moein', parentCode: '305', group: 'بدهی', normalSide: 'بس' },
  { code: '30503', title: 'مالیات حقوق پرداختنی (TTMS)', level: 'moein', parentCode: '305', group: 'بدهی', normalSide: 'بس' },
  { code: '306', title: 'پیش‌دریافت‌ها', level: 'kol', parentCode: '3', group: 'بدهی', normalSide: 'بس', requiresParty: true },
  { code: '30601', title: 'پیش‌دریافت از مشتریان و کارفرمایان', level: 'moein', parentCode: '306', group: 'بدهی', normalSide: 'بس', requiresParty: true },
  { code: '5', title: 'حقوق صاحبان سهام', level: 'group', group: 'سرمایه', normalSide: 'بس' },
  { code: '501', title: 'سرمایه ثبت‌شده و اندوخته‌ها', level: 'kol', parentCode: '5', group: 'سرمایه', normalSide: 'بس' },
  { code: '50101', title: 'سرمایه ثبت‌شده و اندوخته', level: 'moein', parentCode: '501', group: 'سرمایه', normalSide: 'بس' },
  { code: '50102', title: 'سود و زیان انباشته دوره جاری', level: 'moein', parentCode: '501', group: 'سرمایه', normalSide: 'بس' },
  { code: '50103', title: 'مازاد تجدید ارزیابی دارایی‌ها', level: 'moein', parentCode: '501', group: 'سرمایه', normalSide: 'بس' },
  { code: '6', title: 'درآمدهای عملیاتی و غیرعملیاتی', level: 'group', group: 'درآمد', normalSide: 'بس' },
  { code: '601', title: 'فروش کالا و خدمات', level: 'kol', parentCode: '6', group: 'درآمد', normalSide: 'بس' },
  { code: '60101', title: 'درآمد فروش داخلی و صادراتی', level: 'moein', parentCode: '601', group: 'درآمد', normalSide: 'بس' },
  { code: '60102', title: 'برگشت از فروش و تخفیفات (کاهنده درآمد)', level: 'moein', parentCode: '601', group: 'درآمد', normalSide: 'بد' },
  { code: '60103', title: 'درآمد خدمات پیمانکاری و صورت‌وضعیت‌ها', level: 'moein', parentCode: '601', group: 'درآمد', normalSide: 'بس', requiresParty: true },
  { code: '602', title: 'سایر درآمدها', level: 'kol', parentCode: '6', group: 'درآمد', normalSide: 'بس' },
  { code: '60204', title: 'درآمد حق‌العمل‌کاری و فروش امانی', level: 'moein', parentCode: '602', group: 'درآمد', normalSide: 'بس' },
  { code: '60208', title: 'سود ناشی از فروش دارایی ثابت', level: 'moein', parentCode: '602', group: 'درآمد', normalSide: 'بس' },
  { code: '60209', title: 'مازاد و اضافی انبارگردانی', level: 'moein', parentCode: '602', group: 'درآمد', normalSide: 'بس' },
  { code: '60210', title: 'سود ناشی از تسعیر ارز', level: 'moein', parentCode: '602', group: 'درآمد', normalSide: 'بس' },
  { code: '7', title: 'بهای تمام‌شده و هزینه‌ها', level: 'group', group: 'هزینه', normalSide: 'بد' },
  { code: '701', title: 'بهای تمام‌شده کالای فروش‌رفته', level: 'kol', parentCode: '7', group: 'هزینه', normalSide: 'بد' },
  { code: '70101', title: 'بهای تمام‌شده کالای فروش‌رفته (FIFO)', level: 'moein', parentCode: '701', group: 'هزینه', normalSide: 'بد' },
  { code: '70102', title: 'بهای تمام‌شده کالای فروش‌رفته امانی', level: 'moein', parentCode: '701', group: 'هزینه', normalSide: 'بد' },
  { code: '702', title: 'هزینه‌های تولید، عمومی و بازرگانی', level: 'kol', parentCode: '7', group: 'هزینه', normalSide: 'بد' },
  { code: '70201', title: 'هزینه انرژی و برق تولید', level: 'moein', parentCode: '702', group: 'هزینه', normalSide: 'بد' },
  { code: '70202', title: 'هزینه تعمیر و نگهداری', level: 'moein', parentCode: '702', group: 'هزینه', normalSide: 'بد' },
  { code: '70203', title: 'دستمزد برون‌سپاری و حق‌العمل تولید', level: 'moein', parentCode: '702', group: 'هزینه', normalSide: 'بد' },
  { code: '70204', title: 'هزینه‌های گمرکی، ضایعات و کسری انبار', level: 'moein', parentCode: '702', group: 'هزینه', normalSide: 'بد' },
  { code: '70205', title: 'هزینه حمل و کرایه خرید و فروش', level: 'moein', parentCode: '702', group: 'هزینه', normalSide: 'بد' },
  { code: '70206', title: 'هزینه حق‌العمل فروش امانی', level: 'moein', parentCode: '702', group: 'هزینه', normalSide: 'بد' },
  { code: '70299', title: 'سربار جذب‌شده تولید (کاهنده هزینه)', level: 'moein', parentCode: '702', group: 'هزینه', normalSide: 'بس' },
  { code: '703', title: 'هزینه‌های حقوق و دستمزد', level: 'kol', parentCode: '7', group: 'هزینه', normalSide: 'بد' },
  { code: '70301', title: 'هزینه حقوق، مزایا و بیمه ۲۳٪ کارفرما', level: 'moein', parentCode: '703', group: 'هزینه', normalSide: 'بد' },
  { code: '704', title: 'هزینه‌های اداری، مالی و استهلاک', level: 'kol', parentCode: '7', group: 'هزینه', normalSide: 'بد' },
  { code: '70401', title: 'هزینه‌های اداری و اجاره', level: 'moein', parentCode: '704', group: 'هزینه', normalSide: 'بد' },
  { code: '70402', title: 'هزینه استهلاک اموال و ماشین‌آلات', level: 'moein', parentCode: '704', group: 'هزینه', normalSide: 'بد' },
  { code: '70403', title: 'هزینه پورسانت و کارگزاری فروش', level: 'moein', parentCode: '704', group: 'هزینه', normalSide: 'بد' },
  { code: '70405', title: 'هزینه سود و کارمزد بانکی و تسهیلات', level: 'moein', parentCode: '704', group: 'هزینه', normalSide: 'بد' },
  { code: '70406', title: 'هزینه تنزیل اسناد و چک‌ها', level: 'moein', parentCode: '704', group: 'هزینه', normalSide: 'بد' },
  { code: '70408', title: 'زیان ناشی از فروش یا اسقاط دارایی ثابت', level: 'moein', parentCode: '704', group: 'هزینه', normalSide: 'بد' },
  { code: '70410', title: 'زیان ناشی از تسعیر ارز', level: 'moein', parentCode: '704', group: 'هزینه', normalSide: 'بد' },
];

export const INITIAL_EMPLOYEES: EmployeeRecord[] = [
  {
    id: 'emp-1',
    personnelCode: 'P-101',
    fullName: 'مهران بختارانی',
    nationalId: '0084910293',
    department: 'مالی و حسابداری',
    roleTitle: 'حسابدار ارشد',
    baseMonthlySalaryIrr: 260_000_000,
    housingAllowanceIrr: 22_000_000,
    groceryBonusIrr: 18_000_000,
    childrenCount: 1,
    active: true,
  },
  {
    id: 'emp-2',
    personnelCode: 'P-102',
    fullName: 'سارا رادمهر',
    nationalId: '0071849201',
    department: 'مدیریت مالی',
    roleTitle: 'مدیر مالی (CFO)',
    baseMonthlySalaryIrr: 380_000_000,
    housingAllowanceIrr: 22_000_000,
    groceryBonusIrr: 18_000_000,
    childrenCount: 0,
    active: true,
  },
  {
    id: 'emp-3',
    personnelCode: 'P-103',
    fullName: 'کاوه منصوری',
    nationalId: '0452910482',
    department: 'انبار و لجستیک',
    roleTitle: 'سرپرست انبار مرکزی FIFO',
    baseMonthlySalaryIrr: 175_000_000,
    housingAllowanceIrr: 22_000_000,
    groceryBonusIrr: 18_000_000,
    childrenCount: 2,
    active: true,
  },
];

export const INITIAL_COST_CENTERS: CostCenterRecord[] = [
  { id: 'cc-1', code: 'CC-10', name: 'فروش تهران', manager: 'مهرداد رادمهر', monthlyBudgetIrr: 180_000_000, actualExpenseIrr: 142_000_000, status: 'فعال' },
  { id: 'cc-2', code: 'CC-20', name: 'انبار مرکزی FIFO', manager: 'کاوه منصوری', monthlyBudgetIrr: 220_000_000, actualExpenseIrr: 194_500_000, status: 'فعال' },
  { id: 'cc-3', code: 'CC-30', name: 'اسکله و گمرک', manager: 'رضا تهرانی', monthlyBudgetIrr: 150_000_000, actualExpenseIrr: 162_400_000, status: 'فعال' },
  { id: 'cc-4', code: 'CC-40', name: 'خزانه‌داری', manager: 'سارا رادمهر', monthlyBudgetIrr: 95_000_000, actualExpenseIrr: 68_000_000, status: 'فعال' },
];

export const INITIAL_IMPORT_DOSSIERS: ImportDossier[] = [
  {
    id: 'imp-1',
    cotageNumber: 'COT-8849201',
    supplierName: 'تامین‌کننده آسیا تجارت',
    customsOffice: 'گمرک شهید رجایی بندرعباس',
    goodsDescription: 'گرانول پتروشیمی وارداتی گرید نساجی (۲۴ تن)',
    currencyCode: 'USD',
    foreignTotal: 18_500,
    customsDutyIrr: 420_000_000,
    etaDate: '۱۴۰۴/۱۰/۰۸',
    status: 'در گمرک',
  },
  {
    id: 'imp-2',
    cotageNumber: 'COT-8851094',
    supplierName: 'Sinopec Textile HK',
    customsOffice: 'گمرک غرب تهران',
    goodsDescription: 'نخ فیلامنت پلی‌استر DTY 150/48',
    currencyCode: 'CNY',
    foreignTotal: 145_000,
    customsDutyIrr: 310_000_000,
    etaDate: '۱۴۰۴/۱۰/۱۸',
    status: 'در مسیر دریایی',
  },
];

export const INITIAL_SUBCONTRACT_JOBS: SubcontractJob[] = [
  {
    id: 'sub-1',
    orderNumber: 'SUB-1404-091',
    contractorName: 'کارخانه رنگرزی سپهر یزد',
    processType: 'رنگرزی',
    inputWeightKg: 1_800,
    outputWeightKg: 1_745,
    wagePerKgIrr: 42_000,
    dueDate: '۱۴۰۴/۱۰/۰۴',
    status: 'در حال تولید',
  },
  {
    id: 'sub-2',
    orderNumber: 'SUB-1404-088',
    contractorName: 'بافندگی اطلس اصفهان',
    processType: 'بافندگی',
    inputWeightKg: 950,
    outputWeightKg: 940,
    wagePerKgIrr: 68_000,
    dueDate: '۱۴۰۴/۰۹/۲۷',
    status: 'تکمیل‌شده',
  },
];

export const INITIAL_OPERATORS: RbacOperatorRecord[] = [
  {
    id: 'op-1',
    fullName: 'مهران بختارانی',
    email: 'm.bakhtarani@billionhesab.ir',
    role: 'chief_accountant',
    active: true,
    permissions: { ...RBAC_ROLE_PRESETS.chief_accountant },
  },
  {
    id: 'op-2',
    fullName: 'سارا رادمهر',
    email: 's.radmehr@billionhesab.ir',
    role: 'cfo',
    active: true,
    permissions: { ...RBAC_ROLE_PRESETS.cfo },
  },
  {
    id: 'op-3',
    fullName: 'کاوه منصوری',
    email: 'k.mansouri@billionhesab.ir',
    role: 'warehouse',
    active: true,
    permissions: { ...RBAC_ROLE_PRESETS.warehouse },
  },
];

/* ============================================================================
 * PAYROLL & IRANIAN STATUTORY EXPORTS (Tamin DSK, TTMS Salary Tax, Tax Ledger JSON)
 * ============================================================================ */

export const PAYROLL_STATUTORY_TABLES: Record<number, PayrollStatutoryTable> = {
  1404: DEFAULT_PAYROLL_STATUTORY_1404,
};

export function resolvePayrollStatutoryTable(
  year?: number,
  override?: PayrollStatutoryTable,
  overridesByYear?: Record<string, Partial<PayrollStatutoryTable>>
): PayrollStatutoryTable {
  if (override) return override;
  const base =
    (year && PAYROLL_STATUTORY_TABLES[year]) || DEFAULT_PAYROLL_STATUTORY_1404;
  if (year && overridesByYear) {
    const yearOverride = overridesByYear[String(year)];
    if (yearOverride) {
      return {
        ...base,
        ...yearOverride,
        taxBrackets:
          yearOverride.taxBrackets && yearOverride.taxBrackets.length > 0
            ? yearOverride.taxBrackets
            : base.taxBrackets,
      };
    }
  }
  return base;
}

export function calculateIranPayrollItem(
  emp: EmployeeRecord,
  options?: {
    statutoryYear?: number;
    statutoryTable?: PayrollStatutoryTable;
    excludeHousingFromInsurance?: boolean;
    excludeGroceryFromInsurance?: boolean;
  }
): {
  grossPayIrr: number;
  insurableEarningsIrr: number;
  nonInsurableBenefitsIrr: number;
  employeeInsuranceIrr: number;
  employerInsuranceIrr: number;
  taxableIncomeIrr: number;
  incomeTaxIrr: number;
  netPayIrr: number;
} {
  const table = resolvePayrollStatutoryTable(options?.statutoryYear, options?.statutoryTable);
  const hourlyRate = emp.baseMonthlySalaryIrr / Math.max(1, table.monthlyWorkHours);
  const overtimePay = Math.round((emp.overtimeHours ?? 0) * hourlyRate * table.overtimeMultiplier);
  const absenceDeduction = Math.round(
    (emp.absenceDays ?? 0) * (emp.baseMonthlySalaryIrr / Math.max(1, table.monthlyAbsenceDivisor))
  );
  const childBenefit = emp.childrenCount * table.childAllowancePerChildIrr;
  const otherBenefits = Math.round(emp.otherBenefitsIrr ?? 0);
  const grossPayIrr = Math.max(
    0,
    Math.round(
      emp.baseMonthlySalaryIrr +
        emp.housingAllowanceIrr +
        emp.groceryBonusIrr +
        childBenefit +
        overtimePay +
        otherBenefits -
        absenceDeduction
    )
  );
  // Child allowance is non-insurable by law; housing/grocery can be excluded via options when applicable
  const nonInsurableBenefitsIrr =
    childBenefit +
    (options?.excludeHousingFromInsurance ? emp.housingAllowanceIrr : 0) +
    (options?.excludeGroceryFromInsurance ? emp.groceryBonusIrr : 0);
  const insurableEarningsIrr = Math.max(0, grossPayIrr - nonInsurableBenefitsIrr);
  const insurableBase = Math.min(insurableEarningsIrr, table.monthlyInsuranceCeilingIrr);
  const employeeInsuranceIrr = Math.round(insurableBase * table.employeeInsuranceRate);
  const employerInsuranceIrr = Math.round(insurableBase * table.employerInsuranceRate);
  const taxableIncomeIrr = Math.max(0, grossPayIrr - employeeInsuranceIrr);

  const computeProgressive = (amount: number): number => {
    let prev = 0;
    let rawTax = 0;
    for (const b of table.taxBrackets) {
      if (amount <= prev) break;
      const cap = b.upToIrr ?? Number.POSITIVE_INFINITY;
      const slice = Math.min(amount, cap) - prev;
      if (slice > 0) rawTax += slice * b.rate;
      prev = cap;
    }
    return Math.round(rawTax);
  };

  // Match buildPayrollRunJournal 1-to-1: apply progressive brackets even when taxExemptionOverrideIrr is specified
  const incomeTaxIrr =
    emp.taxExemptionOverrideIrr !== undefined
      ? computeProgressive(Math.max(0, taxableIncomeIrr - emp.taxExemptionOverrideIrr))
      : computeProgressive(taxableIncomeIrr);

  const loanAdvance = Math.round(
    (emp.loanInstallmentDeductionIrr ?? 0) + (emp.advanceDeductionIrr ?? 0)
  );
  const netPayIrr = Math.max(0, grossPayIrr - employeeInsuranceIrr - incomeTaxIrr - loanAdvance);
  return {
    grossPayIrr,
    insurableEarningsIrr,
    nonInsurableBenefitsIrr,
    employeeInsuranceIrr,
    employerInsuranceIrr,
    taxableIncomeIrr,
    incomeTaxIrr,
    netPayIrr,
  };
}

/* ============================================================================
 * ADVANCED ACCOUNTING REPORT BUILDERS
 * ============================================================================ */

export interface PartyBalanceSummary {
  party: PartyRecord;
  totalSalesIrr: number;
  totalPurchasesIrr: number;
  openReceivableIrr: number;
  openPayableIrr: number;
  journalDeltaIrr: number; // manual/treasury journal entries on 10401/30101 (excluding sale/purchase auto-vouchers)
  netBalanceIrr: number; // positive = debtor (بدهکار), negative = creditor (بستانکار)
  overCreditLimit: boolean;
  invoiceCount: number;
}

export type PartySummary = PartyBalanceSummary;

export function computePartySummaries(
  parties: PartyRecord[],
  invoices: InvoiceRecord[],
  journals: JournalEntry[] = []
): PartyBalanceSummary[] {
  const manualJournalLines: Array<{ partyNameNorm: string; accountCode: string; delta: number }> = [];
  for (const j of journals) {
    if (j.status === 'پیش‌نویس') continue;
    if (j.voucherType === 'فروش' || j.voucherType === 'خرید') continue;
    if (Array.isArray(j.lineItems) && j.lineItems.length > 0) {
      for (const line of j.lineItems) {
        const code = normalizeDigitsToAscii(line.accountCode || '').trim();
        if (code !== '10401' && code !== '30101') continue;
        const pNorm = normalizeFuzzyText(line.partyName || j.partyName || '');
        if (!pNorm) continue;
        manualJournalLines.push({
          partyNameNorm: pNorm,
          accountCode: code,
          delta: Math.round(Number(line.debit) || 0) - Math.round(Number(line.credit) || 0),
        });
      }
    } else {
      const code = normalizeDigitsToAscii(j.accountCode || '').trim();
      if (code !== '10401' && code !== '30101') continue;
      const pNorm = normalizeFuzzyText(j.partyName || '');
      if (!pNorm) continue;
      manualJournalLines.push({
        partyNameNorm: pNorm,
        accountCode: code,
        delta: Math.round(Number(j.debit) || 0) - Math.round(Number(j.credit) || 0),
      });
    }
  }

  return parties.map((party) => {
    const partyNameNorm = normalizeFuzzyText(party.name);
    const partyCodeNorm = normalizeDigitsToAscii(party.code || '').trim().toLowerCase();
    const matched = invoices.filter((inv) => {
      if (inv.status === 'ابطال‌شده') return false;
      const invCode = normalizeDigitsToAscii(inv.partyCode || '').trim().toLowerCase();
      if (partyCodeNorm && invCode && invCode === partyCodeNorm) return true;
      return Boolean(partyNameNorm && normalizeFuzzyText(inv.partyName) === partyNameNorm);
    });
    let totalSalesIrr = 0;
    let totalPurchasesIrr = 0;
    let openReceivableIrr = 0;
    let openPayableIrr = 0;

    for (const inv of matched) {
      if (inv.invoiceType === 'sale') {
        totalSalesIrr += inv.amount;
        openReceivableIrr += inv.creditAmount;
      } else if (inv.invoiceType === 'purchase') {
        totalPurchasesIrr += inv.amount;
        openPayableIrr += inv.creditAmount;
      } else if (inv.invoiceType === 'sale_return') {
        openReceivableIrr -= inv.amount;
      } else if (inv.invoiceType === 'purchase_return') {
        openPayableIrr -= inv.amount;
      }
    }

    let journalDeltaIrr = 0;
    if (partyNameNorm) {
      for (const ml of manualJournalLines) {
        if (ml.partyNameNorm === partyNameNorm) {
          journalDeltaIrr += ml.delta;
        }
      }
    }

    const netBalanceIrr = party.openingBalance + openReceivableIrr - openPayableIrr + journalDeltaIrr;
    const overCreditLimit = party.creditLimit > 0 && netBalanceIrr > party.creditLimit;

    return {
      party,
      totalSalesIrr,
      totalPurchasesIrr,
      openReceivableIrr,
      openPayableIrr,
      journalDeltaIrr,
      netBalanceIrr,
      overCreditLimit,
      invoiceCount: matched.length,
    };
  });
}

export interface MoroorRow {
  code: string;
  title: string;
  level: 'group' | 'kol' | 'moein' | 'tafsili';
  group: string;
  openingDebit: number;
  openingCredit: number;
  turnoverDebit: number;
  turnoverCredit: number;
  closingDebit: number;
  closingCredit: number;
}

export function computeAccountReview(
  accounts: AccountNode[],
  trialRows: TrialBalanceRow[],
  level: 'group' | 'kol' | 'moein' | 'tafsili',
  parentCode?: string
): MoroorRow[] {
  const rowMap = new Map<string, TrialBalanceRow>();
  for (const r of trialRows) {
    rowMap.set(r.code, r);
  }

  const targetNodes = accounts.filter((a) => {
    if (a.level !== level) return false;
    if (parentCode && a.parentCode !== parentCode) return false;
    return true;
  });

  return targetNodes.map((node) => {
    // Sum all trial rows whose code starts with node.code
    let openingDebit = 0;
    let openingCredit = 0;
    let turnoverDebit = 0;
    let turnoverCredit = 0;
    let closingDebit = 0;
    let closingCredit = 0;

    for (const r of trialRows) {
      if (r.code.startsWith(node.code)) {
        openingDebit += r.openingDebit;
        openingCredit += r.openingCredit;
        turnoverDebit += r.turnoverDebit;
        turnoverCredit += r.turnoverCredit;
        closingDebit += r.closingDebit;
        closingCredit += r.closingCredit;
      }
    }

    return {
      code: node.code,
      title: node.title,
      level: node.level,
      group: node.group,
      openingDebit,
      openingCredit,
      turnoverDebit,
      turnoverCredit,
      closingDebit,
      closingCredit,
    };
  });
}

export type TafsilAxis = 'party' | 'costCenter' | 'project';

export interface FloatingTafsilRow {
  tafsilKey: string;
  tafsilLabel: string;
  axis: TafsilAxis;
  accountCode: string;
  openingDebit: number;
  openingCredit: number;
  turnoverDebit: number;
  turnoverCredit: number;
  closingDebit: number;
  closingCredit: number;
  entryCount: number;
}

export function computeFloatingTafsilSummary(
  journals: JournalEntry[],
  options: {
    axis: TafsilAxis;
    accountPrefix?: string;
    includeDrafts?: boolean;
    dateFrom?: string;
    dateTo?: string;
  }
): FloatingTafsilRow[] {
  const prefixNorm = normalizeDigitsToAscii(options.accountPrefix || '').trim();
  const fromNorm = options.dateFrom ? normalizeShamsiDatePadded(options.dateFrom) : '';
  const toNorm = options.dateTo ? normalizeShamsiDatePadded(options.dateTo) : '';

  const buckets = new Map<
    string,
    {
      label: string;
      accountCode: string;
      openingNet: number;
      turnoverDebit: number;
      turnoverCredit: number;
      entryCount: number;
    }
  >();

  for (const j of journals) {
    if (!options.includeDrafts && j.status === 'پیش‌نویس') continue;
    const jDateNorm = normalizeShamsiDatePadded(j.date || '');
    const isOpening = Boolean(j.isOpeningEntry || (fromNorm && jDateNorm && jDateNorm < fromNorm));
    if (!isOpening && toNorm && jDateNorm && jDateNorm > toNorm) continue;

    const lines =
      j.lineItems && j.lineItems.length > 0
        ? j.lineItems.map((l) => ({
            accountCode: normalizeDigitsToAscii(l.accountCode || '').trim(),
            partyName: l.partyName ?? j.partyName,
            costCenter: l.costCenter ?? j.costCenter,
            projectCode: l.projectCode,
            debit: Math.max(0, Math.round(l.debit || 0)),
            credit: Math.max(0, Math.round(l.credit || 0)),
          }))
        : [
            {
              accountCode: normalizeDigitsToAscii(j.accountCode || '').trim(),
              partyName: j.partyName,
              costCenter: j.costCenter,
              projectCode: undefined,
              debit: Math.max(0, Math.round(j.debit || 0)),
              credit: Math.max(0, Math.round(j.credit || 0)),
            },
          ];

    for (const ln of lines) {
      if (prefixNorm && !ln.accountCode.startsWith(prefixNorm)) continue;
      if (ln.debit === 0 && ln.credit === 0) continue;

      const rawLabel =
        options.axis === 'party'
          ? (ln.partyName || '').trim()
          : options.axis === 'costCenter'
          ? (ln.costCenter || '').trim()
          : (ln.projectCode || '').trim();
      const label = rawLabel || 'ثبت عمومی (بدون تفصیلی)';
      const key = `${normalizeFuzzyText(label)}::${prefixNorm || ln.accountCode}`;
      const existing = buckets.get(key) ?? {
        label,
        accountCode: prefixNorm || ln.accountCode,
        openingNet: 0,
        turnoverDebit: 0,
        turnoverCredit: 0,
        entryCount: 0,
      };
      if (isOpening) {
        existing.openingNet += ln.debit - ln.credit;
      } else {
        existing.turnoverDebit += ln.debit;
        existing.turnoverCredit += ln.credit;
      }
      existing.entryCount += 1;
      buckets.set(key, existing);
    }
  }

  return Array.from(buckets.entries())
    .map(([key, b]) => {
      const openingDebit = b.openingNet > 0 ? b.openingNet : 0;
      const openingCredit = b.openingNet < 0 ? Math.abs(b.openingNet) : 0;
      const net = b.openingNet + b.turnoverDebit - b.turnoverCredit;
      return {
        tafsilKey: key,
        tafsilLabel: b.label,
        axis: options.axis,
        accountCode: b.accountCode,
        openingDebit,
        openingCredit,
        turnoverDebit: b.turnoverDebit,
        turnoverCredit: b.turnoverCredit,
        closingDebit: net > 0 ? net : 0,
        closingCredit: net < 0 ? Math.abs(net) : 0,
        entryCount: b.entryCount,
      };
    })
    .sort(
      (a, b) =>
        b.closingDebit + b.closingCredit - (a.closingDebit + a.closingCredit) ||
        b.turnoverDebit + b.turnoverCredit - (a.turnoverDebit + a.turnoverCredit)
    );
}

export interface CashFlowSection {
  openingCashBalance: number;
  operatingCashIn: number;
  operatingCashOut: number;
  netOperatingCash: number;
  investingCashIn: number;
  investingCashOut: number;
  netInvestingCash: number;
  financingCashIn: number;
  financingCashOut: number;
  netFinancingCash: number;
  netCashChange: number;
  endingCashBalance: number;
  reconciliationDiffIrr: number;
  isReconciled: boolean;
}

/**
 * Direct-method GL cash flow statement derived strictly from cash/bank/POS/petty-cash journal lines.
 * Excludes opening/closing vouchers and internal cash<->bank transfers, classifying counterparts into
 * Operating, Investing, and Financing activities. Reconciles openingCash + netCashChange === endingCashBalance.
 */
export function computeCashFlowStatement(
  journals: JournalEntry[],
  _invoices?: InvoiceRecord[],
  _assets?: FixedAsset[],
  options?: {
    includeDrafts?: boolean;
    dateFrom?: string;
    dateTo?: string;
    trialOverride?: TrialBalanceRow[];
    accountMapping?: AutoAccountMapping;
    cashAccountCodes?: string[];
    accounts?: AccountNode[];
  }
): CashFlowSection {
  const cashCode = resolveAccountCode('cash', options?.accountMapping);
  const pettyCashCode = resolveAccountCode('pettyCash', options?.accountMapping);
  const bankCode = resolveAccountCode('bank', options?.accountMapping);
  const posCode = resolveAccountCode('pos', options?.accountMapping);
  const fixedAssetsCode = resolveAccountCode('fixedAssets', options?.accountMapping);
  const accumDepCode = resolveAccountCode('accumulatedDepreciation', options?.accountMapping);
  const disposalGainCode = resolveAccountCode('assetDisposalGain', options?.accountMapping);
  const disposalLossCode = resolveAccountCode('assetDisposalLoss', options?.accountMapping);
  const loansPayableCode = resolveAccountCode('loansPayable', options?.accountMapping);
  const capitalCode = resolveAccountCode('capital', options?.accountMapping);

  const explicitCashCodes = new Set(
    (options?.cashAccountCodes ?? []).map((c) => normalizeDigitsToAscii(c).trim()).filter(Boolean)
  );
  const acctLookup = new Map<string, AccountNode>();
  for (const a of options?.accounts ?? []) {
    const c = normalizeDigitsToAscii(a.code || '').trim();
    if (c) acctLookup.set(c, a);
  }
  const hasChart = acctLookup.size > 0;
  const findMeta = (code: string): AccountNode | undefined => {
    const direct = acctLookup.get(code);
    if (direct) return direct;
    let cur = code;
    while (cur.length > 1) {
      cur = cur.slice(0, -1);
      const p = acctLookup.get(cur);
      if (p) return p;
    }
    return undefined;
  };

  const isCashAccount = (rawCode: string | undefined): boolean => {
    const code = normalizeDigitsToAscii(rawCode || '').trim();
    if (!code) return false;
    if (explicitCashCodes.has(code)) return true;
    if (
      code === cashCode ||
      code === pettyCashCode ||
      code === bankCode ||
      code === posCode
    ) {
      return true;
    }
    if (hasChart) {
      const meta = findMeta(code);
      if (meta) {
        if (meta.group !== 'دارایی') return false;
        const t = normalizeFuzzyText(meta.title || '');
        if (
          t.includes('صندوق') ||
          t.includes('تنخواه') ||
          t.includes('بانک') ||
          t.includes('پوز') ||
          t.includes('کارتخوان') ||
          t.includes('نقد')
        ) {
          return true;
        }
        const p = meta.parentCode ? normalizeDigitsToAscii(meta.parentCode).trim() : '';
        if (p === cashCode.slice(0, 3) || p === bankCode.slice(0, 3)) return true;
        return false;
      }
    }
    return (
      code.startsWith(cashCode.slice(0, 3)) ||
      code.startsWith(bankCode.slice(0, 3))
    );
  };

  const liveTrial =
    options?.trialOverride ??
    computeLiveTrialBalance(journals, {
      includeDrafts: options?.includeDrafts ?? false,
      dateFrom: options?.dateFrom,
      dateTo: options?.dateTo,
    });

  let openingCashBalance = 0;
  let endingCashBalance = 0;
  for (const r of liveTrial) {
    if (!isCashAccount(r.code)) continue;
    openingCashBalance += (r.openingDebit || 0) - (r.openingCredit || 0);
    endingCashBalance += (r.closingDebit || 0) - (r.closingCredit || 0);
  }

  let operatingCashIn = 0;
  let operatingCashOut = 0;
  let investingCashIn = 0;
  let investingCashOut = 0;
  let financingCashIn = 0;
  let financingCashOut = 0;

  const classifyCounterpart = (code: string): 'operating' | 'investing' | 'financing' => {
    if (
      code === fixedAssetsCode ||
      code === accumDepCode ||
      code === disposalGainCode ||
      code === disposalLossCode
    ) {
      return 'investing';
    }
    if (code === loansPayableCode || code === capitalCode) {
      return 'financing';
    }
    const meta = findMeta(code);
    if (hasChart && meta) {
      const t = normalizeFuzzyText(meta.title || '');
      if (
        meta.group === 'سرمایه' ||
        t.includes('تسهیلات') ||
        t.includes('وام') ||
        t.includes('سرمایه') ||
        t.includes('بلندمدت')
      ) {
        return 'financing';
      }
      if (
        t.includes('دارایی ثابت') ||
        t.includes('ماشین') ||
        t.includes('اموال') ||
        t.includes('نامشهود') ||
        t.includes('سرمایه‌گذاری') ||
        t.includes('سرمایه گذاری') ||
        t.includes('غیرجاری') ||
        t.includes('واگذاری دارایی')
      ) {
        return 'investing';
      }
      return 'operating';
    }
    if (code.startsWith('201') || code.startsWith('106') || code.startsWith('2') || code === '60208' || code === '70408') {
      return 'investing';
    }
    if (code.startsWith('303') || code.startsWith('4') || code.startsWith('50101') || code.startsWith('5')) {
      return 'financing';
    }
    return 'operating';
  };

  for (const j of journals) {
    if (!options?.includeDrafts && j.status === 'پیش‌نویس') continue;
    if (j.isOpeningEntry || j.isClosingEntry) continue;
    if (options?.dateFrom || options?.dateTo) {
      if (!isDateInShamsiRange(j.date, options.dateFrom, options.dateTo)) continue;
    }

    const lines =
      j.lineItems && j.lineItems.length > 0
        ? j.lineItems
        : [{ accountCode: j.accountCode, debit: j.debit, credit: j.credit }];

    let cashDebitSum = 0;
    let cashCreditSum = 0;
    const nonCashLines: Array<{ code: string; debit: number; credit: number }> = [];

    for (const l of lines) {
      const code = normalizeDigitsToAscii(l.accountCode || '').trim();
      const d = Math.max(0, Number(l.debit) || 0);
      const c = Math.max(0, Number(l.credit) || 0);
      if (isCashAccount(code)) {
        cashDebitSum += d;
        cashCreditSum += c;
      } else if (d > 0 || c > 0) {
        nonCashLines.push({ code, debit: d, credit: c });
      }
    }

    // Net cash flow of this journal skips internal cash<->bank transfers automatically
    const netCashForVoucher = cashDebitSum - cashCreditSum;
    if (Math.abs(netCashForVoucher) <= 0.001 || nonCashLines.length === 0) continue;

    // Distribute net cash proportionally to counterpart lines opposing the cash movement
    if (netCashForVoucher > 0) {
      const creditWeights = nonCashLines.map((l) => ({
        cat: classifyCounterpart(l.code),
        w: l.credit,
      }));
      const totalW = creditWeights.reduce((s, x) => s + x.w, 0);
      if (totalW > 0) {
        for (const x of creditWeights) {
          if (x.w <= 0) continue;
          const share = (netCashForVoucher * x.w) / totalW;
          if (x.cat === 'investing') investingCashIn += share;
          else if (x.cat === 'financing') financingCashIn += share;
          else operatingCashIn += share;
        }
      } else {
        operatingCashIn += netCashForVoucher;
      }
    } else {
      const outAmt = Math.abs(netCashForVoucher);
      const debitWeights = nonCashLines.map((l) => ({
        cat: classifyCounterpart(l.code),
        w: l.debit,
      }));
      const totalW = debitWeights.reduce((s, x) => s + x.w, 0);
      if (totalW > 0) {
        for (const x of debitWeights) {
          if (x.w <= 0) continue;
          const share = (outAmt * x.w) / totalW;
          if (x.cat === 'investing') investingCashOut += share;
          else if (x.cat === 'financing') financingCashOut += share;
          else operatingCashOut += share;
        }
      } else {
        operatingCashOut += outAmt;
      }
    }
  }

  operatingCashIn = Math.round(operatingCashIn);
  operatingCashOut = Math.round(operatingCashOut);
  investingCashIn = Math.round(investingCashIn);
  investingCashOut = Math.round(investingCashOut);
  financingCashIn = Math.round(financingCashIn);
  financingCashOut = Math.round(financingCashOut);
  openingCashBalance = Math.round(openingCashBalance);
  endingCashBalance = Math.round(endingCashBalance);

  const netOperatingCash = operatingCashIn - operatingCashOut;
  const netInvestingCash = investingCashIn - investingCashOut;
  const netFinancingCash = financingCashIn - financingCashOut;
  const netCashChange = netOperatingCash + netInvestingCash + netFinancingCash;
  const reconciliationDiffIrr = openingCashBalance + netCashChange - endingCashBalance;

  return {
    openingCashBalance,
    operatingCashIn,
    operatingCashOut,
    netOperatingCash,
    investingCashIn,
    investingCashOut,
    netInvestingCash,
    financingCashIn,
    financingCashOut,
    netFinancingCash,
    netCashChange,
    endingCashBalance,
    reconciliationDiffIrr,
    isReconciled: Math.abs(reconciliationDiffIrr) <= 5,
  };
}

export interface AbcProductRow {
  sku: string;
  productName: string;
  qtySold: number;
  revenueIrr: number;
  cogsIrr: number;
  cogsAvailable: boolean;
  grossProfitIrr: number;
  sharePct: number;
  cumulativePct: number;
  abcClass: 'A' | 'B' | 'C';
  estimatedMarginPct: number;
}

/**
 * ABC analysis derived strictly from confirmed non-void sale invoices and recorded line COGS
 * (falling back to FIFO/weighted layer cost ONLY when positive and recorded; never fabricating unsold sales or 0.78 margins).
 */
export function computeAbcProductAnalysis(
  invoices: InvoiceRecord[],
  inventory: InventoryItem[],
  fifoLayers?: FifoCostLayer[]
): AbcProductRow[] {
  const weightedCostBySku = new Map<string, number>();
  if (fifoLayers && fifoLayers.length > 0) {
    const agg = new Map<string, { qty: number; val: number }>();
    for (const l of fifoLayers) {
      if (l.remainingQty <= 0) continue;
      const cur = agg.get(l.sku) ?? { qty: 0, val: 0 };
      cur.qty += l.remainingQty;
      cur.val += l.remainingQty * l.unitCost;
      agg.set(l.sku, cur);
    }
    for (const [sku, v] of agg.entries()) {
      if (v.qty > 0) weightedCostBySku.set(sku, Math.round(v.val / v.qty));
    }
  }

  const revMap = new Map<
    string,
    { sku: string; name: string; revenue: number; qty: number; recordedCogs: number; hasRecordedCogs: boolean; missingCogsLines: boolean }
  >();
  for (const inv of invoices) {
    if (inv.invoiceType !== 'sale' || inv.status === 'ابطال‌شده') continue;
    for (const it of inv.items) {
      const cur = revMap.get(it.sku) ?? {
        sku: it.sku,
        name: it.productName,
        revenue: 0,
        qty: 0,
        recordedCogs: 0,
        hasRecordedCogs: false,
        missingCogsLines: false,
      };
      const lineNet = it.quantity * it.unitPrice * (1 - (it.discountPct || 0) / 100);
      cur.revenue += Math.round(lineNet > 0 ? lineNet : it.lineTotal);
      cur.qty += it.quantity;
      if (typeof it.recordedCogsIrr === 'number' && it.recordedCogsIrr >= 0) {
        cur.recordedCogs += Math.round(it.recordedCogsIrr);
        cur.hasRecordedCogs = true;
      } else {
        cur.missingCogsLines = true;
      }
      revMap.set(it.sku, cur);
    }
  }

  const sorted = Array.from(revMap.values()).sort((a, b) => b.revenue - a.revenue);
  const totalRev = sorted.reduce((s, x) => s + x.revenue, 0) || 1;
  let running = 0;
  return sorted.map((row) => {
    const sharePct = (row.revenue / totalRev) * 100;
    running += sharePct;
    const abcClass: 'A' | 'B' | 'C' = running <= 75 ? 'A' : running <= 93 ? 'B' : 'C';
    const invMatch = inventory.find((i) => i.sku === row.sku);
    const fifoUnitCost = weightedCostBySku.get(row.sku) ?? invMatch?.fifoUnitCost ?? 0;

    let cogsIrr = 0;
    let cogsAvailable = false;
    if (row.hasRecordedCogs && !row.missingCogsLines) {
      cogsIrr = row.recordedCogs;
      cogsAvailable = true;
    } else if (fifoUnitCost > 0 && row.qty > 0) {
      cogsIrr = Math.round(fifoUnitCost * row.qty);
      cogsAvailable = true;
    } else if (row.hasRecordedCogs) {
      cogsIrr = row.recordedCogs;
      cogsAvailable = false;
    }

    const grossProfitIrr = cogsAvailable ? row.revenue - cogsIrr : 0;
    const estimatedMarginPct =
      cogsAvailable && row.revenue > 0
        ? Number(((grossProfitIrr / row.revenue) * 100).toFixed(1))
        : 0;
    return {
      sku: row.sku,
      productName: row.name,
      qtySold: row.qty,
      revenueIrr: row.revenue,
      cogsIrr,
      cogsAvailable,
      grossProfitIrr,
      sharePct: Number(sharePct.toFixed(1)),
      cumulativePct: Number(Math.min(100, running).toFixed(1)),
      abcClass,
      estimatedMarginPct,
    };
  });
}

export interface AuditControlCheck {
  id: string;
  title: string;
  category: 'توازن اسناد' | 'انبار و بهای تمام‌شده' | 'خزانه و طرف‌حساب';
  status: 'pass' | 'warning' | 'error';
  count: number;
  details: string;
  targetTab: NavTab;
}

export function runEnterpriseAuditChecks(params: {
  journals: JournalEntry[];
  invoices: InvoiceRecord[];
  inventory: InventoryItem[];
  cheques: ChequeItem[];
  parties: PartyRecord[];
  accountMapping?: AutoAccountMapping;
}): AuditControlCheck[] {
  const { journals, invoices, inventory, cheques, parties, accountMapping } = params;
  const draftJournals = journals.filter((j) => j.status === 'پیش‌نویس');
  const unbalancedJournals = journals.filter((j) => {
    if (!j.lineItems || j.lineItems.length === 0) return false;
    const d = j.lineItems.reduce((s, l) => s + l.debit, 0);
    const c = j.lineItems.reduce((s, l) => s + l.credit, 0);
    return d !== c;
  });
  const lowStock = inventory.filter((i) => i.qtyOnHand <= i.reorderPoint);
  const dueCheques = cheques.filter((c) => c.status === 'سررسید نزدیک');
  const overdueInvoices = invoices.filter((i) => i.daysOverdue > 30 && i.creditAmount > 0);
  const missingInvoiceNumber = invoices.filter(
    (i) => i.invoiceType === 'sale' && i.status !== 'پیش‌نویس' && !i.invoiceNumber.trim()
  );
  const partyMissingPhone = parties.filter((p) => !p.phone || p.phone.trim().length < 7);
  const partySummaries = computePartySummaries(parties, invoices);
  const overLimitCount = partySummaries.filter((ps) => ps.overCreditLimit).length;

  return [
    {
      id: 'chk-1',
      title: 'توازن بدهکار و بستانکار تمام اسناد روزنامه',
      category: 'توازن اسناد',
      status: unbalancedJournals.length === 0 ? 'pass' : 'error',
      count: unbalancedJournals.length,
      details:
        unbalancedJournals.length === 0
          ? 'تمام آرتیکل‌های سندهای ثبت‌شده ۱۰۰٪ متوازن هستند.'
          : `${toPersianDigits(unbalancedJournals.length)} سند دارای اختلاف تراز است.`,
      targetTab: 'ledger',
    },
    {
      id: 'chk-2',
      title: 'اسناد موقت (پیش‌نویس) آماده قطعی‌سازی',
      category: 'توازن اسناد',
      status: draftJournals.length > 0 ? 'warning' : 'pass',
      count: draftJournals.length,
      details: `${toPersianDigits(draftJournals.length)} سند در وضعیت پیش‌نویس نیازمند تایید نهایی است.`,
      targetTab: 'ledger',
    },
    {
      id: 'chk-3',
      title: 'کنترل پیوستگی شماره فاکتورهای فروش',
      category: 'توازن اسناد',
      status: missingInvoiceNumber.length > 0 ? 'warning' : 'pass',
      count: missingInvoiceNumber.length,
      details:
        missingInvoiceNumber.length === 0
          ? 'تمام فاکتورهای فروش ثبت‌شده دارای شماره پیوسته هستند.'
          : `${toPersianDigits(missingInvoiceNumber.length)} فاکتور فاقد شماره است.`,
      targetTab: 'invoices',
    },
    {
      id: 'chk-4',
      title: 'پایش اقلام زیر نقطه سفارش (Reorder Point)',
      category: 'انبار و بهای تمام‌شده',
      status: lowStock.length > 0 ? 'warning' : 'pass',
      count: lowStock.length,
      details: `${toPersianDigits(lowStock.length)} قلم کالا کمتر از حداقل موجودی تعریف‌شده است.`,
      targetTab: 'inventory',
    },
    {
      id: 'chk-5',
      title: 'چک‌های صیادی سررسید نزدیک و تراز خزانه',
      category: 'خزانه و طرف‌حساب',
      status: dueCheques.length > 0 ? 'warning' : 'pass',
      count: dueCheques.length,
      details: `${toPersianDigits(dueCheques.length)} فقره چک در آستانه سررسید نیازمند تامین نقدینگی است.`,
      targetTab: 'assets',
    },
    {
      id: 'chk-6',
      title: 'مطالبات معوق بالای ۳۰ روز و سقف اعتبار مشتریان',
      category: 'خزانه و طرف‌حساب',
      status: overdueInvoices.length > 0 || overLimitCount > 0 ? 'warning' : 'pass',
      count: overdueInvoices.length + overLimitCount,
      details: `${toPersianDigits(overdueInvoices.length)} فاکتور معوق بالای ۳۰ روز · ${toPersianDigits(overLimitCount)} مشتری با عبور از سقف اعتبار.`,
      targetTab: 'parties',
    },
    {
      id: 'chk-7',
      title: 'تکمیل شماره تماس طرف‌حساب‌ها (برای پیامک)',
      category: 'خزانه و طرف‌حساب',
      status: partyMissingPhone.length > 0 ? 'warning' : 'pass',
      count: partyMissingPhone.length,
      details:
        partyMissingPhone.length === 0
          ? 'شماره تماس تمام طرف‌حساب‌ها جهت ارسال پیامک کامل است.'
          : `${toPersianDigits(partyMissingPhone.length)} طرف‌حساب فاقد شماره تماس کامل است.`,
      targetTab: 'parties',
    },
    (() => {
      const invCodes = new Set([
        resolveAccountCode('inventory', accountMapping),
        resolveAccountCode('rawMaterialsInventory', accountMapping),
        resolveAccountCode('finishedGoodsInventory', accountMapping),
        resolveAccountCode('wipInventory', accountMapping),
      ]);
      const invLabel = resolveAccountCode('inventory', accountMapping);
      const liveTrial = computeLiveTrialBalance(journals, { includeDrafts: true });
      const invGl = liveTrial
        .filter((r) => invCodes.has(normalizeDigitsToAscii(r.code).trim()))
        .reduce((s, r) => s + (r.closingDebit || 0) - (r.closingCredit || 0), 0);
      const fifoSubledger = inventory.reduce((s, it) => s + it.totalValue, 0);
      const diff = Math.abs(invGl - fifoSubledger);
      const isBalanced = diff <= 1_000;
      return {
        id: 'chk-8',
        title: `تطبیق ارزش دفتری انبار FIFO با حساب‌های موجودی (${invLabel})`,
        category: 'انبار و بهای تمام‌شده' as const,
        status: isBalanced ? ('pass' as const) : ('warning' as const),
        count: isBalanced ? 0 : 1,
        details: isBalanced
          ? `ارزش کاردکس FIFO (${formatCompactRial(fifoSubledger, 'IRR')}) با مانده دفتر کل موجودی (${formatCompactRial(invGl, 'IRR')}) هم‌تراز است.`
          : `اختلاف ${formatCompactRial(diff, 'IRR')} بین کاردکس انبار (${formatCompactRial(fifoSubledger, 'IRR')}) و دفتر کل موجودی (${formatCompactRial(invGl, 'IRR')}) مشاهده شد.`,
        targetTab: 'reports' as const,
      };
    })(),
  ];
}

/* ============================================================================
 * OFFLINE LOCAL-SLM & VOICE ACCOUNTING DICTATION ENGINE
 * ============================================================================ */

export interface VoiceParsedDraft {
  kind: 'invoice' | 'voucher';
  partyName: string;
  productOrDescription: string;
  quantity: number;
  unitPriceIrr: number;
  totalIrr: number;
  cartons?: number;
  accountCode?: string;
  summary: string;
}

const PERSIAN_NUMBER_WORDS: Record<string, number> = {
  یک: 1,
  یه: 1,
  دو: 2,
  سه: 3,
  چهار: 4,
  پنج: 5,
  شش: 6,
  هفت: 7,
  هشت: 8,
  نه: 9,
  ده: 10,
  یازده: 11,
  دوازده: 12,
  پانزده: 15,
  بیست: 20,
  سی: 30,
  چهل: 40,
  پنجاه: 50,
  شصت: 60,
  هفتاد: 70,
  هشتاد: 80,
  نود: 90,
  صد: 100,
  دویست: 200,
  پانصد: 500,
};

export function parseVoiceAccountingCommand(
  rawText: string,
  parties: PartyRecord[],
  inventory: InventoryItem[]
): VoiceParsedDraft | null {
  const norm = normalizeDigitsToAscii(rawText || '').trim();
  if (!norm || norm.length < 4) return null;

  const isToman = /تومان|تومن/.test(norm);
  const matchedParty =
    parties.find((p) => normalizeFuzzyText(norm).includes(normalizeFuzzyText(p.name))) ??
    parties.find((p) =>
      normalizeFuzzyText(p.name)
        .split(' ')
        .some((w) => w.length > 3 && normalizeFuzzyText(norm).includes(w))
    );

  const matchedItem = inventory.find((it) =>
    normalizeFuzzyText(it.name)
      .split(' ')
      .some((w) => w.length > 2 && normalizeFuzzyText(norm).includes(w))
  );

  // Extract quantity first (number + unit)
  const qtyMatch = norm.match(/(\d+)\s*(کارتن|عدل|کیلو|کیلوگرم|عدد|رول|تخته)/);
  let quantity = qtyMatch ? Number(qtyMatch[1]) : 1;
  if (!qtyMatch) {
    for (const [word, val] of Object.entries(PERSIAN_NUMBER_WORDS)) {
      if (new RegExp(`\\b${word}\\s+(کارتن|عدل|کیلو|کیلوگرم|عدد)`).test(norm)) {
        quantity = val;
        break;
      }
    }
  }

  // Extract price/amount excluding quantity matches
  const normWithoutQty = qtyMatch ? norm.replace(qtyMatch[0], ' ') : norm;
  const amountMatch = normWithoutQty.match(/(\d+(?:\.\d+)?)\s*(میلیارد|میلیون|هزار)?\s*(ریال|تومان|تومن)?/);
  let amountValue = 0;
  if (amountMatch) {
    const num = parseFloat(amountMatch[1]);
    const mult =
      amountMatch[2] === 'میلیارد'
        ? 1_000_000_000
        : amountMatch[2] === 'میلیون'
        ? 1_000_000
        : amountMatch[2] === 'هزار'
        ? 1_000
        : 1;
    amountValue = Math.round(num * mult * (isToman || /تومان|تومن/.test(amountMatch[3] || '') ? 10 : 1));
  }

  const isInvoice = /(فاکتور|فروش|خرید|پیش‌فاکتور|پیش فاکتور|سفارش|کالا|نخ|پانل|گرانول)/.test(norm);

  if (isInvoice) {
    const cartons = qtyMatch && /کارتن|عدل/.test(qtyMatch[2]) ? quantity : Math.max(1, Math.round(quantity / 20));
    const unitPriceIrr =
      amountValue > 0
        ? amountValue
        : matchedItem?.salePriceWholesale ?? (matchedItem ? Math.round(matchedItem.fifoUnitCost * 1.2) : 250_000);
    const qtyKg = qtyMatch && /کارتن|عدل/.test(qtyMatch[2]) ? quantity * 25 : quantity;
    const totalIrr = Math.round(qtyKg * unitPriceIrr * 1.1);
    const partyName = matchedParty?.name || 'مشتری عمومی (ثبت صوتی)';
    const productName = matchedItem?.name || 'کالای تجاری (ثبت هوشمند)';
    return {
      kind: 'invoice',
      partyName,
      productOrDescription: productName,
      quantity: qtyKg,
      cartons,
      unitPriceIrr,
      totalIrr,
      summary: `پیش‌نویس فاکتور برای «${partyName}» — ${toPersianDigits(qtyKg)} واحد ${productName} با مبلغ کل ${formatMoney(totalIrr, 'IRR')}`,
    };
  }

  // Otherwise voucher (expense, transfer, receipt)
  const voucherAmount = amountValue > 0 ? amountValue : 15_000_000;
  const isReceipt = /(دریافت|واریز|تسویه|وصول)/.test(norm);
  const accountCode = isReceipt ? '10201' : '70204';
  const partyName = matchedParty?.name || 'عمومی';
  return {
    kind: 'voucher',
    partyName,
    productOrDescription: rawText.trim(),
    quantity: 1,
    unitPriceIrr: voucherAmount,
    totalIrr: voucherAmount,
    accountCode,
    summary: `پیش‌نویس سند حسابداری (${accountCode}) به مبلغ ${formatMoney(voucherAmount, 'IRR')} — شرح: ${rawText.trim()}`,
  };
}

export type AiAppCommand =
  | { type: 'set_theme'; mode: ThemeMode; label: string }
  | { type: 'set_accent_preset'; presetId: string; label: string }
  | { type: 'set_font_scale'; scale: 'sm' | 'md' | 'lg'; label: string }
  | { type: 'set_high_contrast'; enabled: boolean; label: string }
  | { type: 'set_nav_layout'; mode: 'rail' | 'topbar'; label: string }
  | { type: 'set_full_width'; enabled: boolean; label: string }
  | { type: 'set_privacy_blur'; enabled: boolean; label: string }
  | { type: 'set_table_density'; density: 'comfortable' | 'compact'; label: string }
  | { type: 'set_currency_unit'; unit: CurrencyUnit; label: string }
  | { type: 'set_audio_feedback'; enabled: boolean; label: string }
  | { type: 'set_voice_output'; enabled: boolean; label: string }
  | { type: 'toggle_nav_tab'; tab: NavTab; visible: boolean; label: string }
  | { type: 'move_nav_tab'; tab: NavTab; direction: 'up' | 'down' | 'first' | 'last'; label: string }
  | {
      type: 'toggle_topbar_widget';
      widget: 'showClock' | 'showAudioToggle' | 'showCurrencyToggle' | 'showQuickSearch';
      visible: boolean;
      label: string;
    }
  | {
      type: 'toggle_overview_card';
      card: 'riskAlerts' | 'kpis' | 'ledgers' | 'hubMap' | 'liquidity' | 'calendar';
      visible: boolean;
      label: string;
    }
  | {
      type: 'move_overview_card';
      card: 'riskAlerts' | 'kpis' | 'ledgers' | 'hubMap' | 'liquidity' | 'calendar';
      direction: 'up' | 'down' | 'first' | 'last';
      label: string;
    }
  | { type: 'set_motion_level'; level: 'full' | 'subtle' | 'off'; label: string }
  | {
      type: 'set_ambient_atmosphere';
      atmosphere: 'default' | 'paper' | 'oled' | 'calm-aurora' | 'ocean-mist';
      label: string;
    }
  | { type: 'set_show_all_modules'; enabled: boolean; label: string }
  | {
      type: 'set_header_style';
      heightPx?: number;
      headerStyle?: 'glass' | 'solid' | 'floating' | 'minimal';
      brandIconName?: string;
      brandShape?: 'circle' | 'rounded' | 'square' | 'pill';
      label: string;
    }
  | {
      type: 'set_nav_style';
      widthPx?: number;
      navStyle?: 'pills' | 'underline' | 'minimal' | 'boxed';
      navSize?: 'sm' | 'md' | 'lg';
      dockRadiusPx?: number;
      dockHeightPx?: number;
      label: string;
    }
  | {
      type: 'set_card_style';
      radiusPx?: number;
      cardDensity?: 'compact' | 'normal' | 'spacious';
      cardStyle?: 'glass' | 'bordered' | 'elevated' | 'flat';
      label: string;
    }
  | { type: 'reset_ui_layout'; label: string }
  | { type: 'navigate'; tab: NavTab; label: string }
  | {
      type: 'open_tool';
      tool:
        | 'settings'
        | 'sync_settings'
        | 'backup_settings'
        | 'theme_settings'
        | 'customize_studio'
        | 'audit_log'
        | 'calculator'
        | 'time_machine'
        | 'system_health'
        | 'reconcile'
        | 'quick_search'
        | 'new_journal'
        | 'new_invoice'
        | 'offline_queue';
      label: string;
    }
  | { type: 'run_sync'; label: string }
  | { type: 'finalize_drafts'; label: string }
  | { type: 'create_voice_draft'; draft: VoiceParsedDraft; label: string }
  | {
      type: 'create_crm_lead';
      leadName: string;
      leadCompany?: string;
      leadPhone?: string;
      leadCity?: string;
      estimatedValueIrr?: number;
      label: string;
    }
  | {
      type: 'create_support_ticket';
      ticketPartyName: string;
      ticketSubject: string;
      ticketPriority?: 'عادی' | 'فوری' | 'بحرانی';
      ticketType?: 'فنی' | 'گارانتی' | 'شکایت' | 'سایر';
      label: string;
    }
  | { type: 'create_reorder_pr'; label: string }
  | {
      type: 'add_custom_field';
      fieldEntity: 'parties' | 'invoices' | 'inventory';
      fieldLabel: string;
      fieldType?: 'text' | 'number' | 'date' | 'boolean';
      label: string;
    }
  | {
      type: 'open_settings_tab';
      settingsTab: 'profile' | 'company' | 'invoice' | 'schema' | 'backup' | 'p2p' | 'diagnostics';
      label: string;
    }
  | {
      type: 'export_report';
      reportKind:
        | 'full_erp'
        | 'parties'
        | 'invoices'
        | 'inventory'
        | 'crm'
        | 'support'
        | 'procurement'
        | 'predictive_bi';
      label: string;
    };

export function parseOfflineAiAppCommands(
  rawQuery: string,
  parties: PartyRecord[] = [],
  inventory: InventoryItem[] = []
): AiAppCommand[] {
  const q = normalizeFuzzyText(rawQuery || '');
  if (!q) return [];
  const commands: AiAppCommand[] = [];
  const wantsOff = /(خاموش|غیرفعال|غیر فعال|ببند|لغو|عادی|معمولی|برگرد|نشان بده|نمایش بده)/.test(q);

  // 1. Theme & Appearance Mode
  if (/(تم تیره|حالت تیره|حالت شب|دارک|dark)/.test(q)) {
    commands.push({ type: 'set_theme', mode: 'dark', label: 'تم تیره (حالت شب)' });
  } else if (/(تم روشن|حالت روشن|حالت روز|لایت|light)/.test(q)) {
    commands.push({ type: 'set_theme', mode: 'light', label: 'تم روشن (حالت روز)' });
  } else if (/(تم اورا|حالت اورا|اورا|شفق|گلس|پلاسما|aura)/.test(q)) {
    commands.push({ type: 'set_theme', mode: 'aura', label: 'تم شیشه‌ای اورا (Aura)' });
  }

  // 2. Accent Color Presets
  if (/(رنگ زرشکی|تم زرشکی|رنگ قرمز|زرشکی)/.test(q)) {
    commands.push({ type: 'set_accent_preset', presetId: 'billion-crimson', label: 'رنگ زرشکی بیلیون حساب' });
  } else if (/(رنگ نیلی|رنگ بنفش|نیلی|ایندیگو|indigo)/.test(q)) {
    commands.push({ type: 'set_accent_preset', presetId: 'apex-indigo', label: 'رنگ نیلی کلاسیک' });
  } else if (/(رنگ زمردی|رنگ سبز|زمردی|سبز خزانه)/.test(q)) {
    commands.push({ type: 'set_accent_preset', presetId: 'emerald-treasury', label: 'رنگ زمردی خزانه‌داری' });
  } else if (/(رنگ آبی|رنگ لاجوردی|لاجوردی|آبی بانکی)/.test(q)) {
    commands.push({ type: 'set_accent_preset', presetId: 'royal-sapphire', label: 'رنگ لاجوردی بانکی' });
  } else if (/(رنگ کهربایی|رنگ طلایی|نارنجی|کهربایی)/.test(q)) {
    commands.push({ type: 'set_accent_preset', presetId: 'executive-amber', label: 'رنگ کهربایی اجرایی' });
  }

  // 3. Font Scale & High Contrast
  if (/(فونت بزرگ|متن بزرگ|درشت|بزرگتر کن|خوانایی بیشتر)/.test(q)) {
    commands.push({ type: 'set_font_scale', scale: 'lg', label: 'اندازه فونت بزرگ' });
  } else if (/(فونت کوچک|متن کوچک|ریزه|کوچکتر کن)/.test(q)) {
    commands.push({ type: 'set_font_scale', scale: 'sm', label: 'اندازه فونت کوچک' });
  } else if (/(فونت متوسط|فونت عادی|اندازه عادی فونت)/.test(q)) {
    commands.push({ type: 'set_font_scale', scale: 'md', label: 'اندازه فونت استاندارد' });
  }

  if (/(کنتراست|وضوح بالا)/.test(q)) {
    commands.push({
      type: 'set_high_contrast',
      enabled: !/(خاموش|غیرفعال|غیر فعال|لغو|عادی)/.test(q),
      label: /(خاموش|غیرفعال|غیر فعال|لغو|عادی)/.test(q) ? 'خاموش‌کردن کنتراست بالا' : 'فعال‌سازی کنتراست بالا',
    });
  }

  // 4. Layout (Sidebar vs Topbar, Full Width, Table Density)
  if (/(منوی کناری|نوار کناری|سایدبار|ساید بار)/.test(q)) {
    commands.push({ type: 'set_nav_layout', mode: 'rail', label: 'چیدمان منوی کناری (Sidebar)' });
  } else if (/(منوی بالا|نوار بالا|هدر بالا|topbar)/.test(q)) {
    commands.push({ type: 'set_nav_layout', mode: 'topbar', label: 'چیدمان نوار بالای صفحه' });
  }

  if (/(تمام عرض|فول وید|عریض|تمام صفحه|واید)/.test(q)) {
    commands.push({
      type: 'set_full_width',
      enabled: !wantsOff,
      label: wantsOff ? 'عرض استاندارد صفحه' : 'حالت تمام‌عرض (Wide)',
    });
  }

  if (/(جدول فشرده|نمای فشرده|تراکم بالا|کامپکت|compact)/.test(q)) {
    commands.push({ type: 'set_table_density', density: 'compact', label: 'تراکم فشرده جدول‌ها' });
  } else if (/(جدول عادی|نمای راحت|تراکم عادی|comfortable)/.test(q)) {
    commands.push({ type: 'set_table_density', density: 'comfortable', label: 'تراکم استاندارد جدول‌ها' });
  }

  // 4b. Header, Brand Icon/Shape, Nav/Sidebar Width/Style & Card Style/Radius
  const mentionsHeader = /(هدر|سربرگ|نوار بالا|بالای صفحه|ایکون دست راست|آیکون دست راست|ایکون برند|آیکون برند|لوگو)/.test(q);
  if (mentionsHeader) {
    const headerPatch: {
      heightPx?: number;
      headerStyle?: 'glass' | 'solid' | 'floating' | 'minimal';
      brandIconName?: string;
      brandShape?: 'circle' | 'rounded' | 'square' | 'pill';
    } = {};
    const headerLabels: string[] = [];

    if (/(شناور|floating)/.test(q)) {
      headerPatch.headerStyle = 'floating';
      headerLabels.push('استایل شناور');
    } else if (/(یکدست|ساده سفید|توپر|solid)/.test(q)) {
      headerPatch.headerStyle = 'solid';
      headerLabels.push('استایل یکدست');
    } else if (/(مینیمال|شفاف|minimal)/.test(q)) {
      headerPatch.headerStyle = 'minimal';
      headerLabels.push('استایل مینیمال');
    } else if (/(شیشه|glass)/.test(q)) {
      headerPatch.headerStyle = 'glass';
      headerLabels.push('استایل شیشه‌ای');
    }

    if (/(بلندتر|بزرگتر|بیشتر|پهن تر|ارتفاع زیاد)/.test(q) && /(ارتفاع|هدر|سربرگ)/.test(q)) {
      headerPatch.heightPx = 68;
      headerLabels.push('ارتفاع بلندتر');
    } else if (/(کوتاه تر|کوچکتر|فشرده|کمتر|جمع و جور)/.test(q) && /(ارتفاع|هدر|سربرگ)/.test(q)) {
      headerPatch.heightPx = 48;
      headerLabels.push('ارتفاع فشرده‌تر');
    }

    if (/(دایره|گرد کامل)/.test(q) && /(ایکون|آیکون|لوگو|شکل|برند)/.test(q)) {
      headerPatch.brandShape = 'circle';
      headerLabels.push('شکل دایره‌ای آیکون');
    } else if (/(کپسول|بیضی)/.test(q) && /(ایکون|آیکون|لوگو|شکل|برند)/.test(q)) {
      headerPatch.brandShape = 'pill';
      headerLabels.push('شکل کپسولی آیکون');
    } else if (/(مربع|چهارگوش|تیز)/.test(q) && /(ایکون|آیکون|لوگو|شکل|برند)/.test(q)) {
      headerPatch.brandShape = 'square';
      headerLabels.push('شکل مربعی آیکون');
    } else if (/(گرد|گوشه گرد)/.test(q) && /(ایکون|آیکون|لوگو|شکل|برند)/.test(q)) {
      headerPatch.brandShape = 'rounded';
      headerLabels.push('شکل گرد آیکون');
    }

    const iconMap: Array<{ pattern: RegExp; icon: string; name: string }> = [
      { pattern: /(بانک|عمارت)/, icon: 'account_balance', name: 'بانک' },
      { pattern: /(ستاره|هوشمند|اسپارک)/, icon: 'auto_awesome', name: 'ستاره هوشمند' },
      { pattern: /(فروشگاه|مغازه)/, icon: 'storefront', name: 'فروشگاه' },
      { pattern: /(سپر|امنیت)/, icon: 'verified_user', name: 'سپر امنیتی' },
      { pattern: /(کره|جهان|بین الملل)/, icon: 'public', name: 'کره زمین' },
      { pattern: /(ارز|تبادل)/, icon: 'currency_exchange', name: 'تبادل ارز' },
      { pattern: /(انبار|بسته|کالا)/, icon: 'inventory_2', name: 'انبار' },
      { pattern: /(صاعقه|سریع|برق)/, icon: 'bolt', name: 'صاعقه' },
      { pattern: /(فاکتور|رسید)/, icon: 'receipt_long', name: 'فاکتور' },
      { pattern: /(ماشین حساب)/, icon: 'calculate', name: 'ماشین‌حساب' },
      { pattern: /(قطب نما)/, icon: 'explore', name: 'قطب‌نما' },
      { pattern: /(نمودار|تحلیل)/, icon: 'analytics', name: 'نمودار' },
      { pattern: /(پرداخت|کارت)/, icon: 'payments', name: 'پرداخت' },
      { pattern: /(داشبورد)/, icon: 'dashboard', name: 'داشبورد' },
    ];
    if (/(ایکون|آیکون|لوگو|نماد)/.test(q)) {
      const matchedIcon = iconMap.find((m) => m.pattern.test(q));
      if (matchedIcon) {
        headerPatch.brandIconName = matchedIcon.icon;
        headerLabels.push(`آیکون ${matchedIcon.name}`);
      } else if (/(عوض کن|تغییر بده|متفاوت|جدید)/.test(q) && !headerPatch.brandShape) {
        headerPatch.brandIconName = 'account_balance';
        headerLabels.push('تغییر آیکون به نماد مالی');
      }
    }

    if (headerLabels.length > 0) {
      commands.push({
        type: 'set_header_style',
        ...headerPatch,
        label: `شخصی‌سازی هدر: ${headerLabels.join('، ')}`,
      });
    }
  }

  const mentionsNavWidthOrStyle = /(عرض نوار|عرض سایدبار|نوار ابزار|نوار ناوبری|منوی کناری|استایل منو|اندازه منو|نوار پایین)/.test(q);
  if (mentionsNavWidthOrStyle) {
    const navPatch: {
      widthPx?: number;
      navStyle?: 'pills' | 'underline' | 'minimal' | 'boxed';
      navSize?: 'sm' | 'md' | 'lg';
      dockRadiusPx?: number;
      dockHeightPx?: number;
    } = {};
    const navLabels: string[] = [];

    if (/(بیشتر|بزرگتر|عریض|پهن|بازتر)/.test(q) && /(عرض|نوار|سایدبار)/.test(q)) {
      navPatch.widthPx = 304;
      navLabels.push('افزایش عرض نوار ابزار (۳۰۴px)');
    } else if (/(کمتر|کوچکتر|باریک|جمع)/.test(q) && /(عرض|نوار|سایدبار)/.test(q)) {
      navPatch.widthPx = 224;
      navLabels.push('کاهش عرض نوار ابزار (۲۲۴px)');
    }

    if (/(زیرخط|زیر خط|underline)/.test(q)) {
      navPatch.navStyle = 'underline';
      navLabels.push('استایل زیرخط‌دار');
    } else if (/(کادردار|مربعی|باکس|boxed)/.test(q)) {
      navPatch.navStyle = 'boxed';
      navLabels.push('استایل کادردار');
    } else if (/(مینیمال|minimal)/.test(q) && /(منو|نوار)/.test(q)) {
      navPatch.navStyle = 'minimal';
      navLabels.push('استایل مینیمال');
    } else if (/(کپسول|pills)/.test(q) && /(منو|نوار)/.test(q)) {
      navPatch.navStyle = 'pills';
      navLabels.push('استایل کپسولی');
    }

    if (/(بزرگ|درشت)/.test(q) && /(اندازه منو|دکمه های منو|نوار ناوبری)/.test(q)) {
      navPatch.navSize = 'lg';
      navLabels.push('اندازه بزرگ');
    } else if (/(کوچک|فشرده)/.test(q) && /(اندازه منو|دکمه های منو|نوار ناوبری)/.test(q)) {
      navPatch.navSize = 'sm';
      navLabels.push('اندازه فشرده');
    }

    if (/(نوار پایین)/.test(q)) {
      if (/(تیز|مربعی)/.test(q)) {
        navPatch.dockRadiusPx = 14;
        navLabels.push('گوشه تیز نوار پایین');
      } else if (/(گرد|کپسول)/.test(q)) {
        navPatch.dockRadiusPx = 30;
        navLabels.push('گوشه گرد نوار پایین');
      }
      if (/(بلند|بزرگ)/.test(q)) {
        navPatch.dockHeightPx = 66;
        navLabels.push('ارتفاع بیشتر نوار پایین');
      }
    }

    if (navLabels.length > 0) {
      commands.push({
        type: 'set_nav_style',
        ...navPatch,
        label: `شخصی‌سازی ناوبری: ${navLabels.join('، ')}`,
      });
    }
  }

  if (/(کارت ها|کارتها|ظاهر کارت|گوشه کارت|انحنای کارت|استایل کارت)/.test(q)) {
    const cardPatch: {
      radiusPx?: number;
      cardDensity?: 'compact' | 'normal' | 'spacious';
      cardStyle?: 'glass' | 'bordered' | 'elevated' | 'flat';
    } = {};
    const cardLabels: string[] = [];

    if (/(گردتر|نرم تر|منحنی)/.test(q)) {
      cardPatch.radiusPx = 26;
      cardLabels.push('گوشه گردتر (۲۶px)');
    } else if (/(تیزتر|مربعی|صاف)/.test(q)) {
      cardPatch.radiusPx = 10;
      cardLabels.push('گوشه تیزتر (۱۰px)');
    }

    if (/(برجسته|سایه دار|elevated)/.test(q)) {
      cardPatch.cardStyle = 'elevated';
      cardLabels.push('استایل برجسته');
    } else if (/(خط دور|کادردار|مرزدار|bordered)/.test(q)) {
      cardPatch.cardStyle = 'bordered';
      cardLabels.push('استایل خط‌دور');
    } else if (/(تخت|فلت|ساده|flat)/.test(q)) {
      cardPatch.cardStyle = 'flat';
      cardLabels.push('استایل تخت');
    } else if (/(شیشه|glass)/.test(q)) {
      cardPatch.cardStyle = 'glass';
      cardLabels.push('استایل شیشه‌ای');
    }

    if (/(فشرده|جمع و جور|تراکم بالا)/.test(q)) {
      cardPatch.cardDensity = 'compact';
      cardLabels.push('تراکم فشرده');
    } else if (/(جادار|باز|فضای بیشتر|spacious)/.test(q)) {
      cardPatch.cardDensity = 'spacious';
      cardLabels.push('تراکم جادار');
    }

    if (cardLabels.length > 0) {
      commands.push({
        type: 'set_card_style',
        ...cardPatch,
        label: `شخصی‌سازی کارت‌ها: ${cardLabels.join('، ')}`,
      });
    }
  }

  // 5. Privacy Blur & Currency Unit & Executive Mode & Audio/Voice
  if (/(محو|مخفی کردن مبلغ|تار کردن|محرمانه|حریم خصوصی|privacy)/.test(q)) {
    const turnOff = /(خاموش|غیرفعال|لغو|نشان بده|نمایش بده|باز کن مبالغ)/.test(q);
    commands.push({
      type: 'set_privacy_blur',
      enabled: !turnOff,
      label: turnOff ? 'نمایش مبالغ مالی' : 'مخفی‌سازی مبالغ حساس (Privacy)',
    });
  }

  if (/(تغییر واحد|واحد پول|واحد مالی|بگذار روی|تبدیل به|نمایش به).*(تومان|تومن|ریال)|(تومان|تومن|ریال).*(بکن|کن|بگذار|تغییر|شود)/.test(q)) {
    if (/(تومان|تومن)/.test(q)) {
      commands.push({ type: 'set_currency_unit', unit: 'IRT', label: 'واحد مالی: تومان' });
    } else if (/ریال/.test(q)) {
      commands.push({ type: 'set_currency_unit', unit: 'IRR', label: 'واحد مالی: ریال' });
    }
  }

  if (/(پاسخ صوتی|خروجی صوتی|با صدا جواب|بلندگو|حرف بزن)/.test(q)) {
    const turnOff = /(خاموش|ساکت|قطع|غیرفعال)/.test(q);
    commands.push({
      type: 'set_voice_output',
      enabled: !turnOff,
      label: turnOff ? 'خاموش‌کردن پاسخ صوتی' : 'فعال‌سازی پاسخ صوتی هوشمند',
    });
  }

  if (/(صدای سیستم|افکت صوتی|صدای کلیک)/.test(q)) {
    commands.push({
      type: 'set_audio_feedback',
      enabled: !wantsOff,
      label: wantsOff ? 'قطع افکت‌های صوتی' : 'فعال‌سازی افکت‌های صوتی',
    });
  }

  // 6. Action Tools & Live Sync & Finalize
  if (/(همگام سازی ابری|تنظیمات سوپابیس|تنظیمات همگام|اتصال سوپابیس)/.test(q)) {
    commands.push({ type: 'open_tool', tool: 'sync_settings', label: 'تنظیمات همگام‌سازی ابری و P2P' });
  } else if (/(همگام سازی کن|سینک کن|تست اتصال|آپدیت کن پایگاه|بروزرسانی پایگاه)/.test(q)) {
    commands.push({ type: 'run_sync', label: 'اجرای همگام‌سازی و تست زنده پایگاه داده' });
  }

  if (/(استودیوی شخصی|استودیو شخصی|شخصی سازی برنامه|شخصی سازی نوار|شخصی سازی داشبورد|سفارشی سازی|چیدمان داشبورد|پنل شخصی سازی)/.test(q)) {
    commands.push({ type: 'open_tool', tool: 'customize_studio', label: 'بازکردن استودیوی شخصی‌سازی زنده' });
  } else if (/(تنظیمات ظاهر|شخصی سازی ظاهر|استودیو تم|تم برنامه)/.test(q) && !commands.some((c) => c.type === 'set_theme')) {
    commands.push({ type: 'open_tool', tool: 'theme_settings', label: 'تنظیمات ظاهر و رنگ‌بندی' });
  } else if (/(پشتیبان|بکاپ|بازیابی فایل)/.test(q) && /(باز کن|برو|صفحه|تنظیم)/.test(q)) {
    commands.push({ type: 'open_tool', tool: 'backup_settings', label: 'بخش پشتیبان‌گیری و بازیابی' });
  }

  // 6b. Full Live Customization Commands (Motion, Reset Layout, Topbar Widgets, Overview Cards, Navbar Order/Visibility)
  if (/(بازنشانی چیدمان|ریست چیدمان|چیدمان پیش فرض|بازگردانی ظاهر|ریست شخصی سازی)/.test(q)) {
    commands.push({ type: 'reset_ui_layout', label: 'بازنشانی چیدمان منو و داشبورد به پیش‌فرض' });
  }

  if (/(بدون انیمیشن|خاموش کردن انیمیشن|انیمیشن را ببند|حذف انیمیشن|انیمیشن خاموش)/.test(q)) {
    commands.push({ type: 'set_motion_level', level: 'off', label: 'توقف انیمیشن‌ها (سرعت حداکثری)' });
  } else if (/(انیمیشن ملایم|انیمیشن کم|انیمیشن سبک)/.test(q)) {
    commands.push({ type: 'set_motion_level', level: 'subtle', label: 'انیمیشن‌های ملایم' });
  } else if (/(انیمیشن کامل|انیمیشن فعال|انیمیشن را روشن)/.test(q)) {
    commands.push({ type: 'set_motion_level', level: 'full', label: 'انیمیشن‌های کامل و روان' });
  }

  if (/(کاغذ گرم|تم کاغذی|پوسته کاغذی|رنگ کاغذ)/.test(q)) {
    commands.push({ type: 'set_ambient_atmosphere', atmosphere: 'paper', label: 'پوسته محیطی کاغذ گرم' });
  } else if (/(اولد|oled|شب عمیق|مشکی مطلق)/.test(q)) {
    commands.push({ type: 'set_ambient_atmosphere', atmosphere: 'oled', label: 'پوسته محیطی شب عمیق OLED' });
  } else if (/(شفق آرام|نورپردازی شفق|هاله شفق)/.test(q)) {
    commands.push({ type: 'set_ambient_atmosphere', atmosphere: 'calm-aurora', label: 'پوسته محیطی شفق آرام' });
  } else if (/(مه اقیانوسی|پوسته اقیانوسی|آبی اقیانوس)/.test(q)) {
    commands.push({ type: 'set_ambient_atmosphere', atmosphere: 'ocean-mist', label: 'پوسته محیطی مه اقیانوسی' });
  } else if (/(پوسته پیش فرض|نورپردازی عادی|حذف پوسته)/.test(q)) {
    commands.push({ type: 'set_ambient_atmosphere', atmosphere: 'default', label: 'پوسته محیطی استاندارد' });
  }

  if (/(همه ماژول ها|تمام ماژول ها|ماژول های پیشرفته)/.test(q)) {
    const hideMods = /(مخفی|پنهان|ببند|غیرفعال|خاموش)/.test(q);
    commands.push({
      type: 'set_show_all_modules',
      enabled: !hideMods,
      label: hideMods ? 'حالت منوی خلوت (فقط ماژول‌های اصلی)' : 'نمایش همه ۱۶ ماژول در منو',
    });
  }

  const wantsHide = /(مخفی|پنهان|حذف کن|بردار|نشان نده|نمایش نده|ببند|خاموش)/.test(q);
  const wantsShow = /(نشان بده|نمایش بده|برگردان|اضافه کن|فعال کن|روشن)/.test(q);
  const wantsFirst = /(اول|بالاترین|بالای|ابتدا|بیار بالا|ببر بالا|بالا)/.test(q);
  const wantsLast = /(آخر|پایین ترین|پایین|انتها|بیار پایین|ببر پایین)/.test(q);

  const widgetMatchers: Array<{
    widget: 'showClock' | 'showAudioToggle' | 'showCurrencyToggle' | 'showQuickSearch';
    pattern: RegExp;
    label: string;
  }> = [
    { widget: 'showClock', pattern: /(ساعت|تاریخ هدر|ساعت بالا)/, label: 'ساعت و تاریخ هدر' },
    { widget: 'showAudioToggle', pattern: /(دکمه صدا|آیکون صدا|صوت هدر)/, label: 'دکمه صدای هدر' },
    { widget: 'showCurrencyToggle', pattern: /(دکمه ریال|دکمه تومان|سوئیچ ارز|واحد پول هدر)/, label: 'سوئیچ ریال/تومان هدر' },
    { widget: 'showQuickSearch', pattern: /(جستجوی هدر|دکمه جستجو|آیکون سرچ)/, label: 'دکمه جستجوی هدر' },
  ];
  for (const w of widgetMatchers) {
    if (w.pattern.test(q) && (wantsHide || wantsShow)) {
      const visible = wantsShow && !wantsHide ? true : !wantsHide;
      commands.push({
        type: 'toggle_topbar_widget',
        widget: w.widget,
        visible,
        label: visible ? `نمایش ${w.label}` : `مخفی‌کردن ${w.label}`,
      });
    }
  }

  const cardMatchers: Array<{
    card: 'riskAlerts' | 'kpis' | 'ledgers' | 'hubMap' | 'liquidity' | 'calendar';
    pattern: RegExp;
    label: string;
  }> = [
    { card: 'calendar', pattern: /(کارت تقویم|تقویم گرمایی|تقویم سررسید|تقویم داشبورد|تقویم)/, label: 'تقویم سررسیدها' },
    { card: 'liquidity', pattern: /(کارت نقدینگی|نقدینگی ۷ روزه|ماتریس کدینگ|نمای کلی مالی)/, label: 'خلاصه مالی و ماتریس' },
    { card: 'riskAlerts', pattern: /(کارت هشدار|هشدارهای هوشمند|هشدارهای ریسک)/, label: 'هشدارهای هوشمند ریسک' },
    { card: 'kpis', pattern: /(کارت شاخص|شاخص های حسابداری|شاخص های کلیدی)/, label: 'شاخص‌های کلیدی' },
    { card: 'ledgers', pattern: /(کارت دفاتر|گزارش دفاتر)/, label: 'دفاتر کل و معین' },
    { card: 'hubMap', pattern: /(نقشه سه بعدی|نمای سه بعدی|نقشه عملیات|صحنه سه بعدی)/, label: 'نقشه سه‌بعدی عملیات' },
  ];
  for (const c of cardMatchers) {
    if (!c.pattern.test(q)) continue;
    if (/(بیار|ببر|جابجا|جابه جا|منتقل|بالا|پایین|اول|آخر)/.test(q) && (wantsFirst || wantsLast)) {
      const direction: 'first' | 'last' = wantsFirst ? 'first' : 'last';
      commands.push({
        type: 'move_overview_card',
        card: c.card,
        direction,
        label: direction === 'first' ? `انتقال «${c.label}» به بالا` : `انتقال «${c.label}» به پایین`,
      });
    } else if ((wantsHide || wantsShow) && /(کارت|بخش|نمایش|مخفی|پنهان|حذف|بردار|برگردان)/.test(q)) {
      const visible = wantsShow && !wantsHide;
      commands.push({
        type: 'toggle_overview_card',
        card: c.card,
        visible,
        label: visible ? `نمایش کارت «${c.label}»` : `مخفی‌کردن کارت «${c.label}»`,
      });
    }
  }

  const navOrderMatchers: Array<{ tab: NavTab; pattern: RegExp; label: string }> = [
    { tab: 'invoices', pattern: /(منوی فاکتور|تب فاکتور|دکمه فاکتور|فاکتورها)/, label: 'فاکتورها' },
    { tab: 'inventory', pattern: /(منوی انبار|تب انبار|دکمه انبار|انبار)/, label: 'انبار' },
    { tab: 'ledger', pattern: /(منوی اسناد|تب اسناد|دکمه اسناد|دفتر روزنامه)/, label: 'دفتر روزنامه' },
    { tab: 'assets', pattern: /(منوی خزانه|تب خزانه|دکمه خزانه|خزانه)/, label: 'خزانه و دارایی' },
    { tab: 'parties', pattern: /(منوی طرف حساب|تب طرف حساب|دکمه طرف حساب|طرف حساب)/, label: 'طرف حساب‌ها' },
    { tab: 'reports', pattern: /(منوی گزارش|تب گزارش|دکمه گزارش|گزارش)/, label: 'گزارش‌ها' },
  ];
  const mentionsNavBar = /(نوار ناوبری|منوی بالا|منو|تب |دکمه |نوار )/.test(q);
  if (mentionsNavBar) {
    for (const nm of navOrderMatchers) {
      if (!nm.pattern.test(q)) continue;
      if (/(بیار|ببر|جابجا|جابه جا|منتقل|اول|آخر|بالا|پایین)/.test(q) && (wantsFirst || wantsLast)) {
        const direction: 'first' | 'last' = wantsFirst ? 'first' : 'last';
        commands.push({
          type: 'move_nav_tab',
          tab: nm.tab,
          direction,
          label: direction === 'first' ? `انتقال تب «${nm.label}» به ابتدای منو` : `انتقال تب «${nm.label}» به انتهای منو`,
        });
      } else if (wantsHide || wantsShow) {
        const visible = wantsShow && !wantsHide;
        commands.push({
          type: 'toggle_nav_tab',
          tab: nm.tab,
          visible,
          label: visible ? `نمایش تب «${nm.label}» در منو` : `مخفی‌کردن تب «${nm.label}» از منو`,
        });
      }
    }
  }

  if (/(ماشین حساب|محاسبه گر)/.test(q)) {
    commands.push({ type: 'open_tool', tool: 'calculator', label: 'ماشین حساب مهندسی' });
  }
  if (/(ماشین زمان|اسنپ شات|نقطه بازیابی)/.test(q)) {
    commands.push({ type: 'open_tool', tool: 'time_machine', label: 'ماشین زمان اسنپ‌شات‌ها' });
  }
  if (/(مغایرت بانکی|تطبیق بانک)/.test(q)) {
    commands.push({ type: 'open_tool', tool: 'reconcile', label: 'ابزار مغایرت‌گیری بانکی' });
  }
  if (/(سلامت سیستم|تشخیص خطا|دیاگنوستیک)/.test(q)) {
    commands.push({ type: 'open_tool', tool: 'system_health', label: 'پایش سلامت و دیاگنوستیک سیستم' });
  }
  if (/(تاریخچه عملیات|لاگ تغییرات|وقایع سیستم)/.test(q)) {
    commands.push({ type: 'open_tool', tool: 'audit_log', label: 'گزارش رویدادها (Audit Log)' });
  }
  if (/(صف آفلاین|صف همگام)/.test(q)) {
    commands.push({ type: 'open_tool', tool: 'offline_queue', label: 'صف عملیات آفلاین' });
  }
  if (/(جستجوی سریع|پیدا کن|سرچ سراسری)/.test(q)) {
    commands.push({ type: 'open_tool', tool: 'quick_search', label: 'جستجوی سراسری' });
  }
  if (/(ثبت سند جدید|سند جدید بساز|ایجاد سند جدید)/.test(q) && !/\d{3,}/.test(q)) {
    commands.push({ type: 'open_tool', tool: 'new_journal', label: 'فرم ثبت سند جدید' });
  }
  if (/(ثبت فاکتور جدید|فاکتور جدید بساز|ایجاد فاکتور جدید|صدور فاکتور جدید)/.test(q) && !/\d{3,}/.test(q)) {
    commands.push({ type: 'open_tool', tool: 'new_invoice', label: 'فرم صدور فاکتور جدید' });
  }
  if (/(قطعی کن|دائم سازی کن|نهایی کن).*(سند|اسناد|پیش نویس)/.test(q)) {
    commands.push({ type: 'finalize_drafts', label: 'دائم‌سازی اسناد پیش‌نویس' });
  }

  // 7. Create Voice/Text Draft Directly from Chat if explicit accounting command with amount
  if (/(ثبت کن|صادر کن|بساز|بنویس)/.test(q) && /(فاکتور|فروش|پیش فاکتور|پرداخت|هزینه|واریز)/.test(q) && /\d{2,}/.test(normalizeDigitsToAscii(rawQuery))) {
    const draft = parseVoiceAccountingCommand(rawQuery, parties, inventory);
    if (draft && draft.totalIrr > 0) {
      commands.push({
        type: 'create_voice_draft',
        draft,
        label: draft.kind === 'invoice' ? `صدور خودکار فاکتور (${draft.partyName})` : 'ثبت خودکار سند حسابداری',
      });
    }
  }

  // 8. Navigation across all 16 modules (only when explicit navigation or direct module target without purely analytic query)
  const navIntent = /(برو به|باز کن|نمایش بده|وارد شو|صفحه|بخش|ماژول|ببر به)/.test(q);
  if (navIntent) {
    const navMatchers: { tab: NavTab; pattern: RegExp; label: string }[] = [
      { tab: 'overview', pattern: /(داشبورد|نمای کلی|میزکار|صفحه اصلی|خانه)/, label: 'داشبورد و نمای کلی' },
      { tab: 'parties', pattern: /(طرف حساب|مشتری|تامین کننده|بستانکار|بدهکار)/, label: 'طرف حساب‌ها' },
      { tab: 'inventory', pattern: /(انبار و کالا|کاردکس|موجودی انبار|انبارداری|کالاها)/, label: 'انبار و کاردکس کالا' },
      { tab: 'invoices', pattern: /(فاکتور|فروش و خرید|صورتحساب)/, label: 'کالا و فاکتورها' },
      { tab: 'assets', pattern: /(امور مالی|خزانه|چک|صیاد|بانک|صندوق|دارایی)/, label: 'امور مالی و خزانه' },
      { tab: 'ledger', pattern: /(دفتر روزنامه|اسناد حسابداری|عملیات حسابداری|کل و معین)/, label: 'دفتر روزنامه و اسناد' },
      { tab: 'reports', pattern: /(گزارش|تراز|سود و زیان)/, label: 'مرکز گزارش‌های مالی' },
      { tab: 'accounts', pattern: /(کدینگ|درخت حساب|سرفصل)/, label: 'کدینگ حساب‌ها' },
      { tab: 'currencies', pattern: /(ارز|تسعیر|دلار|یورو)/, label: 'ارز و تسعیر' },
      { tab: 'audit', pattern: /(حسابرسی|ممیزی|کنترل داخلی)/, label: 'حسابرسی و کنترل' },
      { tab: 'commercial', pattern: /(بازرگانی|واردات|گمرک|کوتاژ|ترخیص)/, label: 'بازرگانی و واردات' },
      { tab: 'corporate', pattern: /(حقوق|دستمزد|دارایی ثابت|مراکز هزینه)/, label: 'حقوق و دارایی ثابت' },
      { tab: 'finance-ops', pattern: /(تنخواه|وام بانکی|تکرارشونده|بستن سال|هلو شرکتی)/, label: 'عملیات خزانه و وام' },
      { tab: 'warehouse-crm', pattern: /(تولید|رنگرزی|اقساط|فرمول|حواله|crm)/, label: 'تولید، لات رنگ و اقساط' },
      { tab: 'studio', pattern: /(استودیو|سربرگ|طراحی چاپ|قالب فاکتور)/, label: 'استودیو سربرگ و چاپ' },
      { tab: 'settings', pattern: /(تنظیمات|پیکربندی)/, label: 'تنظیمات و امکانات' },
    ];
    for (const m of navMatchers) {
      if (m.pattern.test(q)) {
        commands.push({ type: 'navigate', tab: m.tab, label: `انتقال به ${m.label}` });
        break;
      }
    }
  }

  return commands;
}

export interface LocalCopilotResponse {
  reply: string;
  engineLabel: string;
  actions: { type: 'navigate' | 'finalize_clean_drafts' | 'generate_debtor_reminders' | 'open_vision_scanner'; label: string; module?: NavTab }[];
  commands?: AiAppCommand[];
}

export function runLocalCopilotQuery(params: {
  query: string;
  journals: JournalEntry[];
  invoices: InvoiceRecord[];
  inventory: InventoryItem[];
  cheques: ChequeItem[];
  parties: PartyRecord[];
  currencyUnit: CurrencyUnit;
  accountMapping?: AutoAccountMapping;
}): LocalCopilotResponse {
  const { query, journals, invoices, inventory, cheques, parties, currencyUnit, accountMapping } = params;
  const q = normalizeFuzzyText(query);
  const commands = parseOfflineAiAppCommands(query, parties, inventory);

  const draftsCount = journals.filter((j) => j.status === 'پیش‌نویس').length;
  const lowStock = inventory.filter((i) => i.qtyOnHand <= i.reorderPoint);
  const urgentCheques = cheques.filter((c) => c.status === 'سررسید نزدیک');
  const openReceivables = invoices
    .filter((i) => i.invoiceType === 'sale' && i.status !== 'ابطال‌شده')
    .reduce((s, i) => s + i.creditAmount, 0);
  const totalSales = invoices
    .filter((i) => i.invoiceType === 'sale' && i.status !== 'ابطال‌شده')
    .reduce((s, i) => s + i.amount, 0);
  const totalVat = invoices
    .filter((i) => i.invoiceType === 'sale' && i.status !== 'ابطال‌شده')
    .reduce((s, i) => s + i.vatAmount, 0);

  if (commands.length > 0 && !/(چک اپ|چکاپ|وضعیت کل|گزارش جامع)/.test(q)) {
    const labelsText = commands.map((c) => `• ${c.label}`).join('\n');
    return {
      engineLabel: 'موتور کنترل یکپارچه آفلاین (Local-SLM Control)',
      reply: `✅ دستورهای هوشمند زیر در لحظه روی برنامه اعمال شدند:\n${labelsText}\n\nهر زمان بخواهید می‌توانید با صدا یا متن، تم، رنگ‌بندی، چیدمان منو، حالت محرمانه، واحد پول، جابجایی بین صفحات یا ثبت فاکتور و سند را تغییر دهید.`,
      actions: [],
      commands,
    };
  }

  if (/(چک اپ|چکاپ|وضعیت کل|گزارش جامع|16|همه بخش)/.test(q)) {
    return {
      engineLabel: 'موتور بومی آفلاین (Local-SLM v3.0)',
      reply: [
        `📊 **گزارش وضعیت جامع سامانه بیلیون حساب (${getTodayShamsi()}):**`,
        `• اسناد حسابداری: ${toPersianDigits(journals.length)} سند ثبت‌شده (${toPersianDigits(draftsCount)} سند پیش‌نویس آماده قطعی‌سازی)`,
        `• فروش و مطالبات: مجموع فروش ${formatCompactRial(totalSales, currencyUnit)} | مانده دریافتنی باز ${formatCompactRial(openReceivables, currencyUnit)}`,
        `• جمع مالیات فاکتورها: ${formatMoney(totalVat, currencyUnit)}`,
        `• انبار مرکزی FIFO: ${toPersianDigits(inventory.length)} کالا (${toPersianDigits(lowStock.length)} قلم زیر نقطه سفارش)`,
        `• خزانه و چک‌ها: ${toPersianDigits(urgentCheques.length)} چک سررسید نزدیک نیازمند تامین نقدینگی.`,
      ].join('\n'),
      actions: [
        ...(draftsCount > 0 ? [{ type: 'finalize_clean_drafts' as const, label: `دائم‌سازی ${toPersianDigits(draftsCount)} سند پیش‌نویس` }] : []),
        { type: 'generate_debtor_reminders', label: 'تولید متن یادآوری بدهکاران' },
        { type: 'navigate', module: 'audit', label: 'ورود به مرکز حسابرسی' },
      ],
      commands,
    };
  }

  if (/(انبار|موجودی|کالا|نقطه سفارش|کاردکس|کمبود)/.test(q)) {
    const names = lowStock.map((l) => `${l.name} (${toPersianDigits(l.qtyOnHand)} از ${toPersianDigits(l.reorderPoint)})`).join('، ');
    return {
      engineLabel: 'موتور بومی آفلاین (Local-SLM v3.0)',
      reply:
        lowStock.length > 0
          ? `📦 **وضعیت انبار FIFO:** در حال حاضر ${toPersianDigits(lowStock.length)} قلم کالا زیر نقطه سفارش است: ${names}. پیشنهاد می‌شود حواله تامین یا فاکتور خرید صادر کنید.`
          : '📦 تمام کالاهای انبار بالای نقطه سفارش هستند و ارزش موجودی با حساب ۱۰۵۰۱ تراز است.',
      actions: [{ type: 'navigate', module: 'inventory', label: 'مدیریت انبار FIFO' }],
      commands,
    };
  }

  if (/(بدهی|بدهکار|مشتری|یادآوری|وصول|مطالبات)/.test(q)) {
    const summaries = computePartySummaries(parties, invoices)
      .filter((s) => s.netBalanceIrr > 0)
      .sort((a, b) => b.netBalanceIrr - a.netBalanceIrr)
      .slice(0, 3);
    const listText = summaries
      .map((s, i) => `${toPersianDigits(i + 1)}. ${s.party.name}: ${formatMoney(s.netBalanceIrr, currencyUnit)}`)
      .join('\n');
    return {
      engineLabel: 'موتور بومی آفلاین (Local-SLM v3.0)',
      reply: `💳 **برترین بدهکاران اعتباری باز:**\n${listText || 'در حال حاضر بدهکار معوقی ثبت نشده است.'}`,
      actions: [
        { type: 'generate_debtor_reminders', label: 'تولید پیامک/واتساپ یادآوری بدهکاران' },
        { type: 'navigate', module: 'parties', label: 'مدیریت طرف‌حساب‌ها' },
      ],
      commands,
    };
  }

  if (/(چک|خزانه|نقدینگی|بانک|وام)/.test(q)) {
    const chequeSum = urgentCheques.reduce((s, c) => s + c.amount, 0);
    const liveTrial = computeLiveTrialBalance(journals, { includeDrafts: false });
    const bankCode = resolveAccountCode('bank', accountMapping);
    const cashCode = resolveAccountCode('cash', accountMapping);
    const bankRow = liveTrial.find((r) => normalizeDigitsToAscii(r.code).trim() === bankCode);
    const cashRow = liveTrial.find((r) => normalizeDigitsToAscii(r.code).trim() === cashCode);
    const bankBal = (bankRow?.closingDebit ?? 0) - (bankRow?.closingCredit ?? 0);
    const cashBal = (cashRow?.closingDebit ?? 0) - (cashRow?.closingCredit ?? 0);
    return {
      engineLabel: 'موتور بومی آفلاین (Local-SLM v3.0)',
      reply: `🏦 **تحلیل نقدینگی و چک‌ها:** مانده زنده نقد و بانک ${formatMoney(bankBal + cashBal, currencyUnit)} (بانک ${formatMoney(bankBal, currencyUnit)}) و ${toPersianDigits(urgentCheques.length)} فقره چک سررسید نزدیک به ارزش ${formatMoney(chequeSum, currencyUnit)} دارید.`,
      actions: [{ type: 'navigate', module: 'assets', label: 'ورود به خزانه و چک‌ها' }],
      commands,
    };
  }

  return {
    engineLabel: 'موتور بومی آفلاین (Local-SLM v3.0)',
    reply: `✅ پرسش شما دریافت شد. خلاصه لحظه‌ای: ${toPersianDigits(journals.length)} سند حسابداری (${toPersianDigits(draftsCount)} پیش‌نویس)، ${toPersianDigits(invoices.length)} فاکتور با مانده باز ${formatCompactRial(openReceivables, currencyUnit)}، و ${toPersianDigits(lowStock.length)} هشدار موجودی انبار.\n\nمی‌توانید دستوراتی مثل «تم تیره کن»، «واحد پول را تومان کن»، «برو به گزارشات»، «فونت را بزرگ کن» یا «حالت محرمانه را فعال کن» را تایپ یا با میکروفون بیان کنید.`,
    actions: [
      ...(draftsCount > 0 ? [{ type: 'finalize_clean_drafts' as const, label: `دائم‌سازی ${toPersianDigits(draftsCount)} سند پیش‌نویس` }] : []),
      { type: 'navigate', module: 'reports', label: 'گزارش‌های جامع مالی' },
    ],
    commands,
  };
}

/* ============================================================================
 * LOCAL MULTI-MODEL AI MANAGER & OPERATIONS SEED DATA
 * ============================================================================ */

export const DEFAULT_AI_MODELS: LocalAiModelConfig[] = [
  {
    id: 'llama-3.2-8b',
    name: 'Llama 3.2 8B Instruct',
    provider: 'Ollama',
    size: '4.7 GB',
    version: '3.2-Q4_K_M',
    latencyMs: 320,
    accuracyScore: 93,
    weight: 40,
    enabled: true,
    description: 'مدل پایه استدلال عمومی و دسته‌بندی سرفصل‌های حسابداری فارسی',
  },
  {
    id: 'qwen-2.5-7b-fin',
    name: 'Qwen 2.5 7B Financial Fine-Tuned',
    provider: 'Ollama',
    size: '4.4 GB',
    version: '2.5-FA-FIN',
    latencyMs: 280,
    accuracyScore: 96,
    weight: 45,
    enabled: true,
    description: 'بهینه‌شده برای تحلیل فاکتور، سود و زیان و کدینگ معین',
  },
  {
    id: 'phi-3.5-mini',
    name: 'Phi-3.5 Mini 3.8B Fast',
    provider: 'LM Studio',
    size: '2.2 GB',
    version: '3.5-Mini',
    latencyMs: 140,
    accuracyScore: 89,
    weight: 15,
    enabled: true,
    description: 'مدل سریع کم‌مصرف برای دیکته صوتی و پیش‌نمایش فوری سند',
  },
];

export const CATALOG_AI_MODELS: Omit<LocalAiModelConfig, 'weight' | 'enabled'>[] = [
  {
    id: 'deepseek-r1-7b',
    name: 'DeepSeek R1 Distill Qwen 7B',
    provider: 'Ollama',
    size: '4.6 GB',
    version: 'R1-Distill',
    latencyMs: 410,
    accuracyScore: 97,
    description: 'استدلال زنجیره‌ای برای مغایرت‌گیری بانکی و کنترل حسابرسی',
  },
  {
    id: 'gemma-2-9b-multi',
    name: 'Gemma 2 9B Multilingual',
    provider: 'LM Studio',
    size: '5.3 GB',
    version: '2.0-IT',
    latencyMs: 390,
    accuracyScore: 94,
    description: 'درک قوی متون فارسی و اصطلاحات بازرگانی بین‌الملل و گمرکی',
  },
  {
    id: 'mistral-7b-fin',
    name: 'Mistral 7B Financial Apex',
    provider: 'LocalAI',
    size: '4.1 GB',
    version: '0.3-Fin',
    latencyMs: 295,
    accuracyScore: 92,
    description: 'پاسخگویی سریع به پرسش‌های گزارش‌های ۱۴گانه و جریان وجوه نقد',
  },
];

export const INITIAL_VOUCHER_TEMPLATES: VoucherTemplateRecord[] = [
  {
    id: 'tpl-sale',
    label: 'ثبت فروش و ارزش افزوده',
    accountCode: '10401',
    accountName: 'حساب‌های دریافتنی تجاری',
    voucherType: 'فروش',
    costCenter: 'فروش تهران',
    description: 'ثبت فروش کالا به مشتری اعتباری همراه با ۱۰٪ ارزش افزوده',
    amount: 55_000_000,
  },
  {
    id: 'tpl-treasury',
    label: 'واریز به حساب بانکی',
    accountCode: '10201',
    accountName: 'بانک ملت — جاری ۲۴۸۹',
    voucherType: 'خزانه‌داری',
    costCenter: 'خزانه‌داری',
    description: 'دریافت وجه نقد/پایا بابت تسویه مطالبات مشتریان',
    amount: 32_000_000,
  },
  {
    id: 'tpl-payroll',
    label: 'هزینه حقوق و دستمزد',
    accountCode: '70301',
    accountName: 'هزینه حقوق و مزایای پرسنل',
    voucherType: 'حقوق',
    costCenter: 'ستاد مرکزی',
    description: 'سند حقوق و بیمه پرسنل ماه جاری',
    amount: 48_000_000,
  },
  {
    id: 'tpl-fx',
    label: 'تسعیر مانده ارزی',
    accountCode: '60501',
    accountName: 'سود/زیان تسعیر ارز',
    voucherType: 'عمومی',
    costCenter: 'بازرگانی خارجی',
    description: 'تعدیل نرخ تسعیر مانده ارزی پایان دوره',
    amount: 14_500_000,
  },
];

export const INITIAL_PETTY_CASH: PettyCashFund[] = [
  {
    id: 'pc-1',
    title: 'تنخواه مرکزی دفتر تهران',
    custodianName: 'مهران بختارانی',
    accountCode: '10102',
    ceilingIrr: 100_000_000,
    balanceIrr: 68_500_000,
    lastReplenished: '۱۴۰۴/۰۹/۱۸',
  },
  {
    id: 'pc-2',
    title: 'تنخواه انبار و بارگیری شمس‌آباد',
    custodianName: 'کاوه منصوری',
    accountCode: '10103',
    ceilingIrr: 60_000_000,
    balanceIrr: 24_000_000,
    lastReplenished: '۱۴۰۴/۰۹/۲۲',
  },
];

export const INITIAL_RECURRING_VOUCHERS: RecurringVoucherRule[] = [
  {
    id: 'rec-1',
    title: 'اجاره ماهانه دفتر مرکزی و سوله انبار',
    dayOfMonth: 1,
    accountCode: '70201',
    accountName: 'هزینه اجاره اماکن تجاری و انبار',
    amountIrr: 85_000_000,
    costCenter: 'انبار مرکزی FIFO',
    active: true,
    lastRunDate: '۱۴۰۴/۰۹/۰۱',
  },
  {
    id: 'rec-2',
    title: 'هزینه اینترنت سازمانی، سرور و نگهداری ERP',
    dayOfMonth: 15,
    accountCode: '70208',
    accountName: 'هزینه‌های فناوری اطلاعات و مخابرات',
    amountIrr: 18_500_000,
    costCenter: 'فروش تهران',
    active: true,
    lastRunDate: '۱۴۰۴/۰۹/۱۵',
  },
];

export const INITIAL_BANK_LOANS: BankLoanRecord[] = [
  {
    id: 'loan-1',
    bankName: 'بانک ملت — شعبه بازار',
    contractNumber: 'LN-403-8821',
    principalIrr: 1_200_000_000,
    interestRatePct: 23,
    totalInstallments: 24,
    paidInstallments: 10,
    monthlyInstallmentIrr: 62_800_000,
    nextDueDate: '۱۴۰۴/۱۰/۰۵',
  },
  {
    id: 'loan-2',
    bankName: 'بانک صنعت و معدن',
    contractNumber: 'LN-404-1190',
    principalIrr: 2_500_000_000,
    interestRatePct: 18,
    totalInstallments: 36,
    paidInstallments: 4,
    monthlyInstallmentIrr: 90_400_000,
    nextDueDate: '۱۴۰۴/۱۰/۱۲',
  },
];

export const INITIAL_DYE_LOTS: DyeLotRecord[] = [
  {
    id: 'lot-1',
    lotCode: 'DL-404-912',
    shadeName: 'سرمه‌ای کاربنی کد B14',
    shadeHex: '#1E3A5F',
    productName: 'نخ پلی‌استر DTY 150/48',
    dyeHouse: 'رنگرزی سپهر یزد',
    weightKg: 820,
    cartonCount: 33,
    qualityStatus: 'تایید QC',
  },
  {
    id: 'lot-2',
    lotCode: 'DL-404-918',
    shadeName: 'زرشکی تجاری کد R08',
    shadeHex: '#9E1B32',
    productName: 'نخ فیلامنت براق ۳۰۰ دنیه',
    dyeHouse: 'رنگرزی تک‌تاب اصفهان',
    weightKg: 540,
    cartonCount: 22,
    qualityStatus: 'در انتظار تست شید',
  },
];

export const INITIAL_WAREHOUSE_SLIPS: WarehouseSlipRecord[] = [
  {
    id: 'slp-1',
    slipNumber: 'SLP-1404-301',
    date: '۱۴۰۴/۰۹/۲۷',
    slipType: 'حواله خروج',
    partyName: 'مجتمع صنعتی کاوه',
    warehouse: 'انبار مرکزی FIFO',
    totalWeightKg: 450,
    driverName: 'حسین رضایی (نیسان ۸۴۴)',
    status: 'تحویل مشتری',
  },
  {
    id: 'slp-2',
    slipNumber: 'SLP-1404-302',
    date: '۱۴۰۴/۰۹/۲۸',
    slipType: 'برگه تحویل امانی',
    partyName: 'شرکت نساجی زرین‌بافت یزد',
    warehouse: 'انبار مرکزی FIFO',
    totalWeightKg: 300,
    driverName: 'اکبر نادری',
    status: 'صادر شده',
  },
];

export const INITIAL_BOM_FORMULAS: BomFormulaRecord[] = [
  {
    id: 'bom-1',
    outputSku: 'FAB-770',
    outputName: 'پارچه فلامنت تکمیل‌شده عرض ۱۶۰',
    batchSizeKg: 100,
    wastePct: 3.5,
    components: [
      { sku: 'YRN-402', name: 'نخ پلی‌استر DTY 150/48', qtyPerBatch: 96 },
      { sku: 'CHM-112', name: 'روغن سیلیکون و نرم‌کننده نساجی', qtyPerBatch: 7.5 },
    ],
  },
];

export const INITIAL_INSTALLMENT_PLANS: InstallmentPlanRecord[] = [
  {
    id: 'inst-1',
    contractNumber: 'INS-1404-042',
    customerName: 'شرکت نساجی زرین‌بافت یزد',
    totalAmountIrr: 480_000_000,
    downPaymentIrr: 120_000_000,
    installmentsCount: 6,
    paidCount: 2,
    monthlyAmountIrr: 60_000_000,
    nextDueDate: '۱۴۰۴/۱۰/۱۰',
  },
];

/* ============================================================================
 * PARSERS & VALIDATORS (Bank SMS, Bulk Product CSV, Batch Cheque, Duplicates)
 * ============================================================================ */

export interface ParsedBankSms {
  amountIrr: number;
  kind: 'واریز' | 'برداشت';
  bankName: string;
  refCode: string;
  date: string;
  description: string;
}

const KNOWN_BANKS = [
  'ملت',
  'ملی',
  'تجارت',
  'صادرات',
  'سامان',
  'پاسارگاد',
  'سپه',
  'کشاورزی',
  'پارسیان',
  'رفاه',
  'مسکن',
  'شهر',
  'آینده',
];

export function parseBankSmsText(rawSms: string): ParsedBankSms | null {
  const clean = normalizeDigitsToAscii(rawSms || '').replace(/,/g, '').trim();
  if (!clean || clean.length < 5) return null;

  const isToman = /تومان|تومن/.test(clean);
  // Extract first large currency number (>= 3 digits or explicit unit)
  const amountMatches = [...clean.matchAll(/(\d{3,15})\s*(ریال|تومان|تومن)?/g)];
  let pickedVal = 0;
  let explicitUnit = '';
  for (const m of amountMatches) {
    const num = Number(m[1]);
    // Ignore 4-digit year numbers like 1404 unless attached to unit
    if (!m[2] && num >= 1390 && num <= 1420) continue;
    if (num > pickedVal) {
      pickedVal = num;
      explicitUnit = m[2] || '';
    }
  }
  if (!pickedVal || pickedVal <= 0) return null;

  const amountIrr = Math.round(
    pickedVal * (explicitUnit === 'تومان' || explicitUnit === 'تومن' || (isToman && !explicitUnit.includes('ریال')) ? 10 : 1)
  );

  const isDeposit = /واریز|افزایش|بستانکار|دریافت/.test(clean) && !/برداشت|کسر|خرید|پرداخت/.test(clean);
  const kind: 'واریز' | 'برداشت' = isDeposit ? 'واریز' : /برداشت|کسر|خرید|انتقال/.test(clean) ? 'برداشت' : 'واریز';

  const bankFound = KNOWN_BANKS.find((b) => clean.includes(b));
  const bankName = bankFound ? `بانک ${bankFound}` : 'بانک ملت';

  const refMatch = clean.match(/(?:پیگیری|مرجع|شماره|ref|trn)[:\s#-]*(\d{4,16})/i);
  const dateMatch = clean.match(/(140\d\/\d{1,2}\/\d{1,2})/);

  return {
    amountIrr,
    kind,
    bankName,
    refCode: refMatch ? refMatch[1] : `SMS-${String(Date.now()).slice(-6)}`,
    date: dateMatch ? dateMatch[1] : getTodayShamsi(),
    description: rawSms.trim().slice(0, 110),
  };
}

export function parseBulkCsvProducts(csvText: string): Omit<InventoryItem, 'id'>[] {
  const lines = normalizeDigitsToAscii(csvText || '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  const items: Omit<InventoryItem, 'id'>[] = [];
  for (let i = 0; i < lines.length; i += 1) {
    const delim = lines[i].includes('\t') ? '\t' : ',';
    const cols = lines[i].split(delim).map((c) => c.trim().replace(/^"|"$/g, ''));
    if (cols.length < 2) continue;
    const firstLower = cols[0].toLowerCase();
    if (i === 0 && (firstLower === 'sku' || firstLower.includes('کد') || firstLower.includes('نام'))) {
      continue;
    }
    const sku = cols[0] || `SKU-${1000 + i}`;
    const name = cols[1];
    if (!name) continue;
    const category = cols[2] || 'نخ و منسوجات';
    const warehouse = cols[3] || 'انبار مرکزی FIFO';
    const qtyOnHand = Math.max(0, Number(cols[4]) || 0);
    const unit = cols[5] || 'کیلوگرم';
    const rawCost = Number(cols[6]);
    const fifoUnitCost = Number.isFinite(rawCost) && rawCost > 0 ? Math.round(rawCost) : 0;
    const rawWholesale = Number(cols[7]);
    const salePriceWholesale =
      Number.isFinite(rawWholesale) && rawWholesale > 0 ? Math.round(rawWholesale) : 0;
    const lotNumber = cols[8] || 'LOT-1404';
    const shelfLocation = cols[9] || 'A-01';
    const originCountry = cols[10] || 'ایران';
    const denier = cols[11] || '';

    items.push({
      sku,
      barcode: `626${String(100000 + i).slice(0, 6)}`,
      name,
      category,
      warehouse,
      shelfLocation,
      originCountry,
      denier,
      qtyOnHand,
      reorderPoint: 0,
      maxStockLevel: Math.max(0, Math.round(qtyOnHand)),
      unit,
      fifoUnitCost,
      purchasePrice: fifoUnitCost,
      salePriceWholesale,
      salePricePartner: salePriceWholesale,
      salePriceRetail: salePriceWholesale,
      salePriceVip: salePriceWholesale,
      totalValue: Math.round(qtyOnHand * fifoUnitCost),
      lastBatchDate: getTodayShamsi(),
      lotNumber,
      cartonCount: qtyOnHand > 0 ? Math.max(1, Math.round(qtyOnHand / 25)) : 0,
      bobbinCount: 0,
    });
  }
  return items;
}

export function parseBatchChequesText(rawText: string): Omit<ChequeItem, 'id'>[] {
  const lines = normalizeDigitsToAscii(rawText || '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  const out: Omit<ChequeItem, 'id'>[] = [];
  for (let i = 0; i < lines.length; i += 1) {
    const delim = lines[i].includes('\t') ? '\t' : lines[i].includes('|') ? '|' : ',';
    const cols = lines[i].split(delim).map((c) => c.trim());
    if (cols.length < 4) continue;
    const chequeNumber = cols[0];
    const second = cols[1] || '';
    const hasSayadi = cols.length >= 6 && /^\d{16}$/.test(second);
    const sayadiId = hasSayadi ? second : undefined;
    const party = hasSayadi ? cols[2] : cols[1];
    const bank = hasSayadi ? cols[3] : cols[2];
    const dueDate = hasSayadi ? cols[4] : cols[3];
    const amount = Number(hasSayadi ? cols[5] : cols[4]) || 0;
    const typeCol = hasSayadi ? cols[6] : cols[5];
    const type: 'دریافتنی' | 'پرداختنی' = typeCol?.includes('پرداخت') ? 'پرداختنی' : 'دریافتنی';
    if (!chequeNumber || !party || amount <= 0) continue;
    out.push({
      chequeNumber,
      sayadiId,
      party,
      bank: bank || 'بانک ملت',
      dueDate: dueDate || getTodayShamsi(),
      amount,
      type,
      status: 'در جریان',
    });
  }
  return out;
}

export function detectDuplicateJournal(
  candidate: {
    accountCode: string;
    debit: number;
    credit: number;
    date: string;
    description?: string;
  },
  existing: JournalEntry[]
): JournalEntry | null {
  const candAmt = Math.max(candidate.debit, candidate.credit);
  if (candAmt <= 0) return null;
  const candDate = normalizeDigitsToAscii(candidate.date);
  return (
    existing.find((j) => {
      const sameDate = normalizeDigitsToAscii(j.date) === candDate;
      const sameAccount = j.accountCode === candidate.accountCode;
      const jAmt = Math.max(j.debit, j.credit);
      const sameAmount = jAmt === candAmt;
      return sameDate && sameAccount && sameAmount;
    }) ?? null
  );
}

export function parseBatchPartiesRows(rows: string[][]): PartyRecord[] {
  const out: PartyRecord[] = [];
  for (let i = 0; i < rows.length; i += 1) {
    const cols = rows[i].map((c) => c.trim());
    if (cols.length < 2) continue;
    const head = normalizeFuzzyText(cols.join(' '));
    if (i === 0 && (head.includes('نام') || head.includes('name') || head.includes('کد تفصیلی'))) {
      continue;
    }
    const code = normalizeDigitsToAscii(cols[0]) || `P-${300 + i}`;
    const name = cols[1];
    if (!name) continue;
    const typeRaw = normalizeFuzzyText(cols[2] || '');
    const partyType: PartyRecord['partyType'] = typeRaw.includes('تامین') || typeRaw.includes('vendor') || typeRaw.includes('فروشنده')
      ? 'vendor'
      : typeRaw.includes('بازاریاب') || typeRaw.includes('broker')
      ? 'broker'
      : typeRaw.includes('هر دو') || typeRaw.includes('both')
      ? 'both'
      : 'customer';
    const nationalId = normalizeDigitsToAscii(cols[3] || '');
    const economicCode = normalizeDigitsToAscii(cols[4] || '');
    const phone = normalizeDigitsToAscii(cols[5] || '');
    const city = cols[6] || 'تهران';
    const creditLimit = Math.max(0, Number(normalizeDigitsToAscii(cols[7] || '0').replace(/[^0-9.-]/g, '')) || 0);
    const openingBalance = Number(normalizeDigitsToAscii(cols[8] || '0').replace(/[^0-9.-]/g, '')) || 0;

    out.push({
      id: `p-imp-${Date.now()}-${i}`,
      code,
      name,
      partyType,
      nationalId,
      economicCode,
      phone,
      email: '',
      city,
      address: '',
      creditLimit,
      priceTier: 'wholesale',
      discountPct: 0,
      openingBalance,
      status: 'فعال',
    });
  }
  return out;
}

export function parseBatchJournalsRows(rows: string[][], nextSeqStart: number): JournalEntry[] {
  const out: JournalEntry[] = [];
  for (let i = 0; i < rows.length; i += 1) {
    const cols = rows[i].map((c) => c.trim());
    if (cols.length < 4) continue;
    const head = normalizeFuzzyText(cols.join(' '));
    if (i === 0 && (head.includes('تاریخ') || head.includes('مبلغ') || head.includes('حساب') || head.includes('account'))) {
      continue;
    }
    // Format: [date, accountCode, accountName, description, amount, counterAccountCode?, partyName?]
    const dateRaw = normalizeDigitsToAscii(cols[0]).replace(/-/g, '/');
    const date = /^\d{4}\/\d{1,2}\/\d{1,2}$/.test(dateRaw) ? dateRaw : getTodayShamsi();
    const accountCode = normalizeDigitsToAscii(cols[1]) || '10201';
    const accountName = cols[2] || `حساب ${accountCode}`;
    const description = cols[3] || 'سند وارداتی گروهی';
    const amount = Math.abs(Math.round(Number(normalizeDigitsToAscii(cols[4] || '0').replace(/[^0-9.-]/g, '')) || 0));
    if (amount <= 0) continue;
    const counterCode = normalizeDigitsToAscii(cols[5] || '10101') || '10101';
    const partyName = cols[6] || undefined;
    const docNumber = `DOC-1404-${String(nextSeqStart + out.length)}`;

    out.push({
      id: `j-imp-${Date.now()}-${i}`,
      docNumber,
      date,
      description,
      accountCode,
      accountName,
      partyName,
      costCenter: 'ستاد مرکزی',
      voucherType: 'عمومی',
      debit: amount,
      credit: amount,
      status: 'پیش‌نویس',
      reference: 'BATCH-IMPORT',
      lineItems: [
        { accountCode, accountName, description, partyName, debit: amount, credit: 0 },
        { accountCode: counterCode, accountName: `حساب متقابل ${counterCode}`, description, partyName, debit: 0, credit: amount },
      ],
    });
  }
  return out;
}

