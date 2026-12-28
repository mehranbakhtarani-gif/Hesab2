import test from 'node:test';
import assert from 'node:assert/strict';
import {
  allocateInvoiceLandedCostsToLines,
  applyManualInventoryMovementAndFifo,
  buildAssetDisposalJournal,
  buildChequeLifecycleJournal,
  buildInvoiceAutoJournal,
  buildLoanInstallmentJournal,
  computeFiscalYearClosing,
  computeLiveTrialBalance,
} from '../domain/accountingCore';
import {
  buildBankReconciliationAdjustmentJournal,
  computeBankReconciliationSummary,
  matchBankTransactionsToLedger,
} from '../domain/accountingBankReconcile';
import { DEFAULT_COMPANY_SETTINGS } from '../domain/accountingData';
import {
  buildFxRevaluationJournal,
  computeRealizedFxOnSettlement,
  FX_RECEIVABLE_ACCOUNT,
  previewFxRevaluation,
} from '../services/fxRevaluationEngine';
import {
  calculateIranPayrollItem,
  computeAbcProductAnalysis,
  computeCashFlowStatement,
  INITIAL_ACCOUNTS,
} from '../services/enterpriseEngines';
import { computeFinancialStatementsFromGL } from '../services/enterpriseParityChecks';
import {
  buildAssetLifecycleJournal,
  buildPayrollTimesheetJournal,
  computeLiveCenterRollupDetailed,
} from '../services/enterprisePlusStore';
import {
  buildTaminDskExport,
  buildTtmsSalaryTaxExport,
} from '../services/payrollStatutoryExport';
import { computeBrokerCommissionSettlements } from '../services/parityEngines';
import { buildEndorsedChequeJournal } from '../services/holooCorporateEngine';
import type {
  EmployeeRecord,
  FifoCostLayer,
  InventoryItem,
  InvoiceRecord,
  JournalEntry,
} from '../domain/types';

test('A1: computeFiscalYearClosing rejects drafts by default and prevents closing double-count in trial balance', () => {
  const baseJournals: JournalEntry[] = [
    {
      id: 'j-op',
      docNumber: 'OPEN-1404-0001',
      date: '1404/01/01',
      description: 'سند افتتاحیه',
      accountCode: '10201',
      accountName: 'بانک ملت',
      debit: 1_000_000,
      credit: 1_000_000,
      status: 'قطعی',
      isOpeningEntry: true,
      lineItems: [
        { accountCode: '10201', accountName: 'بانک ملت', description: 'بانک', debit: 1_000_000, credit: 0 },
        { accountCode: '50101', accountName: 'سرمایه', description: 'سرمایه', debit: 0, credit: 1_000_000 },
      ],
    },
    {
      id: 'j-sale',
      docNumber: 'DOC-1404-0100',
      date: '1404/05/10',
      description: 'فروش کالا',
      accountCode: '10201',
      accountName: 'بانک ملت',
      debit: 500_000,
      credit: 500_000,
      status: 'قطعی',
      lineItems: [
        { accountCode: '10201', accountName: 'بانک ملت', description: 'واریز', debit: 500_000, credit: 0 },
        { accountCode: '60101', accountName: 'درآمد فروش', description: 'فروش', debit: 0, credit: 500_000 },
      ],
    },
  ];

  const withDraft: JournalEntry[] = [
    ...baseJournals,
    {
      id: 'j-draft',
      docNumber: 'DOC-1404-0101',
      date: '1404/06/01',
      description: 'پیش‌نویس',
      accountCode: '70401',
      accountName: 'هزینه',
      debit: 100_000,
      credit: 100_000,
      status: 'پیش‌نویس',
      lineItems: [
        { accountCode: '70401', accountName: 'هزینه', description: 'هزینه', debit: 100_000, credit: 0 },
        { accountCode: '10201', accountName: 'بانک ملت', description: 'بانک', debit: 0, credit: 100_000 },
      ],
    },
  ];

  assert.throws(() =>
    computeFiscalYearClosing({
      journals: withDraft,
      company: { ...DEFAULT_COMPANY_SETTINGS, fiscalYear: '۱۴۰۴' },
      nextFiscalYear: '۱۴۰۵',
      closingDocNumber: 'CLOSE-1404',
      openingDocNumber: 'OPEN-1405',
    })
  );

  const closing = computeFiscalYearClosing({
    journals: baseJournals,
    company: { ...DEFAULT_COMPANY_SETTINGS, fiscalYear: '۱۴۰۴' },
    nextFiscalYear: '۱۴۰۵',
    closingDocNumber: 'CLOSE-1404',
    openingDocNumber: 'OPEN-1405',
  });

  const combined = [...baseJournals, closing.closingTempVoucher, closing.openingNextYearVoucher];
  const tb = computeLiveTrialBalance(combined);
  const bankRow = tb.find((r) => r.code === '10201');
  assert.equal(bankRow?.closingDebit, 1_500_000);
  const revRow = tb.find((r) => r.code === '60101');
  assert.equal((revRow?.closingCredit ?? 0) - (revRow?.closingDebit ?? 0), 0);

  // Pre-closing performance trial balance for closed year 1404 preserves real revenue & net income
  const tb1404Perf = computeLiveTrialBalance(combined, {
    dateFrom: '1404/01/01',
    dateTo: '1404/12/29',
    excludeClosingEntries: true,
  });
  const stmts = computeFinancialStatementsFromGL({
    trialRows: tb,
    performanceTrialRows: tb1404Perf,
    journals: combined,
    accounts: INITIAL_ACCOUNTS,
  });
  assert.equal(stmts.balanceSheet.isBalanced, true);
  assert.equal(stmts.balanceSheet.totalAssetsIrr, 1_500_000);
  assert.equal(stmts.balanceSheet.netIncomeIrr, 0);
  assert.equal(stmts.profitAndLoss.grossRevenueIrr, 500_000);
  assert.equal(stmts.profitAndLoss.netIncomeIrr, 500_000);
});

