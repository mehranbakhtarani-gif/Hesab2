import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useOverlayState } from './useOverlayState';
import { useShellPreferences } from './useShellPreferences';
import {
  generateNextDocNumber,
  mergeRecordsByKey,
  type UndoPayload,
} from '../core/services/appHelpers';
import { getActiveDeviceShortCode } from '../core/sync/types';
import { isDateInLockedPeriod } from '../core/services/holooCorporateEngine';
import {
  normalizeShamsiDatePadded,
  validateJournalForPosting,
} from '../core/domain/accountingPrimitives';
import { INITIAL_OFFLINE_QUEUE } from '../core/services/parityEngines';
import {
  type EnterprisePlusState,
  loadEnterprisePlusState,
} from '../core/services/enterprisePlusStore';
import { isEditableTarget } from './useAccountingShortcuts';
import {
  applyInvoiceInventoryAndFifo,
  buildFreshStoreOpeningData,
  buildReversalJournalEntry,
  buildSimpleCashflowEntry,
  prepareInvoiceIssueWithSettlement,
  seedInitialFifoLayers,
} from '../core/domain/accountingCore';
import {
  ackMeshRelayMessages,
  broadcastMeshPacket,
  clearIndexedDbVault,
  ensureLocalMeshIdentity,
  fetchMeshRelayAcks,
  loadPairedPeersFromIdb,
  MESH_CHANNEL_NAME,
  MeshDeltaPacket,
  mirrorToIndexedDb,
  pollMeshRelayInbox,
  pushMeshRelayPacket,
  recoverMissingKeysFromIndexedDb,
  registerMeshRelayDevice,
  revokePairedPeerInIdb,
  saveAutoSnapshotToIdb,
} from '../core/storage/indexedDbVault';
import {
  DEFAULT_COMPANY_SETTINGS,
  DEFAULT_CURRENCY_RATES,
  DEFAULT_INVOICE_FILTER_PRESETS,
  DEFAULT_INVOICE_SETTINGS,
  DEFAULT_USER_PREFERENCES,
  getTodayShamsi,
  INITIAL_ASSETS,
  INITIAL_AUDIT_LOGS,
  INITIAL_BANK_TXS,
  INITIAL_CHEQUES,
  INITIAL_INVENTORY,
  INITIAL_INVOICES,
  INITIAL_JOURNAL_ENTRIES,
  INITIAL_MOVEMENTS,
  INITIAL_NOTIFICATIONS,
  RBAC_ROLE_PRESETS,
  toPersianDigits,
  USER_ROLE_LABELS,
} from '../core/domain/accountingData';
import {
  DEFAULT_AI_MODELS,
  INITIAL_ACCOUNTS,
  INITIAL_BANK_LOANS,
  INITIAL_BOM_FORMULAS,
  INITIAL_COST_CENTERS,
  INITIAL_DYE_LOTS,
  INITIAL_EMPLOYEES,
  INITIAL_IMPORT_DOSSIERS,
  INITIAL_INSTALLMENT_PLANS,
  INITIAL_OPERATORS,
  INITIAL_PARTIES,
  INITIAL_PETTY_CASH,
  INITIAL_RECURRING_VOUCHERS,
  INITIAL_SUBCONTRACT_JOBS,
  INITIAL_VOUCHER_TEMPLATES,
  INITIAL_WAREHOUSE_SLIPS,
  isTabAllowedForRole,
  playAudioCue,
  UI_ACCENT_PRESETS,
} from '../core/services/enterpriseEngines';
import {
  createFullBackupSnapshot,
  FullBackupSnapshot,
  loadStored,
  markRealStoreStarted,
  resetAllDemoData,
  saveStored,
  STORAGE_KEYS,
} from '../core/storage/localStorage';
import {
  AccountNode,
  AuditLogEntry,
  BankLoanRecord,
  BankTransaction,
  BomFormulaRecord,
  ChequeItem,
  CompanySettings,
  CostCenterRecord,
  CurrencyRate,
  DyeLotRecord,
  EmployeeRecord,
  FifoCostLayer,
  FixedAsset,
  FreshStoreSetupInput,
  ImportDossier,
  InstallmentPlanRecord,
  InventoryItem,
  InvoiceInitialSettlement,
  InvoicePrintSettings,
  InvoiceRecord,
  JournalEntry,
  LocalAiModelConfig,
  LocalSnapshotRecord,
  NavTab,
  NotificationItem,
  OfflineQueueItem,
  PartyRecord,
  PettyCashFund,
  RbacOperatorRecord,
  RecurringVoucherRule,
  SavedInvoiceFilterPreset,
  SimpleCashflowEntryInput,
  SimpleCashflowKind,
  SubcontractJob,
  UserPreferences,
  UserRole,
  VoiceLaunchPageContext,
  VoucherTemplateRecord,
  WarehouseMovement,
  WarehouseSlipRecord,
} from '../core/domain/types';


