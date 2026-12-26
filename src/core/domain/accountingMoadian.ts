import { CompanySettings, InvoiceRecord, PartyRecord } from './types';
import { normalizeDigitsToAscii } from './accountingData';

/* ============================================================================
 * MOADIAN VALIDATION & BATCH TPIS-V2 PAYLOAD GENERATOR
 * Extracted from accountingCore.ts for clean modularity (pure TS, zero UI).
 * ============================================================================ */

export interface MoadianValidationResult {
  valid: boolean;
  errors: string[];
  warnings: string[];
  normalizedBuyerId: string;
}

export function validateMoadianInvoice(
  inv: InvoiceRecord,
  company: CompanySettings,
  party?: PartyRecord
): MoadianValidationResult {
  const errors: string[] = [];
  const warnings: string[] = [];

  const sellerMemory = normalizeDigitsToAscii(company.moadianMemoryId || '').trim();
  const sellerEco = normalizeDigitsToAscii(company.economicCode || '').replace(/[^0-9]/g, '');
  if (!sellerMemory || sellerMemory.length < 4) {
    errors.push('شناسه یکتای حافظه مالیاتی فروشنده در تنظیمات شرکت ثبت نشده است.');
  }
  if (sellerEco.length < 10) {
    errors.push('کد اقتصادی / شناسه ملی فروشنده ناقص است.');
  }

  if (inv.invoiceType === 'proforma') {
    warnings.push('پیش‌فاکتور قابلیت ارسال مستقیم به سامانه مودیان ندارد و ابتدا باید به فاکتور فروش تبدیل شود.');
  }
  if (inv.amount <= 0) {
    errors.push('مبلغ کل صورتحساب باید بزرگ‌تر از صفر باشد.');
  }
  if (inv.items.length === 0) {
    errors.push('صورتحساب فاقد ردیف کالا/خدمات است.');
  }

  const buyerRawId = normalizeDigitsToAscii(
    inv.partyNationalId || party?.economicCode || party?.nationalId || ''
  ).replace(/[^0-9]/g, '');
  const mType = inv.moadianType ?? 'type1';

  if (mType === 'type1' && inv.moadianPattern !== '7_export') {
    if (buyerRawId.length !== 10 && buyerRawId.length !== 11 && buyerRawId.length !== 12 && buyerRawId.length !== 14) {
      errors.push('در صورتحساب نوع اول (B2B)، شناسه ملی ۱۰/۱۱ رقمی یا کد اقتصادی خریدار الزامی است.');
    }
  } else if (mType === 'type2' && buyerRawId.length === 0) {
    warnings.push('صورتحساب نوع دوم بدون کد ملی خریدار (فروش به مصرف‌کننده نهایی) ارسال می‌شود.');
  }

  if (inv.isCorrective && !inv.referenceTaxId) {
    errors.push('در صورتحساب اصلاحی یا ابطالی، شماره منحصر‌به‌فرد مالیاتی مرجع (irtaxid) الزامی است.');
  }

  return {
    valid: errors.length === 0 && inv.invoiceType !== 'proforma',
    errors,
    warnings,
    normalizedBuyerId: buyerRawId,
  };
}

export function buildMoadianBatchJson(
  invoices: InvoiceRecord[],
  company: CompanySettings,
  parties: PartyRecord[]
): {
  jsonText: string;
  validInvoices: InvoiceRecord[];
  rejected: { invoiceNumber: string; errors: string[] }[];
  taxIdByInvoiceId: Record<string, string>;
} {
  const validInvoices: InvoiceRecord[] = [];
  const rejected: { invoiceNumber: string; errors: string[] }[] = [];
  const taxIdByInvoiceId: Record<string, string> = {};

  const packets = [];
  for (let idx = 0; idx < invoices.length; idx += 1) {
    const inv = invoices[idx];
    const party = parties.find(
      (p) => p.code === inv.partyCode || p.name === inv.partyName
    );
    const check = validateMoadianInvoice(inv, company, party);
    if (!check.valid) {
      rejected.push({ invoiceNumber: inv.invoiceNumber, errors: check.errors });
      continue;
    }

    const memory = normalizeDigitsToAscii(company.moadianMemoryId || 'A14049').slice(0, 6).toUpperCase();
    const assignedTaxId =
      inv.moadianTaxId || `${memory}0409${String(100000 + idx).slice(-6)}${String(inv.id).slice(-4).toUpperCase()}`;
    taxIdByInvoiceId[inv.id] = assignedTaxId;
    validInvoices.push(inv);

    const netBeforeVat = Math.max(0, inv.subtotal - inv.discountAmount);
    const inty = inv.moadianType === 'type2' ? 2 : 1;
    const inp = Number((inv.moadianPattern ?? '1_sale').split('_')[0]) || 1;
    const ins = inv.status === 'ابطال‌شده' ? 3 : inv.isCorrective ? 2 : 1;

    packets.push({
      header: {
        taxid: assignedTaxId,
        indatim: Date.now() - idx * 60_000,
        indati2m: Date.now(),
        inty,
        inno: normalizeDigitsToAscii(inv.invoiceNumber).replace(/[^a-zA-Z0-9-]/g, ''),
        irtaxid: inv.referenceTaxId ?? null,
        inp,
        ins,
        tins: normalizeDigitsToAscii(company.economicCode).replace(/[^0-9]/g, ''),
        tinb: inty === 1 ? check.normalizedBuyerId : null,
        tprdis: inv.subtotal,
        tdis: inv.discountAmount,
        tadis: netBeforeVat,
        tvam: inv.vatAmount,
        todam: 0,
        tbill: inv.amount,
        setm: inv.creditAmount === 0 ? 1 : inv.paidAmount > 0 ? 3 : 2,
        cap: inv.paidAmount,
        insp: inv.creditAmount,
      },
      body: inv.items.map((it) => {
        const lineSub = Math.round(it.quantity * it.unitPrice);
        const lineDis = Math.round((lineSub * (it.discountPct || 0)) / 100);
        const lineNet = lineSub - lineDis;
        const lineVat = Math.round((lineNet * (it.vatPct ?? company.taxRate)) / 100);
        return {
          sstid: normalizeDigitsToAscii(it.sku).replace(/[^a-zA-Z0-9]/g, '').padEnd(13, '0').slice(0, 13),
          sstt: it.productName,
          am: it.quantity,
          mu: '164',
          fee: it.unitPrice,
          prdis: lineSub,
          dis: lineDis,
          adis: lineNet,
          vra: it.vatPct ?? company.taxRate,
          vam: lineVat,
          tsstam: it.lineTotal || lineNet + lineVat,
        };
      }),
    });
  }

  const envelope = {
    protocol: 'TPIS-V2-BATCH',
    generatedAt: new Date().toISOString(),
    taxpayerMemoryId: company.moadianMemoryId,
    count: packets.length,
    packets,
  };

  return {
    jsonText: JSON.stringify(envelope, null, 2),
    validInvoices,
    rejected,
    taxIdByInvoiceId,
  };
}
