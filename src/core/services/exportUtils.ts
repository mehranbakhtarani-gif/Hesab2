export function sanitizeCsvCell(cell: string | number): string {
  const raw = String(cell ?? '');
  const formulaTrigger =
    typeof cell !== 'number' && /^[=+\-@\t\r]/.test(raw) && !/^-\d+(?:\.\d+)?$/.test(raw);
  const safe = formulaTrigger ? `'${raw}` : raw;
  if (safe.includes(',') || safe.includes('"') || safe.includes('\n')) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

export function buildSelectedColumnsCsvData(
  headers: string[],
  rows: (string | number)[][]
): { csvText: string; rowCount: number } {
  const lines = [
    headers.map((h) => sanitizeCsvCell(h)).join(','),
    ...rows.map((r) => r.map((c) => sanitizeCsvCell(c)).join(',')),
  ];
  return {
    csvText: '\uFEFF' + lines.join('\n'),
    rowCount: rows.length,
  };
}

export function downloadCsvFile(
  filename: string,
  headers: string[],
  rows: (string | number)[][]
): void {
  const { csvText } = buildSelectedColumnsCsvData(headers, rows);
  const blob = new Blob([csvText], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

function downloadBlobFile(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export async function renderElementToCanvas(element: HTMLElement): Promise<HTMLCanvasElement> {
  const html2canvasMod = await import('html2canvas-pro');
  const html2canvas = html2canvasMod.default;
  if (typeof document !== 'undefined' && document.fonts?.ready) {
    await Promise.race([document.fonts.ready, new Promise((r) => setTimeout(r, 1200))]);
  }
  return html2canvas(element, {
    scale: 2,
    useCORS: true,
    backgroundColor: '#ffffff',
    onclone: (clonedDoc) => {
      clonedDoc.documentElement.setAttribute('dir', 'rtl');
      clonedDoc.documentElement.setAttribute('lang', 'fa');
      if (clonedDoc.body) {
        clonedDoc.body.style.direction = 'rtl';
        clonedDoc.body.style.fontFamily = "'Vazirmatn', Tahoma, sans-serif";
      }
    },
  });
}

export async function buildElementPdfBlob(
  element: HTMLElement,
  filename: string,
  orientation: 'portrait' | 'landscape' = 'portrait'
): Promise<{ blob: Blob; file: File; filename: string }> {
  const safeName = filename.toLowerCase().endsWith('.pdf') ? filename : `${filename}.pdf`;
  const [{ jsPDF }, canvas] = await Promise.all([
    import('jspdf'),
    renderElementToCanvas(element),
  ]);
  const pdf = new jsPDF({
    orientation,
    unit: 'mm',
    format: 'a4',
  });
  const pageWidth = pdf.internal.pageSize.getWidth();
  const pageHeight = pdf.internal.pageSize.getHeight();
  const margin = 8;
  const printableWidth = pageWidth - margin * 2;
  const imgHeightMm = (canvas.height * printableWidth) / canvas.width;
  const imgData = canvas.toDataURL('image/png', 0.96);

  if (imgHeightMm <= pageHeight - margin * 2) {
    pdf.addImage(imgData, 'PNG', margin, margin, printableWidth, imgHeightMm);
  } else {
    let remainingHeight = imgHeightMm;
    let positionY = margin;
    pdf.addImage(imgData, 'PNG', margin, positionY, printableWidth, imgHeightMm);
    remainingHeight -= pageHeight - margin * 2;
    while (remainingHeight > 0) {
      pdf.addPage();
      positionY -= pageHeight - margin * 2;
      pdf.addImage(imgData, 'PNG', margin, positionY, printableWidth, imgHeightMm);
      remainingHeight -= pageHeight - margin * 2;
    }
  }
  const blob = pdf.output('blob');
  const file = new File([blob], safeName, { type: 'application/pdf' });
  return { blob, file, filename: safeName };
}

export async function buildElementImageBlob(
  element: HTMLElement,
  filename: string,
  mimeType: 'image/png' | 'image/jpeg' = 'image/png'
): Promise<{ blob: Blob; file: File; filename: string }> {
  const ext = mimeType === 'image/jpeg' ? '.jpg' : '.png';
  const safeName = filename.toLowerCase().endsWith(ext) ? filename : `${filename.replace(/\.(pdf|png|jpg|jpeg)$/i, '')}${ext}`;
  const canvas = await renderElementToCanvas(element);
  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (b) => (b ? resolve(b) : reject(new Error('Canvas image conversion failed'))),
      mimeType,
      0.95
    );
  });
  const file = new File([blob], safeName, { type: mimeType });
  return { blob, file, filename: safeName };
}

export async function exportElementToPdf(
  element: HTMLElement,
  filename: string,
  orientation: 'portrait' | 'landscape' = 'portrait'
): Promise<void> {
  const { blob, filename: safeName } = await buildElementPdfBlob(element, filename, orientation);
  downloadBlobFile(blob, safeName);
}

export async function exportElementToImage(
  element: HTMLElement,
  filename: string
): Promise<void> {
  const { blob, filename: safeName } = await buildElementImageBlob(element, filename, 'image/png');
  downloadBlobFile(blob, safeName);
}

export async function copyElementImageToClipboard(element: HTMLElement): Promise<boolean> {
  if (
    typeof navigator === 'undefined' ||
    !navigator.clipboard?.write ||
    typeof ClipboardItem === 'undefined'
  ) {
    return false;
  }
  const { blob } = await buildElementImageBlob(element, 'document.png', 'image/png');
  await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
  return true;
}

export async function shareGeneratedFile(params: {
  file: File;
  title: string;
  text?: string;
  fallbackMessengerUrl?: string;
}): Promise<{ method: 'web_share' | 'download_fallback' | 'cancelled'; message: string }> {
  const { file, title, text = '', fallbackMessengerUrl } = params;

  if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
    const canShareFiles =
      typeof navigator.canShare === 'function' ? navigator.canShare({ files: [file] }) : false;
    if (canShareFiles) {
      try {
        await navigator.share({
          files: [file],
          title,
          text,
        });
        return {
          method: 'web_share',
          message: `فایل «${file.name}» از طریق منوی اشتراک‌گذاری دستگاه ارسال شد.`,
        };
      } catch (err) {
        if (err instanceof Error && err.name === 'AbortError') {
          return { method: 'cancelled', message: 'اشتراک‌گذاری توسط کاربر لغو شد.' };
        }
      }
    }
  }

  downloadBlobFile(file, file.name);
  if (text && typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    void navigator.clipboard.writeText(text).catch(() => {});
  }
  if (fallbackMessengerUrl && typeof document !== 'undefined') {
    const a = document.createElement('a');
    a.href = fallbackMessengerUrl;
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    return {
      method: 'download_fallback',
      message: `فایل «${file.name}» دانلود شد و پیام‌رسان باز گردید؛ فایل دانلودشده را پیوست و ارسال کنید.`,
    };
  }
  return {
    method: 'download_fallback',
    message: `فایل «${file.name}» دانلود شد و آماده پیوست در واتساپ، تلگرام یا بله است.`,
  };
}

