import assert from 'node:assert/strict';
import test from 'node:test';
import {
  allocatePurchaseLandedCost,
  buildDepositChequeJournal,
  buildEndorsedChequeJournal,
  buildOpeningBalanceJournal,
  buildPartyStatement,
  computeCashAccountBalances,
  computeChequesAverageMaturity,
  computeWeightedAverageUnitCost,
  convertPrimaryToSecondaryQty,
  convertSecondaryToPrimaryQty,
  DEFAULT_CASH_ACCOUNTS,
  evaluateInvoiceCreditLimit,
  getChequeDueAlerts,
  isDateInLockedPeriod,
  transferInventoryBetweenWarehouses,
} from '../services/holooCorporateEngine';
import { computeAccountReview, computeFloatingTafsilSummary, computePartySummaries } from '../services/enterpriseEngines';
import type { AccountNode, ChequeItem, InventoryItem, InvoiceRecord, JournalEntry, PartyRecord, TrialBalanceRow } from '../domain/types';

test('computeCashAccountBalances tracks debit/credit per cash/bank/POS code', () => {
  const journals: JournalEntry[] = [
    {
      id: 'j1',
      docNumber: 'DOC-1',
      date: '۱۴۰۴/۰۱/۱۰',
      description: 'فروش نقدی و کارتخوان',
      accountCode: '10101',
      accountName: 'صندوق مرکزی',
      costCenter: 'فروش',
      voucherType: 'خزانه‌داری',
      debit: 15_000_000,
      credit: 15_000_000,
      status: 'قطعی',
      lineItems: [
        { accountCode: '10101', accountName: 'صندوق مرکزی', description: 'دریافت نقد', debit: 10_000_000, credit: 0 },
        { accountCode: '10202', accountName: 'POS', description: 'دریافت کارتخوان', debit: 5_000_000, credit: 0 },
        { accountCode: '60101', accountName: 'فروش', description: 'فروش', debit: 0, credit: 15_000_000 },
      ],
    },
  ];
  const res = computeCashAccountBalances(DEFAULT_CASH_ACCOUNTS, journals);
  const cash = res.find((r) => r.account.code === '10101');
  const pos = res.find((r) => r.account.code === '10202');
  assert.equal(cash?.balanceIrr, 95_000_000);
  assert.equal(pos?.balanceIrr, 5_000_000);
});

test('buildEndorsedChequeJournal debits third-party recipient and credits original customer', () => {
  const cheque: ChequeItem = {
    id: 'ch-1',
    chequeNumber: '987654',
    bank: 'ملت',
    branchName: 'بازار',
    party: 'مشتری الف',
    type: 'دریافتنی',
    amount: 25_000_000,
    dueDate: '۱۴۰۴/۰۹/۱۵',
    status: 'نزد صندوق',
  };
  const j = buildEndorsedChequeJournal({
    cheque,
    recipientParty: 'تأمین‌کننده ب',
    recipientPartyCode: '20099',
    docNumber: 'DOC-END-1',
  });
  const lines = j.lineItems ?? [];
  assert.equal(lines.length, 2);
  const debitLine = lines.find((l) => l.accountCode === '30101');
  const creditLine = lines.find((l) => l.accountCode === '10301');
  assert.equal(debitLine?.partyName, 'تأمین‌کننده ب');
  assert.equal(debitLine?.debit, 25_000_000);
  assert.equal(creditLine?.partyName, 'مشتری الف');
  assert.equal(creditLine?.credit, 25_000_000);
});

