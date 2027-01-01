import { authFetch } from '../../lib/firebase';
import { createFullBackupSnapshot, type FullBackupSnapshot } from '../storage/localStorage';

export interface CloudWorkspaceSummary {
  id: number;
  slug: string;
  name: string;
  ownerUid: string;
  role: 'owner' | 'admin' | 'accountant' | 'cashier' | 'viewer';
  updatedAt: string;
}

export interface CloudMemberRecord {
  id: number;
  userId: number;
  uid: string;
  email: string;
  displayName: string;
  role: CloudWorkspaceSummary['role'];
  joinedAt: string;
  lastSyncAt?: string | null;
  syncOpsCount?: number;
}

export interface CloudBackupMeta {
  id: number;
  label: string;
  createdByUid: string;
  createdAt: string;
}

export interface CloudInvitationRecord {
  id: number;
  workspaceId?: number;
  email: string;
  role: CloudWorkspaceSummary['role'];
  status: string;
  createdAt: string;
}

export interface CloudActivityRecord {
  id: number;
  storageKey: string;
  actorUid: string;
  actorEmail: string | null;
  actorName: string | null;
  clientRevision: number;
  serverRevision: number;
  createdAt: string;
}

export interface CloudSyncConflict {
  storageKey: string;
  expectedRevision: number;
  serverRevision: number;
  serverPayloadJson: unknown;
  localPayloadJson?: unknown;
  updatedAt: string;
}

const REVISION_MAP_KEY = 'bh_cloud_revisions_v1';
const AUTO_SYNC_PREF_KEY = 'bh_cloud_auto_sync_v1';
const LAST_SYNC_META_KEY = 'bh_cloud_last_sync_v1';

export const CLOUD_COLLECTION_LABELS: Record<string, string> = {
  company: 'اطلاعات شرکت و تنظیمات پایه',
  accounts: 'کدینگ حساب‌ها',
  journals: 'اسناد حسابداری',
  invoices: 'فاکتورها',
  inventory: 'انبار و کالا',
  movements: 'گردش انبار',
  fifoLayers: 'لایه‌های بهای تمام‌شده FIFO',
  cheques: 'چک‌های صیادی',
  bankTxs: 'تراکنش‌های بانکی',
  assets: 'اموال و دارایی ثابت',
  parties: 'طرف‌های حساب',
  employees: 'پرسنل و حقوق',
  costCenters: 'مراکز هزینه',
  currencies: 'ارزها و نرخ تسعیر',
  bankLoans: 'وام‌ها و تسهیلات',
  pettyCash: 'تنخواه‌گردان',
  installments: 'فروش اقساطی',
  importDossiers: 'پرونده‌های واردات',
  subcontractJobs: 'پیمانکاری و کارمزدی',
  bomFormulas: 'فرمول تولید (BOM)',
  dyeLots: 'بچ‌ها و پارت‌های تولید',
  warehouseSlips: 'رسید و حواله انبار',
  recurringVouchers: 'اسناد دوره‌ای',
  voucherTemplates: 'الگوهای سند',
  cashAccounts: 'حساب‌های بانکی، صندوق و کارت‌خوان',
  enterprisePlus: 'تنظیمات سازمانی',
  invoiceSettings: 'تنظیمات چاپ فاکتور',
};

export function getCloudCollectionLabel(storageKey: string): string {
  return CLOUD_COLLECTION_LABELS[storageKey] ?? storageKey;
}

export function countCollectionRecords(payload: unknown): number | null {
  if (Array.isArray(payload)) return payload.length;
  if (payload && typeof payload === 'object') return Object.keys(payload).length;
  return null;
}

export function getAutoSyncEnabled(): boolean {
  try {
    const val = localStorage.getItem(AUTO_SYNC_PREF_KEY);
    return val === null ? true : val === '1';
  } catch {
    return true;
  }
}

export function setAutoSyncEnabled(enabled: boolean): void {
  try {
    localStorage.setItem(AUTO_SYNC_PREF_KEY, enabled ? '1' : '0');
  } catch {
    // ignore storage errors
  }
}

export function getLastCloudSyncAt(workspaceId: number): string | null {
  try {
    return localStorage.getItem(`${LAST_SYNC_META_KEY}_${workspaceId}`);
  } catch {
    return null;
  }
}

function setLastCloudSyncAt(workspaceId: number, iso: string): void {
  try {
    localStorage.setItem(`${LAST_SYNC_META_KEY}_${workspaceId}`, iso);
  } catch {
    // ignore storage errors
  }
}

