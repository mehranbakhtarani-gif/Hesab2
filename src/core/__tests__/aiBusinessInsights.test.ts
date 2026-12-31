import assert from 'node:assert/strict';
import test from 'node:test';
import {
  answerBusinessSearchQuery,
  buildCashflowForecast,
  buildCollectionCallPlan,
  buildMorningBriefing,
  buildProfitabilityInsights,
  buildSlowMoverDiscountAndBundlePlan,
  buildSmartDebtReminder,
  buildSmartRestockPlan,
  buildSupplierNegotiationInsights,
  buildWeeklyComparisonReport,
  detectCustomerBehaviorShifts,
  detectPreCloseAnomalies,
  getDebtReminderCandidates,
  parseChatVoucherAction,
} from '../services/aiBusinessInsights';
import type {
  ChequeItem,
  InventoryItem,
  InvoiceRecord,
  JournalEntry,
  PartyRecord,
} from '../domain/types';

const sampleParties: PartyRecord[] = [
  {
    id: 'p1',
    code: '1001',
    name: 'شرکت کاوه',
    partyType: 'customer',
    nationalId: '10100000001',
    economicCode: '',
    phone: '09121112233',
    email: '',
    city: 'تهران',
    address: '',
    creditLimit: 500_000_000,
    priceTier: 'wholesale',
    discountPct: 0,
    openingBalance: 0,
    status: 'فعال',
  },
  {
    id: 'p2',
    code: '1002',
    name: 'فولاد آذر',
    partyType: 'vendor',
    nationalId: '10100000002',
    economicCode: '',
    phone: '09124445566',
    email: '',
    city: 'تبریز',
    address: '',
    creditLimit: 0,
    priceTier: 'wholesale',
    discountPct: 0,
    openingBalance: 0,
    status: 'فعال',
  },
];

const sampleJournals: JournalEntry[] = [
  {
    id: 'j1',
    docNumber: 'DOC-1404-001',
    date: '1404/10/01',
    description: 'واریز سرمایه به بانک',
    accountCode: '10201',
    accountName: 'بانک ملت',
    voucherType: 'عمومی',
    costCenter: 'مرکزی',
    debit: 100_000_000,
    credit: 100_000_000,
    status: 'قطعی',
    lineItems: [
      { accountCode: '10201', accountName: 'بانک ملت', description: 'واریز', debit: 100_000_000, credit: 0 },
      { accountCode: '50101', accountName: 'سرمایه', description: 'سرمایه', debit: 0, credit: 100_000_000 },
    ],
  },
  {
    id: 'j2',
    docNumber: 'DOC-1404-002',
    date: '1404/10/05',
    description: 'هزینه پیک',
    accountCode: '70201',
    accountName: 'هزینه عمومی',
    voucherType: 'عمومی',
    costCenter: 'مرکزی',
    debit: 2_000_000,
    credit: 2_000_000,
    status: 'قطعی',
  },
  {
    id: 'j3',
    docNumber: 'DOC-1404-003',
    date: '1404/10/06',
    description: 'هزینه برق',
    accountCode: '70201',
    accountName: 'هزینه عمومی',
    voucherType: 'عمومی',
    costCenter: 'مرکزی',
    debit: 2_500_000,
    credit: 2_500_000,
    status: 'قطعی',
  },
  {
    id: 'j4',
    docNumber: 'DOC-1404-004',
    date: '1404/10/07',
    description: 'هزینه اجاره غیرمعمول',
    accountCode: '70201',
    accountName: 'هزینه عمومی',
    voucherType: 'عمومی',
    costCenter: 'مرکزی',
    debit: 50_000_000,
    credit: 50_000_000,
    status: 'پیش‌نویس',
  },
];

