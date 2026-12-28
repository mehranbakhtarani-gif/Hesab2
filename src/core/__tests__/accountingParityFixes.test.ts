import assert from 'node:assert/strict';
import test from 'node:test';
import {
  applyInvoiceInventoryAndFifo,
  buildPayrollRunJournal,
  buildSimpleCashflowEntry,
  computeLiveFinancialRatios,
  SHOP_EXPENSE_CATEGORIES,
} from '../domain/accountingCore';
import { calculateIranPayrollItem } from '../services/enterpriseEngines';
import {
  computeCashAccountBalances,
  DEFAULT_CASH_ACCOUNTS,
  getChequeDueAlerts,
} from '../services/holooCorporateEngine';
import { buildTaminDskExport } from '../services/payrollStatutoryExport';
import type {
  ChequeItem,
  EmployeeRecord,
  FifoCostLayer,
  InventoryItem,
  InvoiceRecord,
  JournalEntry,
  TrialBalanceRow,
} from '../domain/types';

test('weighted_avg outbound uses live weighted-average unit cost consistently instead of FIFO layer price', () => {
  const inventory: InventoryItem[] = [
    {
      id: 'inv-wa-1',
      sku: 'WA-100',
      name: 'کالای تست میانگین موزون',
      category: 'مواد اولیه',
      warehouse: 'انبار مرکزی',
      qtyOnHand: 20,
      unit: 'کیلوگرم',
      reorderPoint: 2,
      fifoUnitCost: 150_000, // Weighted avg of 10@100k + 10@200k
      purchasePrice: 200_000,
      salePriceWholesale: 250_000,
      salePricePartner: 240_000,
      salePriceRetail: 260_000,
      salePriceVip: 230_000,
      totalValue: 3_000_000,
      lastBatchDate: '1404/09/10',
      cartonCount: 2,
      lotNumber: 'L1',
    },
  ];
  const layers: FifoCostLayer[] = [
    {
      id: 'l1',
      sku: 'WA-100',
      productName: 'کالای تست میانگین موزون',
      warehouse: 'انبار مرکزی',
      date: '1404/09/01',
      lotNumber: 'L1',
      initialQty: 10,
      remainingQty: 10,
      unitCost: 100_000,
      sourceDoc: 'PUR-1',
    },
    {
      id: 'l2',
      sku: 'WA-100',
      productName: 'کالای تست میانگین موزون',
      warehouse: 'انبار مرکزی',
      date: '1404/09/10',
      lotNumber: 'L2',
      initialQty: 10,
      remainingQty: 10,
      unitCost: 200_000,
      sourceDoc: 'PUR-2',
    },
  ];
  const saleInv: InvoiceRecord = {
    id: 'inv-sale-wa',
    invoiceNumber: 'INV-WA-1',
    invoiceType: 'sale',
    partyName: 'مشتری تست',
    warehouse: 'انبار مرکزی',
    date: '1404/09/15',
    dueDate: '1404/10/15',
    daysOverdue: 0,
    amount: 2_500_000,
    paidAmount: 2_500_000,
    creditAmount: 0,
    subtotal: 2_500_000,
    discountAmount: 0,
    vatAmount: 0,
    currencyCode: 'IRR',
    exchangeRate: 1,
    paymentTerms: 'نقدی',
    status: 'تسویه شده',
    items: [
      {
        id: 'item-wa-1',
        sku: 'WA-100',
        productName: 'کالای تست میانگین موزون',
        quantity: 10,
        unit: 'کیلوگرم',
        unitPrice: 250_000,
        discountPct: 0,
        vatPct: 0,
        lineTotal: 2_500_000,
      },
    ],
  };

  const res = applyInvoiceInventoryAndFifo({
    invoice: saleInv,
    inventory,
    fifoLayers: layers,
    costingMethod: 'weighted_avg',
  });
  // Under weighted_avg: 10 * 150,000 = 1,500,000 (not FIFO 1,000,000)
  assert.equal(res.totalCogsIrr, 1_500_000);
  assert.equal(res.nextInventory[0].totalValue, 1_500_000);
  assert.equal(res.nextInventory[0].fifoUnitCost, 150_000);
});

test('computeLiveFinancialRatios deducts contra-revenue 60102 sales returns from net revenue', () => {
  const trial: TrialBalanceRow[] = [
    {
      code: '60101',
      title: 'فروش کالا',
      group: 'درآمد',
      openingDebit: 0,
      openingCredit: 0,
      turnoverDebit: 0,
      turnoverCredit: 100_000_000,
      closingDebit: 0,
      closingCredit: 100_000_000,
    },
    {
      code: '60102',
      title: 'برگشت از فروش',
      group: 'درآمد',
      openingDebit: 0,
      openingCredit: 0,
      turnoverDebit: 20_000_000,
      turnoverCredit: 0,
      closingDebit: 20_000_000,
      closingCredit: 0,
    },
    {
      code: '70101',
      title: 'بهای تمام شده',
      group: 'هزینه',
      openingDebit: 0,
      openingCredit: 0,
      turnoverDebit: 40_000_000,
      turnoverCredit: 0,
      closingDebit: 40_000_000,
      closingCredit: 0,
    },
  ];
  const ratios = computeLiveFinancialRatios(trial);
  assert.equal(ratios.totalRevenueIrr, 80_000_000);
  assert.equal(ratios.netProfitIrr, 40_000_000);
  assert.equal(ratios.grossMarginPct, 50);
});

