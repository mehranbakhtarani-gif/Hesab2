import {
  getTodayShamsi,
  normalizeDigitsToAscii,
  normalizeFuzzyText,
  toPersianDigits,
} from '../domain/accountingData';
import {
  assertPeriodUnlocked,
  assertValidShamsiDate,
  getAccountTitleFromChart,
  getShamsiMonthDays,
  isShamsiDateLocked,
  isShamsiLeapYear,
  normalizeShamsiDatePadded,
  parseShamsiParts,
  resolveAccountCode,
} from '../domain/accountingPrimitives';
import type {
  AccountNode,
  AutoAccountMapping,
  CashAccountKind,
  CashAccountRecord,
  ChequeItem,
  InventoryItem,
  InvoiceItem,
  InvoiceRecord,
  JournalEntry,
  PartyRecord,
} from '../domain/types';

/* ============================================================================
 * 1. MULTI-BANK, CASHBOX, POS & PETTY CASH REGISTRY
 * ============================================================================ */

export const CASH_ACCOUNT_KIND_LABELS: Record<CashAccountKind, string> = {
  cashbox: 'صندوق نقدی',
  bank: 'حساب بانکی',
  pos: 'دستگاه کارت‌خوان (POS)',
  petty_cash: 'تنخواه‌گردان',
};

export const DEFAULT_CASH_ACCOUNTS: CashAccountRecord[] = [
  {
    id: 'ca-cash-main',
    code: '10101',
    title: 'صندوق مرکزی فروشگاه',
    kind: 'cashbox',
    openingBalanceIrr: 85_000_000,
    active: true,
  },
  {
    id: 'ca-bank-mellat',
    code: '10201',
    title: 'بانک ملت — جاری اصلی',
    kind: 'bank',
    bankName: 'ملت',
    accountNumber: '1234567890',
    sheba: 'IR120120000000001234567890',
    openingBalanceIrr: 420_000_000,
    active: true,
  },
  {
    id: 'ca-pos-shop',
    code: '10202',
    title: 'کارت‌خوان پیشخوان (بانک صادرات)',
    kind: 'pos',
    bankName: 'صادرات',
    terminalId: 'POS-904128',
    openingBalanceIrr: 0,
    active: true,
  },
  {
    id: 'ca-petty-office',
    code: '10102',
    title: 'تنخواه‌گردان دفتر و انبار',
    kind: 'petty_cash',
    openingBalanceIrr: 25_000_000,
    active: true,
  },
];

export interface CashAccountLiveBalance {
  account: CashAccountRecord;
  turnoverDebit: number;
  turnoverCredit: number;
  balanceIrr: number;
}

export function computeCashAccountBalances(
  accounts: CashAccountRecord[],
  journals: JournalEntry[],
  options?: { includeDrafts?: boolean }
): CashAccountLiveBalance[] {
  const includeDrafts = options?.includeDrafts ?? false;
  return accounts.map((acc) => {
    let debit = 0;
    let credit = 0;
    for (const j of journals) {
      if (!includeDrafts && j.status === 'پیش‌نویس') continue;
      if (Array.isArray(j.lineItems) && j.lineItems.length > 0) {
        for (const line of j.lineItems) {
          if (line.accountCode === acc.code) {
            debit += Math.round(Number(line.debit) || 0);
            credit += Math.round(Number(line.credit) || 0);
          }
        }
      } else if (j.accountCode === acc.code) {
        debit += Math.round(Number(j.debit) || 0);
        credit += Math.round(Number(j.credit) || 0);
      }
    }
    return {
      account: acc,
      turnoverDebit: debit,
      turnoverCredit: credit,
      balanceIrr: Math.round(acc.openingBalanceIrr + debit - credit),
    };
  });
}

/* ============================================================================
 * 2. CHEQUE ENDORSEMENT (خرج کردن چک برای شخص ثالث), DEPOSIT & REMINDERS
 * ============================================================================ */

export function buildEndorsedChequeJournal(params: {
  cheque: ChequeItem;
  recipientParty: string;
  recipientPartyCode?: string;
  docNumber: string;
  date?: string;
  amountIrr?: number;
  linkedInvoiceNumber?: string;
  accountMapping?: AutoAccountMapping;
  accounts?: AccountNode[];
  lockedPeriodUntilShamsi?: string;
}): JournalEntry {
  const {
    cheque,
    recipientParty,
    recipientPartyCode,
    docNumber,
    date,
    amountIrr,
    linkedInvoiceNumber,
    accountMapping,
    accounts,
    lockedPeriodUntilShamsi,
  } = params;
  const cleanRecipient = recipientParty.trim();
  if (!cleanRecipient) {
    throw new Error('نام شخص ثالث / تأمین‌کننده گیرنده چک برای خرج کردن الزامی است.');
  }
  const voucherDate = assertValidShamsiDate(date || getTodayShamsi(), 'خرج چک');
  assertPeriodUnlocked(voucherDate, lockedPeriodUntilShamsi, 'خرج چک');

  const remaining = Math.max(0, Math.round(cheque.remainingAmount ?? cheque.amount));
  const amt = amountIrr !== undefined ? Math.round(amountIrr) : remaining;
  if (!Number.isFinite(amt) || amt <= 0) {
    throw new Error('مبلغ خرج‌کرد چک باید عددی مثبت باشد.');
  }
  if (amt > remaining) {
    throw new Error(
      `مبلغ خرج‌کرد (${amt.toLocaleString('en-US')}) نمی‌تواند از مانده قابل‌خرج چک (${remaining.toLocaleString('en-US')}) بیشتر باشد.`
    );
  }

  const accAp = resolveAccountCode('ap', accountMapping);
  const accChequeRec = resolveAccountCode('chequeReceivable', accountMapping);
  const apTitle = getAccountTitleFromChart(accAp, 'حساب‌های پرداختنی تجاری', accounts);
  const chequeRecTitle = getAccountTitleFromChart(
    accChequeRec,
    'اسناد دریافتنی (چک صیادی)',
    accounts
  );
  const invoiceSuffix = linkedInvoiceNumber?.trim()
    ? ` — بابت فاکتور ${linkedInvoiceNumber.trim()}`
    : '';
  const partialTag = amt < cheque.amount ? ' (بخشی)' : '';
  const title = `خرج / واگذاری${partialTag} چک دریافتنی ${cheque.chequeNumber} (از ${cheque.party}) به ${cleanRecipient}${invoiceSuffix}`;

  return {
    id: `j-end-${cheque.id}-${Date.now()}`,
    docNumber,
    date: voucherDate,
    description: title,
    accountCode: accAp,
    accountName: apTitle,
    partyName: cleanRecipient,
    costCenter: 'خزانه‌داری',
    voucherType: 'خزانه‌داری',
    debit: amt,
    credit: amt,
    status: 'قطعی',
    reference: linkedInvoiceNumber?.trim() || cheque.chequeNumber,
    lineItems: [
      {
        accountCode: accAp,
        accountName: `${apTitle}${recipientPartyCode ? ` (${recipientPartyCode})` : ''}`,
        description: title,
        partyName: cleanRecipient,
        debit: amt,
        credit: 0,
      },
      {
        accountCode: accChequeRec,
        accountName: chequeRecTitle,
        description: `کاهش چک نزد صندوق واگذارشده به ${cleanRecipient}${invoiceSuffix}`,
        partyName: cheque.party,
        debit: 0,
        credit: amt,
      },
    ],
  };
}

