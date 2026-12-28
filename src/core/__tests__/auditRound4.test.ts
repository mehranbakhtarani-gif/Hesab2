import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildConsignmentSettlementJournal,
  buildProductionCompletionJournal,
  buildProgressStatementJournal,
  buildPromissoryNoteJournal,
  buildStocktakingAdjustmentJournal,
} from '../services/enterprisePlusStore';
import { buildSimpleCashflowEntry } from '../domain/accountingCore';
import type { AccountNode, AutoAccountMapping, InvoiceRecord, JournalEntry } from '../domain/types';

const TEST_ACCOUNTS: AccountNode[] = [
  { code: '11401', title: 'دریافتنی سفارشی', level: 'moein', group: 'دارایی', normalSide: 'بد' },
  { code: '11405', title: 'سپرده حسن انجام سفارشی', level: 'moein', group: 'دارایی', normalSide: 'بد' },
  { code: '11406', title: 'سپرده بیمه سفارشی', level: 'moein', group: 'دارایی', normalSide: 'بد' },
  { code: '31501', title: 'پیش‌دریافت پیمان سفارشی', level: 'moein', group: 'بدهی', normalSide: 'بس' },
  { code: '61103', title: 'درآمد پیمانکاری سفارشی', level: 'moein', group: 'درآمد', normalSide: 'بس' },
  { code: '31101', title: 'پرداختنی سفارشی', level: 'moein', group: 'بدهی', normalSide: 'بس' },
  { code: '61101', title: 'فروش سفارشی', level: 'moein', group: 'درآمد', normalSide: 'بس' },
  { code: '71204', title: 'هزینه حق‌العمل امانی سفارشی', level: 'moein', group: 'هزینه', normalSide: 'بد' },
  { code: '51102', title: 'بهای تمام‌شده امانی سفارشی', level: 'moein', group: 'هزینه', normalSide: 'بد' },
  { code: '61204', title: 'درآمد کمیسیون امانی سفارشی', level: 'moein', group: 'درآمد', normalSide: 'بس' },
  { code: '11501', title: 'موجودی کالای سفارشی', level: 'moein', group: 'دارایی', normalSide: 'بد' },
  { code: '71301', title: 'کسری انبار سفارشی', level: 'moein', group: 'هزینه', normalSide: 'بد' },
  { code: '61301', title: 'اضافی انبار سفارشی', level: 'moein', group: 'درآمد', normalSide: 'بس' },
  { code: '11502', title: 'کالای ساخته‌شده سفارشی', level: 'moein', group: 'دارایی', normalSide: 'بد' },
  { code: '11504', title: 'کالای در جریان ساخت سفارشی', level: 'moein', group: 'دارایی', normalSide: 'بد' },
  { code: '51202', title: 'سربار جذب‌شده سفارشی', level: 'moein', group: 'هزینه', normalSide: 'بس' },
];

const CUSTOM_MAPPING: AutoAccountMapping = {
  cash: '10101',
  bank: '10201',
  ar: '11401',
  ap: '31101',
  inventory: '11501',
  revenue: '61101',
  salesReturn: '60102',
  cogs: '50101',
  vatSale: '30401',
  vatPurchase: '10405',
  chequeReceivable: '10301',
  chequePayable: '30201',
  payrollPayable: '30501',
  payrollExpense: '70301',
  contractRetentionReceivable: '11405',
  contractInsuranceReceivable: '11406',
  contractPrepayment: '31501',
  contractServiceRevenue: '61103',
  consignmentCommissionExpense: '71204',
  consignmentCogs: '51102',
  consignmentCommissionIncome: '61204',
  inventoryShortageExpense: '71301',
  inventorySurplusIncome: '61301',
  productionFinishedGoods: '11502',
  wipInventory: '11504',
  overheadAbsorbed: '51202',
};

function assertBalanced(j: JournalEntry | null): asserts j is JournalEntry {
  assert.ok(j, 'journal must not be null');
  const lines = j.lineItems ?? [];
  assert.ok(lines.length >= 2, 'journal must have at least 2 lines');
  const d = lines.reduce((s, l) => s + l.debit, 0);
  const c = lines.reduce((s, l) => s + l.credit, 0);
  assert.equal(d, c, 'debits must equal credits');
  assert.equal(j.debit, d);
  assert.equal(j.credit, c);
  assert.ok(d > 0);
}