test('A2: FX receivable uses 10401 (never cheque account 10301) and realized FX gain/loss computes accurately', () => {
  assert.equal(FX_RECEIVABLE_ACCOUNT.code, '10401');
  const fxInvoice: InvoiceRecord = {
    id: 'inv-fx-1',
    invoiceNumber: 'FX-100',
    invoiceType: 'sale',
    date: '1404/08/01',
    dueDate: '1404/09/01',
    partyName: 'مشتری صادراتی',
    warehouse: 'انبار مرکزی',
    items: [],
    subtotal: 600_000_000,
    discountAmount: 0,
    vatAmount: 0,
    amount: 600_000_000,
    paidAmount: 0,
    creditAmount: 600_000_000,
    daysOverdue: 0,
    paymentTerms: 'اعتباری ۳۰ روزه',
    status: 'در انتظار تایید',
    currencyCode: 'USD',
    foreignAmount: 1000,
    exchangeRate: 600_000,
  };
  const preview = previewFxRevaluation({
    invoices: [fxInvoice],
    existingJournals: [],
    closingRates: { IRR: 1, USD: 650_000, EUR: 700_000, AED: 175_000, CNY: 90_000, TRY: 18_000, USDT: 655_000 },
    fiscalYear: '۱۴۰۴',
  });
  const journal = buildFxRevaluationJournal({
    preview,
    docNumber: 'FX-1404-001',
    date: '1404/12/29',
    isPeriodLocked: false,
  });
  assert.ok(journal);
  assert.ok(journal.lineItems?.some((l) => l.accountCode === '10401'));
  assert.equal(journal.lineItems?.some((l) => l.accountCode === '10301'), false);

  const realized = computeRealizedFxOnSettlement({
    invoiceType: 'sale',
    settlementIrr: 650_000_000,
    historicalRateToIrr: 600_000,
    settlementRateToIrr: 650_000,
  });
  assert.equal(realized.realizedDiffIrr, 50_000_000);
  assert.equal(realized.fxGainIrr, 50_000_000);
});

