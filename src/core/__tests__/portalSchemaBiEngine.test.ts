import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildCustomerPortalSnapshot,
  buildPortalAccessToken,
  buildSupplierPortalSnapshot,
  canEditField,
  canViewField,
  computeCashflowProjection,
  computeInventoryRunoutForecast,
  computeSalesForecast,
  DEFAULT_FIELD_POLICIES,
  getEntityCustomValues,
  getFieldAccessLevel,
  sanitizeFieldKey,
  setEntityCustomValue,
  type CustomSchemaStoreState,
} from '../services/portalSchemaBiEngine';
import type { ChequeItem, InventoryItem, InvoiceRecord, PartyRecord } from '../domain/types';
import type { ProcurementStoreState, SupportTicketRecord } from '../services/crmAndProcurementEngine';

function makeParty(overrides: Partial<PartyRecord> = {}): PartyRecord {
  return {
    id: 'p1',
    code: 'C-1001',
    name: 'شرکت آلفا',
    partyType: 'customer',
    nationalId: '10101010101',
    economicCode: '411111111111',
    phone: '09120000001',
    email: 'alpha@example.com',
    city: 'تهران',
    address: 'خیابان ولیعصر',
    creditLimit: 500_000_000,
    priceTier: 'wholesale',
    discountPct: 0,
    openingBalance: 0,
    status: 'فعال',
    ...overrides,
  };
}

function makeInvoice(overrides: Partial<InvoiceRecord> = {}): InvoiceRecord {
  return {
    id: 'inv1',
    invoiceNumber: 'INV-1001',
    invoiceType: 'sale',
    partyCode: 'C-1001',
    partyName: 'شرکت آلفا',
    warehouse: 'مرکزی',
    date: '1404/01/15',
    dueDate: '1404/02/15',
    subtotal: 100_000_000,
    discountAmount: 0,
    vatAmount: 0,
    amount: 100_000_000,
    paidAmount: 0,
    creditAmount: 100_000_000,
    currencyCode: 'IRR',
    exchangeRate: 1,
    daysOverdue: 0,
    status: 'تایید شده',
    paymentTerms: 'نسیه',
    items: [
      {
        id: 'it1',
        sku: 'SKU-1',
        productName: 'کالای نمونه',
        quantity: 10,
        unit: 'عدد',
        unitPrice: 10_000_000,
        discountPct: 0,
        vatPct: 0,
        lineTotal: 100_000_000,
      },
    ],
    ...overrides,
  };
}

test('No-Code schema key sanitization, custom field values, and field-level RBAC policies', () => {
  assert.equal(sanitizeFieldKey('  Sales Region #1  '), 'sales_region_1');
  assert.ok(sanitizeFieldKey('منطقه فروش').startsWith('field_'));

  const base: CustomSchemaStoreState = {
    fields: [
      {
        id: 'cf1',
        entity: 'parties',
        key: 'region',
        label: 'منطقه فروش',
        type: 'select',
        options: ['شمال', 'جنوب'],
        required: true,
      },
    ],
    values: {},
    policies: DEFAULT_FIELD_POLICIES,
  };

  assert.equal(getFieldAccessLevel(base, 'warehouse', 'creditLimit'), 'hidden');
  assert.equal(canViewField(base, 'warehouse', 'creditLimit'), false);
  assert.equal(canEditField(base, 'warehouse', 'creditLimit'), false);

  assert.equal(getFieldAccessLevel(base, 'auditor', 'profitMargin'), 'view');
  assert.equal(canViewField(base, 'auditor', 'profitMargin'), true);
  assert.equal(canEditField(base, 'auditor', 'profitMargin'), false);

  assert.equal(getFieldAccessLevel(base, 'cfo', 'creditLimit'), 'edit');
  assert.equal(canEditField(base, 'cfo', 'creditLimit'), true);

  const updated = setEntityCustomValue(base, 'parties', 'p1', 'region', 'شمال');
  assert.deepEqual(getEntityCustomValues(updated, 'parties', 'p1'), { region: 'شمال' });
  assert.deepEqual(getEntityCustomValues(updated, 'parties', 'missing'), {});
});

