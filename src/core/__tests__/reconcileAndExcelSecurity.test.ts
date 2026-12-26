import assert from 'node:assert/strict';
import test from 'node:test';
import { matchBankTransactionsToLedger, parseBankStatementRows } from '../domain/accountingBankReconcile';
import type { BankTransaction, ChequeItem, JournalEntry } from '../domain/types';
import {
  MAX_SPREADSHEET_FILE_BYTES,
  MAX_SPREADSHEET_ROWS,
  buildAuditorPackXlsxBuffer,
  buildBulkImportTemplateXlsxBuffer,
  hasValidZipSignature,
  parseDelimitedTextRows,
  parseSpreadsheetBufferOrText,
  sanitizeImportedSpreadsheetCell,
} from '../services/exportUtils';

test('bank reconciliation matches compound 102* bank line amount and direction, excluding drafts, non-bank vouchers, and settled docs', () => {
  const compoundDepositJournal: JournalEntry = {
    id: 'j-compound-deposit',
    docNumber: 'DOC-1404-5001',
    date: '1404/10/02',
    description: 'دریافت از مشتری منهای کارمزد انتقال',
    accountCode: '10201',
    accountName: 'بانک ملت جاری',
    voucherType: 'خزانه‌داری',
    debit: 45_000_000, // Total voucher debit (40M bank + 5M expense)
    credit: 45_000_000,
    status: 'قطعی',
    lineItems: [
      { accountCode: '10201', accountName: 'بانک ملت جاری', description: 'واریز خالص به حساب', debit: 40_000_000, credit: 0 },
      { accountCode: '70405', accountName: 'هزینه کارمزد بانکی', description: 'کارمزد کسرشده', debit: 5_000_000, credit: 0 },
      { accountCode: '10401', accountName: 'حساب‌های دریافتنی', description: 'تسویه مشتری کاوه', debit: 0, credit: 45_000_000 },
    ],
  };

  const withdrawalJournal: JournalEntry = {
    id: 'j-bank-withdrawal',
    docNumber: 'DOC-1404-5002',
    date: '1404/10/03',
    description: 'پرداخت به تامین‌کننده فولاد',
    accountCode: '30101',
    accountName: 'حساب‌های پرداختنی',
    voucherType: 'خزانه‌داری',
    debit: 25_000_000,
    credit: 25_000_000,
    status: 'قطعی',
    lineItems: [
      { accountCode: '30101', accountName: 'حساب‌های پرداختنی', description: 'تسویه بدهی', debit: 25_000_000, credit: 0 },
      { accountCode: '10202', accountName: 'بانک سامان', description: 'برداشت از حساب', debit: 0, credit: 25_000_000 },
    ],
  };

  const draftBankJournal: JournalEntry = {
    id: 'j-draft-bank',
    docNumber: 'DOC-1404-5003',
    date: '1404/10/04',
    description: 'پیش‌نویس واریز بانکی',
    accountCode: '10201',
    accountName: 'بانک ملت',
    voucherType: 'خزانه‌داری',
    debit: 18_000_000,
    credit: 18_000_000,
    status: 'پیش‌نویس',
    lineItems: [
      { accountCode: '10201', accountName: 'بانک ملت', description: 'واریز پیش‌نویس', debit: 18_000_000, credit: 0 },
      { accountCode: '10401', accountName: 'حساب‌های دریافتنی', description: 'بستانکار', debit: 0, credit: 18_000_000 },
    ],
  };

  const cashOnlyJournal: JournalEntry = {
    id: 'j-cash-only',
    docNumber: 'DOC-1404-5004',
    date: '1404/10/02',
    description: 'دریافت نقدی صندوق (غیربانکی)',
    accountCode: '10101',
    accountName: 'صندوق مرکزی',
    voucherType: 'خزانه‌داری',
    debit: 40_000_000,
    credit: 40_000_000,
    status: 'قطعی',
    lineItems: [
      { accountCode: '10101', accountName: 'صندوق مرکزی', description: 'دریافت نقدی', debit: 40_000_000, credit: 0 },
      { accountCode: '10401', accountName: 'دریافتنی', description: 'مشتری', debit: 0, credit: 40_000_000 },
    ],
  };

  const alreadySettledJournal: JournalEntry = {
    id: 'j-settled-bank',
    docNumber: 'DOC-1404-4999',
    date: '1404/10/01',
    description: 'سند قبلاً تطبیق‌خورده',
    accountCode: '10201',
    accountName: 'بانک ملت',
    voucherType: 'خزانه‌داری',
    debit: 12_000_000,
    credit: 12_000_000,
    status: 'قطعی',
    lineItems: [
      { accountCode: '10201', accountName: 'بانک ملت', description: 'واریز', debit: 12_000_000, credit: 0 },
      { accountCode: '10401', accountName: 'دریافتنی', description: 'مشتری', debit: 0, credit: 12_000_000 },
    ],
  };

  const cheques: ChequeItem[] = [
    {
      id: 'ch-open-rec',
      chequeNumber: 'CHK-881',
      sayadiId: '1404882910044112',
      party: 'نگین بافت',
      bank: 'بانک ملت',
      dueDate: '1404/10/05',
      amount: 33_000_000,
      type: 'دریافتنی',
      status: 'نزد صندوق',
    },
    {
      id: 'ch-settled',
      chequeNumber: 'CHK-882',
      sayadiId: '1404882910044113',
      party: 'پاس شده قدیمی',
      bank: 'بانک ملت',
      dueDate: '1404/10/05',
      amount: 33_000_000,
      type: 'دریافتنی',
      status: 'پاس شده',
    },
    {
      id: 'ch-wrong-dir',
      chequeNumber: 'CHK-883',
      sayadiId: '1404882910044114',
      party: 'چک پرداختنی هم‌مبلغ',
      bank: 'بانک ملت',
      dueDate: '1404/10/05',
      amount: 33_000_000,
      type: 'پرداختنی',
      status: 'در جریان',
    },
  ];

  const bankTxs: BankTransaction[] = [
    {
      id: 'bt-already-reconciled',
      bankName: 'بانک ملت',
      date: '1404/10/01',
      description: 'تراکنش تطبیق‌یافته قبلی',
      amount: 12_000_000,
      type: 'واریز',
      reconciled: true,
      matchedDocNumber: 'DOC-1404-4999',
    },
    {
      id: 'bt-deposit-40m',
      bankName: 'بانک ملت',
      date: '1404/10/02',
      description: 'واریز مشتری کاوه',
      amount: 40_000_000,
      type: 'واریز',
      reconciled: false,
    },
    {
      id: 'bt-deposit-45m-total-trap',
      bankName: 'بانک ملت',
      date: '1404/10/02',
      description: 'تراکنش ۴۵ میلیونی (نباید با جمع کل سند ۴۰ میلیونی مچ شود)',
      amount: 45_000_000,
      type: 'واریز',
      reconciled: false,
    },
    {
      id: 'bt-withdrawal-40m-wrong-dir',
      bankName: 'بانک ملت',
      date: '1404/10/02',
      description: 'برداشت ۴۰ میلیونی (جهت برعکس واریز)',
      amount: 40_000_000,
      type: 'برداشت',
      reconciled: false,
    },
    {
      id: 'bt-withdrawal-25m',
      bankName: 'بانک سامان',
      date: '1404/10/03',
      description: 'پرداخت به تامین‌کننده فولاد',
      amount: 25_000_000,
      type: 'برداشت',
      reconciled: false,
    },
    {
      id: 'bt-draft-trap-18m',
      bankName: 'بانک ملت',
      date: '1404/10/04',
      description: 'واریز پیش‌نویس',
      amount: 18_000_000,
      type: 'واریز',
      reconciled: false,
    },
    {
      id: 'bt-settled-doc-trap-12m',
      bankName: 'بانک ملت',
      date: '1404/10/01',
      description: 'تکرار مبلغ سند تسویه‌شده',
      amount: 12_000_000,
      type: 'واریز',
      reconciled: false,
    },
    {
      id: 'bt-cheque-33m',
      bankName: 'بانک ملت',
      date: '1404/10/05',
      description: 'وصول چک نگین بافت',
      amount: 33_000_000,
      type: 'واریز',
      reconciled: false,
    },
  ];

  const matches = matchBankTransactionsToLedger({
    bankTxs,
    journals: [
      compoundDepositJournal,
      withdrawalJournal,
      draftBankJournal,
      cashOnlyJournal,
      alreadySettledJournal,
    ],
    cheques,
  });

  // Already-reconciled tx stays empty
  assert.equal(matches['bt-already-reconciled'].bestMatch, null);
  assert.equal(matches['bt-already-reconciled'].candidates.length, 0);

  // 40M deposit matches 10201 line (40M), NOT 10101 cash voucher
  assert.equal(matches['bt-deposit-40m'].candidates.length, 1);
  assert.equal(matches['bt-deposit-40m'].bestMatch?.refCode, 'DOC-1404-5001');
  assert.equal(matches['bt-deposit-40m'].bestMatch?.amountIrr, 40_000_000);

  // 45M trap does NOT falsely match compound journal whose total debit is 45M (bank line is 40M)
  assert.equal(matches['bt-deposit-45m-total-trap'].bestMatch, null);

  // 40M withdrawal must NOT match 40M deposit voucher
  assert.equal(matches['bt-withdrawal-40m-wrong-dir'].bestMatch, null);

  // 25M withdrawal matches 10202 credit line (25M)
  assert.equal(matches['bt-withdrawal-25m'].bestMatch?.refCode, 'DOC-1404-5002');
  assert.equal(matches['bt-withdrawal-25m'].bestMatch?.amountIrr, 25_000_000);

  // Draft voucher and already-settled voucher are excluded
  assert.equal(matches['bt-draft-trap-18m'].bestMatch, null);
  assert.equal(matches['bt-settled-doc-trap-12m'].bestMatch, null);

  // Cheque matching excludes settled ('پاس شده') and opposite-direction ('پرداختنی') cheques
  assert.equal(matches['bt-cheque-33m'].candidates.length, 1);
  assert.equal(matches['bt-cheque-33m'].bestMatch?.refCode, 'CHK-881');
});