export function buildDepositChequeJournal(params: {
  cheque: ChequeItem;
  targetBankCode?: string;
  targetBankTitle: string;
  docNumber: string;
  date?: string;
  accountMapping?: AutoAccountMapping;
  lockedPeriodUntilShamsi?: string;
}): JournalEntry {
  const {
    cheque,
    targetBankTitle,
    docNumber,
    date,
    accountMapping,
    lockedPeriodUntilShamsi,
  } = params;
  const txDate = date || getTodayShamsi();
  assertValidShamsiDate(txDate, `واگذاری چک ${cheque.chequeNumber}`);
  assertPeriodUnlocked(txDate, lockedPeriodUntilShamsi, `واگذاری چک ${cheque.chequeNumber}`);
  const targetBankCode = params.targetBankCode?.trim() || resolveAccountCode('bank', accountMapping);
  const accChkTransit = resolveAccountCode('chequeInTransit', accountMapping);
  const accChkRec = resolveAccountCode('chequeReceivable', accountMapping);
  const amt = Math.max(0, Math.round(cheque.amount));
  const title = `واگذاری چک دریافتنی ${cheque.chequeNumber} جهت وصول به ${targetBankTitle}`;
  return {
    id: `j-dep-${cheque.id}-${Date.now()}`,
    docNumber,
    date: txDate,
    description: title,
    accountCode: accChkTransit,
    accountName: `اسناد در جریان وصول — ${targetBankTitle}`,
    partyName: cheque.party,
    costCenter: 'خزانه‌داری',
    voucherType: 'خزانه‌داری',
    debit: amt,
    credit: amt,
    status: 'قطعی',
    reference: cheque.chequeNumber,
    lineItems: [
      {
        accountCode: accChkTransit,
        accountName: `اسناد در جریان وصول (${targetBankCode})`,
        description: title,
        partyName: cheque.party,
        debit: amt,
        credit: 0,
      },
      {
        accountCode: accChkRec,
        accountName: 'اسناد دریافتنی نزد صندوق',
        description: title,
        partyName: cheque.party,
        debit: 0,
        credit: amt,
      },
    ],
  };
}

function parseSimpleShamsiDayIndex(dateStr: string): number | null {
  const ascii = normalizeDigitsToAscii(dateStr || '').trim();
  const m = ascii.match(/^(\d{4})\/(\d{1,2})\/(\d{1,2})$/);
  if (!m) return null;
  const y = Number(m[1]);
  const mo = Number(m[2]);
  const d = Number(m[3]);
  if (y < 1300 || y > 1500 || mo < 1 || mo > 12 || d < 1) return null;
  let total = 0;
  for (let yr = 1300; yr < y; yr += 1) {
    total += isShamsiLeapYear(yr) ? 366 : 365;
  }
  for (let mn = 1; mn < mo; mn += 1) {
    total += getShamsiMonthDays(y, mn);
  }
  return total + d;
}

export interface ChequeDueAlert {
  cheque: ChequeItem;
  daysUntilDue: number;
  severity: 'overdue' | 'today' | 'urgent_1d' | 'soon_3d';
  messageFa: string;
}

