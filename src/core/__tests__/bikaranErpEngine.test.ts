import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildUnifiedApprovalQueue,
  computePartyCreditProfile,
  deriveInvoicePipelineStage,
  getNextStatusForPipelineStage,
  runCustomReport,
} from '../services/bikaranErpEngine';
import type { ChequeItem, InventoryItem, InvoiceRecord, JournalEntry, PartyRecord } from '../domain/types';

function makeParty(overrides: Partial<PartyRecord> = {}): PartyRecord {
  return {
    id: 'p-1',
    code: 'C-1001',
    name: 'شرکت آلفا',
    partyType: 'customer',
    nationalId: '10101010101',
    economicCode: '411111111111',
    phone: '09120000001',
    email: 'alpha@example.com',
    city: 'تهران',
    address: 'تهران',
    creditLimit: 100_000_000,
    priceTier: 'wholesale',
    discountPct: 0,
    openingBalance: 0,
    status: 'فعال',
    ...overrides,
  };
}

function makeInvoice(overrides: Partial<InvoiceRecord> = {}): InvoiceRecord {
  return {
    id: 'inv-1',
    invoiceNumber: 'INV-1404-001',
    invoiceType: 'sale',
    partyName: 'شرکت آلفا',
    partyCode: 'C-1001',
    warehouse: 'انبار مرکزی',
    date: '1404/02/10',
    dueDate: '1404/03/10',
    subtotal: 50_000_000,
    discountAmount: 0,
    vatAmount: 0,
    amount: 50_000_000,
    paidAmount: 0,
    creditAmount: 50_000_000,
    currencyCode: 'IRR',
    exchangeRate: 1,
    daysOverdue: 0,
    status: 'تایید شده',
    paymentTerms: 'نسیه ۳۰ روزه',
    items: [],
    ...overrides,
  };
}

function makeCheque(overrides: Partial<ChequeItem> = {}): ChequeItem {
  return {
    id: 'chq-1',
    chequeNumber: 'CHQ-100',
    sayadiId: '1234567890123456',
    party: 'شرکت آلفا',
    bank: 'بانک ملت',
    dueDate: '1404/03/15',
    amount: 20_000_000,
    type: 'دریافتنی',
    status: 'در جریان',
    ...overrides,
  };
}

function makeJournal(overrides: Partial<JournalEntry> = {}): JournalEntry {
  return {
    id: 'j-1',
    docNumber: 'DOC-1404-001',
    date: '1404/02/10',
    description: 'سند فروش نمونه',
    accountCode: '10301',
    accountName: 'حساب‌های دریافتنی',
    debit: 50_000_000,
    credit: 0,
    status: 'پیش‌نویس',
    ...overrides,
  };
}

function makeInventory(overrides: Partial<InventoryItem> = {}): InventoryItem {
  return {
    id: 'item-1',
    sku: 'SKU-1',
    name: 'نخ پلی‌استر ۱۵۰',
    category: 'نخ',
    warehouse: 'انبار مرکزی',
    qtyOnHand: 10,
    unit: 'کیلو',
    reorderPoint: 20,
    fifoUnitCost: 1_000_000,
    totalValue: 10_000_000,
    lastBatchDate: '1404/01/15',
    lotNumber: 'L-1',
    cartonCount: 2,
    ...overrides,
  };
}

test('runCustomReport filters, groups, aggregates totals, and sorts invoices', () => {
  const invoices = [
    makeInvoice({ id: 'i1', invoiceNumber: 'INV-1', partyName: 'آلفا', date: '1404/01/10', amount: 40_000_000, creditAmount: 40_000_000, status: 'تایید شده' }),
    makeInvoice({ id: 'i2', invoiceNumber: 'INV-2', partyName: 'آلفا', date: '1404/02/15', amount: 60_000_000, creditAmount: 10_000_000, paidAmount: 50_000_000, status: 'تایید شده' }),
    makeInvoice({ id: 'i3', invoiceNumber: 'INV-3', partyName: 'بتا', date: '1404/03/01', amount: 30_000_000, creditAmount: 30_000_000, status: 'ارسال شده' }),
  ];

  const grouped = runCustomReport({
    source: 'invoices',
    visibleColumns: ['partyName', 'amount', 'creditAmount'],
    dateFrom: '1404/01/01',
    dateTo: '1404/02/29',
    statusFilter: 'تایید شده',
    groupBy: 'partyName',
    sortKey: 'amount',
    sortDir: 'desc',
    invoices,
    journals: [],
    parties: [],
    cheques: [],
    inventory: [],
  });

  assert.equal(grouped.isGrouped, true);
  assert.equal(grouped.rawCount, 2);
  assert.equal(grouped.rows.length, 1);
  assert.equal(grouped.rows[0].partyName, 'آلفا');
  assert.equal(grouped.rows[0].__count, 2);
  assert.equal(grouped.totals.amount, 100_000_000);
  assert.equal(grouped.totals.creditAmount, 50_000_000);
});

