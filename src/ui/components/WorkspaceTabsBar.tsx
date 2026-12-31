import React, { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Icon } from './Icon';
import { PRIMARY_NAV_ITEMS, SECONDARY_NAV_ITEMS } from '../../core/services/enterpriseEngines';
import { BH_SPRING, triggerHaptic, useMotionAllowed } from './MotionPrimitives';
import type { NavTab } from '../../core/domain/types';
import { loadUiLayoutPrefs, UI_LAYOUT_CHANGED_EVENT } from '../../core/storage/uiLayoutPrefs';
import { warmTabChunk } from '../prefetchRegistry';

interface WorkspaceTabItem {
  tab: NavTab;
  pinned: boolean;
}

interface WorkspaceTabsBarProps {
  activeTab: NavTab;
  onSelectTab: (tab: NavTab) => void;
  onAnalyzeCurrentPage?: (tab: NavTab) => void;
}

const STORAGE_KEY = 'bh_workspace_tabs_v1';
const ALL_NAV_META = [...PRIMARY_NAV_ITEMS, ...SECONDARY_NAV_ITEMS];

const TAB_GROUP_LABELS: Partial<Record<NavTab, string>> = {
  overview: 'هسته مالی',
  ledger: 'هسته مالی',
  accounts: 'هسته مالی',
  currencies: 'هسته مالی',
  'finance-ops': 'هسته مالی',
  invoices: 'فروش و بازرگانی',
  parties: 'فروش و بازرگانی',
  inventory: 'فروش و بازرگانی',
  commercial: 'فروش و بازرگانی',
  'warehouse-crm': 'فروش و بازرگانی',
  assets: 'دارایی و گزارش',
  corporate: 'دارایی و گزارش',
  'enterprise-suite': 'دارایی و گزارش',
  reports: 'دارایی و گزارش',
  audit: 'کنترل و سیستم',
  studio: 'کنترل و سیستم',
  settings: 'کنترل و سیستم',
};

const ANALYZABLE_TABS = new Set<NavTab>([
  'overview',
  'invoices',
  'inventory',
  'ledger',
  'parties',
  'assets',
  'reports',
]);

function getTabMeta(tab: NavTab) {
  return (
    ALL_NAV_META.find((m) => m.id === tab) ?? {
      id: tab,
      label: tab,
      icon: 'dashboard',
    }
  );
}

function loadSavedTabs(): WorkspaceTabItem[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [{ tab: 'overview', pinned: true }];
    const parsed = JSON.parse(raw) as WorkspaceTabItem[];
    if (!Array.isArray(parsed) || parsed.length === 0) {
      return [{ tab: 'overview', pinned: true }];
    }
    const clean = parsed.filter(
      (item) => item && typeof item.tab === 'string' && typeof item.pinned === 'boolean'
    );
    return clean.length > 0 ? clean.slice(0, 8) : [{ tab: 'overview', pinned: true }];
  } catch {
    return [{ tab: 'overview', pinned: true }];
  }
}

