import { Icon } from './Icon';
import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'motion/react';
import { toPersianDigits, USER_ROLE_LABELS } from '../../core/domain/accountingData';
import { isTabAllowedForRole, PRIMARY_NAV_ITEMS, SECONDARY_NAV_ITEMS } from '../../core/services/enterpriseEngines';
import { getLastEncryptedBackupMeta, LAST_ENCRYPTED_BACKUP_KEY } from '../../core/storage/localStorage';
import { NavTab, UserRole } from '../../core/domain/types';
import {
  loadUiLayoutPrefs,
  resolveScopedUiOption,
  resolveScopedUiValue,
  UI_LAYOUT_CHANGED_EVENT,
} from '../../core/storage/uiLayoutPrefs';
import { ViewportPopover } from './ViewportPopover';
import { BH_EASE, BH_TRANSITION_FAST, useMotionAllowed } from './MotionPrimitives';
import { warmTabChunk } from '../prefetchRegistry';

export interface SidebarGroupDef {
  id: string;
  title: string;
  icon: string;
  tabs: NavTab[];
}

export const SIDEBAR_MODULE_GROUPS: SidebarGroupDef[] = [
  {
    id: 'core',
    title: 'هسته مالی و دفاتر',
    icon: 'account_balance_wallet',
    tabs: ['overview', 'ledger', 'accounts', 'currencies', 'finance-ops'],
  },
  {
    id: 'commercial',
    title: 'فروش، بازرگانی و انبار',
    icon: 'storefront',
    tabs: ['invoices', 'parties', 'inventory', 'commercial', 'warehouse-crm'],
  },
  {
    id: 'enterprise',
    title: 'دارایی، حقوق و گزارش‌ها',
    icon: 'analytics',
    tabs: ['assets', 'corporate', 'enterprise-suite', 'reports'],
  },
  {
    id: 'system',
    title: 'کنترل و سیستم',
    icon: 'settings_suggest',
    tabs: ['audit', 'studio', 'settings'],
  },
];

const MODULE_SHORTCUT_HINTS: Partial<Record<NavTab, string>> = {
  overview: 'Alt+1',
  invoices: 'Alt+2',
  ledger: 'Alt+3',
  parties: 'Alt+4',
  inventory: 'Alt+5',
  assets: 'Alt+6',
  reports: 'Alt+7',
  settings: 'Ctrl+,',
};

const RECENT_MODULES_KEY = 'bh_sidebar_recent_v1';

function getDefaultExpandedGroups(role: UserRole): Record<string, boolean> {
  if (role === 'warehouse') {
    return { core: false, commercial: true, enterprise: false, system: false };
  }
  if (role === 'auditor') {
    return { core: true, commercial: false, enterprise: true, system: true };
  }
  return { core: true, commercial: true, enterprise: false, system: false };
}

function formatBackupAge(iso?: string): { label: string; fresh: boolean } {
  if (!iso) return { label: 'بکاپ رمز‌شده ندارد', fresh: false };
  const ts = Date.parse(iso);
  if (!Number.isFinite(ts)) return { label: 'نامشخص', fresh: false };
  const diffHours = Math.max(0, Math.floor((Date.now() - ts) / 3_600_000));
  if (diffHours < 1) return { label: 'بکاپ تازه', fresh: true };
  if (diffHours < 24) return { label: `بکاپ ${toPersianDigits(diffHours)} ساعت پیش`, fresh: true };
  const days = Math.floor(diffHours / 24);
  return { label: `بکاپ ${toPersianDigits(days)} روز پیش`, fresh: days <= 7 };
}

interface DesktopSidebarProps {
  activeTab: NavTab;
  onSelectTab: (tab: NavTab) => void;
  onOpenSettings: () => void;
  role: UserRole;
  showAllModules: boolean;
  onToggleShowAllModules: () => void;
  pinned: boolean;
  onTogglePinned: () => void;
  onSwitchToTopbar: () => void;
  pinnedModules: NavTab[];
  onTogglePinModule: (tab: NavTab) => void;
  onReorderPinnedModules?: (nextOrder: NavTab[]) => void;
  badges: Partial<Record<NavTab, number>>;
  onQuickNewInvoice: () => void;
  onQuickNewJournal: () => void;
  onQuickReconcile: () => void;
  onQuickCashflow?: () => void;
  companyName?: string;
  fiscalYear?: string;
  cloudSyncStatus?: string;
  isOnline?: boolean;
}

