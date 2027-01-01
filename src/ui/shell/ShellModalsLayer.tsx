import React, { Suspense } from 'react';
import { AnimatePresence } from 'motion/react';
import type { AccountingAppState } from '../../hooks/useAccountingApp';
import { applyManualInventoryMovementAndFifo } from '../../core/domain/accountingCore';
import { getTodayShamsi, USER_ROLE_LABELS } from '../../core/domain/accountingData';
import { validateJournalForPosting } from '../../core/domain/accountingPrimitives';
import type { RbacOperatorRecord, UserRole } from '../../core/domain/types';
import { generateNextDocNumber } from '../../core/services/appHelpers';
import type { CloudSyncConflict } from '../../core/services/cloudSyncService';
import { playAudioCue, type AiAppCommand } from '../../core/services/enterpriseEngines';
import { resolveOfflineConflict } from '../../core/services/parityEngines';
import { loadUiLayoutPrefs, saveUiLayoutPrefs, type WorkspacePresetDef } from '../../core/storage/uiLayoutPrefs';
import {
  AccountDrawer,
  AccountingActionPaletteModal,
  AiAssistantModal,
  AuditLogModal,
  BankReconcileModal,
  CalculatorModal,
  CloudConflictModal,
  CustomizationStudioDrawer,
  EncryptedBackupModal,
  FreshStoreWizardModal,
  MobileQuickEntryModal,
  NewJournalModal,
  OfflineQueueMonitorDrawer,
  OfflineSmartGuideDrawer,
  OnboardingTourModal,
  PinVerifyModal,
  PrintPreviewModal,
  QuickCashflowModal,
  QuickSearchModal,
  SendToCustomerModal,
  SettingsModal,
  ShortcutHelpModal,
  SyncConflictResolutionModal,
  SystemHealthModal,
  TimeMachineModal,
} from './lazyWorkspaces';
import { createValidatedCheque, postValidatedJournalEntry } from './shellSharedHelpers';

export type ShellPinPrompt =
  | { kind: 'role'; nextRole: UserRole }
  | { kind: 'operator'; op: RbacOperatorRecord }
  | null;

interface ShellModalsLayerProps {
  app: AccountingAppState;
  customizeStudioOpen: boolean;
  setCustomizeStudioOpen: (open: boolean) => void;
  setSpotlightTourOpen: (open: boolean) => void;
  cloudConflicts: CloudSyncConflict[];
  cloudConflictModalOpen: boolean;
  setCloudConflictModalOpen: (open: boolean) => void;
  cloudConflictBusyKey: string | null;
  onResolveOneCloudConflict: (
    conflict: CloudSyncConflict,
    resolution: 'local' | 'server'
  ) => void;
  onResolveAllCloudConflicts: (resolution: 'local' | 'server') => void;
  pinPrompt: ShellPinPrompt;
  pinPromptBusy: boolean;
  pinPromptError: string | null;
  onCancelPinPrompt: () => void;
  onConfirmPinPrompt: (enteredPin: string) => Promise<void>;
  onRequestChangeRole: (nextRole: UserRole) => void;
  onRequestSwitchOperator: (op: RbacOperatorRecord) => void;
  onExecuteAiCommands: (commands: AiAppCommand[]) => Promise<string[]>;
  onReconcileBankTx: (
    id: string,
    matchedDocNumber?: string,
    autoAdjustmentKind?: 'bank_fee' | 'unmatched_clearing',
    bankAccountCode?: string
  ) => void;
  onBatchReconcileBankTxs: (pairs: { id: string; matchedDocNumber: string }[]) => void;
  onImportBankTxs: (txs: AccountingAppState['bankTxs']) => void;
  onAddBankTx: (tx: AccountingAppState['bankTxs'][number]) => void;
  onUnreconcileBankTx?: (id: string) => void;
  onDeleteBankTx?: (id: string) => void;
}

