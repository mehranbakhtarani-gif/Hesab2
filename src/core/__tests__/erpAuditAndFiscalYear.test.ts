import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildReversalJournalEntry,
  computeFiscalYearClosing,
  computeOverviewMetrics,
  normalizeAndValidateSayadiId,
} from '../domain/accountingCore';
import {
  getFiscalYearDateBounds,
  getFiscalYearEndDate,
  getNextFiscalYearCode,
  isDateInFiscalYear,
  normalizeFiscalYearCode,
  validateJournalForPosting,
} from '../domain/accountingPrimitives';
import { DEFAULT_COMPANY_SETTINGS } from '../domain/accountingData';
import type { JournalEntry } from '../domain/types';
import {
  getActiveCompanyId,
  loadStored,
  registerOrSelectCompany,
  resolveCompanyStorageKey,
  saveStored,
  setActiveCompanyId,
  STORAGE_KEYS,
} from '../storage/localStorage';

function installMemoryLocalStorage() {
  const store = new Map<string, string>();
  const mockStorage: Storage = {
    get length() {
      return store.size;
    },
    clear() {
      store.clear();
    },
    getItem(key: string) {
      return store.has(key) ? store.get(key)! : null;
    },
    key(index: number) {
      return Array.from(store.keys())[index] ?? null;
    },
    removeItem(key: string) {
      store.delete(key);
    },
    setItem(key: string, value: string) {
      store.set(key, String(value));
    },
  };
  Object.defineProperty(globalThis, 'localStorage', {
    value: mockStorage,
    configurable: true,
    writable: true,
  });
  return store;
}

test('ERP-1: Multi-company storage isolation scopes operational records per active company', () => {
  installMemoryLocalStorage();

  const coA = registerOrSelectCompany({ id: 'co-alpha', companyName: 'نساجی آلفا', fiscalYear: '1404' });
  assert.equal(getActiveCompanyId(), coA.id);
  saveStored(STORAGE_KEYS.journals, [
    {
      id: 'j-alpha',
      docNumber: '1',
      date: '1404/01/15',
      accountCode: '10101',
      accountName: 'صندوق مرکزی',
      status: 'قطعی',
      description: 'آلفا',
      reference: '',
      debit: 1000,
      credit: 1000,
    },
  ]);

  const coB = registerOrSelectCompany({ id: 'co-beta', companyName: 'بازرگانی بتا', fiscalYear: '1405' });
  assert.equal(getActiveCompanyId(), coB.id);
  assert.notEqual(
    resolveCompanyStorageKey(STORAGE_KEYS.journals, coA.id),
    resolveCompanyStorageKey(STORAGE_KEYS.journals, coB.id)
  );
  saveStored(STORAGE_KEYS.journals, [
    {
      id: 'j-beta',
      docNumber: '1',
      date: '1405/01/10',
      accountCode: '10101',
      accountName: 'صندوق مرکزی',
      status: 'قطعی',
      description: 'بتا',
      reference: '',
      debit: 2000,
      credit: 2000,
    },
  ]);

  setActiveCompanyId(coA.id);
  const loadedA = loadStored<JournalEntry[]>(STORAGE_KEYS.journals, []);
  assert.equal(loadedA.length, 1);
  assert.equal(loadedA[0].id, 'j-alpha');

  setActiveCompanyId(coB.id);
  const loadedB = loadStored<JournalEntry[]>(STORAGE_KEYS.journals, []);
  assert.equal(loadedB.length, 1);
  assert.equal(loadedB[0].id, 'j-beta');
});