export function getChequeDueAlerts(
  cheques: ChequeItem[],
  todayShamsi = getTodayShamsi(),
  maxDaysAhead = 3
): ChequeDueAlert[] {
  const todayIdx = parseSimpleShamsiDayIndex(todayShamsi);
  if (todayIdx === null) return [];

  const alerts: ChequeDueAlert[] = [];
  for (const ch of cheques) {
    if (
      ch.status === 'پاس شده' ||
      ch.status === 'خرج شده' ||
      ch.status === 'باطل شده' ||
      ch.status === 'تنزیل شده'
    ) {
      continue;
    }
    const dueIdx = parseSimpleShamsiDayIndex(ch.dueDate);
    if (dueIdx === null) continue;
    const diff = dueIdx - todayIdx;

    if (ch.status === 'برگشتی' || diff < 0) {
      alerts.push({
        cheque: ch,
        daysUntilDue: diff,
        severity: 'overdue',
        messageFa: `چک ${ch.type} ${ch.chequeNumber} (${ch.party}) — ${ch.status === 'برگشتی' ? 'برگشتی' : `${toPersianDigits(Math.abs(diff))} روز گذشته از سررسید`}`,
      });
    } else if (diff === 0) {
      alerts.push({
        cheque: ch,
        daysUntilDue: 0,
        severity: 'today',
        messageFa: `امروز سررسید چک ${ch.type} ${ch.chequeNumber} (${ch.party}) است`,
      });
    } else if (diff <= 1) {
      alerts.push({
        cheque: ch,
        daysUntilDue: diff,
        severity: 'urgent_1d',
        messageFa: `فردا سررسید چک ${ch.type} ${ch.chequeNumber} (${ch.party}) است`,
      });
    } else if (diff <= maxDaysAhead) {
      alerts.push({
        cheque: ch,
        daysUntilDue: diff,
        severity: 'soon_3d',
        messageFa: `${toPersianDigits(diff)} روز مانده تا سررسید چک ${ch.type} ${ch.chequeNumber} (${ch.party})`,
      });
    }
  }
  return alerts.sort((a, b) => a.daysUntilDue - b.daysUntilDue);
}

/* ============================================================================
 * 3. PER-WAREHOUSE STOCK BALANCES, TRANSFERS, DUAL UNITS & WEIGHTED AVERAGE
 * ============================================================================ */

export function getStockByWarehouse(item: InventoryItem): Record<string, number> {
  if (item.warehouseBalances && Object.keys(item.warehouseBalances).length > 0) {
    return { ...item.warehouseBalances };
  }
  return { [item.warehouse || 'انبار مرکزی']: Math.max(0, Number(item.qtyOnHand) || 0) };
}

export function transferInventoryBetweenWarehouses(params: {
  inventory: InventoryItem[];
  sku: string;
  fromWarehouse: string;
  toWarehouse: string;
  qty: number;
}): { nextInventory: InventoryItem[]; transferredQty: number } {
  const { inventory, sku, fromWarehouse, toWarehouse, qty } = params;
  const cleanQty = Math.round(Number(qty) || 0);
  if (cleanQty <= 0) throw new Error('مقدار انتقال بین انبارها باید بزرگ‌تر از صفر باشد.');
  if (fromWarehouse.trim() === toWarehouse.trim()) {
    throw new Error('انبار مبدا و انبار مقصد نمی‌توانند یکسان باشند.');
  }

  let found = false;
  const nextInventory = inventory.map((item) => {
    if (item.sku !== sku) return item;
    found = true;
    const balances = getStockByWarehouse(item);
    const available = balances[fromWarehouse] ?? 0;
    if (available < cleanQty) {
      throw new Error(
        `موجودی «${item.name}» در «${fromWarehouse}» کافی نیست (موجود: ${toPersianDigits(available)}).`
      );
    }
    balances[fromWarehouse] = Math.round(available - cleanQty);
    balances[toWarehouse] = Math.round((balances[toWarehouse] ?? 0) + cleanQty);
    const totalQty = Object.values(balances).reduce((sum, n) => sum + Math.max(0, n), 0);

    return {
      ...item,
      warehouseBalances: balances,
      qtyOnHand: totalQty,
      totalValue: Math.round(totalQty * (item.fifoUnitCost || 0)),
    };
  });

  if (!found) {
    throw new Error('کالای انتخاب‌شده برای انتقال یافت نشد.');
  }
  return { nextInventory, transferredQty: cleanQty };
}

export function convertSecondaryToPrimaryQty(
  secondaryQty: number,
  conversionFactor?: number
): number {
  const factor = Number(conversionFactor) || 0;
  if (factor <= 0) return Math.round(secondaryQty);
  return Math.round(secondaryQty * factor);
}

export function convertPrimaryToSecondaryQty(
  primaryQty: number,
  conversionFactor?: number
): number {
  const factor = Number(conversionFactor) || 0;
  if (factor <= 0) return 0;
  return Number((primaryQty / factor).toFixed(2));
}

export function computeWeightedAverageUnitCost(params: {
  existingQty: number;
  existingUnitCost: number;
  incomingQty: number;
  incomingUnitCost: number;
}): number {
  const eq = Math.max(0, Number(params.existingQty) || 0);
  const iq = Math.max(0, Number(params.incomingQty) || 0);
  const totalQty = eq + iq;
  if (totalQty <= 0) return Math.round(Math.max(0, Number(params.incomingUnitCost) || 0));
  const totalVal = eq * Math.max(0, Number(params.existingUnitCost) || 0) + iq * Math.max(0, Number(params.incomingUnitCost) || 0);
  return Math.round(totalVal / totalQty);
}

/* ============================================================================
 * 4. DOMESTIC PURCHASE LANDED COST ALLOCATION (سرشکن هزینه‌های جانبی خرید)
 * ============================================================================ */

export interface LandedCostAllocationResult {
  totalAdditionalCostIrr: number;
  lines: Array<{
    sku: string;
    productName: string;
    allocatedCostIrr: number;
    effectiveUnitCostIrr: number;
  }>;
}