test('A3 & A4: landed costs allocate deterministically and clear via 30102; purchase_return matches actual FIFO cost', () => {
  const purchaseInv: InvoiceRecord = {
    id: 'inv-pur-1',
    invoiceNumber: 'PUR-100',
    invoiceType: 'purchase',
    date: '1404/08/10',
    dueDate: '1404/09/10',
    partyName: 'تامین‌کننده نمونه',
    warehouse: 'انبار مرکزی',
    items: [
      { id: 'l1', sku: 'A', productName: 'کالا الف', quantity: 1, unit: 'عدد', unitPrice: 100_000, discountPct: 0, vatPct: 0, lineTotal: 100_000 },
      { id: 'l2', sku: 'B', productName: 'کالا ب', quantity: 1, unit: 'عدد', unitPrice: 200_000, discountPct: 0, vatPct: 0, lineTotal: 200_000 },
    ],
    subtotal: 300_000,
    discountAmount: 0,
    vatAmount: 0,
    amount: 300_000,
    paidAmount: 0,
    creditAmount: 300_000,
    currencyCode: 'IRR',
    exchangeRate: 1,
    daysOverdue: 0,
    paymentTerms: 'نسیه',
    status: 'در انتظار تایید',
    landedCosts: {
      freightIrr: 10_000,
      unloadingIrr: 0,
      otherIrr: 0,
      allocationMethod: 'value',
      totalLandedIrr: 10_000,
      counterparty: 'clearing',
    },
  };

  const alloc = allocateInvoiceLandedCostsToLines(purchaseInv);
  assert.equal(alloc.reduce((s, v) => s + v, 0), 10_000);
  assert.ok(alloc.every((v) => v >= 0));

  const purJournal = buildInvoiceAutoJournal({
    invoice: purchaseInv,
    docNumber: 'DOC-PUR-1',
    totalCogsIrr: 0,
  });
  assert.ok(purJournal);
  assert.ok(purJournal.lineItems?.some((l) => l.accountCode === '30102' && l.credit === 10_000));
  assert.equal(purJournal.lineItems?.some((l) => l.accountCode === '70205' && l.credit > 0), false);

  const returnInv: InvoiceRecord = {
    ...purchaseInv,
    id: 'inv-ret-1',
    invoiceNumber: 'RET-100',
    invoiceType: 'purchase_return',
    subtotal: 100_000,
    amount: 100_000,
    landedCosts: undefined,
  };
  const retJournal = buildInvoiceAutoJournal({
    invoice: returnInv,
    docNumber: 'DOC-RET-1',
    totalCogsIrr: 103_333,
  });
  assert.ok(retJournal);
  assert.equal(retJournal.debit, retJournal.credit);
  assert.ok(retJournal.lineItems?.some((l) => l.accountCode === '10501' && l.credit === 103_333));
  assert.ok(retJournal.lineItems?.some((l) => l.accountCode === '30102' && l.debit === 3_333));
});

test('B1: locked period blocks journal posting across core builders', () => {
  assert.throws(
    () =>
      buildLoanInstallmentJournal({
        loan: {
          id: 'ln-1',
          bankName: 'ملت',
          contractNumber: 'C-1',
          principalIrr: 1_000_000,
          interestRatePct: 18,
          totalInstallments: 12,
          paidInstallments: 0,
          monthlyInstallmentIrr: 100_000,
          nextDueDate: '1404/05/01',
        },
        docNumber: 'DOC-LN-1',
        date: '1404/05/01',
        lockedPeriodUntilShamsi: '1404/06/31',
      }),
    /قفل/
  );
});

