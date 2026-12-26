import { makeRecordCompositeKey } from './mergeEngine';
import type {
  HlcTimestamp,
  LocalBackupConfig,
  SupabaseSyncConfig,
  SyncCollectionName,
  SyncDeviceId,
  SyncModeToggles,
  SyncOperation,
  SyncRecord,
} from './types';

const SYNC_DB_NAME = 'billion_hesab_sync_v1';
const SYNC_DB_VERSION = 2;
const STORE_RECORDS = 'records';
const STORE_OUTBOX = 'outbox';
const STORE_META = 'meta';

export interface SyncMetaSchema {
  deviceId: SyncDeviceId | null;
  hlc: HlcTimestamp | null;
  modes: SyncModeToggles;
  localBackupConfig: LocalBackupConfig;
  localBackupLastAt: string | null;
  supabaseConfig: SupabaseSyncConfig;
  supabaseLastSyncedAt: string | null;
  p2pLastSyncedAt: string | null;
  p2pLastPeerDeviceId: SyncDeviceId | null;
  folderHandle?: FileSystemDirectoryHandle | null;
}

const DEFAULT_MODES: SyncModeToggles = {
  localFolderEnabled: true,
  supabaseEnabled: false,
  p2pEnabled: true,
};

const DEFAULT_LOCAL_BACKUP_CONFIG: LocalBackupConfig = {
  folderName: null,
  intervalMinutes: 60,
  autoBackupEnabled: false,
};

const DEFAULT_SUPABASE_CONFIG: SupabaseSyncConfig = {
  url: '',
  anonKey: '',
  tableName: 'billion_hesab_sync_ops',
  autoSync: true,
};

// In-memory fallback for environments without IndexedDB (e.g., Node tests or restricted iframes)
const memRecords = new Map<string, SyncRecord & { compositeKey: string }>();
const memOutbox = new Map<string, SyncOperation>();
const memMeta = new Map<string, unknown>();

let dbPromise: Promise<IDBDatabase | null> | null = null;

function hasIndexedDb(): boolean {
  return typeof window !== 'undefined' && typeof indexedDB !== 'undefined';
}

