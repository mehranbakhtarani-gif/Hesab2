import { Suspense, useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion, MotionConfig } from 'motion/react';
import { OfflineIndicator } from './components/OfflineIndicator';
import { BackgroundScene } from './components/BackgroundScene';
import { DesktopSidebar } from './components/DesktopSidebar';
import { HeaderBar } from './components/HeaderBar';
import { OverviewWorkspace } from './pages/OverviewWorkspace';
import { FloatingBottomActions } from './components/FloatingBottomActions';
import { WorkspaceLoader } from './components/WorkspaceLoader';
import { WorkspaceTabsBar } from './components/WorkspaceTabsBar';
import { SmartFloatingDock } from './components/SmartFloatingDock';
import { ActionReceiptCard, type ActionReceiptPayload } from './components/ActionReceiptCard';
import { ToastSwipeStack } from './components/ToastSwipeStack';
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
import { schedulePostLoginPrefetch } from './prefetchRegistry';
import { getTodayShamsi, toPersianDigits } from '../core/domain/accountingData';
import { generateNextDocNumber } from '../core/services/appHelpers';
import {
  isTabAllowedForRole,
  playAudioCue,
  SECONDARY_NAV_ITEMS,
} from '../core/services/enterpriseEngines';
import {
  createFullBackupSnapshot,
  type VaultHydrationReport,
} from '../core/storage/localStorage';
import {
  applyAtmosphereAttribute,
  applyCustomUiTokens,
  applyMotionLevelAttribute,
  DEFAULT_PRIMARY_NAV_ORDER,
  getViewportDeviceScope,
  loadUiLayoutPrefs,
  resolveAutoDayNightMode,
  resolveScopedUiOption,
  UI_LAYOUT_CHANGED_EVENT,
} from '../core/storage/uiLayoutPrefs';
import { syncManager } from '../core/sync/syncManager';
import type { SyncDeviceId } from '../core/sync/types';
import type { RbacOperatorRecord, ThemeMode, UserRole } from '../core/domain/types';
import {
  AssetsWorkspace,
  EnterpriseSuiteWorkspace,
  ExtraModulesWorkspace,
  InventoryWorkspace,
  InvoicesWorkspace,
  LedgerWorkspace,
  LiveRatesTickerRibbon,
  OperationsWorkspaces,
  PartiesWorkspace,
  ReportsWorkspace,
} from './shell/lazyWorkspaces';
import { executeAiAppCommands } from './shell/executeAiCommands';
import { useShellLedgerAndInvoicesHandlers } from './shell/useShellLedgerAndInvoicesHandlers';
import { useShellInventoryAssetsPartiesHandlers } from './shell/useShellInventoryAssetsPartiesHandlers';
import { useShellModulesAndOpsHandlers } from './shell/useShellModulesAndOpsHandlers';
import { ShellModalsLayer, type ShellPinPrompt } from './shell/ShellModalsLayer';

export interface AuthenticatedAppShellProps {
  revealing: boolean;
  authenticatedDeviceId: SyncDeviceId;
  initialNotice?: string | null;
  initialThemeMode: ThemeMode;
  hydrationReport?: VaultHydrationReport | null;
  onSyncThemeMode: (mode: ThemeMode) => void;
  onLockRequested: () => void;
}

const TAB_ANALYSIS_PROMPTS: Partial<Record<string, string>> = {
  overview: 'گزارش جامع وضعیت مالی امروز و دلیل تغییرات سود و نقدینگی را بده',
  invoices: 'تحلیل صفحه فاکتورها: مطالبات باز، معوقه‌ها و فرصت‌های وصول را بررسی کن',
  inventory: 'تحلیل صفحه انبار: کالاهای کم‌موجود، راکد و پیشنهاد تخفیف یا شارژ بده',
  ledger: 'تحلیل صفحه دفتر روزنامه: اسناد نامتوازن، پیش‌نویس‌ها و الگوهای تکراری را بررسی کن',
  parties: 'تحلیل صفحه طرف‌حساب‌ها: مشتری‌های پرریسک و بدهکاران اصلی را معرفی کن',
  assets: 'تحلیل صفحه چک‌ها و دارایی‌ها: چک‌های نزدیک سررسید و ریسک برگشتی را بررسی کن',
  reports: 'ترازنامه و سود و زیان را به زبان ساده فارسی در ۵ جمله توضیح بده',
};