test('B2: computeCashFlowStatement uses direct GL cash lines, excludes transfers, and reconciles', () => {
  const journals: JournalEntry[] = [
    {
      id: 'j-op',
      docNumber: 'OP-1',
      date: '1404/01/01',
      description: 'افتتاحیه',
      accountCode: '10101',
      accountName: 'صندوق',
      debit: 1_000,
      credit: 1_000,
      status: 'قطعی',
      isOpeningEntry: true,
      lineItems: [
        { accountCode: '10101', accountName: 'صندوق', description: 'صندوق', debit: 1_000, credit: 0 },
        { accountCode: '50101', accountName: 'سرمایه', description: 'سرمایه', debit: 0, credit: 1_000 },
      ],
    },
    {
      id: 'j-tr',
      docNumber: 'TR-1',
      date: '1404/02/01',
      description: 'انتقال از صندوق به بانک',
      accountCode: '10201',
      accountName: 'بانک',
      debit: 400,
      credit: 400,
      status: 'قطعی',
      lineItems: [
        { accountCode: '10201', accountName: 'بانک', description: 'بانک', debit: 400, credit: 0 },
        { accountCode: '10101', accountName: 'صندوق', description: 'صندوق', debit: 0, credit: 400 },
      ],
    },
    {
      id: 'j-sale',
      docNumber: 'SL-1',
      date: '1404/03/01',
      description: 'فروش نقدی',
      accountCode: '10201',
      accountName: 'بانک',
      debit: 300,
      credit: 300,
      status: 'قطعی',
      lineItems: [
        { accountCode: '10201', accountName: 'بانک', description: 'بانک', debit: 300, credit: 0 },
        { accountCode: '60101', accountName: 'فروش', description: 'فروش', debit: 0, credit: 300 },
      ],
    },
    {
      id: 'j-asset',
      docNumber: 'AS-1',
      date: '1404/04/01',
      description: 'خرید دارایی ثابت',
      accountCode: '20101',
      accountName: 'دارایی',
      debit: 200,
      credit: 200,
      status: 'قطعی',
      lineItems: [
        { accountCode: '20101', accountName: 'دارایی', description: 'دارایی', debit: 200, credit: 0 },
        { accountCode: '10201', accountName: 'بانک', description: 'بانک', debit: 0, credit: 200 },
      ],
    },
  ];
  const cf = computeCashFlowStatement(journals);
  assert.equal(cf.openingCashBalance, 1_000);
  assert.equal(cf.operatingCashIn, 300);
  assert.equal(cf.investingCashOut, 200);
  assert.equal(cf.endingCashBalance, 1_100);
  assert.equal(cf.isReconciled, true);
});

test('B4: bank reconciliation supports bankAccountCode, configurable tolerance, and formal summary', () => {
  const j: JournalEntry = {
    id: 'j-b2',
    docNumber: 'DOC-B2',
    date: '1404/09/10',
    description: 'واریز مشتری 8844',
    accountCode: '10202',
    accountName: 'بانک صادرات',
    debit: 100_000,
    credit: 100_000,
    status: 'قطعی',
    lineItems: [
      { accountCode: '10202', accountName: 'بانک صادرات', description: 'بانک', debit: 100_000, credit: 0 },
      { accountCode: '10401', accountName: 'دریافتنی', description: 'مشتری', debit: 0, credit: 100_000 },
    ],
  };
  const matches = matchBankTransactionsToLedger({
    bankTxs: [{ id: 't1', bankName: 'صادرات', date: '1404/09/10', description: 'واریز', amount: 100_000, type: 'واریز', reconciled: false }],
    journals: [j],
    cheques: [],
    bankAccountCode: '10201',
  });
  assert.equal(matches.t1.bestMatch, null);

  const adj = buildBankReconciliationAdjustmentJournal({
    tx: { id: 't2', bankName: 'صادرات', date: '1404/09/10', description: 'کارمزد', amount: 5_000, type: 'برداشت', reconciled: false },
    adjustmentKind: 'bank_fee',
    docNumber: 'DOC-FEE',
    bankAccountCode: '10202',
    bankAccountTitle: 'بانک صادرات',
  });
  assert.ok(adj.lineItems?.some((l) => l.accountCode === '10202' && l.credit === 5_000));

  const sum = computeBankReconciliationSummary({
    bankAccountCode: '10202',
    statementEndingBalanceIrr: 100_000,
    bankTxs: [],
    journals: [j],
    cheques: [],
  });
  assert.equal(sum.isMatched, true);
});