export const MAX_SPREADSHEET_FILE_BYTES = 5 * 1024 * 1024; // 5 MiB cap against Zip bombs / DoS
export const MAX_SPREADSHEET_ROWS = 10_000;
export const MAX_SPREADSHEET_COLS = 64;
export const MAX_SPREADSHEET_CELL_CHARS = 2_000;

const ALLOWED_SPREADSHEET_EXTENSIONS = new Set(['.xlsx', '.csv', '.tsv', '.txt']);
const DANGEROUS_PROTOTYPE_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

export function getSpreadsheetExtension(filename: string): string {
  const lower = String(filename ?? '').trim().toLowerCase();
  const dotIdx = lower.lastIndexOf('.');
  return dotIdx >= 0 ? lower.slice(dotIdx) : '';
}

export function hasValidZipSignature(bytes: Uint8Array): boolean {
  if (bytes.byteLength < 4) return false;
  // Standard ZIP local file header PK\x03\x04 or empty archive PK\x05\x06
  return (
    bytes[0] === 0x50 &&
    bytes[1] === 0x4b &&
    ((bytes[2] === 0x03 && bytes[3] === 0x04) || (bytes[2] === 0x05 && bytes[3] === 0x06))
  );
}

export function sanitizeImportedSpreadsheetCell(rawVal: unknown): string {
  let str = '';
  if (rawVal instanceof Date) {
    if (!Number.isNaN(rawVal.getTime())) {
      str = rawVal.toISOString().slice(0, 10);
    }
  } else if (rawVal !== null && rawVal !== undefined) {
    str = String(rawVal);
  }

  // Strip ASCII control characters (except spaces) and cap maximum cell length
  str = str
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, ' ')
    .trim()
    .slice(0, MAX_SPREADSHEET_CELL_CHARS);

  if (!str) return '';

  // Neutralize prototype pollution property names
  if (DANGEROUS_PROTOTYPE_KEYS.has(str.toLowerCase())) {
    return 'field';
  }

  // Strip Excel formula injection triggers while preserving negative numbers and international +98 phones
  if (/^=/.test(str) || (/^[+@]/.test(str) && !/^\+\d[\d\s-]{5,}$/.test(str))) {
    str = str.replace(/^[=+@\t\r]+/, '').trim();
  }

  return str;
}

