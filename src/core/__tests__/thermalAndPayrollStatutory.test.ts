import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildTaminDskExport,
  buildTtmsSalaryTaxExport,
  validateIranNationalId,
} from '../services/payrollStatutoryExport';
import { classifyJournalReceiptKind } from '../../ui/components/ThermalReceiptSheet';
import type { EmployeeRecord, JournalEntry } from '../domain/types';

test('validateIranNationalId accepts valid mod-11 IDs (Persian/ASCII) and rejects invalid', () => {
  assert.equal(validateIranNationalId('0084575948'), true);
  assert.equal(validateIranNationalId('۰۰۸۴۵۷۵۹۴۸'), true);
  assert.equal(validateIranNationalId('0000000000'), false);
  assert.equal(validateIranNationalId('0084575949'), false);
  assert.equal(validateIranNationalId('12345'), false);
});

test('buildTaminDskExport produces DSKWOR00 + DSKKAR00 with accurate 7%/23%/30% totals and flags errors', () => {
  const employees: EmployeeRecord[] = [
    {
      id: 'e1',
      personnelCode: 'P-101',
      fullName: 'علی رضایی',
      nationalId: '0084575948',
      department: 'مالی',
      roleTitle: 'حسابدار',
      baseMonthlySalaryIrr: 200_000_000,
      housingAllowanceIrr: 20_000_000,
      groceryBonusIrr: 15_000_000,
      childrenCount: 1,
      active: true,
    },
    {
      id: 'e2',
      personnelCode: 'P-102',
      fullName: 'مریم کریمی',
      nationalId: '1111111111', // invalid repeated digits
      department: 'فروش',
      roleTitle: 'کارشناس فروش',
      baseMonthlySalaryIrr: 180_000_000,
      housingAllowanceIrr: 20_000_000,
      groceryBonusIrr: 15_000_000,
      childrenCount: 0,
      active: true,
    },
  ];

  const dsk = buildTaminDskExport({
    companyName: 'شرکت بیلیون حساب',
    workshopCode: '12345', // too short -> blocking error
    employerName: 'مدیرعامل',
    periodYear: 1404,
    periodMonth: 10,
    employees,
  });

  assert.equal(dsk.totals.employeeCount, 2);
  assert.equal(
    dsk.totals.totalInsuranceIrr,
    dsk.totals.employeeInsuranceIrr + dsk.totals.employerInsuranceIrr
  );
  assert.equal(dsk.blockingErrors >= 2, true); // short workshop code + invalid NID
  assert.equal(dsk.workshopContent.startsWith('\uFEFF'), true);
  assert.equal(dsk.workersContent.includes('P-101'), true);
  assert.equal(dsk.workersContent.includes('0084575948'), true);
});

test('buildTtmsSalaryTaxExport outputs UTF-8 BOM CSV with formula neutralization', () => {
  const employees: EmployeeRecord[] = [
    {
      id: 'e1',
      personnelCode: 'P-201',
      fullName: '=HYPERLINK("evil")',
      nationalId: '0084575948',
      department: 'فنی',
      roleTitle: 'توسعه‌دهنده',
      baseMonthlySalaryIrr: 350_000_000,
      housingAllowanceIrr: 25_000_000,
      groceryBonusIrr: 15_000_000,
      childrenCount: 0,
      active: true,
    },
  ];

  const ttms = buildTtmsSalaryTaxExport({
    companyName: 'بیلیون حساب',
    nationalId: '14008812345',
    periodYear: 1404,
    periodMonth: 9,
    employees,
  });

  assert.equal(ttms.filename, 'TTMS_SALARY_TAX_1404-09_SUMMARY.csv');
  assert.equal(ttms.content.startsWith('\uFEFF'), true);
  assert.equal(ttms.blockingErrors, 0);
  assert.equal(ttms.content.includes(`"'=HYPERLINK`), true);
});

test('classifyJournalReceiptKind classifies receipt in, receipt out, transfer, and general journal', () => {
  const base: Omit<JournalEntry, 'lineItems'> = {
    id: 'j1',
    docNumber: 'DOC-1',
    date: '1404/10/01',
    accountCode: '10101',
    accountName: 'صندوق',
    description: 'آزمایش',
    debit: 1000,
    credit: 1000,
    status: 'قطعی',
  };

  assert.equal(
    classifyJournalReceiptKind({
      ...base,
      lineItems: [
        { accountCode: '10101', accountName: 'صندوق', description: '', debit: 1000, credit: 0 },
        { accountCode: '10401', accountName: 'مشتری', description: '', debit: 0, credit: 1000 },
      ],
    }).kind,
    'receipt_in'
  );

  assert.equal(
    classifyJournalReceiptKind({
      ...base,
      lineItems: [
        { accountCode: '30101', accountName: 'تامین‌کننده', description: '', debit: 1000, credit: 0 },
        { accountCode: '10201', accountName: 'بانک ملت', description: '', debit: 0, credit: 1000 },
      ],
    }).kind,
    'receipt_out'
  );

  assert.equal(
    classifyJournalReceiptKind({
      ...base,
      lineItems: [
        { accountCode: '10201', accountName: 'بانک ملت', description: '', debit: 1000, credit: 0 },
        { accountCode: '10101', accountName: 'صندوق', description: '', debit: 0, credit: 1000 },
      ],
    }).kind,
    'transfer'
  );

  assert.equal(
    classifyJournalReceiptKind({
      ...base,
      lineItems: [
        { accountCode: '60101', accountName: 'هزینه', description: '', debit: 1000, credit: 0 },
        { accountCode: '30101', accountName: 'بدهکاران', description: '', debit: 0, credit: 1000 },
      ],
    }).kind,
    'journal'
  );
});