test('B5: applyManualInventoryMovementAndFifo supports weighted_avg and warehouse-scoped transfer', () => {
  const item: InventoryItem = {
    id: 'inv-1',
    sku: 'SKU-1',
    name: 'کالا تست',
    category: 'نخ',
    unit: 'کیلو',
    lotNumber: 'L1',
    cartonCount: 1,
    qtyOnHand: 10,
    reorderPoint: 2,
    warehouse: 'انبار الف',
    fifoUnitCost: 100,
    totalValue: 1_000,
    lastBatchDate: '1404/01/01',
  };
  const layers: FifoCostLayer[] = [
    {
      id: 'l-1',
      sku: 'SKU-1',
      productName: 'کالا تست',
      warehouse: 'انبار الف',
      date: '1404/01/01',
      lotNumber: 'L1',
      initialQty: 10,
      remainingQty: 10,
      unitCost: 100,
      sourceDoc: 'INIT',
    },
  ];
  const inRes = applyManualInventoryMovementAndFifo({
    item,
    type: 'ورود',
    qty: 10,
    unitCost: 200,
    referenceDoc: 'PUR-1',
    date: '1404/02/01',
    fifoLayers: layers,
    costingMethod: 'weighted_avg',
  });
  assert.equal(inRes.updatedItem.fifoUnitCost, 150);
  assert.equal(inRes.updatedItem.totalValue, 3_000);
  assert.equal(inRes.updatedItem.warehouseBalances?.['انبار الف'], 20);

  const trRes = applyManualInventoryMovementAndFifo({
    item: inRes.updatedItem,
    type: 'انتقال',
    qty: 5,
    unitCost: 150,
    targetWarehouse: 'انبار ب',
    referenceDoc: 'TR-1',
    date: '1404/03/01',
    fifoLayers: inRes.nextFifoLayers,
    costingMethod: 'weighted_avg',
  });
  assert.equal(trRes.updatedItem.warehouseBalances?.['انبار الف'], 15);
  assert.equal(trRes.updatedItem.warehouseBalances?.['انبار ب'], 5);
});

test('B6: computeAbcProductAnalysis excludes unsold inventory and never fabricates 0.78 COGS', () => {
  const unsold: InventoryItem = {
    id: 'inv-unsold',
    sku: 'UNSOLD',
    name: 'کالای فروش‌نرفته',
    category: 'تست',
    unit: 'عدد',
    lotNumber: 'L0',
    cartonCount: 1,
    qtyOnHand: 50,
    reorderPoint: 5,
    warehouse: 'مرکزی',
    fifoUnitCost: 0,
    totalValue: 0,
    lastBatchDate: '1404/01/01',
  };
  const inv: InvoiceRecord = {
    id: 'inv-s1',
    invoiceNumber: 'S-1',
    invoiceType: 'sale',
    date: '1404/09/01',
    dueDate: '1404/09/15',
    partyName: 'مشتری',
    warehouse: 'انبار مرکزی',
    items: [
      { id: '1', sku: 'NO-COST', productName: 'بدون بها', quantity: 2, unit: 'عدد', unitPrice: 100_000, discountPct: 0, vatPct: 0, lineTotal: 200_000 },
    ],
    subtotal: 200_000,
    discountAmount: 0,
    vatAmount: 0,
    amount: 200_000,
    paidAmount: 0,
    creditAmount: 200_000,
    currencyCode: 'IRR',
    exchangeRate: 1,
    daysOverdue: 0,
    paymentTerms: 'نسیه',
    status: 'در انتظار تایید',
  };
  const rows = computeAbcProductAnalysis([inv], [unsold]);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].sku, 'NO-COST');
  assert.equal(rows[0].cogsAvailable, false);
  assert.equal(rows[0].cogsIrr, 0);
});

