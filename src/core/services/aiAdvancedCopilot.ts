import { formatMoney, getTodayShamsi, toPersianDigits } from '../domain/accountingData';
import type {
  ChequeItem,
  CurrencyUnit,
  InventoryItem,
  InvoiceItem,
  InvoiceRecord,
  JournalEntry,
  NavTab,
  PartyRecord,
  PriceTierKey,
} from '../domain/types';

/* ============================================================================
 * Shared Helpers
 * ============================================================================ */

function toEnDigits(raw: string): string {
  return String(raw ?? '')
    .replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)))
    .replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)));
}

function normFa(raw: string): string {
  return toEnDigits(raw)
    .replace(/ي/g, 'ی')
    .replace(/ك/g, 'ک')
    .replace(/‌/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

function parsePersianMoneyAmount(raw: string): number {
  const s = normFa(raw).replace(/[,،_]/g, '');
  const m = s.match(/(\d+(?:\.\d+)?)\s*(میلیارد|ملیارد|میلیون|ملیون|هزار)?\s*(تومان|تومن|ریال)?/);
  if (!m) return 0;
  let num = Number(m[1]);
  if (!Number.isFinite(num) || num <= 0) return 0;
  const scale = m[2] ?? '';
  const unit = m[3] ?? '';
  if (scale.includes('میلیارد') || scale.includes('ملیارد')) num *= 1_000_000_000;
  else if (scale.includes('میلیون') || scale.includes('ملیون')) num *= 1_000_000;
  else if (scale.includes('هزار')) num *= 1_000;
  // App stores canonical amounts in IRR
  if (unit === 'تومان' || unit === 'تومن') num *= 10;
  return Math.round(num);
}

function isVoided(inv: InvoiceRecord): boolean {
  return inv.status === 'ابطال‌شده';
}

function getTierUnitPrice(item: InventoryItem, tier: PriceTierKey): number {
  if (tier === 'wholesale' && item.salePriceWholesale && item.salePriceWholesale > 0) {
    return item.salePriceWholesale;
  }
  if (tier === 'partner' && item.salePricePartner && item.salePricePartner > 0) {
    return item.salePricePartner;
  }
  if (tier === 'vip' && item.salePriceVip && item.salePriceVip > 0) {
    return item.salePriceVip;
  }
  if (item.salePriceRetail && item.salePriceRetail > 0) {
    return item.salePriceRetail;
  }
  if (item.salePriceWholesale && item.salePriceWholesale > 0) {
    return item.salePriceWholesale;
  }
  return Math.round(Math.max(0, item.fifoUnitCost) * 1.25);
}

/* ============================================================================
 * 6. Persistent AI Business Memory & Rules (localStorage-backed)
 * ============================================================================ */

export type AiRuleKind = 'account_mapping' | 'reminder_tone' | 'min_margin_pct' | 'note';
export type ReminderTonePref = 'friendly' | 'polite' | 'formal';

export interface AiBusinessRule {
  id: string;
  kind: AiRuleKind;
  keyword?: string;
  accountCode?: string;
  accountName?: string;
  partyName?: string;
  tone?: ReminderTonePref;
  marginPct?: number;
  note?: string;
  createdAtIso: string;
}

export const AI_BUSINESS_RULES_STORAGE_KEY = 'bh_ai_business_rules_v1';

export function loadAiBusinessRules(): AiBusinessRule[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(AI_BUSINESS_RULES_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as AiBusinessRule[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveAiBusinessRules(rules: AiBusinessRule[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(AI_BUSINESS_RULES_STORAGE_KEY, JSON.stringify(rules));
  } catch {
    // ignore quota errors
  }
}

export function addAiBusinessRule(
  existing: AiBusinessRule[],
  draft: Omit<AiBusinessRule, 'id' | 'createdAtIso'>
): AiBusinessRule[] {
  const rule: AiBusinessRule = {
    ...draft,
    id: `airule-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
    createdAtIso: new Date().toISOString(),
  };
  return [rule, ...existing];
}

export function removeAiBusinessRule(existing: AiBusinessRule[], id: string): AiBusinessRule[] {
  return existing.filter((r) => r.id !== id);
}

export function getRuleMinMarginPct(rules: AiBusinessRule[], fallbackPct = 15): number {
  const hit = rules.find(
    (r) => r.kind === 'min_margin_pct' && typeof r.marginPct === 'number' && Number.isFinite(r.marginPct)
  );
  if (!hit || typeof hit.marginPct !== 'number') return fallbackPct;
  return Math.max(1, Math.min(90, hit.marginPct));
}

export function getRulePreferredTone(
  rules: AiBusinessRule[],
  partyName?: string
): ReminderTonePref | null {
  if (partyName) {
    const target = normFa(partyName);
    const exact = rules.find(
      (r) => r.kind === 'reminder_tone' && r.partyName && normFa(r.partyName) === target && r.tone
    );
    if (exact?.tone) return exact.tone;
  }
  const general = rules.find((r) => r.kind === 'reminder_tone' && !r.partyName && r.tone);
  return general?.tone ?? null;
}

/* ============================================================================
 * 1. Message-to-Order Converter (WhatsApp / Telegram / Eitaa text -> Proforma)
 * ============================================================================ */

export interface MatchedOrderLine {
  inventoryItem: InventoryItem;
  quantity: number;
  unitPriceIrr: number;
  lineTotalIrr: number;
  stockWarning: boolean;
  sourceLine: string;
}

export interface ParsedMessageOrderResult {
  matchedParty: PartyRecord | null;
  priceTier: PriceTierKey;
  lines: MatchedOrderLine[];
  unmatchedLines: string[];
  subtotalIrr: number;
  vatIrr: number;
  grandTotalIrr: number;
  draftProforma: InvoiceRecord | null;
}

const QTY_WORD_MAP: Record<string, number> = {
  یک: 1,
  یه: 1,
  دو: 2,
  سه: 3,
  چهار: 4,
  پنج: 5,
  شش: 6,
  هفت: 7,
  هشت: 8,
  نه: 9,
  ده: 10,
  دوازده: 12,
  بیست: 20,
};

function extractQtyFromText(line: string): number {
  const n = normFa(line);
  const numMatch = n.match(
    /(\d+(?:\.\d+)?)\s*(تا|عدد|کارتن|بسته|متر|کیلو|کلاف|رول|جفت|تخته|دستگاه|شاخه|تعداد)?/
  );
  if (numMatch) {
    const v = Number(numMatch[1]);
    if (Number.isFinite(v) && v > 0 && v < 100000) return v;
  }
  for (const [word, val] of Object.entries(QTY_WORD_MAP)) {
    if (new RegExp(`(^|\\s)${word}(\\s|$)`).test(n)) return val;
  }
  return 1;
}

function tokenOverlapScore(queryNorm: string, candidateNorm: string): number {
  const qTokens = queryNorm.split(/\s+/).filter((t) => t.length >= 2);
  const cTokens = candidateNorm.split(/\s+/).filter((t) => t.length >= 2);
  if (qTokens.length === 0 || cTokens.length === 0) return 0;
  let hits = 0;
  for (const ct of cTokens) {
    if (queryNorm.includes(ct)) hits += 1;
    else if (qTokens.some((qt) => qt.length >= 3 && (ct.includes(qt) || qt.includes(ct)))) {
      hits += 0.6;
    }
  }
  return hits / cTokens.length;
}

export function parseCustomerMessageToOrder(input: {
  text: string;
  inventory: InventoryItem[];
  parties: PartyRecord[];
  vatPct?: number;
  todayShamsi?: string;
}): ParsedMessageOrderResult {
  const { text, inventory, parties, vatPct = 0, todayShamsi = getTodayShamsi() } = input;
  const fullNorm = normFa(text);

  // Try matching customer name
  let matchedParty: PartyRecord | null = null;
  let bestPartyScore = 0;
  for (const p of parties) {
    const pn = normFa(p.name);
    if (!pn) continue;
    if (fullNorm.includes(pn)) {
      matchedParty = p;
      bestPartyScore = 10;
      break;
    }
    const sc = tokenOverlapScore(fullNorm, pn);
    if (sc >= 0.6 && sc > bestPartyScore) {
      bestPartyScore = sc;
      matchedParty = p;
    }
  }

  const priceTier: PriceTierKey = matchedParty?.priceTier ?? 'retail';

  const rawSegments = text
    .split(/[\n\r,،;؛]+|\s+و\s+(?=\d|یک|دو|سه|چهار|پنج|شش|هفت|هشت|نه|ده)/)
    .map((s) => s.trim())
    .filter((s) => s.length >= 2);

  const lines: MatchedOrderLine[] = [];
  const unmatchedLines: string[] = [];

  for (const seg of rawSegments) {
    const segNorm = normFa(seg);
    let bestItem: InventoryItem | null = null;
    let bestScore = 0;

    for (const item of inventory) {
      const skuNorm = normFa(item.sku);
      const nameNorm = normFa(item.name);
      if (skuNorm && skuNorm.length >= 2 && segNorm.includes(skuNorm)) {
        bestItem = item;
        bestScore = 10;
        break;
      }
      if (nameNorm && segNorm.includes(nameNorm)) {
        bestItem = item;
        bestScore = 8;
        break;
      }
      const sc = tokenOverlapScore(segNorm, nameNorm);
      if (sc >= 0.45 && sc > bestScore) {
        bestScore = sc;
        bestItem = item;
      }
    }

    if (!bestItem) {
      // Skip pure greeting / party-only lines
      if (
        !/(سلام|وقت بخیر|ممنون|سپاس|لطف|ارسال|پیش.?فاکتور|بفرست)/.test(segNorm) &&
        (!matchedParty || !segNorm.includes(normFa(matchedParty.name)))
      ) {
        unmatchedLines.push(seg);
      }
      continue;
    }

    const quantity = extractQtyFromText(seg);
    const unitPriceIrr = getTierUnitPrice(bestItem, priceTier);
    const lineTotalIrr = Math.round(quantity * unitPriceIrr);
    lines.push({
      inventoryItem: bestItem,
      quantity,
      unitPriceIrr,
      lineTotalIrr,
      stockWarning: quantity > bestItem.qtyOnHand,
      sourceLine: seg,
    });
  }

  const subtotalIrr = lines.reduce((sum, l) => sum + l.lineTotalIrr, 0);
  const vatIrr = Math.round((subtotalIrr * Math.max(0, vatPct)) / 100);
  const grandTotalIrr = subtotalIrr + vatIrr;

  const invItems: InvoiceItem[] = lines.map((l, idx) => ({
    id: `msg-it-${Date.now()}-${idx}`,
    sku: l.inventoryItem.sku,
    productName: l.inventoryItem.name,
    quantity: l.quantity,
    unit: l.inventoryItem.unit,
    unitPrice: l.unitPriceIrr,
    discountPct: matchedParty?.discountPct ?? 0,
    vatPct: Math.max(0, vatPct),
    lineTotal: l.lineTotalIrr,
  }));

  const draftProforma: InvoiceRecord | null =
    lines.length > 0
      ? {
          id: `msg-pf-${Date.now()}`,
          invoiceNumber: `PF-MSG-${String(Date.now()).slice(-4)}`,
          invoiceType: 'proforma',
          priceTier,
          partyName: matchedParty?.name ?? 'مشتری پیام‌رسان',
          partyCode: matchedParty?.code,
          partyPhone: matchedParty?.phone,
          warehouse: lines[0].inventoryItem.warehouse || 'انبار مرکزی',
          date: todayShamsi,
          dueDate: todayShamsi,
          subtotal: subtotalIrr,
          discountAmount: 0,
          vatAmount: vatIrr,
          amount: grandTotalIrr,
          paidAmount: 0,
          creditAmount: grandTotalIrr,
          currencyCode: 'IRR',
          exchangeRate: 1,
          daysOverdue: 0,
          status: 'پیش‌نویس',
          paymentTerms: 'اعتباری / در انتظار تایید مشتری',
          notes: `ایجادشده از متن سفارش پیام‌رسان`,
          items: invItems,
        }
      : null;

  return {
    matchedParty,
    priceTier,
    lines,
    unmatchedLines,
    subtotalIrr,
    vatIrr,
    grandTotalIrr,
    draftProforma,
  };
}

/* ============================================================================
 * 2. Root-Cause "Why?" Drilldown (چرا؟)
 * ============================================================================ */

export interface RootCauseEvidenceItem {
  id: string;
  label: string;
  detail: string;
  amountIrr: number;
  date: string;
  docRef: string;
  navigateTab: NavTab;
  kind: 'invoice' | 'expense' | 'cheque';
}

export interface RootCauseDiagnosis {
  metric: 'cash' | 'profit' | 'sales' | 'overview';
  headline: string;
  summary: string;
  evidences: RootCauseEvidenceItem[];
}

export function diagnoseMetricRootCause(input: {
  query: string;
  invoices: InvoiceRecord[];
  journals: JournalEntry[];
  cheques: ChequeItem[];
  currencyUnit: CurrencyUnit;
}): RootCauseDiagnosis {
  const { query, invoices, journals, cheques, currencyUnit } = input;
  const q = normFa(query);
  const metric: RootCauseDiagnosis['metric'] =
    /(نقد|موجودی|بانک|صندوق|پول)/.test(q)
      ? 'cash'
      : /(سود|زیان|هزینه|افت سود)/.test(q)
      ? 'profit'
      : /(فروش|درآمد|فاکتور)/.test(q)
      ? 'sales'
      : 'overview';

  const openReceivables = invoices
    .filter((i) => !isVoided(i) && i.invoiceType === 'sale' && i.creditAmount > 0)
    .sort((a, b) => b.creditAmount - a.creditAmount)
    .slice(0, 3)
    .map<RootCauseEvidenceItem>((i) => ({
      id: `rc-inv-${i.id}`,
      label: `فاکتور فروش ${i.invoiceNumber} — ${i.partyName}`,
      detail: i.daysOverdue > 0 ? `${toPersianDigits(i.daysOverdue)} روز سررسید گذشته` : 'مانده باز وصول‌نشده',
      amountIrr: i.creditAmount,
      date: i.date,
      docRef: i.invoiceNumber,
      navigateTab: 'invoices',
      kind: 'invoice',
    }));

  const topExpenses = journals
    .filter((j) => (j.accountCode.startsWith('6') || j.accountCode.startsWith('5')) && j.debit > 0)
    .sort((a, b) => b.debit - a.debit)
    .slice(0, 3)
    .map<RootCauseEvidenceItem>((j) => ({
      id: `rc-exp-${j.id}`,
      label: j.description || j.accountName,
      detail: `${j.accountCode} · ${j.accountName}`,
      amountIrr: j.debit,
      date: j.date,
      docRef: j.docNumber,
      navigateTab: 'ledger',
      kind: 'expense',
    }));

  const riskyCheques = cheques
    .filter((c) => c.status === 'برگشتی' || c.status === 'سررسید نزدیک' || (c.type === 'پرداختنی' && c.status === 'در جریان'))
    .sort((a, b) => b.amount - a.amount)
    .slice(0, 3)
    .map<RootCauseEvidenceItem>((c) => ({
      id: `rc-chk-${c.id}`,
      label: `چک ${c.type} ${toPersianDigits(c.chequeNumber)} — ${c.party}`,
      detail: `وضعیت: ${c.status} · سررسید ${toPersianDigits(c.dueDate)}`,
      amountIrr: c.amount,
      date: c.dueDate,
      docRef: c.chequeNumber,
      navigateTab: 'assets',
      kind: 'cheque',
    }));

  if (metric === 'cash') {
    const evidences = [...openReceivables.slice(0, 2), ...riskyCheques.slice(0, 1)].slice(0, 3);
    const total = evidences.reduce((s, e) => s + e.amountIrr, 0);
    return {
      metric,
      headline: 'ریشه‌یابی فشار نقدینگی و مانده درگیر',
      summary:
        evidences.length > 0
          ? `بخش اصلی نقدینگی درگیر (حدود ${formatMoney(total, currencyUnit)}) مربوط به فاکتورهای باز و چک‌های حساس زیر است.`
          : 'مورد پرریسک یا مطالبه باز سنگینی برای توضیح فشار نقدینگی پیدا نشد.',
      evidences,
    };
  }

  if (metric === 'profit') {
    const evidences = [...topExpenses.slice(0, 3)];
    const total = evidences.reduce((s, e) => s + e.amountIrr, 0);
    return {
      metric,
      headline: 'بزرگ‌ترین عوامل کاهش سود و افزایش هزینه',
      summary:
        evidences.length > 0
          ? `سه قلم هزینه / بهای تمام‌شده اول جمعاً ${formatMoney(total, currencyUnit)} از حاشیه سود را کاهش داده‌اند.`
          : 'سند هزینه معناداری برای ریشه‌یابی سود در دفاتر ثبت نشده است.',
      evidences,
    };
  }

  const evidences = [...openReceivables.slice(0, 2), ...topExpenses.slice(0, 1)].slice(0, 3);
  return {
    metric,
    headline: 'تحلیل ریشه‌ای عوامل موثر بر عملکرد فروش و مالی',
    summary:
      evidences.length > 0
        ? 'سه مدرک کلیدی زیر بیشترین اثر را روی مانده دریافتنی، فروش یا هزینه دوره داشته‌اند.'
        : 'داده کافی برای ریشه‌یابی اسناد کلیدی یافت نشد.',
    evidences,
  };
}

/* ============================================================================
 * 3. 10-Second Customer 360 Brief (خلاصه ۱۰ ثانیه‌ای مشتری قبل از تماس)
 * ============================================================================ */

export interface Customer360Brief {
  partyId: string;
  partyName: string;
  partyPhone: string;
  lifetimeSalesIrr: number;
  invoiceCount: number;
  openDebtIrr: number;
  overdueCount: number;
  avgDelayDays: number;
  bouncedChequesCount: number;
  bouncedChequesIrr: number;
  favoriteSkus: { name: string; totalQty: number }[];
  riskLevel: 'low' | 'medium' | 'high';
  talkingPoint: string;
}

export function buildCustomer360Brief(input: {
  party: PartyRecord;
  invoices: InvoiceRecord[];
  cheques: ChequeItem[];
  currencyUnit: CurrencyUnit;
}): Customer360Brief {
  const { party, invoices, cheques, currencyUnit } = input;
  const pNorm = normFa(party.name);

  const partyInvoices = invoices.filter(
    (i) => !isVoided(i) && i.invoiceType === 'sale' && normFa(i.partyName) === pNorm
  );
  const lifetimeSalesIrr = partyInvoices.reduce((s, i) => s + i.amount, 0);
  const openDebtIrr = partyInvoices.reduce((s, i) => s + Math.max(0, i.creditAmount), 0);
  const overdueInvoices = partyInvoices.filter((i) => i.daysOverdue > 0 && i.creditAmount > 0);
  const avgDelayDays =
    overdueInvoices.length > 0
      ? Math.round(overdueInvoices.reduce((s, i) => s + i.daysOverdue, 0) / overdueInvoices.length)
      : 0;

  const skuTotals = new Map<string, { name: string; totalQty: number }>();
  for (const inv of partyInvoices) {
    for (const it of inv.items) {
      const key = it.sku || it.productName;
      const cur = skuTotals.get(key) ?? { name: it.productName, totalQty: 0 };
      cur.totalQty += it.quantity;
      skuTotals.set(key, cur);
    }
  }
  const favoriteSkus = Array.from(skuTotals.values())
    .sort((a, b) => b.totalQty - a.totalQty)
    .slice(0, 3);

  const bouncedCheques = cheques.filter(
    (c) => normFa(c.party) === pNorm && c.status === 'برگشتی'
  );
  const bouncedChequesIrr = bouncedCheques.reduce((s, c) => s + c.amount, 0);

  const overLimit = party.creditLimit > 0 && openDebtIrr > party.creditLimit;
  const riskLevel: Customer360Brief['riskLevel'] =
    bouncedCheques.length > 0 || avgDelayDays > 30 || overLimit
      ? 'high'
      : openDebtIrr > 0 && avgDelayDays > 7
      ? 'medium'
      : 'low';

  let talkingPoint = '';
  if (bouncedCheques.length > 0) {
    talkingPoint = `ابتدا درباره تعیین تکلیف ${toPersianDigits(bouncedCheques.length)} چک برگشتی (${formatMoney(bouncedChequesIrr, currencyUnit)}) با لحن قاطع اما محترمانه گفتگو کنید و از ثبت سفارش اعتباری جدید خودداری کنید.`;
  } else if (overdueInvoices.length > 0) {
    talkingPoint = `بدهی باز ${formatMoney(openDebtIrr, currencyUnit)} با میانگین تأخیر ${toPersianDigits(avgDelayDays)} روز دارد؛ پیشنهاد تسویه مرحله‌ای همزمان با سفارش مجدد ${favoriteSkus[0]?.name ? `«${favoriteSkus[0].name}»` : 'کالای محبوبش'} بدهید.`;
  } else if (lifetimeSalesIrr > 0) {
    talkingPoint = `مشتری خوش‌حساب با خرید کل ${formatMoney(lifetimeSalesIrr, currencyUnit)}! بهترین فرصت برای پیشنهاد خرید عمده یا معرفی کالاهای مکمل کنار ${favoriteSkus[0]?.name ? `«${favoriteSkus[0].name}»` : 'سبد قبلی'} است.`;
  } else {
    talkingPoint = `هنوز فاکتور فروش قطعی برای این طرف‌حساب ثبت نشده؛ اولین تماس را روی معرفی لیست قیمت متناسب با سطح «${party.priceTier}» متمرکز کنید.`;
  }

  return {
    partyId: party.id,
    partyName: party.name,
    partyPhone: party.phone,
    lifetimeSalesIrr,
    invoiceCount: partyInvoices.length,
    openDebtIrr,
    overdueCount: overdueInvoices.length,
    avgDelayDays,
    bouncedChequesCount: bouncedCheques.length,
    bouncedChequesIrr,
    favoriteSkus,
    riskLevel,
    talkingPoint,
  };
}

/* ============================================================================
 * 4. Contextual Page Analyzer (تحلیل این صفحه)
 * ============================================================================ */

export interface PageContextInsight {
  tab: NavTab;
  title: string;
  bullets: string[];
  actionLabel?: string;
  actionTab?: NavTab;
}

export function buildPageContextAnalysis(input: {
  tab: NavTab;
  invoices: InvoiceRecord[];
  inventory: InventoryItem[];
  journals: JournalEntry[];
  cheques: ChequeItem[];
  parties: PartyRecord[];
  currencyUnit: CurrencyUnit;
}): PageContextInsight {
  const { tab, invoices, inventory, journals, cheques, parties, currencyUnit } = input;
  const activeInv = invoices.filter((i) => !isVoided(i));

  if (tab === 'invoices') {
    const open = activeInv.filter((i) => i.invoiceType === 'sale' && i.creditAmount > 0);
    const overdue = open.filter((i) => i.daysOverdue > 0);
    const openSum = open.reduce((s, i) => s + i.creditAmount, 0);
    return {
      tab,
      title: 'تحلیل سریع صفحه فاکتورها',
      bullets: [
        `${toPersianDigits(open.length)} فاکتور فروش باز به جمع ${formatMoney(openSum, currencyUnit)} منتظر تسویه است.`,
        overdue.length > 0
          ? `${toPersianDigits(overdue.length)} فاکتور سررسید گذشته دارید؛ اولویت پیگیری را با بزرگ‌ترین مانده‌ها شروع کنید.`
          : 'فاکتور سررسید گذشته‌ای دیده نمی‌شود؛ جریان وصول منظم است.',
      ],
      actionLabel: 'رفتن به پیگیری مشتریان',
      actionTab: 'parties',
    };
  }

  if (tab === 'inventory') {
    const lowStock = inventory.filter((it) => it.qtyOnHand <= it.reorderPoint);
    const stockValue = inventory.reduce((s, it) => s + it.totalValue, 0);
    return {
      tab,
      title: 'تحلیل سریع وضعیت انبار',
      bullets: [
        `ارزش کل موجودی فعلی: ${formatMoney(stockValue, currencyUnit)} در ${toPersianDigits(inventory.length)} قلم کالا.`,
        lowStock.length > 0
          ? `${toPersianDigits(lowStock.length)} کالا در نقطه سفارش یا کمتر هستند (${lowStock.slice(0, 2).map((x) => x.name).join('، ')}).`
          : 'همه کالاها بالاتر از نقطه سفارش قرار دارند.',
      ],
    };
  }

  if (tab === 'ledger') {
    const drafts = journals.filter((j) => j.status === 'پیش‌نویس');
    const unbalanced = new Map<string, number>();
    for (const j of journals) {
      unbalanced.set(j.docNumber, (unbalanced.get(j.docNumber) ?? 0) + (j.debit - j.credit));
    }
    const badDocs = Array.from(unbalanced.values()).filter((v) => Math.abs(v) > 1).length;
    return {
      tab,
      title: 'تحلیل سریع دفتر روزنامه',
      bullets: [
        `${toPersianDigits(drafts.length)} ردیف سند پیش‌نویس در انتظار بررسی و قطعی‌سازی است.`,
        badDocs > 0
          ? `${toPersianDigits(badDocs)} سند نامتوازن یافت شد؛ قبل از گزارش پایان دوره اصلاح شوند.`
          : 'همه اسناد ثبت‌شده کاملاً تراز هستند.',
      ],
    };
  }

  if (tab === 'assets') {
    const bounced = cheques.filter((c) => c.status === 'برگشتی');
    const soon = cheques.filter((c) => c.status === 'سررسید نزدیک');
    return {
      tab,
      title: 'تحلیل سریع چک‌ها و دارایی‌ها',
      bullets: [
        `${toPersianDigits(soon.length)} چک در آستانه سررسید است و نیازمند پیگیری بانکی است.`,
        bounced.length > 0
          ? `${toPersianDigits(bounced.length)} چک برگشتی به ارزش ${formatMoney(bounced.reduce((s, c) => s + c.amount, 0), currencyUnit)} نیاز به اقدام فوری دارد.`
          : 'چک برگشتی باز ثبت نشده است.',
      ],
    };
  }

  if (tab === 'parties') {
    const blocked = parties.filter((p) => p.status === 'مسدود').length;
    return {
      tab,
      title: 'تحلیل سریع طرف‌حساب‌ها',
      bullets: [
        `${toPersianDigits(parties.length)} طرف‌حساب فعال و تعریف‌شده در سیستم دارید.`,
        blocked > 0
          ? `${toPersianDigits(blocked)} طرف‌حساب مسدود است؛ پیش از فروش جدید وضعیت تسویه را بررسی کنید.`
          : 'هیچ طرف‌حسابی مسدود نیست؛ از خلاصه ۱۰ ثانیه‌ای هر مشتری قبل از تماس استفاده کنید.',
      ],
    };
  }

  return {
    tab,
    title: 'تحلیل هوشمند نمای فعلی',
    bullets: [
      `مجموع ${toPersianDigits(activeInv.length)} فاکتور فعال و ${toPersianDigits(journals.length)} ردیف سند بررسی شد.`,
      'برای دریافت ترجمه ساده ترازنامه یا ریشه‌یابی سود/نقدینگی می‌توانید از ابزارهای هوشمند پایین همین صفحه استفاده کنید.',
    ],
  };
}

/* ============================================================================
 * 5. Smart Account Coding Suggestion (پیشنهاد هوشمند کد حساب در سند دستی)
 * ============================================================================ */

export interface AccountSuggestion {
  code: string;
  title: string;
  confidence: number;
  reason: string;
}

const KEYWORD_ACCOUNT_MAP: { keywords: string[]; code: string; title: string }[] = [
  { keywords: ['اجاره', 'رهن'], code: '6102', title: 'هزینه اجاره' },
  { keywords: ['حقوق', 'دستمزد', 'پاداش', 'عیدی'], code: '6101', title: 'هزینه حقوق و دستمزد' },
  { keywords: ['برق', 'آب', 'گاز', 'تلفن', 'اینترنت', 'قبض'], code: '6103', title: 'هزینه آب، برق و ارتباطات' },
  { keywords: ['حمل', 'باربری', 'کرایه', 'پیک'], code: '6104', title: 'هزینه حمل و نقل' },
  { keywords: ['تبلیغ', 'بازاریابی', 'کمپین'], code: '6106', title: 'هزینه تبلیغات و بازاریابی' },
  { keywords: ['کارمزد', 'بانک'], code: '6108', title: 'کارمزد و هزینه‌های بانکی' },
  { keywords: ['پذیرایی', 'چای', 'نهار', 'دفتر'], code: '6105', title: 'هزینه ملزومات و پذیرایی' },
  { keywords: ['فروش', 'درآمد'], code: '4101', title: 'فروش کالا' },
  { keywords: ['خرید'], code: '5101', title: 'بهای تمام‌شده کالای فروش‌رفته' },
];

export function suggestAccountForDescription(input: {
  description: string;
  journals: JournalEntry[];
  rules?: AiBusinessRule[];
  availableAccounts?: { code: string; title: string }[];
}): AccountSuggestion[] {
  const { description, journals, rules = [], availableAccounts = [] } = input;
  const q = normFa(description);
  if (q.length < 2) return [];

  const results = new Map<string, AccountSuggestion>();

  // 1) User Business Memory Rules first (highest priority)
  for (const r of rules) {
    if (r.kind === 'account_mapping' && r.keyword && r.accountCode) {
      const kw = normFa(r.keyword);
      if (kw && q.includes(kw)) {
        results.set(r.accountCode, {
          code: r.accountCode,
          title: r.accountName || availableAccounts.find((a) => a.code === r.accountCode)?.title || r.accountCode,
          confidence: 0.98,
          reason: `قاعده حافظه شما («${r.keyword}»)`,
        });
      }
    }
  }

  // 2) Historical journals frequency matching
  const qTokens = q.split(/\s+/).filter((t) => t.length >= 2);
  const histScores = new Map<string, { code: string; title: string; count: number; score: number }>();
  for (const j of journals) {
    const jDesc = normFa(j.description);
    if (!jDesc || !j.accountCode) continue;
    const matchCount = qTokens.filter((t) => jDesc.includes(t)).length;
    if (matchCount === 0) continue;
    const ratio = matchCount / qTokens.length;
    const prev = histScores.get(j.accountCode) ?? {
      code: j.accountCode,
      title: j.accountName,
      count: 0,
      score: 0,
    };
    prev.count += 1;
    prev.score = Math.max(prev.score, ratio);
    histScores.set(j.accountCode, prev);
  }
  const topHist = Array.from(histScores.values())
    .sort((a, b) => b.score * 2 + Math.min(b.count, 5) * 0.2 - (a.score * 2 + Math.min(a.count, 5) * 0.2))
    .slice(0, 3);
  for (const h of topHist) {
    if (!results.has(h.code)) {
      results.set(h.code, {
        code: h.code,
        title: h.title,
        confidence: Math.min(0.92, 0.55 + h.score * 0.3),
        reason: `سابقه ${toPersianDigits(h.count)} سند مشابه`,
      });
    }
  }

  // 3) Persian keyword fallbacks
  for (const kwDef of KEYWORD_ACCOUNT_MAP) {
    if (kwDef.keywords.some((kw) => q.includes(normFa(kw)))) {
      const matchedAcc =
        availableAccounts.find((a) => a.code === kwDef.code) ??
        availableAccounts.find((a) => a.code.startsWith(kwDef.code.slice(0, 2)));
      const code = matchedAcc?.code ?? kwDef.code;
      const title = matchedAcc?.title ?? kwDef.title;
      if (!results.has(code)) {
        results.set(code, {
          code,
          title,
          confidence: 0.72,
          reason: 'تطبیق کلیدواژه حسابداری',
        });
      }
    }
  }

  return Array.from(results.values())
    .sort((a, b) => b.confidence - a.confidence)
    .slice(0, 3);
}

/* ============================================================================
 * 7. Recurring Voucher Detector (تشخیص خودکار اسناد تکراری ماهانه)
 * ============================================================================ */

export interface RecurringVoucherPattern {
  id: string;
  description: string;
  accountCode: string;
  accountName: string;
  averageAmountIrr: number;
  occurrences: number;
  lastDate: string;
  suggestedDraft: JournalEntry;
}

export function detectRecurringVouchers(
  journals: JournalEntry[],
  todayShamsi = getTodayShamsi()
): RecurringVoucherPattern[] {
  // Group debit lines by normalized description + accountCode
  const groups = new Map<
    string,
    { desc: string; accountCode: string; accountName: string; amounts: number[]; dates: string[] }
  >();

  for (const j of journals) {
    if (j.debit <= 0 || !j.description.trim()) continue;
    // Strip trailing month/numbers to group "اجاره دفتر مهر" and "اجاره دفتر آبان"
    const baseKey = normFa(j.description)
      .replace(/(فروردین|اردیبهشت|خرداد|تیر|مرداد|شهریور|مهر|آبان|آذر|دی|بهمن|اسفند|\d{2,4})/g, '')
      .replace(/\s+/g, ' ')
      .trim();
    if (baseKey.length < 3) continue;
    const key = `${j.accountCode}::${baseKey}`;
    const g = groups.get(key) ?? {
      desc: j.description.replace(/(فروردین|اردیبهشت|خرداد|تیر|مرداد|شهریور|مهر|آبان|آذر|دی|بهمن|اسفند)/g, '').trim() || j.description,
      accountCode: j.accountCode,
      accountName: j.accountName,
      amounts: [],
      dates: [],
    };
    g.amounts.push(j.debit);
    g.dates.push(j.date);
    groups.set(key, g);
  }

  const patterns: RecurringVoucherPattern[] = [];
  for (const [key, g] of groups.entries()) {
    if (g.amounts.length < 2) continue;
    const avg = Math.round(g.amounts.reduce((s, a) => s + a, 0) / g.amounts.length);
    const maxDev = Math.max(...g.amounts.map((a) => Math.abs(a - avg) / Math.max(1, avg)));
    if (maxDev > 0.35) continue; // Only consistent recurring expenses/payments

    const sortedDates = [...g.dates].sort();
    const lastDate = sortedDates[sortedDates.length - 1] ?? todayShamsi;
    const docNum = `REC-${String(Date.now()).slice(-4)}-${patterns.length + 1}`;
    const suggestedDraft: JournalEntry = {
      id: `rec-jrn-${patterns.length + 1}-${Date.now()}`,
      docNumber: docNum,
      date: todayShamsi,
      description: `${g.desc} (دوره‌ای)`,
      accountCode: g.accountCode,
      accountName: g.accountName,
      voucherType: 'عمومی',
      debit: avg,
      credit: 0,
      status: 'پیش‌نویس',
      lineItems: [
        {
          accountCode: g.accountCode,
          accountName: g.accountName,
          description: `${g.desc} (دوره‌ای)`,
          debit: avg,
          credit: 0,
        },
        {
          accountCode: '1102',
          accountName: 'موجودی نقد و بانک',
          description: `پرداخت بابت ${g.desc}`,
          debit: 0,
          credit: avg,
        },
      ],
    };

    patterns.push({
      id: `rec-${key}`,
      description: g.desc,
      accountCode: g.accountCode,
      accountName: g.accountName,
      averageAmountIrr: avg,
      occurrences: g.amounts.length,
      lastDate,
      suggestedDraft,
    });
  }

  return patterns.sort((a, b) => b.occurrences - a.occurrences).slice(0, 6);
}

/* ============================================================================
 * 8. FX / Inflation Margin & Pricing Simulator
 * ============================================================================ */

export interface PricingShockItemResult {
  itemId: string;
  sku: string;
  name: string;
  currentCostIrr: number;
  shockedCostIrr: number;
  currentRetailIrr: number;
  currentMarginPct: number;
  shockedMarginPct: number;
  suggestedWholesaleIrr: number;
  suggestedRetailIrr: number;
  atRisk: boolean;
}

export interface FxPricingSimulationResult {
  costShockPct: number;
  targetMarginPct: number;
  atRiskCount: number;
  items: PricingShockItemResult[];
}

export function simulateFxAndCostPricing(input: {
  inventory: InventoryItem[];
  costShockPct: number;
  targetMarginPct: number;
}): FxPricingSimulationResult {
  const { inventory, costShockPct, targetMarginPct } = input;
  const safeTarget = Math.max(1, Math.min(85, targetMarginPct));
  const multiplier = 1 + costShockPct / 100;

  const items: PricingShockItemResult[] = inventory
    .filter((it) => it.fifoUnitCost > 0)
    .map((it) => {
      const currentCostIrr = Math.round(it.fifoUnitCost);
      const shockedCostIrr = Math.round(currentCostIrr * Math.max(0.1, multiplier));
      const currentRetailIrr = getTierUnitPrice(it, 'retail');
      const currentMarginPct =
        currentRetailIrr > 0
          ? Math.round(((currentRetailIrr - currentCostIrr) / currentRetailIrr) * 1000) / 10
          : 0;
      const shockedMarginPct =
        currentRetailIrr > 0
          ? Math.round(((currentRetailIrr - shockedCostIrr) / currentRetailIrr) * 1000) / 10
          : 0;
      // Gross margin formula: price = cost / (1 - targetMargin)
      const suggestedRetailIrr = Math.ceil(shockedCostIrr / (1 - safeTarget / 100) / 1000) * 1000;
      const wholesaleTarget = Math.max(1, safeTarget - 5);
      const suggestedWholesaleIrr =
        Math.ceil(shockedCostIrr / (1 - wholesaleTarget / 100) / 1000) * 1000;

      return {
        itemId: it.id,
        sku: it.sku,
        name: it.name,
        currentCostIrr,
        shockedCostIrr,
        currentRetailIrr,
        currentMarginPct,
        shockedMarginPct,
        suggestedWholesaleIrr,
        suggestedRetailIrr,
        atRisk: shockedMarginPct < safeTarget,
      };
    })
    .sort((a, b) => a.shockedMarginPct - b.shockedMarginPct);

  return {
    costShockPct,
    targetMarginPct: safeTarget,
    atRiskCount: items.filter((x) => x.atRisk).length,
    items,
  };
}

/* ============================================================================
 * 9. Plain-Persian Executive Translator for Balance Sheet & P&L (5 Sentences)
 * ============================================================================ */

export interface PlainStatementSummary {
  revenueIrr: number;
  expenseIrr: number;
  netProfitIrr: number;
  assetsIrr: number;
  liabilitiesIrr: number;
  equityIrr: number;
  workingCapitalIrr: number;
  sentences: string[];
}

export function translateStatementsToPlainPersian(input: {
  journals: JournalEntry[];
  invoices: InvoiceRecord[];
  currencyUnit: CurrencyUnit;
}): PlainStatementSummary {
  const { journals, invoices, currencyUnit } = input;
  let revenueIrr = 0;
  let expenseIrr = 0;
  let assetsIrr = 0;
  let liabilitiesIrr = 0;
  let equityIrr = 0;
  let currentAssetsIrr = 0;
  let currentLiabIrr = 0;

  for (const j of journals) {
    const c = j.accountCode || '';
    if (c.startsWith('4')) revenueIrr += j.credit - j.debit;
    else if (c.startsWith('5') || c.startsWith('6')) expenseIrr += j.debit - j.credit;
    else if (c.startsWith('1')) {
      assetsIrr += j.debit - j.credit;
      if (c.startsWith('11')) currentAssetsIrr += j.debit - j.credit;
    } else if (c.startsWith('2')) {
      liabilitiesIrr += j.credit - j.debit;
      if (c.startsWith('21')) currentLiabIrr += j.credit - j.debit;
    } else if (c.startsWith('3')) {
      equityIrr += j.credit - j.debit;
    }
  }

  // Fallback to invoices if journal revenue hasn't been posted yet
  if (revenueIrr === 0) {
    revenueIrr = invoices
      .filter((i) => !isVoided(i) && i.invoiceType === 'sale')
      .reduce((s, i) => s + i.amount, 0);
  }

  const netProfitIrr = revenueIrr - expenseIrr;
  const workingCapitalIrr = currentAssetsIrr - currentLiabIrr;
  const openReceivables = invoices
    .filter((i) => !isVoided(i) && i.invoiceType === 'sale' && i.creditAmount > 0)
    .reduce((s, i) => s + i.creditAmount, 0);

  const sentences = [
    netProfitIrr >= 0
      ? `۱) کسب‌وکار در دوره ثبت‌شده به سود خالص حدود ${formatMoney(netProfitIrr, currencyUnit)} رسیده است (درآمد ${formatMoney(revenueIrr, currencyUnit)} در برابر هزینه ${formatMoney(expenseIrr, currencyUnit)}).`
      : `۱) کسب‌وکار فعلاً ${formatMoney(Math.abs(netProfitIrr), currencyUnit)} زیان خالص نشان می‌دهد؛ لازم است هزینه‌ها و حاشیه فروش بازبینی شوند.`,
    `۲) کل دارایی‌های ثبت‌شده ${formatMoney(Math.max(0, assetsIrr), currencyUnit)} است که در مقابل ${formatMoney(Math.max(0, liabilitiesIrr), currencyUnit)} بدهی قرار دارد.`,
    workingCapitalIrr >= 0
      ? `۳) سرمایه در گردش مثبت (${formatMoney(workingCapitalIrr, currencyUnit)}) نشان می‌دهد توان پرداخت بدهی‌های کوتاه‌مدت در وضعیت مناسبی است.`
      : `۳) سرمایه در گردش منفی (${formatMoney(Math.abs(workingCapitalIrr), currencyUnit)}) هشدار می‌دهد فشار نقدی کوتاه‌مدت وجود دارد.`,
    `۴) حقوق صاحبان سرمایه (ارزش خالص دفتری کسب‌وکار پس از کسر بدهی‌ها) حدود ${formatMoney(Math.max(0, equityIrr || assetsIrr - liabilitiesIrr), currencyUnit)} برآورد می‌شود.`,
    openReceivables > 0
      ? `۵) مبلغ ${formatMoney(openReceivables, currencyUnit)} در فاکتورهای فروش باز قفل شده است؛ وصول این رقم سریع‌ترین راه تقویت نقدینگی شماست.`
      : `۵) تمامی فاکتورهای فروش تسویه شده‌اند و سرمایه شما در حساب مشتریان قفل نشده است.`,
  ];

  return {
    revenueIrr,
    expenseIrr,
    netProfitIrr,
    assetsIrr,
    liabilitiesIrr,
    equityIrr,
    workingCapitalIrr,
    sentences,
  };
}

/* ============================================================================
 * 10. Batch Multi-Entry Voucher Parser (ثبت گروهی چند سند با یک پیام)
 * ============================================================================ */

export interface BatchVoucherLineItem {
  id: string;
  direction: 'receipt' | 'expense';
  description: string;
  amountIrr: number;
  debitAccountCode: string;
  debitAccountName: string;
  creditAccountCode: string;
  creditAccountName: string;
  journalEntry: JournalEntry;
}

export function parseBatchVoucherCommands(input: {
  text: string;
  journals: JournalEntry[];
  rules?: AiBusinessRule[];
  todayShamsi?: string;
}): BatchVoucherLineItem[] {
  const { text, journals, rules = [], todayShamsi = getTodayShamsi() } = input;
  const parts = text
    .split(/[\n\r;؛]+|,\s*|،\s*|\s+و\s+(?=(?:خرید|پرداخت|دریافت|واریز|هزینه|قبض|اجاره|حقوق|کرایه|ثبت))/)
    .map((p) => p.trim())
    .filter((p) => p.length >= 4);

  const items: BatchVoucherLineItem[] = [];
  const stamp = String(Date.now()).slice(-4);

  for (const part of parts) {
    const amountIrr = parsePersianMoneyAmount(part);
    if (amountIrr <= 0) continue;
    const pNorm = normFa(part);
    const isReceipt = /(دریافت|واریز|وصول|فروش نقد)/.test(pNorm);
    const direction: 'receipt' | 'expense' = isReceipt ? 'receipt' : 'expense';
    const suggested = suggestAccountForDescription({ description: part, journals, rules })[0];

    const debitAccountCode = isReceipt ? '1102' : suggested?.code || '6105';
    const debitAccountName = isReceipt ? 'موجودی نقد و بانک' : suggested?.title || 'هزینه‌های عمومی';
    const creditAccountCode = isReceipt ? suggested?.code || '1104' : '1102';
    const creditAccountName = isReceipt ? suggested?.title || 'حساب‌های دریافتنی' : 'موجودی نقد و بانک';

    const docNumber = `AI-B-${stamp}-${items.length + 1}`;
    const cleanDesc = part.trim();
    const journalEntry: JournalEntry = {
      id: `batch-jrn-${Date.now()}-${items.length}`,
      docNumber,
      date: todayShamsi,
      description: cleanDesc,
      accountCode: debitAccountCode,
      accountName: debitAccountName,
      voucherType: 'عمومی',
      debit: amountIrr,
      credit: 0,
      status: 'پیش‌نویس',
      lineItems: [
        {
          accountCode: debitAccountCode,
          accountName: debitAccountName,
          description: cleanDesc,
          debit: amountIrr,
          credit: 0,
        },
        {
          accountCode: creditAccountCode,
          accountName: creditAccountName,
          description: cleanDesc,
          debit: 0,
          credit: amountIrr,
        },
      ],
    };

    items.push({
      id: `bvl-${items.length}-${Date.now()}`,
      direction,
      description: cleanDesc,
      amountIrr,
      debitAccountCode,
      debitAccountName,
      creditAccountCode,
      creditAccountName,
      journalEntry,
    });
  }

  return items;
}
