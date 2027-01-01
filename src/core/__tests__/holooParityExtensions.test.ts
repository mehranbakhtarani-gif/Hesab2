import assert from 'node:assert/strict';
import test from 'node:test';
import { applyManualInventoryMovementAndFifo } from '../domain/accountingCore';
import type {
  CashAccountRecord,
  FifoCostLayer,
  InventoryItem,
  InvoiceRecord,
  PartyRecord,
} from '../domain/types';
import { CLOUD_COLLECTION_LABELS, CLOUD_SYNC_COLLECTION_KEYS } from '../services/cloudSyncService';
import { computeSeasonalTaxReport } from '../services/holooCorporateEngine';
import { parseHolooPartyRows } from '../services/holooExcelImport';
import {
  createFullBackupSnapshot,
  resetStorageRuntimeCacheForTests,
  restoreErpExtensionModules,
} from '../storage/localStorage';

test('cashAccounts round-trips through restoreErpExtensionModules/createFullBackupSnapshot and is cloud-synced', async () => {
  assert.ok(CLOUD_SYNC_COLLECTION_KEYS.includes('cashAccounts'));
  assert.ok(CLOUD_COLLECTION_LABELS.cashAccounts);

  const store = new Map<string, string>();
  const events: string[] = [];
  const prevStorage = globalThis.localStorage;
  const prevWindow = (globalThis as Record<string, unknown>).window;
  const fakeLs = {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => {
      store.set(k, v);
    },
    removeItem: (k: string) => {
      store.delete(k);
    },
    clear: () => {
      store.clear();
    },
    key: (i: number) => Array.from(store.keys())[i] ?? null,
    get length() {
      return store.size;
    },
  };

  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: fakeLs });
  Object.defineProperty(globalThis, 'window', {
    configurable: true,
    value: {
      localStorage: fakeLs,
      dispatchEvent: (ev: { type: string }) => {
        events.push(ev.type);
        return true;
      },
    },
  });

  try {
    resetStorageRuntimeCacheForTests();
    const accounts: CashAccountRecord[] = [
      {
        id: 'ca-test-1',
        code: '10101',
        title: 'صندوق مرکزی',
        kind: 'cashbox',
        openingBalanceIrr: 12_000_000,
        active: true,
      },
      {
        id: 'ca-test-2',
        code: '10205',
        title: 'بانک ملت جاری',
        kind: 'bank',
        bankName: 'بانک ملت',
        openingBalanceIrr: 85_000_000,
        active: true,
      },
    ];

    const restored = restoreErpExtensionModules({ cashAccounts: accounts });
    assert.equal(restored, 1);
    assert.ok(events.includes('bh-cash-accounts-changed'));

    await new Promise((r) => setTimeout(r, 25));

    const snap = createFullBackupSnapshot();
    assert.equal(snap.cashAccounts?.length, 2);
    assert.equal(snap.cashAccounts?.[1].code, '10205');
    assert.equal(snap.cashAccounts?.[1].openingBalanceIrr, 85_000_000);
  } finally {
    resetStorageRuntimeCacheForTests();
    Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: prevStorage });
    if (prevWindow === undefined) {
      delete (globalThis as Record<string, unknown>).window;
    } else {
      Object.defineProperty(globalThis, 'window', { configurable: true, value: prevWindow });
    }
  }
});