test('C1, C2, C3, D4, D5: cheque partial, asset disposal, payroll non-insurable child benefit, summary CSV labels, and structured center rollup', () => {
  const chkJ = buildChequeLifecycleJournal({
    cheque: {
      id: 'ch1',
      chequeNumber: 'CHK-1',
      sayadiId: '1234567890123456',
      bank: 'ملت',
      party: 'مشتری',
      amount: 100_000,
      dueDate: '1404/10/01',
      type: 'دریافتنی',
      status: 'نزد صندوق',
    },
    nextStatus: 'پاس شده',
    docNumber: 'DOC-CH-1',
    partialAmountIrr: 40_000,
  });
  assert.equal(chkJ?.debit, 40_000);

  const disp = buildAssetDisposalJournal({
    asset: { id: 'a1', code: 'AST-1', name: 'ماشین', cost: 1_000, accumulatedDepreciation: 600 },
    disposalKind: 'sale',
    proceedsIrr: 500,
    docNumber: 'DOC-DISP-1',
    settlementChannel: 'receivable',
    buyerPartyName: 'خریدار',
  });
  assert.equal(disp.gainLossIrr, 100);
  assert.ok(disp.journal.lineItems?.some((l) => l.accountCode === '10401'));
  assert.ok(disp.journal.lineItems?.some((l) => l.accountCode === '60208'));

  const emp: EmployeeRecord = {
    id: 'e1',
    personnelCode: 'P1',
    fullName: 'علی رضایی',
    nationalId: '0084575948',
    department: 'مالی',
    roleTitle: 'کارشناس',
    baseMonthlySalaryIrr: 200_000_000,
    housingAllowanceIrr: 20_000_000,
    groceryBonusIrr: 10_000_000,
    childrenCount: 2,
    taxExemptionOverrideIrr: 100_000_000,
    active: true,
  };
  const pay = calculateIranPayrollItem(emp);
  assert.equal(pay.nonInsurableBenefitsIrr, 20_600_000);
  assert.equal(pay.insurableEarningsIrr, 230_000_000);

  const dsk = buildTaminDskExport({
    companyName: 'تست',
    workshopCode: '1234567890',
    employerName: 'تست',
    periodYear: 1404,
    periodMonth: 9,
    employees: [emp],
  });
  assert.ok(dsk.filename.includes('SUMMARY'));

  const ttms = buildTtmsSalaryTaxExport({
    companyName: 'تست',
    nationalId: '14008812345',
    periodYear: 1404,
    periodMonth: 9,
    employees: [emp],
  });
  assert.ok(ttms.filename.includes('SUMMARY'));

  const tsJ = buildPayrollTimesheetJournal({
    rows: [{
      employeeId: 'e1',
      personnelCode: 'P1',
      fullName: 'علی',
      iban: 'IR000000000000000000000000',
      baseSalaryIrr: 30_000,
      overtimeHours: 0,
      shiftHours: 0,
      missionDays: 0,
      loanDeductionIrr: 500,
    }],
    periodLabel: 'آذر ۱۴۰۴',
    docNumber: 'DOC-PAY-1',
  });
  assert.ok(tsJ.lineItems?.some((l) => l.accountCode === '70301'));
  assert.ok(tsJ.lineItems?.some((l) => l.accountCode === '10403'));
  assert.ok(tsJ.lineItems?.some((l) => l.accountCode === '30501'));

  const revalJ = buildAssetLifecycleJournal({
    event: {
      id: 'ev1', assetCode: 'AST-1', assetName: 'سوله', kind: 'تجدید ارزیابی',
      date: '1404/09/01', amountDeltaIrr: 50_000, notes: 'کارشناسی',
    },
    docNumber: 'DOC-REV-1',
  });
  assert.ok(revalJ?.lineItems?.some((l) => l.accountCode === '50103'));

  const rollupDet = computeLiveCenterRollupDetailed(
    'c1',
    [{ id: 'c1', code: 'CC-1', name: 'واحد برش', kind: 'cost', level: 1, budgetIrr: 0, directActualIrr: 0 }],
    [{ id: 'j-un', docNumber: 'D-1', date: '1404/09/01', accountCode: '70401', accountName: 'هزینه', description: 'خرج واحد برش', debit: 500, credit: 500, status: 'قطعی' }]
  );
  assert.equal(rollupDet.totalIrr, 0);
  assert.equal(rollupDet.unstructuredWarning, true);
});

