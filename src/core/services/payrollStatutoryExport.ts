import { calculateIranPayrollItem, resolvePayrollStatutoryTable } from './enterpriseEngines';
import type { PayrollStatutoryTable } from '../domain/accountingCore';
import type { EmployeeRecord } from '../domain/types';

export interface PayrollValidationIssue {
  severity: 'error' | 'warning';
  employeeId: string;
  personnelCode: string;
  fullName: string;
  field: string;
  message: string;
}

export interface PayrollStatutoryTotals {
  employeeCount: number;
  grossPayIrr: number;
  employeeInsuranceIrr: number;
  employerInsuranceIrr: number;
  totalInsuranceIrr: number;
  incomeTaxIrr: number;
  netPayIrr: number;
}

export interface TaminDskExportResult {
  filename: string;
  workshopFilename: string;
  workersFilename: string;
  workshopContent: string;
  workersContent: string;
  combinedContent: string;
  totals: PayrollStatutoryTotals;
  issues: PayrollValidationIssue[];
  blockingErrors: number;
}

export interface TtmsTaxExportResult {
  filename: string;
  content: string;
  totals: PayrollStatutoryTotals;
  issues: PayrollValidationIssue[];
  blockingErrors: number;
}

function normalizeAsciiDigits(input: string): string {
  return String(input ?? '')
    .replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)))
    .replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
    .replace(/\D/g, '');
}

function csvSafeCell(value: string | number): string {
  const raw = String(value ?? '').replace(/[\r\n]+/g, ' ').trim();
  const neutralized = /^[=+\-@]/.test(raw) && !/^-?\d+(\.\d+)?$/.test(raw) ? `'${raw}` : raw;
  return `"${neutralized.replace(/"/g, '""')}"`;
}

/**
 * Standard Iranian 10-digit National ID check-digit validator (Mod-11).
 */
export function validateIranNationalId(raw: string): boolean {
  const digits = normalizeAsciiDigits(raw);
  if (digits.length !== 10) return false;
  if (/^(\d)\1{9}$/.test(digits)) return false;
  const check = Number(digits[9]);
  let sum = 0;
  for (let i = 0; i < 9; i++) {
    sum += Number(digits[i]) * (10 - i);
  }
  const rem = sum % 11;
  return (rem < 2 && check === rem) || (rem >= 2 && check === 11 - rem);
}

export function validateEmployeeStatutoryFields(
  employees: EmployeeRecord[]
): PayrollValidationIssue[] {
  const issues: PayrollValidationIssue[] = [];
  const activeEmps = employees.filter((e) => e.active !== false);
  const seenNationalIds = new Map<string, string>();

  for (const emp of activeEmps) {
    const cleanName = emp.fullName.trim();
    if (!cleanName) {
      issues.push({
        severity: 'error',
        employeeId: emp.id,
        personnelCode: emp.personnelCode,
        fullName: 'بدون نام',
        field: 'fullName',
        message: 'نام و نام خانوادگی پرسنل ثبت نشده است.',
      });
    }

    const nid = normalizeAsciiDigits(emp.nationalId);
    if (nid.length !== 10) {
      issues.push({
        severity: 'error',
        employeeId: emp.id,
        personnelCode: emp.personnelCode,
        fullName: cleanName || emp.personnelCode,
        field: 'nationalId',
        message: 'کد ملی باید دقیقاً ۱۰ رقم باشد.',
      });
    } else if (!validateIranNationalId(nid)) {
      issues.push({
        severity: 'error',
        employeeId: emp.id,
        personnelCode: emp.personnelCode,
        fullName: cleanName || emp.personnelCode,
        field: 'nationalId',
        message: `کد ملی ${nid} از نظر رقم کنترل نامعتبر است.`,
      });
    } else if (seenNationalIds.has(nid)) {
      issues.push({
        severity: 'error',
        employeeId: emp.id,
        personnelCode: emp.personnelCode,
        fullName: cleanName || emp.personnelCode,
        field: 'nationalId',
        message: `کد ملی تکراری با پرسنل ${seenNationalIds.get(nid)}.`,
      });
    } else {
      seenNationalIds.set(nid, emp.personnelCode);
    }

    if (!Number.isFinite(emp.baseMonthlySalaryIrr) || emp.baseMonthlySalaryIrr <= 0) {
      issues.push({
        severity: 'error',
        employeeId: emp.id,
        personnelCode: emp.personnelCode,
        fullName: cleanName || emp.personnelCode,
        field: 'baseMonthlySalaryIrr',
        message: 'حقوق پایه ماهانه باید بزرگ‌تر از صفر باشد.',
      });
    }

    if (!emp.personnelCode.trim()) {
      issues.push({
        severity: 'warning',
        employeeId: emp.id,
        personnelCode: '-',
        fullName: cleanName,
        field: 'personnelCode',
        message: 'کد پرسنلی خالی است؛ برای تطبیق بهتر با فایل‌های رسمی تکمیل شود.',
      });
    }

    if ((emp.absenceDays ?? 0) > 30) {
      issues.push({
        severity: 'error',
        employeeId: emp.id,
        personnelCode: emp.personnelCode,
        fullName: cleanName,
        field: 'absenceDays',
        message: 'تعداد روز غیبت نمی‌تواند بیشتر از ۳۰ روز باشد.',
      });
    }
  }

  return issues;
}

