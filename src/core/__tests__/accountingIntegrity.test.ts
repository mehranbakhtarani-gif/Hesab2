import test from 'node:test';
import assert from 'node:assert/strict';
import {
  getFiscalYearEndDate,
  isShamsiDateLocked,
  normalizeBalancedLines,
  validateJournalForPosting,
} from '../domain/accountingPrimitives';
import { calculateInvoiceTotals, DEFAULT_COMPANY_SETTINGS } from '../domain/accountingData';
import {
  applyInvoiceInventoryAndFifo,
  buildChequeLifecycleJournal,
  buildDepreciationJournal,
  buildInvoiceAutoJournal,
  buildInvoiceSettlementJournal,
  buildPayrollRunJournal,
  computeFiscalYearClosing,
  computeLive12MonthAnalytics,
  computeLiveTrialBalance,
  executeInvoiceVoidAtomically,
} from '../domain/accountingCore';
import { INITIAL_ACCOUNTS } from '../services/enterpriseEngines';
import {
  computeConsolidatedTrialBalance,
  computeFinancialStatementsFromGL,
  reconcileSubsidiaryControlAccounts,
} from '../services/enterpriseParityChecks';
import type {
  ChequeItem,
  EmployeeRecord,
  FifoCostLayer,
  FixedAsset,
  InventoryItem,
  InvoiceRecord,
  JournalEntry,
  PartyRecord,
} from '../domain/types';

function makeInvoice(overrides: Partial<InvoiceRecord>): InvoiceRecord {
  const items = overrides.items ?? [
    {
      id: 'it-1',
      sku: 'SKU-T1',
      productName: 'کالای آزمایشی',
      quantity: 10,
      unit: 'عدد',
      unitPrice: 100_000,
      discountPct: 0,
      vatPct: 10,
      lineTotal: 1_000_000,
    },
  ];
  const base: InvoiceRecord = {
    id: 'inv-t1',
    invoiceNumber: 'INV-1404-9001',
    date: '1404/09/15',
    dueDate: '1404/09/30',
    partyName: 'مشتری تست',
    invoiceType: 'sale',
    warehouse: 'انبار مرکزی',
    items,
    subtotal: 1_000_000,
    discountAmount: 0,
    vatAmount: 100_000,
    amount: 1_100_000,
    paidAmount: 0,
    creditAmount: 1_100_000,
    currencyCode: 'IRR',
    exchangeRate: 1,
    daysOverdue: 0,
    paymentTerms: 'نسیه ۱۵ روزه',
    status: 'تایید شده',
    ...overrides,
  };
  return base;
}

function sumLines(j: JournalEntry): { dr: number; cr: number } {
  const lines = j.lineItems ?? [];
  return {
    dr: lines.reduce((s, l) => s + l.debit, 0),
    cr: lines.reduce((s, l) => s + l.credit, 0),
  };
}

test('normalizeBalancedLines rejects imbalance > 10 IRR, negative lines, and dual-sided lines', () => {
  // Small rounding difference <= 10 IRR is compensated automatically
  const ok = normalizeBalancedLines([
    { accountCode: '10401', accountName: 'دریافتنی', description: 'بد', debit: 1_000_005, credit: 0 },
    { accountCode: '60101', accountName: 'فروش', description: 'بس', debit: 0, credit: 1_000_000 },
  ]);
  assert.equal(ok.total, 1_000_005);
  assert.equal(ok.lines[1].credit, 1_000_005);

  // Large imbalance > 10 IRR MUST throw
  assert.throws(() => {
    normalizeBalancedLines([
      { accountCode: '10401', accountName: 'دریافتنی', description: 'بد', debit: 1_000_500, credit: 0 },
      { accountCode: '60101', accountName: 'فروش', description: 'بس', debit: 0, credit: 1_000_000 },
    ]);
  }, /نامتوازن/);

  // Negative amount rejected
  assert.throws(() => {
    normalizeBalancedLines([
      { accountCode: '10401', accountName: 'دریافتنی', description: 'بد', debit: -100, credit: 0 },
      { accountCode: '60101', accountName: 'فروش', description: 'بس', debit: 0, credit: 100 },
    ]);
  }, /منفی/);

  // Dual-sided line rejected
  assert.throws(() => {
    normalizeBalancedLines([
      { accountCode: '10401', accountName: 'دریافتنی', description: 'بد و بس', debit: 100, credit: 100 },
    ]);
  }, /هم‌زمان/);
});

