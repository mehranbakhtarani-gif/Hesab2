import assert from 'node:assert/strict';
import test from 'node:test';
import {
  addAiBusinessRule,
  buildCustomer360Brief,
  buildPageContextAnalysis,
  detectRecurringVouchers,
  diagnoseMetricRootCause,
  getRuleMinMarginPct,
  getRulePreferredTone,
  parseBatchVoucherCommands,
  parseCustomerMessageToOrder,
  removeAiBusinessRule,
  simulateFxAndCostPricing,
  suggestAccountForDescription,
  translateStatementsToPlainPersian,
} from '../services/aiAdvancedCopilot';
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
    code: '101',
    name: 'فروشگاه رضایی',
    partyType: 'customer',
    nationalId: '',
    economicCode: '',
    phone: '09121112233',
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

const sampleInventory: InventoryItem[] = [
  {
    id: 'i1',
    sku: 'YRN-100',
    name: 'نخ پلی‌استر سفید',
    category: 'نخ',
    warehouse: 'انبار مرکزی',
    qtyOnHand: 20,
    unit: 'کارتن',
    reorderPoint: 5,
    fifoUnitCost: 1_000_000,
    salePriceWholesale: 1_200_000,
    salePriceRetail: 1_300_000,
    totalValue: 20_000_000,
    lastBatchDate: '1404/01/10',
    lotNumber: 'L1',
    cartonCount: 20,
  },
];

const sampleInvoices: InvoiceRecord[] = [
  {
    id: 'inv1',
    invoiceNumber: 'INV-101',
    invoiceType: 'sale',
    partyName: 'فروشگاه رضایی',
    warehouse: 'انبار مرکزی',
    date: '1404/01/12',
    dueDate: '1404/01/20',
    subtotal: 12_000_000,
    discountAmount: 0,
    vatAmount: 0,
    amount: 12_000_000,
    paidAmount: 2_000_000,
    creditAmount: 10_000_000,
    currencyCode: 'IRR',
    exchangeRate: 1,
    daysOverdue: 15,
    status: 'نیازمند اقدام',
    paymentTerms: 'اعتباری',
    items: [
      {
        id: 'line1',
        sku: 'YRN-100',
        productName: 'نخ پلی‌استر سفید',
        quantity: 10,
        unit: 'کارتن',
        unitPrice: 1_200_000,
        discountPct: 0,
        vatPct: 0,
        lineTotal: 12_000_000,
      },
    ],
  },
];

const sampleCheques: ChequeItem[] = [
  {
    id: 'chk1',
    chequeNumber: '889900',
    party: 'فروشگاه رضایی',
    bank: 'ملت',
    dueDate: '1404/02/01',
    amount: 5_000_000,
    type: 'دریافتنی',
    status: 'برگشتی',
  },
];

const sampleJournals: JournalEntry[] = [
  {
    id: 'j1',
    docNumber: 'DOC-1',
    date: '1404/01/05',
    description: 'اجاره دفتر فروردین',
    accountCode: '6102',
    accountName: 'هزینه اجاره',
    debit: 30_000_000,
    credit: 0,
    status: 'قطعی',
  },
  {
    id: 'j2',
    docNumber: 'DOC-2',
    date: '1404/02/05',
    description: 'اجاره دفتر اردیبهشت',
    accountCode: '6102',
    accountName: 'هزینه اجاره',
    debit: 30_000_000,
    credit: 0,
    status: 'قطعی',
  },
  {
    id: 'j3',
    docNumber: 'DOC-3',
    date: '1404/02/10',
    description: 'درآمد فروش عمده',
    accountCode: '4101',
    accountName: 'فروش کالا',
    debit: 0,
    credit: 90_000_000,
    status: 'قطعی',
  },
  {
    id: 'j4',
    docNumber: 'DOC-4',
    date: '1404/02/10',
    description: 'موجودی نقد بانک',
    accountCode: '1102',
    accountName: 'بانک',
    debit: 90_000_000,
    credit: 0,
    status: 'قطعی',
  },
];

test('parseCustomerMessageToOrder matches party tier and SKU stock', () => {
  const res = parseCustomerMessageToOrder({
    text: 'سلام برای فروشگاه رضایی ۳ کارتن نخ پلی‌استر سفید پیش‌فاکتور بزنید',
    inventory: sampleInventory,
    parties: sampleParties,
    todayShamsi: '1404/02/15',
  });
  assert.equal(res.matchedParty?.name, 'فروشگاه رضایی');
  assert.equal(res.priceTier, 'wholesale');
  assert.equal(res.lines.length, 1);
  assert.equal(res.lines[0].quantity, 3);
  assert.equal(res.lines[0].unitPriceIrr, 1_200_000);
  assert.equal(res.grandTotalIrr, 3_600_000);
  assert.ok(res.draftProforma);
});

