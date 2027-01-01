import { Icon } from '../components/Icon';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { BH_SPRING_SOFT, BH_TRANSITION_FAST, HoldToConfirmButton, MobileBottomSheet, useMotionAllowed } from '../components/MotionPrimitives';
import { MoreActionsMenu } from '../components/MoreActionsMenu';
import { ModalPortal } from '../components/ModalPortal';
import { aiFetch } from '../../lib/firebase';
import {
  calculateInvoiceTotals,
  computeAgingBreakdown,
  computeNextInvoiceSeq,
  CURRENCY_META,
  DEFAULT_COMPANY_SETTINGS,
  filterAndSortInvoices,
  formatMoney,
  generateNextInvoiceNumber,
  getTodayShamsi,
  INVOICE_TYPE_LABELS,
  numberToPersianWords,
  toPersianDigits,
} from '../../core/domain/accountingData';
import {
  isDateInFiscalYear,
  normalizeAndValidateSayadiId,
  normalizeFiscalYearCode,
} from '../../core/domain/accountingCore';
import { isValidShamsiDate } from '../../core/domain/accountingPrimitives';
import { getActiveDeviceShortCode } from '../../core/sync/types';
import { downloadCsvFile } from '../../core/services/exportUtils';
import { parseHolooInvoiceRows } from '../../core/services/holooExcelImport';
import { BulkExcelImportModal } from '../components/BulkExcelImportModal';
import { PRICE_TIER_LABELS } from '../../core/services/enterpriseEngines';
import {
  resolveEffectiveProductPrice,
  type CustomPriceListRecord,
  type SerialLotRecord,
} from '../../core/services/enterprisePlusStore';
import {
  allocatePurchaseLandedCost,
  convertPrimaryToSecondaryQty,
  convertSecondaryToPrimaryQty,
  evaluateInvoiceCreditLimit,
  isDateInLockedPeriod,
} from '../../core/services/holooCorporateEngine';
import { loadStored, saveStored, STORAGE_KEYS } from '../../core/storage/localStorage';
import { isEditableTarget, useHardwareBarcodeScanner } from '../../hooks/useAccountingShortcuts';
import { useDebouncedValue, useWindowedRows } from '../hooks/usePerf';
import { MobileTableStatusBar } from '../components/MobileTableStatusBar';
import { LiveTableTotalsBar, TableColumnCustomizer } from '../components/ParityOverlays';
import { QuickPeekCard } from '../components/QuickPeekCard';
import { HoverPreviewAnchor } from '../components/HoverPreviewCard';
import { TactileCopyButton } from '../components/MotionPrimitives';
import { AmountInput, EmptyState, getSmartDefault, setSmartDefault } from '../components/UiPrimitives';
import {
  InvoiceCompareModal,
  InvoiceConsolidatedStatementModal,
  InvoiceMixedSettleModal,
} from '../components/invoices/InvoiceSecondaryModals';
import { InvoiceInspectorDrawer } from '../components/invoices/InvoiceInspectorDrawer';
import { InvoiceSummaryCardModal } from '../components/invoices/InvoiceSummaryCardModal';
import { ContextMenuPortal } from '../components/ContextMenuPortal';
import { InvoiceAgingStrip } from '../components/invoices/InvoiceAgingStrip';
import { SwipeableActionCard, triggerHaptic } from '../components/MotionPrimitives';
import {
  clearSavedInvoiceDraft,
  InvoiceDraftBanner,
  loadSavedInvoiceDraft,
  saveInvoiceDraft,
  type SavedInvoiceComposerDraft,
} from '../components/invoices/invoiceDraftStorage';
import { computePartyCreditProfile } from '../../core/services/bikaranErpEngine';
import { getCreditTierClasses } from '../components/parties/PartyCreditRiskCard';
import { SalesPipelineBoard } from '../components/invoices/SalesPipelineBoard';
import { loadStoredCashAccounts } from '../components/HolooCorporatePanels';
import {
  AgingBucketKey,
  CashAccountRecord,
  ColumnPreferenceMap,
  CompanySettings,
  CostCenterRecord,
  CurrencyRate,
  CurrencyUnit,
  ForeignCurrencyCode,
  InventoryItem,
  InvoiceInitialSettlement,
  InvoicePrintSettings,
  InvoiceRecord,
  InvoiceSortField,
  InvoiceStatus,
  InvoiceType,
  InvoiceUnitMode,
  PartyRecord,
  PriceTierKey,
  RbacPermissions,
  SavedInvoiceFilterPreset,
  UserRole,
} from '../../core/domain/types';
import type { ChequeItem } from '../../core/domain/types';

interface InvoicesWorkspaceProps {
  invoices: InvoiceRecord[];
  inventory: InventoryItem[];
  parties: PartyRecord[];
  cheques?: ChequeItem[];
  costCenters: CostCenterRecord[];
  currencies: CurrencyRate[];
  company?: CompanySettings;
  currencyUnit: CurrencyUnit;
  invoiceSettings: InvoicePrintSettings;
  onChangeUnitDisplayMode: (mode: InvoiceUnitMode) => void;
  permissions: RbacPermissions;
  savedPresets: SavedInvoiceFilterPreset[];
  onSavePresets: (next: SavedInvoiceFilterPreset[]) => void;
  pinnedIds: string[];
  onTogglePin: (id: string) => void;
  onAddInvoice: (invoice: InvoiceRecord, initialSettlement?: InvoiceInitialSettlement) => void;
  onUpdateInvoice?: (
    originalId: string,
    invoice: InvoiceRecord,
    initialSettlement?: InvoiceInitialSettlement
  ) => void;
  onBulkImportInvoices?: (invoices: InvoiceRecord[]) => void;
  onUpdateInvoiceStatus: (id: string, status: InvoiceStatus) => void;
  onBulkUpdateStatus: (ids: string[], status: InvoiceStatus) => void;
  onMixedSettleInvoice: (
    id: string,
    cashIrr: number,
    bankIrr: number,
    chequeIrr: number,
    settlementRateToIrr?: number
  ) => void;
  onConvertProformaToSale: (inv: InvoiceRecord) => void;
  onCreateCorrectiveInvoice: (inv: InvoiceRecord) => void;
  onDeleteDraftInvoice?: (inv: InvoiceRecord) => void;
  onPrintInvoice: (invoice: InvoiceRecord) => void;
  onPrintThermalInvoice?: (invoice: InvoiceRecord, size?: 'thermal_80mm' | 'thermal_58mm') => void;
  onSendToCustomer: (invoice: InvoiceRecord) => void;
  onOpenInvoiceSettings: () => void;
  onOpenVoiceAssistant?: (mode?: 'voice' | 'chat') => void;
  onNotify?: (msg: string) => void;
  openComposerSignal?: number;
  composerSignalType?: 'sale' | 'purchase';
  priceLists?: CustomPriceListRecord[];
  productImages?: Record<string, string>;
  serialLots?: SerialLotRecord[];
  currentRole?: UserRole;
}

const INVOICE_TYPES: ('all' | InvoiceType)[] = [
  'all',
  'sale',
  'purchase',
  'proforma',
  'sale_return',
  'purchase_return',
  'waste',
];

const INVOICE_STATUS_OPTIONS: ('همه' | InvoiceStatus)[] = [
  'همه',
  'تایید شده',
  'ارسال شده',
  'در انتظار تایید',
  'نیازمند اقدام',
  'تسویه شده',
  'پیش‌نویس',
  'ابطال‌شده',
];