const sampleInventory: InventoryItem[] = [
  {
    id: 'inv1',
    sku: 'SKU-A',
    name: 'نخ پلی‌استر',
    category: 'مواد اولیه',
    warehouse: 'انبار مرکزی',
    qtyOnHand: 5,
    unit: 'کارتن',
    reorderPoint: 10,
    fifoUnitCost: 1_000_000,
    purchasePrice: 1_100_000,
    totalValue: 5_000_000,
    lastBatchDate: '1404/09/20',
    lotNumber: 'L1',
    cartonCount: 5,
  },
  {
    id: 'inv2',
    sku: 'SKU-B',
    name: 'پارچه راکد',
    category: 'محصول',
    warehouse: 'انبار مرکزی',
    qtyOnHand: 80,
    unit: 'رول',
    reorderPoint: 10,
    fifoUnitCost: 500_000,
    totalValue: 40_000_000,
    lastBatchDate: '1404/05/01',
    lotNumber: 'L2',
    cartonCount: 80,
  },
];

const sampleInvoices: InvoiceRecord[] = [
  {
    id: 'i1',
    invoiceNumber: 'SL-101',
    invoiceType: 'sale',
    partyName: 'شرکت کاوه',
    warehouse: 'انبار مرکزی',
    date: '1404/09/01',
    dueDate: '1404/09/20',
    subtotal: 20_000_000,
    discountAmount: 2_000_000,
    vatAmount: 0,
    amount: 18_000_000,
    paidAmount: 0,
    creditAmount: 18_000_000,
    currencyCode: 'IRR',
    exchangeRate: 1,
    daysOverdue: 15,
    status: 'نیازمند اقدام',
    paymentTerms: 'نسیه',
    items: [
      {
        id: 'it1',
        sku: 'SKU-A',
        productName: 'نخ پلی‌استر',
        lotNumber: 'L1',
        quantity: 10,
        unit: 'کارتن',
        unitPrice: 2_000_000,
        discountPct: 10,
        vatPct: 0,
        lineTotal: 18_000_000,
      },
    ],
  },
  {
    id: 'i2',
    invoiceNumber: 'SL-102',
    invoiceType: 'sale',
    partyName: 'شرکت کاوه',
    warehouse: 'انبار مرکزی',
    date: '1404/09/01',
    dueDate: '1404/09/20',
    subtotal: 20_000_000,
    discountAmount: 2_000_000,
    vatAmount: 0,
    amount: 18_000_000,
    paidAmount: 0,
    creditAmount: 18_000_000,
    currencyCode: 'IRR',
    exchangeRate: 1,
    daysOverdue: 15,
    status: 'نیازمند اقدام',
    paymentTerms: 'نسیه',
    items: [],
  },
  {
    id: 'i3',
    invoiceNumber: 'PR-201',
    invoiceType: 'purchase',
    partyName: 'فولاد آذر',
    warehouse: 'انبار مرکزی',
    date: '1404/09/10',
    dueDate: '1404/10/10',
    subtotal: 10_000_000,
    discountAmount: 0,
    vatAmount: 0,
    amount: 10_000_000,
    paidAmount: 10_000_000,
    creditAmount: 0,
    currencyCode: 'IRR',
    exchangeRate: 1,
    daysOverdue: 0,
    status: 'تسویه شده',
    paymentTerms: 'نقدی',
    items: [
      { id: 'it2', sku: 'SKU-A', productName: 'نخ پلی‌استر', lotNumber: 'L1', quantity: 10, unit: 'کارتن', unitPrice: 1_000_000, discountPct: 0, vatPct: 0, lineTotal: 10_000_000 },
    ],
  },
  {
    id: 'i4',
    invoiceNumber: 'PR-202',
    invoiceType: 'purchase',
    partyName: 'فولاد آذر',
    warehouse: 'انبار مرکزی',
    date: '1404/10/01',
    dueDate: '1404/10/30',
    subtotal: 13_000_000,
    discountAmount: 0,
    vatAmount: 0,
    amount: 13_000_000,
    paidAmount: 13_000_000,
    creditAmount: 0,
    currencyCode: 'IRR',
    exchangeRate: 1,
    daysOverdue: 0,
    status: 'تسویه شده',
    paymentTerms: 'نقدی',
    items: [
      { id: 'it3', sku: 'SKU-A', productName: 'نخ پلی‌استر', lotNumber: 'L2', quantity: 10, unit: 'کارتن', unitPrice: 1_300_000, discountPct: 0, vatPct: 0, lineTotal: 13_000_000 },
    ],
  },
];

