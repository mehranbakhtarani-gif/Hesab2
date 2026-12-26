import assert from 'node:assert/strict';
import test from 'node:test';
import {
  AUTH_VAULT_STORAGE_KEY,
  VAULT_KEYRING_STORAGE_KEY,
  clearAllDeviceAuthCredentials,
  enrollDevicePasscode,
  hasDeviceCredential,
  isVaultSessionUnlocked,
  lockVaultSession,
  resetAuthAttemptTrackersForTests,
  verifyDevicePasscode,
  verifyRbacOrOperatorPin,
} from '../auth';
import { readVaultKeyring } from '../auth/vaultCrypto';
import { checkRbacAction, sanitizePermissionsForRole } from '../auth/rbacGuard';
import { RBAC_ROLE_PRESETS } from '../domain/accountingData';
import {
  buildSimpleCashflowEntry,
  hashOperatorPin,
  normalizeAndValidateSayadiId,
  prepareInvoiceIssueWithSettlement,
} from '../domain/accountingCore';
import type { InvoiceRecord, RbacOperatorRecord } from '../domain/types';
import { parseBatchChequesText } from '../services/enterpriseEngines';
import { parseHolooChequeRows as parseHolooExcelCheques } from '../services/holooExcelImport';
import { createEmptyEnterprisePlusState } from '../services/enterprisePlusStore';
import { canPostFinancialTransactions } from '../services/workspaceMode';
import {
  type IdbKvRecord,
  setIndexedDbKvTestAdapter,
} from '../storage/indexedDbVault';
import {
  STORAGE_KEYS,
  flushPendingStorageWrites,
  getWorkspaceModeStored,
  reconcileAndHydrateVault,
  resetAllDemoData,
  resetStorageRuntimeCacheForTests,
  saveStored,
  setWorkspaceModeStored,
  subscribeQuotaExceeded,
} from '../storage/localStorage';

function createMemoryStores(options?: { quotaBytesLimit?: number }) {
  const lsStore = new Map<string, string>();
  const idbStore = new Map<string, IdbKvRecord>();

  const mockStorage: Storage = {
    get length() {
      return lsStore.size;
    },
    clear() {
      lsStore.clear();
    },
    getItem(key: string) {
      return lsStore.has(key) ? lsStore.get(key)! : null;
    },
    key(index: number) {
      return Array.from(lsStore.keys())[index] ?? null;
    },
    removeItem(key: string) {
      lsStore.delete(key);
    },
    setItem(key: string, value: string) {
      const str = String(value);
      if (options?.quotaBytesLimit !== undefined && str.length > options.quotaBytesLimit) {
        const err = new Error('QuotaExceededError');
        err.name = 'QuotaExceededError';
        throw err;
      }
      lsStore.set(key, str);
    },
  };

  Object.defineProperty(globalThis, 'localStorage', {
    value: mockStorage,
    configurable: true,
    writable: true,
  });

  setIndexedDbKvTestAdapter({
    put(record) {
      idbStore.set(record.key, record);
    },
    getAll() {
      return Array.from(idbStore.values());
    },
    clear() {
      idbStore.clear();
    },
  });

  return { lsStore, idbStore };
}