export function sanitizeSpreadsheetRowsMatrix(rawRows: unknown[][]): string[][] {
  if (!Array.isArray(rawRows)) return [];
  if (rawRows.length > MAX_SPREADSHEET_ROWS) {
    throw new Error(
      `تعداد سطرهای فایل (${rawRows.length}) بیش از سقف مجاز (${MAX_SPREADSHEET_ROWS}) است.`
    );
  }

  const out: string[][] = [];
  for (const rawRow of rawRows) {
    if (!Array.isArray(rawRow)) continue;
    const boundedCols = rawRow.slice(0, MAX_SPREADSHEET_COLS);
    const cleaned = boundedCols.map((cell) => sanitizeImportedSpreadsheetCell(cell));
    if (cleaned.some((c) => c.length > 0)) {
      out.push(cleaned);
    }
  }
  return out;
}

export function parseDelimitedTextRows(text: string): string[][] {
  if (text.length > MAX_SPREADSHEET_FILE_BYTES) {
    throw new Error('حجم فایل متنی/CSV بیش از سقف مجاز ۵ مگابایت است.');
  }
  const cleaned = text.replace(/^\uFEFF/, '');
  const rawLines = cleaned
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (rawLines.length === 0) return [];
  if (rawLines.length > MAX_SPREADSHEET_ROWS) {
    throw new Error(
      `تعداد سطرهای فایل (${rawLines.length}) بیش از سقف مجاز (${MAX_SPREADSHEET_ROWS}) است.`
    );
  }

  const first = rawLines[0];
  const delimiter =
    (first.match(/;/g)?.length ?? 0) > (first.match(/,/g)?.length ?? 0)
      ? ';'
      : first.includes('\t') && !first.includes(',')
      ? '\t'
      : ',';

  const parsed = rawLines.map((line) => {
    const cells: string[] = [];
    let current = '';
    let inQuotes = false;
    for (let i = 0; i < line.length; i += 1) {
      const ch = line[i];
      if (ch === '"') {
        if (inQuotes && line[i + 1] === '"') {
          current += '"';
          i += 1;
        } else {
          inQuotes = !inQuotes;
        }
      } else if (ch === delimiter && !inQuotes) {
        cells.push(current.trim());
        current = '';
        if (cells.length >= MAX_SPREADSHEET_COLS) break;
      } else {
        current += ch;
      }
    }
    if (cells.length < MAX_SPREADSHEET_COLS) {
      cells.push(current.trim());
    }
    return cells;
  });

  return sanitizeSpreadsheetRowsMatrix(parsed);
}

