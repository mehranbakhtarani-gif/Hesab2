import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildChequeReminderMessage,
  buildFreshStoreOpeningData,
  buildSimpleCashflowEntry,
  SHOP_EXPENSE_CATEGORIES,
} from '../domain/accountingCore';
import type { ChequeItem, InventoryItem, InvoiceRecord, PartyRecord } from '../domain/types';

function makeSaleInvoice(overrides: Partial<InvoiceRecord>): InvoiceRecord {
  return {
    id: 'inv-1',
    invoiceNumber: 'INV-1404-101',
    moadianType: 'type1',
    moadianPattern: '1_sale',
    invoiceType: 'sale',
    partyName: 'بازرگانی بهاران',
    warehouse: 'انبار مرکزی FIFO',
    date: '1404/10/01',
    dueDate: '1404/11/01',
    subtotal: 10_000_000,
    discountAmount: 0,
    vatAmount: 0,
    amount: 10_000_000,
    paidAmount: 0,
    creditAmount: 10_000_000,
    currencyCode: 'IRR',
    exchangeRate: 1,
    daysOverdue: 0,
    status: 'تایید شده',
    paymentTerms: 'نسیه',
    items: [],
    ...overrides,
  };
}

test('buildSimpleCashflowEntry receipt_from_party with cheque creates receivable cheque and settles open customer invoices FIFO without over-crediting', () => {
  const openInv1 = makeSaleInvoice({
    id: 'inv-a',
    invoiceNumber: 'F-101',
    amount: 6_000_000,
    paidAmount: 0,
    creditAmount: 6_000_000,
  });
  const openInv2 = makeSaleInvoice({
    id: 'inv-b',
    invoiceNumber: 'F-102',
    amount: 8_000_000,
    paidAmount: 2_000_000,
    creditAmount: 6_000_000,
  });
  const otherCustomerInv = makeSaleInvoice({
    id: 'inv-c',
    invoiceNumber: 'F-103',
    partyName: 'فروشگاه سپیده',
    amount: 5_000_000,
    paidAmount: 0,
    creditAmount: 5_000_000,
  });

  const res = buildSimpleCashflowEntry({
    input: {
      kind: 'receipt_from_party',
      channel: 'cheque',
      amountIrr: 9_000_000,
      date: '1404/10/15',
      partyName: 'بازرگانی بهاران',
      chequeNumber: '88123456',
      chequeBank: 'بانک صادرات',
      chequeDueDate: '1404/11/20',
      autoSettleOpenInvoices: true,
    },
    docNumber: 'DOC-200',
    invoices: [openInv1, openInv2, otherCustomerInv],
  });

  assert.equal(res.journal.debit, 9_000_000);
  assert.equal(res.journal.credit, 9_000_000);
  assert.equal(res.journal.lineItems?.length, 2);
  assert.equal(res.journal.lineItems?.[0].accountCode, '10301');
  assert.equal(res.journal.lineItems?.[1].accountCode, '10401');

  assert.ok(res.newCheque);
  assert.equal(res.newCheque.type, 'دریافتنی');
  assert.equal(res.newCheque.status, 'نزد صندوق');
  assert.equal(res.newCheque.amount, 9_000_000);
  assert.equal(res.newCheque.bank, 'بانک صادرات');

  assert.deepEqual(res.settledInvoiceNumbers, ['F-101', 'F-102']);
  assert.equal(res.updatedInvoices[0].creditAmount, 0);
  assert.equal(res.updatedInvoices[0].status, 'تسویه شده');
  assert.equal(res.updatedInvoices[1].paidAmount, 5_000_000);
  assert.equal(res.updatedInvoices[1].creditAmount, 3_000_000);
  assert.equal(res.updatedInvoices[2].creditAmount, 5_000_000);
});

test('buildSimpleCashflowEntry payment_to_party via bank creates BankTransaction and debits 30101', () => {
  const res = buildSimpleCashflowEntry({
    input: {
      kind: 'payment_to_party',
      channel: 'bank',
      amountIrr: 4_500_000,
      date: '1404/10/16',
      partyName: 'کارخانه ریسندگی آسمان',
      bankTitle: 'بانک ملت — جاری',
      note: 'واریز پیش‌پرداخت خرید',
    },
    docNumber: 'DOC-201',
    invoices: [],
  });

  assert.equal(res.journal.debit, 4_500_000);
  assert.equal(res.journal.credit, 4_500_000);
  assert.equal(res.journal.lineItems?.[0].accountCode, '30101');
  assert.equal(res.journal.lineItems?.[1].accountCode, '10201');
  assert.equal(res.newCheque, undefined);
  assert.ok(res.newBankTx);
  assert.equal(res.newBankTx.type, 'برداشت');
  assert.equal(res.newBankTx.amount, 4_500_000);
  assert.equal(res.newBankTx.matchedDocNumber, 'DOC-201');
});

