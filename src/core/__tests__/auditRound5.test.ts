import assert from 'node:assert/strict';
import test from 'node:test';
import { buildBankReconciliationAdjustmentJournal } from '../domain/accountingBankReconcile';
import { buildSimpleCashflowEntry, computeOverviewMetrics } from '../domain/accountingCore';
import type {
  AccountNode,
  AutoAccountMapping,
  BankTransaction,
  InvoiceRecord,
  JournalEntry,
} from '../domain/types';
import {
  buildPayrollTimesheetJournal,
  buildPromissoryNoteJournal,
} from '../services/enterprisePlusStore';
import { buildOpeningBalanceJournal } from '../services/holooCorporateEngine';

const CUSTOM_ACCOUNTS: AccountNode[] = [
  { code: '11100', title: 'صندوق‌های سفارشی', level: 'kol', group: 'دارایی', normalSide: 'بد' },
  { code: '11101', title: 'صندوق اصلی سفارشی', level: 'moein', parentCode: '11100', group: 'دارایی', normalSide: 'بد' },
  { code: '11102', title: 'تنخواه سفارشی', level: 'moein', parentCode: '11100', group: 'دارایی', normalSide: 'بد' },
  { code: '11200', title: 'بانک‌های سفارشی', level: 'kol', group: 'دارایی', normalSide: 'بد' },
  { code: '11201', title: 'بانک ملت سفارشی', level: 'moein', parentCode: '11200', group: 'دارایی', normalSide: 'بد' },
  { code: '11209', title: 'بانک صادرات ویژه', level: 'moein', parentCode: '11200', group: 'دارایی', normalSide: 'بد' },
  { code: '11401', title: 'دریافتنی سفارشی', level: 'moein', group: 'دارایی', normalSide: 'بد' },
  { code: '11403', title: 'وام پرسنل سفارشی', level: 'moein', group: 'دارایی', normalSide: 'بد' },
  { code: '11501', title: 'موجودی کالای سفارشی', level: 'moein', group: 'دارایی', normalSide: 'بد' },
  { code: '31100', title: 'پرداختنی‌های سفارشی', level: 'kol', group: 'بدهی', normalSide: 'بس' },
  { code: '31101', title: 'پرداختنی تجاری سفارشی', level: 'moein', parentCode: '31100', group: 'بدهی', normalSide: 'بس' },
  { code: '31501', title: 'حقوق پرداختنی سفارشی', level: 'moein', group: 'بدهی', normalSide: 'بس' },
  { code: '51101', title: 'سرمایه اول دوره سفارشی', level: 'moein', group: 'سرمایه', normalSide: 'بس' },
  { code: '61100', title: 'فروش و درآمد سفارشی', level: 'kol', group: 'درآمد', normalSide: 'بس' },
  { code: '61101', title: 'فروش کالای سفارشی', level: 'moein', parentCode: '61100', group: 'درآمد', normalSide: 'بس' },
  { code: '71301', title: 'هزینه حقوق سفارشی', level: 'moein', group: 'هزینه', normalSide: 'بد' },
  { code: '71405', title: 'کارمزد بانکی سفارشی', level: 'moein', group: 'هزینه', normalSide: 'بد' },
];

const CUSTOM_MAPPING: AutoAccountMapping = {
  cash: '11101',
  pettyCash: '11102',
  bank: '11201',
  ar: '11401',
  employeeLoans: '11403',
  inventory: '11501',
  ap: '31101',
  payrollPayable: '31501',
  capital: '51101',
  revenue: '61101',
  payrollExpense: '71301',
  bankFeeExpense: '71405',
};

function assertBalanced(j: JournalEntry) {
  const lines = j.lineItems ?? [];
  assert.ok(lines.length >= 2, 'journal must have at least 2 lines');
  const d = lines.reduce((s, l) => s + l.debit, 0);
  const c = lines.reduce((s, l) => s + l.credit, 0);
  assert.equal(d, c, 'debits must equal credits');
  assert.equal(j.debit, d);
  assert.equal(j.credit, c);
  assert.ok(d > 0);
}