test('diagnoseMetricRootCause finds top cash and profit evidence items', () => {
  const cashDiag = diagnoseMetricRootCause({
    query: 'چرا نقدینگی کم شد؟',
    invoices: sampleInvoices,
    journals: sampleJournals,
    cheques: sampleCheques,
    currencyUnit: 'IRR',
  });
  assert.equal(cashDiag.metric, 'cash');
  assert.ok(cashDiag.evidences.length >= 2);
  assert.equal(cashDiag.evidences[0].navigateTab, 'invoices');

  const profitDiag = diagnoseMetricRootCause({
    query: 'چرا سود کاهش پیدا کرد؟',
    invoices: sampleInvoices,
    journals: sampleJournals,
    cheques: sampleCheques,
    currencyUnit: 'IRR',
  });
  assert.equal(profitDiag.metric, 'profit');
  assert.ok(profitDiag.evidences.length >= 1);
  assert.equal(profitDiag.evidences[0].navigateTab, 'ledger');
});

test('buildCustomer360Brief flags high risk when bounced cheque exists', () => {
  const brief = buildCustomer360Brief({
    party: sampleParties[0],
    invoices: sampleInvoices,
    cheques: sampleCheques,
    currencyUnit: 'IRR',
  });
  assert.equal(brief.riskLevel, 'high');
  assert.equal(brief.bouncedChequesCount, 1);
  assert.equal(brief.favoriteSkus[0]?.name, 'نخ پلی‌استر سفید');
  assert.match(brief.talkingPoint, /برگشتی/);
});

test('buildPageContextAnalysis returns focused summary per tab', () => {
  const invAnalysis = buildPageContextAnalysis({
    tab: 'invoices',
    invoices: sampleInvoices,
    inventory: sampleInventory,
    journals: sampleJournals,
    cheques: sampleCheques,
    parties: sampleParties,
    currencyUnit: 'IRT',
  });
  assert.ok(invAnalysis.bullets.length >= 2);
  assert.equal(invAnalysis.actionTab, 'parties');
});

test('AI business memory rules override account suggestions, margin, and tone', () => {
  let rules = addAiBusinessRule([], {
    kind: 'account_mapping',
    keyword: 'اسنپ',
    accountCode: '6104',
    accountName: 'هزینه حمل و پیک',
  });
  rules = addAiBusinessRule(rules, {
    kind: 'min_margin_pct',
    marginPct: 28,
  });
  rules = addAiBusinessRule(rules, {
    kind: 'reminder_tone',
    partyName: 'فروشگاه رضایی',
    tone: 'friendly',
  });

  const suggestions = suggestAccountForDescription({
    description: 'پرداخت هزینه اسنپ بسته مشتری',
    journals: sampleJournals,
    rules,
  });
  assert.equal(suggestions[0]?.code, '6104');
  assert.equal(getRuleMinMarginPct(rules, 15), 28);
  assert.equal(getRulePreferredTone(rules, 'فروشگاه رضایی'), 'friendly');

  const trimmed = removeAiBusinessRule(rules, rules[0].id);
  assert.equal(trimmed.length, 2);
});

test('detectRecurringVouchers spots monthly rent pattern', () => {
  const patterns = detectRecurringVouchers(sampleJournals, '1404/03/05');
  assert.equal(patterns.length, 1);
  assert.equal(patterns[0].occurrences, 2);
  assert.equal(patterns[0].averageAmountIrr, 30_000_000);
  assert.equal(patterns[0].suggestedDraft.status, 'پیش‌نویس');
});

test('simulateFxAndCostPricing flags items falling below target margin', () => {
  const sim = simulateFxAndCostPricing({
    inventory: sampleInventory,
    costShockPct: 20,
    targetMarginPct: 25,
  });
  assert.equal(sim.atRiskCount, 1);
  assert.ok(sim.items[0].suggestedRetailIrr > sim.items[0].currentRetailIrr);
  assert.ok(sim.items[0].suggestedWholesaleIrr <= sim.items[0].suggestedRetailIrr);
});

test('translateStatementsToPlainPersian outputs 5 executive sentences', () => {
  const summary = translateStatementsToPlainPersian({
    journals: sampleJournals,
    invoices: sampleInvoices,
    currencyUnit: 'IRR',
  });
  assert.equal(summary.sentences.length, 5);
  assert.equal(summary.netProfitIrr, 30_000_000);
});

test('parseBatchVoucherCommands parses multiple entries into balanced drafts', () => {
  const batch = parseBatchVoucherCommands({
    text: 'خرید لوازم تحریر ۵۰۰ هزار تومان\nپرداخت پیک ۲۰۰ هزار تومان',
    journals: sampleJournals,
    todayShamsi: '1404/02/15',
  });
  assert.equal(batch.length, 2);
  assert.equal(batch[0].amountIrr, 5_000_000);
  assert.equal(batch[1].amountIrr, 2_000_000);
  for (const row of batch) {
    const lines = row.journalEntry.lineItems ?? [];
    const sumD = lines.reduce((s, l) => s + l.debit, 0);
    const sumC = lines.reduce((s, l) => s + l.credit, 0);
    assert.equal(sumD, sumC);
  }
});
