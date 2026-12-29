import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  DEFAULT_AUTO_ACCOUNT_MAPPING,
  resolveAccountCode,
} from '../domain/accountingPrimitives';
import {
  applyInvoiceInventoryAndFifo,
  applyManualInventoryMovementAndFifo,
  buildInvoiceAutoJournal,
  buildLoanInstallmentJournal,
  buildSimpleCashflowEntry,
  computeLiveTrialBalance,
  computeOverviewMetrics,
} from '../domain/accountingCore';
import { computeBankReconciliationSummary } from '../domain/accountingBankReconcile';
import {
  INITIAL_ACCOUNTS,
  parseBulkCsvProducts,
  runEnterpriseAuditChecks,
  runLocalCopilotQuery,
} from '../services/enterpriseEngines';
import { computeTimesheetNetPay } from '../services/enterprisePlusStore';
import { buildPartyStatement } from '../services/holooCorporateEngine';
import {
  computeConsolidatedTrialBalance,
  computeIndirectCashFlowStatement,
  reconcileSubsidiaryControlAccounts,
} from '../services/enterpriseParityChecks';
import { parseHolooInventoryRows } from '../services/holooExcelImport';
import { isEncryptedBackupEnvelope } from '../services/parityEngines';
import { STORAGE_KEYS } from '../storage/localStorage';
import { buildSyncBackupFile } from '../sync/localFolderMode';
import {
  fetchSupabaseBackupPayload,
  MAX_SUPABASE_BACKUPS,
  saveSupabaseBackup,
} from '../sync/supabaseBackup';
import type {
  AccountNode,
  AutoAccountMapping,
  BankLoanRecord,
  BankTransaction,
  FifoCostLayer,
  InventoryItem,
  InvoiceItem,
  InvoiceRecord,
  JournalEntry,
  PartyRecord,
} from '../domain/types';

function makeParty(overrides: Partial<PartyRecord> & { id: string; code: string; name: string; partyType: PartyRecord['partyType'] }): PartyRecord {
  return {
    nationalId: '0012345678',
    economicCode: '411000000001',
    phone: '09121234567',
    email: 'test@example.ir',
    city: 'تهران',
    address: 'خیابان مرکزی',
    creditLimit: 0,
    priceTier: 'wholesale',
    discountPct: 0,
    openingBalance: 0,
    status: 'فعال',
    ...overrides,
  };
}

function makeItem(id: string, sku: string, productName: string, quantity: number, unitPrice: number, extra?: Partial<InvoiceItem>): InvoiceItem {
  return {
    id,
    sku,
    productName,
    quantity,
    unit: 'عدد',
    unitPrice,
    discountPct: 0,
    vatPct: 0,
    lineTotal: Math.round(quantity * unitPrice),
    ...extra,
  };
}

function assertBalanced(j: JournalEntry | null, label: string): asserts j is JournalEntry {
  assert.ok(j, `${label} should produce a journal`);
  const d = (j.lineItems ?? []).reduce((s, l) => s + l.debit, 0);
  const c = (j.lineItems ?? []).reduce((s, l) => s + l.credit, 0);
  assert.equal(d, c, `${label} must balance (debit=${d}, credit=${c})`);
  assert.equal(j.debit, d);
  assert.equal(j.credit, c);
}