test('R4-1: buildProgressStatementJournal respects mapping, chart titles, date validation, and lock', () => {
  const contract = {
    id: 'c-r4',
    contractNumber: 'CT-R4',
    title: 'پروژه توسعه',
    employerName: 'شرکت کاوه',
    totalAmountIrr: 1_000_000_000,
    startDate: '1404/01/01',
    endDate: '1404/12/29',
    retentionPct: 10,
    insurancePct: 5,
    prepaymentIrr: 100_000_000,
    actualCostIrr: 0,
    status: 'فعال' as const,
  };
  const statement = {
    id: 'st-r4',
    contractId: 'c-r4',
    statementNumber: 'PS-R4-01',
    date: '1404/10/15',
    cumulativePct: 20,
    periodWorkIrr: 200_000_000,
    retentionWithheldIrr: 20_000_000,
    insuranceWithheldIrr: 10_000_000,
    prepaymentAmortizationIrr: 10_000_000,
    netPayableIrr: 160_000_000,
    status: 'تایید شده' as const,
  };

  // Custom mapping + chart title lookup
  const mapped = buildProgressStatementJournal({
    contract,
    statement,
    docNumber: 'DOC-R4-1',
    accountMapping: CUSTOM_MAPPING,
    accounts: TEST_ACCOUNTS,
    lockedPeriodUntilShamsi: '1404/09/30',
  });
  assertBalanced(mapped);
  const lines = mapped.lineItems ?? [];
  assert.equal(lines.find((l) => l.accountCode === '11401')?.accountName, 'دریافتنی سفارشی');
  assert.equal(lines.find((l) => l.accountCode === '11405')?.debit, 20_000_000);
  assert.equal(lines.find((l) => l.accountCode === '11406')?.debit, 10_000_000);
  assert.equal(lines.find((l) => l.accountCode === '31501')?.debit, 10_000_000);
  assert.equal(lines.find((l) => l.accountCode === '61103')?.credit, 200_000_000);

  // Default codes preserved without mapping
  const defaults = buildProgressStatementJournal({ contract, statement, docNumber: 'DOC-R4-1D' });
  assertBalanced(defaults);
  const defCodes = (defaults.lineItems ?? []).map((l) => l.accountCode);
  assert.deepEqual(defCodes, ['10401', '10405', '10406', '30501', '60103']);

  // Locked period throws
  assert.throws(() =>
    buildProgressStatementJournal({
      contract,
      statement,
      docNumber: 'DOC-R4-1L',
      lockedPeriodUntilShamsi: '1404/10/15',
    })
  );

  // Invalid Shamsi date throws
  assert.throws(() =>
    buildProgressStatementJournal({
      contract,
      statement: { ...statement, date: 'invalid-date' },
      docNumber: 'DOC-R4-1I',
    })
  );
});

test('R4-2: buildConsignmentSettlementJournal respects mapping and lock for outgoing and incoming', () => {
  const base = {
    id: 'cs-r4',
    docNumber: 'CNG-R4',
    partyName: 'نگین تجارت',
    sku: 'SKU-R4',
    productName: 'پارچه',
    date: '1404/10/10',
    deliveredQty: 100,
    soldQty: 20,
    returnedQty: 0,
    unitPriceIrr: 50_000,
    commissionPct: 5,
    status: 'تسویه جزئی' as const,
  };

  // Outgoing custom mapping
  const out = buildConsignmentSettlementJournal({
    rec: { ...base, direction: 'outgoing' },
    settleQty: 10,
    date: '1404/10/20',
    docNumber: 'DOC-R4-2O',
    accountMapping: CUSTOM_MAPPING,
    accounts: TEST_ACCOUNTS,
    lockedPeriodUntilShamsi: '1404/10/01',
  });
  assertBalanced(out);
  const outLines = out.lineItems ?? [];
  assert.equal(outLines.find((l) => l.accountCode === '11401')?.debit, 475_000);
  assert.equal(outLines.find((l) => l.accountCode === '71204')?.debit, 25_000);
  assert.equal(outLines.find((l) => l.accountCode === '61101')?.credit, 500_000);

  // Incoming custom mapping
  const inc = buildConsignmentSettlementJournal({
    rec: { ...base, direction: 'incoming' },
    settleQty: 10,
    date: '1404/10/20',
    docNumber: 'DOC-R4-2I',
    accountMapping: CUSTOM_MAPPING,
    accounts: TEST_ACCOUNTS,
    lockedPeriodUntilShamsi: '1404/10/01',
  });
  assertBalanced(inc);
  const incLines = inc.lineItems ?? [];
  assert.equal(incLines.find((l) => l.accountCode === '51102')?.debit, 500_000);
  assert.equal(incLines.find((l) => l.accountCode === '61204')?.credit, 25_000);
  assert.equal(incLines.find((l) => l.accountCode === '31101')?.credit, 475_000);

  // Default codes preserved without mapping
  const defOut = buildConsignmentSettlementJournal({
    rec: { ...base, direction: 'outgoing' },
    settleQty: 10,
    date: '1404/10/20',
    docNumber: 'DOC-R4-2DO',
  });
  assert.deepEqual((defOut.lineItems ?? []).map((l) => l.accountCode), ['10401', '70204', '60101']);

  const defInc = buildConsignmentSettlementJournal({
    rec: { ...base, direction: 'incoming' },
    settleQty: 10,
    date: '1404/10/20',
    docNumber: 'DOC-R4-2DI',
  });
  assert.deepEqual((defInc.lineItems ?? []).map((l) => l.accountCode), ['50102', '60204', '30101']);

  // Locked period throws
  assert.throws(() =>
    buildConsignmentSettlementJournal({
      rec: { ...base, direction: 'outgoing' },
      settleQty: 10,
      date: '1404/10/10',
      docNumber: 'DOC-R4-2L',
      lockedPeriodUntilShamsi: '1404/10/15',
    })
  );
});