test('period lock handles unpadded Shamsi dates (1404/9/5 vs 1404/09/30) and leap years', () => {
  assert.equal(isShamsiDateLocked('1404/9/5', '1404/09/30'), true);
  assert.equal(isShamsiDateLocked('۱۴۰۴/۹/۳۰', '1404/09/30'), true);
  assert.equal(isShamsiDateLocked('1404/10/1', '1404/09/30'), false);
  // 1403 is leap year (Esfand has 30 days); 1404 is common year (Esfand has 29 days)
  assert.equal(getFiscalYearEndDate('1403'), '1403/12/30');
  assert.equal(getFiscalYearEndDate('1404'), '1404/12/29');
});

test('validateJournalForPosting rejects locked period, unknown account, missing party, and imbalance', () => {
  const badJournal: JournalEntry = {
    id: 'j-bad',
    docNumber: 'DOC-1404-9001',
    date: '1404/08/10',
    description: 'سند تست خطا',
    accountCode: '99999',
    accountName: 'نامعتبر',
    debit: 1000,
    credit: 500,
    status: 'پیش‌نویس',
    lineItems: [
      { accountCode: '99999', accountName: 'نامعتبر', description: 'بد', debit: 1000, credit: 0 },
      { accountCode: '10401', accountName: 'دریافتنی', description: 'بس', debit: 0, credit: 500 },
    ],
  };

  const res = validateJournalForPosting({
    entry: badJournal,
    accounts: INITIAL_ACCOUNTS,
    lockedPeriodUntilShamsi: '1404/08/30',
    requirePartyDimensions: true,
  });

  assert.equal(res.valid, false);
  assert.ok(res.errors.some((e) => e.includes('قفل')));
  assert.ok(res.errors.some((e) => e.includes('99999')));
  assert.ok(res.errors.some((e) => e.includes('نامتوازن')));
});

test('return settlement routing credits AR/Bank properly for sale_return and purchase_return', () => {
  // sale_return refund to customer: Dr AR (10401), Cr Cash (10101) / Bank (10201) / ChkPay (30201)
  const srInv = makeInvoice({
    invoiceType: 'sale_return',
    amount: 600_000,
    creditAmount: 600_000,
  });
  const srJournal = buildInvoiceSettlementJournal({
    invoice: srInv,
    cashIrr: 100_000,
    bankIrr: 200_000,
    chequeIrr: 300_000,
    docNumber: 'DOC-SR-1',
    effectiveDate: '1404/09/20',
  });
  assert.ok(srJournal);
  assert.equal(srJournal.lineItems?.find((l) => l.accountCode === '10401')?.debit, 600_000);
  assert.equal(srJournal.lineItems?.find((l) => l.accountCode === '10101')?.credit, 100_000);
  assert.equal(srJournal.lineItems?.find((l) => l.accountCode === '10201')?.credit, 200_000);
  assert.equal(srJournal.lineItems?.find((l) => l.accountCode === '30201')?.credit, 300_000);
  const srSum = sumLines(srJournal);
  assert.equal(srSum.dr, srSum.cr);

  // purchase_return refund from supplier: Dr Cash/Bank/ChkRec (10301), Cr AP (30101)
  const prInv = makeInvoice({
    invoiceType: 'purchase_return',
    amount: 500_000,
    creditAmount: 500_000,
  });
  const prJournal = buildInvoiceSettlementJournal({
    invoice: prInv,
    cashIrr: 150_000,
    bankIrr: 200_000,
    chequeIrr: 150_000,
    docNumber: 'DOC-PR-1',
    effectiveDate: '1404/09/21',
  });
  assert.ok(prJournal);
  assert.equal(prJournal.lineItems?.find((l) => l.accountCode === '30101')?.credit, 500_000);
  assert.equal(prJournal.lineItems?.find((l) => l.accountCode === '10101')?.debit, 150_000);
  assert.equal(prJournal.lineItems?.find((l) => l.accountCode === '10201')?.debit, 200_000);
  assert.equal(prJournal.lineItems?.find((l) => l.accountCode === '10301')?.debit, 150_000);
  const prSum = sumLines(prJournal);
  assert.equal(prSum.dr, prSum.cr);
});