function openSyncDb(): Promise<IDBDatabase | null> {
  if (!hasIndexedDb()) return Promise.resolve(null);
  if (dbPromise) return dbPromise;

  dbPromise = new Promise((resolve) => {
    try {
      const req = indexedDB.open(SYNC_DB_NAME, SYNC_DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        const tx = req.transaction;
        const store = db.objectStoreNames.contains(STORE_RECORDS)
          ? tx!.objectStore(STORE_RECORDS)
          : db.createObjectStore(STORE_RECORDS, { keyPath: 'compositeKey' });
        if (!store.indexNames.contains('collection')) {
          store.createIndex('collection', 'collection', { unique: false });
        }
        if (!store.indexNames.contains('updatedAt')) {
          store.createIndex('updatedAt', 'updatedAt', { unique: false });
        }
        if (!store.indexNames.contains('deviceId')) {
          store.createIndex('deviceId', 'deviceId', { unique: false });
        }
        if (!store.indexNames.contains('date')) {
          store.createIndex('date', 'idxDate', { unique: false });
        }
        if (!store.indexNames.contains('partyId')) {
          store.createIndex('partyId', 'idxPartyId', { unique: false });
        }
        if (!store.indexNames.contains('syncStatus')) {
          store.createIndex('syncStatus', 'idxSyncStatus', { unique: false });
        }
        if (!store.indexNames.contains('deleted')) {
          store.createIndex('deleted', 'idxDeleted', { unique: false });
        }

        const outbox = db.objectStoreNames.contains(STORE_OUTBOX)
          ? tx!.objectStore(STORE_OUTBOX)
          : db.createObjectStore(STORE_OUTBOX, { keyPath: 'opId' });
        if (!outbox.indexNames.contains('collection')) {
          outbox.createIndex('collection', 'collection', { unique: false });
        }
        if (!outbox.indexNames.contains('updatedAt')) {
          outbox.createIndex('updatedAt', 'updatedAt', { unique: false });
        }
        if (!outbox.indexNames.contains('deviceId')) {
          outbox.createIndex('deviceId', 'deviceId', { unique: false });
        }
        if (!outbox.indexNames.contains('syncedToSupabase')) {
          outbox.createIndex('syncedToSupabase', 'syncedToSupabase', { unique: false });
        }

        if (!db.objectStoreNames.contains(STORE_META)) {
          db.createObjectStore(STORE_META, { keyPath: 'key' });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
  return dbPromise;
}

function reqToPromise<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function txDone(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error ?? new Error('IndexedDB transaction aborted'));
  });
}

export async function getSyncMeta<K extends keyof SyncMetaSchema>(
  key: K
): Promise<SyncMetaSchema[K] | undefined> {
  const db = await openSyncDb();
  if (!db) {
    return memMeta.get(key) as SyncMetaSchema[K] | undefined;
  }
  const tx = db.transaction(STORE_META, 'readonly');
  const row = await reqToPromise<{ key: string; value: SyncMetaSchema[K] } | undefined>(
    tx.objectStore(STORE_META).get(key)
  );
  return row?.value;
}

export async function setSyncMeta<K extends keyof SyncMetaSchema>(
  key: K,
  value: SyncMetaSchema[K]
): Promise<void> {
  memMeta.set(key, value);
  const db = await openSyncDb();
  if (!db) return;
  try {
    const tx = db.transaction(STORE_META, 'readwrite');
    tx.objectStore(STORE_META).put({ key, value });
    await txDone(tx);
  } catch {
    // Handles non-cloneable handles gracefully on restricted browsers
  }
}

export async function loadSyncBootstrapDefaults(): Promise<{
  deviceId: SyncDeviceId | null;
  hlc: HlcTimestamp | null;
  modes: SyncModeToggles;
  localBackupConfig: LocalBackupConfig;
  localBackupLastAt: string | null;
  supabaseConfig: SupabaseSyncConfig;
  supabaseLastSyncedAt: string | null;
  p2pLastSyncedAt: string | null;
  p2pLastPeerDeviceId: SyncDeviceId | null;
}> {
  const [
    deviceId,
    hlc,
    modes,
    localBackupConfig,
    localBackupLastAt,
    supabaseConfig,
    supabaseLastSyncedAt,
    p2pLastSyncedAt,
    p2pLastPeerDeviceId,
  ] = await Promise.all([
    getSyncMeta('deviceId'),
    getSyncMeta('hlc'),
    getSyncMeta('modes'),
    getSyncMeta('localBackupConfig'),
    getSyncMeta('localBackupLastAt'),
    getSyncMeta('supabaseConfig'),
    getSyncMeta('supabaseLastSyncedAt'),
    getSyncMeta('p2pLastSyncedAt'),
    getSyncMeta('p2pLastPeerDeviceId'),
  ]);

  return {
    deviceId: deviceId ?? null,
    hlc: hlc ?? null,
    modes: modes ?? DEFAULT_MODES,
    localBackupConfig: localBackupConfig ?? DEFAULT_LOCAL_BACKUP_CONFIG,
    localBackupLastAt: localBackupLastAt ?? null,
    supabaseConfig: supabaseConfig ?? DEFAULT_SUPABASE_CONFIG,
    supabaseLastSyncedAt: supabaseLastSyncedAt ?? null,
    p2pLastSyncedAt: p2pLastSyncedAt ?? null,
    p2pLastPeerDeviceId: p2pLastPeerDeviceId ?? null,
  };
}

interface IndexedSyncRow extends SyncRecord {
  compositeKey: string;
  idxDate?: string;
  idxPartyId?: string;
  idxSyncStatus?: string;
  idxDeleted?: number;
}

function buildIndexedRow(r: SyncRecord): IndexedSyncRow {
  const payload = (r.payload ?? {}) as Record<string, unknown>;
  const idxDate =
    typeof payload.date === 'string'
      ? payload.date
      : typeof payload.dueDate === 'string'
      ? payload.dueDate
      : r.updatedAt.slice(0, 10);
  const idxPartyId =
    typeof payload.partyCode === 'string'
      ? payload.partyCode
      : typeof payload.partyName === 'string'
      ? payload.partyName
      : typeof payload.party === 'string'
      ? payload.party
      : undefined;
  return {
    ...r,
    compositeKey: makeRecordCompositeKey(r.collection, r.id),
    idxDate,
    idxPartyId,
    idxSyncStatus: typeof payload.syncStatus === 'string' ? payload.syncStatus : 'local',
    idxDeleted: r.deleted ? 1 : 0,
  };
}

function stripIndexFields(row: IndexedSyncRow): SyncRecord {
  const {
    compositeKey: _ck,
    idxDate: _d,
    idxPartyId: _p,
    idxSyncStatus: _s,
    idxDeleted: _del,
    ...rec
  } = row;
  return rec;
}

export async function putSyncRecords(records: SyncRecord[]): Promise<void> {
  if (records.length === 0) return;
  const rows = records.map(buildIndexedRow);
  for (const row of rows) {
    memRecords.set(row.compositeKey, row);
  }
  const db = await openSyncDb();
  if (!db) return;
  const tx = db.transaction(STORE_RECORDS, 'readwrite');
  const store = tx.objectStore(STORE_RECORDS);
  for (const row of rows) {
    store.put(row);
  }
  await txDone(tx);
}

export async function getAllSyncRecords(collection?: SyncCollectionName): Promise<SyncRecord[]> {
  const db = await openSyncDb();
  if (!db) {
    const all = Array.from(memRecords.values());
    return collection ? all.filter((r) => r.collection === collection) : all;
  }
  const tx = db.transaction(STORE_RECORDS, 'readonly');
  const store = tx.objectStore(STORE_RECORDS);
  const rows = collection
    ? await reqToPromise<IndexedSyncRow[]>(store.index('collection').getAll(collection))
    : await reqToPromise<IndexedSyncRow[]>(store.getAll());
  return rows.map(stripIndexFields);
}

export interface PaginatedRecordsQuery {
  collection?: SyncCollectionName;
  limit?: number;
  offset?: number;
  includeDeleted?: boolean;
  partyId?: string;
  dateFrom?: string;
  dateTo?: string;
}

export interface PaginatedRecordsResult {
  items: SyncRecord[];
  totalMatched: number;
  hasMore: boolean;
  offset: number;
  limit: number;
}

/**
 * Cursor-based paginated query over IndexedDB so high-volume collections (10k+ docs)
 * never need to be materialized into React state / RAM all at once.
 */
export async function getPaginatedSyncRecords(
  query: PaginatedRecordsQuery = {}
): Promise<PaginatedRecordsResult> {
  const limit = Math.max(1, Math.min(500, query.limit ?? 50));
  const offset = Math.max(0, query.offset ?? 0);
  const includeDeleted = Boolean(query.includeDeleted);

  const matches = (row: IndexedSyncRow): boolean => {
    if (query.collection && row.collection !== query.collection) return false;
    if (!includeDeleted && row.deleted) return false;
    if (query.partyId && row.idxPartyId !== query.partyId) return false;
    if (query.dateFrom && (row.idxDate ?? '') < query.dateFrom) return false;
    if (query.dateTo && (row.idxDate ?? '') > query.dateTo) return false;
    return true;
  };

  const db = await openSyncDb();
  if (!db) {
    const all = Array.from(memRecords.values())
      .map((r) => buildIndexedRow(r))
      .filter(matches);
    const slice = all.slice(offset, offset + limit).map(stripIndexFields);
    return {
      items: slice,
      totalMatched: all.length,
      hasMore: offset + limit < all.length,
      offset,
      limit,
    };
  }

  return new Promise((resolve) => {
    const tx = db.transaction(STORE_RECORDS, 'readonly');
    const store = tx.objectStore(STORE_RECORDS);
    const source: IDBObjectStore | IDBIndex = query.collection
      ? store.index('collection')
      : query.partyId
      ? store.index('partyId')
      : store;
    const keyRange = query.collection
      ? IDBKeyRange.only(query.collection)
      : query.partyId
      ? IDBKeyRange.only(query.partyId)
      : undefined;

    const items: SyncRecord[] = [];
    let matched = 0;
    const req = source.openCursor(keyRange, 'prev');

    req.onsuccess = () => {
      const cursor = req.result;
      if (!cursor) {
        resolve({
          items,
          totalMatched: matched,
          hasMore: matched > offset + items.length,
          offset,
          limit,
        });
        return;
      }
      const row = cursor.value as IndexedSyncRow;
      if (matches(row)) {
        if (matched >= offset && items.length < limit) {
          items.push(stripIndexFields(row));
        }
        matched += 1;
      }
      cursor.continue();
    };
    req.onerror = () =>
      resolve({ items: [], totalMatched: 0, hasMore: false, offset, limit });
  });
}

export async function countSyncRecords(collection?: SyncCollectionName): Promise<number> {
  const db = await openSyncDb();
  if (!db) {
    const all = Array.from(memRecords.values());
    return collection ? all.filter((r) => r.collection === collection).length : all.length;
  }
  const tx = db.transaction(STORE_RECORDS, 'readonly');
  const store = tx.objectStore(STORE_RECORDS);
  return collection
    ? reqToPromise<number>(store.index('collection').count(IDBKeyRange.only(collection)))
    : reqToPromise<number>(store.count());
}

export async function getActiveSyncRecords(collection?: SyncCollectionName): Promise<SyncRecord[]> {
  const all = await getAllSyncRecords(collection);
  return all.filter((r) => !r.deleted);
}

export async function getSyncRecord(
  collection: SyncCollectionName,
  id: string
): Promise<SyncRecord | undefined> {
  const key = makeRecordCompositeKey(collection, id);
  const db = await openSyncDb();
  if (!db) {
    const row = memRecords.get(key);
    if (!row) return undefined;
    return stripIndexFields(row as IndexedSyncRow);
  }
  const tx = db.transaction(STORE_RECORDS, 'readonly');
  const row = await reqToPromise<IndexedSyncRow | undefined>(
    tx.objectStore(STORE_RECORDS).get(key)
  );
  if (!row) return undefined;
  return stripIndexFields(row);
}

export async function putSyncOperations(ops: SyncOperation[]): Promise<void> {
  if (ops.length === 0) return;
  for (const op of ops) {
    memOutbox.set(op.opId, op);
  }
  const db = await openSyncDb();
  if (!db) return;
  const tx = db.transaction(STORE_OUTBOX, 'readwrite');
  const store = tx.objectStore(STORE_OUTBOX);
  for (const op of ops) {
    store.put(op);
  }
  await txDone(tx);
}

export async function getAllSyncOperations(): Promise<SyncOperation[]> {
  const db = await openSyncDb();
  if (!db) {
    return Array.from(memOutbox.values());
  }
  const tx = db.transaction(STORE_OUTBOX, 'readonly');
  return reqToPromise<SyncOperation[]>(tx.objectStore(STORE_OUTBOX).getAll());
}

export async function getPendingSupabaseOperations(): Promise<SyncOperation[]> {
  const all = await getAllSyncOperations();
  return all.filter((op) => !op.syncedToSupabase);
}

export async function markOperationsSyncedToSupabase(opIds: string[]): Promise<void> {
  if (opIds.length === 0) return;
  const set = new Set(opIds);
  const all = await getAllSyncOperations();
  const updated = all.filter((op) => set.has(op.opId)).map((op) => ({ ...op, syncedToSupabase: true }));
  await putSyncOperations(updated);
}

export async function markOperationsSyncedWithPeer(
  opIds: string[],
  peerDeviceId: SyncDeviceId
): Promise<void> {
  if (opIds.length === 0) return;
  const set = new Set(opIds);
  const all = await getAllSyncOperations();
  const updated = all
    .filter((op) => set.has(op.opId))
    .map((op) => ({
      ...op,
      syncedPeers: Array.from(new Set([...(op.syncedPeers ?? []), peerDeviceId])),
    }));
  await putSyncOperations(updated);
}

export async function resetSyncMemoryStoreForTests(): Promise<void> {
  memRecords.clear();
  memOutbox.clear();
  memMeta.clear();
}