test('buildDepositChequeJournal moves cheque from نزد صندوق (10301) to در جریان وصول (10302)', () => {
  const cheque: ChequeItem = {
    id: 'ch-2',
    chequeNumber: '112233',
    bank: 'صادرات',
    branchName: 'مرکزی',
    party: 'خریدار نمونه',
    type: 'دریافتنی',
    amount: 10_000_000,
    dueDate: '۱۴۰۴/۰۹/۲۰',
    status: 'نزد صندوق',
  };
  const j = buildDepositChequeJournal({
    cheque,
    targetBankCode: '10201',
    targetBankTitle: 'بانک ملت',
    docNumber: 'DOC-DEP-1',
  });
  assert.equal(j.debit, 10_000_000);
  assert.equal(j.credit, 10_000_000);
  assert.equal(j.lineItems?.[0].accountCode, '10302');
  assert.equal(j.lineItems?.[1].accountCode, '10301');
});

test('getChequeDueAlerts classifies overdue, today, urgent_1d, and soon_3d correctly', () => {
  const make = (id: string, dueDate: string, status: ChequeItem['status'] = 'نزد صندوق'): ChequeItem => ({
    id,
    chequeNumber: id,
    bank: 'ملی',
    branchName: '1',
    party: 'شخص',
    type: 'دریافتنی',
    amount: 1_000_000,
    dueDate,
    status,
  });
  const alerts = getChequeDueAlerts(
    [
      make('c-past', '۱۴۰۴/۰۶/۰۹'),
      make('c-today', '۱۴۰۴/۰۶/۱۰'),
      make('c-1d', '۱۴۰۴/۰۶/۱۱'),
      make('c-3d', '۱۴۰۴/۰۶/۱۳'),
      make('c-far', '۱۴۰۴/۰۶/۲۵'),
      make('c-cleared', '۱۴۰۴/۰۶/۰۹', 'پاس شده'),
    ],
    '۱۴۰۴/۰۶/۱۰',
    3
  );
  assert.equal(alerts.length, 4);
  assert.equal(alerts[0].severity, 'overdue');
  assert.equal(alerts[1].severity, 'today');
  assert.equal(alerts[2].severity, 'urgent_1d');
  assert.equal(alerts[3].severity, 'soon_3d');
});

test('transferInventoryBetweenWarehouses preserves total stock and blocks insufficient source', () => {
  const inv: InventoryItem[] = [
    {
      id: 'i1',
      sku: 'SKU-1',
      name: 'کالای تست',
      category: 'عمومی',
      warehouse: 'انبار مرکزی',
      warehouseBalances: { 'انبار مرکزی': 100, 'انبار شعبه': 20 },
      qtyOnHand: 120,
      reorderPoint: 10,
      unit: 'کیلوگرم',
      fifoUnitCost: 50_000,
      totalValue: 6_000_000,
      lastBatchDate: '۱۴۰۴/۰۱/۰۱',
      lotNumber: 'L1',
      cartonCount: 5,
    },
  ];
  const moved = transferInventoryBetweenWarehouses({
    inventory: inv,
    sku: 'SKU-1',
    fromWarehouse: 'انبار مرکزی',
    toWarehouse: 'انبار شعبه',
    qty: 35,
  });
  assert.equal(moved.nextInventory[0].warehouseBalances?.['انبار مرکزی'], 65);
  assert.equal(moved.nextInventory[0].warehouseBalances?.['انبار شعبه'], 55);
  assert.equal(moved.nextInventory[0].qtyOnHand, 120);

  assert.throws(() =>
    transferInventoryBetweenWarehouses({
      inventory: inv,
      sku: 'SKU-1',
      fromWarehouse: 'انبار شعبه',
      toWarehouse: 'انبار مرکزی',
      qty: 50,
    })
  );
});

test('allocatePurchaseLandedCost reconciles exact Rial sum for value and qty methods', () => {
  const items = [
    { sku: 'A', productName: 'کالای الف', quantity: 1, unitPrice: 100_000 },
    { sku: 'B', productName: 'کالای ب', quantity: 2, unitPrice: 150_000 },
    { sku: 'C', productName: 'کالای ج', quantity: 3, unitPrice: 200_000 },
  ];
  const byVal = allocatePurchaseLandedCost({
    items,
    freightIrr: 100_001,
    unloadingIrr: 50_000,
    otherIrr: 25_002,
    method: 'value',
  });
  assert.equal(
    byVal.lines.reduce((s, l) => s + l.allocatedCostIrr, 0),
    175_003
  );
  const byQty = allocatePurchaseLandedCost({
    items,
    freightIrr: 100_000,
    unloadingIrr: 0,
    otherIrr: 0,
    method: 'qty',
  });
  assert.equal(
    byQty.lines.reduce((s, l) => s + l.allocatedCostIrr, 0),
    100_000
  );
});

