import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildFundTransferJournal,
  buildInvoiceSettlementJournal,
  buildLoanInstallmentJournal,
  computeFiscalYearClosing,
  computeLive12MonthAnalytics,
  computeLiveTrialBalance,
  computeOverviewMetrics,
  DEFAULT_PAYROLL_STATUTORY_1404,
} from '../domain/accountingCore';
import { matchBankTransactionsToLedger } from '../domain/accountingBankReconcile';
import { DEFAULT_COMPANY_SETTINGS } from '../domain/accountingData';
import {
  calculateIranPayrollItem,
  computeCashFlowStatement,
  resolvePayrollStatutoryTable,
} from '../services/enterpriseEngines';
import { computeFinancialStatementsFromGL } from '../services/enterpriseParityChecks';
import { buildAssetLifecycleJournal } from '../services/enterprisePlusStore';
import { buildDepositChequeJournal } from '../services/holooCorporateEngine';
import { computeBrokerCommissionSettlements } from '../services/parityEngines';
import {
  buildTaminDskExport,
  buildTtmsSalaryTaxExport,
} from '../services/payrollStatutoryExport';
import type {
  AccountNode,
  BankTransaction,
  EmployeeRecord,
  InventoryItem,
  InvoiceRecord,
  JournalEntry,
  PartyRecord,
} from '../domain/types';

test('R2-1: closed fiscal year P&L shows real performance while BS and next year stay double-count free', () => {
  const year1404: JournalEntry[] = [
    {
      id: 'r2-op-1404',
      docNumber: 'OPEN-1404',
      date: '1404/01/01',
      description: 'افتتاحیه ۱۴۰۴',
      accountCode: '10201',
      accountName: 'بانک',
      debit: 2_000_000,
      credit: 2_000_000,
      status: 'قطعی',
      isOpeningEntry: true,
      lineItems: [
        { accountCode: '10201', accountName: 'بانک', description: 'بانک', debit: 2_000_000, credit: 0 },
        { accountCode: '50101', accountName: 'سرمایه', description: 'سرمایه', debit: 0, credit: 2_000_000 },
      ],
    },
    {
      id: 'r2-sale-1404',
      docNumber: 'DOC-1404-1',
      date: '1404/04/15',
      description: 'فروش کالا',
      accountCode: '10201',
      accountName: 'بانک',
      debit: 900_000,
      credit: 900_000,
      status: 'قطعی',
      lineItems: [
        { accountCode: '10201', accountName: 'بانک', description: 'واریز', debit: 900_000, credit: 0 },
        { accountCode: '60101', accountName: 'فروش', description: 'فروش', debit: 0, credit: 900_000 },
      ],
    },
    {
      id: 'r2-exp-1404',
      docNumber: 'DOC-1404-2',
      date: '1404/08/10',
      description: 'هزینه عملیاتی',
      accountCode: '70401',
      accountName: 'هزینه اداری',
      debit: 300_000,
      credit: 300_000,
      status: 'قطعی',
      lineItems: [
        { accountCode: '70401', accountName: 'هزینه اداری', description: 'هزینه', debit: 300_000, credit: 0 },
        { accountCode: '10201', accountName: 'بانک', description: 'برداشت', debit: 0, credit: 300_000 },
      ],
    },
  ];

  const closing = computeFiscalYearClosing({
    journals: year1404,
    company: { ...DEFAULT_COMPANY_SETTINGS, fiscalYear: '۱۴۰۴' },
    nextFiscalYear: '۱۴۰۵',
    closingDocNumber: 'CLOSE-1404',
    openingDocNumber: 'OPEN-1405',
  });
  const combined = [...year1404, closing.closingTempVoucher, closing.openingNextYearVoucher];

  const bsRows1404 = computeLiveTrialBalance(combined, {
    dateFrom: '1404/01/01',
    dateTo: '1404/12/29',
  });
  const pnlRows1404 = computeLiveTrialBalance(combined, {
    dateFrom: '1404/01/01',
    dateTo: '1404/12/29',
    excludeClosingEntries: true,
  });
  const stmts1404 = computeFinancialStatementsFromGL({
    trialRows: bsRows1404,
    performanceTrialRows: pnlRows1404,
    journals: combined,
  });
  assert.equal(stmts1404.balanceSheet.isBalanced, true);
  assert.equal(stmts1404.balanceSheet.totalAssetsIrr, 2_600_000);
  assert.equal(stmts1404.profitAndLoss.grossRevenueIrr, 900_000);
  assert.equal(stmts1404.profitAndLoss.operatingExpensesIrr, 300_000);
  assert.equal(stmts1404.profitAndLoss.netIncomeIrr, 600_000);

  // Next year 1405 opening carries exact permanent balances with zero double count
  const rows1405 = computeLiveTrialBalance(combined, {
    dateFrom: '1405/01/01',
    dateTo: '1405/12/29',
  });
  const bank1405 = rows1405.find((r) => r.code === '10201');
  assert.equal(bank1405?.openingDebit, 2_600_000);
  assert.equal(bank1405?.closingDebit, 2_600_000);
  const re1405 = rows1405.find((r) => r.code === '50102');
  assert.equal(re1405?.closingCredit, 600_000);

  // 12-month analytics skips closing entry so Tir/Aban keep real figures
  const monthly = computeLive12MonthAnalytics({
    journals: combined,
    invoices: [],
    dateFrom: '1404/01/01',
    dateTo: '1404/12/29',
  });
  assert.equal(monthly[3].month, 'تیر');
  assert.ok(monthly[3].revenue >= 1 || monthly[3].debit > 0);
});