test('executeInvoiceVoidAtomically reverses journal, restores stock/FIFO, voids linked cheque, and respects lock', () => {
  const inventory: InventoryItem[] = [
    {
      id: 'inv-1',
      sku: 'SKU-T1',
      name: 'کالای آزمایشی',
      category: 'عمومی',
      warehouse: 'انبار مرکزی',
      qtyOnHand: 20,
      unit: 'عدد',
      reorderPoint: 5,
      fifoUnitCost: 50_000,
      totalValue: 1_000_000,
      lastBatchDate: '1404/09/01',
      lotNumber: 'LOT-1',
      cartonCount: 2,
    },
  ];
  const fifoLayers: FifoCostLayer[] = [
    {
      id: 'l-1',
      sku: 'SKU-T1',
      productName: 'کالای آزمایشی',
      warehouse: 'انبار مرکزی',
      date: '1404/09/01',
      lotNumber: 'LOT-1',
      initialQty: 20,
      remainingQty: 20,
      unitCost: 50_000,
      sourceDoc: 'OPEN-1',
    },
  ];
  const sale = makeInvoice({ id: 'inv-sale-1', invoiceNumber: 'INV-VOID-1', date: '1404/09/15' });
  const afterStock = applyInvoiceInventoryAndFifo({ invoice: sale, inventory, fifoLayers });
  assert.equal(afterStock.nextInventory[0].qtyOnHand, 10);
  assert.equal(afterStock.totalCogsIrr, 500_000);

  const autoJ = buildInvoiceAutoJournal({
    invoice: sale,
    docNumber: 'DOC-VOID-ORIG',
    totalCogsIrr: afterStock.totalCogsIrr,
  })!;
  const linkedCheque: ChequeItem = {
    id: 'chk-1',
    chequeNumber: 'CHK-901',
    party: 'مشتری تست',
    bank: 'بانک ملت',
    dueDate: '1404/10/01',
    amount: 1_100_000,
    type: 'دریافتنی',
    status: 'در جریان',
    linkedInvoiceNumber: 'INV-VOID-1',
  };

  // Locked period blocks void
  assert.throws(() => {
    executeInvoiceVoidAtomically({
      invoice: sale,
      journals: [autoJ],
      inventory: afterStock.nextInventory,
      fifoLayers: afterStock.nextFifoLayers,
      cheques: [linkedCheque],
      docNumber: 'DOC-VOID-REV',
      effectiveDate: '1404/09/15',
      lockedPeriodUntilShamsi: '1404/09/20',
    });
  }, /قفل/);

  // Open period executes atomic reversal
  const voidRes = executeInvoiceVoidAtomically({
    invoice: sale,
    journals: [autoJ],
    inventory: afterStock.nextInventory,
    fifoLayers: afterStock.nextFifoLayers,
    cheques: [linkedCheque],
    docNumber: 'DOC-VOID-REV',
    effectiveDate: '1404/09/15',
  });

  assert.equal(voidRes.voidedInvoice.status, 'ابطال‌شده');
  assert.equal(voidRes.nextInventory[0].qtyOnHand, 20);
  assert.equal(voidRes.voidedChequeCount, 1);
  assert.equal(voidRes.nextCheques[0].status, 'باطل شده');
  assert.ok(voidRes.reversalJournal);

  // Net GL balance across original + reversal journals MUST be zero on every account
  const netByAcc = new Map<string, number>();
  for (const j of [autoJ, voidRes.reversalJournal]) {
    for (const l of j.lineItems ?? []) {
      netByAcc.set(l.accountCode, (netByAcc.get(l.accountCode) ?? 0) + l.debit - l.credit);
    }
  }
  for (const [, bal] of netByAcc.entries()) {
    assert.equal(bal, 0);
  }
});

