import { lazy } from 'react';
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
} from '../prefetchRegistry';

// Lazy-loaded workspaces
export const LedgerWorkspace = lazy(loadLedgerWorkspace);
export const InvoicesWorkspace = lazy(loadInvoicesWorkspace);
export const InventoryWorkspace = lazy(loadInventoryWorkspace);
export const AssetsWorkspace = lazy(loadAssetsWorkspace);
export const PartiesWorkspace = lazy(loadPartiesWorkspace);
export const ReportsWorkspace = lazy(loadReportsWorkspace);
export const ExtraModulesWorkspace = lazy(loadExtraModulesWorkspace);
export const OperationsWorkspaces = lazy(loadOperationsWorkspaces);
export const EnterpriseSuiteWorkspace = lazy(loadEnterpriseSuiteWorkspace);

// Lazy-loaded modals & drawers
export const AiAssistantModal = lazy(loadAiAssistantModal);
export const EncryptedBackupModal = lazy(loadEncryptedBackupModal);
export const QuickCashflowModal = lazy(loadQuickCashflowModal);
export const FreshStoreWizardModal = lazy(loadFreshStoreWizardModal);
export const SettingsModal = lazy(loadSettingsModal);
export const PrintPreviewModal = lazy(loadPrintPreviewModal);
export const SendToCustomerModal = lazy(loadSendToCustomerModal);
export const CloudConflictModal = lazy(loadCloudConflictModal);
export const CustomizationStudioDrawer = lazy(loadCustomizationStudioDrawer);
export const LiveRatesTickerRibbon = lazy(loadLiveRatesTickerRibbon);

export const AccountDrawer = lazy(() =>
  loadGlobalModals().then((m) => ({ default: m.AccountDrawer }))
);
export const AuditLogModal = lazy(() =>
  loadGlobalModals().then((m) => ({ default: m.AuditLogModal }))
);
export const BankReconcileModal = lazy(() =>
  loadGlobalModals().then((m) => ({ default: m.BankReconcileModal }))
);
export const CalculatorModal = lazy(() =>
  loadGlobalModals().then((m) => ({ default: m.CalculatorModal }))
);
export const NewJournalModal = lazy(() =>
  loadGlobalModals().then((m) => ({ default: m.NewJournalModal }))
);
export const PinVerifyModal = lazy(() =>
  loadGlobalModals().then((m) => ({ default: m.PinVerifyModal }))
);
export const QuickSearchModal = lazy(() =>
  loadGlobalModals().then((m) => ({ default: m.QuickSearchModal }))
);

export const AccountingActionPaletteModal = lazy(() =>
  loadParityOverlays().then((m) => ({ default: m.AccountingActionPaletteModal }))
);
export const OfflineQueueMonitorDrawer = lazy(() =>
  loadParityOverlays().then((m) => ({ default: m.OfflineQueueMonitorDrawer }))
);
export const OfflineSmartGuideDrawer = lazy(() =>
  loadParityOverlays().then((m) => ({ default: m.OfflineSmartGuideDrawer }))
);
export const SyncConflictResolutionModal = lazy(() =>
  loadParityOverlays().then((m) => ({ default: m.SyncConflictResolutionModal }))
);

export const MobileQuickEntryModal = lazy(() =>
  loadUtilityModals().then((m) => ({ default: m.MobileQuickEntryModal }))
);
export const OnboardingTourModal = lazy(() =>
  loadUtilityModals().then((m) => ({ default: m.OnboardingTourModal }))
);
export const ShortcutHelpModal = lazy(() =>
  loadUtilityModals().then((m) => ({ default: m.ShortcutHelpModal }))
);
export const SystemHealthModal = lazy(() =>
  loadUtilityModals().then((m) => ({ default: m.SystemHealthModal }))
);
export const TimeMachineModal = lazy(() =>
  loadUtilityModals().then((m) => ({ default: m.TimeMachineModal }))
);