test('XLSX templates and multi-sheet auditor pack round-trip safely through read-excel-file & write-excel-file', async () => {
  const { filename: tplFilename, buffer: tplBuf } = await buildBulkImportTemplateXlsxBuffer('bank_txs');
  assert.ok(tplFilename.endsWith('.xlsx'));
  assert.ok(tplBuf.byteLength > 200);
  assert.equal(hasValidZipSignature(new Uint8Array(tplBuf.slice(0, 4))), true);

  const parsedTplRows = await parseSpreadsheetBufferOrText({
    filename: 'bank-template.xlsx',
    size: tplBuf.byteLength,
    readBuffer: async () => tplBuf,
    readText: async () => '',
  });
  assert.ok(parsedTplRows.length >= 2);
  assert.equal(parsedTplRows[0][0], 'تاریخ');

  const bankParsed = parseBankStatementRows(parsedTplRows);
  assert.equal(bankParsed.length, 2);
  assert.equal(bankParsed[0].type, 'واریز');
  assert.equal(bankParsed[1].type, 'برداشت');

  const packBuf = await buildAuditorPackXlsxBuffer({
    companyName: 'شرکت نمونه بیلیون حساب',
    fiscalYear: '۱۴۰۴',
    sheets: [
      {
        name: 'تراز آزمایشی',
        headers: ['کد حساب', 'نام حساب', 'مانده'],
        rows: [
          ['10201', 'بانک ملت', 40_000_000],
          ['70405', '=CMD|"/C calc"!A0', -150_000],
        ],
      },
    ],
  });
  assert.equal(hasValidZipSignature(new Uint8Array(packBuf.slice(0, 4))), true);

  const { readSheet } = await import('read-excel-file/universal-single-thread');
  const coverSheet = await readSheet(packBuf, 1);
  assert.equal(String(coverSheet[0][0]), 'بسته جامع حسابرسی و ممیزی مالی — بیلیون حساب');
  const ledgerSheet = await readSheet(packBuf, 2);
  assert.equal(String(ledgerSheet[1][0]), '10201');
  // Formula-like text exported from user strings was escaped before saving
  assert.ok(String(ledgerSheet[2][1]).startsWith("'=CMD"));
  assert.equal(Number(ledgerSheet[2][2]), -150_000);
});