test('FIFO exact numerical verification: Buy 10@100 + 20@120, Sell 15 -> COGS 1,600, Remaining 15@120', () => {
  const wh = 'انبار مرکزی FIFO';
  const baseItem: InventoryItem = {
    id: 'inv-fifo-1',
    sku: 'SKU-FIFO',
    name: 'کالای تست فایفو',
    category: 'عمومی',
    unit: 'عدد',
    lotNumber: 'L0',
    cartonCount: 0,
    qtyOnHand: 0,
    reorderPoint: 5,
    warehouse: wh,
    fifoUnitCost: 0,
    totalValue: 0,
    lastBatchDate: '1404/01/01',
  };

  const purchase1: InvoiceRecord = {
    id: 'p1',
    invoiceNumber: 'PUR-001',
    invoiceType: 'purchase',
    date: '1404/01/10',
    partyName: 'تامین‌کننده الف',
    partyCode: 'V-1',
    warehouse: wh,
    items: [makeItem('it-p1', 'SKU-FIFO', 'کالای تست فایفو', 10, 100)],
    subtotal: 1_000,
    discountAmount: 0,
    vatAmount: 0,
    amount: 1_000,
    paidAmount: 0,
    creditAmount: 1_000,
    dueDate: '1404/02/10',
    currencyCode: 'IRR',
    exchangeRate: 1,
    paymentTerms: 'اعتباری',
    status: 'تایید شده',
    daysOverdue: 0,
  };

  const purchase2: InvoiceRecord = {
    ...purchase1,
    id: 'p2',
    invoiceNumber: 'PUR-002',
    date: '1404/01/15',
    items: [makeItem('it-p2', 'SKU-FIFO', 'کالای تست فایفو', 20, 120)],
    subtotal: 2_400,
    amount: 2_400,
    creditAmount: 2_400,
  };

  const r1 = applyInvoiceInventoryAndFifo({
    invoice: purchase1,
    inventory: [baseItem],
    fifoLayers: [],
    costingMethod: 'fifo',
  });
  const r2 = applyInvoiceInventoryAndFifo({
    invoice: purchase2,
    inventory: r1.nextInventory,
    fifoLayers: r1.nextFifoLayers,
    costingMethod: 'fifo',
  });

  assert.equal(r2.nextInventory[0].qtyOnHand, 30);
  assert.equal(r2.nextInventory[0].totalValue, 3_400);

  const sale1: InvoiceRecord = {
    id: 's1',
    invoiceNumber: 'SAL-001',
    invoiceType: 'sale',
    date: '1404/01/20',
    partyName: 'مشتری ب',
    partyCode: 'C-1',
    warehouse: wh,
    items: [makeItem('it-s1', 'SKU-FIFO', 'کالای تست فایفو', 15, 200)],
    subtotal: 3_000,
    discountAmount: 0,
    vatAmount: 0,
    amount: 3_000,
    paidAmount: 0,
    creditAmount: 3_000,
    dueDate: '1404/02/20',
    currencyCode: 'IRR',
    exchangeRate: 1,
    paymentTerms: 'اعتباری',
    status: 'تایید شده',
    daysOverdue: 0,
  };

  const rSale = applyInvoiceInventoryAndFifo({
    invoice: sale1,
    inventory: r2.nextInventory,
    fifoLayers: r2.nextFifoLayers,
    costingMethod: 'fifo',
  });

  assert.equal(rSale.totalCogsIrr, 1_600);
  assert.equal(rSale.nextInventory[0].qtyOnHand, 15);
  assert.equal(rSale.nextInventory[0].totalValue, 1_800);
  const activeLayers = rSale.nextFifoLayers.filter((l) => l.remainingQty > 0);
  assert.equal(activeLayers.length, 1);
  assert.equal(activeLayers[0].remainingQty, 15);
  assert.equal(activeLayers[0].unitCost, 120);

  // Over-sell throws when allowNegativeInventory is false
  assert.throws(() =>
    applyInvoiceInventoryAndFifo({
      invoice: {
        ...sale1,
        id: 's-over',
        invoiceNumber: 'SAL-OVER',
        items: [makeItem('it-over', 'SKU-FIFO', 'کالای تست فایفو', 16, 200)],
      },
      inventory: rSale.nextInventory,
      fifoLayers: rSale.nextFifoLayers,
      costingMethod: 'fifo',
      allowNegativeInventory: false,
    })
  );

  // Sales return of 5 units at explicit original unit cost 120 restores stock & reduces COGS
  const saleReturn: InvoiceRecord = {
    ...sale1,
    id: 'sr1',
    invoiceNumber: 'SR-001',
    invoiceType: 'sale_return',
    date: '1404/01/22',
    items: [makeItem('it-sr1', 'SKU-FIFO', 'کالای تست فایفو', 5, 200, { originalUnitCostIrr: 120 })],
    subtotal: 1_000,
    amount: 1_000,
    creditAmount: 1_000,
  };
  const rRet = applyInvoiceInventoryAndFifo({
    invoice: saleReturn,
    inventory: rSale.nextInventory,
    fifoLayers: rSale.nextFifoLayers,
    costingMethod: 'fifo',
  });
  assert.equal(rRet.totalCogsIrr, 600);
  assert.equal(rRet.nextInventory[0].qtyOnHand, 20);
  assert.equal(rRet.nextInventory[0].totalValue, 2_400);

  // Purchase return of 5 units from PUR-002 removes 5@120
  const purchaseReturn: InvoiceRecord = {
    ...purchase2,
    id: 'pr1',
    invoiceNumber: 'PR-001',
    invoiceType: 'purchase_return',
    date: '1404/01/24',
    items: [makeItem('it-pr1', 'SKU-FIFO', 'کالای تست فایفو', 5, 120, { sourceDocRef: 'PUR-002' })],
    subtotal: 600,
    amount: 600,
    creditAmount: 600,
  };
  const rPr = applyInvoiceInventoryAndFifo({
    invoice: purchaseReturn,
    inventory: rRet.nextInventory,
    fifoLayers: rRet.nextFifoLayers,
    costingMethod: 'fifo',
  });
  assert.equal(rPr.totalCogsIrr, 600);
  assert.equal(rPr.nextInventory[0].qtyOnHand, 15);
  assert.equal(rPr.nextInventory[0].totalValue, 1_800);
});

test('Weighted-average costing parity: Buy 10@100 + 20@120, Sell 15 -> COGS 1,700', () => {
  const wh = 'انبار مرکزی';
  const item: InventoryItem = {
    id: 'inv-wa',
    sku: 'SKU-WA',
    name: 'کالای موزون',
    category: 'عمومی',
    unit: 'عدد',
    lotNumber: 'L1',
    cartonCount: 0,
    qtyOnHand: 10,
    reorderPoint: 0,
    warehouse: wh,
    fifoUnitCost: 100,
    totalValue: 1_000,
    lastBatchDate: '1404/01/01',
  };
  const initialLayers: FifoCostLayer[] = [
    {
      id: 'l-init',
      sku: 'SKU-WA',
      productName: 'کالای موزون',
      warehouse: wh,
      date: '1404/01/01',
      lotNumber: 'L1',
      initialQty: 10,
      remainingQty: 10,
      unitCost: 100,
      sourceDoc: 'OPEN',
    },
  ];
  const buy20: InvoiceRecord = {
    id: 'b20',
    invoiceNumber: 'PUR-WA',
    invoiceType: 'purchase',
    date: '1404/01/05',
    partyName: 'تامین',
    items: [makeItem('it-b20', 'SKU-WA', 'کالای موزون', 20, 120)],
    subtotal: 2_400,
    discountAmount: 0,
    vatAmount: 0,
    amount: 2_400,
    paidAmount: 0,
    creditAmount: 2_400,
    dueDate: '1404/02/05',
    currencyCode: 'IRR',
    exchangeRate: 1,
    paymentTerms: 'اعتباری',
    warehouse: wh,
    status: 'تایید شده',
    daysOverdue: 0,
  };
  const afterBuy = applyInvoiceInventoryAndFifo({
    invoice: buy20,
    inventory: [item],
    fifoLayers: initialLayers,
    costingMethod: 'weighted_avg',
  });
  assert.equal(afterBuy.nextInventory[0].qtyOnHand, 30);
  const sell15: InvoiceRecord = {
    ...buy20,
    id: 's15',
    invoiceNumber: 'SAL-WA',
    invoiceType: 'sale',
    date: '1404/01/10',
    items: [makeItem('it-s15', 'SKU-WA', 'کالای موزون', 15, 200)],
    subtotal: 3_000,
    amount: 3_000,
    creditAmount: 3_000,
  };
  const afterSell = applyInvoiceInventoryAndFifo({
    invoice: sell15,
    inventory: afterBuy.nextInventory,
    fifoLayers: afterBuy.nextFifoLayers,
    costingMethod: 'weighted_avg',
  });
  // Exact decimal weighted-average costing: 3400 / 30 = 113.333333 -> sell 15 = 1,700 (zero rounding drift!)
  assert.equal(afterSell.totalCogsIrr, 1_700);
  assert.equal(afterSell.nextInventory[0].qtyOnHand, 15);
  assert.equal(afterSell.nextInventory[0].totalValue, 1_700);
  assert.ok(Math.abs(afterSell.nextInventory[0].fifoUnitCost - 3_400 / 30) < 0.0001);

  // Full depletion of remaining 15 units consumes the exact remaining value (1,700)
  const sellLast15: InvoiceRecord = {
    ...sell15,
    id: 's15-last',
    invoiceNumber: 'SAL-WA-2',
    date: '1404/01/12',
  };
  const afterFinal = applyInvoiceInventoryAndFifo({
    invoice: sellLast15,
    inventory: afterSell.nextInventory,
    fifoLayers: afterSell.nextFifoLayers,
    costingMethod: 'weighted_avg',
  });
  assert.equal(afterFinal.totalCogsIrr, 1_700);
  assert.equal(afterFinal.nextInventory[0].qtyOnHand, 0);
  assert.equal(afterFinal.nextInventory[0].totalValue, 0);
  assert.equal(afterSell.totalCogsIrr + afterFinal.totalCogsIrr, 3_400);
});