export function allocatePurchaseLandedCost(params: {
  items: Pick<InvoiceItem, 'sku' | 'productName' | 'quantity' | 'unitPrice'>[];
  freightIrr: number;
  unloadingIrr: number;
  otherIrr: number;
  method: 'value' | 'qty';
}): LandedCostAllocationResult {
  const totalAdditional =
    Math.max(0, Math.round(params.freightIrr || 0)) +
    Math.max(0, Math.round(params.unloadingIrr || 0)) +
    Math.max(0, Math.round(params.otherIrr || 0));

  const valid = params.items.filter((i) => (Number(i.quantity) || 0) > 0);
  if (valid.length === 0 || totalAdditional === 0) {
    return {
      totalAdditionalCostIrr: totalAdditional,
      lines: valid.map((i) => ({
        sku: i.sku,
        productName: i.productName,
        allocatedCostIrr: 0,
        effectiveUnitCostIrr: Math.round(Number(i.unitPrice) || 0),
      })),
    };
  }

  const weights = valid.map((i) =>
    params.method === 'qty'
      ? Math.max(0, Number(i.quantity) || 0)
      : Math.max(0, Math.round((Number(i.quantity) || 0) * (Number(i.unitPrice) || 0)))
  );
  const weightSum = weights.reduce((s, w) => s + w, 0);
  if (weightSum <= 0) {
    return {
      totalAdditionalCostIrr: totalAdditional,
      lines: valid.map((i) => ({
        sku: i.sku,
        productName: i.productName,
        allocatedCostIrr: 0,
        effectiveUnitCostIrr: Math.round(Number(i.unitPrice) || 0),
      })),
    };
  }

  let assigned = 0;
  let largestIdx = 0;
  const rawShares = weights.map((w, idx) => {
    if (w > weights[largestIdx]) largestIdx = idx;
    const share = Math.round((totalAdditional * w) / weightSum);
    assigned += share;
    return share;
  });

  // Exact Rial remainder reconciliation on largest line
  rawShares[largestIdx] += totalAdditional - assigned;

  return {
    totalAdditionalCostIrr: totalAdditional,
    lines: valid.map((item, idx) => {
      const qty = Math.max(1, Number(item.quantity) || 1);
      const alloc = rawShares[idx];
      const baseUnit = Math.round(Number(item.unitPrice) || 0);
      return {
        sku: item.sku,
        productName: item.productName,
        allocatedCostIrr: alloc,
        effectiveUnitCostIrr: Math.round(baseUnit + alloc / qty),
      };
    }),
  };
}

/* ============================================================================
 * 5. CREDIT LIMIT GUARD & PERIOD LOCK GUARD
 * ============================================================================ */

export interface CreditLimitCheckResult {
  hasLimit: boolean;
  exceeded: boolean;
  creditLimitIrr: number;
  currentBalanceIrr: number;
  projectedBalanceIrr: number;
  overageIrr: number;
  messageFa: string | null;
}

export function evaluateInvoiceCreditLimit(params: {
  party?: PartyRecord | null;
  currentNetBalanceIrr: number;
  newInvoiceCreditIrr: number;
}): CreditLimitCheckResult {
  const { party, currentNetBalanceIrr, newInvoiceCreditIrr } = params;
  const limit = Math.max(0, Math.round(party?.creditLimit ?? 0));
  const current = Math.round(currentNetBalanceIrr || 0);
  const added = Math.max(0, Math.round(newInvoiceCreditIrr || 0));
  const projected = current + added;

  if (!party || limit <= 0 || added <= 0) {
    return {
      hasLimit: limit > 0,
      exceeded: false,
      creditLimitIrr: limit,
      currentBalanceIrr: current,
      projectedBalanceIrr: projected,
      overageIrr: 0,
      messageFa: null,
    };
  }

  const exceeded = projected > limit;
  const overageIrr = exceeded ? projected - limit : 0;
  return {
    hasLimit: true,
    exceeded,
    creditLimitIrr: limit,
    currentBalanceIrr: current,
    projectedBalanceIrr: projected,
    overageIrr,
    messageFa: exceeded
      ? `هشدار سقف اعتبار: مانده جدید «${party.name}» (${toPersianDigits(projected.toLocaleString('en-US'))} ریال) به میزان ${toPersianDigits(overageIrr.toLocaleString('en-US'))} ریال از سقف اعتبار مجاز عبور می‌کند.`
      : null,
  };
}

export function isDateInLockedPeriod(
  dateShamsi: string,
  lockedUntilShamsi?: string
): boolean {
  return isShamsiDateLocked(dateShamsi, lockedUntilShamsi);
}

/* ============================================================================
 * 6. UNIFIED OPENING BALANCE JOURNAL BUILDER (سند افتتاحیه تراز یکپارچه)
 * ============================================================================ */