test('uninitialized workspace defaults cleanly, blocks financial posting, and reset preserves auth credentials', async () => {
  const { lsStore } = createMemoryStores();
  resetAuthAttemptTrackersForTests();
  resetStorageRuntimeCacheForTests();

  try {
    // 1. Fresh browser workspace must default to uninitialized and block financial writes
    const initialReport = await reconcileAndHydrateVault([
      STORAGE_KEYS.journals,
      STORAGE_KEYS.invoices,
      STORAGE_KEYS.workspaceMode,
    ]);
    assert.equal(initialReport.detectedWorkspaceMode, 'uninitialized');
    assert.equal(getWorkspaceModeStored(), 'uninitialized');
    assert.equal(canPostFinancialTransactions('uninitialized').allowed, false);
    assert.equal(canPostFinancialTransactions('real').allowed, true);
    assert.equal(canPostFinancialTransactions('demo').allowed, true);

    // 2. Empty enterprisePlus state starts without demo serial lots or inventory rows
    const emptyPlus = createEmptyEnterprisePlusState();
    assert.deepEqual(emptyPlus.serialLots, []);
    assert.deepEqual(emptyPlus.priceLists, []);
    assert.deepEqual(emptyPlus.stocktakings, []);

    // 3. Switching mode + saving data then resetting with preserveAuthCredentials wipes ledgers but retains login credentials
    await enrollDevicePasscode('shop-laptop', 'pass1234');
    setWorkspaceModeStored('real');
    saveStored(STORAGE_KEYS.journals, [{ id: 'j-1', docNumber: 'DOC-1', date: '1404/10/01', description: 'سند تست', accountCode: '10101', accountName: 'صندوق', voucherType: 'عمومی', debit: 1000, credit: 1000, status: 'قطعی' }]);
    await flushPendingStorageWrites();
    assert.equal(getWorkspaceModeStored(), 'real');

    resetAllDemoData({ preserveAuthCredentials: true });
    assert.equal(hasDeviceCredential('shop-laptop'), true);
    assert.ok(lsStore.get(AUTH_VAULT_STORAGE_KEY));
    assert.ok(lsStore.get(VAULT_KEYRING_STORAGE_KEY));
    assert.equal(lsStore.get(STORAGE_KEYS.journals), undefined);
    assert.equal(getWorkspaceModeStored(), 'uninitialized');

    clearAllDeviceAuthCredentials();
    assert.equal(hasDeviceCredential('shop-laptop'), false);
    assert.equal(lsStore.get(VAULT_KEYRING_STORAGE_KEY), undefined);
  } finally {
    setIndexedDbKvTestAdapter(null);
    resetAuthAttemptTrackersForTests();
    resetStorageRuntimeCacheForTests();
  }
});

test('QuotaExceededError on localStorage notifies listeners, preserves IDB authority, and prevents stale localStorage overwrite on reload', async () => {
  // Quota limit allows short spill pointers (~80 chars) or wrapped keys during setup,
  // while big encrypted journal arrays exceed 350 bytes and trigger QuotaExceededError.
  const { lsStore, idbStore } = createMemoryStores();
  resetAuthAttemptTrackersForTests();
  resetStorageRuntimeCacheForTests();

  const quotaEvents: Array<{ key: string; rev: number }> = [];
  const unsubscribe = subscribeQuotaExceeded((info) => quotaEvents.push(info));

  try {
    await enrollDevicePasscode('shop-laptop', 'pass1234');

    // Initial write succeeds in both stores (rev 1)
    saveStored(STORAGE_KEYS.journals, [{ id: 'old-j1', docNumber: 'DOC-1', amount: 100 }]);
    await flushPendingStorageWrites();

    // Now simulate localStorage hitting quota limit for subsequent larger encrypted write (only small spill pointers fit)
    const limitedLs = globalThis.localStorage;
    const origSetItem = limitedLs.setItem.bind(limitedLs);
    limitedLs.setItem = (key: string, value: string) => {
      if (key === STORAGE_KEYS.journals && value.length > 200) {
        const err = new Error('QuotaExceededError');
        err.name = 'QuotaExceededError';
        throw err;
      }
      origSetItem(key, value);
    };

    const bigEntry = {
      id: 'new-j2',
      docNumber: 'DOC-2',
      description: 'تراکنش بزرگ پس از پر شدن سهمیه مرورگر ' + 'الف'.repeat(250),
      debit: 50_000_000,
      credit: 50_000_000,
    };
    saveStored(STORAGE_KEYS.journals, [
      { id: 'old-j1', docNumber: 'DOC-1', amount: 100 },
      bigEntry,
    ]);
    const writeResults = await flushPendingStorageWrites();
    const journalResult = writeResults.find((r) => r.rev >= 2);
    assert.ok(journalResult?.persistedToIdb);
    assert.equal(journalResult?.quotaExceeded, true);
    assert.ok(quotaEvents.some((e) => e.key === STORAGE_KEYS.journals));

    // localStorage must only hold minimal spilled pointer (NEVER the stale rev-1 payload!)
    const rawPointer = lsStore.get(STORAGE_KEYS.journals) ?? '';
    const parsedPointer = JSON.parse(rawPointer) as { __bhEnv?: number; rev?: number; spilledToIdb?: boolean };
    assert.equal(parsedPointer.__bhEnv, 1);
    assert.equal(parsedPointer.spilledToIdb, true);
    assert.ok((parsedPointer.rev ?? 0) >= 2);

    // IndexedDB holds authoritative rev-2 encrypted payload
    const idbRecord = idbStore.get(STORAGE_KEYS.journals);
    assert.ok(idbRecord);
    assert.ok(idbRecord.rev >= 2);

    // Simulate reload + stale localStorage leftover with rev 1 (even if pointer failed completely!)
    lsStore.set(
      STORAGE_KEYS.journals,
      JSON.stringify({ __bhEnv: 1, rev: 1, updatedAtMs: 100, data: [{ id: 'stale-j0' }] })
    );
    resetStorageRuntimeCacheForTests();
    lockVaultSession();

    const unlockRes = await verifyDevicePasscode('shop-laptop', 'pass1234');
    assert.equal(unlockRes.ok, true);

    const hydrated = await reconcileAndHydrateVault([STORAGE_KEYS.journals]);
    assert.ok(hydrated.newerFromIdbKeys.includes(STORAGE_KEYS.journals));
    const journalsAfterReload = hydrated.hydratedValues[STORAGE_KEYS.journals] as Array<{ id: string }>;
    assert.equal(journalsAfterReload.length, 2);
    assert.equal(journalsAfterReload[1].id, 'new-j2');
  } finally {
    unsubscribe();
    setIndexedDbKvTestAdapter(null);
    resetAuthAttemptTrackersForTests();
    resetStorageRuntimeCacheForTests();
  }
});

