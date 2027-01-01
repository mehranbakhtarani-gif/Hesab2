import {
  AccountNode,
  AuditLogEntry,
  BankLoanRecord,
  BankTransaction,
  BomFormulaRecord,
  CashAccountRecord,
  ChequeItem,
  CompanyRegistryEntry,
  CompanySettings,
  CostCenterRecord,
  CurrencyRate,
  DyeLotRecord,
  EmployeeRecord,
  FifoCostLayer,
  FixedAsset,
  ImportDossier,
  InstallmentPlanRecord,
  InventoryItem,
  InvoicePrintSettings,
  InvoiceRecord,
  JournalEntry,
  NotificationItem,
  PairedPeerRecord,
  PartyRecord,
  PettyCashFund,
  RbacOperatorRecord,
  RecurringVoucherRule,
  SavedInvoiceFilterPreset,
  SubcontractJob,
  UserPreferences,
  UserRole,
  VoucherTemplateRecord,
  WarehouseMovement,
  WarehouseSlipRecord,
} from '../domain/types';
import {
  DEFAULT_COMPANY_SETTINGS,
  DEFAULT_CURRENCY_RATES,
  DEFAULT_INVOICE_FILTER_PRESETS,
  DEFAULT_INVOICE_SETTINGS,
  DEFAULT_USER_PREFERENCES,
} from '../domain/accountingData';
import {
  clearAllDeviceAuthCredentials,
  decryptPayloadWithVault,
  encryptPayloadWithVault,
  hasAnyEnrolledDevice,
  hasWrappedDekVault,
  isEncryptedVaultEnvelope,
  isVaultSessionUnlocked,
  type EncryptedVaultEnvelope,
} from '../auth';
import {
  loadAllIndexedDbKvRecords,
  mirrorToIndexedDb,
} from './indexedDbVault';
import {
  isValidWorkspaceMode,
  WORKSPACE_MODE_STORAGE_KEY,
  type WorkspaceMode,
} from '../services/workspaceMode';

export const STORAGE_KEYS = {
  journals: 'billion_hesab_journals_v2',
  invoices: 'billion_hesab_invoices_v2',
  cheques: 'billion_hesab_cheques_v2',
  assets: 'billion_hesab_assets_v2',
  inventory: 'billion_hesab_inventory_v2',
  movements: 'billion_hesab_movements_v2',
  fifoLayers: 'billion_hesab_fifo_layers_v2',
  bankTxs: 'billion_hesab_bank_txs_v2',
  auditLogs: 'billion_hesab_audit_logs_v2',
  notifications: 'billion_hesab_notifications_v2',
  company: 'billion_hesab_company_v2',
  invoiceSettings: 'billion_hesab_invoice_settings_v2',
  userPrefs: 'billion_hesab_user_prefs_v2',
  currencies: 'billion_hesab_currencies_v2',
  filterPresets: 'billion_hesab_filter_presets_v2',
  parties: 'billion_hesab_parties_v2',
  accounts: 'billion_hesab_accounts_v2',
  employees: 'billion_hesab_employees_v2',
  costCenters: 'billion_hesab_cost_centers_v2',
  subcontractJobs: 'billion_hesab_subcontract_jobs_v2',
  importDossiers: 'billion_hesab_import_dossiers_v2',
  pairedPeers: 'billion_hesab_paired_peers_v2',
  operators: 'billion_hesab_operators_v2',
  snapshots: 'billion_hesab_snapshots_v2',
  aiModels: 'billion_hesab_ai_models_v2',
  voucherTemplates: 'billion_hesab_voucher_tpls_v2',
  pettyCash: 'billion_hesab_petty_cash_v2',
  recurringVouchers: 'billion_hesab_recurring_v2',
  bankLoans: 'billion_hesab_loans_v2',
  dyeLots: 'billion_hesab_dyelots_v2',
  warehouseSlips: 'billion_hesab_slips_v2',
  bomFormulas: 'billion_hesab_bom_v2',
  installments: 'billion_hesab_installments_v2',
  pinnedInvoices: 'billion_hesab_pinned_inv_v2',
  columnPrefs: 'billion_hesab_column_prefs_v2',
  offlineQueue: 'billion_hesab_offline_queue_v2',
  followupNotes: 'billion_hesab_followup_notes_v2',
  chequeCalibration: 'billion_hesab_cheque_cal_v2',
  enterprisePlus: 'billion_hesab_enterprise_plus_v1',
  cashAccounts: 'bh_cash_accounts_v1',
  workspaceMode: WORKSPACE_MODE_STORAGE_KEY,
  role: 'billion_hesab_role_v2',
  theme: 'billion_hesab_theme_v2',
  themeMode: 'billion_hesab_theme_mode_v2',
} as const;

export const DEFAULT_COMPANY_ID = 'co-default';
export const PUBLIC_COMPANY_TITLE_KEY = 'billion_hesab_public_title_v1';
export const ACTIVE_COMPANY_ID_KEY = 'billion_hesab_active_company_id_v1';
export const COMPANY_REGISTRY_KEY = 'billion_hesab_companies_registry_v1';
const LEGACY_PUBLIC_LOGIN_META_KEY = 'billion_hesab_public_login_meta_v1';

export interface CompanyRegistryMetadata {
  activeCompanyId: string;
  companies: CompanyRegistryEntry[];
}

const GLOBAL_UNSCOPED_KEYS = new Set<string>([
  STORAGE_KEYS.role,
  STORAGE_KEYS.userPrefs,
  STORAGE_KEYS.operators,
  STORAGE_KEYS.pairedPeers,
  STORAGE_KEYS.aiModels,
  STORAGE_KEYS.columnPrefs,
  STORAGE_KEYS.chequeCalibration,
  STORAGE_KEYS.theme,
  STORAGE_KEYS.themeMode,
]);

const COMPANY_SCOPED_BASE_KEYS = new Set<string>(
  Object.values(STORAGE_KEYS).filter((k) => !GLOBAL_UNSCOPED_KEYS.has(k))
);