test('Weighted-average decimal layers preserve zero Rial drift across odd multi-stage sales and manual outbound', () => {
  const wh = 'انبار مرکزی';
  let inv: InventoryItem[] = [
    {
      id: 'inv-wa-odd',
      sku: 'SKU-WA-ODD',
      name: 'کالای چندمرحله‌ای',
      category: 'عمومی',
      unit: 'عدد',
      lotNumber: 'L1',
      cartonCount: 0,
      qtyOnHand: 10,
      reorderPoint: 0,
      warehouse: wh,
      fifoUnitCost: 100,
      totalValue: 1_000,
      lastBatchDate: '1404/01/01',
    },
  ];
  let layers: FifoCostLayer[] = [
    {
      id: 'l-odd-1',
      sku: 'SKU-WA-ODD',
      productName: 'کالای چندمرحله‌ای',
      warehouse: wh,
      date: '1404/01/01',
      lotNumber: 'L1',
      initialQty: 10,
      remainingQty: 10,
      unitCost: 100,
      sourceDoc: 'OPEN',
    },
  ];
  const buy = applyManualInventoryMovementAndFifo({
    item: inv[0],
    type: 'ورود',
    qty: 20,
    unitCost: 120,
    referenceDoc: 'IN-2',
    date: '1404/01/02',
    fifoLayers: layers,
    costingMethod: 'weighted_avg',
  });
  inv = [buy.updatedItem];
  layers = buy.nextFifoLayers;
  assert.equal(inv[0].qtyOnHand, 30);
  assert.equal(inv[0].totalValue, 3_400);

  let totalCogs = 0;
  for (const qty of [7, 11, 12]) {
    const out = applyManualInventoryMovementAndFifo({
      item: inv[0],
      type: 'خروج',
      qty,
      unitCost: 0,
      referenceDoc: `OUT-${qty}`,
      date: '1404/01/05',
      fifoLayers: layers,
      costingMethod: 'weighted_avg',
    });
    totalCogs += out.totalValueDeltaIrr;
    inv = [out.updatedItem];
    layers = out.nextFifoLayers;
  }
  assert.equal(inv[0].qtyOnHand, 0);
  assert.equal(inv[0].totalValue, 0);
  assert.equal(totalCogs, 3_400, 'Sum of odd weighted-avg outbound COGS must equal exact cost basis (3,400)');
});

test('Holoo Apex custom print forms cover all specialized financial report layouts', () => {
  const sheetSrc = fs.readFileSync('src/ui/components/reports/HolooApexReportPrintSheet.tsx', 'utf8');
  for (const key of ['profit_loss', 'balance_sheet', 'cashflow', 'party_ledger', 'aging', 'consolidated']) {
    assert.ok(sheetSrc.includes(`reportKind === '${key}'`), `Missing dedicated Holoo Apex print layout for ${key}`);
  }
  for (const theme of ['holoo_classic', 'executive_minimal', 'audit_compact']) {
    assert.ok(sheetSrc.includes(theme), `Missing Holoo Apex print theme ${theme}`);
  }
  const wsSrc = fs.readFileSync('src/ui/pages/ReportsWorkspace.tsx', 'utf8');
  assert.match(wsSrc, /<HolooApexReportPrintSheet/);
});

