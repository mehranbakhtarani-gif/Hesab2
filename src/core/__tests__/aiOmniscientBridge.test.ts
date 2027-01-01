import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildOmniscientErpContext,
  computeProactiveErpNudges,
  isSensitiveAiCommand,
  tryAnswerOmniscientLocalQuery,
  type OmniscientErpInput,
} from '../services/aiOmniscientBridge';
import { buildErpExportSheets } from '../services/aiExcelExporter';
import {
  createFullBackupSnapshot,
  restoreErpExtensionModules,
} from '../storage/localStorage';
import { DEFAULT_FIELD_POLICIES } from '../services/portalSchemaBiEngine';

function makeFixture(): OmniscientErpInput {
  return {
    currentRole: 'cfo',
    currencyUnit: 'IRR',
    currencies: [{ code: 'USD', title: 'دلار آمریکا', rateToIrr: 700_000, changePct: 0, updatedAt: '1404/10/01' }],
    journals: [
      {
        id: 'j1',
        docNumber: 'DOC-1',
        date: '1404/10/01',
        description: 'سند پیش‌نویس',
        accountCode: '10101',
        accountName: 'صندوق',
        voucherType: 'عمومی',
        debit: 10_000_000,
        credit: 10_000_000,
        status: 'پیش‌نویس',
        lineItems: [],
      },
    ],
    invoices: [
      {
        id: 'inv1',
        invoiceNumber: 'INV-100',
        invoiceType: 'sale',
        partyCode: 'C-1',
        partyName: 'شرکت آلفا',
        warehouse: 'مرکزی',
        date: '1404/09/01',
        dueDate: '1404/09/15',
        subtotal: 200_000_000,
        discountAmount: 0,
        vatAmount: 0,
        amount: 200_000_000,
        paidAmount: 0,
        creditAmount: 200_000_000,
        currencyCode: 'IRR',
        exchangeRate: 1,
        daysOverdue: 25,
        status: 'تایید شده',
        paymentTerms: 'نسیه',
        items: [{ id: 'it1', sku: 'SKU-LOW', productName: 'نخ اکریلیک', quantity: 50, unit: 'کیلو', unitPrice: 4_000_000, discountPct: 0, vatPct: 0, lineTotal: 200_000_000 }],
      },
      {
        id: 'pinv1',
        invoiceNumber: 'PINV-10',
        invoiceType: 'purchase',
        partyCode: 'V-1',
        partyName: 'تامین پارس',
        warehouse: 'مرکزی',
        date: '1404/09/10',
        dueDate: '1404/10/10',
        subtotal: 55_000_000,
        discountAmount: 0,
        vatAmount: 0,
        amount: 55_000_000,
        paidAmount: 0,
        creditAmount: 55_000_000,
        currencyCode: 'IRR',
        exchangeRate: 1,
        daysOverdue: 0,
        status: 'تایید شده',
        paymentTerms: 'نسیه',
        items: [{ id: 'pit1', sku: 'SKU-LOW', productName: 'نخ اکریلیک', quantity: 10, unit: 'کیلو', unitPrice: 5_500_000, discountPct: 0, vatPct: 0, lineTotal: 55_000_000 }],
      },
    ],
    inventory: [
      {
        id: 'i1',
        sku: 'SKU-LOW',
        name: 'نخ اکریلیک',
        category: 'مواد اولیه',
        warehouse: 'مرکزی',
        qtyOnHand: 5,
        unit: 'کیلو',
        reorderPoint: 20,
        fifoUnitCost: 3_000_000,
        totalValue: 15_000_000,
        lastBatchDate: '1404/01/01',
        lotNumber: 'L1',
        cartonCount: 1,
      },
    ],
    cheques: [
      {
        id: 'c1',
        chequeNumber: 'CHQ-1',
        sayadiId: '1234567890123456',
        type: 'دریافتنی',
        party: 'شرکت آلفا',
        bank: 'ملت',
        amount: 80_000_000,
        dueDate: '1404/10/05',
        status: 'برگشتی',
      },
    ],
    parties: [
      {
        id: 'p1',
        code: 'C-1',
        name: 'شرکت آلفا',
        partyType: 'customer',
        nationalId: '10101010101',
        economicCode: '411111111111',
        phone: '09120001111',
        email: '',
        city: 'تهران',
        address: '',
        creditLimit: 100_000_000,
        priceTier: 'wholesale',
        discountPct: 0,
        openingBalance: 0,
        status: 'فعال',
      },
      {
        id: 'p2',
        code: 'V-1',
        name: 'تامین پارس',
        partyType: 'vendor',
        nationalId: '10101010102',
        economicCode: '411111111112',
        phone: '09120002222',
        email: '',
        city: 'اصفهان',
        address: '',
        creditLimit: 0,
        priceTier: 'wholesale',
        discountPct: 0,
        openingBalance: 0,
        status: 'فعال',
      },
    ],
    employees: [
      {
        id: 'e1',
        personnelCode: 'E-1',
        fullName: 'مریم احمدی',
        nationalId: '0012345678',
        department: 'مالی',
        roleTitle: 'حسابدار',
        baseMonthlySalaryIrr: 200_000_000,
        housingAllowanceIrr: 9_000_000,
        groceryBonusIrr: 14_000_000,
        childrenCount: 0,
        active: true,
      },
    ],
    assets: [],
    accounts: [],
    overrides: {
      crmLeads: [
        {
          id: 'ld1',
          code: 'LD-101',
          name: 'حسین رضایی',
          company: 'بافندگی مهر',
          phone: '09121110000',
          email: '',
          city: 'تهران',
          source: 'معرفی',
          stage: 'proposal',
          estimatedValueIrr: 300_000_000,
          probabilityPct: 50,
          owner: 'فروش',
          nextFollowupDate: '1400/01/01', // definitely overdue
          notes: '',
          createdAt: '1404/09/01',
        },
      ],
      supportTickets: [
        {
          id: 't1',
          ticketNumber: 'TK-1001',
          partyName: 'شرکت آلفا',
          warrantyCovered: true,
          type: 'گارانتی',
          priority: 'فوری',
          status: 'باز',
          subject: 'نقص کیفیت نخ',
          description: '',
          owner: 'پشتیبانی',
          notes: [],
          createdAt: '1404/10/01',
        },
      ],
      procurement: {
        requisitions: [
          {
            id: 'pr1',
            prNumber: 'PR-1',
            date: '1404/10/01',
            neededDate: '1404/10/10',
            department: 'انبار',
            notes: '',
            status: 'باز',
            items: [{ sku: 'SKU-LOW', productName: 'نخ اکریلیک', qty: 30, unit: 'کیلو' }],
          },
        ],
        quotes: [],
        purchaseOrders: [
          {
            id: 'po1',
            poNumber: 'PO-1',
            date: '1404/09/08',
            expectedDeliveryDate: '1404/09/15',
            supplierName: 'تامین پارس',
            items: [{ sku: 'SKU-LOW', productName: 'نخ اکریلیک', qty: 10, unit: 'کیلو' }],
            agreedTotalIrr: 50_000_000,
            freightIrr: 0,
            paymentTermsDays: 30,
            linkedInvoiceNumber: 'PINV-10',
            status: 'تحویل‌شده',
            onTimeDelivery: true,
            notes: '',
          },
        ],
      },
      schema: {
        fields: [
          { id: 'cf1', entity: 'parties', key: 'zone', label: 'منطقه فروش', type: 'text', required: false },
        ],
        values: {},
        policies: DEFAULT_FIELD_POLICIES,
      },
      approvalDecisions: {},
      reportTemplatesCount: 2,
    },
  };
}