const sampleCheques: ChequeItem[] = [
  {
    id: 'c1',
    chequeNumber: 'CHK-101',
    party: 'فولاد آذر',
    bank: 'ملت',
    dueDate: '1404/10/14',
    amount: 120_000_000,
    type: 'پرداختنی',
    status: 'سررسید نزدیک',
  },
  {
    id: 'c2',
    chequeNumber: 'CHK-102',
    party: 'شرکت کاوه',
    bank: 'ملی',
    dueDate: '1404/09/10',
    amount: 15_000_000,
    type: 'دریافتنی',
    status: 'برگشتی',
  },
];

test('morning briefing detects cash danger when payable cheques exceed cash', () => {
  const b = buildMorningBriefing({
    journals: sampleJournals,
    invoices: sampleInvoices,
    inventory: sampleInventory,
    cheques: sampleCheques,
    todayShamsi: '1404/10/10',
  });
  assert.equal(b.liquidCashIrr, 100_000_000);
  assert.equal(b.payableChequesDueSoon.length, 1);
  assert.equal(b.overdueInvoices.length, 2);
  assert.equal(b.lowStockItems.length, 1);
  assert.equal(b.healthTone, 'danger');
});

test('debt reminder candidates flag bounced cheque risk and build tone-specific messages', () => {
  const list = getDebtReminderCandidates(sampleInvoices, sampleCheques, sampleParties);
  assert.equal(list.length, 1);
  assert.equal(list[0].reliabilityLabel, 'پرریسک');
  const formal = buildSmartDebtReminder(list[0], 'formal', 'IRT', 'تست');
  assert.ok(formal.includes('چک برگشتی'));
  assert.ok(formal.includes('تومان'));
  const friendly = buildSmartDebtReminder(list[0], 'friendly', 'IRR');
  assert.ok(friendly.includes('دوستانه'));
});

test('cashflow forecast computes 30 and 60 day shortfall accurately', () => {
  const f = buildCashflowForecast({
    journals: sampleJournals,
    invoices: sampleInvoices,
    cheques: sampleCheques,
    todayShamsi: '1404/10/10',
  });
  assert.equal(f.window30.outflowChequesIrr, 120_000_000);
  assert.equal(f.window30.inflowInvoicesIrr, 36_000_000);
  assert.equal(f.window30.hasShortfall, true);
});

test('restock plan detects low stock and slow movers', () => {
  const r = buildSmartRestockPlan({ inventory: sampleInventory, invoices: sampleInvoices });
  assert.equal(r.urgentOrders.length, 1);
  assert.equal(r.urgentOrders[0].sku, 'SKU-A');
  assert.equal(r.slowMovers.length, 1);
  assert.equal(r.slowMovers[0].sku, 'SKU-B');
});

test('profitability insights compute top customers and products', () => {
  const p = buildProfitabilityInsights({
    invoices: sampleInvoices,
    inventory: sampleInventory,
    parties: sampleParties,
    todayShamsi: '1404/10/10',
  });
  assert.equal(p.topCustomers[0].partyName, 'شرکت کاوه');
  assert.equal(p.squeezeCustomers.length, 1);
  assert.equal(p.topProducts[0].sku, 'SKU-A');
  assert.equal(p.topProducts[0].grossProfitIrr, 8_000_000);
});

test('pre-close anomaly scanner detects duplicate invoices, missing Sayadi, price spikes, expense spikes, and drafts', () => {
  const list = detectPreCloseAnomalies({
    journals: sampleJournals,
    invoices: sampleInvoices,
    cheques: sampleCheques,
    currencyUnit: 'IRR',
  });
  const categories = new Set(list.map((a) => a.category));
  assert.ok(categories.has('duplicate'));
  assert.ok(categories.has('sayadi'));
  assert.ok(categories.has('price_spike'));
  assert.ok(categories.has('expense_spike'));
  assert.ok(categories.has('draft'));
});