const NON_SENSITIVE_BOOT_BASE_KEYS = new Set<string>([
  STORAGE_KEYS.theme,
  STORAGE_KEYS.themeMode,
  STORAGE_KEYS.workspaceMode,
]);

let activeCompanyIdCache: string | null = null;

function isCompanyScopedBaseKey(key: string): boolean {
  return COMPANY_SCOPED_BASE_KEYS.has(key);
}

function isNonSensitiveBootKey(resolvedKey: string): boolean {
  if (NON_SENSITIVE_BOOT_BASE_KEYS.has(resolvedKey)) return true;
  const idx = resolvedKey.indexOf('__co_');
  if (idx > 0) {
    return NON_SENSITIVE_BOOT_BASE_KEYS.has(resolvedKey.slice(0, idx));
  }
  return false;
}

function matchesCompanyKey(resolvedKey: string, baseKey: string): boolean {
  return resolvedKey === baseKey || resolvedKey.startsWith(`${baseKey}__co_`);
}

export function getActiveCompanyId(): string {
  if (activeCompanyIdCache) return activeCompanyIdCache;
  const ls = getLsSafe();
  if (ls) {
    try {
      const saved = ls.getItem(ACTIVE_COMPANY_ID_KEY);
      if (saved && saved.trim()) {
        activeCompanyIdCache = saved.trim();
        return activeCompanyIdCache;
      }
    } catch {
      // ignore
    }
  }
  activeCompanyIdCache = DEFAULT_COMPANY_ID;
  return DEFAULT_COMPANY_ID;
}

export function setActiveCompanyId(companyId: string): string {
  const clean = (companyId || DEFAULT_COMPANY_ID).trim() || DEFAULT_COMPANY_ID;
  activeCompanyIdCache = clean;
  const ls = getLsSafe();
  if (ls) {
    try {
      ls.setItem(ACTIVE_COMPANY_ID_KEY, clean);
    } catch {
      // ignore
    }
  }
  return clean;
}

export function resolveCompanyStorageKey(baseKey: string, companyId?: string): string {
  if (!isCompanyScopedBaseKey(baseKey)) return baseKey;
  const cid = (companyId ?? getActiveCompanyId()).trim() || DEFAULT_COMPANY_ID;
  if (cid === DEFAULT_COMPANY_ID) return baseKey;
  return `${baseKey}__co_${cid}`;
}

export function getAllScopedStorageKeys(companyId?: string): string[] {
  const cid = (companyId ?? getActiveCompanyId()).trim() || DEFAULT_COMPANY_ID;
  return Array.from(new Set(Object.values(STORAGE_KEYS).map((k) => resolveCompanyStorageKey(k, cid))));
}

function buildDefaultCompaniesList(): CompanyRegistryEntry[] {
  const ls = getLsSafe();
  let defaultTitle = DEFAULT_COMPANY_SETTINGS.companyName;
  if (ls) {
    try {
      const t = ls.getItem(PUBLIC_COMPANY_TITLE_KEY);
      if (t && t.trim()) defaultTitle = t.trim();
    } catch {
      // ignore
    }
  }
  return [
    {
      id: DEFAULT_COMPANY_ID,
      companyName: defaultTitle,
      fiscalYear: DEFAULT_COMPANY_SETTINGS.fiscalYear,
      availableFiscalYears: [DEFAULT_COMPANY_SETTINGS.fiscalYear, '1405', '1403'],
      createdAtIso: new Date().toISOString(),
    },
  ];
}

export function readCompanyRegistry(): CompanyRegistryMetadata {
  const activeCompanyId = getActiveCompanyId();
  const ls = getLsSafe();
  if (!ls) {
    return {
      activeCompanyId,
      companies: buildDefaultCompaniesList(),
    };
  }
  try {
    const raw = ls.getItem(COMPANY_REGISTRY_KEY) ?? ls.getItem(LEGACY_PUBLIC_LOGIN_META_KEY);
    if (!raw) {
      return {
        activeCompanyId,
        companies: buildDefaultCompaniesList(),
      };
    }
    const parsed = JSON.parse(raw) as Partial<CompanyRegistryMetadata>;
    const companies =
      Array.isArray(parsed.companies) && parsed.companies.length > 0
        ? parsed.companies
        : buildDefaultCompaniesList();
    return {
      activeCompanyId:
        typeof parsed.activeCompanyId === 'string' && parsed.activeCompanyId.trim()
          ? parsed.activeCompanyId.trim()
          : activeCompanyId,
      companies,
    };
  } catch {
    return {
      activeCompanyId,
      companies: buildDefaultCompaniesList(),
    };
  }
}

function writeCompanyRegistry(meta: CompanyRegistryMetadata): void {
  const ls = getLsSafe();
  if (!ls) return;
  try {
    ls.setItem(COMPANY_REGISTRY_KEY, JSON.stringify(meta));
    ls.removeItem(LEGACY_PUBLIC_LOGIN_META_KEY);
  } catch {
    // ignore quota errors
  }
}

export function syncCompanyRegistry(params: {
  companyId?: string;
  company?: CompanySettings;
}): CompanyRegistryMetadata {
  const meta = readCompanyRegistry();
  const targetCid = (params.companyId ?? getActiveCompanyId()).trim() || DEFAULT_COMPANY_ID;
  const nextCompanies = [...meta.companies];
  if (params.company) {
    const fy = (params.company.fiscalYear || DEFAULT_COMPANY_SETTINGS.fiscalYear).trim();
    const idx = nextCompanies.findIndex((c) => c.id === targetCid);
    if (idx >= 0) {
      const existing = nextCompanies[idx];
      const years = Array.from(new Set([fy, ...(existing.availableFiscalYears ?? [])].filter(Boolean)));
      nextCompanies[idx] = {
        ...existing,
        companyName: params.company.companyName || existing.companyName,
        fiscalYear: fy,
        availableFiscalYears: years,
      };
    } else {
      nextCompanies.push({
        id: targetCid,
        companyName: params.company.companyName || DEFAULT_COMPANY_SETTINGS.companyName,
        fiscalYear: fy,
        availableFiscalYears: Array.from(new Set([fy, '1404', '1405'])),
        createdAtIso: new Date().toISOString(),
      });
    }
  }

  const updated: CompanyRegistryMetadata = {
    activeCompanyId: targetCid,
    companies: nextCompanies,
  };
  writeCompanyRegistry(updated);
  return updated;
}