test('buildOmniscientErpContext exposes every ERP module and enforces field-level RBAC by role', () => {
  const cfoCtx = buildOmniscientErpContext(makeFixture());
  assert.equal(cfoCtx.crm.totalLeads, 1);
  assert.equal(cfoCtx.crm.overdueFollowupsCount, 1);
  assert.equal(cfoCtx.support.urgentOpenCount, 1);
  assert.equal(cfoCtx.procurement.mismatchedPoCount, 1);
  assert.equal(cfoCtx.portal.customersReady, 1);
  assert.equal(cfoCtx.portal.suppliersReady, 1);
  assert.equal(cfoCtx.customSchemaAndRbac.customFieldsCount, 1);
  assert.equal(cfoCtx.hrAndAssets.employeesCount, 1);
  assert.equal(cfoCtx.hrAndAssets.savedReportTemplatesCount, 2);
  assert.ok(cfoCtx.partiesAndCredit.highRiskCount >= 1);
  assert.equal(cfoCtx.predictiveBi.criticalRunoutSkus.length, 1);
  assert.equal(cfoCtx.predictiveBi.cashflowProjection.length, 3);
  assert.ok(typeof cfoCtx.inventory.totalInventoryValueIrr === 'number');

  // Warehouse role has creditLimit and phone hidden in DEFAULT_FIELD_POLICIES
  const warehouseCtx = buildOmniscientErpContext({ ...makeFixture(), currentRole: 'warehouse' });
  assert.equal(warehouseCtx.partiesAndCredit.highRiskCount, 0);
  assert.equal(warehouseCtx.partiesAndCredit.highRiskParties.length, 0);
  assert.ok(warehouseCtx.customSchemaAndRbac.hiddenFieldsForCurrentRole.includes('creditLimit'));
  assert.ok(warehouseCtx.customSchemaAndRbac.hiddenFieldsForCurrentRole.includes('phone'));
  assert.equal(warehouseCtx.crm.topActiveLeads[0].phone, undefined);
});

