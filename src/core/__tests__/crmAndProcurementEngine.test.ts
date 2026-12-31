import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildLowStockRequisitionItems,
  computeCrmPipelineMetrics,
  computeSupplierRankings,
  computeSupportMetrics,
  evaluatePoThreeWayMatch,
  isFollowupOverdue,
  scoreSupplierQuotes,
  type CrmLeadRecord,
  type PurchaseOrderRecord,
  type SupplierQuote,
  type SupportTicketRecord,
} from '../services/crmAndProcurementEngine';
import type { InventoryItem, InvoiceRecord } from '../domain/types';

test('CRM overdue follow-up detection and pipeline metrics calculate weighted values accurately', () => {
  const leads: CrmLeadRecord[] = [
    {
      id: 'l1',
      code: 'LD-101',
      name: 'علی رضایی',
      company: 'شرکت الف',
      phone: '09120000001',
      email: '',
      city: 'تهران',
      source: 'معرفی',
      stage: 'proposal',
      estimatedValueIrr: 100_000_000,
      probabilityPct: 50,
      owner: 'مدیر فروش',
      nextFollowupDate: '1404/09/01',
      notes: '',
      createdAt: '1404/08/15',
    },
    {
      id: 'l2',
      code: 'LD-102',
      name: 'سارا محمدی',
      company: 'شرکت ب',
      phone: '09120000002',
      email: '',
      city: 'اصفهان',
      source: 'وب‌سایت',
      stage: 'won',
      estimatedValueIrr: 80_000_000,
      probabilityPct: 100,
      owner: 'مدیر فروش',
      nextFollowupDate: '1404/10/20',
      notes: '',
      createdAt: '1404/08/20',
    },
  ];

  assert.equal(isFollowupOverdue('1404/09/01', '1404/10/10'), true);
  assert.equal(isFollowupOverdue('1404/10/20', '1404/10/10'), false);

  const metrics = computeCrmPipelineMetrics(leads, '1404/10/10');
  assert.equal(metrics.activeCount, 1);
  assert.equal(metrics.wonCount, 1);
  assert.equal(metrics.overdueFollowupsCount, 1);
  assert.equal(metrics.totalPipelineValueIrr, 100_000_000);
  assert.equal(metrics.weightedValueIrr, 50_000_000);
  assert.equal(metrics.conversionRatePct, 50);
});

test('Support ticket metrics calculate open, urgent, warranty, and CSAT average', () => {
  const tickets: SupportTicketRecord[] = [
    {
      id: 't1',
      ticketNumber: 'TK-1001',
      partyName: 'آلفا',
      warrantyCovered: true,
      type: 'گارانتی',
      priority: 'بحرانی',
      status: 'باز',
      subject: 'ایراد فنی',
      description: '',
      owner: 'پشتیبانی',
      notes: [],
      createdAt: '1404/10/01',
    },
    {
      id: 't2',
      ticketNumber: 'TK-1002',
      partyName: 'بتا',
      warrantyCovered: false,
      type: 'فنی',
      priority: 'عادی',
      status: 'بسته‌شده',
      subject: 'سوال نصب',
      description: '',
      owner: 'پشتیبانی',
      csatScore: 5,
      notes: [],
      createdAt: '1404/10/02',
      closedAt: '1404/10/03',
    },
    {
      id: 't3',
      ticketNumber: 'TK-1003',
      partyName: 'گاما',
      warrantyCovered: true,
      type: 'شکایت',
      priority: 'فوری',
      status: 'بسته‌شده',
      subject: 'تاخیر ارسال',
      description: '',
      owner: 'پشتیبانی',
      csatScore: 3,
      notes: [],
      createdAt: '1404/10/03',
      closedAt: '1404/10/04',
    },
  ];

  const m = computeSupportMetrics(tickets);
  assert.equal(m.openCount, 1);
  assert.equal(m.closedCount, 2);
  assert.equal(m.urgentOpenCount, 1);
  assert.equal(m.warrantyCount, 2);
  assert.equal(m.avgCsat, 4);
});

