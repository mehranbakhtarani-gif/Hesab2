import { Icon } from '../components/Icon';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ModalPortal } from '../components/ModalPortal';
import {
  formatMoney,
  getTodayShamsi,
  normalizeIranianPhoneForWhatsApp,
  toPersianDigits,
} from '../../core/domain/accountingData';
import {
  buildChequeReminderMessage,
  isDateInFiscalYear,
  isDateInLockedPeriod,
  normalizeAndValidateSayadiId,
  normalizeFiscalYearCode,
} from '../../core/domain/accountingCore';
import { isValidShamsiDate } from '../../core/domain/accountingPrimitives';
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
import { AmountInput, BottomSheetGrabHandle, KbdHint, getSmartDefault, handleFormEnterKeyDown, setSmartDefault } from '../components/UiPrimitives';
import { useDebouncedValue, useWindowedRows } from '../hooks/usePerf';
import { AssetsCurrenciesTab, AssetsFixedAssetsTab } from '../components/assets/AssetsSecondaryTabs';
import { AssetsQuickTreasuryModals } from '../components/assets/AssetsQuickTreasuryModals';
import { FxRevaluationModal } from '../components/FxRevaluationModal';
import { AnimatePresence, motion } from 'motion/react';
import {
  BH_SPRING,
  BH_TRANSITION_VIEW,
  HoldToConfirmButton,
  TactileCopyButton,
  useMotionAllowed,
} from '../components/MotionPrimitives';
import {
  CalibratedChequePrintModal,
  ChequeCashflowCalendar,
  ChequeMaturityTimeline,
} from '../components/TreasuryParityPanels';
import {
  CashAccountsRegistryPanel,
  ChequeAverageMaturityModal,
  EndorseChequeModal,
  loadStoredCashAccounts,
} from '../components/HolooCorporatePanels';
import { computeCashAccountBalances, getChequeDueAlerts } from '../../core/services/holooCorporateEngine';
import {
  AccountNode,
  AutoAccountMapping,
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
    endorsedJournal?: JournalEntry,
    meta?: { amountIrr: number; linkedInvoiceNumber?: string }
  ) => void;
  onUpdateCheque?: (cheque: ChequeItem) => void;
  onDeleteUnusedCheque?: (chequeId: string) => void;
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
  onAddAsset?: (asset: FixedAsset) => void;
  onUpdateAsset?: (asset: FixedAsset) => void;
  onDeleteAsset?: (assetId: string) => void;
  onBulkImportAssets?: (assets: FixedAsset[]) => void;
  fiscalYear?: string;
  isPeriodLocked?: boolean;
  lockedPeriodUntilShamsi?: string;
  accountMapping?: AutoAccountMapping;
  accounts?: AccountNode[];
  nextDocNumber?: string;
  onPostRevaluationJournal?: (entry: JournalEntry) => void;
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
  onDeleteUnusedCheque,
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
  onAddAsset,
  onUpdateAsset,
  onDeleteAsset,
  onBulkImportAssets,
  fiscalYear = '1404',
  isPeriodLocked = false,
  lockedPeriodUntilShamsi,
  accountMapping,
  accounts,
  nextDocNumber = '1001',
  onPostRevaluationJournal,
}) => {
  const motionAllowed = useMotionAllowed();
  const normalizedFy = normalizeFiscalYearCode(fiscalYear);
  const [fiscalScope, setFiscalScope] = useState<'active_year' | 'all'>('active_year');
  const [subTab, setSubTab] = useState<'cheques' | 'currencies' | 'assets'>(initialSubTab);
  const [endorseTarget, setEndorseTarget] = useState<ChequeItem | null>(null);
  const [fxRevalOpen, setFxRevalOpen] = useState(false);

  const yearScopedCheques = useMemo(
    () =>
      fiscalScope === 'active_year'
        ? cheques.filter((c) => isDateInFiscalYear(c.dueDate || c.issueDate || '', normalizedFy))
        : cheques,
    [cheques, fiscalScope, normalizedFy]
  );

  const yearScopedBankTxs = useMemo(
    () =>
      fiscalScope === 'active_year'
        ? bankTxs.filter((b) => isDateInFiscalYear(b.date, normalizedFy))
        : bankTxs,
    [bankTxs, fiscalScope, normalizedFy]
  );

  const chequeDueAlerts = useMemo(() => getChequeDueAlerts(yearScopedCheques), [yearScopedCheques]);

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
  const [chkDueDate, setChkDueDate] = useState(() => `${toPersianDigits(normalizedFy)}/10/20`);
  const [chkReason, setChkReason] = useState('تسویه فاکتور فروش');
  const [chkAmount, setChkAmount] = useState('45000000');
  const [chkType, setChkType] = useState<'دریافتنی' | 'پرداختنی'>('دریافتنی');
  const [chkFormErr, setChkFormErr] = useState('');

  const [batchChequeOpen, setBatchChequeOpen] = useState(false);
  const [batchText, setBatchText] = useState(
    () => `CHK-99101,${normalizedFy}882910044112,شرکت نگین بافت,بانک تجارت,${normalizedFy}/10/20,75000000,دریافتنی`
  );
  const [uploadedChequeRows, setUploadedChequeRows] = useState<string[][] | null>(null);
  const [chequeImportError, setChequeImportError] = useState('');
  const [assetExcelOpen, setAssetExcelOpen] = useState(false);
  const [rasGiriOpen, setRasGiriOpen] = useState(false);
  const batchFileRef = useRef<HTMLInputElement>(null);
  const [inspectedChequeId, setInspectedChequeId] = useState<string | null>(null);
  const [editSayadiId, setEditSayadiId] = useState('');
  const [editChequeNote, setEditChequeNote] = useState('');
  const [editChkNumber, setEditChkNumber] = useState('');
  const [editChkParty, setEditChkParty] = useState('');
  const [editChkBank, setEditChkBank] = useState('');
  const [editChkBranch, setEditChkBranch] = useState('');
  const [editChkDueDate, setEditChkDueDate] = useState('');
  const [editChkAmount, setEditChkAmount] = useState('');
  const [editReplacesChequeId, setEditReplacesChequeId] = useState('');
  const [editReplacedByChequeId, setEditReplacedByChequeId] = useState('');
  const [editSayadiErr, setEditSayadiErr] = useState('');

  const openChequeInspector = (c: ChequeItem) => {
    setInspectedChequeId(c.id);
    setEditSayadiId(c.sayadiId ?? '');
    setEditChequeNote(c.notes ?? c.reason ?? '');
    setEditChkNumber(c.chequeNumber);
    setEditChkParty(c.party);
    setEditChkBank(c.bank);
    setEditChkBranch(c.branchName ?? '');
    setEditChkDueDate(c.dueDate);
    setEditChkAmount(String(c.amount));
    setEditReplacesChequeId(c.replacesChequeId ?? '');
    setEditReplacedByChequeId(c.replacedByChequeId ?? '');
    setEditSayadiErr('');
  };

  const [smsOpen, setSmsOpen] = useState(false);
  const [smsInput, setSmsInput] = useState(
    () => `بانک ملت: واریز مبلغ ۴۵,۰۰۰,۰۰۰ ریال به حساب ۲۴۸۹ شماره پیگیری 8842109 مورخ ${toPersianDigits(normalizedFy)}/09/28`
  );

  const [shiftOpen, setShiftOpen] = useState(false);
  const [cashAccountsList, setCashAccountsList] = useState(() => loadStoredCashAccounts());
  useEffect(() => {
    const syncAccounts = () => setCashAccountsList(loadStoredCashAccounts());
    window.addEventListener('bh-cash-accounts-changed', syncAccounts);
    return () => window.removeEventListener('bh-cash-accounts-changed', syncAccounts);
  }, []);
  const cashboxBookBalanceIrr = useMemo(() => {
    const balances = computeCashAccountBalances(cashAccountsList, journals);
    const mainCash = balances.find((b) => b.account.code === '10101') ?? balances.find((b) => b.account.kind === 'cashbox');
    return mainCash ? mainCash.balanceIrr : 22_500_000;
  }, [cashAccountsList, journals]);
  const [shiftCountedCash, setShiftCountedCash] = useState(() => String(cashboxBookBalanceIrr));
  const [transferOpen, setTransferOpen] = useState(false);
  const [confirmDiscardCheque, setConfirmDiscardCheque] = useState(false);
  const [labelAsset, setLabelAsset] = useState<FixedAsset | null>(null);
  const [disposeAsset, setDisposeAsset] = useState<FixedAsset | null>(null);
  const [disposalKind, setDisposalKind] = useState<'sale' | 'scrap'>('sale');
  const [disposalProceeds, setDisposalProceeds] = useState('0');
  const [assetFormOpen, setAssetFormOpen] = useState(false);
  const [editingAssetId, setEditingAssetId] = useState<string | null>(null);
  const [afCode, setAfCode] = useState('');
  const [afName, setAfName] = useState('');
  const [afCategory, setAfCategory] = useState<FixedAsset['category']>('ماشین‌آلات انبار');
  const [afCost, setAfCost] = useState('150000000');
  const [afMethod, setAfMethod] = useState<FixedAsset['method']>('خط مستقیم');
  const [afLife, setAfLife] = useState('5');
  const [afDate, setAfDate] = useState(() => getTodayShamsi());
  const [afErr, setAfErr] = useState('');

  useEffect(() => {
    if (!addChequeOpen) {
      setChkDueDate(`${toPersianDigits(normalizedFy)}/10/20`);
    }
  }, [normalizedFy, addChequeOpen]);

  useEffect(() => {
    if (!shiftOpen) {
      setShiftCountedCash(String(cashboxBookBalanceIrr));
    }
  }, [cashboxBookBalanceIrr, shiftOpen]);

  const requestCloseAddCheque = () => {
    const dirty = Boolean(chkNum.trim() || chkParty.trim() || chkSayadi.trim());
    if (dirty && !confirmDiscardCheque) {
      setConfirmDiscardCheque(true);
      return;
    }
    setConfirmDiscardCheque(false);
    setAddChequeOpen(false);
  };

  const keyHandlerRef = useRef<(e: KeyboardEvent) => void>(() => {});
  keyHandlerRef.current = (e: KeyboardEvent) => {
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
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => keyHandlerRef.current(e);
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const [txFrom, setTxFrom] = useState(() => getSmartDefault('cashbox', 'صندوق مرکزی (۱۰۱۰۱)'));
  const [txTo, setTxTo] = useState('بانک ملت — جاری ۲۴۸۹ (۱۰۲۰۱)');
  const [txAmt, setTxAmt] = useState('15000000');
  const [txNote, setTxNote] = useState('انتقال وجه پایان روز');

  // FX Quick Converter State
  const [fxAmount, setFxAmount] = useState('1000');
  const [fxCode, setFxCode] = useState<ForeignCurrencyCode>('USD');

  const debouncedChequeSearch = useDebouncedValue(chequeSearch, 180);
  const filteredCheques = useMemo(() => {
    const base = filterChequesAdvanced(yearScopedCheques, {
      search: debouncedChequeSearch,
      typeFilter: chequeTypeFilter === 'همه' ? 'all' : chequeTypeFilter,
      preset: chequePreset,
      minAmountIrr: Number(chequeMinAmount) || 0,
    });
    return base.filter((c) => chequeStatusFilter === 'همه' || c.status === chequeStatusFilter);
  }, [yearScopedCheques, chequeTypeFilter, chequeStatusFilter, debouncedChequeSearch, chequePreset, chequeMinAmount]);
  const chequeWindow = useWindowedRows(filteredCheques, { rowHeight: 60, viewportHeight: 620, threshold: 80 });
  const chequeTotals = useMemo(() => {
    let receivable = 0;
    let payable = 0;
    for (let i = 0; i < filteredCheques.length; i++) {
      const c = filteredCheques[i];
      if (c.type === 'دریافتنی') receivable += c.amount;
      else if (c.type === 'پرداختنی') payable += c.amount;
    }
    return { receivable, payable };
  }, [filteredCheques]);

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
    <div className="flex flex-col gap-3">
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
        <div className="flex flex-wrap items-center gap-1 p-1 rounded-2xl bg-light-surface-container-low/32 dark:bg-dark-surface-container/32 border border-light-outline-variant/60 dark:border-dark-outline-variant/60">
          {(
            [
              { id: 'cheques', label: `چک‌ها و بانک (${toPersianDigits(yearScopedCheques.length)})` },
              { id: 'currencies', label: `ارزها و تسعیر (${toPersianDigits(currencies.length)})` },
              { id: 'assets', label: `دارایی‌های ثابت (${toPersianDigits(assets.length)})` },
            ] as const
          ).map((t) => {
            const active = subTab === t.id;
            return (
              <motion.button
                key={t.id}
                type="button"
                onClick={() => setSubTab(t.id)}
                whileTap={motionAllowed ? { scale: 0.97 } : undefined}
                className={`relative min-h-[38px] md:min-h-[34px] px-3 py-1.5 rounded-full text-[12px] font-semibold cursor-pointer whitespace-nowrap shrink-0 transition-colors ${
                  active
                    ? 'text-white'
                    : 'bg-light-surface-container-low dark:bg-dark-surface-container text-light-on-surface dark:text-dark-on-surface'
                }`}
              >
                {active && (
                  <motion.span
                    layoutId={motionAllowed ? 'assets-subtab-pill' : undefined}
                    transition={BH_SPRING}
                    className="absolute inset-0 rounded-full bg-light-primary -z-0"
                    aria-hidden="true"
                  />
                )}
                <span className="relative z-10">{t.label}</span>
              </motion.button>
            );
          })}
          <motion.button
            type="button"
            onClick={onOpenReconcile}
            whileHover={motionAllowed ? { y: -1 } : undefined}
            whileTap={motionAllowed ? { scale: 0.97 } : undefined}
            className="min-h-[38px] md:min-h-[34px] px-3 py-1.5 rounded-full bg-light-tertiary text-white text-[12px] font-semibold cursor-pointer whitespace-nowrap shrink-0"
          >
            تطبیق بانکی
          </motion.button>
        </div>
      </article>

      <AnimatePresence mode="wait" initial={false}>
      {subTab === 'cheques' && (
        <motion.div
          key="assets-panel-cheques"
          initial={motionAllowed ? { opacity: 0, y: 8 } : false}
          animate={{ opacity: 1, y: 0 }}
          exit={motionAllowed ? { opacity: 0, y: -6 } : undefined}
          transition={BH_TRANSITION_VIEW}
          className="space-y-3"
        >
          {chequeDueAlerts.length > 0 && (
            <article className="rounded-2xl border border-amber-500/35 bg-amber-500/10 p-4 text-[11.5px] flex flex-col gap-1.5">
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
                  className="bh-btn-primary inline-flex items-center gap-1.5 min-h-[38px] md:min-h-[34px] px-4 rounded-xl text-[12px] font-bold cursor-pointer whitespace-nowrap"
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
              <div className="inline-flex items-center rounded-full p-0.5 bg-light-surface-container-low/80 dark:bg-dark-surface-container/80 border border-light-outline-variant/70 text-[11px] font-semibold">
                <button
                  type="button"
                  onClick={() => setFiscalScope('active_year')}
                  className={`px-2.5 py-1 rounded-full cursor-pointer transition-colors whitespace-nowrap ${
                    fiscalScope === 'active_year'
                      ? 'bg-light-primary text-white shadow-sm'
                      : 'text-light-on-surface-variant hover:text-light-on-surface dark:hover:text-dark-on-surface'
                  }`}
                >
                  سال مالی {toPersianDigits(normalizedFy)}
                </button>
                <button
                  type="button"
                  onClick={() => setFiscalScope('all')}
                  className={`px-2.5 py-1 rounded-full cursor-pointer transition-colors whitespace-nowrap ${
                    fiscalScope === 'all'
                      ? 'bg-light-primary text-white shadow-sm'
                      : 'text-light-on-surface-variant hover:text-light-on-surface dark:hover:text-dark-on-surface'
                  }`}
                >
                  همه سال‌ها
                </button>
              </div>
            </div>

            {/* Mobile Sticky Search & Filter Bar */}
            <div className="sm:hidden sticky top-[calc(var(--bh-header-height,56px)+var(--bh-header-top-gap,0px)+6px)] z-20 flex items-center gap-1.5 bg-light-surface-container-lowest/45 dark:bg-dark-surface-container-low/45 backdrop-blur-sm p-1.5 -mx-1 rounded-xl border border-light-outline-variant/60 dark:border-dark-outline-variant/60 shadow-sm">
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
                ).map((v) => {
                  const active = chequeViewMode === v.id;
                  return (
                    <button
                      key={v.id}
                      type="button"
                      onClick={() => setChequeViewMode(v.id)}
                      className={`relative inline-flex items-center gap-1 px-2.5 py-1 rounded-lg font-semibold cursor-pointer transition-colors ${
                        active
                          ? 'text-white'
                          : 'text-light-on-surface-variant'
                      }`}
                    >
                      {active && (
                        <motion.span
                          layoutId={motionAllowed ? 'cheques-viewmode-pill' : undefined}
                          transition={BH_SPRING}
                          className="absolute inset-0 rounded-lg bg-light-primary -z-0"
                          aria-hidden="true"
                        />
                      )}
                      <Icon name={v.icon} className="relative z-10 w-[14px] h-[14px]" />
                      <span className="relative z-10">{v.label}</span>
                    </button>
                  );
                })}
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
                        <div className="flex items-center gap-1.5 flex-wrap text-[11px] font-mono text-light-on-surface-variant">
                          <TactileCopyButton value={c.chequeNumber} displayText={c.chequeNumber} label="کپی شماره چک" compact />
                          <span>· {c.bank}</span>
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
                        onClick={() => openChequeInspector(c)}
                        className="flex-1 py-2 px-2 rounded-lg bg-light-tertiary/12 text-light-tertiary dark:text-dark-tertiary text-[11px] font-semibold cursor-pointer"
                      >
                        جزئیات / ویرایش
                      </button>
                      <button
                        type="button"
                        onClick={() => setCalibratedCheque(c)}
                        className="flex-1 py-2 px-2 rounded-lg bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant text-[11px] font-semibold cursor-pointer"
                      >
                        چاپ صیادی
                      </button>
                      {c.status !== 'پاس شده' && c.status !== 'باطل شده' && c.status !== 'خرج شده' && (
                        <button
                          type="button"
                          onClick={() => openChequeReminder(c)}
                          className="py-2 px-2.5 rounded-lg bg-emerald-600/12 text-emerald-700 dark:text-emerald-300 text-[11px] font-semibold cursor-pointer"
                        >
                          یادآوری
                        </button>
                      )}
                      {permissions.canManageTreasury &&
                        c.status !== 'پاس شده' &&
                        c.status !== 'باطل شده' &&
                        c.status !== 'خرج شده' && (
                        <>
                          <button
                            type="button"
                            onClick={() => onUpdateChequeStatus(c.id, 'پاس شده')}
                            className="py-2 px-3 rounded-lg bg-success text-white text-[11px] font-semibold cursor-pointer"
                          >
                            پاس
                          </button>
                          {c.status !== 'برگشتی' && c.type === 'دریافتنی' && (
                            <button
                              type="button"
                              onClick={() => setEndorseTarget(c)}
                              className="py-2 px-2.5 rounded-lg bg-indigo-600/15 text-indigo-700 dark:text-indigo-300 text-[11px] font-semibold cursor-pointer"
                            >
                              خرج‌کرد
                            </button>
                          )}
                          {c.status !== 'برگشتی' && (
                            <button
                              type="button"
                              onClick={() => onUpdateChequeStatus(c.id, 'برگشتی')}
                              className="py-2 px-2.5 rounded-lg bg-rose-600/15 text-rose-700 dark:text-rose-300 text-[11px] font-semibold cursor-pointer"
                            >
                              برگشت
                            </button>
                          )}
                        </>
                      )}
                    </div>
                  </div>
                ))}
              </div>

              {/* Desktop Table */}
              <div
                onScroll={(e) => chequeWindow.onScroll(e.currentTarget.scrollTop)}
                className="hidden md:block overflow-x-auto overflow-y-auto max-h-[68vh] bh-table-sticky-head"
              >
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
                      <th className="py-2 px-2 text-end bh-sticky-col-end">عملیات</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-light-outline-variant dark:divide-dark-outline-variant">
                    {chequeWindow.paddingTop > 0 && (
                      <tr aria-hidden="true"><td colSpan={8} style={{ height: chequeWindow.paddingTop }} /></tr>
                    )}
                    {chequeWindow.visibleRows.map((c) => (
                      <tr key={c.id}>
                        <td className="py-2.5 px-2 font-mono">
                          <div className="flex flex-col items-start gap-1">
                            <TactileCopyButton value={c.chequeNumber} displayText={c.chequeNumber} label="کپی شماره چک" compact />
                            {c.sayadiId && (
                              <TactileCopyButton value={c.sayadiId} displayText={c.sayadiId} label="کپی شناسه صیادی" compact />
                            )}
                          </div>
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
                        <td className="py-2.5 px-2 text-end bh-sticky-col-end">
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => openChequeInspector(c)}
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
                            {c.status !== 'پاس شده' && c.status !== 'باطل شده' && c.status !== 'خرج شده' && (
                              <button
                                type="button"
                                onClick={() => openChequeReminder(c)}
                                title="ارسال یادآوری سررسید چک در واتساپ یا پیامک"
                                className="px-2 py-1 rounded bg-emerald-600/12 text-emerald-700 dark:text-emerald-300 text-[11px] font-semibold cursor-pointer whitespace-nowrap"
                              >
                                یادآوری
                              </button>
                            )}
                            {permissions.canManageTreasury &&
                              c.status !== 'پاس شده' &&
                              c.status !== 'باطل شده' &&
                              c.status !== 'خرج شده' && (
                              <>
                                <button
                                  type="button"
                                  onClick={() => onUpdateChequeStatus(c.id, 'پاس شده')}
                                  className="px-2 py-1 rounded bg-success text-white text-[11px] font-semibold cursor-pointer"
                                >
                                  پاس
                                </button>
                                {c.status !== 'برگشتی' && c.type === 'دریافتنی' && (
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
                    {chequeWindow.paddingBottom > 0 && (
                      <tr aria-hidden="true"><td colSpan={8} style={{ height: chequeWindow.paddingBottom }} /></tr>
                    )}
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
                  valueIrr: chequeTotals.receivable,
                  tone: 'success',
                },
                {
                  label: 'چک‌های پرداختنی',
                  valueIrr: chequeTotals.payable,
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
          <article className="bg-light-surface-container-lowest/34 dark:bg-dark-surface-container-lowest/34 border border-light-outline-variant dark:border-dark-outline-variant rounded-2xl p-4 glass-bento min-w-0">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-2.5">
              <h2 className="font-title text-[14px] font-bold">
                تراکنش‌های اخیر بانکی و پیامک‌های ثبت‌شده ({toPersianDigits(yearScopedBankTxs.length)})
              </h2>
              <button type="button" onClick={onOpenReconcile} className="text-[11.5px] text-light-tertiary font-semibold hover:underline cursor-pointer">
                باز کردن میز مغایرت‌گیری
              </button>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2 text-[11.5px]">
              {yearScopedBankTxs.slice(0, 6).map((tx) => (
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
        </motion.div>
      )}

      {subTab === 'currencies' && (
        <motion.div
          key="assets-panel-currencies"
          initial={motionAllowed ? { opacity: 0, y: 8 } : false}
          animate={{ opacity: 1, y: 0 }}
          exit={motionAllowed ? { opacity: 0, y: -6 } : undefined}
          transition={BH_TRANSITION_VIEW}
        >
        <AssetsCurrenciesTab
          currencies={currencies}
          permissions={permissions}
          onUpdateCurrencyRate={onUpdateCurrencyRate}
          onOpenFxRevaluation={onPostRevaluationJournal ? () => setFxRevalOpen(true) : undefined}
          fxCode={fxCode}
          setFxCode={setFxCode}
          fxAmount={fxAmount}
          setFxAmount={setFxAmount}
          convertedIrr={convertedIrr}
        />
        </motion.div>
      )}

      {subTab === 'assets' && (
        <motion.div
          key="assets-panel-assets"
          initial={motionAllowed ? { opacity: 0, y: 8 } : false}
          animate={{ opacity: 1, y: 0 }}
          exit={motionAllowed ? { opacity: 0, y: -6 } : undefined}
          transition={BH_TRANSITION_VIEW}
        >
        <AssetsFixedAssetsTab
          filteredAssets={filteredAssets}
          assetCategoryFilter={assetCategoryFilter}
          setAssetCategoryFilter={setAssetCategoryFilter}
          currencyUnit={currencyUnit}
          permissions={permissions}
          onRunMonthlyDepreciation={onRunMonthlyDepreciation}
          onOpenAssetExcel={onBulkImportAssets ? () => setAssetExcelOpen(true) : undefined}
          onOpenAddAsset={
            onAddAsset
              ? () => {
                  setEditingAssetId(null);
                  setAfCode(`AST-${String(101 + assets.length)}`);
                  setAfName('');
                  setAfCategory('ماشین‌آلات انبار');
                  setAfCost('150000000');
                  setAfMethod('خط مستقیم');
                  setAfLife('5');
                  setAfDate(getTodayShamsi());
                  setAfErr('');
                  setAssetFormOpen(true);
                }
              : undefined
          }
          onEditAsset={
            onUpdateAsset
              ? (a) => {
                  setEditingAssetId(a.id);
                  setAfCode(a.code);
                  setAfName(a.name);
                  setAfCategory(a.category);
                  setAfCost(String(a.cost));
                  setAfMethod(a.method);
                  setAfLife(String(a.usefulLifeYears));
                  setAfDate(a.acquisitionDate);
                  setAfErr('');
                  setAssetFormOpen(true);
                }
              : undefined
          }
          onDeleteAsset={onDeleteAsset ? (a) => onDeleteAsset(a.id) : undefined}
          onPrintLabel={(a) => setLabelAsset(a)}
          onOpenDispose={
            onDisposeAsset
              ? (a, bv) => {
                  setDisposeAsset(a);
                  setDisposalKind('sale');
                  setDisposalProceeds(String(bv));
                }
              : undefined
          }
        />
        </motion.div>
      )}
      </AnimatePresence>
      {/* Add Sayadi Cheque Modal */}
      {addChequeOpen && (
        <ModalPortal>
        <div className="fixed inset-0 z-[90] flex items-end md:items-center justify-center md:p-4 bg-slate-950/60 backdrop-blur-sm" role="dialog" aria-modal="true" onClick={requestCloseAddCheque}>
          <form
            data-enter-nav="true"
            onKeyDown={(e) => handleFormEnterKeyDown(e)}
            onSubmit={(e) => {
              e.preventDefault();
              setChkFormErr('');
              if (!chkNum.trim() || !chkParty.trim()) {
                setChkFormErr('شماره چک و نام طرف‌حساب الزامی است.');
                return;
              }
              const issue = chkIssueDate.trim();
              const due = chkDueDate.trim();
              if (!isValidShamsiDate(issue) || !isValidShamsiDate(due)) {
                setChkFormErr('تاریخ صدور یا سررسید چک معتبر نیست (فرمت صحیح: ۱۴۰۴/۰۱/۰۱).');
                return;
              }
              if (isDateInLockedPeriod(issue, lockedPeriodUntilShamsi)) {
                setChkFormErr(`دوره مالی تا تاریخ ${lockedPeriodUntilShamsi} قفل است و ثبت چک در این تاریخ مجاز نیست.`);
                return;
              }
              const amt = Math.round(Number(chkAmount) || 0);
              if (!Number.isFinite(amt) || amt <= 0) {
                setChkFormErr('مبلغ چک باید بزرگ‌تر از صفر باشد.');
                return;
              }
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
                issueDate: issue,
                dueDate: due,
                reason: chkReason.trim(),
                amount: amt,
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
            className="w-full max-w-lg rounded-t-3xl md:rounded-2xl bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant p-4 pb-[calc(1rem+env(safe-area-inset-bottom,0px))] sm:p-5 max-h-[92dvh] overflow-y-auto flex flex-col gap-3 text-[12px]"
          >
            <BottomSheetGrabHandle />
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
              <input type="text" required list="assets-parties-list" value={chkParty} onChange={(e) => setChkParty(e.target.value)} placeholder="نام صادرکننده / ذینفع" className="px-2.5 py-2 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant" />
              <select value={chkType} onChange={(e) => setChkType(e.target.value as 'دریافتنی' | 'پرداختنی')} className="px-2.5 py-2 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant">
                <option value="دریافتنی">چک دریافتنی (مشتری)</option>
                <option value="پرداختنی">چک پرداختنی (تامین‌کننده)</option>
              </select>
              <input type="text" list="assets-banks-list" value={chkBank} onChange={(e) => setChkBank(e.target.value)} placeholder="نام بانک" className="px-2.5 py-2 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant" />
              <input type="text" value={chkBranch} onChange={(e) => setChkBranch(e.target.value)} placeholder="نام شعبه" className="px-2.5 py-2 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant" />
              <input type="text" value={chkIssueDate} onChange={(e) => setChkIssueDate(e.target.value)} placeholder="تاریخ صدور" className="px-2.5 py-2 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant font-mono" />
              <input type="text" value={chkDueDate} onChange={(e) => setChkDueDate(e.target.value)} placeholder="تاریخ سررسید" className="px-2.5 py-2 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant font-mono" />
              <AmountInput ariaLabel="مبلغ چک (ریال)" showWords value={chkAmount} onValueChange={setChkAmount} placeholder="مبلغ چک (ریال)" className="px-2.5 py-2 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant" />
              <input type="text" value={chkReason} onChange={(e) => setChkReason(e.target.value)} placeholder="بابت (توضیحات)" className="px-2.5 py-2 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant" />
              <datalist id="assets-parties-list">
                {parties.map((p) => (
                  <option key={p.id} value={p.name} />
                ))}
              </datalist>
              <datalist id="assets-banks-list">
                {Array.from(
                  new Set([
                    'بانک ملت',
                    'بانک ملی',
                    'بانک تجارت',
                    'بانک صادرات',
                    'بانک سپه',
                    'بانک سامان',
                    'بانک پارسیان',
                    'بانک پاسارگاد',
                    'بانک کشاورزی',
                    'بانک مسکن',
                    ...cashAccountsList
                      .map((a) => a.bankName || a.title)
                      .filter(Boolean),
                  ])
                ).map((bn) => (
                  <option key={bn} value={bn} />
                ))}
              </datalist>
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
                <button type="button" onClick={requestCloseAddCheque} className="min-h-[44px] md:min-h-[36px] px-3 py-2 rounded-lg bg-light-surface-container dark:bg-dark-surface-container cursor-pointer">انصراف</button>
                <button type="submit" className="min-h-[44px] md:min-h-[36px] px-4 py-2 rounded-lg bg-light-primary text-white font-semibold cursor-pointer">ثبت چک صیادی</button>
              </div>
            </div>
          </form>
        </div>
        </ModalPortal>
      )}

      {/* Batch Cheque Wizard Modal */}
      {batchChequeOpen && (
        <ModalPortal>
        <div className="fixed inset-0 z-[90] flex items-end sm:items-center justify-center p-0 sm:p-4 bg-slate-950/60 backdrop-blur-sm" role="dialog" aria-modal="true" onClick={() => setBatchChequeOpen(false)}>
          <div onClick={(e) => e.stopPropagation()} className="w-full max-w-2xl rounded-t-3xl sm:rounded-2xl bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant p-4 pb-[calc(1rem+env(safe-area-inset-bottom,0px))] sm:p-5 max-h-[92dvh] overflow-y-auto flex flex-col gap-3 text-[12px]">
            <BottomSheetGrabHandle />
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
        </ModalPortal>
      )}

      {/* Cheque Detail & Quick-Edit Slide-Over Drawer */}
      {inspectedChequeId && (() => {
        const chk = cheques.find((x) => x.id === inspectedChequeId);
        if (!chk) return null;
        return (
          <ModalPortal>
          <div
            className="fixed inset-0 z-[90] flex justify-end bg-slate-950/50 backdrop-blur-sm no-print"
            role="dialog"
            aria-modal="true"
            onClick={() => setInspectedChequeId(null)}
          >
            <aside
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-md h-full bg-light-surface-container-lowest dark:bg-dark-surface-container-low border-s border-light-outline-variant dark:border-dark-outline-variant shadow-2xl p-4 pb-[calc(1rem+env(safe-area-inset-bottom,0px))] sm:p-5 overflow-y-auto flex flex-col gap-3.5 text-[12px]"
            >
              <div className="flex items-start justify-between gap-2 border-b border-light-outline-variant dark:border-dark-outline-variant pb-2.5">
                <div>
                  <h2 className="font-title text-[15px] font-bold">چک {chk.chequeNumber} ({chk.type})</h2>
                  <div className="text-[11px] text-light-on-surface-variant">{chk.party} · {chk.bank}</div>
                </div>
                <button type="button" onClick={() => setInspectedChequeId(null)} aria-label="بستن جزئیات چک" className="w-9 h-9 inline-flex items-center justify-center rounded-full hover:bg-light-surface-container cursor-pointer shrink-0">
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
              {onUpdateCheque && (() => {
                const isFinalStatus = chk.status === 'پاس شده' || chk.status === 'باطل شده' || chk.status === 'خرج شده';
                return (
                <div className="p-3 rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant space-y-2">
                  <div className="font-bold text-[11.5px]">
                    {isFinalStatus ? 'ویرایش سریع شناسه صیاد و یادداشت' : 'ویرایش مشخصات، صیاد و یادداشت چک'}
                  </div>
                  {!isFinalStatus && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                      <label className="flex flex-col gap-0.5 text-[10.5px]">
                        <span className="text-light-on-surface-variant">سریال چک</span>
                        <input
                          type="text"
                          dir="ltr"
                          value={editChkNumber}
                          onChange={(e) => setEditChkNumber(e.target.value)}
                          className="w-full px-2 py-1.5 rounded-lg bg-white dark:bg-dark-surface-container-low border border-light-outline-variant font-mono text-[11px]"
                        />
                      </label>
                      <label className="flex flex-col gap-0.5 text-[10.5px]">
                        <span className="text-light-on-surface-variant">سررسید (شمسی)</span>
                        <input
                          type="text"
                          dir="ltr"
                          value={editChkDueDate}
                          onChange={(e) => {
                            setEditChkDueDate(e.target.value);
                            setEditSayadiErr('');
                          }}
                          className="w-full px-2 py-1.5 rounded-lg bg-white dark:bg-dark-surface-container-low border border-light-outline-variant font-mono text-[11px]"
                        />
                      </label>
                      <label className="sm:col-span-2 flex flex-col gap-0.5 text-[10.5px]">
                        <span className="text-light-on-surface-variant">صادرکننده / ذینفع</span>
                        <input
                          type="text"
                          list="assets-parties-list"
                          value={editChkParty}
                          onChange={(e) => {
                            setEditChkParty(e.target.value);
                            setEditSayadiErr('');
                          }}
                          className="w-full px-2 py-1.5 rounded-lg bg-white dark:bg-dark-surface-container-low border border-light-outline-variant text-[11px]"
                        />
                      </label>
                      <label className="flex flex-col gap-0.5 text-[10.5px]">
                        <span className="text-light-on-surface-variant">بانک</span>
                        <input
                          type="text"
                          list="assets-banks-list"
                          value={editChkBank}
                          onChange={(e) => setEditChkBank(e.target.value)}
                          className="w-full px-2 py-1.5 rounded-lg bg-white dark:bg-dark-surface-container-low border border-light-outline-variant text-[11px]"
                        />
                      </label>
                      <label className="flex flex-col gap-0.5 text-[10.5px]">
                        <span className="text-light-on-surface-variant">شعبه</span>
                        <input
                          type="text"
                          value={editChkBranch}
                          onChange={(e) => setEditChkBranch(e.target.value)}
                          className="w-full px-2 py-1.5 rounded-lg bg-white dark:bg-dark-surface-container-low border border-light-outline-variant text-[11px]"
                        />
                      </label>
                      <label className="sm:col-span-2 flex flex-col gap-0.5 text-[10.5px]">
                        <span className="text-light-on-surface-variant">مبلغ چک (ریال)</span>
                        <AmountInput
                          ariaLabel="مبلغ چک به ریال"
                          value={editChkAmount}
                          onValueChange={(v) => {
                            setEditChkAmount(v);
                            setEditSayadiErr('');
                          }}
                          className="w-full px-2 py-1.5 rounded-lg bg-white dark:bg-dark-surface-container-low border border-light-outline-variant text-[11px]"
                        />
                      </label>
                    </div>
                  )}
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
                  {typeof chk.remainingAmount === 'number' && chk.remainingAmount < chk.amount && (
                    <div className="px-2.5 py-1.5 rounded-lg bg-amber-500/12 border border-amber-500/35 text-amber-800 dark:text-amber-200 text-[11px] font-semibold">
                      مانده قابل‌استفاده چک (پس از خرج/وصول جزئی):{' '}
                      <span className="tabular-nums font-bold sensitive-money">{formatMoney(chk.remainingAmount, currencyUnit)}</span>
                    </div>
                  )}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                    <label className="flex flex-col gap-0.5 text-[10.5px]">
                      <span className="text-light-on-surface-variant">جایگزین چک قبلی</span>
                      <select
                        value={editReplacesChequeId}
                        onChange={(e) => setEditReplacesChequeId(e.target.value)}
                        className="w-full px-2 py-1.5 rounded-lg bg-white dark:bg-dark-surface-container-low border border-light-outline-variant text-[11px]"
                      >
                        <option value="">ندارد</option>
                        {cheques
                          .filter((x) => x.id !== chk.id)
                          .map((x) => (
                            <option key={x.id} value={x.id}>
                              {x.chequeNumber} — {x.party}
                            </option>
                          ))}
                      </select>
                    </label>
                    <label className="flex flex-col gap-0.5 text-[10.5px]">
                      <span className="text-light-on-surface-variant">جایگزین‌شده با چک</span>
                      <select
                        value={editReplacedByChequeId}
                        onChange={(e) => setEditReplacedByChequeId(e.target.value)}
                        className="w-full px-2 py-1.5 rounded-lg bg-white dark:bg-dark-surface-container-low border border-light-outline-variant text-[11px]"
                      >
                        <option value="">ندارد</option>
                        {cheques
                          .filter((x) => x.id !== chk.id)
                          .map((x) => (
                            <option key={x.id} value={x.id}>
                              {x.chequeNumber} — {x.party}
                            </option>
                          ))}
                      </select>
                    </label>
                  </div>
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
                      const parsedAmt = Math.round(Number(editChkAmount) || chk.amount);
                      if (!isFinalStatus) {
                        if (!editChkParty.trim()) {
                          setEditSayadiErr('نام طرف‌حساب چک نمی‌تواند خالی باشد.');
                          return;
                        }
                        if (!isValidShamsiDate(editChkDueDate.trim())) {
                          setEditSayadiErr('تاریخ سررسید چک معتبر نیست.');
                          return;
                        }
                        if (parsedAmt <= 0) {
                          setEditSayadiErr('مبلغ چک باید بزرگ‌تر از صفر باشد.');
                          return;
                        }
                      }
                      onUpdateCheque({
                        ...chk,
                        chequeNumber: !isFinalStatus && editChkNumber.trim() ? editChkNumber.trim() : chk.chequeNumber,
                        party: !isFinalStatus ? editChkParty.trim() : chk.party,
                        bank: !isFinalStatus && editChkBank.trim() ? editChkBank.trim() : chk.bank,
                        branchName: !isFinalStatus ? (editChkBranch.trim() || undefined) : chk.branchName,
                        dueDate: !isFinalStatus ? editChkDueDate.trim() : chk.dueDate,
                        amount: !isFinalStatus ? parsedAmt : chk.amount,
                        sayadiId: normalizedSayadi,
                        notes: editChequeNote.trim(),
                        reason: editChequeNote.trim() || chk.reason,
                        replacesChequeId: editReplacesChequeId || undefined,
                        replacedByChequeId: editReplacedByChequeId || undefined,
                      });
                    }}
                    className="w-full py-1.5 rounded-lg bg-light-primary text-white font-semibold cursor-pointer"
                  >
                    ذخیره اطلاعات چک
                  </button>
                </div>
                );
              })()}
              {permissions.canManageTreasury && (
                <div className="space-y-1.5">
                  <div className="font-bold text-[11.5px]">تغییر سریع وضعیت چرخه حیات چک</div>
                  {chk.status === 'پاس شده' || chk.status === 'باطل شده' || chk.status === 'خرج شده' ? (
                    <div className="p-2 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant text-[11px] text-light-on-surface-variant">
                      چک در وضعیت نهایی «{chk.status}» قرار دارد و تغییر وضعیت مجدد مجاز نیست.
                    </div>
                  ) : (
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
                  )}
                  {chk.status !== 'پاس شده' && chk.status !== 'باطل شده' && chk.status !== 'خرج شده' && (
                    <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-light-outline-variant/60">
                      <HoldToConfirmButton
                        label="ابطال چک"
                        holdLabel="نگه دارید..."
                        icon="warning"
                        tone="warning"
                        title="وضعیت چک را به «باطل شده» (نهایی) تغییر می‌دهد."
                        onConfirm={() => onUpdateChequeStatus(chk.id, 'باطل شده')}
                        className="px-2.5 py-1.5 rounded-lg text-[11px] font-semibold"
                      />
                      {onDeleteUnusedCheque && !chk.linkedInvoiceNumber && (chk.remainingAmount === undefined || chk.remainingAmount === chk.amount) && (
                        <HoldToConfirmButton
                          label="حذف چک ثبت‌اشتباه"
                          holdLabel="نگه دارید..."
                          icon="delete"
                          tone="danger"
                          title="فقط چک‌های استفاده‌نشده و بدون اتصال به فاکتور قابل حذف هستند."
                          onConfirm={() => {
                            onDeleteUnusedCheque(chk.id);
                            setInspectedChequeId(null);
                          }}
                          className="px-2.5 py-1.5 rounded-lg text-[11px] font-semibold"
                        />
                      )}
                    </div>
                  )}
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
          </ModalPortal>
        );
      })()}

      <AssetsQuickTreasuryModals
        currencyUnit={currencyUnit}
        smsOpen={smsOpen}
        setSmsOpen={setSmsOpen}
        smsInput={smsInput}
        setSmsInput={setSmsInput}
        onAddBankTx={onAddBankTx}
        transferOpen={transferOpen}
        setTransferOpen={setTransferOpen}
        txFrom={txFrom}
        setTxFrom={setTxFrom}
        txTo={txTo}
        setTxTo={setTxTo}
        txAmt={txAmt}
        setTxAmt={setTxAmt}
        txNote={txNote}
        setTxNote={setTxNote}
        onFundTransfer={onFundTransfer}
        shiftOpen={shiftOpen}
        setShiftOpen={setShiftOpen}
        shiftCountedCash={shiftCountedCash}
        setShiftCountedCash={setShiftCountedCash}
        cashboxBookBalanceIrr={cashboxBookBalanceIrr}
      />

      {/* Printable Fixed Asset Property Label Modal */}
      {labelAsset && (
        <ModalPortal>
        <div
          className="fixed inset-0 z-[95] flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-sm print-only-container"
          role="dialog"
          aria-modal="true"
          onClick={() => setLabelAsset(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm rounded-2xl bg-white text-slate-900 border-2 border-slate-900 p-5 shadow-2xl space-y-3 print-sheet text-[12px] print:shadow-none print:rounded-none break-inside-avoid"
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
              <div className="text-[11px] text-slate-700">تاریخ خرید / تحصیل: <span className="tabular-nums">{toPersianDigits(labelAsset.acquisitionDate)}</span></div>
              <div className="text-[11px] text-slate-700">عمر مفید: {toPersianDigits(labelAsset.usefulLifeYears)} سال ({labelAsset.method})</div>
            </div>
            {/* Barcode-style visual stripes */}
            <div className="pt-2 border-t border-dashed border-slate-400 flex flex-col items-center gap-1">
              <div className="flex items-stretch h-10 w-full justify-center gap-[2px]" aria-hidden="true">
                {labelAsset.code.split('').concat(['-', ...normalizedFy.split('')]).map((ch, idx) => {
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
              <span className="font-mono text-[10.5px] tracking-widest" dir="ltr">{labelAsset.code}-BH-{normalizedFy}</span>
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
        </ModalPortal>
      )}

      {/* Fixed Asset Sale / Scrap Disposal Modal */}
      {disposeAsset && (() => {
        const bv = Math.max(0, disposeAsset.cost - disposeAsset.accumulatedDepreciation);
        const proceeds = disposalKind === 'sale' ? Math.max(0, Math.round(Number(disposalProceeds) || 0)) : 0;
        const gainLoss = proceeds - bv;
        return (
          <ModalPortal>
          <div
            className="fixed inset-0 z-[90] flex items-end sm:items-center justify-center p-0 sm:p-4 bg-slate-950/60 backdrop-blur-sm"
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
              className="w-full max-w-md rounded-t-3xl sm:rounded-2xl bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant p-4 pb-[calc(1rem+env(safe-area-inset-bottom,0px))] sm:p-5 max-h-[92dvh] overflow-y-auto flex flex-col gap-3 text-[12px]"
            >
              <BottomSheetGrabHandle />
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
                  <button type="button" onClick={() => setDisposeAsset(null)} className="min-h-[44px] md:min-h-[36px] px-3 py-2 rounded-lg bg-light-surface-container dark:bg-dark-surface-container cursor-pointer">
                    انصراف
                  </button>
                  <button type="submit" className="min-h-[44px] md:min-h-[36px] px-4 py-2 rounded-lg bg-light-primary text-white font-semibold cursor-pointer">
                    ثبت سند واگذاری
                  </button>
                </div>
              </div>
            </form>
          </div>
          </ModalPortal>
        );
      })()}
      <EndorseChequeModal
        cheque={endorseTarget}
        currencyUnit={currencyUnit}
        invoices={invoices}
        accountMapping={accountMapping}
        accounts={accounts}
        lockedPeriodUntilShamsi={lockedPeriodUntilShamsi}
        onConfirm={(cheque, recipientParty, recipientCode, endorsedJournal, meta) => {
          if (onEndorseCheque) {
            onEndorseCheque(cheque, recipientParty, recipientCode, endorsedJournal, meta);
          } else {
            const available = Math.max(0, Math.round(cheque.remainingAmount ?? cheque.amount));
            const usedAmt = Math.min(available, Math.max(0, Math.round(meta?.amountIrr ?? available)));
            const nextRem = Math.max(0, available - usedAmt);
            onUpdateCheque?.({
              ...cheque,
              status: nextRem === 0 ? 'خرج شده' : cheque.status,
              remainingAmount: nextRem,
              endorsedToParty: recipientParty,
              endorsedToPartyCode: recipientCode,
              linkedInvoiceNumber: meta?.linkedInvoiceNumber || cheque.linkedInvoiceNumber,
            });
            if (nextRem === 0) onUpdateChequeStatus(cheque.id, 'خرج شده');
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
          <ModalPortal>
          <div
            className="fixed inset-0 z-[90] flex items-end md:items-center justify-center md:p-4 bg-slate-950/60 backdrop-blur-sm"
            role="dialog"
            aria-modal="true"
            aria-label="ارسال یادآوری سررسید چک"
            onClick={() => setReminderCheque(null)}
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="w-full md:max-w-lg rounded-t-3xl md:rounded-2xl bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant shadow-2xl p-4 pb-[calc(1rem+env(safe-area-inset-bottom,0px))] sm:p-5 max-h-[92dvh] overflow-y-auto flex flex-col gap-3 text-[12px]"
            >
              <div className="md:hidden w-10 h-1 rounded-full bg-light-outline-variant mx-auto mb-1" aria-hidden="true" />
              <div className="flex items-start justify-between gap-2 border-b border-light-outline-variant pb-2.5">
                <div>
                  <h3 className="font-title text-[15px] font-bold">ارسال یادآوری سررسید چک</h3>
                  <p className="text-[11px] text-light-on-surface-variant">
                    {reminderCheque.party} · چک {toPersianDigits(reminderCheque.chequeNumber)} · سررسید{' '}
                    <span className="tabular-nums">{toPersianDigits(reminderCheque.dueDate)}</span>
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setReminderCheque(null)}
                  className="w-9 h-9 inline-flex items-center justify-center rounded-full hover:bg-light-surface-container cursor-pointer shrink-0"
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
          </ModalPortal>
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
      {onPostRevaluationJournal && (
        <FxRevaluationModal
          open={fxRevalOpen}
          onClose={() => setFxRevalOpen(false)}
          invoices={invoices}
          journals={journals}
          currencies={currencies}
          currencyUnit={currencyUnit}
          fiscalYear={fiscalYear}
          isPeriodLocked={isPeriodLocked}
          lockedPeriodUntilShamsi={lockedPeriodUntilShamsi}
          accountMapping={accountMapping}
          accounts={accounts}
          nextDocNumber={nextDocNumber}
          onPostJournal={onPostRevaluationJournal}
          onNotify={onNotify}
        />
      )}
      {assetFormOpen && (
        <ModalPortal>
        <div
          className="fixed inset-0 z-[95] flex items-end md:items-center justify-center md:p-4 bg-slate-950/60 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          onClick={() => setAssetFormOpen(false)}
        >
          <form
            data-enter-nav="true"
            onKeyDown={(e) => handleFormEnterKeyDown(e)}
            onSubmit={(e) => {
              e.preventDefault();
              setAfErr('');
              const costVal = Number(afCost);
              const lifeVal = Number(afLife);
              if (!afCode.trim() || !afName.trim()) {
                setAfErr('کد اموال و عنوان دارایی الزامی است.');
                return;
              }
              if (!Number.isFinite(costVal) || costVal <= 0) {
                setAfErr('بهای تمام‌شده باید بزرگ‌تر از صفر باشد.');
                return;
              }
              if (!Number.isFinite(lifeVal) || lifeVal < 1) {
                setAfErr('عمر مفید باید حداقل ۱ سال باشد.');
                return;
              }
              if (editingAssetId) {
                const existing = assets.find((x) => x.id === editingAssetId);
                if (existing && onUpdateAsset) {
                  onUpdateAsset({
                    ...existing,
                    code: afCode.trim(),
                    name: afName.trim(),
                    category: afCategory,
                    cost: Math.round(costVal),
                    method: afMethod,
                    usefulLifeYears: Math.round(lifeVal),
                    acquisitionDate: afDate.trim() || existing.acquisitionDate,
                  });
                }
              } else if (onAddAsset) {
                onAddAsset({
                  id: `ast-${Date.now()}`,
                  code: afCode.trim(),
                  name: afName.trim(),
                  category: afCategory,
                  acquisitionDate: afDate.trim() || getTodayShamsi(),
                  cost: Math.round(costVal),
                  accumulatedDepreciation: 0,
                  usefulLifeYears: Math.round(lifeVal),
                  method: afMethod,
                  status: 'فعال',
                });
              }
              setAssetFormOpen(false);
            }}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-t-3xl sm:rounded-2xl bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant p-4 pb-[calc(1rem+env(safe-area-inset-bottom,0px))] sm:p-5 max-h-[92dvh] overflow-y-auto flex flex-col gap-3 text-[12px]"
          >
            <BottomSheetGrabHandle />
            <div className="flex items-center justify-between">
              <h2 className="font-title text-[15px] font-bold">
                {editingAssetId ? 'ویرایش دارایی ثابت' : 'ثبت دارایی ثابت جدید'}
              </h2>
              <button
                type="button"
                onClick={() => setAssetFormOpen(false)}
                className="w-9 h-9 inline-flex items-center justify-center rounded-full hover:bg-light-surface-container cursor-pointer"
                aria-label="بستن"
              >
                <Icon name="close" className="w-[17px] h-[17px]" />
              </button>
            </div>
            {afErr && (
              <div className="p-2 rounded-lg bg-rose-500/12 border border-rose-500/30 text-rose-700 dark:text-rose-300 text-[11.5px] font-semibold">
                {afErr}
              </div>
            )}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <label className="flex flex-col gap-1">
                <span className="font-semibold">کد اموال</span>
                <input
                  type="text"
                  dir="ltr"
                  value={afCode}
                  onChange={(e) => setAfCode(e.target.value)}
                  className="px-3 py-2 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant font-mono"
                />
              </label>
              <label className="flex flex-col gap-1">
                <span className="font-semibold">تاریخ خرید</span>
                <input
                  type="text"
                  dir="ltr"
                  value={afDate}
                  onChange={(e) => setAfDate(e.target.value)}
                  placeholder="1404/01/15"
                  className="px-3 py-2 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant font-mono"
                />
              </label>
            </div>
            <label className="flex flex-col gap-1">
              <span className="font-semibold">عنوان دارایی</span>
              <input
                type="text"
                value={afName}
                onChange={(e) => setAfName(e.target.value)}
                placeholder="مثلاً لیفتراک برقی انبار"
                className="px-3 py-2 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="font-semibold">گروه دارایی</span>
              <select
                value={afCategory}
                onChange={(e) => setAfCategory(e.target.value as FixedAsset['category'])}
                className="px-3 py-2 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant"
              >
                <option value="ماشین‌آلات انبار">ماشین‌آلات انبار</option>
                <option value="ساختمان و سوله">ساختمان و سوله</option>
                <option value="تجهیزات IT">تجهیزات IT</option>
                <option value="ناوگان حمل‌ونقل">ناوگان حمل‌ونقل</option>
              </select>
            </label>
            <label className="flex flex-col gap-1">
              <span className="font-semibold">بهای تمام‌شده (ریال)</span>
              <AmountInput
                ariaLabel="بهای تمام‌شده دارایی"
                showWords
                value={afCost}
                onValueChange={setAfCost}
                className="px-3 py-2 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant"
              />
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <label className="flex flex-col gap-1">
                <span className="font-semibold">روش استهلاک</span>
                <select
                  value={afMethod}
                  onChange={(e) => setAfMethod(e.target.value as FixedAsset['method'])}
                  className="px-3 py-2 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant"
                >
                  <option value="خط مستقیم">خط مستقیم</option>
                  <option value="نزولی">نزولی</option>
                  <option value="نزولی مضاعف">نزولی مضاعف</option>
                </select>
              </label>
              <label className="flex flex-col gap-1">
                <span className="font-semibold">عمر مفید (سال)</span>
                <input
                  type="number"
                  min={1}
                  max={50}
                  value={afLife}
                  onChange={(e) => setAfLife(e.target.value)}
                  className="px-3 py-2 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant font-mono"
                />
              </label>
            </div>
            <div className="flex items-center justify-end gap-2 pt-2 border-t border-light-outline-variant/70">
              <button
                type="button"
                onClick={() => setAssetFormOpen(false)}
                className="min-h-[44px] md:min-h-[36px] px-3 py-2 rounded-lg bg-light-surface-container dark:bg-dark-surface-container cursor-pointer"
              >
                انصراف
              </button>
              <button
                type="submit"
                className="min-h-[44px] md:min-h-[36px] px-4 py-2 rounded-lg bg-light-primary text-white font-semibold cursor-pointer"
              >
                {editingAssetId ? 'ذخیره تغییرات' : 'ثبت دارایی'}
              </button>
            </div>
          </form>
        </div>
        </ModalPortal>
      )}
    </div>
  );
};