export function computeSnapshotFingerprint(snapshot: FullBackupSnapshot): string {
  let hash = 2166136261;
  for (const key of CLOUD_SYNC_COLLECTION_KEYS) {
    const chunk = `${String(key)}:${JSON.stringify(snapshot[key] ?? null)}|`;
    for (let i = 0; i < chunk.length; i += 1) {
      hash ^= chunk.charCodeAt(i);
      hash = Math.imul(hash, 16777619);
    }
  }
  return (hash >>> 0).toString(16);
}

export const CLOUD_SYNC_COLLECTION_KEYS: Array<keyof FullBackupSnapshot> = [
  'company',
  'accounts',
  'journals',
  'invoices',
  'inventory',
  'movements',
  'fifoLayers',
  'cheques',
  'bankTxs',
  'assets',
  'parties',
  'employees',
  'costCenters',
  'currencies',
  'bankLoans',
  'pettyCash',
  'installments',
  'importDossiers',
  'subcontractJobs',
  'bomFormulas',
  'dyeLots',
  'warehouseSlips',
  'recurringVouchers',
  'voucherTemplates',
  'cashAccounts',
  'enterprisePlus',
  'invoiceSettings',
];

function readRevisionMap(workspaceId: number): Record<string, number> {
  try {
    const raw = localStorage.getItem(`${REVISION_MAP_KEY}_${workspaceId}`);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, number>;
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function writeRevisionMap(workspaceId: number, map: Record<string, number>): void {
  try {
    localStorage.setItem(`${REVISION_MAP_KEY}_${workspaceId}`, JSON.stringify(map));
  } catch {
    // Ignore storage limit errors for revision metadata
  }
}

export async function fetchCloudProfile(): Promise<{
  user: { id: number; uid: string; email: string; displayName: string };
  workspaces: CloudWorkspaceSummary[];
  acceptedInvitations: number;
}> {
  const res = await authFetch('/api/cloud/me');
  const data = (await res.json()) as {
    ok?: boolean;
    error?: string;
    user?: { id: number; uid: string; email: string; displayName: string };
    workspaces?: CloudWorkspaceSummary[];
    acceptedInvitations?: number;
  };
  if (!res.ok || !data.ok || !data.user) {
    throw new Error(data.error || 'خطا در دریافت اطلاعات حساب ابری.');
  }
  return {
    user: data.user,
    workspaces: data.workspaces ?? [],
    acceptedInvitations: data.acceptedInvitations ?? 0,
  };
}

export async function createCloudWorkspace(name: string): Promise<CloudWorkspaceSummary> {
  const res = await authFetch('/api/cloud/workspaces', {
    method: 'POST',
    body: JSON.stringify({ name }),
  });
  const data = (await res.json()) as {
    ok?: boolean;
    error?: string;
    workspace?: CloudWorkspaceSummary;
  };
  if (!res.ok || !data.ok || !data.workspace) {
    throw new Error(data.error || 'ایجاد فضای کاری ابری ناموفق بود.');
  }
  return data.workspace;
}

export async function fetchCloudMembersAndInvites(workspaceId: number): Promise<{
  members: CloudMemberRecord[];
  invitations: CloudInvitationRecord[];
}> {
  const res = await authFetch(`/api/cloud/workspaces/${workspaceId}/members`);
  const data = (await res.json()) as {
    ok?: boolean;
    error?: string;
    members?: CloudMemberRecord[];
    invitations?: CloudInvitationRecord[];
  };
  if (!res.ok || !data.ok) {
    throw new Error(data.error || 'دریافت فهرست اعضا ناموفق بود.');
  }
  return {
    members: data.members ?? [],
    invitations: data.invitations ?? [],
  };
}

export async function fetchCloudMembers(workspaceId: number): Promise<CloudMemberRecord[]> {
  const { members } = await fetchCloudMembersAndInvites(workspaceId);
  return members;
}

export async function inviteCloudMember(params: {
  workspaceId: number;
  email: string;
  role: CloudWorkspaceSummary['role'];
}): Promise<{ status: 'member' | 'invited' }> {
  const res = await authFetch(`/api/cloud/workspaces/${params.workspaceId}/members`, {
    method: 'POST',
    body: JSON.stringify({ email: params.email, role: params.role }),
  });
  const data = (await res.json()) as {
    ok?: boolean;
    error?: string;
    status?: 'member' | 'invited';
  };
  if (!res.ok || !data.ok) {
    throw new Error(data.error || 'افزودن یا دعوت عضو ناموفق بود.');
  }
  return { status: data.status === 'invited' ? 'invited' : 'member' };
}

export async function revokeCloudInvitation(
  workspaceId: number,
  invitationId: number
): Promise<void> {
  const res = await authFetch(
    `/api/cloud/workspaces/${workspaceId}/invitations/${invitationId}`,
    { method: 'DELETE' }
  );
  const data = (await res.json()) as { ok?: boolean; error?: string };
  if (!res.ok || !data.ok) {
    throw new Error(data.error || 'لغو دعوت‌نامه ناموفق بود.');
  }
}

export async function updateCloudMemberRole(params: {
  workspaceId: number;
  memberId: number;
  role: CloudWorkspaceSummary['role'];
}): Promise<void> {
  const res = await authFetch(
    `/api/cloud/workspaces/${params.workspaceId}/members/${params.memberId}`,
    {
      method: 'PATCH',
      body: JSON.stringify({ role: params.role }),
    }
  );
  const data = (await res.json()) as { ok?: boolean; error?: string };
  if (!res.ok || !data.ok) {
    throw new Error(data.error || 'تغییر نقش عضو ناموفق بود.');
  }
}

export async function removeCloudMember(
  workspaceId: number,
  memberId: number
): Promise<void> {
  const res = await authFetch(
    `/api/cloud/workspaces/${workspaceId}/members/${memberId}`,
    { method: 'DELETE' }
  );
  const data = (await res.json()) as { ok?: boolean; error?: string };
  if (!res.ok || !data.ok) {
    throw new Error(data.error || 'حذف عضو ناموفق بود.');
  }
}

export async function fetchCloudActivity(
  workspaceId: number,
  limit = 25
): Promise<CloudActivityRecord[]> {
  const res = await authFetch(
    `/api/cloud/workspaces/${workspaceId}/activity?limit=${encodeURIComponent(String(limit))}`
  );
  const data = (await res.json()) as {
    ok?: boolean;
    error?: string;
    activity?: CloudActivityRecord[];
  };
  if (!res.ok || !data.ok) {
    throw new Error(data.error || 'دریافت تاریخچه تغییرات ابری ناموفق بود.');
  }
  return data.activity ?? [];
}

/**
 * Push current local workspace snapshot collections to PostgreSQL using optimistic revisions.
 */
export async function pushLocalSnapshotToCloud(workspaceId: number): Promise<{
  pushedCount: number;
  conflicts: CloudSyncConflict[];
}> {
  const snapshot = createFullBackupSnapshot();
  const revMap = readRevisionMap(workspaceId);
  const items = CLOUD_SYNC_COLLECTION_KEYS.filter(
    (k) => snapshot[k] !== undefined
  ).map((storageKey) => ({
    storageKey,
    payloadJson: snapshot[storageKey],
    expectedRevision: revMap[storageKey] ?? 0,
    opId: `op-${workspaceId}-${storageKey}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
  }));

  const res = await authFetch(`/api/cloud/workspaces/${workspaceId}/sync`, {
    method: 'POST',
    body: JSON.stringify({ items }),
  });
  const data = (await res.json()) as {
    ok?: boolean;
    error?: string;
    accepted?: Array<{ storageKey: string; revision: number }>;
    conflicts?: CloudSyncConflict[];
  };
  if (!res.ok && res.status !== 409) {
    throw new Error(data.error || 'ارسال داده‌ها به سرور مرکزی ناموفق بود.');
  }

  for (const acc of data.accepted ?? []) {
    revMap[acc.storageKey] = acc.revision;
  }
  writeRevisionMap(workspaceId, revMap);
  if ((data.conflicts ?? []).length === 0) {
    setLastCloudSyncAt(workspaceId, new Date().toISOString());
  }

  const enrichedConflicts: CloudSyncConflict[] = (data.conflicts ?? []).map((c) => ({
    ...c,
    localPayloadJson: snapshot[c.storageKey as keyof FullBackupSnapshot],
  }));

  return {
    pushedCount: (data.accepted ?? []).length,
    conflicts: enrichedConflicts,
  };
}

/**
 * Resolve a single sync conflict by either pushing local payload over the server revision
 * or accepting the server payload and recording its revision locally.
 */
export async function resolveCloudConflict(params: {
  workspaceId: number;
  conflict: CloudSyncConflict;
  resolution: 'local' | 'server';
}): Promise<{ appliedServerData?: Record<string, unknown> }> {
  const revMap = readRevisionMap(params.workspaceId);

  if (params.resolution === 'server') {
    revMap[params.conflict.storageKey] = params.conflict.serverRevision;
    writeRevisionMap(params.workspaceId, revMap);
    return {
      appliedServerData: {
        [params.conflict.storageKey]: params.conflict.serverPayloadJson,
      },
    };
  }

  const res = await authFetch(`/api/cloud/workspaces/${params.workspaceId}/sync`, {
    method: 'POST',
    body: JSON.stringify({
      items: [
        {
          storageKey: params.conflict.storageKey,
          payloadJson: params.conflict.localPayloadJson ?? {},
          expectedRevision: params.conflict.serverRevision,
          opId: `resolve-${params.workspaceId}-${params.conflict.storageKey}-${Date.now()}`,
        },
      ],
    }),
  });
  const data = (await res.json()) as {
    ok?: boolean;
    error?: string;
    accepted?: Array<{ storageKey: string; revision: number }>;
  };
  if (!res.ok || !data.ok) {
    throw new Error(data.error || 'ثبت نسخه این دستگاه روی سرور ناموفق بود.');
  }
  for (const acc of data.accepted ?? []) {
    revMap[acc.storageKey] = acc.revision;
  }
  writeRevisionMap(params.workspaceId, revMap);
  setLastCloudSyncAt(params.workspaceId, new Date().toISOString());
  return {};
}

/**
 * Pull collections from PostgreSQL and return a BackupSnapshot-shaped payload to merge/apply locally.
 */
export async function pullCloudToSnapshot(workspaceId: number): Promise<{
  collectionsCount: number;
  maxRevision: number;
  data: Record<string, unknown>;
}> {
  const res = await authFetch(`/api/cloud/workspaces/${workspaceId}/sync`);
  const payload = (await res.json()) as {
    ok?: boolean;
    error?: string;
    maxRevision?: number;
    collections?: Array<{
      storageKey: string;
      payloadJson: unknown;
      revision: number;
    }>;
  };
  if (!res.ok || !payload.ok) {
    throw new Error(payload.error || 'دریافت داده‌ها از سرور مرکزی ناموفق بود.');
  }

  const revMap = readRevisionMap(workspaceId);
  const data: Record<string, unknown> = {};
  for (const row of payload.collections ?? []) {
    data[row.storageKey] = row.payloadJson;
    revMap[row.storageKey] = row.revision;
  }
  writeRevisionMap(workspaceId, revMap);
  setLastCloudSyncAt(workspaceId, new Date().toISOString());

  return {
    collectionsCount: (payload.collections ?? []).length,
    maxRevision: payload.maxRevision ?? 0,
    data,
  };
}

export async function listCloudBackups(workspaceId: number): Promise<CloudBackupMeta[]> {
  const res = await authFetch(`/api/cloud/workspaces/${workspaceId}/backups`);
  const data = (await res.json()) as {
    ok?: boolean;
    error?: string;
    backups?: CloudBackupMeta[];
  };
  if (!res.ok || !data.ok) {
    throw new Error(data.error || 'دریافت لیست پشتیبان‌های ابری ناموفق بود.');
  }
  return data.backups ?? [];
}

export async function saveCloudBackup(workspaceId: number, label: string): Promise<CloudBackupMeta> {
  const snapshot = createFullBackupSnapshot();
  const res = await authFetch(`/api/cloud/workspaces/${workspaceId}/backups`, {
    method: 'POST',
    body: JSON.stringify({ label, snapshotJson: snapshot }),
  });
  const data = (await res.json()) as {
    ok?: boolean;
    error?: string;
    backup?: CloudBackupMeta;
  };
  if (!res.ok || !data.ok || !data.backup) {
    throw new Error(data.error || 'ذخیره پشتیبان ابری ناموفق بود.');
  }
  return data.backup;
}

export async function fetchCloudBackupSnapshot(
  workspaceId: number,
  backupId: number
): Promise<Record<string, unknown>> {
  const res = await authFetch(`/api/cloud/workspaces/${workspaceId}/backups/${backupId}`);
  const data = (await res.json()) as {
    ok?: boolean;
    error?: string;
    backup?: { snapshotJson?: Record<string, unknown> };
  };
  if (!res.ok || !data.ok || !data.backup?.snapshotJson) {
    throw new Error(data.error || 'دریافت فایل پشتیبان ابری ناموفق بود.');
  }
  return data.backup.snapshotJson;
}
