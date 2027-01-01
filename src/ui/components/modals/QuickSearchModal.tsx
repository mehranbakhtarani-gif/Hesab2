import { Icon } from "../Icon";
import { ModalPortal } from "../ModalPortal";
import React, { useEffect, useMemo, useState } from "react";
import { motion } from "motion/react";
import { formatMoney, matchesSearchQuery, toPersianDigits } from "../../../core/domain/accountingData";
import { CurrencyUnit, InventoryItem, InvoiceRecord, JournalEntry, NavTab } from "../../../core/domain/types";
import { BH_SPRING, BH_TRANSITION_FAST, useIcePointerProps, useMotionAllowed } from "../MotionPrimitives";

/* 1. Quick Search Modal (Ctrl/Cmd + K) */
const QUICK_MODULE_SHORTCUTS: { tab: NavTab; label: string; keywords: string; icon: string }[] = [
  { tab: 'overview', label: 'نمای کلی و داشبورد', keywords: 'داشبورد خانه اصلی نقدینگی ریسک', icon: 'dashboard' },
  { tab: 'ledger', label: 'دفتر روزنامه و اسناد', keywords: 'سند حسابداری معین تراز کل', icon: 'receipt_long' },
  { tab: 'invoices', label: 'فاکتورهای فروش و خرید', keywords: 'فاکتور فروش خرید پیش‌فاکتور گمرک', icon: 'description' },
  { tab: 'inventory', label: 'انبار و موجودی FIFO', keywords: 'کالا موجودی کاردکس لات بارکد انبار', icon: 'inventory_2' },
  { tab: 'assets', label: 'چک، خزانه و دارایی ثابت', keywords: 'چک صیادی بانک استهلاک اموال صندوق', icon: 'account_balance' },
  { tab: 'parties', label: 'طرف‌حساب‌ها و مشتریان', keywords: 'مشتری تامین‌کننده واسطه کمیسیون بدهکار بستانکار', icon: 'groups' },
  { tab: 'reports', label: 'گزارش‌های مالی و ترازنامه', keywords: 'گزارش سود زیان تراز آزمایشی مرور حساب', icon: 'bar_chart' },
  { tab: 'audit', label: 'ممیزی و کنترل داخلی', keywords: 'کنترل داخلی مغایرت حسابرسی سلامت تراز', icon: 'fact_check' },
  { tab: 'accounts', label: 'کدینگ سرفصل حساب‌ها', keywords: 'کدینگ گروه کل معین تفصیلی', icon: 'account_tree' },
];

function highlightSearchMatch(text: string, query: string): React.ReactNode {
  const q = query.trim();
  if (!q) return text;
  const idx = text.toLowerCase().indexOf(q.toLowerCase());
  if (idx === -1) return text;
  return (
    <>
      {text.slice(0, idx)}
      <mark className="bh-highlight">{text.slice(idx, idx + q.length)}</mark>
      {text.slice(idx + q.length)}
    </>
  );
}