export function registerOrSelectCompany(input: {
  id?: string;
  companyName: string;
  fiscalYear: string;
}): CompanyRegistryEntry {
  const meta = readCompanyRegistry();
  const cleanName = input.companyName.trim() || DEFAULT_COMPANY_SETTINGS.companyName;
  const cleanFy = input.fiscalYear.trim() || DEFAULT_COMPANY_SETTINGS.fiscalYear;
  const existing =
    (input.id ? meta.companies.find((c) => c.id === input.id) : undefined) ??
    meta.companies.find((c) => c.companyName.trim() === cleanName);

  if (existing) {
    const updatedEntry: CompanyRegistryEntry = {
      ...existing,
      companyName: cleanName,
      fiscalYear: cleanFy,
      availableFiscalYears: Array.from(new Set([cleanFy, ...(existing.availableFiscalYears ?? [])])),
    };
    const nextCompanies = meta.companies.map((c) => (c.id === updatedEntry.id ? updatedEntry : c));
    writeCompanyRegistry({ activeCompanyId: updatedEntry.id, companies: nextCompanies });
    setActiveCompanyId(updatedEntry.id);
    updatePublicCompanyTitleCache({ companyName: cleanName });
    return updatedEntry;
  }

  const created: CompanyRegistryEntry = {
    id: input.id?.trim() || `co-${Date.now().toString(36)}`,
    companyName: cleanName,
    fiscalYear: cleanFy,
    availableFiscalYears: Array.from(new Set([cleanFy, '1404', '1405'])),
    createdAtIso: new Date().toISOString(),
  };
  writeCompanyRegistry({
    activeCompanyId: created.id,
    companies: [...meta.companies, created],
  });
  setActiveCompanyId(created.id);
  updatePublicCompanyTitleCache({ companyName: cleanName });
  return created;
}

export interface VersionedStorageEnvelope {
  __bhEnv: 1;
  rev: number;
  updatedAtMs: number;
  spilledToIdb?: boolean;
  enc?: EncryptedVaultEnvelope;
  data?: unknown;
}

export interface SaveStoredResult {
  ok: boolean;
  rev: number;
  quotaExceeded: boolean;
  persistedToIdb?: boolean;
  error?: string;
}

export interface VaultHydrationReport {
  hydratedValues: Record<string, unknown>;
  newerFromIdbKeys: string[];
  migratedPlaintextKeys: string[];
  quotaSpilledKeys: string[];
  detectedWorkspaceMode: WorkspaceMode;
}

interface CacheEntry {
  rev: number;
  updatedAtMs: number;
  value: unknown;
}

const hydratedCache = new Map<string, CacheEntry>();
const pendingWriteChains = new Map<string, Promise<SaveStoredResult>>();
const quotaSpilledKeys = new Set<string>();
const quotaListeners = new Set<(info: { key: string; rev: number }) => void>();

function getLsSafe(): Storage | null {
  if (typeof globalThis === 'undefined') return null;
  try {
    return (globalThis as { localStorage?: Storage }).localStorage ?? null;
  } catch {
    return null;
  }
}

function isStorageEnvelope(raw: unknown): raw is VersionedStorageEnvelope {
  return Boolean(
    raw &&
      typeof raw === 'object' &&
      (raw as VersionedStorageEnvelope).__bhEnv === 1 &&
      typeof (raw as VersionedStorageEnvelope).rev === 'number'
  );
}

function isQuotaError(err: unknown): boolean {
  if (!err) return false;
  if (typeof DOMException !== 'undefined' && err instanceof DOMException) {
    return err.name === 'QuotaExceededError' || err.name === 'NS_ERROR_DOM_QUOTA_REACHED' || err.code === 22 || err.code === 1014;
  }
  const name = typeof (err as { name?: unknown }).name === 'string' ? (err as { name: string }).name : '';
  const msg = typeof (err as { message?: unknown }).message === 'string' ? (err as { message: string }).message.toLowerCase() : '';
  return name.includes('Quota') || msg.includes('quota');
}

function mergeWithFallback<T>(parsed: unknown, fallback: T): T {
  if (parsed === undefined || parsed === null) return fallback;
  if (Array.isArray(fallback)) {
    return (Array.isArray(parsed) ? parsed : fallback) as T;
  }
  if (typeof fallback === 'object' && fallback !== null && typeof parsed === 'object') {
    return { ...fallback, ...(parsed as Record<string, unknown>) } as T;
  }
  return parsed as T;
}

function notifyQuotaExceeded(key: string, rev: number): void {
  quotaSpilledKeys.add(key);
  quotaListeners.forEach((cb) => {
    try {
      cb({ key, rev });
    } catch {
      // ignore listener errors
    }
  });
  if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
    window.dispatchEvent(new CustomEvent('bh-storage-quota-exceeded', { detail: { key, rev } }));
  }
}

export function subscribeQuotaExceeded(cb: (info: { key: string; rev: number }) => void): () => void {
  quotaListeners.add(cb);
  return () => {
    quotaListeners.delete(cb);
  };
}

export function getQuotaSpilledKeys(): string[] {
  return Array.from(quotaSpilledKeys);
}

export function readPublicCompanyTitle(fallback = 'شرکت بازرگانی و تولیدی بیلیون حساب'): string {
  const ls = getLsSafe();
  if (!ls) return fallback;
  try {
    const pub = ls.getItem(PUBLIC_COMPANY_TITLE_KEY);
    if (pub) {
      const parsed = JSON.parse(pub) as { companyName?: unknown };
      if (typeof parsed?.companyName === 'string' && parsed.companyName.trim()) {
        return parsed.companyName.trim();
      }
    }
    const legacy = ls.getItem(STORAGE_KEYS.company);
    if (legacy) {
      const parsed = JSON.parse(legacy) as { companyName?: unknown; __bhEnv?: number };
      if (!parsed?.__bhEnv && typeof parsed?.companyName === 'string' && parsed.companyName.trim()) {
        return parsed.companyName.trim();
      }
    }
  } catch {
    // ignore
  }
  return fallback;
}