test('ERP-3: Fiscal year normalization, bounds, next year code, and date scoping work consistently', () => {
  assert.equal(normalizeFiscalYearCode('۱۴۰۴'), '1404');
  assert.equal(getNextFiscalYearCode('۱۴۰۴'), '1405');
  assert.deepEqual(getFiscalYearDateBounds('1404'), {
    year: '1404',
    startDate: '1404/01/01',
    endDate: '1404/12/29',
  });
  assert.equal(getFiscalYearEndDate('1403'), '1403/12/30');
  assert.equal(isDateInFiscalYear('۱۴۰۴/۱۱/۰۹', '1404'), true);
  assert.equal(isDateInFiscalYear('۱۴۰۵/۰۱/۰۵', '1404'), false);

  const j1404: JournalEntry = {
    id: 'j-1404',
    docNumber: '101',
    date: '۱۴۰۴/۰۸/۱۰',
    description: 'فروش ۱۴۰۴',
    accountCode: '10101',
    accountName: 'صندوق مرکزی',
    reference: 'INV-1404-1',
    debit: 5_000_000,
    credit: 5_000_000,
    status: 'قطعی',
    lineItems: [
      { accountCode: '10101', accountName: 'صندوق مرکزی', description: 'دریافت نقد', debit: 5_000_000, credit: 0 },
      { accountCode: '60101', accountName: 'فروش کالا', description: 'فروش ۱۴۰۴', debit: 0, credit: 5_000_000 },
    ],
  };
  const j1405: JournalEntry = {
    id: 'j-1405',
    docNumber: '102',
    date: '۱۴۰۵/۰۲/۱۵',
    description: 'فروش ۱۴۰۵',
    accountCode: '10101',
    accountName: 'صندوق مرکزی',
    reference: 'INV-1405-1',
    debit: 9_000_000,
    credit: 9_000_000,
    status: 'قطعی',
    lineItems: [
      { accountCode: '10101', accountName: 'صندوق مرکزی', description: 'دریافت نقد', debit: 9_000_000, credit: 0 },
      { accountCode: '60101', accountName: 'فروش کالا', description: 'فروش ۱۴۰۵', debit: 0, credit: 9_000_000 },
    ],
  };

  const metrics1404 = computeOverviewMetrics({
    journals: [j1404, j1405],
    invoices: [],
    cheques: [],
    bankTxs: [],
    inventory: [],
    assets: [],
    fiscalYear: '1404',
  });
  assert.equal(metrics1404.postedJournalsCount, 1);

  const metricsAll = computeOverviewMetrics({
    journals: [j1404, j1405],
    invoices: [],
    cheques: [],
    bankTxs: [],
    inventory: [],
    assets: [],
    fiscalYear: '1404',
    includeAllFiscalYears: true,
  });
  assert.equal(metricsAll.postedJournalsCount, 2);
});

test('ERP-4: validateJournalForPosting rejects unbalanced vouchers, invalid Shamsi dates, and locked periods', () => {
  const unbalanced: JournalEntry = {
    id: 'j-unbal',
    docNumber: '200',
    date: '1404/11/10',
    description: 'سند نامتوازن',
    accountCode: '10101',
    accountName: 'صندوق مرکزی',
    reference: '',
    debit: 100_000,
    credit: 50_000,
    status: 'قطعی',
    lineItems: [
      { accountCode: '10101', accountName: 'صندوق', description: 'ردیف ۱', debit: 100_000, credit: 0 },
      { accountCode: '60101', accountName: 'فروش', description: 'ردیف ۲', debit: 0, credit: 50_000 },
    ],
  };
  assert.equal(validateJournalForPosting({ entry: unbalanced }).valid, false);

  const badDate: JournalEntry = {
    ...unbalanced,
    id: 'j-baddate',
    date: '1404/07/31',
    debit: 100_000,
    credit: 100_000,
    lineItems: [
      { accountCode: '10101', accountName: 'صندوق', description: 'ردیف ۱', debit: 100_000, credit: 0 },
      { accountCode: '60101', accountName: 'فروش', description: 'ردیف ۲', debit: 0, credit: 100_000 },
    ],
  };
  assert.equal(validateJournalForPosting({ entry: badDate }).valid, false);

  const lockedEntry: JournalEntry = { ...badDate, id: 'j-locked', date: '1404/10/15' };
  const lockedRes = validateJournalForPosting({
    entry: lockedEntry,
    lockedPeriodUntilShamsi: '1404/10/30',
  });
  assert.equal(lockedRes.valid, false);

  const validRes = validateJournalForPosting({
    entry: { ...lockedEntry, id: 'j-ok', date: '1404/11/01' },
    lockedPeriodUntilShamsi: '1404/10/30',
  });
  assert.equal(validRes.valid, true);
});