test('chat voucher parser builds confirmation card for receipt and expense in Toman/Rial', () => {
  const receipt = parseChatVoucherAction('رسید دریافت 5 میلیون تومان از شرکت کاوه به بانک ملت ثبت کن', sampleParties, 'IRT');
  assert.ok(receipt);
  assert.equal(receipt.kind, 'receipt');
  assert.equal(receipt.amountIrr, 50_000_000);
  assert.equal(receipt.accountDebitCode, '10201');

  const expense = parseChatVoucherAction('ثبت هزینه 2 میلیون ریال کرایه حمل', sampleParties, 'IRR');
  assert.ok(expense);
  assert.equal(expense.kind, 'expense');
  assert.equal(expense.amountIrr, 2_000_000);
  assert.equal(expense.accountDebitCode, '70201');
});

test('answerBusinessSearchQuery matches conversational Persian queries offline', () => {
  const res = answerBusinessSearchQuery({
    query: 'گزارش صبحگاهی امروز',
    journals: sampleJournals,
    invoices: sampleInvoices,
    inventory: sampleInventory,
    cheques: sampleCheques,
    parties: sampleParties,
    currencyUnit: 'IRT',
  });
  assert.equal(res.matched, true);
  assert.ok(res.reply.includes('گزارش صبحگاهی'));

  const purchaseQ = answerBusinessSearchQuery({
    query: 'چقدر از فولاد آذر خرید داشتیم؟',
    journals: sampleJournals,
    invoices: sampleInvoices,
    inventory: sampleInventory,
    cheques: sampleCheques,
    parties: sampleParties,
    currencyUnit: 'IRR',
  });
  assert.equal(purchaseQ.matched, true);
  assert.ok(purchaseQ.reply.includes('فولاد آذر'));
});

test('supplier negotiation compares historical purchase prices across vendors and sets target price', () => {
  const multiVendorPurchases: InvoiceRecord[] = [
    {
      id: 'pv1',
      invoiceNumber: 'PR-1',
      invoiceType: 'purchase',
      partyName: 'تأمین‌کننده الف',
      warehouse: 'انبار مرکزی',
      date: '1404/09/01',
      dueDate: '1404/10/01',
      subtotal: 10_000_000,
      discountAmount: 0,
      vatAmount: 0,
      amount: 10_000_000,
      paidAmount: 10_000_000,
      creditAmount: 0,
      currencyCode: 'IRR',
      exchangeRate: 1,
      daysOverdue: 0,
      status: 'تسویه شده',
      paymentTerms: 'نقدی',
      items: [
        { id: 'x1', sku: 'SKU-NEG', productName: 'نخ پنبه', quantity: 10, unit: 'کارتن', unitPrice: 1_000_000, discountPct: 0, vatPct: 0, lineTotal: 10_000_000 },
      ],
    },
    {
      id: 'pv2',
      invoiceNumber: 'PR-2',
      invoiceType: 'purchase',
      partyName: 'تأمین‌کننده ب',
      warehouse: 'انبار مرکزی',
      date: '1404/10/01',
      dueDate: '1404/11/01',
      subtotal: 12_500_000,
      discountAmount: 0,
      vatAmount: 0,
      amount: 12_500_000,
      paidAmount: 12_500_000,
      creditAmount: 0,
      currencyCode: 'IRR',
      exchangeRate: 1,
      daysOverdue: 0,
      status: 'تسویه شده',
      paymentTerms: 'نقدی',
      items: [
        { id: 'x2', sku: 'SKU-NEG', productName: 'نخ پنبه', quantity: 10, unit: 'کارتن', unitPrice: 1_250_000, discountPct: 0, vatPct: 0, lineTotal: 12_500_000 },
      ],
    },
  ];
  const res = buildSupplierNegotiationInsights({
    invoices: multiVendorPurchases,
    inventory: [],
    currencyUnit: 'IRR',
  });
  assert.equal(res.length, 1);
  assert.equal(res[0].bestSupplierName, 'تأمین‌کننده الف');
  assert.equal(res[0].minUnitPriceIrr, 1_000_000);
  assert.equal(res[0].targetPriceIrr, 1_000_000);
  assert.equal(res[0].spreadPct, 25);
  assert.equal(res[0].suppliers.length, 2);
});