test('Procurement low-stock loader, RFQ scoring matrix, 3-way match, and supplier rankings work cleanly', () => {
  const inventory: InventoryItem[] = [
    {
      id: 'i1',
      sku: 'LOW-1',
      name: 'نخ اکریلیک',
      category: 'مواد اولیه',
      warehouse: 'مرکزی',
      qtyOnHand: 5,
      unit: 'کیلو',
      reorderPoint: 15,
      fifoUnitCost: 1_000_000,
      totalValue: 5_000_000,
      lastBatchDate: '1404/01/01',
      lotNumber: 'L1',
      cartonCount: 1,
    },
    {
      id: 'i2',
      sku: 'OK-1',
      name: 'نخ پنبه',
      category: 'مواد اولیه',
      warehouse: 'مرکزی',
      qtyOnHand: 100,
      unit: 'کیلو',
      reorderPoint: 15,
      fifoUnitCost: 1_000_000,
      totalValue: 100_000_000,
      lastBatchDate: '1404/01/01',
      lotNumber: 'L2',
      cartonCount: 5,
    },
  ];
  const lowItems = buildLowStockRequisitionItems(inventory);
  assert.equal(lowItems.length, 1);
  assert.equal(lowItems[0].sku, 'LOW-1');
  assert.equal(lowItems[0].qty, 25);

  const quotes: SupplierQuote[] = [
    { id: 'q1', prId: 'pr1', supplierName: 'تامین ارزان', totalPriceIrr: 90_000_000, freightIrr: 5_000_000, deliveryDays: 10, paymentTermsDays: 15, notes: '', createdAt: '1404/10/01' },
    { id: 'q2', prId: 'pr1', supplierName: 'تامین سریع', totalPriceIrr: 100_000_000, freightIrr: 0, deliveryDays: 2, paymentTermsDays: 60, notes: '', createdAt: '1404/10/01' },
  ];
  const scored = scoreSupplierQuotes(quotes);
  assert.equal(scored[0].isBestOverall, true);
  assert.equal(scored.find((s) => s.supplierName === 'تامین ارزان')?.isBestPrice, true);
  assert.equal(scored.find((s) => s.supplierName === 'تامین سریع')?.isFastest, true);

  const po: PurchaseOrderRecord = {
    id: 'po1',
    poNumber: 'PO-2001',
    date: '1404/10/02',
    expectedDeliveryDate: '1404/10/10',
    supplierName: 'تامین ارزان',
    items: [{ sku: 'LOW-1', productName: 'نخ اکریلیک', qty: 10, unit: 'کیلو' }],
    agreedTotalIrr: 90_000_000,
    freightIrr: 5_000_000,
    paymentTermsDays: 15,
    linkedInvoiceNumber: 'PINV-1',
    status: 'تحویل‌شده',
    onTimeDelivery: true,
    notes: '',
  };
  const invMatch: InvoiceRecord = {
    id: 'inv1',
    invoiceNumber: 'PINV-1',
    invoiceType: 'purchase',
    partyName: 'تامین ارزان',
    warehouse: 'مرکزی',
    date: '1404/10/05',
    dueDate: '1404/10/20',
    subtotal: 95_000_000,
    discountAmount: 0,
    vatAmount: 0,
    amount: 95_000_000,
    paidAmount: 0,
    creditAmount: 95_000_000,
    currencyCode: 'IRR',
    exchangeRate: 1,
    daysOverdue: 0,
    status: 'تایید شده',
    paymentTerms: 'نسیه',
    items: [{ id: 'it1', sku: 'LOW-1', productName: 'نخ اکریلیک', quantity: 10, unit: 'کیلو', unitPrice: 9_500_000, discountPct: 0, vatPct: 0, lineTotal: 95_000_000 }],
  };

  assert.equal(evaluatePoThreeWayMatch(po, [invMatch]).status, 'تطبیق کامل');
  assert.equal(evaluatePoThreeWayMatch({ ...po, linkedInvoiceNumber: undefined }, [invMatch]).status, 'منتظر فاکتور');
  assert.equal(evaluatePoThreeWayMatch(po, [{ ...invMatch, amount: 98_000_000 }]).status, 'اختلاف مبلغ');

  const rankings = computeSupplierRankings([po], quotes, [invMatch]);
  assert.equal(rankings.length, 2);
  assert.ok(rankings[0].compositeScore >= rankings[1].compositeScore);
});