export const WorkspaceTabsBar: React.FC<WorkspaceTabsBarProps> = ({
  activeTab,
  onSelectTab,
  onAnalyzeCurrentPage,
}) => {
  const [tabs, setTabs] = useState<WorkspaceTabItem[]>(() => loadSavedTabs());
  const [historyStack, setHistoryStack] = useState<NavTab[]>([]);
  const prevTabRef = useRef<NavTab>(activeTab);
  const [customIcons, setCustomIcons] = useState<Partial<Record<NavTab, string>>>(
    () => loadUiLayoutPrefs().navTabIcons ?? {}
  );
  const allowed = useMotionAllowed();

  useEffect(() => {
    const syncIcons = () => setCustomIcons(loadUiLayoutPrefs().navTabIcons ?? {});
    window.addEventListener(UI_LAYOUT_CHANGED_EVENT, syncIcons);
    return () => window.removeEventListener(UI_LAYOUT_CHANGED_EVENT, syncIcons);
  }, []);

  useEffect(() => {
    if (prevTabRef.current !== activeTab) {
      const previous = prevTabRef.current;
      prevTabRef.current = activeTab;
      setHistoryStack((stack) => [...stack.filter((t) => t !== activeTab).slice(-5), previous]);
    }
    setTabs((prev) => {
      if (prev.some((t) => t.tab === activeTab)) return prev;
      const pinned = prev.filter((t) => t.pinned);
      const unpinned = prev.filter((t) => !t.pinned);
      const nextUnpinned = [...unpinned, { tab: activeTab, pinned: false }];
      // Keep max 7 tabs so bar stays crisp and airy
      const maxUnpinned = Math.max(1, 7 - pinned.length);
      const trimmed = nextUnpinned.slice(-maxUnpinned);
      return [...pinned, ...trimmed];
    });
  }, [activeTab]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(tabs));
    } catch {
      // ignore storage quota errors
    }
  }, [tabs]);

  const togglePin = (tab: NavTab, e: React.MouseEvent) => {
    e.stopPropagation();
    triggerHaptic('light');
    setTabs((prev) => {
      const next = prev.map((t) => (t.tab === tab ? { ...t, pinned: !t.pinned } : t));
      return [...next.filter((t) => t.pinned), ...next.filter((t) => !t.pinned)];
    });
  };

  const closeTab = (tab: NavTab, e: React.MouseEvent) => {
    e.stopPropagation();
    triggerHaptic('light');
    const remaining = tabs.filter((t) => t.tab !== tab);
    const safe = remaining.length > 0 ? remaining : [{ tab: 'overview' as NavTab, pinned: true }];
    setTabs(safe);
    if (activeTab === tab) {
      onSelectTab(safe[safe.length - 1].tab);
    }
  };

  const closeAllUnpinned = (e: React.MouseEvent) => {
    e.stopPropagation();
    triggerHaptic('light');
    const pinned = tabs.filter((t) => t.pinned);
    const safe = pinned.length > 0 ? pinned : [{ tab: 'overview' as NavTab, pinned: true }];
    setTabs(safe);
    if (!safe.some((t) => t.tab === activeTab)) {
      onSelectTab(safe[0].tab);
    }
  };

  const handleBack = () => {
    if (historyStack.length === 0) return;
    const prevTab = historyStack[historyStack.length - 1];
    setHistoryStack((s) => s.slice(0, -1));
    prevTabRef.current = prevTab;
    triggerHaptic('light');
    onSelectTab(prevTab);
  };

  const activeMeta = getTabMeta(activeTab);
  const groupLabel = TAB_GROUP_LABELS[activeTab];
  const prevTab = historyStack.length > 0 ? historyStack[historyStack.length - 1] : null;
  const showAnalyze = Boolean(onAnalyzeCurrentPage && ANALYZABLE_TABS.has(activeTab));

  return (
    <div className="no-print flex flex-wrap items-center justify-between gap-2 pt-0.5 pb-1.5 w-full max-w-full overflow-hidden">
      <div className="flex items-center gap-1.5 min-w-0 max-w-full overflow-hidden">
        {/* Quick-Back + Subtle Breadcrumb Context Strip */}
        <div className="hidden md:inline-flex items-center gap-1 h-8 px-2 rounded-full nav-pill-elevated text-[10.5px] font-semibold text-[var(--aura-text-secondary)] shrink-0">
          {prevTab && (
            <button
              type="button"
              onClick={handleBack}
              title={`بازگشت به ${getTabMeta(prevTab).label}`}
              aria-label={`بازگشت به ${getTabMeta(prevTab).label}`}
              className="w-5 h-5 rounded-full hover:bg-[var(--aura-surface-hover)] text-[var(--aura-text-primary)] inline-flex items-center justify-center cursor-pointer transition-colors"
            >
              <Icon name="chevron_right" className="w-[14px] h-[14px]" />
            </button>
          )}
          {groupLabel && (
            <>
              <span className="opacity-70 whitespace-nowrap">{groupLabel}</span>
              <Icon name="chevron_left" className="w-[11px] h-[11px] opacity-45 shrink-0" />
            </>
          )}
          <span className="text-[var(--aura-text-primary)] font-bold whitespace-nowrap">
            {activeMeta.label}
          </span>
        </div>

        {/* Open Workspace Tabs */}
        {tabs.length > 1 && (
          <nav
            aria-label="تب‌های کاری باز"
            className="nav-pill-elevated inline-flex items-center gap-0.5 p-0.5 rounded-full max-w-full overflow-x-auto no-scrollbar"
          >
            <AnimatePresence initial={false}>
              {tabs.map((item) => {
                const meta = getTabMeta(item.tab);
                const isActive = item.tab === activeTab;
                return (
                  <motion.div
                    key={item.tab}
                    layout={allowed}
                    initial={allowed ? { opacity: 0, scale: 0.92 } : false}
                    animate={{ opacity: 1, scale: 1 }}
                    exit={allowed ? { opacity: 0, scale: 0.88 } : undefined}
                    whileTap={allowed ? { scale: 0.96 } : undefined}
                    transition={allowed ? BH_SPRING : { duration: 0 }}
                    role="tab"
                    tabIndex={0}
                    aria-selected={isActive}
                    onPointerEnter={() => warmTabChunk(item.tab)}
                    onFocus={() => warmTabChunk(item.tab)}
                    onClick={() => {
                      triggerHaptic('light');
                      onSelectTab(item.tab);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        onSelectTab(item.tab);
                      }
                    }}
                    className={`group relative shrink-0 inline-flex items-center gap-1 rounded-full px-2.5 min-h-[34px] sm:min-h-0 sm:h-7 text-[10.5px] font-bold cursor-pointer transition-colors select-none ${
                      isActive
                        ? 'bg-[var(--aura-rail-active-bg)] text-[var(--aura-rail-active-fg)] shadow-sm'
                        : 'text-[var(--aura-text-secondary)] hover:text-[var(--aura-text-primary)] hover:bg-[var(--aura-surface-hover)]'
                    }`}
                  >
                    {isActive && (
                      <motion.span
                        layoutId="workspace-tab-active-underline"
                        transition={allowed ? BH_SPRING : { duration: 0 }}
                        aria-hidden="true"
                        className="w-1 h-1 rounded-full bg-current shrink-0 opacity-85"
                      />
                    )}
                    <Icon name={customIcons[item.tab] || meta.icon} className="w-[13px] h-[13px] shrink-0" aria-hidden="true" />
                    <span className="whitespace-nowrap max-w-[96px] truncate">{meta.label}</span>
                    <button
                      type="button"
                      onClick={(e) => togglePin(item.tab, e)}
                      title={item.pinned ? 'برداشتن سنجاق تب' : 'سنجاق‌کردن تب'}
                      aria-label={item.pinned ? `برداشتن سنجاق ${meta.label}` : `سنجاق‌کردن ${meta.label}`}
                      className={`w-5 h-5 sm:w-3.5 sm:h-3.5 inline-flex items-center justify-center rounded-full transition-opacity cursor-pointer ${
                        item.pinned
                          ? 'text-amber-400 opacity-100'
                          : isActive
                          ? 'inline-flex opacity-65 hover:opacity-100'
                          : 'hidden sm:group-hover:inline-flex opacity-65 hover:opacity-100'
                      }`}
                    >
                      <Icon name="push_pin" className="w-[11px] h-[11px] sm:w-[10px] sm:h-[10px]" aria-hidden="true" />
                    </button>
                    {!item.pinned && (
                      <button
                        type="button"
                        onClick={(e) => closeTab(item.tab, e)}
                        title="بستن تب"
                        aria-label={`بستن تب ${meta.label}`}
                        className={`w-5 h-5 sm:w-3.5 sm:h-3.5 inline-flex items-center justify-center rounded-full transition-colors cursor-pointer ${
                          isActive
                            ? 'opacity-80 hover:opacity-100 hover:bg-white/20'
                            : 'opacity-65 sm:opacity-45 group-hover:opacity-90 hover:bg-rose-500/20 hover:text-rose-600'
                        }`}
                      >
                        <Icon name="close" className="w-[11px] h-[11px] sm:w-[10px] sm:h-[10px]" aria-hidden="true" />
                      </button>
                    )}
                  </motion.div>
                );
              })}
            </AnimatePresence>
            {tabs.filter((t) => !t.pinned).length > 1 && (
              <button
                type="button"
                onClick={closeAllUnpinned}
                title="بستن همه تب‌های باز"
                aria-label="بستن همه تب‌های باز"
                className="w-6 h-6 rounded-full inline-flex items-center justify-center text-[var(--aura-text-muted)] hover:text-rose-600 hover:bg-rose-500/15 shrink-0 cursor-pointer transition-colors ms-0.5"
              >
                <Icon name="delete" className="w-[13px] h-[13px]" aria-hidden="true" />
              </button>
            )}
          </nav>
        )}
      </div>

      {/* Contextual AI "Analyze This Page" Button */}
      {showAnalyze && (
        <button
          type="button"
          onClick={() => onAnalyzeCurrentPage?.(activeTab)}
          title={`تحلیل هوشمند صفحه ${activeMeta.label}`}
          className="inline-flex items-center gap-1.5 h-8 px-3 rounded-full nav-pill-elevated border border-[#6760FD]/30 text-[#6760FD] dark:text-indigo-300 hover:bg-[#6760FD]/12 text-[10.5px] font-bold cursor-pointer transition-colors shrink-0"
        >
          <Icon name="auto_awesome" className="w-[13px] h-[13px]" aria-hidden="true" />
          <span className="whitespace-nowrap">تحلیل این صفحه</span>
        </button>
      )}
    </div>
  );
};