test('computeProactiveErpNudges spots cross-module issues with actionable 1-click commands', () => {
  const nudges = computeProactiveErpNudges(makeFixture());
  assert.ok(nudges.length >= 4);
  assert.ok(nudges.some((n) => n.id === 'nudge-reorder-pr' && n.commands?.[0].type === 'create_reorder_pr'));
  assert.ok(nudges.some((n) => n.id === 'nudge-po-mismatch'));
  assert.ok(nudges.some((n) => n.id === 'nudge-urgent-tickets'));
  assert.ok(nudges.some((n) => n.id === 'nudge-crm-overdue'));
});

test('tryAnswerOmniscientLocalQuery handles full brief, module queries, RBAC blocking, and direct write actions', () => {
  const fx = makeFixture();

  const fullBrief = tryAnswerOmniscientLocalQuery('گزارش جامع کل برنامه', fx);
  assert.ok(fullBrief?.matched);
  assert.ok(fullBrief?.reply.includes('CRM'));
  assert.ok(fullBrief?.reply.includes('تیکت باز'));
  assert.ok(fullBrief?.reply.includes('تطبیق سه‌جانبه'));

  const biRes = tryAnswerOmniscientLocalQuery('پیش‌بینی فروش و اتمام موجودی BI', fx);
  assert.ok(biRes?.matched);
  assert.ok(biRes?.reply.includes('نخ اکریلیک'));

  const leadAction = tryAnswerOmniscientLocalQuery('ثبت سرنخ علی کریمی با مبلغ 250 میلیون تومان', fx);
  assert.ok(leadAction?.matched);
  assert.equal(leadAction?.commands?.[0].type, 'create_crm_lead');
  if (leadAction?.commands?.[0].type === 'create_crm_lead') {
    assert.equal(leadAction.commands[0].estimatedValueIrr, 2_500_000_000);
  }

  const prAction = tryAnswerOmniscientLocalQuery('ساخت درخواست خرید برای کالاهای کم‌موجود', fx);
  assert.equal(prAction?.commands?.[0].type, 'create_reorder_pr');

  const ticketAction = tryAnswerOmniscientLocalQuery('ثبت تیکت فوری گارانتی برای شرکت آلفا با موضوع تعویض کالا', fx);
  assert.equal(ticketAction?.commands?.[0].type, 'create_support_ticket');
  if (ticketAction?.commands?.[0].type === 'create_support_ticket') {
    assert.equal(ticketAction.commands[0].ticketPriority, 'فوری');
    assert.equal(ticketAction.commands[0].ticketType, 'گارانتی');
  }

  const fieldAction = tryAnswerOmniscientLocalQuery('افزودن فیلد سفارشی کد شعبه برای فاکتورها', fx);
  assert.equal(fieldAction?.commands?.[0].type, 'add_custom_field');
  if (fieldAction?.commands?.[0].type === 'add_custom_field') {
    assert.equal(fieldAction.commands[0].fieldEntity, 'invoices');
  }

  // RBAC check for warehouse asking about credit scoring
  const blockedCredit = tryAnswerOmniscientLocalQuery('وضعیت اعتبارسنجی مشتریان پرریسک', {
    ...fx,
    currentRole: 'warehouse',
  });
  assert.ok(blockedCredit?.matched);
  assert.ok(blockedCredit?.reply.includes('اجازه مشاهده'));
});

