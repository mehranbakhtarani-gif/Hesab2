import test from 'node:test';
import assert from 'node:assert/strict';
import { prepareInvoiceIssueWithSettlement } from '../domain/accountingCore';
import { InvoiceRecord } from '../domain/types';
import {
  parseHolooAccountRows,
  parseHolooBankTxRows,
  parseHolooChequeRows,
  parseHolooFixedAssetRows,
  parseHolooInventoryRows,
  parseHolooInvoiceRows,
  parseHolooJournalRows,
  parseHolooPartyRows,
} from '../services/holooExcelImport';

test('parseHolooInventoryRows detects shuffled Persian/Holoo headers and normalizes digits', () => {
  const rows = [
    ['فی فروش', 'نام کالا', 'موجودی', 'واحد', 'کد کالا', 'فی خرید', 'انبار'],
    ['۴۵۰,۰۰۰', 'نخ پلی‌استر رنگی ۱۵۰', '۱۲۰', 'کیلوگرم', '۲۰۰۱', '۳۸۰,۰۰۰', 'انبار شماره ۲'],
    ['290000', 'پارچه متقال عرض ۲', '85', 'طاقه', 'H-99', '230000', ''],
    ['', '', '', '', '', '', ''],
  ];
  const res = parseHolooInventoryRows(rows);
  assert.equal(res.usedHeaderMapping, true);
  assert.equal(res.items.length, 2);
  assert.equal(res.skippedCount, 0);

  assert.equal(res.items[0].sku, '2001');
  assert.equal(res.items[0].name, 'نخ پلی‌استر رنگی ۱۵۰');
  assert.equal(res.items[0].qtyOnHand, 120);
  assert.equal(res.items[0].fifoUnitCost, 380_000);
  assert.equal(res.items[0].salePriceWholesale, 450_000);
  assert.equal(res.items[0].warehouse, 'انبار شماره ۲');
  assert.equal(res.items[0].totalValue, 120 * 380_000);

  assert.equal(res.items[1].sku, 'H-99');
  assert.equal(res.items[1].warehouse, 'انبار مرکزی FIFO');
});

test('parseHolooInventoryRows falls back cleanly to positional columns without headers', () => {
  const rows = [
    ['SKU-10', 'کابل شبکه', 'الکتریک', 'انبار اصلی', '15', 'حلقه', '1200000', '1500000'],
  ];
  const res = parseHolooInventoryRows(rows);
  assert.equal(res.usedHeaderMapping, false);
  assert.equal(res.items.length, 1);
  assert.equal(res.items[0].sku, 'SKU-10');
  assert.equal(res.items[0].qtyOnHand, 15);
  assert.equal(res.items[0].salePriceWholesale, 1_500_000);
});

test('parseHolooPartyRows maps shuffled Persian/Holoo customer & vendor columns', () => {
  const rows = [
    ['نام طرف حساب', 'موبایل', 'کد تفصیلی', 'مانده اول دوره', 'سقف اعتبار', 'نوع'],
    ['کارخانه ریسندگی آسمان', '۰۹۱۲۳۴۵۶۷۸۹', 'V-109', '-۱۲۰,۰۰۰,۰۰۰', '۰', 'تامین‌کننده'],
    ['فروشگاه نوین', '09120001122', 'C-205', '45,000,000', '200,000,000', 'مشتری'],
  ];
  const res = parseHolooPartyRows(rows);
  assert.equal(res.usedHeaderMapping, true);
  assert.equal(res.items.length, 2);

  assert.equal(res.items[0].code, 'V-109');
  assert.equal(res.items[0].partyType, 'vendor');
  assert.equal(res.items[0].phone, '09123456789');
  assert.equal(res.items[0].openingBalance, -120_000_000);

  assert.equal(res.items[1].code, 'C-205');
  assert.equal(res.items[1].partyType, 'customer');
  assert.equal(res.items[1].creditLimit, 200_000_000);
});