export const DesktopSidebar: React.FC<DesktopSidebarProps> = ({
  activeTab,
  onSelectTab,
  onOpenSettings,
  role,
  showAllModules,
  onToggleShowAllModules,
  pinned,
  onTogglePinned,
  onSwitchToTopbar,
  pinnedModules,
  onTogglePinModule,
  onReorderPinnedModules,
  badges,
  onQuickNewInvoice,
  onQuickNewJournal,
  onQuickReconcile,
  onQuickCashflow,
  companyName,
  fiscalYear,
  cloudSyncStatus,
  isOnline = true,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [quickMenuOpen, setQuickMenuOpen] = useState(false);
  const quickBtnRef = useRef<HTMLDivElement>(null);

  const [recentVisited, setRecentVisited] = useState<NavTab[]>(() => {
    try {
      const raw = window.localStorage.getItem(RECENT_MODULES_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as NavTab[];
        if (Array.isArray(parsed)) return parsed.slice(0, 4);
      }
    } catch {
      // ignore storage errors
    }
    return [];
  });

  const [draggingPin, setDraggingPin] = useState<NavTab | null>(null);
  const [dragOverPin, setDragOverPin] = useState<NavTab | null>(null);
  const [backupMeta, setBackupMeta] = useState(() => getLastEncryptedBackupMeta());

  const [expandedGroups, setExpandedGroups] = useState<Record<string, boolean>>(() => {
    try {
      const saved = window.localStorage.getItem('bh_sidebar_groups');
      if (saved) return JSON.parse(saved);
    } catch {
      // ignore storage errors
    }
    return getDefaultExpandedGroups(role);
  });

  const [layoutPrefs, setLayoutPrefs] = useState(() => loadUiLayoutPrefs());

  useEffect(() => {
    const sync = () => setLayoutPrefs(loadUiLayoutPrefs());
    window.addEventListener(UI_LAYOUT_CHANGED_EVENT, sync);
    return () => window.removeEventListener(UI_LAYOUT_CHANGED_EVENT, sync);
  }, []);

  useEffect(() => {
    const syncBackup = () => setBackupMeta(getLastEncryptedBackupMeta());
    window.addEventListener('storage', syncBackup);
    window.addEventListener(LAST_ENCRYPTED_BACKUP_KEY, syncBackup);
    return () => {
      window.removeEventListener('storage', syncBackup);
      window.removeEventListener(LAST_ENCRYPTED_BACKUP_KEY, syncBackup);
    };
  }, []);

  // Track recent visited modules (excluding settings)
  useEffect(() => {
    if (!activeTab || activeTab === 'settings') return;
    setRecentVisited((prev) => {
      const next = [activeTab, ...prev.filter((t) => t !== activeTab)].slice(0, 4);
      try {
        window.localStorage.setItem(RECENT_MODULES_KEY, JSON.stringify(next));
      } catch {
        // ignore storage errors
      }
      return next;
    });
  }, [activeTab]);

  const isExpanded = pinned;
  const allowed = useMotionAllowed();
  const asideRef = useRef<HTMLElement>(null);
  const railScrollRef = useRef<HTMLDivElement>(null);
  const railTrackRef = useRef<HTMLDivElement>(null);
  const itemBtnRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const [hoveredRailTip, setHoveredRailTip] = useState<{
    label: string;
    top: number;
    right: number;
    badge?: number;
    shortcut?: string;
  } | null>(null);
  const [pill, setPill] = useState<{ y: number; h: number; visible: boolean }>({
    y: 0,
    h: 36,
    visible: false,
  });

  useEffect(() => {
    try {
      window.localStorage.setItem('bh_sidebar_groups', JSON.stringify(expandedGroups));
    } catch {
      // ignore storage errors
    }
  }, [expandedGroups]);

  useEffect(() => {
    const owner = SIDEBAR_MODULE_GROUPS.find((g) => g.tabs.includes(activeTab));
    if (owner && !expandedGroups[owner.id]) {
      setExpandedGroups((prev) => ({ ...prev, [owner.id]: true }));
    }
  }, [activeTab]);

  const allMeta = useMemo(() => {
    const map = new Map<NavTab, { id: NavTab; label: string; icon: string; desc?: string }>();
    PRIMARY_NAV_ITEMS.forEach((it) => map.set(it.id, { id: it.id, label: it.label, icon: it.icon }));
    SECONDARY_NAV_ITEMS.forEach((it) =>
      map.set(it.id, { id: it.id, label: it.label, icon: it.icon, desc: it.desc })
    );
    return map;
  }, []);

  const visibleTabsSet = useMemo(() => {
    const hiddenSet = new Set(layoutPrefs.hiddenNavTabs);
    const set = new Set<NavTab>();
    allMeta.forEach((_, id) => {
      if (id !== 'overview' && hiddenSet.has(id)) return;
      if (isTabAllowedForRole(id, role, showAllModules)) set.add(id);
    });
    return set;
  }, [allMeta, role, showAllModules, layoutPrefs.hiddenNavTabs]);

  const normalizedQuery = searchQuery.trim().toLowerCase();

  const visiblePinnedModules = useMemo(
    () =>
      pinnedModules.filter((id) => {
        if (!visibleTabsSet.has(id)) return false;
        if (!normalizedQuery) return true;
        const m = allMeta.get(id);
        return m ? `${m.label} ${m.desc ?? ''}`.toLowerCase().includes(normalizedQuery) : false;
      }),
    [pinnedModules, visibleTabsSet, normalizedQuery, allMeta]
  );

  const visibleRecentModules = useMemo(
    () =>
      recentVisited
        .filter((id) => id !== activeTab && visibleTabsSet.has(id) && !pinnedModules.includes(id))
        .slice(0, 3),
    [recentVisited, activeTab, visibleTabsSet, pinnedModules]
  );

  const measurePill = () => {
    const track = railTrackRef.current;
    const btn = itemBtnRefs.current[activeTab];
    if (track && btn && track.offsetParent !== null) {
      const tr = track.getBoundingClientRect();
      const br = btn.getBoundingClientRect();
      const ny = br.top - tr.top;
      const nh = br.height;
      const nVis = nh > 0;
      setPill((p) =>
        p.visible === nVis && Math.abs(p.y - ny) < 0.5 && Math.abs(p.h - nh) < 0.5
          ? p
          : { y: ny, h: nh, visible: nVis }
      );
    } else {
      setPill((p) => (p.visible ? { ...p, visible: false } : p));
    }
  };

  useEffect(() => {
    if (isExpanded) {
      setHoveredRailTip(null);
    }
    const activeBtn = itemBtnRefs.current[activeTab];
    const scrollBox = railScrollRef.current;
    if (activeBtn && scrollBox) {
      const boxRect = scrollBox.getBoundingClientRect();
      const btnRect = activeBtn.getBoundingClientRect();
      if (btnRect.top < boxRect.top + 8 || btnRect.bottom > boxRect.bottom - 8) {
        activeBtn.scrollIntoView({ block: 'nearest', behavior: allowed ? 'smooth' : 'auto' });
      }
    }
  }, [activeTab, isExpanded, allowed]);

  const desktopNavStyle = resolveScopedUiOption(layoutPrefs, 'desktop', 'navStyle');
  const desktopNavWidthPx = resolveScopedUiValue(layoutPrefs, 'desktop', 'navWidthPx');
  const desktopNavItemGapPx = resolveScopedUiValue(layoutPrefs, 'desktop', 'navItemGapPx');
  const desktopNavIconSize = resolveScopedUiOption(layoutPrefs, 'desktop', 'navIconSize');

  useLayoutEffect(() => {
    measurePill();
    const raf = window.requestAnimationFrame(measurePill);
    const t = window.setTimeout(measurePill, 220);
    const track = railTrackRef.current;
    let ro: ResizeObserver | null = null;
    if (track && typeof ResizeObserver !== 'undefined') {
      ro = new ResizeObserver(() => measurePill());
      ro.observe(track);
    }
    return () => {
      window.cancelAnimationFrame(raf);
      window.clearTimeout(t);
      ro?.disconnect();
    };
  }, [
    activeTab,
    isExpanded,
    expandedGroups,
    searchQuery,
    showAllModules,
    role,
    pinnedModules.length,
    visibleRecentModules.length,
    desktopNavItemGapPx,
    desktopNavStyle,
    desktopNavIconSize,
    desktopNavWidthPx,
  ]);

  const handleNavigate = (tab: NavTab) => {
    if (tab === 'settings') {
      onOpenSettings();
    } else {
      onSelectTab(tab);
    }
  };

  const showCollapsedTip = (
    el: HTMLElement | null,
    label: string,
    opts?: { badge?: number; shortcut?: string }
  ) => {
    if (isExpanded || !el || typeof window === 'undefined') return;
    const itemRect = el.getBoundingClientRect();
    const rawTop = itemRect.top + itemRect.height / 2;
    const clampedTop = Math.max(22, Math.min(window.innerHeight - 22, rawTop));
    setHoveredRailTip({
      label,
      top: clampedTop,
      right: Math.max(8, window.innerWidth - itemRect.left + 12),
      badge: opts?.badge,
      shortcut: opts?.shortcut,
    });
  };

  useEffect(() => {
    if (!hoveredRailTip) return;
    const dismiss = () => setHoveredRailTip(null);
    window.addEventListener('scroll', dismiss, { passive: true, capture: true });
    window.addEventListener('resize', dismiss, { passive: true });
    window.addEventListener('pointerdown', dismiss, { passive: true, capture: true });
    return () => {
      window.removeEventListener('scroll', dismiss, { capture: true });
      window.removeEventListener('resize', dismiss);
      window.removeEventListener('pointerdown', dismiss, { capture: true });
    };
  }, [hoveredRailTip]);

  const handlePinDrop = (targetId: NavTab) => {
    if (!draggingPin || draggingPin === targetId || !onReorderPinnedModules) {
      setDraggingPin(null);
      setDragOverPin(null);
      return;
    }
    const next = [...pinnedModules];
    const fromIdx = next.indexOf(draggingPin);
    const toIdx = next.indexOf(targetId);
    if (fromIdx === -1 || toIdx === -1) {
      setDraggingPin(null);
      setDragOverPin(null);
      return;
    }
    const [moved] = next.splice(fromIdx, 1);
    next.splice(toIdx, 0, moved);
    onReorderPinnedModules(next);
    setDraggingPin(null);
    setDragOverPin(null);
  };

  const effectiveExpandedWidthPx = Math.max(204, desktopNavWidthPx - 28);
  const sidebarReserveWidth = pinned
    ? `${effectiveExpandedWidthPx}px`
    : '54px';
  const sidebarVisualWidth = isExpanded
    ? `${effectiveExpandedWidthPx}px`
    : '54px';

  const backupStatus = formatBackupAge(backupMeta?.exportedAtIso);
  const syncTone = !isOnline
    ? { dot: 'bg-rose-500', label: 'آفلاین' }
    : cloudSyncStatus === 'syncing'
    ? { dot: 'bg-sky-500 animate-pulse', label: 'در حال همگام‌سازی' }
    : cloudSyncStatus === 'conflict'
    ? { dot: 'bg-amber-500', label: 'نیاز به بررسی تعارض' }
    : cloudSyncStatus === 'synced'
    ? { dot: 'bg-emerald-500', label: 'ابری همگام' }
    : { dot: 'bg-emerald-500/80', label: 'ذخیره محلی فعال' };

  const quickActions = [
    {
      id: 'inv',
      label: 'صدور فاکتور سریع',
      desc: 'ثبت فروش یا پیش‌فاکتور جدید',
      icon: 'receipt_long',
      onClick: onQuickNewInvoice,
    },
    {
      id: 'jrn',
      label: 'ثبت سند روزنامه جدید',
      desc: 'سند دوبل دستی با کنترل تراز',
      icon: 'edit_note',
      onClick: onQuickNewJournal,
    },
    {
      id: 'rec',
      label: 'مغایرت‌گیری بانکی',
      desc: 'تطبیق گردش بانک و دفاتر',
      icon: 'account_balance',
      onClick: onQuickReconcile,
    },
    ...(onQuickCashflow
      ? [
          {
            id: 'cash',
            label: 'دریافت / پرداخت سریع',
            desc: 'ثبت نقدی، بانکی یا تنخواه',
            icon: 'account_balance_wallet',
            onClick: onQuickCashflow,
          },
        ]
      : []),
  ];

  return (
    <div
      style={{ width: sidebarReserveWidth, zIndex: 'var(--bh-z-sidebar, 45)' }}
      className="hidden lg:block lg:self-stretch shrink-0 no-print relative z-[45] transition-[width] duration-200 ease-out"
    >
      <aside
        ref={asideRef}
        aria-label="نوار کشویی ماژول‌های بیلیون حساب"
        onTransitionEnd={(e) => {
          if (e.target === e.currentTarget) measurePill();
        }}
        onMouseLeave={() => {
          setHoveredRailTip(null);
        }}
        style={{
          width: sidebarVisualWidth,
          top: '8px',
          maxHeight: 'calc(100vh - 16px)',
        }}
        className="bh-desktop-sidebar-aside sticky my-2 flex flex-col gap-3 bg-transparent border-0 shadow-none p-0 overflow-visible transition-[width] duration-200 ease-out"
      >
        {/* Smart Flyout Tooltip on Collapsed Rail — portaled to body so it never slips behind cards */}
        {!isExpanded &&
          hoveredRailTip &&
          typeof document !== 'undefined' &&
          createPortal(
            <div
              role="tooltip"
              dir="rtl"
              style={{
                position: 'fixed',
                top: `${Math.round(hoveredRailTip.top)}px`,
                right: `${Math.round(hoveredRailTip.right)}px`,
                transform: 'translateY(-50%)',
                zIndex: 'var(--bh-z-tooltip, 1500)',
              }}
              className="bh-glass-tooltip pointer-events-none no-print px-3 py-1.5 rounded-xl text-[11.5px] font-bold whitespace-nowrap flex items-center gap-2"
            >
              <span>{hoveredRailTip.label}</span>
              {hoveredRailTip.badge && hoveredRailTip.badge > 0 ? (
                <span className="px-1.5 py-0.5 rounded-full bg-amber-400 text-slate-950 text-[10px] font-black tabular-nums leading-none">
                  {toPersianDigits(hoveredRailTip.badge)}
                </span>
              ) : null}
              {hoveredRailTip.shortcut ? (
                <span
                  dir="ltr"
                  className="px-1.5 py-0.5 rounded-md bg-white/12 text-[9.5px] font-mono opacity-85"
                >
                  {hoveredRailTip.shortcut}
                </span>
              ) : null}
            </div>,
            document.body
          )}

        {/* Capsule 1: Top Header Controls */}
        <div
          className={`bh-sidebar-capsule nav-pill-elevated relative z-10 shrink-0 ${
            isExpanded
              ? 'rounded-[1.85rem] p-2 flex items-center justify-between gap-1.5'
              : 'rounded-[1.95rem] px-1.5 py-2 flex flex-col items-center gap-1.5'
          }`}
        >
          {isExpanded ? (
            <div className="flex items-center gap-2 min-w-0">
              <button
                type="button"
                onClick={() => handleNavigate('overview')}
                className={`brand-beacon w-8 h-8 text-white flex items-center justify-center shrink-0 cursor-pointer ${
                  layoutPrefs.brandShape === 'square'
                    ? 'rounded-sm'
                    : layoutPrefs.brandShape === 'rounded'
                    ? 'rounded-xl'
                    : 'rounded-full'
                }`}
                aria-label="داشبورد مالی"
              >
                <Icon name={layoutPrefs.brandIconName || 'dashboard'} className="w-[15px] h-[15px]" aria-hidden="true" />
              </button>
              <span className="text-[12px] font-black text-[var(--aura-text-primary)] truncate">
                بخش‌های سامانه
              </span>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => handleNavigate('overview')}
              onMouseEnter={(e) => showCollapsedTip(e.currentTarget, 'داشبورد مالی بیلیون حساب', { shortcut: 'Alt+1' })}
              onMouseLeave={() => setHoveredRailTip(null)}
              aria-label="داشبورد مالی"
              className={`brand-beacon w-9 h-9 text-white flex items-center justify-center cursor-pointer transition-all duration-200 ${
                layoutPrefs.brandShape === 'square'
                  ? 'rounded-sm'
                  : layoutPrefs.brandShape === 'rounded'
                  ? 'rounded-xl'
                  : 'rounded-full'
              }`}
            >
              <Icon name={layoutPrefs.brandIconName || 'dashboard'} className="w-[17px] h-[17px]" aria-hidden="true" />
            </button>
          )}

          {/* Complete Quick-Action '+' Menu (Available in both Collapsed & Expanded modes!) */}
          <div className={isExpanded ? 'flex items-center gap-1 shrink-0' : 'flex flex-col items-center gap-1'}>
            <div ref={quickBtnRef} className="relative">
              <button
                type="button"
                onClick={() => {
                  setHoveredRailTip(null);
                  setQuickMenuOpen((v) => !v);
                }}
                onMouseEnter={(e) => showCollapsedTip(e.currentTarget, 'ثبت و عملیات سریع')}
                onMouseLeave={() => setHoveredRailTip(null)}
                aria-label="منوی ثبت سریع"
                aria-expanded={quickMenuOpen}
                title={isExpanded ? 'ثبت سریع (فاکتور، سند، مغایرت، نقدینگی)' : undefined}
                className={`rounded-full flex items-center justify-center transition-colors cursor-pointer ${
                  quickMenuOpen
                    ? 'bg-[var(--aura-rail-active-bg)] text-[var(--aura-rail-active-fg)] shadow-sm'
                    : 'text-[var(--aura-text-secondary)] hover:text-[var(--aura-text-accent)] hover:bg-[var(--aura-surface-hover)]'
                } ${isExpanded ? 'w-8 h-8' : 'w-8 h-8'}`}
              >
                <Icon name="add" className="w-[17px] h-[17px]" aria-hidden="true" />
              </button>

              <AnimatePresence>
                {quickMenuOpen && (
                  <ViewportPopover
                    preferredAlign="start"
                    gap={8}
                    closeOutsideRef={quickBtnRef}
                    onClose={() => setQuickMenuOpen(false)}
                    ariaLabel="عملیات ثبت سریع"
                    className="w-60 p-1.5 rounded-2xl glass-panel-strong border border-[var(--aura-popover-border)] shadow-2xl flex flex-col gap-1"
                  >
                    <div className="px-2.5 py-1 text-[10.5px] font-bold text-[var(--aura-text-muted)] border-b border-[var(--aura-divider)]">
                      عملیات ثبت سریع
                    </div>
                    {quickActions.map((act) => (
                      <button
                        key={act.id}
                        type="button"
                        onClick={() => {
                          setQuickMenuOpen(false);
                          act.onClick();
                        }}
                        className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-xl hover:bg-[var(--aura-surface-hover)] text-right transition-colors cursor-pointer"
                      >
                        <span className="w-7 h-7 rounded-lg bg-[#6760FD]/12 text-[var(--aura-text-accent)] flex items-center justify-center shrink-0">
                          <Icon name={act.icon} className="w-[15px] h-[15px]" />
                        </span>
                        <span className="flex flex-col min-w-0 flex-1">
                          <span className="text-[11.5px] font-bold text-[var(--aura-text-primary)] truncate">
                            {act.label}
                          </span>
                          <span className="text-[10px] text-[var(--aura-text-muted)] truncate">
                            {act.desc}
                          </span>
                        </span>
                      </button>
                    ))}
                  </ViewportPopover>
                )}
              </AnimatePresence>
            </div>

            <motion.button
              type="button"
              whileHover={allowed ? { scale: 1.05 } : undefined}
              whileTap={allowed ? { scale: 0.93 } : undefined}
              transition={BH_TRANSITION_FAST}
              onClick={onTogglePinned}
              onMouseEnter={(e) =>
                showCollapsedTip(
                  e.currentTarget,
                  pinned ? 'کوچک‌سازی نوار کناری' : 'سنجاق و باز کردن نوار'
                )
              }
              onMouseLeave={() => setHoveredRailTip(null)}
              title={isExpanded ? (pinned ? 'کوچک‌سازی نوار کناری (حالت آیکونی)' : 'باز کردن و سنجاق نوار کناری') : undefined}
              aria-label={pinned ? 'کوچک‌سازی نوار کناری' : 'باز کردن و سنجاق نوار کناری'}
              className={`rounded-full inline-flex items-center justify-center transition-colors cursor-pointer shrink-0 w-8 h-8 ${
                pinned
                  ? 'bg-[#6760FD]/16 text-[var(--aura-text-accent)] border border-[#6760FD]/35'
                  : 'text-[var(--aura-text-secondary)] hover:text-[var(--aura-text-accent)] hover:bg-[var(--aura-surface-hover)]'
              }`}
            >
              <Icon name={pinned ? 'keep_off' : 'keep'} className="w-[15px] h-[15px]" aria-hidden="true" />
            </motion.button>
          </div>
        </div>

        {/* Capsule 2: Search & Scrollable Modules */}
        <div
          className={`bh-sidebar-capsule nav-pill-elevated flex-1 min-h-0 flex flex-col gap-2 ${
            isExpanded ? 'rounded-[1.85rem] p-2 overflow-hidden' : 'rounded-[1.95rem] px-1.5 py-2 overflow-visible'
          }`}
        >
          {/* Inline Quick Module Search (when expanded) */}
          {isExpanded && (
            <div className="relative shrink-0">
              <Icon name="search" className="w-[14px] h-[14px] text-[var(--aura-text-muted)] absolute top-1/2 -translate-y-1/2 start-2.5 pointer-events-none" aria-hidden="true" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="جست‌وجوی سریع ماژول..."
                className="w-full h-8 ps-8 pe-7 rounded-xl bg-[var(--aura-surface-subtle)] border border-[var(--aura-divider)] text-[11.5px] text-[var(--aura-text-primary)] outline-none focus:border-[#6760FD]"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  aria-label="پاک کردن جستجو"
                  className="absolute top-1/2 -translate-y-1/2 end-2 text-[var(--aura-text-muted)] hover:text-[var(--aura-text-primary)] cursor-pointer"
                >
                  <Icon name="close" className="w-[13px] h-[13px]" />
                </button>
              )}
            </div>
          )}

          {/* Middle Scrollable Groups & Items with Vertical Sliding Pill */}
          <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
            <div
              ref={railScrollRef}
              className="flex-1 overflow-y-auto overscroll-contain no-scrollbar min-h-0 py-0.5"
            >
            <div ref={railTrackRef} style={{ gap: 'var(--bh-nav-gap, 4px)' }} className="relative flex flex-col">
              <span
                aria-hidden="true"
                className={`bh-sliding-pill-vertical ${
                  isExpanded
                    ? desktopNavStyle === 'boxed'
                      ? '!rounded-lg'
                      : ''
                    : desktopNavStyle === 'boxed'
                    ? '!rounded-lg mx-auto w-9'
                    : '!rounded-full mx-auto w-9'
                }`}
                style={{
                  height: `${pill.h}px`,
                  transform: `translate3d(0, ${pill.y}px, 0)`,
                  opacity: pill.visible ? 1 : 0,
                }}
              />

              {/* Recent Modules Strip (بازدیدهای اخیر) */}
              {isExpanded && !normalizedQuery && visibleRecentModules.length > 0 && (
                <div className="flex flex-col gap-0.5 pb-1.5 mb-0.5 border-b border-[var(--aura-divider)]">
                  <div className="px-2 py-0.5 text-[10.5px] font-bold text-[var(--aura-text-muted)] flex items-center gap-1">
                    <Icon name="history" className="w-[12px] h-[12px]" aria-hidden="true" />
                    <span>بازدیدهای اخیر</span>
                  </div>
                  <div className="flex flex-wrap gap-1 px-1">
                    {visibleRecentModules.map((id) => {
                      const meta = allMeta.get(id);
                      if (!meta) return null;
                      return (
                        <button
                          key={`recent-${id}`}
                          type="button"
                          onPointerEnter={() => warmTabChunk(id)}
                          onClick={() => handleNavigate(id)}
                          className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-[var(--aura-surface-subtle)] hover:bg-[var(--aura-surface-hover)] border border-[var(--aura-divider)] text-[10.5px] font-semibold text-[var(--aura-text-secondary)] hover:text-[var(--aura-text-primary)] cursor-pointer transition-colors"
                        >
                          <Icon name={layoutPrefs.navTabIcons?.[id] || meta.icon} className="w-[12px] h-[12px]" />
                          <span className="truncate max-w-[92px]">{meta.label}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Pinned Favorites Section (Drag-and-Drop Reorderable) */}
              {isExpanded && visiblePinnedModules.length > 0 && (
                <div className="flex flex-col gap-0.5 pb-1.5 border-b border-[var(--aura-divider)]">
                  <div className="px-2 py-0.5 text-[10.5px] font-bold text-[var(--aura-text-muted)] flex items-center justify-between gap-1">
                    <span className="inline-flex items-center gap-1">
                      <Icon name="star" className="w-[12px] h-[12px] text-amber-500" aria-hidden="true" />
                      <span>سنجاق‌شده‌ها</span>
                    </span>
                    {onReorderPinnedModules && visiblePinnedModules.length > 1 && (
                      <span className="inline-flex items-center gap-0.5 text-[9.5px] opacity-70" title="برای تغییر ترتیب بکشید و رها کنید">
                        <Icon name="swap_vert" className="w-[11px] h-[11px]" />
                        <span>چیدمان</span>
                      </span>
                    )}
                  </div>
                  {visiblePinnedModules.map((id) => {
                    const meta = allMeta.get(id);
                    if (!meta) return null;
                    const active = activeTab === id;
                    const badge = badges[id] ?? 0;
                    const isDropTarget = dragOverPin === id && draggingPin !== id;
                    return (
                      <div
                        key={`pin-${id}`}
                        draggable={Boolean(onReorderPinnedModules) && !normalizedQuery}
                        onDragStart={() => setDraggingPin(id)}
                        onDragOver={(e) => {
                          if (!onReorderPinnedModules || !draggingPin) return;
                          e.preventDefault();
                          setDragOverPin(id);
                        }}
                        onDragLeave={() => {
                          if (dragOverPin === id) setDragOverPin(null);
                        }}
                        onDrop={(e) => {
                          e.preventDefault();
                          handlePinDrop(id);
                        }}
                        onDragEnd={() => {
                          setDraggingPin(null);
                          setDragOverPin(null);
                        }}
                        className={`group/item relative flex items-center rounded-xl transition-all ${
                          isDropTarget ? 'ring-2 ring-[#6760FD]/60 bg-[#6760FD]/8' : ''
                        } ${draggingPin === id ? 'opacity-50' : ''}`}
                      >
                        <button
                          type="button"
                          onPointerEnter={() => warmTabChunk(id)}
                          onFocus={() => warmTabChunk(id)}
                          onClick={() => handleNavigate(id)}
                          className={`relative z-10 w-full flex items-center gap-2 ps-2 pe-7 h-8 rounded-xl text-[11.5px] font-medium transition-colors cursor-pointer ${
                            active
                              ? 'text-[var(--aura-text-accent)] font-bold bg-[#6760FD]/12'
                              : 'text-[var(--aura-text-primary)] hover:bg-[var(--aura-surface-hover)]'
                          }`}
                        >
                          <Icon name={layoutPrefs.navTabIcons?.[id] || meta.icon} className="bh-sidebar-item-icon w-[16px] h-[16px] shrink-0" aria-hidden="true" />
                          <span className="truncate flex-1 text-right">{meta.label}</span>
                          {badge > 0 && (
                            <span className="px-1.5 py-0.5 rounded-full bg-[#6760FD]/15 text-[var(--aura-text-accent)] text-[10px] font-bold tabular-nums shrink-0">
                              {toPersianDigits(badge)}
                            </span>
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() => onTogglePinModule(id)}
                          aria-label={`برداشتن سنجاق ${meta.label}`}
                          title="برداشتن سنجاق"
                          className="absolute end-1 z-20 p-1 rounded-md opacity-0 group-hover/item:opacity-100 text-amber-500 hover:bg-amber-500/10 transition-opacity cursor-pointer"
                        >
                          <Icon name="keep_off" className="w-[12px] h-[12px]" />
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}

              {/* Grouped Accordions */}
              {SIDEBAR_MODULE_GROUPS.map((grp) => {
                const grpItems = grp.tabs
                  .filter((id) => visibleTabsSet.has(id))
                  .filter((id) => {
                    if (!normalizedQuery) return true;
                    const m = allMeta.get(id);
                    return m ? `${m.label} ${m.desc ?? ''}`.toLowerCase().includes(normalizedQuery) : false;
                  });
                if (grpItems.length === 0) return null;
                const isOpen = !isExpanded || Boolean(normalizedQuery) || expandedGroups[grp.id];
                const grpBadge = grpItems.reduce((sum, id) => sum + (badges[id] ?? 0), 0);

                return (
                  <div key={grp.id} className="flex flex-col gap-0.5">
                    {isExpanded ? (
                      <button
                        type="button"
                        onClick={() =>
                          setExpandedGroups((prev) => ({ ...prev, [grp.id]: !prev[grp.id] }))
                        }
                        className="flex items-center justify-between gap-1 px-2 py-1 rounded-lg text-[10.5px] font-bold text-[var(--aura-text-muted)] hover:text-[var(--aura-text-primary)] hover:bg-[var(--aura-surface-hover)] cursor-pointer"
                      >
                        <span className="truncate">{grp.title}</span>
                        <span className="inline-flex items-center gap-1 shrink-0">
                          {!isOpen && grpBadge > 0 && (
                            <span className="px-1.5 rounded-full bg-[#6760FD]/15 text-[var(--aura-text-accent)] text-[10px] tabular-nums">
                              {toPersianDigits(grpBadge)}
                            </span>
                          )}
                          <Icon name="expand_more" className={`w-[14px] h-[14px] transition-transform duration-200 ${isOpen ? 'rotate-180' : ''}`} aria-hidden="true" />
                        </span>
                      </button>
                    ) : (
                      grp.id !== 'core' && (
                        <div className="mx-auto w-6 border-t border-[var(--aura-divider)] my-0.5" />
                      )
                    )}

                    <AnimatePresence initial={false}>
                      {isOpen && (
                        <motion.div
                          key={`grp-${grp.id}`}
                          initial={isExpanded && allowed ? { height: 0, opacity: 0 } : false}
                          animate={{ height: 'auto', opacity: 1 }}
                          exit={isExpanded && allowed ? { height: 0, opacity: 0 } : undefined}
                          transition={{ duration: 0.2, ease: BH_EASE }}
                          onAnimationComplete={measurePill}
                          style={{ gap: 'var(--bh-nav-gap, 2px)' }}
                          className="flex flex-col overflow-hidden"
                        >
                          {grpItems.map((id) => {
                            const meta = allMeta.get(id);
                            if (!meta) return null;
                            const active = activeTab === id;
                            const badge = badges[id] ?? 0;
                            const isPinnedMod = pinnedModules.includes(id);
                            const shortcut = MODULE_SHORTCUT_HINTS[id];

                            return (
                              <div key={id} className="group/nav relative flex items-center">
                                <motion.button
                                  ref={(el) => {
                                    itemBtnRefs.current[id] = el;
                                  }}
                                  type="button"
                                  whileHover={allowed && !isExpanded ? { scale: 1.05 } : undefined}
                                  whileTap={allowed ? { scale: 0.96 } : undefined}
                                  transition={BH_TRANSITION_FAST}
                                  title={undefined}
                                  aria-label={meta.label}
                                  aria-current={active ? 'page' : undefined}
                                  onPointerEnter={(e) => {
                                    warmTabChunk(id);
                                    showCollapsedTip(e.currentTarget, meta.label, { badge, shortcut });
                                  }}
                                  onPointerLeave={() => {
                                    if (!isExpanded) setHoveredRailTip(null);
                                  }}
                                  onFocus={(e) => {
                                    warmTabChunk(id);
                                    showCollapsedTip(e.currentTarget, meta.label, { badge, shortcut });
                                  }}
                                  onBlur={() => {
                                    if (!isExpanded) setHoveredRailTip(null);
                                  }}
                                  onClick={() => handleNavigate(id)}
                                  className={`relative z-10 flex items-center transition-colors duration-200 cursor-pointer ${
                                    isExpanded
                                      ? `w-full gap-2 ps-2.5 pe-7 h-9 ${desktopNavStyle === 'boxed' ? 'rounded-lg' : 'rounded-xl'} text-[12px] font-semibold`
                                      : `justify-center w-9 h-9 mx-auto ${desktopNavStyle === 'boxed' ? 'rounded-lg' : 'rounded-full'} ${
                                          active ? '' : 'hover:bg-[var(--aura-surface-hover)]'
                                        }`
                                  } ${
                                    active
                                      ? 'text-[var(--aura-rail-active-fg)]'
                                      : 'text-[var(--aura-text-secondary)] hover:text-[var(--aura-text-primary)]'
                                  }`}
                                >
                                  <Icon name={layoutPrefs.navTabIcons?.[id] || meta.icon} className="bh-sidebar-item-icon w-[18px] h-[18px] shrink-0" aria-hidden="true" />
                                  {isExpanded && (
                                    <>
                                      <span className="truncate flex-1 text-right">{meta.label}</span>
                                      {shortcut && badge === 0 && (
                                        <span
                                          dir="ltr"
                                          className={`hidden xl:inline-block text-[9.5px] font-mono px-1 py-0.5 rounded opacity-55 group-hover/nav:opacity-0 transition-opacity shrink-0 ${
                                            active ? 'text-white/80' : 'text-[var(--aura-text-muted)]'
                                          }`}
                                        >
                                          {shortcut}
                                        </span>
                                      )}
                                      {badge > 0 && (
                                        <span
                                          className={`px-1.5 py-0.5 rounded-full text-[10px] font-bold tabular-nums shrink-0 ${
                                            active
                                              ? 'bg-white/25 text-white'
                                              : 'bg-[#6760FD]/15 text-[var(--aura-text-accent)]'
                                          }`}
                                        >
                                          {toPersianDigits(badge)}
                                        </span>
                                      )}
                                    </>
                                  )}
                                  {!isExpanded && badge > 0 && (
                                    <span
                                      className="min-w-[16px] h-[16px] px-1 rounded-full bg-amber-400 text-slate-950 border border-white dark:border-slate-900 text-[9px] font-black tabular-nums flex items-center justify-center absolute -top-0.5 -end-0.5"
                                      aria-hidden="true"
                                    >
                                      {badge > 9 ? '۹+' : toPersianDigits(badge)}
                                    </span>
                                  )}
                                </motion.button>

                                {isExpanded && (
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      onTogglePinModule(id);
                                    }}
                                    aria-label={isPinnedMod ? `برداشتن سنجاق ${meta.label}` : `سنجاق کردن ${meta.label}`}
                                    title={isPinnedMod ? 'حذف از سنجاق‌شده‌ها' : 'سنجاق به بالای منو'}
                                    className={`absolute end-1 z-20 p-1 rounded-md opacity-0 group-hover/nav:opacity-100 transition-opacity cursor-pointer ${
                                      active
                                        ? 'text-white/90 hover:bg-white/15'
                                        : isPinnedMod
                                        ? 'text-amber-500 hover:bg-amber-500/10'
                                        : 'text-[var(--aura-text-muted)] hover:bg-[var(--aura-surface-hover)]'
                                    }`}
                                  >
                                    <Icon name={isPinnedMod ? 'star' : 'star_outline'} className="w-[13px] h-[13px]" />
                                  </button>
                                )}
                              </div>
                            );
                          })}
                        </motion.div>
                      )}
                    </AnimatePresence>
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        </div>

        {/* Capsule 3: Bottom Company Summary & Layout Utility */}
        <div
          className={`bh-sidebar-capsule nav-pill-elevated shrink-0 ${
            isExpanded
              ? 'rounded-[1.85rem] p-2 flex flex-col gap-1.5'
              : 'rounded-[1.95rem] px-1.5 py-2 flex flex-col items-center gap-1'
          }`}
        >
          {/* Compact Company / Fiscal Year / Sync / Backup Summary Card (Expanded Only) */}
          {isExpanded && (companyName || fiscalYear) && (
            <div className="px-2.5 py-2 rounded-xl bg-[var(--aura-surface-subtle)] border border-[var(--aura-divider)] flex flex-col gap-1 text-[10.5px]">
              <div className="flex items-center justify-between gap-1.5 min-w-0">
                <span className="inline-flex items-center gap-1 font-bold text-[var(--aura-text-primary)] truncate">
                  <Icon name="business" className="w-[12px] h-[12px] text-[var(--aura-text-accent)] shrink-0" />
                  <span className="truncate">{companyName || 'شرکت فعال'}</span>
                </span>
                {fiscalYear && (
                  <span className="px-1.5 py-0.5 rounded bg-[#6760FD]/12 text-[var(--aura-text-accent)] font-bold tabular-nums shrink-0 text-[9.5px]">
                    {toPersianDigits(fiscalYear)}
                  </span>
                )}
              </div>
              <div className="flex items-center justify-between gap-1.5 text-[10px] text-[var(--aura-text-muted)]">
                <span className="inline-flex items-center gap-1 truncate">
                  <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${syncTone.dot}`} aria-hidden="true" />
                  <span className="truncate">{syncTone.label}</span>
                </span>
                <span className={`inline-flex items-center gap-0.5 shrink-0 ${backupStatus.fresh ? 'text-emerald-600 dark:text-emerald-400' : 'text-amber-600 dark:text-amber-400'}`}>
                  <Icon name="backup" className="w-[11px] h-[11px]" />
                  <span>{backupStatus.fresh ? 'تازه' : 'نیاز بکاپ'}</span>
                </span>
              </div>
            </div>
          )}

          {isExpanded && (
            <button
              type="button"
              onClick={onToggleShowAllModules}
              className="w-full px-2 py-1.5 rounded-xl text-[10.5px] font-semibold text-[var(--aura-text-secondary)] hover:text-[var(--aura-text-accent)] hover:bg-[var(--aura-surface-hover)] flex items-center justify-between gap-1 cursor-pointer transition-colors"
            >
              <span className="truncate">
                {showAllModules ? 'همه ۱۶ ماژول' : `نمای ${USER_ROLE_LABELS[role]}`}
              </span>
              <Icon name="tune" className="w-[13px] h-[13px]" />
            </button>
          )}

          <button
            type="button"
            onClick={onSwitchToTopbar}
            onMouseEnter={(e) => showCollapsedTip(e.currentTarget, 'بازگشت به منوی بالای صفحه (کلاسیک)')}
            onMouseLeave={() => setHoveredRailTip(null)}
            title={isExpanded ? 'بازگشت به منوی بالای صفحه (کلاسیک)' : undefined}
            aria-label="بازگشت به منوی بالای صفحه (کلاسیک)"
            className={`inline-flex items-center justify-center gap-1.5 text-[11px] font-semibold text-[var(--aura-text-secondary)] hover:text-[var(--aura-text-primary)] hover:bg-[var(--aura-surface-hover)] cursor-pointer transition-colors ${
              isExpanded ? 'w-full h-8 px-2 rounded-xl' : 'w-8 h-8 rounded-full'
            }`}
          >
            <Icon name="toolbar" className="w-[16px] h-[16px]" aria-hidden="true" />
            {isExpanded && <span>منوی بالایی (کلاسیک)</span>}
          </button>
        </div>
      </aside>
    </div>
  );
};