test('R4-3: stocktaking, production completion, and promissory note enforce mapping, date override, and lock', () => {
  const session = {
    id: 'stk-r4',
    sessionCode: 'S-R4',
    warehouse: 'مرکزی',
    date: '1404/09/25',
    frozen: false,
    committeeMembers: 'کمیته',
    status: 'نهایی شده' as const,
    lines: [
      { sku: 'A', productName: 'A', systemQty: 100, unitCostIrr: 10_000, count1: 95, count2: null, count3: null, finalQty: 95 },
      { sku: 'B', productName: 'B', systemQty: 50, unitCostIrr: 10_000, count1: 54, count2: null, count3: null, finalQty: 54 },
    ],
  };

  // Explicit date override allows posting after locked session date
  const stkMapped = buildStocktakingAdjustmentJournal({
    session,
    docNumber: 'DOC-R4-3',
    date: '1404/10/05',
    accountMapping: CUSTOM_MAPPING,
    accounts: TEST_ACCOUNTS,
    lockedPeriodUntilShamsi: '1404/09/30',
  });
  assertBalanced(stkMapped);
  assert.equal(stkMapped.date, '1404/10/05');
  const stkLines = stkMapped.lineItems ?? [];
  assert.equal(stkLines.find((l) => l.accountCode === '71301')?.debit, 50_000);
  assert.equal(stkLines.find((l) => l.accountCode === '61301')?.credit, 40_000);
  assert.equal(stkLines.filter((l) => l.accountCode === '11501').length, 2);

  // Default codes preserved without mapping
  const stkDef = buildStocktakingAdjustmentJournal({ session, docNumber: 'DOC-R4-3D' });
  assertBalanced(stkDef);
  const stkDefCodes = new Set((stkDef.lineItems ?? []).map((l) => l.accountCode));
  assert.deepEqual([...stkDefCodes].sort(), ['10501', '60301', '70301']);

  // Locked session date without override throws
  assert.throws(() =>
    buildStocktakingAdjustmentJournal({
      session,
      docNumber: 'DOC-R4-3L',
      lockedPeriodUntilShamsi: '1404/09/30',
    })
  );

  // Production completion + reversal custom mapping & lock
  const order = {
    id: 'po-r4',
    orderNumber: 'PRD-R4',
    productSku: 'FG-1',
    productName: 'محصول نهایی',
    date: '1404/10/10',
    plannedQty: 10,
    completedQty: 10,
    wipQty: 0,
    standardMaterialCostIrr: 500_000,
    actualMaterialCostIrr: 520_000,
    overheadCostIrr: 80_000,
    status: 'تکمیل شده' as const,
  };
  const prod = buildProductionCompletionJournal({
    order,
    docNumber: 'DOC-R4-P',
    date: '1404/10/10',
    accountMapping: CUSTOM_MAPPING,
    accounts: TEST_ACCOUNTS,
    lockedPeriodUntilShamsi: '1404/10/01',
  });
  assertBalanced(prod);
  assert.equal((prod.lineItems ?? []).find((l) => l.accountCode === '11502')?.debit, 600_000);
  assert.equal((prod.lineItems ?? []).find((l) => l.accountCode === '11504')?.credit, 520_000);
  assert.equal((prod.lineItems ?? []).find((l) => l.accountCode === '51202')?.credit, 80_000);

  const prodRev = buildProductionCompletionJournal({
    order,
    docNumber: 'DOC-R4-PR',
    isReversal: true,
    date: '1404/10/12',
    accountMapping: CUSTOM_MAPPING,
    accounts: TEST_ACCOUNTS,
  });
  assertBalanced(prodRev);
  assert.equal((prodRev.lineItems ?? []).find((l) => l.accountCode === '11502')?.credit, 600_000);

  assert.throws(() =>
    buildProductionCompletionJournal({
      order,
      docNumber: 'DOC-R4-PL',
      date: '1404/09/20',
      lockedPeriodUntilShamsi: '1404/10/01',
    })
  );

  // Promissory note memo journal enforces lock
  assert.throws(() =>
    buildPromissoryNoteJournal({
      note: {
        id: 'pn-r4',
        serialNumber: 'SFT-R4',
        kind: 'سفته',
        direction: 'پرداختنی',
        partyName: 'کاوه',
        faceValueIrr: 300_000,
        issueDate: '1404/09/01',
        dueDate: '1404/12/29',
        purpose: 'ضمانت',
        status: 'فعال نزد طرف',
      },
      docNumber: 'DOC-R4-PN',
      date: '1404/09/15',
      lockedPeriodUntilShamsi: '1404/09/30',
    })
  );
});