test('buildSimpleCashflowEntry shop_expense debits expense category and never emits cheque even if cheque channel is passed', () => {
  const rentCategory = SHOP_EXPENSE_CATEGORIES.find((c) => c.code === '70401');
  assert.ok(rentCategory);

  const res = buildSimpleCashflowEntry({
    input: {
      kind: 'shop_expense',
      channel: 'cheque',
      amountIrr: 15_000_000,
      date: '1404/10/17',
      expenseCategoryCode: '70401',
      expenseCategoryTitle: rentCategory.title,
      note: 'اجاره دی‌ماه',
    },
    docNumber: 'DOC-202',
    invoices: [],
  });

  assert.equal(res.journal.debit, 15_000_000);
  assert.equal(res.journal.credit, 15_000_000);
  assert.equal(res.journal.lineItems?.[0].accountCode, '70401');
  assert.equal(res.journal.lineItems?.[1].accountCode, '10201');
  assert.equal(res.newCheque, undefined);
  assert.ok(res.newBankTx);
});

test('buildFreshStoreOpeningData generates balanced 50101 opening journal and respects keepInventory/keepParties toggles', () => {
  const sampleInv: InventoryItem[] = [
    {
      id: 'i-1',
      sku: 'K-1',
      name: 'پارچه نخی',
      category: 'پارچه',
      warehouse: 'انبار مرکزی',
      qtyOnHand: 10,
      unit: 'طاقه',
      fifoUnitCost: 500_000,
      salePriceWholesale: 700_000,
      salePriceRetail: 750_000,
      reorderPoint: 2,
      totalValue: 5_000_000,
      lastBatchDate: '1404/10/01',
      lotNumber: 'LOT-1',
      cartonCount: 1,
    },
  ];
  const sampleParties: PartyRecord[] = [
    {
      id: 'p-1',
      code: 'C-10',
      name: 'مشتری اول',
      partyType: 'customer',
      nationalId: '',
      economicCode: '',
      phone: '09123456789',
      email: '',
      city: 'تهران',
      address: '',
      creditLimit: 0,
      priceTier: 'wholesale',
      discountPct: 0,
      openingBalance: 2_000_000,
      status: 'فعال',
    },
  ];

  const keptResult = buildFreshStoreOpeningData({
    setup: {
      companyName: 'پارچه‌سرای بهار',
      fiscalYear: '۱۴۰۴',
      currencyUnit: 'IRT',
      cashOpeningIrr: 10_000_000,
      bankOpeningIrr: 30_000_000,
      posOpeningIrr: 5_000_000,
      keepInventory: true,
      keepParties: true,
    },
    existingInventory: sampleInv,
    existingParties: sampleParties,
  });

  assert.equal(keptResult.keptInventory.length, 1);
  assert.equal(keptResult.keptParties.length, 1);
  assert.equal(keptResult.cashAccounts.length, 3);
  assert.ok(keptResult.openingJournal);
  assert.equal(keptResult.openingJournal.docNumber, 'OPEN-1404-001');
  const totalDebit = keptResult.openingJournal.lineItems?.reduce((s, l) => s + l.debit, 0) ?? 0;
  const totalCredit = keptResult.openingJournal.lineItems?.reduce((s, l) => s + l.credit, 0) ?? 0;
  assert.equal(totalDebit, totalCredit);
  assert.equal(totalDebit, 52_000_000);
  const capitalLine = keptResult.openingJournal.lineItems?.find((l) => l.accountCode === '50101');
  assert.equal(capitalLine?.credit, 52_000_000);

  const wipedResult = buildFreshStoreOpeningData({
    setup: {
      companyName: 'مغازه جدید',
      fiscalYear: '1404',
      currencyUnit: 'IRR',
      cashOpeningIrr: 0,
      bankOpeningIrr: 0,
      posOpeningIrr: 0,
      keepInventory: false,
      keepParties: false,
    },
    existingInventory: sampleInv,
    existingParties: sampleParties,
  });
  assert.equal(wipedResult.keptInventory.length, 0);
  assert.equal(wipedResult.keptParties.length, 0);
  assert.equal(wipedResult.openingJournal, null);
});

test('buildChequeReminderMessage formats cheque number, due date, party, and IRT currency cleanly', () => {
  const cheque: ChequeItem = {
    id: 'chk-r1',
    chequeNumber: '774411',
    sayadiId: '1404000011112222',
    party: 'آقای رضایی',
    bank: 'بانک ملی',
    dueDate: '1404/11/15',
    amount: 50_000_000,
    type: 'دریافتنی',
    status: 'سررسید نزدیک',
  };

  const msg = buildChequeReminderMessage({
    cheque,
    currencyUnit: 'IRT',
    companyName: 'فروشگاه الماس',
  });

  assert.match(msg, /فروشگاه الماس/);
  assert.match(msg, /آقای رضایی/);
  assert.match(msg, /بانک ملی/);
  assert.match(msg, /۵,۰۰۰,۰۰۰ تومان|5,000,000/);
  assert.match(msg, /۱۴۰۴۰۰۰۰۱۱۱۱۲۲۲۲/);
});
