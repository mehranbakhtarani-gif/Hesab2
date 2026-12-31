import type { NavTab } from '../core/domain/types';

// Hoisted workspace chunk loaders (shared between React.lazy and idle/hover prefetching)
export const loadLedgerWorkspace = () =>
  import('./pages/LedgerWorkspace').then((m) => ({ default: m.LedgerWorkspace }));
export const loadInvoicesWorkspace = () =>
  import('./pages/InvoicesWorkspace').then((m) => ({ default: m.InvoicesWorkspace }));
export const loadInventoryWorkspace = () =>
  import('./pages/InventoryWorkspace').then((m) => ({ default: m.InventoryWorkspace }));
export const loadAssetsWorkspace = () =>
  import('./pages/AssetsWorkspace').then((m) => ({ default: m.AssetsWorkspace }));
export const loadPartiesWorkspace = () =>
  import('./pages/PartiesWorkspace').then((m) => ({ default: m.PartiesWorkspace }));
export const loadReportsWorkspace = () =>
  import('./pages/ReportsWorkspace').then((m) => ({ default: m.ReportsWorkspace }));
export const loadExtraModulesWorkspace = () =>
  import('./pages/ExtraModulesWorkspace').then((m) => ({ default: m.ExtraModulesWorkspace }));
export const loadOperationsWorkspaces = () =>
  import('./pages/OperationsWorkspaces').then((m) => ({ default: m.OperationsWorkspaces }));
export const loadEnterpriseSuiteWorkspace = () =>
  import('./pages/EnterpriseSuiteWorkspace').then((m) => ({ default: m.EnterpriseSuiteWorkspace }));

// Hoisted modal & overlay chunk loaders
export const loadAiAssistantModal = () =>
  import('./components/AiAssistantModal').then((m) => ({ default: m.AiAssistantModal }));
export const loadAiAssistantTools = () =>
  import('./components/AiAssistantTools').then((m) => ({ default: m.AiAssistantTools }));
export const loadEncryptedBackupModal = () =>
  import('./components/EncryptedBackupModal').then((m) => ({ default: m.EncryptedBackupModal }));
export const loadQuickCashflowModal = () =>
  import('./components/QuickCashflowModal').then((m) => ({ default: m.QuickCashflowModal }));
export const loadFreshStoreWizardModal = () =>
  import('./components/FreshStoreWizardModal').then((m) => ({ default: m.FreshStoreWizardModal }));
export const loadSettingsModal = () =>
  import('./components/SettingsModal').then((m) => ({ default: m.SettingsModal }));
export const loadPrintPreviewModal = () =>
  import('./components/PrintPreviewModal').then((m) => ({ default: m.PrintPreviewModal }));
export const loadSendToCustomerModal = () =>
  import('./components/SendToCustomerModal').then((m) => ({ default: m.SendToCustomerModal }));
export const loadGlobalModals = () => import('./components/GlobalModals');
export const loadParityOverlays = () => import('./components/ParityOverlays');
export const loadUtilityModals = () => import('./components/UtilityModals');
export const loadCloudConflictModal = () =>
  import('./components/CloudConflictModal').then((m) => ({ default: m.CloudConflictModal }));
export const loadCustomizationStudioDrawer = () =>
  import('./components/CustomizationStudioDrawer').then((m) => ({
    default: m.CustomizationStudioDrawer,
  }));
export const loadLiveRatesTickerRibbon = () =>
  import('./components/LiveRatesTickerRibbon').then((m) => ({
    default: m.LiveRatesTickerRibbon,
  }));

const warmed = new Set<string>();

function runOnce(key: string, loader: () => Promise<unknown>): void {
  if (warmed.has(key)) return;
  warmed.add(key);
  void loader().catch(() => {
    warmed.delete(key);
  });
}

export function warmAiChunks(): void {
  runOnce('ai-modal', loadAiAssistantModal);
  runOnce('ai-tools', loadAiAssistantTools);
}

export function warmQuickModalChunk(
  kind: 'global' | 'cashflow' | 'settings' | 'studio' | 'utility' | 'backup' | 'parity'
): void {
  switch (kind) {
    case 'global':
      runOnce('global-modals', loadGlobalModals);
      break;
    case 'cashflow':
      runOnce('quick-cashflow', loadQuickCashflowModal);
      break;
    case 'settings':
      runOnce('settings-modal', loadSettingsModal);
      break;
    case 'studio':
      runOnce('custom-studio', loadCustomizationStudioDrawer);
      break;
    case 'utility':
      runOnce('utility-modals', loadUtilityModals);
      break;
    case 'backup':
      runOnce('encrypted-backup', loadEncryptedBackupModal);
      break;
    case 'parity':
      runOnce('parity-overlays', loadParityOverlays);
      break;
  }
}