test('Excel export intents, sensitive command guard, and RBAC-aware sheet builder work accurately', () => {
  const fx = makeFixture();

  const fullExport = tryAnswerOmniscientLocalQuery('خروجی اکسل گزارش جامع', fx);
  assert.ok(fullExport?.matched);
  assert.equal(fullExport?.commands?.[0].type, 'export_report');
  if (fullExport?.commands?.[0].type === 'export_report') {
    assert.equal(fullExport.commands[0].reportKind, 'full_erp');
    assert.equal(isSensitiveAiCommand(fullExport.commands[0]), false);
  }

  const crmExport = tryAnswerOmniscientLocalQuery('دانلود اکسل سرنخ‌های CRM', fx);
  assert.equal(crmExport?.commands?.[0].type, 'export_report');
  if (crmExport?.commands?.[0].type === 'export_report') {
    assert.equal(crmExport.commands[0].reportKind, 'crm');
  }

  const invExport = tryAnswerOmniscientLocalQuery('فایل اکسل موجودی انبار', fx);
  if (invExport?.commands?.[0].type === 'export_report') {
    assert.equal(invExport.commands[0].reportKind, 'inventory');
  }

  assert.equal(isSensitiveAiCommand({ type: 'create_crm_lead', leadName: 'تست', label: 'تست' }), true);
  assert.equal(isSensitiveAiCommand({ type: 'create_support_ticket', ticketPartyName: 'آلفا', ticketSubject: 'تست', label: 'تست' }), true);
  assert.equal(isSensitiveAiCommand({ type: 'create_reorder_pr', label: 'PR' }), true);
  assert.equal(isSensitiveAiCommand({ type: 'add_custom_field', fieldEntity: 'inventory', fieldLabel: 'برند', label: 'فیلد' }), true);
  assert.equal(isSensitiveAiCommand({ type: 'finalize_drafts', label: 'قطعی' }), true);
  assert.equal(isSensitiveAiCommand({ type: 'navigate', tab: 'parties', label: 'اشخاص' }), false);

  const company = {
    companyName: 'شرکت تست',
    economicCode: '',
    nationalId: '',
    registrationNumber: '',
    fiscalYear: '1404',
    address: '',
    phone: '',
    taxRate: 10,
    invoicePrefix: 'INV-',
    moadianMemoryId: '',
    bankInfo: '',
  };

  const cfoSheets = buildErpExportSheets('full_erp', {
    company,
    parties: fx.parties,
    invoices: fx.invoices,
    inventory: fx.inventory,
    cheques: fx.cheques,
    currentRole: 'cfo',
  });
  assert.ok(cfoSheets.length >= 8);
  const cfoPartySheet = cfoSheets.find((s) => s.name === 'اشخاص و اعتبارسنجی');
  assert.ok(cfoPartySheet?.headers.includes('سقف اعتبار (ریال)'));

  const warehousePartySheets = buildErpExportSheets('parties', {
    company,
    parties: fx.parties,
    invoices: fx.invoices,
    inventory: fx.inventory,
    cheques: fx.cheques,
    currentRole: 'warehouse',
  });
  assert.equal(warehousePartySheets[0].headers.includes('سقف اعتبار (ریال)'), false);
  assert.equal(warehousePartySheets[0].headers.includes('تلفن'), false);
});