function updatePublicCompanyTitleCache(value: unknown): void {
  const ls = getLsSafe();
  if (!ls || !value || typeof value !== 'object') return;
  const companyName = (value as { companyName?: unknown }).companyName;
  if (typeof companyName === 'string' && companyName.trim()) {
    try {
      ls.setItem(PUBLIC_COMPANY_TITLE_KEY, JSON.stringify({ companyName: companyName.trim() }));
    } catch {
      // ignore
    }
  }
}

export function loadStored<T>(key: string, fallback: T): T {
  const resolvedKey = resolveCompanyStorageKey(key);
  const cached = hydratedCache.get(resolvedKey);
  if (cached !== undefined) {
    return mergeWithFallback(cached.value, fallback);
  }

  const ls = getLsSafe();
  if (!ls) return fallback;
  try {
    const raw = ls.getItem(resolvedKey);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as unknown;

    if (isStorageEnvelope(parsed)) {
      if (parsed.enc || parsed.spilledToIdb) {
        // Encrypted or spilled payload cannot be parsed synchronously before async hydration
        return fallback;
      }
      if ('data' in parsed) {
        hydratedCache.set(resolvedKey, {
          rev: parsed.rev,
          updatedAtMs: parsed.updatedAtMs,
          value: parsed.data,
        });
        return mergeWithFallback(parsed.data, fallback);
      }
      return fallback;
    }

    if (isEncryptedVaultEnvelope(parsed)) {
      return fallback;
    }

    // Legacy unencrypted localStorage value (for pre-upgrade migration or non-sensitive values)
    hydratedCache.set(resolvedKey, { rev: 0, updatedAtMs: 0, value: parsed });
    return mergeWithFallback(parsed, fallback);
  } catch {
    return fallback;
  }
}

function writeLocalStorageEnvelopeWithQuotaFallback(
  ls: Storage,
  key: string,
  envelope: VersionedStorageEnvelope
): { ok: boolean; quotaExceeded: boolean } {
  try {
    ls.setItem(key, JSON.stringify(envelope));
    quotaSpilledKeys.delete(key);
    return { ok: true, quotaExceeded: false };
  } catch (err) {
    const quota = isQuotaError(err);
    // Free up stale entry and write minimal spill pointer so localStorage never retains older revision
    try {
      ls.removeItem(key);
      const pointer: VersionedStorageEnvelope = {
        __bhEnv: 1,
        rev: envelope.rev,
        updatedAtMs: envelope.updatedAtMs,
        spilledToIdb: true,
      };
      ls.setItem(key, JSON.stringify(pointer));
    } catch {
      // even minimal pointer failed (0 bytes available); IDB still holds authoritative newer rev
    }
    notifyQuotaExceeded(key, envelope.rev);
    return { ok: false, quotaExceeded: quota || true };
  }
}

export function saveStored<T>(key: string, value: T): SaveStoredResult {
  const resolvedKey = resolveCompanyStorageKey(key);
  const prev = hydratedCache.get(resolvedKey);
  const rev = (prev?.rev ?? 0) + 1;
  const updatedAtMs = Date.now();
  hydratedCache.set(resolvedKey, { rev, updatedAtMs, value });

  if (matchesCompanyKey(resolvedKey, STORAGE_KEYS.company)) {
    updatePublicCompanyTitleCache(value);
    syncCompanyRegistry({ company: value as CompanySettings });
  }

  const ls = getLsSafe();
  const isSensitive = !isNonSensitiveBootKey(resolvedKey);

  if (!isSensitive) {
    const env: VersionedStorageEnvelope = {
      __bhEnv: 1,
      rev,
      updatedAtMs,
      data: value,
    };
    const lsRes = ls ? writeLocalStorageEnvelopeWithQuotaFallback(ls, resolvedKey, env) : { ok: true, quotaExceeded: false };
    const p = mirrorToIndexedDb(resolvedKey, env, { rev, updatedAtMs }).then((idbOk) => ({
      ok: lsRes.ok || idbOk,
      rev,
      quotaExceeded: lsRes.quotaExceeded,
      persistedToIdb: idbOk,
    }));
    pendingWriteChains.set(resolvedKey, p);
    return { ok: lsRes.ok, rev, quotaExceeded: lsRes.quotaExceeded };
  }

  const prevChain = pendingWriteChains.get(resolvedKey) ?? Promise.resolve<SaveStoredResult>({ ok: true, rev: 0, quotaExceeded: false });
  const nextChain = prevChain
    .catch(() => ({ ok: true, rev: 0, quotaExceeded: false }))
    .then(async (): Promise<SaveStoredResult> => {
      let envelope: VersionedStorageEnvelope;
      if (isVaultSessionUnlocked()) {
        const enc = await encryptPayloadWithVault(JSON.stringify(value));
        envelope = {
          __bhEnv: 1,
          rev,
          updatedAtMs,
          enc,
        };
      } else if (hasAnyEnrolledDevice() || hasWrappedDekVault()) {
        // Never downgrade/write plaintext when vault exists and is locked
        return {
          ok: false,
          rev,
          quotaExceeded: false,
          error: 'vault_locked',
        };
      } else {
        // Headless test fallback when no auth vault exists
        envelope = {
          __bhEnv: 1,
          rev,
          updatedAtMs,
          data: value,
        };
      }

      // Write authoritative encrypted record to IndexedDB first, then localStorage
      const idbOk = await mirrorToIndexedDb(resolvedKey, envelope, { rev, updatedAtMs });
      const lsRes = ls ? writeLocalStorageEnvelopeWithQuotaFallback(ls, resolvedKey, envelope) : { ok: true, quotaExceeded: false };
      return {
        ok: lsRes.ok || idbOk,
        rev,
        quotaExceeded: lsRes.quotaExceeded,
        persistedToIdb: idbOk,
      };
    });

  pendingWriteChains.set(resolvedKey, nextChain);
  return { ok: true, rev, quotaExceeded: quotaSpilledKeys.has(resolvedKey) };
}