test('prepareInvoiceIssueWithSettlement creates balanced accrual + split settlement journals without double counting', () => {
  const baseSale: InvoiceRecord = {
    id: 'inv-split-1',
    invoiceNumber: 'INV-1404-900',
    moadianType: 'type1',
    moadianPattern: '1_sale',
    invoiceType: 'sale',
    partyName: 'نساجی سپهر',
    warehouse: 'انبار مرکزی FIFO',
    date: '1404/10/10',
    dueDate: '1404/11/10',
    subtotal: 10_000_000,
    discountAmount: 0,
    vatAmount: 1_000_000,
    amount: 11_000_000,
    paidAmount: 0,
    creditAmount: 11_000_000,
    currencyCode: 'IRR',
    exchangeRate: 1,
    daysOverdue: 0,
    status: 'در انتظار تایید',
    paymentTerms: 'نسیه',
    items: [
      {
        id: 'it-1',
        sku: 'YRN-100',
        productName: 'نخ پلی‌استر',
        cartonCount: 2,
        quantity: 50,
        unit: 'کیلوگرم',
        unitPrice: 200_000,
        discountPct: 0,
        vatPct: 10,
        lineTotal: 11_000_000,
      },
    ],
  };

  const res = prepareInvoiceIssueWithSettlement({
    invoice: baseSale,
    initialSettlement: {
      cashIrr: 2_000_000,
      bankIrr: 4_000_000,
      chequeIrr: 3_000_000,
      chequeNumber: 'CHK-8812',
      chequeBank: 'بانک سامان',
      chequeDueDate: '1404/11/25',
    },
    autoJournalDocNumber: 'DOC-1404-9001',
    settlementJournalDocNumber: 'DOC-1404-9002',
    totalCogsIrr: 7_500_000,
  });

  assert.equal(res.finalInvoice.paidAmount, 9_000_000);
  assert.equal(res.finalInvoice.creditAmount, 2_000_000);
  assert.equal(res.finalInvoice.status, 'تایید شده');

  assert.ok(res.autoJournal);
  assert.equal(res.autoJournal.debit, res.autoJournal.credit);
  // Ensure autoJournal only booked full AR 10401 (no duplicate 10201 line)
  const autoBankLines = res.autoJournal.lineItems?.filter((l) => l.accountCode === '10201') ?? [];
  assert.equal(autoBankLines.length, 0);

  assert.ok(res.settlementJournal);
  assert.equal(res.settlementJournal.debit, res.settlementJournal.credit);
  assert.equal(res.settlementJournal.debit, 9_000_000);

  const lines = res.settlementJournal.lineItems ?? [];
  assert.equal(lines.find((l) => l.accountCode === '10101')?.debit, 2_000_000);
  assert.equal(lines.find((l) => l.accountCode === '10201')?.debit, 4_000_000);
  assert.equal(lines.find((l) => l.accountCode === '10301')?.debit, 3_000_000);
  assert.equal(lines.find((l) => l.accountCode === '10401')?.credit, 9_000_000);

  assert.ok(res.newCheque);
  assert.equal(res.newCheque.type, 'دریافتنی');
  assert.equal(res.newCheque.chequeNumber, 'CHK-8812');
  assert.equal(res.newCheque.amount, 3_000_000);
});

test('prepareInvoiceIssueWithSettlement marks purchase cheque as پرداختنی and clamps full payment status', () => {
  const basePurchase: InvoiceRecord = {
    id: 'inv-split-2',
    invoiceNumber: 'PUR-1404-200',
    moadianType: 'type1',
    moadianPattern: '1_sale',
    invoiceType: 'purchase',
    partyName: 'تامین‌کننده الیاف',
    warehouse: 'انبار مرکزی FIFO',
    date: '1404/10/10',
    dueDate: '1404/11/10',
    subtotal: 5_000_000,
    discountAmount: 0,
    vatAmount: 500_000,
    amount: 5_500_000,
    paidAmount: 0,
    creditAmount: 5_500_000,
    currencyCode: 'IRR',
    exchangeRate: 1,
    daysOverdue: 0,
    status: 'در انتظار تایید',
    paymentTerms: 'ترکیبی',
    items: [],
  };

  const res = prepareInvoiceIssueWithSettlement({
    invoice: basePurchase,
    initialSettlement: {
      cashIrr: 1_500_000,
      bankIrr: 1_000_000,
      chequeIrr: 9_000_000, // intentional excess -> should clamp to remaining 3,000,000
    },
    autoJournalDocNumber: 'DOC-1404-9003',
    settlementJournalDocNumber: 'DOC-1404-9004',
  });

  assert.equal(res.paidChequeIrr, 3_000_000);
  assert.equal(res.finalInvoice.creditAmount, 0);
  assert.equal(res.finalInvoice.status, 'تسویه شده');
  assert.ok(res.newCheque);
  assert.equal(res.newCheque.type, 'پرداختنی');
  assert.equal(res.newCheque.amount, 3_000_000);
});

test('parseHolooInvoiceRows groups multi-line rows by invoiceNumber and calculates VAT/discount/credit', () => {
  const rows = [
    ['شماره فاکتور', 'نوع فاکتور', 'طرف حساب', 'تاریخ', 'کد کالا', 'نام کالا', 'تعداد', 'فی', 'درصد تخفیف', 'درصد مالیات', 'مبلغ پرداختی'],
    ['INV-9001', 'فروش', 'بازرگانی آریا', '1404/10/10', 'SKU-1', 'نخ پلی‌استر', '10', '1,000,000', '0', '10', '5,000,000'],
    ['INV-9001', 'فروش', 'بازرگانی آریا', '1404/10/10', 'SKU-2', 'پارچه ملانژ', '5', '2,000,000', '10', '10', '5,000,000'],
    ['RET-401', 'برگشت از خرید', 'ریسندگی سپهر', '1404/10/11', 'SKU-1', 'نخ پلی‌استر', '2', '800,000', '0', '0', '1,600,000'],
  ];
  const res = parseHolooInvoiceRows(rows);
  assert.equal(res.usedHeaderMapping, true);
  assert.equal(res.items.length, 2);

  const first = res.items[0];
  assert.equal(first.invoiceNumber, 'INV-9001');
  assert.equal(first.invoiceType, 'sale');
  assert.equal(first.items.length, 2);
  // Line 1: 10M + 10% = 11M; Line 2: 10M - 10% = 9M + 10% = 9.9M; Total = 20.9M
  assert.equal(first.amount, 20_900_000);
  assert.equal(first.paidAmount, 5_000_000);
  assert.equal(first.creditAmount, 15_900_000);
  assert.equal(first.status, 'تایید شده');

  const second = res.items[1];
  assert.equal(second.invoiceType, 'purchase_return');
  assert.equal(second.amount, 1_600_000);
  assert.equal(second.status, 'تسویه شده');
});

