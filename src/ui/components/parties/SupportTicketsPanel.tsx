import React, { useEffect, useMemo, useState } from 'react';
import { Icon } from '../Icon';
import { HoldToConfirmButton, MobileBottomSheet } from '../MotionPrimitives';
import { BottomSheetGrabHandle } from '../UiPrimitives';
import {
  computeSupportMetrics,
  loadSupportTickets,
  saveSupportTickets,
  type SupportTicketPriority,
  type SupportTicketRecord,
  type SupportTicketStatus,
  type SupportTicketType,
} from '../../../core/services/crmAndProcurementEngine';
import { getTodayShamsi, toPersianDigits } from '../../../core/domain/accountingData';
import type { InvoiceRecord, PartyRecord } from '../../../core/domain/types';

interface SupportTicketsPanelProps {
  parties: PartyRecord[];
  invoices: InvoiceRecord[];
  operatorName?: string;
  onNotify: (msg: string) => void;
}

const TICKET_TYPES: SupportTicketType[] = ['فنی', 'گارانتی', 'شکایت', 'سایر'];
const TICKET_PRIORITIES: SupportTicketPriority[] = ['عادی', 'فوری', 'بحرانی'];
const TICKET_STATUSES: SupportTicketStatus[] = ['باز', 'در حال بررسی', 'منتظر پاسخ', 'بسته‌شده'];

function priorityTextClass(p: SupportTicketPriority): string {
  if (p === 'بحرانی') return 'text-rose-700 dark:text-rose-300 font-bold';
  if (p === 'فوری') return 'text-amber-700 dark:text-amber-300 font-semibold';
  return 'text-light-on-surface-variant dark:text-dark-on-surface-variant';
}