test('R5-1: payroll timesheet and promissory note builders enforce mapping, date validation, and lock', () => {
  const rows = [
    {
      employeeId: 'e1',
      fullName: 'رضا محمدی',
      personnelCode: 'P-10',
      iban: 'IR06012002000000010001',
      baseSalaryIrr: 220_000_000,
      overtimeHours: 10,
      shiftHours: 0,
      missionDays: 0,
      loanDeductionIrr: 14_000_000,
    },
  ];

  const mappedPayroll = buildPayrollTimesheetJournal({
    rows,
    periodLabel: 'بهمن ۱۴۰۴',
    docNumber: 'PAY-R5-1',
    date: '1404/11/10',
    accountMapping: CUSTOM_MAPPING,
    lockedPeriodUntilShamsi: '1404/10/30',
  });
  assertBalanced(mappedPayroll);
  const pLines = mappedPayroll.lineItems ?? [];
  assert.equal(pLines.find((l) => l.debit > 0)?.accountCode, '71301');
  assert.equal(pLines.find((l) => l.credit === 14_000_000)?.accountCode, '11403');
  assert.equal(pLines.find((l) => l.credit === 220_000_000)?.accountCode, '31501');

  const defaultPayroll = buildPayrollTimesheetJournal({
    rows,
    periodLabel: 'بهمن ۱۴۰۴',
    docNumber: 'PAY-R5-DEF',
    date: '1404/11/10',
  });
  assert.deepEqual(
    (defaultPayroll.lineItems ?? []).map((l) => l.accountCode),
    ['70301', '10403', '30501']
  );

  assert.throws(() =>
    buildPayrollTimesheetJournal({
      rows,
      periodLabel: 'دی ۱۴۰۴',
      docNumber: 'PAY-R5-LCK',
      date: '1404/10/30',
      accountMapping: CUSTOM_MAPPING,
      lockedPeriodUntilShamsi: '1404/10/30',
    })
  );
  assert.throws(() =>
    buildPayrollTimesheetJournal({
      rows,
      periodLabel: 'نامعتبر',
      docNumber: 'PAY-R5-INV',
      date: 'not-a-date',
    })
  );

  const note = {
    id: 'pn-r5',
    serialNumber: 'SFT-R5',
    kind: 'سفته' as const,
    direction: 'پرداختنی' as const,
    partyName: 'شرکت البرز',
    faceValueIrr: 500_000_000,
    issueDate: '1404/11/05',
    dueDate: '1404/12/29',
    purpose: 'ضمانت قرارداد',
    status: 'فعال نزد طرف' as const,
  };

  const issued = buildPromissoryNoteJournal({
    note,
    docNumber: 'PN-R5-1',
    date: '1404/11/05',
    lockedPeriodUntilShamsi: '1404/10/30',
  });
  assertBalanced(issued);
  assert.deepEqual((issued.lineItems ?? []).map((l) => l.accountCode), ['90201', '90202']);

  const released = buildPromissoryNoteJournal({
    note,
    docNumber: 'PN-R5-2',
    isRelease: true,
    date: '1404/11/15',
    lockedPeriodUntilShamsi: '1404/10/30',
  });
  assertBalanced(released);
  assert.deepEqual((released.lineItems ?? []).map((l) => l.accountCode), ['90202', '90201']);

  assert.throws(() =>
    buildPromissoryNoteJournal({
      note,
      docNumber: 'PN-R5-LCK-ISSUE',
      date: '1404/10/15',
      lockedPeriodUntilShamsi: '1404/10/30',
    })
  );
  assert.throws(() =>
    buildPromissoryNoteJournal({
      note,
      docNumber: 'PN-R5-LCK-REL',
      isRelease: true,
      date: '1404/10/15',
      lockedPeriodUntilShamsi: '1404/10/30',
    })
  );

  // Simple cashflow mapping & lock verification (matching useAccountingApp submitSimpleCashflow wiring)
  const sampleInvoices: InvoiceRecord[] = [];
  const receipt = buildSimpleCashflowEntry({
    input: {
      kind: 'receipt_from_party',
      channel: 'bank',
      amountIrr: 350_000,
      partyName: 'مشتری نمونه',
      date: '1404/11/10',
    },
    docNumber: 'CF-R5-1',
    invoices: sampleInvoices,
    accountMapping: CUSTOM_MAPPING,
    lockedPeriodUntilShamsi: '1404/10/30',
  });
  assertBalanced(receipt.journal);
  assert.equal((receipt.journal.lineItems ?? []).find((l) => l.debit === 350_000)?.accountCode, '11201');
  assert.equal((receipt.journal.lineItems ?? []).find((l) => l.credit === 350_000)?.accountCode, '11401');

  const payment = buildSimpleCashflowEntry({
    input: {
      kind: 'payment_to_party',
      channel: 'cash',
      amountIrr: 200_000,
      partyName: 'تامین‌کننده نمونه',
      date: '1404/11/10',
    },
    docNumber: 'CF-R5-2',
    invoices: sampleInvoices,
    accountMapping: CUSTOM_MAPPING,
    lockedPeriodUntilShamsi: '1404/10/30',
  });
  assertBalanced(payment.journal);
  assert.equal((payment.journal.lineItems ?? []).find((l) => l.debit === 200_000)?.accountCode, '31101');
  assert.equal((payment.journal.lineItems ?? []).find((l) => l.credit === 200_000)?.accountCode, '11101');

  assert.throws(() =>
    buildSimpleCashflowEntry({
      input: {
        kind: 'receipt_from_party',
        channel: 'cash',
        amountIrr: 100_000,
        partyName: 'مشتری نمونه',
        date: '1404/10/15',
      },
      docNumber: 'CF-R5-LCK',
      invoices: sampleInvoices,
      accountMapping: CUSTOM_MAPPING,
      lockedPeriodUntilShamsi: '1404/10/30',
    })
  );
});