test('R2-2: custom accountMapping and lockedPeriodUntilShamsi are enforced across builders', () => {
  const customMap = {
    loansPayable: '39901',
    interestExpense: '79905',
    fixedAssets: '29901',
    revaluationSurplus: '59903',
    chequeInTransit: '19302',
    chequeReceivable: '19301',
    cash: '19101',
    bank: '19201',
    pos: '19202',
  };

  const loanJ = buildLoanInstallmentJournal({
    loan: {
      id: 'ln-1',
      bankName: 'ملت',
      contractNumber: 'LN-99',
      principalIrr: 120_000_000,
      interestRatePct: 18,
      totalInstallments: 12,
      paidInstallments: 0,
      monthlyInstallmentIrr: 11_000_000,
      nextDueDate: '1404/11/01',
    },
    docNumber: 'DOC-LN-1',
    date: '1404/10/15',
    accountMapping: customMap,
    lockedPeriodUntilShamsi: '1404/09/30',
  });
  assert.ok(loanJ.lineItems?.some((l) => l.accountCode === '39901'));
  assert.ok(loanJ.lineItems?.some((l) => l.accountCode === '79905'));
  assert.ok(loanJ.lineItems?.some((l) => l.accountCode === '19201'));

  const assetJ = buildAssetLifecycleJournal({
    event: {
      id: 'ae-1',
      assetCode: 'A-1',
      assetName: 'دستگاه',
      kind: 'تجدید ارزیابی',
      date: '1404/10/20',
      amountDeltaIrr: 5_000_000,
      notes: 'تجدید',
    },
    docNumber: 'DOC-AST-1',
    accountMapping: customMap,
    lockedPeriodUntilShamsi: '1404/09/30',
  });
  assert.ok(assetJ?.lineItems?.some((l) => l.accountCode === '29901' && l.debit === 5_000_000));
  assert.ok(assetJ?.lineItems?.some((l) => l.accountCode === '59903' && l.credit === 5_000_000));

  const depJ = buildDepositChequeJournal({
    cheque: {
      id: 'c1',
      chequeNumber: '555',
      party: 'مشتری',
      bank: 'ملی',
      dueDate: '1404/11/01',
      amount: 10_000_000,
      type: 'دریافتنی',
      status: 'نزد صندوق',
    },
    targetBankTitle: 'بانک ملی',
    docNumber: 'DOC-DEP-1',
    date: '1404/10/15',
    accountMapping: customMap,
    lockedPeriodUntilShamsi: '1404/09/30',
  });
  assert.ok(depJ.lineItems?.some((l) => l.accountCode === '19302' && l.debit === 10_000_000));
  assert.ok(depJ.lineItems?.some((l) => l.accountCode === '19301' && l.credit === 10_000_000));
  assert.throws(() =>
    buildDepositChequeJournal({
      cheque: {
        id: 'c1',
        chequeNumber: '555',
        party: 'مشتری',
        bank: 'ملی',
        dueDate: '1404/11/01',
        amount: 10_000_000,
        type: 'دریافتنی',
        status: 'نزد صندوق',
      },
      targetBankTitle: 'بانک ملی',
      docNumber: 'DOC-DEP-LOCK',
      date: '1404/09/15',
      lockedPeriodUntilShamsi: '1404/09/30',
    })
  );

  const trJ = buildFundTransferJournal({
    fromAccountName: 'صندوق مرکزی',
    toAccountName: 'کارتخوان',
    amountIrr: 2_000_000,
    docNumber: 'DOC-TR-1',
    date: '1404/10/10',
    accountMapping: customMap,
    lockedPeriodUntilShamsi: '1404/09/30',
  });
  assert.ok(trJ.lineItems?.some((l) => l.accountCode === '19101' && l.credit === 2_000_000));
  assert.ok(trJ.lineItems?.some((l) => l.accountCode === '19202' && l.debit === 2_000_000));
  assert.throws(() =>
    buildFundTransferJournal({
      fromAccountName: 'صندوق',
      toAccountName: 'بانک',
      amountIrr: 1_000_000,
      docNumber: 'DOC-TR-LOCK',
      date: '1404/09/01',
      lockedPeriodUntilShamsi: '1404/09/30',
    })
  );
});