test('parseHolooAccountRows infers level, group, and normalSide from Persian columns', () => {
  const rows = [
    ['کد حساب', 'عنوان سرفصل', 'گروه حساب', 'تفصیلی اجباری'],
    ['10109', 'صندوق شعبه دوم', '', 'خیر'],
    ['70204', 'هزینه حمل فروشگاه', 'هزینه', 'بله'],
    ['40105', 'درآمد فروش اینترنتی', '', 'خیر'],
  ];
  const res = parseHolooAccountRows(rows);
  assert.equal(res.usedHeaderMapping, true);
  assert.equal(res.items.length, 3);
  assert.equal(res.items[0].level, 'moein');
  assert.equal(res.items[0].group, 'دارایی');
  assert.equal(res.items[0].normalSide, 'بد');
  assert.equal(res.items[1].requiresParty, true);
  assert.equal(res.items[2].group, 'درآمد');
  assert.equal(res.items[2].normalSide, 'بس');
});

test('parseHolooFixedAssetRows parses asset depreciation and category cleanly', () => {
  const rows = [
    ['کد اموال', 'عنوان دارایی', 'گروه دارایی', 'تاریخ خرید', 'بهای تمام‌شده', 'استهلاک انباشته', 'عمر مفید', 'روش استهلاک'],
    ['FA-101', 'سرور ابری مغازه', 'تجهیزات IT', '1403/01/15', '120,000,000', '20,000,000', '5', 'نزولی'],
  ];
  const res = parseHolooFixedAssetRows(rows);
  assert.equal(res.usedHeaderMapping, true);
  assert.equal(res.items.length, 1);
  assert.equal(res.items[0].category, 'تجهیزات IT');
  assert.equal(res.items[0].cost, 120_000_000);
  assert.equal(res.items[0].method, 'نزولی');
  assert.equal(res.items[0].status, 'فعال');
});

test('parseHolooJournalRows groups explicit debit/credit rows by docNumber and balances single rows', () => {
  const rows = [
    ['شماره سند', 'تاریخ', 'کد حساب', 'نام حساب', 'شرح', 'بدهکار', 'بستانکار'],
    ['DOC-801', '1404/10/15', '70108', 'هزینه حمل', 'کرایه بار', '2,500,000', '0'],
    ['DOC-801', '1404/10/15', '10101', 'صندوق', 'پرداخت نقدی', '0', '2,500,000'],
  ];
  const res = parseHolooJournalRows(rows, 530);
  assert.equal(res.usedHeaderMapping, true);
  assert.equal(res.items.length, 1);
  assert.equal(res.items[0].docNumber, 'DOC-801');
  assert.equal(res.items[0].debit, 2_500_000);
  assert.equal(res.items[0].credit, 2_500_000);
  assert.equal(res.items[0].lineItems?.length, 2);
});

test('parseHolooChequeRows and parseHolooBankTxRows handle shuffled Persian headers and deposit/withdrawal columns', () => {
  const chqRows = [
    ['بانک', 'مبلغ چک', 'طرف حساب', 'شماره چک', 'نوع چک', 'سررسید'],
    ['بانک ملت', '45,000,000', 'فروشگاه البرز', 'CHK-7712', 'دریافتنی', '1404/11/20'],
  ];
  const chqRes = parseHolooChequeRows(chqRows);
  assert.equal(chqRes.items.length, 1);
  assert.equal(chqRes.items[0].chequeNumber, 'CHK-7712');
  assert.equal(chqRes.items[0].amount, 45_000_000);
  assert.equal(chqRes.items[0].type, 'دریافتنی');

  const bankRows = [
    ['تاریخ', 'نام بانک', 'شرح تراکنش', 'واریز', 'برداشت'],
    ['1404/10/12', 'بانک ملت', 'واریز مشتری', '30,000,000', '0'],
    ['1404/10/13', 'بانک ملت', 'کارمزد انتقال', '0', '500,000'],
  ];
  const bankRes = parseHolooBankTxRows(bankRows);
  assert.equal(bankRes.items.length, 2);
  assert.equal(bankRes.items[0].type, 'واریز');
  assert.equal(bankRes.items[0].amount, 30_000_000);
  assert.equal(bankRes.items[1].type, 'برداشت');
  assert.equal(bankRes.items[1].amount, 500_000);
});