test('R5-2: buildBankReconciliationAdjustmentJournal routes mapped bank/fee/AP/AR, respects overrides, defaults, and lock', () => {
  const withdrawTx: BankTransaction = {
    id: 'bt-w',
    date: '1404/11/10',
    bankName: 'بانک ملت',
    description: 'کارمزد انتقال ساتنا',
    amount: 50_000,
    type: 'برداشت',
    reconciled: false,
  };
  const depositTx: BankTransaction = {
    id: 'bt-d',
    date: '1404/11/10',
    bankName: 'بانک ملت',
    description: 'واریز نامشخص مشتری',
    amount: 1_200_000,
    type: 'واریز',
    reconciled: false,
  };

  // Mapped bank fee
  const fee = buildBankReconciliationAdjustmentJournal({
    tx: withdrawTx,
    adjustmentKind: 'bank_fee',
    docNumber: 'BR-1',
    accountMapping: CUSTOM_MAPPING,
    accounts: CUSTOM_ACCOUNTS,
    lockedPeriodUntilShamsi: '1404/10/30',
  });
  assertBalanced(fee);
  assert.equal((fee.lineItems ?? []).find((l) => l.debit === 50_000)?.accountCode, '71405');
  assert.equal((fee.lineItems ?? []).find((l) => l.debit === 50_000)?.accountName, 'کارمزد بانکی سفارشی');
  assert.equal((fee.lineItems ?? []).find((l) => l.credit === 50_000)?.accountCode, '11201');
  assert.equal((fee.lineItems ?? []).find((l) => l.credit === 50_000)?.accountName, 'بانک ملت سفارشی');

  // Mapped withdrawal clearing -> AP, with explicit bankAccountCode override
  const wClear = buildBankReconciliationAdjustmentJournal({
    tx: withdrawTx,
    adjustmentKind: 'unmatched_clearing',
    docNumber: 'BR-2',
    bankAccountCode: '11209',
    accountMapping: CUSTOM_MAPPING,
    accounts: CUSTOM_ACCOUNTS,
  });
  assertBalanced(wClear);
  assert.equal((wClear.lineItems ?? []).find((l) => l.debit === 50_000)?.accountCode, '31101');
  assert.equal((wClear.lineItems ?? []).find((l) => l.credit === 50_000)?.accountCode, '11209');
  assert.equal((wClear.lineItems ?? []).find((l) => l.credit === 50_000)?.accountName, 'بانک صادرات ویژه');

  // Mapped deposit clearing -> AR
  const dClear = buildBankReconciliationAdjustmentJournal({
    tx: depositTx,
    adjustmentKind: 'unmatched_clearing',
    docNumber: 'BR-3',
    accountMapping: CUSTOM_MAPPING,
    accounts: CUSTOM_ACCOUNTS,
  });
  assertBalanced(dClear);
  assert.equal((dClear.lineItems ?? []).find((l) => l.debit === 1_200_000)?.accountCode, '11201');
  assert.equal((dClear.lineItems ?? []).find((l) => l.credit === 1_200_000)?.accountCode, '11401');

  // Defaults preserved when unmapped
  const defFee = buildBankReconciliationAdjustmentJournal({
    tx: withdrawTx,
    adjustmentKind: 'bank_fee',
    docNumber: 'BR-DEF-1',
  });
  assert.deepEqual((defFee.lineItems ?? []).map((l) => l.accountCode), ['70405', '10201']);

  const defDep = buildBankReconciliationAdjustmentJournal({
    tx: depositTx,
    adjustmentKind: 'unmatched_clearing',
    docNumber: 'BR-DEF-2',
  });
  assert.deepEqual((defDep.lineItems ?? []).map((l) => l.accountCode), ['10201', '10401']);

  const defWdr = buildBankReconciliationAdjustmentJournal({
    tx: withdrawTx,
    adjustmentKind: 'unmatched_clearing',
    docNumber: 'BR-DEF-3',
  });
  assert.deepEqual((defWdr.lineItems ?? []).map((l) => l.accountCode), ['30101', '10201']);

  // Locked period throws
  assert.throws(() =>
    buildBankReconciliationAdjustmentJournal({
      tx: withdrawTx,
      adjustmentKind: 'bank_fee',
      docNumber: 'BR-LCK',
      lockedPeriodUntilShamsi: '1404/11/10',
    })
  );
});