test('calculateIranPayrollItem matches buildPayrollRunJournal 1-to-1 including ceiling, overtime, absence, and 30% bracket', () => {
  const emp: EmployeeRecord = {
    id: 'emp-parity-1',
    personnelCode: 'P-900',
    fullName: 'مدیر مالی تست',
    nationalId: '0084575948',
    department: 'مالی',
    roleTitle: 'مدیر مالی',
    baseMonthlySalaryIrr: 600_000_000,
    housingAllowanceIrr: 20_000_000,
    groceryBonusIrr: 15_000_000,
    childrenCount: 2,
    overtimeHours: 10,
    absenceDays: 2,
    otherBenefitsIrr: 50_000_000,
    loanInstallmentDeductionIrr: 10_000_000,
    active: true,
  };

  const item = calculateIranPayrollItem(emp);
  const journal = buildPayrollRunJournal({ employees: [emp], docNumber: 'PAY-1' });
  assert.ok(journal);

  const payableLine = journal.lineItems?.find((l) => l.accountCode === '30501');
  const insuranceLine = journal.lineItems?.find((l) => l.accountCode === '30502');
  const taxLine = journal.lineItems?.find((l) => l.accountCode === '30503');

  assert.equal(payableLine?.credit, item.netPayIrr);
  assert.equal(insuranceLine?.credit, item.employeeInsuranceIrr + item.employerInsuranceIrr);
  assert.equal(taxLine?.credit, item.incomeTaxIrr);
});

test('buildTaminDskExport computes DSW_ROOZ daily wage from standard 30-day month even with absences', () => {
  const emp: EmployeeRecord = {
    id: 'emp-abs',
    personnelCode: 'P-777',
    fullName: 'کارمند تست غیبت',
    nationalId: '0084575948',
    department: 'فروش',
    roleTitle: 'فروشنده',
    baseMonthlySalaryIrr: 300_000_000,
    housingAllowanceIrr: 0,
    groceryBonusIrr: 0,
    childrenCount: 0,
    absenceDays: 15,
    active: true,
  };
  const dsk = buildTaminDskExport({
    companyName: 'بیلیون حساب',
    workshopCode: '1234567890',
    employerName: 'مدیر',
    periodYear: 1404,
    periodMonth: 10,
    employees: [emp],
    workDaysDefault: 30,
  });
  // Daily wage must be 300,000,000 / 30 = 10,000,000 (NOT 300,000,000 / 15 = 20,000,000)
  assert.equal(dsk.workersContent.includes('"10000000"'), true);
  assert.equal(dsk.workersContent.includes('"20000000"'), false);
});

test('computeCashAccountBalances excludes draft vouchers by default and cheque alerts ignore voided cheques and handle leap year Esfand 30', () => {
  const journals: JournalEntry[] = [
    {
      id: 'j-draft',
      docNumber: 'D-1',
      date: '1404/10/01',
      description: 'پیش‌نویس',
      accountCode: '10101',
      accountName: 'صندوق',
      debit: 50_000_000,
      credit: 50_000_000,
      status: 'پیش‌نویس',
      lineItems: [
        { accountCode: '10101', accountName: 'صندوق', description: 'د', debit: 50_000_000, credit: 0 },
        { accountCode: '10401', accountName: 'دریافتنی', description: 'د', debit: 0, credit: 50_000_000 },
      ],
    },
  ];
  const postedOnly = computeCashAccountBalances(DEFAULT_CASH_ACCOUNTS, journals);
  const cashPosted = postedOnly.find((r) => r.account.code === '10101');
  assert.equal(cashPosted?.turnoverDebit, 0);

  const withDrafts = computeCashAccountBalances(DEFAULT_CASH_ACCOUNTS, journals, { includeDrafts: true });
  const cashWithDrafts = withDrafts.find((r) => r.account.code === '10101');
  assert.equal(cashWithDrafts?.turnoverDebit, 50_000_000);

  // 1403 is a Shamsi leap year (Esfand has 30 days): 1403/12/30 -> 1404/01/01 is 1 day ahead (urgent_1d)
  const cheques: ChequeItem[] = [
    {
      id: 'c-void',
      chequeNumber: 'V-1',
      party: 'تست باطل',
      bank: 'ملت',
      dueDate: '1403/12/01',
      amount: 10_000_000,
      type: 'دریافتنی',
      status: 'باطل شده',
    },
    {
      id: 'c-leap',
      chequeNumber: 'L-1',
      party: 'تست کبیسه',
      bank: 'ملت',
      dueDate: '1404/01/01',
      amount: 10_000_000,
      type: 'دریافتنی',
      status: 'نزد صندوق',
    },
  ];
  const alerts = getChequeDueAlerts(cheques, '1403/12/30', 3);
  assert.equal(alerts.length, 1);
  assert.equal(alerts[0].cheque.id, 'c-leap');
  assert.equal(alerts[0].daysUntilDue, 1);
  assert.equal(alerts[0].severity, 'urgent_1d');

  // Outgoing payable cheque via simple cashflow starts as در جریان
  const cf = buildSimpleCashflowEntry({
    input: {
      kind: 'payment_to_party',
      channel: 'cheque',
      amountIrr: 5_000_000,
      partyName: 'تامین‌کننده',
      chequeNumber: '998877',
      chequeDueDate: '1404/11/01',
      date: '1404/10/01',
    },
    docNumber: 'CF-1',
    invoices: [],
  });
  assert.equal(cf.newCheque?.status, 'در جریان');

  // Quick expense categories must all have distinct GL account codes
  const codes = SHOP_EXPENSE_CATEGORIES.map((c) => c.code);
  assert.equal(new Set(codes).size, codes.length);
  assert.equal(codes.includes('70101'), false);
});
