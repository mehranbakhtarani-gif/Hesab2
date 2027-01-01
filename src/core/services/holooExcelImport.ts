import {
  calculateInvoiceTotals,
  getTodayShamsi,
  normalizeDigitsToAscii,
  normalizeFuzzyText,
} from '../domain/accountingData';
import {
  AccountNode,
  BankTransaction,
  ChequeItem,
  CostCenterRecord,
  EmployeeRecord,
  FixedAsset,
  ImportDossier,
  InventoryItem,
  InvoiceItem,
  InvoiceRecord,
  InvoiceType,
  JournalEntry,
  PartyRecord,
  VoucherType,
} from '../domain/types';

export interface ExcelImportParseResult<T> {
  items: T[];
  totalDataRows: number;
  skippedCount: number;
  usedHeaderMapping: boolean;
  matchedColumns: string[];
  warnings?: string[];
}

function parseNumericCell(raw: string | undefined, fallback = 0): number {
  if (!raw) return fallback;
  const normalized = normalizeDigitsToAscii(String(raw))
    .replace(/[,٬\s]/g, '')
    .replace(/[^\d.-]/g, '');
  if (!normalized || normalized === '-' || normalized === '.') return fallback;
  const n = Number(normalized);
  return Number.isFinite(n) ? n : fallback;
}