export const QuickSearchModal: React.FC<{
  open: boolean;
  onClose: () => void;
  journals: JournalEntry[];
  invoices: InvoiceRecord[];
  inventory: InventoryItem[];
  currencyUnit: CurrencyUnit;
  onJumpTab: (tab: NavTab) => void;
  onSelectInvoice: (inv: InvoiceRecord) => void;
}> = ({
  open,
  onClose,
  journals,
  invoices,
  inventory,
  currencyUnit,
  onJumpTab,
  onSelectInvoice,
}) => {
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const iceProps = useIcePointerProps();
  const motionAllowed = useMotionAllowed();

  const results = useMemo(() => {
    const q = query.trim();
    const matchedModules = QUICK_MODULE_SHORTCUTS.filter(
      (m) => !q || matchesSearchQuery(`${m.label} ${m.keywords}`, q)
    ).slice(0, q ? 4 : 5);
    const matchedInvoices = invoices
      .filter((i) => !q || matchesSearchQuery(`${i.invoiceNumber} ${i.partyName} ${i.warehouse}`, q))
      .slice(0, 4);
    const matchedJournals = journals
      .filter((j) => !q || matchesSearchQuery(`${j.docNumber} ${j.description} ${j.accountName}`, q))
      .slice(0, 4);
    const matchedItems = inventory
      .filter((k) => !q || matchesSearchQuery(`${k.sku} ${k.name} ${k.lotNumber}`, q))
      .slice(0, 3);
    return { matchedModules, matchedInvoices, matchedJournals, matchedItems };
  }, [query, invoices, journals, inventory]);

  const flatActions = useMemo(() => {
    const list: { key: string; run: () => void }[] = [];
    results.matchedModules.forEach((m) =>
      list.push({ key: `mod-${m.tab}`, run: () => { onJumpTab(m.tab); onClose(); } })
    );
    results.matchedInvoices.forEach((inv) =>
      list.push({ key: `inv-${inv.id}`, run: () => { onSelectInvoice(inv); onClose(); } })
    );
    results.matchedJournals.forEach((j) =>
      list.push({ key: `jr-${j.id}`, run: () => { onJumpTab('ledger'); onClose(); } })
    );
    results.matchedItems.forEach((it) =>
      list.push({ key: `it-${it.id}`, run: () => { onJumpTab('inventory'); onClose(); } })
    );
    return list;
  }, [results, onJumpTab, onSelectInvoice, onClose]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query, open]);

  if (!open) return null;

  const modOffset = 0;
  const invOffset = modOffset + results.matchedModules.length;
  const jrOffset = invOffset + results.matchedInvoices.length;
  const itOffset = jrOffset + results.matchedJournals.length;

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      onClose();
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (flatActions.length > 0) setActiveIndex((i) => (i + 1) % flatActions.length);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (flatActions.length > 0) setActiveIndex((i) => (i - 1 + flatActions.length) % flatActions.length);
    } else if (e.key === 'Enter' && flatActions[activeIndex]) {
      e.preventDefault();
      flatActions[activeIndex].run();
    }
  };

  return (
    <ModalPortal>
    <motion.div
      initial={motionAllowed ? { opacity: 0 } : false}
      animate={{ opacity: 1 }}
      exit={motionAllowed ? { opacity: 0 } : undefined}
      transition={BH_TRANSITION_FAST}
      className="fixed inset-0 z-[95] flex items-start justify-center pt-12 sm:pt-16 p-3 sm:p-4 bg-slate-950/55 backdrop-blur-sm no-print"
      role="dialog"
      aria-modal="true"
      aria-label="جستجوی سریع هوشمند"
      onClick={onClose}
    >
      <motion.div
        initial={motionAllowed ? { opacity: 0, scale: 0.96, y: -12 } : false}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={motionAllowed ? { opacity: 0, scale: 0.97, y: -8 } : undefined}
        transition={BH_SPRING}
        className="w-full max-w-xl rounded-2xl bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant shadow-2xl bh-dialog-shell"
        onClick={(e) => e.stopPropagation()}
        onKeyDown={handleKeyDown}
      >
        <div className="bh-dialog-header p-3 sm:p-3.5 border-b border-light-outline-variant dark:border-dark-outline-variant flex items-center gap-2">
          <div {...iceProps} className="bh-search-bar bh-ice-composer flex-1">
            <Icon name="search" className="w-[15px] h-[15px] text-light-primary shrink-0" aria-hidden="true" />
            <input
              type="text"
              autoFocus
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="جستجو در ماژول‌ها، فاکتورها، اسناد و کالاها..."
              className="bh-search-input text-[12.5px] text-light-on-surface dark:text-dark-on-surface placeholder:text-light-on-surface-variant/75"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery('')}
                aria-label="پاک کردن عبارت جستجو"
                className="bh-tab-chip p-0.5 rounded-full hover:bg-light-surface-container dark:hover:bg-dark-surface-container text-light-on-surface-variant shrink-0 cursor-pointer"
              >
                <Icon name="close" className="w-[14px] h-[14px]" />
              </button>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="bh-tab-chip text-[11px] font-mono px-2 py-1 rounded-md bg-light-surface-container dark:bg-dark-surface-container text-light-on-surface-variant shrink-0 cursor-pointer"
          >
            ESC
          </button>
        </div>

        <div className="bh-dialog-body max-h-[55dvh] sm:max-h-80 p-3 space-y-3 text-[12px]">
          {flatActions.length === 0 ? (
            <div className="py-8 px-4 text-center flex flex-col items-center gap-2.5">
              <Icon name="search_off" className="w-[32px] h-[32px] text-light-on-surface-variant/60" aria-hidden="true" />
              <p className="text-[12.5px] font-semibold text-light-on-surface dark:text-dark-on-surface">
                موردی برای «{query}» پیدا نشد
              </p>
              <p className="text-[11px] text-light-on-surface-variant">
                عبارت دیگری امتحان کنید یا جستجو را پاک کنید.
              </p>
              <button
                type="button"
                onClick={() => setQuery('')}
                className="px-3 py-1.5 rounded-lg bg-light-primary text-white text-[11.5px] font-semibold cursor-pointer"
              >
                پاک کردن جستجو
              </button>
            </div>
          ) : (
            <>
              {results.matchedModules.length > 0 && (
                <div>
                  <div className="text-[11px] font-bold text-light-on-surface-variant mb-1">پرش سریع به ماژول‌ها</div>
                  <div className="space-y-0.5">
                    {results.matchedModules.map((m, i) => {
                      const idx = modOffset + i;
                      const isSel = activeIndex === idx;
                      return (
                        <button
                          key={m.tab}
                          type="button"
                          onMouseEnter={() => setActiveIndex(idx)}
                          onClick={() => {
                            onJumpTab(m.tab);
                            onClose();
                          }}
                          className={`w-full text-right p-2 rounded-lg flex items-center justify-between gap-2 cursor-pointer transition-colors ${
                            isSel
                              ? 'bg-light-primary/12 dark:bg-dark-primary-container/30 text-light-primary dark:text-dark-primary font-semibold'
                              : 'hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container'
                          }`}
                        >
                          <span className="inline-flex items-center gap-2 min-w-0 truncate">
                            <Icon name={m.icon} className="w-[16px] h-[16px] shrink-0" aria-hidden="true" />
                            <span>{highlightSearchMatch(m.label, query)}</span>
                          </span>
                          <span className="text-[11px] text-light-on-surface-variant shrink-0">رفتن به بخش</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {results.matchedInvoices.length > 0 && (
                <div>
                  <div className="text-[11px] font-bold text-light-on-surface-variant mb-1">فاکتورها</div>
                  <div className="space-y-0.5">
                    {results.matchedInvoices.map((inv, i) => {
                      const idx = invOffset + i;
                      const isSel = activeIndex === idx;
                      return (
                        <button
                          key={inv.id}
                          type="button"
                          onMouseEnter={() => setActiveIndex(idx)}
                          onClick={() => {
                            onSelectInvoice(inv);
                            onClose();
                          }}
                          className={`w-full text-right p-2 rounded-lg flex items-center justify-between gap-2 cursor-pointer transition-colors ${
                            isSel
                              ? 'bg-light-primary/12 dark:bg-dark-primary-container/30'
                              : 'hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container'
                          }`}
                        >
                          <span className="min-w-0 truncate">
                            <span className="font-mono font-bold me-2">{highlightSearchMatch(inv.invoiceNumber, query)}</span>
                            {highlightSearchMatch(inv.partyName, query)}
                          </span>
                          <span className="font-bold sensitive-money shrink-0 tabular-nums">{formatMoney(inv.amount, currencyUnit)}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {results.matchedJournals.length > 0 && (
                <div>
                  <div className="text-[11px] font-bold text-light-on-surface-variant mb-1">اسناد حسابداری</div>
                  <div className="space-y-0.5">
                    {results.matchedJournals.map((j, i) => {
                      const idx = jrOffset + i;
                      const isSel = activeIndex === idx;
                      return (
                        <button
                          key={j.id}
                          type="button"
                          onMouseEnter={() => setActiveIndex(idx)}
                          onClick={() => {
                            onJumpTab('ledger');
                            onClose();
                          }}
                          className={`w-full text-right p-2 rounded-lg flex items-center justify-between gap-2 cursor-pointer transition-colors ${
                            isSel
                              ? 'bg-light-primary/12 dark:bg-dark-primary-container/30'
                              : 'hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container'
                          }`}
                        >
                          <span className="min-w-0 truncate">
                            <span className="font-mono font-bold me-2">{highlightSearchMatch(j.docNumber, query)}</span>
                            {highlightSearchMatch(j.description, query)}
                          </span>
                          <span className="text-[11px] text-light-on-surface-variant shrink-0 tabular-nums">{j.date}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {results.matchedItems.length > 0 && (
                <div>
                  <div className="text-[11px] font-bold text-light-on-surface-variant mb-1">کالاهای انبار FIFO</div>
                  <div className="space-y-0.5">
                    {results.matchedItems.map((it, i) => {
                      const idx = itOffset + i;
                      const isSel = activeIndex === idx;
                      return (
                        <button
                          key={it.id}
                          type="button"
                          onMouseEnter={() => setActiveIndex(idx)}
                          onClick={() => {
                            onJumpTab('inventory');
                            onClose();
                          }}
                          className={`w-full text-right p-2 rounded-lg flex items-center justify-between gap-2 cursor-pointer transition-colors ${
                            isSel
                              ? 'bg-light-primary/12 dark:bg-dark-primary-container/30'
                              : 'hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container'
                          }`}
                        >
                          <span className="min-w-0 truncate">
                            <span className="font-mono me-2">{highlightSearchMatch(it.sku, query)}</span>
                            {highlightSearchMatch(it.name, query)}
                          </span>
                          <span className="tabular-nums shrink-0">{toPersianDigits(it.qtyOnHand)} {it.unit}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </>
          )}
        </div>

        <div className="hidden sm:flex items-center justify-between gap-2 pt-2 border-t border-light-outline-variant dark:border-dark-outline-variant text-[11px] text-light-on-surface-variant">
          <div className="flex items-center gap-3">
            <span><kbd dir="ltr" className="px-1 py-0.5 rounded bg-light-surface-container dark:bg-dark-surface-container font-mono">↑↓</kbd> حرکت</span>
            <span><kbd dir="ltr" className="px-1 py-0.5 rounded bg-light-surface-container dark:bg-dark-surface-container font-mono">Enter</kbd> باز کردن</span>
            <span><kbd dir="ltr" className="px-1 py-0.5 rounded bg-light-surface-container dark:bg-dark-surface-container font-mono">Esc</kbd> بستن</span>
          </div>
          <span className="tabular-nums">{toPersianDigits(flatActions.length)} نتیجه</span>
        </div>
      </motion.div>
    </motion.div>
    </ModalPortal>
  );
};