test('R2-3: payroll year overrides propagate to calc, DSK, TTMS, and FX partial settlement tracks realized diff', () => {
  const emp: EmployeeRecord = {
    id: 'e1',
    personnelCode: 'E-1',
    fullName: 'علی رضایی',
    nationalId: '0084575948',
    department: 'مالی',
    roleTitle: 'حسابدار',
    baseMonthlySalaryIrr: 200_000_000,
    housingAllowanceIrr: 20_000_000,
    groceryBonusIrr: 10_000_000,
    childrenCount: 2,
    active: true,
  };
  const customTable = resolvePayrollStatutoryTable(1405, undefined, {
    '1405': {
      employeeInsuranceRate: 0.08,
      employerInsuranceRate: 0.22,
      childAllowancePerChildIrr: 15_000_000,
    },
  });
  const calc = calculateIranPayrollItem(emp, {
    statutoryYear: 1405,
    statutoryTable: customTable,
  });
  assert.equal(calc.nonInsurableBenefitsIrr, 30_000_000);
  assert.equal(calc.insurableEarningsIrr, 230_000_000);
  assert.equal(calc.employeeInsuranceIrr, Math.round(230_000_000 * 0.08));
  assert.equal(calc.employerInsuranceIrr, Math.round(230_000_000 * 0.22));

  const dsk = buildTaminDskExport({
    companyName: 'تست',
    workshopCode: '0123456789',
    employerName: 'تست',
    periodYear: 1405,
    periodMonth: 1,
    employees: [emp],
    statutoryYear: 1405,
    statutoryTable: customTable,
  });
  assert.equal(dsk.totals.employeeInsuranceIrr, calc.employeeInsuranceIrr);

  const ttms = buildTtmsSalaryTaxExport({
    companyName: 'تست',
    nationalId: '14008812345',
    periodYear: 1405,
    periodMonth: 1,
    employees: [emp],
    statutoryYear: 1405,
    statutoryTable: customTable,
  });
  assert.equal(ttms.totals.employeeInsuranceIrr, calc.employeeInsuranceIrr);
  assert.ok(ttms.content.includes('8٪'));
  assert.ok(DEFAULT_PAYROLL_STATUTORY_1404.employeeInsuranceRate === 0.07);

  // FX partial settlement with different rate posts balanced FX gain
  const fxInv: InvoiceRecord = {
    id: 'fx-1',
    invoiceNumber: 'FX-100',
    invoiceType: 'sale',
    date: '1404/09/01',
    dueDate: '1404/10/01',
    partyName: 'مشتری صادراتی',
    warehouse: 'اصلی',
    items: [],
    subtotal: 600_000_000,
    discountAmount: 0,
    vatAmount: 0,
    amount: 600_000_000,
    paidAmount: 0,
    creditAmount: 600_000_000,
    currencyCode: 'USD',
    exchangeRate: 600_000,
    foreignAmount: 1000,
    daysOverdue: 0,
    paymentTerms: 'نسیه',
    status: 'تایید شده',
  };
  const stlJ = buildInvoiceSettlementJournal({
    invoice: fxInv,
    cashIrr: 0,
    bankIrr: 350_000_000,
    chequeIrr: 0,
    docNumber: 'DOC-FX-STL',
    effectiveDate: '1404/10/05',
    settlementRateToIrr: 700_000,
  });
  assert.ok(stlJ);
  assert.equal(stlJ.debit, stlJ.credit);
  // 500 USD settled at 700k = 350M vs historical 300M => 50M FX gain
  assert.ok(stlJ.lineItems?.some((l) => l.accountCode === '60210' && l.credit === 50_000_000));
});

