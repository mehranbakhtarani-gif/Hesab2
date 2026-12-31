import { AccountNode, AutoAccountMapping, JournalEntry } from './types';
import { normalizeDigitsToAscii } from './accountingData';

/* ============================================================================
 * SHARED ACCOUNTING PRIMITIVES (Pure TS, zero UI / zero circular imports)
 * ============================================================================ */

export const MAX_ROUNDING_TOLERANCE_IRR = 10;

export function normalizeShamsiDatePadded(dateStr: string): string {
  const norm = normalizeDigitsToAscii(dateStr || '').trim().replace(/-/g, '/');
  const m = norm.match(/^(\d{4})\/(\d{1,2})\/(\d{1,2})$/);
  if (!m) return norm;
  const year = m[1];
  const month = m[2].padStart(2, '0');
  const day = m[3].padStart(2, '0');
  return `${year}/${month}/${day}`;
}

export function isValidShamsiDate(dateStr: string): boolean {
  const padded = normalizeShamsiDatePadded(dateStr);
  const m = padded.match(/^(\d{4})\/(\d{2})\/(\d{2})$/);
  if (!m) return false;
  const year = Number(m[1]);
  const month = Number(m[2]);
  const day = Number(m[3]);
  if (year < 1300 || year > 1500) return false;
  if (month < 1 || month > 12) return false;
  if (day < 1) return false;
  if (month <= 6) return day <= 31;
  if (month <= 11) return day <= 30;
  return day <= (isShamsiLeapYear(year) ? 30 : 29);
}

export function isShamsiLeapYear(year: number): boolean {
  // Standard Birashk 33-year solar Hijri cycle check (accurate across 1300-1500)
  const mod = ((year % 33) + 33) % 33;
  return [1, 5, 9, 13, 17, 22, 26, 30].includes(mod);
}

export function getShamsiMonthDays(year: number, month: number): number {
  if (month >= 1 && month <= 6) return 31;
  if (month >= 7 && month <= 11) return 30;
  return isShamsiLeapYear(year) ? 30 : 29;
}

export function normalizeFiscalYearCode(fiscalYearRaw?: string): string {
  const digits = normalizeDigitsToAscii(fiscalYearRaw || '').replace(/\D/g, '');
  const m = digits.match(/(\d{4})/);
  if (m) {
    const y = Number(m[1]);
    if (y >= 1300 && y <= 1500) return String(y);
  }
  return '1404';
}

export function getNextFiscalYearCode(fiscalYearRaw?: string): string {
  const yr = Number(normalizeFiscalYearCode(fiscalYearRaw));
  return String(yr + 1);
}

export function getFiscalYearDateBounds(fiscalYearRaw?: string): {
  year: string;
  startDate: string;
  endDate: string;
} {
  const year = normalizeFiscalYearCode(fiscalYearRaw);
  const yrNum = Number(year);
  return {
    year,
    startDate: `${year}/01/01`,
    endDate: `${year}/12/${isShamsiLeapYear(yrNum) ? '30' : '29'}`,
  };
}

export function isDateInFiscalYear(dateStr: string, fiscalYearRaw?: string): boolean {
  if (!fiscalYearRaw || !fiscalYearRaw.trim()) return true;
  const normDate = normalizeShamsiDatePadded(dateStr || '');
  const m = normDate.match(/^(\d{4})\/\d{2}\/\d{2}$/);
  if (!m) return false;
  return m[1] === normalizeFiscalYearCode(fiscalYearRaw);
}

export function getFiscalYearEndDate(fiscalYearRaw: string): string {
  const year = Number(normalizeFiscalYearCode(fiscalYearRaw));
  return `${year}/12/${isShamsiLeapYear(year) ? '30' : '29'}`;
}

export function getNextFiscalYearStartDate(nextFiscalYearRaw: string): string {
  const y = parseInt(normalizeDigitsToAscii(nextFiscalYearRaw || '').replace(/\D/g, ''), 10);
  const year = Number.isFinite(y) && y >= 1300 ? y : 1405;
  return `${year}/01/01`;
}

export function isShamsiDateLocked(dateShamsi: string, lockedUntilShamsi?: string): boolean {
  if (!lockedUntilShamsi || !lockedUntilShamsi.trim()) return false;
  const d = normalizeShamsiDatePadded(dateShamsi);
  const lock = normalizeShamsiDatePadded(lockedUntilShamsi);
  if (!/^\d{4}\/\d{2}\/\d{2}$/.test(d) || !/^\d{4}\/\d{2}\/\d{2}$/.test(lock)) {
    return false;
  }
  return d <= lock;
}

