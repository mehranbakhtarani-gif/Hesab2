import React, { useEffect, useMemo, useState } from 'react';
import { Icon } from '../Icon';
import {
  buildCustomerPortalSnapshot,
  buildSupplierPortalSnapshot,
} from '../../../core/services/portalSchemaBiEngine';
import {
  loadProcurementState,
  loadSupportTickets,
  saveProcurementState,
  saveSupportTickets,
  type ProcurementStoreState,
  type SupportTicketPriority,
  type SupportTicketRecord,
  type SupportTicketType,
} from '../../../core/services/crmAndProcurementEngine';
import { formatCompactRial, getTodayShamsi, toPersianDigits } from '../../../core/domain/accountingData';
import type { ChequeItem, CurrencyUnit, InvoiceRecord, PartyRecord } from '../../../core/domain/types';
import { getCreditTierClasses } from './PartyCreditRiskCard';

interface CustomerSupplierPortalPanelProps {
  parties: PartyRecord[];
  invoices: InvoiceRecord[];
  cheques: ChequeItem[];
  currencyUnit: CurrencyUnit;
  onNotify: (msg: string) => void;
}

export const CustomerSupplierPortalPanel: React.FC<CustomerSupplierPortalPanelProps> = ({
  parties,
  invoices,
  cheques,
  currencyUnit,
  onNotify,
}) => {
  const today = getTodayShamsi();
  const [portalKind, setPortalKind] = useState<'customer' | 'supplier'>('customer');

  const customers = useMemo(
    () => parties.filter((p) => p.partyType === 'customer' || p.partyType === 'both'),
    [parties]
  );
  const suppliers = useMemo(
    () => parties.filter((p) => p.partyType === 'vendor' || p.partyType === 'both'),
    [parties]
  );

  const [selectedCustomerId, setSelectedCustomerId] = useState(customers[0]?.id ?? parties[0]?.id ?? '');
  const [selectedSupplierName, setSelectedSupplierName] = useState(suppliers[0]?.name ?? '');

  const [tickets, setTickets] = useState<SupportTicketRecord[]>(() => loadSupportTickets());
  const [procurement, setProcurement] = useState<ProcurementStoreState>(() => loadProcurementState());
  useEffect(() => {
    const onChanged = () => {
      setTickets(loadSupportTickets());
      setProcurement(loadProcurementState());
    };
    window.addEventListener('bh-erp-modules-changed', onChanged);
    return () => window.removeEventListener('bh-erp-modules-changed', onChanged);
  }, []);

  // Customer self-service ticket form
  const [tktSubject, setTktSubject] = useState('');
  const [tktType, setTktType] = useState<SupportTicketType>('فنی');
  const [tktPriority, setTktPriority] = useState<SupportTicketPriority>('عادی');
  const [tktInvoice, setTktInvoice] = useState('');
  const [tktDesc, setTktDesc] = useState('');

  // Supplier self-service RFQ quote form
  const [quotePrId, setQuotePrId] = useState('');
  const [quotePrice, setQuotePrice] = useState('');
  const [quoteFreight, setQuoteFreight] = useState('0');
  const [quoteDays, setQuoteDays] = useState('5');
  const [quotePayDays, setQuotePayDays] = useState('30');

  const activeCustomer =
    customers.find((c) => c.id === selectedCustomerId) ??
    parties.find((c) => c.id === selectedCustomerId) ??
    customers[0] ??
    null;

  const customerSnapshot = useMemo(
    () =>
      activeCustomer
        ? buildCustomerPortalSnapshot({
            party: activeCustomer,
            invoices,
            cheques,
            tickets,
          })
        : null,
    [activeCustomer, invoices, cheques, tickets]
  );

  const allSupplierNames = useMemo(() => {
    const names = new Set<string>();
    suppliers.forEach((s) => names.add(s.name.trim()));
    procurement.purchaseOrders.forEach((po) => names.add(po.supplierName.trim()));
    procurement.quotes.forEach((q) => names.add(q.supplierName.trim()));
    return Array.from(names).filter(Boolean);
  }, [suppliers, procurement]);

  const effectiveSupplierName = selectedSupplierName || allSupplierNames[0] || '';
  const matchedSupplierObj = suppliers.find((s) => s.name.trim() === effectiveSupplierName.trim());

  const supplierSnapshot = useMemo(
    () =>
      effectiveSupplierName
        ? buildSupplierPortalSnapshot({
            supplierName: effectiveSupplierName,
            supplierCode: matchedSupplierObj?.code,
            procurementState: procurement,
            invoices,
          })
        : null,
    [effectiveSupplierName, matchedSupplierObj, procurement, invoices]
  );

  const copyToken = (token: string) => {
    if (navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(token).then(
        () => onNotify(`کد دسترسی پیش‌نمایش «${token}» کپی شد.`),
        () => onNotify(`کد دسترسی: ${token}`)
      );
    } else {
      onNotify(`کد دسترسی: ${token}`);
    }
  };

  const handleSubmitCustomerTicket = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeCustomer || !tktSubject.trim()) {
      onNotify('موضوع درخواست پشتیبانی الزامی است.');
      return;
    }
    const created: SupportTicketRecord = {
      id: `tkt-${Date.now()}`,
      ticketNumber: `TK-${toPersianDigits(1000 + tickets.length + 1)}`,
      partyName: activeCustomer.name,
      partyCode: activeCustomer.code,
      invoiceNumber: tktInvoice || undefined,
      warrantyCovered: tktType === 'گارانتی',
      type: tktType,
      priority: tktPriority,
      status: 'باز',
      subject: tktSubject.trim(),
      description: tktDesc.trim(),
      owner: 'پورتال مشتری',
      notes: [],
      createdAt: today,
    };
    const next = [created, ...tickets];
    setTickets(next);
    saveSupportTickets(next);
    setTktSubject('');
    setTktDesc('');
    setTktInvoice('');
    onNotify(`درخواست ${created.ticketNumber} از طرف «${activeCustomer.name}» در خدمات پس از فروش ثبت شد.`);
  };

  const handleSubmitSupplierQuote = (e: React.FormEvent) => {
    e.preventDefault();
    if (!effectiveSupplierName || !quotePrId) {
      onNotify('درخواست خرید و نام تامین‌کننده را انتخاب کنید.');
      return;
    }
    const price = Math.max(0, Math.round(Number(quotePrice) || 0));
    if (price <= 0) {
      onNotify('مبلغ پیشنهاد قیمت باید بزرگ‌تر از صفر باشد.');
      return;
    }
    const nextProc: ProcurementStoreState = {
      ...procurement,
      requisitions: procurement.requisitions.map((r) =>
        r.id === quotePrId && r.status === 'باز' ? { ...r, status: 'در حال استعلام' } : r
      ),
      quotes: [
        ...procurement.quotes,
        {
          id: `qt-${Date.now()}`,
          prId: quotePrId,
          supplierName: effectiveSupplierName,
          supplierCode: matchedSupplierObj?.code,
          totalPriceIrr: price,
          freightIrr: Math.max(0, Math.round(Number(quoteFreight) || 0)),
          deliveryDays: Math.max(0, Math.round(Number(quoteDays) || 0)),
          paymentTermsDays: Math.max(0, Math.round(Number(quotePayDays) || 0)),
          notes: 'ثبت‌شده از پورتال تامین‌کننده',
          createdAt: today,
        },
      ],
    };
    setProcurement(nextProc);
    saveProcurementState(nextProc);
    setQuotePrice('');
    setQuoteFreight('0');
    onNotify(`پیشنهاد قیمت «${effectiveSupplierName}» ثبت و به ماتریس RFQ اضافه شد.`);
  };

  return (
    <div className="flex flex-col gap-3">
      {/* Portal Selector Card */}
      <article className="rounded-2xl border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest/34 dark:bg-dark-surface-container-lowest/34 p-4 glass-bento flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container text-[11.5px] font-semibold">
            <button
              type="button"
              onClick={() => setPortalKind('customer')}
              className={`px-3 py-1.5 rounded-lg cursor-pointer ${
                portalKind === 'customer' ? 'bg-light-primary text-white' : 'text-light-on-surface-variant'
              }`}
            >
              پورتال مشتری
            </button>
            <button
              type="button"
              onClick={() => setPortalKind('supplier')}
              className={`px-3 py-1.5 rounded-lg cursor-pointer ${
                portalKind === 'supplier' ? 'bg-light-primary text-white' : 'text-light-on-surface-variant'
              }`}
            >
              پورتال تامین‌کننده
            </button>
          </div>

          {portalKind === 'customer' ? (
            <select
              aria-label="انتخاب مشتری برای پیش‌نمایش پورتال"
              value={activeCustomer?.id ?? ''}
              onChange={(e) => setSelectedCustomerId(e.target.value)}
              className="px-3 py-1.5 rounded-lg bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant text-[12px] min-w-[200px]"
            >
              {(customers.length > 0 ? customers : parties).map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} ({p.code})
                </option>
              ))}
            </select>
          ) : (
            <select
              aria-label="انتخاب تامین‌کننده برای پیش‌نمایش پورتال"
              value={effectiveSupplierName}
              onChange={(e) => setSelectedSupplierName(e.target.value)}
              className="px-3 py-1.5 rounded-lg bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant text-[12px] min-w-[200px]"
            >
              {allSupplierNames.length === 0 ? (
                <option value="">تامین‌کننده‌ای ثبت نشده</option>
              ) : (
                allSupplierNames.map((name) => (
                  <option key={name} value={name}>{name}</option>
                ))
              )}
            </select>
          )}
        </div>

        <div className="flex items-center gap-2 text-[11.5px]">
          {portalKind === 'customer' && customerSnapshot && (
            <button
              type="button"
              onClick={() => copyToken(customerSnapshot.accessToken)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant font-mono cursor-pointer"
            >
              <Icon name="content_copy" className="w-3.5 h-3.5" />
              {customerSnapshot.accessToken}
            </button>
          )}
          {portalKind === 'supplier' && supplierSnapshot && (
            <button
              type="button"
              onClick={() => copyToken(supplierSnapshot.accessToken)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant font-mono cursor-pointer"
            >
              <Icon name="content_copy" className="w-3.5 h-3.5" />
              {supplierSnapshot.accessToken}
            </button>
          )}
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant font-semibold cursor-pointer"
          >
            <Icon name="print" className="w-3.5 h-3.5" />
            چاپ پورتال
          </button>
        </div>
      </article>

      {/* Customer Portal View */}
      {portalKind === 'customer' && customerSnapshot && (
        <div className="flex flex-col gap-3">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="rounded-2xl border border-light-outline-variant bg-light-surface-container-lowest/40 dark:bg-dark-surface-container-lowest/40 p-4 glass-bento">
              <div className="text-[11px] text-light-on-surface-variant">کل خرید مشتری</div>
              <div className="mt-1 text-[16px] font-bold tabular-nums sensitive-money">
                {formatCompactRial(customerSnapshot.totalSalesIrr, currencyUnit)}
              </div>
              <div className="text-[11px] text-light-on-surface-variant mt-0.5 tabular-nums">
                {toPersianDigits(customerSnapshot.invoices.length)} فاکتور و پیش‌فاکتور
              </div>
            </div>
            <div className="rounded-2xl border border-light-outline-variant bg-light-surface-container-lowest/40 dark:bg-dark-surface-container-lowest/40 p-4 glass-bento">
              <div className="text-[11px] text-light-on-surface-variant">پرداخت‌شده</div>
              <div className="mt-1 text-[16px] font-bold tabular-nums text-emerald-700 dark:text-emerald-300 sensitive-money">
                {formatCompactRial(customerSnapshot.totalPaidIrr, currencyUnit)}
              </div>
              <div className="text-[11px] text-light-on-surface-variant mt-0.5 tabular-nums">
                {toPersianDigits(customerSnapshot.cheques.length)} چک دریافتی
              </div>
            </div>
            <div className="rounded-2xl border border-light-outline-variant bg-light-surface-container-lowest/40 dark:bg-dark-surface-container-lowest/40 p-4 glass-bento">
              <div className="text-[11px] text-light-on-surface-variant">مانده بدهی باز</div>
              <div className="mt-1 text-[16px] font-bold tabular-nums sensitive-money">
                {formatCompactRial(customerSnapshot.openReceivableIrr, currencyUnit)}
              </div>
              <div className="text-[11px] text-light-on-surface-variant mt-0.5 tabular-nums">
                سقف اعتبار: {customerSnapshot.party.creditLimit > 0 ? formatCompactRial(customerSnapshot.party.creditLimit, currencyUnit) : 'نامحدود'}
              </div>
            </div>
            <div className="rounded-2xl border border-light-outline-variant bg-light-surface-container-lowest/40 dark:bg-dark-surface-container-lowest/40 p-4 glass-bento">
              <div className="text-[11px] text-light-on-surface-variant">وضعیت اعتباری</div>
              <div className={`mt-1 text-[18px] font-bold tabular-nums ${getCreditTierClasses(customerSnapshot.credit.tier)}`}>
                {toPersianDigits(customerSnapshot.credit.score)} / ۱۰۰
              </div>
              <div className="text-[11px] text-light-on-surface-variant mt-0.5">
                {customerSnapshot.credit.tier} · {toPersianDigits(customerSnapshot.tickets.length)} تیکت
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 xl:grid-cols-12 gap-3 items-start">
            <article className="xl:col-span-7 rounded-2xl border border-light-outline-variant bg-light-surface-container-lowest/34 dark:bg-dark-surface-container-lowest/34 p-4 glass-bento flex flex-col gap-3">
              <h2 className="font-title text-[14px] font-bold">فاکتورها و چک‌های مشتری</h2>
              {customerSnapshot.invoices.length === 0 ? (
                <div className="py-6 text-center text-[12px] text-light-on-surface-variant">
                  فاکتوری برای این مشتری ثبت نشده است.
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[500px] text-right border-collapse text-[12px]">
                    <thead>
                      <tr className="border-b border-light-outline-variant text-light-on-surface-variant">
                        <th className="py-2 px-2 font-bold">شماره فاکتور</th>
                        <th className="py-2 px-2 font-bold">تاریخ / سررسید</th>
                        <th className="py-2 px-2 text-end font-bold">مبلغ</th>
                        <th className="py-2 px-2 font-bold">وضعیت</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-light-outline-variant/60">
                      {customerSnapshot.invoices.map((inv) => (
                        <tr key={inv.id}>
                          <td className="py-2 px-2 font-mono font-bold">{inv.invoiceNumber}</td>
                          <td className="py-2 px-2 tabular-nums text-[11.5px] text-light-on-surface-variant">
                            {inv.date} · {inv.dueDate}
                          </td>
                          <td className="py-2 px-2 text-end tabular-nums font-bold sensitive-money">
                            {formatCompactRial(inv.amount, currencyUnit)}
                          </td>
                          <td className="py-2 px-2 text-[11.5px]">{inv.status}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              {customerSnapshot.cheques.length > 0 && (
                <div className="pt-2 border-t border-light-outline-variant/60 flex flex-col gap-1.5 text-[11.5px]">
                  <div className="font-bold">چک‌های دریافتی ({toPersianDigits(customerSnapshot.cheques.length)})</div>
                  {customerSnapshot.cheques.map((c) => (
                    <div key={c.id} className="flex items-center justify-between border-b border-light-outline-variant/40 pb-1">
                      <span className="font-mono">{c.chequeNumber} · {c.bank} · {c.dueDate}</span>
                      <span className="tabular-nums font-semibold">
                        {formatCompactRial(c.amount, currencyUnit)} · {c.status}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </article>

            <article className="xl:col-span-5 rounded-2xl border border-light-outline-variant bg-light-surface-container-lowest/34 dark:bg-dark-surface-container-lowest/34 p-4 glass-bento flex flex-col gap-3">
              <h2 className="font-title text-[14px] font-bold">ثبت مستقیم درخواست پشتیبانی توسط مشتری</h2>
              <form onSubmit={handleSubmitCustomerTicket} className="flex flex-col gap-2.5 text-[12px]">
                <input
                  type="text"
                  required
                  value={tktSubject}
                  onChange={(e) => setTktSubject(e.target.value)}
                  placeholder="موضوع درخواست یا مشکل..."
                  className="px-2.5 py-1.5 rounded-lg bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant"
                />
                <div className="grid grid-cols-2 gap-2">
                  <select
                    value={tktType}
                    onChange={(e) => setTktType(e.target.value as SupportTicketType)}
                    className="px-2.5 py-1.5 rounded-lg bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant"
                  >
                    <option value="فنی">فنی</option>
                    <option value="گارانتی">گارانتی</option>
                    <option value="شکایت">شکایت</option>
                    <option value="سایر">سایر</option>
                  </select>
                  <select
                    value={tktPriority}
                    onChange={(e) => setTktPriority(e.target.value as SupportTicketPriority)}
                    className="px-2.5 py-1.5 rounded-lg bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant"
                  >
                    <option value="عادی">اولویت عادی</option>
                    <option value="فوری">اولویت فوری</option>
                    <option value="بحرانی">اولویت بحرانی</option>
                  </select>
                </div>
                <select
                  value={tktInvoice}
                  onChange={(e) => setTktInvoice(e.target.value)}
                  className="px-2.5 py-1.5 rounded-lg bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant"
                >
                  <option value="">انتخاب فاکتور مرتبط (اختیاری)</option>
                  {customerSnapshot.invoices.map((inv) => (
                    <option key={inv.id} value={inv.invoiceNumber}>{inv.invoiceNumber} — {inv.date}</option>
                  ))}
                </select>
                <textarea
                  rows={2}
                  value={tktDesc}
                  onChange={(e) => setTktDesc(e.target.value)}
                  placeholder="توضیحات مشتری..."
                  className="px-2.5 py-1.5 rounded-lg bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant"
                />
                <button type="submit" className="bh-btn-primary py-2 rounded-xl font-bold cursor-pointer">
                  ارسال تیکت به واحد خدمات پس از فروش
                </button>
              </form>

              {customerSnapshot.tickets.length > 0 && (
                <div className="pt-2 border-t border-light-outline-variant/60 flex flex-col gap-1.5 text-[11.5px]">
                  <div className="font-bold">تیکت‌های ثبت‌شده مشتری</div>
                  {customerSnapshot.tickets.map((t) => (
                    <div key={t.id} className="flex items-center justify-between border-b border-light-outline-variant/40 pb-1">
                      <span className="truncate">{t.ticketNumber} · {t.subject}</span>
                      <span className="shrink-0 text-light-on-surface-variant">{t.status}</span>
                    </div>
                  ))}
                </div>
              )}
            </article>
          </div>
        </div>
      )}

      {/* Supplier Portal View */}
      {portalKind === 'supplier' && (
        !supplierSnapshot ? (
          <article className="rounded-2xl border border-dashed border-light-outline-variant p-8 text-center text-[12px] text-light-on-surface-variant">
            هیچ تامین‌کننده‌ای در فهرست اشخاص یا خریدها ثبت نشده است.
          </article>
        ) : (
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-3 items-start">
            <article className="xl:col-span-6 rounded-2xl border border-light-outline-variant bg-light-surface-container-lowest/34 dark:bg-dark-surface-container-lowest/34 p-4 glass-bento flex flex-col gap-3">
              <h2 className="font-title text-[14px] font-bold">
                استعلام‌های باز برای ثبت پیشنهاد ({toPersianDigits(supplierSnapshot.openRequisitions.length)})
              </h2>
              {supplierSnapshot.openRequisitions.length === 0 ? (
                <div className="py-6 text-center text-[12px] text-light-on-surface-variant">
                  در حال حاضر درخواست خرید بازی برای استعلام وجود ندارد.
                </div>
              ) : (
                <form onSubmit={handleSubmitSupplierQuote} className="flex flex-col gap-3 text-[12px]">
                  <select
                    required
                    value={quotePrId}
                    onChange={(e) => setQuotePrId(e.target.value)}
                    className="px-2.5 py-1.5 rounded-lg bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant"
                  >
                    <option value="">انتخاب درخواست خرید (PR)...</option>
                    {supplierSnapshot.openRequisitions.map(({ pr, alreadyQuoted }) => (
                      <option key={pr.id} value={pr.id}>
                        {pr.prNumber} — {pr.department} ({toPersianDigits(pr.items.length)} ردیف)
                        {alreadyQuoted ? ' [پیشنهاد ثبت شده]' : ''}
                      </option>
                    ))}
                  </select>
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      type="number"
                      required
                      dir="ltr"
                      value={quotePrice}
                      onChange={(e) => setQuotePrice(e.target.value)}
                      placeholder="مبلغ پیشنهادی (ریال)"
                      className="px-2.5 py-1.5 rounded-lg bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant font-mono tabular-nums"
                    />
                    <input
                      type="number"
                      dir="ltr"
                      value={quoteFreight}
                      onChange={(e) => setQuoteFreight(e.target.value)}
                      placeholder="هزینه حمل (ریال)"
                      className="px-2.5 py-1.5 rounded-lg bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant font-mono tabular-nums"
                    />
                    <input
                      type="number"
                      dir="ltr"
                      value={quoteDays}
                      onChange={(e) => setQuoteDays(e.target.value)}
                      placeholder="زمان تحویل (روز)"
                      className="px-2.5 py-1.5 rounded-lg bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant font-mono tabular-nums"
                    />
                    <input
                      type="number"
                      dir="ltr"
                      value={quotePayDays}
                      onChange={(e) => setQuotePayDays(e.target.value)}
                      placeholder="مهلت تسویه (روز)"
                      className="px-2.5 py-1.5 rounded-lg bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant font-mono tabular-nums"
                    />
                  </div>
                  <button type="submit" className="bh-btn-primary py-2 rounded-xl font-bold cursor-pointer">
                    ارسال پیشنهاد قیمت به ماتریس RFQ
                  </button>
                </form>
              )}
            </article>

            <article className="xl:col-span-6 rounded-2xl border border-light-outline-variant bg-light-surface-container-lowest/34 dark:bg-dark-surface-container-lowest/34 p-4 glass-bento flex flex-col gap-3">
              <div className="flex items-center justify-between">
                <h2 className="font-title text-[14px] font-bold">
                  سفارش‌های خرید (PO) تامین‌کننده
                </h2>
                <span className="text-[11.5px] font-bold tabular-nums sensitive-money">
                  مجموع: {formatCompactRial(supplierSnapshot.totalPoValueIrr, currencyUnit)}
                </span>
              </div>
              {supplierSnapshot.purchaseOrders.length === 0 ? (
                <div className="py-6 text-center text-[12px] text-light-on-surface-variant">
                  سفارش خریدی برای این تامین‌کننده صادر نشده است.
                </div>
              ) : (
                <div className="flex flex-col gap-2 text-[11.5px]">
                  {supplierSnapshot.purchaseOrders.map(({ po, match }) => (
                    <div key={po.id} className="rounded-xl border border-light-outline-variant/70 p-3 flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <div className="font-mono font-bold">{po.poNumber} · {po.date}</div>
                        <div className="text-light-on-surface-variant">{po.status} · تطبیق: {match.status}</div>
                      </div>
                      <div className="font-bold tabular-nums sensitive-money">
                        {formatCompactRial(match.poTotalIrr, currencyUnit)}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </article>
          </div>
        )
      )}
    </div>
  );
};
