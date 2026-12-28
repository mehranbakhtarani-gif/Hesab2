import assert from 'node:assert/strict';
import test from 'node:test';
import { matchBankTransactionsToLedger } from '../domain/accountingBankReconcile';
import {
  buildCommissionSettlementJournal,
  buildDyeLotReworkJournal,
  buildInstallmentReceiptJournal,
  buildInventoryVarianceJournal,
  buildInvoiceSettlementJournal,
  buildPettyCashJournal,
  buildRecurringVoucherJournal,
  buildSubcontractFeeJournal,
  clearImportDossierToFifo,
  executeBomProductionRun,
  prepareInvoiceStatusSettlement,
} from '../domain/accountingCore';
import { buildAssetLifecycleJournal } from '../services/enterprisePlusStore';
import { computeRealizedFxOnSettlement } from '../services/fxRevaluationEngine';
import {
  INITIAL_BOM_FORMULAS,
  INITIAL_IMPORT_DOSSIERS,
  resolvePayrollStatutoryTable,
} from '../services/enterpriseEngines';
import { INITIAL_INVENTORY } from '../domain/accountingData';
import type { AccountNode, AutoAccountMapping, BankTransaction, InvoiceRecord, JournalEntry } from '../domain/types';

const CUSTOM_MAPPING: AutoAccountMapping = {
  cash: '11101',
  pettyCash: '11102',
  bank: '11201',
  ar: '11401',
  ap: '21101',
  inventory: '11501',
  rawMaterialsInventory: '11503',
  finishedGoodsInventory: '11504',
  fixedAssets: '12101',
  revaluationSurplus: '31103',
  wasteExpense: '51204',
  generalExpense: '51401',
  commissionExpense: '51403',
  subcontractExpense: '51203',
  otherOperatingIncome: '41209',
  fxGain: '41210',
  fxLoss: '51410',
};