export async function parseSpreadsheetBufferOrText(params: {
  filename: string;
  size: number;
  readBuffer: () => Promise<ArrayBuffer>;
  readText: () => Promise<string>;
}): Promise<string[][]> {
  const { filename, size, readBuffer, readText } = params;
  const ext = getSpreadsheetExtension(filename);

  if (size <= 0) {
    throw new Error('فایل انتخاب‌شده خالی است.');
  }
  if (size > MAX_SPREADSHEET_FILE_BYTES) {
    throw new Error('حجم فایل اکسل یا CSV نباید بیش از ۵ مگابایت باشد.');
  }
  if (ext === '.xls') {
    throw new Error(
      'فرمت قدیمی .xls پشتیبانی نمی‌شود؛ لطفاً فایل را با فرمت امن .xlsx یا .csv ذخیره و بارگذاری کنید.'
    );
  }
  if (!ALLOWED_SPREADSHEET_EXTENSIONS.has(ext)) {
    throw new Error('فرمت فایل نامعتبر است. تنها فایل‌های .xlsx و .csv/.tsv مجاز هستند.');
  }

  if (ext === '.xlsx') {
    const buf = await readBuffer();
    if (buf.byteLength <= 0 || buf.byteLength > MAX_SPREADSHEET_FILE_BYTES) {
      throw new Error('حجم فایل اکسل نامعتبر یا بیش از ۵ مگابایت است.');
    }
    const headerBytes = new Uint8Array(buf.slice(0, 4));
    if (!hasValidZipSignature(headerBytes)) {
      throw new Error('امضای باینری فایل .xlsx معتبر نیست (فایل آسیب‌دیده یا جعلی است).');
    }

    const { readSheet } = await import('read-excel-file/universal-single-thread');
    const rawRows = await readSheet(buf);
    return sanitizeSpreadsheetRowsMatrix(rawRows as unknown[][]);
  }

  const text = await readText();
  if (/\u0000/.test(text.slice(0, 512))) {
    throw new Error('فایل باینری نامعتبر در قالب متن/CSV ارسال شده است.');
  }
  return parseDelimitedTextRows(text);
}

export async function parseSpreadsheetOrCsvRows(file: File): Promise<string[][]> {
  return parseSpreadsheetBufferOrText({
    filename: file.name,
    size: file.size,
    readBuffer: () => file.arrayBuffer(),
    readText: () => file.text(),
  });
}

type ExportCellPrimitive = string | number;

function sanitizeExportCell(cell: ExportCellPrimitive): ExportCellPrimitive {
  if (typeof cell === 'number') {
    return Number.isFinite(cell) ? cell : 0;
  }
  const raw = String(cell ?? '');
  const formulaTrigger = /^[=+\-@\t\r]/.test(raw) && !/^-\d+(?:\.\d+)?$/.test(raw);
  return formulaTrigger ? `'${raw}` : raw;
}

function toWriteExcelRows(aoa: ExportCellPrimitive[][]) {
  return aoa.map((row) =>
    row.map((cell) => {
      const clean = sanitizeExportCell(cell);
      return typeof clean === 'number'
        ? { type: Number, value: clean }
        : { type: String, value: clean };
    })
  );
}

