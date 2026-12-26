import { Icon } from '../components/Icon';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  formatMoney,
  getTodayShamsi,
  CURRENCY_META,
  normalizeIranianPhoneForWhatsApp,
  toPersianDigits,
} from '../../core/domain/accountingData';
import { buildChequeReminderMessage, normalizeAndValidateSayadiId } from '../../core/domain/accountingCore';
import { parseBankSmsText } from '../../core/services/enterpriseEngines';
import {
  exportBulkImportTemplateXlsx,
  parseDelimitedTextRows,
  parseSpreadsheetOrCsvRows,
} from '../../core/services/exportUtils';
import { parseHolooChequeRows, parseHolooFixedAssetRows } from '../../core/services/holooExcelImport';
import { BulkExcelImportModal } from '../components/BulkExcelImportModal';
import { ChequeSmartPreset, filterChequesAdvanced } from '../../core/services/parityEngines';
import { LiveTableTotalsBar } from '../components/ParityOverlays';
import { MoreActionsMenu } from '../components/MoreActionsMenu';
import { AmountInput, EmptyState, KbdHint, getSmartDefault, handleFormEnterKeyDown, setSmartDefault } from '../components/UiPrimitives';
import {
  CalibratedChequePrintModal,
  ChequeCashflowCalendar,
  ChequeMaturityTimeline,
} from '../components/TreasuryParityPanels';
import {
  CashAccountsRegistryPanel,
  ChequeAverageMaturityModal,
  EndorseChequeModal,
} from '../components/HolooCorporatePanels';
import { getChequeDueAlerts } from '../../core/services/holooCorporateEngine';
import {
  BankTransaction,
  ChequeItem,
  CurrencyRate,
  CurrencyUnit,
  FixedAsset,
  ForeignCurrencyCode,
  InvoiceRecord,
  JournalEntry,
  PartyRecord,
  RbacPermissions,
} from '../../core/domain/types';

interface AssetsWorkspaceProps {
  initialSubTab?: 'cheques' | 'currencies' | 'assets';
  cheques: ChequeItem[];
  invoices?: InvoiceRecord[];
  journals?: JournalEntry[];
  parties?: PartyRecord[];
  bankTxs: BankTransaction[];
  assets: FixedAsset[];
  currencies: CurrencyRate[];
  currencyUnit: CurrencyUnit;
  permissions: RbacPermissions;
  onUpdateChequeStatus: (id: string, status: ChequeItem['status']) => void;
  onEndorseCheque?: (
    cheque: ChequeItem,
    recipientParty: string,
    recipientCode?: string,
    endorsedJournal?: JournalEntry
  ) => void;
  onUpdateCheque?: (cheque: ChequeItem) => void;
  onAddCheque: (cheque: ChequeItem) => void;
  onBatchAddCheques: (cheques: ChequeItem[]) => void;
  onAddBankTx: (tx: BankTransaction) => void;
  onFundTransfer: (fromAcc: string, toAcc: string, amountIrr: number, note: string) => void;
  onRunMonthlyDepreciation: () => void;
  onUpdateCurrencyRate: (code: ForeignCurrencyCode, newRate: number) => void;
  onOpenReconcile: () => void;
  companyName?: string;
  onNotify?: (msg: string) => void;
  onDisposeAsset?: (payload: { assetId: string; disposalKind: 'sale' | 'scrap'; proceedsIrr: number }) => void;
  onBulkImportAssets?: (assets: FixedAsset[]) => void;
}