test('collection call planner prioritizes bounced cheques and overdue invoices with suggested tone', () => {
  const plan = buildCollectionCallPlan({
    invoices: sampleInvoices,
    cheques: sampleCheques,
    parties: sampleParties,
    todayShamsi: '1404/10/10',
  });
  assert.ok(plan.length >= 1);
  assert.equal(plan[0].partyName, 'شرکت کاوه');
  assert.equal(plan[0].urgency, 'فوری');
  assert.equal(plan[0].suggestedTone, 'formal');
  assert.ok(plan[0].bouncedChequesCount >= 1);
});

test('slow-mover discount & bundle advisor enforces break-even floor and pairs fast-moving partner', () => {
  const inv: InventoryItem[] = [
    {
      id: 's-fast',
      sku: 'SKU-FAST',
      name: 'نخ پرفروش',
      category: 'نخ',
      warehouse: 'انبار مرکزی',
      qtyOnHand: 50,
      unit: 'کارتن',
      reorderPoint: 10,
      fifoUnitCost: 1_000_000,
      salePriceRetail: 1_500_000,
      totalValue: 50_000_000,
      lastBatchDate: '1404/10/01',
      lotNumber: 'L1',
      cartonCount: 50,
    },
    {
      id: 's-slow',
      sku: 'SKU-SLOW',
      name: 'پارچه راکد',
      category: 'پارچه',
      warehouse: 'انبار مرکزی',
      qtyOnHand: 40,
      unit: 'طاقه',
      reorderPoint: 5,
      fifoUnitCost: 800_000,
      salePriceRetail: 1_000_000,
      totalValue: 32_000_000,
      lastBatchDate: '1404/05/01',
      lotNumber: 'L2',
      cartonCount: 40,
    },
  ];
  const sales: InvoiceRecord[] = [
    {
      id: 'sf1',
      invoiceNumber: 'SL-F1',
      invoiceType: 'sale',
      partyName: 'شرکت کاوه',
      warehouse: 'انبار مرکزی',
      date: '1404/10/08',
      dueDate: '1404/10/20',
      subtotal: 15_000_000,
      discountAmount: 0,
      vatAmount: 0,
      amount: 15_000_000,
      paidAmount: 15_000_000,
      creditAmount: 0,
      currencyCode: 'IRR',
      exchangeRate: 1,
      daysOverdue: 0,
      status: 'تسویه شده',
      paymentTerms: 'نقدی',
      items: [
        { id: 'f1', sku: 'SKU-FAST', productName: 'نخ پرفروش', quantity: 10, unit: 'کارتن', unitPrice: 1_500_000, discountPct: 0, vatPct: 0, lineTotal: 15_000_000 },
      ],
    },
  ];
  const offers = buildSlowMoverDiscountAndBundlePlan({
    inventory: inv,
    invoices: sales,
    currencyUnit: 'IRT',
    todayShamsi: '1404/10/10',
  });
  assert.equal(offers.length, 1);
  assert.equal(offers[0].sku, 'SKU-SLOW');
  assert.equal(offers[0].breakEvenMaxDiscountPct, 20);
  assert.ok(offers[0].recommendedDiscountPct > 0 && offers[0].recommendedDiscountPct < 20);
  assert.ok(offers[0].recommendedUnitPriceIrr >= offers[0].unitCostIrr);
  assert.equal(offers[0].bundlePartnerName, 'نخ پرفروش');
});