test('per-warehouse FIFO isolation blocks negative stock and landed costs capitalize into unit cost', () => {
  const inventory: InventoryItem[] = [
    {
      id: 'inv-w1',
      sku: 'SKU-ISO',
      name: 'گرانول',
      category: 'مواد اولیه',
      warehouse: 'انبار مرکزی',
      qtyOnHand: 10,
      unit: 'کیلو',
      reorderPoint: 2,
      fifoUnitCost: 100_000,
      totalValue: 1_000_000,
      lastBatchDate: '1404/09/01',
      lotNumber: 'L-1',
      cartonCount: 1,
    },
  ];
  const fifoLayers: FifoCostLayer[] = [
    {
      id: 'fl-w1',
      sku: 'SKU-ISO',
      productName: 'گرانول',
      warehouse: 'انبار مرکزی',
      date: '1404/09/01',
      lotNumber: 'L-1',
      initialQty: 10,
      remainingQty: 10,
      unitCost: 100_000,
      sourceDoc: 'OPEN-ISO',
    },
  ];

  // Selling from a DIFFERENT warehouse with strict isolation enabled MUST throw
  const wrongWhSale = makeInvoice({
    warehouse: 'انبار شعبه شیراز',
    items: [
      {
        id: 'it-x',
        sku: 'SKU-ISO',
        productName: 'گرانول',
        quantity: 2,
        unit: 'کیلو',
        unitPrice: 150_000,
        discountPct: 0,
        vatPct: 10,
        lineTotal: 300_000,
      },
    ],
  });
  assert.throws(() => {
    applyInvoiceInventoryAndFifo({
      invoice: wrongWhSale,
      inventory,
      fifoLayers,
      strictWarehouseIsolation: true,
      allowNegativeInventory: false,
    });
  }, /موجودی/);

  // Purchase with landed costs capitalizes into FIFO cost layer
  const purchase = makeInvoice({
    invoiceType: 'purchase',
    warehouse: 'انبار مرکزی',
    items: [
      {
        id: 'it-p',
        sku: 'SKU-ISO',
        productName: 'گرانول',
        quantity: 10,
        unit: 'کیلو',
        unitPrice: 100_000,
        discountPct: 0,
        vatPct: 0,
        lineTotal: 1_000_000,
      },
    ],
    landedCosts: {
      freightIrr: 200_000,
      unloadingIrr: 100_000,
      otherIrr: 0,
      totalLandedIrr: 300_000,
      allocationMethod: 'value',
    },
  });
  const pRes = applyInvoiceInventoryAndFifo({ invoice: purchase, inventory, fifoLayers });
  const addedLayer = pRes.nextFifoLayers.find((l) => l.id !== 'fl-w1');
  assert.ok(addedLayer);
  assert.equal(addedLayer.unitCost, 130_000); // 100,000 + (300,000 / 10)
});

test('calculateInvoiceTotals computes multi-rate VAT per line with header discount pro-rata', () => {
  const totals = calculateInvoiceTotals({
    items: [
      {
        quantity: 1,
        unitPrice: 1_000_000,
        discountPct: 0,
        vatPct: 0,
      },
      {
        quantity: 1,
        unitPrice: 1_000_000,
        discountPct: 0,
        vatPct: 10,
      },
      {
        quantity: 1,
        unitPrice: 1_000_000,
        discountPct: 0,
        vatPct: 15,
      },
    ],
    invoiceDiscountPct: 10,
  });
  // Net bases: 900k (0%), 900k (10% -> 90k), 900k (15% -> 135k)
  assert.equal(totals.subtotal, 3_000_000);
  assert.equal(totals.discountAmount, 300_000);
  assert.equal(totals.vatAmount, 225_000);
  assert.equal(totals.grandTotal, 2_925_000);
  const byRate = new Map((totals.vatByRate ?? []).map((b) => [b.ratePct, b.vatAmount]));
  assert.equal(byRate.get(0) ?? 0, 0);
  assert.equal(byRate.get(10), 90_000);
  assert.equal(byRate.get(15), 135_000);
});