test('ERP-5: buildReversalJournalEntry flips debit/credit accurately and prevents double reversal or reversing drafts', () => {
  const original: JournalEntry = {
    id: 'j-orig',
    docNumber: '301',
    date: '1404/11/05',
    description: 'خرید ملزومات',
    accountCode: '70201',
    accountName: 'هزینه ملزومات',
    reference: 'EXP-1',
    debit: 1_200_000,
    credit: 1_200_000,
    status: 'قطعی',
    lineItems: [
      { accountCode: '70201', accountName: 'هزینه ملزومات', description: 'ملزومات اداری', debit: 1_200_000, credit: 0 },
      { accountCode: '10101', accountName: 'صندوق مرکزی', description: 'پرداخت نقد', debit: 0, credit: 1_200_000 },
    ],
  };

  const rev = buildReversalJournalEntry({
    original,
    docNumber: '302',
    date: '1404/11/06',
  });
  assert.equal(rev.reversalOfDocNumber, original.docNumber);
  assert.equal(rev.reference, `REV-${original.docNumber}`);
  assert.equal(rev.lineItems?.[0].credit, 1_200_000);
  assert.equal(rev.lineItems?.[1].debit, 1_200_000);

  assert.throws(() =>
    buildReversalJournalEntry({
      original: { ...original, status: 'پیش‌نویس' },
      docNumber: '303',
      date: '1404/11/06',
    })
  );

  assert.throws(() =>
    buildReversalJournalEntry({
      original: rev,
      docNumber: '304',
      date: '1404/11/06',
    })
  );
});

test('ERP-6: normalizeAndValidateSayadiId enforces 16-digit Sayadi identifiers and computeFiscalYearClosing prevents duplicate year close', () => {
  assert.equal(normalizeAndValidateSayadiId(''), undefined);
  assert.equal(normalizeAndValidateSayadiId('۱۴۰۴-۸۸۲۹-۱۰۰۴-۴۱۱۲'), '1404882910044112');
  assert.throws(() => normalizeAndValidateSayadiId('1404882910'), /۱۶ رقم/);

  const sampleJournals: JournalEntry[] = [
    {
      id: 'j-close-test',
      docNumber: '401',
      date: '1404/05/12',
      description: 'فروش سال جاری',
      accountCode: '10101',
      accountName: 'صندوق مرکزی',
      reference: 'INV-1',
      debit: 10_000_000,
      credit: 10_000_000,
      status: 'قطعی',
      lineItems: [
        { accountCode: '10101', accountName: 'صندوق مرکزی', description: 'دریافت نقد', debit: 10_000_000, credit: 0 },
        { accountCode: '60101', accountName: 'فروش کالا', description: 'فروش سال جاری', debit: 0, credit: 10_000_000 },
      ],
    },
  ];

  const closing = computeFiscalYearClosing({
    journals: sampleJournals,
    company: { ...DEFAULT_COMPANY_SETTINGS, fiscalYear: '1404', fiscalYearEndDate: '1404/12/29' },
    nextFiscalYear: '1405',
    closingDocNumber: '402',
    openingDocNumber: '1',
  });
  assert.equal(closing.closingTempVoucher.debit, closing.closingTempVoucher.credit);
  assert.equal(closing.openingNextYearVoucher.debit, closing.openingNextYearVoucher.credit);
  assert.equal(closing.summary.netIncomeIrr, 10_000_000);

  assert.throws(() =>
    computeFiscalYearClosing({
      journals: [...sampleJournals, closing.closingTempVoucher],
      company: {
        ...DEFAULT_COMPANY_SETTINGS,
        fiscalYear: '1404',
        closedFiscalYears: ['1404'],
      },
      nextFiscalYear: '1405',
      closingDocNumber: '403',
      openingDocNumber: '1',
    })
  );
});