test('financial data is AES-GCM encrypted at rest, secondary device enrollment is guarded, and PIN/RBAC are enforced', async () => {
  const { lsStore, idbStore } = createMemoryStores();
  resetAuthAttemptTrackersForTests();
  resetStorageRuntimeCacheForTests();

  try {
    await enrollDevicePasscode('shop-laptop', 'master-9999');
    assert.equal(isVaultSessionUnlocked(), true);
    const firstFp = readVaultKeyring()?.dekFingerprint;
    assert.ok(firstFp);

    const secretCustomerName = 'شرکت محرمانه آفتاب زرین';
    saveStored(STORAGE_KEYS.parties, [
      {
        id: 'p-sec',
        code: 'C-77',
        name: secretCustomerName,
        partyType: 'customer',
        phone: '09129998877',
      },
    ]);
    await flushPendingStorageWrites();

    // Neither localStorage nor IndexedDB may expose plaintext financial/party strings
    const rawLsParty = lsStore.get(STORAGE_KEYS.parties) ?? '';
    assert.equal(rawLsParty.includes(secretCustomerName), false);
    assert.equal(rawLsParty.includes('09129998877'), false);
    const lsEnv = JSON.parse(rawLsParty) as { __bhEnv?: number; enc?: { __bhEnc?: number; ct?: string } };
    assert.equal(lsEnv.__bhEnv, 1);
    assert.equal(lsEnv.enc?.__bhEnc, 1);
    assert.ok((lsEnv.enc?.ct?.length ?? 0) > 20);

    const idbPartyJson = JSON.stringify(idbStore.get(STORAGE_KEYS.parties)?.value ?? {});
    assert.equal(idbPartyJson.includes(secretCustomerName), false);

    // Secondary manager slot enrollment while session is locked must require authorization from existing manager
    lockVaultSession();
    const unauthorizedEnroll = await enrollDevicePasscode('ehsan-mobile', 'second-8888');
    assert.equal(unauthorizedEnroll.ok, false);
    assert.equal(unauthorizedEnroll.requiresExistingManagerAuth, true);
    assert.equal(hasDeviceCredential('ehsan-mobile'), false);

    const wrongAuthEnroll = await enrollDevicePasscode('ehsan-mobile', 'second-8888', {
      authorizingManagerPasscode: 'wrong-pass',
      authorizingDeviceId: 'shop-laptop',
    });
    assert.equal(wrongAuthEnroll.ok, false);
    assert.equal(hasDeviceCredential('ehsan-mobile'), false);

    const validAuthEnroll = await enrollDevicePasscode('ehsan-mobile', 'second-8888', {
      authorizingManagerPasscode: 'master-9999',
      authorizingDeviceId: 'shop-laptop',
    });
    assert.equal(validAuthEnroll.ok, true);
    // Both devices must wrap the exact same workspace DEK so data remains readable across devices
    assert.equal(readVaultKeyring()?.dekFingerprint, firstFp);

    // Verify unlocking as second device can decrypt records written by first device
    lockVaultSession();
    resetStorageRuntimeCacheForTests();
    assert.equal((await verifyDevicePasscode('ehsan-mobile', 'second-8888')).ok, true);
    const rehydrated = await reconcileAndHydrateVault([STORAGE_KEYS.parties]);
    const parties = rehydrated.hydratedValues[STORAGE_KEYS.parties] as Array<{ name: string }>;
    assert.equal(parties[0]?.name, secretCustomerName);

    // Real operator & role PIN verification + brute-force cooldown
    const opPinHash = await hashOperatorPin('۷۷۸۸');
    const ops: RbacOperatorRecord[] = [
      {
        id: 'op-chief',
        fullName: 'مدیر کل',
        email: 'chief@local',
        role: 'chief_accountant',
        active: true,
        permissions: RBAC_ROLE_PRESETS.chief_accountant,
        pinHash: await hashOperatorPin('5566'),
      },
      {
        id: 'op-wh',
        fullName: 'انباردار',
        email: 'wh1@local',
        role: 'warehouse',
        active: true,
        permissions: RBAC_ROLE_PRESETS.warehouse,
        pinHash: opPinHash,
      },
    ];

    // Blank PIN rejected
    const blankRes = await verifyRbacOrOperatorPin({
      rawPin: '   ',
      activeDeviceId: 'ehsan-mobile',
      targetOperator: ops[1],
      operators: ops,
    });
    assert.equal(blankRes.ok, false);

    // Valid Persian-digit PIN for target operator accepted
    const validOpRes = await verifyRbacOrOperatorPin({
      rawPin: '7788',
      activeDeviceId: 'ehsan-mobile',
      targetOperator: ops[1],
      operators: ops,
    });
    assert.equal(validOpRes.ok, true);

    // Role switch accepts admin PIN
    const validAdminPin = await verifyRbacOrOperatorPin({
      rawPin: '5566',
      activeDeviceId: 'ehsan-mobile',
      operators: ops,
    });
    assert.equal(validAdminPin.ok, true);

    // 5 wrong PIN attempts trigger cooldown
    for (let i = 0; i < 4; i += 1) {
      const fail = await verifyRbacOrOperatorPin({
        rawPin: '0000',
        activeDeviceId: 'ehsan-mobile',
        targetOperator: ops[1],
        operators: ops,
        requireDevicePasscodeFallback: false,
      });
      assert.equal(fail.ok, false);
      assert.equal(fail.cooldownSeconds, undefined);
    }
    const fifthFail = await verifyRbacOrOperatorPin({
      rawPin: '0000',
      activeDeviceId: 'ehsan-mobile',
      targetOperator: ops[1],
      operators: ops,
      requireDevicePasscodeFallback: false,
    });
    assert.equal(fifthFail.ok, false);
    assert.ok((fifthFail.cooldownSeconds ?? 0) > 0);

    // Strict RBAC capability enforcement cannot be bypassed even by tampered permission flags
    const tamperedAuditorPerms = sanitizePermissionsForRole('auditor', RBAC_ROLE_PRESETS.chief_accountant);
    assert.equal(tamperedAuditorPerms.canCreateVoucher, false);
    assert.equal(tamperedAuditorPerms.canManageSettings, false);
    assert.equal(checkRbacAction('auditor', RBAC_ROLE_PRESETS.chief_accountant, 'issue_invoice').allowed, false);

    const tamperedWarehousePerms = sanitizePermissionsForRole('warehouse', {
      ...RBAC_ROLE_PRESETS.warehouse,
      canManageSettings: true,
      canManageTreasury: true,
      canCreateVoucher: true,
    });
    assert.equal(tamperedWarehousePerms.canEditInventory, true);
    assert.equal(tamperedWarehousePerms.canManageSettings, false);
    assert.equal(tamperedWarehousePerms.canManageTreasury, false);
    assert.equal(checkRbacAction('warehouse', RBAC_ROLE_PRESETS.chief_accountant, 'manage_treasury').allowed, false);
    assert.equal(checkRbacAction('warehouse', tamperedWarehousePerms, 'edit_inventory').allowed, true);
  } finally {
    setIndexedDbKvTestAdapter(null);
    resetAuthAttemptTrackersForTests();
    resetStorageRuntimeCacheForTests();
  }
});