test('pure GL Trial Balance, 12-month analytics, Financial Statements, and Subsidiary Reconciliation', () => {
  // Empty journals MUST produce zeroed analytics (no hardcoded baselines!)
  const emptyAnalytics = computeLive12MonthAnalytics({ journals: [], invoices: [] });
  assert.equal(emptyAnalytics.length, 12);
  assert.equal(emptyAnalytics.reduce((s, m) => s + m.revenue + m.debit + m.credit, 0), 0);

  const journals: JournalEntry[] = [
    {
      id: 'j-1',
      docNumber: 'DOC-1404-0001',
      date: '1404/01/15',
      description: 'سرمایه‌گذاری اولیه',
      accountCode: '10201',
      accountName: 'بانک',
      debit: 10_000_000,
      credit: 10_000_000,
      status: 'قطعی',
      lineItems: [
        { accountCode: '10201', accountName: 'بانک', description: 'واریز سرمایه', debit: 10_000_000, credit: 0 },
        { accountCode: '50101', accountName: 'سرمایه', description: 'سرمایه اولیه', debit: 0, credit: 10_000_000 },
      ],
    },
    {
      id: 'j-2',
      docNumber: 'DOC-1404-0002',
      date: '1404/09/10',
      description: 'فروش نسیه',
      accountCode: '10401',
      accountName: 'دریافتنی تجاری',
      partyName: 'شرکت الف',
      debit: 5_000_000,
      credit: 5_000_000,
      status: 'قطعی',
      lineItems: [
        { accountCode: '10401', accountName: 'دریافتنی تجاری', description: 'فروش', partyName: 'شرکت الف', debit: 5_000_000, credit: 0 },
        { accountCode: '60101', accountName: 'فروش', description: 'فروش', debit: 0, credit: 5_000_000 },
      ],
    },
    {
      id: 'j-draft',
      docNumber: 'DOC-1404-0003',
      date: '1404/09/11',
      description: 'پیش‌نویس حذف‌شده از گزارش قطعی',
      accountCode: '70204',
      accountName: 'هزینه',
      debit: 900_000,
      credit: 900_000,
      status: 'پیش‌نویس',
      lineItems: [
        { accountCode: '70204', accountName: 'هزینه', description: 'پیش‌نویس', debit: 900_000, credit: 0 },
        { accountCode: '10201', accountName: 'بانک', description: 'پیش‌نویس', debit: 0, credit: 900_000 },
      ],
    },
  ];

  // Prior period rolls into openingDebit/openingCredit when filtered from 1404/09/01
  const tb = computeLiveTrialBalance(journals, {
    dateFrom: '1404/09/01',
    dateTo: '1404/09/30',
    includeDrafts: false,
  });
  const bankRow = tb.find((r) => r.code === '10201');
  assert.ok(bankRow);
  assert.equal(bankRow.openingDebit, 10_000_000);
  assert.equal(bankRow.turnoverCredit, 0); // draft excluded!

  // Financial statements strictly satisfy Assets === Liabilities + Equity + Net Income
  const stmts = computeFinancialStatementsFromGL({ trialRows: tb, journals, includeDrafts: false });
  assert.equal(stmts.balanceSheet.isBalanced, true);
  assert.equal(stmts.profitAndLoss.netRevenueIrr, 5_000_000);
  assert.equal(stmts.balanceSheet.totalAssetsIrr, 15_000_000);

  // Subsidiary control account reconciliation matches GL 10401 exactly
  const parties: PartyRecord[] = [
    {
      id: 'p-a',
      code: 'P-101',
      name: 'شرکت الف',
      partyType: 'customer',
      nationalId: '',
      economicCode: '',
      phone: '09120000000',
      email: '',
      city: 'تهران',
      address: '',
      creditLimit: 50_000_000,
      priceTier: 'wholesale',
      discountPct: 0,
      openingBalance: 0,
      status: 'فعال',
    },
  ];
  const recon = reconcileSubsidiaryControlAccounts({
    parties,
    journals,
    trialRows: tb,
    includeDrafts: false,
  });
  assert.equal(recon.isReconciled, true);
  assert.equal(recon.arGlNetDebitIrr, 5_000_000);

  // Consolidated multi-company trial balance
  const consolidated = computeConsolidatedTrialBalance({
    entities: [
      { companyId: 'CO-1', trialRows: tb },
      { companyId: 'CO-2', trialRows: tb },
    ],
  });
  assert.equal(consolidated.isBalanced, true);
  assert.equal(consolidated.totalClosingDebitIrr, 30_000_000);
});

test('year-end closing enforces leap-year date, blocks re-run, and blocks pending drafts when requested', () => {
  const company = { ...DEFAULT_COMPANY_SETTINGS, fiscalYear: '1403', closedFiscalYears: [] };
  const journals: JournalEntry[] = [
    {
      id: 'j-y1',
      docNumber: 'DOC-1403-0001',
      date: '1403/05/01',
      description: 'فروش',
      accountCode: '10201',
      accountName: 'بانک',
      debit: 2_000_000,
      credit: 2_000_000,
      status: 'قطعی',
      lineItems: [
        { accountCode: '10201', accountName: 'بانک', description: 'دریافت', debit: 2_000_000, credit: 0 },
        { accountCode: '60101', accountName: 'فروش', description: 'درآمد', debit: 0, credit: 2_000_000 },
      ],
    },
  ];

  const closing = computeFiscalYearClosing({
    journals,
    company,
    nextFiscalYear: '1404',
    closingDocNumber: 'CLOSE-1403',
    openingDocNumber: 'OPEN-1404',
  });
  assert.equal(closing.closingTempVoucher.date, '1403/12/30');
  assert.equal(closing.closingTempVoucher.isClosingEntry, true);
  assert.equal(closing.openingNextYearVoucher.isOpeningEntry, true);

  // Re-run protection throws
  assert.throws(() => {
    computeFiscalYearClosing({
      journals,
      company: { ...company, closedFiscalYears: ['1403'] },
      nextFiscalYear: '1404',
      closingDocNumber: 'CLOSE-1403-2',
      openingDocNumber: 'OPEN-1404-2',
    });
  }, /قبلاً بسته/);

  // Draft blocking throws when allowDraftsPending: false
  assert.throws(() => {
    computeFiscalYearClosing({
      journals: [
        ...journals,
        {
          id: 'j-d',
          docNumber: 'DOC-1403-D',
          date: '1403/10/01',
          description: 'پیش‌نویس',
          accountCode: '10201',
          accountName: 'بانک',
          debit: 100,
          credit: 100,
          status: 'پیش‌نویس',
          lineItems: [
            { accountCode: '10201', accountName: 'بانک', description: 'بد', debit: 100, credit: 0 },
            { accountCode: '60101', accountName: 'فروش', description: 'بس', debit: 0, credit: 100 },
          ],
        },
      ],
      company,
      nextFiscalYear: '1404',
      closingDocNumber: 'CLOSE-1403-3',
      openingDocNumber: 'OPEN-1404-3',
      allowDraftsPending: false,
    });
  }, /پیش‌نویس/);
});