test('E2E business cycle: Purchases, Sale (FIFO), Receipt, Statement, Inventory GL & Trial Balance', () => {
  const wh = 'انبار مرکزی FIFO';
  const customer = makeParty({ id: 'c-e2e', code: 'C-100', name: 'فروشگاه البرز', partyType: 'customer', creditLimit: 100_000 });
  const supplier = makeParty({ id: 'v-e2e', code: 'V-100', name: 'تولیدی کاشان', partyType: 'vendor' });

  let invList: InventoryItem[] = [
    {
      id: 'i-e2e',
      sku: 'E2E-1',
      name: 'نخ پنبه',
      category: 'نخ',
      unit: 'کیلو',
      lotNumber: 'L0',
      cartonCount: 0,
      qtyOnHand: 0,
      reorderPoint: 2,
      warehouse: wh,
      fifoUnitCost: 0,
      totalValue: 0,
      lastBatchDate: '1404/01/01',
    },
  ];
  let layers: FifoCostLayer[] = [];
  const journals: JournalEntry[] = [];
  const invoices: InvoiceRecord[] = [];

  const buy = (num: string, date: string, qty: number, unitPrice: number) => {
    const inv: InvoiceRecord = {
      id: num,
      invoiceNumber: num,
      invoiceType: 'purchase',
      date,
      partyName: supplier.name,
      partyCode: supplier.code,
      warehouse: wh,
      items: [makeItem(`it-${num}`, 'E2E-1', 'نخ پنبه', qty, unitPrice, { unit: 'کیلو' })],
      subtotal: qty * unitPrice,
      discountAmount: 0,
      vatAmount: 0,
      amount: qty * unitPrice,
      paidAmount: 0,
      creditAmount: qty * unitPrice,
      dueDate: date,
      currencyCode: 'IRR',
      exchangeRate: 1,
      paymentTerms: 'اعتباری',
      status: 'تایید شده',
      daysOverdue: 0,
    };
    const r = applyInvoiceInventoryAndFifo({ invoice: inv, inventory: invList, fifoLayers: layers });
    invList = r.nextInventory;
    layers = r.nextFifoLayers;
    const j = buildInvoiceAutoJournal({ invoice: inv, docNumber: `DOC-${num}`, totalCogsIrr: r.totalCogsIrr });
    assertBalanced(j, num);
    journals.push(j);
    invoices.push(inv);
  };

  buy('P-1', '1404/02/01', 10, 100);
  buy('P-2', '1404/02/03', 20, 120);

  const sale: InvoiceRecord = {
    id: 'S-1',
    invoiceNumber: 'S-1',
    invoiceType: 'sale',
    date: '1404/02/05',
    partyName: customer.name,
    partyCode: customer.code,
    warehouse: wh,
    items: [makeItem('it-s1', 'E2E-1', 'نخ پنبه', 15, 200, { unit: 'کیلو' })],
    subtotal: 3_000,
    discountAmount: 0,
    vatAmount: 0,
    amount: 3_000,
    paidAmount: 0,
    creditAmount: 3_000,
    dueDate: '1404/03/05',
    currencyCode: 'IRR',
    exchangeRate: 1,
    paymentTerms: 'اعتباری',
    status: 'تایید شده',
    daysOverdue: 0,
  };
  const rS = applyInvoiceInventoryAndFifo({ invoice: sale, inventory: invList, fifoLayers: layers });
  invList = rS.nextInventory;
  layers = rS.nextFifoLayers;
  assert.equal(rS.totalCogsIrr, 1_600);
  const jS = buildInvoiceAutoJournal({ invoice: sale, docNumber: 'DOC-S-1', totalCogsIrr: rS.totalCogsIrr });
  assertBalanced(jS, 'S-1');
  journals.push(jS);
  invoices.push(sale);

  // Partial payment from customer into bank
  const payRes = buildSimpleCashflowEntry({
    input: {
      kind: 'receipt_from_party',
      partyName: customer.name,
      amountIrr: 1_000,
      channel: 'bank',
      date: '1404/02/06',
      note: 'دریافت جزئی فاکتور S-1',
    },
    docNumber: 'DOC-PAY-1',
    invoices,
  });
  assertBalanced(payRes.journal, 'PAY-1');
  journals.push(payRes.journal);

  const stmt = buildPartyStatement({ party: customer, invoices, journals, glOnly: true });
  assert.equal(stmt.closingBalance, 2_000);

  const trial = computeLiveTrialBalance(journals, { includeDrafts: false });
  const totalDr = trial.reduce((s, r) => s + r.closingDebit, 0);
  const totalCr = trial.reduce((s, r) => s + r.closingCredit, 0);
  assert.equal(totalDr, totalCr);
  const invGl = trial.find((r) => r.code === '10501');
  assert.equal((invGl?.closingDebit ?? 0) - (invGl?.closingCredit ?? 0), 1_800);
  assert.equal(invList[0].totalValue, 1_800);

  const checks = runEnterpriseAuditChecks({
    journals,
    invoices,
    inventory: invList,
    cheques: [],
    parties: [customer, supplier],
  });
  assert.equal(checks.find((c) => c.id === 'chk-8')?.status, 'pass');
});

test('G1: DEFAULT_AUTO_ACCOUNT_MAPPING has zero equity/expense collisions and every code exists in INITIAL_ACCOUNTS', () => {
  const byCode = new Map(INITIAL_ACCOUNTS.map((a) => [a.code, a]));
  const keys = Object.keys(DEFAULT_AUTO_ACCOUNT_MAPPING) as Array<keyof AutoAccountMapping>;
  for (const k of keys) {
    const code = resolveAccountCode(k);
    const node = byCode.get(code);
    assert.ok(node, `Default mapping key "${k}" (${code}) must exist in INITIAL_ACCOUNTS`);
    assert.equal(node.level, 'moein', `Default mapping key "${k}" (${code}) must be a moein account`);
  }

  assert.equal(byCode.get(DEFAULT_AUTO_ACCOUNT_MAPPING.consignmentCogs)?.group, 'هزینه');
  assert.equal(byCode.get(DEFAULT_AUTO_ACCOUNT_MAPPING.overheadAbsorbed)?.group, 'هزینه');
  assert.equal(byCode.get(DEFAULT_AUTO_ACCOUNT_MAPPING.inventoryShortageExpense)?.group, 'هزینه');
  assert.equal(byCode.get(DEFAULT_AUTO_ACCOUNT_MAPPING.inventorySurplusIncome)?.group, 'درآمد');
  assert.equal(byCode.get(DEFAULT_AUTO_ACCOUNT_MAPPING.contractPrepayment)?.group, 'بدهی');

  assert.notEqual(DEFAULT_AUTO_ACCOUNT_MAPPING.contractPrepayment, DEFAULT_AUTO_ACCOUNT_MAPPING.payrollPayable);
  assert.notEqual(DEFAULT_AUTO_ACCOUNT_MAPPING.inventoryShortageExpense, DEFAULT_AUTO_ACCOUNT_MAPPING.payrollExpense);
  assert.notEqual(DEFAULT_AUTO_ACCOUNT_MAPPING.wipInventory, DEFAULT_AUTO_ACCOUNT_MAPPING.finishedGoodsInventory);
  assert.notEqual(DEFAULT_AUTO_ACCOUNT_MAPPING.contractRetentionReceivable, DEFAULT_AUTO_ACCOUNT_MAPPING.vatPurchase);
  assert.notEqual(DEFAULT_AUTO_ACCOUNT_MAPPING.consignmentCommissionExpense, DEFAULT_AUTO_ACCOUNT_MAPPING.wasteExpense);
  assert.notEqual(DEFAULT_AUTO_ACCOUNT_MAPPING.consignmentCogs, DEFAULT_AUTO_ACCOUNT_MAPPING.retainedEarnings);
});