export function useAccountingApp() {
  const {
    activeTab,
    setActiveTab,
    themeMode,
    setThemeMode,
    navLayoutMode,
    toggleNavLayoutMode,
    fullWidthMode,
    toggleFullWidthMode,
    fontScale,
    setFontScale,
    highContrast,
    setHighContrast,
    recentTabs,
    setRecentTabs,
    sidebarPinned,
    toggleSidebarPinned,
    pinnedModules,
    togglePinModule,
    zenTableMode,
    setZenTableMode,
    compactHeaderNav,
    setCompactHeaderNav,
    isOnline,
    deferredPwaPrompt,
    setDeferredPwaPrompt,
  } = useShellPreferences();

  const {
    quickSearchOpen,
    setQuickSearchOpen,
    aiAssistantOpen,
    setAiAssistantOpen,
    voiceLaunchRequest,
    setVoiceLaunchRequest,
    encryptedBackupModalOpen,
    setEncryptedBackupModalOpen,
    quickCashflowOpen,
    setQuickCashflowOpen,
    quickCashflowInitialKind,
    setQuickCashflowInitialKind,
    freshStoreWizardOpen,
    setFreshStoreWizardOpen,
    settingsModalOpen,
    setSettingsModalOpen,
    settingsInitialTab,
    setSettingsInitialTab,
    auditLogOpen,
    setAuditLogOpen,
    reconcileOpen,
    setReconcileOpen,
    calculatorOpen,
    setCalculatorOpen,
    timeMachineOpen,
    setTimeMachineOpen,
    systemHealthOpen,
    setSystemHealthOpen,
    shortcutHelpOpen,
    setShortcutHelpOpen,
    onboardingOpen,
    setOnboardingOpen,
    mobileQuickEntryOpen,
    setMobileQuickEntryOpen,
    sessionLocked,
    setSessionLocked,
    newJournalModalOpen,
    setNewJournalModalOpen,
    editingJournal,
    setEditingJournal,
    invoiceComposerSignal,
    setInvoiceComposerSignal,
    invoiceComposerTypeSignal,
    setInvoiceComposerTypeSignal,
    actionPaletteOpen,
    setActionPaletteOpen,
    offlineGuideOpen,
    setOfflineGuideOpen,
    offlineQueueOpen,
    setOfflineQueueOpen,
    conflictItemTarget,
    setConflictItemTarget,
    journalPrefill,
    setJournalPrefill,
    selectedAccount,
    setSelectedAccount,
    printTarget,
    setPrintTarget,
    sendCustomerInvoice,
    setSendCustomerInvoice,
  } = useOverlayState();

  const [role, setRole] = useState<UserRole>(() =>
    loadStored<UserRole>(STORAGE_KEYS.role, 'chief_accountant')
  );

  // Core ERP State persisted in localStorage
  const [journals, setJournals] = useState<JournalEntry[]>(() =>
    loadStored(STORAGE_KEYS.journals, INITIAL_JOURNAL_ENTRIES)
  );
  const [invoices, setInvoices] = useState<InvoiceRecord[]>(() =>
    loadStored(STORAGE_KEYS.invoices, INITIAL_INVOICES)
  );
  const [cheques, setCheques] = useState<ChequeItem[]>(() =>
    loadStored(STORAGE_KEYS.cheques, INITIAL_CHEQUES)
  );
  const [assets, setAssets] = useState<FixedAsset[]>(() =>
    loadStored(STORAGE_KEYS.assets, INITIAL_ASSETS)
  );
  const [inventory, setInventory] = useState<InventoryItem[]>(() =>
    loadStored(STORAGE_KEYS.inventory, INITIAL_INVENTORY)
  );
  const [movements, setMovements] = useState<WarehouseMovement[]>(() =>
    loadStored(STORAGE_KEYS.movements, INITIAL_MOVEMENTS)
  );
  const [bankTxs, setBankTxs] = useState<BankTransaction[]>(() =>
    loadStored(STORAGE_KEYS.bankTxs, INITIAL_BANK_TXS)
  );
  const [currencies, setCurrencies] = useState<CurrencyRate[]>(() =>
    loadStored(STORAGE_KEYS.currencies, DEFAULT_CURRENCY_RATES)
  );
  const [parties, setParties] = useState<PartyRecord[]>(() =>
    loadStored(STORAGE_KEYS.parties, INITIAL_PARTIES)
  );
  const [operators, setOperators] = useState<RbacOperatorRecord[]>(() =>
    loadStored(STORAGE_KEYS.operators, INITIAL_OPERATORS)
  );
  const [snapshots, setSnapshots] = useState<LocalSnapshotRecord[]>(() =>
    loadStored(STORAGE_KEYS.snapshots, [])
  );
  const [aiModels, setAiModels] = useState<LocalAiModelConfig[]>(() =>
    loadStored(STORAGE_KEYS.aiModels, DEFAULT_AI_MODELS)
  );
  const [voucherTemplates, setVoucherTemplates] = useState<VoucherTemplateRecord[]>(() =>
    loadStored(STORAGE_KEYS.voucherTemplates, INITIAL_VOUCHER_TEMPLATES)
  );
  const [pettyCash, setPettyCash] = useState<PettyCashFund[]>(() =>
    loadStored(STORAGE_KEYS.pettyCash, INITIAL_PETTY_CASH)
  );
  const [recurringVouchers, setRecurringVouchers] = useState<RecurringVoucherRule[]>(() =>
    loadStored(STORAGE_KEYS.recurringVouchers, INITIAL_RECURRING_VOUCHERS)
  );
  const [bankLoans, setBankLoans] = useState<BankLoanRecord[]>(() =>
    loadStored(STORAGE_KEYS.bankLoans, INITIAL_BANK_LOANS)
  );
  const [dyeLots, setDyeLots] = useState<DyeLotRecord[]>(() =>
    loadStored(STORAGE_KEYS.dyeLots, INITIAL_DYE_LOTS)
  );
  const [warehouseSlips, setWarehouseSlips] = useState<WarehouseSlipRecord[]>(() =>
    loadStored(STORAGE_KEYS.warehouseSlips, INITIAL_WAREHOUSE_SLIPS)
  );
  const [bomFormulas, setBomFormulas] = useState<BomFormulaRecord[]>(() =>
    loadStored(STORAGE_KEYS.bomFormulas, INITIAL_BOM_FORMULAS)
  );
  const [installments, setInstallments] = useState<InstallmentPlanRecord[]>(() =>
    loadStored(STORAGE_KEYS.installments, INITIAL_INSTALLMENT_PLANS)
  );
  const [pinnedInvoices, setPinnedInvoices] = useState<string[]>(() =>
    loadStored(STORAGE_KEYS.pinnedInvoices, [])
  );

  const [accounts, setAccounts] = useState<AccountNode[]>(() =>
    loadStored(STORAGE_KEYS.accounts, INITIAL_ACCOUNTS)
  );
  const [employees, setEmployees] = useState<EmployeeRecord[]>(() =>
    loadStored(STORAGE_KEYS.employees, INITIAL_EMPLOYEES)
  );
  const [costCenters, setCostCenters] = useState<CostCenterRecord[]>(() =>
    loadStored(STORAGE_KEYS.costCenters, INITIAL_COST_CENTERS)
  );
  const [importDossiers, setImportDossiers] = useState<ImportDossier[]>(() =>
    loadStored(STORAGE_KEYS.importDossiers, INITIAL_IMPORT_DOSSIERS)
  );
  const [subcontractJobs, setSubcontractJobs] = useState<SubcontractJob[]>(() =>
    loadStored(STORAGE_KEYS.subcontractJobs, INITIAL_SUBCONTRACT_JOBS)
  );
  const [enterprisePlus, setEnterprisePlus] = useState<EnterprisePlusState>(() =>
    loadEnterprisePlusState(
      loadStored(STORAGE_KEYS.employees, INITIAL_EMPLOYEES),
      loadStored(STORAGE_KEYS.parties, INITIAL_PARTIES)
    )
  );
  const [fifoLayers, setFifoLayers] = useState<FifoCostLayer[]>(() => {
    const stored = loadStored<FifoCostLayer[]>(STORAGE_KEYS.fifoLayers, []);
    if (stored.length > 0) return stored;
    const inv = loadStored(STORAGE_KEYS.inventory, INITIAL_INVENTORY);
    return seedInitialFifoLayers(inv);
  });

  const [auditLogs, setAuditLogs] = useState<AuditLogEntry[]>(() =>
    loadStored(STORAGE_KEYS.auditLogs, INITIAL_AUDIT_LOGS)
  );
  const [notifications, setNotifications] = useState<NotificationItem[]>(() =>
    loadStored(STORAGE_KEYS.notifications, INITIAL_NOTIFICATIONS)
  );
  const [savedFilterPresets, setSavedFilterPresets] = useState<SavedInvoiceFilterPreset[]>(() =>
    loadStored(STORAGE_KEYS.filterPresets, DEFAULT_INVOICE_FILTER_PRESETS)
  );

  // Settings State
  const [company, setCompany] = useState<CompanySettings>(() =>
    loadStored(STORAGE_KEYS.company, DEFAULT_COMPANY_SETTINGS)
  );
  const [invoiceSettings, setInvoiceSettings] = useState<InvoicePrintSettings>(() =>
    loadStored(STORAGE_KEYS.invoiceSettings, DEFAULT_INVOICE_SETTINGS)
  );
  const [userPrefs, setUserPrefs] = useState<UserPreferences>(() =>
    loadStored(STORAGE_KEYS.userPrefs, DEFAULT_USER_PREFERENCES)
  );
  // Modals & Drawers State
  const [offlineQueue, setOfflineQueue] = useState<OfflineQueueItem[]>(() =>
    loadStored(STORAGE_KEYS.offlineQueue, INITIAL_OFFLINE_QUEUE)
  );
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const [lastUndo, setLastUndo] = useState<UndoPayload | null>(null);
  const [idbReady, setIdbReady] = useState(false);
  const undoTimerRef = useRef<number | null>(null);
  const localTabIdRef = useRef(`tab-${Math.random().toString(36).slice(2, 10)}`);
  const relaySyncingRef = useRef(false);
  const relayFailCountRef = useRef(0);

  const audioEnabled = userPrefs.audioFeedbackEnabled !== false;

  const showToast = useCallback((msg: string, withUndo?: UndoPayload) => {
    setToastMsg(msg);
    if (withUndo) {
      setLastUndo(withUndo);
    } else {
      setLastUndo(null);
    }
    if (undoTimerRef.current) window.clearTimeout(undoTimerRef.current);
    undoTimerRef.current = window.setTimeout(() => {
      setToastMsg((prev) => (prev === msg ? null : prev));
      setLastUndo(null);
    }, withUndo ? 5500 : 3400);
  }, []);

  const dismissToast = useCallback(() => {
    if (undoTimerRef.current) {
      window.clearTimeout(undoTimerRef.current);
      undoTimerRef.current = null;
    }
    setToastMsg(null);
    setLastUndo(null);
  }, []);

  const handlePerformUndo = useCallback(() => {
    if (!lastUndo) return;
    setJournals(lastUndo.journals);
    setInvoices(lastUndo.invoices);
    setCheques(lastUndo.cheques);
    if (lastUndo.inventory) setInventory(lastUndo.inventory);
    if (lastUndo.movements) setMovements(lastUndo.movements);
    if (lastUndo.fifoLayers) setFifoLayers(lastUndo.fifoLayers);
    const lbl = lastUndo.label;
    setLastUndo(null);
    playAudioCue('click', audioEnabled);
    showToast(`عملیات «${lbl}» با موفقیت بازگردانی شد.`);
  }, [lastUndo, audioEnabled, showToast]);

  const appendAudit = (
    action: string,
    module: string,
    details: string,
    meta?: {
      entityRef?: string;
      beforeSnapshot?: Record<string, unknown>;
      afterSnapshot?: Record<string, unknown>;
    }
  ) => {
    const entry: AuditLogEntry = {
      id: `aud-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      timestamp: getTodayShamsi(),
      user: userPrefs.displayName,
      role,
      action,
      module,
      details,
      entityRef: meta?.entityRef,
      beforeSnapshot: meta?.beforeSnapshot,
      afterSnapshot: meta?.afterSnapshot,
    };
    setAuditLogs((prev) => [entry, ...prev]);
  };


  useEffect(() => {
    const preset = UI_ACCENT_PRESETS.find((p) => p.id === userPrefs.uiAccentPreset) ?? UI_ACCENT_PRESETS[0];
    const custom = userPrefs.customThemeColors;
    const primaryHex =
      custom?.primaryHex && custom.primaryHex.toLowerCase() !== '#b50c08'
        ? custom.primaryHex
        : themeMode === 'light'
          ? preset.primaryHex
          : preset.darkPrimaryHex;
    const rootStyle = document.documentElement.style;
    rootStyle.setProperty('--accent-primary', primaryHex);
    rootStyle.setProperty('--color-light-primary', custom?.primaryHex || primaryHex);
    if (custom?.accentHex) rootStyle.setProperty('--color-light-tertiary', custom.accentHex);
    if (custom?.warningHex) rootStyle.setProperty('--color-warning', custom.warningHex);
    if (custom?.dangerHex) rootStyle.setProperty('--color-light-error', custom.dangerHex);
  }, [userPrefs.uiAccentPreset, userPrefs.customThemeColors, themeMode]);


  // IndexedDB cache-wipe recovery on mount (before enabling write-through mirroring)
  useEffect(() => {
    let active = true;
    recoverMissingKeysFromIndexedDb(Object.values(STORAGE_KEYS))
      .then(({ recoveredKeys, recoveredValues }) => {
        if (!active) return;
        if (recoveredKeys.length > 0) {
          if (recoveredValues[STORAGE_KEYS.journals]) setJournals(recoveredValues[STORAGE_KEYS.journals] as JournalEntry[]);
          if (recoveredValues[STORAGE_KEYS.invoices]) setInvoices(recoveredValues[STORAGE_KEYS.invoices] as InvoiceRecord[]);
          if (recoveredValues[STORAGE_KEYS.cheques]) setCheques(recoveredValues[STORAGE_KEYS.cheques] as ChequeItem[]);
          if (recoveredValues[STORAGE_KEYS.assets]) setAssets(recoveredValues[STORAGE_KEYS.assets] as FixedAsset[]);
          if (recoveredValues[STORAGE_KEYS.inventory]) setInventory(recoveredValues[STORAGE_KEYS.inventory] as InventoryItem[]);
          if (recoveredValues[STORAGE_KEYS.movements]) setMovements(recoveredValues[STORAGE_KEYS.movements] as WarehouseMovement[]);
          if (recoveredValues[STORAGE_KEYS.fifoLayers]) setFifoLayers(recoveredValues[STORAGE_KEYS.fifoLayers] as FifoCostLayer[]);
          if (recoveredValues[STORAGE_KEYS.bankTxs]) setBankTxs(recoveredValues[STORAGE_KEYS.bankTxs] as BankTransaction[]);
          if (recoveredValues[STORAGE_KEYS.currencies]) setCurrencies(recoveredValues[STORAGE_KEYS.currencies] as CurrencyRate[]);
          if (recoveredValues[STORAGE_KEYS.parties]) setParties(recoveredValues[STORAGE_KEYS.parties] as PartyRecord[]);
          if (recoveredValues[STORAGE_KEYS.accounts]) setAccounts(recoveredValues[STORAGE_KEYS.accounts] as AccountNode[]);
          if (recoveredValues[STORAGE_KEYS.employees]) setEmployees(recoveredValues[STORAGE_KEYS.employees] as EmployeeRecord[]);
          if (recoveredValues[STORAGE_KEYS.costCenters]) setCostCenters(recoveredValues[STORAGE_KEYS.costCenters] as CostCenterRecord[]);
          if (recoveredValues[STORAGE_KEYS.importDossiers]) setImportDossiers(recoveredValues[STORAGE_KEYS.importDossiers] as ImportDossier[]);
          if (recoveredValues[STORAGE_KEYS.subcontractJobs]) setSubcontractJobs(recoveredValues[STORAGE_KEYS.subcontractJobs] as SubcontractJob[]);
          if (recoveredValues[STORAGE_KEYS.operators]) setOperators(recoveredValues[STORAGE_KEYS.operators] as RbacOperatorRecord[]);
          if (recoveredValues[STORAGE_KEYS.snapshots]) setSnapshots(recoveredValues[STORAGE_KEYS.snapshots] as LocalSnapshotRecord[]);
          if (recoveredValues[STORAGE_KEYS.company]) setCompany(recoveredValues[STORAGE_KEYS.company] as CompanySettings);
          if (recoveredValues[STORAGE_KEYS.invoiceSettings]) setInvoiceSettings(recoveredValues[STORAGE_KEYS.invoiceSettings] as InvoicePrintSettings);
          if (recoveredValues[STORAGE_KEYS.userPrefs]) setUserPrefs(recoveredValues[STORAGE_KEYS.userPrefs] as UserPreferences);
          if (recoveredValues[STORAGE_KEYS.role]) setRole(recoveredValues[STORAGE_KEYS.role] as UserRole);
          if (recoveredValues[STORAGE_KEYS.enterprisePlus]) {
            setEnterprisePlus(recoveredValues[STORAGE_KEYS.enterprisePlus] as EnterprisePlusState);
          }
          showToast(
            `${toPersianDigits(recoveredKeys.length)} کلید اطلاعاتی پس از پاک شدن کش مرورگر، به‌صورت خودکار از مخزن پایدار IndexedDB بازیابی شد.`
          );
        }
      })
      .finally(() => {
        if (active) setIdbReady(true);
      });
    return () => {
      active = false;
    };
  }, [showToast]);

  const persistDomainKey = useCallback(
    <T,>(key: string, value: T) => {
      saveStored(key, value);
      if (idbReady) {
        void mirrorToIndexedDb(key, value);
      }
    },
    [idbReady]
  );

  // Persist domain states cleanly to localStorage + IndexedDB vault
  useEffect(() => persistDomainKey(STORAGE_KEYS.role, role), [role, persistDomainKey]);
  useEffect(() => persistDomainKey(STORAGE_KEYS.journals, journals), [journals, persistDomainKey]);
  useEffect(() => persistDomainKey(STORAGE_KEYS.invoices, invoices), [invoices, persistDomainKey]);
  useEffect(() => persistDomainKey(STORAGE_KEYS.cheques, cheques), [cheques, persistDomainKey]);
  useEffect(() => persistDomainKey(STORAGE_KEYS.assets, assets), [assets, persistDomainKey]);
  useEffect(() => persistDomainKey(STORAGE_KEYS.inventory, inventory), [inventory, persistDomainKey]);
  useEffect(() => persistDomainKey(STORAGE_KEYS.movements, movements), [movements, persistDomainKey]);
  useEffect(() => persistDomainKey(STORAGE_KEYS.fifoLayers, fifoLayers), [fifoLayers, persistDomainKey]);
  useEffect(() => persistDomainKey(STORAGE_KEYS.bankTxs, bankTxs), [bankTxs, persistDomainKey]);
  useEffect(() => persistDomainKey(STORAGE_KEYS.currencies, currencies), [currencies, persistDomainKey]);
  useEffect(() => persistDomainKey(STORAGE_KEYS.parties, parties), [parties, persistDomainKey]);
  useEffect(() => persistDomainKey(STORAGE_KEYS.accounts, accounts), [accounts, persistDomainKey]);
  useEffect(() => persistDomainKey(STORAGE_KEYS.employees, employees), [employees, persistDomainKey]);
  useEffect(() => persistDomainKey(STORAGE_KEYS.costCenters, costCenters), [costCenters, persistDomainKey]);
  useEffect(() => persistDomainKey(STORAGE_KEYS.importDossiers, importDossiers), [importDossiers, persistDomainKey]);
  useEffect(() => persistDomainKey(STORAGE_KEYS.subcontractJobs, subcontractJobs), [subcontractJobs, persistDomainKey]);
  useEffect(() => persistDomainKey(STORAGE_KEYS.operators, operators), [operators, persistDomainKey]);
  useEffect(() => persistDomainKey(STORAGE_KEYS.snapshots, snapshots), [snapshots, persistDomainKey]);
  useEffect(() => persistDomainKey(STORAGE_KEYS.aiModels, aiModels), [aiModels, persistDomainKey]);
  useEffect(() => persistDomainKey(STORAGE_KEYS.voucherTemplates, voucherTemplates), [voucherTemplates, persistDomainKey]);
  useEffect(() => persistDomainKey(STORAGE_KEYS.pettyCash, pettyCash), [pettyCash, persistDomainKey]);
  useEffect(() => persistDomainKey(STORAGE_KEYS.recurringVouchers, recurringVouchers), [recurringVouchers, persistDomainKey]);
  useEffect(() => persistDomainKey(STORAGE_KEYS.bankLoans, bankLoans), [bankLoans, persistDomainKey]);
  useEffect(() => persistDomainKey(STORAGE_KEYS.dyeLots, dyeLots), [dyeLots, persistDomainKey]);
  useEffect(() => persistDomainKey(STORAGE_KEYS.warehouseSlips, warehouseSlips), [warehouseSlips, persistDomainKey]);
  useEffect(() => persistDomainKey(STORAGE_KEYS.bomFormulas, bomFormulas), [bomFormulas, persistDomainKey]);
  useEffect(() => persistDomainKey(STORAGE_KEYS.installments, installments), [installments, persistDomainKey]);
  useEffect(() => persistDomainKey(STORAGE_KEYS.pinnedInvoices, pinnedInvoices), [pinnedInvoices, persistDomainKey]);
  useEffect(() => persistDomainKey(STORAGE_KEYS.offlineQueue, offlineQueue), [offlineQueue, persistDomainKey]);
  useEffect(() => persistDomainKey(STORAGE_KEYS.auditLogs, auditLogs), [auditLogs, persistDomainKey]);
  useEffect(() => persistDomainKey(STORAGE_KEYS.notifications, notifications), [notifications, persistDomainKey]);
  useEffect(() => persistDomainKey(STORAGE_KEYS.filterPresets, savedFilterPresets), [savedFilterPresets, persistDomainKey]);
  useEffect(() => persistDomainKey(STORAGE_KEYS.company, company), [company, persistDomainKey]);
  useEffect(() => persistDomainKey(STORAGE_KEYS.invoiceSettings, invoiceSettings), [invoiceSettings, persistDomainKey]);
  useEffect(() => persistDomainKey(STORAGE_KEYS.userPrefs, userPrefs), [userPrefs, persistDomainKey]);
  useEffect(() => persistDomainKey(STORAGE_KEYS.enterprisePlus, enterprisePlus), [enterprisePlus, persistDomainKey]);

  // Debounced rolling IndexedDB snapshots on core accounting mutations
  useEffect(() => {
    if (!idbReady) return;
    const t = window.setTimeout(() => {
      const snapObj = createFullBackupSnapshot();
      void saveAutoSnapshotToIdb({
        id: `auto-${Date.now()}`,
        label: `پشتیبان خودکار (${toPersianDigits(journals.length)} سند، ${toPersianDigits(invoices.length)} فاکتور، ${toPersianDigits(inventory.length)} کالا)`,
        createdAt: new Date().toISOString(),
        payloadJson: JSON.stringify(snapObj),
      });
    }, 3500);
    return () => window.clearTimeout(t);
  }, [idbReady, journals.length, invoices.length, cheques.length, inventory.length, assets.length]);

  const applyIncomingMeshPacket = useCallback(
    (pkt: MeshDeltaPacket) => {
      if (!pkt || pkt.fromDeviceId === localTabIdRef.current) return;
      if (pkt.type === 'PING') {
        showToast(`پالس همگام‌سازی P2P از «${pkt.fromName || 'تب دیگر'}» دریافت شد.`);
      } else if (pkt.type === 'HEALTH_PING') {
        broadcastMeshPacket({
          type: 'HEALTH_ACK',
          fromDeviceId: localTabIdRef.current,
          fromName: userPrefs.deviceName || userPrefs.displayName,
          sentAt: new Date().toISOString(),
        });
      } else if (pkt.type === 'HEALTH_ACK') {
        showToast(`ایستگاه همتا «${pkt.fromName}» آنلاین و آماده همگام‌سازی است.`);
      } else if (pkt.type === 'REVOKE_PEER' && pkt.targetDeviceId) {
        void revokePairedPeerInIdb(pkt.targetDeviceId, false);
        showToast('دسترسی دستگاه همتا لغو و همگام شد.');
      } else if (pkt.type === 'STATE_DELTA' && pkt.storageKey && pkt.payload !== undefined) {
        const policy = userPrefs.p2pConflictPolicy ?? 'lww';
        if (policy === 'manual') {
          setOfflineQueue((prev) => [
            {
              id: `oq-conf-${Date.now()}`,
              module: pkt.storageKey === STORAGE_KEYS.invoices ? 'invoices' : 'journals',
              title: `تغییر همزمان از ${pkt.fromName}`,
              timestamp: getTodayShamsi(),
              status: 'conflict',
              retryCount: 0,
              payloadSummary: `تغییر دلتای P2P روی کلید ${pkt.storageKey}`,
              localVersion: 'نسخه محلی فعلی',
              serverVersion: `داده ارسالی ${pkt.fromName}`,
            },
            ...prev,
          ]);
          showToast(`تداخل همگام‌سازی P2P از «${pkt.fromName}» برای بررسی دستی ثبت شد.`);
          return;
        }
        if (pkt.storageKey === STORAGE_KEYS.journals) {
          setJournals((prev) => mergeRecordsByKey(prev, pkt.payload as JournalEntry[], (r) => r.id));
        } else if (pkt.storageKey === STORAGE_KEYS.invoices) {
          setInvoices((prev) => mergeRecordsByKey(prev, pkt.payload as InvoiceRecord[], (r) => r.id));
        } else if (pkt.storageKey === STORAGE_KEYS.cheques) {
          setCheques((prev) => mergeRecordsByKey(prev, pkt.payload as ChequeItem[], (r) => r.id));
        } else if (pkt.storageKey === STORAGE_KEYS.inventory) {
          setInventory((prev) => mergeRecordsByKey(prev, pkt.payload as InventoryItem[], (r) => r.id));
        } else if (pkt.storageKey === STORAGE_KEYS.fifoLayers) {
          setFifoLayers((prev) => mergeRecordsByKey(prev, pkt.payload as FifoCostLayer[], (r) => r.id));
        } else if (pkt.storageKey === STORAGE_KEYS.parties) {
          setParties((prev) => mergeRecordsByKey(prev, pkt.payload as PartyRecord[], (r) => r.id));
        } else if (pkt.storageKey === STORAGE_KEYS.movements) {
          setMovements((prev) => mergeRecordsByKey(prev, pkt.payload as WarehouseMovement[], (r) => r.id));
        } else if (pkt.storageKey === STORAGE_KEYS.bankTxs) {
          setBankTxs((prev) => mergeRecordsByKey(prev, pkt.payload as BankTransaction[], (r) => r.id));
        } else if (pkt.storageKey === STORAGE_KEYS.assets) {
          setAssets((prev) => mergeRecordsByKey(prev, pkt.payload as FixedAsset[], (r) => r.id));
        } else if (pkt.storageKey === STORAGE_KEYS.accounts) {
          setAccounts((prev) => mergeRecordsByKey(prev, pkt.payload as AccountNode[], (r) => r.code));
        } else if (pkt.storageKey === STORAGE_KEYS.currencies) {
          setCurrencies((prev) => mergeRecordsByKey(prev, pkt.payload as CurrencyRate[], (r) => r.code));
        } else if (pkt.storageKey === STORAGE_KEYS.enterprisePlus && pkt.payload && typeof pkt.payload === 'object') {
          setEnterprisePlus((prev) => ({ ...prev, ...(pkt.payload as Partial<EnterprisePlusState>) }));
        }
        showToast(`دلتای جدید P2P از «${pkt.fromName}» بدون حذف رکوردهای محلی ادغام شد.`);
      }
    },
    [showToast, userPrefs.deviceName, userPrefs.displayName, userPrefs.p2pConflictPolicy]
  );

  // P2P Mesh BroadcastChannel multi-tab delta sync + conflict tracking
  useEffect(() => {
    if (typeof BroadcastChannel === 'undefined') return;
    const ch = new BroadcastChannel(MESH_CHANNEL_NAME);
    ch.onmessage = (ev: MessageEvent<MeshDeltaPacket>) => {
      applyIncomingMeshPacket(ev.data);
    };
    return () => ch.close();
  }, [applyIncomingMeshPacket]);

  // Authenticated Express LAN/Network Mesh Relay delta polling & Ack tracking
  const runMeshRelaySyncRound = useCallback(async () => {
    if (!userPrefs.meshRelayEnabled || !isOnline || !idbReady) return;
    if (relaySyncingRef.current) return;
    relaySyncingRef.current = true;
    try {
      const deviceName = userPrefs.deviceName || userPrefs.displayName || 'ایستگاه حسابداری';
      await registerMeshRelayDevice({
        relayBaseUrl: userPrefs.meshRelayUrl,
        deviceName,
      });
      const identity = await ensureLocalMeshIdentity();
      const peers = await loadPairedPeersFromIdb();
      const activePeerIds = new Set(peers.filter((p) => p.status === 'paired').map((p) => p.deviceId));

      const inbox = await pollMeshRelayInbox({
        relayBaseUrl: userPrefs.meshRelayUrl,
        deviceId: identity.deviceId,
      });

      const ackIds: string[] = [];
      for (const env of inbox) {
        if (env.fromDeviceId === identity.deviceId) {
          ackIds.push(env.messageId);
          continue;
        }
        // Reject un-paired or revoked devices if peers list is populated
        if (peers.length > 0 && !activePeerIds.has(env.fromDeviceId)) {
          ackIds.push(env.messageId);
          continue;
        }
        applyIncomingMeshPacket({
          type: env.type,
          fromDeviceId: env.fromDeviceId,
          fromName: env.fromName,
          storageKey: env.storageKey,
          payload: env.payload,
          targetDeviceId: env.targetDeviceId,
          sentAt: env.sentAt,
        });
        ackIds.push(env.messageId);
      }

      if (ackIds.length > 0) {
        await ackMeshRelayMessages({
          relayBaseUrl: userPrefs.meshRelayUrl,
          deviceId: identity.deviceId,
          messageIds: ackIds,
        });
      }

      const acks = await fetchMeshRelayAcks({
        relayBaseUrl: userPrefs.meshRelayUrl,
        deviceId: identity.deviceId,
        consume: true,
      });
      if (acks.length > 0) {
        setOfflineQueue((prev) =>
          prev.map((q) => (q.status === 'pending' ? { ...q, status: 'synced' } : q))
        );
      }
      relayFailCountRef.current = 0;
    } catch {
      relayFailCountRef.current = Math.min(6, relayFailCountRef.current + 1);
    } finally {
      relaySyncingRef.current = false;
    }
  }, [
    userPrefs.meshRelayEnabled,
    userPrefs.meshRelayUrl,
    userPrefs.deviceName,
    userPrefs.displayName,
    isOnline,
    idbReady,
    applyIncomingMeshPacket,
  ]);

  useEffect(() => {
    if (!userPrefs.meshRelayEnabled || !isOnline || !idbReady) return;
    const bootTimer = window.setTimeout(() => {
      if (typeof document === 'undefined' || document.visibilityState === 'visible') {
        void runMeshRelaySyncRound();
      }
    }, 6_000);
    const tick = window.setInterval(() => {
      if (typeof document !== 'undefined' && document.visibilityState !== 'visible') return;
      if (relayFailCountRef.current > 0 && Math.random() > 1 / Math.pow(2, relayFailCountRef.current)) {
        return;
      }
      void runMeshRelaySyncRound();
    }, 60_000);
    return () => {
      window.clearTimeout(bootTimer);
      window.clearInterval(tick);
    };
  }, [userPrefs.meshRelayEnabled, isOnline, idbReady, runMeshRelaySyncRound]);

  useEffect(() => {
    if (userPrefs.autoBackupOnClose === false) return;
    const onUnload = () => {
      saveStored(STORAGE_KEYS.snapshots, snapshots);
    };
    window.addEventListener('beforeunload', onUnload);
    return () => window.removeEventListener('beforeunload', onUnload);
  }, [userPrefs.autoBackupOnClose, snapshots]);

  const handleRunShortcutAction = useCallback(
    (actionId: string) => {
      switch (actionId) {
        case 'new_sale':
          setActiveTab('invoices');
          setInvoiceComposerTypeSignal('sale');
          setInvoiceComposerSignal((v) => v + 1);
          break;
        case 'new_purchase':
          setActiveTab('invoices');
          setInvoiceComposerTypeSignal('purchase');
          setInvoiceComposerSignal((v) => v + 1);
          break;
        case 'new_journal':
          setEditingJournal(null);
          setJournalPrefill(null);
          setNewJournalModalOpen(true);
          break;
        case 'nav_overview':
          setActiveTab('overview');
          break;
        case 'nav_invoices':
          setActiveTab('invoices');
          break;
        case 'nav_ledger':
          setActiveTab('ledger');
          break;
        case 'nav_parties':
          setActiveTab('parties');
          break;
        case 'nav_inventory':
          setActiveTab('inventory');
          break;
        case 'nav_assets':
          setActiveTab('assets');
          break;
        case 'nav_corporate':
          setActiveTab('corporate');
          break;
        case 'nav_reports':
          setActiveTab('reports');
          break;
        case 'open_ai':
          setAiAssistantOpen((v) => !v);
          break;
        case 'open_calc':
          setCalculatorOpen((v) => !v);
          break;
        case 'open_search':
          setQuickSearchOpen((v) => !v);
          break;
        case 'open_palette':
          setActionPaletteOpen((v) => !v);
          break;
        case 'open_shortcuts':
          setShortcutHelpOpen((v) => !v);
          break;
        case 'open_offline_guide':
          setOfflineGuideOpen((v) => !v);
          break;
        case 'open_offline_queue':
          setOfflineQueueOpen((v) => !v);
          break;
        case 'open_health':
          setSystemHealthOpen((v) => !v);
          break;
        case 'open_settings':
          setSettingsInitialTab('profile');
          setSettingsModalOpen(true);
          break;
        case 'open_backup':
          setSettingsInitialTab('backup');
          setSettingsModalOpen(true);
          break;
        case 'toggle_zen':
          setZenTableMode((v) => !v);
          break;
        case 'toggle_compact_nav':
          setCompactHeaderNav((v) => !v);
          break;
        case 'toggle_density':
          setUserPrefs((prev) => ({
            ...prev,
            tableDensity: prev.tableDensity === 'compact' ? 'comfortable' : 'compact',
          }));
          break;
        case 'toggle_privacy':
          setUserPrefs((prev) => ({ ...prev, privacyBlur: !prev.privacyBlur }));
          break;
        case 'lock_session':
          setSessionLocked(true);
          break;
      }
    },
    []
  );

  // Global keyboard shortcuts (Ctrl/Cmd+K, Ctrl/Cmd+J, Alt+P, Alt+G, Alt+F, F1-F10, Escape)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (sessionLocked) return;
      const inInput = isEditableTarget(e.target);
      const lower = e.key.toLowerCase();

      if ((e.metaKey || e.ctrlKey) && lower === 'k' && !e.shiftKey) {
        e.preventDefault();
        setQuickSearchOpen((v) => !v);
        return;
      }
      if ((e.metaKey || e.ctrlKey) && e.shiftKey && lower === 'k') {
        e.preventDefault();
        setActionPaletteOpen((v) => !v);
        return;
      }
      if ((e.metaKey || e.ctrlKey) && lower === 'j') {
        e.preventDefault();
        setAiAssistantOpen((v) => !v);
        return;
      }
      if ((e.metaKey || e.ctrlKey) && e.shiftKey && lower === 'h') {
        e.preventDefault();
        setSystemHealthOpen((v) => !v);
        return;
      }
      if ((e.metaKey || e.ctrlKey) && lower === 'z' && !inInput && lastUndo) {
        e.preventDefault();
        handlePerformUndo();
        return;
      }
      if (e.altKey && lower === 'p') {
        e.preventDefault();
        setActionPaletteOpen((v) => !v);
        return;
      }
      if (e.altKey && lower === 'g') {
        e.preventDefault();
        setOfflineGuideOpen((v) => !v);
        return;
      }
      if (e.altKey && lower === 'f') {
        e.preventDefault();
        setZenTableMode((v) => !v);
        return;
      }
      if (e.altKey && lower === 'c') {
        e.preventDefault();
        setCalculatorOpen((v) => !v);
        return;
      }
      if (e.altKey && lower === 'h') {
        e.preventDefault();
        setUserPrefs((prev) => ({ ...prev, privacyBlur: !prev.privacyBlur }));
        return;
      }
      if (e.altKey && lower === 'd') {
        e.preventDefault();
        setUserPrefs((prev) => ({
          ...prev,
          tableDensity: prev.tableDensity === 'compact' ? 'comfortable' : 'compact',
        }));
        return;
      }
      if (e.altKey && lower === 'l') {
        e.preventDefault();
        setSessionLocked(true);
        return;
      }
      if (e.altKey && lower === 'b' && !newJournalModalOpen) {
        e.preventDefault();
        setCompactHeaderNav((v) => !v);
        return;
      }
      if (e.altKey && /^[1-5]$/.test(e.key) && !inInput) {
        const idx = Number(e.key) - 1;
        const targetTab = recentTabs[idx];
        if (targetTab) {
          e.preventDefault();
          setActiveTab(targetTab);
          return;
        }
      }

      if (e.key === 'Escape') {
        const hadModal =
          quickSearchOpen ||
          aiAssistantOpen ||
          settingsModalOpen ||
          auditLogOpen ||
          reconcileOpen ||
          timeMachineOpen ||
          systemHealthOpen ||
          shortcutHelpOpen ||
          onboardingOpen ||
          mobileQuickEntryOpen ||
          newJournalModalOpen ||
          actionPaletteOpen ||
          offlineGuideOpen ||
          offlineQueueOpen ||
          Boolean(conflictItemTarget) ||
          Boolean(sendCustomerInvoice) ||
          Boolean(printTarget) ||
          Boolean(selectedAccount);
        setQuickSearchOpen(false);
        setAiAssistantOpen(false);
        setSettingsModalOpen(false);
        setAuditLogOpen(false);
        setReconcileOpen(false);
        setTimeMachineOpen(false);
        setSystemHealthOpen(false);
        setShortcutHelpOpen(false);
        setOnboardingOpen(false);
        setMobileQuickEntryOpen(false);
        setNewJournalModalOpen(false);
        setEditingJournal(null);
        setActionPaletteOpen(false);
        setOfflineGuideOpen(false);
        setOfflineQueueOpen(false);
        setConflictItemTarget(null);
        setSendCustomerInvoice(null);
        setPrintTarget(null);
        setSelectedAccount(null);
        if (!hadModal && zenTableMode) {
          setZenTableMode(false);
        }
        return;
      }

      if (inInput || e.metaKey || e.ctrlKey || e.altKey) return;

      if (e.key === 'F1') {
        e.preventDefault();
        setShortcutHelpOpen((v) => !v);
      } else if (e.key === 'F2') {
        e.preventDefault();
        handleRunShortcutAction('new_sale');
      } else if (e.key === 'F3') {
        e.preventDefault();
        handleRunShortcutAction('new_journal');
      } else if (e.key === 'F4') {
        e.preventDefault();
        handleRunShortcutAction('new_purchase');
      } else if (e.key === 'F5') {
        e.preventDefault();
        setActiveTab('parties');
      } else if (e.key === 'F6') {
        e.preventDefault();
        setActiveTab('inventory');
      } else if (e.key === 'F7') {
        e.preventDefault();
        setActiveTab('assets');
      } else if (e.key === 'F8') {
        e.preventDefault();
        setActiveTab('corporate');
      } else if (e.key === 'F9' && activeTab !== 'invoices' && !newJournalModalOpen) {
        e.preventDefault();
        setActiveTab('reports');
      } else if (e.key === 'F10') {
        e.preventDefault();
        setActiveTab('overview');
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    lastUndo,
    handlePerformUndo,
    handleRunShortcutAction,
    activeTab,
    recentTabs,
    newJournalModalOpen,
    zenTableMode,
    quickSearchOpen,
    aiAssistantOpen,
    settingsModalOpen,
    auditLogOpen,
    reconcileOpen,
    timeMachineOpen,
    systemHealthOpen,
    shortcutHelpOpen,
    onboardingOpen,
    mobileQuickEntryOpen,
    actionPaletteOpen,
    offlineGuideOpen,
    offlineQueueOpen,
    conflictItemTarget,
    sendCustomerInvoice,
    printTarget,
    selectedAccount,
    sessionLocked,
  ]);

  // Idle auto-lock timer
  useEffect(() => {
    if (!userPrefs.idleLockMinutes || sessionLocked) return;
    let timer = window.setTimeout(() => setSessionLocked(true), userPrefs.idleLockMinutes * 60_000);
    const bump = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => setSessionLocked(true), userPrefs.idleLockMinutes * 60_000);
    };
    window.addEventListener('mousemove', bump);
    window.addEventListener('keydown', bump);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('mousemove', bump);
      window.removeEventListener('keydown', bump);
    };
  }, [userPrefs.idleLockMinutes, sessionLocked]);

  const handleSelectTab = (tab: NavTab) => {
    if (tab === 'settings') {
      setSettingsInitialTab('profile');
      setSettingsModalOpen(true);
      return;
    }
    setActiveTab(tab);
    setRecentTabs((prev) => [tab, ...prev.filter((t) => t !== tab)].slice(0, 5));
  };

  const sidebarBadges = useMemo<Partial<Record<NavTab, number>>>(() => {
    const draftJournals = journals.filter((j) => j.status === 'پیش‌نویس').length;
    const actionInvoices = invoices.filter(
      (i) => i.status === 'نیازمند اقدام' || i.status === 'در انتظار تایید'
    ).length;
    const lowStock = inventory.filter((it) => it.qtyOnHand <= it.reorderPoint).length;
    const pendingCheques = cheques.filter(
      (c) => c.status === 'سررسید نزدیک' || c.status === 'برگشتی' || c.status === 'در جریان'
    ).length;
    return {
      ledger: draftJournals,
      invoices: actionInvoices,
      inventory: lowStock,
      assets: pendingCheques,
      audit: draftJournals + lowStock,
    };
  }, [journals, invoices, inventory, cheques]);

  const handleCycleThemeMode = () => {
    setThemeMode((prev) => (prev === 'light' ? 'dark' : prev === 'dark' ? 'aura' : 'light'));
    playAudioCue('click', audioEnabled);
  };

  const handleChangeRole = (nextRole: UserRole) => {
    setRole(nextRole);
    setUserPrefs((prev) => ({
      ...prev,
      permissions: { ...RBAC_ROLE_PRESETS[nextRole] },
    }));
    if (!isTabAllowedForRole(activeTab, nextRole, Boolean(userPrefs.showAllModules))) {
      setActiveTab('overview');
    }
    playAudioCue('click', audioEnabled);
    showToast(`نقش فعال به «${USER_ROLE_LABELS[nextRole]}» تغییر یافت.`);
  };

  const handleSwitchOperator = (op: RbacOperatorRecord) => {
    setRole(op.role);
    setUserPrefs((prev) => ({
      ...prev,
      displayName: op.fullName,
      email: op.email,
      permissions: { ...op.permissions },
    }));
    if (!isTabAllowedForRole(activeTab, op.role, Boolean(userPrefs.showAllModules))) {
      setActiveTab('overview');
    }
    appendAudit('تغییر اپراتور فعال', 'تنظیمات RBAC', `نشست به ${op.fullName} منتقل شد.`);
    playAudioCue('success', audioEnabled);
    showToast(`اپراتور فعال به «${op.fullName}» تغییر یافت.`);
  };

  const recordOfflineMutationAndBroadcast = (
    module: OfflineQueueItem['module'],
    title: string,
    payloadSummary: string,
    storageKey?: string,
    payload?: unknown
  ) => {
    const item: OfflineQueueItem = {
      id: `oq-${Date.now()}-${Math.floor(Math.random() * 999)}`,
      module,
      title,
      timestamp: getTodayShamsi(),
      status: isOnline ? 'synced' : 'pending',
      retryCount: 0,
      payloadSummary,
    };
    setOfflineQueue((prev) => [item, ...prev].slice(0, 60));
    if (storageKey) {
      const fromName = userPrefs.deviceName || userPrefs.displayName;
      broadcastMeshPacket({
        type: 'STATE_DELTA',
        fromDeviceId: localTabIdRef.current,
        fromName,
        storageKey,
        payload,
        sentAt: new Date().toISOString(),
      });
      if (userPrefs.meshRelayEnabled && isOnline) {
        void (async () => {
          try {
            const [identity, peers] = await Promise.all([
              ensureLocalMeshIdentity(),
              loadPairedPeersFromIdb(),
            ]);
            const activePeers = peers.filter((p) => p.status === 'paired');
            const relayBridge = activePeers.length >= 2 ? activePeers[0].deviceId : undefined;
            await Promise.all(
              activePeers.map((peer) =>
                pushMeshRelayPacket({
                  relayBaseUrl: userPrefs.meshRelayUrl,
                  fromDeviceId: identity.deviceId,
                  fromName,
                  targetDeviceId: peer.deviceId,
                  bearerToken: peer.outboundToken,
                  relayViaDeviceId: relayBridge && relayBridge !== peer.deviceId ? relayBridge : undefined,
                  type: 'STATE_DELTA',
                  storageKey,
                  payload,
                })
              )
            );
          } catch {
            // relay best-effort
          }
        })();
      }
    }
  };

  const broadcastDeltaSilently = (storageKey: string, payload: unknown) => {
    const fromName = userPrefs.deviceName || userPrefs.displayName;
    broadcastMeshPacket({
      type: 'STATE_DELTA',
      fromDeviceId: localTabIdRef.current,
      fromName,
      storageKey,
      payload,
      sentAt: new Date().toISOString(),
    });
    if (userPrefs.meshRelayEnabled && isOnline) {
      void (async () => {
        try {
          const [identity, peers] = await Promise.all([
            ensureLocalMeshIdentity(),
            loadPairedPeersFromIdb(),
          ]);
          const activePeers = peers.filter((p) => p.status === 'paired');
          const relayBridge = activePeers.length >= 2 ? activePeers[0].deviceId : undefined;
          await Promise.all(
            activePeers.map((peer) =>
              pushMeshRelayPacket({
                relayBaseUrl: userPrefs.meshRelayUrl,
                fromDeviceId: identity.deviceId,
                fromName,
                targetDeviceId: peer.deviceId,
                bearerToken: peer.outboundToken,
                relayViaDeviceId: relayBridge && relayBridge !== peer.deviceId ? relayBridge : undefined,
                type: 'STATE_DELTA',
                storageKey,
                payload,
              })
            )
          );
        } catch {
          // relay best-effort
        }
      })();
    }
  };

  const handleUpdateJournal = (updated: JournalEntry) => {
    if (!userPrefs.permissions.canCreateVoucher) {
      showToast('شما مجوز ویرایش اسناد حسابداری را ندارید.');
      return;
    }
    const existing = journals.find((j) => j.id === updated.id);
    if (!existing) {
      showToast('سند مورد نظر برای ویرایش یافت نشد.');
      return;
    }
    if (existing.status === 'قطعی') {
      playAudioCue('warning', audioEnabled);
      showToast(
        `سند ${existing.docNumber} قطعی شده و قابل ویرایش مستقیم نیست. برای اصلاح از «سند معکوس / برگشتی» استفاده کنید.`
      );
      return;
    }
    if (isDateInLockedPeriod(existing.date, company.lockedPeriodUntilShamsi)) {
      playAudioCue('warning', audioEnabled);
      showToast(`دوره مالی تا تاریخ ${company.lockedPeriodUntilShamsi} قفل است و امکان ویرایش سند وجود ندارد.`);
      return;
    }
    const validation = validateJournalForPosting({
      entry: updated,
      accounts,
      lockedPeriodUntilShamsi: company.lockedPeriodUntilShamsi,
      requirePartyDimensions: Boolean(company.requirePartyDimensions),
    });
    if (!validation.valid) {
      playAudioCue('warning', audioEnabled);
      showToast(validation.errors[0]);
      return;
    }
    const undoSnap: UndoPayload = { label: `ویرایش سند ${updated.docNumber}`, journals, invoices, cheques };
    const nextJ = journals.map((j) => (j.id === updated.id ? updated : j));
    setJournals(nextJ);
    setEditingJournal(null);
    appendAudit(
      'ویرایش سند حسابداری',
      'اسناد',
      `${updated.docNumber}: ${updated.description}`,
      {
        entityRef: updated.docNumber,
        beforeSnapshot: {
          date: existing.date,
          description: existing.description,
          debit: existing.debit,
          credit: existing.credit,
          status: existing.status,
          lineCount: existing.lineItems?.length ?? 0,
        },
        afterSnapshot: {
          date: updated.date,
          description: updated.description,
          debit: updated.debit,
          credit: updated.credit,
          status: updated.status,
          lineCount: updated.lineItems?.length ?? 0,
        },
      }
    );
    recordOfflineMutationAndBroadcast(
      'journals',
      `ویرایش سند ${updated.docNumber}`,
      updated.description,
      STORAGE_KEYS.journals,
      nextJ
    );
    playAudioCue('success', audioEnabled);
    showToast(`سند ${updated.docNumber} با موفقیت ویرایش و به‌روزرسانی شد.`, undoSnap);
  };

  const handleReverseJournal = (original: JournalEntry, reversalDate?: string) => {
    if (!userPrefs.permissions.canCreateVoucher) {
      showToast('شما مجوز صدور سند برگشتی (معکوس) ندارید.');
      return;
    }
    const effectiveDate = reversalDate || getTodayShamsi();
    if (isDateInLockedPeriod(effectiveDate, company.lockedPeriodUntilShamsi)) {
      playAudioCue('warning', audioEnabled);
      showToast(`دوره مالی تا تاریخ ${company.lockedPeriodUntilShamsi} قفل است. امکان صدور سند برگشتی در تاریخ ${effectiveDate} وجود ندارد.`);
      return;
    }
    const undoSnap: UndoPayload = { label: `صدور سند برگشتی عطف ${original.docNumber}`, journals, invoices, cheques };
    const docNum = generateNextDocNumber(journals, 0, getActiveDeviceShortCode());
    let reversed: JournalEntry;
    try {
      reversed = {
        ...buildReversalJournalEntry({ original, docNumber: docNum, date: effectiveDate }),
        reversalOfDocNumber: original.docNumber,
      };
    } catch (err) {
      playAudioCue('warning', audioEnabled);
      showToast(err instanceof Error ? err.message : 'خطا در صدور سند معکوس.');
      return;
    }
    const nextJ = [reversed, ...journals];
    setJournals(nextJ);
    appendAudit(
      'صدور سند معکوس / برگشتی',
      'اسناد',
      `${reversed.docNumber} عطف به ${original.docNumber}`,
      {
        entityRef: reversed.docNumber,
        beforeSnapshot: { originalDocNumber: original.docNumber, originalDate: original.date, debit: original.debit },
        afterSnapshot: { reversalDocNumber: reversed.docNumber, reversalDate: effectiveDate, debit: reversed.debit },
      }
    );
    recordOfflineMutationAndBroadcast(
      'journals',
      `سند برگشتی ${reversed.docNumber}`,
      reversed.description,
      STORAGE_KEYS.journals,
      nextJ
    );
    playAudioCue('success', audioEnabled);
    showToast(`سند معکوس ${reversed.docNumber} عطف به ${original.docNumber} صادر شد.`, undoSnap);
  };

  const openVoiceAssistant = (
    context: VoiceLaunchPageContext,
    opts?: { tab?: 'chat' | 'voice'; autoListen?: boolean }
  ) => {
    setVoiceLaunchRequest({
      context,
      tab: opts?.tab ?? (context === 'invoices' ? 'voice' : 'chat'),
      autoListen: opts?.autoListen ?? true,
      nonce: Date.now(),
    });
    setAiAssistantOpen(true);
  };

  const openQuickCashflow = (initialKind: SimpleCashflowKind = 'receipt_from_party') => {
    setQuickCashflowInitialKind(initialKind);
    setQuickCashflowOpen(true);
  };

  const submitSimpleCashflow = (input: SimpleCashflowEntryInput) => {
    const canProceed =
      input.kind === 'shop_expense'
        ? userPrefs.permissions.canCreateVoucher || userPrefs.permissions.canManageTreasury
        : userPrefs.permissions.canManageTreasury || userPrefs.permissions.canCreateVoucher;
    if (!canProceed) {
      showToast('شما مجوز ثبت دریافت، پرداخت یا هزینه خزانه را ندارید.');
      return;
    }
    const effectiveDate = input.date || getTodayShamsi();
    if (isDateInLockedPeriod(effectiveDate, company.lockedPeriodUntilShamsi)) {
      playAudioCue('warning', audioEnabled);
      showToast(`دوره مالی تا تاریخ ${company.lockedPeriodUntilShamsi} قفل است و امکان ثبت در تاریخ ${effectiveDate} وجود ندارد.`);
      return;
    }
    const docNum = generateNextDocNumber(journals, 0, getActiveDeviceShortCode());
    let res: ReturnType<typeof buildSimpleCashflowEntry>;
    try {
      res = buildSimpleCashflowEntry({
        input: { ...input, date: effectiveDate },
        docNumber: docNum,
        invoices,
      });
    } catch (err) {
      playAudioCue('warning', audioEnabled);
      showToast(err instanceof Error ? err.message : 'خطا در ثبت سند خزانه.');
      return;
    }
    const nextJournals = [res.journal, ...journals];
    setJournals(nextJournals);
    broadcastDeltaSilently(STORAGE_KEYS.journals, nextJournals);

    if (res.newCheque) {
      const nextCheques = [res.newCheque, ...cheques];
      setCheques(nextCheques);
      broadcastDeltaSilently(STORAGE_KEYS.cheques, nextCheques);
    }
    if (res.newBankTx) {
      const nextBankTxs = [res.newBankTx, ...bankTxs];
      setBankTxs(nextBankTxs);
      broadcastDeltaSilently(STORAGE_KEYS.bankTxs, nextBankTxs);
    }
    if (res.settledInvoiceNumbers.length > 0) {
      setInvoices(res.updatedInvoices);
      broadcastDeltaSilently(STORAGE_KEYS.invoices, res.updatedInvoices);
    }

    const kindTitle =
      input.kind === 'receipt_from_party'
        ? 'دریافت از مشتری'
        : input.kind === 'payment_to_party'
        ? 'پرداخت به طرف‌حساب'
        : 'هزینه روزانه مغازه';
    appendAudit(
      kindTitle,
      'خزانه و صندوق',
      `${res.journal.description} · سند ${docNum}${
        res.settledInvoiceNumbers.length > 0
          ? ` · تسویه فاکتور ${res.settledInvoiceNumbers.join('، ')}`
          : ''
      }`
    );
    playAudioCue('success', audioEnabled);
    showToast(
      res.settledInvoiceNumbers.length > 0
        ? `${kindTitle} ثبت شد و فاکتورهای ${res.settledInvoiceNumbers.join('، ')} به‌روزرسانی شدند.`
        : `${kindTitle} با سند ${docNum} با موفقیت ثبت شد.`
    );
  };

  const applyFreshStoreSetup = (setup: FreshStoreSetupInput) => {
    const res = buildFreshStoreOpeningData({
      setup,
      existingInventory: inventory,
      existingParties: parties,
    });
    resetAllDemoData();
    void clearIndexedDbVault();
    markRealStoreStarted();
    saveStored('bh_cash_accounts_v1', res.cashAccounts);

    const nextCompany: CompanySettings = {
      ...company,
      companyName: setup.companyName,
      fiscalYear: setup.fiscalYear,
    };
    const nextPrefs: UserPreferences = {
      ...userPrefs,
      currencyUnit: setup.currencyUnit,
    };
    const nextJournals = res.openingJournal ? [res.openingJournal] : [];
    const freshAudit: AuditLogEntry = {
      id: `aud-fresh-${Date.now()}`,
      timestamp: getTodayShamsi(),
      user: userPrefs.displayName || 'مدیر فروشگاه',
      role,
      action: 'راه‌اندازی دفتر واقعی مغازه',
      module: 'سیستم',
      details: `داده‌های نمونه پاک شد (${res.keptInventory.length} کالا و ${res.keptParties.length} طرف‌حساب نگهداری شد).`,
    };

    setCompany(nextCompany);
    setUserPrefs(nextPrefs);
    setAccounts(INITIAL_ACCOUNTS);
    setJournals(nextJournals);
    setInvoices([]);
    setCheques([]);
    setAssets([]);
    setInventory(res.keptInventory);
    setFifoLayers(seedInitialFifoLayers(res.keptInventory));
    setMovements([]);
    setBankTxs([]);
    setParties(res.keptParties);
    setSnapshots([]);
    setPettyCash([]);
    setBankLoans([]);
    setRecurringVouchers([]);
    setDyeLots([]);
    setWarehouseSlips([]);
    setBomFormulas([]);
    setInstallments([]);
    setImportDossiers([]);
    setSubcontractJobs([]);
    setPinnedInvoices([]);
    setOfflineQueue([]);
    setNotifications([]);
    setAuditLogs([freshAudit]);
    setActiveTab('overview');
    playAudioCue('success', audioEnabled);
    showToast(`دفتر واقعی «${setup.companyName}» آماده کار روزانه است.`);
  };

  const issueInvoiceWithAccounting = (
    inv: InvoiceRecord,
    customToast?: string,
    initialSettlement?: InvoiceInitialSettlement
  ) => {
    if (!userPrefs.permissions.canIssueInvoice) {
      showToast('شما مجوز صدور فاکتور جدید را ندارید.');
      return;
    }
    if (inv.invoiceType !== 'proforma' && isDateInLockedPeriod(inv.date, company.lockedPeriodUntilShamsi)) {
      showToast(`دوره مالی تا تاریخ ${company.lockedPeriodUntilShamsi} قفل است. تاریخ فاکتور را اصلاح کنید.`);
      return;
    }
    const deviceShortCode = getActiveDeviceShortCode();
    const autoDocNum = generateNextDocNumber(journals, 0, deviceShortCode);
    const stlDocNum = generateNextDocNumber(journals, 1, deviceShortCode);
    let fifoRes: ReturnType<typeof applyInvoiceInventoryAndFifo>;
    let prepared: ReturnType<typeof prepareInvoiceIssueWithSettlement>;
    try {
      fifoRes = applyInvoiceInventoryAndFifo({
        invoice: inv,
        inventory,
        fifoLayers,
        costingMethod: company.inventoryCostingMethod ?? 'fifo',
        allowNegativeInventory: Boolean(company.allowNegativeInventory),
      });
      prepared = prepareInvoiceIssueWithSettlement({
        invoice: inv,
        initialSettlement,
        autoJournalDocNumber: autoDocNum,
        settlementJournalDocNumber: stlDocNum,
        totalCogsIrr: fifoRes.totalCogsIrr,
      });
    } catch (err) {
      playAudioCue('warning', audioEnabled);
      showToast(err instanceof Error ? err.message : 'خطا در صدور فاکتور و کنترل موجودی/توازن سند.');
      return;
    }
    const finalInv = prepared.finalInvoice;
    const nextInvoices = [finalInv, ...invoices];
    const nextMovements =
      fifoRes.newMovements.length > 0 ? [...fifoRes.newMovements, ...movements] : movements;
    const createdJournals: JournalEntry[] = [
      ...(prepared.settlementJournal ? [prepared.settlementJournal] : []),
      ...(prepared.autoJournal ? [prepared.autoJournal] : []),
    ];
    const nextJournals =
      createdJournals.length > 0 ? [...createdJournals, ...journals] : journals;
    const nextCheques = prepared.newCheque ? [prepared.newCheque, ...cheques] : cheques;

    setInvoices(nextInvoices);
    setInventory(fifoRes.nextInventory);
    setFifoLayers(fifoRes.nextFifoLayers);
    if (fifoRes.newMovements.length > 0) {
      setMovements(nextMovements);
    }
    if (createdJournals.length > 0) {
      setJournals(nextJournals);
    }
    if (prepared.newCheque) {
      setCheques(nextCheques);
    }
    setInvoiceSettings((prev) => ({
      ...prev,
      nextInvoiceSeq: prev.nextInvoiceSeq + 1,
    }));
    const docNumbersText = createdJournals.map((j) => j.docNumber).join(' و ');
    appendAudit(
      prepared.settlementJournal
        ? 'صدور فاکتور + تسویه هم‌زمان (نقد/POS/چک)'
        : 'صدور فاکتور و ثبت FIFO/سند خودکار',
      'فاکتورها',
      `فاکتور ${finalInv.invoiceNumber} (${finalInv.partyName})${
        docNumbersText ? ` · اسناد ${docNumbersText}` : ''
      }${prepared.newCheque ? ` · چک ${prepared.newCheque.chequeNumber}` : ''}`
    );
    recordOfflineMutationAndBroadcast(
      'invoices',
      `صدور فاکتور ${finalInv.invoiceNumber}`,
      `${finalInv.partyName} — ${finalInv.amount.toLocaleString('en-US')} ریال`,
      STORAGE_KEYS.invoices,
      nextInvoices
    );
    // Atomically broadcast linked stock, FIFO, movement, cheque, and journal slices to keep peers in trial-balance parity
    broadcastDeltaSilently(STORAGE_KEYS.inventory, fifoRes.nextInventory);
    broadcastDeltaSilently(STORAGE_KEYS.fifoLayers, fifoRes.nextFifoLayers);
    if (fifoRes.newMovements.length > 0) {
      broadcastDeltaSilently(STORAGE_KEYS.movements, nextMovements);
    }
    if (createdJournals.length > 0) {
      broadcastDeltaSilently(STORAGE_KEYS.journals, nextJournals);
    }
    if (prepared.newCheque) {
      broadcastDeltaSilently(STORAGE_KEYS.cheques, nextCheques);
    }
    playAudioCue('success', audioEnabled);
    const settledSummary = prepared.settlementJournal
      ? ` · دریافت هم‌زمان: ${[
          prepared.paidCashIrr > 0 ? 'نقد' : '',
          prepared.paidBankIrr > 0 ? 'کارتخوان' : '',
          prepared.paidChequeIrr > 0 ? 'چک' : '',
        ]
          .filter(Boolean)
          .join(' + ')}`
      : '';
    showToast(
      customToast ||
        (prepared.autoJournal
          ? `فاکتور ${finalInv.invoiceNumber} صادر${settledSummary} و ${
              createdJournals.length > 1
                ? `اسناد ${docNumbersText}`
                : `سند ${prepared.autoJournal.docNumber}`
            } ثبت شد.`
          : `فاکتور ${finalInv.invoiceNumber} با موفقیت صادر شد.`)
    );
  };

  const bulkImportInvoicesWithAccounting = (importedInvoices: InvoiceRecord[]) => {
    if (!userPrefs.permissions.canIssueInvoice) {
      showToast('شما مجوز صدور فاکتور جدید را ندارید.');
      return;
    }
    if (importedInvoices.length === 0) return;

    const costingMethod = company.inventoryCostingMethod ?? 'fifo';
    const deviceShortCode = getActiveDeviceShortCode();
    let curInventory = [...inventory];
    let curLayers = [...fifoLayers];
    let curMovements = [...movements];
    let curJournals = [...journals];
    let curCheques = [...cheques];
    const addedInvoices: InvoiceRecord[] = [];
    let skippedLockedCount = 0;
    let totalCreatedJournals = 0;

    for (const inv of importedInvoices) {
      if (inv.invoiceType !== 'proforma' && isDateInLockedPeriod(inv.date, company.lockedPeriodUntilShamsi)) {
        skippedLockedCount += 1;
        continue;
      }

      let fifoRes: ReturnType<typeof applyInvoiceInventoryAndFifo>;
      let prepared: ReturnType<typeof prepareInvoiceIssueWithSettlement>;
      try {
        fifoRes = applyInvoiceInventoryAndFifo({
          invoice: inv,
          inventory: curInventory,
          fifoLayers: curLayers,
          costingMethod,
          allowNegativeInventory: Boolean(company.allowNegativeInventory),
        });
        const autoDocNum = generateNextDocNumber(curJournals, 0, deviceShortCode);
        const stlDocNum = generateNextDocNumber(curJournals, 1, deviceShortCode);
        const initialSettlement =
          inv.paidAmount > 0 && inv.invoiceType !== 'proforma' && inv.invoiceType !== 'waste'
            ? { cashIrr: 0, bankIrr: inv.paidAmount, chequeIrr: 0 }
            : undefined;

        prepared = prepareInvoiceIssueWithSettlement({
          invoice: inv,
          initialSettlement,
          autoJournalDocNumber: autoDocNum,
          settlementJournalDocNumber: stlDocNum,
          totalCogsIrr: fifoRes.totalCogsIrr,
        });
      } catch {
        skippedLockedCount += 1;
        continue;
      }
      curInventory = fifoRes.nextInventory;
      curLayers = fifoRes.nextFifoLayers;
      if (fifoRes.newMovements.length > 0) {
        curMovements = [...fifoRes.newMovements, ...curMovements];
      }

      addedInvoices.unshift(prepared.finalInvoice);
      if (prepared.autoJournal) {
        curJournals = [prepared.autoJournal, ...curJournals];
        totalCreatedJournals += 1;
      }
      if (prepared.settlementJournal) {
        curJournals = [prepared.settlementJournal, ...curJournals];
        totalCreatedJournals += 1;
      }
      if (prepared.newCheque) {
        curCheques = [prepared.newCheque, ...curCheques];
      }
    }

    if (addedInvoices.length === 0) {
      if (skippedLockedCount > 0) {
        showToast(`دوره مالی تا تاریخ ${company.lockedPeriodUntilShamsi} قفل است و هیچ فاکتوری وارد نشد.`);
      }
      return;
    }

    const nextInvoices = [...addedInvoices, ...invoices];
    setInvoices(nextInvoices);
    setInventory(curInventory);
    setFifoLayers(curLayers);
    setMovements(curMovements);
    setJournals(curJournals);
    setCheques(curCheques);
    setInvoiceSettings((prev) => ({
      ...prev,
      nextInvoiceSeq: prev.nextInvoiceSeq + addedInvoices.length,
    }));

    appendAudit(
      'ورود گروهی اکسل/هلو فاکتورها',
      'فاکتورها',
      `${toPersianDigits(addedInvoices.length)} فاکتور و ${toPersianDigits(totalCreatedJournals)} سند خودکار ثبت شد.`
    );
    recordOfflineMutationAndBroadcast(
      'invoices',
      'ورود گروهی فاکتورها از اکسل',
      `${toPersianDigits(addedInvoices.length)} فاکتور`,
      STORAGE_KEYS.invoices,
      nextInvoices
    );
    broadcastDeltaSilently(STORAGE_KEYS.inventory, curInventory);
    broadcastDeltaSilently(STORAGE_KEYS.fifoLayers, curLayers);
    broadcastDeltaSilently(STORAGE_KEYS.movements, curMovements);
    broadcastDeltaSilently(STORAGE_KEYS.journals, curJournals);
    if (curCheques.length !== cheques.length) {
      broadcastDeltaSilently(STORAGE_KEYS.cheques, curCheques);
    }

    playAudioCue('success', audioEnabled);
    showToast(
      `${toPersianDigits(addedInvoices.length)} فاکتور و ${toPersianDigits(totalCreatedJournals)} سند حسابداری از اکسل ثبت شد.${
        skippedLockedCount > 0 ? ` (${toPersianDigits(skippedLockedCount)} مورد در دوره قفل نادیده گرفته شد)` : ''
      }`
    );
  };

  const handleImportBackup = (jsonText: string) => {
    try {
      const snap = JSON.parse(jsonText) as Partial<FullBackupSnapshot>;
      if (snap.journals) setJournals(snap.journals);
      if (snap.invoices) setInvoices(snap.invoices);
      if (snap.cheques) setCheques(snap.cheques);
      if (snap.assets) setAssets(snap.assets);
      if (snap.inventory) setInventory(snap.inventory);
      if (snap.movements) setMovements(snap.movements);
      if (snap.fifoLayers) setFifoLayers(snap.fifoLayers);
      if (snap.bankTxs) setBankTxs(snap.bankTxs);
      if (snap.currencies) setCurrencies(snap.currencies);
      if (snap.parties) setParties(snap.parties);
      if (snap.accounts) setAccounts(snap.accounts);
      if (snap.employees) setEmployees(snap.employees);
      if (snap.costCenters) setCostCenters(snap.costCenters);
      if (snap.subcontractJobs) setSubcontractJobs(snap.subcontractJobs);
      if (snap.importDossiers) setImportDossiers(snap.importDossiers);
      if (snap.operators) setOperators(snap.operators);
      if (snap.voucherTemplates) setVoucherTemplates(snap.voucherTemplates);
      if (snap.pettyCash) setPettyCash(snap.pettyCash);
      if (snap.recurringVouchers) setRecurringVouchers(snap.recurringVouchers);
      if (snap.bankLoans) setBankLoans(snap.bankLoans);
      if (snap.dyeLots) setDyeLots(snap.dyeLots);
      if (snap.warehouseSlips) setWarehouseSlips(snap.warehouseSlips);
      if (snap.bomFormulas) setBomFormulas(snap.bomFormulas);
      if (snap.installments) setInstallments(snap.installments);
      if (snap.pinnedInvoices) setPinnedInvoices(snap.pinnedInvoices);
      if (snap.auditLogs) setAuditLogs(snap.auditLogs);
      if (snap.notifications) setNotifications(snap.notifications);
      if (snap.company) setCompany(snap.company);
      if (snap.invoiceSettings) setInvoiceSettings(snap.invoiceSettings);
      if (snap.userPrefs) setUserPrefs(snap.userPrefs);
      if (snap.filterPresets) setSavedFilterPresets(snap.filterPresets);
      if (snap.enterprisePlus && typeof snap.enterprisePlus === 'object') {
        setEnterprisePlus((prev) => ({
          ...prev,
          ...(snap.enterprisePlus as Partial<EnterprisePlusState>),
        }));
      }
      appendAudit('بازیابی پشتیبان JSON', 'تنظیمات', 'داده‌های کامل شامل لایه‌های FIFO و امکانات سازمانی از فایل پشتیبان بازیابی شد.');
      playAudioCue('success', audioEnabled);
      showToast('فایل پشتیبان با تمام لایه‌های FIFO و تنظیمات با موفقیت بازیابی شد.');
    } catch {
      playAudioCue('warning', audioEnabled);
      showToast('فایل JSON معتبر نیست.');
    }
  };

  const handleCreateSnapshot = (label: string) => {
    const snapObj = createFullBackupSnapshot();
    const record: LocalSnapshotRecord = {
      id: `snap-${Date.now()}`,
      createdAt: getTodayShamsi(),
      label,
      journalCount: journals.length,
      invoiceCount: invoices.length,
      payloadJson: JSON.stringify(snapObj),
    };
    setSnapshots((prev) => [record, ...prev].slice(0, 12));
    appendAudit('ثبت اسنپ‌شات محلی', 'تنظیمات', label);
    playAudioCue('success', audioEnabled);
    showToast(`نقطه بازیابی «${label}» با موفقیت ذخیره شد.`);
  };

  const handleRestoreSnapshot = (snap: LocalSnapshotRecord) => {
    handleImportBackup(snap.payloadJson);
    appendAudit('بازیابی اسنپ‌شات محلی', 'تنظیمات', `بازگشت به نسخه ${snap.label}`);
  };

  const handleDeleteSnapshot = (id: string) => {
    setSnapshots((prev) => prev.filter((s) => s.id !== id));
    showToast('اسنپ‌شات حذف شد.');
  };

  const handleSelectiveReset = (scope: 'invoices' | 'journals' | 'settings') => {
    if (scope === 'invoices') {
      setInvoices(INITIAL_INVOICES);
      setPinnedInvoices([]);
      showToast('بخش فاکتورها به داده‌های نمونه بازنشانی شد.');
    } else if (scope === 'journals') {
      setJournals(INITIAL_JOURNAL_ENTRIES);
      setVoucherTemplates(INITIAL_VOUCHER_TEMPLATES);
      showToast('بخش اسناد حسابداری بازنشانی شد.');
    } else {
      setCompany(DEFAULT_COMPANY_SETTINGS);
      setInvoiceSettings(DEFAULT_INVOICE_SETTINGS);
      setUserPrefs(DEFAULT_USER_PREFERENCES);
      showToast('تنظیمات شرکت، کاربر و فاکتور بازنشانی شد.');
    }
    playAudioCue('click', audioEnabled);
  };

  const handleResetDemo = () => {
    resetAllDemoData();
    void clearIndexedDbVault();
    setJournals(INITIAL_JOURNAL_ENTRIES);
    setInvoices(INITIAL_INVOICES);
    setCheques(INITIAL_CHEQUES);
    setAssets(INITIAL_ASSETS);
    setInventory(INITIAL_INVENTORY);
    setFifoLayers(seedInitialFifoLayers(INITIAL_INVENTORY));
    setMovements(INITIAL_MOVEMENTS);
    setBankTxs(INITIAL_BANK_TXS);
    setCurrencies(DEFAULT_CURRENCY_RATES);
    setParties(INITIAL_PARTIES);
    setOperators(INITIAL_OPERATORS);
    setSnapshots([]);
    setAiModels(DEFAULT_AI_MODELS);
    setVoucherTemplates(INITIAL_VOUCHER_TEMPLATES);
    setPettyCash(INITIAL_PETTY_CASH);
    setRecurringVouchers(INITIAL_RECURRING_VOUCHERS);
    setBankLoans(INITIAL_BANK_LOANS);
    setDyeLots(INITIAL_DYE_LOTS);
    setWarehouseSlips(INITIAL_WAREHOUSE_SLIPS);
    setBomFormulas(INITIAL_BOM_FORMULAS);
    setInstallments(INITIAL_INSTALLMENT_PLANS);
    setPinnedInvoices([]);
    setAccounts(INITIAL_ACCOUNTS);
    setEmployees(INITIAL_EMPLOYEES);
    setCostCenters(INITIAL_COST_CENTERS);
    setSubcontractJobs(INITIAL_SUBCONTRACT_JOBS);
    setImportDossiers(INITIAL_IMPORT_DOSSIERS);
    setOfflineQueue(INITIAL_OFFLINE_QUEUE);
    setCompany(DEFAULT_COMPANY_SETTINGS);
    setInvoiceSettings(DEFAULT_INVOICE_SETTINGS);
    setUserPrefs(DEFAULT_USER_PREFERENCES);
    setSavedFilterPresets(DEFAULT_INVOICE_FILTER_PRESETS);
    setAuditLogs(INITIAL_AUDIT_LOGS);
    setNotifications(INITIAL_NOTIFICATIONS);
    setThemeMode('light');
    setSettingsModalOpen(false);
    setSessionLocked(true);
    playAudioCue('success', audioEnabled);
    showToast('تمام داده‌های برنامه و رمزهای دستگاه‌ها به حالت استاندارد بازنشانی شد.');
  };

  const handleFinalizeAllDrafts = (): number => {
    if (!userPrefs.permissions.canFinalizeVoucher) {
      showToast('شما مجوز قطعی‌سازی دسته‌ای اسناد را ندارید.');
      return 0;
    }
    let finalizedCount = 0;
    let skippedCount = 0;
    const undoSnap: UndoPayload = { label: 'قطعی‌سازی دسته‌ای اسناد', journals, invoices, cheques };
    const nextJ = journals.map((j) => {
      if (j.status !== 'پیش‌نویس') return j;
      const check = validateJournalForPosting({
        entry: j,
        accounts,
        lockedPeriodUntilShamsi: company.lockedPeriodUntilShamsi,
        requirePartyDimensions: Boolean(company.requirePartyDimensions),
      });
      if (!check.valid) {
        skippedCount += 1;
        return j;
      }
      finalizedCount += 1;
      return {
        ...j,
        status: 'قطعی' as const,
        approvalStatus: 'approved' as const,
        approvedBy: userPrefs.displayName,
        approvedAt: getTodayShamsi(),
      };
    });
    if (finalizedCount > 0) {
      setJournals(nextJ);
      appendAudit(
        'قطعی‌سازی دسته‌ای اسناد',
        'دستیار هوشمند',
        `${toPersianDigits(finalizedCount)} سند معتبر قطعی شد${skippedCount > 0 ? ` (${toPersianDigits(skippedCount)} سند نامعتبر/قفل رد شد)` : ''}.`
      );
      playAudioCue('success', audioEnabled);
      showToast(
        `${toPersianDigits(finalizedCount)} سند تراز و معتبر قطعی شد.${skippedCount > 0 ? ` (${toPersianDigits(skippedCount)} پیش‌نویس دارای خطا یا در دوره قفل نادیده گرفته شد)` : ''}`,
        undoSnap
      );
    } else if (skippedCount > 0) {
      playAudioCue('warning', audioEnabled);
      showToast(`هیچ پیش‌نویسی قطعی نشد؛ ${toPersianDigits(skippedCount)} سند دارای خطای توازن/سرفصل یا در دوره قفل است.`);
    }
    return finalizedCount;
  };

  const handleRenumberJournals = () => {
    if (!userPrefs.permissions.canFinalizeVoucher && !userPrefs.permissions.canManageSettings) {
      showToast('شما مجوز مرتب‌سازی و شماره‌گذاری مجدد اسناد را ندارید.');
      return;
    }
    const maxFinalizedSeq = journals.reduce((max, j) => {
      if (j.status !== 'قطعی' && !isDateInLockedPeriod(j.date, company.lockedPeriodUntilShamsi)) {
        return max;
      }
      const match = (j.docNumber || '').match(/(\d+)$/);
      const num = match ? parseInt(match[1], 10) : 0;
      return num > max ? num : max;
    }, 500);

    const editableDrafts = journals
      .filter((j) => j.status !== 'قطعی' && !isDateInLockedPeriod(j.date, company.lockedPeriodUntilShamsi))
      .sort((a, b) => normalizeShamsiDatePadded(a.date).localeCompare(normalizeShamsiDatePadded(b.date)));

    if (editableDrafts.length === 0) {
      playAudioCue('warning', audioEnabled);
      showToast('اسناد قطعی‌شده غیرقابل شماره‌گذاری مجدد هستند. هیچ سند پیش‌نویس قابل‌تغییری یافت نشد.');
      return;
    }

    const docMap = new Map<string, string>();
    const fiscalYear = company.fiscalYear || '1404';
    editableDrafts.forEach((d, idx) => {
      docMap.set(d.id, `DOC-${fiscalYear}-${String(maxFinalizedSeq + 1 + idx).padStart(4, '0')}`);
    });

    setJournals((prev) =>
      prev.map((j) => (docMap.has(j.id) ? { ...j, docNumber: docMap.get(j.id)! } : j))
    );
    appendAudit(
      'مرتب‌سازی و شماره‌گذاری اسناد پیش‌نویس',
      'حسابرسی و کنترل',
      `${toPersianDigits(editableDrafts.length)} سند پیش‌نویس پس از آخرین سند قطعی شماره‌گذاری شد (اسناد قطعی دست‌نخورده باقی ماندند).`
    );
    playAudioCue('success', audioEnabled);
    showToast(`${toPersianDigits(editableDrafts.length)} سند پیش‌نویس مرتب و شماره‌گذاری شد؛ شماره‌های قطعی حفظ شدند.`);
  };

  const selectedModelId = userPrefs.selectedLocalModelId ?? aiModels[0]?.id ?? 'qwen-2.5-7b-fin';

  return {
    accounts,
    actionPaletteOpen,
    activeTab,
    aiAssistantOpen,
    aiModels,
    appendAudit,
    assets,
    audioEnabled,
    auditLogOpen,
    auditLogs,
    bankLoans,
    bankTxs,
    bomFormulas,
    calculatorOpen,
    cheques,
    compactHeaderNav,
    company,
    conflictItemTarget,
    costCenters,
    currencies,
    deferredPwaPrompt,
    dyeLots,
    editingJournal,
    employees,
    enterprisePlus,
    fifoLayers,
    fontScale,
    fullWidthMode,
    handleChangeRole,
    handleCreateSnapshot,
    handleCycleThemeMode,
    handleDeleteSnapshot,
    handleFinalizeAllDrafts,
    handleImportBackup,
    handlePerformUndo,
    handleRenumberJournals,
    handleResetDemo,
    handleRestoreSnapshot,
    handleReverseJournal,
    handleRunShortcutAction,
    handleSelectTab,
    handleSelectiveReset,
    handleSwitchOperator,
    handleUpdateJournal,
    highContrast,
    importDossiers,
    installments,
    inventory,
    invoiceComposerSignal,
    invoiceComposerTypeSignal,
    invoiceSettings,
    invoices,
    isOnline,
    issueInvoiceWithAccounting,
    bulkImportInvoicesWithAccounting,
    journalPrefill,
    journals,
    lastUndo,
    mobileQuickEntryOpen,
    movements,
    navLayoutMode,
    newJournalModalOpen,
    notifications,
    offlineGuideOpen,
    offlineQueue,
    offlineQueueOpen,
    onboardingOpen,
    operators,
    parties,
    pettyCash,
    pinnedInvoices,
    pinnedModules,
    printTarget,
    quickSearchOpen,
    recentTabs,
    reconcileOpen,
    recordOfflineMutationAndBroadcast,
    recurringVouchers,
    role,
    runMeshRelaySyncRound,
    savedFilterPresets,
    selectedAccount,
    selectedModelId,
    sendCustomerInvoice,
    sessionLocked,
    setAccounts,
    setActionPaletteOpen,
    setActiveTab,
    setAiAssistantOpen,
    setAiModels,
    setAssets,
    setAuditLogOpen,
    setBankLoans,
    setBankTxs,
    setBomFormulas,
    setCalculatorOpen,
    setCheques,
    setCompactHeaderNav,
    setCompany,
    setConflictItemTarget,
    setCostCenters,
    setCurrencies,
    setDeferredPwaPrompt,
    setDyeLots,
    setEditingJournal,
    setEmployees,
    setEnterprisePlus,
    setFifoLayers,
    setFontScale,
    setHighContrast,
    setImportDossiers,
    setInstallments,
    setInventory,
    setInvoiceComposerSignal,
    setInvoiceComposerTypeSignal,
    setInvoiceSettings,
    setInvoices,
    setJournalPrefill,
    setJournals,
    setMobileQuickEntryOpen,
    setMovements,
    setNewJournalModalOpen,
    setNotifications,
    setOfflineGuideOpen,
    setOfflineQueue,
    setOfflineQueueOpen,
    setOnboardingOpen,
    setOperators,
    setParties,
    setPettyCash,
    setPinnedInvoices,
    setPrintTarget,
    setQuickSearchOpen,
    setRecentTabs,
    setReconcileOpen,
    setRecurringVouchers,
    setSavedFilterPresets,
    setSelectedAccount,
    setSendCustomerInvoice,
    setSessionLocked,
    setSettingsInitialTab,
    setSettingsModalOpen,
    setShortcutHelpOpen,
    setSubcontractJobs,
    setSystemHealthOpen,
    setThemeMode,
    setTimeMachineOpen,
    encryptedBackupModalOpen,
    openVoiceAssistant,
    openQuickCashflow,
    submitSimpleCashflow,
    applyFreshStoreSetup,
    quickCashflowOpen,
    setQuickCashflowOpen,
    quickCashflowInitialKind,
    freshStoreWizardOpen,
    setFreshStoreWizardOpen,
    setEncryptedBackupModalOpen,
    setUserPrefs,
    setVoiceLaunchRequest,
    setVoucherTemplates,
    setWarehouseSlips,
    setZenTableMode,
    settingsInitialTab,
    settingsModalOpen,
    shortcutHelpOpen,
    showToast,
    sidebarBadges,
    sidebarPinned,
    snapshots,
    subcontractJobs,
    systemHealthOpen,
    themeMode,
    timeMachineOpen,
    toastMsg,
    dismissToast,
    toggleFullWidthMode,
    toggleNavLayoutMode,
    togglePinModule,
    toggleSidebarPinned,
    userPrefs,
    voiceLaunchRequest,
    voucherTemplates,
    warehouseSlips,
    zenTableMode,
  };
}