const VALID_AI_CONTEXTS = new Set([
  'overview',
  'invoices',
  'inventory',
  'reports',
  'ledger',
  'parties',
  'assets',
]);

export default function AuthenticatedAppShell({
  revealing,
  authenticatedDeviceId,
  initialNotice,
  initialThemeMode,
  hydrationReport,
  onSyncThemeMode,
  onLockRequested,
}: AuthenticatedAppShellProps) {
  const app = useAccountingApp({
    activeDeviceId: authenticatedDeviceId,
    hydrationReport,
    onRequestAppLock: onLockRequested,
  });

  const {
    accounts,
    activeCompanyId,
    activeTab,
    aiAssistantOpen,
    appendAudit,
    assertCanMutate,
    assets,
    audioEnabled,
    auditLogs,
    bankLoans,
    bankTxs,
    bomFormulas,
    cheques,
    compactHeaderNav,
    companies,
    company,
    costCenters,
    currencies,
    dyeLots,
    employees,
    enterprisePlus,
    fifoLayers,
    fontScale,
    fullWidthMode,
    handleActivateDemoMode,
    handleChangeRole,
    handleCycleThemeMode,
    handleImportBackup,
    handlePerformUndo,
    handleRenumberJournals,
    handleReverseJournal,
    handleRunShortcutAction,
    handleSelectTab,
    handleSwitchOrCreateCompany,
    handleSwitchOperator,
    highContrast,
    importDossiers,
    installments,
    inventory,
    invoiceComposerSignal,
    invoiceComposerTypeSignal,
    invoiceSettings,
    invoices,
    isOnline,
    bulkImportInvoicesWithAccounting,
    journals,
    movements,
    navLayoutMode,
    notifications,
    offlineQueue,
    openQuickCashflow,
    openVoiceAssistant,
    parties,
    pettyCash,
    pinnedInvoices,
    pinnedModules,
    recurringVouchers,
    reorderPinnedModules,
    role,
    savedFilterPresets,
    sessionLocked,
    setActiveTab,
    setAiAssistantOpen,
    setAuditLogOpen,
    setCalculatorOpen,
    setCompany,
    setEditingJournal,
    setEncryptedBackupModalOpen,
    setEnterprisePlus,
    setFontScale,
    setFreshStoreWizardOpen,
    setHighContrast,
    setInvoiceComposerSignal,
    setInvoiceComposerTypeSignal,
    setInvoiceSettings,
    setJournalPrefill,
    setMobileQuickEntryOpen,
    setNewJournalModalOpen,
    setNotifications,
    setOfflineGuideOpen,
    setOfflineQueueOpen,
    setOnboardingOpen,
    setPinnedInvoices,
    setPrintTarget,
    setQuickCashflowOpen,
    setQuickSearchOpen,
    setReconcileOpen,
    setSavedFilterPresets,
    setSelectedAccount,
    setSendCustomerInvoice,
    setSessionLocked,
    setSettingsInitialTab,
    setSettingsModalOpen,
    setShortcutHelpOpen,
    setSystemHealthOpen,
    setThemeMode,
    setTimeMachineOpen,
    setUserPrefs,
    setVoiceLaunchRequest,
    showToast,
    sidebarBadges,
    sidebarPinned,
    subcontractJobs,
    themeMode,
    toasts,
    dismissToast,
    toggleFullWidthMode,
    toggleNavLayoutMode,
    togglePinModule,
    toggleSidebarPinned,
    userPrefs,
    voucherTemplates,
    warehouseSlips,
    workspaceMode,
  } = app;

  const [pinPrompt, setPinPrompt] = useState<ShellPinPrompt>(null);
  const [pinPromptError, setPinPromptError] = useState<string | null>(null);
  const [pinPromptBusy, setPinPromptBusy] = useState(false);

  const [cloudConflicts, setCloudConflicts] = useState<CloudSyncConflict[]>([]);
  const [cloudConflictModalOpen, setCloudConflictModalOpen] = useState(false);
  const [cloudConflictBusyKey, setCloudConflictBusyKey] = useState<string | null>(null);
  const [customizeStudioOpen, setCustomizeStudioOpen] = useState(false);
  const [spotlightTourOpen, setSpotlightTourOpen] = useState(false);
  const [autoDayNight, setAutoDayNight] = useState<boolean>(() => loadUiLayoutPrefs().autoDayNight);
  const [showRatesTicker, setShowRatesTicker] = useState<boolean>(
    () => loadUiLayoutPrefs().showRatesTicker
  );
  const [showFloatingDock, setShowFloatingDock] = useState<boolean>(() => {
    const prefs = loadUiLayoutPrefs();
    return resolveScopedUiOption(prefs, getViewportDeviceScope(), 'showFloatingActionDock') !== false;
  });
  const [motionLevel, setMotionLevel] = useState<'full' | 'subtle' | 'off'>(
    () => loadUiLayoutPrefs().motionLevel
  );
  const [actionReceipt, setActionReceipt] = useState<ActionReceiptPayload | null>(null);

  const ledgerInvoiceHandlers = useShellLedgerAndInvoicesHandlers(app, setActionReceipt);
  const inventoryAssetPartyHandlers = useShellInventoryAssetsPartiesHandlers(app);
  const modulesAndOpsHandlers = useShellModulesAndOpsHandlers(app);

  const requestChangeRole = (nextRole: UserRole) => {
    if (nextRole === role) return;
    setPinPromptError(null);
    setPinPrompt({ kind: 'role', nextRole });
  };

  const requestSwitchOperator = (op: RbacOperatorRecord) => {
    setPinPromptError(null);
    setPinPrompt({ kind: 'operator', op });
  };

  const handleConfirmPinPrompt = async (enteredPin: string) => {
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
  };

  const prevActiveTabRef = useRef(activeTab);
  const tabOrderList = [
    ...DEFAULT_PRIMARY_NAV_ORDER,
    ...SECONDARY_NAV_ITEMS.map((s) => s.id),
  ];
  const prevTabIdx = tabOrderList.indexOf(prevActiveTabRef.current);
  const currTabIdx = tabOrderList.indexOf(activeTab);
  const viewTransitionOffsetY =
    motionLevel === 'off' ? 0 : motionLevel === 'subtle' ? 4 : 9;
  const viewTransitionOffsetX =
    motionLevel !== 'full' ||
    prevActiveTabRef.current === activeTab ||
    prevTabIdx === -1 ||
    currTabIdx === -1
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
      setShowFloatingDock(
        resolveScopedUiOption(latest, scope, 'showFloatingActionDock') !== false
      );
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
      showToast(`${toPersianDigits(next.length)} تعارض نسخه هنگام همگام‌سازی شناسایی شد.`);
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

  const toggleShowAllModules = () => {
    const nextShowAll = !Boolean(userPrefs.showAllModules);
    setUserPrefs((prev) => ({ ...prev, showAllModules: nextShowAll }));
    if (!nextShowAll && !isTabAllowedForRole(activeTab, role, false)) {
      setActiveTab('overview');
    }
  };

  const openSettingsAt = (tab: typeof app.settingsInitialTab) => {
    setSettingsInitialTab(tab);
    setSettingsModalOpen(true);
  };

  const pendingOfflineCount = offlineQueue.filter(
    (q) => q.status === 'pending' || q.status === 'conflict'
  ).length;
  const cloudSyncStatus = cloudConflicts.length > 0 ? 'conflict' : cloudAutoSync.status;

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
              ? `${
                  fullWidthMode ? 'max-w-none' : 'max-w-[var(--bh-content-max-w,1600px)]'
                } mx-auto lg:flex lg:items-start lg:gap-3 lg:px-[var(--bh-page-px,16px)]`
              : 'flex flex-col'
          }`}
        >
          {navLayoutMode === 'rail' && (
            <DesktopSidebar
              activeTab={activeTab}
              onSelectTab={handleSelectTab}
              onOpenSettings={() => openSettingsAt('profile')}
              role={role}
              showAllModules={Boolean(userPrefs.showAllModules)}
              onToggleShowAllModules={toggleShowAllModules}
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
              cloudSyncStatus={cloudSyncStatus}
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
              onToggleShowAllModules={toggleShowAllModules}
              pendingOfflineCount={pendingOfflineCount}
              notifications={notifications}
              onMarkAllRead={() => setNotifications((prev) => prev.map((n) => ({ ...n, read: true })))}
              onOpenQuickSearch={() => {
                recordUserBehaviorEvent('search_action');
                setQuickSearchOpen(true);
              }}
              onOpenActionPalette={() => app.setActionPaletteOpen(true)}
              onOpenOfflineGuide={() => setOfflineGuideOpen(true)}
              onOpenOfflineQueue={() => setOfflineQueueOpen(true)}
              companies={companies}
              activeCompanyId={activeCompanyId}
              onSwitchOrCreateCompany={handleSwitchOrCreateCompany}
              onOpenSettings={() => openSettingsAt('profile')}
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
              onOpenSyncSettings={() => openSettingsAt('p2p')}
              onOpenEncryptedBackup={() => setEncryptedBackupModalOpen(true)}
              navLayoutMode={navLayoutMode}
              onToggleNavLayoutMode={toggleNavLayoutMode}
              fullWidthMode={fullWidthMode}
              onToggleFullWidthMode={toggleFullWidthMode}
              fontScale={fontScale}
              onChangeFontScale={setFontScale}
              highContrast={highContrast}
              onToggleHighContrast={() => setHighContrast((v) => !v)}
              cloudSyncStatus={cloudSyncStatus}
              cloudConflictCount={cloudConflicts.length}
              onOpenCloudSync={() => {
                if (cloudConflicts.length > 0) {
                  setCloudConflictModalOpen(true);
                } else {
                  openSettingsAt('backup');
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
              className={`relative flex-1 md:pb-24 ${
                navLayoutMode === 'rail' ? 'px-[var(--bh-page-px,16px)] lg:px-0' : ''
              } ${fullWidthMode ? 'max-w-none' : 'max-w-[var(--bh-content-max-w,1600px)]'} w-full mx-auto min-w-0 no-print`}
            >
              {showRatesTicker && (
                <Suspense fallback={null}>
                  <LiveRatesTickerRibbon onNotify={showToast} />
                </Suspense>
              )}

              <div className="mb-2">
                <WorkspaceTabsBar
                  activeTab={activeTab}
                  onSelectTab={handleSelectTab}
                  onAnalyzeCurrentPage={(tab) => {
                    const validCtx = (VALID_AI_CONTEXTS.has(tab) ? tab : 'overview') as
                      | 'overview'
                      | 'invoices'
                      | 'inventory'
                      | 'reports'
                      | 'ledger'
                      | 'parties'
                      | 'assets';
                    setVoiceLaunchRequest({
                      tab: 'chat',
                      context: validCtx,
                      autoListen: false,
                      nonce: Date.now(),
                      initialPrompt: TAB_ANALYSIS_PROMPTS[tab] || 'وضعیت این بخش را تحلیل کن',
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
                        if (!assertCanMutate('create_voucher')) return;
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
                        onUpdateInvoiceStatus={ledgerInvoiceHandlers.onUpdateLedgerInvoiceStatus}
                        onAddTemplate={ledgerInvoiceHandlers.onAddVoucherTemplate}
                        onDeleteTemplate={ledgerInvoiceHandlers.onDeleteVoucherTemplate}
                        onFinalizeJournal={ledgerInvoiceHandlers.onFinalizeJournal}
                        onOpenNewJournal={(tpl) => {
                          setEditingJournal(null);
                          setJournalPrefill(tpl ?? null);
                          setNewJournalModalOpen(true);
                        }}
                        onEditJournal={ledgerInvoiceHandlers.onEditJournal}
                        onDeleteDraftJournal={ledgerInvoiceHandlers.onDeleteDraftJournal}
                        onReverseJournal={handleReverseJournal}
                        onPrintJournal={(entry) => setPrintTarget({ journal: entry })}
                        onPrintThermalJournal={(entry, size = 'thermal_80mm') =>
                          setPrintTarget({ journal: entry, initialPaperSize: size })
                        }
                        onSelectAccount={(code, title) => setSelectedAccount({ code, title })}
                        onBulkImportJournals={ledgerInvoiceHandlers.onBulkImportJournals}
                        onRenumberJournals={handleRenumberJournals}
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
                        currentRole={role}
                        savedPresets={savedFilterPresets}
                        onSavePresets={setSavedFilterPresets}
                        pinnedIds={pinnedInvoices}
                        onTogglePin={(id) =>
                          setPinnedInvoices((prev) =>
                            prev.includes(id) ? prev.filter((p) => p !== id) : [...prev, id]
                          )
                        }
                        openComposerSignal={invoiceComposerSignal}
                        composerSignalType={invoiceComposerTypeSignal}
                        onOpenVoiceAssistant={(mode) =>
                          openVoiceAssistant('invoices', { tab: mode ?? 'voice', autoListen: true })
                        }
                        onNotify={showToast}
                        onAddInvoice={ledgerInvoiceHandlers.onAddInvoice}
                        onUpdateInvoice={ledgerInvoiceHandlers.onUpdateInvoice}
                        onBulkImportInvoices={bulkImportInvoicesWithAccounting}
                        onUpdateInvoiceStatus={ledgerInvoiceHandlers.onUpdateInvoiceStatus}
                        onBulkUpdateStatus={ledgerInvoiceHandlers.onBulkUpdateStatus}
                        onMixedSettleInvoice={ledgerInvoiceHandlers.onMixedSettleInvoice}
                        onConvertProformaToSale={ledgerInvoiceHandlers.onConvertProformaToSale}
                        onCreateCorrectiveInvoice={ledgerInvoiceHandlers.onCreateCorrectiveInvoice}
                        onDeleteDraftInvoice={ledgerInvoiceHandlers.onDeleteDraftInvoice}
                        onPrintInvoice={(inv) => setPrintTarget({ invoice: inv })}
                        onPrintThermalInvoice={(inv, size = 'thermal_80mm') =>
                          setPrintTarget({ invoice: inv, initialPaperSize: size })
                        }
                        onSendToCustomer={(inv) => setSendCustomerInvoice(inv)}
                        onOpenInvoiceSettings={() => openSettingsAt('invoice')}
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
                        currentRole={role}
                        productImages={enterprisePlus.productImages}
                        serialLots={enterprisePlus.serialLots}
                        categories={enterprisePlus.categories}
                        onAddMovement={inventoryAssetPartyHandlers.onAddInventoryMovement}
                        onUpsertItem={inventoryAssetPartyHandlers.onUpsertInventoryItem}
                        onDeleteItem={inventoryAssetPartyHandlers.onDeleteInventoryItem}
                        onOpenVoiceAssistant={() =>
                          openVoiceAssistant('inventory', { tab: 'chat', autoListen: true })
                        }
                        onBulkImportItems={inventoryAssetPartyHandlers.onBulkImportItems}
                        onBulkAdjustPrices={inventoryAssetPartyHandlers.onBulkAdjustPrices}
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
                        onEndorseCheque={inventoryAssetPartyHandlers.onEndorseCheque}
                        onUpdateChequeStatus={inventoryAssetPartyHandlers.onUpdateChequeStatus}
                        onAddCheque={inventoryAssetPartyHandlers.onAddCheque}
                        onUpdateCheque={inventoryAssetPartyHandlers.onUpdateCheque}
                        onDeleteUnusedCheque={inventoryAssetPartyHandlers.onDeleteUnusedCheque}
                        onBatchAddCheques={inventoryAssetPartyHandlers.onBatchAddCheques}
                        onAddBankTx={inventoryAssetPartyHandlers.onAddBankTx}
                        onFundTransfer={inventoryAssetPartyHandlers.onFundTransfer}
                        onRunMonthlyDepreciation={
                          inventoryAssetPartyHandlers.onRunMonthlyDepreciation
                        }
                        onUpdateCurrencyRate={inventoryAssetPartyHandlers.onUpdateCurrencyRate}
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
                        onPostRevaluationJournal={
                          inventoryAssetPartyHandlers.onPostRevaluationJournal
                        }
                        onDisposeAsset={inventoryAssetPartyHandlers.onDisposeAsset}
                        onAddAsset={inventoryAssetPartyHandlers.onAddAsset}
                        onUpdateAsset={inventoryAssetPartyHandlers.onUpdateAsset}
                        onDeleteAsset={inventoryAssetPartyHandlers.onDeleteAsset}
                        onBulkImportAssets={inventoryAssetPartyHandlers.onBulkImportAssets}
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
                        onAddParty={inventoryAssetPartyHandlers.onAddParty}
                        onUpdateParty={inventoryAssetPartyHandlers.onUpdateParty}
                        onDeleteParty={inventoryAssetPartyHandlers.onDeleteParty}
                        onBulkImportParties={inventoryAssetPartyHandlers.onBulkImportParties}
                        onPrintInvoice={(inv) => setPrintTarget({ invoice: inv })}
                        onSettleBroker={(brokerName, amountIrr) =>
                          inventoryAssetPartyHandlers.onSettleCommission({
                            brokerName,
                            amountIrr,
                            ratePct: 2,
                          })
                        }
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
                        onSettleCommission={inventoryAssetPartyHandlers.onSettleCommission}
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
                        onAddAccount={modulesAndOpsHandlers.onAddAccount}
                        onUpdateAccount={modulesAndOpsHandlers.onUpdateAccount}
                        onDeleteAccount={modulesAndOpsHandlers.onDeleteAccount}
                        onBulkImportAccounts={modulesAndOpsHandlers.onBulkImportAccounts}
                        journals={journals}
                        invoices={invoices}
                        inventory={inventory}
                        fifoLayers={fifoLayers}
                        bankTxs={bankTxs}
                        cheques={cheques}
                        parties={parties}
                        employees={employees}
                        onAddEmployee={modulesAndOpsHandlers.onAddEmployee}
                        onUpdateEmployee={modulesAndOpsHandlers.onUpdateEmployee}
                        onDeleteEmployee={modulesAndOpsHandlers.onDeleteEmployee}
                        onBulkImportEmployees={modulesAndOpsHandlers.onBulkImportEmployees}
                        companyName={company.companyName}
                        companyNationalId={company.nationalId}
                        fiscalYear={company.fiscalYear}
                        payrollStatutoryYear={company.payrollStatutoryYear ?? 1404}
                        payrollStatutoryOverrides={company.payrollStatutoryOverrides}
                        onUpdatePayrollStatutory={modulesAndOpsHandlers.onUpdatePayrollStatutory}
                        onPostPayrollRun={modulesAndOpsHandlers.onPostPayrollRun}
                        costCenters={costCenters}
                        onAddCostCenter={modulesAndOpsHandlers.onAddCostCenter}
                        onBulkImportCostCenters={modulesAndOpsHandlers.onBulkImportCostCenters}
                        onUpdateCostCenter={modulesAndOpsHandlers.onUpdateCostCenter}
                        onDeleteCostCenter={modulesAndOpsHandlers.onDeleteCostCenter}
                        importDossiers={importDossiers}
                        defaultFxRate={
                          currencies.find((c) => c.code === 'USD')?.rateToIrr ?? 685_000
                        }
                        onAddImportDossier={modulesAndOpsHandlers.onAddImportDossier}
                        onDeleteImportDossier={modulesAndOpsHandlers.onDeleteImportDossier}
                        onBulkImportDossiers={modulesAndOpsHandlers.onBulkImportDossiers}
                        onClearImportDossier={modulesAndOpsHandlers.onClearImportDossier}
                        subcontractJobs={subcontractJobs}
                        onAddSubcontractJob={modulesAndOpsHandlers.onAddSubcontractJob}
                        onUpdateSubcontractStatus={modulesAndOpsHandlers.onUpdateSubcontractStatus}
                        onDeleteSubcontractJob={modulesAndOpsHandlers.onDeleteSubcontractJob}
                        onPostSubcontractFee={modulesAndOpsHandlers.onPostSubcontractFee}
                        currencyUnit={userPrefs.currencyUnit}
                        onRenumberJournals={handleRenumberJournals}
                        onUpgradeSingleLineJournals={
                          modulesAndOpsHandlers.onUpgradeSingleLineJournals
                        }
                        onSyncFifoValues={modulesAndOpsHandlers.onSyncFifoValues}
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
                        onPostJournal={modulesAndOpsHandlers.onPostEnterpriseJournal}
                        onAdjustInventory={modulesAndOpsHandlers.onAdjustEnterpriseInventory}
                        onUpdateAsset={modulesAndOpsHandlers.onUpdateEnterpriseAsset}
                        onConvertOrderToInvoice={modulesAndOpsHandlers.onConvertOrderToInvoice}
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
                        onAddPettyCash={modulesAndOpsHandlers.onAddPettyCash}
                        onUpdatePettyCash={modulesAndOpsHandlers.onUpdatePettyCash}
                        onDeletePettyCash={modulesAndOpsHandlers.onDeletePettyCash}
                        onReplenishOrSpendPettyCash={
                          modulesAndOpsHandlers.onReplenishOrSpendPettyCash
                        }
                        recurringVouchers={recurringVouchers}
                        onAddRecurringVoucher={modulesAndOpsHandlers.onAddRecurringVoucher}
                        onUpdateRecurringVoucher={modulesAndOpsHandlers.onUpdateRecurringVoucher}
                        onDeleteRecurringVoucher={modulesAndOpsHandlers.onDeleteRecurringVoucher}
                        onToggleRecurringActive={modulesAndOpsHandlers.onToggleRecurringActive}
                        onExecuteRecurringVoucher={modulesAndOpsHandlers.onExecuteRecurringVoucher}
                        bankLoans={bankLoans}
                        onAddBankLoan={modulesAndOpsHandlers.onAddBankLoan}
                        onUpdateBankLoan={modulesAndOpsHandlers.onUpdateBankLoan}
                        onDeleteBankLoan={modulesAndOpsHandlers.onDeleteBankLoan}
                        onPayLoanInstallment={modulesAndOpsHandlers.onPayLoanInstallment}
                        onCloseFiscalYear={modulesAndOpsHandlers.onCloseFiscalYear}
                        dyeLots={dyeLots}
                        onAddDyeLot={modulesAndOpsHandlers.onAddDyeLot}
                        onUpdateDyeLot={modulesAndOpsHandlers.onUpdateDyeLot}
                        onDeleteDyeLot={modulesAndOpsHandlers.onDeleteDyeLot}
                        onCycleDyeLotStatus={modulesAndOpsHandlers.onCycleDyeLotStatus}
                        onPostDyeLotRework={modulesAndOpsHandlers.onPostDyeLotRework}
                        warehouseSlips={warehouseSlips}
                        onAddWarehouseSlip={modulesAndOpsHandlers.onAddWarehouseSlip}
                        onUpdateWarehouseSlip={modulesAndOpsHandlers.onUpdateWarehouseSlip}
                        onDeleteWarehouseSlip={modulesAndOpsHandlers.onDeleteWarehouseSlip}
                        onToggleSlipStatus={modulesAndOpsHandlers.onToggleSlipStatus}
                        bomFormulas={bomFormulas}
                        inventory={inventory}
                        onAddBomFormula={modulesAndOpsHandlers.onAddBomFormula}
                        onUpdateBomFormula={modulesAndOpsHandlers.onUpdateBomFormula}
                        onDeleteBomFormula={modulesAndOpsHandlers.onDeleteBomFormula}
                        onExecuteBomProduction={modulesAndOpsHandlers.onExecuteBomProduction}
                        installments={installments}
                        onAddInstallmentPlan={modulesAndOpsHandlers.onAddInstallmentPlan}
                        onUpdateInstallmentPlan={modulesAndOpsHandlers.onUpdateInstallmentPlan}
                        onDeleteInstallmentPlan={modulesAndOpsHandlers.onDeleteInstallmentPlan}
                        onCollectInstallment={modulesAndOpsHandlers.onCollectInstallment}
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
            if (!assertCanMutate('issue_invoice')) return;
            setActiveTab('invoices');
            setInvoiceComposerTypeSignal('sale');
            setInvoiceComposerSignal((v) => v + 1);
          }}
          onOpenNewJournal={() => {
            if (!assertCanMutate('create_voucher')) return;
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

        <ShellModalsLayer
          app={app}
          customizeStudioOpen={customizeStudioOpen}
          setCustomizeStudioOpen={setCustomizeStudioOpen}
          setSpotlightTourOpen={setSpotlightTourOpen}
          cloudConflicts={cloudConflicts}
          cloudConflictModalOpen={cloudConflictModalOpen}
          setCloudConflictModalOpen={setCloudConflictModalOpen}
          cloudConflictBusyKey={cloudConflictBusyKey}
          onResolveOneCloudConflict={(conflict, resolution) =>
            void handleResolveGlobalCloudConflict(conflict, resolution)
          }
          onResolveAllCloudConflicts={(resolution) =>
            void handleResolveAllGlobalCloudConflicts(resolution)
          }
          pinPrompt={pinPrompt}
          pinPromptBusy={pinPromptBusy}
          pinPromptError={pinPromptError}
          onCancelPinPrompt={() => {
            setPinPrompt(null);
            setPinPromptError(null);
          }}
          onConfirmPinPrompt={handleConfirmPinPrompt}
          onRequestChangeRole={requestChangeRole}
          onRequestSwitchOperator={requestSwitchOperator}
          onExecuteAiCommands={(commands) =>
            executeAiAppCommands({ app, commands, setCustomizeStudioOpen })
          }
          onReconcileBankTx={modulesAndOpsHandlers.onReconcileBankTx}
          onBatchReconcileBankTxs={modulesAndOpsHandlers.onBatchReconcileBankTxs}
          onImportBankTxs={modulesAndOpsHandlers.onImportBankTxs}
          onUnreconcileBankTx={modulesAndOpsHandlers.onUnreconcileBankTx}
          onDeleteBankTx={modulesAndOpsHandlers.onDeleteBankTx}
          onAddBankTx={(tx) => {
            if (!assertCanMutate('manage_treasury')) return;
            app.setBankTxs((prev) => [tx, ...prev]);
            playAudioCue('success', audioEnabled);
            showToast('تراکنش بانکی دستی به جدول تطبیق اضافه شد.');
          }}
        />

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
        <ActionReceiptCard receipt={actionReceipt} onClose={() => setActionReceipt(null)} />
        <ToastSwipeStack
          toasts={toasts}
          onDismiss={dismissToast}
          onUndo={(undoPayload, toastId) => handlePerformUndo(undoPayload, toastId)}
        />
        <OfflineIndicator />
      </div>
    </MotionConfig>
  );
}