test('R2-4: chart-metadata-first cash flow and P&L classify non-standard codes accurately', () => {
  const customChart: AccountNode[] = [
    { code: '8101', title: 'بانک عملیاتی ویژه', level: 'moein', group: 'دارایی', normalSide: 'بد' },
    { code: '8201', title: 'دارایی ثابت خط تولید', level: 'moein', group: 'دارایی', normalSide: 'بد' },
    { code: '8301', title: 'وام و تسهیلات ویژه', level: 'moein', group: 'بدهی', normalSide: 'بس' },
    { code: '8601', title: 'درآمد فروش صادراتی', level: 'moein', group: 'درآمد', normalSide: 'بس' },
    { code: '8701', title: 'بهای تمام شده فروش', level: 'moein', group: 'هزینه', normalSide: 'بد' },
  ];
  const journals: JournalEntry[] = [
    {
      id: 'cf-1',
      docNumber: 'CF-1',
      date: '1404/05/01',
      description: 'فروش نقدی',
      accountCode: '8101',
      accountName: 'بانک عملیاتی ویژه',
      debit: 1_000_000,
      credit: 1_000_000,
      status: 'قطعی',
      lineItems: [
        { accountCode: '8101', accountName: 'بانک عملیاتی ویژه', description: 'دریافت', debit: 1_000_000, credit: 0 },
        { accountCode: '8601', accountName: 'درآمد فروش صادراتی', description: 'فروش', debit: 0, credit: 1_000_000 },
      ],
    },
    {
      id: 'cf-2',
      docNumber: 'CF-2',
      date: '1404/05/02',
      description: 'خرید دارایی ثابت',
      accountCode: '8201',
      accountName: 'دارایی ثابت خط تولید',
      debit: 400_000,
      credit: 400_000,
      status: 'قطعی',
      lineItems: [
        { accountCode: '8201', accountName: 'دارایی ثابت خط تولید', description: 'خرید', debit: 400_000, credit: 0 },
        { accountCode: '8101', accountName: 'بانک عملیاتی ویژه', description: 'پرداخت', debit: 0, credit: 400_000 },
      ],
    },
    {
      id: 'cf-3',
      docNumber: 'CF-3',
      date: '1404/05/03',
      description: 'اخذ وام',
      accountCode: '8101',
      accountName: 'بانک عملیاتی ویژه',
      debit: 200_000,
      credit: 200_000,
      status: 'قطعی',
      lineItems: [
        { accountCode: '8101', accountName: 'بانک عملیاتی ویژه', description: 'دریافت', debit: 200_000, credit: 0 },
        { accountCode: '8301', accountName: 'وام و تسهیلات ویژه', description: 'وام', debit: 0, credit: 200_000 },
      ],
    },
  ];
  const cf = computeCashFlowStatement(journals, [], [], { accounts: customChart });
  assert.equal(cf.operatingCashIn, 1_000_000);
  assert.equal(cf.investingCashOut, 400_000);
  assert.equal(cf.financingCashIn, 200_000);
  assert.equal(cf.reconciliationDiffIrr, 0);

  const tb = computeLiveTrialBalance(journals);
  const stmts = computeFinancialStatementsFromGL({
    trialRows: tb,
    journals,
    accounts: customChart,
  });
  assert.equal(stmts.profitAndLoss.grossRevenueIrr, 1_000_000);
  assert.equal(stmts.balanceSheet.nonCurrentAssetsIrr, 400_000);
});