export const SupportTicketsPanel: React.FC<SupportTicketsPanelProps> = ({
  parties,
  invoices,
  operatorName = 'پشتیبانی',
  onNotify,
}) => {
  const today = getTodayShamsi();
  const [tickets, setTickets] = useState<SupportTicketRecord[]>(() => loadSupportTickets());
  useEffect(() => {
    const onChanged = () => setTickets(loadSupportTickets());
    window.addEventListener('bh-erp-modules-changed', onChanged);
    return () => window.removeEventListener('bh-erp-modules-changed', onChanged);
  }, []);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'همه' | SupportTicketStatus>('همه');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [editingTicketId, setEditingTicketId] = useState<string | null>(null);
  const [isDesktopLg, setIsDesktopLg] = useState<boolean>(() =>
    typeof window !== 'undefined' && typeof window.matchMedia === 'function'
      ? window.matchMedia('(min-width: 1024px)').matches
      : true
  );
  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mql = window.matchMedia('(min-width: 1024px)');
    const onChange = (ev: MediaQueryListEvent) => setIsDesktopLg(ev.matches);
    setIsDesktopLg(mql.matches);
    mql.addEventListener('change', onChange);
    return () => mql.removeEventListener('change', onChange);
  }, []);

  const [partyName, setPartyName] = useState(parties[0]?.name ?? '');
  const [invoiceNumber, setInvoiceNumber] = useState('');
  const [itemName, setItemName] = useState('');
  const [warrantyCovered, setWarrantyCovered] = useState(false);
  const [type, setType] = useState<SupportTicketType>('فنی');
  const [priority, setPriority] = useState<SupportTicketPriority>('عادی');
  const [subject, setSubject] = useState('');
  const [description, setDescription] = useState('');
  const [noteDraft, setNoteDraft] = useState('');
  const [csatDraft, setCsatDraft] = useState<number>(5);

  const persist = (next: SupportTicketRecord[]) => {
    setTickets(next);
    saveSupportTickets(next);
  };

  const metrics = useMemo(() => computeSupportMetrics(tickets), [tickets]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return tickets.filter((t) => {
      if (statusFilter !== 'همه' && t.status !== statusFilter) return false;
      if (q) {
        const hay = `${t.ticketNumber} ${t.partyName} ${t.subject} ${t.invoiceNumber ?? ''} ${t.itemName ?? ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [tickets, search, statusFilter]);

  const selected = tickets.find((t) => t.id === selectedId) ?? null;

  const partyInvoices = useMemo(
    () => invoices.filter((i) => !partyName.trim() || i.partyName.trim() === partyName.trim()),
    [invoices, partyName]
  );

  const resetForm = () => {
    setEditingTicketId(null);
    setPartyName(parties[0]?.name ?? '');
    setInvoiceNumber('');
    setItemName('');
    setWarrantyCovered(false);
    setType('فنی');
    setPriority('عادی');
    setSubject('');
    setDescription('');
  };

  const openEditTicket = (ticket: SupportTicketRecord) => {
    setEditingTicketId(ticket.id);
    setPartyName(ticket.partyName);
    setInvoiceNumber(ticket.invoiceNumber ?? '');
    setItemName(ticket.itemName ?? '');
    setWarrantyCovered(Boolean(ticket.warrantyCovered));
    setType(ticket.type);
    setPriority(ticket.priority);
    setSubject(ticket.subject);
    setDescription(ticket.description);
    setFormOpen(true);
  };

  const handleDeleteTicket = (id: string) => {
    const target = tickets.find((t) => t.id === id);
    persist(tickets.filter((t) => t.id !== id));
    if (selectedId === id) setSelectedId(null);
    if (editingTicketId === id) {
      setEditingTicketId(null);
      setFormOpen(false);
    }
    onNotify(target ? `تیکت ${target.ticketNumber} حذف شد.` : 'تیکت حذف شد.');
  };

  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault();
    if (!partyName.trim() || !subject.trim()) {
      onNotify('نام مشتری و موضوع تیکت الزامی است.');
      return;
    }
    const matchedParty = parties.find((p) => p.name.trim() === partyName.trim());
    if (editingTicketId) {
      const next = tickets.map((t) =>
        t.id === editingTicketId
          ? {
              ...t,
              partyName: partyName.trim(),
              partyCode: matchedParty?.code,
              invoiceNumber: invoiceNumber.trim() || undefined,
              itemName: itemName.trim() || undefined,
              warrantyCovered,
              type,
              priority,
              subject: subject.trim(),
              description: description.trim(),
            }
          : t
      );
      persist(next);
      setFormOpen(false);
      resetForm();
      onNotify('اطلاعات تیکت پشتیبانی به‌روزرسانی شد.');
      return;
    }
    const created: SupportTicketRecord = {
      id: `tkt-${Date.now()}`,
      ticketNumber: `TK-${toPersianDigits(1000 + tickets.length + 1)}`,
      partyName: partyName.trim(),
      partyCode: matchedParty?.code,
      invoiceNumber: invoiceNumber.trim() || undefined,
      itemName: itemName.trim() || undefined,
      warrantyCovered,
      type,
      priority,
      status: 'باز',
      subject: subject.trim(),
      description: description.trim(),
      owner: operatorName,
      notes: [],
      createdAt: today,
    };
    persist([created, ...tickets]);
    setSelectedId(created.id);
    resetForm();
    setFormOpen(false);
    onNotify(`تیکت پشتیبانی ${created.ticketNumber} ثبت شد.`);
  };

  const handleAddNote = () => {
    if (!selected || !noteDraft.trim()) return;
    const next = tickets.map((t) =>
      t.id === selected.id
        ? {
            ...t,
            notes: [
              ...t.notes,
              { id: `n-${Date.now()}`, author: operatorName, date: today, text: noteDraft.trim() },
            ],
          }
        : t
    );
    persist(next);
    setNoteDraft('');
  };

  const updateStatus = (id: string, nextStatus: SupportTicketStatus, csat?: number) => {
    persist(
      tickets.map((t) =>
        t.id === id
          ? {
              ...t,
              status: nextStatus,
              closedAt: nextStatus === 'بسته‌شده' ? today : t.closedAt,
              csatScore: nextStatus === 'بسته‌شده' ? csat ?? t.csatScore : t.csatScore,
            }
          : t
      )
    );
    onNotify(`وضعیت تیکت به «${nextStatus}» تغییر کرد.`);
  };

  return (
    <div className="flex flex-col gap-3">
      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="rounded-2xl border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest/40 dark:bg-dark-surface-container-lowest/40 p-4 glass-bento">
          <div className="text-[11px] text-light-on-surface-variant">تیکت‌های باز</div>
          <div className="mt-1 text-[20px] font-bold tabular-nums">{toPersianDigits(metrics.openCount)}</div>
          <div className="text-[11px] text-light-on-surface-variant mt-0.5 tabular-nums">
            از مجموع {toPersianDigits(metrics.totalCount)} تیکت
          </div>
        </div>
        <div className="rounded-2xl border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest/40 dark:bg-dark-surface-container-lowest/40 p-4 glass-bento">
          <div className="text-[11px] text-light-on-surface-variant">فوری و بحرانی باز</div>
          <div
            className={`mt-1 text-[20px] font-bold tabular-nums ${
              metrics.urgentOpenCount > 0 ? 'text-rose-600 dark:text-rose-400' : 'text-emerald-600 dark:text-emerald-400'
            }`}
          >
            {toPersianDigits(metrics.urgentOpenCount)}
          </div>
          <div className="text-[11px] text-light-on-surface-variant mt-0.5">نیازمند رسیدگی سریع</div>
        </div>
        <div className="rounded-2xl border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest/40 dark:bg-dark-surface-container-lowest/40 p-4 glass-bento">
          <div className="text-[11px] text-light-on-surface-variant">پرونده‌های گارانتی</div>
          <div className="mt-1 text-[20px] font-bold tabular-nums">{toPersianDigits(metrics.warrantyCount)}</div>
          <div className="text-[11px] text-light-on-surface-variant mt-0.5">تحت پوشش خدمات</div>
        </div>
        <div className="rounded-2xl border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest/40 dark:bg-dark-surface-container-lowest/40 p-4 glass-bento">
          <div className="text-[11px] text-light-on-surface-variant">میانگین رضایت (CSAT)</div>
          <div className="mt-1 text-[20px] font-bold tabular-nums text-emerald-600 dark:text-emerald-400">
            {metrics.ratedCount > 0 ? `${metrics.avgCsat.toLocaleString('fa-IR')} / ۵` : '—'}
          </div>
          <div className="text-[11px] text-light-on-surface-variant mt-0.5 tabular-nums">
            بر اساس {toPersianDigits(metrics.ratedCount)} ارزیابی
          </div>
        </div>
      </div>

      {/* Controls */}
      <article className="rounded-2xl border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest/34 dark:bg-dark-surface-container-lowest/34 p-4 glass-bento flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2 flex-1 min-w-[220px]">
          <div className="relative flex-1 max-w-sm">
            <Icon name="search" className="w-4 h-4 text-light-on-surface-variant absolute top-1/2 -translate-y-1/2 start-2.5 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="جستجوی شماره تیکت، مشتری، موضوع یا فاکتور..."
              className="w-full ps-8 pe-3 py-1.5 rounded-lg bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant text-[12px]"
            />
          </div>
          <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container text-[11px] font-semibold">
            {(['همه', ...TICKET_STATUSES] as const).map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => setStatusFilter(s)}
                className={`px-2.5 py-1 rounded-lg cursor-pointer ${
                  statusFilter === s ? 'bg-light-primary text-white' : 'text-light-on-surface-variant'
                }`}
              >
                {s}
              </button>
            ))}
          </div>
        </div>
        <button
          type="button"
          onClick={() => {
            resetForm();
            setFormOpen(true);
          }}
          className="bh-btn-primary inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-[12px] font-bold cursor-pointer"
        >
          <Icon name="support_agent" className="w-4 h-4" />
          ثبت تیکت جدید
        </button>
      </article>

      {/* Main List + Detail */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 items-start">
        <article
          className={`${
            selected && isDesktopLg ? 'lg:col-span-7' : 'lg:col-span-12'
          } rounded-2xl border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest/34 dark:bg-dark-surface-container-lowest/34 p-4 glass-bento`}
        >
          {filtered.length === 0 ? (
            <div className="py-10 text-center flex flex-col items-center gap-2 text-[12px]">
              <Icon name="support_agent" className="w-8 h-8 text-light-on-surface-variant" />
              <div className="font-bold">تیکت پشتیبانی با این فیلتر ثبت نشده است</div>
              <p className="text-light-on-surface-variant">
                برای پیگیری شکایات، درخواست‌های فنی یا گارانتی مشتریان، اولین تیکت را ثبت کنید.
              </p>
            </div>
          ) : (
            <div className="flex flex-col gap-3">
              {filtered.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setSelectedId(t.id)}
                  className={`text-right w-full rounded-xl border p-4 transition-colors cursor-pointer flex flex-col gap-1.5 ${
                    selectedId === t.id
                      ? 'border-light-primary bg-light-primary/5 dark:bg-dark-primary-container/15'
                      : 'border-light-outline-variant/80 dark:border-dark-outline-variant/80 bg-light-surface-container-low/40 dark:bg-dark-surface-container/40 hover:border-light-primary/50'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 text-[12.5px]">
                    <span className="font-bold truncate">{t.subject}</span>
                    <span className="font-mono text-[11px] text-light-on-surface-variant shrink-0">{t.ticketNumber}</span>
                  </div>
                  <div className="text-[11.5px] text-light-on-surface-variant flex flex-wrap items-center gap-x-1.5">
                    <span>{t.partyName}</span>
                    <span aria-hidden="true">·</span>
                    <span>{t.type}</span>
                    <span aria-hidden="true">·</span>
                    <span className={priorityTextClass(t.priority)}>اولویت {t.priority}</span>
                    <span aria-hidden="true">·</span>
                    <span>{t.status}</span>
                    {t.warrantyCovered && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="text-emerald-700 dark:text-emerald-300 font-semibold">تحت گارانتی</span>
                      </>
                    )}
                    {t.csatScore && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="tabular-nums font-semibold">رضایت {toPersianDigits(t.csatScore)}/۵</span>
                      </>
                    )}
                  </div>
                </button>
              ))}
            </div>
          )}
        </article>

        {selected && isDesktopLg && (
          <aside className="lg:col-span-5 lg:sticky lg:top-[80px] rounded-2xl border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest/40 dark:bg-dark-surface-container-lowest/40 p-4 glass-bento flex flex-col gap-3 text-[12px]">
            <div className="flex items-start justify-between gap-2 pb-2 border-b border-light-outline-variant">
              <div>
                <div className="font-mono text-[11px] text-light-on-surface-variant">{selected.ticketNumber} · {selected.createdAt}</div>
                <h3 className="font-title text-[14px] font-bold mt-0.5">{selected.subject}</h3>
              </div>
              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={() => openEditTicket(selected)}
                  aria-label="ویرایش تیکت"
                  title="ویرایش تیکت"
                  className="p-1.5 rounded-lg hover:bg-light-surface-container text-light-primary cursor-pointer"
                >
                  <Icon name="edit" className="w-4 h-4" />
                </button>
                <button type="button" onClick={() => setSelectedId(null)} aria-label="بستن جزئیات تیکت" className="p-1.5 rounded-lg hover:bg-light-surface-container cursor-pointer">
                  <Icon name="close" className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2 text-[11.5px]">
              <div>
                <span className="text-light-on-surface-variant">مشتری: </span>
                <span className="font-semibold">{selected.partyName}</span>
              </div>
              <div>
                <span className="text-light-on-surface-variant">فاکتور مرتبط: </span>
                <span className="font-mono">{selected.invoiceNumber || '—'}</span>
              </div>
              <div>
                <span className="text-light-on-surface-variant">کالا: </span>
                <span>{selected.itemName || '—'}</span>
              </div>
              <div>
                <span className="text-light-on-surface-variant">گارانتی: </span>
                <span>{selected.warrantyCovered ? 'بله' : 'خیر'}</span>
              </div>
            </div>

            {selected.description && (
              <p className="text-[11.5px] leading-relaxed text-light-on-surface-variant border-t border-light-outline-variant/60 pt-2">
                {selected.description}
              </p>
            )}

            <div className="flex flex-col gap-2 pt-2 border-t border-light-outline-variant/60">
              <div className="font-bold text-[11.5px]">تغییر وضعیت تیکت</div>
              <div className="flex flex-wrap gap-1.5">
                {TICKET_STATUSES.filter((s) => s !== 'بسته‌شده').map((st) => (
                  <button
                    key={st}
                    type="button"
                    onClick={() => updateStatus(selected.id, st)}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold cursor-pointer border ${
                      selected.status === st
                        ? 'bg-light-primary text-white border-light-primary'
                        : 'bg-light-surface-container-low dark:bg-dark-surface-container border-light-outline-variant'
                    }`}
                  >
                    {st}
                  </button>
                ))}
              </div>

              {selected.status !== 'بسته‌شده' && (
                <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
                  <div className="inline-flex items-center gap-1">
                    <span className="text-[11px] text-light-on-surface-variant">رضایت مشتری:</span>
                    {[1, 2, 3, 4, 5].map((n) => (
                      <button
                        key={n}
                        type="button"
                        onClick={() => setCsatDraft(n)}
                        className={`p-0.5 cursor-pointer ${
                          n <= csatDraft ? 'text-amber-500' : 'text-light-on-surface-variant/40'
                        }`}
                        aria-label={`امتیاز ${n}`}
                      >
                        <Icon name="star" className="w-4 h-4" />
                      </button>
                    ))}
                  </div>
                  <button
                    type="button"
                    onClick={() => updateStatus(selected.id, 'بسته‌شده', csatDraft)}
                    className="px-3 py-1 rounded-lg bg-emerald-600 text-white text-[11px] font-bold cursor-pointer"
                  >
                    بستن تیکت و ثبت امتیاز
                  </button>
                </div>
              )}
            </div>

            <div className="flex flex-col gap-2 pt-2 border-t border-light-outline-variant/60">
              <div className="font-bold text-[11.5px]">گزارش پیگیری و یادداشت فنی ({toPersianDigits(selected.notes.length)})</div>
              {selected.notes.map((n) => (
                <div key={n.id} className="rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container p-2.5 text-[11.5px]">
                  <div className="text-[10.5px] text-light-on-surface-variant mb-1">{n.author} · {n.date}</div>
                  <div>{n.text}</div>
                </div>
              ))}
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  value={noteDraft}
                  onChange={(e) => setNoteDraft(e.target.value)}
                  placeholder="افزودن یادداشت پیگیری یا نتیجه بررسی فنی..."
                  className="flex-1 px-2.5 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant text-[11.5px]"
                />
                <button
                  type="button"
                  onClick={handleAddNote}
                  className="px-3 py-1.5 rounded-lg bg-light-primary text-white text-[11.5px] font-bold cursor-pointer"
                >
                  ثبت
                </button>
              </div>
            </div>

            <div className="pt-2 border-t border-light-outline-variant/60 flex justify-end">
              <HoldToConfirmButton
                label="حذف تیکت"
                holdLabel="نگه دارید..."
                icon="delete"
                tone="danger"
                onConfirm={() => handleDeleteTicket(selected.id)}
                className="px-3 py-1.5 rounded-lg text-[11px] font-semibold"
              />
            </div>
          </aside>
        )}
      </div>

      {!isDesktopLg && (
        <MobileBottomSheet
          open={Boolean(selected)}
          onClose={() => setSelectedId(null)}
          ariaLabel={selected ? `جزئیات تیکت ${selected.ticketNumber}` : 'جزئیات تیکت'}
          maxWidthClass="max-w-lg"
        >
          {selected && (
            <div className="flex flex-col gap-3 text-[12px]">
              <div className="flex items-start justify-between gap-2 pb-2 border-b border-light-outline-variant">
                <div>
                  <div className="font-mono text-[11px] text-light-on-surface-variant">{selected.ticketNumber} · {selected.createdAt}</div>
                  <h3 className="font-title text-[14px] font-bold mt-0.5">{selected.subject}</h3>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => openEditTicket(selected)}
                    aria-label="ویرایش تیکت"
                    className="p-2 rounded-lg hover:bg-light-surface-container text-light-primary cursor-pointer"
                  >
                    <Icon name="edit" className="w-4 h-4" />
                  </button>
                  <button type="button" onClick={() => setSelectedId(null)} aria-label="بستن جزئیات تیکت" className="p-2 rounded-lg hover:bg-light-surface-container cursor-pointer">
                    <Icon name="close" className="w-4 h-4" />
                  </button>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2 text-[11.5px]">
                <div><span className="text-light-on-surface-variant">مشتری: </span><span className="font-semibold">{selected.partyName}</span></div>
                <div><span className="text-light-on-surface-variant">فاکتور: </span><span className="font-mono">{selected.invoiceNumber || '—'}</span></div>
                <div><span className="text-light-on-surface-variant">کالا: </span><span>{selected.itemName || '—'}</span></div>
                <div><span className="text-light-on-surface-variant">گارانتی: </span><span>{selected.warrantyCovered ? 'بله' : 'خیر'}</span></div>
              </div>
              {selected.description && (
                <p className="text-[11.5px] leading-relaxed text-light-on-surface-variant border-t border-light-outline-variant/60 pt-2">
                  {selected.description}
                </p>
              )}
              <div className="flex flex-col gap-2 pt-2 border-t border-light-outline-variant/60">
                <div className="font-bold text-[11.5px]">تغییر وضعیت تیکت</div>
                <div className="flex flex-wrap gap-1.5">
                  {TICKET_STATUSES.filter((s) => s !== 'بسته‌شده').map((st) => (
                    <button
                      key={st}
                      type="button"
                      onClick={() => updateStatus(selected.id, st)}
                      className={`px-3 py-1.5 rounded-lg text-[11.5px] font-semibold cursor-pointer border min-h-[38px] ${
                        selected.status === st
                          ? 'bg-light-primary text-white border-light-primary'
                          : 'bg-light-surface-container-low dark:bg-dark-surface-container border-light-outline-variant'
                      }`}
                    >
                      {st}
                    </button>
                  ))}
                </div>
                {selected.status !== 'بسته‌شده' && (
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
                    <div className="inline-flex items-center gap-1">
                      <span className="text-[11px] text-light-on-surface-variant">رضایت:</span>
                      {[1, 2, 3, 4, 5].map((n) => (
                        <button
                          key={n}
                          type="button"
                          onClick={() => setCsatDraft(n)}
                          className={`p-1 cursor-pointer ${n <= csatDraft ? 'text-amber-500' : 'text-light-on-surface-variant/40'}`}
                          aria-label={`امتیاز ${n}`}
                        >
                          <Icon name="star" className="w-4 h-4" />
                        </button>
                      ))}
                    </div>
                    <button
                      type="button"
                      onClick={() => updateStatus(selected.id, 'بسته‌شده', csatDraft)}
                      className="px-3 py-2 rounded-lg bg-emerald-600 text-white text-[11.5px] font-bold cursor-pointer min-h-[40px]"
                    >
                      بستن تیکت و ثبت امتیاز
                    </button>
                  </div>
                )}
              </div>
              <div className="flex flex-col gap-2 pt-2 border-t border-light-outline-variant/60">
                <div className="font-bold text-[11.5px]">یادداشت‌های پیگیری ({toPersianDigits(selected.notes.length)})</div>
                {selected.notes.map((n) => (
                  <div key={n.id} className="rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container p-2.5 text-[11.5px]">
                    <div className="text-[10.5px] text-light-on-surface-variant mb-1">{n.author} · {n.date}</div>
                    <div>{n.text}</div>
                  </div>
                ))}
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    value={noteDraft}
                    onChange={(e) => setNoteDraft(e.target.value)}
                    placeholder="افزودن یادداشت پیگیری..."
                    className="flex-1 px-2.5 py-2 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant text-[12px]"
                  />
                  <button
                    type="button"
                    onClick={handleAddNote}
                    className="px-3.5 py-2 rounded-lg bg-light-primary text-white text-[12px] font-bold cursor-pointer min-h-[40px]"
                  >
                    ثبت
                  </button>
                </div>
              </div>
              <div className="pt-2 border-t border-light-outline-variant/60 flex justify-end">
                <HoldToConfirmButton
                  label="حذف تیکت"
                  holdLabel="نگه دارید..."
                  icon="delete"
                  tone="danger"
                  onConfirm={() => handleDeleteTicket(selected.id)}
                  className="px-3 py-2 rounded-lg text-[11.5px] font-semibold min-h-[40px]"
                />
              </div>
            </div>
          )}
        </MobileBottomSheet>
      )}

      {formOpen && (
        <div
          className="fixed inset-0 z-[90] flex items-end sm:items-center justify-center p-0 sm:p-4 bg-slate-950/60 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          onClick={() => setFormOpen(false)}
        >
          <form
            onClick={(e) => e.stopPropagation()}
            onSubmit={handleCreate}
            className="w-full max-w-lg rounded-t-3xl sm:rounded-2xl bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant p-4 pb-[calc(1rem+env(safe-area-inset-bottom,0px))] max-h-[92dvh] overflow-y-auto flex flex-col gap-3 text-[12px]"
          >
            <BottomSheetGrabHandle />
            <div className="flex items-center justify-between pb-2 border-b border-light-outline-variant">
              <h2 className="font-title text-[14px] font-bold">
                {editingTicketId ? 'ویرایش تیکت پشتیبانی' : 'ثبت تیکت پشتیبانی / خدمات پس از فروش'}
              </h2>
              <button type="button" onClick={() => setFormOpen(false)} className="cursor-pointer p-1.5 rounded-full hover:bg-light-surface-container">
                <Icon name="close" className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="flex flex-col gap-1">
                <span className="font-semibold">نام مشتری *</span>
                <input
                  list="crm-ticket-parties"
                  required
                  value={partyName}
                  onChange={(e) => setPartyName(e.target.value)}
                  className="px-2.5 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant"
                />
                <datalist id="crm-ticket-parties">
                  {parties.map((p) => (
                    <option key={p.id} value={p.name} />
                  ))}
                </datalist>
              </label>
              <label className="flex flex-col gap-1">
                <span className="font-semibold">فاکتور مرتبط</span>
                <select
                  value={invoiceNumber}
                  onChange={(e) => setInvoiceNumber(e.target.value)}
                  className="px-2.5 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant"
                >
                  <option value="">بدون اتصال به فاکتور</option>
                  {partyInvoices.map((inv) => (
                    <option key={inv.id} value={inv.invoiceNumber}>
                      {inv.invoiceNumber} — {inv.date}
                    </option>
                  ))}
                </select>
              </label>
              <label className="flex flex-col gap-1">
                <span className="font-semibold">نوع درخواست</span>
                <select
                  value={type}
                  onChange={(e) => setType(e.target.value as SupportTicketType)}
                  className="px-2.5 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant"
                >
                  {TICKET_TYPES.map((t) => (
                    <option key={t} value={t}>{t}</option>
                  ))}
                </select>
              </label>
              <label className="flex flex-col gap-1">
                <span className="font-semibold">اولویت</span>
                <select
                  value={priority}
                  onChange={(e) => setPriority(e.target.value as SupportTicketPriority)}
                  className="px-2.5 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant"
                >
                  {TICKET_PRIORITIES.map((p) => (
                    <option key={p} value={p}>{p}</option>
                  ))}
                </select>
              </label>
              <label className="flex flex-col gap-1">
                <span className="font-semibold">نام کالا / محصول</span>
                <input
                  type="text"
                  value={itemName}
                  onChange={(e) => setItemName(e.target.value)}
                  className="px-2.5 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant"
                />
              </label>
              <label className="inline-flex items-center gap-2 self-end pb-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={warrantyCovered}
                  onChange={(e) => setWarrantyCovered(e.target.checked)}
                />
                <span>مشمول گارانتی است</span>
              </label>
            </div>

            <label className="flex flex-col gap-1">
              <span className="font-semibold">موضوع تیکت *</span>
              <input
                type="text"
                required
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                className="px-2.5 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="font-semibold">شرح جزئیات</span>
              <textarea
                rows={3}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                className="px-2.5 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant"
              />
            </label>

            <div className="flex justify-end gap-2 pt-2 border-t border-light-outline-variant">
              <button
                type="button"
                onClick={() => setFormOpen(false)}
                className="px-3 py-1.5 rounded-lg bg-light-surface-container dark:bg-dark-surface-container font-semibold cursor-pointer"
              >
                انصراف
              </button>
              <button type="submit" className="bh-btn-primary px-4 py-1.5 rounded-lg font-bold cursor-pointer">
                {editingTicketId ? 'ذخیره تغییرات تیکت' : 'ثبت تیکت'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
