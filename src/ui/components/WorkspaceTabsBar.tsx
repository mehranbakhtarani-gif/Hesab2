import React, { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Icon } from './Icon';
import { PRIMARY_NAV_ITEMS, SECONDARY_NAV_ITEMS } from '../../core/services/enterpriseEngines';
import { BH_SPRING, BH_TRANSITION_FAST, triggerHaptic, useMotionAllowed } from './MotionPrimitives';
import type { NavTab } from '../../core/domain/types';
import { loadUiLayoutPrefs, UI_LAYOUT_CHANGED_EVENT } from '../../core/storage/uiLayoutPrefs';

interface WorkspaceTabItem {
  tab: NavTab;
  pinned: boolean;
}

interface WorkspaceTabsBarProps {
  activeTab: NavTab;
  onSelectTab: (tab: NavTab) => void;
}

const STORAGE_KEY = 'bh_workspace_tabs_v1';
const ALL_NAV_META = [...PRIMARY_NAV_ITEMS, ...SECONDARY_NAV_ITEMS];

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
}) => {
  const [tabs, setTabs] = useState<WorkspaceTabItem[]>(() => loadSavedTabs());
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
      return [
        ...next.filter((t) => t.pinned),
        ...next.filter((t) => !t.pinned),
      ];
    });
  };

  const closeTab = (tab: NavTab, e: React.MouseEvent) => {
    e.stopPropagation();
    triggerHaptic('light');
    setTabs((prev) => {
      const remaining = prev.filter((t) => t.tab !== tab);
      const safe = remaining.length > 0 ? remaining : [{ tab: 'overview' as NavTab, pinned: true }];
      if (activeTab === tab) {
        onSelectTab(safe[safe.length - 1].tab);
      }
      return safe;
    });
  };

  if (tabs.length <= 1) return null;

  return (
    <nav
      aria-label="تب‌های کاری باز"
      className="no-print flex flex-wrap items-center gap-1.5 pb-1"
    >
      <AnimatePresence initial={false}>
        {tabs.map((item) => {
          const meta = getTabMeta(item.tab);
          const isActive = item.tab === activeTab;
          return (
            <motion.div
              key={item.tab}
              layout={allowed}
              initial={allowed ? { opacity: 0, scale: 0.9 } : false}
              animate={{ opacity: 1, scale: 1 }}
              exit={allowed ? { opacity: 0, scale: 0.88 } : undefined}
              whileHover={allowed ? { y: -1 } : undefined}
              whileTap={allowed ? { scale: 0.97 } : undefined}
              transition={allowed ? BH_SPRING : { duration: 0 }}
              role="tab"
              tabIndex={0}
              aria-selected={isActive}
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
              className={`group relative shrink-0 inline-flex items-center gap-1.5 rounded-xl border px-2.5 h-8 text-[11.5px] font-semibold cursor-pointer transition-colors select-none ${
                isActive
                  ? 'bg-light-surface-container-lowest/96 dark:bg-dark-surface-container/96 border-light-primary/55 text-light-primary dark:text-dark-primary shadow-sm'
                  : 'bg-light-surface-container-lowest/82 dark:bg-dark-surface-container-low/84 border-light-outline-variant/85 dark:border-dark-outline-variant/85 text-light-on-surface dark:text-dark-on-surface hover:bg-light-surface-container-lowest/95 dark:hover:bg-dark-surface-container/95 shadow-xs'
              }`}
            >
              {isActive && (
                <motion.span
                  layoutId="workspace-tab-active-underline"
                  transition={allowed ? BH_SPRING : { duration: 0 }}
                  aria-hidden="true"
                  className="w-1.5 h-1.5 rounded-full bg-light-primary dark:bg-dark-primary shrink-0"
                />
              )}
              <Icon name={customIcons[item.tab] || meta.icon} className="w-[14px] h-[14px] shrink-0" aria-hidden="true" />
              <span className="whitespace-nowrap max-w-[116px] truncate">{meta.label}</span>
              <motion.button
                type="button"
                whileTap={allowed ? { scale: 0.85 } : undefined}
                transition={BH_TRANSITION_FAST}
                onClick={(e) => togglePin(item.tab, e)}
                title={item.pinned ? 'برداشتن سنجاق تب' : 'سنجاق‌کردن تب'}
                aria-label={item.pinned ? `برداشتن سنجاق ${meta.label}` : `سنجاق‌کردن ${meta.label}`}
                className={`w-4.5 h-4.5 inline-flex items-center justify-center rounded-md transition-opacity cursor-pointer ${
                  item.pinned
                    ? 'text-amber-500 opacity-100'
                    : 'opacity-0 group-hover:opacity-70 hover:!opacity-100 text-light-on-surface-variant dark:text-dark-on-surface-variant'
                }`}
              >
                <Icon name="push_pin" className="w-[11px] h-[11px]" aria-hidden="true" />
              </motion.button>
              {!item.pinned && (
                <motion.button
                  type="button"
                  whileTap={allowed ? { scale: 0.85 } : undefined}
                  transition={BH_TRANSITION_FAST}
                  onClick={(e) => closeTab(item.tab, e)}
                  title="بستن تب"
                  aria-label={`بستن تب ${meta.label}`}
                  className="w-4.5 h-4.5 inline-flex items-center justify-center rounded-md opacity-55 hover:opacity-100 hover:bg-rose-500/15 hover:text-rose-600 cursor-pointer transition-colors"
                >
                  <Icon name="close" className="w-[11px] h-[11px]" aria-hidden="true" />
                </motion.button>
              )}
            </motion.div>
          );
        })}
      </AnimatePresence>
    </nav>
  );
};