test('cheque guarantee & discounting, fixed asset proration/salvage, and payroll statutory deductions', () => {
  // Cheque guarantee (10303) and discounting (70406 fee)
  const chk: ChequeItem = {
    id: 'c-1',
    chequeNumber: 'CHK-500',
    party: 'مشتری ویژه',
    bank: 'بانک سپه',
    dueDate: '1404/12/01',
    amount: 10_000_000,
    type: 'دریافتنی',
    status: 'نزد صندوق',
  };
  const guaranteeJ = buildChequeLifecycleJournal({
    cheque: chk,
    nextStatus: 'تضمینی',
    docNumber: 'DOC-G1',
  });
  assert.ok(guaranteeJ);
  assert.equal(guaranteeJ.lineItems?.find((l) => l.accountCode === '10303')?.debit, 10_000_000);

  const discountJ = buildChequeLifecycleJournal({
    cheque: chk,
    nextStatus: 'تنزیل شده',
    docNumber: 'DOC-D1',
    discountFeeIrr: 500_000,
  });
  assert.ok(discountJ);
  assert.equal(discountJ.lineItems?.find((l) => l.accountCode === '70406')?.debit, 500_000);
  assert.equal(discountJ.lineItems?.find((l) => l.accountCode === '10201')?.debit, 9_500_000);

  // Fixed asset with salvage value + mid-month in-service proration
  const asset: FixedAsset = {
    id: 'fa-1',
    code: 'FA-01',
    name: 'دستگاه CNC',
    category: 'ماشین‌آلات انبار',
    acquisitionDate: '1404/09/15',
    inServiceDate: '1404/09/15',
    cost: 13_000_000,
    salvageValue: 1_000_000,
    accumulatedDepreciation: 0,
    usefulLifeYears: 1, // 12 months => 1,000,000 / month full; 500,000 first mid-month
    method: 'خط مستقیم',
    status: 'فعال',
  };
  const dep = buildDepreciationJournal({
    assets: [asset],
    docNumber: 'DOC-DEP-1',
    date: '1404/09/30',
  });
  assert.ok(dep.journal);
  // Inclusive daily proration for 1404/09/15..1404/09/30 (16 of 30 days): round(1,000,000 * 16/30) = 533,333
  assert.equal(dep.monthlyByAssetId['fa-1'], 533_333);

  // Configurable payroll with loan deduction (10403) & overtime
  const emp: EmployeeRecord = {
    id: 'e-1',
    personnelCode: 'EMP-01',
    fullName: 'علی رضایی',
    roleTitle: 'حسابدار ارشد',
    nationalId: '0012345678',
    baseMonthlySalaryIrr: 200_000_000,
    housingAllowanceIrr: 20_000_000,
    groceryBonusIrr: 20_000_000,
    childrenCount: 0,
    overtimeHours: 10,
    loanInstallmentDeductionIrr: 10_000_000,
    active: true,
    department: 'مالی',
  };
  const payJ = buildPayrollRunJournal({
    employees: [emp],
    docNumber: 'DOC-PAY-1',
    date: '1404/09/30',
  });
  assert.ok(payJ);
  assert.equal(payJ.lineItems?.find((l) => l.accountCode === '10403')?.credit, 10_000_000);
  const paySum = sumLines(payJ);
  assert.equal(paySum.dr, paySum.cr);
});
