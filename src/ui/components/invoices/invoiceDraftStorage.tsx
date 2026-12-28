import React from 'react';
import { Icon } from '../Icon';
import { toPersianDigits } from '../../../core/domain/accountingData';
import type { ForeignCurrencyCode, InvoiceType } from '../../../core/domain/types';

export interface SavedDraftLine {
  id: string;
  sku: string;
  productName: string;
  lotNumber: string;
  unit: string;
  qty: string;
  cartons: string;
  bobbins: string;
  unitPrice: string;
  discountPct: string;
  vatPct: string;
}

export interface SavedInvoiceComposerDraft {
  savedAt: string;
  newType: InvoiceType;
  newPartyName: string;
  newPartyPhone: string;
  newPartyEmail: string;
  newWarehouse: string;
  newDate: string;
  newDueDate: string;
  newCurrency: ForeignCurrencyCode;
  newCostCenter: string;
  newBrokerName: string;
  draftLines: SavedDraftLine[];
}

const DRAFT_STORAGE_KEY = 'bh_invoice_composer_draft_v1';

export function loadSavedInvoiceDraft(): SavedInvoiceComposerDraft | null {
  try {
    const raw = localStorage.getItem(DRAFT_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as SavedInvoiceComposerDraft;
    if (!parsed || typeof parsed !== 'object' || !Array.isArray(parsed.draftLines)) {
      return null;
    }
    const hasMeaningfulContent =
      (parsed.newPartyName && parsed.newPartyName.trim().length > 0) ||
      parsed.draftLines.some((l) => l.productName && l.productName.trim().length > 0);
    return hasMeaningfulContent ? parsed : null;
  } catch {
    return null;
  }
}

export function saveInvoiceDraft(draft: SavedInvoiceComposerDraft): void {
  try {
    localStorage.setItem(DRAFT_STORAGE_KEY, JSON.stringify(draft));
  } catch {
    // ignore storage quota errors
  }
}

export function clearSavedInvoiceDraft(): void {
  try {
    localStorage.removeItem(DRAFT_STORAGE_KEY);
  } catch {
    // ignore
  }
}

export function formatDraftSavedTime(iso: string): string {
  try {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return 'لحظاتی پیش';
    return d.toLocaleTimeString('fa-IR', { hour: '2-digit', minute: '2-digit' });
  } catch {
    return 'لحظاتی پیش';
  }
}

interface InvoiceDraftBannerProps {
  draft: SavedInvoiceComposerDraft;
  onRestore: () => void;
  onDiscard: () => void;
}

export const InvoiceDraftBanner: React.FC<InvoiceDraftBannerProps> = ({
  draft,
  onRestore,
  onDiscard,
}) => {
  const filledLines = draft.draftLines.filter((l) => l.productName.trim().length > 0).length;
  return (
    <div className="mb-3 p-3 rounded-2xl border border-amber-500/35 bg-amber-500/10 flex flex-wrap items-center justify-between gap-2.5 text-[12px]">
      <div className="flex items-start gap-2 min-w-0">
        <Icon name="save" className="w-4 h-4 text-amber-700 dark:text-amber-300 shrink-0 mt-0.5" />
        <div className="min-w-0">
          <div className="font-bold text-amber-900 dark:text-amber-200">
            پیش‌نویس ذخیره‌شده خودکار موجود است
          </div>
          <div className="text-[11px] text-amber-800/90 dark:text-amber-200/80">
            {draft.newPartyName?.trim() ? `مشتری: ${draft.newPartyName.trim()} · ` : ''}
            {toPersianDigits(filledLines)} قلم کالا · ساعت {formatDraftSavedTime(draft.savedAt)}
          </div>
        </div>
      </div>
      <div className="flex items-center gap-2 shrink-0">
        <button
          type="button"
          onClick={onRestore}
          className="min-h-[36px] px-3 py-1 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-[11.5px] font-bold cursor-pointer"
        >
          ادامه پیش‌نویس
        </button>
        <button
          type="button"
          onClick={onDiscard}
          className="min-h-[36px] px-2.5 py-1 rounded-xl border border-amber-500/40 text-amber-900 dark:text-amber-200 hover:bg-amber-500/15 text-[11.5px] font-semibold cursor-pointer"
        >
          حذف پیش‌نویس
        </button>
      </div>
    </div>
  );
};