test('Follow-ups: broker commission defaults settled=0 without fabrication; cheque endorsement supports partial, mapping, invoice link, and period lock', () => {
  const brokers = [
    {
      id: 'b1',
      code: 'B-1',
      name: 'بازاریاب تست',
      partyType: 'broker' as const,
      nationalId: '0084575948',
      economicCode: '',
      phone: '09120000000',
      email: '',
      city: 'تهران',
      address: '',
      creditLimit: 0,
      priceTier: 'retail' as const,
      discountPct: 0,
      commissionRate: 2,
      openingBalance: 0,
      status: 'فعال' as const,
    },
  ];
  const saleInv: InvoiceRecord = {
    id: 'inv-br-1',
    invoiceNumber: 'S-BR-1',
    invoiceType: 'sale',
    date: '1404/09/01',
    dueDate: '1404/09/15',
    partyName: 'مشتری',
    warehouse: 'انبار مرکزی',
    items: [],
    subtotal: 1_000_000,
    discountAmount: 0,
    vatAmount: 0,
    amount: 1_000_000,
    paidAmount: 0,
    creditAmount: 1_000_000,
    currencyCode: 'IRR',
    exchangeRate: 1,
    daysOverdue: 0,
    paymentTerms: 'نسیه',
    status: 'در انتظار تایید',
  };
  // Without explicit attribution, broker receives 0 commission and is flagged unattributed
  const commUnattributed = computeBrokerCommissionSettlements(brokers, [saleInv]);
  assert.equal(commUnattributed[0].unattributed, true);
  assert.equal(commUnattributed[0].earnedCommissionIrr, 0);

  const attributedSale: InvoiceRecord = { ...saleInv, brokerId: 'b1' };
  const commDefault = computeBrokerCommissionSettlements(brokers, [attributedSale]);
  assert.equal(commDefault[0].unattributed, false);
  assert.equal(commDefault[0].earnedCommissionIrr, 20_000);
  assert.equal(commDefault[0].settledIrr, 0);
  assert.equal(commDefault[0].payableCommissionIrr, 20_000);

  const commPaid = computeBrokerCommissionSettlements(brokers, [attributedSale], { b1: 5_000 });
  assert.equal(commPaid[0].settledIrr, 5_000);
  assert.equal(commPaid[0].payableCommissionIrr, 15_000);

  const cheque = {
    id: 'chk-end-1',
    chequeNumber: '777888',
    party: 'مشتری اصلی',
    bank: 'ملت',
    amount: 100_000,
    remainingAmount: 60_000,
    dueDate: '1404/11/01',
    type: 'دریافتنی' as const,
    status: 'نزد صندوق' as const,
  };
  const endJ = buildEndorsedChequeJournal({
    cheque,
    recipientParty: 'تامین‌کننده جدید',
    docNumber: 'DOC-END-TEST',
    date: '1404/10/01',
    amountIrr: 25_000,
    linkedInvoiceNumber: 'PUR-99',
    accountMapping: { ap: '30199', chequeReceivable: '10399' },
    lockedPeriodUntilShamsi: '1404/09/30',
  });
  assert.equal(endJ.debit, 25_000);
  assert.equal(endJ.reference, 'PUR-99');
  assert.ok(endJ.lineItems?.some((l) => l.accountCode === '30199' && l.debit === 25_000));
  assert.ok(endJ.lineItems?.some((l) => l.accountCode === '10399' && l.credit === 25_000));

  assert.throws(() =>
    buildEndorsedChequeJournal({
      cheque,
      recipientParty: 'تامین‌کننده',
      docNumber: 'DOC-END-FAIL',
      date: '1404/10/01',
      amountIrr: 70_000,
    })
  );
  assert.throws(() =>
    buildEndorsedChequeJournal({
      cheque,
      recipientParty: 'تامین‌کننده',
      docNumber: 'DOC-END-LOCK',
      date: '1404/09/15',
      lockedPeriodUntilShamsi: '1404/09/30',
    })
  );
});