export async function flushPendingStorageWrites(): Promise<SaveStoredResult[]> {
  const chains = Array.from(pendingWriteChains.values());
  if (chains.length === 0) return [];
  return Promise.all(chains);
}

interface ParsedSide {
  present: boolean;
  rev: number;
  updatedAtMs: number;
  spilledToIdb: boolean;
  enc?: EncryptedVaultEnvelope;
  data?: unknown;
  legacyPlain?: boolean;
}

function parseLocalStorageSide(rawStr: string | null): ParsedSide {
  if (!rawStr) {
    return { present: false, rev: -1, updatedAtMs: -1, spilledToIdb: false };
  }
  try {
    const parsed = JSON.parse(rawStr) as unknown;
    if (isStorageEnvelope(parsed)) {
      return {
        present: true,
        rev: parsed.rev,
        updatedAtMs: parsed.updatedAtMs ?? 0,
        spilledToIdb: Boolean(parsed.spilledToIdb),
        enc: parsed.enc,
        data: parsed.data,
      };
    }
    if (isEncryptedVaultEnvelope(parsed)) {
      return { present: true, rev: 0, updatedAtMs: 0, spilledToIdb: false, enc: parsed };
    }
    return { present: true, rev: 0, updatedAtMs: 0, spilledToIdb: false, data: parsed, legacyPlain: true };
  } catch {
    return { present: false, rev: -1, updatedAtMs: -1, spilledToIdb: false };
  }
}

function parseIndexedDbSide(
  rec: { value: unknown; rev: number; updatedAtMs: number } | undefined
): ParsedSide {
  if (!rec || rec.value === undefined) {
    return { present: false, rev: -1, updatedAtMs: -1, spilledToIdb: false };
  }
  const v = rec.value;
  if (isStorageEnvelope(v)) {
    return {
      present: true,
      rev: Math.max(rec.rev, v.rev),
      updatedAtMs: Math.max(rec.updatedAtMs, v.updatedAtMs ?? 0),
      spilledToIdb: Boolean(v.spilledToIdb),
      enc: v.enc,
      data: v.data,
    };
  }
  if (isEncryptedVaultEnvelope(v)) {
    return {
      present: true,
      rev: rec.rev,
      updatedAtMs: rec.updatedAtMs,
      spilledToIdb: false,
      enc: v,
    };
  }
  return {
    present: true,
    rev: rec.rev,
    updatedAtMs: rec.updatedAtMs,
    spilledToIdb: false,
    data: v,
    legacyPlain: true,
  };
}

async function decodeParsedSide(side: ParsedSide): Promise<{ decoded: unknown; wasEncrypted: boolean } | null> {
  if (!side.present) return null;
  if (side.enc) {
    if (!isVaultSessionUnlocked()) return null;
    const json = await decryptPayloadWithVault(side.enc);
    return { decoded: JSON.parse(json) as unknown, wasEncrypted: true };
  }
  if ('data' in side && side.data !== undefined) {
    return { decoded: side.data, wasEncrypted: false };
  }
  return null;
}

/**
 * Reconciles every key across localStorage and IndexedDB by monotonic revision & updatedAtMs,
 * preventing stale localStorage after QuotaExceededError from overwriting newer IndexedDB data.
 */
