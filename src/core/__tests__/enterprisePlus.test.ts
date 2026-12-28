import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildAssetLifecycleJournal,
  buildBankPayaCsv,
  buildConsignmentSettlementJournal,
  buildPayrollTimesheetJournal,
  buildProductionCompletionJournal,
  buildProgressStatementJournal,
  buildPromissoryNoteJournal,
  buildStocktakingAdjustmentJournal,
  calculateProgressStatement,
  computeCenterRollupIrr,
  computeConsignmentSummary,
  computeLiveCenterRollupIrr,
  computeMultiCurrencyBalances,
  computeProductionVariance,
  computeStocktakingVariance,
  computeTimesheetNetPay,
  generateNextCategoryCode,
  resolveEffectiveProductPrice,
  type MultiLevelCenterNode,
  type ProductCategoryNode,
} from '../services/enterprisePlusStore';
import { parseBankStatementRows } from '../domain/accountingBankReconcile';
import { normalizeIranMobileClient, renderSmsTemplate } from '../services/smsGateway';

test('calculateProgressStatement withholds retention and insurance accurately', () => {
  const res = calculateProgressStatement({
    contract: {
      id: 'c1',
      contractNumber: 'CT-01',
      title: 'تست',
      employerName: 'کارفرما',
      totalAmountIrr: 1_000_000_000,
      startDate: '۱۴۰۴/۰۱/۰۱',
      endDate: '۱۴۰۴/۱۲/۲۹',
      retentionPct: 10,
      insurancePct: 5,
      prepaymentIrr: 0,
      actualCostIrr: 0,
      status: 'فعال',
    },
    periodWorkIrr: 200_000_000,
    cumulativePct: 20,
    prepaymentAmortizationIrr: 10_000_000,
  });
  assert.equal(res.retentionWithheldIrr, 20_000_000);
  assert.equal(res.insuranceWithheldIrr, 10_000_000);
  assert.equal(res.netPayableIrr, 160_000_000);
});

test('computeConsignmentSummary computes remaining qty and net settlement', () => {
  const s = computeConsignmentSummary({
    id: 'cs1',
    docNumber: 'CNG-1',
    direction: 'outgoing',
    partyName: 'مشتری',
    sku: 'SKU-1',
    productName: 'کالا',
    date: '۱۴۰۴/۰۹/۰۱',
    deliveredQty: 100,
    soldQty: 60,
    returnedQty: 15,
    unitPriceIrr: 100_000,
    commissionPct: 5,
    status: 'تسویه جزئی',
  });
  assert.equal(s.remainingQty, 25);
  assert.equal(s.grossSoldIrr, 6_000_000);
  assert.equal(s.commissionIrr, 300_000);
  assert.equal(s.netSettleIrr, 5_700_000);
});

test('generateNextCategoryCode creates 3-level hierarchical codes', () => {
  const cats: ProductCategoryNode[] = [
    { id: '1', code: '01', name: 'گروه ۱', level: 1 },
    { id: '2', code: '0101', name: 'زیر ۱', level: 2, parentId: '1' },
    { id: '3', code: '010101', name: 'کالا ۱', level: 3, parentId: '2' },
  ];
  assert.equal(generateNextCategoryCode(cats, 1), '02');
  assert.equal(generateNextCategoryCode(cats, 2, '1'), '0102');
  assert.equal(generateNextCategoryCode(cats, 3, '2'), '010102');
});

test('computeStocktakingVariance, computeCenterRollupIrr, and computeProductionVariance', () => {
  const stk = computeStocktakingVariance({
    id: 's1',
    sessionCode: 'S1',
    warehouse: 'مرکزی',
    date: '۱۴۰۴/۱۰/۰۱',
    frozen: false,
    committeeMembers: 'تست',
    status: 'شمارش اول',
    lines: [
      { sku: 'A', productName: 'A', systemQty: 100, unitCostIrr: 10_000, count1: 95, count2: null, count3: null, finalQty: 95 },
      { sku: 'B', productName: 'B', systemQty: 50, unitCostIrr: 20_000, count1: 52, count2: null, count3: null, finalQty: 52 },
    ],
  });
  assert.equal(stk.shortageValueIrr, 50_000);
  assert.equal(stk.surplusValueIrr, 40_000);
  assert.equal(stk.netVarianceIrr, -10_000);
  assert.equal(stk.discrepancyCount, 2);

  const centers: MultiLevelCenterNode[] = [
    { id: 'r', code: '10', name: 'Root', kind: 'cost', level: 1, budgetIrr: 0, directActualIrr: 100 },
    { id: 'c', code: '1010', name: 'Child', kind: 'cost', level: 2, parentId: 'r', budgetIrr: 0, directActualIrr: 250 },
    { id: 'g', code: '101010', name: 'Leaf', kind: 'cost', level: 3, parentId: 'c', budgetIrr: 0, directActualIrr: 50 },
  ];
  assert.equal(computeCenterRollupIrr('r', centers), 400);

  const prod = computeProductionVariance({
    id: 'p1',
    orderNumber: 'PRD-1',
    productSku: 'A',
    productName: 'A',
    date: '۱۴۰۴/۱۰/۰۱',
    plannedQty: 100,
    completedQty: 100,
    wipQty: 0,
    standardMaterialCostIrr: 1_000_000,
    actualMaterialCostIrr: 1_100_000,
    overheadCostIrr: 200_000,
    status: 'تکمیل شده',
  });
  assert.equal(prod.varianceIrr, 100_000);
  assert.equal(prod.variancePct, 10);
  assert.equal(prod.totalUnitCostIrr, 13_000);
});