test('weighted average cost and dual-unit conversions are accurate', () => {
  const avg = computeWeightedAverageUnitCost({
    existingQty: 100,
    existingUnitCost: 10_000,
    incomingQty: 100,
    incomingUnitCost: 20_000,
  });
  assert.equal(avg, 15_000);
  assert.equal(convertSecondaryToPrimaryQty(4, 25), 100);
  assert.equal(convertPrimaryToSecondaryQty(125, 25), 5);
});

test('evaluateInvoiceCreditLimit and isDateInLockedPeriod guard business rules', () => {
  const party: PartyRecord = {
    id: 'p1',
    code: '1001',
    name: 'فروشگاه بهار',
    partyType: 'customer',
    nationalId: '1234567890',
    economicCode: '411100000001',
    phone: '09120000000',
    email: 'bahar@example.com',
    address: 'تهران',
    city: 'تهران',
    priceTier: 'wholesale',
    discountPct: 0,
    creditLimit: 50_000_000,
    openingBalance: 0,
    status: 'فعال',
  };
  const check = evaluateInvoiceCreditLimit({
    party,
    currentNetBalanceIrr: 30_000_000,
    newInvoiceCreditIrr: 25_000_000,
  });
  assert.equal(check.exceeded, true);
  assert.equal(check.overageIrr, 5_000_000);

  assert.equal(isDateInLockedPeriod('۱۴۰۴/۰۳/۱۵', '1404/06/31'), true);
  assert.equal(isDateInLockedPeriod('۱۴۰۴/۰۷/۰۱', '1404/06/31'), false);
});

test('buildOpeningBalanceJournal balances total debit and credit via 50101', () => {
  const j = buildOpeningBalanceJournal({
    cashAccounts: [{ title: 'صندوق', code: '10101', openingBalanceIrr: 50_000_000 }],
    inventory: [{ name: 'نخ', sku: 'Y1', totalValueIrr: 100_000_000 }],
    parties: [
      { name: 'مشتری', code: '1', openingBalanceIrr: 20_000_000 },
      { name: 'تأمین‌کننده', code: '2', openingBalanceIrr: -30_000_000 },
    ],
    docNumber: 'OPEN-1404',
    date: '۱۴۰۴/۰۱/۰۱',
  });
  const totalDebit = (j.lineItems ?? []).reduce((s, l) => s + l.debit, 0);
  const totalCredit = (j.lineItems ?? []).reduce((s, l) => s + l.credit, 0);
  assert.equal(totalDebit, totalCredit);
  assert.equal(j.debit, 170_000_000);
  assert.equal(j.credit, 170_000_000);
});