function summarizeTotals(
  employees: EmployeeRecord[],
  statutoryYear?: number,
  statutoryTable?: PayrollStatutoryTable
): PayrollStatutoryTotals {
  let grossPayIrr = 0;
  let employeeInsuranceIrr = 0;
  let employerInsuranceIrr = 0;
  let incomeTaxIrr = 0;
  let netPayIrr = 0;

  for (const emp of employees) {
    const c = calculateIranPayrollItem(emp, { statutoryYear, statutoryTable });
    grossPayIrr += c.grossPayIrr;
    employeeInsuranceIrr += c.employeeInsuranceIrr;
    employerInsuranceIrr += c.employerInsuranceIrr;
    incomeTaxIrr += c.incomeTaxIrr;
    netPayIrr += c.netPayIrr;
  }

  return {
    employeeCount: employees.length,
    grossPayIrr,
    employeeInsuranceIrr,
    employerInsuranceIrr,
    totalInsuranceIrr: employeeInsuranceIrr + employerInsuranceIrr,
    incomeTaxIrr,
    netPayIrr,
  };
}

/**
 * Generates Iranian Social Security (Tamin Ejtemaei) DSK-style SUMMARY CSV exports
 * (خلاصه — نه دیسکت باینری/ثابت DBF رسمی پرتال).
 */
export function buildTaminDskExport(params: {
  companyName: string;
  workshopCode: string;
  employerName: string;
  periodYear: number;
  periodMonth: number;
  employees: EmployeeRecord[];
  workDaysDefault?: number;
  statutoryYear?: number;
  statutoryTable?: PayrollStatutoryTable;
}): TaminDskExportResult {
  const activeEmps = params.employees.filter((e) => e.active !== false);
  const issues = validateEmployeeStatutoryFields(activeEmps);
  const workshopClean = normalizeAsciiDigits(params.workshopCode);
  const statutoryYear = params.statutoryYear ?? params.periodYear;

  if (workshopClean.length < 8) {
    issues.unshift({
      severity: 'error',
      employeeId: '_workshop',
      personnelCode: '-',
      fullName: params.companyName,
      field: 'workshopCode',
      message: 'کد کارگاه بیمه تأمین اجتماعی باید حداقل ۸ رقم (استاندارد ۱۰ رقم) باشد.',
    });
  }

  const totals = summarizeTotals(activeEmps, statutoryYear, params.statutoryTable);
  const workDaysDefault = Math.min(31, Math.max(1, Math.round(params.workDaysDefault ?? 30)));
  const mm = String(Math.min(12, Math.max(1, Math.round(params.periodMonth)))).padStart(2, '0');
  const yy = String(Math.round(params.periodYear)).slice(-2);

  const workshopHeaders = [
    'DSK_ID',
    'DSK_NAME',
    'DSK_FARM',
    'DSK_YY',
    'DSK_MM',
    'DSK_NUM',
    'DSK_TOTI',
    'DSK_BIME',
    'DSK_TKOSO',
    'DSK_TJOB',
  ];
  const workshopRow = [
    workshopClean.padStart(10, '0'),
    params.companyName,
    params.employerName || params.companyName,
    yy,
    mm,
    totals.employeeCount,
    totals.grossPayIrr,
    totals.employeeInsuranceIrr,
    totals.employerInsuranceIrr,
    totals.totalInsuranceIrr,
  ];
  const workshopContent =
    '\uFEFF' +
    [
      '# خلاصه کارگاه تأمین اجتماعی (DSKWOR00 Summary CSV — پیش از بارگذاری در سامانه رسمی تطبیق شود)',
      workshopHeaders.map(csvSafeCell).join(','),
      workshopRow.map(csvSafeCell).join(','),
    ].join('\r\n');

  const workerHeaders = [
    'DSK_ID',
    'DSW_YY',
    'DSW_MM',
    'PER_CODE',
    'DSW_NATCOD',
    'DSW_FNAME',
    'DSW_JOB',
    'DSW_DD',
    'DSW_ROOZ',
    'DSW_MAH',
    'DSW_MAZ',
    'DSW_MASH',
    'DSW_BIME7',
    'DSW_BIME23',
    'DSW_TOTAL30',
  ];
  const workerRows = activeEmps.map((emp) => {
    const calc = calculateIranPayrollItem(emp, {
      statutoryYear,
      statutoryTable: params.statutoryTable,
    });
    const dd = Math.max(0, workDaysDefault - Math.round(emp.absenceDays ?? 0));
    const dailyWage = Math.round(emp.baseMonthlySalaryIrr / workDaysDefault);
    const benefits =
      (emp.housingAllowanceIrr || 0) + (emp.groceryBonusIrr || 0) + (emp.otherBenefitsIrr || 0);
    return [
      workshopClean.padStart(10, '0'),
      yy,
      mm,
      emp.personnelCode,
      normalizeAsciiDigits(emp.nationalId),
      emp.fullName,
      emp.roleTitle,
      dd,
      dailyWage,
      emp.baseMonthlySalaryIrr,
      benefits,
      calc.insurableEarningsIrr,
      calc.employeeInsuranceIrr,
      calc.employerInsuranceIrr,
      calc.employeeInsuranceIrr + calc.employerInsuranceIrr,
    ];
  });

  const workersContent =
    '\uFEFF' +
    [
      '# خلاصه لیست بیمه کارکنان (DSKKAR00 Summary CSV — غیررسمی برای کنترل و ورود داده)',
      workerHeaders.map(csvSafeCell).join(','),
      ...workerRows.map((r) => r.map(csvSafeCell).join(',')),
    ].join('\r\n');

  const combinedContent =
    '\uFEFF' +
    [
      '# DSKWOR00 — خلاصه مشخصات کارگاه تأمین اجتماعی (Summary CSV)',
      workshopHeaders.map(csvSafeCell).join(','),
      workshopRow.map(csvSafeCell).join(','),
      '',
      '# DSKKAR00 — خلاصه لیست بیمه کارکنان (Summary CSV)',
      workerHeaders.map(csvSafeCell).join(','),
      ...workerRows.map((r) => r.map(csvSafeCell).join(',')),
    ].join('\r\n');

  const stamp = `${params.periodYear}-${mm}`;
  return {
    filename: `DSK_${stamp}_SUMMARY_COMBINED.csv`,
    workshopFilename: `DSKWOR00_${stamp}_SUMMARY.csv`,
    workersFilename: `DSKKAR00_${stamp}_SUMMARY.csv`,
    workshopContent,
    workersContent,
    combinedContent,
    totals,
    issues,
    blockingErrors: issues.filter((i) => i.severity === 'error').length,
  };
}