test('timesheet Paya CSV, multi-currency balance, and SMS helpers work accurately', () => {
  const row = {
    employeeId: 'e1',
    fullName: 'علی رضایی',
    personnelCode: 'P-1',
    iban: 'IR06012002000000010001',
    baseSalaryIrr: 220_000_000,
    overtimeHours: 10,
    shiftHours: 0,
    missionDays: 0,
    loanDeductionIrr: 14_000_000,
  };
  const net = computeTimesheetNetPay(row);
  assert.equal(net.overtimePayIrr, 14_000_000);
  assert.equal(net.netPayableIrr, 220_000_000);
  const csv = buildBankPayaCsv([row], 'دی ۱۴۰۴');
  assert.ok(csv.includes('IR06012002000000010001'));

  const fx = computeMultiCurrencyBalances(
    [
      {
        id: 'i1',
        invoiceNumber: 'INV-FX',
        invoiceType: 'sale',
        partyName: 'مشتری ارزی',
        warehouse: 'مرکزی',
        date: '۱۴۰۴/۱۰/۰۱',
        dueDate: '۱۴۰۴/۱۱/۰۱',
        subtotal: 600_000_000,
        discountAmount: 0,
        vatAmount: 0,
        amount: 600_000_000,
        paidAmount: 0,
        creditAmount: 600_000_000,
        currencyCode: 'USD',
        exchangeRate: 600_000,
        daysOverdue: 0,
        status: 'ارسال شده',
        paymentTerms: 'نسیه',
        items: [],
      },
    ],
    [{ code: 'USD', title: 'دلار', rateToIrr: 685_000, changePct: 0, updatedAt: '' }]
  );
  assert.equal(fx.length, 1);
  assert.equal(fx[0].foreignOpenAmount, 1000);
  assert.equal(fx[0].unrealizedDiffIrr, 85_000_000);

  assert.equal(normalizeIranMobileClient('۰۹۱۲-۱۲۳-۴۵۶۷'), '09121234567');
  assert.equal(normalizeIranMobileClient('+989121234567'), '09121234567');
  assert.equal(normalizeIranMobileClient('12345'), null);
  assert.equal(renderSmsTemplate('سلام {{name}}', { name: 'کاوه' }), 'سلام کاوه');
});