export async function reconcileAndHydrateVault(
  expectedKeys: string[]
): Promise<VaultHydrationReport> {
  await flushPendingStorageWrites();

  const ls = getLsSafe();
  const idbRecords = await loadAllIndexedDbKvRecords();

  const hydratedValues: Record<string, unknown> = {};
  const newerFromIdbKeys: string[] = [];
  const migratedPlaintextKeys: string[] = [];
  const spilledOnHydrate: string[] = [];

  for (const key of expectedKeys) {
    const lsRaw = ls ? ls.getItem(key) : null;
    const lsSide = parseLocalStorageSide(lsRaw);
    const idbSide = parseIndexedDbSide(idbRecords[key]);

    if (!lsSide.present && !idbSide.present) continue;

    let winner: 'idb' | 'ls';
    if (idbSide.present && !lsSide.present) {
      winner = 'idb';
    } else if (!idbSide.present && lsSide.present) {
      winner = 'ls';
    } else if (lsSide.spilledToIdb && !lsSide.enc && lsSide.data === undefined && idbSide.present) {
      winner = 'idb';
    } else if (idbSide.rev > lsSide.rev) {
      winner = 'idb';
    } else if (lsSide.rev > idbSide.rev) {
      winner = 'ls';
    } else {
      winner = idbSide.updatedAtMs >= lsSide.updatedAtMs ? 'idb' : 'ls';
    }

    const chosenSide = winner === 'idb' ? idbSide : lsSide;
    let decodedObj: { decoded: unknown; wasEncrypted: boolean } | null = null;
    try {
      decodedObj = await decodeParsedSide(chosenSide);
    } catch {
      // If winner cannot be decoded (e.g. corrupt), try fallback to the other side
      const altSide = winner === 'idb' ? lsSide : idbSide;
      try {
        decodedObj = await decodeParsedSide(altSide);
        winner = winner === 'idb' ? 'ls' : 'idb';
      } catch {
        decodedObj = null;
      }
    }

    if (!decodedObj) continue;

    const chosenRev = Math.max(1, chosenSide.rev, hydratedCache.get(key)?.rev ?? 0);
    const chosenTs = Math.max(chosenSide.updatedAtMs, 0);

    hydratedCache.set(key, {
      rev: chosenRev,
      updatedAtMs: chosenTs,
      value: decodedObj.decoded,
    });
    hydratedValues[key] = decodedObj.decoded;

    if (matchesCompanyKey(key, STORAGE_KEYS.company)) {
      updatePublicCompanyTitleCache(decodedObj.decoded);
      syncCompanyRegistry({ company: decodedObj.decoded as CompanySettings });
    }

    if (winner === 'idb' && (!lsSide.present || lsSide.spilledToIdb || idbSide.rev > lsSide.rev || idbSide.updatedAtMs > lsSide.updatedAtMs)) {
      newerFromIdbKeys.push(key);
    }

    const isSensitive = !isNonSensitiveBootKey(key);
    // Migrate legacy plaintext OR backfill missing/stale localStorage/IDB cleanly
    if (isSensitive && isVaultSessionUnlocked() && (!decodedObj.wasEncrypted || !idbSide.present || winner === 'ls' || (winner === 'idb' && !lsSide.spilledToIdb))) {
      const enc = await encryptPayloadWithVault(JSON.stringify(decodedObj.decoded));
      const nextEnv: VersionedStorageEnvelope = {
        __bhEnv: 1,
        rev: chosenRev,
        updatedAtMs: chosenTs || Date.now(),
        enc,
      };
      if (!decodedObj.wasEncrypted) {
        migratedPlaintextKeys.push(key);
      }
      if (!idbSide.present || winner === 'ls' || !decodedObj.wasEncrypted) {
        await mirrorToIndexedDb(key, nextEnv, { rev: nextEnv.rev, updatedAtMs: nextEnv.updatedAtMs });
      }
      if (ls && (!lsSide.present || !decodedObj.wasEncrypted || (winner === 'idb' && !lsSide.spilledToIdb))) {
        const res = writeLocalStorageEnvelopeWithQuotaFallback(ls, key, nextEnv);
        if (res.quotaExceeded) spilledOnHydrate.push(key);
      }
    } else if (winner === 'idb' && ls && !lsSide.spilledToIdb && chosenSide.data !== undefined) {
      const plainEnv: VersionedStorageEnvelope = {
        __bhEnv: 1,
        rev: chosenRev,
        updatedAtMs: chosenTs || Date.now(),
        data: decodedObj.decoded,
      };
      const res = writeLocalStorageEnvelopeWithQuotaFallback(ls, key, plainEnv);
      if (res.quotaExceeded) spilledOnHydrate.push(key);
    }
  }

  // Determine workspaceMode (preserving backward compatibility for existing pre-upgrade vaults)
  const resolvedModeKey = resolveCompanyStorageKey(STORAGE_KEYS.workspaceMode);
  const resolvedJournalsKey = resolveCompanyStorageKey(STORAGE_KEYS.journals);
  const resolvedInvoicesKey = resolveCompanyStorageKey(STORAGE_KEYS.invoices);
  let detectedWorkspaceMode: WorkspaceMode = 'uninitialized';
  const rawMode = hydratedValues[resolvedModeKey] ?? hydratedValues[STORAGE_KEYS.workspaceMode];
  if (isValidWorkspaceMode(rawMode)) {
    detectedWorkspaceMode = rawMode;
  } else if (getActiveCompanyId() === DEFAULT_COMPANY_ID && hasRealStoreStarted()) {
    detectedWorkspaceMode = 'real';
  } else if (
    (Array.isArray(hydratedValues[resolvedJournalsKey]) && (hydratedValues[resolvedJournalsKey] as unknown[]).length > 0) ||
    (Array.isArray(hydratedValues[resolvedInvoicesKey]) && (hydratedValues[resolvedInvoicesKey] as unknown[]).length > 0)
  ) {
    detectedWorkspaceMode = 'demo';
  }
  hydratedCache.set(resolvedModeKey, {
    rev: Math.max(1, hydratedCache.get(resolvedModeKey)?.rev ?? 0),
    updatedAtMs: Date.now(),
    value: detectedWorkspaceMode,
  });
  hydratedValues[resolvedModeKey] = detectedWorkspaceMode;

  return {
    hydratedValues,
    newerFromIdbKeys,
    migratedPlaintextKeys,
    quotaSpilledKeys: Array.from(new Set([...quotaSpilledKeys, ...spilledOnHydrate])),
    detectedWorkspaceMode,
  };
}

export function getWorkspaceModeStored(): WorkspaceMode {
  const resolvedKey = resolveCompanyStorageKey(STORAGE_KEYS.workspaceMode);
  const cached = hydratedCache.get(resolvedKey)?.value;
  if (isValidWorkspaceMode(cached)) return cached;
  const loaded = loadStored<unknown>(STORAGE_KEYS.workspaceMode, 'uninitialized');
  if (isValidWorkspaceMode(loaded)) return loaded;
  if (getActiveCompanyId() === DEFAULT_COMPANY_ID && hasRealStoreStarted()) return 'real';
  return 'uninitialized';
}

export function setWorkspaceModeStored(mode: WorkspaceMode): void {
  saveStored(STORAGE_KEYS.workspaceMode, mode);
  if (mode === 'real' && getActiveCompanyId() === DEFAULT_COMPANY_ID) {
    markRealStoreStarted();
  }
  if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
    window.dispatchEvent(new CustomEvent('bh-workspace-mode-changed', { detail: mode }));
  }
}

export function resetStorageRuntimeCacheForTests(): void {
  hydratedCache.clear();
  pendingWriteChains.clear();
  quotaSpilledKeys.clear();
  activeCompanyIdCache = null;
}