export function buildOpeningBalanceJournal(params: {
  parties: Array<{ name: string; code?: string; openingBalanceIrr: number }>;
  inventory: Array<{ name: string; sku: string; totalValueIrr: number }>;
  cashAccounts: Array<{ title: string; code: string; openingBalanceIrr: number }>;
  docNumber: string;
  date?: string;
  accountMapping?: AutoAccountMapping;
  lockedPeriodUntilShamsi?: string;
  accounts?: AccountNode[];
}): JournalEntry {
  const { accountMapping, lockedPeriodUntilShamsi, accounts } = params;
  const dateStr = (params.date || getTodayShamsi()).trim();
  assertValidShamsiDate(dateStr, 'سند افتتاحیه یکپارچه');
  assertPeriodUnlocked(dateStr, lockedPeriodUntilShamsi, 'سند افتتاحیه یکپارچه');

  const accInv = resolveAccountCode('inventory', accountMapping);
  const accAr = resolveAccountCode('ar', accountMapping);
  const accAp = resolveAccountCode('ap', accountMapping);
  const accCapital = resolveAccountCode('capital', accountMapping);

  const invTitle = getAccountTitleFromChart(accInv, 'موجودی کالا', accounts);
  const arTitle = getAccountTitleFromChart(accAr, 'حساب‌های دریافتنی تجاری', accounts);
  const apTitle = getAccountTitleFromChart(accAp, 'حساب‌های پرداختنی تجاری', accounts);
  const capitalTitle = getAccountTitleFromChart(accCapital, 'سرمایه اول دوره', accounts);

  const lines: NonNullable<JournalEntry['lineItems']> = [];

  for (const ca of params.cashAccounts) {
    const val = Math.round(ca.openingBalanceIrr || 0);
    if (val === 0) continue;
    lines.push({
      accountCode: ca.code,
      accountName: ca.title,
      description: `مانده اول دوره ${ca.title}`,
      debit: val > 0 ? val : 0,
      credit: val < 0 ? Math.abs(val) : 0,
    });
  }

  for (const item of params.inventory) {
    const val = Math.round(item.totalValueIrr || 0);
    if (val <= 0) continue;
    lines.push({
      accountCode: accInv,
      accountName: invTitle,
      description: `موجودی اول دوره ${item.name} (${item.sku})`,
      debit: val,
      credit: 0,
    });
  }

  for (const p of params.parties) {
    const val = Math.round(p.openingBalanceIrr || 0);
    if (val === 0) continue;
    lines.push({
      accountCode: val > 0 ? accAr : accAp,
      accountName: val > 0 ? arTitle : apTitle,
      description: `مانده اول دوره طرف‌حساب ${p.name}${p.code ? ` (${p.code})` : ''}`,
      partyName: p.name,
      debit: val > 0 ? val : 0,
      credit: val < 0 ? Math.abs(val) : 0,
    });
  }

  const totalDebit = lines.reduce((s, l) => s + l.debit, 0);
  const totalCredit = lines.reduce((s, l) => s + l.credit, 0);
  const diff = totalDebit - totalCredit;

  if (diff !== 0) {
    lines.push({
      accountCode: accCapital,
      accountName: capitalTitle,
      description: 'تراز حساب سرمایه برای سند افتتاحیه',
      debit: diff < 0 ? Math.abs(diff) : 0,
      credit: diff > 0 ? diff : 0,
    });
  }

  const finalTotal = lines.reduce((s, l) => s + l.debit, 0);

  return {
    id: `j-open-${Date.now()}`,
    docNumber: params.docNumber,
    date: dateStr,
    description: 'سند افتتاحیه یکپارچه (مانده اول دوره صندوق، بانک، موجودی کالا و اشخاص)',
    accountCode: accCapital,
    accountName: capitalTitle,
    costCenter: 'افتتاحیه',
    voucherType: 'عمومی',
    debit: finalTotal,
    credit: finalTotal,
    status: 'قطعی',
    lineItems: lines,
  };
}

/* ============================================================================
 * 7. PARTY RUNNING STATEMENT (صورت‌حساب ریز گردش مانده‌دار)
 * ============================================================================ */

export interface PartyStatementRow {
  date: string;
  docNumber: string;
  source: 'opening' | 'invoice' | 'journal';
  description: string;
  debit: number;
  credit: number;
  runningBalance: number; // positive = بدهکار, negative = بستانکار
}

export interface PartyStatementResult {
  partyName: string;
  openingBalance: number;
  totalDebit: number;
  totalCredit: number;
  closingBalance: number;
  rows: PartyStatementRow[];
}