test('R5-3: buildOpeningBalanceJournal uses mapping, chart titles, validates date, enforces lock, and preserves defaults', () => {
  const input = {
    parties: [
      { name: 'مشتری بدهکار', code: 'C-1', openingBalanceIrr: 300_000_000 },
      { name: 'تامین‌کننده بستانکار', code: 'S-1', openingBalanceIrr: -120_000_000 },
    ],
    inventory: [{ name: 'کالای الف', sku: 'SKU-1', totalValueIrr: 200_000_000 }],
    cashAccounts: [{ title: 'صندوق شعبه', code: '10199', openingBalanceIrr: 50_000_000 }],
    docNumber: 'OPEN-1404',
    date: '1404/11/01',
  };

  const mapped = buildOpeningBalanceJournal({
    ...input,
    accountMapping: CUSTOM_MAPPING,
    accounts: CUSTOM_ACCOUNTS,
    lockedPeriodUntilShamsi: '1404/10/30',
  });
  assertBalanced(mapped);
  const lines = mapped.lineItems ?? [];
  assert.equal(lines.find((l) => l.accountCode === '10199')?.debit, 50_000_000);
  assert.equal(lines.find((l) => l.accountCode === '11501')?.accountName, 'موجودی کالای سفارشی');
  assert.equal(lines.find((l) => l.accountCode === '11401')?.debit, 300_000_000);
  assert.equal(lines.find((l) => l.accountCode === '31101')?.credit, 120_000_000);
  assert.equal(lines.find((l) => l.accountCode === '51101')?.credit, 430_000_000);
  assert.equal(mapped.accountCode, '51101');
  assert.equal(mapped.accountName, 'سرمایه اول دوره سفارشی');

  const defaults = buildOpeningBalanceJournal(input);
  assertBalanced(defaults);
  assert.ok((defaults.lineItems ?? []).some((l) => l.accountCode === '10501'));
  assert.ok((defaults.lineItems ?? []).some((l) => l.accountCode === '10401'));
  assert.ok((defaults.lineItems ?? []).some((l) => l.accountCode === '30101'));
  assert.ok((defaults.lineItems ?? []).some((l) => l.accountCode === '50101'));
  assert.equal(defaults.accountCode, '50101');

  assert.throws(() =>
    buildOpeningBalanceJournal({
      ...input,
      lockedPeriodUntilShamsi: '1404/11/01',
    })
  );
  assert.throws(() =>
    buildOpeningBalanceJournal({
      ...input,
      date: 'invalid-shamsi',
    })
  );
});