export const AssetsWorkspace: React.FC<AssetsWorkspaceProps> = ({
  initialSubTab = 'cheques',
  cheques,
  invoices = [],
  journals = [],
  parties = [],
  bankTxs,
  assets,
  currencies,
  currencyUnit,
  permissions,
  onUpdateChequeStatus,
  onEndorseCheque,
  onUpdateCheque,
  onAddCheque,
  onBatchAddCheques,
  onAddBankTx,
  onFundTransfer,
  onRunMonthlyDepreciation,
  onUpdateCurrencyRate,
  onOpenReconcile,
  companyName = 'بیلیون حساب',
  onNotify,
  onDisposeAsset,
  onBulkImportAssets,
}) => {
  const [subTab, setSubTab] = useState<'cheques' | 'currencies' | 'assets'>(initialSubTab);
  const [endorseTarget, setEndorseTarget] = useState<ChequeItem | null>(null);
  const chequeDueAlerts = useMemo(() => getChequeDueAlerts(cheques), [cheques]);

  useEffect(() => {
    setSubTab(initialSubTab);
  }, [initialSubTab]);
  const [chequeSearch, setChequeSearch] = useState('');
  const [chequeTypeFilter, setChequeTypeFilter] = useState<'همه' | 'دریافتنی' | 'پرداختنی'>('همه');
  const [chequeStatusFilter, setChequeStatusFilter] = useState<'همه' | ChequeItem['status']>('همه');
  const [chequePreset, setChequePreset] = useState<ChequeSmartPreset>('all');
  const [chequeMinAmount, setChequeMinAmount] = useState('');
  const [chequeViewMode, setChequeViewMode] = useState<'table' | 'calendar' | 'timeline'>('table');
  const [calibratedCheque, setCalibratedCheque] = useState<ChequeItem | null>(null);
  const [reminderCheque, setReminderCheque] = useState<ChequeItem | null>(null);
  const [reminderPhone, setReminderPhone] = useState('');
  const [reminderText, setReminderText] = useState('');
  const [assetCategoryFilter, setAssetCategoryFilter] = useState('همه');
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);

  const openChequeReminder = (c: ChequeItem) => {
    const norm = (s: string) => s.trim().replace(/ي/g, 'ی').replace(/ك/g, 'ک').toLowerCase();
    const targetNorm = norm(c.party);
    const matchedParty = parties.find((p) => {
      const pn = norm(p.name);
      return pn === targetNorm || (targetNorm.length > 2 && pn.includes(targetNorm));
    });
    setReminderPhone(matchedParty?.phone ?? '');
    setReminderText(
      buildChequeReminderMessage({
        cheque: c,
        currencyUnit,
        companyName,
      })
    );
    setReminderCheque(c);
  };

  // Treasury Modals
  const [addChequeOpen, setAddChequeOpen] = useState(false);
  const [chkNum, setChkNum] = useState('');
  const [chkSayadi, setChkSayadi] = useState('');
  const [chkParty, setChkParty] = useState('');
  const [chkBank, setChkBank] = useState(() => getSmartDefault('bank', 'بانک ملت'));
  const [chkBranch, setChkBranch] = useState('شعبه بازار');
  const [chkIssueDate, setChkIssueDate] = useState(() => getTodayShamsi());
  const [chkDueDate, setChkDueDate] = useState('۱۴۰۴/۱۰/۲۰');
  const [chkReason, setChkReason] = useState('تسویه فاکتور فروش');
  const [chkAmount, setChkAmount] = useState('45000000');
  const [chkType, setChkType] = useState<'دریافتنی' | 'پرداختنی'>('دریافتنی');
  const [chkFormErr, setChkFormErr] = useState('');

  const [batchChequeOpen, setBatchChequeOpen] = useState(false);
  const [batchText, setBatchText] = useState(
    'CHK-99101,1404882910044112,شرکت نگین بافت,بانک تجارت,1404/10/20,75000000,دریافتنی'
  );
  const [uploadedChequeRows, setUploadedChequeRows] = useState<string[][] | null>(null);
  const [chequeImportError, setChequeImportError] = useState('');
  const [assetExcelOpen, setAssetExcelOpen] = useState(false);
  const [rasGiriOpen, setRasGiriOpen] = useState(false);
  const batchFileRef = useRef<HTMLInputElement>(null);
  const [inspectedChequeId, setInspectedChequeId] = useState<string | null>(null);
  const [editSayadiId, setEditSayadiId] = useState('');
  const [editChequeNote, setEditChequeNote] = useState('');
  const [editSayadiErr, setEditSayadiErr] = useState('');

  const [smsOpen, setSmsOpen] = useState(false);
  const [smsInput, setSmsInput] = useState(
    'بانک ملت: واریز مبلغ ۴۵,۰۰۰,۰۰۰ ریال به حساب ۲۴۸۹ شماره پیگیری 8842109 مورخ ۱۴۰۴/۰۹/۲۸'
  );

  const [shiftOpen, setShiftOpen] = useState(false);
  const [shiftCountedCash, setShiftCountedCash] = useState('22500000');
  const [transferOpen, setTransferOpen] = useState(false);
  const [confirmDiscardCheque, setConfirmDiscardCheque] = useState(false);
  const [labelAsset, setLabelAsset] = useState<FixedAsset | null>(null);
  const [disposeAsset, setDisposeAsset] = useState<FixedAsset | null>(null);
  const [disposalKind, setDisposalKind] = useState<'sale' | 'scrap'>('sale');
  const [disposalProceeds, setDisposalProceeds] = useState('0');

  const requestCloseAddCheque = () => {
    const dirty = Boolean(chkNum.trim() || chkParty.trim() || chkSayadi.trim());
    if (dirty && !confirmDiscardCheque) {
      setConfirmDiscardCheque(true);
      return;
    }
    setConfirmDiscardCheque(false);
    setAddChequeOpen(false);
  };

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (addChequeOpen) {
        requestCloseAddCheque();
      } else if (batchChequeOpen) {
        setBatchChequeOpen(false);
      } else if (inspectedChequeId) {
        setInspectedChequeId(null);
      } else if (smsOpen) {
        setSmsOpen(false);
      } else if (transferOpen) {
        setTransferOpen(false);
      } else if (shiftOpen) {
        setShiftOpen(false);
      } else if (labelAsset) {
        setLabelAsset(null);
      } else if (disposeAsset) {
        setDisposeAsset(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

  const [txFrom, setTxFrom] = useState(() => getSmartDefault('cashbox', 'صندوق مرکزی (۱۰۱۰۱)'));
  const [txTo, setTxTo] = useState('بانک ملت — جاری ۲۴۸۹ (۱۰۲۰۱)');
  const [txAmt, setTxAmt] = useState('15000000');
  const [txNote, setTxNote] = useState('انتقال وجه پایان روز');

  // FX Quick Converter State
  const [fxAmount, setFxAmount] = useState('1000');
  const [fxCode, setFxCode] = useState<ForeignCurrencyCode>('USD');

  const filteredCheques = useMemo(() => {
    const base = filterChequesAdvanced(cheques, {
      search: chequeSearch,
      typeFilter: chequeTypeFilter === 'همه' ? 'all' : chequeTypeFilter,
      preset: chequePreset,
      minAmountIrr: Number(chequeMinAmount) || 0,
    });
    return base.filter((c) => chequeStatusFilter === 'همه' || c.status === chequeStatusFilter);
  }, [cheques, chequeTypeFilter, chequeStatusFilter, chequeSearch, chequePreset, chequeMinAmount]);

  const filteredAssets = useMemo(
    () => assets.filter((a) => assetCategoryFilter === 'همه' || a.category === assetCategoryFilter),
    [assets, assetCategoryFilter]
  );

  const selectedFxRate = currencies.find((c) => c.code === fxCode)?.rateToIrr ?? 685_000;
  const convertedIrr = (Number(fxAmount) || 0) * selectedFxRate;
  const parsedBatchCheques = useMemo(
    () => parseHolooChequeRows(uploadedChequeRows ?? parseDelimitedTextRows(batchText)),
    [uploadedChequeRows, batchText]
  );

  return (
    <div className="flex flex-col gap-3.5">
      {/* Header & Sub-Tabs */}
      <article className="bg-light-surface-container-lowest/34 dark:bg-dark-surface-container-lowest/34 border border-light-outline-variant dark:border-dark-outline-variant rounded-2xl p-4 glass-bento flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-title text-[16px] font-bold">
            خزانه‌داری، چک‌های صیادی، ارز و دفتر اموال ثابت
          </h1>
          <p className="text-[12px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
            مدیریت چک‌های دریافتنی و پرداختنی، نرخ لحظه‌ای ارز و محاسبه استهلاک دارایی‌ها
          </p>
        </div>
        <div className="flex items-center gap-1 overflow-x-auto sm:flex-wrap no-scrollbar p-1 rounded-full bg-light-surface-container-low/32 dark:bg-dark-surface-container/32 border border-light-outline-variant/60 dark:border-dark-outline-variant/60">
          <button
            type="button"
            onClick={() => setSubTab('cheques')}
            className={`px-3 py-2 md:py-1.5 rounded-full text-[12px] font-semibold cursor-pointer whitespace-nowrap shrink-0 ${
              subTab === 'cheques'
                ? 'bg-light-primary text-white'
                : 'bg-light-surface-container-low dark:bg-dark-surface-container'
            }`}
          >
            چک‌ها و بانک ({toPersianDigits(cheques.length)})
          </button>
          <button
            type="button"
            onClick={() => setSubTab('currencies')}
            className={`px-3 py-2 md:py-1.5 rounded-full text-[12px] font-semibold cursor-pointer whitespace-nowrap shrink-0 ${
              subTab === 'currencies'
                ? 'bg-light-primary text-white'
                : 'bg-light-surface-container-low dark:bg-dark-surface-container'
            }`}
          >
            ارزها و تسعیر ({toPersianDigits(currencies.length)})
          </button>
          <button
            type="button"
            onClick={() => setSubTab('assets')}
            className={`px-3 py-2 md:py-1.5 rounded-full text-[12px] font-semibold cursor-pointer whitespace-nowrap shrink-0 ${
              subTab === 'assets'
                ? 'bg-light-primary text-white'
                : 'bg-light-surface-container-low dark:bg-dark-surface-container'
            }`}
          >
            دارایی‌های ثابت ({toPersianDigits(assets.length)})
          </button>
          <button
            type="button"
            onClick={onOpenReconcile}
            className="px-3 py-2 md:py-1.5 rounded-full bg-light-tertiary text-white text-[12px] font-semibold cursor-pointer whitespace-nowrap shrink-0"
          >
            تطبیق بانکی
          </button>
        </div>
      </article>

      {subTab === 'cheques' && (
        <>
          {chequeDueAlerts.length > 0 && (
            <article className="rounded-2xl border border-amber-500/35 bg-amber-500/10 p-3 text-[11.5px] flex flex-col gap-1.5">
              <div className="flex items-center justify-between gap-2 font-bold text-amber-800 dark:text-amber-300">
                <span className="inline-flex items-center gap-1.5">
                  <Icon name="notifications_active" className="w-[16px] h-[16px]" />
                  یادآور سررسید چک‌ها ({toPersianDigits(chequeDueAlerts.length)} فقره نیازمند پیگیری)
                </span>
                <span className="text-[11px] font-normal">معوق · امروز · فردا · ۳ روز آینده</span>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {chequeDueAlerts.slice(0, 6).map((alert) => (
                  <span
                    key={alert.cheque.id}
                    className={`px-2 py-1 rounded-lg border text-[11px] font-semibold ${
                      alert.severity === 'overdue'
                        ? 'bg-rose-500/15 border-rose-500/35 text-rose-800 dark:text-rose-200'
                        : alert.severity === 'today'
                        ? 'bg-orange-500/15 border-orange-500/35 text-orange-800 dark:text-orange-200'
                        : 'bg-amber-500/15 border-amber-500/35 text-amber-900 dark:text-amber-200'
                    }`}
                  >
                    {alert.messageFa}
                  </span>
                ))}
              </div>
            </article>
          )}
          <CashAccountsRegistryPanel
            journals={journals}
            currencyUnit={currencyUnit}
            canManage={permissions.canManageTreasury}
            onNotify={onNotify}
          />
          <article className="bg-light-surface-container-lowest/34 dark:bg-dark-surface-container-lowest/34 border border-light-outline-variant dark:border-dark-outline-variant rounded-2xl p-4 glass-bento flex flex-col gap-3">
            {/* Treasury Tools Bar */}
            <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-light-outline-variant">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={!permissions.canManageTreasury}
                  onClick={() => setAddChequeOpen(true)}
                  className="inline-flex items-center gap-1 px-3.5 py-2 md:py-1.5 rounded-lg bg-light-primary dark:bg-dark-primary-container text-white text-[12px] font-semibold disabled:opacity-50 cursor-pointer whitespace-nowrap"
                >
                  <Icon name="add" className="w-[16px] h-[16px]" aria-hidden="true" />
                  ثبت چک صیادی
                </button>
                <MoreActionsMenu
                  label="ابزارهای خزانه"
                  ariaLabel="ابزارهای خزانه‌داری و چک"
                  preferredAlign="start"
                  items={[
                    {
                      id: 'batch-cheque',
                      label: 'ورود دسته‌ای چک',
                      icon: 'upload_file',
                      disabled: !permissions.canManageTreasury,
                      onClick: () => setBatchChequeOpen(true),
                    },
                    {
                      id: 'sms-parse',
                      label: 'تجزیه پیامک بانکی (SMS)',
                      icon: 'sms',
                      tone: 'primary',
                      onClick: () => setSmsOpen(true),
                    },
                    {
                      id: 'transfer',
                      label: 'انتقال وجه بین حساب‌ها',
                      icon: 'sync_alt',
                      onClick: () => setTransferOpen(true),
                    },
                    {
                      id: 'ras-giri',
                      label: 'رأس‌گیری چک و فاکتور',
                      icon: 'calculate',
                      tone: 'primary',
                      onClick: () => setRasGiriOpen(true),
                    },
                    {
                      id: 'shift-close',
                      label: 'بستن شیفت صندوق',
                      icon: 'point_of_sale',
                      tone: 'success',
                      onClick: () => setShiftOpen(true),
                    },
                  ]}
                />
              </div>
            </div>

            {/* Mobile Sticky Search & Filter Bar */}
            <div className="sm:hidden sticky top-[62px] z-20 flex items-center gap-1.5 bg-light-surface-container-lowest/45 dark:bg-dark-surface-container-low/45 backdrop-blur-sm p-1.5 -mx-1 rounded-xl border border-light-outline-variant/60 dark:border-dark-outline-variant/60 shadow-sm">
              <div className="relative flex-1 min-w-0">
                <Icon name="search" className="w-[16px] h-[16px] text-light-on-surface-variant absolute top-1/2 -translate-y-1/2 start-2.5 pointer-events-none" aria-hidden="true" />
                <input
                  type="text"
                  value={chequeSearch}
                  onChange={(e) => setChequeSearch(e.target.value)}
                  aria-label="جستجوی سریع چک"
                  placeholder="شماره صیاد، طرف‌حساب یا بانک..."
                  className="w-full h-9 ps-8 pe-2.5 rounded-lg bg-light-surface-container-low/80 dark:bg-dark-surface-container/80 border border-light-outline-variant/70 dark:border-dark-outline-variant/70 text-[12px]"
                />
              </div>
              <button
                type="button"
                onClick={() => setMobileFiltersOpen((v) => !v)}
                aria-expanded={mobileFiltersOpen}
                className={`inline-flex items-center gap-1 px-2.5 h-9 rounded-lg text-[11.5px] font-semibold border shrink-0 cursor-pointer ${
                  chequeTypeFilter !== 'همه' || chequeStatusFilter !== 'همه' || chequeMinAmount
                    ? 'bg-light-primary/10 border-light-primary/40 text-light-primary dark:text-dark-primary'
                    : 'bg-light-surface-container-low dark:bg-dark-surface-container border-light-outline-variant dark:border-dark-outline-variant'
                }`}
              >
                <Icon name="tune" className="w-[16px] h-[16px]" aria-hidden="true" />
                <span>فیلتر</span>
              </button>
            </div>

            <div className={`${mobileFiltersOpen ? 'grid' : 'hidden sm:grid'} grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-2`}>
              <div className="sm:col-span-2 lg:col-span-4 min-w-0">
                <input
                  type="text"
                  value={chequeSearch}
                  onChange={(e) => setChequeSearch(e.target.value)}
                  placeholder="جستجوی شماره صیاد، طرف‌حساب یا نام بانک..."
                  className="w-full px-3 py-1.5 rounded-lg bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant text-[12px]"
                />
              </div>
              <div className="lg:col-span-2">
                <select
                  aria-label="نوع چک"
                  value={chequeTypeFilter}
                  onChange={(e) => setChequeTypeFilter(e.target.value as 'همه' | 'دریافتنی' | 'پرداختنی')}
                  className="w-full px-2.5 py-1.5 rounded-lg bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant text-[12px]"
                >
                  <option value="همه">همه چک‌ها</option>
                  <option value="دریافتنی">اسناد دریافتنی</option>
                  <option value="پرداختنی">اسناد پرداختنی</option>
                </select>
              </div>
              <div className="lg:col-span-2">
                <select
                  aria-label="وضعیت چک"
                  value={chequeStatusFilter}
                  onChange={(e) => setChequeStatusFilter(e.target.value as 'همه' | ChequeItem['status'])}
                  className="w-full px-2.5 py-1.5 rounded-lg bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant text-[12px]"
                >
                  <option value="همه">همه وضعیت‌ها</option>
                  <option value="نزد صندوق">نزد صندوق</option>
                  <option value="سررسید نزدیک">سررسید نزدیک</option>
                  <option value="در جریان">در جریان</option>
                  <option value="پاس شده">پاس شده</option>
                  <option value="خرج شده">خرج شده</option>
                  <option value="برگشتی">برگشتی</option>
                </select>
              </div>
              <div className="sm:col-span-2 lg:col-span-3">
                <AmountInput
                  ariaLabel="حداقل مبلغ چک (ریال)"
                  value={chequeMinAmount}
                  onValueChange={setChequeMinAmount}
                  placeholder="حداقل مبلغ (ریال)..."
                  className="w-full px-2.5 py-1.5 rounded-lg bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant text-[11.5px]"
                />
              </div>
              <div className="sm:col-span-2 lg:col-span-1">
                {(chequeSearch || chequeTypeFilter !== 'همه' || chequeStatusFilter !== 'همه' || chequePreset !== 'all' || chequeMinAmount) && (
                  <button
                    type="button"
                    onClick={() => {
                      setChequeSearch('');
                      setChequeTypeFilter('همه');
                      setChequeStatusFilter('همه');
                      setChequePreset('all');
                      setChequeMinAmount('');
                    }}
                    className="w-full py-1.5 rounded-lg bg-light-error-container text-light-on-error-container text-[11px] font-semibold cursor-pointer"
                  >
                    ریست
                  </button>
                )}
              </div>
            </div>

            {/* Smart Filter Presets & Calendar/Timeline Sub-View Switcher */}
            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
              <div className="flex flex-wrap items-center gap-1.5">
                {(
                  [
                    { id: 'all', label: 'همه چک‌ها' },
                    { id: 'needs_action', label: 'نیازمند اقدام / برگشتی' },
                    { id: 'pending', label: 'در جریان / سررسید نزدیک' },
                    { id: 'high_value', label: 'چک‌های کلان (۵۰M+)' },
                  ] as { id: ChequeSmartPreset; label: string }[]
                ).map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => setChequePreset(p.id)}
                    className={`px-2.5 py-1 rounded-full border font-semibold cursor-pointer ${
                      chequePreset === p.id
                        ? 'bg-light-primary text-white border-light-primary'
                        : 'bg-light-surface-container-low dark:bg-dark-surface-container border-light-outline-variant'
                    }`}
                  >
                    {p.label}
                  </button>
                ))}
              </div>
              <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant">
                {(
                  [
                    { id: 'table', label: 'جدول', icon: 'table_rows' },
                    { id: 'calendar', label: 'تقویم سررسید', icon: 'calendar_month' },
                    { id: 'timeline', label: 'تایم‌لاین نقدینگی', icon: 'timeline' },
                  ] as const
                ).map((v) => (
                  <button
                    key={v.id}
                    type="button"
                    onClick={() => setChequeViewMode(v.id)}
                    className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg font-semibold cursor-pointer ${
                      chequeViewMode === v.id
                        ? 'bg-light-primary text-white'
                        : 'text-light-on-surface-variant'
                    }`}
                  >
                    <Icon name={v.icon} className="w-[14px] h-[14px]" />
                    <span>{v.label}</span>
                  </button>
                ))}
              </div>
            </div>

            {chequeViewMode === 'calendar' ? (
              <ChequeCashflowCalendar
                cheques={filteredCheques}
                invoices={invoices}
                currencyUnit={currencyUnit}
                onCalibratePrint={setCalibratedCheque}
                onSendReminder={openChequeReminder}
                onUpdateStatus={onUpdateChequeStatus}
                canManageTreasury={permissions.canManageTreasury}
              />
            ) : chequeViewMode === 'timeline' ? (
              <ChequeMaturityTimeline
                cheques={filteredCheques}
                currencyUnit={currencyUnit}
                onUpdateStatus={onUpdateChequeStatus}
                canManageTreasury={permissions.canManageTreasury}
              />
            ) : filteredCheques.length === 0 ? (
              <div className="py-10 px-4 text-center flex flex-col items-center gap-2.5 border border-dashed border-light-outline-variant dark:border-dark-outline-variant rounded-2xl">
                <Icon name="payments" className="w-[34px] h-[34px] text-light-on-surface-variant/60" aria-hidden="true" />
                <p className="text-[13px] font-bold text-light-on-surface dark:text-dark-on-surface">
                  چکی با فیلتر فعلی پیدا نشد
                </p>
                <p className="text-[11.5px] text-light-on-surface-variant">
                  عبارت جستجو، نوع یا وضعیت چک را تغییر دهید.
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setChequeSearch('');
                    setChequeTypeFilter('همه');
                    setChequeStatusFilter('همه');
                    setChequePreset('all');
                    setChequeMinAmount('');
                  }}
                  className="px-3.5 py-2 rounded-lg bg-light-primary text-white text-[12px] font-semibold cursor-pointer"
                >
                  پاک کردن فیلترها
                </button>
              </div>
            ) : (
            <>
              {/* Compact Mobile Card View for Cheques */}
              <div className="md:hidden space-y-2.5">
                {filteredCheques.map((c) => (
                  <div
                    key={c.id}
                    className="p-3 rounded-xl bg-light-surface-container-low/32 dark:bg-dark-surface-container/32 border border-light-outline-variant dark:border-dark-outline-variant flex flex-col gap-2 text-[12px]"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="font-bold truncate">{c.party}</div>
                        <div className="text-[11px] font-mono text-light-on-surface-variant">
                          {c.chequeNumber} · {c.bank}
                        </div>
                      </div>
                      <span
                        className={`shrink-0 px-2 py-0.5 rounded-full text-[11px] font-semibold ${
                          c.status === 'پاس شده'
                            ? 'bg-success-container text-on-success-container'
                            : c.status === 'سررسید نزدیک' || c.status === 'برگشتی'
                            ? 'bg-light-error-container text-light-on-error-container'
                            : 'bg-warning-container text-on-warning-container'
                        }`}
                      >
                        {c.status}
                      </span>
                    </div>
                    <div className="grid grid-cols-2 gap-2 text-[11.5px] pt-1 border-t border-light-outline-variant/60 dark:border-dark-outline-variant/60">
                      <div>
                        <div className="text-[11px] text-light-on-surface-variant">سررسید ({c.type})</div>
                        <div className="font-semibold tabular-nums">{c.dueDate}</div>
                      </div>
                      <div className="text-end">
                        <div className="text-[11px] text-light-on-surface-variant">مبلغ</div>
                        <div className="font-bold bh-money sensitive-money">{formatMoney(c.amount, currencyUnit)}</div>
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5 pt-1">
                      <button
                        type="button"
                        onClick={() => {
                          setInspectedChequeId(c.id);
                          setEditSayadiId(c.sayadiId ?? '');
                          setEditChequeNote(c.notes ?? c.reason ?? '');
                          setEditSayadiErr('');
                        }}
                        className="flex-1 py-2 px-2 rounded-lg bg-light-tertiary/12 text-light-tertiary dark:text-dark-tertiary text-[11px] font-semibold cursor-pointer"
                      >
                        جزئیات
                      </button>
                      <button
                        type="button"
                        onClick={() => setCalibratedCheque(c)}
                        className="flex-1 py-2 px-2 rounded-lg bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant text-[11px] font-semibold cursor-pointer"
                      >
                        چاپ صیادی
                      </button>
                      {c.status !== 'پاس شده' && c.status !== 'خرج شده' && (
                        <button
                          type="button"
                          onClick={() => openChequeReminder(c)}
                          className="py-2 px-2.5 rounded-lg bg-emerald-600/12 text-emerald-700 dark:text-emerald-300 text-[11px] font-semibold cursor-pointer"
                        >
                          یادآوری
                        </button>
                      )}
                      {permissions.canManageTreasury && c.status !== 'پاس شده' && (
                        <button
                          type="button"
                          onClick={() => onUpdateChequeStatus(c.id, 'پاس شده')}
                          className="py-2 px-3 rounded-lg bg-success text-white text-[11px] font-semibold cursor-pointer"
                        >
                          پاس
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>

              {/* Desktop Table */}
              <div className="hidden md:block overflow-x-auto">
                <table className="w-full min-w-[680px] text-right border-collapse text-[12px]">
                  <thead>
                    <tr className="border-b border-light-outline-variant text-light-on-surface-variant">
                      <th className="py-2 px-2">شماره / صیاد</th>
                      <th className="py-2 px-2">طرف‌حساب</th>
                      <th className="py-2 px-2">بانک / شعبه</th>
                      <th className="py-2 px-2">نوع</th>
                      <th className="py-2 px-2">سررسید</th>
                      <th className="py-2 px-2 text-end">مبلغ</th>
                      <th className="py-2 px-2 text-center">وضعیت</th>
                      <th className="py-2 px-2 text-end">عملیات</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-light-outline-variant dark:divide-dark-outline-variant">
                    {filteredCheques.map((c) => (
                      <tr key={c.id}>
                        <td className="py-2.5 px-2 font-mono">
                          <div>{c.chequeNumber}</div>
                          {c.sayadiId && <div className="text-[11px] text-light-on-surface-variant">{c.sayadiId}</div>}
                        </td>
                        <td className="py-2.5 px-2 font-semibold">{c.party}</td>
                        <td className="py-2.5 px-2">
                          <div>{c.bank}</div>
                          {c.branchName && <div className="text-[11px] text-light-on-surface-variant">{c.branchName}</div>}
                        </td>
                        <td className="py-2.5 px-2">{c.type}</td>
                        <td className="py-2.5 px-2 tabular-nums">{c.dueDate}</td>
                        <td className="py-2.5 px-2 text-end font-bold bh-money sensitive-money">
                          {formatMoney(c.amount, currencyUnit)}
                        </td>
                        <td className="py-2.5 px-2 text-center">
                          <span
                            className={`inline-flex px-2 py-0.5 rounded-full text-[11px] font-semibold ${
                              c.status === 'پاس شده'
                                ? 'bg-success-container text-on-success-container'
                                : c.status === 'سررسید نزدیک' || c.status === 'برگشتی'
                                ? 'bg-light-error-container text-light-on-error-container'
                                : 'bg-warning-container text-on-warning-container'
                            }`}
                          >
                            {c.status}
                          </span>
                        </td>
                        <td className="py-2.5 px-2 text-end">
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => {
                                setInspectedChequeId(c.id);
                                setEditSayadiId(c.sayadiId ?? '');
                                setEditChequeNote(c.notes ?? c.reason ?? '');
                                setEditSayadiErr('');
                              }}
                              title="جزئیات و ویرایش سریع چک"
                              className="px-2 py-1 rounded bg-light-tertiary/10 text-light-tertiary dark:text-dark-tertiary text-[11px] font-semibold cursor-pointer whitespace-nowrap"
                            >
                              جزئیات
                            </button>
                            <button
                              type="button"
                              onClick={() => setCalibratedCheque(c)}
                              title="چاپ کالیبره برگه چک صیادی"
                              className="px-2 py-1 rounded bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant text-[11px] font-semibold cursor-pointer"
                            >
                              چاپ صیادی
                            </button>
                            {c.status !== 'پاس شده' && c.status !== 'خرج شده' && (
                              <button
                                type="button"
                                onClick={() => openChequeReminder(c)}
                                title="ارسال یادآوری سررسید چک در واتساپ یا پیامک"
                                className="px-2 py-1 rounded bg-emerald-600/12 text-emerald-700 dark:text-emerald-300 text-[11px] font-semibold cursor-pointer whitespace-nowrap"
                              >
                                یادآوری
                              </button>
                            )}
                            {permissions.canManageTreasury && (
                              <>
                                {c.status !== 'پاس شده' && (
                                  <button
                                    type="button"
                                    onClick={() => onUpdateChequeStatus(c.id, 'پاس شده')}
                                    className="px-2 py-1 rounded bg-success text-white text-[11px] font-semibold cursor-pointer"
                                  >
                                    پاس
                                  </button>
                                )}
                                {c.status !== 'خرج شده' && c.type === 'دریافتنی' && (
                                  <button
                                    type="button"
                                    onClick={() => setEndorseTarget(c)}
                                    className="px-2 py-1 rounded bg-indigo-600/15 text-indigo-700 dark:text-indigo-300 text-[11px] font-semibold cursor-pointer"
                                  >
                                    خرج‌کرد
                                  </button>
                                )}
                                {c.status !== 'برگشتی' && (
                                  <button
                                    type="button"
                                    onClick={() => onUpdateChequeStatus(c.id, 'برگشتی')}
                                    className="px-2 py-1 rounded bg-rose-600/15 text-rose-700 dark:text-rose-300 text-[11px] font-semibold cursor-pointer"
                                  >
                                    برگشت
                                  </button>
                                )}
                              </>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
            )}

            <LiveTableTotalsBar
              count={filteredCheques.length}
              currencyUnit={currencyUnit}
              metrics={[
                {
                  label: 'چک‌های دریافتنی',
                  valueIrr: filteredCheques.filter((c) => c.type === 'دریافتنی').reduce((s, c) => s + c.amount, 0),
                  tone: 'success',
                },
                {
                  label: 'چک‌های پرداختنی',
                  valueIrr: filteredCheques.filter((c) => c.type === 'پرداختنی').reduce((s, c) => s + c.amount, 0),
                  tone: 'danger',
                },
              ]}
            />
          </article>

          <CalibratedChequePrintModal
            cheque={calibratedCheque}
            currencyUnit={currencyUnit}
            onClose={() => setCalibratedCheque(null)}
          />

          {/* Bank Feed & SMS Transactions Strip */}
          <article className="bg-light-surface-container-lowest/34 dark:bg-dark-surface-container-lowest/34 border border-light-outline-variant dark:border-dark-outline-variant rounded-2xl p-3.5 sm:p-4 glass-bento min-w-0">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-2.5">
              <h2 className="font-title text-[14px] font-bold">تراکنش‌های اخیر بانکی و پیامک‌های ثبت‌شده ({toPersianDigits(bankTxs.length)})</h2>
              <button type="button" onClick={onOpenReconcile} className="text-[11.5px] text-light-tertiary font-semibold hover:underline cursor-pointer">
                باز کردن میز مغایرت‌گیری
              </button>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2 text-[11.5px]">
              {bankTxs.slice(0, 6).map((tx) => (
                <div key={tx.id} className="p-2.5 rounded-xl bg-light-surface-container-low/32 dark:bg-dark-surface-container/28 border border-light-outline-variant flex items-center justify-between gap-2 min-w-0">
                  <div className="min-w-0 flex-1">
                    <div className="font-bold truncate">{tx.bankName} · {tx.date}</div>
                    <div className="text-[11px] text-light-on-surface-variant truncate">{tx.description}</div>
                  </div>
                  <div className={`font-bold tabular-nums shrink-0 sensitive-money ${tx.type === 'واریز' ? 'text-emerald-700 dark:text-emerald-300' : 'text-rose-700 dark:text-rose-300'}`}>
                    {tx.type === 'واریز' ? '+' : '-'}{formatMoney(tx.amount, currencyUnit, false)}
                  </div>
                </div>
              ))}
            </div>
          </article>
        </>
      )}

      {subTab === 'currencies' && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-3.5 items-start">
          <article className="xl:col-span-8 bg-light-surface-container-lowest/34 dark:bg-dark-surface-container-lowest/34 border border-light-outline-variant dark:border-dark-outline-variant rounded-2xl p-3.5 sm:p-4 glass-bento min-w-0">
            <h2 className="font-title text-[14px] font-bold mb-3">نرخ ارزهای مبادلاتی و تسعیر پایان دوره</h2>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[540px] text-right border-collapse text-[12px]">
                <thead>
                  <tr className="border-b border-light-outline-variant text-light-on-surface-variant">
                    <th className="py-2 px-2">ارز</th>
                    <th className="py-2 px-2">عنوان</th>
                    <th className="py-2 px-2 text-end">نرخ معادل (ریال)</th>
                    <th className="py-2 px-2 text-center">تغییر روزانه</th>
                    <th className="py-2 px-2">به‌روزرسانی</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-light-outline-variant dark:divide-dark-outline-variant">
                  {currencies.map((cur) => (
                    <tr key={cur.code}>
                      <td className="py-2.5 px-2 font-mono font-bold">
                        {cur.code} ({CURRENCY_META[cur.code].symbol})
                      </td>
                      <td className="py-2.5 px-2">{cur.title}</td>
                      <td className="py-2.5 px-2 text-end">
                        <AmountInput
                          ariaLabel={`نرخ ${cur.title}`}
                          disabled={!permissions.canManageCurrencies}
                          value={cur.rateToIrr}
                          onValueChange={(raw) => onUpdateCurrencyRate(cur.code, Number(raw) || 0)}
                          className="w-28 sm:w-32 px-2 py-1 rounded bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant text-[12px] text-end"
                        />
                      </td>
                      <td className="py-2.5 px-2 text-center tabular-nums">
                        <span className={cur.changePct >= 0 ? 'text-success' : 'text-light-primary'}>
                          {cur.changePct >= 0 ? '+' : ''}
                          {toPersianDigits(cur.changePct)}٪
                        </span>
                      </td>
                      <td className="py-2.5 px-2 text-[11px] text-light-on-surface-variant">{cur.updatedAt}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </article>

          <article className="xl:col-span-4 bg-light-surface-container-lowest/34 dark:bg-dark-surface-container-lowest/34 border border-light-outline-variant dark:border-dark-outline-variant rounded-2xl p-4 glass-bento flex flex-col gap-3">
            <h2 className="font-title text-[14px] font-bold">مبدل فوری ارز به ریال / تومان</h2>
            <label className="flex flex-col gap-1 text-[12px]">
              <span className="font-semibold">انتخاب ارز</span>
              <select
                value={fxCode}
                onChange={(e) => setFxCode(e.target.value as ForeignCurrencyCode)}
                className="px-2.5 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant"
              >
                {currencies.map((c) => (
                  <option key={c.code} value={c.code}>
                    {c.code} — {c.title}
                  </option>
                ))}
              </select>
            </label>
            <label className="flex flex-col gap-1 text-[12px]">
              <span className="font-semibold">مبلغ ارزی</span>
              <AmountInput
                ariaLabel="مبلغ ارزی"
                value={fxAmount}
                onValueChange={setFxAmount}
                className="px-2.5 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant"
              />
            </label>
            <div className="p-3 rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container text-[12px] space-y-1">
              <div className="text-light-on-surface-variant">معادل ریالی:</div>
              <div className="font-bold text-[15px] text-light-primary dark:text-dark-primary sensitive-money">
                {formatMoney(convertedIrr, 'IRR')}
              </div>
              <div className="text-[11px] text-light-on-surface-variant sensitive-money">
                معادل تومانی: {formatMoney(convertedIrr, 'IRT')}
              </div>
            </div>
          </article>
        </div>
      )}

      {subTab === 'assets' && (
        <article className="bg-light-surface-container-lowest/34 dark:bg-dark-surface-container-lowest/34 border border-light-outline-variant dark:border-dark-outline-variant rounded-2xl p-3.5 sm:p-4 glass-bento flex flex-col gap-3 min-w-0">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
              <span className="text-[12px] font-bold">گروه دارایی:</span>
              {['همه', 'ماشین‌آلات انبار', 'ساختمان و سوله', 'تجهیزات IT', 'ناوگان حمل‌ونقل'].map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setAssetCategoryFilter(cat)}
                  className={`px-2.5 py-1 rounded-full text-[11px] font-semibold cursor-pointer ${
                    assetCategoryFilter === cat
                      ? 'bg-light-primary text-white'
                      : 'bg-light-surface-container-low dark:bg-dark-surface-container'
                  }`}
                >
                  {cat}
                </button>
              ))}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {onBulkImportAssets && (
                <button
                  type="button"
                  onClick={() => setAssetExcelOpen(true)}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant hover:border-light-primary text-[12px] font-semibold cursor-pointer"
                >
                  <Icon name="upload_file" className="w-[15px] h-[15px]" />
                  ورود گروهی اکسل
                </button>
              )}
              <button
                type="button"
                disabled={!permissions.canCreateVoucher}
                onClick={onRunMonthlyDepreciation}
                className="px-3 py-1.5 rounded-lg bg-light-primary dark:bg-dark-primary-container text-white text-[12px] font-semibold disabled:opacity-50 cursor-pointer"
              >
                اجرای استهلاک ماه جاری
              </button>
            </div>
          </div>

          {filteredAssets.length === 0 ? (
            <EmptyState
              icon="domain"
              title="دارایی ثابتی در این گروه ثبت نشده است"
              description="با تغییر فیلتر گروه دارایی می‌توانید کل دفتر اموال ثابت را مشاهده کنید."
              actionLabel="نمایش همه گروه‌ها"
              onAction={() => setAssetCategoryFilter('همه')}
            />
          ) : (
            <>
              {/* Compact Mobile Card View for Fixed Assets */}
              <div className="md:hidden space-y-2.5">
                {filteredAssets.map((a) => {
                  const bv = Math.max(0, a.cost - a.accumulatedDepreciation);
                  const retired = a.status === 'خارج از رده';
                  return (
                    <div
                      key={a.id}
                      className={`p-3 rounded-xl bg-light-surface-container-low/32 dark:bg-dark-surface-container/32 border border-light-outline-variant dark:border-dark-outline-variant flex flex-col gap-2 text-[12px] ${retired ? 'opacity-70' : ''}`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="font-bold truncate">{a.name}</div>
                          <div className="text-[11px] text-light-on-surface-variant">
                            {a.category} · <span className="font-mono">{a.code}</span>
                          </div>
                        </div>
                        <span
                          className={`shrink-0 px-2 py-0.5 rounded-full text-[11px] font-semibold ${
                            retired
                              ? 'bg-light-error-container text-light-on-error-container'
                              : 'bg-success-container text-on-success-container'
                          }`}
                        >
                          {a.status}
                        </span>
                      </div>
                      <div className="grid grid-cols-2 gap-2 text-[11.5px] pt-1 border-t border-light-outline-variant/60 dark:border-dark-outline-variant/60">
                        <div>
                          <div className="text-[11px] text-light-on-surface-variant">بهای تمام‌شده</div>
                          <div className="bh-money sensitive-money">{formatMoney(a.cost, currencyUnit)}</div>
                        </div>
                        <div className="text-end">
                          <div className="text-[11px] text-light-on-surface-variant">ارزش دفتری خالص</div>
                          <div className="font-bold bh-money sensitive-money">{formatMoney(bv, currencyUnit)}</div>
                        </div>
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5 pt-1">
                        <button
                          type="button"
                          onClick={() => setLabelAsset(a)}
                          className="flex-1 py-2 px-2 rounded-lg bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant text-[11px] font-semibold cursor-pointer whitespace-nowrap"
                        >
                          برچسب اموال
                        </button>
                        {!retired && onDisposeAsset && (
                          <button
                            type="button"
                            onClick={() => {
                              setDisposeAsset(a);
                              setDisposalKind('sale');
                              setDisposalProceeds(String(bv));
                            }}
                            className="flex-1 py-2 px-2 rounded-lg bg-rose-500/12 text-rose-700 dark:text-rose-300 border border-rose-500/30 text-[11px] font-semibold cursor-pointer whitespace-nowrap"
                          >
                            فروش / اسقاط
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Desktop Table */}
              <div className="hidden md:block overflow-x-auto">
                <table className="w-full min-w-[720px] text-right border-collapse text-[12px]">
                  <thead>
                    <tr className="border-b border-light-outline-variant text-light-on-surface-variant">
                      <th className="py-2 px-2">کد اموال</th>
                      <th className="py-2 px-2">عنوان دارایی</th>
                      <th className="py-2 px-2">روش استهلاک</th>
                      <th className="py-2 px-2 text-end">بهای تمام‌شده</th>
                      <th className="py-2 px-2 text-end">استهلاک انباشته</th>
                      <th className="py-2 px-2 text-end">ارزش دفتری خالص</th>
                      <th className="py-2 px-2 text-center">وضعیت</th>
                      <th className="py-2 px-2 text-end">عملیات</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-light-outline-variant dark:divide-dark-outline-variant">
                    {filteredAssets.map((a) => {
                      const bv = Math.max(0, a.cost - a.accumulatedDepreciation);
                      const retired = a.status === 'خارج از رده';
                      return (
                        <tr key={a.id} className={retired ? 'opacity-65' : ''}>
                          <td className="py-2.5 px-2 font-mono">{a.code}</td>
                          <td className="py-2.5 px-2">
                            <div className="font-semibold">{a.name}</div>
                            <div className="text-[11px] text-light-on-surface-variant">{a.category}</div>
                          </td>
                          <td className="py-2.5 px-2">{a.method} ({toPersianDigits(a.usefulLifeYears)} سال)</td>
                          <td className="py-2.5 px-2 text-end bh-money sensitive-money">
                            {formatMoney(a.cost, currencyUnit)}
                          </td>
                          <td className="py-2.5 px-2 text-end bh-money sensitive-money">
                            {formatMoney(a.accumulatedDepreciation, currencyUnit)}
                          </td>
                          <td className="py-2.5 px-2 text-end font-bold bh-money sensitive-money">
                            {formatMoney(bv, currencyUnit)}
                          </td>
                          <td className="py-2.5 px-2 text-center">
                            <span
                              className={`inline-flex px-2 py-0.5 rounded-full text-[11px] font-semibold ${
                                retired
                                  ? 'bg-light-error-container text-light-on-error-container'
                                  : 'bg-success-container text-on-success-container'
                              }`}
                            >
                              {a.status}
                            </span>
                          </td>
                          <td className="py-2.5 px-2 text-end">
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => setLabelAsset(a)}
                                className="px-2 py-1 rounded bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant text-[11px] font-semibold cursor-pointer whitespace-nowrap"
                              >
                                برچسب اموال
                              </button>
                              {!retired && onDisposeAsset && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setDisposeAsset(a);
                                    setDisposalKind('sale');
                                    setDisposalProceeds(String(bv));
                                  }}
                                  className="px-2 py-1 rounded bg-rose-500/12 text-rose-700 dark:text-rose-300 border border-rose-500/30 text-[11px] font-semibold cursor-pointer whitespace-nowrap"
                                >
                                  فروش / اسقاط
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </article>
      )}
      {/* Add Sayadi Cheque Modal */}
      {addChequeOpen && (
        <div className="fixed inset-0 z-50 flex items-end md:items-center justify-center md:p-4 bg-slate-950/60 backdrop-blur-sm" role="dialog" aria-modal="true" onClick={requestCloseAddCheque}>
          <form
            data-enter-nav="true"
            onKeyDown={(e) => handleFormEnterKeyDown(e)}
            onSubmit={(e) => {
              e.preventDefault();
              setChkFormErr('');
              if (!chkNum.trim() || !chkParty.trim()) return;
              let normalizedSayadi: string | undefined;
              try {
                normalizedSayadi = normalizeAndValidateSayadiId(chkSayadi);
              } catch (err) {
                setChkFormErr(err instanceof Error ? err.message : 'شناسه صیادی واردشده معتبر نیست.');
                return;
              }
              if (chkBank.trim()) setSmartDefault('bank', chkBank.trim());
              onAddCheque({
                id: `chk-${Date.now()}`,
                chequeNumber: chkNum.trim(),
                sayadiId: normalizedSayadi,
                party: chkParty.trim(),
                bank: chkBank.trim(),
                branchName: chkBranch.trim(),
                issueDate: chkIssueDate.trim(),
                dueDate: chkDueDate.trim(),
                reason: chkReason.trim(),
                amount: Math.max(1000, Number(chkAmount) || 0),
                type: chkType,
                status: 'در جریان',
              });
              setChkNum('');
              setChkParty('');
              setChkSayadi('');
              setChkFormErr('');
              setConfirmDiscardCheque(false);
              setAddChequeOpen(false);
            }}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg rounded-t-3xl md:rounded-2xl bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant p-4 sm:p-5 max-h-[92dvh] overflow-y-auto flex flex-col gap-3 text-[12px]"
          >
            <h2 className="font-title text-[15px] font-bold">ثبت چک صیادی جدید</h2>
            {confirmDiscardCheque && (
              <div className="p-2.5 rounded-xl bg-amber-500/12 border border-amber-500/35 text-[11.5px] flex items-center justify-between gap-2">
                <span>اطلاعات واردشده ذخیره نشده‌اند. مطمئن هستید که می‌خواهید خارج شوید؟</span>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => setConfirmDiscardCheque(false)}
                    className="px-2 py-1 rounded bg-light-surface-container dark:bg-dark-surface-container font-semibold cursor-pointer"
                  >
                    ادامه ثبت
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setConfirmDiscardCheque(false);
                      setChkFormErr('');
                      setAddChequeOpen(false);
                    }}
                    className="px-2 py-1 rounded bg-rose-600 text-white font-semibold cursor-pointer"
                  >
                    بستن
                  </button>
                </div>
              </div>
            )}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <input type="text" required value={chkNum} onChange={(e) => setChkNum(e.target.value)} placeholder="سریال چک (مثلاً CHK-4491)" className="px-2.5 py-2 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant font-mono" />
              <input type="text" dir="ltr" inputMode="numeric" maxLength={20} value={chkSayadi} onChange={(e) => { setChkSayadi(e.target.value); setChkFormErr(''); }} placeholder="شناسه ۱۶ رقمی صیاد (اختیاری)" className="px-2.5 py-2 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant font-mono" />
              <input type="text" required value={chkParty} onChange={(e) => setChkParty(e.target.value)} placeholder="نام صادرکننده / ذینفع" className="px-2.5 py-2 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant" />
              <select value={chkType} onChange={(e) => setChkType(e.target.value as 'دریافتنی' | 'پرداختنی')} className="px-2.5 py-2 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant">
                <option value="دریافتنی">چک دریافتنی (مشتری)</option>
                <option value="پرداختنی">چک پرداختنی (تامین‌کننده)</option>
              </select>
              <input type="text" value={chkBank} onChange={(e) => setChkBank(e.target.value)} placeholder="نام بانک" className="px-2.5 py-2 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant" />
              <input type="text" value={chkBranch} onChange={(e) => setChkBranch(e.target.value)} placeholder="نام شعبه" className="px-2.5 py-2 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant" />
              <input type="text" value={chkIssueDate} onChange={(e) => setChkIssueDate(e.target.value)} placeholder="تاریخ صدور" className="px-2.5 py-2 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant font-mono" />
              <input type="text" value={chkDueDate} onChange={(e) => setChkDueDate(e.target.value)} placeholder="تاریخ سررسید" className="px-2.5 py-2 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant font-mono" />
              <AmountInput ariaLabel="مبلغ چک (ریال)" showWords value={chkAmount} onValueChange={setChkAmount} placeholder="مبلغ چک (ریال)" className="px-2.5 py-2 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant" />
              <input type="text" value={chkReason} onChange={(e) => setChkReason(e.target.value)} placeholder="بابت (توضیحات)" className="px-2.5 py-2 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant" />
            </div>
            {chkFormErr && (
              <div className="px-3 py-2 rounded-xl bg-rose-500/12 border border-rose-500/35 text-rose-700 dark:text-rose-300 text-[11.5px] font-semibold">
                {chkFormErr}
              </div>
            )}
            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-light-outline-variant/70">
              <span className="hidden sm:inline-flex items-center gap-1.5 text-[11px] text-light-on-surface-variant">
                <KbdHint keys="Enter" /> فیلد بعدی · <KbdHint keys="Ctrl+Enter" /> ثبت
              </span>
              <div className="flex items-center gap-2 ms-auto">
                <button type="button" onClick={requestCloseAddCheque} className="min-h-[44px] md:min-h-0 px-3 py-2 rounded-lg bg-light-surface-container dark:bg-dark-surface-container cursor-pointer">انصراف</button>
                <button type="submit" className="min-h-[44px] md:min-h-0 px-4 py-2 rounded-lg bg-light-primary text-white font-semibold cursor-pointer">ثبت چک صیادی</button>
              </div>
            </div>
          </form>
        </div>
      )}

      {/* Batch Cheque Wizard Modal */}
      {batchChequeOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-sm" role="dialog" aria-modal="true" onClick={() => setBatchChequeOpen(false)}>
          <div onClick={(e) => e.stopPropagation()} className="w-full max-w-2xl rounded-2xl bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant p-4 sm:p-5 max-h-[92dvh] overflow-y-auto flex flex-col gap-3 text-[12px]">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="font-title text-[15px] font-bold">ورود دسته‌ای چک‌های صیادی از اکسل / CSV</h2>
                <p className="text-[11px] text-light-on-surface-variant">
                  تشخیص خودکار عنوان ستون‌های فارسی یا ورود با فرمت استاندارد CSV
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => void exportBulkImportTemplateXlsx('cheques')}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-600/15 text-emerald-800 dark:text-emerald-200 border border-emerald-500/30 text-[11px] font-bold cursor-pointer"
                >
                  <Icon name="download" className="w-[15px] h-[15px]" />
                  نمونه اکسل (.xlsx)
                </button>
                <input
                  ref={batchFileRef}
                  type="file"
                  accept=".xlsx,.csv,.tsv,.txt"
                  className="hidden"
                  onChange={async (e) => {
                    const file = e.target.files?.[0];
                    e.target.value = '';
                    if (!file) return;
                    setChequeImportError('');
                    try {
                      const rows = await parseSpreadsheetOrCsvRows(file);
                      if (rows.length > 0) {
                        setUploadedChequeRows(rows);
                        setBatchText(rows.slice(0, 80).map((r) => r.join(',')).join('\n'));
                      } else {
                        setChequeImportError('فایل انتخابی ردیف معتبری ندارد.');
                      }
                    } catch (err) {
                      setChequeImportError(
                        err instanceof Error && err.message ? err.message : 'خطا در خواندن فایل اکسل/CSV.'
                      );
                    }
                  }}
                />
                <button
                  type="button"
                  onClick={() => batchFileRef.current?.click()}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-light-tertiary/15 text-light-tertiary dark:text-dark-tertiary text-[11px] font-bold cursor-pointer"
                >
                  <Icon name="upload_file" className="w-[15px] h-[15px]" />
                  بارگذاری فایل Excel/CSV
                </button>
              </div>
            </div>
            {chequeImportError && (
              <div className="px-3 py-2 rounded-lg bg-rose-500/15 border border-rose-500/30 text-rose-800 dark:text-rose-200 text-[11px] font-semibold">
                {chequeImportError}
              </div>
            )}
            <p className="text-[11px] text-light-on-surface-variant">ستون‌ها: شماره چک، شناسه صیاد، طرف‌حساب، بانک، سررسید، مبلغ ریال، نوع (دریافتنی/پرداختنی)</p>
            <textarea
              rows={5}
              dir="ltr"
              value={batchText}
              onChange={(e) => {
                setUploadedChequeRows(null);
                setChequeImportError('');
                setBatchText(e.target.value);
              }}
              className="w-full p-2.5 rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant font-mono text-[11px]"
            />
            <div className="rounded-xl bg-light-surface-container-low/70 dark:bg-dark-surface-container/70 border border-light-outline-variant px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-[11px]">
              <span className="font-bold text-indigo-700 dark:text-indigo-300">
                {parsedBatchCheques.usedHeaderMapping
                  ? `تشخیص هوشمند ستون‌ها (${parsedBatchCheques.matchedColumns.join(' · ')})`
                  : 'ترتیب استاندارد ستون‌ها'}
              </span>
              <span className="tabular-nums font-semibold">
                آماده ثبت: <strong>{toPersianDigits(parsedBatchCheques.items.length)}</strong> فقره چک
              </span>
            </div>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setBatchChequeOpen(false)} className="px-3 py-1.5 rounded-lg bg-light-surface-container cursor-pointer">انصراف</button>
              <button
                type="button"
                disabled={parsedBatchCheques.items.length === 0}
                onClick={() => {
                  const stamped = parsedBatchCheques.items.map((c, idx) => ({
                    ...c,
                    id: `chk-b-${Date.now()}-${idx}`,
                  }));
                  if (stamped.length > 0) onBatchAddCheques(stamped);
                  setUploadedChequeRows(null);
                  setBatchChequeOpen(false);
                }}
                className="px-4 py-1.5 rounded-lg bg-light-primary text-white font-semibold disabled:opacity-50 cursor-pointer"
              >
                ثبت {toPersianDigits(parsedBatchCheques.items.length)} چک در خزانه
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Cheque Detail & Quick-Edit Slide-Over Drawer */}
      {inspectedChequeId && (() => {
        const chk = cheques.find((x) => x.id === inspectedChequeId);
        if (!chk) return null;
        return (
          <div
            className="fixed inset-0 z-50 flex justify-end bg-slate-950/50 backdrop-blur-sm no-print"
            role="dialog"
            aria-modal="true"
            onClick={() => setInspectedChequeId(null)}
          >
            <aside
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-md h-full bg-light-surface-container-lowest dark:bg-dark-surface-container-low border-s border-light-outline-variant dark:border-dark-outline-variant shadow-2xl p-4 sm:p-5 overflow-y-auto flex flex-col gap-3.5 text-[12px]"
            >
              <div className="flex items-start justify-between gap-2 border-b border-light-outline-variant dark:border-dark-outline-variant pb-2.5">
                <div>
                  <h2 className="font-title text-[15px] font-bold">چک {chk.chequeNumber} ({chk.type})</h2>
                  <div className="text-[11px] text-light-on-surface-variant">{chk.party} · {chk.bank}</div>
                </div>
                <button type="button" onClick={() => setInspectedChequeId(null)} aria-label="بستن جزئیات چک" className="p-1 cursor-pointer">
                  <Icon name="close" className="" />
                </button>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div className="p-2.5 rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant">
                  <div className="text-[11px] text-light-on-surface-variant">مبلغ چک</div>
                  <div className="font-bold text-[14px] sensitive-money tabular-nums">{formatMoney(chk.amount, currencyUnit)}</div>
                </div>
                <div className="p-2.5 rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant">
                  <div className="text-[11px] text-light-on-surface-variant">تاریخ سررسید</div>
                  <div className="font-bold text-[14px] tabular-nums">{chk.dueDate}</div>
                </div>
              </div>
              {onUpdateCheque && (
                <div className="p-3 rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant space-y-2">
                  <div className="font-bold text-[11.5px]">ویرایش سریع شناسه صیاد و یادداشت</div>
                  <input
                    type="text"
                    dir="ltr"
                    inputMode="numeric"
                    maxLength={20}
                    value={editSayadiId}
                    onChange={(e) => {
                      setEditSayadiId(e.target.value);
                      setEditSayadiErr('');
                    }}
                    placeholder="شناسه ۱۶ رقمی صیاد (یا خالی برای حذف)"
                    className="w-full px-2.5 py-1.5 rounded-lg bg-white dark:bg-dark-surface-container-low border border-light-outline-variant font-mono"
                  />
                  <input
                    type="text"
                    value={editChequeNote}
                    onChange={(e) => setEditChequeNote(e.target.value)}
                    placeholder="بابت / یادداشت پیگیری چک..."
                    className="w-full px-2.5 py-1.5 rounded-lg bg-white dark:bg-dark-surface-container-low border border-light-outline-variant"
                  />
                  {editSayadiErr && (
                    <div className="px-2.5 py-1.5 rounded-lg bg-rose-500/12 border border-rose-500/35 text-rose-700 dark:text-rose-300 text-[11px] font-semibold">
                      {editSayadiErr}
                    </div>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setEditSayadiErr('');
                      let normalizedSayadi: string | undefined;
                      try {
                        normalizedSayadi = normalizeAndValidateSayadiId(editSayadiId);
                      } catch (err) {
                        setEditSayadiErr(
                          err instanceof Error ? err.message : 'شناسه صیادی واردشده معتبر نیست.'
                        );
                        return;
                      }
                      onUpdateCheque({
                        ...chk,
                        sayadiId: normalizedSayadi,
                        notes: editChequeNote.trim(),
                        reason: editChequeNote.trim() || chk.reason,
                      });
                    }}
                    className="w-full py-1.5 rounded-lg bg-light-primary text-white font-semibold cursor-pointer"
                  >
                    ذخیره اطلاعات تکمیلی چک
                  </button>
                </div>
              )}
              {permissions.canManageTreasury && (
                <div className="space-y-1.5">
                  <div className="font-bold text-[11.5px]">تغییر سریع وضعیت چرخه حیات چک</div>
                  <div className="flex flex-wrap gap-1.5">
                    {(['نزد صندوق', 'در جریان', 'سررسید نزدیک', 'پاس شده', 'خرج شده', 'برگشتی'] as ChequeItem['status'][]).map((st) => (
                      <button
                        key={st}
                        type="button"
                        onClick={() => {
                          if (st === 'خرج شده' && chk.type === 'دریافتنی') {
                            setEndorseTarget(chk);
                            return;
                          }
                          onUpdateChequeStatus(chk.id, st);
                        }}
                        className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold cursor-pointer border ${
                          chk.status === st
                            ? 'bg-light-primary text-white border-light-primary'
                            : 'bg-light-surface-container-low dark:bg-dark-surface-container border-light-outline-variant'
                        }`}
                      >
                        {st}
                      </button>
                    ))}
                  </div>
                </div>
              )}
              <button
                type="button"
                onClick={() => {
                  setInspectedChequeId(null);
                  setCalibratedCheque(chk);
                }}
                className="mt-auto py-2 rounded-xl bg-light-tertiary text-white font-bold cursor-pointer"
              >
                چاپ کالیبره برگه چک صیادی
              </button>
            </aside>
          </div>
        );
      })()}

      {/* Bank SMS Parser Modal */}
      {smsOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-sm" role="dialog" aria-modal="true" onClick={() => setSmsOpen(false)}>
          <div onClick={(e) => e.stopPropagation()} className="w-full max-w-lg rounded-2xl bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant p-4 sm:p-5 max-h-[92dvh] overflow-y-auto flex flex-col gap-3 text-[12px]">
            <h2 className="font-title text-[15px] font-bold">تجزیه هوشمند پیامک واریز و برداشت بانکی (SMS Parser)</h2>
            <textarea rows={3} value={smsInput} onChange={(e) => setSmsInput(e.target.value)} className="w-full p-2.5 rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant" />
            {(() => {
              const parsed = parseBankSmsText(smsInput);
              return parsed ? (
                <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/30 space-y-1">
                  <div className="font-bold">{parsed.kind} · {parsed.bankName} · مرجع {parsed.refCode}</div>
                  <div className="text-[13px] font-bold sensitive-money">{formatMoney(parsed.amountIrr, currencyUnit)}</div>
                  <div className="flex justify-end pt-1">
                    <button
                      type="button"
                      onClick={() => {
                        onAddBankTx({
                          id: `btx-${Date.now()}`,
                          date: parsed.date,
                          bankName: parsed.bankName,
                          description: `پیامک بانکی (${parsed.refCode}): ${parsed.description}`,
                          amount: parsed.amountIrr,
                          type: parsed.kind,
                          reconciled: false,
                        });
                        setSmsOpen(false);
                      }}
                      className="px-4 py-1.5 rounded-lg bg-emerald-600 text-white font-semibold cursor-pointer"
                    >
                      ثبت در گردش بانکی و صف تطبیق
                    </button>
                  </div>
                </div>
              ) : (
                <div className="text-rose-600">مبلغ معتبر در متن پیامک شناسایی نشد.</div>
              );
            })()}
          </div>
        </div>
      )}

      {/* Fund Transfer Modal */}
      {transferOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-sm" role="dialog" aria-modal="true" onClick={() => setTransferOpen(false)}>
          <form
            data-enter-nav="true"
            onKeyDown={(e) => handleFormEnterKeyDown(e)}
            onSubmit={(e) => {
              e.preventDefault();
              setSmartDefault('cashbox', txFrom);
              onFundTransfer(txFrom, txTo, Math.max(1000, Number(txAmt) || 0), txNote);
              setTransferOpen(false);
            }}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-2xl bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant p-4 sm:p-5 max-h-[92dvh] overflow-y-auto flex flex-col gap-3 text-[12px]"
          >
            <h2 className="font-title text-[15px] font-bold">انتقال وجه بین صندوق، بانک و تنخواه</h2>
            <select value={txFrom} onChange={(e) => setTxFrom(e.target.value)} className="px-2.5 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant">
              <option value="صندوق مرکزی (۱۰۱۰۱)">از: صندوق مرکزی (۱۰۱۰۱)</option>
              <option value="بانک ملت — جاری ۲۴۸۹ (۱۰۲۰۱)">از: بانک ملت — جاری ۲۴۸۹ (۱۰۲۰۱)</option>
            </select>
            <select value={txTo} onChange={(e) => setTxTo(e.target.value)} className="px-2.5 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant">
              <option value="بانک ملت — جاری ۲۴۸۹ (۱۰۲۰۱)">به: بانک ملت — جاری ۲۴۸۹ (۱۰۲۰۱)</option>
              <option value="صندوق مرکزی (۱۰۱۰۱)">به: صندوق مرکزی (۱۰۱۰۱)</option>
              <option value="تنخواه‌گردان دفتر تهران (۱۰۱۰۲)">به: تنخواه‌گردان دفتر تهران (۱۰۱۰۲)</option>
            </select>
            <AmountInput ariaLabel="مبلغ انتقال (ریال)" showWords value={txAmt} onValueChange={setTxAmt} className="px-2.5 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant" />
            <input type="text" value={txNote} onChange={(e) => setTxNote(e.target.value)} className="px-2.5 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant" />
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setTransferOpen(false)} className="min-h-[44px] md:min-h-0 px-3 py-1.5 rounded-lg bg-light-surface-container cursor-pointer">انصراف</button>
              <button type="submit" className="min-h-[44px] md:min-h-0 px-4 py-1.5 rounded-lg bg-light-primary text-white font-semibold cursor-pointer">ثبت سند انتقال</button>
            </div>
          </form>
        </div>
      )}

      {/* Cash Shift Close Modal */}
      {shiftOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-sm" role="dialog" aria-modal="true" onClick={() => setShiftOpen(false)}>
          <div onClick={(e) => e.stopPropagation()} className="w-full max-w-md rounded-2xl bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant p-4 sm:p-5 max-h-[92dvh] overflow-y-auto flex flex-col gap-3 text-[12px]">
            <h2 className="font-title text-[15px] font-bold">بستن شیفت صندوق و تطبیق موجودی نقد (Z-Report)</h2>
            <div className="p-3 rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container space-y-1">
              <div className="flex justify-between">
                <span>موجودی دفتری صندوق (۱۰۱۰۱):</span>
                <strong className="bh-money sensitive-money">{formatMoney(22_500_000, currencyUnit)}</strong>
              </div>
              <div className="flex justify-between">
                <span>موجودی شمارش‌شده فیزیکی:</span>
                <strong className="bh-money sensitive-money">{formatMoney(Number(shiftCountedCash) || 0, currencyUnit)}</strong>
              </div>
              <div className="flex justify-between border-t border-light-outline-variant pt-1">
                <span>کسری / اضافی صندوق:</span>
                <strong className="bh-money sensitive-money">{formatMoney((Number(shiftCountedCash) || 0) - 22_500_000, currencyUnit)}</strong>
              </div>
            </div>
            <label className="flex flex-col gap-1">
              <span className="font-semibold">مبلغ شمارش‌شده نقد در دخل (ریال)</span>
              <AmountInput ariaLabel="مبلغ شمارش‌شده نقد در دخل" showWords value={shiftCountedCash} onValueChange={setShiftCountedCash} className="px-2.5 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant" />
            </label>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setShiftOpen(false)} className="px-3 py-1.5 rounded-lg bg-light-surface-container cursor-pointer">بستن</button>
              <button
                type="button"
                onClick={() => {
                  onAddBankTx({
                    id: `btx-shift-${Date.now()}`,
                    date: getTodayShamsi(),
                    bankName: 'صندوق مرکزی',
                    description: `بستن شیفت صندوق (شمارش: ${toPersianDigits(Number(shiftCountedCash) || 0)})`,
                    amount: Number(shiftCountedCash) || 0,
                    type: 'واریز',
                    reconciled: true,
                  });
                  setShiftOpen(false);
                }}
                className="px-4 py-1.5 rounded-lg bg-emerald-600 text-white font-semibold cursor-pointer"
              >
                ثبت نهایی و بستن شیفت
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Printable Fixed Asset Property Label Modal */}
      {labelAsset && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-sm print-only-container"
          role="dialog"
          aria-modal="true"
          onClick={() => setLabelAsset(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm rounded-2xl bg-white text-slate-900 border-2 border-slate-900 p-5 shadow-2xl space-y-3 print-sheet text-[12px]"
          >
            <div className="flex items-center justify-between border-b-2 border-slate-900 pb-2">
              <div>
                <div className="font-bold text-[14px]">{companyName}</div>
                <div className="text-[10.5px] text-slate-600">برچسب رسمی اموال و دارایی ثابت</div>
              </div>
              <span className="font-mono text-[13px] font-bold px-2 py-1 border border-slate-900 rounded">
                {labelAsset.code}
              </span>
            </div>
            <div className="space-y-1">
              <div className="font-bold text-[15px]">{labelAsset.name}</div>
              <div className="text-[11px] text-slate-700">گروه: {labelAsset.category}</div>
              <div className="text-[11px] text-slate-700">تاریخ خرید / تحصیل: <span className="tabular-nums">{labelAsset.acquisitionDate}</span></div>
              <div className="text-[11px] text-slate-700">عمر مفید: {toPersianDigits(labelAsset.usefulLifeYears)} سال ({labelAsset.method})</div>
            </div>
            {/* Barcode-style visual stripes */}
            <div className="pt-2 border-t border-dashed border-slate-400 flex flex-col items-center gap-1">
              <div className="flex items-stretch h-10 w-full justify-center gap-[2px]" aria-hidden="true">
                {labelAsset.code.split('').concat(['-', '0', '1', '4', '0', '4']).map((ch, idx) => {
                  const n = ch.charCodeAt(0) + idx;
                  return (
                    <React.Fragment key={idx}>
                      <span className="bg-slate-900" style={{ width: `${(n % 3) + 1.5}px` }} />
                      <span className="bg-white" style={{ width: `${((n + 1) % 2) + 1}px` }} />
                      <span className="bg-slate-900" style={{ width: `${((n + 2) % 3) + 1}px` }} />
                    </React.Fragment>
                  );
                })}
              </div>
              <span className="font-mono text-[10.5px] tracking-widest" dir="ltr">{labelAsset.code}-BH-1404</span>
            </div>
            <div className="flex justify-end gap-2 pt-2 no-print">
              <button
                type="button"
                onClick={() => setLabelAsset(null)}
                className="px-3 py-1.5 rounded-lg bg-slate-200 text-slate-800 cursor-pointer"
              >
                بستن
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg bg-slate-900 text-white font-semibold cursor-pointer"
              >
                <Icon name="print" className="w-[16px] h-[16px]" aria-hidden="true" />
                چاپ برچسب
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Fixed Asset Sale / Scrap Disposal Modal */}
      {disposeAsset && (() => {
        const bv = Math.max(0, disposeAsset.cost - disposeAsset.accumulatedDepreciation);
        const proceeds = disposalKind === 'sale' ? Math.max(0, Math.round(Number(disposalProceeds) || 0)) : 0;
        const gainLoss = proceeds - bv;
        return (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-sm"
            role="dialog"
            aria-modal="true"
            onClick={() => setDisposeAsset(null)}
          >
            <form
              data-enter-nav="true"
              onKeyDown={(e) => handleFormEnterKeyDown(e)}
              onSubmit={(e) => {
                e.preventDefault();
                if (onDisposeAsset) {
                  onDisposeAsset({
                    assetId: disposeAsset.id,
                    disposalKind,
                    proceedsIrr: proceeds,
                  });
                }
                setDisposeAsset(null);
              }}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-md rounded-2xl bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant p-4 sm:p-5 flex flex-col gap-3 text-[12px]"
            >
              <h2 className="font-title text-[15px] font-bold">فروش / اسقاط دارایی ثابت</h2>
              <div className="p-3 rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container space-y-1">
                <div className="font-bold">{disposeAsset.name} ({disposeAsset.code})</div>
                <div className="flex justify-between text-[11.5px]">
                  <span>بهای تمام‌شده:</span>
                  <span className="bh-money sensitive-money">{formatMoney(disposeAsset.cost, currencyUnit)}</span>
                </div>
                <div className="flex justify-between text-[11.5px]">
                  <span>استهلاک انباشته:</span>
                  <span className="bh-money sensitive-money">{formatMoney(disposeAsset.accumulatedDepreciation, currencyUnit)}</span>
                </div>
                <div className="flex justify-between font-bold border-t border-light-outline-variant pt-1">
                  <span>ارزش دفتری خالص:</span>
                  <span className="bh-money sensitive-money">{formatMoney(bv, currencyUnit)}</span>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setDisposalKind('sale')}
                  className={`py-2 rounded-xl border font-semibold cursor-pointer ${
                    disposalKind === 'sale'
                      ? 'bg-light-primary text-white border-light-primary'
                      : 'bg-light-surface-container-low dark:bg-dark-surface-container border-light-outline-variant'
                  }`}
                >
                  فروش دارایی
                </button>
                <button
                  type="button"
                  onClick={() => setDisposalKind('scrap')}
                  className={`py-2 rounded-xl border font-semibold cursor-pointer ${
                    disposalKind === 'scrap'
                      ? 'bg-rose-600 text-white border-rose-600'
                      : 'bg-light-surface-container-low dark:bg-dark-surface-container border-light-outline-variant'
                  }`}
                >
                  اسقاط / خروج از رده
                </button>
              </div>
              {disposalKind === 'sale' && (
                <label className="flex flex-col gap-1">
                  <span className="font-semibold">مبلغ فروش (ریال)</span>
                  <AmountInput
                    ariaLabel="مبلغ فروش دارایی"
                    showWords
                    value={disposalProceeds}
                    onValueChange={setDisposalProceeds}
                    className="px-3 py-2 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant"
                  />
                </label>
              )}
              <div
                className={`p-2.5 rounded-xl border text-[11.5px] font-bold flex justify-between ${
                  gainLoss >= 0
                    ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-700 dark:text-emerald-300'
                    : 'bg-rose-500/10 border-rose-500/30 text-rose-700 dark:text-rose-300'
                }`}
              >
                <span>{gainLoss >= 0 ? 'سود واگذاری (۶۰۲۰۸):' : 'زیان فروش / اسقاط (۷۰۴۰۸):'}</span>
                <span className="bh-money sensitive-money">{formatMoney(Math.abs(gainLoss), currencyUnit)}</span>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-light-outline-variant/70">
                <span className="hidden sm:inline-flex items-center gap-1 text-[11px] text-light-on-surface-variant">
                  <KbdHint keys="Enter" /> ثبت
                </span>
                <div className="flex items-center gap-2 ms-auto">
                  <button type="button" onClick={() => setDisposeAsset(null)} className="min-h-[44px] md:min-h-0 px-3 py-2 rounded-lg bg-light-surface-container dark:bg-dark-surface-container cursor-pointer">
                    انصراف
                  </button>
                  <button type="submit" className="min-h-[44px] md:min-h-0 px-4 py-2 rounded-lg bg-light-primary text-white font-semibold cursor-pointer">
                    ثبت سند واگذاری
                  </button>
                </div>
              </div>
            </form>
          </div>
        );
      })()}
      <EndorseChequeModal
        cheque={endorseTarget}
        currencyUnit={currencyUnit}
        onConfirm={(cheque, recipientParty, recipientCode, endorsedJournal) => {
          if (onEndorseCheque) {
            onEndorseCheque(cheque, recipientParty, recipientCode, endorsedJournal);
          } else {
            onUpdateCheque?.({
              ...cheque,
              status: 'خرج شده',
              endorsedToParty: recipientParty,
              endorsedToPartyCode: recipientCode,
            });
            onUpdateChequeStatus(cheque.id, 'خرج شده');
          }
        }}
        onClose={() => setEndorseTarget(null)}
      />

      {/* Cheque Due Reminder Modal (WhatsApp / SMS / Copy) */}
      {reminderCheque && (() => {
        const cleanDigits = reminderPhone.replace(/[^\d+]/g, '');
        const waDigits = normalizeIranianPhoneForWhatsApp(reminderPhone);
        const waHref = waDigits
          ? `https://wa.me/${waDigits}?text=${encodeURIComponent(reminderText)}`
          : `https://wa.me/?text=${encodeURIComponent(reminderText)}`;
        const smsHref = `sms:${cleanDigits}?body=${encodeURIComponent(reminderText)}`;

        return (
          <div
            className="fixed inset-0 z-[70] flex items-end md:items-center justify-center md:p-4 bg-slate-950/60 backdrop-blur-sm"
            role="dialog"
            aria-modal="true"
            aria-label="ارسال یادآوری سررسید چک"
            onClick={() => setReminderCheque(null)}
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="w-full md:max-w-lg rounded-t-3xl md:rounded-2xl bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant shadow-2xl p-4 sm:p-5 flex flex-col gap-3 text-[12px]"
            >
              <div className="md:hidden w-10 h-1 rounded-full bg-light-outline-variant mx-auto mb-1" aria-hidden="true" />
              <div className="flex items-start justify-between gap-2 border-b border-light-outline-variant pb-2.5">
                <div>
                  <h3 className="font-title text-[15px] font-bold">ارسال یادآوری سررسید چک</h3>
                  <p className="text-[11px] text-light-on-surface-variant">
                    {reminderCheque.party} · چک {toPersianDigits(reminderCheque.chequeNumber)} · سررسید{' '}
                    <span className="font-mono">{reminderCheque.dueDate}</span>
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setReminderCheque(null)}
                  className="p-1.5 rounded-full hover:bg-light-surface-container cursor-pointer"
                  aria-label="بستن"
                >
                  <Icon name="close" className="w-[17px] h-[17px]" />
                </button>
              </div>

              <label className="flex flex-col gap-1">
                <span className="font-semibold">شماره موبایل طرف‌حساب</span>
                <input
                  type="text"
                  dir="ltr"
                  value={reminderPhone}
                  onChange={(e) => setReminderPhone(e.target.value)}
                  placeholder="09123456789"
                  className="min-h-[42px] px-3 py-2 rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant font-mono"
                />
              </label>

              <label className="flex flex-col gap-1">
                <span className="font-semibold">متن پیام یادآوری</span>
                <textarea
                  rows={5}
                  value={reminderText}
                  onChange={(e) => setReminderText(e.target.value)}
                  className="p-2.5 rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant leading-relaxed"
                />
              </label>

              <div className="flex flex-wrap items-center gap-2 pt-1">
                <a
                  href={waHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => onNotify?.('پنجره ارسال یادآوری چک در واتساپ باز شد.')}
                  className="flex-1 min-h-[44px] inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold"
                >
                  <Icon name="chat" className="w-[16px] h-[16px]" />
                  <span>ارسال در واتساپ</span>
                </a>
                <a
                  href={smsHref}
                  onClick={() => onNotify?.('اپلیکیشن پیامک (SMS) با متن یادآوری چک باز شد.')}
                  className="flex-1 min-h-[44px] inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white font-bold"
                >
                  <Icon name="sms" className="w-[16px] h-[16px]" />
                  <span>پیامک (SMS)</span>
                </a>
                <button
                  type="button"
                  onClick={async () => {
                    try {
                      await navigator.clipboard.writeText(reminderText);
                      onNotify?.('متن یادآوری چک کپی شد.');
                    } catch {
                      onNotify?.('دسترسی به کلیپ‌بورد مسدود است.');
                    }
                  }}
                  className="min-h-[44px] inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-light-surface-container dark:bg-dark-surface-container border border-light-outline-variant font-semibold cursor-pointer"
                >
                  <Icon name="content_copy" className="w-[16px] h-[16px]" />
                  <span>کپی متن</span>
                </button>
              </div>
            </div>
          </div>
        );
      })()}
      {onBulkImportAssets && (
        <BulkExcelImportModal<FixedAsset>
          open={assetExcelOpen}
          onClose={() => setAssetExcelOpen(false)}
          title="ورود دسته‌ای دارایی‌های ثابت و اموال از اکسل"
          templateKind="fixed_assets"
          entityUnitLabel="دارایی ثابت"
          parseRows={parseHolooFixedAssetRows}
          previewColumns={[
            { header: 'کد اموال', render: (a) => <span className="font-mono font-bold">{a.code}</span> },
            { header: 'عنوان دارایی', render: (a) => <span className="font-semibold">{a.name}</span> },
            { header: 'گروه', render: (a) => a.category },
            { header: 'بهای تمام‌شده', render: (a) => <span className="tabular-nums font-bold">{formatMoney(a.cost, currencyUnit)}</span> },
            { header: 'روش استهلاک', render: (a) => a.method },
          ]}
          onConfirm={(imported) => onBulkImportAssets(imported)}
        />
      )}
      <ChequeAverageMaturityModal
        open={rasGiriOpen}
        cheques={cheques}
        currencyUnit={currencyUnit}
        onClose={() => setRasGiriOpen(false)}
      />
    </div>
  );
};