export function buildPartyStatement(params: {
  party: PartyRecord;
  invoices: InvoiceRecord[];
  journals: JournalEntry[];
  fromDate?: string;
  toDate?: string;
  glOnly?: boolean;
  includeDrafts?: boolean;
  accountMapping?: AutoAccountMapping;
}): PartyStatementResult {
  const {
    party,
    invoices,
    journals,
    fromDate,
    toDate,
    glOnly = false,
    includeDrafts = false,
    accountMapping,
  } = params;
  const arCode = normalizeDigitsToAscii(accountMapping?.ar || '10401').trim();
  const apCode = normalizeDigitsToAscii(accountMapping?.ap || '30101').trim();
  const prepayCode = normalizeDigitsToAscii(accountMapping?.contractPrepayment || '30601').trim();
  const retentionPayableCode = '30402';
  const supplierAdvanceCode = '10402';
  const fromNorm = fromDate ? normalizeShamsiDatePadded(fromDate) : '';
  const toNorm = toDate ? normalizeShamsiDatePadded(toDate) : '';
  const partyNameNorm = normalizeFuzzyText(party.name);
  const partyCodeNorm = normalizeDigitsToAscii(party.code || '').trim().toLowerCase();

  const matchesParty = (nameRaw?: string, codeRaw?: string): boolean => {
    const c = normalizeDigitsToAscii(codeRaw || '').trim().toLowerCase();
    if (partyCodeNorm && c && c === partyCodeNorm) return true;
    const n = normalizeFuzzyText(nameRaw || '');
    return Boolean(partyNameNorm && n && n === partyNameNorm);
  };

  const rawEvents: Array<{ date: string; docNumber: string; source: 'invoice' | 'journal'; description: string; debit: number; credit: number }> = [];
  const includedInvoiceRefs = new Set<string>();

  if (!glOnly) {
    for (const inv of invoices) {
      if (inv.status === 'ابطال‌شده' || inv.invoiceType === 'proforma') continue;
      if (!matchesParty(inv.partyName, inv.partyCode)) continue;
      const isSale = inv.invoiceType === 'sale';
      const isSaleReturn = inv.invoiceType === 'sale_return';
      const isPurchase = inv.invoiceType === 'purchase';
      const isPurchaseReturn = inv.invoiceType === 'purchase_return';

      const normInvRef = normalizeDigitsToAscii(inv.invoiceNumber || '').trim();
      if (normInvRef) includedInvoiceRefs.add(normInvRef);

      rawEvents.push({
        date: inv.date,
        docNumber: inv.invoiceNumber,
        source: 'invoice',
        description:
          isSale
            ? `فاکتور فروش ${inv.invoiceNumber}`
            : isSaleReturn
            ? `برگشت از فروش ${inv.invoiceNumber}`
            : isPurchase
            ? `فاکتور خرید ${inv.invoiceNumber}`
            : isPurchaseReturn
            ? `برگشت از خرید ${inv.invoiceNumber}`
            : `فاکتور ${inv.invoiceNumber}`,
        debit: isSale || isPurchaseReturn ? Math.round(inv.amount) : 0,
        credit: isPurchase || isSaleReturn ? Math.round(inv.amount) : 0,
      });
    }
  }

  for (const j of journals) {
    if (!includeDrafts && j.status === 'پیش‌نویس') continue;
    if (!glOnly && (j.voucherType === 'فروش' || j.voucherType === 'خرید')) {
      const refNorm = normalizeDigitsToAscii(j.reference || '').trim();
      // Only skip auto-generated invoice journals whose reference is already represented as an invoice row.
      if (refNorm && includedInvoiceRefs.has(refNorm)) continue;
      // Legacy fallback: skip if voucher has no reference and matches an invoice description
      if (!refNorm) {
        const descNorm = normalizeDigitsToAscii(j.description || '');
        let dupByDesc = false;
        for (const invRef of includedInvoiceRefs) {
          if (invRef && descNorm.includes(invRef)) {
            dupByDesc = true;
            break;
          }
        }
        if (dupByDesc) continue;
      }
    }
    if (Array.isArray(j.lineItems) && j.lineItems.length > 0) {
      for (const line of j.lineItems) {
        const lineParty = (line.partyName || j.partyName || '').trim();
        if (!matchesParty(lineParty, undefined)) continue;
        const code = normalizeDigitsToAscii(line.accountCode || '').trim();
        if (
          code === arCode ||
          code === apCode ||
          (glOnly && (code === supplierAdvanceCode || code === prepayCode || code === retentionPayableCode))
        ) {
          rawEvents.push({
            date: j.date,
            docNumber: j.docNumber,
            source: 'journal',
            description: line.description || j.description,
            debit: Math.round(line.debit || 0),
            credit: Math.round(line.credit || 0),
          });
        }
      }
    } else if (matchesParty(j.partyName, undefined)) {
      const code = normalizeDigitsToAscii(j.accountCode || '').trim();
      if (
        code === arCode ||
        code === apCode ||
        (glOnly && (code === supplierAdvanceCode || code === prepayCode || code === retentionPayableCode))
      ) {
        rawEvents.push({
          date: j.date,
          docNumber: j.docNumber,
          source: 'journal',
          description: j.description,
          debit: Math.round(j.debit || 0),
          credit: Math.round(j.credit || 0),
        });
      }
    }
  }

  rawEvents.sort((a, b) =>
    normalizeShamsiDatePadded(a.date).localeCompare(normalizeShamsiDatePadded(b.date), 'en')
  );

  let opening = Math.round(party.openingBalance || 0);
  const inRange: typeof rawEvents = [];

  for (const ev of rawEvents) {
    const d = normalizeShamsiDatePadded(ev.date);
    if (fromNorm && d < fromNorm) {
      opening += ev.debit - ev.credit;
      continue;
    }
    if (toNorm && d > toNorm) continue;
    inRange.push(ev);
  }

  let running = opening;
  let totalDebit = 0;
  let totalCredit = 0;
  const rows: PartyStatementRow[] = [];

  if (opening !== 0) {
    rows.push({
      date: fromDate || 'اول دوره',
      docNumber: '—',
      source: 'opening',
      description: 'مانده نقل از قبل / اول دوره',
      debit: opening > 0 ? opening : 0,
      credit: opening < 0 ? Math.abs(opening) : 0,
      runningBalance: opening,
    });
  }

  for (const ev of inRange) {
    running += ev.debit - ev.credit;
    totalDebit += ev.debit;
    totalCredit += ev.credit;
    rows.push({
      date: ev.date,
      docNumber: ev.docNumber,
      source: ev.source,
      description: ev.description,
      debit: ev.debit,
      credit: ev.credit,
      runningBalance: running,
    });
  }

  return {
    partyName: party.name,
    openingBalance: opening,
    totalDebit,
    totalCredit,
    closingBalance: running,
    rows,
  };
}

/* ============================================================================
 * 8. WEIGHTED AVERAGE MATURITY CALCULATOR (رأس‌گیری چک و فاکتور)
 * ============================================================================ */

function isJalaliLeapYear(jy: number): boolean {
  const mod = jy % 33;
  return mod === 1 || mod === 5 || mod === 9 || mod === 13 || mod === 17 || mod === 22 || mod === 26 || mod === 30;
}

function jalaliMonthDays(jy: number, jm: number): number {
  if (jm <= 6) return 31;
  if (jm <= 11) return 30;
  return isJalaliLeapYear(jy) ? 30 : 29;
}

function jalaliToAbsoluteDay(dateStr: string): number {
  const { year, month, day } = parseShamsiParts(dateStr);
  let total = 0;
  for (let y = 1300; y < year; y += 1) {
    total += isJalaliLeapYear(y) ? 366 : 365;
  }
  for (let m = 1; m < month; m += 1) {
    total += jalaliMonthDays(year, m);
  }
  return total + day;
}

function absoluteDayToJalali(absDay: number): string {
  let rem = Math.max(1, Math.round(absDay));
  let year = 1300;
  while (true) {
    const daysInYear = isJalaliLeapYear(year) ? 366 : 365;
    if (rem <= daysInYear) break;
    rem -= daysInYear;
    year += 1;
  }
  let month = 1;
  while (month <= 12) {
    const dim = jalaliMonthDays(year, month);
    if (rem <= dim) break;
    rem -= dim;
    month += 1;
  }
  return `${String(year).padStart(4, '0')}/${String(month).padStart(2, '0')}/${String(rem).padStart(2, '0')}`;
}