export function isDateInLockedPeriod(dateShamsi: string, lockedUntilShamsi?: string): boolean {
  return isShamsiDateLocked(dateShamsi, lockedUntilShamsi);
}

export function assertValidShamsiDate(dateShamsi: string, contextLabel = 'سند'): string {
  const norm = normalizeShamsiDatePadded(dateShamsi);
  if (!isValidShamsiDate(norm)) {
    throw new Error(`تاریخ ${contextLabel} (${dateShamsi || 'خالی'}) از نظر تقویم شمسی معتبر نیست.`);
  }
  return norm;
}

export function assertPeriodUnlocked(
  dateShamsi: string,
  lockedUntilShamsi?: string,
  contextLabel = 'سند'
): void {
  if (isShamsiDateLocked(dateShamsi, lockedUntilShamsi)) {
    throw new Error(
      `دوره مالی تا تاریخ ${lockedUntilShamsi} قفل است و امکان ثبت یا ویرایش ${contextLabel} در تاریخ ${dateShamsi} وجود ندارد.`
    );
  }
}

export function parseShamsiParts(dateStr: string): { year: number; month: number; day: number } {
  const norm = normalizeShamsiDatePadded(dateStr);
  const [y, m, d] = norm.split('/').map((n) => parseInt(n, 10));
  return {
    year: Number.isFinite(y) && y > 1300 ? y : 1404,
    month: Number.isFinite(m) && m >= 1 && m <= 12 ? m : 9,
    day: Number.isFinite(d) && d >= 1 && d <= 31 ? d : 1,
  };
}

/**
 * Returns Persian weekday index for a Shamsi date: Saturday=0, Sunday=1, ..., Friday=6.
 */
