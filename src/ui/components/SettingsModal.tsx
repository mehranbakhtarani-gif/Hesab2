import { Icon } from './Icon';
import { DiagnosticsPanel, SettingsStatusBar } from './DiagnosticsPanel';
import { OpeningBalanceWizardModal } from './HolooCorporatePanels';
import React, { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { ModalPortal } from './ModalPortal';
import { SettingsBackupTab } from './settings/SettingsBackupTab';
import { SettingsP2PTab } from './settings/SettingsP2PTab';
import { NoCodeSchemaRbacPanel } from './settings/NoCodeSchemaRbacPanel';
import { BH_SPRING, BH_TRANSITION_FAST, ToggleSquash, useMotionAllowed } from './MotionPrimitives';
import {
  CURRENCY_META,
  RBAC_PERMISSION_LABELS,
  RBAC_ROLE_PRESETS,
  toPersianDigits,
  USER_ROLE_LABELS,
} from '../../core/domain/accountingData';
import { hashOperatorPin } from '../../core/domain/accountingCore';
import {
  changeDevicePasscode,
  getLastAuthDeviceId,
  hasDeviceCredential,
  sanitizePermissionsForRole,
  verifyRbacOrOperatorPin,
} from '../../core/auth';
import { getSyncDeviceInfo } from '../../core/sync/types';
import { playAudioCue, UI_ACCENT_PRESETS } from '../../core/services/enterpriseEngines';
import {
  AccountNode,
  CompanyRegistryEntry,
  CompanySettings,
  CustomThemeColors,
  ForeignCurrencyCode,
  InventoryItem,
  InvoiceAccentColor,
  InvoiceFontFamily,
  InvoicePaperSize,
  InvoicePrintSettings,
  InvoiceTemplateStyle,
  InvoiceUnitMode,
  JournalEntry,
  LocalSnapshotRecord,
  PartyRecord,
  RbacOperatorRecord,
  RbacPermissions,
  ThemeMode,
  TopBarPreferences,
  UserPreferences,
  UserRole,
} from '../../core/domain/types';

export type SettingsTabKey = 'profile' | 'company' | 'invoice' | 'schema' | 'backup' | 'p2p' | 'diagnostics';

interface SettingsModalProps {
  open: boolean;
  initialTab?: SettingsTabKey;
  themeMode: ThemeMode;
  onChangeThemeMode: (mode: ThemeMode) => void;
  role: UserRole;
  onChangeRole: (role: UserRole) => void;
  operators: RbacOperatorRecord[];
  onAddOperator: (op: RbacOperatorRecord) => void;
  onSwitchOperator: (op: RbacOperatorRecord) => void;
  onToggleOperatorActive: (id: string) => void;
  onUpdateOperatorPin?: (id: string, pinHash: string) => void;
  userPrefs: UserPreferences;
  onUpdateUserPrefs: (next: UserPreferences) => void;
  company: CompanySettings;
  onUpdateCompany: (next: CompanySettings) => void;
  companies?: CompanyRegistryEntry[];
  activeCompanyId?: string;
  onSwitchOrCreateCompany?: (input: { companyId?: string; companyName: string; fiscalYear: string }) => Promise<void> | void;
  invoiceSettings: InvoicePrintSettings;
  onUpdateInvoiceSettings: (next: InvoicePrintSettings) => void;
  snapshots: LocalSnapshotRecord[];
  onCreateSnapshot: (label: string) => void;
  onRestoreSnapshot: (snap: LocalSnapshotRecord) => void;
  onDeleteSnapshot: (id: string) => void;
  onImportBackup: (jsonText: string) => void;
  onSelectiveReset: (scope: 'invoices' | 'journals' | 'settings') => void;
  onResetDemo: () => void;
  onOpenFreshStoreWizard?: () => void;
  compactHeaderNav?: boolean;
  onToggleCompactHeaderNav?: () => void;
  onSyncRelayNow?: () => Promise<void> | void;
  parties?: PartyRecord[];
  inventory?: InventoryItem[];
  accounts?: AccountNode[];
  onEmitOpeningJournal?: (journal: JournalEntry) => void;
  onClose: () => void;
  onNotify: (msg: string) => void;
}

const TEMPLATE_OPTIONS: { id: InvoiceTemplateStyle; title: string }[] = [
  { id: 'modern_textile', title: 'مدرن بازرگانی' },
  { id: 'official_tax', title: 'رسمی شرکتی' },
  { id: 'holoo_classic', title: 'کلاسیک شرکتی' },
  { id: 'compact_a5', title: 'نیم‌برگ سریع (A5)' },
];

const ACCENT_COLORS: { id: InvoiceAccentColor; label: string; swatch: string }[] = [
  { id: 'rose', label: 'زرشکی بیلیون', swatch: 'bg-[#B50C08]' },
  { id: 'teal', label: 'فیروزه‌ای', swatch: 'bg-teal-700' },
  { id: 'navy', label: 'سرمه‌ای رسمی', swatch: 'bg-blue-900' },
  { id: 'emerald', label: 'زمردی', swatch: 'bg-emerald-700' },
  { id: 'slate', label: 'ذغالی رسمی', swatch: 'bg-slate-800' },
];

const FONT_OPTIONS: { id: InvoiceFontFamily; label: string }[] = [
  { id: 'vazirmatn', label: 'وزیرمتن (استاندارد)' },
  { id: 'iransans', label: 'ایران‌سنس' },
  { id: 'shabnam', label: 'شبنم' },
  { id: 'tahoma', label: 'تاهوما اداری' },
  { id: 'naskh', label: 'بی‌نازنین / رسمی' },
];

const SECTION_LABELS: Record<'header' | 'parties' | 'items' | 'totals' | 'footer', string> = {
  header: 'سربرگ و لوگو',
  parties: 'مشخصات طرفین',
  items: 'جدول اقلام کالا',
  totals: 'جمع کل و مالیات',
  footer: 'QR و امضا',
};

export const SettingsModal: React.FC<SettingsModalProps> = ({
  open,
  initialTab = 'profile',
  themeMode,
  onChangeThemeMode,
  role,
  onChangeRole,
  operators,
  onAddOperator,
  onSwitchOperator,
  onToggleOperatorActive,
  onUpdateOperatorPin,
  userPrefs,
  onUpdateUserPrefs,
  company,
  onUpdateCompany,
  companies = [],
  activeCompanyId,
  onSwitchOrCreateCompany,
  invoiceSettings,
  onUpdateInvoiceSettings,
  snapshots,
  onCreateSnapshot,
  onRestoreSnapshot,
  onDeleteSnapshot,
  onImportBackup,
  onSelectiveReset,
  onResetDemo,
  onOpenFreshStoreWizard,
  compactHeaderNav = false,
  onToggleCompactHeaderNav,
  onSyncRelayNow,
  parties = [],
  inventory = [],
  accounts,
  onEmitOpeningJournal,
  onClose,
  onNotify,
}) => {
  const [activeTab, setActiveTab] = useState<SettingsTabKey>(initialTab);
  const [openingWizardOpen, setOpeningWizardOpen] = useState(false);
  const [settingsSearch, setSettingsSearch] = useState('');
  const [operatorSearch, setOperatorSearch] = useState('');
  const [currentPinInput, setCurrentPinInput] = useState('');
  const [newPinInput, setNewPinInput] = useState('');
  const [pinMsg, setPinMsg] = useState('');
  const [newOpName, setNewOpName] = useState('');
  const [newOpEmail, setNewOpEmail] = useState('');
  const [newOpRole, setNewOpRole] = useState<UserRole>('auditor');
  const [newOpPin, setNewOpPin] = useState('');
  const [pinEditOpId, setPinEditOpId] = useState<string | null>(null);
  const [opCurrentPinDraft, setOpCurrentPinDraft] = useState('');
  const [opPinDraft, setOpPinDraft] = useState('');
  const [newCompanyDraftName, setNewCompanyDraftName] = useState('');
  const [newCompanyDraftFy, setNewCompanyDraftFy] = useState('1405');
  const motionAllowed = useMotionAllowed();

  useEffect(() => {
    if (open) {
      setActiveTab(initialTab);
    }
  }, [open, initialTab]);

  if (!open) return null;

  const canManageSettings = Boolean(userPrefs.permissions.canManageSettings);
  const canDeleteRecords = Boolean(userPrefs.permissions.canDeleteRecords);

  const customColors: CustomThemeColors = userPrefs.customThemeColors ?? {
    primaryHex: '#B50C08',
    accentHex: '#0369A1',
    warningHex: '#EA580C',
    dangerHex: '#BA1A1A',
  };

  const topBarPrefs: TopBarPreferences = userPrefs.topBarPrefs ?? {
    showClock: true,
    showAudioToggle: true,
    showCurrencyToggle: true,
    showQuickSearch: true,
  };

  const SEARCH_HINTS: { kw: string; label: string; tab: SettingsTabKey }[] = [
    { kw: 'pin رمز قفل امنیتی گاوصندوق', label: 'رمز PIN، قفل دستگاه و گاوصندوق', tab: 'profile' },
    { kw: 'تم اورا رنگ صوتی rbac اپراتور ساعت نوار', label: 'پوسته، ۴ رنگ سفارشی، نوار بالا و RBAC', tab: 'profile' },
    { kw: 'شرکت مالی شبا شناسه سال مالی قفل دوره', label: 'دفاتر چندشرکتی، سال مالی و اطلاعات حقوقی', tab: 'company' },
    { kw: 'لوگو فونت فاکتور چاپ واحد', label: 'طراحی فاکتور و فونت چاپ', tab: 'invoice' },
    { kw: 'فیلد سفارشی nocode rbac دسترسی ستون ماتریس', label: 'فیلدهای سفارشی و دسترسی فیلدی (No-Code)', tab: 'schema' },
    { kw: 'اسنپ شات بکاپ json رمزگذاری پوشه بازنشانی', label: 'اسنپ‌شات، بکاپ رمزگذاری‌شده و پوشه محلی', tab: 'backup' },
    { kw: 'p2p مش همگام سازی آفلاین کیفیت رندر pwa اعلان', label: 'شبکه P2P، نرخ رندر، اسکرول مجازی و نصب PWA', tab: 'p2p' },
    { kw: 'تست عیب یابی سلامت دیاگنوستیک supabase webrtc outbox صف', label: 'پنل تست و عیب‌یابی سیستم', tab: 'diagnostics' },
  ];
  const matchedHints = settingsSearch.trim()
    ? SEARCH_HINTS.filter((h) => {
        const q = settingsSearch.trim().toLowerCase();
        return h.kw.toLowerCase().includes(q) || h.label.toLowerCase().includes(q);
      })
    : [];

  const sectionOrder = invoiceSettings.sectionOrder ?? ['header', 'parties', 'items', 'totals', 'footer'];

  const handlePhotoUpload = (
    e: React.ChangeEvent<HTMLInputElement>,
    target: 'avatar' | 'logo'
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        if (target === 'avatar') {
          onUpdateUserPrefs({ ...userPrefs, profilePhotoDataUrl: reader.result });
          onNotify('تصویر پروفایل اپراتور ذخیره شد.');
        } else {
          onUpdateInvoiceSettings({ ...invoiceSettings, logoDataUrl: reader.result });
          onNotify('لوگوی اختصاصی فاکتور ذخیره شد.');
        }
      }
    };
    reader.readAsDataURL(file);
  };

  const moveInvoiceCol = (index: number, dir: -1 | 1) => {
    const target = index + dir;
    if (target < 0 || target >= invoiceSettings.columnOrder.length) return;
    const next = [...invoiceSettings.columnOrder];
    const [moved] = next.splice(index, 1);
    next.splice(target, 0, moved);
    onUpdateInvoiceSettings({ ...invoiceSettings, columnOrder: next });
  };

  const moveSection = (index: number, dir: -1 | 1) => {
    const target = index + dir;
    if (target < 0 || target >= sectionOrder.length) return;
    const next = [...sectionOrder];
    const [moved] = next.splice(index, 1);
    next.splice(target, 0, moved);
    onUpdateInvoiceSettings({ ...invoiceSettings, sectionOrder: next });
  };

  return (
    <ModalPortal>
    <motion.div
      initial={motionAllowed ? { opacity: 0 } : false}
      animate={{ opacity: 1 }}
      exit={motionAllowed ? { opacity: 0 } : undefined}
      transition={BH_TRANSITION_FAST}
      className="fixed inset-0 z-[90] flex items-end sm:items-center justify-center p-0 sm:p-4 bg-slate-950/60 backdrop-blur-sm no-print"
      role="dialog"
      aria-modal="true"
      aria-label="تنظیمات کاربری، شرکت و فاکتور"
      onClick={onClose}
    >
      <motion.div
        initial={motionAllowed ? { opacity: 0, scale: 0.95, y: 12 } : false}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={motionAllowed ? { opacity: 0, scale: 0.96, y: 8 } : undefined}
        transition={BH_SPRING}
        className="w-full max-w-4xl rounded-t-3xl sm:rounded-2xl bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant shadow-2xl bh-dialog-shell"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Pinned Header: Title + Compact Search + Status Bar + Tabs (never overlaps scrolled cards) */}
        <div className="bh-dialog-header p-3 sm:px-5 sm:pt-4 pb-2 border-b border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-low flex flex-col gap-2">
          {/* Row 1: Title + Compact Search Bar + Close Button */}
          <div className="flex flex-wrap sm:flex-nowrap items-center justify-between gap-2">
            <div className="min-w-0 flex-1">
              <h2 className="font-title text-[14.5px] sm:text-[16px] font-bold leading-snug truncate">
                تنظیمات جامع بیلیون حساب
              </h2>
              <p className="hidden sm:block text-[11px] text-light-on-surface-variant dark:text-dark-on-surface-variant truncate">
                ظاهر، اپراتورهای RBAC، فاکتور، پشتیبان و عیب‌یابی سیستم
              </p>
            </div>

            <div className="flex items-center gap-2 w-full sm:w-auto shrink-0">
              <div className="bh-search-bar flex-1 sm:flex-none sm:w-60">
                <Icon name="search" className="w-[14px] h-[14px] text-light-on-surface-variant shrink-0" />
                <input
                  type="text"
                  value={settingsSearch}
                  onChange={(e) => setSettingsSearch(e.target.value)}
                  placeholder="جستجو در تنظیمات..."
                  aria-label="جستجو در تنظیمات"
                  className="bh-search-input"
                />
                {settingsSearch && (
                  <button
                    type="button"
                    onClick={() => setSettingsSearch('')}
                    aria-label="پاک کردن جستجو"
                    className="bh-tab-chip text-light-on-surface-variant hover:text-light-primary cursor-pointer shrink-0 p-0.5"
                  >
                    <Icon name="close" className="w-[13px] h-[13px]" />
                  </button>
                )}
              </div>

              <button
                type="button"
                onClick={onClose}
                aria-label="بستن تنظیمات"
                className="w-8 h-8 rounded-full bg-light-surface-container-low dark:bg-dark-surface-container hover:bg-light-surface-container flex items-center justify-center cursor-pointer shrink-0"
              >
                <Icon name="close" className="w-[17px] h-[17px]" />
              </button>
            </div>
          </div>

          {matchedHints.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {matchedHints.map((h) => (
                <button
                  key={h.label}
                  type="button"
                  onClick={() => {
                    setActiveTab(h.tab);
                    setSettingsSearch('');
                  }}
                  className="bh-tab-chip px-2.5 py-1 rounded-full bg-indigo-600/10 text-indigo-700 dark:text-indigo-300 text-[11px] font-semibold cursor-pointer"
                >
                  پرش به: {h.label}
                </button>
              ))}
            </div>
          )}

          {/* Persistent System & Sync Status Bar (hidden on tiny <640px sheets to preserve scroll space) */}
          <div className="hidden sm:block">
            <SettingsStatusBar
              onOpenDiagnostics={activeTab !== 'diagnostics' ? () => setActiveTab('diagnostics') : undefined}
            />
          </div>

          {/* Settings Tabs */}
          <div className="flex items-center gap-1 overflow-x-auto md:flex-wrap p-1 rounded-2xl bg-light-surface-container-low/70 dark:bg-dark-surface-container/70 border border-light-outline-variant/60 dark:border-dark-outline-variant/60 no-scrollbar">
            {[
              { id: 'profile' as const, label: 'کاربر و تم', icon: 'person' },
              { id: 'company' as const, label: 'اطلاعات شرکت', icon: 'business' },
              { id: 'invoice' as const, label: 'فاکتور و چاپ', icon: 'receipt_long' },
              { id: 'schema' as const, label: 'فیلدها و دسترسی (No-Code)', icon: 'settings_suggest' },
              { id: 'backup' as const, label: 'پشتیبان و اسنپ‌شات', icon: 'backup' },
              { id: 'p2p' as const, label: 'همگام‌سازی و سیستم', icon: 'hub' },
              { id: 'diagnostics' as const, label: 'تست و عیب‌یابی', icon: 'monitor_heart' },
            ].map((tab) => {
              const isActive = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`relative bh-tab-chip inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11.5px] font-semibold cursor-pointer whitespace-nowrap shrink-0 transition-colors ${
                    isActive
                      ? 'text-white'
                      : 'bg-light-surface-container-low dark:bg-dark-surface-container text-light-on-surface-variant dark:text-dark-on-surface-variant hover:bg-light-surface-container'
                  }`}
                >
                  {isActive && (
                    <motion.span
                      layoutId="settings-modal-tab-pill"
                      transition={BH_SPRING}
                      className="absolute inset-0 rounded-full bg-light-primary dark:bg-dark-primary-container shadow-sm"
                    />
                  )}
                  <span className="relative z-10 inline-flex items-center gap-1.5">
                    <Icon name={tab.icon} className="w-[14px] h-[14px]" />
                    <span>{tab.label}</span>
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Independent Scrollable Tab Body */}
        <div className="bh-dialog-body p-4 sm:p-5">
          <AnimatePresence mode="wait" initial={false}>
            <motion.div
              key={activeTab}
              initial={motionAllowed ? { opacity: 0, y: 6 } : false}
              animate={{ opacity: 1, y: 0 }}
              exit={motionAllowed ? { opacity: 0, y: -4 } : undefined}
              transition={BH_TRANSITION_FAST}
              className="flex flex-col gap-4"
            >

        {/* TAB 1: Profile, Theme/Aura, Accent Swatches, Audio Cues & Multi-Operator RBAC */}
        {activeTab === 'profile' && (
          <div className="flex flex-col gap-4 text-[12px]">
            {/* Profile Photo + Info */}
            <div className="flex flex-wrap items-center gap-3 p-3 rounded-xl bg-light-surface-container-low/75 dark:bg-dark-surface-container/75 border border-light-outline-variant">
              {userPrefs.profilePhotoDataUrl ? (
                <img
                  src={userPrefs.profilePhotoDataUrl}
                  alt={userPrefs.displayName}
                  className="w-12 h-12 rounded-full object-cover border border-light-primary"
                />
              ) : (
                <div className="w-12 h-12 rounded-full bg-light-primary text-white flex items-center justify-center font-bold text-[16px]">
                  {userPrefs.displayName.slice(0, 1)}
                </div>
              )}
              <div className="w-full sm:w-auto sm:flex-1 min-w-0 grid grid-cols-1 sm:grid-cols-3 gap-2">
                <input
                  type="text"
                  value={userPrefs.displayName}
                  onChange={(e) => onUpdateUserPrefs({ ...userPrefs, displayName: e.target.value })}
                  placeholder="نام اپراتور..."
                  className="px-2.5 py-1.5 rounded-lg bg-white dark:bg-dark-surface-container-low border border-light-outline-variant"
                />
                <input
                  type="email"
                  dir="ltr"
                  value={userPrefs.email}
                  onChange={(e) => onUpdateUserPrefs({ ...userPrefs, email: e.target.value })}
                  placeholder="ایمیل..."
                  className="px-2.5 py-1.5 rounded-lg bg-white dark:bg-dark-surface-container-low border border-light-outline-variant font-mono"
                />
                <div className="flex items-center gap-1.5">
                  <label className="px-3 py-1.5 rounded-lg bg-light-primary text-white text-[11px] font-semibold cursor-pointer">
                    آپلود عکس پروفایل
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={(e) => handlePhotoUpload(e, 'avatar')}
                    />
                  </label>
                  {userPrefs.profilePhotoDataUrl && (
                    <button
                      type="button"
                      onClick={() => onUpdateUserPrefs({ ...userPrefs, profilePhotoDataUrl: '' })}
                      className="px-2 py-1.5 rounded-lg bg-light-error-container text-light-on-error-container text-[11px] cursor-pointer"
                    >
                      حذف
                    </button>
                  )}
                </div>
              </div>
            </div>

            {/* Theme Mode, Accent Color, Audio Feedback */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <label className="flex flex-col gap-1">
                <span className="font-semibold">پوسته سه حالته نمایش</span>
                <select
                  value={themeMode}
                  onChange={(e) => onChangeThemeMode(e.target.value as ThemeMode)}
                  className="px-2.5 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant"
                >
                  <option value="light">حالت روز (انبار روشن)</option>
                  <option value="dark">حالت شب (انبار شب)</option>
                  <option value="aura">حالت اورا (شب + افکت شفق)</option>
                </select>
              </label>

              <label className="flex flex-col gap-1">
                <span className="font-semibold">واحد نمایش پول</span>
                <select
                  value={userPrefs.currencyUnit}
                  onChange={(e) =>
                    onUpdateUserPrefs({ ...userPrefs, currencyUnit: e.target.value as 'IRR' | 'IRT' })
                  }
                  className="px-2.5 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant"
                >
                  <option value="IRR">ریال ایران (IRR)</option>
                  <option value="IRT">تومان (IRT)</option>
                </select>
              </label>

              <label className="flex flex-col gap-1">
                <span className="font-semibold">تراکم جداول</span>
                <select
                  value={userPrefs.tableDensity}
                  onChange={(e) =>
                    onUpdateUserPrefs({
                      ...userPrefs,
                      tableDensity: e.target.value as 'comfortable' | 'compact',
                    })
                  }
                  className="px-2.5 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant"
                >
                  <option value="comfortable">راحت (استاندارد)</option>
                  <option value="compact">فشرده (تراکم بالا)</option>
                </select>
              </label>

              <label className="flex flex-col gap-1">
                <span className="font-semibold">قفل خودکار جلسه</span>
                <select
                  value={userPrefs.idleLockMinutes}
                  onChange={(e) =>
                    onUpdateUserPrefs({
                      ...userPrefs,
                      idleLockMinutes: Number(e.target.value) as 0 | 1 | 5 | 15,
                    })
                  }
                  className="px-2.5 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant"
                >
                  <option value={0}>خاموش</option>
                  <option value={1}>۱ دقیقه بی‌فعالیتی</option>
                  <option value={5}>۵ دقیقه بی‌فعالیتی</option>
                  <option value={15}>۱۵ دقیقه بی‌فعالیتی</option>
                </select>
              </label>
            </div>

            {/* UI Accent Presets, 4-Color Customizer, TopBar Preferences & Sound Feedback */}
            <div className="p-3 rounded-xl bg-light-surface-container-low/70 dark:bg-dark-surface-container/70 border border-light-outline-variant space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-bold">رنگ تاکیدی رابط کاربری (Accent Theme):</span>
                <div className="flex flex-wrap items-center gap-1.5">
                  {UI_ACCENT_PRESETS.map((preset) => (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => {
                        onUpdateUserPrefs({
                          ...userPrefs,
                          uiAccentPreset: preset.id,
                          customThemeColors: {
                            ...customColors,
                            primaryHex: preset.primaryHex,
                          },
                        });
                        onNotify(`رنگ تاکیدی به «${preset.label}» تغییر یافت.`);
                      }}
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border text-[11px] cursor-pointer ${
                        (userPrefs.uiAccentPreset ?? 'aura-luminous') === preset.id
                          ? 'border-light-primary font-bold bg-white dark:bg-dark-surface-container-low'
                          : 'border-transparent'
                      }`}
                    >
                      <span className={`w-3 h-3 rounded-full ${preset.swatchClass}`} />
                      <span>{preset.label}</span>
                    </button>
                  ))}
                </div>
              </div>

              {/* 4-Color Granular UI Theme Customizer */}
              <div className="pt-2 border-t border-light-outline-variant space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-bold">شخصی‌ساز ۴ رنگ زنده رابط کاربری (Live Theme Palette):</span>
                  <button
                    type="button"
                    onClick={() => {
                      onUpdateUserPrefs({
                        ...userPrefs,
                        uiAccentPreset: 'aura-luminous',
                        customThemeColors: {
                          primaryHex: '#3525CD',
                          accentHex: '#4CB8DA',
                          warningHex: '#EA580C',
                          dangerHex: '#DC2626',
                        },
                      });
                      onNotify('رنگ‌های استاندارد اورا لومینوس بازنشانی شد.');
                    }}
                    className="px-2 py-0.5 rounded bg-light-surface-container dark:bg-dark-surface-container-high text-[11px] font-semibold cursor-pointer"
                  >
                    بازنشانی ۴ رنگ پیش‌فرض
                  </button>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
                  {(
                    [
                      { key: 'primaryHex', label: 'رنگ اصلی (Primary)' },
                      { key: 'accentHex', label: 'رنگ تاکیدی (Accent)' },
                      { key: 'warningHex', label: 'هشدار (Warning)' },
                      { key: 'dangerHex', label: 'خطر / بحرانی (Danger)' },
                    ] as const
                  ).map((c) => (
                    <label
                      key={c.key}
                      className="flex items-center justify-between gap-2 p-2 rounded-lg bg-white/80 dark:bg-dark-surface-container-low border border-light-outline-variant cursor-pointer min-w-0"
                    >
                      <span className="text-[11px] font-semibold truncate">{c.label}</span>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <span className="font-mono text-[11px] text-light-on-surface-variant" dir="ltr">
                          {customColors[c.key]}
                        </span>
                        <input
                          type="color"
                          aria-label={c.label}
                          value={customColors[c.key]}
                          onChange={(e) =>
                            onUpdateUserPrefs({
                              ...userPrefs,
                              customThemeColors: { ...customColors, [c.key]: e.target.value },
                            })
                          }
                          className="w-6 h-6 rounded border-0 bg-transparent cursor-pointer p-0"
                        />
                      </div>
                    </label>
                  ))}
                </div>
              </div>

              {/* TopBar Item Visibility & Compact Nav */}
              <div className="pt-2 border-t border-light-outline-variant space-y-1.5">
                <div className="font-bold">شخصی‌سازی اقلام نوار بالای صفحه (TopBar Controls):</div>
                <div className="flex flex-wrap gap-3 text-[11.5px]">
                  <ToggleSquash
                    size="sm"
                    label="ساعت دیجیتال فارسی"
                    checked={topBarPrefs.showClock}
                    onChange={(checked) =>
                      onUpdateUserPrefs({
                        ...userPrefs,
                        topBarPrefs: { ...topBarPrefs, showClock: checked },
                      })
                    }
                  />
                  <ToggleSquash
                    size="sm"
                    label="دکمه سریع صدا"
                    checked={topBarPrefs.showAudioToggle}
                    onChange={(checked) =>
                      onUpdateUserPrefs({
                        ...userPrefs,
                        topBarPrefs: { ...topBarPrefs, showAudioToggle: checked },
                      })
                    }
                  />
                  <ToggleSquash
                    size="sm"
                    label="تغییر واحد ریال/تومان"
                    checked={topBarPrefs.showCurrencyToggle}
                    onChange={(checked) =>
                      onUpdateUserPrefs({
                        ...userPrefs,
                        topBarPrefs: { ...topBarPrefs, showCurrencyToggle: checked },
                      })
                    }
                  />
                  <ToggleSquash
                    size="sm"
                    label="دکمه جستجوی سریع"
                    checked={topBarPrefs.showQuickSearch}
                    onChange={(checked) =>
                      onUpdateUserPrefs({
                        ...userPrefs,
                        topBarPrefs: { ...topBarPrefs, showQuickSearch: checked },
                      })
                    }
                  />
                  {onToggleCompactHeaderNav && (
                    <ToggleSquash
                      size="sm"
                      label="نوار ناوبری فشرده"
                      checked={compactHeaderNav}
                      onChange={() => onToggleCompactHeaderNav()}
                      className="text-light-tertiary"
                    />
                  )}
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-light-outline-variant">
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={Boolean(userPrefs.audioFeedbackEnabled)}
                    onChange={(e) =>
                      onUpdateUserPrefs({ ...userPrefs, audioFeedbackEnabled: e.target.checked })
                    }
                  />
                  <span className="font-semibold">بازخورد صوتی هوشمند (Web Audio Feedback) هنگام ثبت سند</span>
                </label>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => playAudioCue('success', true)}
                    className="px-2.5 py-1 rounded-lg bg-emerald-600/15 text-emerald-700 dark:text-emerald-300 text-[11px] font-semibold cursor-pointer"
                  >
                    تست صدای تایید
                  </button>
                  <button
                    type="button"
                    onClick={() => playAudioCue('warning', true)}
                    className="px-2.5 py-1 rounded-lg bg-amber-500/15 text-amber-800 dark:text-amber-300 text-[11px] font-semibold cursor-pointer"
                  >
                    تست صدای هشدار
                  </button>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="flex items-center justify-between p-3 rounded-xl bg-light-surface-container-low/70 dark:bg-dark-surface-container/70 border border-light-outline-variant cursor-pointer">
                <div>
                  <div className="font-bold">حالت محرمانگی مبالغ (Privacy Blur)</div>
                  <div className="text-[11px] text-light-on-surface-variant">
                    تار کردن مبالغ حساس تا حرکت ماوس روی رقم
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={userPrefs.privacyBlur}
                  onChange={(e) => onUpdateUserPrefs({ ...userPrefs, privacyBlur: e.target.checked })}
                />
              </label>

              <div className="flex flex-col gap-1.5 p-3 rounded-xl bg-light-surface-container-low/70 dark:bg-dark-surface-container/70 border border-light-outline-variant">
                <span className="font-bold">
                  تغییر رمز شخصی ورود ({getSyncDeviceInfo(getLastAuthDeviceId()).labelFa})
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {hasDeviceCredential(getLastAuthDeviceId()) && (
                    <input
                      type="password"
                      dir="ltr"
                      value={currentPinInput}
                      onChange={(e) => setCurrentPinInput(e.target.value)}
                      placeholder="رمز فعلی"
                      className="w-28 px-2 py-1 rounded bg-white dark:bg-dark-surface-container-low border border-light-outline-variant font-mono"
                    />
                  )}
                  <input
                    type="password"
                    dir="ltr"
                    value={newPinInput}
                    onChange={(e) => setNewPinInput(e.target.value)}
                    placeholder="رمز جدید (حداقل ۴ کاراکتر)"
                    className="flex-1 min-w-[140px] px-2.5 py-1 rounded bg-white dark:bg-dark-surface-container-low border border-light-outline-variant font-mono"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      const activeDev = getLastAuthDeviceId();
                      void (async () => {
                        const res = await changeDevicePasscode(
                          activeDev,
                          currentPinInput,
                          newPinInput
                        );
                        if (!res.ok) {
                          setPinMsg(res.errorFa ?? 'تغییر رمز انجام نشد.');
                          return;
                        }
                        setCurrentPinInput('');
                        setNewPinInput('');
                        setPinMsg('رمز شخصی جدید برای این دستگاه ذخیره شد.');
                      })();
                    }}
                    className="px-3 py-1 rounded bg-light-primary text-white font-semibold cursor-pointer"
                  >
                    ذخیره رمز
                  </button>
                </div>
                {pinMsg && <div className="text-[11px] font-semibold text-indigo-700 dark:text-indigo-300">{pinMsg}</div>}
              </div>
            </div>

            {/* Offline Vault Security */}
            <div className="p-3 rounded-xl bg-light-surface-container-low/70 dark:bg-dark-surface-container/70 border border-light-outline-variant flex flex-wrap items-center justify-between gap-3">
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={Boolean(userPrefs.offlineVaultProtected)}
                  onChange={(e) =>
                    onUpdateUserPrefs({ ...userPrefs, offlineVaultProtected: e.target.checked })
                  }
                />
                <div>
                  <div className="font-bold">حفاظت گاوصندوق آفلاین (Offline Vault Encryption)</div>
                  <div className="text-[11px] text-light-on-surface-variant">
                    نشان‌گذاری داده‌های محلی و هشدار الزام رمزگذاری هنگام خروج بکاپ
                  </div>
                </div>
              </label>
              <input
                type="text"
                value={userPrefs.offlineVaultPasswordHint ?? ''}
                onChange={(e) =>
                  onUpdateUserPrefs({ ...userPrefs, offlineVaultPasswordHint: e.target.value })
                }
                placeholder="یادآور رمز گاوصندوق آفلاین..."
                className="w-full sm:w-60 px-2.5 py-1.5 rounded-lg bg-white dark:bg-dark-surface-container-low border border-light-outline-variant text-[11.5px]"
              />
            </div>

            {/* Multi-Operator RBAC Management */}
            <div className="rounded-2xl border border-light-outline-variant dark:border-dark-outline-variant p-4 space-y-3.5 bg-light-surface-container-lowest/50 dark:bg-dark-surface-container-low/50">
              <div className="flex flex-wrap items-center justify-between gap-2.5 pb-2 border-b border-light-outline-variant dark:border-dark-outline-variant">
                <div className="flex items-center gap-2">
                  <Icon name="admin_panel_settings" className="w-[20px] h-[20px] text-light-primary dark:text-dark-primary" />
                  <div>
                    <div className="font-bold text-[13px]">مدیریت اپراتورها و سطح دسترسی پیشرفته (RBAC)</div>
                    <div className="text-[11px] text-light-on-surface-variant">کنترل دسترسی نقش‌محور، فعال‌سازی اپراتورها و تفکیک وظایف</div>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <select
                    aria-label="انتخاب نقش پیش‌فرض سیستم"
                    value={role}
                    onChange={(e) => {
                      const nextRole = e.target.value as UserRole;
                      if (nextRole !== role) {
                        onChangeRole(nextRole);
                      }
                    }}
                    className="px-3 py-1.5 rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant font-bold text-[12px]"
                  >
                    {(Object.keys(USER_ROLE_LABELS) as UserRole[]).map((rk) => (
                      <option key={rk} value={rk}>{USER_ROLE_LABELS[rk]}</option>
                    ))}
                  </select>
                </div>
              </div>

              {!canManageSettings && (
                <div className="px-3 py-2 rounded-xl bg-amber-500/10 border border-amber-500/35 text-[11px] font-semibold text-amber-800 dark:text-amber-300">
                  نقش فعلی شما فاقد مجوز «تنظیمات و مدیریت دسترسی‌ها» است؛ برای تغییر نقش یا اپراتور به رمز تایید مدیر نیاز دارید.
                </div>
              )}

              {/* Operators Grid & Search */}
              <div className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[11.5px] font-bold text-light-on-surface">فهرست اپراتورهای فعال ({operators.length})</span>
                  <div className="bh-search-bar w-full sm:w-48">
                    <Icon name="search" className="w-[13px] h-[13px] text-light-on-surface-variant shrink-0" />
                    <input
                      type="text"
                      placeholder="جستجوی اپراتور..."
                      value={operatorSearch}
                      onChange={(e) => setOperatorSearch(e.target.value)}
                      className="bh-search-input"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                  {operators
                    .filter((op) => {
                      const q = operatorSearch.trim().toLowerCase();
                      if (!q) return true;
                      return (
                        op.fullName.toLowerCase().includes(q) ||
                        op.email.toLowerCase().includes(q) ||
                        USER_ROLE_LABELS[op.role].toLowerCase().includes(q)
                      );
                    })
                    .map((op) => (
                    <div
                      key={op.id}
                      className="p-3 rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant flex flex-col gap-2 shadow-sm"
                    >
                      <div className="flex justify-between items-center">
                        <div className="flex items-center gap-1.5">
                          <span className="w-7 h-7 rounded-full bg-light-primary/15 text-light-primary dark:text-dark-primary font-bold text-[11px] flex items-center justify-center">
                            {op.fullName.charAt(0)}
                          </span>
                          <span className="font-bold text-[12px]">{op.fullName}</span>
                        </div>
                        <span className={`px-2 py-0.5 rounded-full text-[11px] font-bold ${op.active ? 'bg-success-container text-on-success-container' : 'bg-light-error-container text-light-on-error-container'}`}>
                          {op.active ? 'فعال' : 'تعلیق شده'}
                        </span>
                      </div>
                      <div className="text-[11px] text-light-on-surface-variant font-mono truncate">{op.email}</div>
                      <div className="flex items-center justify-between gap-2 text-[11px] font-semibold text-light-tertiary dark:text-dark-tertiary">
                        <span>نقش: {USER_ROLE_LABELS[op.role]}</span>
                        <span
                          className={`px-2 py-0.5 rounded-full text-[11px] font-bold ${
                            op.pinHash
                              ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                              : 'bg-light-surface-container dark:bg-dark-surface-container-high text-light-on-surface-variant'
                          }`}
                        >
                          {op.pinHash ? 'دارای رمز PIN' : 'بدون رمز اختصاصی'}
                        </span>
                      </div>
                      {onUpdateOperatorPin && canManageSettings && pinEditOpId === op.id && (
                        <div className="flex flex-col gap-1.5 p-2 rounded-lg bg-white dark:bg-dark-surface-container-low border border-light-outline-variant">
                          <input
                            type="password"
                            dir="ltr"
                            autoComplete="current-password"
                            value={opCurrentPinDraft}
                            onChange={(e) => setOpCurrentPinDraft(e.target.value)}
                            placeholder="رمز فعلی اپراتور یا مدیر *"
                            className="px-2 py-1 rounded-md bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant text-[11px] font-mono"
                          />
                          <div className="flex flex-wrap items-center gap-1.5">
                            <input
                              type="password"
                              inputMode="numeric"
                              dir="ltr"
                              autoComplete="new-password"
                              maxLength={8}
                              value={opPinDraft}
                              onChange={(e) => setOpPinDraft(e.target.value)}
                              placeholder="PIN جدید (۴ تا ۸ رقم)"
                              className="flex-1 min-w-[90px] px-2 py-1 rounded-md bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant text-[11px] font-mono"
                            />
                            <button
                              type="button"
                              onClick={async () => {
                                const cleaned = opPinDraft.trim();
                                if (cleaned.length < 4) {
                                  onNotify('رمز PIN اپراتور باید حداقل ۴ رقم یا کاراکتر باشد.');
                                  return;
                                }
                                const verifyRes = await verifyRbacOrOperatorPin({
                                  rawPin: opCurrentPinDraft,
                                  activeDeviceId: getLastAuthDeviceId(),
                                  targetOperator: op.pinHash ? op : null,
                                  operators,
                                  requireDevicePasscodeFallback: true,
                                });
                                if (!verifyRes.ok) {
                                  onNotify(verifyRes.errorFa ?? 'رمز فعلی اپراتور یا مدیر صحیح نیست.');
                                  return;
                                }
                                const hashed = await hashOperatorPin(cleaned);
                                onUpdateOperatorPin(op.id, hashed);
                                setOpCurrentPinDraft('');
                                setOpPinDraft('');
                                setPinEditOpId(null);
                                onNotify(`رمز PIN اختصاصی برای ${op.fullName} با موفقیت ذخیره شد.`);
                              }}
                              className="px-2.5 py-1 rounded-md bg-emerald-600 text-white text-[11px] font-bold cursor-pointer"
                            >
                              ذخیره
                            </button>
                            {op.pinHash && (
                              <button
                                type="button"
                                onClick={async () => {
                                  const verifyRes = await verifyRbacOrOperatorPin({
                                    rawPin: opCurrentPinDraft,
                                    activeDeviceId: getLastAuthDeviceId(),
                                    targetOperator: op,
                                    operators,
                                    requireDevicePasscodeFallback: true,
                                  });
                                  if (!verifyRes.ok) {
                                    onNotify(verifyRes.errorFa ?? 'برای حذف رمز PIN وارد کردن رمز فعلی یا مدیر الزامی است.');
                                    return;
                                  }
                                  onUpdateOperatorPin(op.id, '');
                                  setOpCurrentPinDraft('');
                                  setOpPinDraft('');
                                  setPinEditOpId(null);
                                  onNotify(`رمز PIN اختصاصی ${op.fullName} حذف شد.`);
                                }}
                                className="px-2 py-1 rounded-md bg-rose-500/15 text-rose-700 dark:text-rose-300 text-[11px] font-semibold cursor-pointer"
                              >
                                حذف
                              </button>
                            )}
                          </div>
                        </div>
                      )}
                      <div className="flex gap-1.5 pt-1">
                        <button
                          type="button"
                          onClick={() => {
                            onSwitchOperator(op);
                          }}
                          className="flex-1 py-1.5 rounded-lg bg-light-primary text-white text-[11px] font-semibold cursor-pointer shadow-sm hover:opacity-95 min-h-[32px]"
                        >
                          تغییر اپراتور
                        </button>
                        {onUpdateOperatorPin && canManageSettings && (
                          <button
                            type="button"
                            onClick={() => {
                              setPinEditOpId((prev) => (prev === op.id ? null : op.id));
                              setOpCurrentPinDraft('');
                              setOpPinDraft('');
                            }}
                            title="تنظیم یا تغییر رمز PIN اختصاصی"
                            className="px-2.5 py-1.5 rounded-lg border border-light-outline-variant text-[11px] font-semibold cursor-pointer hover:bg-light-surface-container min-h-[32px]"
                          >
                            PIN
                          </button>
                        )}
                        <button
                          type="button"
                          disabled={!canManageSettings}
                          onClick={() => onToggleOperatorActive(op.id)}
                          className="px-2.5 py-1.5 rounded-lg border border-light-outline-variant text-[11px] font-semibold cursor-pointer hover:bg-light-surface-container min-h-[32px] disabled:opacity-45 disabled:cursor-not-allowed"
                        >
                          {op.active ? 'تعلیق' : 'فعال‌سازی'}
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Add New Operator Form */}
              <div className="p-3 rounded-xl bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant space-y-2">
                <div className="text-[11.5px] font-bold">ثبت اپراتور جدید در سامانه (با رمز PIN اختصاصی)</div>
                <div className="flex flex-wrap gap-2">
                  <input
                    type="text"
                    disabled={!canManageSettings}
                    value={newOpName}
                    onChange={(e) => setNewOpName(e.target.value)}
                    placeholder="نام کامل اپراتور..."
                    className="flex-1 min-w-[130px] px-3 py-1.5 rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant text-[11.5px] disabled:opacity-50"
                  />
                  <input
                    type="email"
                    dir="ltr"
                    disabled={!canManageSettings}
                    value={newOpEmail}
                    onChange={(e) => setNewOpEmail(e.target.value)}
                    placeholder="operator@company.ir"
                    className="flex-1 min-w-[140px] px-3 py-1.5 rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant font-mono text-[11.5px] disabled:opacity-50"
                  />
                  <input
                    type="password"
                    inputMode="numeric"
                    dir="ltr"
                    maxLength={8}
                    disabled={!canManageSettings}
                    value={newOpPin}
                    onChange={(e) => setNewOpPin(e.target.value)}
                    placeholder="PIN (۴ تا ۸ رقم) *"
                    className="w-32 px-3 py-1.5 rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant font-mono text-[11.5px] disabled:opacity-50"
                  />
                  <select
                    aria-label="انتخاب نقش اپراتور جدید"
                    disabled={!canManageSettings}
                    value={newOpRole}
                    onChange={(e) => setNewOpRole(e.target.value as UserRole)}
                    className="px-3 py-1.5 rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant text-[11.5px] disabled:opacity-50"
                  >
                    {(Object.keys(USER_ROLE_LABELS) as UserRole[]).map((rk) => (
                      <option key={rk} value={rk}>{USER_ROLE_LABELS[rk]}</option>
                    ))}
                  </select>
                  <button
                    type="button"
                    disabled={!canManageSettings}
                    onClick={async () => {
                      if (!canManageSettings) return;
                      if (!newOpName.trim()) {
                        onNotify('لطفاً نام اپراتور را وارد کنید.');
                        return;
                      }
                      const cleanPin = newOpPin.trim();
                      if (cleanPin.length < 4) {
                        onNotify('برای ثبت اپراتور جدید، وارد کردن رمز PIN حداقل ۴ رقمی الزامی است.');
                        return;
                      }
                      const opId = `op-${Date.now()}`;
                      const pinHash = await hashOperatorPin(cleanPin);
                      onAddOperator({
                        id: opId,
                        fullName: newOpName.trim(),
                        email: newOpEmail.trim() || `${opId}@billionhesab.ir`,
                        role: newOpRole,
                        active: true,
                        pinHash,
                        permissions: sanitizePermissionsForRole(newOpRole, RBAC_ROLE_PRESETS[newOpRole]),
                      });
                      setNewOpName('');
                      setNewOpEmail('');
                      setNewOpPin('');
                      onNotify(`اپراتور جدید «${newOpName.trim()}» با رمز PIN اختصاصی افزوده شد.`);
                    }}
                    className="px-4 py-1.5 rounded-xl bg-emerald-600 text-white font-bold text-[11.5px] cursor-pointer shadow hover:bg-emerald-700 disabled:opacity-45 disabled:cursor-not-allowed"
                  >
                    + افزودن اپراتور
                  </button>
                </div>
              </div>

              {/* Granular Permissions Editor with Quick Presets */}
              <div className="space-y-2 pt-1">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="text-[11.5px] font-bold">سطوح دسترسی تفکیک‌شده (دسترسی‌های جاری)</div>
                  <div className="flex flex-wrap gap-1.5">
                    <button
                      type="button"
                      disabled={!canManageSettings}
                      onClick={() => {
                        onUpdateUserPrefs({
                          ...userPrefs,
                          permissions: sanitizePermissionsForRole(role, RBAC_ROLE_PRESETS.chief_accountant),
                        });
                        onNotify('الگوی دسترسی مطابق سقف نقش جاری به‌روزرسانی شد.');
                      }}
                      className="px-2 py-1 rounded-lg bg-light-primary/10 text-light-primary dark:text-dark-primary text-[11px] font-bold cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
                    >
                      الگوی حسابدار ارشد
                    </button>
                    <button
                      type="button"
                      disabled={!canManageSettings}
                      onClick={() => {
                        onUpdateUserPrefs({
                          ...userPrefs,
                          permissions: sanitizePermissionsForRole(role, RBAC_ROLE_PRESETS.cfo),
                        });
                        onNotify('الگوی مدیر مالی مطابق سقف نقش جاری اعمال شد.');
                      }}
                      className="px-2 py-1 rounded-lg bg-light-tertiary/10 text-light-tertiary dark:text-dark-tertiary text-[11px] font-bold cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
                    >
                      الگوی مدیر مالی
                    </button>
                    <button
                      type="button"
                      disabled={!canManageSettings}
                      onClick={() => {
                        onUpdateUserPrefs({
                          ...userPrefs,
                          permissions: sanitizePermissionsForRole(role, RBAC_ROLE_PRESETS.warehouse),
                        });
                        onNotify('الگوی انباردار اعمال شد.');
                      }}
                      className="px-2 py-1 rounded-lg bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 text-[11px] font-bold cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
                    >
                      الگوی انباردار
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 p-2 rounded-xl bg-white dark:bg-dark-surface-container border border-light-outline-variant">
                  {(Object.keys(RBAC_PERMISSION_LABELS) as (keyof RbacPermissions)[]).map((permKey) => (
                    <label key={permKey} className="flex items-center gap-2.5 p-2 rounded-xl bg-light-surface-container-low/60 dark:bg-dark-surface-container-low/60 cursor-pointer hover:bg-light-surface-container transition-colors">
                      <input
                        type="checkbox"
                        disabled={!canManageSettings}
                        checked={userPrefs.permissions[permKey]}
                        onChange={(e) =>
                          onUpdateUserPrefs({
                            ...userPrefs,
                            permissions: sanitizePermissionsForRole(role, {
                              ...userPrefs.permissions,
                              [permKey]: e.target.checked,
                            }),
                          })
                        }
                        className="w-4 h-4 rounded text-light-primary focus:ring-light-primary disabled:opacity-50"
                      />
                      <span className="text-[11.5px] font-medium">{RBAC_PERMISSION_LABELS[permKey]}</span>
                    </label>
                  ))}
                  <label className="sm:col-span-2 flex items-center gap-2.5 p-2 rounded-xl bg-indigo-500/10 border border-indigo-500/20 cursor-pointer">
                    <input
                      type="checkbox"
                      disabled={!canManageSettings}
                      checked={Boolean(userPrefs.showAllModules)}
                      onChange={(e) =>
                        onUpdateUserPrefs({
                          ...userPrefs,
                          showAllModules: e.target.checked,
                        })
                      }
                      className="w-4 h-4 rounded text-indigo-600 focus:ring-indigo-500 disabled:opacity-50"
                    />
                    <span className="text-[11.5px] font-semibold">
                      نمایش همه ۱۶ ماژول در نوار بالایی (لغو فیلتر نقش فعال)
                    </span>
                  </label>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* TAB 2: Company, Multi-Company Switcher & Legal Info */}
        {activeTab === 'company' && (
          <div className="flex flex-col gap-4 text-[12px]">
            {onSwitchOrCreateCompany && (
              <div className="p-3.5 rounded-2xl bg-indigo-500/8 border border-indigo-500/25 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="font-bold text-[12.5px]">مدیریت دفاتر چندشرکتی و سال مالی</div>
                    <div className="text-[11px] text-light-on-surface-variant">
                      هر شرکت دارای دیتابیس و گاوصندوق کاملاً ایزوله است؛ تغییر سال مالی روی همان شرکت، فیلترهای کل سامانه را یکپارچه تنظیم می‌کند.
                    </div>
                  </div>
                  <span className="px-2.5 py-1 rounded-full bg-indigo-600/15 text-indigo-700 dark:text-indigo-300 text-[11px] font-bold">
                    شرکت فعال: {company.companyName} ({toPersianDigits(company.fiscalYear)})
                  </span>
                </div>
                {companies.length > 0 && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                    {companies.map((c) => {
                      const isCur = c.id === activeCompanyId;
                      return (
                        <button
                          key={c.id}
                          type="button"
                          onClick={() => {
                            void onSwitchOrCreateCompany({
                              companyId: c.id,
                              companyName: c.companyName,
                              fiscalYear: c.fiscalYear,
                            });
                          }}
                          className={`p-2.5 rounded-xl border text-right flex items-center justify-between gap-2 cursor-pointer transition-colors ${
                            isCur
                              ? 'bg-emerald-500/15 border-emerald-500/45 text-emerald-800 dark:text-emerald-200 font-bold'
                              : 'bg-light-surface-container-low dark:bg-dark-surface-container border-light-outline-variant hover:bg-light-surface-container'
                          }`}
                        >
                          <span className="truncate">{c.companyName}</span>
                          <span className="text-[10.5px] font-mono shrink-0">سال {toPersianDigits(c.fiscalYear)}</span>
                        </button>
                      );
                    })}
                  </div>
                )}
                <div className="flex flex-wrap items-center gap-2 pt-1 border-t border-indigo-500/20">
                  <input
                    type="text"
                    value={newCompanyDraftName}
                    onChange={(e) => setNewCompanyDraftName(e.target.value)}
                    placeholder="نام دفتر شرکت جدید (مثلاً بازرگانی بهار)..."
                    className="flex-1 min-w-[180px] px-3 py-1.5 rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant text-[11.5px]"
                  />
                  <select
                    value={newCompanyDraftFy}
                    onChange={(e) => setNewCompanyDraftFy(e.target.value)}
                    aria-label="سال مالی اولیه شرکت جدید"
                    className="px-3 py-1.5 rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant text-[11.5px]"
                  >
                    <option value="1403">سال مالی ۱۴۰۳</option>
                    <option value="1404">سال مالی ۱۴۰۴</option>
                    <option value="1405">سال مالی ۱۴۰۵</option>
                  </select>
                  <button
                    type="button"
                    onClick={() => {
                      if (!newCompanyDraftName.trim()) {
                        onNotify('لطفاً نام شرکت جدید را وارد کنید.');
                        return;
                      }
                      const createdName = newCompanyDraftName.trim();
                      setNewCompanyDraftName('');
                      void onSwitchOrCreateCompany({
                        companyName: createdName,
                        fiscalYear: newCompanyDraftFy,
                      });
                    }}
                    className="px-3.5 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-[11.5px] cursor-pointer"
                  >
                    + ایجاد دفتر شرکت جدید
                  </button>
                </div>
              </div>
            )}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-[12px]">
            <label className="flex flex-col gap-1">
              <span className="font-semibold">نام حقوقی شرکت / فروشگاه</span>
              <input type="text" value={company.companyName} onChange={(e) => onUpdateCompany({ ...company, companyName: e.target.value })} className="px-3 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant" />
            </label>
            <label className="flex flex-col gap-1">
              <span className="font-semibold">سال مالی جاری</span>
              <input type="text" value={company.fiscalYear} onChange={(e) => onUpdateCompany({ ...company, fiscalYear: e.target.value })} className="px-3 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant" />
            </label>
            <label className="flex flex-col gap-1">
              <span className="font-semibold">شناسه ملی</span>
              <input type="text" dir="ltr" inputMode="numeric" value={company.nationalId} onChange={(e) => onUpdateCompany({ ...company, nationalId: e.target.value })} className="px-3 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant font-mono" />
            </label>
            <label className="flex flex-col gap-1">
              <span className="font-semibold">کد اقتصادی</span>
              <input type="text" dir="ltr" inputMode="numeric" value={company.economicCode} onChange={(e) => onUpdateCompany({ ...company, economicCode: e.target.value })} className="px-3 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant font-mono" />
            </label>
            <label className="flex flex-col gap-1">
              <span className="font-semibold">تلفن فروشنده</span>
              <input type="tel" dir="ltr" inputMode="tel" value={company.phone} onChange={(e) => onUpdateCompany({ ...company, phone: e.target.value })} className="px-3 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant font-mono" />
            </label>
            <label className="sm:col-span-2 flex flex-col gap-1">
              <span className="font-semibold">نشانی قانونی فروشنده</span>
              <input type="text" value={company.address} onChange={(e) => onUpdateCompany({ ...company, address: e.target.value })} className="px-3 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant" />
            </label>
            <label className="sm:col-span-2 flex flex-col gap-1">
              <span className="font-semibold">مشخصات حساب بانکی و شبا جهت درج در فاکتور</span>
              <input type="text" value={company.bankInfo} onChange={(e) => onUpdateCompany({ ...company, bankInfo: e.target.value })} className="px-3 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant" />
            </label>
            <label className="flex flex-col gap-1">
              <span className="font-semibold">نرخ پیش‌فرض مالیات بر ارزش افزوده (٪)</span>
              <input type="number" min={0} max={30} value={company.taxRate} onChange={(e) => onUpdateCompany({ ...company, taxRate: Math.max(0, Math.min(30, Number(e.target.value) || 0)) })} className="px-3 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant font-mono" />
            </label>
            <label className="flex flex-col gap-1">
              <span className="font-semibold">پیشوند شماره‌گذاری فاکتور فروشگاه</span>
              <input type="text" dir="ltr" value={company.invoicePrefix} onChange={(e) => onUpdateCompany({ ...company, invoicePrefix: e.target.value })} className="px-3 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant font-mono" />
            </label>
            <label className="flex flex-col gap-1">
              <span className="font-semibold">روش ارزش‌گذاری موجودی انبار</span>
              <select
                value={company.inventoryCostingMethod ?? 'fifo'}
                onChange={(e) =>
                  onUpdateCompany({
                    ...company,
                    inventoryCostingMethod: e.target.value as 'fifo' | 'weighted_avg',
                  })
                }
                className="px-3 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant"
              >
                <option value="fifo">FIFO (اولین صادره از اولین وارده)</option>
                <option value="weighted_avg">میانگین موزون (Weighted Average)</option>
              </select>
            </label>
            <label className="flex flex-col gap-1">
              <span className="font-semibold">قفل دوره مالی تا تاریخ شمسی</span>
              <input
                type="text"
                dir="ltr"
                value={company.lockedPeriodUntilShamsi ?? ''}
                onChange={(e) =>
                  onUpdateCompany({
                    ...company,
                    lockedPeriodUntilShamsi: e.target.value.trim() || undefined,
                  })
                }
                placeholder="مثلاً 1404/06/31"
                className="px-3 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant font-mono"
              />
            </label>
            <div className="sm:col-span-2 grid grid-cols-1 sm:grid-cols-2 gap-2.5 p-3 rounded-xl bg-light-surface-container-low/65 dark:bg-dark-surface-container/65 border border-light-outline-variant">
              <label className="flex items-start gap-2 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={Boolean(company.allowNegativeInventory)}
                  onChange={(e) =>
                    onUpdateCompany({
                      ...company,
                      allowNegativeInventory: e.target.checked,
                    })
                  }
                  className="mt-0.5 w-4 h-4 accent-amber-600 shrink-0"
                />
                <span className="flex flex-col gap-0.5">
                  <span className="font-bold text-[11.5px]">مجوز فروش / خروج با موجودی منفی انبار</span>
                  <span className="text-[10.5px] text-light-on-surface-variant">
                    در حالت غیرفعال (استاندارد هلو)، خروج کالا بیش از موجودی واقعی انبار مسدود می‌شود.
                  </span>
                </span>
              </label>
              <label className="flex items-start gap-2 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={Boolean(company.requirePartyDimensions)}
                  onChange={(e) =>
                    onUpdateCompany({
                      ...company,
                      requirePartyDimensions: e.target.checked,
                    })
                  }
                  className="mt-0.5 w-4 h-4 accent-emerald-600 shrink-0"
                />
                <span className="flex flex-col gap-0.5">
                  <span className="font-bold text-[11.5px]">الزام ثبت تفصیلی طرف‌حساب روی حساب‌های ذی‌حساب</span>
                  <span className="text-[10.5px] text-light-on-surface-variant">
                    در اسناد دستی، ثبت سطر حساب‌های دریافتنی/پرداختنی بدون انتخاب طرف‌حساب مجاز نیست.
                  </span>
                </span>
              </label>
            </div>
            {onEmitOpeningJournal && (
              <div className="sm:col-span-2 flex flex-wrap items-center justify-between gap-2 p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/25">
                <div className="text-[11.5px]">
                  <div className="font-bold text-emerald-800 dark:text-emerald-200">ویزارد یکپارچه مانده اول دوره (سند افتتاحیه)</div>
                  <div className="text-[11px] text-light-on-surface-variant">تلفیق صندوق/بانک/POS، موجودی کالا و مانده اشخاص با تراز خودکار به حساب ۵۰۱۰۱</div>
                </div>
                <button
                  type="button"
                  onClick={() => setOpeningWizardOpen(true)}
                  className="px-3.5 py-1.5 rounded-lg bg-emerald-600 text-white text-[11.5px] font-bold cursor-pointer"
                >
                  باز کردن ویزارد افتتاحیه
                </button>
              </div>
            )}
            <div className="sm:col-span-2 p-2.5 rounded-xl bg-light-surface-container-low/70 dark:bg-dark-surface-container/70 border border-light-outline-variant/60 text-[11px] text-light-on-surface-variant">
              برای جلوگیری از تداخل شماره فاکتور و سند هنگام کار آفلاین روی ۳ دستگاه، کد دستگاه (لپ‌تاپ مغازه: <strong className="font-mono">LP</strong> · موبایل احسان: <strong className="font-mono">EH</strong> · موبایل مهران: <strong className="font-mono">MH</strong>) به‌صورت خودکار در شماره اسناد درج می‌شود. واحد پول (ریال/تومان) از نوار بالایی یا ابزارهای سریع قابل تغییر است و لوگو از تب «فاکتور و چاپ» بارگذاری می‌شود.
            </div>
          </div>
          </div>
        )}

        {/* TAB 3: Enhanced Invoice Designer (Fonts, Sizes, Section Ordering, Logo, Units, Columns) */}
        {activeTab === 'invoice' && (
          <div className="flex flex-col gap-4 text-[12px]">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
              <label className="flex flex-col gap-1">
                <span className="font-semibold">سبک قالب فاکتور</span>
                <select value={invoiceSettings.template} onChange={(e) => onUpdateInvoiceSettings({ ...invoiceSettings, template: e.target.value as InvoiceTemplateStyle })} className="px-2.5 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant">
                  {TEMPLATE_OPTIONS.map((t) => (
                    <option key={t.id} value={t.id}>{t.title}</option>
                  ))}
                </select>
              </label>
              <label className="flex flex-col gap-1">
                <span className="font-semibold">اندازه کاغذ پیش‌فرض</span>
                <select value={invoiceSettings.paperSize} onChange={(e) => onUpdateInvoiceSettings({ ...invoiceSettings, paperSize: e.target.value as InvoicePaperSize })} className="px-2.5 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant">
                  <option value="A4">برگه کامل A4</option>
                  <option value="A5">نیم‌برگ A5</option>
                  <option value="thermal_80mm">فیش پرینتر ۸۰mm</option>
                  <option value="thermal_58mm">فیش پرینتر ۵۸mm</option>
                </select>
              </label>
              <label className="flex flex-col gap-1">
                <span className="font-semibold">فونت چاپ فاکتور</span>
                <select value={invoiceSettings.fontFamily ?? 'vazirmatn'} onChange={(e) => onUpdateInvoiceSettings({ ...invoiceSettings, fontFamily: e.target.value as InvoiceFontFamily })} className="px-2.5 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant">
                  {FONT_OPTIONS.map((f) => (
                    <option key={f.id} value={f.id}>{f.label}</option>
                  ))}
                </select>
              </label>
              <label className="flex flex-col gap-1">
                <span className="font-semibold">اندازه فونت</span>
                <select value={invoiceSettings.fontSizeScale ?? 'md'} onChange={(e) => onUpdateInvoiceSettings({ ...invoiceSettings, fontSizeScale: e.target.value as 'sm' | 'md' | 'lg' })} className="px-2.5 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant">
                  <option value="sm">کوچک (فشرده)</option>
                  <option value="md">متوسط (استاندارد)</option>
                  <option value="lg">بزرگ (خوانا)</option>
                </select>
              </label>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
              <label className="flex flex-col gap-1">
                <span className="font-semibold">نمایش واحد کالا</span>
                <select value={invoiceSettings.unitDisplayMode} onChange={(e) => onUpdateInvoiceSettings({ ...invoiceSettings, unitDisplayMode: e.target.value as InvoiceUnitMode })} className="px-2.5 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant">
                  <option value="1_unit">۱ واحدی (فقط وزن)</option>
                  <option value="2_units">۲ واحدی (وزن + کارتن)</option>
                  <option value="3_units">۳ واحدی (وزن + کارتن + بوبین)</option>
                </select>
              </label>
              <label className="flex flex-col gap-1">
                <span className="font-semibold">ارز پیش‌فرض</span>
                <select value={invoiceSettings.defaultCurrency} onChange={(e) => onUpdateInvoiceSettings({ ...invoiceSettings, defaultCurrency: e.target.value as ForeignCurrencyCode })} className="px-2.5 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant">
                  {(Object.keys(CURRENCY_META) as ForeignCurrencyCode[]).map((c) => (
                    <option key={c} value={c}>{c} — {CURRENCY_META[c].label}</option>
                  ))}
                </select>
              </label>
              <label className="flex flex-col gap-1">
                <span className="font-semibold">پیشوند شماره‌گذاری</span>
                <input type="text" dir="ltr" value={invoiceSettings.invoicePrefix} onChange={(e) => onUpdateInvoiceSettings({ ...invoiceSettings, invoicePrefix: e.target.value })} className="px-2.5 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant font-mono" />
              </label>
              <label className="flex flex-col gap-1">
                <span className="font-semibold">شماره سریال بعدی</span>
                <input type="number" min={1} value={invoiceSettings.nextInvoiceSeq} onChange={(e) => onUpdateInvoiceSettings({ ...invoiceSettings, nextInvoiceSeq: Number(e.target.value) || 1 })} className="px-2.5 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant font-mono" />
              </label>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
              <label className="flex flex-col gap-1">
                <span className="font-semibold">مالیات پیش‌فرض (٪)</span>
                <input type="number" min={0} max={30} value={invoiceSettings.defaultVatRate} onChange={(e) => onUpdateInvoiceSettings({ ...invoiceSettings, defaultVatRate: Number(e.target.value) || 0 })} className="px-2.5 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant font-mono" />
              </label>
              <label className="flex flex-col gap-1">
                <span className="font-semibold">تخفیف پیش‌فرض (٪)</span>
                <input type="number" min={0} max={100} value={invoiceSettings.defaultDiscountPct} onChange={(e) => onUpdateInvoiceSettings({ ...invoiceSettings, defaultDiscountPct: Number(e.target.value) || 0 })} className="px-2.5 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant font-mono" />
              </label>
              <label className="flex flex-col gap-1">
                <span className="font-semibold">عنوان سربرگ فاکتور</span>
                <input type="text" value={invoiceSettings.customTitle} onChange={(e) => onUpdateInvoiceSettings({ ...invoiceSettings, customTitle: e.target.value })} className="px-2.5 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant" />
              </label>
              <label className="flex flex-col gap-1">
                <span className="font-semibold">شرایط پرداخت پیش‌فرض</span>
                <input type="text" value={invoiceSettings.defaultPaymentTerms} onChange={(e) => onUpdateInvoiceSettings({ ...invoiceSettings, defaultPaymentTerms: e.target.value })} className="px-2.5 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant" />
              </label>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 p-3 rounded-xl bg-light-surface-container-low/70 dark:bg-dark-surface-container/70 border border-light-outline-variant">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-semibold">رنگ سربرگ:</span>
                {ACCENT_COLORS.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => onUpdateInvoiceSettings({ ...invoiceSettings, accentColor: c.id })}
                    className={`inline-flex items-center gap-1 px-2 py-1 rounded-full border text-[11px] cursor-pointer ${
                      invoiceSettings.accentColor === c.id ? 'border-light-primary font-bold bg-white dark:bg-dark-surface-container-low' : 'border-transparent'
                    }`}
                  >
                    <span className={`w-3 h-3 rounded-full ${c.swatch}`} />
                    <span>{c.label}</span>
                  </button>
                ))}
              </div>
              <div className="flex items-center gap-2">
                <label className="px-3 py-1 rounded-lg bg-light-primary text-white text-[11px] font-semibold cursor-pointer">
                  {invoiceSettings.logoDataUrl ? 'تغییر لوگو' : 'آپلود لوگو'}
                  <input type="file" accept="image/*" className="hidden" onChange={(e) => handlePhotoUpload(e, 'logo')} />
                </label>
                {invoiceSettings.logoDataUrl && (
                  <button type="button" onClick={() => onUpdateInvoiceSettings({ ...invoiceSettings, logoDataUrl: '' })} className="px-2 py-1 rounded bg-light-error-container text-light-on-error-container text-[11px] cursor-pointer">
                    حذف لوگو
                  </button>
                )}
              </div>
            </div>

            {/* Section Ordering + Column Ordering */}
            <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-light-outline-variant">
              <span className="font-bold">ترتیب بخش‌های برگه فاکتور:</span>
              {sectionOrder.map((sec, idx) => (
                <div key={sec} className="inline-flex items-center gap-1 px-2 py-1 rounded bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant text-[11px]">
                  <span>{SECTION_LABELS[sec]}</span>
                  <button type="button" onClick={() => moveSection(idx, -1)} className="px-0.5 cursor-pointer">‹</button>
                  <button type="button" onClick={() => moveSection(idx, 1)} className="px-0.5 cursor-pointer">›</button>
                </div>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <span className="font-bold">ستون‌های جدول فاکتور:</span>
              {invoiceSettings.columnOrder.map((col, idx) => (
                <div key={col.key} className="inline-flex items-center gap-1 px-2 py-1 rounded bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant text-[11px]">
                  <input
                    type="checkbox"
                    checked={col.visible}
                    onChange={(e) => {
                      const next = invoiceSettings.columnOrder.map((c) =>
                        c.key === col.key ? { ...c, visible: e.target.checked } : c
                      );
                      onUpdateInvoiceSettings({ ...invoiceSettings, columnOrder: next });
                    }}
                  />
                  <span>{col.label}</span>
                  <button type="button" onClick={() => moveInvoiceCol(idx, -1)} className="px-0.5 cursor-pointer">‹</button>
                  <button type="button" onClick={() => moveInvoiceCol(idx, 1)} className="px-0.5 cursor-pointer">›</button>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* TAB 4: Local Snapshots Manager + JSON Backup & Demo Reset */}
        {activeTab === 'backup' && (
          <SettingsBackupTab
            company={company}
            snapshots={snapshots}
            canDeleteRecords={canDeleteRecords}
            canManageSettings={canManageSettings}
            onCreateSnapshot={onCreateSnapshot}
            onRestoreSnapshot={onRestoreSnapshot}
            onDeleteSnapshot={onDeleteSnapshot}
            onImportBackup={onImportBackup}
            onSelectiveReset={onSelectiveReset}
            onResetDemo={onResetDemo}
            onOpenFreshStoreWizard={onOpenFreshStoreWizard}
            onCloseModal={onClose}
            onNotify={onNotify}
          />
        )}

        {/* TAB 5: P2P 3-Device Mesh, Render Quality, Render Rate, Virtual Scroll & Offline PWA */}
        {activeTab === 'p2p' && (
          <SettingsP2PTab
            open={open}
            userPrefs={userPrefs}
            onUpdateUserPrefs={onUpdateUserPrefs}
            onSyncRelayNow={onSyncRelayNow}
            onNotify={onNotify}
          />
        )}

        {/* TAB 6: No-Code Custom Fields & Field-Level RBAC */}
        {activeTab === 'schema' && <NoCodeSchemaRbacPanel onNotify={onNotify} />}

        {/* TAB 7: Built-in Diagnostics & Self-Test Panel */}
        {activeTab === 'diagnostics' && <DiagnosticsPanel onNotify={onNotify} />}
            </motion.div>
          </AnimatePresence>
        </div>
      </motion.div>
      {onEmitOpeningJournal && (
        <OpeningBalanceWizardModal
          open={openingWizardOpen}
          parties={parties}
          inventory={inventory}
          currencyUnit={userPrefs.currencyUnit}
          fiscalYear={company.fiscalYear}
          accountMapping={company.autoAccountMapping}
          lockedPeriodUntilShamsi={company.lockedPeriodUntilShamsi}
          accounts={accounts}
          onEmitOpeningJournal={(j) => {
            onEmitOpeningJournal(j);
            onNotify(`سند افتتاحیه یکپارچه (${j.docNumber}) در دفتر روزنامه ثبت شد.`);
          }}
          onClose={() => setOpeningWizardOpen(false)}
        />
      )}
    </motion.div>
    </ModalPortal>
  );
};