test('applyManualInventoryMovementAndFifo honors explicit sourceWarehouse for transfers across warehouses', () => {
  const item: InventoryItem = {
    id: 'inv-item-1',
    sku: 'YRN-500',
    name: 'نخ پلی‌استر ۳۰۰',
    category: 'نخ',
    warehouse: 'انبار مرکزی',
    warehouseBalances: {
      'انبار مرکزی': 50,
      'انبار شعبه غرب': 40,
      'انبار خروجی': 10,
    },
    qtyOnHand: 100,
    reorderPoint: 10,
    unit: 'کیلوگرم',
    fifoUnitCost: 120_000,
    totalValue: 12_000_000,
    lastBatchDate: '۱۴۰۴/۰۱/۰۵',
    lotNumber: 'LOT-A',
    cartonCount: 10,
  };

  const layers: FifoCostLayer[] = [
    {
      id: 'l-central',
      sku: 'YRN-500',
      productName: 'نخ پلی‌استر ۳۰۰',
      warehouse: 'انبار مرکزی',
      date: '۱۴۰۴/۰۱/۰۱',
      lotNumber: 'LOT-A',
      initialQty: 50,
      remainingQty: 50,
      unitCost: 100_000,
      sourceDoc: 'OPEN-1',
    },
    {
      id: 'l-west',
      sku: 'YRN-500',
      productName: 'نخ پلی‌استر ۳۰۰',
      warehouse: 'انبار شعبه غرب',
      date: '۱۴۰۴/۰۱/۰۳',
      lotNumber: 'LOT-B',
      initialQty: 40,
      remainingQty: 40,
      unitCost: 140_000,
      sourceDoc: 'PUR-1',
    },
    {
      id: 'l-out',
      sku: 'YRN-500',
      productName: 'نخ پلی‌استر ۳۰۰',
      warehouse: 'انبار خروجی',
      date: '۱۴۰۴/۰۱/۰۵',
      lotNumber: 'LOT-C',
      initialQty: 10,
      remainingQty: 10,
      unitCost: 140_000,
      sourceDoc: 'TR-1',
    },
  ];

  const result = applyManualInventoryMovementAndFifo({
    item,
    type: 'انتقال',
    qty: 15,
    sourceWarehouse: 'انبار شعبه غرب',
    targetWarehouse: 'انبار خروجی',
    unitCost: 140_000,
    referenceDoc: 'TR-404',
    date: '۱۴۰۴/۰۶/۱۲',
    fifoLayers: layers,
  });

  assert.equal(result.updatedItem.warehouseBalances?.['انبار مرکزی'], 50);
  assert.equal(result.updatedItem.warehouseBalances?.['انبار شعبه غرب'], 25);
  assert.equal(result.updatedItem.warehouseBalances?.['انبار خروجی'], 25);
  assert.equal(result.updatedItem.qtyOnHand, 100);

  const westRemaining = result.nextFifoLayers
    .filter((l) => l.warehouse === 'انبار شعبه غرب')
    .reduce((s, l) => s + l.remainingQty, 0);
  const outRemaining = result.nextFifoLayers
    .filter((l) => l.warehouse === 'انبار خروجی')
    .reduce((s, l) => s + l.remainingQty, 0);
  assert.equal(westRemaining, 25);
  assert.equal(outRemaining, 25);
});