test('spreadsheet upload validator rejects legacy .xls, fake ZIPs, empty/oversized payloads, and malicious CSV rows', async () => {
  await assert.rejects(
    () =>
      parseSpreadsheetBufferOrText({
        filename: 'empty.csv',
        size: 0,
        readBuffer: async () => new ArrayBuffer(0),
        readText: async () => '',
      }),
    /خالی/
  );

  await assert.rejects(
    () =>
      parseSpreadsheetBufferOrText({
        filename: 'huge.xlsx',
        size: MAX_SPREADSHEET_FILE_BYTES + 1,
        readBuffer: async () => new ArrayBuffer(10),
        readText: async () => '',
      }),
    /۵ مگابایت/
  );

  await assert.rejects(
    () =>
      parseSpreadsheetBufferOrText({
        filename: 'holoo-old.xls',
        size: 128,
        readBuffer: async () => new ArrayBuffer(128),
        readText: async () => '',
      }),
    /\.xls پشتیبانی نمی‌شود/
  );

  await assert.rejects(
    () =>
      parseSpreadsheetBufferOrText({
        filename: 'malware.exe',
        size: 128,
        readBuffer: async () => new ArrayBuffer(128),
        readText: async () => '',
      }),
    /فرمت فایل نامعتبر/
  );

  const fakeXlsxBytes = new TextEncoder().encode('<html>not-a-zip</html>').buffer;
  await assert.rejects(
    () =>
      parseSpreadsheetBufferOrText({
        filename: 'forged.xlsx',
        size: fakeXlsxBytes.byteLength,
        readBuffer: async () => fakeXlsxBytes,
        readText: async () => '',
      }),
    /امضای باینری فایل \.xlsx معتبر نیست/
  );

  await assert.rejects(
    () =>
      parseSpreadsheetBufferOrText({
        filename: 'binary.csv',
        size: 64,
        readBuffer: async () => new ArrayBuffer(64),
        readText: async () => 'col1,col2\u0000\n1,2',
      }),
    /باینری نامعتبر/
  );

  // Row limit enforcement
  const tooManyRows = Array.from({ length: MAX_SPREADSHEET_ROWS + 5 }, (_, i) => `k${i},${i}`).join('\n');
  assert.throws(() => parseDelimitedTextRows(tooManyRows), /بیش از سقف مجاز/);

  // Formula & prototype pollution neutralization while preserving negative numbers and +98 phone numbers
  assert.equal(sanitizeImportedSpreadsheetCell('__proto__'), 'field');
  assert.equal(sanitizeImportedSpreadsheetCell('constructor'), 'field');
  assert.equal(sanitizeImportedSpreadsheetCell('prototype'), 'field');
  assert.equal(sanitizeImportedSpreadsheetCell('=HYPERLINK("http://evil")'), 'HYPERLINK("http://evil")');
  assert.equal(sanitizeImportedSpreadsheetCell('+cmd|" /C calc"!A0'), 'cmd|" /C calc"!A0');
  assert.equal(sanitizeImportedSpreadsheetCell('-120000000'), '-120000000');
  assert.equal(sanitizeImportedSpreadsheetCell('+989123456789'), '+989123456789');
});
