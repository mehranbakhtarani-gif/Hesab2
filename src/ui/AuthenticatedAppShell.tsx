import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion, MotionConfig } from 'motion/react';
import { OfflineIndicator } from './components/OfflineIndicator';
import { BackgroundScene } from './components/BackgroundScene';
import { DesktopSidebar } from './components/DesktopSidebar';
import { HeaderBar } from './components/HeaderBar';
import { OverviewWorkspace } from './pages/OverviewWorkspace';
import { FloatingBottomActions } from './components/FloatingBottomActions';
import { WorkspaceLoader } from './components/WorkspaceLoader';
import { BH_SPRING, BH_TRANSITION_FAST } from './components/MotionPrimitives';
import { WorkspaceTabsBar } from './components/WorkspaceTabsBar';
import { SmartFloatingDock } from './components/SmartFloatingDock';
import { ActionReceiptCard, type ActionReceiptPayload } from './components/ActionReceiptCard';
import {
  KeyboardChordHintBar,
  SpotlightTourOverlay,
} from './components/SpotlightTourOverlay';
import { MobileSwipeBackGesture } from './components/MobileSwipeBackGesture';
import { GlassTooltipOverlay } from './components/GlassTooltipOverlay';
import { useAccountingApp } from '../hooks/useAccountingApp';
import { useCloudAutoSync } from '../hooks/useCloudAutoSync';
import {
  resolveCloudConflict,
  type CloudSyncConflict,
} from '../core/services/cloudSyncService';
import { recordUserBehaviorEvent } from '../core/services/aiBehaviorCoach';
import {
  loadCrmLeads,
  loadProcurementState,
  loadSupportTickets,
  saveCrmLeads,
  saveProcurementState,
  saveSupportTickets,
} from '../core/services/crmAndProcurementEngine';
import {
  computeInventoryRunoutForecast,
  loadCustomSchemaState,
  sanitizeFieldKey,
  saveCustomSchemaState,
} from '../core/services/portalSchemaBiEngine';

import {
  loadAiAssistantModal,
  loadAssetsWorkspace,
  loadCloudConflictModal,
  loadCustomizationStudioDrawer,
  loadEncryptedBackupModal,
  loadEnterpriseSuiteWorkspace,
  loadExtraModulesWorkspace,
  loadFreshStoreWizardModal,
  loadGlobalModals,
  loadInventoryWorkspace,
  loadInvoicesWorkspace,
  loadLedgerWorkspace,
  loadLiveRatesTickerRibbon,
  loadOperationsWorkspaces,
  loadParityOverlays,
  loadPartiesWorkspace,
  loadPrintPreviewModal,
  loadQuickCashflowModal,
  loadReportsWorkspace,
  loadSendToCustomerModal,
  loadSettingsModal,
  loadUtilityModals,
  schedulePostLoginPrefetch,
} from './prefetchRegistry';

// Lazy-loaded workspaces (downloaded on demand or warmed via idle/hover prefetch)
const LedgerWorkspace = lazy(loadLedgerWorkspace);
const InvoicesWorkspace = lazy(loadInvoicesWorkspace);
const InventoryWorkspace = lazy(loadInventoryWorkspace);
const AssetsWorkspace = lazy(loadAssetsWorkspace);
const PartiesWorkspace = lazy(loadPartiesWorkspace);
const ReportsWorkspace = lazy(loadReportsWorkspace);
const ExtraModulesWorkspace = lazy(loadExtraModulesWorkspace);
const OperationsWorkspaces = lazy(loadOperationsWorkspaces);
const EnterpriseSuiteWorkspace = lazy(loadEnterpriseSuiteWorkspace);

// Lazy-loaded heavy modals & overlays
const AiAssistantModal = lazy(loadAiAssistantModal);
const EncryptedBackupModal = lazy(loadEncryptedBackupModal);
const QuickCashflowModal = lazy(loadQuickCashflowModal);
const FreshStoreWizardModal = lazy(loadFreshStoreWizardModal);
const SettingsModal = lazy(loadSettingsModal);
const PrintPreviewModal = lazy(loadPrintPreviewModal);
const SendToCustomerModal = lazy(loadSendToCustomerModal);
const AccountDrawer = lazy(() =>
  loadGlobalModals().then((m) => ({ default: m.AccountDrawer }))
);
const AuditLogModal = lazy(() =>
  loadGlobalModals().then((m) => ({ default: m.AuditLogModal }))
);
const BankReconcileModal = lazy(() =>
  loadGlobalModals().then((m) => ({ default: m.BankReconcileModal }))
);
const CalculatorModal = lazy(() =>
  loadGlobalModals().then((m) => ({ default: m.CalculatorModal }))
);
const NewJournalModal = lazy(() =>
  loadGlobalModals().then((m) => ({ default: m.NewJournalModal }))
);
const PinVerifyModal = lazy(() =>
  loadGlobalModals().then((m) => ({ default: m.PinVerifyModal }))
);
const QuickSearchModal = lazy(() =>
  loadGlobalModals().then((m) => ({ default: m.QuickSearchModal }))
);
const AccountingActionPaletteModal = lazy(() =>
  loadParityOverlays().then((m) => ({ default: m.AccountingActionPaletteModal }))
);
const OfflineQueueMonitorDrawer = lazy(() =>
  loadParityOverlays().then((m) => ({ default: m.OfflineQueueMonitorDrawer }))
);
const OfflineSmartGuideDrawer = lazy(() =>
  loadParityOverlays().then((m) => ({ default: m.OfflineSmartGuideDrawer }))
);
const SyncConflictResolutionModal = lazy(() =>
  loadParityOverlays().then((m) => ({ default: m.SyncConflictResolutionModal }))
);
const MobileQuickEntryModal = lazy(() =>
  loadUtilityModals().then((m) => ({ default: m.MobileQuickEntryModal }))
);
const OnboardingTourModal = lazy(() =>
  loadUtilityModals().then((m) => ({ default: m.OnboardingTourModal }))
);
const ShortcutHelpModal = lazy(() =>
  loadUtilityModals().then((m) => ({ default: m.ShortcutHelpModal }))
);
const SystemHealthModal = lazy(() =>
  loadUtilityModals().then((m) => ({ default: m.SystemHealthModal }))
);
const TimeMachineModal = lazy(() =>
  loadUtilityModals().then((m) => ({ default: m.TimeMachineModal }))
);
const CloudConflictModal = lazy(loadCloudConflictModal);
const CustomizationStudioDrawer = lazy(loadCustomizationStudioDrawer);
const LiveRatesTickerRibbon = lazy(loadLiveRatesTickerRibbon);
import {
  formatMoney,
  generateNextInvoiceNumber,
  getTodayShamsi,
  toPersianDigits,
  USER_ROLE_LABELS,
} from '../core/domain/accountingData';
import {
  applyManualInventoryMovementAndFifo,
  buildAssetDisposalJournal,
  buildBankReconciliationAdjustmentJournal,
  buildChequeLifecycleJournal,
  buildCommissionSettlementJournal,
  buildDepreciationJournal,
  buildDyeLotReworkJournal,
  buildFundTransferJournal,
  buildInstallmentReceiptJournal,
  buildInventoryVarianceJournal,
  buildLoanInstallmentJournal,
  buildPayrollRunJournal,
  buildPettyCashJournal,
  buildRecurringVoucherJournal,
  buildSubcontractFeeJournal,
  clearImportDossierToFifo,
  computeFiscalYearClosing,
  executeBomProductionRun,
  executeInvoiceVoidAtomically,
  normalizeAndValidateSayadiId,
  normalizeFiscalYearCode,
  prepareInvoiceStatusSettlement,
  reconcileInventoryValuesFromFifo,
  upgradeLegacySingleLineJournals,
} from '../core/domain/accountingCore';
import {
  buildDepositChequeJournal,
  isDateInLockedPeriod,
} from '../core/services/holooCorporateEngine';
import { isValidShamsiDate, validateJournalForPosting } from '../core/domain/accountingPrimitives';
import {
  generateNextDocNumber,
  type UndoPayload,
} from '../core/services/appHelpers';
import {
  type AiAppCommand,
  isTabAllowedForRole,
  playAudioCue,
  resolvePayrollStatutoryTable,
  SECONDARY_NAV_ITEMS,
} from '../core/services/enterpriseEngines';
import { resolveOfflineConflict } from '../core/services/parityEngines';
import {
  createFullBackupSnapshot,
  loadStored,
  saveStored,
  STORAGE_KEYS,
  type VaultHydrationReport,
} from '../core/storage/localStorage';
import {
  applyAtmosphereAttribute,
  applyCustomUiTokens,
  applyMotionLevelAttribute,
  DEFAULT_PRIMARY_NAV_ORDER,
  getViewportDeviceScope,
  loadUiLayoutPrefs,
  moveItemInList,
  resetUiLayoutPrefs,
  resolveAutoDayNightMode,
  resolveScopedUiOption,
  saveUiLayoutPrefs,
  UI_LAYOUT_CHANGED_EVENT,
  type OverviewCardKey,
  type WorkspacePresetDef,
} from '../core/storage/uiLayoutPrefs';
import { syncManager } from '../core/sync/syncManager';
import type { SyncDeviceId } from '../core/sync/types';
import type {
  ForeignCurrencyCode,
  InventoryItem,
  InvoiceRecord,
  InvoiceStatus,
  JournalEntry,
  PartyRecord,
  RbacOperatorRecord,
  ThemeMode,
  UserRole,
  WarehouseMovement,
} from '../core/domain/types';

export interface AuthenticatedAppShellProps {
  revealing: boolean;
  authenticatedDeviceId: SyncDeviceId;
  initialNotice?: string | null;
  initialThemeMode: ThemeMode;
  hydrationReport?: VaultHydrationReport | null;
  onSyncThemeMode: (mode: ThemeMode) => void;
  onLockRequested: () => void;
}