export async function buildAuditorPackXlsxBuffer(params: {
  companyName: string;
  fiscalYear: string;
  sheets: { name: string; headers: string[]; rows: (string | number)[][] }[];
}): Promise<ArrayBuffer> {
  const { companyName, fiscalYear, sheets } = params;
  const { default: writeXlsxFile } = await import('write-excel-file/universal');

  const coverRows: ExportCellPrimitive[][] = [
    ['بسته جامع حسابرسی و ممیزی مالی — بیلیون حساب', ''],
    ['نام شرکت', companyName],
    ['سال مالی', fiscalYear],
    ['تاریخ صدور', new Date().toLocaleDateString('fa-IR')],
    ['تعداد کاربرگ‌ها', sheets.length],
  ];

  const seenNames = new Set<string>(['مشخصات بسته']);
  const sheetSpecs = [
    {
      sheet: 'مشخصات بسته',
      data: toWriteExcelRows(coverRows),
      rightToLeft: true,
    },
    ...sheets.map((s, idx) => {
      let safeName =
        s.name.replace(/[\\/?*[\]:]/g, ' ').trim().slice(0, 28) || `گزارش ${idx + 1}`;
      if (seenNames.has(safeName)) {
        safeName = `${safeName.slice(0, 24)} ${idx + 1}`;
      }
      seenNames.add(safeName);
      return {
        sheet: safeName,
        data: toWriteExcelRows([s.headers, ...s.rows]),
        rightToLeft: true,
      };
    }),
  ];

  const result = await writeXlsxFile(sheetSpecs);
  return result.toArrayBuffer();
}

export async function exportAuditorPackXlsx(params: {
  filename: string;
  companyName: string;
  fiscalYear: string;
  sheets: { name: string; headers: string[]; rows: (string | number)[][] }[];
}): Promise<void> {
  const buffer = await buildAuditorPackXlsxBuffer(params);
  const blob = new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  const safeFile = params.filename.endsWith('.xlsx') ? params.filename : `${params.filename}.xlsx`;
  downloadBlobFile(blob, safeFile);
}

export type BulkTemplateKind =
  | 'inventory'
  | 'parties'
  | 'invoices'
  | 'accounts'
  | 'journals'
  | 'cheques'
  | 'fixed_assets'
  | 'bank_txs'
  | 'employees'
  | 'cost_centers'
  | 'import_dossiers';