/**
 * Generates Iranian Tax Organization Salary Tax (TTMS) SUMMARY CSV export
 * (خلاصه — برای کنترل مالیات حقوق ماهانه، نه فایل رسمی XML/DBF پرتال سازمان امور مالیاتی).
 */
export function buildTtmsSalaryTaxExport(params: {
  companyName: string;
  nationalId: string;
  periodYear: number;
  periodMonth: number;
  employees: EmployeeRecord[];
  statutoryYear?: number;
  statutoryTable?: PayrollStatutoryTable;
}): TtmsTaxExportResult {
  const activeEmps = params.employees.filter((e) => e.active !== false);
  const issues = validateEmployeeStatutoryFields(activeEmps);
  const statutoryYear = params.statutoryYear ?? params.periodYear;
  const effectiveTable = resolvePayrollStatutoryTable(statutoryYear, params.statutoryTable);
  const totals = summarizeTotals(activeEmps, statutoryYear, effectiveTable);
  const mm = String(Math.min(12, Math.max(1, Math.round(params.periodMonth)))).padStart(2, '0');
  const empInsPct = Math.round(effectiveTable.employeeInsuranceRate * 1000) / 10;

  const headers = [
    'نام شرکت',
    'شناسه ملی کارفرما',
    'سال مالی',
    'ماه',
    'کد پرسنلی',
    'کد ملی کارمند',
    'نام و نام خانوادگی',
    'واحد سازمانی',
    'سمت',
    'حقوق پایه ماهانه (ریال)',
    'مزایا و مسکن و بن (ریال)',
    'جمع ناخالص (ریال)',
    `حق بیمه سهم کارمند ${empInsPct}٪ (ریال)`,
    'مالیات حقوق ماهانه (ریال)',
    'خالص پرداختی (ریال)',
  ];

  const rows = activeEmps.map((emp) => {
    const calc = calculateIranPayrollItem(emp, {
      statutoryYear,
      statutoryTable: effectiveTable,
    });
    const benefits =
      (emp.housingAllowanceIrr || 0) + (emp.groceryBonusIrr || 0) + (emp.otherBenefitsIrr || 0);
    return [
      params.companyName,
      normalizeAsciiDigits(params.nationalId),
      params.periodYear,
      mm,
      emp.personnelCode,
      normalizeAsciiDigits(emp.nationalId),
      emp.fullName,
      emp.department,
      emp.roleTitle,
      emp.baseMonthlySalaryIrr,
      benefits,
      calc.grossPayIrr,
      calc.employeeInsuranceIrr,
      calc.incomeTaxIrr,
      calc.netPayIrr,
    ];
  });

  const content =
    '\uFEFF' +
    [
      '# خلاصه مالیات حقوق ماهانه (TTMS Summary CSV — صرفاً جهت کنترل داخلی)',
      headers.map(csvSafeCell).join(','),
      ...rows.map((r) => r.map(csvSafeCell).join(',')),
    ].join('\r\n');

  return {
    filename: `TTMS_SALARY_TAX_${params.periodYear}-${mm}_SUMMARY.csv`,
    content,
    totals,
    issues,
    blockingErrors: issues.filter((i) => i.severity === 'error').length,
  };
}