export interface MaturityLineInput {
  id: string;
  label: string;
  dueDate: string;
  amountIrr: number;
}

export interface MaturityLineResult extends MaturityLineInput {
  daysFromBase: number;
  weightedProduct: number;
}

export interface AverageMaturityResult {
  baseDateShamsi: string;
  totalAmountIrr: number;
  avgDaysFromBase: number;
  avgMonthsFromBase: number;
  averageDueDateShamsi: string;
  monthlyProfitRatePct: number;
  estimatedInterestIrr: number;
  lines: MaturityLineResult[];
}

export function computeChequesAverageMaturity(params: {
  items: MaturityLineInput[];
  baseDateShamsi?: string;
  monthlyProfitRatePct?: number;
}): AverageMaturityResult {
  const baseDateShamsi = normalizeShamsiDatePadded(params.baseDateShamsi || getTodayShamsi());
  const monthlyProfitRatePct = Math.max(0, Number(params.monthlyProfitRatePct) || 0);
  const baseAbs = jalaliToAbsoluteDay(baseDateShamsi);

  let totalAmountIrr = 0;
  let weightedSum = 0;
  const lines: MaturityLineResult[] = [];

  for (const item of params.items) {
    const amt = Math.max(0, Math.round(Number(item.amountIrr) || 0));
    if (amt <= 0) continue;
    const dueNorm = normalizeShamsiDatePadded(item.dueDate || baseDateShamsi);
    const daysFromBase = jalaliToAbsoluteDay(dueNorm) - baseAbs;
    const weightedProduct = amt * daysFromBase;
    totalAmountIrr += amt;
    weightedSum += weightedProduct;
    lines.push({
      id: item.id,
      label: item.label,
      dueDate: dueNorm,
      amountIrr: amt,
      daysFromBase,
      weightedProduct,
    });
  }

  const avgDaysFromBase = totalAmountIrr > 0 ? weightedSum / totalAmountIrr : 0;
  const avgDaysRounded = Math.round(avgDaysFromBase * 100) / 100;
  const avgMonthsFromBase = Math.round((avgDaysFromBase / 30) * 100) / 100;
  const averageDueDateShamsi = absoluteDayToJalali(baseAbs + Math.round(avgDaysFromBase));
  const estimatedInterestIrr =
    totalAmountIrr > 0 && monthlyProfitRatePct > 0
      ? Math.round(totalAmountIrr * (monthlyProfitRatePct / 100) * (avgDaysFromBase / 30))
      : 0;

  return {
    baseDateShamsi,
    totalAmountIrr,
    avgDaysFromBase: avgDaysRounded,
    avgMonthsFromBase,
    averageDueDateShamsi,
    monthlyProfitRatePct,
    estimatedInterestIrr,
    lines,
  };
}

/* ============================================================================
 * 9. STATUTORY SEASONAL TAX REPORT (گزارش فصلی ماده ۱۶۹ و ارزش افزوده)
 * ============================================================================ */

export type SeasonalTaxQuarterKey = 'all' | 'spring' | 'summer' | 'fall' | 'winter';

export const SHAMSI_SEASON_QUARTERS: Array<{
  id: SeasonalTaxQuarterKey;
  label: string;
  monthsLabel: string;
}> = [
  { id: 'all', label: 'کل دوره / سال', monthsLabel: 'فروردین تا اسفند' },
  { id: 'spring', label: 'بهار (فصل اول)', monthsLabel: 'فروردین · اردیبهشت · خرداد' },
  { id: 'summer', label: 'تابستان (فصل دوم)', monthsLabel: 'تیر · مرداد · شهریور' },
  { id: 'fall', label: 'پاییز (فصل سوم)', monthsLabel: 'مهر · آبان · آذر' },
  { id: 'winter', label: 'زمستان (فصل چهارم)', monthsLabel: 'دی · بهمن · اسفند' },
];

export interface SeasonalTaxPartyRow {
  key: string;
  partyName: string;
  partyCode: string;
  nationalId: string;
  economicCode: string;
  postalCode: string;
  phone: string;
  address: string;
  direction: 'sale' | 'purchase';
  invoiceCount: number;
  returnCount: number;
  grossIrr: number;
  discountIrr: number;
  netTaxableIrr: number;
  vatIrr: number;
  grandTotalIrr: number;
  missingTaxIdentity: boolean;
}

export interface SeasonalTaxReportResult {
  quarter: SeasonalTaxQuarterKey;
  salesGrossIrr: number;
  salesDiscountIrr: number;
  salesNetTaxableIrr: number;
  salesVatIrr: number;
  salesGrandTotalIrr: number;
  purchaseGrossIrr: number;
  purchaseDiscountIrr: number;
  purchaseNetTaxableIrr: number;
  purchaseVatIrr: number;
  purchaseGrandTotalIrr: number;
  netVatPayableIrr: number;
  saleRows: SeasonalTaxPartyRow[];
  purchaseRows: SeasonalTaxPartyRow[];
  missingTaxIdCount: number;
}

function getShamsiQuarterOfDate(dateStr: string): Exclude<SeasonalTaxQuarterKey, 'all'> | null {
  try {
    const { month } = parseShamsiParts(dateStr);
    if (month >= 1 && month <= 3) return 'spring';
    if (month >= 4 && month <= 6) return 'summer';
    if (month >= 7 && month <= 9) return 'fall';
    if (month >= 10 && month <= 12) return 'winter';
    return null;
  } catch {
    return null;
  }
}