export function getBulkImportTemplateSpec(kind: BulkTemplateKind): {
  sheetName: string;
  filename: string;
  aoa: (string | number)[][];
} {
  if (kind === 'inventory') {
    return {
      sheetName: 'لیست کالاها',
      filename: 'billion-hesab-inventory-template.xlsx',
      aoa: [
        [
          'کد کالا',
          'نام کالا',
          'دسته‌بندی',
          'انبار',
          'موجودی',
          'واحد',
          'فی خرید',
          'فی فروش',
          'نقطه سفارش',
          'بارکد',
          'لات',
        ],
        ['HLO-201', 'نخ فیلامنت پلی‌استر ۱۵۰/۴۸', 'نخ و منسوجات', 'انبار مرکزی FIFO', 500, 'کیلوگرم', 210000, 255000, 100, '626100201', 'LOT-1404'],
        ['HLO-202', 'پارچه گردباف ملانژ', 'پارچه', 'انبار مرکزی FIFO', 320, 'کیلوگرم', 340000, 410000, 60, '626100202', 'LOT-1404'],
      ],
    };
  }

  if (kind === 'parties') {
    return {
      sheetName: 'لیست طرف‌حساب‌ها',
      filename: 'billion-hesab-parties-template.xlsx',
      aoa: [
        ['کد تفصیلی', 'نام طرف‌حساب', 'نوع', 'شناسه ملی', 'کد اقتصادی', 'موبایل', 'شهر', 'سقف اعتبار', 'مانده اول دوره'],
        ['C-2001', 'بازرگانی پارس منسوج', 'مشتری', '10102938475', '411398765432', '09123456789', 'تهران', 500000000, 0],
        ['V-3001', 'کارخانه ریسندگی سپهر', 'تامین‌کننده', '10260451234', '411112233445', '03133801122', 'اصفهان', 0, -120000000],
      ],
    };
  }

  if (kind === 'invoices') {
    return {
      sheetName: 'لیست فاکتورها',
      filename: 'billion-hesab-invoices-template.xlsx',
      aoa: [
        ['شماره فاکتور', 'نوع فاکتور', 'طرف‌حساب', 'تاریخ', 'کد کالا', 'نام کالا', 'تعداد', 'واحد', 'فی', 'درصد تخفیف', 'درصد مالیات', 'مبلغ پرداختی', 'انبار'],
        ['INV-1404-901', 'فروش', 'بازرگانی پارس منسوج', '1404/10/12', 'HLO-201', 'نخ فیلامنت پلی‌استر ۱۵۰/۴۸', 120, 'کیلوگرم', 255000, 0, 10, 15000000, 'انبار مرکزی FIFO'],
        ['INV-1404-901', 'فروش', 'بازرگانی پارس منسوج', '1404/10/12', 'HLO-202', 'پارچه گردباف ملانژ', 40, 'کیلوگرم', 410000, 5, 10, 15000000, 'انبار مرکزی FIFO'],
        ['PUR-1404-412', 'خرید', 'کارخانه ریسندگی سپهر', '1404/10/14', 'HLO-201', 'نخ فیلامنت پلی‌استر ۱۵۰/۴۸', 300, 'کیلوگرم', 210000, 0, 10, 69300000, 'انبار مرکزی FIFO'],
      ],
    };
  }

  if (kind === 'accounts') {
    return {
      sheetName: 'کدینگ حساب‌ها',
      filename: 'billion-hesab-accounts-template.xlsx',
      aoa: [
        ['کد حساب', 'عنوان سرفصل', 'سطح', 'کد والد', 'گروه حساب', 'ماهیت', 'تفصیلی اجباری'],
        ['10105', 'صندوق فروشگاه مرکزی', 'معین', '101', 'دارایی', 'بد', 'خیر'],
        ['10209', 'بانک ملت - حساب جاری مغازه', 'معین', '102', 'دارایی', 'بد', 'خیر'],
        ['70108', 'هزینه حمل و پیک مغازه', 'معین', '701', 'هزینه', 'بد', 'بله'],
      ],
    };
  }

  if (kind === 'journals') {
    return {
      sheetName: 'اسناد روزنامه',
      filename: 'billion-hesab-journals-template.xlsx',
      aoa: [
        ['شماره سند', 'تاریخ', 'کد حساب', 'نام حساب', 'شرح', 'بدهکار', 'بستانکار', 'طرف‌حساب'],
        ['DOC-1404-601', '1404/10/15', '70108', 'هزینه حمل و پیک مغازه', 'کرایه ارسال بار به مشتری', 4500000, 0, ''],
        ['DOC-1404-601', '1404/10/15', '10101', 'صندوق مرکزی', 'پرداخت نقدی کرایه حمل', 0, 4500000, ''],
        ['DOC-1404-602', '1404/10/16', '10201', 'حساب بانکی ملت', 'دریافت علی‌الحساب از مشتری', 25000000, 0, 'بازرگانی پارس منسوج'],
        ['DOC-1404-602', '1404/10/16', '10401', 'حساب‌های دریافتنی تجاری', 'دریافت علی‌الحساب از مشتری', 0, 25000000, 'بازرگانی پارس منسوج'],
      ],
    };
  }

  if (kind === 'cheques') {
    return {
      sheetName: 'لیست چک‌های صیادی',
      filename: 'billion-hesab-cheques-template.xlsx',
      aoa: [
        ['شماره چک', 'شناسه صیاد', 'طرف‌حساب', 'بانک', 'شعبه', 'سررسید', 'مبلغ', 'نوع چک', 'بابت'],
        ['CHK-55102', '1234567890123456', 'بازرگانی پارس منسوج', 'بانک ملت', 'بازار تهران', '1404/11/20', 85000000, 'دریافتنی', 'بابت فاکتور فروش'],
        ['CHK-88914', '6543210987654321', 'کارخانه ریسندگی سپهر', 'بانک سامان', 'مرکزی اصفهان', '1404/12/05', 140000000, 'پرداختنی', 'خرید مواد اولیه'],
      ],
    };
  }

  if (kind === 'fixed_assets') {
    return {
      sheetName: 'دفتر دارایی‌های ثابت',
      filename: 'billion-hesab-assets-template.xlsx',
      aoa: [
        ['کد اموال', 'عنوان دارایی', 'گروه دارایی', 'تاریخ خرید', 'بهای تمام‌شده', 'استهلاک انباشته', 'عمر مفید', 'روش استهلاک'],
        ['FA-1404-01', 'لیفتراک برقی ۲.۵ تن انبار', 'ماشین‌آلات انبار', '1403/04/10', 850000000, 120000000, 10, 'خط مستقیم'],
        ['FA-1404-02', 'سیستم سرور و دوربین مداربسته', 'تجهیزات IT', '1404/02/15', 145000000, 15000000, 5, 'نزولی'],
      ],
    };
  }

  if (kind === 'bank_txs') {
    return {
      sheetName: 'صورتحساب بانکی',
      filename: 'billion-hesab-bank-statement-template.xlsx',
      aoa: [
        ['تاریخ', 'نام بانک', 'شرح تراکنش', 'واریز', 'برداشت'],
        ['1404/10/14', 'بانک ملت جاری', 'واریز پایا از بازرگانی پارس منسوج', 45000000, 0],
        ['1404/10/15', 'بانک ملت جاری', 'پرداخت قبض برق و کارمزد انتقال', 0, 6200000],
      ],
    };
  }

  if (kind === 'employees') {
    return {
      sheetName: 'پرسنل و حقوق',
      filename: 'billion-hesab-employees-template.xlsx',
      aoa: [
        ['کد پرسنلی', 'نام و نام خانوادگی', 'کد ملی', 'واحد', 'سمت', 'حقوق پایه', 'حق مسکن', 'بن خواروبار', 'اولاد'],
        ['P-201', 'علیرضا محمدی', '0081234567', 'انبار و توزیع', 'مسئول انبار', 210000000, 22000000, 18000000, 1],
        ['P-202', 'سارا کریمی', '0079876543', 'فروش و صدور فاکتور', 'کارشناس فروش', 195000000, 22000000, 18000000, 0],
      ],
    };
  }

  if (kind === 'cost_centers') {
    return {
      sheetName: 'مراکز هزینه',
      filename: 'billion-hesab-cost-centers-template.xlsx',
      aoa: [
        ['کد مرکز هزینه', 'نام مرکز هزینه', 'مسئول', 'بودجه ماهانه', 'وضعیت'],
        ['CC-101', 'فروشگاه مرکزی بازار', 'احسان راد', 150000000, 'فعال'],
        ['CC-102', 'لجستیک و حمل‌ونقل', 'مهران سهرابی', 95000000, 'فعال'],
      ],
    };
  }

  return {
    sheetName: 'پرونده‌های کوتاژ گمرکی',
    filename: 'billion-hesab-import-dossiers-template.xlsx',
    aoa: [
      ['شماره کوتاژ', 'تامین‌کننده', 'شرح محموله', 'گمرک', 'ارز', 'مبلغ ارزی', 'حقوق گمرکی', 'تاریخ ورود'],
      ['CTG-1404501', 'Guangzhou Textile Co', 'نخ پلی‌استر DTY 150/48', 'گمرک شهید رجایی بندرعباس', 'USD', 28000, 616000000, '1404/10/20'],
    ],
  };
}

export async function buildBulkImportTemplateXlsxBuffer(
  kind: BulkTemplateKind
): Promise<{ filename: string; buffer: ArrayBuffer }> {
  const spec = getBulkImportTemplateSpec(kind);
  const { default: writeXlsxFile } = await import('write-excel-file/universal');
  const result = await writeXlsxFile(toWriteExcelRows(spec.aoa), {
    sheet: spec.sheetName,
    rightToLeft: true,
  });
  return {
    filename: spec.filename,
    buffer: await result.toArrayBuffer(),
  };
}

export async function exportBulkImportTemplateXlsx(kind: BulkTemplateKind): Promise<void> {
  const { filename, buffer } = await buildBulkImportTemplateXlsxBuffer(kind);
  const blob = new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  downloadBlobFile(blob, filename);
}