export interface FullBackupSnapshot {
  version: number;
  exportedAt: string;
  role: UserRole;
  workspaceMode?: WorkspaceMode;
  company: CompanySettings;
  invoiceSettings: InvoicePrintSettings;
  userPrefs: UserPreferences;
  currencies: CurrencyRate[];
  journals: JournalEntry[];
  invoices: InvoiceRecord[];
  cheques: ChequeItem[];
  assets: FixedAsset[];
  inventory: InventoryItem[];
  movements: WarehouseMovement[];
  fifoLayers?: FifoCostLayer[];
  bankTxs: BankTransaction[];
  auditLogs: AuditLogEntry[];
  notifications: NotificationItem[];
  filterPresets: SavedInvoiceFilterPreset[];
  accounts?: AccountNode[];
  parties?: PartyRecord[];
  employees?: EmployeeRecord[];
  costCenters?: CostCenterRecord[];
  subcontractJobs?: SubcontractJob[];
  importDossiers?: ImportDossier[];
  pairedPeers?: PairedPeerRecord[];
  operators?: RbacOperatorRecord[];
  voucherTemplates?: VoucherTemplateRecord[];
  pettyCash?: PettyCashFund[];
  recurringVouchers?: RecurringVoucherRule[];
  bankLoans?: BankLoanRecord[];
  dyeLots?: DyeLotRecord[];
  warehouseSlips?: WarehouseSlipRecord[];
  bomFormulas?: BomFormulaRecord[];
  installments?: InstallmentPlanRecord[];
  pinnedInvoices?: string[];
  cashAccounts?: CashAccountRecord[];
  enterprisePlus?: Record<string, unknown>;
  crmLeads?: unknown[];
  supportTickets?: unknown[];
  procurementState?: Record<string, unknown>;
  customSchema?: Record<string, unknown>;
  approvalDecisions?: Record<string, unknown>;
  customReportTemplates?: unknown[];
}

export function createFullBackupSnapshot(): FullBackupSnapshot {
  return {
    version: 6,
    exportedAt: new Date().toISOString(),
    role: loadStored<UserRole>(STORAGE_KEYS.role, 'chief_accountant'),
    workspaceMode: getWorkspaceModeStored(),
    company: loadStored(STORAGE_KEYS.company, DEFAULT_COMPANY_SETTINGS),
    invoiceSettings: loadStored(STORAGE_KEYS.invoiceSettings, DEFAULT_INVOICE_SETTINGS),
    userPrefs: loadStored(STORAGE_KEYS.userPrefs, DEFAULT_USER_PREFERENCES),
    currencies: loadStored(STORAGE_KEYS.currencies, DEFAULT_CURRENCY_RATES),
    journals: loadStored<JournalEntry[]>(STORAGE_KEYS.journals, []),
    invoices: loadStored<InvoiceRecord[]>(STORAGE_KEYS.invoices, []),
    cheques: loadStored<ChequeItem[]>(STORAGE_KEYS.cheques, []),
    assets: loadStored<FixedAsset[]>(STORAGE_KEYS.assets, []),
    inventory: loadStored<InventoryItem[]>(STORAGE_KEYS.inventory, []),
    movements: loadStored<WarehouseMovement[]>(STORAGE_KEYS.movements, []),
    fifoLayers: loadStored<FifoCostLayer[]>(STORAGE_KEYS.fifoLayers, []),
    bankTxs: loadStored<BankTransaction[]>(STORAGE_KEYS.bankTxs, []),
    auditLogs: loadStored<AuditLogEntry[]>(STORAGE_KEYS.auditLogs, []),
    notifications: loadStored<NotificationItem[]>(STORAGE_KEYS.notifications, []),
    filterPresets: loadStored(STORAGE_KEYS.filterPresets, DEFAULT_INVOICE_FILTER_PRESETS),
    accounts: loadStored<AccountNode[]>(STORAGE_KEYS.accounts, []),
    parties: loadStored<PartyRecord[]>(STORAGE_KEYS.parties, []),
    employees: loadStored<EmployeeRecord[]>(STORAGE_KEYS.employees, []),
    costCenters: loadStored<CostCenterRecord[]>(STORAGE_KEYS.costCenters, []),
    subcontractJobs: loadStored<SubcontractJob[]>(STORAGE_KEYS.subcontractJobs, []),
    importDossiers: loadStored<ImportDossier[]>(STORAGE_KEYS.importDossiers, []),
    pairedPeers: loadStored<PairedPeerRecord[]>(STORAGE_KEYS.pairedPeers, []),
    operators: loadStored<RbacOperatorRecord[]>(STORAGE_KEYS.operators, []),
    voucherTemplates: loadStored<VoucherTemplateRecord[]>(STORAGE_KEYS.voucherTemplates, []),
    pettyCash: loadStored<PettyCashFund[]>(STORAGE_KEYS.pettyCash, []),
    recurringVouchers: loadStored<RecurringVoucherRule[]>(STORAGE_KEYS.recurringVouchers, []),
    bankLoans: loadStored<BankLoanRecord[]>(STORAGE_KEYS.bankLoans, []),
    dyeLots: loadStored<DyeLotRecord[]>(STORAGE_KEYS.dyeLots, []),
    warehouseSlips: loadStored<WarehouseSlipRecord[]>(STORAGE_KEYS.warehouseSlips, []),
    bomFormulas: loadStored<BomFormulaRecord[]>(STORAGE_KEYS.bomFormulas, []),
    installments: loadStored<InstallmentPlanRecord[]>(STORAGE_KEYS.installments, []),
    pinnedInvoices: loadStored<string[]>(STORAGE_KEYS.pinnedInvoices, []),
    cashAccounts: loadStored<CashAccountRecord[]>(STORAGE_KEYS.cashAccounts, []),
    enterprisePlus: loadStored<Record<string, unknown> | undefined>(STORAGE_KEYS.enterprisePlus, undefined),
    crmLeads: loadStored<unknown[]>('bh_crm_leads_v1', []),
    supportTickets: loadStored<unknown[]>('bh_support_tickets_v1', []),
    procurementState: loadStored<Record<string, unknown> | undefined>('bh_procurement_state_v1', undefined),
    customSchema: loadStored<Record<string, unknown> | undefined>('bh_custom_schema_v1', undefined),
    approvalDecisions: loadStored<Record<string, unknown>>('bh_approval_decisions_v1', {}),
    customReportTemplates: loadStored<unknown[]>('bh_custom_report_templates_v1', []),
  };
}