test('buildPartyStatement computes chronological running balance with Shamsi date range filter', () => {
  const party: PartyRecord = {
    id: 'p1',
    code: '1001',
    name: 'مشتری نمونه',
    partyType: 'customer',
    nationalId: '1',
    economicCode: '411100000002',
    phone: '0912',
    email: 'sample@example.com',
    address: 'تهران',
    city: 'تهران',
    priceTier: 'wholesale',
    discountPct: 0,
    creditLimit: 0,
    openingBalance: 10_000_000,
    status: 'فعال',
  };
  const invoices: InvoiceRecord[] = [
    {
      id: 'inv1',
      invoiceNumber: 'INV-1',
      invoiceType: 'sale',
      partyName: 'مشتری نمونه',
      warehouse: 'مرکزی',
      date: '۱۴۰۴/۰۲/۰۱',
      dueDate: '۱۴۰۴/۰۳/۰۱',
      subtotal: 5_000_000,
      discountAmount: 0,
      vatAmount: 0,
      amount: 5_000_000,
      paidAmount: 0,
      creditAmount: 5_000_000,
      currencyCode: 'IRR',
      exchangeRate: 1,
      daysOverdue: 0,
      status: 'تایید شده',
      paymentTerms: '',
      items: [],
    },
    {
      id: 'inv2',
      invoiceNumber: 'INV-2',
      invoiceType: 'sale',
      partyName: 'مشتری نمونه',
      warehouse: 'مرکزی',
      date: '۱۴۰۴/۰۵/۰۱',
      dueDate: '۱۴۰۴/۰۶/۰۱',
      subtotal: 8_000_000,
      discountAmount: 0,
      vatAmount: 0,
      amount: 8_000_000,
      paidAmount: 0,
      creditAmount: 8_000_000,
      currencyCode: 'IRR',
      exchangeRate: 1,
      daysOverdue: 0,
      status: 'تایید شده',
      paymentTerms: '',
      items: [],
    },
  ];
  const journals: JournalEntry[] = [
    {
      id: 'j-pay',
      docNumber: 'DOC-PAY',
      date: '۱۴۰۴/۰۵/۰۵',
      description: 'دریافت از مشتری',
      accountCode: '10101',
      accountName: 'صندوق',
      costCenter: 'خزانه‌داری',
      voucherType: 'خزانه‌داری',
      debit: 3_000_000,
      credit: 3_000_000,
      status: 'قطعی',
      lineItems: [
        { accountCode: '10101', accountName: 'صندوق', description: 'دریافت', debit: 3_000_000, credit: 0 },
        { accountCode: '10401', accountName: 'حساب دریافتنی', description: 'دریافت از مشتری', partyName: 'مشتری نمونه', debit: 0, credit: 3_000_000 },
      ],
    },
  ];

  const st = buildPartyStatement({
    party,
    invoices,
    journals,
    fromDate: '۱۴۰۴/۰۴/۰۱',
    toDate: '۱۴۰۴/۱۲/۲۹',
  });
  assert.equal(st.openingBalance, 15_000_000); // 10M + 5M before 1404/04/01
  assert.equal(st.totalDebit, 8_000_000);
  assert.equal(st.totalCredit, 3_000_000);
  assert.equal(st.closingBalance, 20_000_000);
});