test('R5-4: computeOverviewMetrics resolves ledger cards and matrix groups via mapping/chart while preserving defaults', () => {
  const customJournals: JournalEntry[] = [
    {
      id: 'j-r5-1',
      docNumber: 'DOC-1',
      date: '1404/10/05',
      description: 'فروش نقدی به کد سفارشی',
      accountCode: '11101',
      accountName: 'صندوق اصلی سفارشی',
      costCenter: 'عمومی',
      voucherType: 'عمومی',
      debit: 10_000_000,
      credit: 10_000_000,
      status: 'قطعی',
      lineItems: [
        { accountCode: '11101', accountName: 'صندوق اصلی سفارشی', description: 'دریافت', debit: 10_000_000, credit: 0 },
        { accountCode: '61101', accountName: 'فروش کالای سفارشی', description: 'فروش', debit: 0, credit: 10_000_000 },
      ],
    },
    {
      id: 'j-r5-2',
      docNumber: 'DOC-2',
      date: '1404/10/18',
      description: 'پرداخت به تامین‌کننده از بانک سفارشی',
      accountCode: '31101',
      accountName: 'پرداختنی تجاری سفارشی',
      costCenter: 'عمومی',
      voucherType: 'خزانه‌داری',
      debit: 4_000_000,
      credit: 4_000_000,
      status: 'قطعی',
      lineItems: [
        { accountCode: '31101', accountName: 'پرداختنی تجاری سفارشی', description: 'تسویه', debit: 4_000_000, credit: 0 },
        { accountCode: '11201', accountName: 'بانک ملت سفارشی', description: 'واریز', debit: 0, credit: 4_000_000 },
      ],
    },
  ];

  const mappedMetrics = computeOverviewMetrics({
    journals: customJournals,
    invoices: [],
    cheques: [],
    bankTxs: [],
    inventory: [],
    assets: [],
    currencyUnit: 'IRR',
    accountMapping: CUSTOM_MAPPING,
    accounts: CUSTOM_ACCOUNTS,
  });

  const cashRows = mappedMetrics.ledgerCards[0].subRows ?? [];
  const invRows = mappedMetrics.ledgerCards[1].subRows ?? [];
  assert.deepEqual(cashRows.map((s) => s.code), ['11101', '11201', '11401']);
  assert.deepEqual(invRows.map((s) => s.code), ['11501', '31101', '61101']);
  assert.equal(cashRows[0].title, 'صندوق اصلی سفارشی');
  assert.ok(cashRows[0].balance.includes('۱۰'));
  assert.equal(mappedMetrics.matrixGroups.length, 4);
  assert.deepEqual(
    mappedMetrics.matrixGroups.map((g) => g.code),
    ['11100', '11200', '31100', '61100']
  );
  assert.deepEqual(
    mappedMetrics.matrixGroups.map((g) => g.title),
    ['صندوق‌های سفارشی', 'بانک‌های سفارشی', 'پرداختنی‌های سفارشی', 'فروش و درآمد سفارشی']
  );
  // Day 5 falls in bucket index 1; day 18 falls in bucket index 5; each group has 9 buckets
  assert.equal(mappedMetrics.matrixGroups[0].cells.length, 9);
  assert.equal(mappedMetrics.matrixGroups[0].cells[1], 100); // 10M cash
  assert.equal(mappedMetrics.matrixGroups[3].cells[1], 100); // 10M revenue
  assert.equal(mappedMetrics.matrixGroups[1].cells[5], 40); // 4M bank
  assert.equal(mappedMetrics.matrixGroups[2].cells[5], 40); // 4M AP

  // Default call preserves default codes and group prefixes
  const defaultMetrics = computeOverviewMetrics({
    journals: customJournals,
    invoices: [],
    cheques: [],
    bankTxs: [],
    inventory: [],
    assets: [],
    currencyUnit: 'IRR',
  });
  assert.deepEqual((defaultMetrics.ledgerCards[0].subRows ?? []).map((s) => s.code), ['10101', '10201', '10401']);
  assert.deepEqual((defaultMetrics.ledgerCards[1].subRows ?? []).map((s) => s.code), ['10501', '30101', '60101']);
  assert.deepEqual(defaultMetrics.matrixGroups.map((g) => g.code), ['10100', '10200', '30100', '60100']);
  // Default prefixes 101/102/301/601 should not match custom 11101/11201/31101/61101
  assert.ok(defaultMetrics.matrixGroups.every((g) => g.cells.every((v) => v === 0)));
});
