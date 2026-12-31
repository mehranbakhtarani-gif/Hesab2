import React, { useMemo, useState } from 'react';
import {
  buildUnifiedApprovalQueue,
  loadApprovalDecisions,
  saveApprovalDecision,
  type ApprovalDecisionRecord,
  type ApprovalItemKind,
  type ApprovalQueueItem,
} from '../../../core/services/bikaranErpEngine';
import { formatCompactRial, toPersianDigits } from '../../../core/domain/accountingData';
import type {
  ChequeItem,
  CurrencyUnit,
  InvoiceRecord,
  InvoiceStatus,
  JournalEntry,
  PartyRecord,
} from '../../../core/domain/types';
import { Icon } from '../Icon';
import { getCreditTierClasses } from '../parties/PartyCreditRiskCard';

interface ApprovalWorkflowPanelProps {
  journals: JournalEntry[];
  invoices: InvoiceRecord[];
  parties: PartyRecord[];
  cheques: ChequeItem[];
  currencyUnit: CurrencyUnit;
  canApprove: boolean;
  operatorName?: string;
  onFinalizeJournal: (id: string) => void;
  onUpdateInvoiceStatus?: (id: string, status: InvoiceStatus) => void;
  onNotify?: (msg: string) => void;
}

const KIND_LABELS: Record<ApprovalItemKind, string> = {
  journal: 'سند پیش‌نویس',
  invoice_pending: 'فاکتور منتظر تایید',
  invoice_credit: 'عبور از سقف اعتبار',
};

