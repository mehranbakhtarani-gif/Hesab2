import React, { useEffect, useMemo, useState } from 'react';
import { Icon } from '../Icon';
import { HoldToConfirmButton } from '../MotionPrimitives';
import { BottomSheetGrabHandle } from '../UiPrimitives';
import {
  computeCrmPipelineMetrics,
  CRM_SOURCES,
  CRM_STAGE_LABELS,
  CRM_STAGE_ORDER,
  isFollowupOverdue,
  loadCrmLeads,
  saveCrmLeads,
  type CrmLeadRecord,
  type CrmLeadStage,
} from '../../../core/services/crmAndProcurementEngine';
import { formatCompactRial, getTodayShamsi, toPersianDigits } from '../../../core/domain/accountingData';
import type { CurrencyUnit, PartyRecord } from '../../../core/domain/types';

interface CrmPipelinePanelProps {
  currencyUnit: CurrencyUnit;
  partiesCount: number;
  operatorName?: string;
  onConvertLeadToParty: (party: PartyRecord) => void;
  onNotify: (msg: string) => void;
}

const ACTIVE_BOARD_STAGES: CrmLeadStage[] = ['new', 'contacted', 'proposal', 'won'];

export const CrmPipelinePanel: React.FC<CrmPipelinePanelProps> = ({
  currencyUnit,
  partiesCount,
  operatorName = 'مدیر فروش',
  onConvertLeadToParty,
  onNotify,
}) => {
  const today = getTodayShamsi();
  const [leads, setLeads] = useState<CrmLeadRecord[]>(() => loadCrmLeads());
  useEffect(() => {
    const onChanged = () => setLeads(loadCrmLeads());
    window.addEventListener('bh-erp-modules-changed', onChanged);
    return () => window.removeEventListener('bh-erp-modules-changed', onChanged);
  }, []);
  const [search, setSearch] = useState('');
  const [onlyOverdue, setOnlyOverdue] = useState(false);
  const [formOpen, setFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);

  const [name, setName] = useState('');
  const [company, setCompany] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [city, setCity] = useState('تهران');
  const [source, setSource] = useState<CrmLeadRecord['source']>('معرفی');
  const [stage, setStage] = useState<CrmLeadStage>('new');
  const [estimatedValueIrr, setEstimatedValueIrr] = useState('50000000');
  const [probabilityPct, setProbabilityPct] = useState('40');
  const [owner, setOwner] = useState(operatorName);
  const [nextFollowupDate, setNextFollowupDate] = useState(today);
  const [notes, setNotes] = useState('');

  const persist = (next: CrmLeadRecord[]) => {
    setLeads(next);
    saveCrmLeads(next);
  };

  const metrics = useMemo(() => computeCrmPipelineMetrics(leads, today), [leads, today]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return leads.filter((l) => {
      if (onlyOverdue && (!isFollowupOverdue(l.nextFollowupDate, today) || l.stage === 'won' || l.stage === 'lost')) {
        return false;
      }
      if (q) {
        const hay = `${l.name} ${l.company} ${l.phone} ${l.owner} ${l.city} ${l.code}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [leads, search, onlyOverdue, today]);

  const resetForm = () => {
    setEditingId(null);
    setName('');
    setCompany('');
    setPhone('');
    setEmail('');
    setCity('تهران');
    setSource('معرفی');
    setStage('new');
    setEstimatedValueIrr('50000000');
    setProbabilityPct('40');
    setOwner(operatorName);
    setNextFollowupDate(today);
    setNotes('');
  };

  const openEdit = (lead: CrmLeadRecord) => {
    setEditingId(lead.id);
    setName(lead.name);
    setCompany(lead.company);
    setPhone(lead.phone);
    setEmail(lead.email);
    setCity(lead.city);
    setSource(lead.source);
    setStage(lead.stage);
    setEstimatedValueIrr(String(lead.estimatedValueIrr));
    setProbabilityPct(String(lead.probabilityPct));
    setOwner(lead.owner);
    setNextFollowupDate(lead.nextFollowupDate);
    setNotes(lead.notes);
    setFormOpen(true);
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      onNotify('نام مخاطب یا سرنخ الزامی است.');
      return;
    }
    const val = Math.max(0, Math.round(Number(estimatedValueIrr) || 0));
    const prob = Math.min(100, Math.max(0, Math.round(Number(probabilityPct) || 0)));

    if (editingId) {
      const next = leads.map((l) =>
        l.id === editingId
          ? {
              ...l,
              name: name.trim(),
              company: company.trim(),
              phone: phone.trim(),
              email: email.trim(),
              city: city.trim(),
              source,
              stage,
              estimatedValueIrr: val,
              probabilityPct: prob,
              owner: owner.trim() || operatorName,
              nextFollowupDate: nextFollowupDate.trim() || today,
              notes: notes.trim(),
            }
          : l
      );
      persist(next);
      onNotify(`اطلاعات فرصت «${name.trim()}» به‌روزرسانی شد.`);
    } else {
      const record: CrmLeadRecord = {
        id: `lead-${Date.now()}`,
        code: `LD-${toPersianDigits(100 + leads.length + 1)}`,
        name: name.trim(),
        company: company.trim(),
        phone: phone.trim(),
        email: email.trim(),
        city: city.trim(),
        source,
        stage,
        estimatedValueIrr: val,
        probabilityPct: prob,
        owner: owner.trim() || operatorName,
        nextFollowupDate: nextFollowupDate.trim() || today,
        notes: notes.trim(),
        createdAt: today,
      };
      persist([record, ...leads]);
      onNotify(`سرنخ جدید «${record.name}» در CRM ثبت شد.`);
    }
    setFormOpen(false);
    resetForm();
  };

  const moveStage = (id: string, nextStage: CrmLeadStage) => {
    const next = leads.map((l) =>
      l.id === id
        ? {
            ...l,
            stage: nextStage,
            probabilityPct: nextStage === 'won' ? 100 : nextStage === 'lost' ? 0 : l.probabilityPct,
          }
        : l
    );
    persist(next);
  };

  const convertToCustomer = (lead: CrmLeadRecord) => {
    if (lead.convertedPartyId) {
      onNotify('این سرنخ قبلاً به مشتری تبدیل شده است.');
      return;
    }
    const partyId = `party-crm-${Date.now()}`;
    const newParty: PartyRecord = {
      id: partyId,
      code: `C-${1200 + partiesCount + 1}`,
      name: lead.company.trim() || lead.name.trim(),
      partyType: 'customer',
      nationalId: '',
      economicCode: '',
      phone: lead.phone,
      email: lead.email,
      city: lead.city || 'تهران',
      address: '',
      creditLimit: Math.max(0, lead.estimatedValueIrr),
      priceTier: 'retail',
      discountPct: 0,
      openingBalance: 0,
      status: 'فعال',
    };
    onConvertLeadToParty(newParty);
    persist(
      leads.map((l) =>
        l.id === lead.id ? { ...l, stage: 'won', probabilityPct: 100, convertedPartyId: partyId } : l
      )
    );
    onNotify(`«${newParty.name}» به فهرست مشتریان واقعی اضافه شد.`);
  };

  const lostLeads = useMemo(() => filtered.filter((l) => l.stage === 'lost'), [filtered]);

  return (
    <div className="flex flex-col gap-3">
      {/* KPI Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="rounded-2xl border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest/40 dark:bg-dark-surface-container-lowest/40 p-4 glass-bento">
          <div className="text-[11px] text-light-on-surface-variant dark:text-dark-on-surface-variant">فرصت‌های فعال</div>
          <div className="mt-1 text-[20px] font-bold tabular-nums">{toPersianDigits(metrics.activeCount)}</div>
          <div className="text-[11px] text-light-on-surface-variant mt-0.5 tabular-nums">
            نرخ تبدیل: {toPersianDigits(metrics.conversionRatePct)}٪
          </div>
        </div>
        <div className="rounded-2xl border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest/40 dark:bg-dark-surface-container-lowest/40 p-4 glass-bento">
          <div className="text-[11px] text-light-on-surface-variant dark:text-dark-on-surface-variant">ارزش خط لوله فروش</div>
          <div className="mt-1 text-[16px] font-bold tabular-nums sensitive-money">
            {formatCompactRial(metrics.totalPipelineValueIrr, currencyUnit)}
          </div>
          <div className="text-[11px] text-light-on-surface-variant mt-0.5 tabular-nums">
            وزن‌دار: {formatCompactRial(metrics.weightedValueIrr, currencyUnit)}
          </div>
        </div>
        <div className="rounded-2xl border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest/40 dark:bg-dark-surface-container-lowest/40 p-4 glass-bento">
          <div className="text-[11px] text-light-on-surface-variant dark:text-dark-on-surface-variant">پیگیری‌های سررسیدگذشته</div>
          <div
            className={`mt-1 text-[20px] font-bold tabular-nums ${
              metrics.overdueFollowupsCount > 0 ? 'text-rose-600 dark:text-rose-400' : 'text-emerald-600 dark:text-emerald-400'
            }`}
          >
            {toPersianDigits(metrics.overdueFollowupsCount)}
          </div>
          <div className="text-[11px] text-light-on-surface-variant mt-0.5">نیازمند تماس یا اقدام</div>
        </div>
        <div className="rounded-2xl border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest/40 dark:bg-dark-surface-container-lowest/40 p-4 glass-bento">
          <div className="text-[11px] text-light-on-surface-variant dark:text-dark-on-surface-variant">مشتریان تبدیل‌شده</div>
          <div className="mt-1 text-[20px] font-bold tabular-nums text-emerald-600 dark:text-emerald-400">
            {toPersianDigits(metrics.wonCount)}
          </div>
          <div className="text-[11px] text-light-on-surface-variant mt-0.5">از مجموع {toPersianDigits(metrics.totalLeads)} سرنخ</div>
        </div>
      </div>

      {/* Toolbar */}
      <article className="rounded-2xl border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest/34 dark:bg-dark-surface-container-lowest/34 p-4 glass-bento flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2 flex-1 min-w-[220px]">
          <div className="relative flex-1 max-w-sm">
            <Icon name="search" className="w-4 h-4 text-light-on-surface-variant absolute top-1/2 -translate-y-1/2 start-2.5 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="جستجوی سرنخ، شرکت، مسئول یا تلفن..."
              className="w-full ps-8 pe-3 py-1.5 rounded-lg bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant text-[12px]"
            />
          </div>
          <button
            type="button"
            onClick={() => setOnlyOverdue((v) => !v)}
            className={`px-3 py-1.5 rounded-lg border text-[11.5px] font-semibold cursor-pointer ${
              onlyOverdue
                ? 'bg-rose-500/15 text-rose-700 dark:text-rose-300 border-rose-500/40'
                : 'bg-light-surface-container-low dark:bg-dark-surface-container border-light-outline-variant'
            }`}
          >
            فقط پیگیری معوق ({toPersianDigits(metrics.overdueFollowupsCount)})
          </button>
        </div>
        <button
          type="button"
          onClick={() => {
            resetForm();
            setFormOpen(true);
          }}
          className="bh-btn-primary inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-[12px] font-bold cursor-pointer"
        >
          <Icon name="person_add" className="w-4 h-4" />
          ثبت سرنخ / فرصت جدید
        </button>
      </article>

      {/* Pipeline Board */}
      {leads.length === 0 ? (
        <article className="rounded-2xl border border-dashed border-light-outline-variant dark:border-dark-outline-variant p-8 text-center flex flex-col items-center gap-3">
          <Icon name="groups" className="w-8 h-8 text-light-on-surface-variant" />
          <div className="text-[13px] font-bold">هنوز هیچ سرنخ یا فرصت فروشی ثبت نشده است</div>
          <p className="text-[12px] text-light-on-surface-variant max-w-md">
            با ثبت سرنخ‌ها، تعیین مسئول و تاریخ پیگیری بعدی، قیف فروش را از اولین تماس تا تبدیل به مشتری واقعی مدیریت کنید.
          </p>
          <button
            type="button"
            onClick={() => {
              resetForm();
              setFormOpen(true);
            }}
            className="bh-btn-primary inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-[12px] font-bold cursor-pointer"
          >
            <Icon name="add" className="w-4 h-4" />
            ایجاد اولین سرنخ
          </button>
        </article>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-3 items-start">
          {ACTIVE_BOARD_STAGES.map((st) => {
            const items = filtered.filter((l) => l.stage === st);
            const sumVal = items.reduce((s, i) => s + (i.estimatedValueIrr || 0), 0);
            const nextStageIdx = CRM_STAGE_ORDER.indexOf(st) + 1;
            const nextStage = st !== 'won' && nextStageIdx < CRM_STAGE_ORDER.length ? CRM_STAGE_ORDER[nextStageIdx] : null;
            return (
              <section
                key={st}
                className="rounded-2xl border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest/34 dark:bg-dark-surface-container-lowest/34 p-4 glass-bento flex flex-col gap-3 min-w-0"
              >
                <div className="flex items-center justify-between gap-2 pb-2 border-b border-light-outline-variant/60 dark:border-dark-outline-variant/60">
                  <div>
                    <h2 className="text-[13px] font-bold">{CRM_STAGE_LABELS[st]}</h2>
                    <div className="text-[11px] text-light-on-surface-variant tabular-nums">
                      {toPersianDigits(items.length)} مورد · {formatCompactRial(sumVal, currencyUnit)}
                    </div>
                  </div>
                </div>

                {items.length === 0 ? (
                  <div className="text-[11px] text-light-on-surface-variant py-6 text-center">موردی در این مرحله نیست</div>
                ) : (
                  <div className="flex flex-col gap-3">
                    {items.map((lead) => {
                      const overdue = st !== 'won' && isFollowupOverdue(lead.nextFollowupDate, today);
                      return (
                        <article
                          key={lead.id}
                          className="rounded-xl border border-light-outline-variant/80 dark:border-dark-outline-variant/80 bg-light-surface-container-low/50 dark:bg-dark-surface-container/50 p-4 flex flex-col gap-2 text-[11.5px]"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <div className="font-bold text-[12.5px] truncate">{lead.company || lead.name}</div>
                              <div className="text-[11px] text-light-on-surface-variant truncate">
                                {lead.name} · {lead.source}
                              </div>
                            </div>
                            <button
                              type="button"
                              onClick={() => openEdit(lead)}
                              aria-label="ویرایش سرنخ"
                              className="p-1 text-light-on-surface-variant hover:text-light-primary cursor-pointer shrink-0"
                            >
                              <Icon name="edit" className="w-3.5 h-3.5" />
                            </button>
                          </div>

                          <div className="flex items-center justify-between text-[11.5px] tabular-nums">
                            <span className="font-bold sensitive-money">
                              {formatCompactRial(lead.estimatedValueIrr, currencyUnit)}
                            </span>
                            <span className="text-light-on-surface-variant">احتمال {toPersianDigits(lead.probabilityPct)}٪</span>
                          </div>

                          <div className="text-[11px] text-light-on-surface-variant flex flex-wrap items-center gap-x-1.5">
                            <span>مسئول: {lead.owner}</span>
                            <span aria-hidden="true">·</span>
                            <span className={`tabular-nums ${overdue ? 'text-rose-600 dark:text-rose-400 font-bold' : ''}`}>
                              پیگیری: {lead.nextFollowupDate || '—'}
                              {overdue ? ' (معوق)' : ''}
                            </span>
                          </div>

                          <div className="flex flex-wrap items-center gap-1.5 pt-1 border-t border-light-outline-variant/50 dark:border-dark-outline-variant/50">
                            {nextStage && nextStage !== 'won' && (
                              <button
                                type="button"
                                onClick={() => moveStage(lead.id, nextStage)}
                                className="flex-1 px-2 py-1 rounded-lg bg-light-primary/10 text-light-primary dark:text-dark-primary font-semibold text-[11px] cursor-pointer"
                              >
                                انتقال به {CRM_STAGE_LABELS[nextStage]}
                              </button>
                            )}
                            {st !== 'won' && (
                              <button
                                type="button"
                                onClick={() => convertToCustomer(lead)}
                                className="flex-1 px-2 py-1 rounded-lg bg-emerald-600 text-white font-semibold text-[11px] cursor-pointer"
                              >
                                تبدیل به مشتری
                              </button>
                            )}
                            {st === 'won' && (
                              <span className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-300 inline-flex items-center gap-1">
                                <Icon name="check_circle" className="w-3.5 h-3.5" />
                                {lead.convertedPartyId ? 'در فهرست مشتریان ثبت شد' : 'موفق'}
                              </span>
                            )}
                          </div>
                        </article>
                      );
                    })}
                  </div>
                )}
              </section>
            );
          })}
        </div>
      )}

      {lostLeads.length > 0 && (
        <article className="rounded-2xl border border-light-outline-variant dark:border-dark-outline-variant p-4 bg-light-surface-container-lowest/34 dark:bg-dark-surface-container-lowest/34 flex flex-col gap-2 text-[11.5px]">
          <div className="font-bold text-light-on-surface-variant">فرصت‌های از دست‌رفته ({toPersianDigits(lostLeads.length)})</div>
          <div className="flex flex-wrap gap-3">
            {lostLeads.map((l) => (
              <div key={l.id} className="inline-flex items-center gap-2 border-b border-light-outline-variant pb-1">
                <span>{l.company || l.name}</span>
                <span className="text-light-on-surface-variant">·</span>
                <button type="button" onClick={() => moveStage(l.id, 'new')} className="text-light-primary cursor-pointer font-semibold">
                  بازگشایی
                </button>
              </div>
            ))}
          </div>
        </article>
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
            onSubmit={handleSave}
            className="w-full max-w-lg rounded-t-3xl sm:rounded-2xl bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant p-4 pb-[calc(1rem+env(safe-area-inset-bottom,0px))] max-h-[92dvh] overflow-y-auto flex flex-col gap-3 text-[12px]"
          >
            <BottomSheetGrabHandle />
            <div className="flex items-center justify-between pb-2 border-b border-light-outline-variant">
              <h2 className="font-title text-[14px] font-bold">
                {editingId ? 'ویرایش سرنخ / فرصت فروش' : 'ثبت سرنخ / فرصت فروش جدید'}
              </h2>
              <button type="button" onClick={() => setFormOpen(false)} className="cursor-pointer p-1.5 rounded-full hover:bg-light-surface-container">
                <Icon name="close" className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="flex flex-col gap-1">
                <span className="font-semibold">نام مخاطب *</span>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="px-2.5 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant"
                />
              </label>
              <label className="flex flex-col gap-1">
                <span className="font-semibold">نام شرکت / مجموعه</span>
                <input
                  type="text"
                  value={company}
                  onChange={(e) => setCompany(e.target.value)}
                  className="px-2.5 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant"
                />
              </label>
              <label className="flex flex-col gap-1">
                <span className="font-semibold">تلفن تماس</span>
                <input
                  type="text"
                  dir="ltr"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  className="px-2.5 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant font-mono"
                />
              </label>
              <label className="flex flex-col gap-1">
                <span className="font-semibold">شهر</span>
                <input
                  type="text"
                  value={city}
                  onChange={(e) => setCity(e.target.value)}
                  className="px-2.5 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant"
                />
              </label>
              <label className="flex flex-col gap-1">
                <span className="font-semibold">منبع جذب</span>
                <select
                  value={source}
                  onChange={(e) => setSource(e.target.value as CrmLeadRecord['source'])}
                  className="px-2.5 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant"
                >
                  {CRM_SOURCES.map((s) => (
                    <option key={s} value={s}>{s}</option>
                  ))}
                </select>
              </label>
              <label className="flex flex-col gap-1">
                <span className="font-semibold">مرحله</span>
                <select
                  value={stage}
                  onChange={(e) => setStage(e.target.value as CrmLeadStage)}
                  className="px-2.5 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant"
                >
                  {CRM_STAGE_ORDER.map((s) => (
                    <option key={s} value={s}>{CRM_STAGE_LABELS[s]}</option>
                  ))}
                </select>
              </label>
              <label className="flex flex-col gap-1">
                <span className="font-semibold">ارزش تخمینی (ریال)</span>
                <input
                  type="number"
                  dir="ltr"
                  value={estimatedValueIrr}
                  onChange={(e) => setEstimatedValueIrr(e.target.value)}
                  className="px-2.5 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant font-mono tabular-nums"
                />
              </label>
              <label className="flex flex-col gap-1">
                <span className="font-semibold">احتمال موفقیت (٪)</span>
                <input
                  type="number"
                  min={0}
                  max={100}
                  dir="ltr"
                  value={probabilityPct}
                  onChange={(e) => setProbabilityPct(e.target.value)}
                  className="px-2.5 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant font-mono tabular-nums"
                />
              </label>
              <label className="flex flex-col gap-1">
                <span className="font-semibold">مسئول پیگیری</span>
                <input
                  type="text"
                  value={owner}
                  onChange={(e) => setOwner(e.target.value)}
                  className="px-2.5 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant"
                />
              </label>
              <label className="flex flex-col gap-1">
                <span className="font-semibold">تاریخ پیگیری بعدی</span>
                <input
                  type="text"
                  dir="ltr"
                  value={nextFollowupDate}
                  onChange={(e) => setNextFollowupDate(e.target.value)}
                  placeholder="1404/10/15"
                  className="px-2.5 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant font-mono"
                />
              </label>
            </div>

            <label className="flex flex-col gap-1">
              <span className="font-semibold">یادداشت و نیاز مشتری</span>
              <textarea
                rows={2}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                className="px-2.5 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant"
              />
            </label>

            <div className="flex items-center justify-between gap-2 pt-2 border-t border-light-outline-variant">
              <div>
                {editingId && (
                  <HoldToConfirmButton
                    label="حذف سرنخ"
                    holdLabel="نگه دارید..."
                    icon="delete"
                    tone="danger"
                    onConfirm={() => {
                      persist(leads.filter((l) => l.id !== editingId));
                      setFormOpen(false);
                      onNotify('سرنخ حذف شد.');
                    }}
                    className="px-3 py-1.5 rounded-lg text-[11.5px] font-semibold"
                  />
                )}
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setFormOpen(false)}
                  className="px-3 py-1.5 rounded-lg bg-light-surface-container dark:bg-dark-surface-container font-semibold cursor-pointer"
                >
                  انصراف
                </button>
                <button
                  type="submit"
                  className="bh-btn-primary px-4 py-1.5 rounded-lg font-bold cursor-pointer"
                >
                  ذخیره
                </button>
              </div>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