test('all enterprise journal builders produce balanced double-entry entries', () => {
  const assertBalanced = (j: ReturnType<typeof buildProgressStatementJournal> | null) => {
    assert.ok(j);
    const d = (j.lineItems ?? []).reduce((s, l) => s + l.debit, 0);
    const c = (j.lineItems ?? []).reduce((s, l) => s + l.credit, 0);
    assert.equal(d, c);
    assert.equal(j.debit, d);
    assert.equal(j.credit, c);
    assert.ok(d > 0);
  };

  assertBalanced(
    buildProgressStatementJournal({
      contract: {
        id: 'c1', contractNumber: 'CT-1', title: 'پروژه', employerName: 'کاوه',
        totalAmountIrr: 1_000_000, startDate: '۱۴۰۴/۰۱/۰۱', endDate: '۱۴۰۴/۱۲/۲۹',
        retentionPct: 10, insurancePct: 5, prepaymentIrr: 0, actualCostIrr: 0, status: 'فعال',
      },
      statement: {
        id: 'st1', contractId: 'c1', statementNumber: 'PS-01', date: '۱۴۰۴/۰۹/۰۱',
        cumulativePct: 20, periodWorkIrr: 200_000, retentionWithheldIrr: 20_000,
        insuranceWithheldIrr: 10_000, prepaymentAmortizationIrr: 10_000, netPayableIrr: 160_000,
        status: 'تایید شده',
      },
      docNumber: 'DOC-1',
    })
  );

  assertBalanced(
    buildConsignmentSettlementJournal({
      rec: {
        id: 'cs1', docNumber: 'CNG-1', direction: 'outgoing', partyName: 'نگین',
        sku: 'SKU', productName: 'نخ', date: '۱۴۰۴/۰۹/۰۱', deliveredQty: 100, soldQty: 10,
        returnedQty: 0, unitPriceIrr: 50_000, commissionPct: 5, status: 'تسویه جزئی',
      },
      settleQty: 10,
      docNumber: 'DOC-2',
    })
  );

  assertBalanced(
    buildStocktakingAdjustmentJournal({
      session: {
        id: 's1', sessionCode: 'S-1', warehouse: 'مرکزی', date: '۱۴۰۴/۰۹/۰۱',
        frozen: false, committeeMembers: 'تست', status: 'نهایی شده',
        lines: [
          { sku: 'A', productName: 'A', systemQty: 100, unitCostIrr: 10_000, count1: 95, count2: null, count3: null, finalQty: 95 },
          { sku: 'B', productName: 'B', systemQty: 50, unitCostIrr: 10_000, count1: 54, count2: null, count3: null, finalQty: 54 },
        ],
      },
      docNumber: 'DOC-3',
    })
  );

  assertBalanced(
    buildProductionCompletionJournal({
      order: {
        id: 'po1', orderNumber: 'PRD-1', productSku: 'A', productName: 'کالا',
        date: '۱۴۰۴/۰۹/۰۱', plannedQty: 100, completedQty: 100, wipQty: 0,
        standardMaterialCostIrr: 500_000, actualMaterialCostIrr: 520_000, overheadCostIrr: 80_000,
        status: 'تکمیل شده',
      },
      docNumber: 'DOC-4',
    })
  );

  assertBalanced(
    buildPromissoryNoteJournal({
      note: {
        id: 'pn1', serialNumber: 'SFT-1', kind: 'سفته', direction: 'پرداختنی',
        partyName: 'کاوه', faceValueIrr: 300_000, issueDate: '۱۴۰۴/۰۹/۰۱',
        dueDate: '۱۴۰۴/۱۲/۲۹', purpose: 'ضمانت', status: 'فعال نزد طرف',
      },
      docNumber: 'DOC-5',
    })
  );

  assertBalanced(
    buildPayrollTimesheetJournal({
      rows: [{
        employeeId: 'e1', fullName: 'علی', personnelCode: 'P1', iban: 'IR060000',
        baseSalaryIrr: 220_000_000, overtimeHours: 10, shiftHours: 0, missionDays: 0,
        loanDeductionIrr: 14_000_000,
      }],
      periodLabel: 'دی ۱۴۰۴',
      docNumber: 'DOC-6',
    })
  );

  assertBalanced(
    buildAssetLifecycleJournal({
      event: {
        id: 'ae1', assetCode: 'AST-1', assetName: 'دستگاه', kind: 'تجدید ارزیابی',
        date: '۱۴۰۴/۰۹/۰۱', amountDeltaIrr: 50_000_000, notes: 'تجدید ارزیابی سالانه',
      },
      docNumber: 'DOC-7',
    })
  );
});

test('price list resolver, live center rollup, and Iranian bank CSV auto-detect work end-to-end', () => {
  const priced = resolveEffectiveProductPrice({
    sku: 'YRN-1',
    basePriceIrr: 500_000,
    partyName: 'کاوه',
    partyTier: 'vip',
    qty: 600,
    priceLists: [{
      id: 'pl1', title: 'VIP', targetType: 'tier', targetValue: 'vip',
      validFrom: '۱۴۰۴/۰۱/۰۱', validTo: '۱۴۰۴/۱۲/۲۹', active: true,
      overrides: [{ sku: 'YRN-1', productName: 'نخ', specialUnitPriceIrr: 420_000, tiers: [{ minQty: 500, discountPct: 3 }] }],
    }],
  });
  assert.equal(priced.effectivePriceIrr, 420_000);
  assert.equal(priced.discountPct, 3);

  const centers: MultiLevelCenterNode[] = [
    { id: 'r', code: '10', name: 'واحد تولید', kind: 'cost', level: 1, budgetIrr: 0, directActualIrr: 100 },
  ];
  const rollup = computeLiveCenterRollupIrr('r', centers, [
    {
      id: 'j1', docNumber: 'DOC-1', date: '۱۴۰۴/۰۹/۰۱', accountCode: '70101', accountName: 'هزینه',
      costCenter: 'واحد تولید',
      description: 'هزینه برق واحد تولید', debit: 250, credit: 250, status: 'قطعی',
    },
  ]);
  assert.equal(rollup, 350);

  const txs = parseBankStatementRows([
    ['تاریخ', 'شرح عملیات', 'برداشت', 'واریز', 'شماره پیگیری'],
    ['۱۴۰۴/۰۹/۲۰', 'واریز مشتری کاوه', '0', '45000000', '99120'],
    ['۱۴۰۴/۰۹/۲۱', 'پرداخت قبض', '1200000', '0', '99121'],
  ]);
  assert.equal(txs.length, 2);
  assert.ok(txs[0].bankName.includes('بانک ملت'));
  assert.equal(txs[0].type, 'واریز');
  assert.equal(txs[0].amount, 45_000_000);
  assert.equal(txs[1].type, 'برداشت');
  assert.equal(txs[1].amount, 1_200_000);
});