export const ApprovalWorkflowPanel: React.FC<ApprovalWorkflowPanelProps> = ({
  journals,
  invoices,
  parties,
  cheques,
  currencyUnit,
  canApprove,
  operatorName = 'مدیر مالی',
  onFinalizeJournal,
  onUpdateInvoiceStatus,
  onNotify = () => undefined,
}) => {
  const [filterKind, setFilterKind] = useState<'all' | ApprovalItemKind>('all');
  const [decisions, setDecisions] = useState<Record<string, ApprovalDecisionRecord>>(() =>
    loadApprovalDecisions()
  );
  const [rejectingId, setRejectingId] = useState<string | null>(null);
  const [rejectNote, setRejectNote] = useState('');

  const queue = useMemo(
    () =>
      buildUnifiedApprovalQueue({
        journals,
        invoices,
        parties,
        cheques,
        decisions,
      }),
    [journals, invoices, parties, cheques, decisions]
  );

  const visibleQueue = useMemo(
    () => (filterKind === 'all' ? queue : queue.filter((item) => item.kind === filterKind)),
    [queue, filterKind]
  );

  const recentDecisions = useMemo(
    () =>
      Object.values(decisions)
        .sort((a, b) => b.decidedAtIso.localeCompare(a.decidedAtIso))
        .slice(0, 8),
    [decisions]
  );

  const handleApprove = (item: ApprovalQueueItem) => {
    if (!canApprove) {
      onNotify('نقش فعلی مجوز تایید نهایی را ندارد.');
      return;
    }
    if (item.kind === 'journal') {
      onFinalizeJournal(item.sourceId);
    } else if (item.kind === 'invoice_pending' && onUpdateInvoiceStatus) {
      onUpdateInvoiceStatus(item.sourceId, 'تایید شده');
    }
    const next = saveApprovalDecision({
      itemId: item.id,
      kind: item.kind,
      refNumber: item.refNumber,
      decision: 'approved',
      note: 'تایید‌شده در کارتابل مدیریت',
      decidedBy: operatorName,
      decidedAtIso: new Date().toISOString(),
    });
    setDecisions(next);
    onNotify(`مورد ${item.refNumber} تایید شد.`);
  };

  const handleConfirmReject = (item: ApprovalQueueItem) => {
    if (!canApprove) return;
    const note = rejectNote.trim();
    if (!note) {
      onNotify('لطفاً علت رد را وارد کنید.');
      return;
    }
    if (item.kind === 'invoice_pending' && onUpdateInvoiceStatus) {
      onUpdateInvoiceStatus(item.sourceId, 'نیازمند اقدام');
    }
    const next = saveApprovalDecision({
      itemId: item.id,
      kind: item.kind,
      refNumber: item.refNumber,
      decision: 'rejected',
      note,
      decidedBy: operatorName,
      decidedAtIso: new Date().toISOString(),
    });
    setDecisions(next);
    setRejectingId(null);
    setRejectNote('');
    onNotify(`مورد ${item.refNumber} با ثبت علت رد شد.`);
  };

  return (
    <div className="flex flex-col gap-3">
      {/* Header Filters */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-title text-[14px] font-bold">
            کارتابل تایید چندمرحله‌ای اسناد و اعتبار
          </h2>
          <p className="text-[11.5px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
            {toPersianDigits(queue.length)} مورد فعال در صف بررسی · ثبت تصمیم و علت رد
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          {([
            { id: 'all' as const, label: 'همه موارد' },
            { id: 'journal' as const, label: 'اسناد پیش‌نویس' },
            { id: 'invoice_pending' as const, label: 'فاکتور منتظر تایید' },
            { id: 'invoice_credit' as const, label: 'عبور از سقف اعتبار' },
          ]).map((tab) => {
            const active = filterKind === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFilterKind(tab.id)}
                className={`px-3 py-1.5 rounded-xl text-[11px] font-semibold border cursor-pointer transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-light-primary text-white border-transparent'
                    : 'border-light-outline-variant dark:border-dark-outline-variant text-light-on-surface-variant dark:text-dark-on-surface-variant hover:text-light-on-surface dark:hover:text-dark-on-surface'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Pending Items */}
      {visibleQueue.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-light-outline-variant dark:border-dark-outline-variant p-8 text-center flex flex-col items-center gap-2">
          <Icon name="check_circle" className="w-8 h-8 text-emerald-600 dark:text-emerald-400" />
          <div className="text-[13px] font-bold">کارتابل تایید خالی است</div>
          <p className="text-[11.5px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
            همه اسناد و فاکتورهای اعتباری بررسی و تعیین تکلیف شده‌اند.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {visibleQueue.map((item) => (
            <article
              key={item.id}
              className="rounded-2xl border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low/40 dark:bg-dark-surface-container/40 p-4 flex flex-col justify-between gap-3"
            >
              <div className="flex flex-col gap-1.5">
                <div className="flex items-center justify-between gap-2 text-[11px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  <span>
                    {KIND_LABELS[item.kind]} · <span className="font-mono" dir="ltr">{item.refNumber}</span>
                  </span>
                  <span className="tabular-nums">{item.date}</span>
                </div>
                <div className="text-[13px] font-bold text-light-on-surface dark:text-dark-on-surface">
                  {item.title}
                </div>
                <div className="flex items-center justify-between gap-2 text-[11.5px]">
                  <span className="text-light-on-surface-variant dark:text-dark-on-surface-variant truncate">
                    {item.partyName}
                  </span>
                  <span className="font-black tabular-nums sensitive-money shrink-0">
                    {formatCompactRial(item.amountIrr, currencyUnit)}
                  </span>
                </div>
                <div className={`text-[11px] ${item.riskTier ? getCreditTierClasses(item.riskTier) : 'text-amber-700 dark:text-amber-300'}`}>
                  {item.reason}
                </div>
              </div>

              {rejectingId === item.id ? (
                <div className="flex flex-col gap-2 pt-2 border-t border-light-outline-variant/60 dark:border-dark-outline-variant/60">
                  <input
                    type="text"
                    value={rejectNote}
                    onChange={(e) => setRejectNote(e.target.value)}
                    placeholder="علت رد یا درخواست اصلاح..."
                    className="w-full px-3 py-1.5 rounded-lg bg-white/80 dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant text-[11.5px]"
                  />
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => handleConfirmReject(item)}
                      className="flex-1 py-1.5 rounded-lg bg-rose-600 text-white text-[11px] font-bold cursor-pointer"
                    >
                      ثبت رد
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setRejectingId(null);
                        setRejectNote('');
                      }}
                      className="px-3 py-1.5 rounded-lg border border-light-outline-variant dark:border-dark-outline-variant text-[11px] cursor-pointer"
                    >
                      انصراف
                    </button>
                  </div>
                </div>
              ) : (
                <div className="flex items-center gap-2 pt-2 border-t border-light-outline-variant/60 dark:border-dark-outline-variant/60">
                  <button
                    type="button"
                    disabled={!canApprove}
                    onClick={() => handleApprove(item)}
                    className="flex-1 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-[11.5px] font-bold cursor-pointer transition-colors"
                  >
                    تایید و اجرا
                  </button>
                  <button
                    type="button"
                    disabled={!canApprove}
                    onClick={() => setRejectingId(item.id)}
                    className="px-3 py-1.5 rounded-lg border border-rose-500/40 text-rose-700 dark:text-rose-300 hover:bg-rose-500/10 disabled:opacity-50 text-[11.5px] font-bold cursor-pointer transition-colors"
                  >
                    رد
                  </button>
                </div>
              )}
            </article>
          ))}
        </div>
      )}

      {/* Recent Audit Decisions */}
      {recentDecisions.length > 0 && (
        <div className="rounded-2xl border border-light-outline-variant/70 dark:border-dark-outline-variant/70 p-4 flex flex-col gap-2">
          <div className="text-[12px] font-bold">آخرین تصمیم‌های ثبت‌شده</div>
          <div className="divide-y divide-light-outline-variant/50 dark:divide-dark-outline-variant/50 text-[11.5px]">
            {recentDecisions.map((d) => (
              <div key={d.itemId + d.decidedAtIso} className="py-1.5 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <span className={d.decision === 'approved' ? 'font-bold text-emerald-700 dark:text-emerald-300' : 'font-bold text-rose-700 dark:text-rose-300'}>
                    {d.decision === 'approved' ? 'تایید شد' : 'رد شد'}
                  </span>
                  <span className="font-mono text-[11px]" dir="ltr">{d.refNumber}</span>
                  <span className="text-light-on-surface-variant dark:text-dark-on-surface-variant truncate">
                    {d.note}
                  </span>
                </div>
                <span className="text-[10.5px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  {d.decidedBy}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