test('runCustomReport maps cheque fields (type, party, bank) and inventory stockStatus accurately', () => {
  const chqReport = runCustomReport({
    source: 'cheques',
    visibleColumns: ['direction', 'partyName', 'bankName', 'amount'],
    invoices: [],
    journals: [],
    parties: [],
    cheques: [makeCheque({ type: 'دریافتنی', party: 'نگین بافت', bank: 'ملی', amount: 15_000_000 })],
    inventory: [],
  });

  assert.equal(chqReport.rows[0].direction, 'دریافتی');
  assert.equal(chqReport.rows[0].partyName, 'نگین بافت');
  assert.equal(chqReport.rows[0].bankName, 'ملی');
  assert.equal(chqReport.totals.amount, 15_000_000);

  const invReport = runCustomReport({
    source: 'inventory',
    visibleColumns: ['sku', 'qtyOnHand', 'stockStatus', 'totalValue'],
    statusFilter: 'نیاز به سفارش',
    invoices: [],
    journals: [],
    parties: [],
    cheques: [],
    inventory: [
      makeInventory({ id: 'a', sku: 'LOW', qtyOnHand: 5, reorderPoint: 10, totalValue: 5_000_000 }),
      makeInventory({ id: 'b', sku: 'OK', qtyOnHand: 50, reorderPoint: 10, totalValue: 50_000_000 }),
    ],
  });

  assert.equal(invReport.rows.length, 1);
  assert.equal(invReport.rows[0].sku, 'LOW');
  assert.equal(invReport.totals.totalValue, 5_000_000);
});

test('computePartyCreditProfile handles low-risk, bounced cheques, overdue, over-limit, and blocked parties', () => {
  const goodParty = makeParty({ creditLimit: 200_000_000 });
  const goodProfile = computePartyCreditProfile(
    goodParty,
    [makeInvoice({ status: 'تسویه شده', creditAmount: 0, paidAmount: 50_000_000 })],
    []
  );
  assert.equal(goodProfile.tier, 'کم‌ریسک');
  assert.equal(goodProfile.score, 100);
  assert.equal(goodProfile.bouncedChequesCount, 0);

  const riskyProfile = computePartyCreditProfile(
    makeParty({ creditLimit: 100_000_000 }),
    [
      makeInvoice({
        id: 'o1',
        amount: 120_000_000,
        creditAmount: 120_000_000,
        daysOverdue: 45,
        status: 'ارسال شده',
      }),
    ],
    [makeCheque({ status: 'برگشتی' })]
  );
  assert.equal(riskyProfile.bouncedChequesCount, 1);
  assert.equal(riskyProfile.overdueCount, 1);
  assert.equal(riskyProfile.utilizationPct, 120);
  assert.ok(riskyProfile.tier === 'پرریسک' || riskyProfile.tier === 'مسدود اعتباری');
  assert.ok(riskyProfile.score < 50);

  const blockedProfile = computePartyCreditProfile(
    makeParty({ status: 'مسدود', creditLimit: 100_000_000 }),
    [],
    []
  );
  assert.equal(blockedProfile.tier, 'مسدود اعتباری');
  assert.equal(blockedProfile.recommendedLimitIrr, 0);
  assert.ok(blockedProfile.score <= 25);
});

test('deriveInvoicePipelineStage and getNextStatusForPipelineStage map workflow stages properly', () => {
  assert.equal(deriveInvoicePipelineStage(makeInvoice({ invoiceType: 'proforma', status: 'پیش‌نویس' })), 'proforma');
  assert.equal(deriveInvoicePipelineStage(makeInvoice({ status: 'در انتظار تایید' })), 'credit_review');
  assert.equal(deriveInvoicePipelineStage(makeInvoice({ status: 'تایید شده' })), 'warehouse');
  assert.equal(deriveInvoicePipelineStage(makeInvoice({ status: 'ارسال شده' })), 'finalized');
  assert.equal(deriveInvoicePipelineStage(makeInvoice({ status: 'تسویه شده' })), 'settled');
  assert.equal(deriveInvoicePipelineStage(makeInvoice({ status: 'ابطال‌شده' })), null);
  assert.equal(deriveInvoicePipelineStage(makeInvoice({ invoiceType: 'purchase' })), null);

  assert.equal(getNextStatusForPipelineStage('warehouse'), 'تایید شده');
  assert.equal(getNextStatusForPipelineStage('finalized'), 'ارسال شده');
  assert.equal(getNextStatusForPipelineStage('settled'), 'تسویه شده');
  assert.equal(getNextStatusForPipelineStage('proforma'), null);
});

test('buildUnifiedApprovalQueue aggregates draft journals, pending invoices, and over-limit sales invoices', () => {
  const party = makeParty({ creditLimit: 50_000_000 });
  const journals = [
    makeJournal({ id: 'j-draft', status: 'پیش‌نویس' }),
    makeJournal({ id: 'j-final', status: 'قطعی' }),
  ];
  const invoices = [
    makeInvoice({ id: 'inv-pending', status: 'در انتظار تایید', amount: 30_000_000, creditAmount: 30_000_000 }),
    makeInvoice({ id: 'inv-overlimit', status: 'ارسال شده', amount: 80_000_000, creditAmount: 80_000_000 }),
    makeInvoice({ id: 'inv-settled', status: 'تسویه شده', amount: 20_000_000, creditAmount: 0, paidAmount: 20_000_000 }),
  ];

  const queue = buildUnifiedApprovalQueue({
    journals,
    invoices,
    parties: [party],
    cheques: [],
    decisions: {},
  });

  const kinds = queue.map((item) => item.kind);
  assert.ok(kinds.includes('journal'));
  assert.ok(kinds.includes('invoice_pending'));
  assert.ok(kinds.includes('invoice_credit'));
  assert.equal(queue.length, 3);
});