export default function AuthenticatedAppShell({
  revealing,
  authenticatedDeviceId,
  initialNotice,
  initialThemeMode,
  hydrationReport,
  onSyncThemeMode,
  onLockRequested,
}: AuthenticatedAppShellProps) {
  const {
    accounts,
    actionPaletteOpen,
    activeCompanyId,
    activeTab,
    aiAssistantOpen,
    aiModels,
    appendAudit,
    applyFreshStoreSetup,
    assertCanMutate,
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
    companies,
    company,
    conflictItemTarget,
    costCenters,
    currencies,
    dyeLots,
    editingJournal,
    employees,
    enterprisePlus,
    encryptedBackupModalOpen,
    fifoLayers,
    fontScale,
    freshStoreWizardOpen,
    fullWidthMode,
    handleActivateDemoMode,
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
    handleSwitchOrCreateCompany,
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
    openQuickCashflow,
    openVoiceAssistant,
    operators,
    parties,
    pettyCash,
    pinnedInvoices,
    pinnedModules,
    printTarget,
    quickCashflowInitialKind,
    quickCashflowOpen,
    quickSearchOpen,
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
    setDyeLots,
    setEditingJournal,
    setEmployees,
    setEnterprisePlus,
    setEncryptedBackupModalOpen,
    setFifoLayers,
    setFontScale,
    setFreshStoreWizardOpen,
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
    setQuickCashflowOpen,
    setQuickSearchOpen,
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
    setUserPrefs,
    setVoiceLaunchRequest,
    setVoucherTemplates,
    setWarehouseSlips,
    settingsInitialTab,
    settingsModalOpen,
    shortcutHelpOpen,
    showToast,
    sidebarBadges,
    sidebarPinned,
    snapshots,
    subcontractJobs,
    submitSimpleCashflow,
    systemHealthOpen,
    themeMode,
    timeMachineOpen,
    toastMsg,
    dismissToast,
    toggleFullWidthMode,
    toggleNavLayoutMode,
    togglePinModule,
    reorderPinnedModules,
    toggleSidebarPinned,
    userPrefs,
    voiceLaunchRequest,
    voucherTemplates,
    warehouseSlips,
    workspaceMode,
  } = useAccountingApp({
    activeDeviceId: authenticatedDeviceId,
    hydrationReport,
    onRequestAppLock: onLockRequested,
  });

  const [pinPrompt, setPinPrompt] = useState<
    | { kind: 'role'; nextRole: UserRole }
    | { kind: 'operator'; op: RbacOperatorRecord }
    | null
  >(null);
  const [pinPromptError, setPinPromptError] = useState<string | null>(null);
  const [pinPromptBusy, setPinPromptBusy] = useState(false);

  const requestChangeRole = (nextRole: UserRole) => {
    if (nextRole === role) return;
    setPinPromptError(null);
    setPinPrompt({ kind: 'role', nextRole });
  };

  const requestSwitchOperator = (op: RbacOperatorRecord) => {
    setPinPromptError(null);
    setPinPrompt({ kind: 'operator', op });
  };

  const [cloudConflicts, setCloudConflicts] = useState<CloudSyncConflict[]>([]);
  const [cloudConflictModalOpen, setCloudConflictModalOpen] = useState(false);
  const [cloudConflictBusyKey, setCloudConflictBusyKey] = useState<string | null>(null);
  const [customizeStudioOpen, setCustomizeStudioOpen] = useState(false);
  const [spotlightTourOpen, setSpotlightTourOpen] = useState(false);
  const [autoDayNight, setAutoDayNight] = useState<boolean>(() => loadUiLayoutPrefs().autoDayNight);
  const [showRatesTicker, setShowRatesTicker] = useState<boolean>(() => loadUiLayoutPrefs().showRatesTicker);
  const [showFloatingDock, setShowFloatingDock] = useState<boolean>(() => {
    const prefs = loadUiLayoutPrefs();
    return resolveScopedUiOption(prefs, getViewportDeviceScope(), 'showFloatingActionDock') !== false;
  });
  const [motionLevel, setMotionLevel] = useState<'full' | 'subtle' | 'off'>(
    () => loadUiLayoutPrefs().motionLevel
  );
  const [actionReceipt, setActionReceipt] = useState<ActionReceiptPayload | null>(null);

  const prevActiveTabRef = useRef(activeTab);
  const tabOrderList = [
    ...DEFAULT_PRIMARY_NAV_ORDER,
    ...SECONDARY_NAV_ITEMS.map((s) => s.id),
  ];
  const prevTabIdx = tabOrderList.indexOf(prevActiveTabRef.current);
  const currTabIdx = tabOrderList.indexOf(activeTab);
  const viewTransitionOffsetY =
    motionLevel === 'off'
      ? 0
      : motionLevel === 'subtle'
      ? 4
      : 9;
  const viewTransitionOffsetX =
    motionLevel !== 'full' || prevActiveTabRef.current === activeTab || prevTabIdx === -1 || currTabIdx === -1
      ? 0
      : currTabIdx > prevTabIdx
      ? -10
      : 10;

  useEffect(() => {
    prevActiveTabRef.current = activeTab;
    recordUserBehaviorEvent('tab_visit', activeTab);
    if (activeTab === 'currencies') {
      recordUserBehaviorEvent('fx_check', activeTab);
    }
  }, [activeTab]);

  // Silent idle background preloading of AI assistant + secondary workspaces once reveal settles
  useEffect(() => {
    if (revealing) return;
    return schedulePostLoginPrefetch();
  }, [revealing]);

  useEffect(() => {
    const syncScopedShellPrefs = () => {
      const latest = loadUiLayoutPrefs();
      const scope = getViewportDeviceScope();
      applyMotionLevelAttribute(latest.motionLevel);
      applyAtmosphereAttribute(resolveScopedUiOption(latest, scope, 'ambientAtmosphere'));
      applyCustomUiTokens(latest);
      setMotionLevel(latest.motionLevel);
      setAutoDayNight(latest.autoDayNight);
      setShowRatesTicker(latest.showRatesTicker);
      setShowFloatingDock(resolveScopedUiOption(latest, scope, 'showFloatingActionDock') !== false);
    };
    syncScopedShellPrefs();
    let lastScope = getViewportDeviceScope();
    const onResize = () => {
      const nextScope = getViewportDeviceScope();
      if (nextScope !== lastScope) {
        lastScope = nextScope;
        syncScopedShellPrefs();
      }
    };
    window.addEventListener(UI_LAYOUT_CHANGED_EVENT, syncScopedShellPrefs);
    window.addEventListener('resize', onResize, { passive: true });
    return () => {
      window.removeEventListener(UI_LAYOUT_CHANGED_EVENT, syncScopedShellPrefs);
      window.removeEventListener('resize', onResize);
    };
  }, []);

  useEffect(() => {
    if (!autoDayNight) return;
    const applyByClock = () => {
      const next = resolveAutoDayNightMode();
      setThemeMode((prev) => (prev === next.themeMode ? prev : next.themeMode));
      applyAtmosphereAttribute(next.atmosphere);
    };
    applyByClock();
    const timer = window.setInterval(applyByClock, 10 * 60 * 1000);
    return () => window.clearInterval(timer);
  }, [autoDayNight, setThemeMode]);

  const cloudAutoSync = useCloudAutoSync({
    enabledByRole: role !== 'auditor',
    onConflicts: (next) => {
      setCloudConflicts(next);
      setCloudConflictModalOpen(true);
      showToast(
        `${toPersianDigits(next.length)} تعارض نسخه هنگام همگام‌سازی شناسایی شد.`
      );
    },
  });

  const handleResolveGlobalCloudConflict = async (
    conflict: CloudSyncConflict,
    resolution: 'local' | 'server'
  ) => {
    if (!cloudAutoSync.activeWsId) return;
    setCloudConflictBusyKey(conflict.storageKey);
    try {
      const res = await resolveCloudConflict({
        workspaceId: cloudAutoSync.activeWsId,
        conflict,
        resolution,
      });
      if (res.appliedServerData) {
        const merged = {
          ...createFullBackupSnapshot(),
          ...res.appliedServerData,
          exportedAt: new Date().toISOString(),
        };
        handleImportBackup(JSON.stringify(merged));
      }
      setCloudConflicts((prev) => {
        const next = prev.filter((c) => c.storageKey !== conflict.storageKey);
        if (next.length === 0) setCloudConflictModalOpen(false);
        return next;
      });
      cloudAutoSync.markBaselineNow();
      showToast(
        resolution === 'local'
          ? 'نسخه این دستگاه روی سرور مرکزی ثبت شد.'
          : 'نسخه سرور مرکزی دریافت و اعمال شد.'
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'حل تعارض همگام‌سازی ناموفق بود.');
    } finally {
      setCloudConflictBusyKey(null);
    }
  };

  const handleResolveAllGlobalCloudConflicts = async (resolution: 'local' | 'server') => {
    if (!cloudAutoSync.activeWsId || cloudConflicts.length === 0) return;
    setCloudConflictBusyKey('__all__');
    try {
      const mergedServer: Record<string, unknown> = {};
      for (const conflict of cloudConflicts) {
        const res = await resolveCloudConflict({
          workspaceId: cloudAutoSync.activeWsId,
          conflict,
          resolution,
        });
        if (res.appliedServerData) {
          Object.assign(mergedServer, res.appliedServerData);
        }
      }
      if (Object.keys(mergedServer).length > 0) {
        const merged = {
          ...createFullBackupSnapshot(),
          ...mergedServer,
          exportedAt: new Date().toISOString(),
        };
        handleImportBackup(JSON.stringify(merged));
      }
      setCloudConflicts([]);
      setCloudConflictModalOpen(false);
      cloudAutoSync.markBaselineNow();
      showToast(
        resolution === 'local'
          ? 'تمام تعارض‌ها با نسخه این دستگاه همگام شدند.'
          : 'تمام تعارض‌ها با نسخه سرور مرکزی جایگزین شدند.'
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'حل گروهی تعارض‌ها ناموفق بود.');
    } finally {
      setCloudConflictBusyKey(null);
    }
  };

  const noticeShownRef = useRef(false);

  useEffect(() => {
    void syncManager.selectDevice(authenticatedDeviceId);
  }, [authenticatedDeviceId]);

  useEffect(() => {
    if (initialThemeMode !== themeMode) {
      setThemeMode(initialThemeMode);
    }
    // Sync theme chosen on LoginGate on initial mount
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    onSyncThemeMode(themeMode);
  }, [themeMode, onSyncThemeMode]);

  useEffect(() => {
    if (initialNotice && !noticeShownRef.current) {
      noticeShownRef.current = true;
      showToast(initialNotice);
    }
  }, [initialNotice, showToast]);

  useEffect(() => {
    if (sessionLocked) {
      onLockRequested();
    }
  }, [sessionLocked, onLockRequested]);

  const handleExecuteAiCommands = async (commands: AiAppCommand[]): Promise<string[]> => {
    const applied: string[] = [];
    for (const cmd of commands) {
      switch (cmd.type) {
        case 'set_theme':
          setThemeMode(cmd.mode);
          applied.push(cmd.label);
          break;
        case 'set_accent_preset':
          setUserPrefs((prev) => ({ ...prev, uiAccentPreset: cmd.presetId }));
          applied.push(cmd.label);
          break;
        case 'set_font_scale':
          setFontScale(cmd.scale);
          applied.push(cmd.label);
          break;
        case 'set_high_contrast':
          setHighContrast(cmd.enabled);
          applied.push(cmd.label);
          break;
        case 'set_nav_layout':
          if (navLayoutMode !== cmd.mode) toggleNavLayoutMode();
          applied.push(cmd.label);
          break;
        case 'set_full_width':
          if (fullWidthMode !== cmd.enabled) toggleFullWidthMode();
          applied.push(cmd.label);
          break;
        case 'set_privacy_blur':
          setUserPrefs((prev) => ({ ...prev, privacyBlur: cmd.enabled }));
          applied.push(cmd.label);
          break;
        case 'set_table_density':
          setUserPrefs((prev) => ({ ...prev, tableDensity: cmd.density }));
          applied.push(cmd.label);
          break;
        case 'set_currency_unit':
          setUserPrefs((prev) => ({ ...prev, currencyUnit: cmd.unit }));
          applied.push(cmd.label);
          break;
        case 'set_audio_feedback':
          setUserPrefs((prev) => ({ ...prev, audioFeedbackEnabled: cmd.enabled }));
          applied.push(cmd.label);
          break;
        case 'set_voice_output':
          setUserPrefs((prev) => ({ ...prev, aiVoiceOutput: cmd.enabled }));
          applied.push(cmd.label);
          break;
        case 'set_motion_level': {
          const prefs = loadUiLayoutPrefs();
          saveUiLayoutPrefs({ ...prefs, motionLevel: cmd.level });
          applied.push(cmd.label);
          break;
        }
        case 'set_ambient_atmosphere': {
          const prefs = loadUiLayoutPrefs();
          saveUiLayoutPrefs({ ...prefs, ambientAtmosphere: cmd.atmosphere });
          applied.push(cmd.label);
          break;
        }
        case 'set_show_all_modules':
          setUserPrefs((prev) => ({ ...prev, showAllModules: cmd.enabled }));
          applied.push(cmd.label);
          break;
        case 'set_header_style': {
          const prefs = loadUiLayoutPrefs();
          saveUiLayoutPrefs({
            ...prefs,
            ...(typeof cmd.heightPx === 'number' ? { headerHeightPx: cmd.heightPx } : {}),
            ...(cmd.headerStyle ? { headerStyle: cmd.headerStyle } : {}),
            ...(typeof cmd.brandIconName === 'string' ? { brandIconName: cmd.brandIconName } : {}),
            ...(cmd.brandShape ? { brandShape: cmd.brandShape } : {}),
          });
          applied.push(cmd.label);
          break;
        }
        case 'set_nav_style': {
          const prefs = loadUiLayoutPrefs();
          saveUiLayoutPrefs({
            ...prefs,
            ...(typeof cmd.widthPx === 'number' ? { navWidthPx: cmd.widthPx } : {}),
            ...(cmd.navStyle ? { navStyle: cmd.navStyle } : {}),
            ...(cmd.navSize ? { navSize: cmd.navSize } : {}),
            ...(typeof cmd.dockRadiusPx === 'number' ? { dockRadiusPx: cmd.dockRadiusPx } : {}),
            ...(typeof cmd.dockHeightPx === 'number' ? { dockHeightPx: cmd.dockHeightPx } : {}),
          });
          applied.push(cmd.label);
          break;
        }
        case 'set_card_style': {
          const prefs = loadUiLayoutPrefs();
          saveUiLayoutPrefs({
            ...prefs,
            ...(typeof cmd.radiusPx === 'number' ? { cardRadiusPx: cmd.radiusPx } : {}),
            ...(cmd.cardDensity ? { cardDensity: cmd.cardDensity } : {}),
            ...(cmd.cardStyle ? { cardStyle: cmd.cardStyle } : {}),
          });
          applied.push(cmd.label);
          break;
        }
        case 'toggle_topbar_widget':
          setUserPrefs((prev) => ({
            ...prev,
            topBarPrefs: {
              ...(prev.topBarPrefs ?? {
                showClock: true,
                showAudioToggle: true,
                showCurrencyToggle: true,
                showQuickSearch: true,
              }),
              [cmd.widget]: cmd.visible,
            },
          }));
          applied.push(cmd.label);
          break;
        case 'toggle_nav_tab': {
          const prefs = loadUiLayoutPrefs();
          const nextHidden = cmd.visible
            ? prefs.hiddenNavTabs.filter((t) => t !== cmd.tab)
            : Array.from(new Set([...prefs.hiddenNavTabs, cmd.tab]));
          saveUiLayoutPrefs({ ...prefs, hiddenNavTabs: nextHidden });
          applied.push(cmd.label);
          break;
        }
        case 'move_nav_tab': {
          const prefs = loadUiLayoutPrefs();
          saveUiLayoutPrefs({
            ...prefs,
            navOrder: moveItemInList(prefs.navOrder, cmd.tab, cmd.direction),
          });
          applied.push(cmd.label);
          break;
        }
        case 'toggle_overview_card': {
          const prevCards = loadStored<Partial<Record<OverviewCardKey, boolean>>>(
            'bh_overview_cards',
            {}
          );
          saveStored('bh_overview_cards', { ...prevCards, [cmd.card]: cmd.visible });
          if (typeof window !== 'undefined') {
            window.dispatchEvent(new CustomEvent('bh-overview-prefs-changed'));
          }
          applied.push(cmd.label);
          break;
        }
        case 'move_overview_card': {
          const prefs = loadUiLayoutPrefs();
          saveUiLayoutPrefs({
            ...prefs,
            overviewCardOrder: moveItemInList(prefs.overviewCardOrder, cmd.card, cmd.direction),
          });
          applied.push(cmd.label);
          break;
        }
        case 'reset_ui_layout':
          resetUiLayoutPrefs();
          applied.push(cmd.label);
          break;
        case 'navigate':
          handleSelectTab(cmd.tab);
          setAiAssistantOpen(false);
          applied.push(cmd.label);
          break;
        case 'open_tool':
          setAiAssistantOpen(false);
          if (cmd.tool === 'customize_studio') {
            setCustomizeStudioOpen(true);
          } else if (cmd.tool === 'settings') {
            setSettingsInitialTab('company');
            setSettingsModalOpen(true);
          } else if (cmd.tool === 'sync_settings') {
            setSettingsInitialTab('p2p');
            setSettingsModalOpen(true);
          } else if (cmd.tool === 'backup_settings') {
            setSettingsInitialTab('backup');
            setSettingsModalOpen(true);
          } else if (cmd.tool === 'theme_settings') {
            setSettingsInitialTab('profile');
            setSettingsModalOpen(true);
          } else if (cmd.tool === 'audit_log') {
            setAuditLogOpen(true);
          } else if (cmd.tool === 'calculator') {
            setCalculatorOpen(true);
          } else if (cmd.tool === 'time_machine') {
            setTimeMachineOpen(true);
          } else if (cmd.tool === 'system_health') {
            setSystemHealthOpen(true);
          } else if (cmd.tool === 'reconcile') {
            setReconcileOpen(true);
          } else if (cmd.tool === 'quick_search') {
            setQuickSearchOpen(true);
          } else if (cmd.tool === 'offline_queue') {
            setOfflineQueueOpen(true);
          } else if (cmd.tool === 'new_journal') {
            if (!assertCanMutate('create_voucher')) break;
            setEditingJournal(null);
            setJournalPrefill(null);
            setNewJournalModalOpen(true);
          } else if (cmd.tool === 'new_invoice') {
            if (!assertCanMutate('issue_invoice')) break;
            setActiveTab('invoices');
            setInvoiceComposerTypeSignal('sale');
            setInvoiceComposerSignal((v) => v + 1);
          }
          applied.push(cmd.label);
          break;
        case 'run_sync': {
          await syncManager.runHealthCheckAndSync({ syncIfConfigured: true });
          applied.push('همگام‌سازی و تست زنده انجام شد');
          break;
        }
        case 'finalize_drafts': {
          const finalizedCount = handleFinalizeAllDrafts();
          applied.push(`${toPersianDigits(finalizedCount)} سند پیش‌نویس قطعی شد`);
          break;
        }
        case 'create_voice_draft': {
          const { draft } = cmd;
          if (draft.kind === 'invoice') {
            if (!assertCanMutate('issue_invoice')) break;
            const subtotal = Math.round(draft.quantity * draft.unitPriceIrr);
            const vatAmount = Math.round(subtotal * 0.1);
            const grandTotal = subtotal + vatAmount;
            const fyCode = normalizeFiscalYearCode(company.fiscalYear);
            const activePrefix = invoiceSettings.invoicePrefix || `INV-${fyCode}-`;
            const invNum = generateNextInvoiceNumber(activePrefix, invoices.length + 1);
            issueInvoiceWithAccounting(
              {
                id: `inv-ai-${Date.now()}`,
                invoiceNumber: invNum,
                moadianTaxId: `A${fyCode}0928${Math.floor(1000 + Math.random() * 8999)}`,
                moadianType: 'type1',
                moadianPattern: '1_sale',
                invoiceType: 'sale',
                partyName: draft.partyName,
                warehouse: 'انبار مرکزی FIFO',
                date: getTodayShamsi(),
                dueDate: `${toPersianDigits(fyCode)}/12/29`,
                subtotal,
                discountAmount: 0,
                vatAmount,
                amount: grandTotal,
                paidAmount: 0,
                creditAmount: grandTotal,
                currencyCode: 'IRR',
                exchangeRate: 1,
                daysOverdue: 0,
                status: 'پیش‌نویس',
                paymentTerms: 'ثبت خودکار با فرمان هوشمند AI',
                items: [
                  {
                    id: `it-ai-${Date.now()}`,
                    sku: 'AI-CHAT',
                    productName: draft.productOrDescription,
                    cartonCount: draft.cartons,
                    quantity: draft.quantity,
                    unit: 'کیلوگرم',
                    unitPrice: draft.unitPriceIrr,
                    discountPct: 0,
                    vatPct: 10,
                    lineTotal: grandTotal,
                  },
                ],
              },
              `فاکتور ${invNum} به صورت خودکار توسط دستیار هوشمند صادر شد.`
            );
          } else {
            if (!assertCanMutate('create_voucher')) break;
            const docNum = generateNextDocNumber(journals);
            const entry: JournalEntry = {
              id: `j-ai-${Date.now()}`,
              docNumber: docNum,
              date: getTodayShamsi(),
              description: draft.productOrDescription,
              accountCode: draft.accountCode || '70204',
              accountName: draft.accountCode === '10201' ? 'بانک ملت — جاری ۲۴۸۹' : 'هزینه‌های عمومی و بازرگانی',
              partyName: draft.partyName,
              voucherType: 'عمومی',
              debit: draft.totalIrr,
              credit: 0,
              status: 'پیش‌نویس',
              lineItems: [
                {
                  accountCode: draft.accountCode || '70204',
                  accountName: 'سرفصل ثبت‌شده توسط دستیار هوشمند',
                  description: draft.productOrDescription,
                  debit: draft.totalIrr,
                  credit: 0,
                },
                {
                  accountCode: '10201',
                  accountName: 'بانک ملت — جاری ۲۴۸۹',
                  description: draft.productOrDescription,
                  debit: 0,
                  credit: draft.totalIrr,
                },
              ],
            };
            setJournals((prev) => [entry, ...prev]);
          }
          applied.push(cmd.label);
          break;
        }
        case 'create_crm_lead': {
          const prevLeads = loadCrmLeads();
          const newLead = {
            id: `lead-ai-${Date.now()}`,
            code: `LD-${101 + prevLeads.length}`,
            name: cmd.leadName.trim(),
            company: cmd.leadCompany?.trim() || '',
            phone: cmd.leadPhone?.trim() || '',
            email: '',
            city: cmd.leadCity?.trim() || 'تهران',
            source: 'سایر' as const,
            stage: 'new' as const,
            estimatedValueIrr: Math.max(0, Math.round(cmd.estimatedValueIrr || 0)),
            probabilityPct: 25,
            owner: userPrefs.displayName || 'دستیار هوشمند',
            nextFollowupDate: getTodayShamsi(),
            notes: 'ثبت‌شده مستقیم از طریق دستیار هوشمند',
            createdAt: getTodayShamsi(),
          };
          saveCrmLeads([newLead, ...prevLeads]);
          appendAudit('ثبت سرنخ CRM با دستیار هوشمند', 'CRM و اشخاص', `${newLead.code} - ${newLead.name}`);
          if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent('bh-erp-modules-changed'));
          applied.push(cmd.label);
          break;
        }
        case 'create_support_ticket': {
          const prevTickets = loadSupportTickets();
          const newTicket = {
            id: `tkt-ai-${Date.now()}`,
            ticketNumber: `TK-${1001 + prevTickets.length}`,
            partyName: cmd.ticketPartyName.trim() || 'مشتری عمومی',
            warrantyCovered: cmd.ticketType === 'گارانتی',
            type: cmd.ticketType ?? ('فنی' as const),
            priority: cmd.ticketPriority ?? ('عادی' as const),
            status: 'باز' as const,
            subject: cmd.ticketSubject.trim(),
            description: 'ثبت‌شده مستقیم از طریق دستیار هوشمند',
            owner: userPrefs.displayName || 'پشتیبانی',
            notes: [],
            createdAt: getTodayShamsi(),
          };
          saveSupportTickets([newTicket, ...prevTickets]);
          appendAudit('ثبت تیکت پشتیبانی با دستیار هوشمند', 'خدمات پس از فروش', `${newTicket.ticketNumber} - ${newTicket.subject}`);
          if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent('bh-erp-modules-changed'));
          applied.push(cmd.label);
          break;
        }
        case 'create_reorder_pr': {
          const state = loadProcurementState();
          const runout = computeInventoryRunoutForecast(inventory, invoices).filter(
            (r) => r.riskLevel === 'بحرانی' || r.riskLevel === 'هشدار'
          );
          if (runout.length === 0) {
            showToast('همه کالاها در سطح موجودی ایمن هستند و نیازی به درخواست خرید نیست.');
            break;
          }
          const prNumber = `PR-AI-${toPersianDigits(100 + state.requisitions.length + 1)}`;
          const newPr = {
            id: `pr-ai-${Date.now()}`,
            prNumber,
            date: getTodayShamsi(),
            neededDate: getTodayShamsi(),
            department: 'دستیار هوشمند و BI',
            notes: 'ایجادشده خودکار از روی تحلیل سرعت مصرف و نقطه سفارش',
            status: 'باز' as const,
            items: runout.map((r) => ({
              sku: r.sku,
              productName: r.name,
              qty: Math.max(1, r.suggestedReorderQty),
              unit: r.unit,
            })),
          };
          saveProcurementState({ ...state, requisitions: [newPr, ...state.requisitions] });
          appendAudit('ایجاد درخواست خرید PR با دستیار هوشمند', 'خرید و تدارکات', `${prNumber} (${newPr.items.length} قلم)`);
          if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent('bh-erp-modules-changed'));
          applied.push(`${prNumber} با ${toPersianDigits(newPr.items.length)} کالا ثبت شد`);
          break;
        }
        case 'add_custom_field': {
          const schema = loadCustomSchemaState();
          const key = sanitizeFieldKey(cmd.fieldLabel);
          if (schema.fields.some((f) => f.entity === cmd.fieldEntity && f.key === key)) {
            showToast(`فیلد «${cmd.fieldLabel}» قبلاً در این بخش تعریف شده است.`);
            break;
          }
          const field = {
            id: `cf-ai-${Date.now()}`,
            entity: cmd.fieldEntity,
            key,
            label: cmd.fieldLabel.trim(),
            type: cmd.fieldType ?? ('text' as const),
            required: false,
          };
          saveCustomSchemaState({ ...schema, fields: [field, ...schema.fields] });
          appendAudit('افزودن فیلد سفارشی با دستیار هوشمند', 'تنظیمات No-Code', `${cmd.fieldEntity}: ${field.label}`);
          if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent('bh-erp-modules-changed'));
          applied.push(cmd.label);
          break;
        }
        case 'open_settings_tab': {
          setAiAssistantOpen(false);
          setSettingsInitialTab(cmd.settingsTab);
          setSettingsModalOpen(true);
          applied.push(cmd.label);
          break;
        }
      }
    }
    if (applied.length > 0) {
      playAudioCue('success', audioEnabled);
      showToast(`فرمان دستیار هوشمند اعمال شد: ${applied[0]}`);
    }
    return applied;
  };

  return (
    <MotionConfig reducedMotion={motionLevel === 'off' ? 'always' : 'user'}>
    <div
      dir="rtl"
      data-nav-layout={navLayoutMode}
      className={`relative min-h-screen w-full overflow-x-clip flex flex-col justify-between bg-light-surface dark:bg-dark-surface text-light-on-surface dark:text-dark-on-surface ${
        revealing ? 'bh-app-wake' : ''
      } ${userPrefs.privacyBlur ? 'privacy-blur-active' : ''} ${
        userPrefs.tableDensity === 'compact' ? 'density-compact' : ''
      } ${userPrefs.renderQuality === 'max_performance' ? 'render-performance' : ''}`}
    >
      <BackgroundScene />
      <GlassTooltipOverlay />

      <div
        className={`relative flex-1 w-full ${
          navLayoutMode === 'rail'
            ? `${fullWidthMode ? 'max-w-none' : 'max-w-[var(--bh-content-max-w,1600px)]'} mx-auto lg:flex lg:items-start lg:gap-3 lg:px-[var(--bh-page-px,16px)]`
            : 'flex flex-col'
        }`}
      >
        {navLayoutMode === 'rail' && (
          <DesktopSidebar
            activeTab={activeTab}
            onSelectTab={handleSelectTab}
            onOpenSettings={() => {
              setSettingsInitialTab('profile');
              setSettingsModalOpen(true);
            }}
            role={role}
            showAllModules={Boolean(userPrefs.showAllModules)}
            onToggleShowAllModules={() => {
              const nextShowAll = !Boolean(userPrefs.showAllModules);
              setUserPrefs((prev) => ({ ...prev, showAllModules: nextShowAll }));
              if (!nextShowAll && !isTabAllowedForRole(activeTab, role, false)) {
                setActiveTab('overview');
              }
            }}
            pinned={sidebarPinned}
            onTogglePinned={toggleSidebarPinned}
            onSwitchToTopbar={toggleNavLayoutMode}
            pinnedModules={pinnedModules}
            onTogglePinModule={togglePinModule}
            onReorderPinnedModules={reorderPinnedModules}
            badges={sidebarBadges}
            onQuickNewInvoice={() => handleRunShortcutAction('new_sale')}
            onQuickNewJournal={() => handleRunShortcutAction('new_journal')}
            onQuickReconcile={() => setReconcileOpen(true)}
            onQuickCashflow={() => openQuickCashflow('receipt_from_party')}
            companyName={company.companyName}
            fiscalYear={company.fiscalYear}
            cloudSyncStatus={cloudConflicts.length > 0 ? 'conflict' : cloudAutoSync.status}
            isOnline={isOnline}
          />
        )}
        <div className="flex-1 min-w-0 flex flex-col">
      <HeaderBar
          activeTab={activeTab}
          onSelectTab={handleSelectTab}
          themeMode={themeMode}
          onCycleThemeMode={handleCycleThemeMode}
          onChangeThemeMode={setThemeMode}
          role={role}
          onChangeRole={requestChangeRole}
          operatorName={userPrefs.displayName}
          operatorPhotoUrl={userPrefs.profilePhotoDataUrl}
          fiscalYear={company.fiscalYear}
          companyName={company.companyName}
          currencyUnit={userPrefs.currencyUnit}
          onToggleCurrencyUnit={() =>
            setUserPrefs((prev) => ({
              ...prev,
              currencyUnit: prev.currencyUnit === 'IRR' ? 'IRT' : 'IRR',
            }))
          }
          tableDensity={userPrefs.tableDensity}
          onToggleTableDensity={() =>
            setUserPrefs((prev) => ({
              ...prev,
              tableDensity: prev.tableDensity === 'compact' ? 'comfortable' : 'compact',
            }))
          }
          privacyBlur={userPrefs.privacyBlur}
          onTogglePrivacyBlur={() =>
            setUserPrefs((prev) => ({ ...prev, privacyBlur: !prev.privacyBlur }))
          }
          audioEnabled={audioEnabled}
          onToggleAudio={() =>
            setUserPrefs((prev) => ({
              ...prev,
              audioFeedbackEnabled: prev.audioFeedbackEnabled === false,
            }))
          }
          topBarPrefs={userPrefs.topBarPrefs}
          compactHeaderNav={compactHeaderNav}
          showAllModules={Boolean(userPrefs.showAllModules)}
          onToggleShowAllModules={() => {
            const nextShowAll = !Boolean(userPrefs.showAllModules);
            setUserPrefs((prev) => ({ ...prev, showAllModules: nextShowAll }));
            if (!nextShowAll && !isTabAllowedForRole(activeTab, role, false)) {
              setActiveTab('overview');
            }
          }}
          pendingOfflineCount={
            offlineQueue.filter((q) => q.status === 'pending' || q.status === 'conflict').length
          }
          notifications={notifications}
          onMarkAllRead={() => setNotifications((prev) => prev.map((n) => ({ ...n, read: true })))}
          onOpenQuickSearch={() => {
            recordUserBehaviorEvent('search_action');
            setQuickSearchOpen(true);
          }}
          onOpenActionPalette={() => setActionPaletteOpen(true)}
          onOpenOfflineGuide={() => setOfflineGuideOpen(true)}
          onOpenOfflineQueue={() => setOfflineQueueOpen(true)}
          companies={companies}
          activeCompanyId={activeCompanyId}
          onSwitchOrCreateCompany={handleSwitchOrCreateCompany}
          onOpenSettings={() => {
            setSettingsInitialTab('profile');
            setSettingsModalOpen(true);
          }}
          onOpenAuditLog={() => setAuditLogOpen(true)}
          onOpenCalculator={() => setCalculatorOpen((v) => !v)}
          onOpenTimeMachine={() => setTimeMachineOpen(true)}
          onOpenSystemHealth={() => setSystemHealthOpen(true)}
          onOpenShortcutHelp={() => setShortcutHelpOpen(true)}
          onOpenOnboarding={() => setOnboardingOpen(true)}
          onOpenMobileQuickEntry={() => setMobileQuickEntryOpen(true)}
          onLockSession={() => setSessionLocked(true)}
          onOpenAi={() => setAiAssistantOpen((v) => !v)}
          onOpenCustomizeStudio={() => {
            recordUserBehaviorEvent('customize_ui');
            setCustomizeStudioOpen(true);
          }}
          onOpenSyncSettings={() => {
            setSettingsInitialTab('p2p');
            setSettingsModalOpen(true);
          }}
          onOpenEncryptedBackup={() => setEncryptedBackupModalOpen(true)}
          navLayoutMode={navLayoutMode}
          onToggleNavLayoutMode={toggleNavLayoutMode}
          fullWidthMode={fullWidthMode}
          onToggleFullWidthMode={toggleFullWidthMode}
          fontScale={fontScale}
          onChangeFontScale={setFontScale}
          highContrast={highContrast}
          onToggleHighContrast={() => setHighContrast((v) => !v)}
          cloudSyncStatus={cloudConflicts.length > 0 ? 'conflict' : cloudAutoSync.status}
          cloudConflictCount={cloudConflicts.length}
          onOpenCloudSync={() => {
            if (cloudConflicts.length > 0) {
              setCloudConflictModalOpen(true);
            } else {
              setSettingsInitialTab('backup');
              setSettingsModalOpen(true);
            }
          }}
        />
      <main
        style={{
          paddingInline: navLayoutMode === 'rail' ? undefined : 'var(--bh-page-px, 16px)',
          paddingTop: '2px',
          paddingBottom:
            'calc(var(--bh-dock-height, 54px) + var(--bh-dock-bottom-gap, 10px) + 2.5rem + env(safe-area-inset-bottom, 0px))',
        }}
        className={`relative flex-1 md:pb-24 ${navLayoutMode === 'rail' ? 'px-[var(--bh-page-px,16px)] lg:px-0' : ''} ${fullWidthMode ? 'max-w-none' : 'max-w-[var(--bh-content-max-w,1600px)]'} w-full mx-auto min-w-0 no-print`}
      >
        {/* Optional Live Currency & Gold Rate Ticker Ribbon */}
        {showRatesTicker && (
          <Suspense fallback={null}>
            <LiveRatesTickerRibbon onNotify={showToast} />
          </Suspense>
        )}
        {/* Persistent Multi-Tab Workspace Bar with Pinning */}
        <div className="mb-2">
          <WorkspaceTabsBar
            activeTab={activeTab}
            onSelectTab={handleSelectTab}
            onAnalyzeCurrentPage={(tab) => {
              const tabPrompts: Partial<Record<string, string>> = {
                overview: 'گزارش جامع وضعیت مالی امروز و دلیل تغییرات سود و نقدینگی را بده',
                invoices: 'تحلیل صفحه فاکتورها: مطالبات باز، معوقه‌ها و فرصت‌های وصول را بررسی کن',
                inventory: 'تحلیل صفحه انبار: کالاهای کم‌موجود، راکد و پیشنهاد تخفیف یا شارژ بده',
                ledger: 'تحلیل صفحه دفتر روزنامه: اسناد نامتوازن، پیش‌نویس‌ها و الگوهای تکراری را بررسی کن',
                parties: 'تحلیل صفحه طرف‌حساب‌ها: مشتری‌های پرریسک و بدهکاران اصلی را معرفی کن',
                assets: 'تحلیل صفحه چک‌ها و دارایی‌ها: چک‌های نزدیک سررسید و ریسک برگشتی را بررسی کن',
                reports: 'ترازنامه و سود و زیان را به زبان ساده فارسی در ۵ جمله توضیح بده',
              };
              const validCtx = (
                ['overview', 'invoices', 'inventory', 'reports', 'ledger', 'parties', 'assets'].includes(tab)
                  ? tab
                  : 'overview'
              ) as 'overview' | 'invoices' | 'inventory' | 'reports' | 'ledger' | 'parties' | 'assets';
              setVoiceLaunchRequest({
                tab: 'chat',
                context: validCtx,
                autoListen: false,
                nonce: Date.now(),
                initialPrompt: tabPrompts[tab] || 'وضعیت این بخش را تحلیل کن',
                autoSend: true,
              });
              setAiAssistantOpen(true);
            }}
          />
        </div>
        <AnimatePresence mode="wait" initial={false}>
        <motion.div
          key={activeTab}
          initial={
            motionLevel !== 'off'
              ? { opacity: 0, y: viewTransitionOffsetY, x: viewTransitionOffsetX }
              : false
          }
          animate={{ opacity: 1, y: 0, x: 0, transitionEnd: { transform: 'none' } }}
          exit={motionLevel !== 'off' ? { opacity: 0, y: -4 } : undefined}
          transition={{
            duration: motionLevel === 'subtle' ? 0.12 : 0.18,
            ease: [0.22, 1, 0.36, 1],
          }}
          style={{ gap: 'var(--bh-section-gap, 12px)' }}
          className="flex flex-col min-w-0"
        >
        {activeTab === 'overview' && (
          <OverviewWorkspace
            role={role}
            workspaceMode={workspaceMode}
            currencyUnit={userPrefs.currencyUnit}
            journals={journals}
            invoices={invoices}
            cheques={cheques}
            bankTxs={bankTxs}
            inventory={inventory}
            assets={assets}
            parties={parties}
            currencies={currencies}
            movements={movements}
            auditLogs={auditLogs}
            operatorName={userPrefs.displayName}
            fiscalYear={company.fiscalYear}
            companyName={company.companyName}
            accountMapping={company.autoAccountMapping}
            accounts={accounts}
            onNavigateTab={handleSelectTab}
            onSelectAccount={(code, title) => setSelectedAccount({ code, title })}
            onOpenNewJournal={() => {
              if (!assertCanMutate('create_voucher')) {
                return;
              }
              setEditingJournal(null);
              setJournalPrefill(null);
              setNewJournalModalOpen(true);
            }}
            onOpenReconcile={() => setReconcileOpen(true)}
            onOpenQuickCashflow={(kind) => {
              if (!assertCanMutate('manage_treasury')) return;
              openQuickCashflow(kind);
            }}
            onOpenQuickSearch={() => setQuickSearchOpen(true)}
            onOpenEncryptedBackup={() => setEncryptedBackupModalOpen(true)}
            onOpenFreshStoreWizard={() => setFreshStoreWizardOpen(true)}
            onActivateDemoMode={handleActivateDemoMode}
          />
        )}

        <Suspense fallback={<WorkspaceLoader />}>
        {activeTab === 'ledger' && (
          <LedgerWorkspace
            journals={journals}
            invoices={invoices}
            parties={parties}
            cheques={cheques}
            operatorName={userPrefs.displayName}
            fiscalYear={company.fiscalYear}
            currencyUnit={userPrefs.currencyUnit}
            permissions={userPrefs.permissions}
            templates={voucherTemplates}
            onNotify={(msg) => showToast(msg)}
            onUpdateInvoiceStatus={(id, status) => {
              if (!assertCanMutate('issue_invoice')) return;
              const target = invoices.find((inv) => inv.id === id);
              if (!target) return;
              if (target.status === 'ابطال‌شده') {
                showToast(`فاکتور ${target.invoiceNumber} ابطال شده است.`);
                return;
              }
              if (
                target.invoiceType !== 'proforma' &&
                isDateInLockedPeriod(target.date, company.lockedPeriodUntilShamsi)
              ) {
                showToast(`دوره مالی تا تاریخ ${company.lockedPeriodUntilShamsi} قفل است.`);
                return;
              }
              setInvoices((prev) =>
                prev.map((inv) => (inv.id === id ? { ...inv, status } : inv))
              );
              appendAudit(
                'تصمیم کارتابل تایید فاکتور',
                'فاکتورها',
                `وضعیت فاکتور ${target.invoiceNumber} از کارتابل تایید به «${status}» تغییر یافت.`,
                { entityRef: target.invoiceNumber }
              );
              playAudioCue('success', audioEnabled);
              showToast(`وضعیت فاکتور ${target.invoiceNumber} به «${status}» تغییر کرد.`);
            }}
            onAddTemplate={(tpl) => {
              if (!assertCanMutate('create_voucher')) return;
              setVoucherTemplates((prev) => [tpl, ...prev]);
              playAudioCue('success', audioEnabled);
              showToast(`الگوی سند «${tpl.label}» ذخیره شد.`);
            }}
            onDeleteTemplate={(id) => {
              if (!assertCanMutate('create_voucher')) return;
              setVoucherTemplates((prev) => prev.filter((t) => t.id !== id));
              showToast('الگوی سند حذف شد.');
            }}
            onFinalizeJournal={(id) => {
              if (!assertCanMutate('finalize_voucher')) return;
              const target = journals.find((j) => j.id === id);
              if (!target) return;
              const check = validateJournalForPosting({
                entry: target,
                accounts,
                lockedPeriodUntilShamsi: company.lockedPeriodUntilShamsi,
                requirePartyDimensions: Boolean(company.requirePartyDimensions),
              });
              if (!check.valid) {
                playAudioCue('warning', audioEnabled);
                showToast(check.errors[0]);
                return;
              }
              const undoSnap: UndoPayload = { label: 'قطعی‌سازی سند', journals, invoices, cheques };
              setJournals((prev) =>
                prev.map((j) =>
                  j.id === id
                    ? {
                        ...j,
                        status: 'قطعی',
                        approvalStatus: 'approved',
                        approvedBy: userPrefs.displayName,
                        approvedAt: getTodayShamsi(),
                      }
                    : j
                )
              );
              appendAudit('قطعی‌سازی سند', 'اسناد', `سند ${target.docNumber} قطعی شد.`, {
                entityRef: target.docNumber,
              });
              playAudioCue('success', audioEnabled);
              showToast(`سند ${target.docNumber} با موفقیت قطعی شد.`, undoSnap);
            }}
            onOpenNewJournal={(tpl) => {
              setEditingJournal(null);
              setJournalPrefill(tpl ?? null);
              setNewJournalModalOpen(true);
            }}
            onEditJournal={(entry) => {
              if (!assertCanMutate('edit_voucher')) return;
              if (entry.status === 'قطعی') {
                playAudioCue('warning', audioEnabled);
                showToast(
                  `سند ${entry.docNumber} قطعی است و قابل ویرایش نیست. برای اصلاح، سند معکوس / برگشتی صادر کنید.`
                );
                return;
              }
              setJournalPrefill(null);
              setEditingJournal(entry);
              setNewJournalModalOpen(true);
            }}
            onReverseJournal={handleReverseJournal}
            onPrintJournal={(entry) => setPrintTarget({ journal: entry })}
            onPrintThermalJournal={(entry, size = 'thermal_80mm') =>
              setPrintTarget({ journal: entry, initialPaperSize: size })
            }
            onSelectAccount={(code, title) => setSelectedAccount({ code, title })}
            onBulkImportJournals={(entries) => {
              if (!assertCanMutate('create_voucher')) {
                return;
              }
              const validEntries: JournalEntry[] = [];
              let skippedCount = 0;
              for (const entry of entries) {
                const check = validateJournalForPosting({
                  entry,
                  accounts,
                  lockedPeriodUntilShamsi: company.lockedPeriodUntilShamsi,
                  requirePartyDimensions: Boolean(company.requirePartyDimensions),
                });
                if (check.valid) validEntries.push(entry);
                else skippedCount += 1;
              }
              if (validEntries.length === 0) {
                playAudioCue('warning', audioEnabled);
                showToast('هیچ سند معتبری برای ورود یافت نشد (خطای توازن، کدینگ یا قفل دوره مالی).');
                return;
              }
              const undoSnap: UndoPayload = { label: 'ورود گروهی اسناد', journals, invoices, cheques };
              const nextJ = [...validEntries, ...journals];
              setJournals(nextJ);
              appendAudit(
                'ورود گروهی اکسل/CSV اسناد',
                'اسناد',
                `${toPersianDigits(validEntries.length)} سند معتبر وارد شد${skippedCount > 0 ? ` (${toPersianDigits(skippedCount)} سند نامعتبر رد شد)` : ''}.`
              );
              recordOfflineMutationAndBroadcast(
                'journals',
                'ورود گروهی اسناد حسابداری',
                `${toPersianDigits(validEntries.length)} سند`,
                STORAGE_KEYS.journals,
                nextJ
              );
              playAudioCue('success', audioEnabled);
              showToast(
                `${toPersianDigits(validEntries.length)} سند حسابداری معتبر وارد شد.${skippedCount > 0 ? ` (${toPersianDigits(skippedCount)} مورد نامعتبر/قفل نادیده گرفته شد)` : ''}`,
                undoSnap
              );
            }}
          />
        )}

        {activeTab === 'invoices' && (
          <InvoicesWorkspace
            invoices={invoices}
            inventory={inventory}
            parties={parties}
            cheques={cheques}
            costCenters={costCenters}
            currencies={currencies}
            company={company}
            currencyUnit={userPrefs.currencyUnit}
            invoiceSettings={invoiceSettings}
            priceLists={enterprisePlus.priceLists}
            productImages={enterprisePlus.productImages}
            serialLots={enterprisePlus.serialLots}
            onChangeUnitDisplayMode={(unitDisplayMode) =>
              setInvoiceSettings((prev) => ({ ...prev, unitDisplayMode }))
            }
            permissions={userPrefs.permissions}
            savedPresets={savedFilterPresets}
            onSavePresets={setSavedFilterPresets}
            pinnedIds={pinnedInvoices}
            onTogglePin={(id) => {
              setPinnedInvoices((prev) =>
                prev.includes(id) ? prev.filter((p) => p !== id) : [...prev, id]
              );
            }}
            openComposerSignal={invoiceComposerSignal}
            composerSignalType={invoiceComposerTypeSignal}
            onOpenVoiceAssistant={(mode) =>
              openVoiceAssistant('invoices', { tab: mode ?? 'voice', autoListen: true })
            }
            onNotify={showToast}
            onAddInvoice={(inv, initialSettlement) => {
              const issued = issueInvoiceWithAccounting(inv, undefined, initialSettlement);
              if (!issued) return;
              setActionReceipt({
                id: `rcpt-${Date.now()}`,
                title: `فاکتور ${inv.invoiceNumber} ثبت شد`,
                subtitle: inv.partyName || 'ثبت موفق در دفتر فروش',
                amountLabel: formatMoney(inv.amount, userPrefs.currencyUnit),
                onPrint: () => setPrintTarget({ invoice: inv }),
                onSend: () => setSendCustomerInvoice(inv),
              });
            }}
            onBulkImportInvoices={bulkImportInvoicesWithAccounting}
            onUpdateInvoiceStatus={(id, status) => {
              if (!assertCanMutate('issue_invoice')) return;
              const target = invoices.find((inv) => inv.id === id);
              if (!target) return;
              if (target.status === 'ابطال‌شده') {
                playAudioCue('warning', audioEnabled);
                showToast(`فاکتور ${target.invoiceNumber} قبلاً ابطال شده و امکان تغییر وضعیت آن وجود ندارد.`);
                return;
              }
              if (target.invoiceType === 'proforma' && status === 'تسویه شده') {
                playAudioCue('warning', audioEnabled);
                showToast('پیش‌فاکتور قابل تسویه مستقیم نیست؛ ابتدا آن را به فاکتور فروش تبدیل کنید.');
                return;
              }
              if (
                target.invoiceType !== 'proforma' &&
                isDateInLockedPeriod(target.date, company.lockedPeriodUntilShamsi)
              ) {
                playAudioCue('warning', audioEnabled);
                showToast(
                  `دوره مالی تا تاریخ ${company.lockedPeriodUntilShamsi} قفل است و امکان تغییر وضعیت فاکتور ${target.invoiceNumber} وجود ندارد.`
                );
                return;
              }
              const undoSnap: UndoPayload = {
                label: `تغییر وضعیت فاکتور به ${status}`,
                journals,
                invoices,
                cheques,
                inventory,
                movements,
                fifoLayers,
              };
              const resolveChannelSplit = (inv: InvoiceRecord, amountIrr: number) => {
                const terms = `${inv.paymentChannel || ''} ${inv.paymentTerms || ''}`;
                if (inv.paymentChannel === 'cash' || terms.includes('نقد') || terms.includes('صندوق')) {
                  return { cashIrr: amountIrr, bankIrr: 0, chequeIrr: 0 };
                }
                if (inv.paymentChannel === 'cheque' || terms.includes('چک')) {
                  return { cashIrr: 0, bankIrr: 0, chequeIrr: amountIrr };
                }
                return { cashIrr: 0, bankIrr: amountIrr, chequeIrr: 0 };
              };

              if (status === 'ابطال‌شده') {
                const docNum = generateNextDocNumber(journals);
                try {
                  const voidRes = executeInvoiceVoidAtomically({
                    invoice: target,
                    journals,
                    inventory,
                    fifoLayers,
                    cheques,
                    docNumber: docNum,
                    effectiveDate: target.date,
                    lockedPeriodUntilShamsi: company.lockedPeriodUntilShamsi,
                    accountMapping: company.autoAccountMapping,
                  });
                  setInvoices((prev) =>
                    prev.map((inv) => (inv.id === id ? voidRes.voidedInvoice : inv))
                  );
                  setInventory(voidRes.nextInventory);
                  setFifoLayers(voidRes.nextFifoLayers);
                  setCheques(voidRes.nextCheques);
                  if (voidRes.newMovements.length > 0) {
                    setMovements((prev) => [...voidRes.newMovements, ...prev]);
                  }
                  if (voidRes.reversalJournal) {
                    setJournals((prev) => [voidRes.reversalJournal!, ...prev]);
                  }
                  appendAudit(
                    'ابطال اتمی فاکتور',
                    'فاکتورها',
                    `فاکتور ${target.invoiceNumber} ابطال شد (برگشت سند/موجودی/FIFO${voidRes.voidedChequeCount > 0 ? ` و ابطال ${toPersianDigits(voidRes.voidedChequeCount)} چک مرتبط` : ''}).`,
                    { entityRef: target.invoiceNumber }
                  );
                  playAudioCue('click', audioEnabled);
                  showToast(
                    `فاکتور ${target.invoiceNumber} به‌صورت کامل ابطال و موجودی/سند معکوس آن ثبت شد.`,
                    undoSnap
                  );
                } catch (err) {
                  playAudioCue('warning', audioEnabled);
                  showToast(err instanceof Error ? err.message : 'خطا در ابطال فاکتور.');
                }
                return;
              }

              if (status === 'تسویه شده' && target.creditAmount > 0) {
                let prepared: ReturnType<typeof prepareInvoiceStatusSettlement>;
                try {
                  const split = resolveChannelSplit(target, target.creditAmount);
                  const docNum = generateNextDocNumber(journals);
                  const isForeign = Boolean(target.currencyCode && target.currencyCode !== 'IRR');
                  prepared = prepareInvoiceStatusSettlement({
                    invoice: target,
                    ...split,
                    docNumber: docNum,
                    effectiveDate: target.date,
                    settlementRateToIrr: isForeign ? target.exchangeRate : undefined,
                    accountMapping: company.autoAccountMapping,
                    lockedPeriodUntilShamsi: company.lockedPeriodUntilShamsi,
                    markFullySettled: true,
                  });
                } catch (err) {
                  playAudioCue('warning', audioEnabled);
                  showToast(err instanceof Error ? err.message : 'ثبت تسویه فاکتور مجاز نیست.');
                  return;
                }
                setInvoices((prev) =>
                  prev.map((inv) => (inv.id === id ? prepared.updatedInvoice : inv))
                );
                if (prepared.settlementJournal) {
                  setJournals((prev) => [prepared.settlementJournal!, ...prev]);
                }
                appendAudit(
                  'تغییر وضعیت فاکتور',
                  'فاکتورها',
                  `وضعیت فاکتور ${target.invoiceNumber} به ${status} تغییر یافت.`,
                  { entityRef: target.invoiceNumber }
                );
                playAudioCue('settle', audioEnabled);
                const isForeignSettled = Boolean(target.currencyCode && target.currencyCode !== 'IRR');
                showToast(
                  isForeignSettled
                    ? `فاکتور ارزی ${target.invoiceNumber} با نرخ تاریخی (${toPersianDigits(target.exchangeRate)}) تسویه شد؛ برای نرخ تسویه متفاوت از «تسویه ترکیبی» استفاده کنید.`
                    : `وضعیت فاکتور به «${status}» به‌روزرسانی شد.`,
                  undoSnap
                );
                return;
              }

              setInvoices((prev) =>
                prev.map((inv) =>
                  inv.id === id
                    ? {
                        ...inv,
                        status,
                        paidAmount: status === 'تسویه شده' ? inv.amount : inv.paidAmount,
                        creditAmount: status === 'تسویه شده' ? 0 : inv.creditAmount,
                        settledForeignAmount:
                          status === 'تسویه شده' &&
                          inv.currencyCode &&
                          inv.currencyCode !== 'IRR' &&
                          typeof inv.foreignAmount === 'number'
                            ? inv.foreignAmount
                            : inv.settledForeignAmount,
                      }
                    : inv
                )
              );
              appendAudit(
                'تغییر وضعیت فاکتور',
                'فاکتورها',
                `وضعیت فاکتور ${target.invoiceNumber} به ${status} تغییر یافت.`,
                { entityRef: target.invoiceNumber }
              );
              playAudioCue(status === 'تسویه شده' ? 'settle' : 'click', audioEnabled);
              showToast(`وضعیت فاکتور به «${status}» به‌روزرسانی شد.`, undoSnap);
            }}
            onBulkUpdateStatus={(ids, status: InvoiceStatus) => {
              if (!assertCanMutate('issue_invoice')) return;
              const undoSnap: UndoPayload = {
                label: 'تغییر وضعیت گروهی فاکتورها',
                journals,
                invoices,
                cheques,
                inventory,
                movements,
                fifoLayers,
              };
              const idSet = new Set(ids);
              const targets = invoices.filter((inv) => idSet.has(inv.id));
              const updatedIds = new Set<string>();
              let skippedLocked = 0;

              let curInventory = inventory;
              let curFifoLayers = fifoLayers;
              let curCheques = cheques;
              let curMovements = movements;
              const voidedMap = new Map<string, InvoiceRecord>();
              const newEntries: JournalEntry[] = [];
              let seqOffset = 0;

              const settledMap = new Map<string, InvoiceRecord>();

              for (const inv of targets) {
                if (inv.status === 'ابطال‌شده') {
                  skippedLocked += 1;
                  continue;
                }
                if (inv.invoiceType === 'proforma' && status === 'تسویه شده') {
                  skippedLocked += 1;
                  continue;
                }
                if (
                  inv.invoiceType !== 'proforma' &&
                  isDateInLockedPeriod(inv.date, company.lockedPeriodUntilShamsi)
                ) {
                  skippedLocked += 1;
                  continue;
                }
                const docNum = generateNextDocNumber(journals, seqOffset);
                if (status === 'ابطال‌شده') {
                  try {
                    const voidRes = executeInvoiceVoidAtomically({
                      invoice: inv,
                      journals: [...newEntries, ...journals],
                      inventory: curInventory,
                      fifoLayers: curFifoLayers,
                      cheques: curCheques,
                      docNumber: docNum,
                      effectiveDate: inv.date,
                      lockedPeriodUntilShamsi: company.lockedPeriodUntilShamsi,
                      accountMapping: company.autoAccountMapping,
                    });
                    curInventory = voidRes.nextInventory;
                    curFifoLayers = voidRes.nextFifoLayers;
                    curCheques = voidRes.nextCheques;
                    if (voidRes.newMovements.length > 0) {
                      curMovements = [...voidRes.newMovements, ...curMovements];
                    }
                    voidedMap.set(inv.id, voidRes.voidedInvoice);
                    if (voidRes.reversalJournal) {
                      newEntries.push(voidRes.reversalJournal);
                      seqOffset += 1;
                    }
                    updatedIds.add(inv.id);
                  } catch {
                    skippedLocked += 1;
                  }
                } else if (status === 'تسویه شده' && inv.creditAmount > 0) {
                  try {
                    const terms = `${inv.paymentChannel || ''} ${inv.paymentTerms || ''}`;
                    const split =
                      inv.paymentChannel === 'cash' || terms.includes('نقد') || terms.includes('صندوق')
                        ? { cashIrr: inv.creditAmount, bankIrr: 0, chequeIrr: 0 }
                        : inv.paymentChannel === 'cheque' || terms.includes('چک')
                          ? { cashIrr: 0, bankIrr: 0, chequeIrr: inv.creditAmount }
                          : { cashIrr: 0, bankIrr: inv.creditAmount, chequeIrr: 0 };
                    const isForeign = Boolean(inv.currencyCode && inv.currencyCode !== 'IRR');
                    const prepared = prepareInvoiceStatusSettlement({
                      invoice: inv,
                      ...split,
                      docNumber: docNum,
                      effectiveDate: inv.date,
                      // Bulk settlement explicitly defaults to historical invoice rate
                      settlementRateToIrr: isForeign ? inv.exchangeRate : undefined,
                      accountMapping: company.autoAccountMapping,
                      lockedPeriodUntilShamsi: company.lockedPeriodUntilShamsi,
                      markFullySettled: true,
                    });
                    settledMap.set(inv.id, prepared.updatedInvoice);
                    if (prepared.settlementJournal) {
                      newEntries.push(prepared.settlementJournal);
                      seqOffset += 1;
                    }
                    updatedIds.add(inv.id);
                  } catch {
                    skippedLocked += 1;
                  }
                } else {
                  updatedIds.add(inv.id);
                }
              }

              setInvoices((prev) =>
                prev.map((inv) => {
                  if (!updatedIds.has(inv.id)) return inv;
                  if (voidedMap.has(inv.id)) return voidedMap.get(inv.id)!;
                  if (settledMap.has(inv.id)) return settledMap.get(inv.id)!;
                  return {
                    ...inv,
                    status,
                    paidAmount: status === 'تسویه شده' ? inv.amount : inv.paidAmount,
                    creditAmount: status === 'تسویه شده' ? 0 : inv.creditAmount,
                    settledForeignAmount:
                      status === 'تسویه شده' &&
                      inv.currencyCode &&
                      inv.currencyCode !== 'IRR' &&
                      typeof inv.foreignAmount === 'number'
                        ? inv.foreignAmount
                        : inv.settledForeignAmount,
                  };
                })
              );
              if (status === 'ابطال‌شده') {
                setInventory(curInventory);
                setFifoLayers(curFifoLayers);
                setCheques(curCheques);
                setMovements(curMovements);
              }
              if (newEntries.length > 0) {
                setJournals((prev) => [...newEntries, ...prev]);
              }
              appendAudit(
                'تغییر وضعیت گروهی فاکتورها',
                'فاکتورها',
                `${toPersianDigits(updatedIds.size)} فاکتور به ${status}${newEntries.length > 0 ? ` (${toPersianDigits(newEntries.length)} سند خودکار)` : ''}${skippedLocked > 0 ? ` · ${toPersianDigits(skippedLocked)} مورد رد شد` : ''}`
              );
              playAudioCue(updatedIds.size > 0 ? 'success' : 'warning', audioEnabled);
              showToast(
                `${toPersianDigits(updatedIds.size)} فاکتور به «${status}» تغییر یافت${newEntries.length > 0 ? ` و ${toPersianDigits(newEntries.length)} سند صادر شد` : ''}.${skippedLocked > 0 ? ` (${toPersianDigits(skippedLocked)} مورد در دوره قفل یا نامعتبر نادیده گرفته شد)` : ''}`,
                undoSnap
              );
            }}
            onMixedSettleInvoice={(id, cashIrr, bankIrr, chequeIrr, settlementRateToIrr) => {
              if (!assertCanMutate('manage_treasury')) return;
              const target = invoices.find((inv) => inv.id === id);
              if (!target) return;
              if (target.status === 'ابطال‌شده') {
                playAudioCue('warning', audioEnabled);
                showToast(`فاکتور ${target.invoiceNumber} ابطال‌شده است و قابل تسویه نیست.`);
                return;
              }
              if (target.invoiceType === 'proforma') {
                playAudioCue('warning', audioEnabled);
                showToast('پیش‌فاکتور قابل تسویه نیست؛ ابتدا آن را به فاکتور فروش تبدیل کنید.');
                return;
              }
              if (target.status === 'تسویه شده' || target.creditAmount <= 0) {
                playAudioCue('warning', audioEnabled);
                showToast(`فاکتور ${target.invoiceNumber} مانده باز قابل تسویه ندارد.`);
                return;
              }
              const totalPaidNow = cashIrr + bankIrr + chequeIrr;
              if (!Number.isFinite(totalPaidNow) || totalPaidNow <= 0) {
                playAudioCue('warning', audioEnabled);
                showToast('حداقل یکی از مبالغ نقد، کارتخوان یا چک باید بزرگ‌تر از صفر باشد.');
                return;
              }
              const settleDate = getTodayShamsi();
              if (isDateInLockedPeriod(settleDate, company.lockedPeriodUntilShamsi)) {
                playAudioCue('warning', audioEnabled);
                showToast(`دوره مالی تا تاریخ ${company.lockedPeriodUntilShamsi} قفل است و امکان ثبت تسویه جدید وجود ندارد.`);
                return;
              }
              const undoSnap: UndoPayload = { label: 'تسویه ترکیبی فاکتور', journals, invoices, cheques };
              let prepared: ReturnType<typeof prepareInvoiceStatusSettlement>;
              try {
                prepared = prepareInvoiceStatusSettlement({
                  invoice: target,
                  cashIrr,
                  bankIrr,
                  chequeIrr,
                  docNumber: generateNextDocNumber(journals),
                  effectiveDate: settleDate,
                  settlementRateToIrr,
                  accountMapping: company.autoAccountMapping,
                  lockedPeriodUntilShamsi: company.lockedPeriodUntilShamsi,
                });
              } catch (err) {
                playAudioCue('warning', audioEnabled);
                showToast(err instanceof Error ? err.message : 'خطا در ثبت سند تسویه.');
                return;
              }
              const settledNum = target.invoiceNumber;
              const settledParty = target.partyName;
              setInvoices((prev) =>
                prev.map((inv) => (inv.id === id ? prepared.updatedInvoice : inv))
              );
              if (prepared.settlementJournal) {
                setJournals((prev) => [prepared.settlementJournal!, ...prev]);
              }
              if (chequeIrr > 0) {
                const isOutgoing =
                  target.invoiceType === 'purchase' || target.invoiceType === 'sale_return';
                setCheques((prev) => [
                  {
                    id: `chk-mix-${target.id}-${Date.now()}`,
                    chequeNumber: `CHK-${String(Date.now()).slice(-5)}`,
                    party: settledParty || 'طرف حساب',
                    bank: 'بانک ملت',
                    dueDate: settleDate,
                    amount: chequeIrr,
                    type: isOutgoing ? 'پرداختنی' : 'دریافتنی',
                    status: 'در جریان',
                    linkedInvoiceNumber: settledNum,
                    notes: `مرتبط با فاکتور ${settledNum}`,
                  },
                  ...prev,
                ]);
              }
              appendAudit('تسویه ترکیبی (F9)', 'فاکتورها', `${settledNum} به مبلغ ${totalPaidNow} ریال`, {
                entityRef: settledNum,
              });
              playAudioCue('success', audioEnabled);
              showToast(`تسویه ترکیبی و سند خزانه برای ${settledNum} ثبت شد.`, undoSnap);
            }}
            onConvertProformaToSale={(inv) => {
              if (!assertCanMutate('issue_invoice')) return;
              if (inv.invoiceType !== 'proforma' || inv.status === 'ابطال‌شده') {
                playAudioCue('warning', audioEnabled);
                showToast('فقط پیش‌فاکتور فعال قابل تبدیل به فاکتور فروش رسمی است.');
                return;
              }
              const nextNum = generateNextInvoiceNumber(
                invoiceSettings.invoicePrefix,
                invoiceSettings.nextInvoiceSeq
              );
              const converted: InvoiceRecord = {
                ...inv,
                id: `inv-conv-${Date.now()}`,
                invoiceNumber: nextNum,
                invoiceType: 'sale',
                date: getTodayShamsi(),
                status: 'تایید شده',
                notes: `تبدیل‌شده از پیش‌فاکتور ${inv.invoiceNumber}`,
              };
              issueInvoiceWithAccounting(
                converted,
                `پیش‌فاکتور ${inv.invoiceNumber} به فاکتور رسمی ${nextNum} تبدیل و سند FIFO صادر شد.`
              );
            }}
            onCreateCorrectiveInvoice={(inv) => {
              if (!assertCanMutate('issue_invoice')) return;
              if (inv.status === 'ابطال‌شده' || inv.invoiceType === 'proforma') {
                playAudioCue('warning', audioEnabled);
                showToast('صدور فاکتور اصلاحی برای پیش‌فاکتور یا فاکتور ابطال‌شده مجاز نیست.');
                return;
              }
              const todayStr = getTodayShamsi();
              if (isDateInLockedPeriod(todayStr, company.lockedPeriodUntilShamsi)) {
                playAudioCue('warning', audioEnabled);
                showToast(`دوره مالی تا تاریخ ${company.lockedPeriodUntilShamsi} قفل است و امکان صدور فاکتور اصلاحی وجود ندارد.`);
                return;
              }
              const nextNum = generateNextInvoiceNumber(
                invoiceSettings.invoicePrefix,
                invoiceSettings.nextInvoiceSeq
              );
              const corrective: InvoiceRecord = {
                ...inv,
                id: `inv-corr-${Date.now()}`,
                invoiceNumber: nextNum,
                isCorrective: true,
                referenceTaxId: inv.invoiceNumber,
                date: todayStr,
                status: 'پیش‌نویس',
                notes: `فاکتور اصلاحی عطف به ${inv.invoiceNumber}`,
              };
              setInvoices((prev) => [corrective, ...prev]);
              setInvoiceSettings((prev) => ({
                ...prev,
                nextInvoiceSeq: prev.nextInvoiceSeq + 1,
              }));
              appendAudit('صدور فاکتور اصلاحی', 'فاکتورها', `${nextNum} عطف به ${inv.invoiceNumber}`);
              playAudioCue('success', audioEnabled);
              showToast(`فاکتور اصلاحی ${nextNum} صادر شد.`);
            }}
            onPrintInvoice={(inv) => setPrintTarget({ invoice: inv })}
            onPrintThermalInvoice={(inv, size = 'thermal_80mm') =>
              setPrintTarget({ invoice: inv, initialPaperSize: size })
            }
            onSendToCustomer={(inv) => setSendCustomerInvoice(inv)}
            onOpenInvoiceSettings={() => {
              setSettingsInitialTab('invoice');
              setSettingsModalOpen(true);
            }}
          />
        )}

        {activeTab === 'inventory' && (
          <InventoryWorkspace
            items={inventory}
            movements={movements}
            fifoLayers={fifoLayers}
            fiscalYear={company.fiscalYear}
            lockedPeriodUntilShamsi={company.lockedPeriodUntilShamsi}
            currencyUnit={userPrefs.currencyUnit}
            costingMethod={company.inventoryCostingMethod ?? 'fifo'}
            permissions={userPrefs.permissions}
            productImages={enterprisePlus.productImages}
            serialLots={enterprisePlus.serialLots}
            categories={enterprisePlus.categories}
            onAddMovement={({ itemId, type, qty, cartons, bobbins, targetWarehouse, unitCost, referenceDoc, source }) => {
              if (!assertCanMutate('edit_inventory')) return;
              const target = inventory.find((i) => i.id === itemId);
              if (!target) return;
              const undoSnap: UndoPayload = {
                label: source === 'stocktake' ? `ثبت مغایرت انبارگردانی ${target.name}` : `ثبت ${type} انبار`,
                journals,
                invoices,
                cheques,
                inventory,
                movements,
                fifoLayers,
              };
              let fifoRes: ReturnType<typeof applyManualInventoryMovementAndFifo>;
              try {
                fifoRes = applyManualInventoryMovementAndFifo({
                  item: target,
                  type,
                  qty,
                  cartons,
                  bobbins,
                  targetWarehouse,
                  unitCost,
                  referenceDoc,
                  fifoLayers,
                  costingMethod: company.inventoryCostingMethod ?? 'fifo',
                  lockedPeriodUntilShamsi: company.lockedPeriodUntilShamsi,
                });
              } catch (err) {
                playAudioCue('warning', audioEnabled);
                showToast(err instanceof Error ? err.message : 'ثبت گردش انبار مجاز نیست.');
                return;
              }
              let varJournal: JournalEntry | null = null;
              if (source === 'stocktake' && fifoRes.totalValueDeltaIrr > 0) {
                try {
                  const docNum = generateNextDocNumber(journals);
                  varJournal = buildInventoryVarianceJournal({
                    item: target,
                    direction: type === 'ورود' ? 'surplus' : 'shortage',
                    qty,
                    totalValueIrr: fifoRes.totalValueDeltaIrr,
                    docNumber: docNum,
                    referenceDoc,
                    accountMapping: company.autoAccountMapping,
                    lockedPeriodUntilShamsi: company.lockedPeriodUntilShamsi,
                  });
                } catch (err) {
                  playAudioCue('warning', audioEnabled);
                  showToast(err instanceof Error ? err.message : 'ثبت سند انبارگردانی مجاز نیست.');
                  return;
                }
              }
              const nextInv = inventory.map((i) => (i.id === itemId ? fifoRes.updatedItem : i));
              setInventory(nextInv);
              setFifoLayers(fifoRes.nextFifoLayers);
              setMovements((prev) => [fifoRes.movement, ...prev]);
              if (varJournal) {
                setJournals((prev) => [varJournal!, ...prev]);
              }

              appendAudit(
                source === 'stocktake' ? 'تعدیل انبارگردانی فیزیکی FIFO' : `ثبت ${type} انبار`,
                'انبار FIFO',
                `${toPersianDigits(qty)} ${target.unit} از ${target.name}${varJournal ? ` · سند ${varJournal.docNumber}` : ''}`
              );
              recordOfflineMutationAndBroadcast(
                'inventory',
                source === 'stocktake' ? `انبارگردانی ${target.name}` : `${type} انبار ${target.name}`,
                `${toPersianDigits(qty)} ${target.unit}`,
                STORAGE_KEYS.inventory,
                nextInv
              );
              playAudioCue('success', audioEnabled);
              showToast(
                varJournal
                  ? `مغایرت انبارگردانی در لایه‌های FIFO اعمال و سند ${varJournal.docNumber} صادر شد.`
                  : `سند ${type} انبار در کاردکس FIFO ثبت شد.`,
                undoSnap
              );
            }}
            onUpsertItem={(item) => {
              if (!assertCanMutate('edit_inventory')) return;
              setInventory((prev) => {
                const exists = prev.some((x) => x.id === item.id);
                return exists ? prev.map((x) => (x.id === item.id ? item : x)) : [item, ...prev];
              });
              appendAudit('ثبت/ویرایش کالا', 'انبار FIFO', `${item.sku} - ${item.name}`);
              playAudioCue('success', audioEnabled);
              showToast(`مشخصات کالای «${item.name}» ذخیره شد.`);
            }}
            onOpenVoiceAssistant={() =>
              openVoiceAssistant('inventory', { tab: 'chat', autoListen: true })
            }
            onBulkImportItems={(incomingItems) => {
              if (!assertCanMutate('edit_inventory')) return;
              let addedCount = 0;
              let updatedCount = 0;
              setInventory((prev) => {
                const bySku = new Map<string, InventoryItem>();
                for (const ex of prev) {
                  bySku.set(ex.sku.trim().toLowerCase(), ex);
                }
                const nextList = [...prev];
                for (const inc of incomingItems) {
                  const key = inc.sku.trim().toLowerCase();
                  const existing = bySku.get(key);
                  if (existing) {
                    const merged: InventoryItem = {
                      ...existing,
                      ...inc,
                      id: existing.id,
                    };
                    const idx = nextList.findIndex((x) => x.id === existing.id);
                    if (idx >= 0) nextList[idx] = merged;
                    updatedCount += 1;
                  } else {
                    nextList.unshift(inc);
                    bySku.set(key, inc);
                    addedCount += 1;
                  }
                }
                return nextList;
              });
              appendAudit(
                'ورود گروهی اکسل/هلو انبار',
                'انبار FIFO',
                `${toPersianDigits(addedCount)} جدید، ${toPersianDigits(updatedCount)} به‌روزرسانی`
              );
              playAudioCue('success', audioEnabled);
              showToast(
                `${toPersianDigits(addedCount)} کالای جدید اضافه و ${toPersianDigits(updatedCount)} کالا از اکسل/هلو به‌روزرسانی شد.`
              );
            }}
            onBulkAdjustPrices={(pctDelta, category) => {
              if (!assertCanMutate('edit_inventory')) return;
              const factor = 1 + pctDelta / 100;
              setInventory((prev) =>
                prev.map((it) => {
                  if (category !== 'همه' && it.category !== category) return it;
                  return {
                    ...it,
                    salePriceWholesale: Math.round((it.salePriceWholesale ?? it.fifoUnitCost * 1.2) * factor),
                    salePricePartner: Math.round((it.salePricePartner ?? it.fifoUnitCost * 1.15) * factor),
                    salePriceRetail: Math.round((it.salePriceRetail ?? it.fifoUnitCost * 1.3) * factor),
                    salePriceVip: Math.round((it.salePriceVip ?? it.fifoUnitCost * 1.1) * factor),
                  };
                })
              );
              appendAudit('به‌روزرسانی گروهی نرخ فروش', 'انبار FIFO', `${toPersianDigits(pctDelta)}٪ در دسته ${category}`);
              playAudioCue('success', audioEnabled);
              showToast(`لیست قیمت ${category} به میزان ${toPersianDigits(pctDelta)}٪ به‌روزرسانی شد.`);
            }}
          />
        )}

        {(activeTab === 'assets' || activeTab === 'currencies') && (
          <AssetsWorkspace
            key={activeTab}
            initialSubTab={activeTab === 'currencies' ? 'currencies' : 'cheques'}
            cheques={cheques}
            invoices={invoices}
            journals={journals}
            bankTxs={bankTxs}
            assets={assets}
            currencies={currencies}
            currencyUnit={userPrefs.currencyUnit}
            permissions={userPrefs.permissions}
            onNotify={showToast}
            onEndorseCheque={(cheque, recipientParty, recipientCode, endorsedJournal, meta) => {
              if (!assertCanMutate('manage_treasury')) return;
              const undoSnap: UndoPayload = {
                label: `خرج کردن چک ${cheque.chequeNumber} به ${recipientParty}`,
                journals,
                invoices,
                cheques,
              };
              const available = Math.max(0, Math.round(cheque.remainingAmount ?? cheque.amount));
              const usedAmt = Math.min(available, Math.max(0, Math.round(meta?.amountIrr ?? available)));
              const nextRem = Math.max(0, available - usedAmt);
              setCheques((prev) =>
                prev.map((c) =>
                  c.id === cheque.id
                    ? {
                        ...c,
                        status: nextRem === 0 ? 'خرج شده' : c.status,
                        remainingAmount: nextRem,
                        endorsedToParty: recipientParty,
                        endorsedToPartyCode: recipientCode,
                        linkedInvoiceNumber: meta?.linkedInvoiceNumber || c.linkedInvoiceNumber,
                      }
                    : c
                )
              );
              if (endorsedJournal) {
                setJournals((prev) => [
                  { ...endorsedJournal, docNumber: generateNextDocNumber(journals) },
                  ...prev,
                ]);
              }
              appendAudit(
                'خرج / واگذاری چک به شخص ثالث',
                'خزانه و چک‌ها',
                `چک ${cheque.chequeNumber} (${cheque.party}) ← ${recipientParty}${nextRem > 0 ? ` · جزئی (${usedAmt.toLocaleString('en-US')})` : ''}`
              );
              playAudioCue('success', audioEnabled);
              showToast(
                nextRem > 0
                  ? `بخشی از چک ${cheque.chequeNumber} به «${recipientParty}» خرج شد (مانده: ${nextRem.toLocaleString('en-US')} ریال).`
                  : `چک ${cheque.chequeNumber} به «${recipientParty}» خرج شد و سند دوبل صحیح ثبت گردید.`,
                undoSnap
              );
            }}
            onUpdateChequeStatus={(id, status) => {
              if (!assertCanMutate('manage_treasury')) return;
              const target = cheques.find((c) => c.id === id);
              if (!target || target.status === status) return;
              if (target.status === 'پاس شده' || target.status === 'باطل شده' || target.status === 'خرج شده') {
                playAudioCue('warning', audioEnabled);
                showToast(`چک ${target.chequeNumber} در وضعیت نهایی «${target.status}» قرار دارد و تغییر وضعیت مجدد آن مجاز نیست.`);
                return;
              }
              const txDate = getTodayShamsi();
              if (isDateInLockedPeriod(txDate, company.lockedPeriodUntilShamsi)) {
                playAudioCue('warning', audioEnabled);
                showToast(`دوره مالی تا تاریخ ${company.lockedPeriodUntilShamsi} قفل است و امکان تغییر وضعیت چک وجود ندارد.`);
                return;
              }
              const undoSnap: UndoPayload = { label: `تغییر وضعیت چک به ${status}`, journals, invoices, cheques };
              let postedJournal = false;
              const docNumber = generateNextDocNumber(journals);
              try {
                const chkJournal =
                  target.type === 'دریافتنی' && target.status === 'نزد صندوق' && status === 'در جریان'
                    ? buildDepositChequeJournal({
                        cheque: target,
                        targetBankTitle: target.depositBankName || target.bank || 'بانک عامل',
                        docNumber,
                        date: txDate,
                        accountMapping: company.autoAccountMapping,
                        lockedPeriodUntilShamsi: company.lockedPeriodUntilShamsi,
                      })
                    : buildChequeLifecycleJournal({
                        cheque: target,
                        nextStatus: status,
                        docNumber,
                        effectiveDate: txDate,
                        accountMapping: company.autoAccountMapping,
                        lockedPeriodUntilShamsi: company.lockedPeriodUntilShamsi,
                      });
                if (chkJournal) {
                  setJournals((prev) => [chkJournal, ...prev]);
                  postedJournal = true;
                }
              } catch (err) {
                playAudioCue('warning', audioEnabled);
                showToast(err instanceof Error ? err.message : 'خطا در ثبت سند خزانه چک.');
                return;
              }
              setCheques((prev) => prev.map((c) => (c.id === id ? { ...c, status } : c)));
              playAudioCue('click', audioEnabled);
              showToast(
                postedJournal
                  ? `وضعیت چک به «${status}» تغییر یافت و سند خزانه ثبت شد.`
                  : `وضعیت چک به «${status}» تغییر یافت.`,
                postedJournal ? undoSnap : undefined
              );
            }}
            onAddCheque={(chk) => {
              if (!assertCanMutate('manage_treasury')) return;
              if (!isValidShamsiDate(chk.dueDate) || (chk.issueDate && !isValidShamsiDate(chk.issueDate))) {
                playAudioCue('warning', audioEnabled);
                showToast('تاریخ صدور یا سررسید چک از نظر تقویم شمسی معتبر نیست.');
                return;
              }
              const effectiveDate = chk.issueDate || chk.dueDate;
              if (isDateInLockedPeriod(effectiveDate, company.lockedPeriodUntilShamsi)) {
                playAudioCue('warning', audioEnabled);
                showToast(`ثبت چک در دوره مالی قفل‌شده (تا ${company.lockedPeriodUntilShamsi}) مجاز نیست.`);
                return;
              }
              if (!Number.isFinite(chk.amount) || chk.amount <= 0) {
                playAudioCue('warning', audioEnabled);
                showToast('مبلغ چک باید بزرگ‌تر از صفر باشد.');
                return;
              }
              let sayadiId: string | undefined;
              try {
                sayadiId = normalizeAndValidateSayadiId(chk.sayadiId);
              } catch (err) {
                playAudioCue('warning', audioEnabled);
                showToast(err instanceof Error ? err.message : 'شناسه صیادی ۱۶ رقمی معتبر نیست.');
                return;
              }
              const normalizedCheque = { ...chk, sayadiId };
              setCheques((prev) => [normalizedCheque, ...prev]);
              appendAudit('ثبت چک صیادی', 'خزانه و چک‌ها', `${normalizedCheque.chequeNumber} - ${normalizedCheque.party}`);
              playAudioCue('success', audioEnabled);
              showToast(`چک صیادی ${normalizedCheque.chequeNumber} ثبت شد.`);
            }}
            onUpdateCheque={(chk) => {
              if (!assertCanMutate('manage_treasury')) return;
              const existing = cheques.find((c) => c.id === chk.id);
              if (existing && (existing.status === 'پاس شده' || existing.status === 'باطل شده' || existing.status === 'خرج شده')) {
                if (
                  chk.status !== existing.status ||
                  chk.amount !== existing.amount ||
                  chk.dueDate !== existing.dueDate ||
                  chk.type !== existing.type
                ) {
                  playAudioCue('warning', audioEnabled);
                  showToast(`چک ${existing.chequeNumber} در وضعیت نهایی «${existing.status}» است و مبلغ، سررسید یا وضعیت آن قابل ویرایش نیست.`);
                  return;
                }
              }
              let sayadiId: string | undefined;
              try {
                sayadiId = normalizeAndValidateSayadiId(chk.sayadiId);
              } catch (err) {
                playAudioCue('warning', audioEnabled);
                showToast(err instanceof Error ? err.message : 'شناسه صیادی ۱۶ رقمی معتبر نیست.');
                return;
              }
              const normalizedCheque = { ...chk, sayadiId };
              setCheques((prev) => prev.map((c) => (c.id === normalizedCheque.id ? normalizedCheque : c)));
              appendAudit('ویرایش مشخصات چک', 'خزانه و چک‌ها', `${normalizedCheque.chequeNumber} - ${normalizedCheque.party}`);
              playAudioCue('success', audioEnabled);
              showToast(`اطلاعات چک ${normalizedCheque.chequeNumber} به‌روزرسانی شد.`);
            }}
            onBatchAddCheques={(list) => {
              if (!assertCanMutate('manage_treasury')) return;
              const validList = list.filter((c) => {
                if (!isValidShamsiDate(c.dueDate) || !Number.isFinite(c.amount) || c.amount <= 0) return false;
                if (isDateInLockedPeriod(c.issueDate || c.dueDate, company.lockedPeriodUntilShamsi)) return false;
                return true;
              });
              if (validList.length === 0) {
                playAudioCue('warning', audioEnabled);
                showToast('هیچ چک معتبری (با تاریخ شمسی صحیح، مبلغ مثبت و خارج از دوره قفل) برای ثبت یافت نشد.');
                return;
              }
              setCheques((prev) => [...validList, ...prev]);
              const skippedCount = list.length - validList.length;
              appendAudit('ورود دسته‌ای چک', 'خزانه و چک‌ها', `${toPersianDigits(validList.length)} فقره چک${skippedCount > 0 ? ` (${toPersianDigits(skippedCount)} مورد نامعتبر رد شد)` : ''}`);
              playAudioCue('success', audioEnabled);
              showToast(
                skippedCount > 0
                  ? `${toPersianDigits(validList.length)} فقره چک اضافه شد (${toPersianDigits(skippedCount)} مورد با تاریخ/مبلغ نامعتبر یا در دوره قفل نادیده گرفته شد).`
                  : `${toPersianDigits(validList.length)} فقره چک به خزانه اضافه شد.`
              );
            }}
            onAddBankTx={(tx) => {
              if (!assertCanMutate('manage_treasury')) return;
              setBankTxs((prev) => [tx, ...prev]);
              appendAudit('ثبت گردش بانکی', 'خزانه', `${tx.bankName} - ${tx.description}`);
              playAudioCue('success', audioEnabled);
              showToast('تراکنش بانکی در لیست تطبیق ثبت شد.');
            }}
            onFundTransfer={(fromAcc, toAcc, amountIrr, note) => {
              if (!assertCanMutate('manage_treasury')) return;
              const undoSnap: UndoPayload = { label: 'انتقال وجه بین‌حسابی', journals, invoices, cheques };
              const docNum = generateNextDocNumber(journals);
              try {
                const trJournal = buildFundTransferJournal({
                  fromAccountName: fromAcc,
                  toAccountName: toAcc,
                  amountIrr,
                  note,
                  docNumber: docNum,
                  date: getTodayShamsi(),
                  accountMapping: company.autoAccountMapping,
                  lockedPeriodUntilShamsi: company.lockedPeriodUntilShamsi,
                });
                setJournals((prev) => [trJournal, ...prev]);
                appendAudit('انتقال وجه بین‌حسابی', 'خزانه', `${fromAcc} ← ${toAcc} · سند ${docNum}`);
                playAudioCue('success', audioEnabled);
                showToast(`انتقال وجه ثبت و سند دوطرفه ${docNum} صادر شد.`, undoSnap);
              } catch (err) {
                playAudioCue('warning', audioEnabled);
                showToast(err instanceof Error ? err.message : 'خطا در انتقال وجه.');
              }
            }}
            onRunMonthlyDepreciation={() => {
              if (!assertCanMutate('finalize_voucher')) return;
              let depResult: ReturnType<typeof buildDepreciationJournal>;
              try {
                depResult = buildDepreciationJournal({
                  assets,
                  docNumber: generateNextDocNumber(journals),
                  date: getTodayShamsi(),
                  accountMapping: company.autoAccountMapping,
                  lockedPeriodUntilShamsi: company.lockedPeriodUntilShamsi,
                });
              } catch (err) {
                playAudioCue('warning', audioEnabled);
                showToast(err instanceof Error ? err.message : 'دوره مالی برای ثبت استهلاک قفل است.');
                return;
              }
              const { journal, monthlyByAssetId } = depResult;
              setAssets((prev) =>
                prev.map((a) => {
                  const inc = monthlyByAssetId[a.id] ?? 0;
                  return inc > 0
                    ? { ...a, accumulatedDepreciation: Math.min(a.cost, a.accumulatedDepreciation + inc) }
                    : a;
                })
              );
              if (journal) setJournals((prev) => [journal, ...prev]);
              appendAudit('محاسبه استهلاک ماهانه', 'دارایی‌های ثابت', journal ? `سند استهلاک ${journal.docNumber} ثبت شد.` : 'دارایی قابل استهلاک باقی نمانده است.');
              playAudioCue('success', audioEnabled);
              showToast(
                journal
                  ? `استهلاک ماه جاری محاسبه و سند ${journal.docNumber} در دفتر کل ثبت شد.`
                  : 'دارایی فعال قابل استهلاک یافت نشد.'
              );
            }}
            onUpdateCurrencyRate={(code: ForeignCurrencyCode, newRate: number) => {
              if (!assertCanMutate('manage_currencies')) return;
              setCurrencies((prev) =>
                prev.map((c) =>
                  c.code === code ? { ...c, rateToIrr: newRate, updatedAt: getTodayShamsi() } : c
                )
              );
              playAudioCue('click', audioEnabled);
            }}
            onOpenReconcile={() => setReconcileOpen(true)}
            parties={parties}
            companyName={company.companyName}
            fiscalYear={company.fiscalYear}
            isPeriodLocked={Boolean(
              company.closedFiscalYears?.includes(company.fiscalYear) ||
                (company.lockedPeriodUntilShamsi &&
                  company.lockedPeriodUntilShamsi >= getTodayShamsi())
            )}
            lockedPeriodUntilShamsi={company.lockedPeriodUntilShamsi}
            accountMapping={company.autoAccountMapping}
            accounts={accounts}
            nextDocNumber={generateNextDocNumber(journals)}
            onPostRevaluationJournal={(entry) => {
              if (!assertCanMutate('manage_treasury')) return;
              const validation = validateJournalForPosting({
                entry,
                accounts,
                lockedPeriodUntilShamsi: company.lockedPeriodUntilShamsi,
                requirePartyDimensions: Boolean(company.requirePartyDimensions),
              });
              if (!validation.valid) {
                playAudioCue('warning', audioEnabled);
                showToast(validation.errors[0]);
                return;
              }
              setJournals((prev) => [entry, ...prev]);
              appendAudit(
                'سند تسعیر ارز پایان دوره (استاندارد ۱۶)',
                'خزانه و ارز',
                `${entry.docNumber} · ${entry.reference || ''}`
              );
              playAudioCue('success', audioEnabled);
              showToast(`سند تسعیر ارز پایان دوره ${entry.docNumber} با تراز کامل در دفتر کل ثبت شد.`);
            }}
            onDisposeAsset={({ assetId, disposalKind, proceedsIrr }) => {
              if (!assertCanMutate('finalize_voucher')) return;
              const target = assets.find((a) => a.id === assetId);
              if (!target || target.status === 'خارج از رده') return;
              const docNumber = generateNextDocNumber(journals);
              let journal: JournalEntry;
              let gainLossIrr = 0;
              try {
                const res = buildAssetDisposalJournal({
                  asset: target,
                  disposalKind,
                  proceedsIrr,
                  docNumber,
                  accountMapping: company.autoAccountMapping,
                  lockedPeriodUntilShamsi: company.lockedPeriodUntilShamsi,
                });
                journal = res.journal;
                gainLossIrr = res.gainLossIrr;
              } catch (err) {
                playAudioCue('warning', audioEnabled);
                showToast(err instanceof Error ? err.message : 'ثبت واگذاری دارایی مجاز نیست.');
                return;
              }
              setJournals((prev) => [journal, ...prev]);
              setAssets((prev) =>
                prev.map((a) =>
                  a.id === assetId
                    ? { ...a, status: 'خارج از رده', accumulatedDepreciation: a.cost }
                    : a
                )
              );
              appendAudit(
                disposalKind === 'sale' ? 'فروش دارایی ثابت' : 'اسقاط دارایی ثابت',
                'دارایی‌های ثابت',
                `${target.code} — ${target.name} · سند ${docNumber}`
              );
              playAudioCue('success', audioEnabled);
              showToast(
                `دارایی ${target.code} خارج از رده شد و سند ${docNumber} (${gainLossIrr >= 0 ? 'سود' : 'زیان'} ${Math.abs(gainLossIrr).toLocaleString('en-US')} ریال) ثبت گردید.`
              );
            }}
            onBulkImportAssets={(incomingAssets) => {
              if (!assertCanMutate('create_voucher')) return;
              let added = 0;
              let updated = 0;
              setAssets((prev) => {
                const byCode = new Map(prev.map((a) => [a.code.trim().toLowerCase(), a]));
                const next = [...prev];
                for (const inc of incomingAssets) {
                  const k = inc.code.trim().toLowerCase();
                  const existing = byCode.get(k);
                  if (existing) {
                    const idx = next.findIndex((x) => x.id === existing.id);
                    if (idx >= 0) next[idx] = { ...existing, ...inc, id: existing.id };
                    updated += 1;
                  } else {
                    next.unshift(inc);
                    byCode.set(k, inc);
                    added += 1;
                  }
                }
                return next;
              });
              appendAudit('ورود گروهی اکسل دارایی‌های ثابت', 'دارایی‌های ثابت', `${toPersianDigits(added)} جدید، ${toPersianDigits(updated)} به‌روزرسانی`);
              playAudioCue('success', audioEnabled);
              showToast(`${toPersianDigits(added)} دارایی جدید ثبت و ${toPersianDigits(updated)} دارایی به‌روزرسانی شد.`);
            }}
          />
        )}

        {activeTab === 'parties' && (
          <PartiesWorkspace
            parties={parties}
            invoices={invoices}
            journals={journals}
            cheques={cheques}
            currencyUnit={userPrefs.currencyUnit}
            companyName={company.companyName}
            accountMapping={company.autoAccountMapping}
            currentRole={role}
            onNotify={showToast}
            onAddParty={(party) => {
              if (!assertCanMutate('manage_parties')) return;
              setParties((prev) => [party, ...prev]);
              appendAudit('تعریف طرف‌حساب جدید', 'طرف‌حساب‌ها', `${party.code} - ${party.name}`);
              playAudioCue('success', audioEnabled);
              showToast(`طرف‌حساب «${party.name}» ثبت شد.`);
            }}
            onUpdateParty={(party) => {
              if (!assertCanMutate('manage_parties')) return;
              setParties((prev) => prev.map((p) => (p.id === party.id ? party : p)));
              appendAudit('ویرایش طرف‌حساب', 'طرف‌حساب‌ها', `${party.code} - ${party.name}`);
              playAudioCue('success', audioEnabled);
              showToast(`اطلاعات «${party.name}» به‌روزرسانی شد.`);
            }}
            onBulkImportParties={(list) => {
              if (!assertCanMutate('manage_parties')) return;
              let addedCount = 0;
              let updatedCount = 0;
              setParties((prev) => {
                const byCode = new Map<string, PartyRecord>();
                for (const ex of prev) {
                  byCode.set(ex.code.trim().toLowerCase(), ex);
                }
                const nextList = [...prev];
                for (const inc of list) {
                  const key = inc.code.trim().toLowerCase();
                  const existing = byCode.get(key);
                  if (existing) {
                    const merged: PartyRecord = {
                      ...existing,
                      ...inc,
                      id: existing.id,
                    };
                    const idx = nextList.findIndex((x) => x.id === existing.id);
                    if (idx >= 0) nextList[idx] = merged;
                    updatedCount += 1;
                  } else {
                    nextList.unshift(inc);
                    byCode.set(key, inc);
                    addedCount += 1;
                  }
                }
                return nextList;
              });
              appendAudit(
                'ورود گروهی اکسل/هلو طرف‌حساب‌ها',
                'طرف‌حساب‌ها',
                `${toPersianDigits(addedCount)} جدید، ${toPersianDigits(updatedCount)} به‌روزرسانی`
              );
              playAudioCue('success', audioEnabled);
              showToast(
                `${toPersianDigits(addedCount)} طرف‌حساب اضافه و ${toPersianDigits(updatedCount)} طرف‌حساب از اکسل/هلو به‌روزرسانی شد.`
              );
            }}
            onPrintInvoice={(inv) => setPrintTarget({ invoice: inv })}
            onSettleBroker={(brokerName, amountIrr) => {
              if (!assertCanMutate('manage_treasury')) return;
              const docNumber = generateNextDocNumber(journals);
              let j: JournalEntry;
              try {
                j = buildCommissionSettlementJournal({
                  brokerName,
                  amountIrr,
                  ratePct: 2,
                  docNumber,
                  accountMapping: company.autoAccountMapping,
                  lockedPeriodUntilShamsi: company.lockedPeriodUntilShamsi,
                });
              } catch (err) {
                playAudioCue('warning', audioEnabled);
                showToast(err instanceof Error ? err.message : 'ثبت سند تسویه پورسانت مجاز نیست.');
                return;
              }
              setJournals((prev) => [j, ...prev]);
              appendAudit(
                'تسویه پورسانت واسطه / بازاریاب',
                'طرف‌حساب‌ها',
                `${brokerName} · ${docNumber} · ${amountIrr.toLocaleString('en-US')} ریال`
              );
              playAudioCue('success', audioEnabled);
              showToast(`سند تسویه پورسانت ${brokerName} (${docNumber}) در دفتر روزنامه ثبت شد.`);
            }}
          />
        )}

        {activeTab === 'reports' && (
          <ReportsWorkspace
            company={company}
            currencyUnit={userPrefs.currencyUnit}
            journals={journals}
            invoices={invoices}
            inventory={inventory}
            cheques={cheques}
            assets={assets}
            parties={parties}
            accounts={accounts}
            employees={employees}
            fifoLayers={fifoLayers}
            onSelectAccount={(code, title) => setSelectedAccount({ code, title })}
            onSettleCommission={({ brokerName, amountIrr, ratePct }) => {
              if (!assertCanMutate('manage_treasury')) return;
              let j: JournalEntry;
              try {
                j = buildCommissionSettlementJournal({
                  brokerName,
                  amountIrr,
                  ratePct,
                  docNumber: generateNextDocNumber(journals),
                  accountMapping: company.autoAccountMapping,
                  lockedPeriodUntilShamsi: company.lockedPeriodUntilShamsi,
                });
              } catch (err) {
                playAudioCue('warning', audioEnabled);
                showToast(err instanceof Error ? err.message : 'ثبت سند تسویه پورسانت مجاز نیست.');
                return;
              }
              setJournals((prev) => [j, ...prev]);
              appendAudit(
                'تسویه پورسانت واسطه / بازاریاب',
                'کمیسیون‌ها',
                `${brokerName} · ${j.docNumber} · ${amountIrr.toLocaleString('en-US')} ریال`
              );
              playAudioCue('success', audioEnabled);
              showToast(`سند تسویه پورسانت ${brokerName} (${j.docNumber}) در دفتر روزنامه ثبت شد.`);
            }}
            onOpenVoiceAssistant={() =>
              openVoiceAssistant('reports', { tab: 'chat', autoListen: true })
            }
            onLockPeriodUntil={(dateShamsi) => {
              if (!assertCanMutate('manage_settings')) return;
              setCompany((prev) => ({ ...prev, lockedPeriodUntilShamsi: dateShamsi }));
              appendAudit(
                'قفل دوره مالی موقت',
                'گزارش‌های مالی',
                `ثبت و تغییر اسناد تا تاریخ ${dateShamsi} قفل گردید.`
              );
              playAudioCue('success', audioEnabled);
            }}
            onNotify={showToast}
          />
        )}

        {(activeTab === 'accounts' ||
          activeTab === 'audit' ||
          activeTab === 'commercial' ||
          activeTab === 'corporate') && (
          <ExtraModulesWorkspace
            mode={activeTab}
            onNotify={showToast}
            accounts={accounts}
            onAddAccount={(node) => {
              if (!assertCanMutate('manage_settings')) return;
              setAccounts((prev) => [...prev, node]);
              appendAudit('تعریف حساب جدید', 'کدینگ حساب‌ها', `${node.code} - ${node.title}`);
              playAudioCue('success', audioEnabled);
              showToast(`حساب «${node.title}» به کدینگ اضافه شد.`);
            }}
            onBulkImportAccounts={(nodes) => {
              if (!assertCanMutate('manage_settings')) return;
              let added = 0;
              let updated = 0;
              setAccounts((prev) => {
                const byCode = new Map(prev.map((a) => [a.code.trim(), a]));
                const next = [...prev];
                for (const inc of nodes) {
                  const k = inc.code.trim();
                  const idx = next.findIndex((a) => a.code.trim() === k);
                  if (idx >= 0) {
                    next[idx] = { ...next[idx], ...inc };
                    updated += 1;
                  } else {
                    next.push(inc);
                    byCode.set(k, inc);
                    added += 1;
                  }
                }
                return next;
              });
              appendAudit('ورود گروهی اکسل کدینگ حساب‌ها', 'کدینگ حساب‌ها', `${toPersianDigits(added)} جدید، ${toPersianDigits(updated)} به‌روزرسانی`);
              playAudioCue('success', audioEnabled);
              showToast(`${toPersianDigits(added)} سرفصل جدید اضافه و ${toPersianDigits(updated)} سرفصل به‌روزرسانی شد.`);
            }}
            journals={journals}
            invoices={invoices}
            inventory={inventory}
            fifoLayers={fifoLayers}
            bankTxs={bankTxs}
            cheques={cheques}
            parties={parties}
            employees={employees}
            onAddEmployee={(emp) => {
              if (!assertCanMutate('manage_settings')) return;
              setEmployees((prev) => [...prev, emp]);
              appendAudit('استخدام / تعریف پرسنل', 'حقوق و دستمزد', emp.fullName);
              playAudioCue('success', audioEnabled);
              showToast(`پرسنل جدید «${emp.fullName}» ثبت شد.`);
            }}
            onBulkImportEmployees={(emps) => {
              if (!assertCanMutate('manage_settings')) return;
              let added = 0;
              let updated = 0;
              setEmployees((prev) => {
                const next = [...prev];
                for (const inc of emps) {
                  const idx = next.findIndex((e) => e.personnelCode.trim().toLowerCase() === inc.personnelCode.trim().toLowerCase());
                  if (idx >= 0) {
                    next[idx] = { ...next[idx], ...inc, id: next[idx].id };
                    updated += 1;
                  } else {
                    next.push(inc);
                    added += 1;
                  }
                }
                return next;
              });
              appendAudit('ورود گروهی اکسل پرسنل', 'حقوق و دستمزد', `${toPersianDigits(added)} جدید، ${toPersianDigits(updated)} به‌روزرسانی`);
              playAudioCue('success', audioEnabled);
              showToast(`${toPersianDigits(added)} پرسنل جدید و ${toPersianDigits(updated)} به‌روزرسانی از اکسل ثبت شد.`);
            }}
            companyName={company.companyName}
            companyNationalId={company.nationalId}
            fiscalYear={company.fiscalYear}
            payrollStatutoryYear={company.payrollStatutoryYear ?? 1404}
            payrollStatutoryOverrides={company.payrollStatutoryOverrides}
            onUpdatePayrollStatutory={({ year, overrides }) => {
              if (!assertCanMutate('manage_settings')) return;
              setCompany((prev) => ({
                ...prev,
                payrollStatutoryYear: year,
                payrollStatutoryOverrides: overrides,
              }));
            }}
            onPostPayrollRun={() => {
              if (!assertCanMutate('finalize_voucher')) return;
              const activeYear = company.payrollStatutoryYear ?? 1404;
              const statutoryTable = resolvePayrollStatutoryTable(
                activeYear,
                undefined,
                company.payrollStatutoryOverrides
              );
              let payJournal: JournalEntry | null;
              try {
                payJournal = buildPayrollRunJournal({
                  employees,
                  docNumber: generateNextDocNumber(journals),
                  date: getTodayShamsi(),
                  statutoryTable,
                  accountMapping: company.autoAccountMapping,
                  lockedPeriodUntilShamsi: company.lockedPeriodUntilShamsi,
                });
              } catch (err) {
                playAudioCue('warning', audioEnabled);
                showToast(err instanceof Error ? err.message : 'خطا در صدور سند حقوق و دستمزد.');
                return;
              }
              if (!payJournal) {
                showToast('پرسنل فعالی برای صدور سند حقوق یافت نشد.');
                return;
              }
              setJournals((prev) => [payJournal, ...prev]);
              appendAudit('صدور سند حقوق و دستمزد', 'حقوق و دستمزد', `${payJournal.docNumber} — ${payJournal.debit.toLocaleString('en-US')} ریال`);
              playAudioCue('success', audioEnabled);
              showToast(`سند حقوق و بیمه ${payJournal.docNumber} در دفتر روزنامه ثبت شد.`);
            }}
            costCenters={costCenters}
            onAddCostCenter={(cc) => {
              if (!assertCanMutate('manage_settings')) return;
              setCostCenters((prev) => [...prev, cc]);
              appendAudit('تعریف مرکز هزینه', 'مراکز هزینه و بودجه', `${cc.code} — ${cc.name}`);
              playAudioCue('success', audioEnabled);
              showToast(`مرکز هزینه «${cc.name}» ثبت شد.`);
            }}
            onBulkImportCostCenters={(ccs) => {
              if (!assertCanMutate('manage_settings')) return;
              let added = 0;
              let updated = 0;
              setCostCenters((prev) => {
                const next = [...prev];
                for (const inc of ccs) {
                  const idx = next.findIndex((c) => c.code.trim().toLowerCase() === inc.code.trim().toLowerCase());
                  if (idx >= 0) {
                    next[idx] = { ...next[idx], ...inc, id: next[idx].id };
                    updated += 1;
                  } else {
                    next.push(inc);
                    added += 1;
                  }
                }
                return next;
              });
              appendAudit('ورود گروهی اکسل مراکز هزینه', 'مراکز هزینه و بودجه', `${toPersianDigits(added)} جدید، ${toPersianDigits(updated)} به‌روزرسانی`);
              playAudioCue('success', audioEnabled);
              showToast(`${toPersianDigits(added)} مرکز هزینه جدید و ${toPersianDigits(updated)} به‌روزرسانی ثبت شد.`);
            }}
            onUpdateCostCenter={(cc) => {
              if (!assertCanMutate('manage_settings')) return;
              setCostCenters((prev) => prev.map((item) => (item.id === cc.id ? cc : item)));
              appendAudit('ویرایش مرکز هزینه', 'مراکز هزینه و بودجه', `${cc.code} — ${cc.name}`);
              playAudioCue('success', audioEnabled);
              showToast(`مرکز هزینه «${cc.name}» به‌روزرسانی شد.`);
            }}
            onDeleteCostCenter={(id) => {
              if (!assertCanMutate('delete_records')) return;
              const target = costCenters.find((c) => c.id === id);
              setCostCenters((prev) => prev.filter((item) => item.id !== id));
              if (target) {
                appendAudit('حذف مرکز هزینه', 'مراکز هزینه و بودجه', `${target.code} — ${target.name}`);
                showToast(`مرکز هزینه «${target.name}» حذف شد.`);
              }
              playAudioCue('click', audioEnabled);
            }}
            importDossiers={importDossiers}
            defaultFxRate={currencies.find((c) => c.code === 'USD')?.rateToIrr ?? 685_000}
            onAddImportDossier={(dossier) => {
              if (!assertCanMutate('edit_inventory')) return;
              setImportDossiers((prev) => [dossier, ...prev]);
              appendAudit('ثبت پرونده کوتاژ گمرکی', 'بازرگانی', dossier.cotageNumber);
              playAudioCue('success', audioEnabled);
              showToast(`پرونده وارداتی ${dossier.cotageNumber} ثبت شد.`);
            }}
            onBulkImportDossiers={(dossiers) => {
              if (!assertCanMutate('edit_inventory')) return;
              setImportDossiers((prev) => [...dossiers, ...prev]);
              appendAudit('ورود گروهی اکسل کوتاژها', 'بازرگانی', `${toPersianDigits(dossiers.length)} پرونده کوتاژ`);
              playAudioCue('success', audioEnabled);
              showToast(`${toPersianDigits(dossiers.length)} پرونده کوتاژ گمرکی از اکسل ثبت شد.`);
            }}
            onClearImportDossier={({
              dossierId,
              exchangeRateIrr,
              freightIrr,
              targetWarehouse,
              sku,
              productName,
              unit,
              qty,
            }) => {
              if (!assertCanMutate('edit_inventory')) return;
              const target = importDossiers.find((d) => d.id === dossierId);
              if (!target || target.status === 'ترخیص شده') return;
              const undoSnap: UndoPayload = {
                label: `ترخیص کوتاژ ${target.cotageNumber}`,
                journals,
                invoices,
                cheques,
                inventory,
                movements,
                fifoLayers,
              };
              const docNum = generateNextDocNumber(journals);
              let res: ReturnType<typeof clearImportDossierToFifo>;
              try {
                res = clearImportDossierToFifo({
                  dossier: target,
                  exchangeRateIrr,
                  freightIrr,
                  targetWarehouse,
                  sku,
                  productName,
                  unit,
                  qty,
                  inventory,
                  fifoLayers,
                  docNumber: docNum,
                  accountMapping: company.autoAccountMapping,
                  lockedPeriodUntilShamsi: company.lockedPeriodUntilShamsi,
                });
              } catch (err) {
                playAudioCue('warning', audioEnabled);
                showToast(err instanceof Error ? err.message : 'ترخیص کوتاژ در دوره جاری مجاز نیست.');
                return;
              }
              setImportDossiers((prev) =>
                prev.map((d) => (d.id === dossierId ? res.updatedDossier : d))
              );
              setInventory(res.nextInventory);
              setFifoLayers(res.nextFifoLayers);
              setMovements((prev) => [res.movement, ...prev]);
              const nextJ = [res.journal, ...journals];
              setJournals(nextJ);
              appendAudit(
                'ترخیص کوتاژ گمرکی و ورود FIFO',
                'بازرگانی',
                `${target.cotageNumber} · سند ${res.journal.docNumber} · ${toPersianDigits(qty)} ${unit}`
              );
              recordOfflineMutationAndBroadcast(
                'inventory',
                `ترخیص کوتاژ ${target.cotageNumber}`,
                `${toPersianDigits(qty)} ${unit} — ${productName}`,
                STORAGE_KEYS.inventory,
                res.nextInventory
              );
              playAudioCue('success', audioEnabled);
              showToast(
                `کوتاژ ${target.cotageNumber} ترخیص شد؛ لایه FIFO ثبت و سند ${res.journal.docNumber} صادر گردید.`,
                undoSnap
              );
            }}
            subcontractJobs={subcontractJobs}
            onAddSubcontractJob={(job) => {
              if (!assertCanMutate('edit_inventory')) return;
              setSubcontractJobs((prev) => [job, ...prev]);
              appendAudit('ثبت سفارش برون‌سپاری کارمزدی', 'بازرگانی', `${job.orderNumber} — ${job.contractorName}`);
              playAudioCue('success', audioEnabled);
              showToast(`سفارش کارمزدی ${job.orderNumber} ثبت شد.`);
            }}
            onUpdateSubcontractStatus={(id, status) => {
              if (!assertCanMutate('edit_inventory')) return;
              setSubcontractJobs((prev) => prev.map((j) => (j.id === id ? { ...j, status } : j)));
              showToast(`وضعیت سفارش کارمزدی به «${status}» تغییر یافت.`);
            }}
            onPostSubcontractFee={(id) => {
              if (!assertCanMutate('create_voucher')) return;
              const target = subcontractJobs.find((j) => j.id === id);
              if (!target || target.journalDocNumber) return;
              const docNumber = generateNextDocNumber(journals);
              let j: JournalEntry;
              try {
                j = buildSubcontractFeeJournal({
                  job: target,
                  docNumber,
                  accountMapping: company.autoAccountMapping,
                  lockedPeriodUntilShamsi: company.lockedPeriodUntilShamsi,
                });
              } catch (err) {
                playAudioCue('warning', audioEnabled);
                showToast(err instanceof Error ? err.message : 'ثبت سند کارمزد برون‌سپاری مجاز نیست.');
                return;
              }
              setJournals((prev) => [j, ...prev]);
              setSubcontractJobs((prev) =>
                prev.map((item) =>
                  item.id === id ? { ...item, journalDocNumber: docNumber, status: 'تکمیل‌شده' } : item
                )
              );
              appendAudit(
                'صدور سند کارمزد برون‌سپاری',
                'بازرگانی',
                `${target.orderNumber} · ${docNumber} · ${j.debit.toLocaleString('en-US')} ریال`
              );
              playAudioCue('success', audioEnabled);
              showToast(`سند کارمزد سفارش ${target.orderNumber} با شماره ${docNumber} صادر شد.`);
            }}
            currencyUnit={userPrefs.currencyUnit}
            onRenumberJournals={handleRenumberJournals}
            onUpgradeSingleLineJournals={() => {
              if (!assertCanMutate('finalize_voucher')) return;
              const undoSnap: UndoPayload = { label: 'دوطرفه کردن اسناد تک‌خطی', journals, invoices, cheques };
              const { nextJournals, upgradedCount } = upgradeLegacySingleLineJournals(journals);
              if (upgradedCount === 0) {
                showToast('سند تک‌خطی بدون آرتیکل مقابل یافت نشد.');
                return;
              }
              setJournals(nextJournals);
              appendAudit(
                'اصلاح خودکار اسناد تک‌خطی',
                'حسابرسی و کنترل داخلی',
                `${toPersianDigits(upgradedCount)} سند به دوطرفه متوازن ارتقا یافت.`
              );
              playAudioCue('success', audioEnabled);
              showToast(`${toPersianDigits(upgradedCount)} سند تک‌خطی به سند دوطرفه متوازن ارتقا یافت.`, undoSnap);
            }}
            onSyncFifoValues={() => {
              if (!assertCanMutate('edit_inventory')) return;
              const undoSnap: UndoPayload = {
                label: 'همگام‌سازی ارزش FIFO',
                journals,
                invoices,
                cheques,
                inventory,
                movements,
                fifoLayers,
              };
              const { nextInventory, repairedCount } = reconcileInventoryValuesFromFifo(inventory, fifoLayers);
              if (repairedCount === 0) {
                showToast('تمام کالاها با لایه‌های FIFO منطبق هستند.');
                return;
              }
              setInventory(nextInventory);
              appendAudit(
                'همگام‌سازی ارزش انبار با لایه‌های FIFO',
                'حسابرسی و کنترل داخلی',
                `${toPersianDigits(repairedCount)} کالا تراز شد.`
              );
              playAudioCue('success', audioEnabled);
              showToast(`ارزش ${toPersianDigits(repairedCount)} کالا با لایه‌های FIFO همگام‌سازی شد.`, undoSnap);
            }}
            onNavigateTab={handleSelectTab}
            onSelectAccount={(code, title) => setSelectedAccount({ code, title })}
          />
        )}

        {activeTab === 'enterprise-suite' && (
          <EnterpriseSuiteWorkspace
            state={enterprisePlus}
            onUpdate={(next) => {
              if (!assertCanMutate()) return;
              setEnterprisePlus(next);
            }}
            currencyUnit={userPrefs.currencyUnit}
            parties={parties}
            inventory={inventory}
            invoices={invoices}
            journals={journals}
            assets={assets}
            currencies={currencies}
            accountMapping={company.autoAccountMapping}
            lockedPeriodUntilShamsi={company.lockedPeriodUntilShamsi}
            fiscalYear={company.fiscalYear}
            accounts={accounts}
            onNotify={showToast}
            getNextDocNumber={() => generateNextDocNumber(journals)}
            onPostJournal={(entry) => {
              if (!assertCanMutate('create_voucher')) return;
              setJournals((prev) => [entry, ...prev]);
              recordOfflineMutationAndBroadcast(
                'journals',
                `سند خودکار (${entry.costCenter ?? 'سازمانی'})`,
                entry.docNumber,
                STORAGE_KEYS.journals,
                [entry, ...journals]
              );
              appendAudit(`ثبت سند ${entry.costCenter ?? 'سازمانی'}`, 'دفتر روزنامه', entry.description);
              playAudioCue('success', audioEnabled);
            }}
            onAdjustInventory={(deltas) => {
              if (!assertCanMutate('edit_inventory')) return;
              if (deltas.length === 0) return;
              const costingMethod = company.inventoryCostingMethod ?? 'fifo';
              let workingInv = inventory.map((it) => ({ ...it }));
              let workingLayers = fifoLayers.map((l) => ({ ...l }));
              const newMovs: WarehouseMovement[] = [];
              try {
                for (const d of deltas) {
                  if (!d.deltaQty) continue;
                  const idx = workingInv.findIndex((item) => item.sku === d.sku);
                  if (idx < 0) continue;
                  const res = applyManualInventoryMovementAndFifo({
                    item: workingInv[idx],
                    type: d.deltaQty >= 0 ? 'ورود' : 'خروج',
                    qty: Math.abs(d.deltaQty),
                    unitCost: workingInv[idx].fifoUnitCost,
                    referenceDoc: d.refDoc,
                    date: getTodayShamsi(),
                    fifoLayers: workingLayers,
                    costingMethod,
                    lockedPeriodUntilShamsi: company.lockedPeriodUntilShamsi,
                  });
                  workingInv[idx] = res.updatedItem;
                  workingLayers = res.nextFifoLayers;
                  newMovs.push(res.movement);
                }
              } catch (err) {
                playAudioCue('warning', audioEnabled);
                showToast(err instanceof Error ? err.message : 'تعدیل موجودی انبار مجاز نیست.');
                return;
              }
              setInventory(workingInv);
              setFifoLayers(workingLayers);
              if (newMovs.length > 0) {
                setMovements((prev) => [...newMovs, ...prev]);
              }
              appendAudit('تعدیل خودکار انبار', 'انبار FIFO', deltas.map((d) => `${d.sku}: ${d.deltaQty > 0 ? '+' : ''}${d.deltaQty}`).join(' · '));
            }}
            onUpdateAsset={(assetCode, patch) => {
              if (!assertCanMutate('create_voucher')) return;
              setAssets((prev) =>
                prev.map((a) => (a.code === assetCode ? { ...a, ...patch } : a))
              );
              appendAudit('به‌روزرسانی دارایی ثابت', 'اموال و دارایی', `پلاک ${assetCode}`);
            }}
            onConvertOrderToInvoice={(order) => {
              const nextNum = generateNextInvoiceNumber(
                invoiceSettings.invoicePrefix,
                invoiceSettings.nextInvoiceSeq
              );
              const invItems = order.lines.map((ln, idx) => {
                const invItem = inventory.find((it) => it.sku === ln.sku);
                const gross = Math.round(ln.qty * ln.unitPriceIrr);
                return {
                  id: `it-so-${Date.now()}-${idx}`,
                  sku: ln.sku,
                  productName: ln.productName,
                  quantity: ln.qty,
                  unit: invItem?.unit ?? 'کیلوگرم',
                  unitPrice: ln.unitPriceIrr,
                  discountPct: ln.discountPct ?? 0,
                  vatPct: 0,
                  lineTotal: gross,
                };
              });
              const total = invItems.reduce((s, it) => s + it.lineTotal, 0);
              const newInvoice: InvoiceRecord = {
                id: `inv-so-${Date.now()}`,
                invoiceNumber: nextNum,
                invoiceType: 'sale',
                warehouse: order.warehouse || 'انبار مرکزی FIFO',
                date: getTodayShamsi(),
                dueDate: getTodayShamsi(),
                partyName: order.customerName,
                currencyCode: 'IRR',
                exchangeRate: 1,
                subtotal: total,
                discountAmount: 0,
                vatAmount: 0,
                amount: total,
                paidAmount: 0,
                creditAmount: total,
                status: 'تایید شده',
                daysOverdue: 0,
                paymentTerms: 'اعتباری (تبدیل از سفارش فروش)',
                items: invItems,
                notes: `تبدیل‌شده از سفارش فروش ${order.orderNumber}`,
              };
              issueInvoiceWithAccounting(
                newInvoice,
                `سفارش ${order.orderNumber} به فاکتور فروش ${nextNum} تبدیل و سند و کسر موجودی اعمال شد.`
              );
            }}
          />
        )}

        {(activeTab === 'finance-ops' ||
          activeTab === 'warehouse-crm' ||
          activeTab === 'studio') && (
          <OperationsWorkspaces
            mode={activeTab}
            currencyUnit={userPrefs.currencyUnit}
            company={company}
            journals={journals}
            invoiceSettings={invoiceSettings}
            onUpdateInvoiceSettings={(next) => {
              if (!assertCanMutate('manage_settings')) return;
              setInvoiceSettings(next);
            }}
            pettyCash={pettyCash}
            onAddPettyCash={(fund) => {
              if (!assertCanMutate('manage_treasury')) return;
              setPettyCash((prev) => [fund, ...prev]);
              playAudioCue('success', audioEnabled);
              showToast(`تنخواه «${fund.title}» ایجاد شد.`);
            }}
            onReplenishOrSpendPettyCash={(id, deltaIrr, reason) => {
              if (!assertCanMutate('manage_treasury')) return;
              const targetPc = pettyCash.find((pc) => pc.id === id);
              const undoSnap: UndoPayload = { label: 'عملیات تنخواه‌گردان', journals, invoices, cheques };
              const docNum = generateNextDocNumber(journals);
              let pcJournal: JournalEntry;
              try {
                pcJournal = buildPettyCashJournal({
                  fundTitle: targetPc?.title ?? 'تنخواه مرکزی',
                  deltaIrr,
                  reason,
                  docNumber: docNum,
                  accountMapping: company.autoAccountMapping,
                  lockedPeriodUntilShamsi: company.lockedPeriodUntilShamsi,
                });
              } catch (err) {
                playAudioCue('warning', audioEnabled);
                showToast(err instanceof Error ? err.message : 'ثبت عملیات تنخواه‌گردان مجاز نیست.');
                return;
              }
              setPettyCash((prev) =>
                prev.map((pc) =>
                  pc.id === id
                    ? {
                        ...pc,
                        balanceIrr: Math.max(0, Math.min(pc.ceilingIrr, pc.balanceIrr + deltaIrr)),
                        lastReplenished: deltaIrr > 0 ? getTodayShamsi() : pc.lastReplenished,
                      }
                    : pc
                )
              );
              setJournals((prev) => [pcJournal, ...prev]);
              appendAudit('عملیات تنخواه', 'خزانه', `${targetPc?.title ?? 'تنخواه'} · سند ${docNum}`);
              playAudioCue('success', audioEnabled);
              showToast(`عملیات تنخواه ثبت و سند دوطرفه ${docNum} صادر شد.`, undoSnap);
            }}
            recurringVouchers={recurringVouchers}
            onAddRecurringVoucher={(rule) => {
              if (!assertCanMutate('create_voucher')) return;
              setRecurringVouchers((prev) => [rule, ...prev]);
              playAudioCue('success', audioEnabled);
              showToast(`سند تکرارشونده «${rule.title}» ذخیره شد.`);
            }}
            onToggleRecurringActive={(id) => {
              if (!assertCanMutate('create_voucher')) return;
              setRecurringVouchers((prev) =>
                prev.map((r) => (r.id === id ? { ...r, active: !r.active } : r))
              );
            }}
            onExecuteRecurringVoucher={(rule) => {
              if (!assertCanMutate('create_voucher')) return;
              const undoSnap: UndoPayload = { label: 'اجرای سند تکرارشونده', journals, invoices, cheques };
              const docNum = generateNextDocNumber(journals);
              let recJournal: JournalEntry;
              try {
                recJournal = buildRecurringVoucherJournal({
                  title: rule.title,
                  accountCode: rule.accountCode,
                  accountName: rule.accountName,
                  amountIrr: rule.amountIrr,
                  costCenter: rule.costCenter,
                  docNumber: docNum,
                  accounts,
                  accountMapping: company.autoAccountMapping,
                  lockedPeriodUntilShamsi: company.lockedPeriodUntilShamsi,
                });
              } catch (err) {
                playAudioCue('warning', audioEnabled);
                showToast(err instanceof Error ? err.message : 'اجرای سند تکرارشونده مجاز نیست.');
                return;
              }
              setJournals((prev) => [recJournal, ...prev]);
              appendAudit('اجرای سند تکرارشونده', 'اسناد', `${rule.title} · سند ${docNum}`);
              playAudioCue('success', audioEnabled);
              showToast(`سند دوطرفه تکرارشونده ${docNum} در دفتر روزنامه ثبت شد.`, undoSnap);
            }}
            bankLoans={bankLoans}
            onAddBankLoan={(loan) => {
              if (!assertCanMutate('manage_treasury')) return;
              setBankLoans((prev) => [loan, ...prev]);
              playAudioCue('success', audioEnabled);
              showToast(`قرارداد تسهیلات ${loan.bankName} ثبت شد.`);
            }}
            onPayLoanInstallment={(id) => {
              if (!assertCanMutate('manage_treasury')) return;
              const targetLoan = bankLoans.find((l) => l.id === id);
              if (!targetLoan || targetLoan.paidInstallments >= targetLoan.totalInstallments) return;
              let loanJournal: JournalEntry;
              try {
                loanJournal = buildLoanInstallmentJournal({
                  loan: targetLoan,
                  docNumber: generateNextDocNumber(journals),
                  accountMapping: company.autoAccountMapping,
                  lockedPeriodUntilShamsi: company.lockedPeriodUntilShamsi,
                });
              } catch (err) {
                playAudioCue('warning', audioEnabled);
                showToast(err instanceof Error ? err.message : 'ثبت قسط تسهیلات مجاز نیست.');
                return;
              }
              setBankLoans((prev) =>
                prev.map((l) =>
                  l.id === id
                    ? { ...l, paidInstallments: Math.min(l.totalInstallments, l.paidInstallments + 1) }
                    : l
                )
              );
              setJournals((prev) => [loanJournal, ...prev]);
              playAudioCue('success', audioEnabled);
              showToast('قسط تسهیلات بانکی پرداخت و سند اصل و سود آن ثبت شد.');
            }}
            onCloseFiscalYear={(nextYear) => {
              if (!assertCanMutate('manage_settings')) return;
              const prevYear = company.fiscalYear;
              let closing: ReturnType<typeof computeFiscalYearClosing>;
              try {
                closing = computeFiscalYearClosing({
                  journals,
                  company,
                  nextFiscalYear: nextYear,
                  closingDocNumber: `CLOSE-${prevYear}-9999`,
                  openingDocNumber: `OPEN-${nextYear}-0001`,
                });
              } catch (err) {
                playAudioCue('warning', audioEnabled);
                showToast(err instanceof Error ? err.message : 'خطا در بستن سال مالی.');
                return;
              }
              handleCreateSnapshot(`قبل از بستن سال مالی ${prevYear}`);
              setCompany((prev) => ({
                ...prev,
                fiscalYear: nextYear,
                closedFiscalYears: Array.from(new Set([...(prev.closedFiscalYears ?? []), prevYear])),
              }));
              setJournals((prev) => [closing.openingNextYearVoucher, closing.closingTempVoucher, ...prev]);
              appendAudit(
                'بستن حساب‌های موقت و افتتاح سال جدید',
                'عملیات پایان سال',
                `انتقال از ${prevYear} به ${nextYear} (${toPersianDigits(closing.summary.tempAccountsClosed)} حساب موقت بسته شد)`
              );
              playAudioCue('success', audioEnabled);
              showToast(
                `حساب‌های موقت سال ${toPersianDigits(prevYear)} بسته شد و سند افتتاحیه سال ${toPersianDigits(nextYear)} صادر گردید.`
              );
            }}
            dyeLots={dyeLots}
            onAddDyeLot={(lot) => {
              if (!assertCanMutate('edit_inventory')) return;
              setDyeLots((prev) => [lot, ...prev]);
              playAudioCue('success', audioEnabled);
              showToast(`لات رنگرزی ${lot.lotCode} ثبت شد.`);
            }}
            onCycleDyeLotStatus={(id, status) => {
              if (!assertCanMutate('edit_inventory')) return;
              setDyeLots((prev) =>
                prev.map((d) => (d.id === id ? { ...d, qualityStatus: status } : d))
              );
              showToast(`وضعیت QC لات رنگ به «${status}» تغییر یافت.`);
            }}
            onPostDyeLotRework={(id, reworkCostIrr) => {
              if (!assertCanMutate('edit_inventory')) return;
              const targetLot = dyeLots.find((d) => d.id === id);
              if (!targetLot) return;
              const undoSnap: UndoPayload = { label: `سند ضایعات لات ${targetLot.lotCode}`, journals, invoices, cheques };
              const docNum = generateNextDocNumber(journals);
              let dyeJournal: JournalEntry;
              try {
                dyeJournal = buildDyeLotReworkJournal({
                  lotCode: targetLot.lotCode,
                  shadeName: targetLot.shadeName,
                  productName: targetLot.productName,
                  weightKg: targetLot.weightKg,
                  reworkCostIrr,
                  docNumber: docNum,
                  accountMapping: company.autoAccountMapping,
                  lockedPeriodUntilShamsi: company.lockedPeriodUntilShamsi,
                });
              } catch (err) {
                playAudioCue('warning', audioEnabled);
                showToast(err instanceof Error ? err.message : 'ثبت هزینه تکرار رنگ مجاز نیست.');
                return;
              }
              setJournals((prev) => [dyeJournal, ...prev]);
              setDyeLots((prev) =>
                prev.map((d) =>
                  d.id === id ? { ...d, reworkCostIrr, wasteJournalDocNumber: docNum } : d
                )
              );
              appendAudit('ثبت هزینه تکرار رنگ', 'تولید و رنگرزی', `${targetLot.lotCode} · سند ${docNum}`);
              playAudioCue('success', audioEnabled);
              showToast(`سند هزینه تکرار رنگ ${docNum} ثبت شد.`, undoSnap);
            }}
            warehouseSlips={warehouseSlips}
            onAddWarehouseSlip={(slip) => {
              if (!assertCanMutate('edit_inventory')) return;
              let fifoApplied = false;
              const undoSnap: UndoPayload = {
                label: `صدور حواله ${slip.slipNumber}`,
                journals,
                invoices,
                cheques,
                inventory,
                movements,
                fifoLayers,
              };
              if (slip.linkedSku && slip.linkedQty && slip.linkedQty > 0) {
                const targetItem = inventory.find((it) => it.sku === slip.linkedSku);
                if (targetItem) {
                  const moveType = slip.slipType === 'برگه مرجوعی' ? 'ورود' : 'خروج';
                  let res: ReturnType<typeof applyManualInventoryMovementAndFifo>;
                  try {
                    res = applyManualInventoryMovementAndFifo({
                      item: targetItem,
                      type: moveType,
                      qty: slip.linkedQty,
                      unitCost: targetItem.fifoUnitCost,
                      referenceDoc: slip.slipNumber,
                      date: slip.date,
                      fifoLayers,
                      costingMethod: company.inventoryCostingMethod ?? 'fifo',
                      lockedPeriodUntilShamsi: company.lockedPeriodUntilShamsi,
                    });
                  } catch (err) {
                    playAudioCue('warning', audioEnabled);
                    showToast(err instanceof Error ? err.message : 'ثبت حرکت انبار حواله مجاز نیست.');
                    return;
                  }
                  setInventory((prev) =>
                    prev.map((it) => (it.id === targetItem.id ? res.updatedItem : it))
                  );
                  setFifoLayers(res.nextFifoLayers);
                  setMovements((prev) => [res.movement, ...prev]);
                  fifoApplied = true;
                }
              }
              setWarehouseSlips((prev) => [{ ...slip, fifoDeducted: fifoApplied }, ...prev]);
              appendAudit(
                'صدور حواله انبار',
                'انبار و لجستیک',
                `${slip.slipNumber} — ${slip.partyName}${fifoApplied ? ` (FIFO: ${slip.linkedSku})` : ''}`
              );
              playAudioCue('success', audioEnabled);
              showToast(
                fifoApplied
                  ? `حواله ${slip.slipNumber} صادر و موجودی FIFO به‌روزرسانی شد.`
                  : `حواله ${slip.slipNumber} صادر شد.`,
                fifoApplied ? undoSnap : undefined
              );
            }}
            onToggleSlipStatus={(id) => {
              if (!assertCanMutate('edit_inventory')) return;
              setWarehouseSlips((prev) =>
                prev.map((s) =>
                  s.id === id
                    ? { ...s, status: s.status === 'صادر شده' ? 'تحویل مشتری' : 'صادر شده' }
                    : s
                )
              );
            }}
            bomFormulas={bomFormulas}
            inventory={inventory}
            onAddBomFormula={(bom) => {
              if (!assertCanMutate('edit_inventory')) return;
              setBomFormulas((prev) => [bom, ...prev]);
              playAudioCue('success', audioEnabled);
              showToast(`فرمول ساخت «${bom.outputName}» ثبت شد.`);
            }}
            onExecuteBomProduction={({ formula, batches, targetWarehouse }) => {
              if (!assertCanMutate('edit_inventory')) return;
              const undoSnap: UndoPayload = {
                label: `تولید BOM ${formula.outputName}`,
                journals,
                invoices,
                cheques,
                inventory,
                movements,
                fifoLayers,
              };
              const docNum = generateNextDocNumber(journals);
              let res: ReturnType<typeof executeBomProductionRun>;
              try {
                res = executeBomProductionRun({
                  formula,
                  batches,
                  targetWarehouse,
                  inventory,
                  fifoLayers,
                  docNumber: docNum,
                  accountMapping: company.autoAccountMapping,
                  lockedPeriodUntilShamsi: company.lockedPeriodUntilShamsi,
                });
              } catch (err) {
                playAudioCue('warning', audioEnabled);
                showToast(err instanceof Error ? err.message : 'اجرای دستور تولید BOM مجاز نیست.');
                return;
              }
              setInventory(res.nextInventory);
              setFifoLayers(res.nextFifoLayers);
              setMovements((prev) => [...res.movements, ...prev]);
              const nextJ = [res.journal, ...journals];
              setJournals(nextJ);
              appendAudit(
                'اجرای دستور تولید BOM',
                'انبار و تولید',
                `${formula.outputName} (${toPersianDigits(batches)} بچ) · سند ${res.journal.docNumber}`
              );
              recordOfflineMutationAndBroadcast(
                'inventory',
                `تولید BOM ${formula.outputName}`,
                `${toPersianDigits(res.goodOutputQty)} کیلوگرم`,
                STORAGE_KEYS.inventory,
                res.nextInventory
              );
              playAudioCue('success', audioEnabled);
              showToast(
                `دستور تولید اجرا شد: ${toPersianDigits(res.goodOutputQty)} کیلوگرم محصول وارد انبار و سند ${res.journal.docNumber} صادر گردید.`,
                undoSnap
              );
            }}
            installments={installments}
            onAddInstallmentPlan={(plan) => {
              if (!assertCanMutate('manage_treasury')) return;
              setInstallments((prev) => [plan, ...prev]);
              playAudioCue('success', audioEnabled);
              showToast(`قرارداد اقساط ${plan.contractNumber} ثبت شد.`);
            }}
            onCollectInstallment={(id) => {
              if (!assertCanMutate('manage_treasury')) return;
              const targetPlan = installments.find((ins) => ins.id === id);
              if (!targetPlan || targetPlan.paidCount >= targetPlan.installmentsCount) return;
              const undoSnap: UndoPayload = {
                label: `وصول قسط ${targetPlan.contractNumber}`,
                journals,
                invoices,
                cheques,
              };
              const nextPaidCount = Math.min(targetPlan.installmentsCount, targetPlan.paidCount + 1);
              let instJournal: JournalEntry;
              try {
                instJournal = buildInstallmentReceiptJournal({
                  contractNumber: targetPlan.contractNumber,
                  customerName: targetPlan.customerName,
                  installmentAmountIrr: targetPlan.monthlyAmountIrr,
                  installmentIndex: nextPaidCount,
                  docNumber: generateNextDocNumber(journals),
                  accountMapping: company.autoAccountMapping,
                  lockedPeriodUntilShamsi: company.lockedPeriodUntilShamsi,
                });
              } catch (err) {
                playAudioCue('warning', audioEnabled);
                showToast(err instanceof Error ? err.message : 'ثبت سند وصول قسط مجاز نیست.');
                return;
              }
              setInstallments((prev) =>
                prev.map((ins) =>
                  ins.id === id ? { ...ins, paidCount: nextPaidCount } : ins
                )
              );
              setJournals((prev) => [instJournal, ...prev]);
              appendAudit(
                'وصول قسط فروش مشتری',
                'اقساط و خزانه',
                `${targetPlan.contractNumber} — قسط ${toPersianDigits(nextPaidCount)} · سند ${instJournal.docNumber}`
              );
              playAudioCue('success', audioEnabled);
              showToast(`قسط فروش مشتری وصول و سند دریافت ${instJournal.docNumber} ثبت شد.`, undoSnap);
            }}
            onPrintSampleInvoice={() => {
              if (invoices[0]) setPrintTarget({ invoice: invoices[0] });
            }}
            onNotify={showToast}
          />
        )}
        </Suspense>
        </motion.div>
        </AnimatePresence>
      </main>
        </div>
      </div>

      <FloatingBottomActions
        aiOpen={aiAssistantOpen}
        hideDesktopAiFab={false}
        onOpenAi={() => setAiAssistantOpen((v) => !v)}
        onOpenNewInvoice={() => {
          if (!assertCanMutate('issue_invoice')) {
            return;
          }
          setActiveTab('invoices');
          setInvoiceComposerTypeSignal('sale');
          setInvoiceComposerSignal((v) => v + 1);
        }}
        onOpenNewJournal={() => {
          if (!assertCanMutate('create_voucher')) {
            return;
          }
          setEditingJournal(null);
          setJournalPrefill(null);
          setNewJournalModalOpen(true);
        }}
        onOpenParties={() => setActiveTab('parties')}
        onOpenQuickCashflow={() => {
          if (!assertCanMutate('manage_treasury')) return;
          openQuickCashflow('receipt_from_party');
        }}
      />

      {/* Modals & Drawers */}
      <Suspense
        fallback={
          aiAssistantOpen ? (
            <div className="fixed bottom-5 end-5 z-[90] px-4 py-2.5 rounded-full bg-slate-900/90 text-white text-[12px] font-semibold shadow-xl backdrop-blur-md no-print">
              در حال باز کردن دستیار هوشمند...
            </div>
          ) : null
        }
      >
      <AnimatePresence>
      {aiAssistantOpen && (
      <AiAssistantModal
        key="ai-assistant-modal"
        open={aiAssistantOpen}
        onClose={() => {
          setAiAssistantOpen(false);
          setVoiceLaunchRequest(null);
        }}
        launchContext={voiceLaunchRequest}
        journals={journals}
        invoices={invoices}
        inventory={inventory}
        cheques={cheques}
        parties={parties}
        currencies={currencies}
        currencyUnit={userPrefs.currencyUnit}
        employees={employees}
        assets={assets}
        accounts={accounts}
        company={company}
        currentRole={role}
        models={aiModels}
        selectedModelId={selectedModelId}
        ensembleEnabled={Boolean(userPrefs.aiEnsembleEnabled)}
        voiceOutputEnabled={Boolean(userPrefs.aiVoiceOutput)}
        onSelectModel={(id) => {
          setUserPrefs((prev) => ({ ...prev, selectedLocalModelId: id }));
          showToast('مدل بومی فعال هوش مصنوعی تغییر یافت.');
        }}
        onToggleModel={(id) =>
          setAiModels((prev) => prev.map((m) => (m.id === id ? { ...m, enabled: !m.enabled } : m)))
        }
        onUpdateModelWeight={(id, weight) =>
          setAiModels((prev) => prev.map((m) => (m.id === id ? { ...m, weight } : m)))
        }
        onInstallModel={(model) => {
          setAiModels((prev) =>
            prev.some((m) => m.id === model.id) ? prev : [...prev, model]
          );
          playAudioCue('success', audioEnabled);
          showToast(`مدل بومی «${model.name}» با موفقیت نصب و اضافه شد.`);
        }}
        onToggleEnsemble={(enabled) =>
          setUserPrefs((prev) => ({ ...prev, aiEnsembleEnabled: enabled }))
        }
        onToggleVoiceOutput={(enabled) =>
          setUserPrefs((prev) => ({ ...prev, aiVoiceOutput: enabled }))
        }
        onOpenTimeMachine={() => {
          setAiAssistantOpen(false);
          setTimeMachineOpen(true);
        }}
        onNavigateTab={handleSelectTab}
        onFinalizeAllDrafts={handleFinalizeAllDrafts}
        onCreateInvoiceFromAi={(inv) => {
          issueInvoiceWithAccounting(
            inv,
            `فاکتور ${inv.invoiceNumber} از طریق دستیار هوشمند ثبت و سند FIFO صادر شد.`
          );
        }}
        onAddChequeFromAi={(chk) => {
          if (!assertCanMutate('manage_treasury')) return;
          if (!isValidShamsiDate(chk.dueDate)) {
            playAudioCue('warning', audioEnabled);
            showToast('تاریخ سررسید چک استخراج‌شده معتبر نیست؛ لطفاً تاریخ را اصلاح کنید.');
            return;
          }
          if (!Number.isFinite(chk.amount) || chk.amount <= 0) {
            playAudioCue('warning', audioEnabled);
            showToast('مبلغ چک باید بزرگ‌تر از صفر باشد.');
            return;
          }
          let sayadiId: string | undefined;
          try {
            sayadiId = normalizeAndValidateSayadiId(chk.sayadiId);
          } catch (err) {
            playAudioCue('warning', audioEnabled);
            showToast(err instanceof Error ? err.message : 'شناسه صیادی ۱۶ رقمی معتبر نیست.');
            return;
          }
          const normalizedCheque = { ...chk, sayadiId };
          setCheques((prev) => [normalizedCheque, ...prev]);
          appendAudit('ثبت چک از اسکنر هوشمند', 'خزانه و چک‌ها', `${normalizedCheque.chequeNumber} - ${normalizedCheque.party}`);
          playAudioCue('success', audioEnabled);
          showToast(`چک ${normalizedCheque.chequeNumber} از اسکنر هوشمند ثبت شد.`);
        }}
        onAddPartyFromAi={(party) => {
          if (!assertCanMutate('manage_parties')) return;
          setParties((prev) => [party, ...prev]);
          appendAudit('تعریف طرف‌حساب از کارت ویزیت', 'طرف‌حساب‌ها', `${party.code} - ${party.name}`);
          playAudioCue('success', audioEnabled);
          showToast(`طرف‌حساب «${party.name}» از کارت ویزیت ثبت شد.`);
        }}
        onCreateJournalFromAi={(entry) => {
          if (!assertCanMutate('create_voucher')) {
            return;
          }
          const validation = validateJournalForPosting({
            entry,
            accounts,
            lockedPeriodUntilShamsi: company.lockedPeriodUntilShamsi,
            requirePartyDimensions: Boolean(company.requirePartyDimensions),
          });
          if (!validation.valid) {
            playAudioCue('warning', audioEnabled);
            showToast(validation.errors[0]);
            return;
          }
          const nextJ = [entry, ...journals];
          setJournals(nextJ);
          appendAudit('ثبت سند با دستیار هوشمند', 'دستیار هوشمند', `${entry.docNumber} - ${entry.description}`);
          recordOfflineMutationAndBroadcast(
            'journals',
            `ثبت سند ${entry.docNumber}`,
            entry.description,
            STORAGE_KEYS.journals,
            nextJ
          );
          playAudioCue('success', audioEnabled);
          showToast(`سند ${entry.docNumber} توسط دستیار هوشمند ثبت شد.`);
        }}
        onExecuteAiCommand={handleExecuteAiCommands}
        onNotify={showToast}
        fiscalYear={company.fiscalYear}
      />
      )}
      </AnimatePresence>
      </Suspense>

      <Suspense fallback={null}>
      <AnimatePresence>
      {quickSearchOpen && (
      <QuickSearchModal
        key="quick-search-modal"
        open={quickSearchOpen}
        onClose={() => setQuickSearchOpen(false)}
        journals={journals}
        invoices={invoices}
        inventory={inventory}
        currencyUnit={userPrefs.currencyUnit}
        onJumpTab={handleSelectTab}
        onSelectInvoice={(inv) => {
          setActiveTab('invoices');
          setPrintTarget({ invoice: inv });
        }}
      />
      )}

      {selectedAccount && (
      <AccountDrawer
        key="account-drawer"
        account={selectedAccount}
        journals={journals}
        currencyUnit={userPrefs.currencyUnit}
        onClose={() => setSelectedAccount(null)}
      />
      )}

      {newJournalModalOpen && (
      <NewJournalModal
        key="new-journal-modal"
        open={newJournalModalOpen}
        prefill={journalPrefill}
        editJournal={editingJournal}
        existingJournals={journals}
        accounts={accounts}
        parties={parties}
        nextSeq={journals.length + 1}
        fiscalYear={company.fiscalYear}
        onClose={() => {
          setNewJournalModalOpen(false);
          setEditingJournal(null);
        }}
        onCreate={(entry) => {
          if (!assertCanMutate('create_voucher')) {
            return;
          }
          const validation = validateJournalForPosting({
            entry,
            accounts,
            lockedPeriodUntilShamsi: company.lockedPeriodUntilShamsi,
            requirePartyDimensions: Boolean(company.requirePartyDimensions),
          });
          if (!validation.valid) {
            playAudioCue('warning', audioEnabled);
            showToast(validation.errors[0]);
            return;
          }
          const nextJ = [entry, ...journals];
          setJournals(nextJ);
          appendAudit('ثبت سند جدید', 'اسناد', `${entry.docNumber}: ${entry.description}`, {
            entityRef: entry.docNumber,
          });
          recordOfflineMutationAndBroadcast(
            'journals',
            `ثبت سند ${entry.docNumber}`,
            entry.description,
            STORAGE_KEYS.journals,
            nextJ
          );
          playAudioCue('success', audioEnabled);
          showToast(`سند ${entry.docNumber} ثبت شد.`);
        }}
        onUpdate={handleUpdateJournal}
      />
      )}

      {reconcileOpen && (
      <BankReconcileModal
        key="bank-reconcile-modal"
        open={reconcileOpen}
        transactions={bankTxs}
        journals={journals}
        cheques={cheques}
        currencyUnit={userPrefs.currencyUnit}
        defaultBankAccountCode={company.autoAccountMapping?.bank || '10201'}
        onReconcile={(id, matchedDocNumber, autoAdjustmentKind, bankAccountCode) => {
          if (!assertCanMutate('manage_treasury')) return;
          const tx = bankTxs.find((b) => b.id === id);
          if (!tx) return;
          const undoSnap: UndoPayload = { label: 'تطبیق تراکنش بانکی', journals, invoices, cheques };
          if (autoAdjustmentKind === 'bank_fee' || autoAdjustmentKind === 'unmatched_clearing') {
            let adj: JournalEntry;
            try {
              adj = buildBankReconciliationAdjustmentJournal({
                tx,
                adjustmentKind: autoAdjustmentKind,
                docNumber: generateNextDocNumber(journals),
                bankAccountCode,
                accountMapping: company.autoAccountMapping,
                accounts,
                lockedPeriodUntilShamsi: company.lockedPeriodUntilShamsi,
              });
            } catch (err) {
              playAudioCue('warning', audioEnabled);
              showToast(err instanceof Error ? err.message : 'ثبت سند تعدیل بانکی مجاز نیست.');
              return;
            }
            setJournals((prev) => [adj, ...prev]);
            setBankTxs((prev) =>
              prev.map((bt) =>
                bt.id === id ? { ...bt, reconciled: true, matchedDocNumber: adj.docNumber } : bt
              )
            );
            appendAudit(
              autoAdjustmentKind === 'bank_fee' ? 'ثبت سند کارمزد بانکی' : 'تسویه مغایرت بانکی',
              'خزانه و تطبیق',
              `${tx.bankName} · سند ${adj.docNumber}`
            );
            playAudioCue('success', audioEnabled);
            showToast(`سند تعدیل ${adj.docNumber} صادر و تراکنش بانکی تطبیق داده شد.`, undoSnap);
            return;
          }
          const resolvedRef = matchedDocNumber || `MATCH-${id.slice(-4).toUpperCase()}`;
          setBankTxs((prev) =>
            prev.map((bt) =>
              bt.id === id ? { ...bt, reconciled: true, matchedDocNumber: resolvedRef } : bt
            )
          );
          appendAudit('تطبیق تراکنش بانکی', 'خزانه و تطبیق', `${tx.bankName} ← ${resolvedRef}`);
          playAudioCue('success', audioEnabled);
          showToast(`تراکنش بانکی با مرجع ${resolvedRef} تطبیق داده شد.`);
        }}
        onBatchReconcile={(pairs) => {
          if (!assertCanMutate('manage_treasury')) return;
          if (pairs.length === 0) return;
          const refById = new Map(pairs.map((p) => [p.id, p.matchedDocNumber]));
          setBankTxs((prev) =>
            prev.map((bt) =>
              refById.has(bt.id)
                ? { ...bt, reconciled: true, matchedDocNumber: refById.get(bt.id) }
                : bt
            )
          );
          appendAudit(
            'تطبیق هوشمند گروهی بانک',
            'خزانه و تطبیق',
            `${toPersianDigits(pairs.length)} تراکنش به‌صورت خودکار تطبیق داده شد.`
          );
          playAudioCue('success', audioEnabled);
          showToast(`${toPersianDigits(pairs.length)} تراکنش بانکی با موفقیت تطبیق گروهی شد.`);
        }}
        onImportBankTxs={(txs) => {
          if (!assertCanMutate('manage_treasury')) return;
          if (txs.length === 0) return;
          setBankTxs((prev) => [...txs, ...prev]);
          appendAudit(
            'ورود صورتحساب بانکی CSV/Excel',
            'خزانه و تطبیق',
            `${toPersianDigits(txs.length)} ردیف تراکنش وارد شد.`
          );
          playAudioCue('success', audioEnabled);
          showToast(`${toPersianDigits(txs.length)} تراکنش بانکی از فایل وارد شد.`);
        }}
        onAddBankTx={(tx) => {
          if (!assertCanMutate('manage_treasury')) return;
          setBankTxs((prev) => [tx, ...prev]);
          playAudioCue('success', audioEnabled);
          showToast('تراکنش بانکی دستی به جدول تطبیق اضافه شد.');
        }}
        onClose={() => setReconcileOpen(false)}
      />
      )}

      {auditLogOpen && <AuditLogModal key="audit-log-modal" open={auditLogOpen} logs={auditLogs} onClose={() => setAuditLogOpen(false)} />}

      {calculatorOpen && <CalculatorModal key="calculator-modal" open={calculatorOpen} onClose={() => setCalculatorOpen(false)} />}

      {timeMachineOpen && (
      <TimeMachineModal
        key="time-machine-modal"
        open={timeMachineOpen}
        snapshots={snapshots}
        currentJournalsCount={journals.length}
        currentInvoicesCount={invoices.length}
        onCreateSnapshot={handleCreateSnapshot}
        onRestoreSnapshot={handleRestoreSnapshot}
        onRestoreAutoSnapshot={handleImportBackup}
        onDeleteSnapshot={handleDeleteSnapshot}
        onClose={() => setTimeMachineOpen(false)}
      />
      )}

      {systemHealthOpen && (
      <SystemHealthModal
        key="system-health-modal"
        open={systemHealthOpen}
        onClose={() => setSystemHealthOpen(false)}
        onNotify={showToast}
      />
      )}

      {shortcutHelpOpen && (
      <ShortcutHelpModal
        key="shortcut-help-modal"
        open={shortcutHelpOpen}
        onClose={() => setShortcutHelpOpen(false)}
        onRunShortcutAction={handleRunShortcutAction}
      />
      )}

      {actionPaletteOpen && (
      <AccountingActionPaletteModal
        key="action-palette-modal"
        open={actionPaletteOpen}
        onClose={() => setActionPaletteOpen(false)}
        onExecuteAction={(entry) => handleRunShortcutAction(entry.actionId)}
      />
      )}

      {offlineGuideOpen && (
      <OfflineSmartGuideDrawer
        key="offline-guide-drawer"
        open={offlineGuideOpen}
        isOnline={isOnline}
        offlineVaultProtected={Boolean(userPrefs.offlineVaultProtected)}
        pendingQueueCount={
          offlineQueue.filter((q) => q.status === 'pending' || q.status === 'conflict').length
        }
        onOpenQueueMonitor={() => setOfflineQueueOpen(true)}
        onOpenBackupSettings={() => {
          setSettingsInitialTab('backup');
          setSettingsModalOpen(true);
        }}
        onOpenHealthMonitor={() => setSystemHealthOpen(true)}
        onClose={() => setOfflineGuideOpen(false)}
      />
      )}

      {offlineQueueOpen && (
      <OfflineQueueMonitorDrawer
        key="offline-queue-drawer"
        open={offlineQueueOpen}
        items={offlineQueue}
        onRetryAll={() => {
          setOfflineQueue((prev) =>
            prev.map((q) => (q.status === 'pending' ? { ...q, status: 'synced' } : q))
          );
          playAudioCue('success', audioEnabled);
          showToast('تمامی اقلام در صف آفلاین همگام‌سازی شدند.');
        }}
        onClearSynced={() => {
          setOfflineQueue((prev) => prev.filter((q) => q.status !== 'synced'));
          showToast('موارد همگام‌شده از صف پاکسازی شد.');
        }}
        onResolveConflict={(item) => setConflictItemTarget(item)}
        onClose={() => setOfflineQueueOpen(false)}
      />
      )}

      {conflictItemTarget && (
      <SyncConflictResolutionModal
        key="sync-conflict-modal"
        item={conflictItemTarget}
        onResolve={(id, resolution) => {
          setOfflineQueue((prev) => resolveOfflineConflict(prev, id, resolution));
          setConflictItemTarget(null);
          appendAudit('رفع تداخل همگام‌سازی آفلاین', 'P2P / آفلاین', `آیتم ${id} (${resolution})`);
          playAudioCue('success', audioEnabled);
          showToast('تداخل نسخه برطرف و وضعیت به همگام‌شده تغییر یافت.');
        }}
        onClose={() => setConflictItemTarget(null)}
      />
      )}

      {onboardingOpen && (
      <OnboardingTourModal
        key="onboarding-tour-modal"
        open={onboardingOpen}
        onNavigateTab={handleSelectTab}
        onClose={() => setOnboardingOpen(false)}
      />
      )}

      {mobileQuickEntryOpen && (
      <MobileQuickEntryModal
        key="mobile-quick-entry-modal"
        open={mobileQuickEntryOpen}
        currencyUnit={userPrefs.currencyUnit}
        fiscalYear={company.fiscalYear}
        inventory={inventory}
        onQuickCreateInvoice={(inv) =>
          issueInvoiceWithAccounting(
            inv,
            `فروش سریع ${inv.invoiceNumber} ثبت، موجودی FIFO کسر و سند صادر شد.`
          )
        }
        onQuickCreateJournal={(entry) => {
          if (!assertCanMutate('create_voucher')) return;
          const validation = validateJournalForPosting({
            entry,
            accounts,
            lockedPeriodUntilShamsi: company.lockedPeriodUntilShamsi,
            requirePartyDimensions: Boolean(company.requirePartyDimensions),
          });
          if (!validation.valid) {
            playAudioCue('warning', audioEnabled);
            showToast(validation.errors[0]);
            return;
          }
          setJournals((prev) => [entry, ...prev]);
          appendAudit('ثبت سند سریع', 'اسناد', `${entry.docNumber}: ${entry.description}`);
          playAudioCue('success', audioEnabled);
          showToast(`سند سریع ${entry.docNumber} ثبت شد.`);
        }}
        onQuickCreateCheque={(chk) => {
          if (!assertCanMutate('manage_treasury')) return;
          const effectiveDate = chk.issueDate || chk.dueDate || getTodayShamsi();
          if (!isValidShamsiDate(chk.dueDate)) {
            playAudioCue('warning', audioEnabled);
            showToast('تاریخ سررسید چک از نظر تقویم شمسی معتبر نیست.');
            return;
          }
          if (isDateInLockedPeriod(effectiveDate, company.lockedPeriodUntilShamsi)) {
            playAudioCue('warning', audioEnabled);
            showToast(`ثبت چک در دوره مالی قفل‌شده (تا ${company.lockedPeriodUntilShamsi}) مجاز نیست.`);
            return;
          }
          if (!Number.isFinite(chk.amount) || chk.amount <= 0) {
            playAudioCue('warning', audioEnabled);
            showToast('مبلغ چک باید بزرگ‌تر از صفر باشد.');
            return;
          }
          let normalizedSayadi: string | undefined;
          try {
            normalizedSayadi = normalizeAndValidateSayadiId(chk.sayadiId);
          } catch (err) {
            playAudioCue('warning', audioEnabled);
            showToast(err instanceof Error ? err.message : 'شناسه صیادی ۱۶ رقمی معتبر نیست.');
            return;
          }
          const validatedCheque = { ...chk, sayadiId: normalizedSayadi };
          setCheques((prev) => [validatedCheque, ...prev]);
          appendAudit('ثبت چک سریع', 'خزانه و چک‌ها', `${validatedCheque.chequeNumber} - ${validatedCheque.party}`);
          playAudioCue('success', audioEnabled);
          showToast(`چک ${validatedCheque.chequeNumber} ثبت شد.`);
        }}
        onQuickCreateSlip={({ sku, qty, partyName, driverName }) => {
          if (!assertCanMutate('edit_inventory')) return;
          const targetItem = inventory.find((it) => it.sku === sku);
          const slipNum = `SLP-${company.fiscalYear}-${301 + warehouseSlips.length}`;
          if (targetItem) {
            let res: ReturnType<typeof applyManualInventoryMovementAndFifo>;
            try {
              res = applyManualInventoryMovementAndFifo({
                item: targetItem,
                type: 'خروج',
                qty,
                unitCost: targetItem.fifoUnitCost,
                referenceDoc: slipNum,
                fifoLayers,
                costingMethod: company.inventoryCostingMethod ?? 'fifo',
                lockedPeriodUntilShamsi: company.lockedPeriodUntilShamsi,
              });
            } catch (err) {
              playAudioCue('warning', audioEnabled);
              showToast(err instanceof Error ? err.message : 'ثبت حواله خروج انجام نشد.');
              return;
            }
            setInventory((prev) =>
              prev.map((it) => (it.id === targetItem.id ? res.updatedItem : it))
            );
            setFifoLayers(res.nextFifoLayers);
            setMovements((prev) => [res.movement, ...prev]);
          }
          setWarehouseSlips((prev) => [
            {
              id: `slp-mq-${Date.now()}`,
              slipNumber: slipNum,
              date: getTodayShamsi(),
              slipType: 'حواله خروج',
              partyName,
              warehouse: targetItem?.warehouse ?? 'انبار مرکزی FIFO',
              totalWeightKg: qty,
              driverName,
              status: 'صادر شده',
              linkedSku: targetItem?.sku,
              linkedQty: qty,
              unitCostIrr: targetItem?.fifoUnitCost,
              fifoDeducted: Boolean(targetItem),
            },
            ...prev,
          ]);
          playAudioCue('success', audioEnabled);
          showToast(`حواله خروج ${slipNum} ثبت و موجودی FIFO کسر شد.`);
        }}
        onClose={() => setMobileQuickEntryOpen(false)}
        onNotify={showToast}
      />
      )}

      {settingsModalOpen && (
      <SettingsModal
        key={settingsInitialTab + String(settingsModalOpen)}
        open={settingsModalOpen}
        initialTab={settingsInitialTab}
        themeMode={themeMode}
        onChangeThemeMode={(mode) => {
          setThemeMode(mode);
          playAudioCue('click', audioEnabled);
        }}
        role={role}
        onChangeRole={requestChangeRole}
        operators={operators}
        onAddOperator={(op) => {
          if (!assertCanMutate('manage_settings', { allowUninitialized: true })) return;
          setOperators((prev) => [op, ...prev]);
          appendAudit('تعریف کاربر RBAC جدید', 'تنظیمات', `${op.fullName} (${op.role})`);
          playAudioCue('success', audioEnabled);
        }}
        onSwitchOperator={requestSwitchOperator}
        onToggleOperatorActive={(id) => {
          if (!assertCanMutate('manage_settings', { allowUninitialized: true })) return;
          setOperators((prev) => prev.map((o) => (o.id === id ? { ...o, active: !o.active } : o)));
        }}
        onUpdateOperatorPin={(id, pinHash) => {
          if (!assertCanMutate('manage_settings', { allowUninitialized: true })) return;
          setOperators((prev) => prev.map((o) => (o.id === id ? { ...o, pinHash } : o)));
          appendAudit('به‌روزرسانی رمز PIN اپراتور', 'تنظیمات', pinHash ? 'تعیین / تغییر رمز PIN اختصاصی' : 'حذف رمز PIN اختصاصی');
          playAudioCue('success', audioEnabled);
        }}
        userPrefs={userPrefs}
        onUpdateUserPrefs={setUserPrefs}
        company={company}
        onUpdateCompany={(next) => {
          if (!assertCanMutate('manage_settings')) return;
          setCompany(next);
        }}
        companies={companies}
        activeCompanyId={activeCompanyId}
        onSwitchOrCreateCompany={handleSwitchOrCreateCompany}
        invoiceSettings={invoiceSettings}
        onUpdateInvoiceSettings={(next) => {
          if (!assertCanMutate('manage_settings')) return;
          setInvoiceSettings(next);
        }}
        snapshots={snapshots}
        onCreateSnapshot={handleCreateSnapshot}
        onRestoreSnapshot={handleRestoreSnapshot}
        onDeleteSnapshot={handleDeleteSnapshot}
        onImportBackup={handleImportBackup}
        onSelectiveReset={handleSelectiveReset}
        onResetDemo={handleResetDemo}
        onOpenFreshStoreWizard={() => setFreshStoreWizardOpen(true)}
        compactHeaderNav={compactHeaderNav}
        onToggleCompactHeaderNav={() => setCompactHeaderNav((v) => !v)}
        onSyncRelayNow={runMeshRelaySyncRound}
        parties={parties}
        inventory={inventory}
        accounts={accounts}
        onEmitOpeningJournal={(j) => {
          if (!assertCanMutate('finalize_voucher')) return;
          const validation = validateJournalForPosting({
            entry: j,
            accounts,
            lockedPeriodUntilShamsi: company.lockedPeriodUntilShamsi,
            requirePartyDimensions: Boolean(company.requirePartyDimensions),
          });
          if (!validation.valid) {
            playAudioCue('warning', audioEnabled);
            showToast(validation.errors[0]);
            return;
          }
          const docNumber = generateNextDocNumber(journals);
          const entry = { ...j, docNumber };
          setJournals((prev) => [entry, ...prev]);
          appendAudit('صدور سند افتتاحیه یکپارچه', 'حسابداری', `${docNumber} · ${entry.debit.toLocaleString('en-US')} ریال`);
          playAudioCue('success', audioEnabled);
        }}
        onClose={() => setSettingsModalOpen(false)}
        onNotify={showToast}
      />
      )}

      {printTarget && (
      <PrintPreviewModal
        key="print-preview-modal"
        invoice={printTarget?.invoice}
        journal={printTarget?.journal}
        company={company}
        invoiceSettings={invoiceSettings}
        currencyUnit={userPrefs.currencyUnit}
        initialPaperSize={printTarget?.initialPaperSize}
        onClose={() => setPrintTarget(null)}
        onOpenSendToCustomer={(inv) => {
          setPrintTarget(null);
          setSendCustomerInvoice(inv);
        }}
        onNotify={showToast}
      />
      )}

      {sendCustomerInvoice && (
      <SendToCustomerModal
        key="send-customer-modal"
        invoice={sendCustomerInvoice}
        company={company}
        invoiceSettings={invoiceSettings}
        currencyUnit={userPrefs.currencyUnit}
        onClose={() => setSendCustomerInvoice(null)}
        onMarkSent={(invoiceId, channelLabel) => {
          if (!assertCanMutate('issue_invoice')) return;
          setInvoices((prev) =>
            prev.map((inv) =>
              inv.id === invoiceId
                ? {
                    ...inv,
                    status: inv.status === 'پیش‌نویس' ? 'ارسال شده' : inv.status,
                    sentAt: getTodayShamsi(),
                    sentVia: channelLabel,
                  }
                : inv
            )
          );
          appendAudit('ارسال فاکتور به مشتری', 'فاکتورها', `فاکتور از طریق ${channelLabel} ارسال شد.`);
          playAudioCue('success', audioEnabled);
        }}
        onNotify={showToast}
      />
      )}

      {encryptedBackupModalOpen && (
      <EncryptedBackupModal
        key="encrypted-backup-modal"
        open={encryptedBackupModalOpen}
        onClose={() => setEncryptedBackupModalOpen(false)}
        companyName={company.companyName}
        fiscalYear={company.fiscalYear}
        journalsCount={journals.length}
        invoicesCount={invoices.length}
        inventoryCount={inventory.length}
        partiesCount={parties.length}
        onImportBackup={handleImportBackup}
        onNotify={showToast}
      />
      )}

      {quickCashflowOpen && (
      <QuickCashflowModal
        key="quick-cashflow-modal"
        open={quickCashflowOpen}
        initialKind={quickCashflowInitialKind}
        currencyUnit={userPrefs.currencyUnit}
        fiscalYear={company.fiscalYear}
        parties={parties}
        invoices={invoices}
        onClose={() => setQuickCashflowOpen(false)}
        onSubmit={submitSimpleCashflow}
      />
      )}

      {freshStoreWizardOpen && (
      <FreshStoreWizardModal
        key="fresh-store-wizard-modal"
        open={freshStoreWizardOpen}
        workspaceMode={workspaceMode}
        company={company}
        currencyUnit={userPrefs.currencyUnit}
        inventory={inventory}
        parties={parties}
        onClose={() => {
          if (workspaceMode !== 'uninitialized') {
            setFreshStoreWizardOpen(false);
          }
        }}
        onApplyFreshStore={applyFreshStoreSetup}
        onActivateDemoMode={handleActivateDemoMode}
      />
      )}

      {pinPrompt && (
      <PinVerifyModal
        key="pin-verify-modal"
        open={Boolean(pinPrompt)}
        title={
          pinPrompt.kind === 'role'
            ? `تایید تغییر نقش به «${USER_ROLE_LABELS[pinPrompt.nextRole]}»`
            : `ورود به اپراتور «${pinPrompt.op.fullName}»`
        }
        description={
          pinPrompt.kind === 'role'
            ? 'برای تغییر سطح دسترسی سیستم، رمز PIN مدیر یا رمز ورود دستگاه را وارد کنید.'
            : pinPrompt.op.pinHash
              ? 'رمز PIN اختصاصی این اپراتور را وارد کنید.'
              : 'این اپراتور رمز اختصاصی ندارد؛ رمز ورود دستگاه مدیر را وارد کنید.'
        }
        submitting={pinPromptBusy}
        errorFa={pinPromptError}
        onCancel={() => {
          setPinPrompt(null);
          setPinPromptError(null);
        }}
        onConfirm={async (enteredPin) => {
          if (!pinPrompt) return;
          setPinPromptBusy(true);
          setPinPromptError(null);
          try {
            const res =
              pinPrompt.kind === 'role'
                ? await handleChangeRole(pinPrompt.nextRole, enteredPin)
                : await handleSwitchOperator(pinPrompt.op, enteredPin);
            if (!res.ok) {
              setPinPromptError(res.errorFa ?? 'رمز واردشده صحیح نیست.');
              return;
            }
            setPinPrompt(null);
            setPinPromptError(null);
          } finally {
            setPinPromptBusy(false);
          }
        }}
      />
      )}

      {cloudConflictModalOpen && cloudConflicts.length > 0 && (
        <CloudConflictModal
          key="cloud-conflict-modal"
          conflicts={cloudConflicts}
          busyKey={cloudConflictBusyKey}
          onResolveOne={(conflict, resolution) =>
            void handleResolveGlobalCloudConflict(conflict, resolution)
          }
          onResolveAll={(resolution) => void handleResolveAllGlobalCloudConflicts(resolution)}
          onClose={() => setCloudConflictModalOpen(false)}
        />
      )}

      {customizeStudioOpen && (
        <CustomizationStudioDrawer
          key="customize-studio-drawer"
          open={customizeStudioOpen}
          onClose={() => setCustomizeStudioOpen(false)}
          themeMode={themeMode}
          onChangeThemeMode={setThemeMode}
          userPrefs={userPrefs}
          onUpdateUserPrefs={setUserPrefs}
          navLayoutMode={navLayoutMode}
          onChangeNavLayoutMode={(mode) => {
            if (navLayoutMode !== mode) toggleNavLayoutMode();
          }}
          fullWidthMode={fullWidthMode}
          onToggleFullWidthMode={toggleFullWidthMode}
          fontScale={fontScale}
          onChangeFontScale={setFontScale}
          highContrast={highContrast}
          onToggleHighContrast={() => setHighContrast((v) => !v)}
          onOpenAiCustomize={() => {
            setCustomizeStudioOpen(false);
            setAiAssistantOpen(true);
          }}
          onOpenSpotlightTour={() => setSpotlightTourOpen(true)}
          onApplyWorkspacePreset={(preset: WorkspacePresetDef) => {
            const current = loadUiLayoutPrefs();
            saveUiLayoutPrefs({
              ...current,
              ...preset.layout,
              hiddenNavTabs: current.hiddenNavTabs,
              autoDayNight: false,
            });
            setThemeMode(preset.themeMode);
            setUserPrefs((prev) => ({ ...prev, tableDensity: preset.density }));
            if (navLayoutMode !== preset.navLayout) toggleNavLayoutMode();
            playAudioCue('settle', audioEnabled);
            showToast(`پروفایل کاری «${preset.label}» فعال شد.`);
          }}
          onNotify={showToast}
        />
      )}

      </AnimatePresence>
      </Suspense>

      {showFloatingDock && (
        <SmartFloatingDock
          onQuickInvoice={() => {
            handleSelectTab('invoices');
            setInvoiceComposerTypeSignal('sale');
            setInvoiceComposerSignal((s) => s + 1);
          }}
          onQuickCashflow={() => setQuickCashflowOpen(true)}
          onNewJournal={() => setNewJournalModalOpen(true)}
          onQuickSearch={() => {
            recordUserBehaviorEvent('search_action');
            setQuickSearchOpen(true);
          }}
          onOpenCalculator={() => setCalculatorOpen((v) => !v)}
          onOpenAi={() => setAiAssistantOpen((v) => !v)}
          onOpenCustomizeStudio={() => {
            recordUserBehaviorEvent('customize_ui');
            setCustomizeStudioOpen(true);
          }}
        />
      )}
      <SpotlightTourOverlay
        open={spotlightTourOpen}
        onClose={() => setSpotlightTourOpen(false)}
      />
      <MobileSwipeBackGesture />
      <KeyboardChordHintBar />
      <ActionReceiptCard
        receipt={actionReceipt}
        onClose={() => setActionReceipt(null)}
      />

      <AnimatePresence>
      {toastMsg && (
        <motion.div
          key={toastMsg}
          role="status"
          aria-live="polite"
          initial={motionLevel !== 'off' ? { opacity: 0, y: 16, scale: 0.96 } : false}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={motionLevel !== 'off' ? { opacity: 0, y: 10, scale: 0.96 } : undefined}
          transition={BH_SPRING}
          className="fixed top-[calc(4.4rem+env(safe-area-inset-top,0px))] md:top-auto md:bottom-20 end-3 sm:end-5 z-[95] max-w-[calc(100vw-1.5rem)] px-3.5 sm:px-4 py-2 rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-[12px] font-semibold shadow-xl no-print flex items-center gap-2.5"
        >
          <span className="leading-relaxed">{toastMsg}</span>
          {lastUndo && (
            <motion.button
              type="button"
              whileHover={motionLevel !== 'off' ? { scale: 1.03 } : undefined}
              whileTap={motionLevel !== 'off' ? { scale: 0.95 } : undefined}
              transition={BH_TRANSITION_FAST}
              onClick={handlePerformUndo}
              className="min-h-[32px] px-2.5 py-0.5 rounded-lg bg-amber-400 text-slate-950 font-bold text-[11px] cursor-pointer hover:bg-amber-300 whitespace-nowrap"
            >
              بازگردانی (Undo)
            </motion.button>
          )}
          <motion.button
            type="button"
            whileHover={motionLevel !== 'off' ? { scale: 1.08 } : undefined}
            whileTap={motionLevel !== 'off' ? { scale: 0.9 } : undefined}
            transition={BH_TRANSITION_FAST}
            onClick={dismissToast}
            aria-label="بستن اعلان"
            className="w-7 h-7 rounded-lg inline-flex items-center justify-center opacity-75 hover:opacity-100 hover:bg-white/10 dark:hover:bg-slate-900/10 cursor-pointer shrink-0"
          >
            <span className="text-[14px] leading-none">×</span>
          </motion.button>
        </motion.div>
      )}
      </AnimatePresence>
      <OfflineIndicator />
    </div>
    </MotionConfig>
  );
}

