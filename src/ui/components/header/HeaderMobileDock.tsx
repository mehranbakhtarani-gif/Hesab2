import React from 'react';
import { motion } from 'motion/react';
import { Icon } from '../Icon';
import { BH_SPRING, BH_TRANSITION_FAST, useMotionAllowed } from '../MotionPrimitives';
import { ViewportPopover } from '../ViewportPopover';
import { NavTab } from '../../../core/domain/types';

export interface DockNavItem {
  id: NavTab;
  label: string;
  icon: string;
  desc?: string;
}

export interface HeaderMobileDockProps {
  activeTab: NavTab;
  onSelectTab: (tab: NavTab) => void;
  visibleMobileDockNav: DockNavItem[];
  overflowMobilePrimaryNav: DockNavItem[];
  visibleSecondaryNav: Array<{ id: NavTab | 'settings'; label: string; icon: string; desc: string }>;
  isMobileMoreActive: boolean;
  moreModulesOpen: boolean;
  setMoreModulesOpen: React.Dispatch<React.SetStateAction<boolean>>;
  showAllModules: boolean;
  onToggleShowAllModules?: () => void;
  onOpenSettings: () => void;
  onOpenAi?: () => void;
  closeAllMenus: () => void;
  onPrepareMoreToggle: () => void;
  mobileTrackRef: React.RefObject<HTMLDivElement | null>;
  mobileMoreRef: React.RefObject<HTMLDivElement | null>;
  mobileBtnRefs: React.MutableRefObject<Record<string, HTMLButtonElement | null>>;
  mobilePill: { x: number; w: number; visible: boolean };
}