test('R4-4: buildSimpleCashflowEntry resolves mapped AR/AP accounts and enforces lock', () => {
  const sampleInvoices: InvoiceRecord[] = [
    {
      id: 'inv-r4',
      invoiceNumber: 'INV-R4-1',
      invoiceType: 'sale',
      partyName: 'مشتری تست',
      warehouse: 'مرکزی',
      date: '1404/10/01',
      dueDate: '1404/11/01',
      subtotal: 1_000_000,
      discountAmount: 0,
      vatAmount: 0,
      amount: 1_000_000,
      paidAmount: 0,
      creditAmount: 1_000_000,
      currencyCode: 'IRR',
      exchangeRate: 1,
      daysOverdue: 0,
      status: 'ارسال شده',
      paymentTerms: 'نسیه',
      items: [],
    },
  ];

  const receipt = buildSimpleCashflowEntry({
    input: {
      kind: 'receipt_from_party',
      channel: 'cash',
      amountIrr: 400_000,
      partyName: 'مشتری تست',
      date: '1404/10/10',
      note: 'دریافت تست',
    },
    docNumber: 'CF-R4-1',
    invoices: sampleInvoices,
    accountMapping: CUSTOM_MAPPING,
    lockedPeriodUntilShamsi: '1404/09/30',
  });
  assertBalanced(receipt.journal);
  assert.equal((receipt.journal.lineItems ?? []).find((l) => l.credit === 400_000)?.accountCode, '11401');

  const payment = buildSimpleCashflowEntry({
    input: {
      kind: 'payment_to_party',
      channel: 'cash',
      amountIrr: 250_000,
      partyName: 'تامین‌کننده تست',
      date: '1404/10/10',
      note: 'پرداخت تست',
    },
    docNumber: 'CF-R4-2',
    invoices: sampleInvoices,
    accountMapping: CUSTOM_MAPPING,
    lockedPeriodUntilShamsi: '1404/09/30',
  });
  assertBalanced(payment.journal);
  assert.equal((payment.journal.lineItems ?? []).find((l) => l.debit === 250_000)?.accountCode, '31101');

  assert.throws(() =>
    buildSimpleCashflowEntry({
      input: {
        kind: 'receipt_from_party',
        channel: 'cash',
        amountIrr: 100_000,
        partyName: 'مشتری تست',
        date: '1404/09/15',
      },
      docNumber: 'CF-R4-L',
      invoices: sampleInvoices,
      accountMapping: CUSTOM_MAPPING,
      lockedPeriodUntilShamsi: '1404/09/30',
    })
  );
});