test('R2-5,6,7: bank tolerance, explicit broker attribution, and real overview coverage/buckets', () => {
  const bankTxs: BankTransaction[] = [
    {
      id: 'bt-tol',
      bankName: 'بانک ملت',
      date: '1404/10/10',
      description: 'واریز مشتری تست',
      amount: 10_200_000,
      type: 'واریز',
      reconciled: false,
    },
  ];
  const ledger: JournalEntry[] = [
    {
      id: 'j-tol',
      docNumber: 'DOC-TOL-1',
      date: '1404/10/10',
      description: 'واریز مشتری تست',
      accountCode: '10201',
      accountName: 'بانک ملت',
      debit: 10_000_000,
      credit: 10_000_000,
      status: 'قطعی',
      lineItems: [
        { accountCode: '10201', accountName: 'بانک ملت', description: 'واریز', debit: 10_000_000, credit: 0 },
        { accountCode: '10401', accountName: 'بدهکاران', description: 'تسویه', debit: 0, credit: 10_000_000 },
      ],
    },
  ];
  const exactOnly = matchBankTransactionsToLedger({
    bankTxs,
    journals: ledger,
    cheques: [],
    amountTolerancePct: 0,
  });
  const looseTol = matchBankTransactionsToLedger({
    bankTxs,
    journals: ledger,
    cheques: [],
    amountTolerancePct: 5,
  });
  assert.ok((looseTol['bt-tol'].bestMatch?.score ?? 0) >= (exactOnly['bt-tol'].bestMatch?.score ?? 0));
  assert.ok(looseTol['bt-tol'].bestMatch);
  assert.match(looseTol['bt-tol'].bestMatch!.reason, /±5\.0٪/);

  // Broker attribution via explicit map
  const brokers: PartyRecord[] = [
    {
      id: 'b-1',
      code: 'B1',
      name: 'بازاریاب الف',
      partyType: 'broker',
      nationalId: '',
      economicCode: '',
      phone: '0912',
      email: '',
      city: 'تهران',
      address: '',
      creditLimit: 0,
      priceTier: 'retail',
      discountPct: 0,
      commissionRate: 3,
      openingBalance: 0,
      status: 'فعال',
    },
  ];
  const mapped = computeBrokerCommissionSettlements(brokers, [], {}, { 'b-1': 2_000_000 });
  assert.equal(mapped[0].unattributed, false);
  assert.equal(mapped[0].earnedCommissionIrr, 60_000);

  // Real overview inventory coverage % & normalized Shamsi day buckets (no synthetic 96/45/8_000_000)
  const inv: InventoryItem[] = [
    { id: 'i1', sku: 'S1', name: 'کالا ۱', category: 'عمومی', unit: 'عدد', warehouse: 'اصلی', qtyOnHand: 10, reorderPoint: 5, fifoUnitCost: 100, totalValue: 1000, lastBatchDate: '1404/01/01', lotNumber: 'L1', cartonCount: 1 },
    { id: 'i2', sku: 'S2', name: 'کالا ۲', category: 'عمومی', unit: 'عدد', warehouse: 'اصلی', qtyOnHand: 1, reorderPoint: 5, fifoUnitCost: 100, totalValue: 100, lastBatchDate: '1404/01/01', lotNumber: 'L2', cartonCount: 1 },
    { id: 'i3', sku: 'S3', name: 'کالا ۳', category: 'عمومی', unit: 'عدد', warehouse: 'اصلی', qtyOnHand: 10, reorderPoint: 5, fifoUnitCost: 100, totalValue: 1000, lastBatchDate: '1404/01/01', lotNumber: 'L3', cartonCount: 1 },
    { id: 'i4', sku: 'S4', name: 'کالا ۴', category: 'عمومی', unit: 'عدد', warehouse: 'اصلی', qtyOnHand: 10, reorderPoint: 5, fifoUnitCost: 100, totalValue: 1000, lastBatchDate: '1404/01/01', lotNumber: 'L4', cartonCount: 1 },
  ];
  const overview = computeOverviewMetrics({
    journals: ledger,
    invoices: [],
    cheques: [],
    bankTxs: [],
    inventory: inv,
    assets: [],
    currencyUnit: 'IRR',
  });
  const invDept = overview.ledgerCards.find((d) => d.id === 'ld-inv-ap');
  assert.equal(invDept?.percent, 75);
  const bankGroup = overview.matrixGroups.find((g) => g.code === '10200');
  // Day 10 falls in bucket index 2 (days 8..10) and is the max => 100%
  assert.equal(bankGroup?.cells[2], 100);
  assert.equal(bankGroup?.cells[0], 0);
});