export function warmTabChunk(tab: NavTab | 'settings'): void {
  switch (tab) {
    case 'overview':
      return;
    case 'ledger':
    case 'accounts':
      runOnce('ws-ledger', loadLedgerWorkspace);
      return;
    case 'invoices':
      runOnce('ws-invoices', loadInvoicesWorkspace);
      return;
    case 'parties':
      runOnce('ws-parties', loadPartiesWorkspace);
      return;
    case 'inventory':
      runOnce('ws-inventory', loadInventoryWorkspace);
      return;
    case 'assets':
      runOnce('ws-assets', loadAssetsWorkspace);
      return;
    case 'reports':
      runOnce('ws-reports', loadReportsWorkspace);
      return;
    case 'currencies':
    case 'audit':
    case 'studio':
      runOnce('ws-extra', loadExtraModulesWorkspace);
      return;
    case 'finance-ops':
    case 'commercial':
    case 'warehouse-crm':
    case 'corporate':
      runOnce('ws-ops', loadOperationsWorkspaces);
      return;
    case 'enterprise-suite':
      runOnce('ws-enterprise', loadEnterpriseSuiteWorkspace);
      return;
    case 'settings':
      runOnce('settings-modal', loadSettingsModal);
      return;
  }
}

type IdleWindow = Window & {
  requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
  cancelIdleCallback?: (id: number) => void;
};

/**
 * Staggered background prefetch queue after login settle:
 * - Priority 1 (first idle slot): AI Assistant modal + tools + quick search/journal/cashflow
 * - Priority 2 (staggered ~360ms apart in idle frames): primary workspaces & drawers
 */
export function schedulePostLoginPrefetch(): () => void {
  if (typeof window === 'undefined') return () => {};
  const w = window as IdleWindow;
  let cancelled = false;
  let activeTimer: number | null = null;
  let activeIdle: number | null = null;

  const scheduleIdle = (cb: () => void, timeout = 2200) => {
    if (cancelled) return;
    if (typeof w.requestIdleCallback === 'function') {
      activeIdle = w.requestIdleCallback(() => {
        activeIdle = null;
        if (!cancelled) cb();
      }, { timeout });
    } else {
      activeTimer = window.setTimeout(() => {
        activeTimer = null;
        if (!cancelled) cb();
      }, 220);
    }
  };

  const conn = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection;
  const saveData = Boolean(conn?.saveData);

  const steps: Array<{ delay: number; run: () => void }> = [
    {
      delay: 280,
      run: () => {
        warmAiChunks();
        warmQuickModalChunk('global');
        warmQuickModalChunk('cashflow');
      },
    },
    ...(saveData
      ? []
      : [
          { delay: 340, run: () => warmTabChunk('invoices') },
          { delay: 340, run: () => warmTabChunk('ledger') },
          { delay: 340, run: () => warmTabChunk('parties') },
          { delay: 340, run: () => warmTabChunk('inventory') },
          { delay: 360, run: () => warmTabChunk('reports') },
          {
            delay: 360,
            run: () => {
              warmQuickModalChunk('settings');
              warmQuickModalChunk('studio');
            },
          },
          { delay: 400, run: () => warmTabChunk('assets') },
          { delay: 400, run: () => warmTabChunk('finance-ops') },
          {
            delay: 420,
            run: () => {
              warmTabChunk('currencies');
              warmTabChunk('enterprise-suite');
              warmQuickModalChunk('utility');
            },
          },
        ]),
  ];

  let idx = 0;
  const runNext = () => {
    if (cancelled || idx >= steps.length) return;
    const step = steps[idx++];
    activeTimer = window.setTimeout(() => {
      activeTimer = null;
      scheduleIdle(() => {
        step.run();
        runNext();
      });
    }, step.delay);
  };

  runNext();

  return () => {
    cancelled = true;
    if (activeTimer !== null) window.clearTimeout(activeTimer);
    if (activeIdle !== null && typeof w.cancelIdleCallback === 'function') {
      w.cancelIdleCallback(activeIdle);
    }
  };
}
