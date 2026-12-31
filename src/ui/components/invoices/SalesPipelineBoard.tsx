import React, { useMemo } from 'react';
import {
  computePartyCreditProfile,
  deriveInvoicePipelineStage,
  getNextStatusForPipelineStage,
  SALES_PIPELINE_STAGES,
  type SalesPipelineStage,
} from '../../../core/services/bikaranErpEngine';
import { formatCompactRial, toPersianDigits } from '../../../core/domain/accountingData';
import type {
  CurrencyUnit,
  InvoiceRecord,
  InvoiceStatus,
  PartyRecord,
} from '../../../core/domain/types';
import { Icon } from '../Icon';
import { getCreditTierClasses } from '../parties/PartyCreditRiskCard';

interface SalesPipelineBoardProps {
  invoices: InvoiceRecord[];
  parties: PartyRecord[];
  currencyUnit: CurrencyUnit;
  canMutate: boolean;
  onSelectInvoice: (inv: InvoiceRecord) => void;
  onConvertProformaToSale: (inv: InvoiceRecord) => void;
  onUpdateInvoiceStatus: (id: string, status: InvoiceStatus) => void;
  onOpenNewInvoice: () => void;
}

export const SalesPipelineBoard: React.FC<SalesPipelineBoardProps> = ({
  invoices,
  parties,
  currencyUnit,
  canMutate,
  onSelectInvoice,
  onConvertProformaToSale,
  onUpdateInvoiceStatus,
  onOpenNewInvoice,
}) => {
  const columns = useMemo(() => {
    const map = new Map<SalesPipelineStage, InvoiceRecord[]>();
    for (const s of SALES_PIPELINE_STAGES) map.set(s.id, []);
    for (const inv of invoices) {
      const stage = deriveInvoicePipelineStage(inv);
      if (stage) map.get(stage)!.push(inv);
    }
    return map;
  }, [invoices]);

  const totalPipelineCount = useMemo(
    () => Array.from(columns.values()).reduce((sum, list) => sum + list.length, 0),
    [columns]
  );

  if (totalPipelineCount === 0) {
    return (
      <div className="rounded-2xl border border-dashed border-light-outline-variant dark:border-dark-outline-variant p-8 text-center flex flex-col items-center gap-3">
        <Icon name="view_kanban" className="w-8 h-8 text-light-on-surface-variant" />
        <div className="text-[13px] font-bold">هیچ پیش‌فاکتور یا فاکتور فروشی در قیف فروش نیست</div>
        <p className="text-[11.5px] text-light-on-surface-variant dark:text-dark-on-surface-variant max-w-md">
          با ثبت اولین پیش‌فاکتور یا فاکتور فروش، مراحل آن از بررسی اعتبار تا تسویه نهایی در این قیف مدیریت می‌شود.
        </p>
        {canMutate && (
          <button
            type="button"
            onClick={onOpenNewInvoice}
            className="bh-btn-primary px-4 py-2 rounded-xl text-[12px] font-bold cursor-pointer"
          >
            صدور اولین پیش‌فاکتور / فاکتور
          </button>
        )}
      </div>
    );
  }

  return (
    <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-5 gap-3 items-start">
      {SALES_PIPELINE_STAGES.map((stage) => {
        const list = columns.get(stage.id) ?? [];
        const stageTotalIrr = list.reduce((sum, inv) => sum + (inv.amount || 0), 0);
        return (
          <section
            key={stage.id}
            aria-label={stage.title}
            className="rounded-2xl border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low/30 dark:bg-dark-surface-container/30 p-4 flex flex-col gap-3 min-w-0"
          >
            <header className="flex items-start justify-between gap-2 pb-2 border-b border-light-outline-variant/60 dark:border-dark-outline-variant/60">
              <div className="min-w-0">
                <h3 className="text-[12.5px] font-bold text-light-on-surface dark:text-dark-on-surface truncate">
                  {stage.title}
                </h3>
                <p className="text-[10.5px] text-light-on-surface-variant dark:text-dark-on-surface-variant truncate">
                  {stage.subtitle}
                </p>
              </div>
              <div className="text-left shrink-0 tabular-nums">
                <div className="text-[12px] font-black">{toPersianDigits(list.length)}</div>
                <div className="text-[10px] text-light-on-surface-variant dark:text-dark-on-surface-variant sensitive-money">
                  {formatCompactRial(stageTotalIrr, currencyUnit)}
                </div>
              </div>
            </header>

            <div className="flex flex-col gap-3 max-h-[520px] overflow-y-auto">
              {list.length === 0 ? (
                <div className="py-6 text-center text-[11px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  موردی در این مرحله نیست
                </div>
              ) : (
                list.map((inv) => {
                  const party = parties.find(
                    (p) => (inv.partyCode && p.code === inv.partyCode) || p.name.trim() === inv.partyName.trim()
                  );
                  const credit = party ? computePartyCreditProfile(party, invoices, []) : null;
                  const isOverLimit = credit && credit.creditLimitIrr > 0 && credit.utilizationPct > 100;

                  const handleAdvance = (e: React.MouseEvent) => {
                    e.stopPropagation();
                    if (!stage.nextStage) return;
                    if (stage.id === 'proforma') {
                      onConvertProformaToSale(inv);
                      return;
                    }
                    const nextStatus = getNextStatusForPipelineStage(stage.nextStage);
                    if (nextStatus) {
                      onUpdateInvoiceStatus(inv.id, nextStatus);
                    }
                  };

                  return (
                    <article
                      key={inv.id}
                      onClick={() => onSelectInvoice(inv)}
                      className="rounded-xl border border-light-outline-variant/80 dark:border-dark-outline-variant/80 bg-light-surface-container-lowest/75 dark:bg-dark-surface-container-low/75 p-4 flex flex-col gap-2 cursor-pointer hover:border-light-primary/45 transition-colors"
                    >
                      <div className="flex items-center justify-between gap-2 text-[10.5px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
                        <span className="font-mono font-semibold" dir="ltr">
                          {inv.invoiceNumber}
                        </span>
                        <span className="tabular-nums">{inv.date}</span>
                      </div>

                      <div className="text-[12px] font-bold text-light-on-surface dark:text-dark-on-surface truncate">
                        {inv.partyName}
                      </div>

                      <div className="flex items-baseline justify-between gap-2">
                        <span className="text-[12.5px] font-black tabular-nums sensitive-money">
                          {formatCompactRial(inv.amount, currencyUnit)}
                        </span>
                        {inv.creditAmount > 0 && (
                          <span className="text-[10px] text-amber-700 dark:text-amber-300 tabular-nums sensitive-money">
                            باز: {formatCompactRial(inv.creditAmount, currencyUnit)}
                          </span>
                        )}
                      </div>

                      {credit && (isOverLimit || credit.tier === 'پرریسک' || credit.tier === 'مسدود اعتباری') && (
                        <div className={`text-[10.5px] font-semibold ${getCreditTierClasses(credit.tier)}`}>
                          {isOverLimit
                            ? `عبور از سقف اعتبار (${toPersianDigits(credit.utilizationPct)}٪)`
                            : `اعتبار: ${credit.tier} (${toPersianDigits(credit.score)})`}
                        </div>
                      )}

                      {canMutate && stage.nextStage && stage.nextActionLabel && (
                        <button
                          type="button"
                          onClick={handleAdvance}
                          className="mt-1 w-full min-h-[32px] px-3 py-1.5 rounded-lg bg-light-primary/12 hover:bg-light-primary/22 text-light-primary text-[11px] font-bold cursor-pointer transition-colors"
                        >
                          {stage.nextActionLabel}
                        </button>
                      )}
                    </article>
                  );
                })
              )}
            </div>
          </section>
        );
      })}
    </div>
  );
};