test('computePartySummaries excludes proforma, subtracts purchase_return, and preserves negative receivable on sale_return', () => {
  const parties: PartyRecord[] = [
    {
      id: 'p-cust',
      code: '1001',
      name: 'مشتری برگشتی',
      partyType: 'customer',
      nationalId: '1',
      economicCode: '',
      phone: '0912',
      email: '',
      address: '',
      city: 'تهران',
      priceTier: 'wholesale',
      discountPct: 0,
      creditLimit: 0,
      openingBalance: 0,
      status: 'فعال',
    },
    {
      id: 'p-sup',
      code: '2001',
      name: 'تأمین‌کننده الف',
      partyType: 'vendor',
      nationalId: '2',
      economicCode: '',
      phone: '0912',
      email: '',
      address: '',
      city: 'اصفهان',
      priceTier: 'wholesale',
      discountPct: 0,
      creditLimit: 0,
      openingBalance: 0,
      status: 'فعال',
    },
  ];
  const makeInv = (overrides: Partial<InvoiceRecord>): InvoiceRecord => ({
    id: overrides.id ?? 'inv',
    invoiceNumber: overrides.invoiceNumber ?? 'N1',
    invoiceType: overrides.invoiceType ?? 'sale',
    partyName: overrides.partyName ?? '',
    partyCode: overrides.partyCode,
    warehouse: 'مرکزی',
    date: '۱۴۰۴/۰۲/۰۱',
    dueDate: '۱۴۰۴/۰۳/۰۱',
    subtotal: overrides.amount ?? 0,
    discountAmount: 0,
    vatAmount: 0,
    amount: overrides.amount ?? 0,
    paidAmount: 0,
    creditAmount: overrides.creditAmount ?? overrides.amount ?? 0,
    currencyCode: 'IRR',
    exchangeRate: 1,
    daysOverdue: 0,
    status: 'تایید شده',
    paymentTerms: '',
    items: [],
  });

  const invoices: InvoiceRecord[] = [
    makeInv({ id: 'pf', invoiceType: 'proforma', partyCode: '1001', partyName: 'مشتری برگشتی', amount: 50_000_000 }),
    makeInv({ id: 's1', invoiceType: 'sale', partyCode: '1001', partyName: 'مشتری برگشتی', amount: 10_000_000, creditAmount: 10_000_000 }),
    makeInv({ id: 'sr1', invoiceType: 'sale_return', partyCode: '1001', partyName: 'مشتری برگشتی', amount: 14_000_000, creditAmount: 14_000_000 }),
    makeInv({ id: 'pu1', invoiceType: 'purchase', partyCode: '2001', partyName: 'تأمین‌کننده الف', amount: 30_000_000, creditAmount: 30_000_000 }),
    makeInv({ id: 'pr1', invoiceType: 'purchase_return', partyCode: '2001', partyName: 'تأمین‌کننده الف', amount: 8_000_000, creditAmount: 8_000_000 }),
  ];

  const summaries = computePartySummaries(parties, invoices);
  const cust = summaries.find((s) => s.party.code === '1001')!;
  const sup = summaries.find((s) => s.party.code === '2001')!;

  assert.equal(cust.totalSalesIrr, 10_000_000);
  assert.equal(cust.openReceivableIrr, -4_000_000);
  assert.equal(cust.netBalanceIrr, -4_000_000);

  assert.equal(sup.totalPurchasesIrr, 30_000_000);
  assert.equal(sup.openPayableIrr, 22_000_000);
  assert.equal(sup.netBalanceIrr, -22_000_000);
});

test('buildPartyStatement matches partyCode and normalizes Arabic Yeh/Kaf on journal lines', () => {
  const party: PartyRecord = {
    id: 'p-k',
    code: '1055',
    name: 'شرکت کیمیای ایرانی',
    partyType: 'customer',
    nationalId: '3',
    economicCode: '',
    phone: '0912',
    email: '',
    address: '',
    city: 'تهران',
    priceTier: 'wholesale',
    discountPct: 0,
    creditLimit: 0,
    openingBalance: 0,
    status: 'فعال',
  };
  const invoices: InvoiceRecord[] = [
    {
      id: 'inv-code',
      invoiceNumber: 'INV-55',
      invoiceType: 'sale',
      partyCode: '1055',
      partyName: 'نام قدیمی شرکت',
      warehouse: 'مرکزی',
      date: '۱۴۰۴/۰۳/۰۱',
      dueDate: '۱۴۰۴/۰۴/۰۱',
      subtotal: 12_000_000,
      discountAmount: 0,
      vatAmount: 0,
      amount: 12_000_000,
      paidAmount: 0,
      creditAmount: 12_000_000,
      currencyCode: 'IRR',
      exchangeRate: 1,
      daysOverdue: 0,
      status: 'تایید شده',
      paymentTerms: '',
      items: [],
    },
  ];
  const journals: JournalEntry[] = [
    {
      id: 'j-arabic',
      docNumber: 'DOC-AR',
      date: '۱۴۰۴/۰۳/۰۵',
      description: 'دریافت وجه',
      accountCode: '10101',
      accountName: 'صندوق',
      costCenter: 'خزانه‌داری',
      voucherType: 'خزانه‌داری',
      debit: 4_000_000,
      credit: 4_000_000,
      status: 'قطعی',
      lineItems: [
        { accountCode: '10101', accountName: 'صندوق', description: 'دریافت', debit: 4_000_000, credit: 0 },
        {
          accountCode: '10401',
          accountName: 'حساب دریافتنی',
          description: 'تسویه فاکتور',
          partyName: 'شركت كيمياي ايراني', // Arabic Kaf and Yeh
          debit: 0,
          credit: 4_000_000,
        },
      ],
    },
  ];

  const st = buildPartyStatement({ party, invoices, journals });
  assert.equal(st.totalDebit, 12_000_000);
  assert.equal(st.totalCredit, 4_000_000);
  assert.equal(st.closingBalance, 8_000_000);
});