export const ShellModalsLayer: React.FC<ShellModalsLayerProps> = ({
  app,
  customizeStudioOpen,
  setCustomizeStudioOpen,
  setSpotlightTourOpen,
  cloudConflicts,
  cloudConflictModalOpen,
  setCloudConflictModalOpen,
  cloudConflictBusyKey,
  onResolveOneCloudConflict,
  onResolveAllCloudConflicts,
  pinPrompt,
  pinPromptBusy,
  pinPromptError,
  onCancelPinPrompt,
  onConfirmPinPrompt,
  onRequestChangeRole,
  onRequestSwitchOperator,
  onExecuteAiCommands,
  onReconcileBankTx,
  onBatchReconcileBankTxs,
  onImportBankTxs,
  onAddBankTx,
  onUnreconcileBankTx,
  onDeleteBankTx,
}) => {
  const {
    accounts,
    actionPaletteOpen,
    activeCompanyId,
    aiAssistantOpen,
    aiModels,
    appendAudit,
    applyFreshStoreSetup,
    assertCanMutate,
    assets,
    audioEnabled,
    auditLogOpen,
    auditLogs,
    bankTxs,
    calculatorOpen,
    cheques,
    compactHeaderNav,
    companies,
    company,
    conflictItemTarget,
    currencies,
    editingJournal,
    employees,
    encryptedBackupModalOpen,
    fifoLayers,
    fontScale,
    freshStoreWizardOpen,
    fullWidthMode,
    handleActivateDemoMode,
    handleCreateSnapshot,
    handleDeleteSnapshot,
    handleFinalizeAllDrafts,
    handleImportBackup,
    handleResetDemo,
    handleRestoreSnapshot,
    handleRunShortcutAction,
    handleSelectTab,
    handleSelectiveReset,
    handleSwitchOrCreateCompany,
    handleUpdateJournal,
    highContrast,
    inventory,
    invoiceSettings,
    invoices,
    isOnline,
    issueInvoiceWithAccounting,
    journalPrefill,
    journals,
    mobileQuickEntryOpen,
    navLayoutMode,
    newJournalModalOpen,
    offlineGuideOpen,
    offlineQueue,
    offlineQueueOpen,
    onboardingOpen,
    operators,
    parties,
    printTarget,
    quickCashflowInitialKind,
    quickCashflowOpen,
    quickSearchOpen,
    reconcileOpen,
    role,
    runMeshRelaySyncRound,
    selectedAccount,
    selectedModelId,
    sendCustomerInvoice,
    setActionPaletteOpen,
    setActiveTab,
    setAiAssistantOpen,
    setAiModels,
    setAuditLogOpen,
    setCalculatorOpen,
    setCompactHeaderNav,
    setCompany,
    setConflictItemTarget,
    setEditingJournal,
    setEncryptedBackupModalOpen,
    setFifoLayers,
    setFontScale,
    setFreshStoreWizardOpen,
    setHighContrast,
    setInventory,
    setInvoiceSettings,
    setInvoices,
    setJournals,
    setMobileQuickEntryOpen,
    setMovements,
    setNewJournalModalOpen,
    setOfflineGuideOpen,
    setOfflineQueue,
    setOfflineQueueOpen,
    setOnboardingOpen,
    setOperators,
    setParties,
    setPrintTarget,
    setQuickCashflowOpen,
    setQuickSearchOpen,
    setReconcileOpen,
    setSelectedAccount,
    setSendCustomerInvoice,
    setSettingsInitialTab,
    setSettingsModalOpen,
    setShortcutHelpOpen,
    setSystemHealthOpen,
    setThemeMode,
    setTimeMachineOpen,
    setUserPrefs,
    setVoiceLaunchRequest,
    setWarehouseSlips,
    settingsInitialTab,
    settingsModalOpen,
    shortcutHelpOpen,
    showToast,
    snapshots,
    submitSimpleCashflow,
    systemHealthOpen,
    themeMode,
    timeMachineOpen,
    toggleFullWidthMode,
    toggleNavLayoutMode,
    userPrefs,
    voiceLaunchRequest,
    warehouseSlips,
    workspaceMode,
  } = app;

  return (
    <>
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
                setAiModels((prev) =>
                  prev.map((m) => (m.id === id ? { ...m, enabled: !m.enabled } : m))
                )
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
              onAddChequeFromAi={(chk) =>
                createValidatedCheque(app, chk, {
                  auditAction: 'ثبت چک از اسکنر هوشمند',
                  toastMessage: `چک ${chk.chequeNumber} از اسکنر هوشمند ثبت شد.`,
                })
              }
              onAddPartyFromAi={(party) => {
                if (!assertCanMutate('manage_parties')) return;
                setParties((prev) => [party, ...prev]);
                appendAudit(
                  'تعریف طرف‌حساب از کارت ویزیت',
                  'طرف‌حساب‌ها',
                  `${party.code} - ${party.name}`
                );
                playAudioCue('success', audioEnabled);
                showToast(`طرف‌حساب «${party.name}» از کارت ویزیت ثبت شد.`);
              }}
              onCreateJournalFromAi={(entry) =>
                postValidatedJournalEntry(app, entry, {
                  auditAction: 'ثبت سند با دستیار هوشمند',
                  auditSection: 'دستیار هوشمند',
                  auditSummary: `${entry.docNumber} - ${entry.description}`,
                  toastMessage: `سند ${entry.docNumber} توسط دستیار هوشمند ثبت شد.`,
                  broadcast: true,
                })
              }
              onExecuteAiCommand={onExecuteAiCommands}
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
              onCreate={(entry) =>
                postValidatedJournalEntry(app, entry, {
                  auditAction: 'ثبت سند جدید',
                  auditSection: 'اسناد',
                  toastMessage: `سند ${entry.docNumber} ثبت شد.`,
                  broadcast: true,
                })
              }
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
              onReconcile={onReconcileBankTx}
              onBatchReconcile={onBatchReconcileBankTxs}
              onImportBankTxs={onImportBankTxs}
              onAddBankTx={onAddBankTx}
              onUnreconcile={onUnreconcileBankTx}
              onDeleteTx={onDeleteBankTx}
              onClose={() => setReconcileOpen(false)}
            />
          )}

          {auditLogOpen && (
            <AuditLogModal
              key="audit-log-modal"
              open={auditLogOpen}
              logs={auditLogs}
              onClose={() => setAuditLogOpen(false)}
            />
          )}

          {calculatorOpen && (
            <CalculatorModal
              key="calculator-modal"
              open={calculatorOpen}
              onClose={() => setCalculatorOpen(false)}
            />
          )}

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
                offlineQueue.filter((q) => q.status === 'pending' || q.status === 'conflict')
                  .length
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
                appendAudit(
                  'رفع تداخل همگام‌سازی آفلاین',
                  'P2P / آفلاین',
                  `آیتم ${id} (${resolution})`
                );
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
              onQuickCreateJournal={(entry) =>
                postValidatedJournalEntry(app, entry, {
                  auditAction: 'ثبت سند سریع',
                  auditSection: 'اسناد',
                  toastMessage: `سند سریع ${entry.docNumber} ثبت شد.`,
                })
              }
              onQuickCreateCheque={(chk) =>
                createValidatedCheque(app, chk, {
                  auditAction: 'ثبت چک سریع',
                  toastMessage: `چک ${chk.chequeNumber} ثبت شد.`,
                  checkLockedPeriod: true,
                })
              }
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
              onChangeRole={onRequestChangeRole}
              operators={operators}
              onAddOperator={(op) => {
                if (!assertCanMutate('manage_settings', { allowUninitialized: true })) return;
                setOperators((prev) => [op, ...prev]);
                appendAudit('تعریف کاربر RBAC جدید', 'تنظیمات', `${op.fullName} (${op.role})`);
                playAudioCue('success', audioEnabled);
              }}
              onSwitchOperator={onRequestSwitchOperator}
              onToggleOperatorActive={(id) => {
                if (!assertCanMutate('manage_settings', { allowUninitialized: true })) return;
                setOperators((prev) =>
                  prev.map((o) => (o.id === id ? { ...o, active: !o.active } : o))
                );
              }}
              onUpdateOperatorPin={(id, pinHash) => {
                if (!assertCanMutate('manage_settings', { allowUninitialized: true })) return;
                setOperators((prev) => prev.map((o) => (o.id === id ? { ...o, pinHash } : o)));
                appendAudit(
                  'به‌روزرسانی رمز PIN اپراتور',
                  'تنظیمات',
                  pinHash ? 'تعیین / تغییر رمز PIN اختصاصی' : 'حذف رمز PIN اختصاصی'
                );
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
                appendAudit(
                  'صدور سند افتتاحیه یکپارچه',
                  'حسابداری',
                  `${docNumber} · ${entry.debit.toLocaleString('en-US')} ریال`
                );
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
                appendAudit(
                  'ارسال فاکتور به مشتری',
                  'فاکتورها',
                  `فاکتور از طریق ${channelLabel} ارسال شد.`
                );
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
              onCancel={onCancelPinPrompt}
              onConfirm={onConfirmPinPrompt}
            />
          )}

          {cloudConflictModalOpen && cloudConflicts.length > 0 && (
            <CloudConflictModal
              key="cloud-conflict-modal"
              conflicts={cloudConflicts}
              busyKey={cloudConflictBusyKey}
              onResolveOne={onResolveOneCloudConflict}
              onResolveAll={onResolveAllCloudConflicts}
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
    </>
  );
};