test('Sayadi cheque IDs are never synthesized with fake timestamps and enforce strict 16-digit validation', () => {
  assert.equal(normalizeAndValidateSayadiId(''), undefined);
  assert.equal(normalizeAndValidateSayadiId('   '), undefined);
  assert.equal(
    normalizeAndValidateSayadiId('۱۴۰۴-۸۸۲۹-۱۰۰۴-۴۱۱۲'),
    '1404882910044112'
  );
  assert.throws(() => normalizeAndValidateSayadiId('123456'), /۱۶ رقم/);
  assert.throws(() => normalizeAndValidateSayadiId('140488291004abcd'), /۱۶ رقم/);

  const baseSale: InvoiceRecord = {
    id: 'inv-sayadi-1',
    invoiceNumber: 'INV-1404-500',
    invoiceType: 'sale',
    partyName: 'مشتری تست',
    warehouse: 'انبار مرکزی FIFO',
    date: '1404/10/10',
    dueDate: '1404/11/10',
    subtotal: 5_000_000,
    discountAmount: 0,
    vatAmount: 0,
    amount: 5_000_000,
    paidAmount: 0,
    creditAmount: 5_000_000,
    currencyCode: 'IRR',
    exchangeRate: 1,
    daysOverdue: 0,
    status: 'در انتظار تایید',
    paymentTerms: 'ترکیبی',
    items: [],
  };

  // Omitted Sayadi ID stays undefined (no synthetic timestamp IDs)
  const withoutSayadi = prepareInvoiceIssueWithSettlement({
    invoice: baseSale,
    initialSettlement: {
      cashIrr: 0,
      bankIrr: 0,
      chequeIrr: 5_000_000,
      chequeNumber: 'CHK-551',
    },
    autoJournalDocNumber: 'DOC-501',
    settlementJournalDocNumber: 'DOC-502',
  });
  assert.ok(withoutSayadi.newCheque);
  assert.equal(withoutSayadi.newCheque.sayadiId, undefined);

  // Explicit 16-digit Sayadi ID is normalized cleanly
  const withSayadi = prepareInvoiceIssueWithSettlement({
    invoice: baseSale,
    initialSettlement: {
      cashIrr: 0,
      bankIrr: 0,
      chequeIrr: 5_000_000,
      chequeNumber: 'CHK-552',
      chequeSayadiId: '۱۴۰۴۸۸۲۹۱۰۰۴۴۱۱۲',
    },
    autoJournalDocNumber: 'DOC-503',
    settlementJournalDocNumber: 'DOC-504',
  });
  assert.equal(withSayadi.newCheque?.sayadiId, '1404882910044112');

  // Cashflow entry also leaves omitted Sayadi ID undefined and validates supplied ID
  const cfNoSayadi = buildSimpleCashflowEntry({
    input: {
      kind: 'receipt_from_party',
      channel: 'cheque',
      amountIrr: 2_000_000,
      date: '1404/10/11',
      partyName: 'مشتری تست',
      chequeNumber: 'CHK-901',
    },
    docNumber: 'DOC-505',
    invoices: [],
  });
  assert.equal(cfNoSayadi.newCheque?.sayadiId, undefined);

  assert.throws(() =>
    buildSimpleCashflowEntry({
      input: {
        kind: 'receipt_from_party',
        channel: 'cheque',
        amountIrr: 2_000_000,
        date: '1404/10/11',
        partyName: 'مشتری تست',
        chequeSayadiId: '9988',
      },
      docNumber: 'DOC-506',
      invoices: [],
    })
  );

  // Batch text & Excel imports never manufacture fake 16-digit Sayadi IDs
  const batchParsed = parseBatchChequesText('CHK-101,مشتری تست,بانک ملت,1404/11/10,3000000,دریافتنی');
  assert.equal(batchParsed.length, 1);
  assert.equal(batchParsed[0].sayadiId, undefined);

  const holooExcelCheques = parseHolooExcelCheques([
    ['شماره چک', 'طرف حساب', 'بانک', 'سررسید', 'مبلغ'],
    ['CHK-301', 'مشتری تست', 'بانک تجارت', '1404/12/05', '6500000'],
  ]);
  assert.equal(holooExcelCheques.items[0].sayadiId, undefined);
});