test('FullBackupSnapshot v6 includes ERP extension stores and restoreErpExtensionModules restores them', async () => {
  const { resetStorageRuntimeCacheForTests } = await import('../storage/localStorage');
  const store = new Map<string, string>();
  const events: string[] = [];
  const prevStorage = globalThis.localStorage;
  const prevWindow = (globalThis as Record<string, unknown>).window;
  const fakeLs = {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => { store.set(k, v); },
    removeItem: (k: string) => { store.delete(k); },
    clear: () => { store.clear(); },
    key: (i: number) => Array.from(store.keys())[i] ?? null,
    get length() { return store.size; },
  };
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: fakeLs });
  Object.defineProperty(globalThis, 'window', {
    configurable: true,
    value: {
      localStorage: fakeLs,
      dispatchEvent: (ev: { type: string }) => {
        events.push(ev.type);
        return true;
      },
    },
  });

  try {
    resetStorageRuntimeCacheForTests();
    const fx = makeFixture();
    const restoredCount = restoreErpExtensionModules({
      crmLeads: fx.overrides!.crmLeads,
      supportTickets: fx.overrides!.supportTickets,
      procurementState: fx.overrides!.procurement as unknown as Record<string, unknown>,
      customSchema: fx.overrides!.schema as unknown as Record<string, unknown>,
      approvalDecisions: { 'doc-1': { decision: 'approved', note: 'تایید', decidedAt: '1404/10/01', role: 'cfo' } },
      customReportTemplates: [{ id: 'tpl-1', name: 'گزارش نمونه' }],
    });
    assert.equal(restoredCount, 6);
    assert.ok(events.includes('bh-erp-modules-changed'));

    // Wait for saveStored's async persistence chain to flush to localStorage
    await new Promise((r) => setTimeout(r, 25));

    assert.ok(Array.from(store.values()).some((v) => v.includes('حسین رضایی')));
    assert.ok(Array.from(store.values()).some((v) => v.includes('TK-1001')));
    assert.ok(Array.from(store.values()).some((v) => v.includes('PR-1')));
    assert.ok(Array.from(store.values()).some((v) => v.includes('منطقه فروش')));
    assert.ok(Array.from(store.values()).some((v) => v.includes('doc-1')));
    assert.ok(Array.from(store.values()).some((v) => v.includes('tpl-1')));

    const snap = createFullBackupSnapshot();
    assert.equal(snap.version, 6);
    assert.equal(snap.crmLeads?.length, 1);
    assert.equal(snap.supportTickets?.length, 1);
    assert.ok(snap.procurementState && Array.isArray((snap.procurementState as { requisitions?: unknown[] }).requisitions));
    assert.ok(snap.customSchema && Array.isArray((snap.customSchema as { fields?: unknown[] }).fields));
    assert.ok(snap.approvalDecisions && 'doc-1' in snap.approvalDecisions);
    assert.equal(snap.customReportTemplates?.length, 1);
  } finally {
    resetStorageRuntimeCacheForTests();
    Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: prevStorage });
    if (prevWindow === undefined) {
      delete (globalThis as Record<string, unknown>).window;
    } else {
      Object.defineProperty(globalThis, 'window', { configurable: true, value: prevWindow });
    }
  }
});