test('computeChequesAverageMaturity computes exact weighted average date, Jalali leap rollover, and interest', () => {
  // Base = 1403/12/30 (1403 is a Jalali leap year -> next day is 1404/01/01)
  const leapRes = computeChequesAverageMaturity({
    baseDateShamsi: '۱۴۰۳/۱۲/۳۰',
    items: [
      { id: 'c1', label: 'چک ۱', dueDate: '1403/12/30', amountIrr: 10_000_000 },
      { id: 'c2', label: 'چک ۲', dueDate: '1404/01/01', amountIrr: 10_000_000 },
    ],
  });
  assert.equal(leapRes.totalAmountIrr, 20_000_000);
  assert.equal(leapRes.lines[0].daysFromBase, 0);
  assert.equal(leapRes.lines[1].daysFromBase, 1);

  // Equal amounts at day 0 and day 60 -> avg 30 days (1 month), 3% monthly interest on 20M = 600,000
  const eqRes = computeChequesAverageMaturity({
    baseDateShamsi: '1404/01/01',
    monthlyProfitRatePct: 3,
    items: [
      { id: 'a', label: 'چک اول', dueDate: '1404/01/01', amountIrr: 10_000_000 },
      { id: 'b', label: 'چک دوم', dueDate: '1404/02/30', amountIrr: 10_000_000 }, // 31 + 29 = 60 days from 1404/01/01
    ],
  });
  assert.equal(eqRes.avgDaysFromBase, 30);
  assert.equal(eqRes.avgMonthsFromBase, 1);
  assert.equal(eqRes.averageDueDateShamsi, '1404/01/31');
  assert.equal(eqRes.estimatedInterestIrr, 600_000);
});

test('computePartySummaries folds manual treasury journals without double-counting sale/purchase vouchers', () => {
  const parties: PartyRecord[] = [
    {
      id: 'p1',
      code: '1001',
      name: 'مشتری نقدی و سندی',
      partyType: 'customer',
      nationalId: '1',
      economicCode: '',
      phone: '',
      email: '',
      address: '',
      city: 'تهران',
      priceTier: 'retail',
      discountPct: 0,
      creditLimit: 0,
      openingBalance: 0,
      status: 'فعال',
    },
  ];
  const invoices: InvoiceRecord[] = [
    {
      id: 'inv-s1',
      invoiceNumber: 'INV-1',
      invoiceType: 'sale',
      partyCode: '1001',
      partyName: 'مشتری نقدی و سندی',
      warehouse: 'مرکزی',
      date: '۱۴۰۴/۰۱/۱۰',
      dueDate: '۱۴۰۴/۰۲/۱۰',
      subtotal: 20_000_000,
      discountAmount: 0,
      vatAmount: 0,
      amount: 20_000_000,
      paidAmount: 0,
      creditAmount: 20_000_000,
      currencyCode: 'IRR',
      exchangeRate: 1,
      daysOverdue: 0,
      status: 'تایید شده',
      paymentTerms: '',
      items: [],
    },
  ];
  const journals: JournalEntry[] = [
    {
      id: 'j-auto-sale',
      docNumber: 'DOC-S1',
      date: '۱۴۰۴/۰۱/۱۰',
      description: 'سند خودکار فروش',
      accountCode: '10401',
      accountName: 'دریافتنی',
      voucherType: 'فروش',
      debit: 20_000_000,
      credit: 20_000_000,
      status: 'قطعی',
      lineItems: [
        { accountCode: '10401', accountName: 'دریافتنی', description: 'فروش', partyName: 'مشتری نقدی و سندی', debit: 20_000_000, credit: 0 },
        { accountCode: '60101', accountName: 'فروش', description: 'فروش', debit: 0, credit: 20_000_000 },
      ],
    },
    {
      id: 'j-manual-receipt',
      docNumber: 'DOC-T1',
      date: '۱۴۰۴/۰۱/۱۵',
      description: 'دریافت وجه بانکی',
      accountCode: '10201',
      accountName: 'بانک',
      voucherType: 'خزانه‌داری',
      debit: 7_000_000,
      credit: 7_000_000,
      status: 'قطعی',
      lineItems: [
        { accountCode: '10201', accountName: 'بانک', description: 'واریز', debit: 7_000_000, credit: 0 },
        { accountCode: '10401', accountName: 'دریافتنی', description: 'تسویه دستی', partyName: 'مشتری نقدی و سندی', debit: 0, credit: 7_000_000 },
      ],
    },
  ];

  const [row] = computePartySummaries(parties, invoices, journals);
  assert.equal(row.openReceivableIrr, 20_000_000);
  assert.equal(row.journalDeltaIrr, -7_000_000);
  assert.equal(row.netBalanceIrr, 13_000_000);
});