export function restoreErpExtensionModules(snap: Partial<FullBackupSnapshot>): number {
  let restored = 0;
  if (Array.isArray(snap.crmLeads)) {
    saveStored('bh_crm_leads_v1', snap.crmLeads);
    restored += 1;
  }
  if (Array.isArray(snap.supportTickets)) {
    saveStored('bh_support_tickets_v1', snap.supportTickets);
    restored += 1;
  }
  if (snap.procurementState && typeof snap.procurementState === 'object') {
    saveStored('bh_procurement_state_v1', snap.procurementState);
    restored += 1;
  }
  if (snap.customSchema && typeof snap.customSchema === 'object') {
    saveStored('bh_custom_schema_v1', snap.customSchema);
    restored += 1;
  }
  if (snap.approvalDecisions && typeof snap.approvalDecisions === 'object') {
    saveStored('bh_approval_decisions_v1', snap.approvalDecisions);
    restored += 1;
  }
  if (Array.isArray(snap.customReportTemplates)) {
    saveStored('bh_custom_report_templates_v1', snap.customReportTemplates);
    restored += 1;
  }
  if (Array.isArray(snap.cashAccounts)) {
    saveStored(STORAGE_KEYS.cashAccounts, snap.cashAccounts);
    restored += 1;
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('bh-cash-accounts-changed'));
    }
  }
  if (restored > 0 && typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('bh-erp-modules-changed'));
  }
  return restored;
}

export const LAST_ENCRYPTED_BACKUP_KEY = 'bh_last_encrypted_backup_v1';
export const REAL_STORE_STARTED_KEY = 'bh_real_store_started_v1';
export const FRESH_STORE_BANNER_DISMISSED_KEY = 'bh_fresh_store_banner_dismissed_v1';
export const FRESH_STORE_FIRST_VISIT_DONE_KEY = 'bh_fresh_store_first_visit_done_v1';
const FRESH_STORE_SESSION_ACTIVE_KEY = 'bh_fresh_store_opening_session_v1';

export function hasRealStoreStarted(): boolean {
  const ls = getLsSafe();
  if (!ls) return false;
  try {
    return ls.getItem(REAL_STORE_STARTED_KEY) === '1';
  } catch {
    return false;
  }
}

export function shouldShowFreshStoreOpeningCard(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    if (hasRealStoreStarted()) return false;
    return getWorkspaceModeStored() === 'demo';
  } catch {
    return !hasRealStoreStarted();
  }
}

export function dismissFreshStoreOpeningCard(): void {
  const ls = getLsSafe();
  if (!ls) return;
  try {
    ls.setItem(FRESH_STORE_BANNER_DISMISSED_KEY, '1');
    if (typeof window !== 'undefined') {
      window.sessionStorage.removeItem(FRESH_STORE_SESSION_ACTIVE_KEY);
      window.dispatchEvent(new CustomEvent('bh-real-store-started'));
    }
  } catch {
    // ignore storage quota
  }
}

export function markRealStoreStarted(): void {
  const ls = getLsSafe();
  if (!ls) return;
  try {
    ls.setItem(REAL_STORE_STARTED_KEY, '1');
    ls.setItem(FRESH_STORE_BANNER_DISMISSED_KEY, '1');
    if (typeof window !== 'undefined') {
      window.sessionStorage.removeItem(FRESH_STORE_SESSION_ACTIVE_KEY);
      window.dispatchEvent(new CustomEvent('bh-real-store-started'));
    }
  } catch {
    // ignore storage quota
  }
}

export interface EncryptedBackupMeta {
  exportedAtIso: string;
  exportedAtShamsi: string;
  deviceId: string;
  journalsCount: number;
  invoicesCount: number;
  inventoryCount: number;
  partiesCount: number;
}

export function getLastEncryptedBackupMeta(): EncryptedBackupMeta | null {
  const ls = getLsSafe();
  if (!ls) return null;
  try {
    const raw = ls.getItem(LAST_ENCRYPTED_BACKUP_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as EncryptedBackupMeta;
    return parsed && typeof parsed.exportedAtIso === 'string' ? parsed : null;
  } catch {
    return null;
  }
}

export function recordEncryptedBackupMeta(meta: EncryptedBackupMeta): void {
  const ls = getLsSafe();
  if (!ls) return;
  try {
    ls.setItem(LAST_ENCRYPTED_BACKUP_KEY, JSON.stringify(meta));
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('bh-encrypted-backup-updated', { detail: meta }));
    }
  } catch {
    // ignore storage quota
  }
}

export function resetAllDemoData(options?: { preserveAuthCredentials?: boolean }): void {
  const meta = readCompanyRegistry();
  hydratedCache.clear();
  pendingWriteChains.clear();
  quotaSpilledKeys.clear();
  activeCompanyIdCache = null;
  const ls = getLsSafe();
  if (ls) {
    Object.values(STORAGE_KEYS).forEach((k) => ls.removeItem(k));
    meta.companies.forEach((c) => {
      Object.values(STORAGE_KEYS).forEach((k) => {
        ls.removeItem(resolveCompanyStorageKey(k, c.id));
      });
    });
    ls.removeItem(LAST_ENCRYPTED_BACKUP_KEY);
    ls.removeItem(REAL_STORE_STARTED_KEY);
    ls.removeItem(FRESH_STORE_BANNER_DISMISSED_KEY);
    ls.removeItem(FRESH_STORE_FIRST_VISIT_DONE_KEY);
    ls.removeItem(PUBLIC_COMPANY_TITLE_KEY);
    ls.removeItem(COMPANY_REGISTRY_KEY);
    ls.removeItem(LEGACY_PUBLIC_LOGIN_META_KEY);
    ls.removeItem(ACTIVE_COMPANY_ID_KEY);
    ls.removeItem(WORKSPACE_MODE_STORAGE_KEY);
  }
  if (typeof window !== 'undefined') {
    try {
      window.sessionStorage.removeItem(FRESH_STORE_SESSION_ACTIVE_KEY);
    } catch {
      // ignore storage errors
    }
  }
  if (!options?.preserveAuthCredentials) {
    clearAllDeviceAuthCredentials();
  }
  if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
    window.dispatchEvent(new CustomEvent('bh-real-store-started'));
    window.dispatchEvent(new CustomEvent('bh-workspace-mode-changed', { detail: 'uninitialized' }));
  }
}