export const InvoicesWorkspace: React.FC<InvoicesWorkspaceProps> = ({
  invoices,
  inventory,
  parties,
  cheques = [],
  costCenters,
  currencies,
  company = DEFAULT_COMPANY_SETTINGS,
  currencyUnit,
  invoiceSettings,
  onChangeUnitDisplayMode,
  permissions,
  savedPresets,
  onSavePresets,
  pinnedIds,
  onTogglePin,
  onAddInvoice,
  onUpdateInvoice,
  onBulkImportInvoices,
  onUpdateInvoiceStatus,
  onBulkUpdateStatus,
  onMixedSettleInvoice,
  onConvertProformaToSale,
  onCreateCorrectiveInvoice,
  onDeleteDraftInvoice,
  onPrintInvoice,
  onPrintThermalInvoice,
  onSendToCustomer,
  onOpenInvoiceSettings,
  onOpenVoiceAssistant,
  onNotify: _onNotify,
  openComposerSignal = 0,
  composerSignalType = 'sale',
  priceLists = [],
  productImages = {},
  serialLots = [],
  currentRole = 'cfo',
}) => {
  const motionAllowed = useMotionAllowed();
  const normalizedFy = normalizeFiscalYearCode(company.fiscalYear);
  const [fiscalScope, setFiscalScope] = useState<'active_year' | 'all'>('active_year');
  const [filterType, setFilterType] = useState<'all' | InvoiceType>('all');
  const [statusFilter, setStatusFilter] = useState<string>('همه');
  const [searchScope, setSearchScope] = useState<'all' | 'partyName' | 'invoiceNumber'>('all');
  const [tableQuickFilter, setTableQuickFilter] = useState('');
  const [onlyNeedsAction, setOnlyNeedsAction] = useState(false);
  const [onlyCreditOpen, setOnlyCreditOpen] = useState(false);
  const [onlyFx, setOnlyFx] = useState(false);
  const [onlyReserved, setOnlyReserved] = useState(false);
  const [agingBucket, setAgingBucket] = useState<AgingBucketKey>('all');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [sortField, setSortField] = useState<InvoiceSortField | null>('date');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');

  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [summaryCardTarget, setSummaryCardTarget] = useState<InvoiceRecord | null>(null);
  const [contextMenu, setContextMenu] = useState<{
    x: number;
    y: number;
    invoice: InvoiceRecord;
  } | null>(null);
  const [onlyHighValue, setOnlyHighValue] = useState(false);
  const [inspectedInvoiceId, setInspectedInvoiceId] = useState<string | null>(null);
  const inspectedInvoice = useMemo(
    () => (inspectedInvoiceId ? invoices.find((i) => i.id === inspectedInvoiceId) ?? null : null),
    [invoices, inspectedInvoiceId]
  );
  const setInspectedInvoice = (inv: InvoiceRecord | null) => setInspectedInvoiceId(inv ? inv.id : null);
  const [isDesktopLg, setIsDesktopLg] = useState<boolean>(() =>
    typeof window !== 'undefined' && typeof window.matchMedia === 'function'
      ? window.matchMedia('(min-width: 1024px)').matches
      : true
  );
  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia('(min-width: 1024px)');
    const onChange = (e: MediaQueryListEvent) => setIsDesktopLg(e.matches);
    setIsDesktopLg(mq.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);
  const [focusedRowIdx, setFocusedRowIdx] = useState<number>(-1);
  const [quickPeekInvId, setQuickPeekInvId] = useState<string | null>(null);
  const quickPeekInv = useMemo(
    () => (quickPeekInvId ? invoices.find((i) => i.id === quickPeekInvId) ?? null : null),
    [quickPeekInvId, invoices]
  );
  const setQuickPeekInv = (inv: InvoiceRecord | null) => setQuickPeekInvId(inv ? inv.id : null);
  const [newPresetLabel, setNewPresetLabel] = useState('');
  const [showPresetCreator, setShowPresetCreator] = useState(false);
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);
  const [viewMode, setViewMode] = useState<'table' | 'pipeline'>('table');

  // Advanced Parity Modals (Mixed Settle F9, Consolidated Statement, Split Compare, Inline OCR)
  const [mixedSettleTarget, setMixedSettleTarget] = useState<InvoiceRecord | null>(null);
  const [mixCash, setMixCash] = useState('0');
  const [mixBank, setMixBank] = useState('0');
  const [mixCheque, setMixCheque] = useState('0');
  const [mixFxRate, setMixFxRate] = useState('1');
  const [consolidatedOpen, setConsolidatedOpen] = useState(false);
  const [consolidatedParty, setConsolidatedParty] = useState(parties[0]?.name ?? '');
  const [compareModalOpen, setCompareModalOpen] = useState(false);
  const [compareLeftId, setCompareLeftId] = useState(invoices[0]?.id ?? '');
  const [compareRightId, setCompareRightId] = useState(invoices[1]?.id ?? invoices[0]?.id ?? '');
  const [ocrInlineLoading, setOcrInlineLoading] = useState(false);
  const [ocrInlineStatus, setOcrInlineStatus] = useState('');

  // New Invoice Composer & Bulk Excel Import Modal State
  const [composerOpen, setComposerOpen] = useState(false);
  const [editingInvoice, setEditingInvoice] = useState<InvoiceRecord | null>(null);
  const [bulkExcelOpen, setBulkExcelOpen] = useState(false);
  const [composerZenMode, setComposerZenMode] = useState(false);
  const [confirmDiscardComposer, setConfirmDiscardComposer] = useState(false);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const partyInputRef = useRef<HTMLInputElement>(null);
  const [colPrefs, setColPrefs] = useState<Record<string, boolean>>(() => {
    const all = loadStored<ColumnPreferenceMap>(STORAGE_KEYS.columnPrefs, {});
    return all.invoices ?? { date: true, creditAmount: true, status: true };
  });

  const toggleCol = (key: string) => {
    setColPrefs((prev) => {
      const next = { ...prev, [key]: prev[key] === false };
      const all = loadStored<ColumnPreferenceMap>(STORAGE_KEYS.columnPrefs, {});
      saveStored(STORAGE_KEYS.columnPrefs, { ...all, invoices: next });
      return next;
    });
  };

  const [lastSignal, setLastSignal] = useState(openComposerSignal);
  const [barcodeInput, setBarcodeInput] = useState('');
  const [newType, setNewType] = useState<InvoiceType>('sale');
  if (openComposerSignal !== lastSignal) {
    setLastSignal(openComposerSignal);
    if (openComposerSignal > 0) {
      setNewType(composerSignalType);
      setComposerOpen(true);
    }
  }
  const [newPriceTier, setNewPriceTier] = useState<PriceTierKey>('wholesale');
  const [newCostCenter, setNewCostCenter] = useState(costCenters[0]?.name ?? 'فروش تهران');
  const [newBrokerName, setNewBrokerName] = useState('');
  const [newPartyName, setNewPartyName] = useState('');
  const [newPartyPhone, setNewPartyPhone] = useState('');
  const [newPartyEmail, setNewPartyEmail] = useState('');
  const [newWarehouse, setNewWarehouse] = useState(() => getSmartDefault('warehouse', 'انبار مرکزی FIFO'));
  const [newDate, setNewDate] = useState(() => getTodayShamsi());
  const [newDueDate, setNewDueDate] = useState(() => `${toPersianDigits(normalizedFy)}/10/28`);
  const [newCurrency, setNewCurrency] = useState<ForeignCurrencyCode>(invoiceSettings.defaultCurrency);
  const [newReferenceInvoiceNumber, setNewReferenceInvoiceNumber] = useState('');

  interface DraftInvoiceLine {
    id: string;
    sku: string;
    productName: string;
    lotNumber: string;
    unit: string;
    qty: string;
    cartons: string;
    bobbins: string;
    unitPrice: string;
    discountPct: string;
    vatPct: string;
  }

  const createEmptyDraftLine = (discountDefault?: string, vatDefault?: string): DraftInvoiceLine => ({
    id: `dl-${Date.now()}-${Math.floor(Math.random() * 9999)}`,
    sku: '',
    productName: '',
    lotNumber: '',
    unit: 'کیلوگرم',
    qty: '100',
    cartons: '4',
    bobbins: '48',
    unitPrice: '250000',
    discountPct: discountDefault ?? String(invoiceSettings.defaultDiscountPct),
    vatPct: vatDefault ?? String(invoiceSettings.defaultVatRate),
  });

  const [draftLines, setDraftLines] = useState<DraftInvoiceLine[]>(() => [
    createEmptyDraftLine(
      String(invoiceSettings.defaultDiscountPct),
      String(invoiceSettings.defaultVatRate)
    ),
  ]);
  const [savedDraft, setSavedDraft] = useState<SavedInvoiceComposerDraft | null>(() =>
    loadSavedInvoiceDraft()
  );
  const [activeLineId, setActiveLineId] = useState<string>('');
  const [newPaymentTerms, setNewPaymentTerms] = useState(invoiceSettings.defaultPaymentTerms);
  const [settleMode, setSettleMode] = useState<'credit' | 'cash' | 'bank' | 'cheque' | 'mixed'>('credit');
  const [settleCash, setSettleCash] = useState('0');
  const [settleBank, setSettleBank] = useState('0');
  const [settleCheque, setSettleCheque] = useState('0');
  const [settleChequeNumber, setSettleChequeNumber] = useState('');
  const [settleChequeSayadiId, setSettleChequeSayadiId] = useState('');
  const [settleChequeBank, setSettleChequeBank] = useState('بانک ملت');
  const [settleChequeDueDate, setSettleChequeDueDate] = useState(() => `${toPersianDigits(normalizedFy)}/11/15`);
  const [formError, setFormError] = useState('');
  const [landedOpen, setLandedOpen] = useState(false);
  const [freightCost, setFreightCost] = useState('0');
  const [unloadingCost, setUnloadingCost] = useState('0');
  const [otherLandedCost, setOtherLandedCost] = useState('0');
  const [landedMethod, setLandedMethod] = useState<'value' | 'qty'>('value');
  const [deliveryOpen, setDeliveryOpen] = useState(false);
  const [waybillNumber, setWaybillNumber] = useState('');
  const [driverName, setDriverName] = useState('');
  const [plateNumber, setPlateNumber] = useState('');
  const [receiverName, setReceiverName] = useState('');
  const [overallDiscountIrr, setOverallDiscountIrr] = useState('0');
  const [extraChargeIrr, setExtraChargeIrr] = useState('0');
  const [cashAccounts, setCashAccounts] = useState<CashAccountRecord[]>(() =>
    loadStoredCashAccounts().filter((a) => a.active !== false)
  );
  const [selectedCashAccountId, setSelectedCashAccountId] = useState<string>(
    () => loadStoredCashAccounts().find((a) => a.active !== false && (a.kind === 'cashbox' || a.kind === 'petty_cash'))?.id ?? ''
  );
  const [selectedBankAccountId, setSelectedBankAccountId] = useState<string>(
    () => loadStoredCashAccounts().find((a) => a.active !== false && (a.kind === 'bank' || a.kind === 'pos'))?.id ?? ''
  );

  const warehouseOptions = useMemo(() => {
    const set = new Set<string>(['انبار مرکزی FIFO', 'انبار گمرک شهید رجایی']);
    inventory.forEach((it) => {
      if (it.warehouse?.trim()) set.add(it.warehouse.trim());
    });
    invoices.forEach((inv) => {
      if (inv.warehouse?.trim()) set.add(inv.warehouse.trim());
    });
    if (newWarehouse.trim()) set.add(newWarehouse.trim());
    return Array.from(set);
  }, [inventory, invoices, newWarehouse]);

  useEffect(() => {
    const syncCashAccounts = () => {
      const active = loadStoredCashAccounts().filter((a) => a.active !== false);
      setCashAccounts(active);
      if (!selectedCashAccountId || !active.some((a) => a.id === selectedCashAccountId)) {
        setSelectedCashAccountId(active.find((a) => a.kind === 'cashbox' || a.kind === 'petty_cash')?.id ?? '');
      }
      if (!selectedBankAccountId || !active.some((a) => a.id === selectedBankAccountId)) {
        setSelectedBankAccountId(active.find((a) => a.kind === 'bank' || a.kind === 'pos')?.id ?? '');
      }
    };
    if (composerOpen) {
      syncCashAccounts();
    }
    window.addEventListener('bh-cash-accounts-changed', syncCashAccounts);
    return () => window.removeEventListener('bh-cash-accounts-changed', syncCashAccounts);
  }, [composerOpen, selectedCashAccountId, selectedBankAccountId]);

  useEffect(() => {
    if (composerOpen) return;
    setNewDueDate(`${toPersianDigits(normalizedFy)}/10/28`);
    setSettleChequeDueDate(`${toPersianDigits(normalizedFy)}/11/15`);
  }, [normalizedFy, composerOpen]);

  // Auto-save invoice composer draft whenever user types customer or items
  useEffect(() => {
    if (!composerOpen) return;
    const hasContent =
      newPartyName.trim().length > 0 ||
      draftLines.some((l) => l.productName.trim().length > 0);
    if (!hasContent) return;
    const timer = window.setTimeout(() => {
      const nextDraft: SavedInvoiceComposerDraft = {
        savedAt: new Date().toISOString(),
        newType,
        newPartyName,
        newPartyPhone,
        newPartyEmail,
        newWarehouse,
        newDate,
        newDueDate,
        newCurrency,
        newCostCenter,
        newBrokerName,
        draftLines,
      };
      saveInvoiceDraft(nextDraft);
      setSavedDraft(nextDraft);
    }, 650);
    return () => window.clearTimeout(timer);
  }, [
    composerOpen,
    newType,
    newPartyName,
    newPartyPhone,
    newPartyEmail,
    newWarehouse,
    newDate,
    newDueDate,
    newCurrency,
    newCostCenter,
    newBrokerName,
    draftLines,
  ]);

  const handleRestoreSavedDraft = () => {
    if (!savedDraft) return;
    setNewType(savedDraft.newType);
    setNewPartyName(savedDraft.newPartyName || '');
    setNewPartyPhone(savedDraft.newPartyPhone || '');
    setNewPartyEmail(savedDraft.newPartyEmail || '');
    setNewWarehouse(savedDraft.newWarehouse || newWarehouse);
    setNewDate(savedDraft.newDate || newDate);
    setNewDueDate(savedDraft.newDueDate || newDueDate);
    setNewCurrency(savedDraft.newCurrency || newCurrency);
    setNewCostCenter(savedDraft.newCostCenter || newCostCenter);
    setNewBrokerName(savedDraft.newBrokerName || '');
    if (savedDraft.draftLines.length > 0) {
      setDraftLines(savedDraft.draftLines);
    }
    setComposerOpen(true);
  };

  const handleDiscardSavedDraft = () => {
    clearSavedInvoiceDraft();
    setSavedDraft(null);
  };

  const resetComposerForm = (openModal = false) => {
    setEditingInvoice(null);
    setFormError('');
    setNewType('sale');
    setNewPartyName('');
    setNewPartyPhone('');
    setNewPartyEmail('');
    setNewBrokerName('');
    setNewDate(getTodayShamsi());
    setNewDueDate(`${toPersianDigits(normalizedFy)}/10/28`);
    setNewCurrency(invoiceSettings.defaultCurrency);
    setNewPaymentTerms(invoiceSettings.defaultPaymentTerms);
    setNewReferenceInvoiceNumber('');
    setDraftLines([
      createEmptyDraftLine(
        String(invoiceSettings.defaultDiscountPct),
        String(invoiceSettings.defaultVatRate)
      ),
    ]);
    setBarcodeInput('');
    setSettleMode('credit');
    setSettleCash('0');
    setSettleBank('0');
    setSettleCheque('0');
    setSettleChequeNumber('');
    setSettleChequeSayadiId('');
    setOverallDiscountIrr('0');
    setExtraChargeIrr('0');
    setFreightCost('0');
    setUnloadingCost('0');
    setOtherLandedCost('0');
    setLandedOpen(false);
    setWaybillNumber('');
    setDriverName('');
    setPlateNumber('');
    setReceiverName('');
    setDeliveryOpen(false);
    setConfirmDiscardComposer(false);
    if (openModal) setComposerOpen(true);
  };

  const startEditInvoice = (inv: InvoiceRecord) => {
    setEditingInvoice(inv);
    setFormError('');
    setNewType(inv.invoiceType);
    setNewReferenceInvoiceNumber(inv.referenceInvoiceNumber || '');
    setNewPriceTier(inv.priceTier || 'wholesale');
    setNewCostCenter(inv.costCenter || costCenters[0]?.name || 'فروش تهران');
    setNewBrokerName(inv.brokerName || '');
    setNewPartyName(inv.partyName);
    setNewPartyPhone(inv.partyPhone || '');
    setNewPartyEmail(inv.partyEmail || '');
    setNewWarehouse(inv.warehouse || 'انبار مرکزی FIFO');
    setNewDate(inv.date || getTodayShamsi());
    setNewDueDate(inv.dueDate || `${toPersianDigits(normalizedFy)}/10/28`);
    setNewCurrency(inv.currencyCode || 'IRR');
    setNewPaymentTerms(inv.paymentTerms || invoiceSettings.defaultPaymentTerms);
    setOverallDiscountIrr(String(inv.overallDiscountIrr ?? 0));
    setExtraChargeIrr(String(inv.extraChargeIrr ?? 0));
    if (inv.landedCosts) {
      setFreightCost(String(inv.landedCosts.freightIrr || 0));
      setUnloadingCost(String(inv.landedCosts.unloadingIrr || 0));
      setOtherLandedCost(String(inv.landedCosts.otherIrr || 0));
      setLandedMethod(inv.landedCosts.allocationMethod || 'value');
      setLandedOpen(true);
    } else {
      setFreightCost('0');
      setUnloadingCost('0');
      setOtherLandedCost('0');
      setLandedOpen(false);
    }
    if (inv.deliveryMeta) {
      setWaybillNumber(inv.deliveryMeta.waybillNumber || '');
      setDriverName(inv.deliveryMeta.driverName || '');
      setPlateNumber(inv.deliveryMeta.plateNumber || '');
      setReceiverName(inv.deliveryMeta.receiverName || '');
      setDeliveryOpen(true);
    } else {
      setWaybillNumber('');
      setDriverName('');
      setPlateNumber('');
      setReceiverName('');
      setDeliveryOpen(false);
    }
    setDraftLines(
      inv.items.length > 0
        ? inv.items.map((it, idx) => ({
            id: it.id || `ed-line-${Date.now()}-${idx}`,
            sku: it.sku || '',
            productName: it.productName,
            lotNumber: it.lotNumber || '',
            unit: it.unit || 'کیلوگرم',
            qty: String(it.quantity),
            cartons: String(it.cartonCount ?? 1),
            bobbins: String(it.bobbinCount ?? 0),
            unitPrice: String(it.unitPrice),
            discountPct: String(it.discountPct ?? 0),
            vatPct: String(it.vatPct ?? 0),
          }))
        : [createEmptyDraftLine()]
    );
    if (inv.paidAmount > 0 && inv.creditAmount === 0) {
      const ch = inv.paymentChannel === 'cash' ? 'cash' : inv.paymentChannel === 'cheque' ? 'cheque' : 'bank';
      setSettleMode(ch);
    } else if (inv.paidAmount > 0) {
      setSettleMode('mixed');
      setSettleCash(inv.paymentChannel === 'cash' ? String(inv.paidAmount) : '0');
      setSettleBank(inv.paymentChannel === 'cash' ? '0' : String(inv.paidAmount));
      setSettleCheque('0');
    } else {
      setSettleMode('credit');
      setSettleCash('0');
      setSettleBank('0');
      setSettleCheque('0');
    }
    if (inv.paymentAccountId) {
      const acc = cashAccounts.find((a) => a.id === inv.paymentAccountId);
      if (acc) {
        if (acc.kind === 'cashbox' || acc.kind === 'petty_cash') setSelectedCashAccountId(acc.id);
        else setSelectedBankAccountId(acc.id);
      }
    }
    setConfirmDiscardComposer(false);
    setComposerOpen(true);
  };

  const startReturnFromInvoice = (inv: InvoiceRecord) => {
    setEditingInvoice(null);
    setFormError('');
    setNewType(inv.invoiceType === 'purchase' ? 'purchase_return' : 'sale_return');
    setNewReferenceInvoiceNumber(inv.invoiceNumber);
    setNewPriceTier(inv.priceTier || 'wholesale');
    setNewCostCenter(inv.costCenter || costCenters[0]?.name || 'فروش تهران');
    setNewBrokerName(inv.brokerName || '');
    setNewPartyName(inv.partyName);
    setNewPartyPhone(inv.partyPhone || '');
    setNewPartyEmail(inv.partyEmail || '');
    setNewWarehouse(inv.warehouse || 'انبار مرکزی FIFO');
    setNewDate(getTodayShamsi());
    setNewDueDate(getTodayShamsi());
    setNewCurrency(inv.currencyCode || 'IRR');
    setNewPaymentTerms(inv.paymentTerms || invoiceSettings.defaultPaymentTerms);
    setOverallDiscountIrr('0');
    setExtraChargeIrr('0');
    setFreightCost('0');
    setUnloadingCost('0');
    setOtherLandedCost('0');
    setLandedOpen(false);
    setWaybillNumber('');
    setDriverName('');
    setPlateNumber('');
    setReceiverName('');
    setDeliveryOpen(false);
    setDraftLines(
      inv.items.length > 0
        ? inv.items.map((it, idx) => ({
            id: `ret-line-${Date.now()}-${idx}`,
            sku: it.sku || '',
            productName: it.productName,
            lotNumber: it.lotNumber || '',
            unit: it.unit || 'کیلوگرم',
            qty: String(it.quantity),
            cartons: String(it.cartonCount ?? 1),
            bobbins: String(it.bobbinCount ?? 0),
            unitPrice: String(it.unitPrice),
            discountPct: String(it.discountPct ?? 0),
            vatPct: String(it.vatPct ?? 0),
          }))
        : [createEmptyDraftLine()]
    );
    setSettleMode('credit');
    setSettleCash('0');
    setSettleBank('0');
    setSettleCheque('0');
    setConfirmDiscardComposer(false);
    setComposerOpen(true);
  };

  const resolveTierPrice = (item: InventoryItem, tier: PriceTierKey): number => {
    if (tier === 'vip') return item.salePriceVip ?? Math.round(item.fifoUnitCost * 1.18);
    if (tier === 'retail') return item.salePriceRetail ?? Math.round(item.fifoUnitCost * 1.32);
    if (tier === 'partner') return item.salePricePartner ?? Math.round(item.fifoUnitCost * 1.12);
    return item.salePriceWholesale ?? Math.round(item.fifoUnitCost * 1.25);
  };

  const yearScopedInvoices = useMemo(
    () =>
      fiscalScope === 'active_year'
        ? invoices.filter((inv) => isDateInFiscalYear(inv.date, normalizedFy))
        : invoices,
    [invoices, fiscalScope, normalizedFy]
  );

  const agingBreakdown = useMemo(() => computeAgingBreakdown(yearScopedInvoices), [yearScopedInvoices]);

  const debouncedFilter = useDebouncedValue(tableQuickFilter, 200);
  const filteredInvoices = useMemo(() => {
    const q = debouncedFilter.trim().toLowerCase();
    const base = filterAndSortInvoices(yearScopedInvoices, {
      search: searchScope === 'all' ? debouncedFilter : '',
      filterType,
      statusFilter,
      onlyNeedsAction,
      onlyCreditOpen,
      onlyFx,
      agingBucket,
      dateFrom,
      dateTo,
      sortField,
      sortDir,
    });
    const scoped = base.filter((inv) => {
      if (onlyReserved && !inv.isReserved) return false;
      if (onlyHighValue && inv.amount < 50_000_000) return false;
      if (q && searchScope === 'partyName') {
        return inv.partyName.toLowerCase().includes(q);
      }
      if (q && searchScope === 'invoiceNumber') {
        return inv.invoiceNumber.toLowerCase().includes(q);
      }
      return true;
    });
    const pinSet = new Set(pinnedIds);
    return [...scoped].sort((a, b) => Number(pinSet.has(b.id)) - Number(pinSet.has(a.id)));
  }, [yearScopedInvoices, debouncedFilter, searchScope, filterType, statusFilter, onlyNeedsAction, onlyCreditOpen, onlyFx, onlyReserved, onlyHighValue, agingBucket, dateFrom, dateTo, sortField, sortDir, pinnedIds]);
  const invoiceWindow = useWindowedRows(filteredInvoices, { rowHeight: 56, viewportHeight: 620, threshold: 100 });
  const selectedIdSet = useMemo(() => new Set(selectedIds), [selectedIds]);
  const pinnedIdSet = useMemo(() => new Set(pinnedIds), [pinnedIds]);

  const hasActiveFilters =
    filterType !== 'all' ||
    statusFilter !== 'همه' ||
    Boolean(tableQuickFilter.trim()) ||
    onlyNeedsAction ||
    onlyCreditOpen ||
    onlyFx ||
    onlyReserved ||
    onlyHighValue ||
    agingBucket !== 'all' ||
    Boolean(dateFrom.trim()) ||
    Boolean(dateTo.trim());

  const resetAllTableFilters = () => {
    setFilterType('all');
    setStatusFilter('همه');
    setTableQuickFilter('');
    setOnlyNeedsAction(false);
    setOnlyCreditOpen(false);
    setOnlyFx(false);
    setOnlyReserved(false);
    setAgingBucket('all');
    setDateFrom('');
    setDateTo('');
    setSortField('date');
    setSortDir('desc');
  };

  const applySavedPreset = (preset: SavedInvoiceFilterPreset) => {
    setFilterType(preset.filterType);
    setTableQuickFilter(preset.quickFilter);
    setOnlyNeedsAction(preset.onlyNeedsAction);
    setOnlyCreditOpen(preset.onlyCreditOpen);
    setOnlyFx(preset.onlyFx);
    setAgingBucket(preset.agingBucket);
  };

  const handleSaveCurrentPreset = () => {
    const label = newPresetLabel.trim();
    if (!label) return;
    const next: SavedInvoiceFilterPreset = {
      id: `preset-${Date.now()}`,
      label,
      filterType,
      quickFilter: tableQuickFilter,
      onlyNeedsAction,
      onlyCreditOpen,
      onlyFx,
      agingBucket,
    };
    onSavePresets([...savedPresets, next]);
    setNewPresetLabel('');
    setShowPresetCreator(false);
  };

  const toggleSortField = (field: InvoiceSortField) => {
    if (sortField !== field) {
      setSortField(field);
      setSortDir(field === 'partyName' || field === 'invoiceNumber' ? 'asc' : 'desc');
    } else {
      setSortDir((prev) => (prev === 'desc' ? 'asc' : 'desc'));
    }
  };

  const toggleSelectAll = () => {
    if (selectedIds.length === filteredInvoices.length) {
      setSelectedIds([]);
    } else {
      setSelectedIds(filteredInvoices.map((i) => i.id));
    }
  };

  const toggleSelectOne = (id: string) => {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const totalOpenAmount = filteredInvoices
    .filter((i) => i.status !== 'تسویه شده' && i.status !== 'ابطال‌شده')
    .reduce((s, i) => s + i.creditAmount, 0);

  const selectedCurrencyRate =
    newCurrency === 'IRR'
      ? 1
      : currencies.find((c) => c.code === newCurrency)?.rateToIrr ?? 685_000;

  const computedDraftLines = useMemo(() => {
    return draftLines.map((line) => {
      const qty = Math.max(0, Number(line.qty) || 0);
      const unitPrice = Math.max(0, Number(line.unitPrice) || 0);
      const discountPct = Math.min(100, Math.max(0, Number(line.discountPct) || 0));
      const vatPct = Math.min(30, Math.max(0, Number(line.vatPct) || 0));
      const rawSub = Math.round(qty * unitPrice);
      const discAmt = Math.round((rawSub * discountPct) / 100);
      const net = Math.max(0, rawSub - discAmt);
      const vatAmt = Math.round((net * vatPct) / 100);
      const lineTotal = net + vatAmt;
      return {
        ...line,
        numQty: qty,
        numUnitPrice: unitPrice,
        numDiscountPct: discountPct,
        numVatPct: vatPct,
        rawSub,
        discAmt,
        vatAmt,
        lineTotal,
      };
    });
  }, [draftLines]);

  const composerTotals = useMemo(() => {
    const base = calculateInvoiceTotals({
      items: computedDraftLines.map((l) => ({
        quantity: l.numQty,
        unitPrice: l.numUnitPrice,
        discountPct: l.numDiscountPct,
        vatPct: l.numVatPct,
      })),
      vatRateOverridePct: computedDraftLines[0]?.numVatPct ?? invoiceSettings.defaultVatRate,
      exchangeRate: selectedCurrencyRate,
    });
    const perLineVatSum = computedDraftLines.reduce((s, l) => s + l.vatAmt, 0);
    const hasMixedVat =
      computedDraftLines.length > 1 &&
      computedDraftLines.some((l) => l.numVatPct !== computedDraftLines[0].numVatPct);
    const vatAmount = hasMixedVat ? perLineVatSum : base.vatAmount;
    const extraDiscount = Math.max(0, Math.round(Number(overallDiscountIrr) || 0));
    const extraCharge = newType !== 'purchase' ? Math.max(0, Math.round(Number(extraChargeIrr) || 0)) : 0;
    const totalDiscount = Math.min(base.subtotal, base.discountAmount + extraDiscount);
    const grandTotal = Math.max(0, base.subtotal - totalDiscount) + vatAmount + extraCharge;
    const rate = selectedCurrencyRate > 1 ? selectedCurrencyRate : undefined;
    return {
      subtotal: base.subtotal,
      discountAmount: totalDiscount,
      overallDiscountIrr: extraDiscount,
      extraChargeIrr: extraCharge,
      vatAmount,
      grandTotal,
      foreignAmount: rate ? Number((grandTotal / rate).toFixed(2)) : undefined,
    };
  }, [computedDraftLines, invoiceSettings.defaultVatRate, selectedCurrencyRate, overallDiscountIrr, extraChargeIrr, newType]);

  const updateDraftLine = (lineId: string, patch: Partial<DraftInvoiceLine>) => {
    setDraftLines((prev) => prev.map((l) => (l.id === lineId ? { ...l, ...patch } : l)));
  };

  const applyPriceTierToDraftLines = (tier: PriceTierKey) => {
    setNewPriceTier(tier);
    setDraftLines((prev) =>
      prev.map((l) => {
        const match = inventory.find(
          (it) => (l.sku && it.sku === l.sku) || (l.productName && it.name === l.productName)
        );
        if (!match) return l;
        const resolved = resolveEffectiveProductPrice({
          sku: match.sku,
          basePriceIrr: resolveTierPrice(match, tier),
          partyName: newPartyName,
          partyTier: tier,
          qty: Number(l.qty) || 1,
          priceLists,
        });
        return {
          ...l,
          unitPrice: String(resolved.effectivePriceIrr),
          discountPct: resolved.discountPct > 0 ? String(resolved.discountPct) : l.discountPct,
        };
      })
    );
  };

  const applyBarcodeOrProduct = (codeQuery: string) => {
    const q = codeQuery.trim().toLowerCase();
    if (!q) return;
    const match = inventory.find(
      (it) =>
        it.sku.toLowerCase() === q ||
        (it.barcode ?? '').toLowerCase() === q ||
        it.name.toLowerCase().includes(q)
    );
    if (!match) return;
    const tierPrice = resolveTierPrice(match, newPriceTier);
    setDraftLines((prev) => {
      const existingSameSku = prev.find((l) => l.sku === match.sku && l.productName === match.name);
      if (existingSameSku) {
        return prev.map((l) =>
          l.id === existingSameSku.id
            ? {
                ...l,
                qty: String((Number(l.qty) || 0) + 25),
                cartons: String((Number(l.cartons) || 0) + 1),
              }
            : l
        );
      }
      const targetEmpty =
        prev.find((l) => l.id === activeLineId && !l.productName.trim()) ??
        prev.find((l) => !l.productName.trim());
      if (targetEmpty) {
        return prev.map((l) =>
          l.id === targetEmpty.id
            ? {
                ...l,
                sku: match.sku,
                productName: match.name,
                lotNumber: match.lotNumber || `LOT-${normalizedFy}`,
                unit: match.unit || 'کیلوگرم',
                unitPrice: String(tierPrice),
              }
            : l
        );
      }
      const appended: DraftInvoiceLine = {
        ...createEmptyDraftLine(prev[0]?.discountPct, prev[0]?.vatPct),
        sku: match.sku,
        productName: match.name,
        lotNumber: match.lotNumber || `LOT-${normalizedFy}`,
        unit: match.unit || 'کیلوگرم',
        unitPrice: String(tierPrice),
      };
      setActiveLineId(appended.id);
      return [...prev, appended];
    });
    setBarcodeInput('');
  };

  useHardwareBarcodeScanner(composerOpen, (code) => {
    applyBarcodeOrProduct(code);
  });

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (composerOpen) {
        if (e.altKey && e.key.toLowerCase() === 'z') {
          e.preventDefault();
          setComposerZenMode((v) => !v);
        }
        return;
      }
      if (isEditableTarget(e.target)) return;
      if (e.key === '/' && !e.ctrlKey && !e.altKey) {
        e.preventDefault();
        searchInputRef.current?.focus();
      } else if (e.altKey && e.key.toLowerCase() === 'n' && permissions.canIssueInvoice) {
        e.preventDefault();
        setComposerOpen(true);
      } else if (e.key === 'F9' && permissions.canIssueInvoice) {
        const canSettleInv = (i: InvoiceRecord) =>
          i.status !== 'تسویه شده' && i.status !== 'ابطال‌شده' && i.invoiceType !== 'proforma';
        const candidate =
          filteredInvoices.find((i) => selectedIds.includes(i.id) && canSettleInv(i)) ??
          filteredInvoices.find(canSettleInv);
        if (candidate) {
          e.preventDefault();
          e.stopPropagation();
          setMixedSettleTarget(candidate);
          setMixCash(String(candidate.creditAmount));
          setMixBank('0');
          setMixFxRate(String(candidate.exchangeRate || 1));
          setMixCheque('0');
        }
      } else if (
        !e.ctrlKey &&
        !e.altKey &&
        !e.metaKey &&
        e.key.toLowerCase() === 'j' &&
        filteredInvoices.length > 0
      ) {
        e.preventDefault();
        setFocusedRowIdx((prev) => {
          const next = Math.min(filteredInvoices.length - 1, prev + 1);
          const el = document.querySelector(`[data-inv-row="${next}"]`);
          el?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
          return next;
        });
      } else if (
        !e.ctrlKey &&
        !e.altKey &&
        !e.metaKey &&
        e.key.toLowerCase() === 'k' &&
        filteredInvoices.length > 0
      ) {
        e.preventDefault();
        setFocusedRowIdx((prev) => {
          const next = prev <= 0 ? 0 : prev - 1;
          const el = document.querySelector(`[data-inv-row="${next}"]`);
          el?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
          return next;
        });
      } else if (
        e.key === 'Enter' &&
        focusedRowIdx >= 0 &&
        focusedRowIdx < filteredInvoices.length &&
        !e.ctrlKey &&
        !e.altKey
      ) {
        const target = e.target as HTMLElement | null;
        if (target?.tagName === 'BUTTON' || target?.tagName === 'A') return;
        e.preventDefault();
        setInspectedInvoice(filteredInvoices[focusedRowIdx]);
      } else if (
        e.key === ' ' &&
        focusedRowIdx >= 0 &&
        focusedRowIdx < filteredInvoices.length &&
        !e.ctrlKey &&
        !e.altKey &&
        !e.metaKey
      ) {
        const target = e.target as HTMLElement | null;
        if (target?.tagName === 'BUTTON' || target?.tagName === 'A') return;
        e.preventDefault();
        const item = filteredInvoices[focusedRowIdx];
        setQuickPeekInvId((cur) => (cur === item.id ? null : item.id));
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [composerOpen, permissions.canIssueInvoice, filteredInvoices, selectedIds, focusedRowIdx]);

  const submitInvoiceRecord = (asReserve: boolean, keepOpen = false, forcePendingApproval = false) => {
    const effectiveDate = newDate.trim() || getTodayShamsi();
    if (!isValidShamsiDate(effectiveDate)) {
      setFormError('تاریخ صدور فاکتور معتبر نیست (فرمت صحیح: ۱۴۰۴/۰۱/۰۱).');
      return;
    }
    const effectiveDueDate = newDueDate.trim() || `${toPersianDigits(normalizedFy)}/10/28`;
    if (!isValidShamsiDate(effectiveDueDate)) {
      setFormError('تاریخ سررسید فاکتور معتبر نیست.');
      return;
    }
    if (!asReserve && isDateInLockedPeriod(effectiveDate, company.lockedPeriodUntilShamsi)) {
      setFormError(`دوره مالی تا تاریخ ${company.lockedPeriodUntilShamsi} قفل است و امکان صدور فاکتور در این تاریخ وجود ندارد.`);
      return;
    }
    if (!newPartyName.trim()) {
      setFormError('نام طرف‌حساب الزامی است.');
      return;
    }
    const populated = computedDraftLines.filter((l) => l.productName.trim().length > 0);
    if (populated.length === 0) {
      setFormError('حداقل یک ردیف کالا یا خدمات وارد کنید.');
      return;
    }
    const invalidLine = populated.find(
      (l) => !Number.isFinite(l.numQty) || l.numQty <= 0 || !Number.isFinite(l.numUnitPrice) || l.numUnitPrice <= 0
    );
    if (invalidLine) {
      setFormError(`مقدار و قیمت واحد در ردیف «${invalidLine.productName}» باید بزرگ‌تر از صفر باشند.`);
      return;
    }

    const prefix =
      newType === 'proforma'
        ? `PRF-${normalizedFy}-`
        : newType === 'sale_return' || newType === 'purchase_return'
        ? `RET-${normalizedFy}-`
        : invoiceSettings.invoicePrefix;
    const nextSeq = computeNextInvoiceSeq(invoices, invoiceSettings.nextInvoiceSeq);
    const nextNumber = generateNextInvoiceNumber(prefix, nextSeq, getActiveDeviceShortCode());

    const matchedParty = parties.find((p) => p.name === newPartyName.trim());
    const cashNum = settleMode === 'cash' ? composerTotals.grandTotal : settleMode === 'mixed' ? Math.max(0, Math.round(Number(settleCash) || 0)) : 0;
    const bankNum = settleMode === 'bank' ? composerTotals.grandTotal : settleMode === 'mixed' ? Math.max(0, Math.round(Number(settleBank) || 0)) : 0;
    const chequeNum = settleMode === 'cheque' ? composerTotals.grandTotal : settleMode === 'mixed' ? Math.max(0, Math.round(Number(settleCheque) || 0)) : 0;
    const paidSum = cashNum + bankNum + chequeNum;

    if (!asReserve && newType !== 'proforma' && newType !== 'waste' && paidSum > composerTotals.grandTotal) {
      setFormError('جمع مبلغ نقد، کارتخوان و چک نمی‌تواند از مبلغ قابل پرداخت فاکتور بیشتر باشد.');
      return;
    }

    const canSettleNow = !asReserve && newType !== 'proforma' && newType !== 'waste' && paidSum > 0;
    let validatedChequeSayadiId: string | undefined;
    if (canSettleNow && chequeNum > 0) {
      if (settleChequeDueDate.trim() && !isValidShamsiDate(settleChequeDueDate.trim())) {
        setFormError('تاریخ سررسید چک تسویه معتبر نیست.');
        return;
      }
      try {
        validatedChequeSayadiId = normalizeAndValidateSayadiId(settleChequeSayadiId);
      } catch (err) {
        setFormError(err instanceof Error ? err.message : 'شناسه صیادی واردشده معتبر نیست.');
        return;
      }
    }
    const selectedCashAcc = cashAccounts.find((a) => a.id === selectedCashAccountId);
    const selectedBankAcc = cashAccounts.find((a) => a.id === selectedBankAccountId);
    const resolvedPaymentAccountId =
      bankNum > 0
        ? selectedBankAcc?.id
        : cashNum > 0
        ? selectedCashAcc?.id
        : undefined;
    const resolvedPaymentChannel: InvoiceRecord['paymentChannel'] =
      !canSettleNow
        ? 'credit'
        : [cashNum > 0, bankNum > 0, chequeNum > 0].filter(Boolean).length > 1
        ? 'split'
        : cashNum > 0
        ? 'cash'
        : bankNum > 0
        ? 'bank'
        : 'cheque';

    const initialSettlement: InvoiceInitialSettlement | undefined = canSettleNow
      ? {
          cashIrr: cashNum,
          bankIrr: bankNum,
          chequeIrr: chequeNum,
          paymentAccountId: resolvedPaymentAccountId,
          cashAccountCode: selectedCashAcc?.code,
          cashAccountTitle: selectedCashAcc?.title,
          bankAccountCode: selectedBankAcc?.code,
          bankAccountTitle: selectedBankAcc?.title,
          chequeNumber: settleChequeNumber.trim() || undefined,
          chequeSayadiId: validatedChequeSayadiId,
          chequeBank: settleChequeBank.trim() || undefined,
          chequeDueDate: settleChequeDueDate.trim() || undefined,
        }
      : undefined;
    const effectivePaid = canSettleNow ? Math.min(composerTotals.grandTotal, paidSum) : 0;
    const effectiveCredit = Math.max(0, composerTotals.grandTotal - effectivePaid);
    const isInstantPaid = canSettleNow && effectiveCredit === 0;

    const invoiceItems = populated.map((line, idx) => {
      const matchedInvItem = inventory.find(
        (it) => (line.sku && it.sku === line.sku) || it.name.trim() === line.productName.trim()
      );
      const resolvedSku =
        line.sku || matchedInvItem?.sku || `SKU-${Math.floor(1000 + Math.random() * 8999)}`;
      const resolvedLot = line.lotNumber || matchedInvItem?.lotNumber || `LOT-${normalizedFy}`;
      return {
        id: `it-${Date.now()}-${idx}`,
        sku: resolvedSku,
        productName: line.productName.trim(),
        lotNumber: resolvedLot,
        cartonCount: Math.max(1, Number(line.cartons) || Math.round(line.numQty / 20)),
        bobbinCount: Math.max(0, Number(line.bobbins) || 0),
        quantity: line.numQty,
        unit: line.unit || matchedInvItem?.unit || 'کیلوگرم',
        unitPrice: line.numUnitPrice,
        discountPct: line.numDiscountPct,
        vatPct: line.numVatPct,
        lineTotal: line.lineTotal,
      };
    });

    const created: InvoiceRecord = {
      id: editingInvoice ? editingInvoice.id : `inv-${Date.now()}`,
      invoiceNumber:
        editingInvoice &&
        (editingInvoice.status === 'پیش‌نویس' ||
          editingInvoice.isReserved ||
          (editingInvoice.invoiceType === 'proforma' && newType === 'proforma'))
          ? editingInvoice.invoiceNumber
          : nextNumber,
      priceTier: newPriceTier,
      costCenter: newCostCenter,
      brokerName: newBrokerName.trim() || undefined,
      isReserved: asReserve,
      invoiceType: newType,
      referenceInvoiceNumber: newReferenceInvoiceNumber.trim() || undefined,
      partyName: newPartyName.trim(),
      partyCode: matchedParty?.code,
      partyPhone: newPartyPhone.trim() || undefined,
      partyEmail: newPartyEmail.trim() || undefined,
      partyNationalId: matchedParty?.nationalId || matchedParty?.economicCode,
      warehouse: newWarehouse,
      date: effectiveDate,
      dueDate: effectiveDueDate,
      subtotal: composerTotals.subtotal,
      discountAmount: composerTotals.discountAmount,
      overallDiscountIrr: composerTotals.overallDiscountIrr || undefined,
      extraChargeIrr: composerTotals.extraChargeIrr || undefined,
      vatAmount: composerTotals.vatAmount,
      amount: composerTotals.grandTotal,
      paidAmount: effectivePaid,
      creditAmount: effectiveCredit,
      paymentAccountId: resolvedPaymentAccountId,
      paymentChannel: resolvedPaymentChannel,
      currencyCode: newCurrency,
      exchangeRate: selectedCurrencyRate,
      foreignAmount: composerTotals.foreignAmount,
      daysOverdue: 0,
      status:
        forcePendingApproval
          ? 'در انتظار تایید'
          : asReserve || newType === 'proforma'
          ? 'پیش‌نویس'
          : isInstantPaid
          ? 'تسویه شده'
          : effectivePaid > 0
          ? 'تایید شده'
          : 'در انتظار تایید',
      paymentTerms: newPaymentTerms,
      landedCosts:
        newType === 'purchase' &&
        (Number(freightCost) > 0 || Number(unloadingCost) > 0 || Number(otherLandedCost) > 0)
          ? {
              freightIrr: Math.max(0, Math.round(Number(freightCost) || 0)),
              unloadingIrr: Math.max(0, Math.round(Number(unloadingCost) || 0)),
              otherIrr: Math.max(0, Math.round(Number(otherLandedCost) || 0)),
              allocationMethod: landedMethod,
              totalLandedIrr:
                Math.max(0, Math.round(Number(freightCost) || 0)) +
                Math.max(0, Math.round(Number(unloadingCost) || 0)) +
                Math.max(0, Math.round(Number(otherLandedCost) || 0)),
            }
          : undefined,
      deliveryMeta:
        waybillNumber.trim() || driverName.trim() || plateNumber.trim() || receiverName.trim()
          ? {
              waybillNumber: waybillNumber.trim() || undefined,
              driverName: driverName.trim() || undefined,
              plateNumber: plateNumber.trim() || undefined,
              receiverName: receiverName.trim() || undefined,
            }
          : undefined,
      items: invoiceItems,
    };

    if (editingInvoice && onUpdateInvoice) {
      onUpdateInvoice(editingInvoice.id, created, initialSettlement);
    } else {
      onAddInvoice(created, initialSettlement);
    }
    resetComposerForm(false);
    clearSavedInvoiceDraft();
    setSavedDraft(null);
    triggerHaptic('success');
    if (keepOpen) {
      window.setTimeout(() => {
        setComposerOpen(true);
        window.setTimeout(() => partyInputRef.current?.focus(), 40);
      }, 20);
    } else {
      setComposerOpen(false);
    }
  };

  const handleCreateInvoice = (e: React.FormEvent) => {
    e.preventDefault();
    submitInvoiceRecord(false, false);
  };

  return (
    <div className="flex flex-col gap-3">
      {/* Header + AR Aging Summary */}
      <article className="bg-light-surface-container-lowest/34 dark:bg-dark-surface-container-lowest/34 border border-light-outline-variant dark:border-dark-outline-variant rounded-2xl p-4 glass-bento flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="font-title text-[16px] font-bold text-light-on-surface dark:text-dark-on-surface">
              مدیریت فاکتورها، پیش‌فاکتورها و تعهدات طرف‌حساب
            </h1>
            <p className="text-[12px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
              نمایش {toPersianDigits(filteredInvoices.length)} فاکتور از {toPersianDigits(yearScopedInvoices.length)}{' '}
              {fiscalScope === 'active_year' ? `(سال مالی ${toPersianDigits(normalizedFy)})` : '(کل سنوات)'} · مانده اعتباری باز:{' '}
              <span className="font-bold sensitive-money">{formatMoney(totalOpenAmount, currencyUnit)}</span>
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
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
            <div className="inline-flex items-center rounded-full p-0.5 bg-light-surface-container-low/80 dark:bg-dark-surface-container/80 border border-light-outline-variant/70 text-[11px] font-semibold">
              <button
                type="button"
                onClick={() => setViewMode('table')}
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full cursor-pointer transition-colors whitespace-nowrap ${
                  viewMode === 'table'
                    ? 'bg-light-primary text-white shadow-sm'
                    : 'text-light-on-surface-variant hover:text-light-on-surface dark:hover:text-dark-on-surface'
                }`}
              >
                <Icon name="table_rows" className="w-[14px] h-[14px]" aria-hidden="true" />
                جدول
              </button>
              <button
                type="button"
                onClick={() => setViewMode('pipeline')}
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full cursor-pointer transition-colors whitespace-nowrap ${
                  viewMode === 'pipeline'
                    ? 'bg-light-primary text-white shadow-sm'
                    : 'text-light-on-surface-variant hover:text-light-on-surface dark:hover:text-dark-on-surface'
                }`}
              >
                <Icon name="view_kanban" className="w-[14px] h-[14px]" aria-hidden="true" />
                قیف فروش
              </button>
            </div>
            <TableColumnCustomizer
              columns={[
                { key: 'date', label: 'تاریخ / سررسید' },
                { key: 'creditAmount', label: 'مانده باز' },
                { key: 'status', label: 'وضعیت' },
              ]}
              visibleMap={colPrefs}
              onToggleColumn={toggleCol}
              onResetDefaults={() => {
                const def = { date: true, creditAmount: true, status: true };
                setColPrefs(def);
                const all = loadStored<ColumnPreferenceMap>(STORAGE_KEYS.columnPrefs, {});
                saveStored(STORAGE_KEYS.columnPrefs, { ...all, invoices: def });
              }}
            />
            <MoreActionsMenu
              label="ابزارها"
              icon="more_horiz"
              ariaLabel="ابزارها و خروجی فاکتورها"
              items={[
                {
                  id: 'consolidated',
                  label: 'صورتحساب تجمیعی',
                  icon: 'summarize',
                  onClick: () => setConsolidatedOpen(true),
                },
                {
                  id: 'compare',
                  label: 'مقایسه ۲ فاکتور',
                  icon: 'compare',
                  onClick: () => setCompareModalOpen(true),
                },
                {
                  id: 'template',
                  label: 'تنظیمات قالب و شماره‌گذاری',
                  icon: 'tune',
                  onClick: onOpenInvoiceSettings,
                },
                {
                  id: 'csv',
                  label: 'خروجی CSV فاکتورها',
                  icon: 'download',
                  onClick: () =>
                    downloadCsvFile(
                      'billion-hesab-invoices.csv',
                      ['شماره فاکتور', 'نوع', 'طرف‌حساب', 'تاریخ', 'سررسید', 'ارز', 'مبلغ کل', 'مانده باز', 'وضعیت'],
                      filteredInvoices.map((inv) => [
                        inv.invoiceNumber,
                        INVOICE_TYPE_LABELS[inv.invoiceType],
                        inv.partyName,
                        inv.date,
                        inv.dueDate,
                        inv.currencyCode,
                        inv.amount,
                        inv.creditAmount,
                        inv.status,
                      ])
                    ),
                },
              ]}
              footer={
                <label className="flex flex-col gap-1 text-[11px] font-semibold text-light-on-surface-variant">
                  <span>حالت نمایش واحدهای کالا</span>
                  <select
                    aria-label="تغییر حالت ۱/۲/۳ واحدی فاکتور"
                    value={invoiceSettings.unitDisplayMode}
                    onChange={(e) => onChangeUnitDisplayMode(e.target.value as InvoiceUnitMode)}
                    className="w-full px-2 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant text-[11.5px] font-medium text-light-on-surface dark:text-dark-on-surface"
                  >
                    <option value="1_unit">۱ واحدی (وزن)</option>
                    <option value="2_units">۲ واحدی (وزن + کارتن)</option>
                    <option value="3_units">۳ واحدی (وزن + کارتن + بوبین)</option>
                  </select>
                </label>
              }
            />
            {onBulkImportInvoices && (
              <button
                type="button"
                disabled={!permissions.canIssueInvoice}
                onClick={() => setBulkExcelOpen(true)}
                className="bh-btn-secondary inline-flex items-center gap-1.5 min-h-[38px] md:min-h-[34px] px-3 rounded-xl text-[12px] font-semibold disabled:opacity-50 cursor-pointer whitespace-nowrap"
              >
                <Icon name="upload_file" className="w-[16px] h-[16px]" aria-hidden="true" />
                ورود اکسل / هلو
              </button>
            )}
            {onOpenVoiceAssistant && (
              <button
                type="button"
                onClick={() => onOpenVoiceAssistant('voice')}
                className="bh-btn-secondary inline-flex items-center gap-1.5 min-h-[38px] md:min-h-[34px] px-3 rounded-xl text-[12px] font-semibold cursor-pointer whitespace-nowrap"
              >
                <Icon name="mic" className="w-[16px] h-[16px] text-indigo-600 dark:text-indigo-400" aria-hidden="true" />
                دستیار صوتی فاکتور
              </button>
            )}
            <button
              type="button"
              disabled={!permissions.canIssueInvoice}
              onClick={() => resetComposerForm(true)}
              className="bh-btn-primary inline-flex items-center gap-1.5 min-h-[38px] md:min-h-[34px] px-4 rounded-xl text-[12px] font-bold cursor-pointer whitespace-nowrap"
            >
              <Icon name="add" className="w-[16px] h-[16px]" aria-hidden="true" />
              صدور فاکتور جدید
            </button>
          </div>
        </div>

        {savedDraft && !composerOpen && (
          <InvoiceDraftBanner
            draft={savedDraft}
            onRestore={handleRestoreSavedDraft}
            onDiscard={handleDiscardSavedDraft}
          />
        )}

        {/* Interactive AR Aging Breakdown Strip + Invoice Type Pills */}
        <InvoiceAgingStrip
          agingBreakdown={agingBreakdown}
          agingBucket={agingBucket}
          onSelectAgingBucket={setAgingBucket}
          invoiceTypes={INVOICE_TYPES}
          filterType={filterType}
          onSelectFilterType={setFilterType}
          currencyUnit={currencyUnit}
        />

        {/* Mobile Sticky Search & Filter Bar */}
        <div className="sm:hidden sticky top-[calc(var(--bh-header-height,56px)+var(--bh-header-top-gap,0px)+6px)] z-20 flex items-center gap-1.5 bg-light-surface-container-lowest/45 dark:bg-dark-surface-container-low/45 backdrop-blur-sm p-1.5 -mx-1 rounded-xl border border-light-outline-variant/60 dark:border-dark-outline-variant/60 shadow-sm">
          <div className="relative flex-1 min-w-0">
            <Icon name="search" className="w-[16px] h-[16px] text-light-on-surface-variant absolute top-1/2 -translate-y-1/2 start-2.5 pointer-events-none" aria-hidden="true" />
            <input
              type="text"
              value={tableQuickFilter}
              onChange={(e) => setTableQuickFilter(e.target.value)}
              aria-label="جستجوی سریع فاکتور"
              placeholder="جستجوی فاکتور یا مشتری..."
              className="w-full h-9 ps-8 pe-2.5 rounded-lg bg-light-surface-container-low/80 dark:bg-dark-surface-container/80 border border-light-outline-variant/70 dark:border-dark-outline-variant/70 text-[12px]"
            />
          </div>
          <button
            type="button"
            onClick={() => setMobileFiltersOpen((v) => !v)}
            aria-expanded={mobileFiltersOpen}
            className={`inline-flex items-center gap-1 px-2.5 h-9 rounded-lg text-[11.5px] font-semibold border shrink-0 cursor-pointer ${
              hasActiveFilters
                ? 'bg-light-primary/10 border-light-primary/40 text-light-primary dark:text-dark-primary'
                : 'bg-light-surface-container-low dark:bg-dark-surface-container border-light-outline-variant dark:border-dark-outline-variant'
            }`}
          >
            <Icon name="tune" className="w-[16px] h-[16px]" aria-hidden="true" />
            <span>فیلتر</span>
          </button>
          {hasActiveFilters && (
            <button
              type="button"
              onClick={resetAllTableFilters}
              aria-label="پاک‌سازی فیلترها"
              className="inline-flex items-center justify-center w-9 h-9 rounded-lg text-light-primary bg-light-primary/10 shrink-0 cursor-pointer"
            >
              <Icon name="close" className="w-[16px] h-[16px]" aria-hidden="true" />
            </button>
          )}
        </div>

        {/* Search, Scope, Status, Date Range, Sort & Saved Presets */}
        <div className={`${mobileFiltersOpen ? 'grid' : 'hidden sm:grid'} grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-2`}>
          <div className="sm:col-span-2 lg:col-span-4 flex gap-1.5 min-w-0">
            <select
              aria-label="دامنه جستجو"
              value={searchScope}
              onChange={(e) => setSearchScope(e.target.value as 'all' | 'partyName' | 'invoiceNumber')}
              className="px-2 py-1.5 rounded-lg bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant text-[11px] font-semibold shrink-0"
            >
              <option value="all">همه فیلدها</option>
              <option value="partyName">طرف‌حساب</option>
              <option value="invoiceNumber">شماره فاکتور</option>
            </select>
            <div className="relative flex-1 min-w-0">
              <Icon name="search" className="w-[17px] h-[17px] text-light-on-surface-variant absolute top-2 start-2.5" aria-hidden="true" />
              <input
                ref={searchInputRef}
                type="text"
                value={tableQuickFilter}
                onChange={(e) => setTableQuickFilter(e.target.value)}
                aria-label="جستجو در فاکتورها"
                placeholder="جستجو (کلید /) شماره فاکتور، مشتری، کد کالا..."
                className="w-full ps-8 pe-3 py-1.5 rounded-lg bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant text-[12px]"
              />
            </div>
          </div>

          <div className="lg:col-span-2">
            <select
              aria-label="وضعیت فاکتور"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="w-full px-2.5 py-1.5 rounded-lg bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant text-[12px]"
            >
              {INVOICE_STATUS_OPTIONS.map((st) => (
                <option key={st} value={st}>
                  {st === 'همه' ? 'همه وضعیت‌ها' : st}
                </option>
              ))}
            </select>
          </div>

          <div className="lg:col-span-2">
            <input
              type="text"
              dir="ltr"
              aria-label="از تاریخ شمسی"
              value={dateFrom}
              onChange={(e) => setDateFrom(e.target.value)}
              placeholder={`از تاریخ: ${normalizedFy}/01/01`}
              className="w-full px-2.5 py-1.5 rounded-lg bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant font-mono text-[11px]"
            />
          </div>

          <div className="lg:col-span-2">
            <input
              type="text"
              dir="ltr"
              aria-label="تا تاریخ شمسی"
              value={dateTo}
              onChange={(e) => setDateTo(e.target.value)}
              placeholder={`تا تاریخ: ${normalizedFy}/12/29`}
              className="w-full px-2.5 py-1.5 rounded-lg bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant font-mono text-[11px]"
            />
          </div>

          <div className="sm:col-span-2 lg:col-span-2">
            <select
              aria-label="مرتب‌سازی فاکتورها"
              value={`${sortField ?? 'date'}:${sortDir}`}
              onChange={(e) => {
                const [f, d] = e.target.value.split(':') as [InvoiceSortField, 'asc' | 'desc'];
                setSortField(f);
                setSortDir(d);
              }}
              className="w-full px-2 py-1.5 rounded-lg bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant text-[12px]"
            >
              <option value="date:desc">جدیدترین تاریخ</option>
              <option value="date:asc">قدیمی‌ترین تاریخ</option>
              <option value="grandTotal:desc">بیشترین مبلغ کل</option>
              <option value="creditAmount:desc">بیشترین مانده باز</option>
              <option value="partyName:asc">نام طرف‌حساب (الف-ی)</option>
              <option value="invoiceNumber:asc">شماره فاکتور</option>
            </select>
          </div>
        </div>

        {/* Scope Toggles + Saved Filter Presets + Reset */}
        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setOnlyNeedsAction((v) => !v)}
              className={`px-2.5 py-1 rounded-full border cursor-pointer font-semibold ${
                onlyNeedsAction
                  ? 'bg-light-error-container text-light-on-error-container border-light-primary'
                  : 'bg-light-surface-container-low dark:bg-dark-surface-container border-light-outline-variant dark:border-dark-outline-variant'
              }`}
            >
              نیازمند اقدام / معوق
            </button>
            <button
              type="button"
              onClick={() => setOnlyCreditOpen((v) => !v)}
              className={`px-2.5 py-1 rounded-full border cursor-pointer font-semibold ${
                onlyCreditOpen
                  ? 'bg-warning-container text-on-warning-container border-warning'
                  : 'bg-light-surface-container-low dark:bg-dark-surface-container border-light-outline-variant dark:border-dark-outline-variant'
              }`}
            >
              اعتباری / سررسید باز
            </button>
            <button
              type="button"
              onClick={() => setOnlyFx((v) => !v)}
              className={`px-2.5 py-1 rounded-full border cursor-pointer font-semibold ${
                onlyFx
                  ? 'bg-light-tertiary-container text-light-on-tertiary-container border-light-tertiary'
                  : 'bg-light-surface-container-low dark:bg-dark-surface-container border-light-outline-variant dark:border-dark-outline-variant'
              }`}
            >
              فاکتورهای ارزی (FX)
            </button>
            <button
              type="button"
              onClick={() => setOnlyReserved((v) => !v)}
              className={`px-2.5 py-1 rounded-full border cursor-pointer font-semibold ${
                onlyReserved
                  ? 'bg-indigo-600 text-white border-indigo-600'
                  : 'bg-light-surface-container-low dark:bg-dark-surface-container border-light-outline-variant dark:border-dark-outline-variant'
              }`}
            >
              صف رزرو موقت
            </button>

            <span className="text-light-outline mx-1">|</span>
            {savedPresets.map((preset) => (
              <span
                key={preset.id}
                className="inline-flex items-center rounded-full bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant hover:border-light-primary overflow-hidden"
              >
                <button
                  type="button"
                  onClick={() => applySavedPreset(preset)}
                  className="px-2.5 py-1 cursor-pointer hover:text-light-primary"
                >
                  ★ {preset.label}
                </button>
                <button
                  type="button"
                  aria-label={`حذف پیش‌تنظیم ${preset.label}`}
                  onClick={() => onSavePresets(savedPresets.filter((p) => p.id !== preset.id))}
                  className="pe-2 ps-0.5 py-1 text-light-on-surface-variant hover:text-rose-600 cursor-pointer text-[11px]"
                >
                  ×
                </button>
              </span>
            ))}
            {showPresetCreator ? (
              <div className="inline-flex items-center gap-1">
                <input
                  type="text"
                  value={newPresetLabel}
                  onChange={(e) => setNewPresetLabel(e.target.value)}
                  placeholder="نام پیش‌تنظیم..."
                  className="px-2 py-0.5 rounded border border-light-outline-variant bg-white dark:bg-dark-surface-container text-[11px]"
                />
                <button
                  type="button"
                  onClick={handleSaveCurrentPreset}
                  className="px-2 py-0.5 rounded bg-light-primary text-white font-semibold cursor-pointer"
                >
                  ذخیره
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setShowPresetCreator(true)}
                className="px-2 py-1 rounded-full text-light-tertiary dark:text-dark-tertiary hover:underline cursor-pointer"
              >
                + ذخیره فیلتر فعلی
              </button>
            )}
            <button
              type="button"
              onClick={() => setOnlyHighValue((v) => !v)}
              className={`px-2.5 py-1 rounded-full text-[11px] font-semibold cursor-pointer border transition-colors ${
                onlyHighValue
                  ? 'bg-indigo-600 text-white border-indigo-600'
                  : 'border-light-outline-variant text-light-on-surface-variant hover:border-light-primary'
              }`}
            >
              مبالغ بالا
            </button>
          </div>

          {hasActiveFilters && (
            <button
              type="button"
              onClick={() => {
                setOnlyHighValue(false);
                resetAllTableFilters();
              }}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-light-error-container text-light-on-error-container font-semibold cursor-pointer"
            >
              <Icon name="filter_alt_off" className="w-[14px] h-[14px]" />
              پاک کردن فیلترها
            </button>
          )}
        </div>

      </article>

      {/* Invoices View: Sales Pipeline Kanban OR Table + Adaptive Split-View Inspector */}
      {viewMode === 'pipeline' ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 items-start">
          <div className={inspectedInvoice ? 'lg:col-span-7 xl:col-span-8 min-w-0' : 'lg:col-span-12 min-w-0'}>
            <SalesPipelineBoard
              invoices={filteredInvoices}
              parties={parties}
              currencyUnit={currencyUnit}
              canMutate={permissions.canIssueInvoice}
              onSelectInvoice={(inv) => setInspectedInvoice(inv)}
              onConvertProformaToSale={onConvertProformaToSale}
              onUpdateInvoiceStatus={onUpdateInvoiceStatus}
              onOpenNewInvoice={() => setComposerOpen(true)}
            />
          </div>
          {inspectedInvoice && isDesktopLg && (
            <div className="lg:col-span-5 xl:col-span-4 min-w-0 lg:sticky lg:top-[calc(var(--bh-header-height,56px)+var(--bh-header-top-gap,0px)+14px)]">
              <InvoiceInspectorDrawer
                invoice={inspectedInvoice}
                currencyUnit={currencyUnit}
                permissions={permissions}
                currentRole={currentRole}
                onClose={() => setInspectedInvoice(null)}
                onPrintInvoice={onPrintInvoice}
                onPrintThermalInvoice={onPrintThermalInvoice}
                onSendToCustomer={onSendToCustomer}
                onOpenSummaryCard={(inv) => setSummaryCardTarget(inv)}
                onCreateCorrectiveInvoice={onCreateCorrectiveInvoice}
                onConvertProformaToSale={onConvertProformaToSale}
                onEditInvoice={onUpdateInvoice ? (inv) => { setInspectedInvoice(null); startEditInvoice(inv); } : undefined}
                onDeleteDraftInvoice={onDeleteDraftInvoice}
                onUpdateInvoiceStatus={onUpdateInvoiceStatus}
              />
            </div>
          )}
        </div>
      ) : (
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 items-start">
        <article
          className={`${
            inspectedInvoice ? 'lg:col-span-7 xl:col-span-8' : 'lg:col-span-12'
          } bg-light-surface-container-lowest/34 dark:bg-dark-surface-container-lowest/34 border border-light-outline-variant dark:border-dark-outline-variant rounded-2xl p-4 glass-bento min-w-0`}
        >
          {filteredInvoices.length === 0 ? (
            <EmptyState
              icon="receipt_long"
              title="فاکتوری با این فیلترها یافت نشد"
              description="عبارت جستجو، وضعیت تسویه یا بازه تاریخی را تغییر دهید یا یک فاکتور جدید ثبت کنید."
              actionLabel={hasActiveFilters ? 'پاک کردن فیلترها' : undefined}
              onAction={hasActiveFilters ? resetAllTableFilters : undefined}
              secondaryLabel={permissions.canIssueInvoice ? 'صدور فاکتور جدید' : undefined}
              onSecondaryAction={permissions.canIssueInvoice ? () => setComposerOpen(true) : undefined}
            />
          ) : (
            <>
            {/* Mobile Card View (<md) */}
            <div className="md:hidden space-y-2.5">
              {filteredInvoices.map((inv) => {
                const isSelected = selectedIdSet.has(inv.id);
                const isPinned = pinnedIdSet.has(inv.id);
                return (
                  <SwipeableActionCard
                    key={inv.id}
                    actions={[
                      {
                        id: 'inspect',
                        label: 'جزئیات',
                        icon: 'visibility',
                        tone: 'neutral',
                        onAction: () => setInspectedInvoice(inv),
                      },
                      ...(onPrintThermalInvoice
                        ? [
                            {
                              id: 'thermal',
                              label: 'فیش',
                              icon: 'receipt_long',
                              tone: 'primary' as const,
                              onAction: () => onPrintThermalInvoice(inv, 'thermal_80mm'),
                            },
                          ]
                        : []),
                    ]}
                  >
                  <div
                    className={`bh-mobile-card ${
                      inspectedInvoice?.id === inv.id ? 'border-light-primary/60 bg-light-primary/5 dark:bg-dark-primary-container/15' : ''
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-start gap-2 min-w-0">
                        <input
                          type="checkbox"
                          className="mt-1 w-4 h-4 shrink-0"
                          aria-label={`انتخاب فاکتور ${inv.invoiceNumber}`}
                          checked={isSelected}
                          onChange={() => toggleSelectOne(inv.id)}
                        />
                        <div className="min-w-0 flex flex-col items-start gap-0.5">
                          <div className="flex items-center gap-1.5 max-w-full">
                            <button
                              type="button"
                              onClick={() => setInspectedInvoice(inv)}
                              className="font-mono text-[12.5px] font-bold text-light-tertiary dark:text-dark-tertiary truncate cursor-pointer hover:underline"
                              dir="ltr"
                            >
                              {inv.invoiceNumber}
                            </button>
                            <TactileCopyButton value={inv.invoiceNumber} label="کپی شماره فاکتور" compact />
                          </div>
                          <div className="text-[11px] text-light-on-surface-variant dark:text-dark-on-surface-variant truncate tabular-nums">
                            {INVOICE_TYPE_LABELS[inv.invoiceType]} · {toPersianDigits(inv.date)}
                          </div>
                        </div>
                      </div>
                      <span
                        className={`shrink-0 px-2 py-0.5 rounded-full text-[11px] font-semibold ${
                          inv.status === 'تسویه شده' || inv.status === 'تایید شده'
                            ? 'bg-success-container text-on-success-container'
                            : inv.status === 'نیازمند اقدام' || inv.status === 'ابطال‌شده'
                            ? 'bg-light-error-container text-light-on-error-container'
                            : 'bg-warning-container text-on-warning-container'
                        }`}
                      >
                        {inv.status}
                      </span>
                    </div>
                    <div
                      onClick={() => setInspectedInvoice(inv)}
                      className="flex items-center justify-between gap-2 text-[12px] cursor-pointer"
                    >
                      <div className="min-w-0">
                        <div className="font-bold truncate">{inv.partyName}</div>
                        <div className="text-[11px] text-light-on-surface-variant truncate tabular-nums">
                          سررسید: {toPersianDigits(inv.dueDate)}
                        </div>
                      </div>
                      <div className="text-end shrink-0 tabular-nums sensitive-money">
                        <div className="font-bold text-[13px]">{formatMoney(inv.amount, currencyUnit)}</div>
                        <div className="text-[11px] text-light-on-surface-variant">
                          {inv.creditAmount > 0 ? `مانده: ${formatMoney(inv.creditAmount, currencyUnit)}` : 'تسویه کامل'}
                        </div>
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center justify-end gap-1.5 pt-2 border-t border-light-outline-variant/60 dark:border-dark-outline-variant/60">
                      <button
                        type="button"
                        onClick={() => onTogglePin(inv.id)}
                        aria-label={`سنجاق فاکتور ${inv.invoiceNumber}`}
                        className={`inline-flex items-center justify-center w-9 h-9 rounded-lg border cursor-pointer ${
                          isPinned
                            ? 'bg-amber-500/20 border-amber-500 text-amber-700 dark:text-amber-300'
                            : 'bg-light-surface-container-low dark:bg-dark-surface-container border-light-outline-variant'
                        }`}
                      >
                        <Icon name="push_pin" className="w-[16px] h-[16px]" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onPrintInvoice(inv)}
                        aria-label={`چاپ و PDF فاکتور ${inv.invoiceNumber}`}
                        className="inline-flex items-center justify-center w-9 h-9 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant cursor-pointer"
                      >
                        <Icon name="print" className="w-[17px] h-[17px]" />
                      </button>
                      {onPrintThermalInvoice && (
                        <button
                          type="button"
                          onClick={() => onPrintThermalInvoice(inv, 'thermal_80mm')}
                          aria-label={`چاپ فیش حرارتی فاکتور ${inv.invoiceNumber}`}
                          title="چاپ مستقیم فیش ۸۰/۵۸ میلی‌متری"
                          className="inline-flex items-center gap-1 px-2.5 h-9 rounded-lg bg-sky-600/12 text-sky-800 dark:text-sky-200 border border-sky-500/35 text-[11px] font-semibold cursor-pointer"
                        >
                          <Icon name="receipt_long" className="w-[15px] h-[15px]" />
                          <span>فیش</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => onSendToCustomer(inv)}
                        className="inline-flex items-center gap-1 px-3 h-9 rounded-lg bg-emerald-600/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30 text-[11.5px] font-semibold cursor-pointer"
                      >
                        <Icon name="send" className="w-[15px] h-[15px]" />
                        <span>ارسال</span>
                      </button>
                      {inv.invoiceType === 'proforma' && inv.status !== 'ابطال‌شده' && permissions.canIssueInvoice && (
                        <button
                          type="button"
                          onClick={() => onConvertProformaToSale(inv)}
                          className="inline-flex items-center gap-1 px-2.5 h-9 rounded-lg bg-indigo-600 text-white text-[11px] font-semibold cursor-pointer"
                        >
                          <span>تبدیل به فروش</span>
                        </button>
                      )}
                      {(inv.invoiceType === 'sale' || inv.invoiceType === 'purchase') &&
                        inv.status !== 'ابطال‌شده' &&
                        inv.status !== 'پیش‌نویس' &&
                        permissions.canIssueInvoice && (
                          <button
                            type="button"
                            onClick={() => startReturnFromInvoice(inv)}
                            className="inline-flex items-center gap-1 px-2.5 h-9 rounded-lg bg-rose-500/12 text-rose-700 dark:text-rose-300 border border-rose-500/35 text-[11px] font-semibold cursor-pointer"
                          >
                            <Icon name="assignment_return" className="w-[14px] h-[14px]" />
                            <span>برگشت</span>
                          </button>
                        )}
                      {inv.status !== 'ابطال‌شده' && permissions.canIssueInvoice && onUpdateInvoice && (
                        <button
                          type="button"
                          onClick={() => startEditInvoice(inv)}
                          className="inline-flex items-center gap-1 px-2.5 h-9 rounded-lg bg-sky-500/12 text-sky-800 dark:text-sky-200 border border-sky-500/35 text-[11px] font-semibold cursor-pointer"
                        >
                          <Icon name="edit" className="w-[14px] h-[14px]" />
                          <span>ویرایش</span>
                        </button>
                      )}
                      {inv.status !== 'تسویه شده' && inv.status !== 'ابطال‌شده' && inv.invoiceType !== 'proforma' && permissions.canIssueInvoice && (
                        <button
                          type="button"
                          onClick={() => {
                            setMixedSettleTarget(inv);
                            setMixCash(String(inv.creditAmount));
                            setMixBank('0');
                            setMixFxRate(String(inv.exchangeRate || 1));
                            setMixCheque('0');
                          }}
                          className="px-3 h-9 rounded-lg bg-light-primary text-white text-[11.5px] font-bold cursor-pointer"
                        >
                          تسویه
                        </button>
                      )}
                    </div>
                  </div>
                  </SwipeableActionCard>
                );
              })}
            </div>

            {/* Tablet & Desktop Table View (md+) */}
            <div
              className="hidden md:block overflow-x-auto overflow-y-auto max-h-[68vh] bh-table-sticky-head"
              onScroll={(e) => invoiceWindow.onScroll(e.currentTarget.scrollTop)}
            >
            <table className="w-full min-w-[640px] text-right border-collapse text-[12px]">
              <thead>
                <tr className="border-b border-light-outline-variant dark:border-dark-outline-variant text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  <th className="py-2 px-2">
                    <input
                      type="checkbox"
                      aria-label="انتخاب همه فاکتورها"
                      checked={selectedIds.length === filteredInvoices.length && filteredInvoices.length > 0}
                      onChange={toggleSelectAll}
                    />
                  </th>
                  <th className="py-2 px-2">
                    <button type="button" onClick={() => toggleSortField('invoiceNumber')} className="hover:text-light-primary cursor-pointer font-bold">
                      شماره / نوع
                    </button>
                  </th>
                  <th className="py-2 px-2">
                    <button type="button" onClick={() => toggleSortField('partyName')} className="hover:text-light-primary cursor-pointer font-bold">
                      طرف‌حساب
                    </button>
                  </th>
                  {colPrefs.date !== false && (
                    <th className="hidden lg:table-cell py-2 px-2">
                      <button type="button" onClick={() => toggleSortField('date')} className="hover:text-light-primary cursor-pointer font-bold">
                        تاریخ / سررسید
                      </button>
                    </th>
                  )}
                  <th className="py-2 px-2 text-end">
                    <button type="button" onClick={() => toggleSortField('grandTotal')} className="hover:text-light-primary cursor-pointer font-bold">
                      مبلغ کل
                    </button>
                  </th>
                  {colPrefs.creditAmount !== false && (
                    <th className="py-2 px-2 text-end">
                      <button type="button" onClick={() => toggleSortField('creditAmount')} className="hover:text-light-primary cursor-pointer font-bold">
                        مانده باز
                      </button>
                    </th>
                  )}
                  {colPrefs.status !== false && <th className="py-2 px-2 text-center">وضعیت</th>}
                  <th className="py-2 px-2 text-end bh-sticky-col-end">چاپ · PDF · ارسال</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-light-outline-variant dark:divide-dark-outline-variant">
                {invoiceWindow.paddingTop > 0 && (
                  <tr aria-hidden="true"><td colSpan={12} style={{ height: invoiceWindow.paddingTop }} /></tr>
                )}
                {invoiceWindow.visibleRows.map((inv, rawIdx) => {
                  const idx = invoiceWindow.startIndex + rawIdx;
                  return (
                  <tr
                    key={inv.id}
                    data-inv-row={idx}
                    onClick={() => setFocusedRowIdx(idx)}
                    onContextMenu={(e) => {
                      e.preventDefault();
                      setFocusedRowIdx(idx);
                      setContextMenu({ x: e.clientX, y: e.clientY, invoice: inv });
                    }}
                    className={`bh-pro-row ${
                      inspectedInvoice?.id === inv.id
                        ? 'bg-light-primary/5 dark:bg-dark-primary-container/15'
                        : ''
                    } ${
                      focusedRowIdx === idx
                        ? 'ring-2 ring-inset ring-light-primary/55 bg-light-primary/[0.04] dark:bg-dark-primary-container/20'
                        : ''
                    }`}
                  >
                    <td className="py-2.5 px-2">
                      <input
                        type="checkbox"
                        aria-label={`انتخاب فاکتور ${inv.invoiceNumber}`}
                        checked={selectedIdSet.has(inv.id)}
                        onChange={() => toggleSelectOne(inv.id)}
                      />
                    </td>
                    <td className="py-2.5 px-2">
                      <HoverPreviewAnchor
                        widthClass="w-[276px]"
                        content={
                          <div className="space-y-2">
                            <div className="flex items-center justify-between gap-2 pb-1.5 border-b border-light-outline-variant/60 dark:border-dark-outline-variant/60">
                              <span className="font-mono font-bold text-[12px] text-light-tertiary dark:text-dark-tertiary" dir="ltr">
                                {inv.invoiceNumber}
                              </span>
                              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-light-surface-container dark:bg-dark-surface-container-high text-light-on-surface dark:text-dark-on-surface">
                                {inv.status}
                              </span>
                            </div>
                            <div className="grid grid-cols-2 gap-x-3 gap-y-1 text-[11px]">
                              <span className="text-light-on-surface-variant dark:text-dark-on-surface-variant">طرف‌حساب:</span>
                              <span className="font-semibold truncate">{inv.partyName}</span>
                              <span className="text-light-on-surface-variant dark:text-dark-on-surface-variant">تعداد اقلام:</span>
                              <span className="font-semibold tabular-nums">{toPersianDigits(inv.items?.length ?? 0)} ردیف</span>
                              <span className="text-light-on-surface-variant dark:text-dark-on-surface-variant">جمع کل:</span>
                              <span className="font-bold tabular-nums">{formatMoney(inv.amount, currencyUnit)}</span>
                              <span className="text-light-on-surface-variant dark:text-dark-on-surface-variant">مانده:</span>
                              <span className={`font-bold tabular-nums ${inv.creditAmount > 0 ? 'text-rose-600 dark:text-rose-300' : 'text-emerald-600 dark:text-emerald-300'}`}>
                                {inv.creditAmount > 0 ? formatMoney(inv.creditAmount, currencyUnit) : 'تسویه شده'}
                              </span>
                              <span className="text-light-on-surface-variant dark:text-dark-on-surface-variant">سررسید:</span>
                              <span className="tabular-nums">{inv.dueDate ? toPersianDigits(inv.dueDate) : '—'}</span>
                            </div>
                          </div>
                        }
                      >
                        <div className="text-right">
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => setInspectedInvoice(inv)}
                              className="font-mono font-bold text-light-tertiary dark:text-dark-tertiary hover:underline cursor-pointer"
                              dir="ltr"
                            >
                              {inv.invoiceNumber}
                            </button>
                            <TactileCopyButton value={inv.invoiceNumber} label="کپی شماره فاکتور" compact />
                          </div>
                          <div className="text-[11px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
                            {INVOICE_TYPE_LABELS[inv.invoiceType]}
                          </div>
                        </div>
                      </HoverPreviewAnchor>
                    </td>
                    <td className="py-2.5 px-2">
                      <HoverPreviewAnchor
                        widthClass="w-[260px]"
                        content={
                          <div className="space-y-1.5">
                            <div className="font-bold text-[12px] text-light-on-surface dark:text-dark-on-surface truncate">
                              {inv.partyName}
                            </div>
                            <div className="flex items-center justify-between text-[11px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
                              <span>انبار: {inv.warehouse || 'اصلی'}</span>
                              <span>{INVOICE_TYPE_LABELS[inv.invoiceType]}</span>
                            </div>
                            <div className="pt-1 border-t border-light-outline-variant/60 dark:border-dark-outline-variant/60 flex items-center justify-between text-[11px]">
                              <span className="text-light-on-surface-variant dark:text-dark-on-surface-variant">تاریخ صدور:</span>
                              <span className="font-semibold tabular-nums">{toPersianDigits(inv.date)}</span>
                            </div>
                          </div>
                        }
                      >
                        <div className="font-semibold">{inv.partyName}</div>
                        <div className="text-[11px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
                          {inv.warehouse}
                        </div>
                      </HoverPreviewAnchor>
                    </td>
                    {colPrefs.date !== false && (
                      <td className="hidden lg:table-cell py-2.5 px-2 tabular-nums">
                        <div>{toPersianDigits(inv.date)}</div>
                        <div className="text-[11px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
                          سررسید: {toPersianDigits(inv.dueDate)}
                        </div>
                      </td>
                    )}
                    <td className="py-2.5 px-2 text-end tabular-nums sensitive-money">
                      <div className="font-bold">{formatMoney(inv.amount, currencyUnit)}</div>
                      {inv.currencyCode !== 'IRR' && (
                        <div className="text-[10.5px] font-mono text-light-tertiary dark:text-dark-tertiary" dir="ltr">
                          {inv.foreignAmount} {inv.currencyCode}
                        </div>
                      )}
                    </td>
                    {colPrefs.creditAmount !== false && (
                      <td className="py-2.5 px-2 text-end tabular-nums sensitive-money">
                        {inv.creditAmount > 0 ? formatMoney(inv.creditAmount, currencyUnit) : 'تسویه'}
                      </td>
                    )}
                    {colPrefs.status !== false && (
                      <td className="py-2.5 px-2 text-center">
                        <span
                          className={`inline-flex px-2 py-0.5 rounded-full text-[11px] font-semibold ${
                            inv.status === 'تسویه شده' || inv.status === 'تایید شده'
                              ? 'bg-success-container text-on-success-container'
                              : inv.status === 'نیازمند اقدام' || inv.status === 'ابطال‌شده'
                              ? 'bg-light-error-container text-light-on-error-container'
                              : 'bg-warning-container text-on-warning-container'
                          }`}
                        >
                          {inv.status}
                        </span>
                      </td>
                    )}
                    <td className="py-2.5 px-2 text-end bh-sticky-col-end">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => onTogglePin(inv.id)}
                          title="سنجاق به بالای فهرست"
                          aria-label={`سنجاق فاکتور ${inv.invoiceNumber}`}
                          className={`inline-flex items-center justify-center min-h-[32px] min-w-[32px] p-1.5 rounded-lg border cursor-pointer ${
                            pinnedIdSet.has(inv.id)
                              ? 'bg-amber-500/20 border-amber-500 text-amber-700 dark:text-amber-300'
                              : 'bg-light-surface-container-low dark:bg-dark-surface-container border-light-outline-variant'
                          }`}
                        >
                          <Icon name="push_pin" className="w-[15px] h-[15px]" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onPrintInvoice(inv)}
                          title="پیش‌نمایش چاپ و دانلود PDF"
                          aria-label={`چاپ و PDF فاکتور ${inv.invoiceNumber}`}
                          className="inline-flex items-center justify-center min-h-[32px] min-w-[32px] p-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant hover:border-light-primary cursor-pointer"
                        >
                          <Icon name="print" className="w-[16px] h-[16px]" />
                        </button>
                        {onPrintThermalInvoice && (
                          <button
                            type="button"
                            onClick={() => onPrintThermalInvoice(inv, 'thermal_80mm')}
                            title="چاپ مستقیم فیش حرارتی ۸۰ و ۵۸ میلی‌متری"
                            aria-label={`چاپ فیش فاکتور ${inv.invoiceNumber}`}
                            className="inline-flex items-center justify-center min-h-[32px] min-w-[32px] p-1.5 rounded-lg bg-sky-600/12 text-sky-800 dark:text-sky-200 border border-sky-500/35 hover:bg-sky-600 hover:text-white cursor-pointer"
                          >
                            <Icon name="receipt_long" className="w-[16px] h-[16px]" />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => onSendToCustomer(inv)}
                          title="ارسال به مشتری (واتساپ، تلگرام، بله، روبیکا، ایمیل، لینک)"
                          aria-label={`ارسال به مشتری ${inv.invoiceNumber}`}
                          className="inline-flex items-center gap-1 min-h-[32px] px-2 py-1 rounded-lg bg-emerald-600/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30 hover:bg-emerald-600 hover:text-white text-[11px] font-semibold cursor-pointer whitespace-nowrap"
                        >
                          <Icon name="send" className="w-[14px] h-[14px]" />
                          <span>ارسال</span>
                        </button>
                        {inv.invoiceType === 'proforma' && inv.status !== 'ابطال‌شده' && permissions.canIssueInvoice && (
                          <button
                            type="button"
                            onClick={() => onConvertProformaToSale(inv)}
                            className="min-h-[32px] px-2 py-1 rounded-lg bg-indigo-600 text-white text-[11px] font-semibold cursor-pointer whitespace-nowrap"
                          >
                            تبدیل به فروش
                          </button>
                        )}
                        {(inv.invoiceType === 'sale' || inv.invoiceType === 'purchase') &&
                          inv.status !== 'ابطال‌شده' &&
                          inv.status !== 'پیش‌نویس' &&
                          permissions.canIssueInvoice && (
                            <button
                              type="button"
                              onClick={() => startReturnFromInvoice(inv)}
                              title={inv.invoiceType === 'purchase' ? 'ثبت برگشت از خرید' : 'ثبت برگشت از فروش'}
                              aria-label={`برگشت از فاکتور ${inv.invoiceNumber}`}
                              className="inline-flex items-center justify-center min-h-[32px] min-w-[32px] p-1.5 rounded-lg bg-rose-500/10 text-rose-700 dark:text-rose-300 border border-rose-500/30 hover:bg-rose-600 hover:text-white cursor-pointer"
                            >
                              <Icon name="assignment_return" className="w-[15px] h-[15px]" />
                            </button>
                          )}
                        {inv.status !== 'ابطال‌شده' && permissions.canIssueInvoice && onUpdateInvoice && (
                          <button
                            type="button"
                            onClick={() => startEditInvoice(inv)}
                            title={
                              inv.status === 'پیش‌نویس' || inv.invoiceType === 'proforma'
                                ? 'ویرایش پیش‌نویس / پیش‌فاکتور'
                                : 'ویرایش و بازصدور فاکتور'
                            }
                            aria-label={`ویرایش فاکتور ${inv.invoiceNumber}`}
                            className="inline-flex items-center justify-center min-h-[32px] min-w-[32px] p-1.5 rounded-lg bg-sky-500/10 text-sky-800 dark:text-sky-200 border border-sky-500/30 hover:bg-sky-600 hover:text-white cursor-pointer"
                          >
                            <Icon name="edit" className="w-[15px] h-[15px]" />
                          </button>
                        )}
                        {inv.status !== 'تسویه شده' && inv.status !== 'ابطال‌شده' && inv.invoiceType !== 'proforma' && permissions.canIssueInvoice && (
                          <button
                            type="button"
                            onClick={() => {
                              setMixedSettleTarget(inv);
                              setMixCash(String(inv.creditAmount));
                              setMixBank('0');
                              setMixFxRate(String(inv.exchangeRate || 1));
                              setMixCheque('0');
                            }}
                            title="تسویه ترکیبی نقد، بانک/POS و چک (F9)"
                            className="min-h-[32px] px-2 py-1 rounded-lg bg-light-primary/10 text-light-primary dark:text-dark-primary text-[11px] font-semibold hover:bg-light-primary hover:text-white cursor-pointer whitespace-nowrap"
                          >
                            تسویه (F9)
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                  );
                })}
                {invoiceWindow.paddingBottom > 0 && (
                  <tr aria-hidden="true"><td colSpan={12} style={{ height: invoiceWindow.paddingBottom }} /></tr>
                )}
              </tbody>
            </table>
            </div>
            </>
          )}
          <LiveTableTotalsBar
            count={filteredInvoices.length}
            selectedCount={selectedIds.length}
            currencyUnit={currencyUnit}
            metrics={[
              {
                label: 'جمع کل مبلغ',
                valueIrr: filteredInvoices.reduce((s, i) => s + i.amount, 0),
              },
              {
                label: 'جمع مانده باز',
                valueIrr: totalOpenAmount,
                tone: 'danger',
              },
            ]}
          />
        </article>

        {/* Inspector Drawer Card (Side-by-side Split View on lg+/xl) */}
        {inspectedInvoice && isDesktopLg && (
          <div className="lg:col-span-5 xl:col-span-4 min-w-0 lg:sticky lg:top-[calc(var(--bh-header-height,56px)+var(--bh-header-top-gap,0px)+14px)]">
            <InvoiceInspectorDrawer
              invoice={inspectedInvoice}
              currencyUnit={currencyUnit}
              permissions={permissions}
              currentRole={currentRole}
              onClose={() => setInspectedInvoice(null)}
              onPrintInvoice={onPrintInvoice}
              onPrintThermalInvoice={onPrintThermalInvoice}
              onSendToCustomer={onSendToCustomer}
              onOpenSummaryCard={(inv) => setSummaryCardTarget(inv)}
              onCreateCorrectiveInvoice={onCreateCorrectiveInvoice}
              onCreateReturnInvoice={(inv) => { setInspectedInvoice(null); startReturnFromInvoice(inv); }}
              onConvertProformaToSale={onConvertProformaToSale}
              onEditInvoice={onUpdateInvoice ? (inv) => { setInspectedInvoice(null); startEditInvoice(inv); } : undefined}
              onDeleteDraftInvoice={onDeleteDraftInvoice}
              onUpdateInvoiceStatus={onUpdateInvoiceStatus}
            />
          </div>
        )}
      </div>
      )}

      {/* Mobile / Tablet Overlay Inspector Sheet (< lg) — opens instantly without scrolling */}
      {!isDesktopLg && (
        <MobileBottomSheet
          open={Boolean(inspectedInvoice)}
          onClose={() => setInspectedInvoice(null)}
          ariaLabel={inspectedInvoice ? `جزئیات فاکتور ${inspectedInvoice.invoiceNumber}` : 'جزئیات فاکتور'}
          maxWidthClass="max-w-lg"
        >
          {inspectedInvoice && (
            <InvoiceInspectorDrawer
              embedded
              invoice={inspectedInvoice}
              currencyUnit={currencyUnit}
              permissions={permissions}
              currentRole={currentRole}
              onClose={() => setInspectedInvoice(null)}
              onPrintInvoice={onPrintInvoice}
              onPrintThermalInvoice={onPrintThermalInvoice}
              onSendToCustomer={onSendToCustomer}
              onOpenSummaryCard={(inv) => setSummaryCardTarget(inv)}
              onCreateCorrectiveInvoice={onCreateCorrectiveInvoice}
              onCreateReturnInvoice={(inv) => { setInspectedInvoice(null); startReturnFromInvoice(inv); }}
              onConvertProformaToSale={onConvertProformaToSale}
              onEditInvoice={onUpdateInvoice ? (inv) => { setInspectedInvoice(null); startEditInvoice(inv); } : undefined}
              onDeleteDraftInvoice={onDeleteDraftInvoice}
              onUpdateInvoiceStatus={onUpdateInvoiceStatus}
            />
          )}
        </MobileBottomSheet>
      )}

      {contextMenu && (
        <ContextMenuPortal
          x={contextMenu.x}
          y={contextMenu.y}
          title={`فاکتور ${contextMenu.invoice.invoiceNumber}`}
          onClose={() => setContextMenu(null)}
          items={[
            {
              id: 'inspect',
              label: 'مشاهده جزئیات و یادداشت‌ها',
              icon: 'visibility',
              tone: 'primary',
              onClick: () => setInspectedInvoice(contextMenu.invoice),
            },
            {
              id: 'summary',
              label: 'کارت خلاصه قابل اشتراک',
              icon: 'share',
              onClick: () => setSummaryCardTarget(contextMenu.invoice),
            },
            {
              id: 'print',
              label: 'چاپ و PDF',
              icon: 'print',
              onClick: () => onPrintInvoice(contextMenu.invoice),
            },
            {
              id: 'send',
              label: 'ارسال به مشتری',
              icon: 'send',
              tone: 'success',
              onClick: () => onSendToCustomer(contextMenu.invoice),
            },
            {
              id: 'copy',
              label: 'کپی شماره فاکتور',
              icon: 'content_copy',
              onClick: () => {
                void navigator.clipboard?.writeText(contextMenu.invoice.invoiceNumber);
                _onNotify?.('شماره فاکتور کپی شد.');
              },
            },
            ...(contextMenu.invoice.status !== 'تسویه شده' &&
            contextMenu.invoice.status !== 'ابطال‌شده' &&
            contextMenu.invoice.invoiceType !== 'proforma' &&
            contextMenu.invoice.status !== 'پیش‌نویس' &&
            permissions.canIssueInvoice
              ? [
                  {
                    id: 'settle',
                    label: 'ثبت تسویه نقدی',
                    icon: 'check',
                    tone: 'success' as const,
                    onClick: () => onUpdateInvoiceStatus(contextMenu.invoice.id, 'تسویه شده'),
                  },
                ]
              : []),
            ...(contextMenu.invoice.status !== 'ابطال‌شده' &&
            permissions.canIssueInvoice &&
            onUpdateInvoice
              ? [
                  {
                    id: 'edit_invoice',
                    label:
                      contextMenu.invoice.status === 'پیش‌نویس' ||
                      contextMenu.invoice.invoiceType === 'proforma'
                        ? 'ویرایش پیش‌نویس / پیش‌فاکتور'
                        : 'ویرایش و بازصدور فاکتور',
                    icon: 'edit',
                    onClick: () => startEditInvoice(contextMenu.invoice),
                  },
                ]
              : []),
            ...(contextMenu.invoice.invoiceType === 'sale' &&
            contextMenu.invoice.status !== 'ابطال‌شده' &&
            permissions.canIssueInvoice
              ? [
                  {
                    id: 'corrective',
                    label: 'صدور فاکتور اصلاحی',
                    icon: 'edit_document',
                    onClick: () => onCreateCorrectiveInvoice(contextMenu.invoice),
                  },
                ]
              : []),
            ...((contextMenu.invoice.invoiceType === 'sale' || contextMenu.invoice.invoiceType === 'purchase') &&
            contextMenu.invoice.status !== 'ابطال‌شده' &&
            contextMenu.invoice.status !== 'پیش‌نویس' &&
            permissions.canIssueInvoice
              ? [
                  {
                    id: 'return_from_invoice',
                    label: contextMenu.invoice.invoiceType === 'purchase' ? 'ثبت برگشت از خرید' : 'ثبت برگشت از فروش',
                    icon: 'assignment_return',
                    tone: 'danger' as const,
                    onClick: () => startReturnFromInvoice(contextMenu.invoice),
                  },
                ]
              : []),
            ...((contextMenu.invoice.status === 'پیش‌نویس' || contextMenu.invoice.invoiceType === 'proforma') &&
            contextMenu.invoice.status !== 'ابطال‌شده' &&
            permissions.canIssueInvoice &&
            onDeleteDraftInvoice
              ? [
                  {
                    id: 'delete_draft',
                    label: 'حذف پیش‌نویس / پیش‌فاکتور',
                    icon: 'delete',
                    tone: 'danger' as const,
                    onClick: () => onDeleteDraftInvoice(contextMenu.invoice),
                  },
                ]
              : contextMenu.invoice.status !== 'ابطال‌شده' && permissions.canIssueInvoice
                ? [
                    {
                      id: 'void_inspect',
                      label: 'باز کردن جزئیات برای ابطال اتمی',
                      icon: 'warning',
                      tone: 'danger' as const,
                      onClick: () => setInspectedInvoice(contextMenu.invoice),
                    },
                  ]
                : []),
          ]}
        />
      )}

      <InvoiceSummaryCardModal
        invoice={summaryCardTarget}
        currencyUnit={currencyUnit}
        onClose={() => setSummaryCardTarget(null)}
        onPrint={onPrintInvoice}
        onNotify={(msg) => _onNotify?.(msg)}
      />

      {/* Floating Contextual Multi-Select Action Toolbar */}
      {selectedIds.length > 0 && (
        <div
          role="toolbar"
          aria-label="اقدامات گروهی فاکتورهای انتخاب‌شده"
          className="no-print fixed bottom-[calc(var(--bh-dock-height,54px)+var(--bh-dock-bottom-gap,10px)+14px+env(safe-area-inset-bottom,0px))] lg:bottom-6 left-1/2 -translate-x-1/2 z-[75] max-w-[calc(100vw-1.5rem)] bh-float-bar-in"
        >
          <div className="flex flex-wrap items-center justify-center gap-2 rounded-2xl bg-slate-900/94 dark:bg-slate-950/94 text-white backdrop-blur-xl border border-white/15 shadow-2xl px-3.5 py-2.5 text-[11.5px]">
            <div className="flex items-center gap-2 pe-1">
              <span className="inline-flex items-center justify-center min-w-[22px] h-5 px-1.5 rounded-full bg-indigo-500 text-white text-[11px] font-bold tabular-nums">
                {toPersianDigits(selectedIds.length)}
              </span>
              <span className="font-bold whitespace-nowrap">انتخاب‌شده</span>
              <span className="text-white/35 hidden sm:inline">·</span>
              <span className="hidden sm:inline font-semibold text-emerald-300 tabular-nums sensitive-money whitespace-nowrap">
                {formatMoney(
                  filteredInvoices
                    .filter((i) => selectedIds.includes(i.id))
                    .reduce((s, i) => s + i.amount, 0),
                  currencyUnit
                )}
              </span>
            </div>
            <div className="flex items-center gap-1.5 flex-wrap">
              <button
                type="button"
                onClick={() => {
                  onBulkUpdateStatus(selectedIds, 'ارسال شده');
                  setSelectedIds([]);
                }}
                className="min-h-[34px] px-2.5 rounded-xl bg-sky-500/90 hover:bg-sky-500 text-white font-bold cursor-pointer whitespace-nowrap"
              >
                ارسال‌شده
              </button>
              <button
                type="button"
                onClick={() => {
                  onBulkUpdateStatus(selectedIds, 'تسویه شده');
                  setSelectedIds([]);
                }}
                className="min-h-[34px] px-2.5 rounded-xl bg-emerald-500/90 hover:bg-emerald-500 text-white font-bold cursor-pointer whitespace-nowrap"
              >
                تسویه گروهی
              </button>
              <button
                type="button"
                onClick={() => {
                  const first = filteredInvoices.find((i) => selectedIds.includes(i.id));
                  if (first) onPrintInvoice(first);
                }}
                className="min-h-[34px] px-2.5 rounded-xl bg-white/12 hover:bg-white/22 text-white font-semibold cursor-pointer inline-flex items-center gap-1 whitespace-nowrap"
              >
                <Icon name="print" className="w-[14px] h-[14px]" aria-hidden="true" />
                چاپ
              </button>
              <button
                type="button"
                onClick={() => setSelectedIds([])}
                aria-label="لغو انتخاب"
                className="min-h-[34px] min-w-[34px] rounded-xl bg-white/10 hover:bg-rose-500/80 text-white inline-flex items-center justify-center cursor-pointer"
              >
                <Icon name="close" className="w-[15px] h-[15px]" aria-hidden="true" />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* New Invoice Composer Modal */}
      <AnimatePresence>
      {composerOpen && (
        <ModalPortal>
        <motion.div
          key="invoice-composer-backdrop"
          className={`fixed inset-0 z-[90] flex ${composerZenMode ? 'items-center justify-center p-0' : 'items-end sm:items-center justify-center p-0 sm:p-4'} bg-slate-950/55 backdrop-blur-sm`}
          role="dialog"
          aria-modal="true"
          aria-label="صدور فاکتور جدید"
          initial={motionAllowed ? { opacity: 0 } : false}
          animate={{ opacity: 1 }}
          exit={motionAllowed ? { opacity: 0 } : undefined}
          transition={BH_TRANSITION_FAST}
          onClick={() => {
            const hasDraftItems = draftLines.some((l) => l.productName.trim().length > 0);
            if ((newPartyName.trim() || hasDraftItems) && !confirmDiscardComposer) {
              setConfirmDiscardComposer(true);
            } else {
              setConfirmDiscardComposer(false);
              setComposerOpen(false);
            }
          }}
        >
          <motion.form
            initial={motionAllowed ? { opacity: 0, scale: 0.97, y: 14 } : false}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={motionAllowed ? { opacity: 0, scale: 0.97, y: 10 } : undefined}
            transition={BH_SPRING_SOFT}
            onSubmit={handleCreateInvoice}
            onKeyDown={(e) => {
              if ((e.altKey || e.ctrlKey || e.metaKey) && e.key === 'Enter') {
                e.preventDefault();
                submitInvoiceRecord(false, e.altKey);
              } else if (e.altKey && e.key.toLowerCase() === 's') {
                e.preventDefault();
                submitInvoiceRecord(false, false);
              } else if (
                e.key === 'Enter' &&
                !(e.target instanceof HTMLTextAreaElement) &&
                !(e.target instanceof HTMLButtonElement) &&
                (e.target as HTMLElement).getAttribute('placeholder')?.includes('بارکد') !== true
              ) {
                e.preventDefault();
                const focusables = Array.from(
                  e.currentTarget.querySelectorAll<HTMLElement>('input, select, textarea, button[type="submit"]')
                ).filter((el) => !el.hasAttribute('disabled'));
                const idx = focusables.indexOf(e.target as HTMLElement);
                if (idx >= 0 && idx < focusables.length - 1) focusables[idx + 1].focus();
              }
            }}
            onClick={(e) => e.stopPropagation()}
            className={`w-full ${composerZenMode ? 'max-w-6xl h-[96dvh] rounded-xl' : 'max-w-4xl max-h-[92dvh] rounded-t-3xl sm:rounded-2xl'} bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant shadow-2xl p-4 pb-[calc(1rem+env(safe-area-inset-bottom,0px))] sm:p-5 flex flex-col gap-3 overflow-y-auto`}
          >
            {!composerZenMode && (
              <div className="sm:hidden w-10 h-1 rounded-full bg-light-outline-variant mx-auto shrink-0" aria-hidden="true" />
            )}
            <div className="flex items-center justify-between border-b border-light-outline-variant dark:border-dark-outline-variant pb-2.5">
              <div>
                <h2 className="font-title text-[16px] font-bold">
                  {editingInvoice
                    ? `ویرایش فاکتور ${editingInvoice.invoiceNumber}`
                    : 'صدور فاکتور چندسطری / پیش‌فاکتور'}
                </h2>
                <span className="text-[11px] text-light-on-surface-variant">
                  بزرگنمایی: <kbd dir="ltr" className="font-mono">Alt+Z</kbd> · ذخیره: <kbd dir="ltr" className="font-mono">Alt+S</kbd> · ثبت و بعدی: <kbd dir="ltr" className="font-mono">Alt+Enter</kbd>
                </span>
              </div>
              <div className="flex items-center gap-1.5">
                {onOpenVoiceAssistant && (
                  <button
                    type="button"
                    onClick={() => {
                      setComposerOpen(false);
                      onOpenVoiceAssistant('voice');
                    }}
                    className="bh-btn-secondary inline-flex items-center gap-1 min-h-[30px] px-2.5 rounded-xl text-[11px] font-semibold cursor-pointer whitespace-nowrap"
                  >
                    <Icon name="mic" className="w-[14px] h-[14px] text-indigo-600 dark:text-indigo-400" />
                    <span>تکمیل صوتی فاکتور</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setComposerZenMode((v) => !v)}
                  title="حالت تمام‌صفحه فرم (Alt+Z)"
                  className="p-1 rounded-full hover:bg-light-surface-container cursor-pointer"
                >
                  <Icon name={composerZenMode ? 'fullscreen_exit' : 'fullscreen'} className="w-[18px] h-[18px]" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const hasDraftItems = draftLines.some((l) => l.productName.trim().length > 0);
                    if ((newPartyName.trim() || hasDraftItems) && !confirmDiscardComposer) {
                      setConfirmDiscardComposer(true);
                    } else {
                      setConfirmDiscardComposer(false);
                      setComposerOpen(false);
                    }
                  }}
                  aria-label="بستن فرم فاکتور"
                  className="w-9 h-9 sm:w-8 sm:h-8 inline-flex items-center justify-center rounded-full hover:bg-light-surface-container cursor-pointer"
                >
                  <Icon name="close" className="" />
                </button>
              </div>
            </div>

            {confirmDiscardComposer && (
              <div className="p-2.5 rounded-xl bg-amber-500/15 border border-amber-500/40 flex flex-wrap items-center justify-between gap-2 text-[11.5px]">
                <span className="font-bold">پیش‌نویس فاکتور ذخیره خودکار شده است. چه اقدامی انجام شود؟</span>
                <div className="flex flex-wrap gap-1.5">
                  <button type="button" onClick={() => setConfirmDiscardComposer(false)} className="min-h-[34px] px-2.5 py-1 rounded-lg bg-light-surface-container cursor-pointer">
                    ادامه ویرایش
                  </button>
                  <button type="button" onClick={() => { setConfirmDiscardComposer(false); setComposerOpen(false); }} className="min-h-[34px] px-2.5 py-1 rounded-lg bg-amber-600 text-white font-semibold cursor-pointer">
                    بستن و نگه‌داری پیش‌نویس
                  </button>
                  <HoldToConfirmButton
                    label="حذف پیش‌نویس و بستن"
                    holdLabel="در حال حذف..."
                    tone="danger"
                    icon="delete"
                    className="min-h-[34px] px-2.5 py-1 text-[11.5px]"
                    onConfirm={() => {
                      handleDiscardSavedDraft();
                      setConfirmDiscardComposer(false);
                      setComposerOpen(false);
                    }}
                  />
                </div>
              </div>
            )}

            {formError && (
              <div className="animate-shake p-2.5 rounded-lg bg-light-error-container text-light-on-error-container text-[12px] font-semibold">
                {formError}
              </div>
            )}

            {/* Quick Barcode / SKU Lookup Bar + Inline Gemini Vision OCR */}
            <div className="flex flex-wrap items-center gap-2 p-2.5 rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant text-[12px]">
              <Icon name="qr_code_scanner" className="w-[18px] h-[18px] text-light-tertiary" />
              <input
                type="text"
                value={barcodeInput}
                onChange={(e) => setBarcodeInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    applyBarcodeOrProduct(barcodeInput);
                  }
                }}
                placeholder="اسکن بارکد یا تایپ کد SKU کالا (مثلاً YRN-402) و Enter..."
                className="flex-1 min-w-[180px] bg-transparent outline-none"
              />
              <button
                type="button"
                onClick={() => applyBarcodeOrProduct(barcodeInput)}
                className="px-2.5 py-1 rounded-lg bg-light-tertiary text-white text-[11px] font-semibold cursor-pointer"
              >
                انتخاب کالا
              </button>
              <label className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-indigo-600 text-white text-[11px] font-semibold cursor-pointer">
                <Icon name="document_scanner" className="w-[14px] h-[14px]" />
                <span>{ocrInlineLoading ? 'در حال OCR...' : 'اسکن تصویر فاکتور (OCR)'}</span>
                <input
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={async (e) => {
                    const file = e.target.files?.[0];
                    if (!file) return;
                    setOcrInlineLoading(true);
                    setOcrInlineStatus('در حال استخراج اطلاعات با Gemini Vision...');
                    const reader = new FileReader();
                    reader.onload = async () => {
                      try {
                        const resp = await aiFetch('/api/ai/vision-scan', {
                          method: 'POST',
                          headers: { 'Content-Type': 'application/json' },
                          body: JSON.stringify({
                            imageBase64: reader.result,
                            mimeType: file.type || 'image/jpeg',
                            note: 'فاکتور فروش یا خرید',
                          }),
                        });
                        const data = (await resp.json().catch(() => ({}))) as {
                          ok?: boolean;
                          error?: string;
                          extracted?: {
                            partyName?: string;
                            productOrDescription?: string;
                            quantity?: number;
                            unitPriceIrr?: number;
                          };
                        };
                        if (data.ok && data.extracted) {
                          if (data.extracted.partyName) setNewPartyName(data.extracted.partyName);
                          setDraftLines((prev) =>
                            prev.map((l, idx) =>
                              idx === 0
                                ? {
                                    ...l,
                                    productName: data.extracted!.productOrDescription || l.productName,
                                    qty: data.extracted!.quantity ? String(data.extracted!.quantity) : l.qty,
                                    unitPrice: data.extracted!.unitPriceIrr ? String(data.extracted!.unitPriceIrr) : l.unitPrice,
                                  }
                                : l
                            )
                          );
                          setOcrInlineStatus('اطلاعات فاکتور از تصویر با موفقیت پر شد.');
                        } else {
                          setOcrInlineStatus(data.error || 'خطا در تحلیل تصویر OCR');
                        }
                      } catch (err) {
                        const errMsg = err instanceof Error && err.message ? err.message : '';
                        setOcrInlineStatus(errMsg || 'سرویس OCR در دسترس نیست.');
                      } finally {
                        setOcrInlineLoading(false);
                      }
                    };
                    reader.readAsDataURL(file);
                  }}
                />
              </label>
            </div>
            {ocrInlineStatus && (
              <div className="px-3 py-1.5 rounded-lg bg-indigo-500/10 text-indigo-700 dark:text-indigo-300 text-[11px] font-semibold">
                {ocrInlineStatus}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-[12px]">
              <label className="flex flex-col gap-1">
                <span className="font-semibold">نوع سند</span>
                <select
                  value={newType}
                  onChange={(e) => setNewType(e.target.value as InvoiceType)}
                  className="px-2.5 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant"
                >
                  {(Object.keys(INVOICE_TYPE_LABELS) as InvoiceType[]).map((k) => (
                    <option key={k} value={k}>
                      {INVOICE_TYPE_LABELS[k]}
                    </option>
                  ))}
                </select>
              </label>

              <label className="flex flex-col gap-1">
                <span className="font-semibold">سطح قیمت فروش</span>
                <select
                  value={newPriceTier}
                  onChange={(e) => applyPriceTierToDraftLines(e.target.value as PriceTierKey)}
                  className="px-2.5 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant"
                >
                  {(Object.keys(PRICE_TIER_LABELS) as PriceTierKey[]).map((pt) => (
                    <option key={pt} value={pt}>{PRICE_TIER_LABELS[pt]}</option>
                  ))}
                </select>
              </label>

              <label className="flex flex-col gap-1">
                <span className="font-semibold">ارز فاکتور</span>
                <select
                  value={newCurrency}
                  onChange={(e) => setNewCurrency(e.target.value as ForeignCurrencyCode)}
                  className="px-2.5 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant"
                >
                  {(Object.keys(CURRENCY_META) as ForeignCurrencyCode[]).map((code) => (
                    <option key={code} value={code}>
                      {code} — {CURRENCY_META[code].label}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            {(newType === 'sale_return' || newType === 'purchase_return') && (
              <div className="rounded-xl border border-rose-500/30 bg-rose-500/8 p-2.5 text-[12px] flex flex-wrap items-center gap-2.5">
                <label className="flex-1 min-w-[200px] flex flex-col gap-1">
                  <span className="font-semibold text-rose-800 dark:text-rose-200">
                    شماره فاکتور مرجع (عطف {newType === 'purchase_return' ? 'خرید' : 'فروش'})
                  </span>
                  <input
                    type="text"
                    dir="ltr"
                    list="return-reference-invoices"
                    value={newReferenceInvoiceNumber}
                    onChange={(e) => setNewReferenceInvoiceNumber(e.target.value)}
                    placeholder="مثلاً INV-1404-0001"
                    className="px-2.5 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant font-mono"
                  />
                  <datalist id="return-reference-invoices">
                    {invoices
                      .filter(
                        (inv) =>
                          inv.status !== 'ابطال‌شده' &&
                          inv.invoiceType === (newType === 'purchase_return' ? 'purchase' : 'sale')
                      )
                      .map((inv) => (
                        <option key={inv.id} value={inv.invoiceNumber}>
                          {inv.partyName} — {formatMoney(inv.amount, currencyUnit)}
                        </option>
                      ))}
                  </datalist>
                </label>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-[12px]">
              <label className="flex flex-col gap-1">
                <span className="font-semibold">انبار تحویل</span>
                <input
                  type="text"
                  list="invoice-warehouse-options"
                  value={newWarehouse}
                  onChange={(e) => {
                    setNewWarehouse(e.target.value);
                    setSmartDefault('warehouse', e.target.value);
                  }}
                  placeholder="انتخاب یا تایپ نام انبار..."
                  className="px-2.5 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant"
                />
                <datalist id="invoice-warehouse-options">
                  {warehouseOptions.map((wh) => (
                    <option key={wh} value={wh} />
                  ))}
                </datalist>
              </label>
              <label className="flex flex-col gap-1">
                <span className="font-semibold">تخفیف کل فاکتور (ریال)</span>
                <AmountInput
                  value={overallDiscountIrr}
                  onValueChange={setOverallDiscountIrr}
                  ariaLabel="تخفیف کل فاکتور به ریال"
                  className="w-full px-2.5 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant"
                />
              </label>
              {newType !== 'purchase' && (
                <label className="flex flex-col gap-1">
                  <span className="font-semibold">هزینه حمل / بسته‌بندی (ریال)</span>
                  <AmountInput
                    value={extraChargeIrr}
                    onValueChange={setExtraChargeIrr}
                    ariaLabel="هزینه حمل یا بسته‌بندی به ریال"
                    className="w-full px-2.5 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant"
                  />
                </label>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-[12px]">
              <label className="flex flex-col gap-1">
                <span className="font-semibold">نام مشتری / طرف‌حساب *</span>
                <input
                  ref={partyInputRef}
                  type="text"
                  list="party-suggestions"
                  required
                  value={newPartyName}
                  onChange={(e) => {
                    const val = e.target.value;
                    setNewPartyName(val);
                    const matched = parties.find((p) => p.name === val);
                    if (matched) {
                      if (matched.phone) setNewPartyPhone(matched.phone);
                      if (matched.email) setNewPartyEmail(matched.email);
                      applyPriceTierToDraftLines(matched.priceTier);
                      if (matched.discountPct > 0) {
                        setDraftLines((prev) =>
                          prev.map((l) => ({ ...l, discountPct: String(matched.discountPct) }))
                        );
                      }
                    }
                  }}
                  placeholder="مثلاً: نساجی کویر یزد"
                  className="px-2.5 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant"
                />
                <datalist id="party-suggestions">
                  {parties.map((p) => (
                    <option key={p.id} value={p.name} />
                  ))}
                </datalist>
              </label>
              <label className="flex flex-col gap-1">
                <span className="font-semibold">موبایل مشتری</span>
                <input
                  type="text"
                  dir="ltr"
                  value={newPartyPhone}
                  onChange={(e) => setNewPartyPhone(e.target.value)}
                  placeholder="09123456789"
                  className="px-2.5 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant font-mono"
                />
              </label>
              <label className="flex flex-col gap-1">
                <span className="font-semibold">ایمیل مشتری</span>
                <input
                  type="email"
                  dir="ltr"
                  value={newPartyEmail}
                  onChange={(e) => setNewPartyEmail(e.target.value)}
                  placeholder="ap@company.ir"
                  className="px-2.5 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant font-mono"
                />
              </label>
            </div>

            {(() => {
              const matchedParty = parties.find((p) => p.name.trim() === newPartyName.trim());
              if (!matchedParty) return null;
              const openReceivable = invoices
                .filter(
                  (inv) =>
                    inv.partyName.trim() === matchedParty.name.trim() &&
                    inv.status !== 'ابطال‌شده' &&
                    inv.invoiceType !== 'proforma'
                )
                .reduce(
                  (s, inv) =>
                    s +
                    (inv.invoiceType === 'sale' || inv.invoiceType === 'purchase_return'
                      ? inv.creditAmount || 0
                      : -(inv.creditAmount || 0)),
                  matchedParty.openingBalance || 0
                );
              const overLimit = matchedParty.creditLimit > 0 && openReceivable > matchedParty.creditLimit;
              return (
                <div
                  className={`rounded-xl px-3 py-1.5 text-[11px] flex flex-wrap items-center justify-between gap-2 border ${
                    matchedParty.status === 'مسدود' || overLimit
                      ? 'bg-rose-500/10 border-rose-500/35 text-rose-800 dark:text-rose-200'
                      : 'bg-light-surface-container-low/70 dark:bg-dark-surface-container/70 border-light-outline-variant/60 text-light-on-surface-variant'
                  }`}
                >
                  <div className="flex flex-wrap items-center gap-3 tabular-nums">
                    <span>
                      کد تفصیلی: <strong className="font-mono">{matchedParty.code}</strong>
                    </span>
                    <span className="sensitive-money">
                      مانده باز فعلی:{' '}
                      <strong className="text-light-on-surface dark:text-dark-on-surface">
                        {formatMoney(Math.abs(openReceivable), currencyUnit)}
                      </strong>{' '}
                      ({openReceivable >= 0 ? 'بدهکار' : 'بستانکار'})
                    </span>
                    {matchedParty.creditLimit > 0 && (
                      <span className="sensitive-money">
                        سقف اعتبار: <strong>{formatMoney(matchedParty.creditLimit, currencyUnit)}</strong>
                      </span>
                    )}
                  </div>
                  {(matchedParty.status !== 'فعال' || overLimit) && (
                    <span className="font-bold">
                      {matchedParty.status === 'مسدود'
                        ? 'حساب مسدود'
                        : overLimit
                        ? 'تجاوز از سقف اعتبار'
                        : matchedParty.status}
                    </span>
                  )}
                </div>
              );
            })()}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-[12px]">
              <label className="flex flex-col gap-1">
                <span className="font-semibold">مرکز هزینه</span>
                <select
                  value={newCostCenter}
                  onChange={(e) => setNewCostCenter(e.target.value)}
                  className="px-2.5 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant"
                >
                  {costCenters.map((cc) => (
                    <option key={cc.id} value={cc.name}>{cc.code} — {cc.name}</option>
                  ))}
                </select>
              </label>
              <label className="flex flex-col gap-1">
                <span className="font-semibold">بازاریاب / واسطه (پورسانت)</span>
                <input
                  type="text"
                  list="broker-suggestions"
                  value={newBrokerName}
                  onChange={(e) => setNewBrokerName(e.target.value)}
                  placeholder="اختیاری (انتخاب یا تایپ نام بازاریاب)..."
                  className="px-2.5 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant"
                />
                <datalist id="broker-suggestions">
                  {parties
                    .filter((p) => p.partyType === 'broker')
                    .map((p) => (
                      <option key={p.id} value={p.name}>
                        {p.code}
                      </option>
                    ))}
                </datalist>
              </label>
            </div>

            <datalist id="inventory-product-suggestions">
              {inventory.map((it) => (
                <option key={it.id} value={it.name}>
                  {it.sku} — موجودی: {toPersianDigits(it.qtyOnHand)} {it.unit}
                </option>
              ))}
            </datalist>

            {/* Multi-line Items Editor */}
            <div className="rounded-xl border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low/28 dark:bg-dark-surface-container/28 p-3 flex flex-col gap-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="text-[12.5px] font-bold">اقلام کالا و خدمات فاکتور</span>
                  <span className="px-2 py-0.5 rounded-full bg-light-tertiary-container dark:bg-dark-tertiary-container text-[11px] font-bold">
                    {toPersianDigits(draftLines.length)} ردیف
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    const last = draftLines[draftLines.length - 1];
                    const nextLine = createEmptyDraftLine(
                      last?.discountPct ?? String(invoiceSettings.defaultDiscountPct),
                      last?.vatPct ?? String(invoiceSettings.defaultVatRate)
                    );
                    setDraftLines((prev) => [...prev, nextLine]);
                    setActiveLineId(nextLine.id);
                  }}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-light-tertiary text-white text-[11px] font-semibold cursor-pointer"
                >
                  <Icon name="add" className="w-[14px] h-[14px]" />
                  افزودن ردیف کالا
                </button>
              </div>

              <div className="space-y-2 max-h-64 overflow-y-auto pe-1">
                {computedDraftLines.map((line, idx) => (
                  <div
                    key={line.id}
                    onFocus={() => setActiveLineId(line.id)}
                    className="rounded-xl border border-light-outline-variant/80 dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-low p-2.5 flex flex-col gap-2 text-[11.5px]"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5 flex-1 min-w-[200px]">
                        <span className="w-5 h-5 rounded-md bg-light-surface-container dark:bg-dark-surface-container text-[11px] font-bold flex items-center justify-center shrink-0">
                          {toPersianDigits(idx + 1)}
                        </span>
                        <input
                          type="text"
                          list="inventory-product-suggestions"
                          value={line.productName}
                          onChange={(e) => {
                            const val = e.target.value;
                            const match = inventory.find((it) => it.name === val);
                            if (match) {
                              const resolved = resolveEffectiveProductPrice({
                                sku: match.sku,
                                basePriceIrr: resolveTierPrice(match, newPriceTier),
                                partyName: newPartyName,
                                partyTier: newPriceTier,
                                qty: Number(line.qty) || 1,
                                priceLists,
                              });
                              updateDraftLine(line.id, {
                                productName: val,
                                sku: match.sku,
                                lotNumber: match.lotNumber || `LOT-${normalizedFy}`,
                                unit: match.unit || 'کیلوگرم',
                                unitPrice: String(resolved.effectivePriceIrr),
                                discountPct: resolved.discountPct > 0 ? String(resolved.discountPct) : line.discountPct,
                              });
                            } else {
                              updateDraftLine(line.id, { productName: val });
                            }
                          }}
                          placeholder="شرح کالا / خدمات (تایپ یا انتخاب از لیست انبار)..."
                          className="flex-1 px-2 py-1 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant"
                        />
                        {line.sku && productImages[line.sku] && (
                          <img
                            src={productImages[line.sku]}
                            alt={line.productName}
                            className="w-7 h-7 rounded-md object-cover border border-light-outline-variant shrink-0"
                          />
                        )}
                        {line.sku && serialLots.some((s) => s.sku === line.sku && s.status === 'موجود') && (
                          <select
                            aria-label={`انتخاب سریال یا لات کالا ${line.productName}`}
                            value={serialLots.some((s) => s.sku === line.sku && s.serialOrImei === line.lotNumber) ? line.lotNumber : ''}
                            onChange={(e) => {
                              if (e.target.value) updateDraftLine(line.id, { lotNumber: e.target.value });
                            }}
                            className="text-[10.5px] px-1.5 py-0.5 rounded bg-sky-500/12 text-sky-800 dark:text-sky-200 border border-sky-500/30 shrink-0 font-mono"
                          >
                            <option value="">
                              انتخاب لات/سریال ({toPersianDigits(serialLots.filter((s) => s.sku === line.sku && s.status === 'موجود').length)})
                            </option>
                            {serialLots
                              .filter((s) => s.sku === line.sku && s.status === 'موجود')
                              .map((s) => (
                                <option key={s.id} value={s.serialOrImei}>
                                  {s.batchCode ? `${s.serialOrImei} (${s.batchCode})` : s.serialOrImei}
                                </option>
                              ))}
                          </select>
                        )}
                        {line.sku && (
                          <span className="font-mono text-[11px] px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 shrink-0">
                            {line.sku}
                          </span>
                        )}
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="text-[11px] font-bold tabular-nums sensitive-money text-light-primary dark:text-dark-primary">
                          جمع سطر: {formatMoney(line.lineTotal, currencyUnit)}
                        </span>
                        <button
                          type="button"
                          disabled={draftLines.length <= 1}
                          onClick={() => setDraftLines((prev) => prev.filter((l) => l.id !== line.id))}
                          title="حذف ردیف"
                          className="p-1 rounded hover:bg-rose-500/15 text-rose-600 disabled:opacity-30 cursor-pointer"
                        >
                          <Icon name="delete" className="w-[16px] h-[16px]" />
                        </button>
                      </div>
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-1.5 text-[11px]">
                      <label className="flex flex-col gap-0.5">
                        <span className="text-[11px] text-light-on-surface-variant">لات / بچ</span>
                        <input
                          type="text"
                          value={line.lotNumber}
                          onChange={(e) => updateDraftLine(line.id, { lotNumber: e.target.value })}
                          placeholder={`LOT-${normalizedFy}`}
                          className="px-2 py-1 rounded bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant font-mono"
                        />
                      </label>
                      <label className="flex flex-col gap-0.5">
                        <span className="text-[11px] text-light-on-surface-variant">مقدار ({line.unit})</span>
                        <input
                          type="number"
                          min={1}
                          value={line.qty}
                          onChange={(e) => updateDraftLine(line.id, { qty: e.target.value })}
                          className="px-2 py-1 rounded bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant font-mono"
                        />
                      </label>
                      {(() => {
                        const matchedInv = inventory.find((it) => (line.sku && it.sku === line.sku) || it.name === line.productName);
                        const hasSecUnit = Boolean(matchedInv?.secondaryUnitName && matchedInv.unitConversionFactor && matchedInv.unitConversionFactor > 0);
                        return (
                          <label className="flex flex-col gap-0.5">
                            <span className="text-[11px] text-light-on-surface-variant">
                              {hasSecUnit
                                ? `${matchedInv!.secondaryUnitName} (×${toPersianDigits(matchedInv!.unitConversionFactor!)})`
                                : 'کارتن / عدل'}
                            </span>
                            <input
                              type="number"
                              min={0}
                              value={line.cartons}
                              onChange={(e) => {
                                const raw = e.target.value;
                                if (hasSecUnit) {
                                  const secQty = Number(raw);
                                  if (Number.isFinite(secQty) && secQty > 0) {
                                    const primaryQty = convertSecondaryToPrimaryQty(secQty, matchedInv!.unitConversionFactor);
                                    updateDraftLine(line.id, { cartons: raw, qty: String(primaryQty) });
                                    return;
                                  }
                                }
                                updateDraftLine(line.id, { cartons: raw });
                              }}
                              title={
                                hasSecUnit
                                  ? `با وارد کردن ${matchedInv!.secondaryUnitName}، مقدار اصلی (${line.unit}) خودکار محاسبه می‌شود`
                                  : undefined
                              }
                              className={`px-2 py-1 rounded bg-light-surface-container-low dark:bg-dark-surface-container border font-mono ${
                                hasSecUnit ? 'border-indigo-500/50' : 'border-light-outline-variant'
                              }`}
                            />
                            {hasSecUnit && Number(line.qty) > 0 && (
                              <span className="text-[11px] text-indigo-600 dark:text-indigo-300 font-semibold">
                                ≈ {toPersianDigits(convertPrimaryToSecondaryQty(Number(line.qty), matchedInv!.unitConversionFactor))} {matchedInv!.secondaryUnitName}
                              </span>
                            )}
                          </label>
                        );
                      })()}
                      <label className="flex flex-col gap-0.5">
                        <span className="text-[11px] text-light-on-surface-variant">بوبین / رول</span>
                        <input
                          type="number"
                          min={0}
                          value={line.bobbins}
                          onChange={(e) => updateDraftLine(line.id, { bobbins: e.target.value })}
                          className="px-2 py-1 rounded bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant font-mono"
                        />
                      </label>
                      <label className="flex flex-col gap-0.5">
                        <span className="text-[11px] text-light-on-surface-variant">فی واحد (ریال)</span>
                        <AmountInput
                          value={line.unitPrice}
                          onValueChange={(raw) => updateDraftLine(line.id, { unitPrice: raw })}
                          ariaLabel="فی واحد به ریال"
                          className="w-full px-2 py-1 rounded bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant text-[12px]"
                        />
                      </label>
                      <label className="flex flex-col gap-0.5">
                        <span className="text-[11px] text-light-on-surface-variant">تخفیف (٪)</span>
                        <input
                          type="number"
                          min={0}
                          max={100}
                          value={line.discountPct}
                          onChange={(e) => updateDraftLine(line.id, { discountPct: e.target.value })}
                          className="px-2 py-1 rounded bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant font-mono"
                        />
                      </label>
                      <label className="flex flex-col gap-0.5">
                        <span className="text-[11px] text-light-on-surface-variant">مالیات (٪)</span>
                        <input
                          type="number"
                          min={0}
                          max={30}
                          value={line.vatPct}
                          onChange={(e) => updateDraftLine(line.id, { vatPct: e.target.value })}
                          className="px-2 py-1 rounded bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant font-mono"
                        />
                      </label>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-[12px]">
              <label className="flex flex-col gap-1">
                <span className="font-semibold">شرایط پرداخت</span>
                <input
                  type="text"
                  value={newPaymentTerms}
                  onChange={(e) => setNewPaymentTerms(e.target.value)}
                  className="px-2.5 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant"
                />
              </label>
              <label className="flex flex-col gap-1">
                <span className="font-semibold">تاریخ صدور</span>
                <input
                  type="text"
                  value={newDate}
                  onChange={(e) => setNewDate(e.target.value)}
                  className="px-2.5 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant font-mono"
                />
              </label>
              <label className="flex flex-col gap-1">
                <span className="font-semibold">تاریخ سررسید</span>
                <input
                  type="text"
                  value={newDueDate}
                  onChange={(e) => setNewDueDate(e.target.value)}
                  className="px-2.5 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant font-mono"
                />
              </label>
            </div>

            <div className="rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container p-3 flex flex-col gap-2 text-[12px]">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="flex flex-wrap items-center gap-3">
                    <span className="text-[11px] text-light-on-surface-variant">
                      مبلغ ناخالص: <strong className="tabular-nums">{formatMoney(composerTotals.subtotal, currencyUnit)}</strong>
                    </span>
                    <span className="text-[11px] text-light-on-surface-variant">
                      تخفیف: <strong className="tabular-nums">{formatMoney(composerTotals.discountAmount, currencyUnit)}</strong>
                    </span>
                    <span className="text-[11px] text-light-on-surface-variant">
                      ارزش افزوده: <strong className="tabular-nums">{formatMoney(composerTotals.vatAmount, currencyUnit)}</strong>
                    </span>
                    <span className="font-bold text-light-primary dark:text-dark-primary">
                      قابل پرداخت: <span className="tabular-nums">{formatMoney(composerTotals.grandTotal, currencyUnit)}</span>
                    </span>
                  </div>
                  <div className="text-[11px] text-light-on-surface-variant mt-0.5">
                    به حروف: {numberToPersianWords(composerTotals.grandTotal, currencyUnit)}
                  </div>
                </div>
                {composerTotals.foreignAmount && (
                  <div className="font-mono font-bold text-light-tertiary">
                    معادل ارزی: {composerTotals.foreignAmount} {newCurrency}
                  </div>
                )}
              </div>
              {/* Simultaneous Split Settlement Panel: Cash + POS + Cheque */}
              {newType !== 'proforma' && newType !== 'waste' && (() => {
                const cashVal = settleMode === 'cash' ? composerTotals.grandTotal : settleMode === 'mixed' ? Math.max(0, Math.round(Number(settleCash) || 0)) : 0;
                const bankVal = settleMode === 'bank' ? composerTotals.grandTotal : settleMode === 'mixed' ? Math.max(0, Math.round(Number(settleBank) || 0)) : 0;
                const chequeVal = settleMode === 'cheque' ? composerTotals.grandTotal : settleMode === 'mixed' ? Math.max(0, Math.round(Number(settleCheque) || 0)) : 0;
                const paidTotal = cashVal + bankVal + chequeVal;
                const remainingCredit = Math.max(0, composerTotals.grandTotal - paidTotal);
                const overPaid = paidTotal > composerTotals.grandTotal;
                const isPurchaseSide = newType === 'purchase' || newType === 'sale_return';
                const modeLabel = isPurchaseSide ? 'پرداخت هم‌زمان' : 'دریافت هم‌زمان';

                return (
                  <div className="pt-2 border-t border-light-outline-variant/60 flex flex-col gap-2 text-[11.5px]">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-bold flex items-center gap-1.5 text-light-on-surface dark:text-dark-on-surface">
                        <Icon name="payments" className="w-[16px] h-[16px] text-emerald-600 dark:text-emerald-400" />
                        {modeLabel} هنگام صدور (نقد · کارتخوان POS · چک)
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      {(
                        [
                          { id: 'credit', label: 'نسیه / اعتباری کامل' },
                          { id: 'cash', label: 'نقدی صندوق کامل' },
                          { id: 'bank', label: 'کارتخوان POS / حواله کامل' },
                          { id: 'cheque', label: 'چک صیادی کامل' },
                          { id: 'mixed', label: 'ترکیبی هم‌زمان (نقد + POS + چک)' },
                        ] as const
                      ).map((m) => (
                        <button
                          key={m.id}
                          type="button"
                          onClick={() => {
                            setSettleMode(m.id);
                            if (m.id === 'mixed' && cashVal + bankVal + chequeVal === 0 && composerTotals.grandTotal > 0) {
                              setSettleBank(String(Math.round(composerTotals.grandTotal / 2)));
                              setSettleCash('0');
                              setSettleCheque('0');
                            }
                          }}
                          className={`px-2.5 py-1.5 rounded-lg border text-[11px] font-semibold cursor-pointer transition-colors ${
                            settleMode === m.id
                              ? 'bg-emerald-600 border-emerald-600 text-white'
                              : 'bg-white/70 dark:bg-dark-surface-container-low/80 border-light-outline-variant hover:border-emerald-500/50'
                          }`}
                        >
                          {m.label}
                        </button>
                      ))}
                    </div>

                    {settleMode === 'mixed' && (
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-1">
                        <div className="flex flex-col gap-1 p-2 rounded-lg bg-white/70 dark:bg-dark-surface-container-low/70 border border-light-outline-variant/70">
                          <div className="flex items-center justify-between gap-1 text-[11px]">
                            <span className="font-semibold">نقد صندوق (ریال)</span>
                            {remainingCredit > 0 && (
                              <button
                                type="button"
                                onClick={() => setSettleCash(String(cashVal + remainingCredit))}
                                className="text-[10px] font-bold text-emerald-700 dark:text-emerald-300 hover:underline cursor-pointer"
                              >
                                + مابقی
                              </button>
                            )}
                          </div>
                          <AmountInput
                            value={settleCash}
                            onValueChange={setSettleCash}
                            ariaLabel="مبلغ نقد صندوق به ریال"
                            className="w-full px-2 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant"
                          />
                        </div>

                        <div className="flex flex-col gap-1 p-2 rounded-lg bg-white/70 dark:bg-dark-surface-container-low/70 border border-light-outline-variant/70">
                          <div className="flex items-center justify-between gap-1 text-[11px]">
                            <span className="font-semibold">کارتخوان POS / پایا (ریال)</span>
                            {remainingCredit > 0 && (
                              <button
                                type="button"
                                onClick={() => setSettleBank(String(bankVal + remainingCredit))}
                                className="text-[10px] font-bold text-emerald-700 dark:text-emerald-300 hover:underline cursor-pointer"
                              >
                                + مابقی
                              </button>
                            )}
                          </div>
                          <AmountInput
                            value={settleBank}
                            onValueChange={setSettleBank}
                            ariaLabel="مبلغ کارتخوان یا حواله بانکی به ریال"
                            className="w-full px-2 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant"
                          />
                        </div>

                        <div className="flex flex-col gap-1 p-2 rounded-lg bg-white/70 dark:bg-dark-surface-container-low/70 border border-light-outline-variant/70">
                          <div className="flex items-center justify-between gap-1 text-[11px]">
                            <span className="font-semibold">چک صیادی (ریال)</span>
                            {remainingCredit > 0 && (
                              <button
                                type="button"
                                onClick={() => setSettleCheque(String(chequeVal + remainingCredit))}
                                className="text-[10px] font-bold text-emerald-700 dark:text-emerald-300 hover:underline cursor-pointer"
                              >
                                + مابقی
                              </button>
                            )}
                          </div>
                          <AmountInput
                            value={settleCheque}
                            onValueChange={setSettleCheque}
                            ariaLabel="مبلغ چک صیادی به ریال"
                            className="w-full px-2 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant"
                          />
                        </div>
                      </div>
                    )}

                    {(settleMode === 'cash' || settleMode === 'bank' || settleMode === 'mixed') && (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-0.5">
                        {(settleMode === 'cash' || settleMode === 'mixed') && (
                          <label className="flex flex-col gap-1 text-[11px]">
                            <span className="font-semibold text-light-on-surface-variant">صندوق / تنخواه نقدی</span>
                            <select
                              value={selectedCashAccountId}
                              onChange={(e) => setSelectedCashAccountId(e.target.value)}
                              className="px-2 py-1.5 rounded-lg bg-white/80 dark:bg-dark-surface-container-low border border-light-outline-variant text-[11.5px]"
                            >
                              {cashAccounts
                                .filter((a) => a.kind === 'cashbox' || a.kind === 'petty_cash')
                                .map((acc) => (
                                  <option key={acc.id} value={acc.id}>
                                    {acc.title} ({acc.code})
                                  </option>
                                ))}
                            </select>
                          </label>
                        )}
                        {(settleMode === 'bank' || settleMode === 'mixed') && (
                          <label className="flex flex-col gap-1 text-[11px]">
                            <span className="font-semibold text-light-on-surface-variant">حساب بانکی / کارتخوان POS</span>
                            <select
                              value={selectedBankAccountId}
                              onChange={(e) => setSelectedBankAccountId(e.target.value)}
                              className="px-2 py-1.5 rounded-lg bg-white/80 dark:bg-dark-surface-container-low border border-light-outline-variant text-[11.5px]"
                            >
                              {cashAccounts
                                .filter((a) => a.kind === 'bank' || a.kind === 'pos')
                                .map((acc) => (
                                  <option key={acc.id} value={acc.id}>
                                    {acc.title} ({acc.code})
                                  </option>
                                ))}
                            </select>
                          </label>
                        )}
                      </div>
                    )}

                    {chequeVal > 0 && (
                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2 p-2 rounded-lg bg-indigo-500/8 border border-indigo-500/25 text-[11px]">
                        <label className="flex flex-col gap-1">
                          <span className="font-semibold">شماره سریال چک (اختیاری)</span>
                          <input
                            type="text"
                            dir="ltr"
                            value={settleChequeNumber}
                            onChange={(e) => setSettleChequeNumber(e.target.value)}
                            placeholder="مثلاً 489210"
                            className="px-2 py-1 rounded bg-white dark:bg-dark-surface-container-low border border-light-outline-variant font-mono"
                          />
                        </label>
                        <label className="flex flex-col gap-1">
                          <span className="font-semibold">شناسه صیادی ۱۶ رقمی (اختیاری)</span>
                          <input
                            type="text"
                            dir="ltr"
                            inputMode="numeric"
                            maxLength={20}
                            value={settleChequeSayadiId}
                            onChange={(e) => {
                              setSettleChequeSayadiId(e.target.value);
                              setFormError('');
                            }}
                            placeholder={`${normalizedFy}882910044112`}
                            className="px-2 py-1 rounded bg-white dark:bg-dark-surface-container-low border border-light-outline-variant font-mono"
                          />
                        </label>
                        <label className="flex flex-col gap-1">
                          <span className="font-semibold">بانک صادرکننده چک</span>
                          <input
                            type="text"
                            value={settleChequeBank}
                            onChange={(e) => setSettleChequeBank(e.target.value)}
                            placeholder="بانک ملت"
                            className="px-2 py-1 rounded bg-white dark:bg-dark-surface-container-low border border-light-outline-variant"
                          />
                        </label>
                        <label className="flex flex-col gap-1">
                          <span className="font-semibold">تاریخ سررسید چک</span>
                          <input
                            type="text"
                            dir="ltr"
                            value={settleChequeDueDate}
                            onChange={(e) => setSettleChequeDueDate(e.target.value)}
                            placeholder={`${normalizedFy}/11/15`}
                            className="px-2 py-1 rounded bg-white dark:bg-dark-surface-container-low border border-light-outline-variant font-mono"
                          />
                        </label>
                      </div>
                    )}

                    <div
                      className={`flex flex-wrap items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold ${
                        overPaid
                          ? 'bg-rose-500/15 text-rose-800 dark:text-rose-200 border border-rose-500/35'
                          : 'bg-white/60 dark:bg-dark-surface-container-low/60 border border-light-outline-variant/60'
                      }`}
                    >
                      <span className="tabular-nums">
                        جمع دریافتی/پرداختی هم‌زمان:{' '}
                        <strong className="text-emerald-700 dark:text-emerald-300">
                          {formatMoney(paidTotal, currencyUnit)}
                        </strong>
                      </span>
                      <span className="tabular-nums">
                        {overPaid
                          ? 'خطا: جمع مبالغ پرداختی از جمع فاکتور بیشتر است!'
                          : `مانده نسیه حساب: ${formatMoney(remainingCredit, currencyUnit)}`}
                      </span>
                    </div>
                  </div>
                );
              })()}
              {(() => {
                if (newType !== 'sale' || !newPartyName.trim()) return null;
                const paidPreview =
                  settleMode === 'cash' || settleMode === 'bank' || settleMode === 'cheque'
                    ? composerTotals.grandTotal
                    : settleMode === 'mixed'
                    ? Math.max(0, Math.round(Number(settleCash) || 0)) +
                      Math.max(0, Math.round(Number(settleBank) || 0)) +
                      Math.max(0, Math.round(Number(settleCheque) || 0))
                    : 0;
                const creditPreview = Math.max(0, composerTotals.grandTotal - paidPreview);
                if (creditPreview <= 0) return null;
                const matched = parties.find((p) => p.name === newPartyName.trim());
                if (!matched) return null;
                const creditProfile = computePartyCreditProfile(matched, invoices, cheques);
                const partyOpenBal =
                  (matched.openingBalance || 0) +
                  invoices
                    .filter((i) => i.partyName === matched.name && i.status !== 'ابطال‌شده' && i.invoiceType === 'sale')
                    .reduce((s, i) => s + (i.creditAmount || 0), 0);
                const check =
                  matched.creditLimit > 0
                    ? evaluateInvoiceCreditLimit({
                        party: matched,
                        currentNetBalanceIrr: partyOpenBal,
                        newInvoiceCreditIrr: creditPreview,
                      })
                    : { exceeded: false, messageFa: '' };
                const isRisky = creditProfile.tier === 'پرریسک' || creditProfile.tier === 'مسدود اعتباری';
                if (!check.exceeded && !isRisky) return null;
                return (
                  <div className="rounded-lg border border-rose-500/40 bg-rose-500/10 text-rose-800 dark:text-rose-200 px-3 py-2 text-[11px] font-semibold flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-start gap-2 min-w-0 flex-1">
                      <Icon name="warning" className="w-[16px] h-[16px] shrink-0 mt-0.5" />
                      <div className="flex flex-col gap-0.5">
                        {check.exceeded && <span>{check.messageFa}</span>}
                        <span className={getCreditTierClasses(creditProfile.tier)}>
                          امتیاز اعتبار مشتری: {creditProfile.score.toLocaleString('fa-IR')} ({creditProfile.tier})
                          {creditProfile.reasons[0] ? ` — ${creditProfile.reasons[0]}` : ''}
                        </span>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => submitInvoiceRecord(false, false, true)}
                      className="px-2.5 py-1 rounded-lg bg-amber-600 text-white text-[11px] font-bold hover:bg-amber-700 cursor-pointer shrink-0"
                    >
                      ثبت و ارسال به کارتابل تایید
                    </button>
                  </div>
                );
              })()}
            </div>

            {newType === 'purchase' && (
              <div className="rounded-xl border border-light-outline-variant bg-light-surface-container-low/50 dark:bg-dark-surface-container/50 p-2.5 text-[11.5px] flex flex-col gap-2">
                <button
                  type="button"
                  onClick={() => setLandedOpen((v) => !v)}
                  className="flex items-center justify-between font-bold cursor-pointer"
                >
                  <span className="inline-flex items-center gap-1.5">
                    <Icon name="local_shipping" className="w-[15px] h-[15px] text-indigo-600" />
                    سرشکن هزینه‌های جانبی خرید (کرایه حمل، تخلیه، سایر)
                  </span>
                  <span className="text-[11px] text-light-on-surface-variant">{landedOpen ? 'بستن' : 'باز کردن'}</span>
                </button>
                {landedOpen && (() => {
                  const preview = allocatePurchaseLandedCost({
                    items: computedDraftLines
                      .filter((l) => l.productName.trim() && l.numQty > 0)
                      .map((l) => ({
                        sku: l.sku || l.productName,
                        productName: l.productName,
                        quantity: l.numQty,
                        unitPrice: l.numUnitPrice,
                      })),
                    freightIrr: Number(freightCost) || 0,
                    unloadingIrr: Number(unloadingCost) || 0,
                    otherIrr: Number(otherLandedCost) || 0,
                    method: landedMethod,
                  });
                  return (
                    <div className="flex flex-col gap-2 pt-1.5 border-t border-light-outline-variant/60">
                      <div className="grid grid-cols-1 sm:grid-cols-4 gap-2">
                        <label className="flex flex-col gap-1">
                          <span>کرایه حمل (ریال)</span>
                          <AmountInput
                            value={freightCost}
                            onValueChange={setFreightCost}
                            ariaLabel="کرایه حمل به ریال"
                            className="w-full px-2 py-1 rounded-lg bg-white dark:bg-dark-surface-container-low border border-light-outline-variant"
                          />
                        </label>
                        <label className="flex flex-col gap-1">
                          <span>هزینه تخلیه (ریال)</span>
                          <AmountInput
                            value={unloadingCost}
                            onValueChange={setUnloadingCost}
                            ariaLabel="هزینه تخلیه به ریال"
                            className="w-full px-2 py-1 rounded-lg bg-white dark:bg-dark-surface-container-low border border-light-outline-variant"
                          />
                        </label>
                        <label className="flex flex-col gap-1">
                          <span>سایر هزینه‌ها (ریال)</span>
                          <AmountInput
                            value={otherLandedCost}
                            onValueChange={setOtherLandedCost}
                            ariaLabel="سایر هزینه‌های خرید به ریال"
                            className="w-full px-2 py-1 rounded-lg bg-white dark:bg-dark-surface-container-low border border-light-outline-variant"
                          />
                        </label>
                        <label className="flex flex-col gap-1">
                          <span>مبنای سرشکن</span>
                          <select value={landedMethod} onChange={(e) => setLandedMethod(e.target.value as 'value' | 'qty')} className="px-2 py-1 rounded-lg bg-white dark:bg-dark-surface-container-low border border-light-outline-variant">
                            <option value="value">بر اساس ارزش ریالی</option>
                            <option value="qty">بر اساس مقدار / تعداد</option>
                          </select>
                        </label>
                      </div>
                      {preview.totalAdditionalCostIrr > 0 && preview.lines.length > 0 && (
                        <div className="flex flex-wrap gap-1.5 text-[11px]">
                          {preview.lines.map((ln, idx) => (
                            <span key={`${ln.sku}-${idx}`} className="px-2 py-0.5 rounded-lg bg-indigo-500/10 text-indigo-800 dark:text-indigo-200 border border-indigo-500/20 font-semibold">
                              {ln.productName}: سهم {formatMoney(ln.allocatedCostIrr, currencyUnit)} · فی تمام‌شده {formatMoney(ln.effectiveUnitCostIrr, currencyUnit)}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })()}
              </div>
            )}

            <div className="rounded-xl border border-light-outline-variant bg-light-surface-container-low/50 dark:bg-dark-surface-container/50 p-2.5 text-[11.5px] flex flex-col gap-2">
              <button
                type="button"
                onClick={() => setDeliveryOpen((v) => !v)}
                className="flex items-center justify-between font-bold cursor-pointer"
              >
                <span className="inline-flex items-center gap-1.5">
                  <Icon name="inventory" className="w-[15px] h-[15px] text-emerald-600" />
                  مشخصات بارنامه، راننده و تحویل‌گیرنده (اختیاری)
                </span>
                <span className="text-[11px] text-light-on-surface-variant">{deliveryOpen ? 'بستن' : 'باز کردن'}</span>
              </button>
              {deliveryOpen && (
                <div className="grid grid-cols-1 sm:grid-cols-4 gap-2 pt-1.5 border-t border-light-outline-variant/60">
                  <input type="text" value={waybillNumber} onChange={(e) => setWaybillNumber(e.target.value)} placeholder="شماره بارنامه" className="px-2 py-1 rounded-lg bg-white dark:bg-dark-surface-container-low border border-light-outline-variant font-mono" />
                  <input type="text" value={driverName} onChange={(e) => setDriverName(e.target.value)} placeholder="نام راننده / شرکت حمل" className="px-2 py-1 rounded-lg bg-white dark:bg-dark-surface-container-low border border-light-outline-variant" />
                  <input type="text" value={plateNumber} onChange={(e) => setPlateNumber(e.target.value)} placeholder="شماره پلاک" className="px-2 py-1 rounded-lg bg-white dark:bg-dark-surface-container-low border border-light-outline-variant" />
                  <input type="text" value={receiverName} onChange={(e) => setReceiverName(e.target.value)} placeholder="نام تحویل‌گیرنده" className="px-2 py-1 rounded-lg bg-white dark:bg-dark-surface-container-low border border-light-outline-variant" />
                </div>
              )}
            </div>

            <div className="flex flex-wrap justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setComposerOpen(false)}
                className="px-4 py-2 rounded-xl bg-light-surface-container dark:bg-dark-surface-container text-[12px] font-semibold cursor-pointer"
              >
                انصراف
              </button>
              <button
                type="button"
                onClick={() => submitInvoiceRecord(true, false)}
                className="px-4 py-2 rounded-xl bg-indigo-600 text-white text-[12px] font-semibold cursor-pointer"
              >
                ذخیره در صف رزرو موقت
              </button>
              <button
                type="button"
                onClick={() => submitInvoiceRecord(false, true)}
                className="bh-btn-secondary min-h-[38px] md:min-h-[36px] px-4 rounded-xl text-[12px] font-semibold cursor-pointer whitespace-nowrap"
              >
                ثبت و فاکتور بعدی (Alt+Enter)
              </button>
              <button
                type="submit"
                className="bh-btn-primary min-h-[38px] md:min-h-[36px] px-5 rounded-xl text-[12px] font-bold cursor-pointer whitespace-nowrap"
              >
                {editingInvoice ? 'ذخیره تغییرات فاکتور' : 'ثبت و صدور فاکتور'}
              </button>
            </div>
          </motion.form>
        </motion.div>
        </ModalPortal>
      )}
      </AnimatePresence>

      {/* Mixed Settlement (F9) Modal */}
      <AnimatePresence>
      {mixedSettleTarget && (
        <InvoiceMixedSettleModal
          key="invoice-mixed-settle-modal"
          target={mixedSettleTarget}
          currencyUnit={currencyUnit}
          mixCash={mixCash}
          mixBank={mixBank}
          mixCheque={mixCheque}
          mixFxRate={mixFxRate}
          setMixCash={setMixCash}
          setMixBank={setMixBank}
          setMixCheque={setMixCheque}
          setMixFxRate={setMixFxRate}
          onClose={() => setMixedSettleTarget(null)}
          onSubmit={() => {
            onMixedSettleInvoice(
              mixedSettleTarget.id,
              Math.max(0, Number(mixCash) || 0),
              Math.max(0, Number(mixBank) || 0),
              Math.max(0, Number(mixCheque) || 0),
              mixedSettleTarget.currencyCode !== 'IRR'
                ? Math.max(1, Number(mixFxRate) || mixedSettleTarget.exchangeRate || 1)
                : undefined
            );
            setMixedSettleTarget(null);
          }}
        />
      )}
      </AnimatePresence>

      {/* Consolidated Statement Modal */}
      <AnimatePresence>
      {consolidatedOpen && (
        <InvoiceConsolidatedStatementModal
          key="invoice-consolidated-statement-modal"
          parties={parties}
          invoices={invoices}
          selectedParty={consolidatedParty}
          onChangeParty={setConsolidatedParty}
          currencyUnit={currencyUnit}
          onClose={() => setConsolidatedOpen(false)}
        />
      )}
      </AnimatePresence>

      {/* Split Compare Two Invoices Modal */}
      <AnimatePresence>
      {compareModalOpen && (
        <InvoiceCompareModal
          key="invoice-compare-modal"
          invoices={invoices}
          leftId={compareLeftId}
          rightId={compareRightId}
          setLeftId={setCompareLeftId}
          setRightId={setCompareRightId}
          currencyUnit={currencyUnit}
          onClose={() => setCompareModalOpen(false)}
        />
      )}
      </AnimatePresence>
      <QuickPeekCard
        open={Boolean(quickPeekInv)}
        title={quickPeekInv ? `فاکتور ${quickPeekInv.invoiceNumber}` : ''}
        subtitle={quickPeekInv?.partyName}
        badge={quickPeekInv?.status}
        badgeTone={
          quickPeekInv?.status === 'تسویه شده'
            ? 'success'
            : quickPeekInv?.status === 'ابطال‌شده' || quickPeekInv?.status === 'نیازمند اقدام'
            ? 'danger'
            : 'warning'
        }
        fields={
          quickPeekInv
            ? [
                { label: 'تاریخ صدور', value: toPersianDigits(quickPeekInv.date), mono: true },
                { label: 'سررسید', value: toPersianDigits(quickPeekInv.dueDate), mono: true },
                { label: 'مبلغ کل', value: formatMoney(quickPeekInv.amount, currencyUnit), tone: 'accent' },
                {
                  label: 'مانده باز',
                  value: formatMoney(quickPeekInv.creditAmount, currencyUnit),
                  tone: quickPeekInv.creditAmount > 0 ? 'danger' : 'success',
                },
                { label: 'نوع فاکتور', value: INVOICE_TYPE_LABELS[quickPeekInv.invoiceType] },
                { label: 'تعداد اقلام', value: `${toPersianDigits(quickPeekInv.items.length)} ردیف` },
              ]
            : []
        }
        onClose={() => setQuickPeekInv(null)}
        onOpenFull={quickPeekInv ? () => setInspectedInvoice(quickPeekInv) : undefined}
        fullLabel="مشاهده جزئیات کامل فاکتور"
      />
      {selectedIds.length === 0 && (
        <MobileTableStatusBar count={filteredInvoices.length} label="فاکتور" />
      )}
      {onBulkImportInvoices && (
        <BulkExcelImportModal<InvoiceRecord>
          open={bulkExcelOpen}
          onClose={() => setBulkExcelOpen(false)}
          title="ورود دسته‌ای فاکتورها از فایل اکسل / هلو / CSV"
          subtitle="ردیف‌های هم‌شماره به‌صورت خودکار در یک فاکتور چندردیفه تجمیع و همراه با کسر FIFO و سند حسابداری ثبت می‌شوند"
          templateKind="invoices"
          entityUnitLabel="فاکتور"
          parseRows={parseHolooInvoiceRows}
          previewColumns={[
            { header: 'شماره فاکتور', render: (inv) => <span className="font-mono font-bold">{inv.invoiceNumber}</span> },
            { header: 'نوع', render: (inv) => INVOICE_TYPE_LABELS[inv.invoiceType] },
            { header: 'طرف‌حساب', render: (inv) => <span className="font-semibold">{inv.partyName}</span> },
            { header: 'تعداد اقلام', render: (inv) => `${toPersianDigits(inv.items.length)} ردیف` },
            { header: 'مبلغ کل', render: (inv) => <span className="tabular-nums font-bold">{formatMoney(inv.amount, currencyUnit)}</span> },
          ]}
          confirmLabel={(count) => `ثبت ${toPersianDigits(count)} فاکتور و صدور اسناد خودکار`}
          onConfirm={(imported) => onBulkImportInvoices(imported)}
        />
      )}
    </div>
  );
};