test('R3-1: bank reconciliation tolerance uses canonical percent unit (0..25)', () => {
  const baseLedger: JournalEntry[] = [
    {
      id: 'j-tol-unit',
      docNumber: 'DOC-TOL-100',
      date: '1404/10/10',
      description: 'واریز مشتری',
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
  const makeTx = (id: string, amount: number): BankTransaction[] => [
    { id, bankName: 'بانک ملت', date: '1404/10/10', description: 'واریز مشتری', amount, type: 'واریز', reconciled: false },
  ];

  // Default 2.5% matches ~2% difference and includes ±2.5٪ reason
  const match2pctDefault = matchBankTransactionsToLedger({
    bankTxs: makeTx('t-2', 9_800_000),
    journals: baseLedger,
    cheques: [],
    amountTolerancePct: 2.5,
  });
  assert.ok(match2pctDefault['t-2'].bestMatch, '2.5% should match a ~2.04% difference');
  assert.match(match2pctDefault['t-2'].bestMatch!.reason, /±2\.5٪/);

  // 2.5% rejects 10% difference (old ratio bug clamped 2.5 -> 0.25 = 25% and wrongly matched!)
  const reject10pct = matchBankTransactionsToLedger({
    bankTxs: makeTx('t-10', 9_000_000),
    journals: baseLedger,
    cheques: [],
    amountTolerancePct: 2.5,
  });
  assert.equal(reject10pct['t-10'].bestMatch, null, '2.5% must reject a ~11.1% difference');

  // 0% requires exact match only
  const exactReject = matchBankTransactionsToLedger({
    bankTxs: makeTx('t-1', 9_900_000),
    journals: baseLedger,
    cheques: [],
    amountTolerancePct: 0,
  });
  assert.equal(exactReject['t-1'].bestMatch, null, '0% must reject non-exact match');

  const exactHit = matchBankTransactionsToLedger({
    bankTxs: makeTx('t-exact', 10_000_000),
    journals: baseLedger,
    cheques: [],
    amountTolerancePct: 0,
  });
  assert.ok(exactHit['t-exact'].bestMatch, '0% must match exact amount');

  // 10% matches ~9% diff (9_175_000 vs 10_000_000 => diff / tx = 8.99%)
  const match9pct = matchBankTransactionsToLedger({
    bankTxs: makeTx('t-9', 9_175_000),
    journals: baseLedger,
    cheques: [],
    amountTolerancePct: 10,
  });
  assert.ok(match9pct['t-9'].bestMatch, '10% should match ~9% difference');
});

test('R3-2a: petty cash, commission, subcontract, dye rework, installment, variance, import, and BOM builders respect custom mapping and period locks', () => {
  const locked = '1404/12/29';
  const openDate = '1405/01/15';
  const lockedDate = '1404/10/10';

  // Petty cash replenish & spend
  const pcSpend = buildPettyCashJournal({
    fundTitle: 'تنخواه تست',
    deltaIrr: -1_500_000,
    reason: 'پیک',
    docNumber: 'DOC-PC-1',
    date: openDate,
    accountMapping: CUSTOM_MAPPING,
    lockedPeriodUntilShamsi: locked,
  });
  assert.equal(pcSpend.lineItems?.[0].accountCode, '51401');
  assert.equal(pcSpend.lineItems?.[1].accountCode, '11102');
  assert.throws(() =>
    buildPettyCashJournal({
      fundTitle: 'تنخواه تست',
      deltaIrr: -1_000,
      reason: 'قفل',
      docNumber: 'DOC-PC-LOCK',
      date: lockedDate,
      lockedPeriodUntilShamsi: locked,
    })
  );

  // Commission
  const comm = buildCommissionSettlementJournal({
    brokerName: 'بازاریاب',
    amountIrr: 2_000_000,
    ratePct: 2,
    docNumber: 'DOC-CM-1',
    date: openDate,
    accountMapping: CUSTOM_MAPPING,
    lockedPeriodUntilShamsi: locked,
  });
  assert.equal(comm.lineItems?.[0].accountCode, '51403');
  assert.equal(comm.lineItems?.[1].accountCode, '11201');
  assert.throws(() =>
    buildCommissionSettlementJournal({
      brokerName: 'بازاریاب',
      amountIrr: 2_000_000,
      ratePct: 2,
      docNumber: 'DOC-CM-LOCK',
      date: lockedDate,
      lockedPeriodUntilShamsi: locked,
    })
  );

  // Subcontract fee
  const sub = buildSubcontractFeeJournal({
    job: { orderNumber: 'SC-1', contractorName: 'پیمانکار', processType: 'بافت', outputWeightKg: 10, wagePerKgIrr: 50_000 },
    docNumber: 'DOC-SC-1',
    date: openDate,
    accountMapping: CUSTOM_MAPPING,
    lockedPeriodUntilShamsi: locked,
  });
  assert.equal(sub.lineItems?.[0].accountCode, '51203');
  assert.equal(sub.lineItems?.[1].accountCode, '21101');
  assert.throws(() =>
    buildSubcontractFeeJournal({
      job: { orderNumber: 'SC-1', contractorName: 'پیمانکار', processType: 'بافت', outputWeightKg: 10, wagePerKgIrr: 50_000 },
      docNumber: 'DOC-SC-LOCK',
      date: lockedDate,
      lockedPeriodUntilShamsi: locked,
    })
  );

  // Dye lot rework
  const dye = buildDyeLotReworkJournal({
    lotCode: 'DL-9',
    shadeName: 'مشکی',
    productName: 'نخ',
    weightKg: 100,
    reworkCostIrr: 3_000_000,
    docNumber: 'DOC-DYE-1',
    date: openDate,
    accountMapping: CUSTOM_MAPPING,
    lockedPeriodUntilShamsi: locked,
  });
  assert.equal(dye.lineItems?.[0].accountCode, '51204');
  assert.equal(dye.lineItems?.[1].accountCode, '21101');
  assert.throws(() =>
    buildDyeLotReworkJournal({
      lotCode: 'DL-9',
      shadeName: 'مشکی',
      productName: 'نخ',
      weightKg: 100,
      reworkCostIrr: 3_000_000,
      docNumber: 'DOC-DYE-LOCK',
      date: lockedDate,
      lockedPeriodUntilShamsi: locked,
    })
  );

  // Installment receipt
  const inst = buildInstallmentReceiptJournal({
    contractNumber: 'INS-9',
    customerName: 'مشتری',
    installmentAmountIrr: 10_000_000,
    installmentIndex: 1,
    docNumber: 'DOC-INS-1',
    date: openDate,
    accountMapping: CUSTOM_MAPPING,
    lockedPeriodUntilShamsi: locked,
  });
  assert.equal(inst.lineItems?.[0].accountCode, '11201');
  assert.equal(inst.lineItems?.[1].accountCode, '11401');
  assert.throws(() =>
    buildInstallmentReceiptJournal({
      contractNumber: 'INS-9',
      customerName: 'مشتری',
      installmentAmountIrr: 10_000_000,
      installmentIndex: 1,
      docNumber: 'DOC-INS-LOCK',
      date: lockedDate,
      lockedPeriodUntilShamsi: locked,
    })
  );

  // Inventory variance surplus
  const varJ = buildInventoryVarianceJournal({
    item: INITIAL_INVENTORY[0],
    direction: 'surplus',
    qty: 5,
    totalValueIrr: 500_000,
    docNumber: 'DOC-VAR-1',
    referenceDoc: 'STK-1',
    date: openDate,
    accountMapping: CUSTOM_MAPPING,
    lockedPeriodUntilShamsi: locked,
  });
  assert.ok(varJ);
  assert.equal(varJ.lineItems?.[0].accountCode, '11501');
  assert.equal(varJ.lineItems?.[1].accountCode, '41209');

  // Import dossier clearance
  const imp = clearImportDossierToFifo({
    dossier: INITIAL_IMPORT_DOSSIERS[0],
    exchangeRateIrr: 700_000,
    freightIrr: 10_000_000,
    targetWarehouse: 'اصلی',
    sku: 'IMP-R3',
    productName: 'ماده وارداتی',
    unit: 'کیلو',
    qty: 100,
    inventory: INITIAL_INVENTORY,
    fifoLayers: [],
    docNumber: 'DOC-IMP-1',
    date: openDate,
    accountMapping: CUSTOM_MAPPING,
    lockedPeriodUntilShamsi: locked,
  });
  assert.equal(imp.journal.lineItems?.[0].accountCode, '11501');
  assert.equal(imp.journal.lineItems?.[1].accountCode, '21101');
  assert.equal(imp.journal.lineItems?.[2].accountCode, '11201');
  assert.throws(() =>
    clearImportDossierToFifo({
      dossier: INITIAL_IMPORT_DOSSIERS[0],
      exchangeRateIrr: 0,
      freightIrr: 0,
      targetWarehouse: 'اصلی',
      sku: 'IMP-R3',
      productName: 'ماده',
      unit: 'کیلو',
      qty: 10,
      inventory: INITIAL_INVENTORY,
      fifoLayers: [],
      docNumber: 'DOC-IMP-BAD',
      date: openDate,
    })
  );

  // BOM production run
  const bom = executeBomProductionRun({
    formula: INITIAL_BOM_FORMULAS[0],
    batches: 1,
    targetWarehouse: 'اصلی',
    inventory: INITIAL_INVENTORY,
    fifoLayers: [],
    docNumber: 'DOC-BOM-1',
    date: openDate,
    accountMapping: CUSTOM_MAPPING,
    lockedPeriodUntilShamsi: locked,
  });
  assert.ok(bom.journal.lineItems?.some((l) => l.accountCode === '11504'));
  assert.ok(bom.journal.lineItems?.some((l) => l.accountCode === '11503'));
  assert.throws(() =>
    executeBomProductionRun({
      formula: INITIAL_BOM_FORMULAS[0],
      batches: 1,
      targetWarehouse: 'اصلی',
      inventory: INITIAL_INVENTORY,
      fifoLayers: [],
      docNumber: 'DOC-BOM-LOCK',
      date: lockedDate,
      lockedPeriodUntilShamsi: locked,
    })
  );
});

test('R3-2b: recurring voucher classifies income/expense via chart metadata before code prefix', () => {
  const customChart: AccountNode[] = [
    { code: '99100', title: 'درآمد خدمات ویژه', level: 'moein', group: 'درآمد', normalSide: 'بس' },
    { code: '88200', title: 'هزینه نگهداری ویژه', level: 'moein', group: 'هزینه', normalSide: 'بد' },
  ];
  const revJ = buildRecurringVoucherJournal({
    title: 'درآمد اشتراک',
    accountCode: '99100',
    accountName: 'درآمد خدمات ویژه',
    amountIrr: 5_000_000,
    costCenter: 'ستاد',
    docNumber: 'DOC-REC-REV',
    date: '1405/01/10',
    accounts: customChart,
    accountMapping: CUSTOM_MAPPING,
    lockedPeriodUntilShamsi: '1404/12/29',
  });
  // Revenue: Dr mapped bank (11201), Cr revenue (99100)
  assert.equal(revJ.lineItems?.[0].accountCode, '11201');
  assert.equal(revJ.lineItems?.[0].debit, 5_000_000);
  assert.equal(revJ.lineItems?.[1].accountCode, '99100');
  assert.equal(revJ.lineItems?.[1].credit, 5_000_000);

  const expJ = buildRecurringVoucherJournal({
    title: 'سرویس دوره',
    accountCode: '88200',
    accountName: 'هزینه نگهداری ویژه',
    amountIrr: 3_000_000,
    costCenter: 'ستاد',
    docNumber: 'DOC-REC-EXP',
    date: '1405/01/10',
    accounts: customChart,
    accountMapping: CUSTOM_MAPPING,
    lockedPeriodUntilShamsi: '1404/12/29',
  });
  // Expense: Dr expense (88200), Cr mapped AP (21101)
  assert.equal(expJ.lineItems?.[0].accountCode, '88200');
  assert.equal(expJ.lineItems?.[1].accountCode, '21101');

  assert.throws(() =>
    buildRecurringVoucherJournal({
      title: 'قفل',
      accountCode: '88200',
      accountName: 'هزینه',
      amountIrr: 100_000,
      costCenter: 'ستاد',
      docNumber: 'DOC-REC-LOCK',
      date: '1404/12/01',
      accounts: customChart,
      lockedPeriodUntilShamsi: '1404/12/29',
    })
  );
});

test('R3-2c: asset lifecycle journal respects custom mapping and rejects locked periods', () => {
  const revalJ = buildAssetLifecycleJournal({
    event: {
      id: 'ae-r3',
      assetCode: 'AST-R3',
      assetName: 'دستگاه تست',
      kind: 'تجدید ارزیابی',
      date: '1405/01/10',
      amountDeltaIrr: 20_000_000,
      notes: 'ارزیابی کارشناس',
    },
    docNumber: 'DOC-AST-R3',
    accountMapping: CUSTOM_MAPPING,
    lockedPeriodUntilShamsi: '1404/12/29',
  });
  assert.ok(revalJ);
  assert.equal(revalJ.lineItems?.[0].accountCode, '12101');
  assert.equal(revalJ.lineItems?.[1].accountCode, '31103');

  assert.throws(() =>
    buildAssetLifecycleJournal({
      event: {
        id: 'ae-r3-lock',
        assetCode: 'AST-R3',
        assetName: 'دستگاه تست',
        kind: 'مخارج سرمایه‌ای',
        date: '1404/11/01',
        amountDeltaIrr: 5_000_000,
        notes: 'تعمیر اساسی',
      },
      docNumber: 'DOC-AST-LOCK',
      accountMapping: CUSTOM_MAPPING,
      lockedPeriodUntilShamsi: '1404/12/29',
    })
  );
});

test('R3-2d: prepareInvoiceStatusSettlement handles FX realized gain/loss, partial & full settledForeignAmount, same-rate zero FX, and locked periods', () => {
  const fxInvoice: InvoiceRecord = {
    id: 'inv-fx-r3',
    invoiceNumber: 'FX-R3-001',
    invoiceType: 'sale',
    date: '1405/01/05',
    dueDate: '1405/02/05',
    partyName: 'مشتری صادراتی',
    warehouse: 'انبار مرکزی',
    subtotal: 600_000_000,
    discountAmount: 0,
    vatAmount: 0,
    amount: 600_000_000, // 1000 USD @ 600,000
    paidAmount: 0,
    creditAmount: 600_000_000,
    paymentTerms: 'اعتباری',
    daysOverdue: 0,
    currencyCode: 'USD',
    exchangeRate: 600_000,
    foreignAmount: 1000,
    settledForeignAmount: 0,
    status: 'تایید شده',
    items: [],
  };

  // Partial settlement at higher rate (650,000): 325,000,000 IRR => 500 USD settled, +25,000,000 FX gain
  const partial = prepareInvoiceStatusSettlement({
    invoice: fxInvoice,
    cashIrr: 0,
    bankIrr: 325_000_000,
    chequeIrr: 0,
    docNumber: 'DOC-FX-P1',
    effectiveDate: '1405/01/15',
    settlementRateToIrr: 650_000,
    accountMapping: CUSTOM_MAPPING,
    lockedPeriodUntilShamsi: '1404/12/29',
  });
  assert.equal(partial.realizedFx?.settledForeignAmount, 500);
  assert.equal(partial.realizedFx?.fxGainIrr, 25_000_000);
  assert.equal(partial.updatedInvoice.settledForeignAmount, 500);
  assert.equal(partial.updatedInvoice.status, 'تایید شده');
  assert.ok(partial.settlementJournal?.lineItems?.some((l) => l.accountCode === '41210' && l.credit === 25_000_000));
  assert.equal(partial.settlementJournal?.debit, partial.settlementJournal?.credit);

  // Full settlement at historical rate (same rate => zero FX gain/loss)
  const sameRate = prepareInvoiceStatusSettlement({
    invoice: fxInvoice,
    cashIrr: 0,
    bankIrr: 600_000_000,
    chequeIrr: 0,
    docNumber: 'DOC-FX-SAME',
    effectiveDate: '1405/01/15',
    settlementRateToIrr: 600_000,
    accountMapping: CUSTOM_MAPPING,
    markFullySettled: true,
  });
  assert.equal(sameRate.realizedFx?.fxGainIrr, 0);
  assert.equal(sameRate.realizedFx?.fxLossIrr, 0);
  assert.equal(sameRate.updatedInvoice.settledForeignAmount, 1000);
  assert.equal(sameRate.updatedInvoice.status, 'تسویه شده');
  assert.ok(!sameRate.settlementJournal?.lineItems?.some((l) => l.accountCode === '41210' || l.accountCode === '51410'));

  // Locked period throws before returning mutated invoice
  assert.throws(() =>
    prepareInvoiceStatusSettlement({
      invoice: fxInvoice,
      cashIrr: 0,
      bankIrr: 600_000_000,
      chequeIrr: 0,
      docNumber: 'DOC-FX-LOCK',
      effectiveDate: '1404/12/20',
      settlementRateToIrr: 600_000,
      lockedPeriodUntilShamsi: '1404/12/29',
    })
  );
});

test('R3-4: non-positive or non-finite FX rates are rejected with Persian errors and payroll defaults safely to 1404', () => {
  assert.throws(
    () =>
      computeRealizedFxOnSettlement({
        invoiceType: 'sale',
        settlementIrr: 1_000_000,
        historicalRateToIrr: 0,
        settlementRateToIrr: 600_000,
      }),
    /نامعتبر/
  );
  assert.throws(
    () =>
      computeRealizedFxOnSettlement({
        invoiceType: 'sale',
        settlementIrr: 1_000_000,
        historicalRateToIrr: 600_000,
        settlementRateToIrr: -50,
      }),
    /نامعتبر/
  );
  assert.throws(
    () =>
      computeRealizedFxOnSettlement({
        invoiceType: 'sale',
        settlementIrr: 1_000_000,
        historicalRateToIrr: 600_000,
        settlementRateToIrr: Number.NaN,
      }),
    /نامعتبر/
  );

  const fxInv: InvoiceRecord = {
    id: 'inv-bad-fx',
    invoiceNumber: 'FX-BAD',
    invoiceType: 'sale',
    date: '1405/01/05',
    dueDate: '1405/02/05',
    partyName: 'مشتری',
    warehouse: 'انبار مرکزی',
    subtotal: 100_000_000,
    discountAmount: 0,
    vatAmount: 0,
    amount: 100_000_000,
    paidAmount: 0,
    creditAmount: 100_000_000,
    paymentTerms: 'اعتباری',
    daysOverdue: 0,
    currencyCode: 'USD',
    exchangeRate: 600_000,
    status: 'تایید شده',
    items: [],
  };
  assert.throws(
    () =>
      buildInvoiceSettlementJournal({
        invoice: fxInv,
        cashIrr: 0,
        bankIrr: 100_000_000,
        chequeIrr: 0,
        docNumber: 'DOC-BAD-FX',
        settlementRateToIrr: 0,
      }),
    /نامعتبر/
  );

  const fallbackPayroll = resolvePayrollStatutoryTable(undefined);
  assert.ok(fallbackPayroll.taxBrackets.length > 0);
  assert.ok(fallbackPayroll.employeeInsuranceRate > 0);
});