test('weekly comparison report contrasts sales, collections, and expenses accurately', () => {
  const invoices: InvoiceRecord[] = [
    {
      id: 'w1',
      invoiceNumber: 'SL-CUR',
      invoiceType: 'sale',
      partyName: 'شرکت کاوه',
      warehouse: 'انبار مرکزی',
      date: '1404/10/08',
      dueDate: '1404/10/20',
      subtotal: 30_000_000,
      discountAmount: 0,
      vatAmount: 0,
      amount: 30_000_000,
      paidAmount: 30_000_000,
      creditAmount: 0,
      currencyCode: 'IRR',
      exchangeRate: 1,
      daysOverdue: 0,
      status: 'تسویه شده',
      paymentTerms: 'نقدی',
      items: [],
    },
    {
      id: 'w2',
      invoiceNumber: 'SL-PREV',
      invoiceType: 'sale',
      partyName: 'شرکت کاوه',
      warehouse: 'انبار مرکزی',
      date: '1404/10/01',
      dueDate: '1404/10/15',
      subtotal: 20_000_000,
      discountAmount: 0,
      vatAmount: 0,
      amount: 20_000_000,
      paidAmount: 20_000_000,
      creditAmount: 0,
      currencyCode: 'IRR',
      exchangeRate: 1,
      daysOverdue: 0,
      status: 'تسویه شده',
      paymentTerms: 'نقدی',
      items: [],
    },
  ];
  const rep = buildWeeklyComparisonReport({
    journals: sampleJournals,
    invoices,
    todayShamsi: '1404/10/10',
  });
  assert.equal(rep.sales.currentIrr, 30_000_000);
  assert.equal(rep.sales.previousIrr, 20_000_000);
  assert.equal(rep.sales.deltaPct, 50);
  assert.equal(rep.tone, 'good');
  assert.ok(rep.summary.includes('۵۰'));
});

test('customer behavior shift detector flags dormant reliable customers and late payers', () => {
  const historyInvoices: InvoiceRecord[] = [
    {
      id: 'ch1',
      invoiceNumber: 'SL-H1',
      invoiceType: 'sale',
      partyName: 'مشتری وفادار',
      warehouse: 'انبار مرکزی',
      date: '1404/07/01',
      dueDate: '1404/07/10',
      subtotal: 10_000_000,
      discountAmount: 0,
      vatAmount: 0,
      amount: 10_000_000,
      paidAmount: 10_000_000,
      creditAmount: 0,
      currencyCode: 'IRR',
      exchangeRate: 1,
      daysOverdue: 0,
      status: 'تسویه شده',
      paymentTerms: 'نقدی',
      items: [],
    },
    {
      id: 'ch2',
      invoiceNumber: 'SL-H2',
      invoiceType: 'sale',
      partyName: 'مشتری وفادار',
      warehouse: 'انبار مرکزی',
      date: '1404/07/15',
      dueDate: '1404/07/25',
      subtotal: 12_000_000,
      discountAmount: 0,
      vatAmount: 0,
      amount: 12_000_000,
      paidAmount: 12_000_000,
      creditAmount: 0,
      currencyCode: 'IRR',
      exchangeRate: 1,
      daysOverdue: 0,
      status: 'تسویه شده',
      paymentTerms: 'نقدی',
      items: [],
    },
  ];
  const shifts = detectCustomerBehaviorShifts({
    invoices: historyInvoices,
    cheques: [],
    parties: [],
    todayShamsi: '1404/10/10',
  });
  assert.equal(shifts.length, 1);
  assert.equal(shifts[0].partyName, 'مشتری وفادار');
  assert.equal(shifts[0].shiftKind, 'order_drop');

  const qRes = answerBusinessSearchQuery({
    query: 'کدام مشتریان کم‌سفارش شده‌اند؟',
    journals: sampleJournals,
    invoices: historyInvoices,
    inventory: [],
    cheques: [],
    parties: [],
    currencyUnit: 'IRT',
  });
  assert.equal(qRes.matched, true);
  assert.ok(qRes.reply.includes('تغییر رفتار'));
});