test('Customer and supplier portal snapshots aggregate real invoices, cheques, tickets, PRs, and PO match', () => {
  const customer = makeParty();
  const invoices: InvoiceRecord[] = [
    makeInvoice({ id: 'i1', amount: 120_000_000, paidAmount: 20_000_000, creditAmount: 100_000_000 }),
    makeInvoice({ id: 'i2', invoiceType: 'proforma', amount: 50_000_000, paidAmount: 0, creditAmount: 50_000_000 }),
    makeInvoice({ id: 'i3', partyCode: 'C-9999', partyName: 'دیگری', amount: 90_000_000, paidAmount: 0, creditAmount: 90_000_000 }),
    makeInvoice({
      id: 'i4',
      invoiceNumber: 'PINV-77',
      invoiceType: 'purchase',
      partyCode: 'V-1',
      partyName: 'تامین‌کننده پارس',
      amount: 80_000_000,
      paidAmount: 0,
      creditAmount: 80_000_000,
      items: [
        {
          id: 'it-po',
          sku: 'SKU-1',
          productName: 'کالا',
          quantity: 5,
          unit: 'عدد',
          unitPrice: 16_000_000,
          discountPct: 0,
          vatPct: 0,
          lineTotal: 80_000_000,
        },
      ],
    }),
  ];
  const cheques: ChequeItem[] = [
    {
      id: 'c1',
      chequeNumber: 'CHQ-1001',
      sayadiId: '1234567890123456',
      type: 'دریافتنی',
      party: 'شرکت آلفا',
      bank: 'ملت',
      amount: 30_000_000,
      dueDate: '1404/03/01',
      status: 'در جریان',
    },
  ];
  const tickets: SupportTicketRecord[] = [
    {
      id: 't1',
      ticketNumber: 'TK-1',
      partyCode: 'C-1001',
      partyName: 'شرکت آلفا',
      warrantyCovered: true,
      type: 'فنی',
      priority: 'عادی',
      status: 'باز',
      subject: 'پیگیری ارسال',
      description: '',
      owner: 'پشتیبانی',
      notes: [],
      createdAt: '1404/01/20',
    },
  ];

  const custSnap = buildCustomerPortalSnapshot({ party: customer, invoices, cheques, tickets });
  assert.equal(custSnap.invoices.length, 2);
  assert.equal(custSnap.totalSalesIrr, 120_000_000);
  assert.equal(custSnap.totalPaidIrr, 20_000_000);
  assert.equal(custSnap.cheques.length, 1);
  assert.equal(custSnap.tickets.length, 1);
  assert.equal(custSnap.accessToken, buildPortalAccessToken('customer', 'C-1001'));
  assert.ok(custSnap.accessToken.startsWith('BH-CUST-C-1001-'));

  const procurementState: ProcurementStoreState = {
    requisitions: [
      {
        id: 'pr-open',
        prNumber: 'PR-10',
        date: '1404/01/10',
        neededDate: '1404/01/20',
        department: 'انبار',
        notes: '',
        status: 'باز',
        items: [{ sku: 'SKU-1', productName: 'کالا', qty: 5, unit: 'عدد' }],
      },
      {
        id: 'pr-closed',
        prNumber: 'PR-11',
        date: '1404/01/05',
        neededDate: '1404/01/15',
        department: 'انبار',
        notes: '',
        status: 'تبدیل به سفارش',
        items: [],
      },
    ],
    quotes: [
      {
        id: 'q1',
        prId: 'pr-open',
        supplierName: 'تامین‌کننده پارس',
        totalPriceIrr: 80_000_000,
        freightIrr: 0,
        deliveryDays: 4,
        paymentTermsDays: 30,
        notes: '',
        createdAt: '1404/01/12',
      },
    ],
    purchaseOrders: [
      {
        id: 'po1',
        poNumber: 'PO-1',
        date: '1404/01/13',
        expectedDeliveryDate: '1404/01/20',
        supplierName: 'تامین‌کننده پارس',
        items: [{ sku: 'SKU-1', productName: 'کالا', qty: 5, unit: 'عدد' }],
        agreedTotalIrr: 80_000_000,
        freightIrr: 0,
        paymentTermsDays: 30,
        linkedInvoiceNumber: 'PINV-77',
        status: 'تحویل‌شده',
        onTimeDelivery: true,
        notes: '',
      },
    ],
  };

  const supSnap = buildSupplierPortalSnapshot({
    supplierName: 'تامین‌کننده پارس',
    supplierCode: 'V-1',
    procurementState,
    invoices,
  });
  assert.equal(supSnap.openRequisitions.length, 1);
  assert.equal(supSnap.openRequisitions[0].alreadyQuoted, true);
  assert.equal(supSnap.purchaseOrders.length, 1);
  assert.equal(supSnap.purchaseOrders[0].match.status, 'تطبیق کامل');
  assert.equal(supSnap.totalPoValueIrr, 80_000_000);
});