function cleanHeaderToken(raw: string): string {
  return normalizeFuzzyText(raw || '')
    .replace(/[_()\[\]:.\-ـ]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function findHeaderColumnIndex(
  headers: string[],
  exactTerms: string[],
  partialTerms: string[]
): number {
  const cleaned = headers.map(cleanHeaderToken);
  const normExact = exactTerms.map(cleanHeaderToken).filter(Boolean);
  const normPartial = partialTerms.map(cleanHeaderToken).filter(Boolean);
  for (let i = 0; i < cleaned.length; i += 1) {
    if (normExact.some((t) => cleaned[i] === t)) return i;
  }
  for (let i = 0; i < cleaned.length; i += 1) {
    if (normPartial.some((t) => cleaned[i].includes(t))) return i;
  }
  return -1;
}

const INVENTORY_FIELD_LABELS: Record<string, string> = {
  sku: 'کد کالا / SKU',
  barcode: 'بارکد',
  name: 'نام کالا',
  category: 'گروه / دسته',
  warehouse: 'انبار',
  qty: 'موجودی',
  unit: 'واحد',
  cost: 'فی خرید / FIFO',
  wholesale: 'فی فروش عمده',
  retail: 'فی فروش خرده',
  reorder: 'نقطه سفارش',
  lot: 'لات',
  shelf: 'قفسه',
  origin: 'کشور سازنده',
  denier: 'دنیه / مشخصه',
};

export function parseHolooInventoryRows(
  rows: string[][]
): ExcelImportParseResult<Omit<InventoryItem, 'id'>> {
  const nonEmptyRows = rows
    .map((r) => r.map((c) => String(c ?? '').trim()))
    .filter((r) => r.some((c) => c.length > 0));
  if (nonEmptyRows.length === 0) {
    return {
      items: [],
      totalDataRows: 0,
      skippedCount: 0,
      usedHeaderMapping: false,
      matchedColumns: [],
    };
  }

  const firstRow = nonEmptyRows[0];
  const headerScore = [
    findHeaderColumnIndex(firstRow, ['کد کالا', 'کد', 'sku', 'کد فني'], ['کد کالا', 'sku', 'کدحساب']),
    findHeaderColumnIndex(firstRow, ['نام کالا', 'شرح کالا', 'نام', 'title', 'name'], ['نام کالا', 'شرح کالا', 'عنوان کالا']),
    findHeaderColumnIndex(firstRow, ['موجودي', 'تعداد', 'مقدار', 'qty', 'stock'], ['موجودي', 'تعداد']),
    findHeaderColumnIndex(firstRow, ['في فروش', 'قيمت فروش', 'قيمت عمده', 'price'], ['قيمت فروش', 'في فروش', 'عمده']),
    findHeaderColumnIndex(firstRow, ['في خريد', 'قيمت خريد', 'بهاي تمام شده', 'fifo', 'cost'], ['قيمت خريد', 'في خريد', 'بهاي']),
  ].filter((idx) => idx >= 0).length;

  const hasHeader =
    headerScore >= 2 ||
    firstRow.some((cell) => {
      const tok = cleanHeaderToken(cell);
      return (
        tok === 'sku' ||
        tok === 'نام کالا' ||
        tok === 'کد کالا' ||
        tok === 'موجودي' ||
        tok === 'قيمت فروش'
      );
    });

  const colMap = hasHeader
    ? {
        sku: findHeaderColumnIndex(firstRow, ['کد کالا', 'کد', 'sku'], ['کد کالا', 'sku']),
        barcode: findHeaderColumnIndex(firstRow, ['بارکد', 'کد فني', 'barcode'], ['بارکد', 'فني']),
        name: findHeaderColumnIndex(firstRow, ['نام کالا', 'شرح کالا', 'نام', 'name', 'title'], ['نام کالا', 'شرح کالا', 'کالا', 'نام']),
        category: findHeaderColumnIndex(firstRow, ['دسته بندي', 'دسته', 'گروه کالا', 'گروه', 'category'], ['گروه', 'دسته']),
        warehouse: findHeaderColumnIndex(firstRow, ['انبار', 'نام انبار', 'warehouse'], ['انبار']),
        qty: findHeaderColumnIndex(firstRow, ['موجودي', 'تعداد', 'مقدار', 'مانده تعداد', 'qty'], ['موجودي', 'تعداد']),
        unit: findHeaderColumnIndex(firstRow, ['واحد', 'واحد سنجش', 'unit'], ['واحد']),
        cost: findHeaderColumnIndex(firstRow, ['في خريد', 'قيمت خريد', 'بهاي fifo', 'بهاي واحد', 'بهاي تمام شده', 'cost'], ['خريد', 'بهاي', 'fifo']),
        wholesale: findHeaderColumnIndex(firstRow, ['في فروش', 'قيمت فروش', 'قيمت عمده', 'في عمده', 'في'], ['فروش', 'عمده', 'قيمت']),
        retail: findHeaderColumnIndex(firstRow, ['قيمت خرده', 'في مصرف کننده', 'مصرف کننده', 'retail'], ['مصرف کننده', 'خرده']),
        reorder: findHeaderColumnIndex(firstRow, ['نقطه سفارش', 'حداقل موجودي', 'حداقل', 'reorder'], ['نقطه سفارش', 'حداقل']),
        lot: findHeaderColumnIndex(firstRow, ['لات', 'شماره لات', 'پارت', 'lot'], ['لات', 'پارت']),
        shelf: findHeaderColumnIndex(firstRow, ['قفسه', 'محل', 'shelf'], ['قفسه', 'راهرو']),
        origin: findHeaderColumnIndex(firstRow, ['کشور', 'کشور سازنده', 'برند', 'origin'], ['کشور', 'سازنده']),
        denier: findHeaderColumnIndex(firstRow, ['دنيه', 'مشخصه فني', 'denier'], ['دنيه', 'توضيحات']),
      }
    : {
        sku: 0,
        barcode: -1,
        name: 1,
        category: 2,
        warehouse: 3,
        qty: 4,
        unit: 5,
        cost: 6,
        wholesale: 7,
        retail: -1,
        reorder: -1,
        lot: 8,
        shelf: 9,
        origin: 10,
        denier: 11,
      };

  const matchedColumns = hasHeader
    ? Object.entries(colMap)
        .filter(([, idx]) => idx >= 0)
        .map(([k]) => INVENTORY_FIELD_LABELS[k] || k)
    : ['ترتیب استاندارد CSV (SKU، نام کالا، دسته، انبار، موجودی، واحد، فی خرید، فی فروش)'];

  const dataRows = hasHeader ? nonEmptyRows.slice(1) : nonEmptyRows;
  const items: Omit<InventoryItem, 'id'>[] = [];
  const warnings: string[] = [];
  let skippedCount = 0;

  for (let i = 0; i < dataRows.length; i += 1) {
    const cols = dataRows[i];
    const readCol = (idx: number) => (idx >= 0 && idx < cols.length ? cols[idx].trim() : '');

    const rawName = readCol(colMap.name);
    const rawSku = normalizeDigitsToAscii(readCol(colMap.sku));
    if (!rawName && !rawSku) {
      skippedCount += 1;
      continue;
    }
    const name = rawName || rawSku;
    if (!name) {
      skippedCount += 1;
      continue;
    }

    const sku = rawSku || `HLO-${1001 + i}`;
    const barcode = normalizeDigitsToAscii(readCol(colMap.barcode)) || `626${String(100000 + i).slice(0, 6)}`;
    const category = readCol(colMap.category) || 'کالای بازرگانی / عمومی';
    const warehouse = readCol(colMap.warehouse) || 'انبار مرکزی FIFO';
    const qtyOnHand = Math.max(0, parseNumericCell(readCol(colMap.qty), 0));
    const unit = readCol(colMap.unit) || 'عدد';

    const rawCost = parseNumericCell(readCol(colMap.cost), 0);
    const rawWholesale = parseNumericCell(readCol(colMap.wholesale), 0);
    const rawRetail = parseNumericCell(readCol(colMap.retail), 0);
    const fifoUnitCost = rawCost > 0 ? Math.round(rawCost) : 0;
    const salePriceWholesale = rawWholesale > 0 ? Math.round(rawWholesale) : 0;
    const salePriceRetail = rawRetail > 0 ? Math.round(rawRetail) : 0;
    const reorderRaw = parseNumericCell(readCol(colMap.reorder), -1);
    const reorderPoint = reorderRaw >= 0 ? Math.round(reorderRaw) : 0;

    if (fifoUnitCost === 0 && qtyOnHand > 0) {
      warnings.push(`ردیف ${i + 1} (${name}): بهای خرید/تمام‌شده وارد نشده است (مقدار ۰ ثبت شد؛ قبل از فروش FIFO مقدار واقعی را وارد کنید).`);
    }
    if (salePriceWholesale === 0 && salePriceRetail === 0) {
      warnings.push(`ردیف ${i + 1} (${name}): قیمت فروش عمده/خرده وارد نشده است.`);
    }

    const lotNumber = readCol(colMap.lot) || 'LOT-1404';
    const shelfLocation = readCol(colMap.shelf) || 'A-01';
    const originCountry = readCol(colMap.origin) || 'ایران';
    const denier = readCol(colMap.denier) || '';

    items.push({
      sku,
      barcode,
      name,
      category,
      warehouse,
      shelfLocation,
      originCountry,
      denier,
      qtyOnHand,
      reorderPoint,
      maxStockLevel: Math.max(0, Math.round(qtyOnHand)),
      unit,
      fifoUnitCost,
      purchasePrice: fifoUnitCost,
      salePriceWholesale,
      salePricePartner: salePriceWholesale,
      salePriceRetail,
      salePriceVip: salePriceWholesale,
      totalValue: Math.round(qtyOnHand * fifoUnitCost),
      lastBatchDate: getTodayShamsi(),
      lotNumber,
      cartonCount: qtyOnHand > 0 ? Math.max(1, Math.round(qtyOnHand / 25)) : 0,
      bobbinCount: 0,
    });
  }

  return {
    items,
    totalDataRows: dataRows.length,
    skippedCount,
    usedHeaderMapping: hasHeader,
    matchedColumns,
    warnings,
  };
}

const PARTY_FIELD_LABELS: Record<string, string> = {
  code: 'کد تفصیلی / طرف‌حساب',
  name: 'نام طرف‌حساب',
  partyType: 'نوع طرف‌حساب',
  nationalId: 'کد / شناسه ملی',
  economicCode: 'کد اقتصادی',
  registrationNumber: 'شماره ثبت',
  postalCode: 'کد پستی',
  phone: 'تلفن / موبایل',
  email: 'ایمیل',
  city: 'شهر',
  address: 'آدرس',
  creditLimit: 'سقف اعتبار',
  openingBalance: 'مانده اول دوره',
  discountPct: 'درصد تخفیف',
};

export function parseHolooPartyRows(rows: string[][]): ExcelImportParseResult<PartyRecord> {
  const nonEmptyRows = rows
    .map((r) => r.map((c) => String(c ?? '').trim()))
    .filter((r) => r.some((c) => c.length > 0));
  if (nonEmptyRows.length === 0) {
    return {
      items: [],
      totalDataRows: 0,
      skippedCount: 0,
      usedHeaderMapping: false,
      matchedColumns: [],
    };
  }

  const firstRow = nonEmptyRows[0];
  const headerScore = [
    findHeaderColumnIndex(firstRow, ['کد تفصيلي', 'کد طرف حساب', 'کد حساب', 'کد مشتري', 'کد', 'code'], ['کد تفصيلي', 'کد مشتري', 'کد طرف']),
    findHeaderColumnIndex(firstRow, ['نام طرف حساب', 'نام مشتري', 'نام', 'عنوان', 'name'], ['نام طرف', 'نام مشتري', 'نام و نام', 'نام']),
    findHeaderColumnIndex(firstRow, ['موبايل', 'تلفن همراه', 'تلفن', 'شماره تماس', 'phone', 'mobile'], ['موبايل', 'تلفن', 'تماس']),
    findHeaderColumnIndex(firstRow, ['شناسه ملي', 'کد ملي', 'nationalid'], ['ملي']),
    findHeaderColumnIndex(firstRow, ['مانده اول دوره', 'مانده حساب', 'مانده', 'balance'], ['مانده']),
  ].filter((idx) => idx >= 0).length;

  const hasHeader =
    headerScore >= 2 ||
    firstRow.some((cell) => {
      const tok = cleanHeaderToken(cell);
      return (
        tok === 'نام طرف حساب' ||
        tok === 'نام مشتري' ||
        tok === 'کد تفصيلي' ||
        tok === 'نام' ||
        tok === 'name'
      );
    });

  const colMap = hasHeader
    ? {
        code: findHeaderColumnIndex(firstRow, ['کد تفصيلي', 'کد طرف حساب', 'کد حساب', 'کد مشتري', 'کد', 'code'], ['کد تفصيلي', 'کد مشتري', 'کد طرف', 'code']),
        name: findHeaderColumnIndex(firstRow, ['نام طرف حساب', 'نام مشتري', 'نام و نام خانوادگي', 'نام', 'عنوان', 'name'], ['نام طرف', 'نام مشتري', 'نام کامل', 'نام']),
        partyType: findHeaderColumnIndex(firstRow, ['نوع', 'گروه طرف حساب', 'نقش', 'type'], ['نوع', 'گروه']),
        nationalId: findHeaderColumnIndex(firstRow, ['شناسه ملي', 'کد ملي', 'nationalid'], ['ملي']),
        economicCode: findHeaderColumnIndex(firstRow, ['کد اقتصادي', 'شماره اقتصادي', 'economiccode'], ['اقتصادي']),
        registrationNumber: findHeaderColumnIndex(firstRow, ['شماره ثبت', 'کد ثبت', 'registration'], ['ثبت']),
        postalCode: findHeaderColumnIndex(firstRow, ['کد پستي', 'پستي', 'postalcode', 'zip'], ['پستي']),
        phone: findHeaderColumnIndex(firstRow, ['موبايل', 'تلفن همراه', 'تلفن', 'شماره تماس', 'mobile', 'phone'], ['موبايل', 'تلفن', 'همراه']),
        email: findHeaderColumnIndex(firstRow, ['ايميل', 'پست الکترونيک', 'email'], ['ايميل', 'email']),
        city: findHeaderColumnIndex(firstRow, ['شهر', 'شهرستان', 'city'], ['شهر']),
        address: findHeaderColumnIndex(firstRow, ['آدرس', 'نشاني', 'address'], ['آدرس', 'نشاني']),
        creditLimit: findHeaderColumnIndex(firstRow, ['سقف اعتبار', 'اعتبار', 'creditlimit'], ['سقف اعتبار', 'اعتبار']),
        openingBalance: findHeaderColumnIndex(firstRow, ['مانده اول دوره', 'مانده حساب', 'مانده', 'بدهي قبلي', 'balance'], ['مانده']),
        discountPct: findHeaderColumnIndex(firstRow, ['درصد تخفيف', 'تخفيف', 'discount'], ['تخفيف']),
      }
    : {
        code: 0,
        name: 1,
        partyType: 2,
        nationalId: 3,
        economicCode: 4,
        registrationNumber: -1,
        postalCode: -1,
        phone: 5,
        email: -1,
        city: 6,
        address: -1,
        creditLimit: 7,
        openingBalance: 8,
        discountPct: -1,
      };

  const matchedColumns = hasHeader
    ? Object.entries(colMap)
        .filter(([, idx]) => idx >= 0)
        .map(([k]) => PARTY_FIELD_LABELS[k] || k)
    : ['ترتیب استاندارد CSV (کد، نام، نوع، شناسه ملی، کد اقتصادی، تلفن، شهر، سقف اعتبار، مانده)'];

  const dataRows = hasHeader ? nonEmptyRows.slice(1) : nonEmptyRows;
  const items: PartyRecord[] = [];
  let skippedCount = 0;

  for (let i = 0; i < dataRows.length; i += 1) {
    const cols = dataRows[i];
    const readCol = (idx: number) => (idx >= 0 && idx < cols.length ? cols[idx].trim() : '');
    const name = readCol(colMap.name);
    if (!name) {
      skippedCount += 1;
      continue;
    }
    const code = normalizeDigitsToAscii(readCol(colMap.code)) || `P-${300 + i}`;
    const typeRaw = normalizeFuzzyText(readCol(colMap.partyType));
    const partyType: PartyRecord['partyType'] =
      typeRaw.includes(normalizeFuzzyText('تامین')) ||
      typeRaw.includes(normalizeFuzzyText('تأمین')) ||
      typeRaw.includes('vendor') ||
      typeRaw.includes(normalizeFuzzyText('فروشنده'))
        ? 'vendor'
        : typeRaw.includes(normalizeFuzzyText('بازاریاب')) ||
          typeRaw.includes('broker') ||
          typeRaw.includes(normalizeFuzzyText('واسطه'))
        ? 'broker'
        : typeRaw.includes(normalizeFuzzyText('هر دو')) ||
          typeRaw.includes('both') ||
          typeRaw.includes(normalizeFuzzyText('مشترک'))
        ? 'both'
        : 'customer';

    const nationalId = normalizeDigitsToAscii(readCol(colMap.nationalId)).replace(/\s+/g, '');
    const economicCode = normalizeDigitsToAscii(readCol(colMap.economicCode)).replace(/\s+/g, '');
    const registrationNumber = normalizeDigitsToAscii(readCol(colMap.registrationNumber)).replace(/\s+/g, '');
    const postalCode = normalizeDigitsToAscii(readCol(colMap.postalCode)).replace(/\s+/g, '');
    const phone = normalizeDigitsToAscii(readCol(colMap.phone)).replace(/\s+/g, '');
    const email = readCol(colMap.email);
    const city = readCol(colMap.city) || 'تهران';
    const address = readCol(colMap.address);
    const creditLimit = Math.max(0, Math.round(parseNumericCell(readCol(colMap.creditLimit), 0)));
    const openingBalance = Math.round(parseNumericCell(readCol(colMap.openingBalance), 0));
    const discountPct = Math.max(0, Math.min(100, parseNumericCell(readCol(colMap.discountPct), 0)));

    items.push({
      id: `p-imp-${Date.now()}-${i}`,
      code,
      name,
      partyType,
      nationalId,
      economicCode,
      ...(registrationNumber ? { registrationNumber } : {}),
      ...(postalCode ? { postalCode } : {}),
      phone,
      email,
      city,
      address,
      creditLimit,
      priceTier: 'wholesale',
      discountPct,
      openingBalance,
      status: 'فعال',
    });
  }

  return {
    items,
    totalDataRows: dataRows.length,
    skippedCount,
    usedHeaderMapping: hasHeader,
    matchedColumns,
  };
}

function makeEmptyResult<T>(): ExcelImportParseResult<T> {
  return {
    items: [],
    totalDataRows: 0,
    skippedCount: 0,
    usedHeaderMapping: false,
    matchedColumns: [],
  };
}

function toNonEmptyRows(rows: string[][]): string[][] {
  return rows
    .map((r) => r.map((c) => String(c ?? '').trim()))
    .filter((r) => r.some((c) => c.length > 0));
}

function inferAccountGroupFromCode(code: string, rawGroup: string): AccountNode['group'] {
  const g = normalizeFuzzyText(rawGroup);
  if (g.includes(normalizeFuzzyText('بدهي')) || g.includes('liability')) return 'بدهی';
  if (g.includes(normalizeFuzzyText('سرمايه')) || g.includes('equity')) return 'سرمایه';
  if (g.includes(normalizeFuzzyText('درآمد')) || g.includes('revenue') || g.includes('income')) return 'درآمد';
  if (g.includes(normalizeFuzzyText('هزينه')) || g.includes('expense') || g.includes('cost')) return 'هزینه';
  if (g.includes(normalizeFuzzyText('دارايي')) || g.includes('asset')) return 'دارایی';

  const first = normalizeDigitsToAscii(code).trim()[0];
  if (first === '3') return 'بدهی';
  if (first === '5') return 'سرمایه';
  if (first === '4' || first === '6') return 'درآمد';
  if (first === '7' || first === '8' || first === '9') return 'هزینه';
  return 'دارایی';
}

function inferAccountLevelFromCode(code: string, rawLevel: string): AccountNode['level'] {
  const lv = normalizeFuzzyText(rawLevel);
  if (lv.includes(normalizeFuzzyText('گروه')) || lv === 'group') return 'group';
  if (lv.includes(normalizeFuzzyText('کل')) || lv === 'kol') return 'kol';
  if (lv.includes(normalizeFuzzyText('معين')) || lv === 'moein') return 'moein';
  if (lv.includes(normalizeFuzzyText('تفصيل')) || lv === 'tafsili') return 'tafsili';

  const len = normalizeDigitsToAscii(code).replace(/\D/g, '').length;
  if (len <= 1) return 'group';
  if (len <= 3) return 'kol';
  if (len <= 5) return 'moein';
  return 'tafsili';
}

const ACCOUNT_FIELD_LABELS: Record<string, string> = {
  code: 'کد حساب',
  title: 'عنوان سرفصل',
  level: 'سطح',
  parentCode: 'کد والد',
  group: 'گروه حساب',
  normalSide: 'ماهیت',
  requiresParty: 'تفصیلی اجباری',
};

export function parseHolooAccountRows(rows: string[][]): ExcelImportParseResult<AccountNode> {
  const nonEmptyRows = toNonEmptyRows(rows);
  if (nonEmptyRows.length === 0) return makeEmptyResult();

  const firstRow = nonEmptyRows[0];
  const headerScore = [
    findHeaderColumnIndex(firstRow, ['کد حساب', 'کد سرفصل', 'کد', 'code'], ['کد حساب', 'کد سرفصل']),
    findHeaderColumnIndex(firstRow, ['عنوان سرفصل', 'نام حساب', 'عنوان حساب', 'عنوان', 'title'], ['عنوان', 'نام حساب', 'سرفصل']),
    findHeaderColumnIndex(firstRow, ['گروه حساب', 'گروه', 'group'], ['گروه']),
    findHeaderColumnIndex(firstRow, ['ماهيت', 'طرف', 'normalside'], ['ماهيت']),
    findHeaderColumnIndex(firstRow, ['تفصيلي اجباري', 'تفصيلي', 'requiresparty'], ['تفصيلي']),
  ].filter((idx) => idx >= 0).length;

  const hasHeader =
    headerScore >= 2 ||
    firstRow.some((cell) => {
      const tok = cleanHeaderToken(cell);
      return tok === 'کد حساب' || tok === 'عنوان سرفصل' || tok === 'نام حساب';
    });

  const colMap = hasHeader
    ? {
        code: findHeaderColumnIndex(firstRow, ['کد حساب', 'کد سرفصل', 'کد', 'code'], ['کد حساب', 'سرفصل', 'کد']),
        title: findHeaderColumnIndex(firstRow, ['عنوان سرفصل', 'نام حساب', 'عنوان حساب', 'عنوان', 'نام', 'title'], ['عنوان', 'نام حساب', 'سرفصل']),
        level: findHeaderColumnIndex(firstRow, ['سطح', 'level'], ['سطح']),
        parentCode: findHeaderColumnIndex(firstRow, ['کد والد', 'سرفصل والد', 'والد', 'parentcode'], ['والد']),
        group: findHeaderColumnIndex(firstRow, ['گروه حساب', 'گروه', 'group'], ['گروه']),
        normalSide: findHeaderColumnIndex(firstRow, ['ماهيت', 'ماهيت حساب', 'normalside'], ['ماهيت']),
        requiresParty: findHeaderColumnIndex(firstRow, ['تفصيلي اجباري', 'تفصيلي', 'نیاز به تفصیلی', 'requiresparty'], ['تفصيلي']),
      }
    : {
        code: 0,
        title: 1,
        level: 2,
        parentCode: 3,
        group: 4,
        normalSide: 5,
        requiresParty: 6,
      };

  const matchedColumns = hasHeader
    ? Object.entries(colMap)
        .filter(([, idx]) => idx >= 0)
        .map(([k]) => ACCOUNT_FIELD_LABELS[k] || k)
    : ['ترتیب استاندارد CSV (کد حساب، عنوان، سطح، کد والد، گروه، ماهیت، تفصیلی)'];

  const dataRows = hasHeader ? nonEmptyRows.slice(1) : nonEmptyRows;
  const items: AccountNode[] = [];
  let skippedCount = 0;

  for (let i = 0; i < dataRows.length; i += 1) {
    const cols = dataRows[i];
    const readCol = (idx: number) => (idx >= 0 && idx < cols.length ? cols[idx].trim() : '');
    const code = normalizeDigitsToAscii(readCol(colMap.code)).replace(/\s+/g, '');
    const title = readCol(colMap.title);
    if (!code || !title) {
      skippedCount += 1;
      continue;
    }
    const level = inferAccountLevelFromCode(code, readCol(colMap.level));
    const group = inferAccountGroupFromCode(code, readCol(colMap.group));
    const sideRaw = normalizeFuzzyText(readCol(colMap.normalSide));
    const normalSide: AccountNode['normalSide'] =
      sideRaw.includes('بس') || sideRaw.includes(normalizeFuzzyText('بستانکار')) || sideRaw.includes('credit')
        ? 'بس'
        : sideRaw.includes('بد') || sideRaw.includes(normalizeFuzzyText('بدهکار')) || sideRaw.includes('debit')
        ? 'بد'
        : group === 'بدهی' || group === 'سرمایه' || group === 'درآمد'
        ? 'بس'
        : 'بد';

    const parentCodeRaw = normalizeDigitsToAscii(readCol(colMap.parentCode)).replace(/\s+/g, '');
    const parentCode =
      parentCodeRaw || (code.length > 3 ? code.slice(0, 3) : code.length > 1 ? code.slice(0, 1) : undefined);

    const reqRaw = normalizeFuzzyText(readCol(colMap.requiresParty));
    const requiresParty =
      reqRaw === normalizeFuzzyText('بله') ||
      reqRaw === 'yes' ||
      reqRaw === 'true' ||
      reqRaw === '1' ||
      reqRaw.includes(normalizeFuzzyText('اجباري'));

    items.push({
      code,
      title,
      level,
      parentCode,
      group,
      normalSide,
      requiresParty,
    });
  }

  return {
    items,
    totalDataRows: dataRows.length,
    skippedCount,
    usedHeaderMapping: hasHeader,
    matchedColumns,
  };
}

function parseInvoiceTypeToken(raw: string): InvoiceType {
  const norm = normalizeFuzzyText(raw);
  if (
    (norm.includes(normalizeFuzzyText('برگشت')) && norm.includes(normalizeFuzzyText('خريد'))) ||
    (norm.includes(normalizeFuzzyText('مرجوع')) && norm.includes(normalizeFuzzyText('خريد'))) ||
    norm === 'purchase_return'
  ) {
    return 'purchase_return';
  }
  if (
    norm.includes(normalizeFuzzyText('برگشت')) ||
    norm.includes(normalizeFuzzyText('مرجوع')) ||
    norm === 'sale_return'
  ) {
    return 'sale_return';
  }
  if (norm.includes(normalizeFuzzyText('پيش فاکتور')) || norm === 'proforma') return 'proforma';
  if (norm.includes(normalizeFuzzyText('ضايعات')) || norm === 'waste') return 'waste';
  if (norm.includes(normalizeFuzzyText('خريد')) || norm === 'purchase') return 'purchase';
  return 'sale';
}

const INVOICE_FIELD_LABELS: Record<string, string> = {
  invoiceNumber: 'شماره فاکتور',
  invoiceType: 'نوع فاکتور',
  partyName: 'طرف‌حساب',
  date: 'تاریخ',
  sku: 'کد کالا',
  productName: 'نام کالا',
  quantity: 'تعداد',
  unit: 'واحد',
  unitPrice: 'فی',
  discountPct: 'درصد تخفیف',
  vatPct: 'درصد مالیات',
  paidAmount: 'مبلغ پرداختی',
  warehouse: 'انبار',
  notes: 'توضیحات',
};

export function parseHolooInvoiceRows(rows: string[][]): ExcelImportParseResult<InvoiceRecord> {
  const nonEmptyRows = toNonEmptyRows(rows);
  if (nonEmptyRows.length === 0) return makeEmptyResult();

  const firstRow = nonEmptyRows[0];
  const headerScore = [
    findHeaderColumnIndex(firstRow, ['شماره فاکتور', 'شماره سند', 'invoice'], ['شماره فاکتور']),
    findHeaderColumnIndex(firstRow, ['طرف حساب', 'مشتري', 'نام مشتري', 'نام طرف حساب'], ['طرف حساب', 'مشتري']),
    findHeaderColumnIndex(firstRow, ['نام کالا', 'شرح کالا', 'شرح'], ['نام کالا', 'شرح کالا']),
    findHeaderColumnIndex(firstRow, ['تعداد', 'مقدار', 'qty'], ['تعداد', 'مقدار']),
    findHeaderColumnIndex(firstRow, ['في', 'قيمت واحد', 'في فروش', 'قيمت'], ['في', 'قيمت']),
  ].filter((idx) => idx >= 0).length;

  const hasHeader =
    headerScore >= 2 ||
    firstRow.some((cell) => {
      const tok = cleanHeaderToken(cell);
      return tok === 'شماره فاکتور' || tok === 'طرف حساب' || tok === 'نام کالا';
    });

  const colMap = hasHeader
    ? {
        invoiceNumber: findHeaderColumnIndex(firstRow, ['شماره فاکتور', 'شماره', 'invoicenumber'], ['شماره فاکتور']),
        invoiceType: findHeaderColumnIndex(firstRow, ['نوع فاکتور', 'نوع', 'invoicetype'], ['نوع فاکتور', 'نوع']),
        partyName: findHeaderColumnIndex(firstRow, ['طرف حساب', 'مشتري', 'نام طرف حساب', 'نام مشتري', 'party'], ['طرف حساب', 'مشتري']),
        date: findHeaderColumnIndex(firstRow, ['تاريخ فاکتور', 'تاريخ', 'date'], ['تاريخ']),
        sku: findHeaderColumnIndex(firstRow, ['کد کالا', 'sku'], ['کد کالا', 'sku']),
        productName: findHeaderColumnIndex(firstRow, ['نام کالا', 'شرح کالا', 'کالا', 'شرح'], ['نام کالا', 'شرح کالا', 'کالا']),
        quantity: findHeaderColumnIndex(firstRow, ['تعداد', 'مقدار', 'qty'], ['تعداد', 'مقدار']),
        unit: findHeaderColumnIndex(firstRow, ['واحد', 'unit'], ['واحد']),
        unitPrice: findHeaderColumnIndex(firstRow, ['في', 'قيمت واحد', 'قيمت', 'في فروش', 'unitprice'], ['في', 'قيمت']),
        discountPct: findHeaderColumnIndex(firstRow, ['درصد تخفيف', 'تخفيف', 'discount'], ['تخفيف']),
        vatPct: findHeaderColumnIndex(firstRow, ['درصد ماليات', 'ماليات', 'ارزش افزوده', 'vat'], ['ماليات', 'ارزش افزوده']),
        paidAmount: findHeaderColumnIndex(firstRow, ['مبلغ پرداختي', 'پرداختي', 'دريافتي', 'نقدي', 'paid'], ['پرداختي', 'دريافتي']),
        warehouse: findHeaderColumnIndex(firstRow, ['انبار', 'نام انبار', 'warehouse'], ['انبار']),
        notes: findHeaderColumnIndex(firstRow, ['توضيحات', 'بابت', 'شرح فاکتور', 'notes'], ['توضيحات', 'بابت']),
      }
    : {
        invoiceNumber: 0,
        invoiceType: 1,
        partyName: 2,
        date: 3,
        sku: 4,
        productName: 5,
        quantity: 6,
        unit: 7,
        unitPrice: 8,
        discountPct: 9,
        vatPct: 10,
        paidAmount: 11,
        warehouse: 12,
        notes: 13,
      };

  const matchedColumns = hasHeader
    ? Object.entries(colMap)
        .filter(([, idx]) => idx >= 0)
        .map(([k]) => INVOICE_FIELD_LABELS[k] || k)
    : ['ترتیب استاندارد CSV (شماره فاکتور، نوع، طرف‌حساب، تاریخ، کد کالا، نام کالا، تعداد، واحد، فی)'];

  const dataRows = hasHeader ? nonEmptyRows.slice(1) : nonEmptyRows;
  let skippedCount = 0;

  interface GroupedInvoiceDraft {
    invoiceNumber: string;
    invoiceType: InvoiceType;
    partyName: string;
    date: string;
    warehouse: string;
    notes: string;
    paidAmount: number;
    items: InvoiceItem[];
  }

  const groups = new Map<string, GroupedInvoiceDraft>();
  const orderedKeys: string[] = [];

  for (let i = 0; i < dataRows.length; i += 1) {
    const cols = dataRows[i];
    const readCol = (idx: number) => (idx >= 0 && idx < cols.length ? cols[idx].trim() : '');

    const rawInvNum = normalizeDigitsToAscii(readCol(colMap.invoiceNumber));
    const partyName = readCol(colMap.partyName);
    const productName = readCol(colMap.productName);
    const sku = normalizeDigitsToAscii(readCol(colMap.sku)) || `SKU-${101 + i}`;
    const unitPrice = Math.max(0, Math.round(parseNumericCell(readCol(colMap.unitPrice), 0)));
    const quantity = Math.max(0, parseNumericCell(readCol(colMap.quantity), 1));

    if ((!partyName && !rawInvNum) || (!productName && unitPrice <= 0)) {
      skippedCount += 1;
      continue;
    }

    const invoiceNumber = rawInvNum || `INV-IMP-${1001 + i}`;
    const groupKey = rawInvNum || `ROW-${i}`;
    const invoiceType = parseInvoiceTypeToken(readCol(colMap.invoiceType));
    const date = normalizeDigitsToAscii(readCol(colMap.date)) || getTodayShamsi();
    const warehouse = readCol(colMap.warehouse) || 'انبار مرکزی FIFO';
    const unit = readCol(colMap.unit) || 'عدد';
    const discountPct = Math.min(100, Math.max(0, parseNumericCell(readCol(colMap.discountPct), 0)));
    const vatPct = Math.min(100, Math.max(0, parseNumericCell(readCol(colMap.vatPct), 0)));
    const paidRow = Math.max(0, Math.round(parseNumericCell(readCol(colMap.paidAmount), 0)));
    const notes = readCol(colMap.notes);

    const rawLine = Math.round(quantity * unitPrice);
    const discAmt = Math.round((rawLine * discountPct) / 100);
    const afterDisc = Math.max(0, rawLine - discAmt);
    const vatAmt = Math.round((afterDisc * vatPct) / 100);
    const lineTotal = afterDisc + vatAmt;

    const lineItem: InvoiceItem = {
      id: `imp-item-${Date.now()}-${i}`,
      sku,
      productName: productName || sku,
      quantity: quantity > 0 ? quantity : 1,
      unit,
      unitPrice,
      discountPct,
      vatPct,
      lineTotal,
    };

    const existing = groups.get(groupKey);
    if (existing) {
      existing.items.push(lineItem);
      existing.paidAmount = Math.max(existing.paidAmount, paidRow);
      if (!existing.partyName && partyName) existing.partyName = partyName;
      if (!existing.notes && notes) existing.notes = notes;
    } else {
      groups.set(groupKey, {
        invoiceNumber,
        invoiceType,
        partyName: partyName || 'مشتری متفرقه',
        date,
        warehouse,
        notes,
        paidAmount: paidRow,
        items: [lineItem],
      });
      orderedKeys.push(groupKey);
    }
  }

  const items: InvoiceRecord[] = orderedKeys.map((key, idx) => {
    const g = groups.get(key)!;
    const totals = calculateInvoiceTotals({ items: g.items });
    const amount = Math.max(0, totals.grandTotal);
    const paidAmount = Math.min(amount, Math.max(0, g.paidAmount));
    const creditAmount = Math.max(0, amount - paidAmount);
    const status: InvoiceRecord['status'] =
      g.invoiceType === 'proforma'
        ? 'در انتظار تایید'
        : creditAmount === 0 && amount > 0
        ? 'تسویه شده'
        : 'تایید شده';

    return {
      id: `inv-imp-${Date.now()}-${idx}`,
      invoiceNumber: g.invoiceNumber,
      moadianType: 'type1',
      moadianPattern: '1_sale',
      invoiceType: g.invoiceType,
      partyName: g.partyName,
      warehouse: g.warehouse,
      date: g.date,
      dueDate: g.date,
      subtotal: totals.subtotal,
      discountAmount: totals.discountAmount,
      vatAmount: totals.vatAmount,
      amount,
      paidAmount,
      creditAmount,
      currencyCode: 'IRR',
      exchangeRate: 1,
      daysOverdue: 0,
      status,
      paymentTerms: creditAmount === 0 ? 'نقدی' : paidAmount > 0 ? 'ترکیبی' : 'نسیه',
      notes: g.notes || 'وارد شده از فایل اکسل / هلو',
      items: g.items,
    };
  });

  return {
    items,
    totalDataRows: dataRows.length,
    skippedCount,
    usedHeaderMapping: hasHeader,
    matchedColumns,
  };
}

const FIXED_ASSET_FIELD_LABELS: Record<string, string> = {
  code: 'کد اموال',
  name: 'عنوان دارایی',
  category: 'گروه دارایی',
  acquisitionDate: 'تاریخ خرید',
  cost: 'بهای تمام‌شده',
  accumulatedDepreciation: 'استهلاک انباشته',
  usefulLifeYears: 'عمر مفید',
  method: 'روش استهلاک',
  status: 'وضعیت',
};

export function parseHolooFixedAssetRows(rows: string[][]): ExcelImportParseResult<FixedAsset> {
  const nonEmptyRows = toNonEmptyRows(rows);
  if (nonEmptyRows.length === 0) return makeEmptyResult();

  const firstRow = nonEmptyRows[0];
  const headerScore = [
    findHeaderColumnIndex(firstRow, ['کد اموال', 'کد دارايي', 'کد', 'code'], ['کد اموال', 'کد دارايي']),
    findHeaderColumnIndex(firstRow, ['عنوان دارايي', 'نام دارايي', 'نام', 'عنوان', 'name'], ['عنوان دارايي', 'نام دارايي']),
    findHeaderColumnIndex(firstRow, ['بهاي تمام شده', 'قيمت خريد', 'ارزش', 'cost'], ['بهاي', 'قيمت']),
    findHeaderColumnIndex(firstRow, ['عمر مفيد', 'عمر', 'usefullife'], ['عمر']),
    findHeaderColumnIndex(firstRow, ['روش استهلاک', 'روش', 'method'], ['روش']),
  ].filter((idx) => idx >= 0).length;

  const hasHeader =
    headerScore >= 2 ||
    firstRow.some((cell) => {
      const tok = cleanHeaderToken(cell);
      return tok === 'کد اموال' || tok === 'عنوان دارايي' || tok === 'بهاي تمام شده';
    });

  const colMap = hasHeader
    ? {
        code: findHeaderColumnIndex(firstRow, ['کد اموال', 'کد دارايي', 'کد', 'code'], ['کد اموال', 'کد دارايي', 'کد']),
        name: findHeaderColumnIndex(firstRow, ['عنوان دارايي', 'نام دارايي', 'عنوان', 'نام', 'name'], ['عنوان', 'نام دارايي']),
        category: findHeaderColumnIndex(firstRow, ['گروه دارايي', 'دسته', 'گروه', 'category'], ['گروه', 'دسته']),
        acquisitionDate: findHeaderColumnIndex(firstRow, ['تاريخ خريد', 'تاريخ تحصيل', 'تاريخ', 'date'], ['تاريخ']),
        cost: findHeaderColumnIndex(firstRow, ['بهاي تمام شده', 'مبلغ خريد', 'قيمت', 'cost'], ['بهاي', 'مبلغ', 'قيمت']),
        accumulatedDepreciation: findHeaderColumnIndex(firstRow, ['استهلاک انباشته', 'ذخيره استهلاک', 'استهلاک'], ['استهلاک انباشته', 'انباشته']),
        usefulLifeYears: findHeaderColumnIndex(firstRow, ['عمر مفيد', 'عمر', 'سال'], ['عمر مفيد', 'عمر']),
        method: findHeaderColumnIndex(firstRow, ['روش استهلاک', 'روش', 'method'], ['روش']),
        status: findHeaderColumnIndex(firstRow, ['وضعيت', 'status'], ['وضعيت']),
      }
    : {
        code: 0,
        name: 1,
        category: 2,
        acquisitionDate: 3,
        cost: 4,
        accumulatedDepreciation: 5,
        usefulLifeYears: 6,
        method: 7,
        status: 8,
      };

  const matchedColumns = hasHeader
    ? Object.entries(colMap)
        .filter(([, idx]) => idx >= 0)
        .map(([k]) => FIXED_ASSET_FIELD_LABELS[k] || k)
    : ['ترتیب استاندارد CSV (کد اموال، عنوان، گروه، تاریخ خرید، بهای تمام‌شده، استهلاک انباشته، عمر مفید، روش)'];

  const dataRows = hasHeader ? nonEmptyRows.slice(1) : nonEmptyRows;
  const items: FixedAsset[] = [];
  let skippedCount = 0;

  for (let i = 0; i < dataRows.length; i += 1) {
    const cols = dataRows[i];
    const readCol = (idx: number) => (idx >= 0 && idx < cols.length ? cols[idx].trim() : '');
    const name = readCol(colMap.name);
    if (!name) {
      skippedCount += 1;
      continue;
    }
    const code = normalizeDigitsToAscii(readCol(colMap.code)) || `FA-${1404}-${i + 1}`;
    const catNorm = normalizeFuzzyText(readCol(colMap.category));
    const category: FixedAsset['category'] =
      catNorm.includes(normalizeFuzzyText('ساختمان')) || catNorm.includes(normalizeFuzzyText('سوله'))
        ? 'ساختمان و سوله'
        : catNorm.includes('it') || catNorm.includes(normalizeFuzzyText('تجهيزات')) || catNorm.includes(normalizeFuzzyText('سرور')) || catNorm.includes(normalizeFuzzyText('کامپيوتر'))
        ? 'تجهیزات IT'
        : catNorm.includes(normalizeFuzzyText('ناوگان')) || catNorm.includes(normalizeFuzzyText('خودرو')) || catNorm.includes(normalizeFuzzyText('حمل'))
        ? 'ناوگان حمل‌ونقل'
        : 'ماشین‌آلات انبار';

    const acquisitionDate = normalizeDigitsToAscii(readCol(colMap.acquisitionDate)) || getTodayShamsi();
    const cost = Math.max(0, Math.round(parseNumericCell(readCol(colMap.cost), 0)));
    const accumulatedDepreciation = Math.max(
      0,
      Math.round(parseNumericCell(readCol(colMap.accumulatedDepreciation), 0))
    );
    const usefulLifeYears = Math.max(1, Math.round(parseNumericCell(readCol(colMap.usefulLifeYears), 5)));
    const methodNorm = normalizeFuzzyText(readCol(colMap.method));
    const method: FixedAsset['method'] =
      methodNorm.includes(normalizeFuzzyText('نزولي')) || methodNorm.includes('declining')
        ? 'نزولی'
        : 'خط مستقیم';

    const stNorm = normalizeFuzzyText(readCol(colMap.status));
    const status: FixedAsset['status'] =
      stNorm.includes(normalizeFuzzyText('مستهلک'))
        ? 'مستهلک کامل'
        : stNorm.includes(normalizeFuzzyText('خارج'))
        ? 'خارج از رده'
        : 'فعال';

    items.push({
      id: `fa-imp-${Date.now()}-${i}`,
      code,
      name,
      category,
      acquisitionDate,
      cost,
      accumulatedDepreciation,
      usefulLifeYears,
      method,
      status,
    });
  }

  return {
    items,
    totalDataRows: dataRows.length,
    skippedCount,
    usedHeaderMapping: hasHeader,
    matchedColumns,
  };
}

const JOURNAL_FIELD_LABELS: Record<string, string> = {
  docNumber: 'شماره سند',
  date: 'تاریخ',
  accountCode: 'کد حساب',
  accountName: 'نام حساب',
  description: 'شرح',
  debit: 'بدهکار',
  credit: 'بستانکار',
  amount: 'مبلغ',
  counterAccount: 'کد حساب متقابل',
  partyName: 'طرف‌حساب',
  voucherType: 'نوع سند',
  costCenter: 'مرکز هزینه',
};

export function parseHolooJournalRows(
  rows: string[][],
  seqStart = 530
): ExcelImportParseResult<JournalEntry> {
  const nonEmptyRows = toNonEmptyRows(rows);
  if (nonEmptyRows.length === 0) return makeEmptyResult();

  const firstRow = nonEmptyRows[0];
  const headerScore = [
    findHeaderColumnIndex(firstRow, ['شماره سند', 'سند', 'docnumber'], ['شماره سند']),
    findHeaderColumnIndex(firstRow, ['کد حساب', 'سرفصل', 'accountcode'], ['کد حساب']),
    findHeaderColumnIndex(firstRow, ['بدهکار', 'مبلغ بدهکار', 'debit'], ['بدهکار']),
    findHeaderColumnIndex(firstRow, ['بستانکار', 'مبلغ بستانکار', 'credit'], ['بستانکار']),
    findHeaderColumnIndex(firstRow, ['شرح', 'توضيحات', 'description'], ['شرح']),
  ].filter((idx) => idx >= 0).length;

  const hasHeader =
    headerScore >= 2 ||
    firstRow.some((cell) => {
      const tok = cleanHeaderToken(cell);
      return tok === 'شماره سند' || tok === 'بدهکار' || tok === 'بستانکار' || tok === 'کد حساب';
    });

  if (!hasHeader) {
    // Check whether positional rows match single-line format:
    // date, accountCode, accountName, description, amount, counterCode, partyName
    const items: JournalEntry[] = [];
    let skippedCount = 0;
    for (let i = 0; i < nonEmptyRows.length; i += 1) {
      const cols = nonEmptyRows[i];
      const date = normalizeDigitsToAscii(cols[0] ?? '') || getTodayShamsi();
      const accCode = normalizeDigitsToAscii(cols[1] ?? '');
      const accName = (cols[2] ?? '').trim() || `سرفصل ${accCode || '10101'}`;
      const desc = (cols[3] ?? '').trim() || 'ثبت سند گروهی';
      const drOrAmt = Math.max(0, Math.round(parseNumericCell(cols[4], 0)));
      const col5Num = parseNumericCell(cols[5], -1);
      const col6Num = parseNumericCell(cols[6], -1);

      // If user pasted 7-col standard template without header: docNumber, date, code, name, desc, debit, credit
      if (col6Num >= 0 && (cols[1] ?? '').includes('/')) {
        const debit = Math.max(0, Math.round(parseNumericCell(cols[5], 0)));
        const credit = Math.max(0, Math.round(parseNumericCell(cols[6], 0)));
        const amt = Math.max(debit, credit);
        if (amt <= 0) {
          skippedCount += 1;
          continue;
        }
        const docNumber = normalizeDigitsToAscii(cols[0] ?? '') || `DOC-1404-${seqStart + 1 + i}`;
        const code = normalizeDigitsToAscii(cols[2] ?? '') || '10101';
        const name = (cols[3] ?? '').trim() || `سرفصل ${code}`;
        const lineDesc = (cols[4] ?? '').trim() || 'ثبت سند گروهی';
        const balCode = debit >= credit ? '10101' : '50101';
        items.push({
          id: `j-imp-${Date.now()}-${i}`,
          docNumber,
          date: normalizeDigitsToAscii(cols[1] ?? '') || getTodayShamsi(),
          description: lineDesc,
          accountCode: code,
          accountName: name,
          voucherType: 'عمومی',
          debit: amt,
          credit: amt,
          status: 'پیش‌نویس',
          lineItems: [
            { accountCode: code, accountName: name, description: lineDesc, debit: debit > 0 ? debit : amt, credit: 0 },
            { accountCode: balCode, accountName: 'طرف متقابل سند', description: lineDesc, debit: 0, credit: credit > 0 ? credit : amt },
          ],
        });
        continue;
      }

      if (!accCode || drOrAmt <= 0 || col5Num === 999999999999) {
        skippedCount += 1;
        continue;
      }
      const counterCode = normalizeDigitsToAscii(cols[5] ?? '') || '10201';
      const partyName = (cols[6] ?? '').trim() || undefined;
      const docNumber = `DOC-1404-${seqStart + 1 + i}`;
      items.push({
        id: `j-imp-${Date.now()}-${i}`,
        docNumber,
        date,
        description: desc,
        accountCode: accCode,
        accountName: accName,
        partyName,
        voucherType: 'عمومی',
        debit: drOrAmt,
        credit: drOrAmt,
        status: 'پیش‌نویس',
        lineItems: [
          { accountCode: accCode, accountName: accName, description: desc, partyName, debit: drOrAmt, credit: 0 },
          {
            accountCode: counterCode,
            accountName: counterCode === '10201' ? 'بانک ملت — جاری' : `سرفصل متقابل ${counterCode}`,
            description: desc,
            partyName,
            debit: 0,
            credit: drOrAmt,
          },
        ],
      });
    }
    return {
      items,
      totalDataRows: nonEmptyRows.length,
      skippedCount,
      usedHeaderMapping: false,
      matchedColumns: ['ترتیب استاندارد CSV (تاریخ، کد حساب، نام حساب، شرح، مبلغ، کد متقابل، طرف‌حساب)'],
    };
  }

  const colMap = {
    docNumber: findHeaderColumnIndex(firstRow, ['شماره سند', 'شماره', 'docnumber'], ['شماره سند']),
    date: findHeaderColumnIndex(firstRow, ['تاريخ', 'تاريخ سند', 'date'], ['تاريخ']),
    accountCode: findHeaderColumnIndex(firstRow, ['کد حساب', 'کد سرفصل', 'accountcode'], ['کد حساب']),
    accountName: findHeaderColumnIndex(firstRow, ['نام حساب', 'عنوان حساب', 'عنوان سرفصل', 'accountname'], ['نام حساب', 'عنوان حساب']),
    description: findHeaderColumnIndex(firstRow, ['شرح', 'شرح رديف', 'توضيحات', 'description'], ['شرح', 'توضيحات']),
    debit: findHeaderColumnIndex(firstRow, ['بدهکار', 'مبلغ بدهکار', 'debit'], ['بدهکار']),
    credit: findHeaderColumnIndex(firstRow, ['بستانکار', 'مبلغ بستانکار', 'credit'], ['بستانکار']),
    amount: findHeaderColumnIndex(firstRow, ['مبلغ', 'جمع', 'amount'], ['مبلغ']),
    counterAccount: findHeaderColumnIndex(firstRow, ['کد حساب متقابل', 'حساب متقابل', 'کد متقابل'], ['متقابل']),
    partyName: findHeaderColumnIndex(firstRow, ['طرف حساب', 'نام طرف حساب', 'party'], ['طرف حساب']),
    voucherType: findHeaderColumnIndex(firstRow, ['نوع سند', 'vouchertype'], ['نوع سند']),
    costCenter: findHeaderColumnIndex(firstRow, ['مرکز هزينه', 'costcenter'], ['مرکز هزينه']),
  };

  const matchedColumns = Object.entries(colMap)
    .filter(([, idx]) => idx >= 0)
    .map(([k]) => JOURNAL_FIELD_LABELS[k] || k);

  const dataRows = nonEmptyRows.slice(1);
  let skippedCount = 0;

  interface JournalDraftGroup {
    docNumber: string;
    date: string;
    description: string;
    partyName?: string;
    voucherType: VoucherType;
    costCenter?: string;
    lines: NonNullable<JournalEntry['lineItems']>;
  }

  const groups = new Map<string, JournalDraftGroup>();
  const orderedKeys: string[] = [];

  for (let i = 0; i < dataRows.length; i += 1) {
    const cols = dataRows[i];
    const readCol = (idx: number) => (idx >= 0 && idx < cols.length ? cols[idx].trim() : '');
    const rawDoc = normalizeDigitsToAscii(readCol(colMap.docNumber));
    const date = normalizeDigitsToAscii(readCol(colMap.date)) || getTodayShamsi();
    const accCode = normalizeDigitsToAscii(readCol(colMap.accountCode)) || '10101';
    const accName = readCol(colMap.accountName) || `سرفصل ${accCode}`;
    const desc = readCol(colMap.description) || 'ثبت سند گروهی اکسل';
    const partyName = readCol(colMap.partyName) || undefined;
    const costCenter = readCol(colMap.costCenter) || undefined;

    const debit = Math.max(0, Math.round(parseNumericCell(readCol(colMap.debit), 0)));
    const credit = Math.max(0, Math.round(parseNumericCell(readCol(colMap.credit), 0)));
    const singleAmt = Math.max(0, Math.round(parseNumericCell(readCol(colMap.amount), 0)));
    const counterCode = normalizeDigitsToAscii(readCol(colMap.counterAccount)) || '10201';

    if (debit === 0 && credit === 0 && singleAmt === 0) {
      skippedCount += 1;
      continue;
    }

    const docNumber = rawDoc || `DOC-1404-${seqStart + 1 + i}`;
    const groupKey = rawDoc || `ROW-${i}`;

    const vtRaw = normalizeFuzzyText(readCol(colMap.voucherType));
    const voucherType: VoucherType = vtRaw.includes(normalizeFuzzyText('فروش'))
      ? 'فروش'
      : vtRaw.includes(normalizeFuzzyText('خريد'))
      ? 'خرید'
      : vtRaw.includes(normalizeFuzzyText('خزانه'))
      ? 'خزانه‌داری'
      : vtRaw.includes(normalizeFuzzyText('حقوق'))
      ? 'حقوق'
      : vtRaw.includes(normalizeFuzzyText('استهلاک'))
      ? 'استهلاک'
      : 'عمومی';

    const rowLines: NonNullable<JournalEntry['lineItems']> =
      debit > 0 || credit > 0
        ? [{ accountCode: accCode, accountName: accName, description: desc, partyName, debit, credit }]
        : [
            { accountCode: accCode, accountName: accName, description: desc, partyName, debit: singleAmt, credit: 0 },
            {
              accountCode: counterCode,
              accountName: `سرفصل متقابل ${counterCode}`,
              description: desc,
              partyName,
              debit: 0,
              credit: singleAmt,
            },
          ];

    const existing = groups.get(groupKey);
    if (existing) {
      existing.lines.push(...rowLines);
      if (!existing.partyName && partyName) existing.partyName = partyName;
    } else {
      groups.set(groupKey, {
        docNumber,
        date,
        description: desc,
        partyName,
        voucherType,
        costCenter,
        lines: rowLines,
      });
      orderedKeys.push(groupKey);
    }
  }

  const items: JournalEntry[] = orderedKeys.map((key, idx) => {
    const g = groups.get(key)!;
    const sumDr = g.lines.reduce((s, l) => s + l.debit, 0);
    const sumCr = g.lines.reduce((s, l) => s + l.credit, 0);
    if (sumDr !== sumCr) {
      const diff = Math.abs(sumDr - sumCr);
      g.lines.push({
        accountCode: '50101',
        accountName: 'حساب تراز انتقالی اکسل',
        description: 'تراز خودکار اختلاف ردیف',
        debit: sumCr > sumDr ? diff : 0,
        credit: sumDr > sumCr ? diff : 0,
      });
    }
    const balancedTotal = Math.max(
      g.lines.reduce((s, l) => s + l.debit, 0),
      g.lines.reduce((s, l) => s + l.credit, 0)
    );
    const firstLine = g.lines[0];
    return {
      id: `j-imp-${Date.now()}-${idx}`,
      docNumber: g.docNumber,
      date: g.date,
      description: g.description,
      accountCode: firstLine?.accountCode || '10101',
      accountName: firstLine?.accountName || 'صندوق مرکزی',
      costCenter: g.costCenter,
      partyName: g.partyName,
      voucherType: g.voucherType,
      debit: balancedTotal,
      credit: balancedTotal,
      status: 'پیش‌نویس',
      lineItems: g.lines,
    };
  });

  return {
    items,
    totalDataRows: dataRows.length,
    skippedCount,
    usedHeaderMapping: true,
    matchedColumns,
  };
}

const CHEQUE_FIELD_LABELS: Record<string, string> = {
  chequeNumber: 'شماره چک',
  sayadiId: 'شناسه صیاد',
  party: 'طرف‌حساب',
  bank: 'بانک',
  branchName: 'شعبه',
  dueDate: 'سررسید',
  amount: 'مبلغ',
  type: 'نوع چک',
  reason: 'بابت',
};

export function parseHolooChequeRows(
  rows: string[][]
): ExcelImportParseResult<Omit<ChequeItem, 'id'>> {
  const nonEmptyRows = toNonEmptyRows(rows);
  if (nonEmptyRows.length === 0) return makeEmptyResult();

  const firstRow = nonEmptyRows[0];
  const headerScore = [
    findHeaderColumnIndex(firstRow, ['شماره چک', 'چک', 'chequenumber'], ['شماره چک']),
    findHeaderColumnIndex(firstRow, ['مبلغ چک', 'مبلغ', 'amount'], ['مبلغ']),
    findHeaderColumnIndex(firstRow, ['طرف حساب', 'مشتري', 'صاحب چک', 'party'], ['طرف حساب']),
    findHeaderColumnIndex(firstRow, ['بانک', 'نام بانک', 'bank'], ['بانک']),
    findHeaderColumnIndex(firstRow, ['سررسيد', 'تاريخ سررسيد', 'duedate'], ['سررسيد']),
    findHeaderColumnIndex(firstRow, ['نوع چک', 'نوع', 'type'], ['نوع چک', 'نوع']),
  ].filter((idx) => idx >= 0).length;

  const hasHeader =
    headerScore >= 2 ||
    firstRow.some((cell) => {
      const tok = cleanHeaderToken(cell);
      return tok === 'شماره چک' || tok === 'مبلغ چک' || tok === 'شناسه صياد' || tok === 'سررسيد';
    });

  const colMap = hasHeader
    ? {
        chequeNumber: findHeaderColumnIndex(firstRow, ['شماره چک', 'سريال چک', 'chequenumber'], ['شماره چک', 'سريال']),
        sayadiId: findHeaderColumnIndex(firstRow, ['شناسه صياد', 'کد صياد', 'صياد', 'sayadiid'], ['صياد']),
        party: findHeaderColumnIndex(firstRow, ['طرف حساب', 'مشتري', 'ذينفع', 'party'], ['طرف حساب', 'مشتري', 'ذينفع']),
        bank: findHeaderColumnIndex(firstRow, ['بانک', 'نام بانک', 'bank'], ['بانک']),
        branchName: findHeaderColumnIndex(firstRow, ['شعبه', 'نام شعبه', 'branch'], ['شعبه']),
        dueDate: findHeaderColumnIndex(firstRow, ['سررسيد', 'تاريخ سررسيد', 'تاريخ', 'duedate'], ['سررسيد', 'تاريخ']),
        amount: findHeaderColumnIndex(firstRow, ['مبلغ چک', 'مبلغ', 'amount'], ['مبلغ']),
        type: findHeaderColumnIndex(firstRow, ['نوع چک', 'نوع', 'type'], ['نوع']),
        reason: findHeaderColumnIndex(firstRow, ['بابت', 'شرح', 'توضيحات', 'reason'], ['بابت', 'شرح']),
      }
    : {
        chequeNumber: 0,
        sayadiId: 1,
        party: 2,
        bank: 3,
        branchName: -1,
        dueDate: 4,
        amount: 5,
        type: 6,
        reason: 7,
      };

  const matchedColumns = hasHeader
    ? Object.entries(colMap)
        .filter(([, idx]) => idx >= 0)
        .map(([k]) => CHEQUE_FIELD_LABELS[k] || k)
    : ['ترتیب استاندارد CSV (شماره چک، شناسه صیاد، طرف‌حساب، بانک، سررسید، مبلغ، نوع)'];

  const dataRows = hasHeader ? nonEmptyRows.slice(1) : nonEmptyRows;
  const items: Omit<ChequeItem, 'id'>[] = [];
  let skippedCount = 0;

  for (let i = 0; i < dataRows.length; i += 1) {
    const cols = dataRows[i];
    const readCol = (idx: number) => (idx >= 0 && idx < cols.length ? cols[idx].trim() : '');
    const chequeNumber = normalizeDigitsToAscii(readCol(colMap.chequeNumber));
    const amount = Math.max(0, Math.round(parseNumericCell(readCol(colMap.amount), 0)));
    if (!chequeNumber || amount <= 0) {
      skippedCount += 1;
      continue;
    }

    const sayadiId = normalizeDigitsToAscii(readCol(colMap.sayadiId)).replace(/\s+/g, '') || undefined;
    const party = readCol(colMap.party) || 'طرف‌حساب عمومی';
    const bank = readCol(colMap.bank) || 'بانک ملت';
    const branchName = readCol(colMap.branchName) || undefined;
    const dueDate = normalizeDigitsToAscii(readCol(colMap.dueDate)) || getTodayShamsi();
    const typeNorm = normalizeFuzzyText(readCol(colMap.type));
    const type: ChequeItem['type'] =
      typeNorm.includes(normalizeFuzzyText('پرداخت')) || typeNorm.includes('payable')
        ? 'پرداختنی'
        : 'دریافتنی';
    const reason = readCol(colMap.reason) || undefined;

    items.push({
      chequeNumber,
      sayadiId,
      party,
      bank,
      branchName,
      dueDate,
      reason,
      amount,
      type,
      status: 'نزد صندوق',
    });
  }

  return {
    items,
    totalDataRows: dataRows.length,
    skippedCount,
    usedHeaderMapping: hasHeader,
    matchedColumns,
  };
}

const BANK_TX_FIELD_LABELS: Record<string, string> = {
  date: 'تاریخ',
  bankName: 'نام بانک',
  description: 'شرح تراکنش',
  deposit: 'واریز / بستانکار',
  withdrawal: 'برداشت / بدهکار',
  amount: 'مبلغ',
  type: 'نوع تراکنش',
};

export function parseHolooBankTxRows(rows: string[][]): ExcelImportParseResult<BankTransaction> {
  const nonEmptyRows = toNonEmptyRows(rows);
  if (nonEmptyRows.length === 0) return makeEmptyResult();

  const firstRow = nonEmptyRows[0];
  const headerScore = [
    findHeaderColumnIndex(firstRow, ['تاريخ', 'تاريخ تراکنش', 'date'], ['تاريخ']),
    findHeaderColumnIndex(firstRow, ['نام بانک', 'بانک', 'حساب بانکي', 'bank'], ['بانک']),
    findHeaderColumnIndex(firstRow, ['شرح تراکنش', 'شرح', 'بابت', 'description'], ['شرح', 'بابت']),
    findHeaderColumnIndex(firstRow, ['واريز', 'بستانکار', 'deposit', 'credit'], ['واريز', 'بستانکار']),
    findHeaderColumnIndex(firstRow, ['برداشت', 'بدهکار', 'withdrawal', 'debit'], ['برداشت', 'بدهکار']),
    findHeaderColumnIndex(firstRow, ['مبلغ', 'amount'], ['مبلغ']),
  ].filter((idx) => idx >= 0).length;

  const hasHeader =
    headerScore >= 2 ||
    firstRow.some((cell) => {
      const tok = cleanHeaderToken(cell);
      return tok === 'واريز' || tok === 'برداشت' || tok === 'شرح تراکنش' || tok === 'نام بانک';
    });

  const colMap = hasHeader
    ? {
        date: findHeaderColumnIndex(firstRow, ['تاريخ', 'تاريخ تراکنش', 'date'], ['تاريخ']),
        bankName: findHeaderColumnIndex(firstRow, ['نام بانک', 'بانک', 'حساب بانکي', 'bank'], ['بانک']),
        description: findHeaderColumnIndex(firstRow, ['شرح تراکنش', 'شرح', 'توضيحات', 'بابت', 'description'], ['شرح', 'بابت']),
        deposit: findHeaderColumnIndex(firstRow, ['واريز', 'بستانکار', 'ورودي', 'deposit', 'credit'], ['واريز', 'بستانکار']),
        withdrawal: findHeaderColumnIndex(firstRow, ['برداشت', 'بدهکار', 'خروجي', 'withdrawal', 'debit'], ['برداشت', 'بدهکار']),
        amount: findHeaderColumnIndex(firstRow, ['مبلغ', 'amount'], ['مبلغ']),
        type: findHeaderColumnIndex(firstRow, ['نوع تراکنش', 'نوع', 'type'], ['نوع']),
      }
    : {
        date: 0,
        bankName: 1,
        description: 2,
        deposit: 3,
        withdrawal: 4,
        amount: -1,
        type: -1,
      };

  const matchedColumns = hasHeader
    ? Object.entries(colMap)
        .filter(([, idx]) => idx >= 0)
        .map(([k]) => BANK_TX_FIELD_LABELS[k] || k)
    : ['ترتیب استاندارد CSV (تاریخ، بانک، شرح، واریز/مبلغ، برداشت/نوع)'];

  const dataRows = hasHeader ? nonEmptyRows.slice(1) : nonEmptyRows;
  const items: BankTransaction[] = [];
  let skippedCount = 0;

  for (let i = 0; i < dataRows.length; i += 1) {
    const cols = dataRows[i];
    const readCol = (idx: number) => (idx >= 0 && idx < cols.length ? cols[idx].trim() : '');
    const date = normalizeDigitsToAscii(readCol(colMap.date)) || getTodayShamsi();
    const bankName = readCol(colMap.bankName) || 'بانک ملت جاری';
    const description = readCol(colMap.description) || 'تراکنش بانکی';

    const depAmt = Math.max(0, Math.round(parseNumericCell(readCol(colMap.deposit), 0)));
    const wdrAmt = Math.max(0, Math.round(parseNumericCell(readCol(colMap.withdrawal), 0)));
    const singleAmt = Math.round(parseNumericCell(readCol(colMap.amount), 0));

    let type: BankTransaction['type'] = 'واریز';
    let amount = 0;

    if (depAmt > 0 || wdrAmt > 0) {
      if (wdrAmt > depAmt) {
        type = 'برداشت';
        amount = wdrAmt;
      } else {
        type = 'واریز';
        amount = depAmt;
      }
    } else if (singleAmt !== 0) {
      const typeRaw = normalizeFuzzyText(readCol(colMap.type));
      const isWithdraw =
        singleAmt < 0 ||
        typeRaw.includes(normalizeFuzzyText('برداشت')) ||
        typeRaw.includes(normalizeFuzzyText('بدهکار')) ||
        typeRaw.includes('withdraw');
      type = isWithdraw ? 'برداشت' : 'واریز';
      amount = Math.abs(singleAmt);
    }

    if (amount <= 0) {
      skippedCount += 1;
      continue;
    }

    items.push({
      id: `btx-imp-${Date.now()}-${i}`,
      date,
      bankName,
      description,
      amount,
      type,
      reconciled: false,
    });
  }

  return {
    items,
    totalDataRows: dataRows.length,
    skippedCount,
    usedHeaderMapping: hasHeader,
    matchedColumns,
  };
}

const EMPLOYEE_FIELD_LABELS: Record<string, string> = {
  personnelCode: 'کد پرسنلی',
  fullName: 'نام و نام خانوادگی',
  nationalId: 'کد ملی',
  department: 'واحد',
  roleTitle: 'سمت',
  baseSalary: 'حقوق پایه',
  housing: 'حق مسکن',
  grocery: 'بن خواروبار',
  childrenCount: 'تعداد اولاد',
};

export function parseHolooEmployeeRows(rows: string[][]): ExcelImportParseResult<EmployeeRecord> {
  const nonEmptyRows = toNonEmptyRows(rows);
  if (nonEmptyRows.length === 0) return makeEmptyResult();

  const firstRow = nonEmptyRows[0];
  const headerScore = [
    findHeaderColumnIndex(firstRow, ['کد پرسنلي', 'شماره پرسنلي', 'کد'], ['پرسنلي']),
    findHeaderColumnIndex(firstRow, ['نام و نام خانوادگي', 'نام کامل', 'نام پرسنل', 'نام'], ['نام و نام', 'پرسنل', 'نام']),
    findHeaderColumnIndex(firstRow, ['حقوق پايه', 'دستمزد', 'حقوق', 'salary'], ['حقوق', 'دستمزد']),
    findHeaderColumnIndex(firstRow, ['واحد', 'دپارتمان', 'department'], ['واحد']),
  ].filter((idx) => idx >= 0).length;

  const hasHeader =
    headerScore >= 2 ||
    firstRow.some((cell) => {
      const tok = cleanHeaderToken(cell);
      return tok === 'کد پرسنلي' || tok === 'نام و نام خانوادگي' || tok === 'حقوق پايه';
    });

  const colMap = hasHeader
    ? {
        personnelCode: findHeaderColumnIndex(firstRow, ['کد پرسنلي', 'شماره پرسنلي', 'کد'], ['پرسنلي', 'کد']),
        fullName: findHeaderColumnIndex(firstRow, ['نام و نام خانوادگي', 'نام کامل', 'نام', 'fullname'], ['نام']),
        nationalId: findHeaderColumnIndex(firstRow, ['کد ملي', 'شماره ملي', 'nationalid'], ['ملي']),
        department: findHeaderColumnIndex(firstRow, ['واحد', 'بخش', 'department'], ['واحد', 'بخش']),
        roleTitle: findHeaderColumnIndex(firstRow, ['سمت', 'عنوان شغلي', 'role'], ['سمت', 'شغل']),
        baseSalary: findHeaderColumnIndex(firstRow, ['حقوق پايه', 'مبلغ حقوق', 'حقوق', 'salary'], ['حقوق']),
        housing: findHeaderColumnIndex(firstRow, ['حق مسکن', 'مسکن', 'housing'], ['مسکن']),
        grocery: findHeaderColumnIndex(firstRow, ['بن خواروبار', 'خواروبار', 'بن', 'grocery'], ['خواروبار', 'بن']),
        childrenCount: findHeaderColumnIndex(firstRow, ['اولاد', 'تعداد اولاد', 'حق اولاد', 'children'], ['اولاد']),
      }
    : {
        personnelCode: 0,
        fullName: 1,
        nationalId: 2,
        department: 3,
        roleTitle: 4,
        baseSalary: 5,
        housing: 6,
        grocery: 7,
        childrenCount: 8,
      };

  const matchedColumns = hasHeader
    ? Object.entries(colMap)
        .filter(([, idx]) => idx >= 0)
        .map(([k]) => EMPLOYEE_FIELD_LABELS[k] || k)
    : ['ترتیب استاندارد CSV (کد پرسنلی، نام، کد ملی، واحد، سمت، حقوق پایه، حق مسکن، بن، اولاد)'];

  const dataRows = hasHeader ? nonEmptyRows.slice(1) : nonEmptyRows;
  const items: EmployeeRecord[] = [];
  let skippedCount = 0;

  for (let i = 0; i < dataRows.length; i += 1) {
    const cols = dataRows[i];
    const readCol = (idx: number) => (idx >= 0 && idx < cols.length ? cols[idx].trim() : '');
    const fullName = readCol(colMap.fullName);
    if (!fullName) {
      skippedCount += 1;
      continue;
    }
    const personnelCode = normalizeDigitsToAscii(readCol(colMap.personnelCode)) || `P-${201 + i}`;
    const nationalId = normalizeDigitsToAscii(readCol(colMap.nationalId)).replace(/\s+/g, '') || '0010000000';
    const department = readCol(colMap.department) || 'عملیات فروشگاه';
    const roleTitle = readCol(colMap.roleTitle) || 'کارشناس';
    const baseMonthlySalaryIrr = Math.max(0, Math.round(parseNumericCell(readCol(colMap.baseSalary), 120_000_000)));
    const housingAllowanceIrr = Math.max(0, Math.round(parseNumericCell(readCol(colMap.housing), 9_000_000)));
    const groceryBonusIrr = Math.max(0, Math.round(parseNumericCell(readCol(colMap.grocery), 14_000_000)));
    const childrenCount = Math.max(0, Math.round(parseNumericCell(readCol(colMap.childrenCount), 0)));

    items.push({
      id: `emp-imp-${Date.now()}-${i}`,
      personnelCode,
      fullName,
      nationalId,
      department,
      roleTitle,
      baseMonthlySalaryIrr,
      housingAllowanceIrr,
      groceryBonusIrr,
      childrenCount,
      active: true,
    });
  }

  return {
    items,
    totalDataRows: dataRows.length,
    skippedCount,
    usedHeaderMapping: hasHeader,
    matchedColumns,
  };
}

const COST_CENTER_FIELD_LABELS: Record<string, string> = {
  code: 'کد مرکز هزینه',
  name: 'نام مرکز هزینه',
  manager: 'مسئول',
  monthlyBudgetIrr: 'بودجه ماهانه',
  status: 'وضعیت',
};

export function parseHolooCostCenterRows(
  rows: string[][]
): ExcelImportParseResult<CostCenterRecord> {
  const nonEmptyRows = toNonEmptyRows(rows);
  if (nonEmptyRows.length === 0) return makeEmptyResult();

  const firstRow = nonEmptyRows[0];
  const headerScore = [
    findHeaderColumnIndex(firstRow, ['کد مرکز هزينه', 'کد مرکز', 'کد'], ['مرکز هزينه', 'کد']),
    findHeaderColumnIndex(firstRow, ['نام مرکز هزينه', 'نام مرکز', 'عنوان', 'نام'], ['نام مرکز', 'نام']),
    findHeaderColumnIndex(firstRow, ['بودجه ماهانه', 'بودجه', 'budget'], ['بودجه']),
    findHeaderColumnIndex(firstRow, ['مسئول', 'مدير', 'manager'], ['مسئول', 'مدير']),
  ].filter((idx) => idx >= 0).length;

  const hasHeader =
    headerScore >= 2 ||
    firstRow.some((cell) => {
      const tok = cleanHeaderToken(cell);
      return tok === 'نام مرکز هزينه' || tok === 'کد مرکز هزينه' || tok === 'بودجه ماهانه';
    });

  const colMap = hasHeader
    ? {
        code: findHeaderColumnIndex(firstRow, ['کد مرکز هزينه', 'کد مرکز', 'کد'], ['کد']),
        name: findHeaderColumnIndex(firstRow, ['نام مرکز هزينه', 'نام مرکز', 'عنوان', 'نام'], ['نام']),
        manager: findHeaderColumnIndex(firstRow, ['مسئول', 'مدير', 'سرپرست', 'manager'], ['مسئول', 'مدير']),
        monthlyBudgetIrr: findHeaderColumnIndex(firstRow, ['بودجه ماهانه', 'بودجه', 'سقف هزينه', 'budget'], ['بودجه']),
        status: findHeaderColumnIndex(firstRow, ['وضعيت', 'status'], ['وضعيت']),
      }
    : {
        code: 0,
        name: 1,
        manager: 2,
        monthlyBudgetIrr: 3,
        status: 4,
      };

  const matchedColumns = hasHeader
    ? Object.entries(colMap)
        .filter(([, idx]) => idx >= 0)
        .map(([k]) => COST_CENTER_FIELD_LABELS[k] || k)
    : ['ترتیب استاندارد CSV (کد مرکز، نام مرکز هزینه، مسئول، بودجه ماهانه، وضعیت)'];

  const dataRows = hasHeader ? nonEmptyRows.slice(1) : nonEmptyRows;
  const items: CostCenterRecord[] = [];
  let skippedCount = 0;

  for (let i = 0; i < dataRows.length; i += 1) {
    const cols = dataRows[i];
    const readCol = (idx: number) => (idx >= 0 && idx < cols.length ? cols[idx].trim() : '');
    const name = readCol(colMap.name);
    if (!name) {
      skippedCount += 1;
      continue;
    }
    const code = normalizeDigitsToAscii(readCol(colMap.code)) || `CC-${101 + i}`;
    const manager = readCol(colMap.manager) || 'نامشخص';
    const monthlyBudgetIrr = Math.max(0, Math.round(parseNumericCell(readCol(colMap.monthlyBudgetIrr), 100_000_000)));
    const stRaw = normalizeFuzzyText(readCol(colMap.status));
    const status: CostCenterRecord['status'] =
      stRaw.includes(normalizeFuzzyText('بسته')) || stRaw.includes('closed') ? 'بسته' : 'فعال';

    items.push({
      id: `cc-imp-${Date.now()}-${i}`,
      code,
      name,
      manager,
      monthlyBudgetIrr,
      actualExpenseIrr: 0,
      status,
    });
  }

  return {
    items,
    totalDataRows: dataRows.length,
    skippedCount,
    usedHeaderMapping: hasHeader,
    matchedColumns,
  };
}

const IMPORT_DOSSIER_FIELD_LABELS: Record<string, string> = {
  cotageNumber: 'شماره کوتاژ',
  supplierName: 'تامین‌کننده',
  goodsDescription: 'شرح محموله',
  customsOffice: 'گمرک',
  currencyCode: 'ارز',
  foreignTotal: 'مبلغ ارزی',
  customsDutyIrr: 'حقوق گمرکی',
  etaDate: 'تاریخ ورود',
};

export function parseHolooImportDossierRows(
  rows: string[][]
): ExcelImportParseResult<ImportDossier> {
  const nonEmptyRows = toNonEmptyRows(rows);
  if (nonEmptyRows.length === 0) return makeEmptyResult();

  const firstRow = nonEmptyRows[0];
  const headerScore = [
    findHeaderColumnIndex(firstRow, ['شماره کوتاژ', 'کوتاژ', 'cotage'], ['کوتاژ']),
    findHeaderColumnIndex(firstRow, ['تامين کننده', 'فروشنده', 'supplier'], ['تامين کننده']),
    findHeaderColumnIndex(firstRow, ['شرح محموله', 'شرح کالا', 'شرح', 'goods'], ['محموله', 'شرح']),
    findHeaderColumnIndex(firstRow, ['مبلغ ارزي', 'مبلغ', 'foreigntotal'], ['ارزي', 'مبلغ']),
  ].filter((idx) => idx >= 0).length;

  const hasHeader =
    headerScore >= 2 ||
    firstRow.some((cell) => {
      const tok = cleanHeaderToken(cell);
      return tok === 'شماره کوتاژ' || tok === 'حقوق گمرکي' || tok === 'شرح محموله';
    });

  const colMap = hasHeader
    ? {
        cotageNumber: findHeaderColumnIndex(firstRow, ['شماره کوتاژ', 'کوتاژ', 'cotage'], ['کوتاژ']),
        supplierName: findHeaderColumnIndex(firstRow, ['تامين کننده', 'فروشنده خارجي', 'فروشنده', 'supplier'], ['تامين', 'فروشنده']),
        goodsDescription: findHeaderColumnIndex(firstRow, ['شرح محموله', 'شرح کالا', 'محموله', 'شرح', 'goods'], ['محموله', 'شرح']),
        customsOffice: findHeaderColumnIndex(firstRow, ['گمرک', 'گمرک ورودي', 'customs'], ['گمرک']),
        currencyCode: findHeaderColumnIndex(firstRow, ['ارز', 'نوع ارز', 'currency'], ['ارز']),
        foreignTotal: findHeaderColumnIndex(firstRow, ['مبلغ ارزي', 'مبلغ', 'جمع ارزي', 'foreigntotal'], ['مبلغ ارزي', 'مبلغ']),
        customsDutyIrr: findHeaderColumnIndex(firstRow, ['حقوق گمرکي', 'عوارض گمرکي', 'گمرکي'], ['حقوق گمرکي', 'عوارض']),
        etaDate: findHeaderColumnIndex(firstRow, ['تاريخ ورود', 'تاريخ', 'eta'], ['تاريخ']),
      }
    : {
        cotageNumber: 0,
        supplierName: 1,
        goodsDescription: 2,
        customsOffice: 3,
        currencyCode: 4,
        foreignTotal: 5,
        customsDutyIrr: 6,
        etaDate: 7,
      };

  const matchedColumns = hasHeader
    ? Object.entries(colMap)
        .filter(([, idx]) => idx >= 0)
        .map(([k]) => IMPORT_DOSSIER_FIELD_LABELS[k] || k)
    : ['ترتیب استاندارد CSV (شماره کوتاژ، تامین‌کننده، شرح محموله، گمرک، ارز، مبلغ ارزی، حقوق گمرکی، تاریخ)'];

  const dataRows = hasHeader ? nonEmptyRows.slice(1) : nonEmptyRows;
  const items: ImportDossier[] = [];
  let skippedCount = 0;

  for (let i = 0; i < dataRows.length; i += 1) {
    const cols = dataRows[i];
    const readCol = (idx: number) => (idx >= 0 && idx < cols.length ? cols[idx].trim() : '');
    const cotageNumber = normalizeDigitsToAscii(readCol(colMap.cotageNumber));
    const goodsDescription = readCol(colMap.goodsDescription);
    if (!cotageNumber && !goodsDescription) {
      skippedCount += 1;
      continue;
    }

    const supplierName = readCol(colMap.supplierName) || 'تامین‌کننده بین‌المللی';
    const customsOffice = readCol(colMap.customsOffice) || 'گمرک شهید رجایی';
    const rawCur = normalizeDigitsToAscii(readCol(colMap.currencyCode)).toUpperCase();
    const currencyCode: ImportDossier['currencyCode'] =
      rawCur === 'EUR' || rawCur === 'AED' || rawCur === 'CNY' || rawCur === 'TRY' || rawCur === 'USDT'
        ? rawCur
        : 'USD';
    const foreignTotal = Math.max(0, parseNumericCell(readCol(colMap.foreignTotal), 0));
    const customsDutyIrr = Math.max(0, Math.round(parseNumericCell(readCol(colMap.customsDutyIrr), 0)));
    const etaDate = normalizeDigitsToAscii(readCol(colMap.etaDate)) || getTodayShamsi();

    items.push({
      id: `imp-dos-${Date.now()}-${i}`,
      cotageNumber: cotageNumber || `CTG-${140410 + i}`,
      supplierName,
      customsOffice,
      goodsDescription: goodsDescription || 'محموله وارداتی',
      currencyCode,
      foreignTotal,
      customsDutyIrr,
      etaDate,
      status: 'در گمرک',
    });
  }

  return {
    items,
    totalDataRows: dataRows.length,
    skippedCount,
    usedHeaderMapping: hasHeader,
    matchedColumns,
  };
}