export function getShamsiWeekdayIndex(dateStr: string): number {
  const { year: jy, month: jm, day: jd } = parseShamsiParts(dateStr);
  let gy = jy <= 979 ? 621 : 1600;
  const ry = jy <= 979 ? jy : jy - 979;
  let days =
    365 * ry +
    Math.floor(ry / 33) * 8 +
    Math.floor(((ry % 33) + 3) / 4) +
    78 +
    jd +
    (jm < 7 ? (jm - 1) * 31 : (jm - 7) * 30 + 186);
  gy += 400 * Math.floor(days / 146097);
  days %= 146097;
  if (days > 36524) {
    gy += 100 * Math.floor(--days / 36524);
    days %= 36524;
    if (days >= 365) days++;
  }
  gy += 4 * Math.floor(days / 1461);
  days %= 1461;
  if (days > 365) {
    gy += Math.floor((days - 1) / 365);
    days = (days - 1) % 365;
  }
  let gd = days + 1;
  const isLeap = (gy % 4 === 0 && gy % 100 !== 0) || gy % 400 === 0;
  const monthDays = [0, 31, isLeap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  let gm = 0;
  for (; gm < 13 && gd > monthDays[gm]; gm++) gd -= monthDays[gm];
  const jsDay = new Date(Date.UTC(gy, gm - 1, gd)).getUTCDay(); // 0=Sun..6=Sat
  return (jsDay + 1) % 7; // 0=Sat..6=Fri
}

export function normalizeBalancedLines(
  lines: NonNullable<JournalEntry['lineItems']>,
  options?: { maxRoundingTolerance?: number }
): { lines: NonNullable<JournalEntry['lineItems']>; total: number } {
  const tolerance = options?.maxRoundingTolerance ?? MAX_ROUNDING_TOLERANCE_IRR;

  for (const raw of lines) {
    const rawDr = Number(raw.debit) || 0;
    const rawCr = Number(raw.credit) || 0;
    if (rawDr < 0 || rawCr < 0) {
      throw new Error(
        `مبلغ منفی در ردیف سند حسابداری مجاز نیست (حساب ${raw.accountCode}).`
      );
    }
    if (rawDr > 0 && rawCr > 0) {
      throw new Error(
        `یک ردیف سند حسابداری نمی‌تواند هم‌زمان بدهکار و بستانکار باشد (حساب ${raw.accountCode}).`
      );
    }
  }

  const clean = lines
    .filter((l) => (Number(l.debit) || 0) > 0 || (Number(l.credit) || 0) > 0)
    .map((l) => ({
      ...l,
      debit: Math.round(Number(l.debit) || 0),
      credit: Math.round(Number(l.credit) || 0),
    }));

  if (clean.length === 0) {
    return { lines: [], total: 0 };
  }

  const sumDr = clean.reduce((s, l) => s + l.debit, 0);
  const sumCr = clean.reduce((s, l) => s + l.credit, 0);
  const diff = sumDr - sumCr;

  if (diff !== 0) {
    if (Math.abs(diff) <= tolerance) {
      // Correct tiny rounding differences cleanly on the first opposing line
      const targetIdx = clean.findIndex((l) => (diff > 0 ? l.credit > 0 : l.debit > 0));
      if (targetIdx >= 0) {
        if (diff > 0) {
          clean[targetIdx].credit += diff;
        } else {
          clean[targetIdx].debit += Math.abs(diff);
        }
      } else {
        throw new Error(
          `سند حسابداری نامتوازن است (جمع بدهکار: ${sumDr.toLocaleString('en-US')}، جمع بستانکار: ${sumCr.toLocaleString('en-US')}) و ردیف مقابل برای تعدیل گردکردن وجود ندارد.`
        );
      }
    } else {
      throw new Error(
        `سند حسابداری نامتوازن است و امکان ثبت در دفتر کل وجود ندارد. جمع بدهکار: ${sumDr.toLocaleString('en-US')} ریال، جمع بستانکار: ${sumCr.toLocaleString('en-US')} ریال، اختلاف: ${Math.abs(diff).toLocaleString('en-US')} ریال.`
      );
    }
  }

  const finalDr = clean.reduce((s, l) => s + l.debit, 0);
  const finalCr = clean.reduce((s, l) => s + l.credit, 0);
  if (finalDr !== finalCr) {
    throw new Error(
      `خطای بحرانی توازن سند پس از نرمال‌سازی (بد: ${finalDr.toLocaleString('en-US')}، بس: ${finalCr.toLocaleString('en-US')}).`
    );
  }

  return {
    lines: clean,
    total: finalDr,
  };
}

export interface JournalValidationResult {
  valid: boolean;
  errors: string[];
  totalDebit: number;
  totalCredit: number;
}

export function validateJournalForPosting(params: {
  entry: JournalEntry;
  accounts?: AccountNode[];
  lockedPeriodUntilShamsi?: string;
  requirePartyDimensions?: boolean;
  allowDrafts?: boolean;
}): JournalValidationResult {
  const {
    entry,
    accounts,
    lockedPeriodUntilShamsi,
    requirePartyDimensions = false,
  } = params;
  const errors: string[] = [];

  if (!isValidShamsiDate(entry.date)) {
    errors.push(`تاریخ سند (${entry.date || 'خالی'}) معتبر نیست.`);
  } else if (isShamsiDateLocked(entry.date, lockedPeriodUntilShamsi)) {
    errors.push(
      `دوره مالی تا تاریخ ${lockedPeriodUntilShamsi} قفل است و امکان ثبت/ویرایش سند در تاریخ ${entry.date} وجود ندارد.`
    );
  }

  const lines = entry.lineItems ?? [];
  let totalDebit = 0;
  let totalCredit = 0;

  if (lines.length === 0) {
    errors.push('سند حسابداری فاقد ردیف‌های آرتیکل (بدهکار/بستانکار) است.');
    totalDebit = Math.round(entry.debit || 0);
    totalCredit = Math.round(entry.credit || 0);
  } else {
    const accountMap =
      accounts && accounts.length > 0
        ? new Map(accounts.map((a) => [normalizeDigitsToAscii(a.code).trim(), a]))
        : null;

    for (let i = 0; i < lines.length; i += 1) {
      const line = lines[i];
      const code = normalizeDigitsToAscii(line.accountCode || '').trim();
      const dr = Math.round(Number(line.debit) || 0);
      const cr = Math.round(Number(line.credit) || 0);

      if (!code) {
        errors.push(`ردیف ${i + 1}: کد حساب خالی است.`);
        continue;
      }
      if (dr < 0 || cr < 0) {
        errors.push(`ردیف ${i + 1} (${code}): مبلغ منفی مجاز نیست.`);
      }
      if (dr > 0 && cr > 0) {
        errors.push(`ردیف ${i + 1} (${code}): نمی‌تواند هم‌زمان بدهکار و بستانکار باشد.`);
      }
      if (dr === 0 && cr === 0) {
        errors.push(`ردیف ${i + 1} (${code}): مبلغ بدهکار و بستانکار هر دو صفر است.`);
      }

      totalDebit += dr;
      totalCredit += cr;

      if (accountMap) {
        const node = accountMap.get(code);
        if (!node) {
          errors.push(`ردیف ${i + 1}: کد حساب «${code}» در سرفصل حساب‌ها (کدینگ) وجود ندارد.`);
        } else if (
          requirePartyDimensions &&
          node.requiresParty &&
          !(line.partyName || entry.partyName || '').trim()
        ) {
          errors.push(
            `ردیف ${i + 1}: برای حساب «${code} - ${node.title}» انتخاب طرف‌حساب (تفصیلی) الزامی است.`
          );
        }
      }
    }

    if (totalDebit <= 0) {
      errors.push('مبلغ کل سند باید بزرگ‌تر از صفر باشد.');
    }
    if (totalDebit !== totalCredit) {
      errors.push(
        `ردیف‌های سند نامتوازن هستند (جمع بدهکار: ${totalDebit.toLocaleString('en-US')}، جمع بستانکار: ${totalCredit.toLocaleString('en-US')}، اختلاف: ${Math.abs(totalDebit - totalCredit).toLocaleString('en-US')} ریال).`
      );
    }
  }

  return {
    valid: errors.length === 0,
    errors,
    totalDebit,
    totalCredit,
  };
}

export function assertBalancedJournal(entry: JournalEntry): void {
  const res = validateJournalForPosting({ entry });
  if (!res.valid) {
    throw new Error(res.errors.join(' | '));
  }
}

// Default/seed account codes only — runtime builders resolve via resolveAccountCode() so user mappings override these.
export const DEFAULT_AUTO_ACCOUNT_MAPPING: Required<AutoAccountMapping> = {
  cash: '10101',
  pettyCash: '10102',
  bank: '10201',
  pos: '10202',
  chequeReceivable: '10301',
  chequeInTransit: '10302',
  chequePayable: '30201',
  guaranteeCheque: '10303',
  ar: '10401',
  ap: '30101',
  inventory: '10501',
  rawMaterialsInventory: '10503',
  finishedGoodsInventory: '10504',
  fixedAssets: '20101',
  accumulatedDepreciation: '20199',
  revaluationSurplus: '50103',
  assetDisposalGain: '60208',
  assetDisposalLoss: '70408',
  vatSale: '30401',
  vatPurchase: '10405',
  revenue: '60101',
  salesReturn: '60102',
  cogs: '70101',
  wasteExpense: '70204',
  freightExpense: '70205',
  landedCostClearing: '30102',
  payrollExpense: '70301',
  payrollPayable: '30501',
  socialInsurancePayable: '30502',
  salaryTaxPayable: '30503',
  employeeLoans: '10403',
  depreciationExpense: '70402',
  bankFeeExpense: '70405',
  retainedEarnings: '50102',
  capital: '50101',
  openingEquity: '50101',
  discountFeeExpense: '70406',
  fxGain: '60210',
  fxLoss: '70410',
  loansPayable: '30301',
  interestExpense: '70405',
  generalExpense: '70401',
  commissionExpense: '70403',
  subcontractExpense: '70203',
  otherOperatingIncome: '60209',
  contractRetentionReceivable: '10407',
  contractInsuranceReceivable: '10406',
  contractPrepayment: '30601',
  contractServiceRevenue: '60103',
  consignmentCommissionExpense: '70206',
  consignmentCogs: '70102',
  consignmentCommissionIncome: '60204',
  inventoryShortageExpense: '70204',
  inventorySurplusIncome: '60209',
  productionFinishedGoods: '10504',
  wipInventory: '10505',
  overheadAbsorbed: '70299',
};

export function resolveAccountCode(
  key: keyof AutoAccountMapping,
  customMapping?: AutoAccountMapping
): string {
  return (customMapping?.[key] || DEFAULT_AUTO_ACCOUNT_MAPPING[key]).trim();
}

export function getAccountTitleFromChart(
  code: string,
  fallbackTitle: string,
  accounts?: AccountNode[]
): string {
  if (!accounts || accounts.length === 0) return fallbackTitle;
  const norm = normalizeDigitsToAscii(code).trim();
  const match = accounts.find((a) => normalizeDigitsToAscii(a.code).trim() === norm);
  return match?.title || fallbackTitle;
}