test('Predictive BI engine computes exact OLS forecast, empty state, runout velocity, and risk-adjusted cashflow', () => {
  const emptyForecast = computeSalesForecast([], 3);
  assert.equal(emptyForecast.sampleCount, 0);
  assert.equal(emptyForecast.points.length, 0);
  assert.equal(emptyForecast.confidenceLabel, 'داده محدود');

  // Linear increasing monthly series: 100M, 120M, 140M, 160M, 180M, 200M
  const monthlyInvoices: InvoiceRecord[] = [1, 2, 3, 4, 5, 6].map((m) =>
    makeInvoice({
      id: `m${m}`,
      date: `1404/0${m}/10`,
      amount: (80 + m * 20) * 1_000_000,
      paidAmount: (80 + m * 20) * 1_000_000,
      creditAmount: 0,
      status: 'تسویه شده',
    })
  );
  const fc = computeSalesForecast(monthlyInvoices, 3);
  assert.equal(fc.sampleCount, 6);
  assert.equal(fc.slopePerMonthIrr, 20_000_000);
  assert.equal(fc.rSquared, 1);
  assert.equal(fc.confidenceLabel, 'بالا');
  const forecastPoints = fc.points.filter((p) => p.isForecast);
  assert.equal(forecastPoints.length, 3);
  assert.equal(forecastPoints[0].baseIrr, 220_000_000);
  assert.equal(forecastPoints[1].baseIrr, 240_000_000);
  assert.equal(forecastPoints[2].baseIrr, 260_000_000);
  assert.equal(fc.projectedQuarterTotalIrr, 720_000_000);

  // Inventory run-out velocity
  const inventory: InventoryItem[] = [
    {
      id: 'inv-a',
      sku: 'SKU-FAST',
      name: 'کالای پرمصرف',
      category: 'فروش',
      warehouse: 'مرکزی',
      qtyOnHand: 10,
      unit: 'عدد',
      reorderPoint: 20,
      fifoUnitCost: 100_000,
      totalValue: 1_000_000,
      lastBatchDate: '1404/01/01',
      lotNumber: 'L1',
      cartonCount: 1,
    },
    {
      id: 'inv-b',
      sku: 'SKU-SLOW',
      name: 'کالای کم‌مصرف',
      category: 'فروش',
      warehouse: 'مرکزی',
      qtyOnHand: 500,
      unit: 'عدد',
      reorderPoint: 10,
      fifoUnitCost: 100_000,
      totalValue: 50_000_000,
      lastBatchDate: '1404/01/01',
      lotNumber: 'L2',
      cartonCount: 10,
    },
  ];
  const salesForVelocity: InvoiceRecord[] = [
    makeInvoice({
      id: 'v1',
      date: '1404/01/01',
      items: [
        { id: 'x1', sku: 'SKU-FAST', productName: 'کالای پرمصرف', quantity: 60, unit: 'عدد', unitPrice: 1000, discountPct: 0, vatPct: 0, lineTotal: 60_000 },
      ],
    }),
  ];
  const runout = computeInventoryRunoutForecast(inventory, salesForVelocity);
  assert.equal(runout[0].sku, 'SKU-FAST');
  assert.equal(runout[0].riskLevel, 'بحرانی');
  assert.ok(runout[0].suggestedReorderQty > 0);
  assert.equal(runout[1].sku, 'SKU-SLOW');
  assert.equal(runout[1].riskLevel, 'پایدار');
  assert.equal(runout[1].suggestedReorderQty, 0);

  // Cashflow projection 30/60/90 buckets
  const cfParty = makeParty({ creditLimit: 500_000_000 });
  const cfInvoices: InvoiceRecord[] = [
    makeInvoice({ id: 'cf1', dueDate: '1404/01/20', amount: 100_000_000, paidAmount: 0, creditAmount: 100_000_000 }),
    makeInvoice({ id: 'cf2', invoiceType: 'purchase', partyName: 'فروشنده', dueDate: '1404/02/25', amount: 40_000_000, paidAmount: 0, creditAmount: 40_000_000 }),
  ];
  const cfCheques: ChequeItem[] = [
    {
      id: 'chq1',
      chequeNumber: 'CHQ-2001',
      sayadiId: '1111222233334444',
      type: 'دریافتنی',
      party: 'شرکت آلفا',
      bank: 'ملی',
      amount: 50_000_000,
      dueDate: '1404/04/10',
      status: 'در جریان',
    },
  ];
  const buckets = computeCashflowProjection({
    invoices: cfInvoices,
    cheques: cfCheques,
    parties: [cfParty],
    todayShamsi: '1404/01/10',
  });
  assert.equal(buckets.length, 3);
  assert.equal(buckets[0].nominalInflowIrr, 100_000_000);
  assert.ok(buckets[0].riskAdjustedInflowIrr > 0 && buckets[0].riskAdjustedInflowIrr <= 100_000_000);
  assert.equal(buckets[1].outflowIrr, 40_000_000);
  assert.equal(buckets[1].expectedNetIrr, -40_000_000);
  assert.equal(buckets[2].nominalInflowIrr, 50_000_000);
});