export function computeSeasonalTaxReport(params: {
  invoices: InvoiceRecord[];
  parties: PartyRecord[];
  quarter: SeasonalTaxQuarterKey;
}): SeasonalTaxReportResult {
  const { invoices, parties, quarter } = params;
  const partyByCode = new Map<string, PartyRecord>();
  const partyByName = new Map<string, PartyRecord>();
  for (const p of parties) {
    if (p.code) partyByCode.set(normalizeDigitsToAscii(p.code).trim().toLowerCase(), p);
    if (p.name) partyByName.set(normalizeFuzzyText(p.name), p);
  }

  const saleMap = new Map<string, SeasonalTaxPartyRow>();
  const purchaseMap = new Map<string, SeasonalTaxPartyRow>();

  let salesGrossIrr = 0;
  let salesDiscountIrr = 0;
  let salesNetTaxableIrr = 0;
  let salesVatIrr = 0;
  let salesGrandTotalIrr = 0;

  let purchaseGrossIrr = 0;
  let purchaseDiscountIrr = 0;
  let purchaseNetTaxableIrr = 0;
  let purchaseVatIrr = 0;
  let purchaseGrandTotalIrr = 0;

  for (const inv of invoices) {
    if (inv.status === 'ابطال‌شده' || inv.status === 'پیش‌نویس' || inv.invoiceType === 'proforma') {
      continue;
    }
    if (quarter !== 'all') {
      const q = getShamsiQuarterOfDate(inv.date);
      if (q && q !== quarter) continue;
    }

    const isSale = inv.invoiceType === 'sale';
    const isSaleReturn = inv.invoiceType === 'sale_return';
    const isPurchase = inv.invoiceType === 'purchase';
    const isPurchaseReturn = inv.invoiceType === 'purchase_return';
    if (!isSale && !isSaleReturn && !isPurchase && !isPurchaseReturn) continue;

    const sign = isSaleReturn || isPurchaseReturn ? -1 : 1;
    const gross = Math.round(Number(inv.subtotal) || Number(inv.amount) || 0) * sign;
    const discount = Math.round(Number(inv.discountAmount) || 0) * sign;
    const netTaxable = (Math.round(Number(inv.subtotal) || Number(inv.amount) || 0) - Math.round(Number(inv.discountAmount) || 0)) * sign;
    const vat = Math.round(Number(inv.vatAmount) || 0) * sign;
    const grand = Math.round(Number(inv.amount) || 0) * sign;

    const direction: 'sale' | 'purchase' = isSale || isSaleReturn ? 'sale' : 'purchase';
    if (direction === 'sale') {
      salesGrossIrr += gross;
      salesDiscountIrr += discount;
      salesNetTaxableIrr += netTaxable;
      salesVatIrr += vat;
      salesGrandTotalIrr += grand;
    } else {
      purchaseGrossIrr += gross;
      purchaseDiscountIrr += discount;
      purchaseNetTaxableIrr += netTaxable;
      purchaseVatIrr += vat;
      purchaseGrandTotalIrr += grand;
    }

    const matchedParty =
      (inv.partyCode ? partyByCode.get(normalizeDigitsToAscii(inv.partyCode).trim().toLowerCase()) : undefined) ??
      partyByName.get(normalizeFuzzyText(inv.partyName));

    const partyName = matchedParty?.name || inv.partyName || 'طرف‌حساب متفرقه';
    const nationalId = (matchedParty?.nationalId || inv.partyNationalId || '').trim();
    const economicCode = (matchedParty?.economicCode || '').trim();
    const postalCode = (matchedParty?.postalCode || '').trim();
    const key = `${direction}::${matchedParty?.id || normalizeFuzzyText(partyName)}`;
    const targetMap = direction === 'sale' ? saleMap : purchaseMap;

    const existing = targetMap.get(key) ?? {
      key,
      partyName,
      partyCode: matchedParty?.code || inv.partyCode || '—',
      nationalId,
      economicCode,
      postalCode,
      phone: matchedParty?.phone || inv.partyPhone || '',
      address: matchedParty?.address || '',
      direction,
      invoiceCount: 0,
      returnCount: 0,
      grossIrr: 0,
      discountIrr: 0,
      netTaxableIrr: 0,
      vatIrr: 0,
      grandTotalIrr: 0,
      missingTaxIdentity: !nationalId && !economicCode,
    };

    if (sign > 0) existing.invoiceCount += 1;
    else existing.returnCount += 1;
    existing.grossIrr += gross;
    existing.discountIrr += discount;
    existing.netTaxableIrr += netTaxable;
    existing.vatIrr += vat;
    existing.grandTotalIrr += grand;
    existing.missingTaxIdentity = !existing.nationalId && !existing.economicCode;
    targetMap.set(key, existing);
  }

  const saleRows = Array.from(saleMap.values()).sort((a, b) => b.grandTotalIrr - a.grandTotalIrr);
  const purchaseRows = Array.from(purchaseMap.values()).sort((a, b) => b.grandTotalIrr - a.grandTotalIrr);
  const missingTaxIdCount = [...saleRows, ...purchaseRows].filter((r) => r.missingTaxIdentity).length;

  return {
    quarter,
    salesGrossIrr,
    salesDiscountIrr,
    salesNetTaxableIrr,
    salesVatIrr,
    salesGrandTotalIrr,
    purchaseGrossIrr,
    purchaseDiscountIrr,
    purchaseNetTaxableIrr,
    purchaseVatIrr,
    purchaseGrandTotalIrr,
    netVatPayableIrr: salesVatIrr - purchaseVatIrr,
    saleRows,
    purchaseRows,
    missingTaxIdCount,
  };
}