export const HeaderMobileDock: React.FC<HeaderMobileDockProps> = ({
  activeTab,
  onSelectTab,
  visibleMobileDockNav,
  overflowMobilePrimaryNav,
  visibleSecondaryNav,
  isMobileMoreActive,
  moreModulesOpen,
  setMoreModulesOpen,
  showAllModules,
  onToggleShowAllModules,
  onOpenSettings,
  onOpenAi,
  closeAllMenus,
  onPrepareMoreToggle,
  mobileTrackRef,
  mobileMoreRef,
  mobileBtnRefs,
  mobilePill,
}) => {
  const allowed = useMotionAllowed();

  return (
    <motion.nav
      aria-label="منوی موبایل و تبلت بیلیون حساب"
      initial={allowed ? { opacity: 0, y: 16 } : false}
      animate={{ opacity: 1, y: 0 }}
      transition={allowed ? BH_SPRING : { duration: 0 }}
      style={{
        bottom: 'calc(var(--bh-dock-bottom-gap, 10px) + env(safe-area-inset-bottom, 0px))',
        maxWidth: 'min(calc(var(--bh-dock-width, 92) * 1vw), 760px)',
      }}
      className="flex lg:hidden fixed left-1/2 -translate-x-1/2 w-fit z-[60] bh-bottom-dock px-2.5 py-1.5 rounded-full items-center overflow-visible no-print transition-[bottom,max-width] duration-200"
    >
      <div className="flex items-center gap-1 min-w-0 max-w-full">
        <div className="flex items-center overflow-x-auto no-scrollbar rounded-full min-w-0 max-w-full">
          <div
            ref={mobileTrackRef}
            style={{ gap: 'var(--bh-nav-gap, 4px)' }}
            className="relative inline-flex items-center px-0.5 shrink-0"
          >
            <span
              aria-hidden="true"
              className="bh-sliding-pill"
              style={{
                width: `${mobilePill.w}px`,
                transform: `translate3d(${mobilePill.x}px, 0, 0)`,
                opacity: mobilePill.visible ? 1 : 0,
              }}
            />

            {visibleMobileDockNav.map((tab) => {
              const active = activeTab === tab.id;
              return (
                <motion.button
                  key={tab.id}
                  ref={(el) => {
                    mobileBtnRefs.current[tab.id] = el;
                  }}
                  whileTap={allowed ? { scale: 0.93 } : undefined}
                  transition={BH_TRANSITION_FAST}
                  role="tab"
                  type="button"
                  aria-selected={active}
                  title={tab.label}
                  onClick={() => onSelectTab(tab.id)}
                  className={`relative z-10 flex items-center justify-center gap-1 rounded-full shrink-0 transition-[padding,color,flex-grow] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] cursor-pointer outline-none focus:outline-none focus-visible:ring-2 focus-visible:ring-light-primary/60 min-h-[40px] md:px-2.5 ${
                    active
                      ? 'text-white px-2.5 sm:px-3'
                      : 'px-2 sm:px-2.5 md:w-auto text-light-on-surface-variant dark:text-dark-on-surface-variant hover:md:text-light-on-surface dark:hover:md:text-dark-on-surface'
                  }`}
                >
                  <Icon name={tab.icon} className="w-[17px] h-[17px] md:w-[16px] md:h-[16px] shrink-0" aria-hidden="true" />
                  <span
                    className={`bh-dock-label text-[10.5px] sm:text-[11px] font-bold whitespace-nowrap overflow-hidden text-ellipsis transition-[max-width,opacity] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] md:max-w-none md:opacity-100 ${
                      active ? 'max-w-[58px] sm:max-w-[84px] opacity-100' : 'max-w-0 opacity-0'
                    }`}
                  >
                    {tab.label}
                  </span>
                </motion.button>
              );
            })}
          </div>
        </div>

        <span className="w-px h-5 bg-light-outline-variant/55 dark:bg-dark-outline-variant/55 shrink-0" aria-hidden="true" />

        {/* Secondary Modules Dropdown for Mobile & Tablet */}
        <div className="relative z-10 shrink-0" ref={mobileMoreRef}>
          <motion.button
            ref={(el) => {
              mobileBtnRefs.current['__more__'] = el;
            }}
            type="button"
            whileTap={allowed ? { scale: 0.93 } : undefined}
            transition={BH_TRANSITION_FAST}
            onClick={(e) => {
              e.stopPropagation();
              onPrepareMoreToggle();
              setMoreModulesOpen((v) => !v);
            }}
            aria-expanded={moreModulesOpen}
            aria-label="سایر ماژول‌ها"
            className={`flex items-center justify-center gap-1 rounded-full shrink-0 transition-[padding,color,background-color] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] cursor-pointer outline-none focus:outline-none focus-visible:ring-2 focus-visible:ring-light-primary/60 min-h-[40px] md:px-2.5 ${
              isMobileMoreActive
                ? 'bg-light-primary text-white px-2.5 sm:px-3 shadow-sm'
                : 'px-2 sm:px-2.5 md:w-auto text-light-on-surface-variant dark:text-dark-on-surface-variant hover:md:text-light-on-surface dark:hover:md:text-dark-on-surface'
            }`}
          >
            <Icon name="apps" className="w-[17px] h-[17px] md:w-[16px] md:h-[16px] shrink-0" aria-hidden="true" />
            <span
              className={`bh-dock-label text-[10.5px] sm:text-[11px] font-bold whitespace-nowrap overflow-hidden transition-[max-width,opacity] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] md:max-w-none md:opacity-100 ${
                isMobileMoreActive ? 'max-w-[44px] opacity-100' : 'max-w-0 opacity-0'
              }`}
            >
              سایر
            </span>
          </motion.button>

          {moreModulesOpen && (
            <ViewportPopover
              preferredAlign="end"
              placement="top"
              gap={12}
              onClose={() => setMoreModulesOpen(false)}
              ariaLabel="سایر ماژول‌ها"
              className="w-[312px] max-w-[calc(100vw-1rem)] max-h-[65dvh] overflow-y-auto rounded-2xl bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant shadow-2xl p-2.5 z-[110] flex flex-col gap-1.5"
            >
              <div className="sticky top-0 z-10 -mx-2.5 -mt-2.5 px-3 py-2.5 bg-light-surface-container-lowest/96 dark:bg-dark-surface-container-low/96 backdrop-blur-md flex items-center justify-between gap-2 text-[11px] font-bold text-light-on-surface-variant border-b border-light-outline-variant dark:border-dark-outline-variant shrink-0">
                <span className="truncate">{showAllModules ? 'همه ماژول‌ها' : 'ماژول‌های نقش'}</span>
                {onToggleShowAllModules && (
                  <button
                    type="button"
                    onClick={onToggleShowAllModules}
                    className="text-light-primary dark:text-dark-primary hover:underline cursor-pointer shrink-0 whitespace-nowrap"
                  >
                    {showAllModules ? 'نمای متمرکز' : 'نمایش همه'}
                  </button>
                )}
              </div>
              {overflowMobilePrimaryNav.length > 0 && (
                <div className="flex flex-col gap-1 pb-1.5 mb-1 border-b border-light-outline-variant/70 dark:border-dark-outline-variant/70 shrink-0">
                  <div className="px-2 pt-0.5 text-[10.5px] font-bold text-light-on-surface-variant/85 shrink-0">
                    سایر بخش‌های اصلی
                  </div>
                  {overflowMobilePrimaryNav.map((item) => {
                    const active = activeTab === item.id;
                    return (
                      <motion.button
                        key={item.id}
                        type="button"
                        whileTap={allowed ? { scale: 0.97 } : undefined}
                        onClick={() => {
                          setMoreModulesOpen(false);
                          onSelectTab(item.id);
                        }}
                        className={`text-start px-2.5 py-2.5 min-h-[42px] rounded-xl flex items-center gap-2.5 cursor-pointer transition-colors shrink-0 ${
                          active
                            ? 'bg-light-primary/12 dark:bg-dark-primary-container/25 text-light-primary dark:text-dark-primary font-bold'
                            : 'hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container'
                        }`}
                      >
                        <Icon name={item.icon} className="w-[18px] h-[18px] text-light-primary dark:text-dark-primary shrink-0" aria-hidden="true" />
                        <span className="text-[12px] font-semibold leading-5">{item.label}</span>
                      </motion.button>
                    );
                  })}
                </div>
              )}
              {visibleSecondaryNav.map((item) => {
                const active = activeTab === item.id;
                return (
                  <motion.button
                    key={item.id}
                    type="button"
                    whileTap={allowed ? { scale: 0.97 } : undefined}
                    onClick={() => {
                      setMoreModulesOpen(false);
                      if (item.id === 'settings') {
                        onOpenSettings();
                      } else {
                        onSelectTab(item.id);
                      }
                    }}
                    className={`text-start px-2.5 py-2.5 min-h-[44px] rounded-xl flex items-start gap-2.5 cursor-pointer transition-colors shrink-0 ${
                      active
                        ? 'bg-light-primary/12 dark:bg-dark-primary-container/25 text-light-primary dark:text-dark-primary font-bold'
                        : 'hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container'
                    }`}
                  >
                    <Icon name={item.icon} className="w-[18px] h-[18px] mt-0.5 text-light-tertiary dark:text-dark-tertiary shrink-0" aria-hidden="true" />
                    <div className="flex flex-col gap-0.5 min-w-0 flex-1">
                      <span className="text-[12px] font-bold leading-5 text-light-on-surface dark:text-dark-on-surface">
                        {item.label}
                      </span>
                      <span className="text-[10.5px] leading-4 text-light-on-surface-variant dark:text-dark-on-surface-variant">
                        {item.desc}
                      </span>
                    </div>
                  </motion.button>
                );
              })}
            </ViewportPopover>
          )}
        </div>

        {onOpenAi && (
          <motion.button
            type="button"
            data-spotlight="ai-fab-mobile"
            whileHover={allowed ? { scale: 1.06 } : undefined}
            whileTap={allowed ? { scale: 0.91 } : undefined}
            transition={BH_SPRING}
            onClick={() => {
              closeAllMenus();
              onOpenAi();
            }}
            aria-label="دستیار هوشمند"
            title="دستیار هوشمند"
            className="relative z-10 flex items-center justify-center w-9 h-9 sm:w-9.5 sm:h-9.5 rounded-full shrink-0 bg-gradient-to-br from-indigo-600 via-sky-600 to-teal-500 hover:brightness-110 text-white shadow-sm ring-1 ring-white/25 cursor-pointer"
          >
            <Icon name="auto_awesome" className="w-[16px] h-[16px]" aria-hidden="true" />
          </motion.button>
        )}
      </div>
    </motion.nav>
  );
};