test('computeAccountReview includes openingDebit and openingCredit sums accurately', () => {
  const accounts: AccountNode[] = [
    { code: '1', title: 'دارایی‌ها', level: 'group', group: 'دارایی', normalSide: 'بد' },
  ];
  const trialRows: TrialBalanceRow[] = [
    {
      code: '10101',
      title: 'صندوق',
      group: 'دارایی',
      openingDebit: 50_000_000,
      openingCredit: 0,
      turnoverDebit: 10_000_000,
      turnoverCredit: 5_000_000,
      closingDebit: 55_000_000,
      closingCredit: 0,
    },
    {
      code: '10201',
      title: 'بانک',
      group: 'دارایی',
      openingDebit: 30_000_000,
      openingCredit: 2_000_000,
      turnoverDebit: 20_000_000,
      turnoverCredit: 0,
      closingDebit: 48_000_000,
      closingCredit: 0,
    },
  ];

  const [moroor] = computeAccountReview(accounts, trialRows, 'group');
  assert.equal(moroor.openingDebit, 80_000_000);
  assert.equal(moroor.openingCredit, 2_000_000);
  assert.equal(moroor.turnoverDebit, 30_000_000);
  assert.equal(moroor.closingDebit, 103_000_000);
});

test('computeFloatingTafsilSummary aggregates party, costCenter, and project axes with opening, prefix, and draft filters', () => {
  const journals: JournalEntry[] = [
    {
      id: 'j-open',
      docNumber: 'DOC-OPEN',
      date: '۱۴۰۴/۰۱/۰۱',
      isOpeningEntry: true,
      description: 'افتتاحیه حساب دریافتنی',
      accountCode: '10401',
      accountName: 'حساب‌های دریافتنی',
      voucherType: 'عمومی',
      debit: 10_000_000,
      credit: 10_000_000,
      status: 'قطعی',
      lineItems: [
        {
          accountCode: '10401',
          accountName: 'حساب دریافتنی',
          description: 'مانده اول دوره',
          partyName: 'شرکت آلفا',
          costCenter: 'فروش تهران',
          projectCode: 'PRJ-01',
          debit: 10_000_000,
          credit: 0,
        },
        {
          accountCode: '50101',
          accountName: 'تراز افتتاحیه',
          description: 'تراز افتتاحیه',
          debit: 0,
          credit: 10_000_000,
        },
      ],
    },
    {
      id: 'j-period',
      docNumber: 'DOC-2',
      date: '۱۴۰۴/۰۳/۱۲',
      description: 'دریافت از شرکت آلفا و هزینه پروژه',
      accountCode: '10401',
      accountName: 'حساب دریافتنی',
      voucherType: 'خزانه‌داری',
      debit: 6_000_000,
      credit: 6_000_000,
      status: 'قطعی',
      lineItems: [
        {
          accountCode: '10401',
          accountName: 'حساب دریافتنی',
          description: 'تسویه جزئی',
          partyName: 'شرکت آلفا',
          costCenter: 'فروش تهران',
          projectCode: 'PRJ-01',
          debit: 0,
          credit: 4_000_000,
        },
        {
          accountCode: '70201',
          accountName: 'هزینه اجرایی پروژه',
          description: 'حمل تجهیزات',
          partyName: 'پیمانکار بتا',
          costCenter: 'پشتیبانی',
          projectCode: 'PRJ-02',
          debit: 6_000_000,
          credit: 0,
        },
        {
          accountCode: '10201',
          accountName: 'بانک',
          description: 'پرداخت',
          debit: 0,
          credit: 2_000_000,
        },
      ],
    },
    {
      id: 'j-draft',
      docNumber: 'DOC-DRAFT',
      date: '۱۴۰۴/۰۴/۰۱',
      description: 'پیش‌نویس تاییدنشده',
      accountCode: '10401',
      accountName: 'حساب دریافتنی',
      voucherType: 'عمومی',
      debit: 99_000_000,
      credit: 99_000_000,
      status: 'پیش‌نویس',
      lineItems: [
        {
          accountCode: '10401',
          accountName: 'حساب دریافتنی',
          description: 'پیش‌نویس',
          partyName: 'شرکت آلفا',
          costCenter: 'فروش تهران',
          projectCode: 'PRJ-01',
          debit: 99_000_000,
          credit: 0,
        },
      ],
    },
  ];

  // 1. Party axis filtered to 10401 excluding drafts
  const partyRows = computeFloatingTafsilSummary(journals, {
    axis: 'party',
    accountPrefix: '10401',
    includeDrafts: false,
  });
  assert.equal(partyRows.length, 1);
  assert.equal(partyRows[0].tafsilLabel, 'شرکت آلفا');
  assert.equal(partyRows[0].openingDebit, 10_000_000);
  assert.equal(partyRows[0].turnoverCredit, 4_000_000);
  assert.equal(partyRows[0].closingDebit, 6_000_000);

  // 2. Cost center axis (all accounts, excluding drafts)
  const ccRows = computeFloatingTafsilSummary(journals, {
    axis: 'costCenter',
    includeDrafts: false,
  });
  const tehranSales = ccRows.find((r) => r.tafsilLabel === 'فروش تهران');
  const support = ccRows.find((r) => r.tafsilLabel === 'پشتیبانی');
  assert.equal(tehranSales?.closingDebit, 6_000_000);
  assert.equal(support?.turnoverDebit, 6_000_000);

  // 3. Project axis (including drafts flips PRJ-01 balance up)
  const prjRowsNoDraft = computeFloatingTafsilSummary(journals, {
    axis: 'project',
    includeDrafts: false,
  });
  const prj1 = prjRowsNoDraft.find((r) => r.tafsilLabel === 'PRJ-01');
  const prj2 = prjRowsNoDraft.find((r) => r.tafsilLabel === 'PRJ-02');
  assert.equal(prj1?.closingDebit, 6_000_000);
  assert.equal(prj2?.closingDebit, 6_000_000);

  const prjRowsWithDraft = computeFloatingTafsilSummary(journals, {
    axis: 'project',
    includeDrafts: true,
  });
  const prj1Draft = prjRowsWithDraft.find((r) => r.tafsilLabel === 'PRJ-01');
  assert.equal(prj1Draft?.closingDebit, 105_000_000);
});