test('G2: POST /api/sms/send enforces requireAuth and rate limiting and client uses authFetch', () => {
  const serverSrc = fs.readFileSync('server.ts', 'utf8');
  assert.match(serverSrc, /app\.post\(\s*'\/api\/sms\/send'\s*,\s*requireAuth\s*,\s*aiRateLimit\(/);
  const clientSrc = fs.readFileSync('src/core/services/smsGateway.ts', 'utf8');
  assert.match(clientSrc, /authFetch\('\/api\/sms\/send'/);
});

test('G3: buildPartyStatement & reconcileSubsidiaryControlAccounts honor custom AR/AP accountMapping', () => {
  const customMap: AutoAccountMapping = { ar: '11401', ap: '31101' };
  const party = makeParty({ id: 'p-g3', code: 'C-9', name: 'آریا صنعت', partyType: 'customer' });
  const journals: JournalEntry[] = [
    {
      id: 'j-g3',
      docNumber: 'DOC-G3',
      date: '1404/05/01',
      description: 'فروش با معین سفارشی',
      accountCode: '11401',
      accountName: 'دریافتنی سفارشی',
      partyName: party.name,
      debit: 500_000,
      credit: 500_000,
      status: 'قطعی',
      lineItems: [
        { accountCode: '11401', accountName: 'دریافتنی سفارشی', description: 'بدهکار', partyName: party.name, debit: 500_000, credit: 0 },
        { accountCode: '60101', accountName: 'فروش', description: 'بستانکار', debit: 0, credit: 500_000 },
      ],
    },
  ];
  const stmt = buildPartyStatement({
    party,
    invoices: [],
    journals,
    glOnly: true,
    accountMapping: customMap,
  });
  assert.equal(stmt.closingBalance, 500_000);

  const trialRows = computeLiveTrialBalance(journals, { includeDrafts: false });
  const recon = reconcileSubsidiaryControlAccounts({
    parties: [party],
    journals,
    trialRows,
    accountMapping: customMap,
  });
  assert.equal(recon.arControlCode, '11401');
  assert.equal(recon.arGlNetDebitIrr, 500_000);
  assert.equal(recon.isReconciled, true);
});

test('G4: computeBankReconciliationSummary isolates unreconciled transactions by bankNameFilter', () => {
  const bankTxs: BankTransaction[] = [
    { id: 't-m', date: '1404/06/01', bankName: 'بانک ملت', description: 'واریز ملت', amount: 100_000, type: 'واریز', reconciled: false },
    { id: 't-s', date: '1404/06/02', bankName: 'بانک صادرات', description: 'واریز صادرات', amount: 250_000, type: 'واریز', reconciled: false },
  ];
  const mellat = computeBankReconciliationSummary({
    bankAccountCode: '10201',
    bankNameFilter: 'ملت',
    statementEndingBalanceIrr: 0,
    bankTxs,
    journals: [],
  });
  assert.equal(mellat.unreconciledBankDepositsIrr, 100_000);
});

test('G5: inventory imports never fabricate cost/price/reorder multipliers', () => {
  const excelRes = parseHolooInventoryRows([
    ['کد کالا', 'نام کالا', 'موجودی'],
    ['NO-COST', 'کالای بدون قیمت', '10'],
  ]);
  assert.equal(excelRes.items[0].fifoUnitCost, 0);
  assert.equal(excelRes.items[0].salePriceWholesale, 0);
  assert.equal(excelRes.items[0].salePriceRetail, 0);
  assert.equal(excelRes.items[0].reorderPoint, 0);
  assert.ok((excelRes.warnings?.length ?? 0) >= 2);

  const batchItems = parseBulkCsvProducts('NO-COST-2,کالا ۲,دسته,انبار,10,عدد,,');
  assert.equal(batchItems[0].fifoUnitCost, 0);
  assert.equal(batchItems[0].salePriceWholesale, 0);
  assert.equal(batchItems[0].reorderPoint, 0);
});

test('G6 & G9: runEnterpriseAuditChecks (chk-8) and Local-SLM resolve custom accountMapping', () => {
  const customMap: AutoAccountMapping = {
    bank: '10299',
    cash: '10199',
    inventory: '10599',
  };
  const journals: JournalEntry[] = [
    {
      id: 'j-map',
      docNumber: 'DOC-MAP',
      date: '1404/07/01',
      description: 'موجودی و بانک سفارشی',
      accountCode: '10599',
      accountName: 'موجودی سفارشی',
      debit: 1_500_000,
      credit: 1_500_000,
      status: 'قطعی',
      lineItems: [
        { accountCode: '10599', accountName: 'موجودی سفارشی', description: 'موجودی', debit: 1_000_000, credit: 0 },
        { accountCode: '10299', accountName: 'بانک سفارشی', description: 'بانک', debit: 400_000, credit: 0 },
        { accountCode: '10199', accountName: 'صندوق سفارشی', description: 'صندوق', debit: 100_000, credit: 0 },
        { accountCode: '50101', accountName: 'سرمایه', description: 'سرمایه', debit: 0, credit: 1_500_000 },
      ],
    },
  ];
  const inventory: InventoryItem[] = [
    {
      id: 'i-map',
      sku: 'M1',
      name: 'کالا',
      category: 'دسته',
      unit: 'عدد',
      lotNumber: 'L1',
      cartonCount: 1,
      qtyOnHand: 10,
      reorderPoint: 1,
      warehouse: 'انبار',
      fifoUnitCost: 100_000,
      totalValue: 1_000_000,
      lastBatchDate: '1404/07/01',
    },
  ];
  const checks = runEnterpriseAuditChecks({
    journals,
    invoices: [],
    inventory,
    cheques: [],
    parties: [],
    accountMapping: customMap,
  });
  assert.equal(checks.find((c) => c.id === 'chk-8')?.status, 'pass');

  const slm = runLocalCopilotQuery({
    query: 'وضعیت نقدینگی و بانک چیست؟',
    journals,
    invoices: [],
    inventory,
    cheques: [],
    parties: [],
    currencyUnit: 'IRR',
    accountMapping: customMap,
  });
  assert.match(slm.reply, /۵۰۰٬۰۰۰|500,000|۵۰۰,۰۰۰/);
});

test('Storage-version keys & 3-backup retention policy contract', () => {
  assert.equal(STORAGE_KEYS.invoices, 'billion_hesab_invoices_v2');
  assert.equal(STORAGE_KEYS.inventory, 'billion_hesab_inventory_v2');
  assert.equal(STORAGE_KEYS.fifoLayers, 'billion_hesab_fifo_layers_v2');
  assert.equal(STORAGE_KEYS.movements, 'billion_hesab_movements_v2');
  assert.equal(STORAGE_KEYS.journals, 'billion_hesab_journals_v2');
  assert.equal(STORAGE_KEYS.invoiceSettings, 'billion_hesab_invoice_settings_v2');
  assert.equal(MAX_SUPABASE_BACKUPS, 3);

  const hookSrc = fs.readFileSync('src/hooks/useAccountingApp.ts', 'utf8');
  assert.match(hookSrc, /export const MAX_LOCAL_SNAPSHOTS = 3;/);
  assert.match(hookSrc, /\.slice\(0, MAX_LOCAL_SNAPSHOTS\)/);
});

test('Supabase encrypted backup round-trip stores AES-256 envelope only and rejects wrong passphrase', async () => {
  const store: Array<Record<string, unknown>> = [];
  const config = {
    url: 'https://example.supabase.co',
    anonKey: 'sb_publishable_1234567890abcdef',
    tableName: 'billion_hesab_sync_ops',
    autoSync: false,
  };
  const mockFetch = (async (input: string | URL | Request, init?: RequestInit) => {
    const urlStr = String(input);
    const method = (init?.method ?? 'GET').toUpperCase();
    if (method === 'POST') {
      store.push(JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>);
      return new Response(null, { status: 201 });
    }
    if (method === 'GET') {
      const idMatch = urlStr.match(/id=eq\.([^&]+)/);
      if (idMatch) {
        const found = store.filter((r) => r.id === decodeURIComponent(idMatch[1]));
        return new Response(JSON.stringify(found), { status: 200 });
      }
      const sorted = [...store].sort((a, b) =>
        String(b.created_at_iso).localeCompare(String(a.created_at_iso))
      );
      return new Response(JSON.stringify(sorted), { status: 200 });
    }
    if (method === 'DELETE') {
      const idMatch = urlStr.match(/id=eq\.([^&]+)/);
      const targetId = idMatch ? decodeURIComponent(idMatch[1]) : '';
      const idx = store.findIndex((r) => r.id === targetId);
      if (idx >= 0) store.splice(idx, 1);
      return new Response(null, { status: 204 });
    }
    return new Response(null, { status: 405 });
  }) as typeof fetch;

  const hlc = { physical: 1_700_000_000_000, counter: 1, deviceId: 'shop-laptop' as const };
  const backup = buildSyncBackupFile({
    sourceDeviceId: 'shop-laptop',
    hlc,
    records: [
      {
        collection: 'invoices',
        id: 'SECRET-INV-99',
        deviceId: 'shop-laptop',
        version: 1,
        payload: { customer: 'مشتری محرمانه', amount: 987654321 },
        hlc,
        updatedAt: '001700000000000-000001-shop-laptop',
        deleted: false,
      },
    ],
    operations: [],
  });

  const saved = await saveSupabaseBackup({
    config,
    backup,
    label: 'بکاپ رمزگذاری‌شده',
    passphrase: 'StrongPassword1404',
    fetchImpl: mockFetch,
  });

  assert.equal(store.length, 1);
  const rawStored = JSON.stringify(store[0].payload);
  assert.ok(isEncryptedBackupEnvelope(store[0].payload), 'Stored cloud payload must be encrypted envelope');
  assert.ok(!rawStored.includes('SECRET-INV-99'), 'Plaintext record ID must never appear in stored cloud payload');
  assert.ok(!rawStored.includes('987654321'), 'Plaintext amount must never appear in stored cloud payload');

  // Missing passphrase rejected
  await assert.rejects(
    () => fetchSupabaseBackupPayload({ config, id: saved.saved.id, fetchImpl: mockFetch }),
    /رمزگذاری‌شده/
  );
  // Wrong passphrase rejected
  await assert.rejects(
    () => fetchSupabaseBackupPayload({ config, id: saved.saved.id, passphrase: 'wrong', fetchImpl: mockFetch })
  );
  // Right passphrase decrypts intact
  const restored = await fetchSupabaseBackupPayload({
    config,
    id: saved.saved.id,
    passphrase: 'StrongPassword1404',
    fetchImpl: mockFetch,
  });
  assert.equal(restored.records.length, 1);
  assert.equal(restored.records[0].id, 'SECRET-INV-99');

  // Verify syncManager never auto-enables live Supabase op sync
  const syncSrc = fs.readFileSync('src/core/sync/syncManager.ts', 'utf8');
  assert.doesNotMatch(syncSrc, /this\.modes\s*=\s*\{\s*\.\.\.this\.modes,\s*supabaseEnabled:\s*true\s*\}/);
  assert.doesNotMatch(syncSrc, /runHealthCheckAndSync\(\{\s*syncIfConfigured:\s*true\s*\}\)/);
});

test('G8: buildLoanInstallmentJournal supports explicit principal/interest and removes 45% artificial interest cap', () => {
  const loan: BankLoanRecord = {
    id: 'ln-1',
    bankName: 'بانک ملت',
    contractNumber: 'C-99',
    principalIrr: 100_000_000,
    interestRatePct: 24,
    totalInstallments: 24,
    paidInstallments: 0,
    monthlyInstallmentIrr: 3_000_000,
    nextDueDate: '1404/05/01',
  };

  // Monthly reducing-balance interest at 24% on 100M = 2,000,000 (66.7% of 3M installment — exceeds old 45% cap!)
  const jAuto = buildLoanInstallmentJournal({ loan, docNumber: 'DOC-LN-1', date: '1404/05/01' });
  assertBalanced(jAuto, 'loan auto interest');
  const intLine = jAuto.lineItems?.find((l) => l.accountCode === DEFAULT_AUTO_ACCOUNT_MAPPING.interestExpense);
  const prinLine = jAuto.lineItems?.find((l) => l.accountCode === DEFAULT_AUTO_ACCOUNT_MAPPING.loansPayable);
  assert.equal(intLine?.debit, 2_000_000);
  assert.equal(prinLine?.debit, 1_000_000);

  // Explicit amortization split
  const jExp = buildLoanInstallmentJournal({
    loan,
    docNumber: 'DOC-LN-2',
    date: '1404/05/02',
    principalAmountIrr: 1_250_000,
    interestAmountIrr: 1_750_000,
  });
  assertBalanced(jExp, 'loan explicit split');
  assert.equal(jExp.lineItems?.find((l) => l.accountCode === DEFAULT_AUTO_ACCOUNT_MAPPING.loansPayable)?.debit, 1_250_000);
  assert.equal(jExp.lineItems?.find((l) => l.accountCode === DEFAULT_AUTO_ACCOUNT_MAPPING.interestExpense)?.debit, 1_750_000);

  // Mismatched split rejected
  assert.throws(() =>
    buildLoanInstallmentJournal({
      loan,
      docNumber: 'DOC-LN-3',
      date: '1404/05/03',
      principalAmountIrr: 1_000_000,
      interestAmountIrr: 1_000_000,
    })
  );
});

test('G7: computeTimesheetNetPay supports configurable policy overrides', () => {
  const row = {
    employeeId: 'e1',
    fullName: 'علی رضایی',
    personnelCode: '1001',
    iban: 'IR000000000000000000000000',
    baseSalaryIrr: 20_000_000,
    overtimeHours: 10,
    shiftHours: 0,
    missionDays: 2,
    loanDeductionIrr: 0,
  };
  const def = computeTimesheetNetPay(row);
  assert.equal(def.overtimePayIrr, Math.round(10 * (20_000_000 / 220) * 1.4));
  const custom = computeTimesheetNetPay(row, {
    monthlyStandardHours: 200,
    overtimeMultiplier: 1.5,
    daysInMonth: 25,
  });
  assert.equal(custom.overtimePayIrr, 1_500_000);
  assert.equal(custom.missionPayIrr, 1_600_000);
});

test('G12: computeOverviewMetrics rolls up secondary bank accounts into bank ledger card total', () => {
  const accounts: AccountNode[] = [
    { code: '102', title: 'موجودی بانک‌ها', level: 'kol', group: 'دارایی', normalSide: 'بد' },
    { code: '10201', title: 'بانک ملت', level: 'moein', parentCode: '102', group: 'دارایی', normalSide: 'بد' },
    { code: '10202', title: 'بانک صادرات', level: 'moein', parentCode: '102', group: 'دارایی', normalSide: 'بد' },
  ];
  const journals: JournalEntry[] = [
    {
      id: 'j-banks',
      docNumber: 'DOC-B1',
      date: '1404/02/01',
      description: 'موجودی دو حساب بانکی',
      accountCode: '10201',
      accountName: 'بانک ملت',
      debit: 30_000_000,
      credit: 30_000_000,
      status: 'قطعی',
      lineItems: [
        { accountCode: '10201', accountName: 'بانک ملت', description: 'ملت', debit: 12_000_000, credit: 0 },
        { accountCode: '10202', accountName: 'بانک صادرات', description: 'صادرات', debit: 18_000_000, credit: 0 },
        { accountCode: '50101', accountName: 'سرمایه', description: 'سرمایه', debit: 0, credit: 30_000_000 },
      ],
    },
  ];
  const overview = computeOverviewMetrics({
    invoices: [],
    journals,
    cheques: [],
    inventory: [],
    bankTxs: [],
    assets: [],
    currencyUnit: 'IRR',
    accounts,
  });
  const bankSubRow = overview.ledgerCards[0]?.subRows?.find((r) => r.code === '10201');
  assert.ok(bankSubRow, 'Bank ledger sub-row should exist');
  assert.match(bankSubRow.balance, /۳۰|30/, `Expected rolled-up 30M balance, got: ${bankSubRow.balance}`);
});

test('G14: buildPartyStatement preserves manual adjustment tagged as sale voucher when not duplicating an invoice ref', () => {
  const party = makeParty({ id: 'p-g14', code: 'C-14', name: 'تجارت نوین', partyType: 'customer' });
  const inv: InvoiceRecord = {
    id: 'inv-14',
    invoiceNumber: 'INV-1404-14',
    invoiceType: 'sale',
    date: '1404/03/01',
    partyName: party.name,
    partyCode: party.code,
    warehouse: 'انبار مرکزی',
    items: [makeItem('it-14', 'S1', 'کالا', 1, 1_000_000)],
    subtotal: 1_000_000,
    discountAmount: 0,
    vatAmount: 0,
    amount: 1_000_000,
    paidAmount: 0,
    creditAmount: 1_000_000,
    dueDate: '1404/04/01',
    currencyCode: 'IRR',
    exchangeRate: 1,
    paymentTerms: 'اعتباری',
    status: 'تایید شده',
    daysOverdue: 0,
  };
  const journals: JournalEntry[] = [
    {
      id: 'j-dup',
      docNumber: 'DOC-DUP',
      date: '1404/03/01',
      description: 'سند خودکار فاکتور INV-1404-14',
      reference: 'INV-1404-14',
      voucherType: 'فروش',
      accountCode: '10401',
      accountName: 'دریافتنی',
      partyName: party.name,
      debit: 1_000_000,
      credit: 1_000_000,
      status: 'قطعی',
      lineItems: [
        { accountCode: '10401', accountName: 'دریافتنی', partyName: party.name, description: 'فاکتور', debit: 1_000_000, credit: 0 },
        { accountCode: '60101', accountName: 'فروش', description: 'فروش', debit: 0, credit: 1_000_000 },
      ],
    },
    {
      id: 'j-adj',
      docNumber: 'DOC-ADJ',
      date: '1404/03/05',
      description: 'اصلاحیه دستی فروش بدون فاکتور',
      reference: 'ADJ-99',
      voucherType: 'فروش',
      accountCode: '10401',
      accountName: 'دریافتنی',
      partyName: party.name,
      debit: 250_000,
      credit: 250_000,
      status: 'قطعی',
      lineItems: [
        { accountCode: '10401', accountName: 'دریافتنی', partyName: party.name, description: 'تعدیل دستی', debit: 250_000, credit: 0 },
        { accountCode: '60101', accountName: 'فروش', description: 'تعدیل فروش', debit: 0, credit: 250_000 },
      ],
    },
  ];
  const stmt = buildPartyStatement({ party, invoices: [inv], journals, glOnly: false });
  assert.equal(stmt.closingBalance, 1_250_000, 'Invoice + manual sale adjustment must both be included without duplicating auto invoice journal');
});

test('G11: computeIndirectCashFlowStatement reconciles Operating + Investing + Financing to GL cash change', () => {
  const journals: JournalEntry[] = [
    {
      id: 'j-open',
      docNumber: 'D1',
      date: '1404/01/01',
      description: 'سرمایه‌گذاری نقدی اولیه',
      accountCode: '10201',
      accountName: 'بانک',
      debit: 50_000_000,
      credit: 50_000_000,
      status: 'قطعی',
      lineItems: [
        { accountCode: '10201', accountName: 'بانک', description: 'واریز سرمایه', debit: 50_000_000, credit: 0 },
        { accountCode: '50101', accountName: 'سرمایه', description: 'سرمایه', debit: 0, credit: 50_000_000 },
      ],
    },
    {
      id: 'j-sale',
      docNumber: 'D2',
      date: '1404/02/01',
      description: 'فروش نسیه',
      accountCode: '10401',
      accountName: 'دریافتنی',
      debit: 10_000_000,
      credit: 10_000_000,
      status: 'قطعی',
      lineItems: [
        { accountCode: '10401', accountName: 'دریافتنی', description: 'نسیه', debit: 10_000_000, credit: 0 },
        { accountCode: '60101', accountName: 'درآمد فروش', description: 'فروش', debit: 0, credit: 10_000_000 },
      ],
    },
    {
      id: 'j-dep',
      docNumber: 'D3',
      date: '1404/02/15',
      description: 'استهلاک دوره',
      accountCode: DEFAULT_AUTO_ACCOUNT_MAPPING.depreciationExpense,
      accountName: 'هزینه استهلاک',
      debit: 2_000_000,
      credit: 2_000_000,
      status: 'قطعی',
      lineItems: [
        { accountCode: DEFAULT_AUTO_ACCOUNT_MAPPING.depreciationExpense, accountName: 'هزینه استهلاک', description: 'استهلاک', debit: 2_000_000, credit: 0 },
        { accountCode: DEFAULT_AUTO_ACCOUNT_MAPPING.accumulatedDepreciation, accountName: 'استهلاک انباشته', description: 'استهلاک انباشته', debit: 0, credit: 2_000_000 },
      ],
    },
    {
      id: 'j-asset',
      docNumber: 'D4',
      date: '1404/03/01',
      description: 'خرید تجهیزات نقدی',
      accountCode: '20101',
      accountName: 'دارایی ثابت',
      debit: 15_000_000,
      credit: 15_000_000,
      status: 'قطعی',
      lineItems: [
        { accountCode: '20101', accountName: 'دارایی ثابت', description: 'خرید تجهیزات', debit: 15_000_000, credit: 0 },
        { accountCode: '10201', accountName: 'بانک', description: 'پرداخت بانکی', debit: 0, credit: 15_000_000 },
      ],
    },
  ];
  const trialRows = computeLiveTrialBalance(journals, { includeDrafts: false });
  const cf = computeIndirectCashFlowStatement({
    trialRows,
    journals,
    accounts: INITIAL_ACCOUNTS,
  });
  assert.equal(cf.netIncomeIrr, 8_000_000);
  assert.equal(cf.depreciationAddbackIrr, 2_000_000);
  assert.equal(cf.netOperatingCashIrr, 0); // 8M profit + 2M non-cash dep - 10M AR increase = 0 cash
  assert.equal(cf.netInvestingCashIrr, -15_000_000);
  assert.equal(cf.netFinancingCashIrr, 50_000_000);
  assert.equal(cf.netCashChangeIrr, 35_000_000);
  assert.equal(cf.isReconciled, true);
  assert.equal(cf.reconciliationDiffIrr, 0);
});

test('G10: computeConsolidatedTrialBalance merges entities and eliminates intercompany prefix', () => {
  const res = computeConsolidatedTrialBalance({
    entities: [
      {
        companyId: 'شرکت مادر',
        trialRows: [
          { code: '10201', title: 'بانک', group: 'دارایی', openingDebit: 0, openingCredit: 0, turnoverDebit: 100, turnoverCredit: 0, closingDebit: 100, closingCredit: 0 },
          { code: '10409', title: 'مطالبات بین‌شرکتی', group: 'دارایی', openingDebit: 0, openingCredit: 0, turnoverDebit: 50, turnoverCredit: 0, closingDebit: 50, closingCredit: 0 },
          { code: '50101', title: 'سرمایه', group: 'سرمایه', openingDebit: 0, openingCredit: 0, turnoverDebit: 0, turnoverCredit: 150, closingDebit: 0, closingCredit: 150 },
        ],
      },
      {
        companyId: 'زیرمجموعه',
        trialRows: [
          { code: '10201', title: 'بانک', group: 'دارایی', openingDebit: 0, openingCredit: 0, turnoverDebit: 80, turnoverCredit: 0, closingDebit: 80, closingCredit: 0 },
          { code: '30109', title: 'بدهی بین‌شرکتی', group: 'بدهی', openingDebit: 0, openingCredit: 0, turnoverDebit: 0, turnoverCredit: 50, closingDebit: 0, closingCredit: 50 },
          { code: '50101', title: 'سرمایه', group: 'سرمایه', openingDebit: 0, openingCredit: 0, turnoverDebit: 0, turnoverCredit: 30, closingDebit: 0, closingCredit: 30 },
        ],
      },
    ],
    intercompanyPrefixes: ['10409', '30109'],
  });
  assert.deepEqual(res.eliminatedAccountCodes, ['10409', '30109']);
  assert.equal(res.rows.find((r) => r.code === '10201')?.closingDebit, 180);
  assert.equal(res.isBalanced, true);
});