test('computeSeasonalTaxReport aggregates Shamsi quarters, subtracts returns, computes net VAT, and flags missing tax IDs', () => {
  const parties: PartyRecord[] = [
    {
      id: 'p-1',
      code: '1001',
      name: 'شرکت خریدار رسمی',
      partyType: 'customer',
      nationalId: '10101234567',
      economicCode: '411112345678',
      postalCode: '1136913511',
      phone: '09120001111',
      email: '',
      address: 'تهران',
      city: 'تهران',
      priceTier: 'wholesale',
      discountPct: 0,
      creditLimit: 0,
      openingBalance: 0,
      status: 'فعال',
    },
    {
      id: 'p-2',
      code: '2001',
      name: 'تأمین‌کننده فاقد شناسه',
      partyType: 'vendor',
      nationalId: '',
      economicCode: '',
      phone: '09120002222',
      email: '',
      address: 'قم',
      city: 'قم',
      priceTier: 'wholesale',
      discountPct: 0,
      creditLimit: 0,
      openingBalance: 0,
      status: 'فعال',
    },
  ];

  const makeInv = (overrides: Partial<InvoiceRecord>): InvoiceRecord => ({
    id: overrides.id ?? 'inv-1',
    invoiceNumber: overrides.invoiceNumber ?? 'INV-1',
    invoiceType: overrides.invoiceType ?? 'sale',
    partyName: overrides.partyName ?? '',
    partyCode: overrides.partyCode,
    warehouse: 'مرکزی',
    date: overrides.date ?? '۱۴۰۴/۰۲/۱۰',
    dueDate: '۱۴۰۴/۰۳/۱۰',
    subtotal: overrides.subtotal ?? 0,
    discountAmount: overrides.discountAmount ?? 0,
    vatAmount: overrides.vatAmount ?? 0,
    amount: overrides.amount ?? 0,
    paidAmount: 0,
    creditAmount: overrides.amount ?? 0,
    currencyCode: 'IRR',
    exchangeRate: 1,
    daysOverdue: 0,
    status: overrides.status ?? 'تایید شده',
    paymentTerms: '',
    items: [],
  });

  const invoices: InvoiceRecord[] = [
    // Spring sale: net 10,000,000, VAT 1,000,000
    makeInv({
      id: 's-spring',
      invoiceType: 'sale',
      partyCode: '1001',
      partyName: 'شرکت خریدار رسمی',
      date: '۱۴۰۴/۰۱/۲۵',
      subtotal: 11_000_000,
      discountAmount: 1_000_000,
      vatAmount: 1_000_000,
      amount: 11_000_000,
    }),
    // Spring sale return: net -2,000,000, VAT -200,000
    makeInv({
      id: 'sr-spring',
      invoiceType: 'sale_return',
      partyCode: '1001',
      partyName: 'شرکت خریدار رسمی',
      date: '۱۴۰۴/۰۳/۱۵',
      subtotal: 2_000_000,
      discountAmount: 0,
      vatAmount: 200_000,
      amount: 2_200_000,
    }),
    // Spring purchase (missing tax ID): net 5,000,000, VAT 500,000
    makeInv({
      id: 'pu-spring',
      invoiceType: 'purchase',
      partyCode: '2001',
      partyName: 'تأمین‌کننده فاقد شناسه',
      date: '۱۴۰۴/۰۲/۲۰',
      subtotal: 5_000_000,
      discountAmount: 0,
      vatAmount: 500_000,
      amount: 5_500_000,
    }),
    // Proforma & Voided & Summer sale (must be excluded from Spring report)
    makeInv({
      id: 'pf-spring',
      invoiceType: 'proforma',
      partyCode: '1001',
      partyName: 'شرکت خریدار رسمی',
      date: '۱۴۰۴/۰۲/۰۱',
      subtotal: 50_000_000,
      vatAmount: 5_000_000,
      amount: 55_000_000,
    }),
    makeInv({
      id: 'void-spring',
      invoiceType: 'sale',
      partyCode: '1001',
      partyName: 'شرکت خریدار رسمی',
      date: '۱۴۰۴/۰۲/۰۵',
      subtotal: 40_000_000,
      vatAmount: 4_000_000,
      amount: 44_000_000,
      status: 'ابطال‌شده',
    }),
    makeInv({
      id: 's-summer',
      invoiceType: 'sale',
      partyCode: '1001',
      partyName: 'شرکت خریدار رسمی',
      date: '۱۴۰۴/۰۴/۱۰',
      subtotal: 20_000_000,
      vatAmount: 2_000_000,
      amount: 22_000_000,
    }),
  ];

  const spring = computeSeasonalTaxReport({ invoices, parties, quarter: 'spring' });
  assert.equal(spring.salesNetTaxableIrr, 8_000_000);
  assert.equal(spring.salesVatIrr, 800_000);
  assert.equal(spring.purchaseNetTaxableIrr, 5_000_000);
  assert.equal(spring.purchaseVatIrr, 500_000);
  assert.equal(spring.netVatPayableIrr, 300_000);
  assert.equal(spring.saleRows[0].invoiceCount, 1);
  assert.equal(spring.saleRows[0].returnCount, 1);
  assert.equal(spring.saleRows[0].postalCode, '1136913511');
  assert.equal(spring.missingTaxIdCount, 1);

  const fullYear = computeSeasonalTaxReport({ invoices, parties, quarter: 'all' });
  assert.equal(fullYear.salesNetTaxableIrr, 28_000_000);
  assert.equal(fullYear.netVatPayableIrr, 2_300_000);
});

test('parseHolooPartyRows extracts registrationNumber and postalCode columns accurately', () => {
  const rows: string[][] = [
    ['کد تفصیلی', 'نام طرف حساب', 'نوع', 'شناسه ملی', 'کد اقتصادی', 'شماره ثبت', 'کد پستی', 'تلفن', 'شهر'],
    ['1042', 'شرکت نساجی پارس', 'خریدار', '10320001122', '411112340001', '554120', '1415564311', '09121234567', 'تهران'],
  ];

  const parsed = parseHolooPartyRows(rows);
  assert.equal(parsed.items.length, 1);
  assert.equal(parsed.items[0].code, '1042');
  assert.equal(parsed.items[0].registrationNumber, '554120');
  assert.equal(parsed.items[0].postalCode, '1415564311');
  assert.ok(parsed.matchedColumns.includes('شماره ثبت'));
  assert.ok(parsed.matchedColumns.includes('کد پستی'));
});
