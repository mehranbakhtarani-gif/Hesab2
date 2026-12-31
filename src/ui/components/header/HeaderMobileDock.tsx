import React, { useLayoutEffect, useState } from 'react';
import { motion } from 'motion/react';
import { Icon } from '../Icon';
import { BH_SPRING, BH_TRANSITION_FAST, useMotionAllowed } from '../MotionPrimitives';
import { ViewportPopover } from '../ViewportPopover';
import { NavTab } from '../../../core/domain/types';
import Avatar from '@/components/ui/components-primitives-avatar';
import { warmAiChunks, warmTabChunk } from '../../prefetchRegistry';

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
  allowMorePopover?: boolean;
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
  allowMorePopover = true,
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
  const [pillRect, setPillRect] = useState<{ top: number; height: number }>({ top: 0, height: 46 });

  useLayoutEffect(() => {
    const activeKey = moreModulesOpen || isMobileMoreActive ? '__more__' : activeTab;
    const btn = mobileBtnRefs.current[activeKey];
    const track = mobileTrackRef.current;
    if (!btn || !track || !track.contains(btn)) return;
    let top = 0;
    let node: HTMLElement | null = btn;
    while (node && node !== track) {
      top += node.offsetTop;
      node = node.offsetParent as HTMLElement | null;
    }
    const h = Math.round(btn.offsetHeight);
    const t = Math.round(node === track ? top : btn.offsetTop);
    setPillRect((prev) => (prev.top === t && prev.height === h ? prev : { top: t, height: h }));
  }, [activeTab, isMobileMoreActive, moreModulesOpen, mobilePill.x, mobilePill.w, mobileBtnRefs, mobileTrackRef]);

  return (
    <>

      <div
        style={{
          bottom: 'calc(var(--bh-dock-bottom-gap, 12px) + env(safe-area-inset-bottom, 0px))',
        }}
        className="bh-dock-outer flex lg:hidden fixed left-1/2 -translate-x-1/2 w-[calc(100%-16px)] sm:w-fit z-[60] justify-center no-print transition-[bottom,max-width] duration-200 pointer-events-none"
      >
        {/* Subtle Ambient Glow Orbs Behind Dock (GPU-free radial gradients) */}
        <div
          aria-hidden="true"
          className="aura-section-glow aura-glow-indigo -bottom-4 right-2 w-56 h-16"
        />
        <div
          aria-hidden="true"
          className="aura-section-glow aura-glow-cyan -bottom-4 left-2 w-52 h-16"
        />

        <motion.nav
          aria-label="منوی موبایل و تبلت بیلیون حساب"
          initial={allowed ? { opacity: 0, y: 16 } : false}
          animate={{ opacity: 1, y: 0 }}
          transition={allowed ? BH_SPRING : { duration: 0 }}
          className="relative z-10 pointer-events-auto bh-bottom-dock mobile-glass-dock p-1.5 rounded-full flex items-center justify-between w-fit max-w-full overflow-visible"
        >
          <div className="flex items-center gap-1 min-w-0 w-full justify-between">
            <div
              ref={mobileTrackRef}
              role="tablist"
              aria-label="مسیرهای اصلی موبایل"
              style={{ gap: 'var(--bh-nav-gap, 2px)' }}
              className="relative flex items-center flex-1 min-w-0 justify-between px-0.5 overflow-visible"
            >
              <span
                aria-hidden="true"
                className="dock-glass-pill"
                style={{
                  left: 0,
                  top: `${pillRect.top}px`,
                  width: `${mobilePill.w}px`,
                  height: `${pillRect.height}px`,
                  transform: `translate3d(${mobilePill.x}px, 0, 0)`,
                  opacity: mobilePill.visible ? 1 : 0,
                }}
              />

              {visibleMobileDockNav.map((tab) => {
                const active = activeTab === tab.id && !moreModulesOpen;
                return (
                  <motion.button
                    key={tab.id}
                    ref={(el) => {
                      mobileBtnRefs.current[tab.id] = el;
                    }}
                    whileTap={allowed ? { scale: 0.94 } : undefined}
                    transition={BH_TRANSITION_FAST}
                    role="tab"
                    type="button"
                    aria-selected={active}
                    title={tab.label}
                    onPointerEnter={() => warmTabChunk(tab.id)}
                    onTouchStart={() => warmTabChunk(tab.id)}
                    onFocus={() => warmTabChunk(tab.id)}
                    onClick={() => onSelectTab(tab.id)}
                    className={`dock-nav-item relative z-10 flex flex-col items-center justify-center gap-[3px] rounded-full cursor-pointer outline-none focus:outline-none focus-visible:ring-2 focus-visible:ring-[#6760FD]/60 min-h-[48px] min-w-0 flex-1 px-1 py-1.5 overflow-hidden ${
                      active
                        ? 'is-active font-bold text-[var(--aura-text-primary)]'
                        : 'text-[var(--aura-text-secondary)] hover:text-[var(--aura-text-primary)]'
                    }`}
                  >
                    <Icon
                      name={tab.icon}
                      className="w-[18px] h-[18px] shrink-0"
                      aria-hidden="true"
                    />
                    <span className="bh-dock-label text-[9px] sm:text-[10px] font-semibold leading-[1.3] max-w-full truncate px-0.5">
                      {tab.label}
                    </span>
                  </motion.button>
                );
              })}

              <span
                className="w-px h-5 bg-[var(--aura-divider)] shrink-0 mx-0.5"
                aria-hidden="true"
              />

              {/* Secondary Modules Dropdown inside track so the exact same sliding glass pill moves onto it */}
              <div className="relative z-10 flex-1 min-w-0 flex" ref={mobileMoreRef}>
                <motion.button
                  ref={(el) => {
                    mobileBtnRefs.current['__more__'] = el;
                  }}
                  type="button"
                  whileTap={allowed ? { scale: 0.94 } : undefined}
                  transition={BH_TRANSITION_FAST}
                  onClick={(e) => {
                    e.stopPropagation();
                    onPrepareMoreToggle();
                    setMoreModulesOpen((v) => !v);
                  }}
                  role="tab"
                  aria-selected={isMobileMoreActive || moreModulesOpen}
                  aria-expanded={moreModulesOpen}
                  aria-label="سایر ماژول‌ها"
                  className={`dock-nav-item w-full flex flex-col items-center justify-center gap-[3px] rounded-full cursor-pointer outline-none focus:outline-none focus-visible:ring-2 focus-visible:ring-[#6760FD]/60 min-h-[48px] min-w-0 px-1 py-1.5 overflow-hidden ${
                    isMobileMoreActive || moreModulesOpen
                      ? 'is-active font-bold text-[var(--aura-text-primary)]'
                      : 'text-[var(--aura-text-secondary)] hover:text-[var(--aura-text-primary)]'
                  }`}
                >
                  <Icon
                    name="apps"
                    className="w-[18px] h-[18px] shrink-0"
                    aria-hidden="true"
                  />
                  <span className="bh-dock-label text-[9px] sm:text-[10px] font-semibold leading-[1.3] max-w-full truncate px-0.5">
                    سایر
                  </span>
                </motion.button>

                {moreModulesOpen && allowMorePopover && (
                  <ViewportPopover
                    preferredAlign="center"
                    placement="top"
                    gap={12}
                    closeOutsideRef={mobileMoreRef}
                    onClose={() => setMoreModulesOpen(false)}
                    ariaLabel="سایر ماژول‌ها"
                    className="w-[320px] max-w-[calc(100vw-1rem)] max-h-[68dvh] overflow-y-auto rounded-[1.5rem] glass-panel-strong border border-[var(--aura-popover-border)] shadow-2xl p-0 flex flex-col"
                  >
                    <div className="sticky top-0 z-10 px-3.5 py-2.5 bg-[var(--aura-popover-bg)]/95 backdrop-blur-xl flex items-center justify-between gap-2 text-[11px] font-bold text-[var(--aura-text-muted)] border-b border-[var(--aura-divider)] shrink-0">
                      <span className="truncate">{showAllModules ? 'همه ماژول‌ها' : 'ماژول‌های نقش'}</span>
                      {onToggleShowAllModules && (
                        <button
                          type="button"
                          onClick={onToggleShowAllModules}
                          className="text-[var(--aura-text-accent)] hover:underline cursor-pointer shrink-0 whitespace-nowrap"
                        >
                          {showAllModules ? 'نمای متمرکز' : 'نمایش همه'}
                        </button>
                      )}
                    </div>
                    <div className="p-2.5 flex flex-col gap-1.5">
                      {overflowMobilePrimaryNav.length > 0 && (
                        <div className="flex flex-col gap-1 pb-2 mb-1 border-b border-[var(--aura-divider)] shrink-0">
                          <div className="px-2 pt-0.5 text-[10.5px] font-bold text-[var(--aura-text-muted)] shrink-0">
                            سایر بخش‌های اصلی
                          </div>
                          {overflowMobilePrimaryNav.map((item) => {
                            const active = activeTab === item.id;
                            return (
                              <motion.button
                                key={item.id}
                                type="button"
                                whileTap={allowed ? { scale: 0.97 } : undefined}
                                onPointerEnter={() => warmTabChunk(item.id)}
                                onTouchStart={() => warmTabChunk(item.id)}
                                onClick={() => {
                                  setMoreModulesOpen(false);
                                  onSelectTab(item.id);
                                }}
                                className={`text-start px-2.5 py-2 min-h-[42px] rounded-xl flex items-center gap-2.5 cursor-pointer transition-colors shrink-0 ${
                                  active
                                    ? 'bg-[#6760FD]/15 text-[var(--aura-text-accent)] font-bold'
                                    : 'hover:bg-[var(--aura-surface-hover)] text-[var(--aura-text-primary)]'
                                }`}
                              >
                                <Icon name={item.icon} className="w-[18px] h-[18px] text-[var(--aura-text-accent)] shrink-0" aria-hidden="true" />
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
                            onPointerEnter={() => warmTabChunk(item.id)}
                            onTouchStart={() => warmTabChunk(item.id)}
                            onClick={() => {
                              setMoreModulesOpen(false);
                              if (item.id === 'settings') {
                                onOpenSettings();
                              } else {
                                onSelectTab(item.id);
                              }
                            }}
                            className={`text-start px-2.5 py-2 min-h-[44px] rounded-xl flex items-center gap-2.5 cursor-pointer transition-colors shrink-0 ${
                              active
                                ? 'bg-[#6760FD]/15 text-[var(--aura-text-accent)] font-bold'
                                : 'hover:bg-[var(--aura-surface-hover)]'
                            }`}
                          >
                            <span className="w-8 h-8 rounded-lg bg-[var(--aura-surface-subtle)] flex items-center justify-center shrink-0">
                              <Icon name={item.icon} className="w-[17px] h-[17px] text-[#4CB8DA]" aria-hidden="true" />
                            </span>
                            <div className="flex flex-col gap-0.5 min-w-0 flex-1">
                              <span className="text-[12px] font-bold leading-5 text-[var(--aura-text-primary)]">
                                {item.label}
                              </span>
                              <span className="text-[10.5px] leading-4 text-[var(--aura-text-muted)] line-clamp-2">
                                {item.desc}
                              </span>
                            </div>
                          </motion.button>
                        );
                      })}
                    </div>
                  </ViewportPopover>
                )}
              </div>
            </div>

          {onOpenAi && (
            <motion.button
              type="button"
              data-spotlight="ai-fab-mobile"
              whileHover={allowed ? { scale: 1.06 } : undefined}
              whileTap={allowed ? { scale: 0.91 } : undefined}
              transition={BH_SPRING}
              onPointerEnter={warmAiChunks}
              onTouchStart={warmAiChunks}
              onFocus={warmAiChunks}
              onClick={() => {
                closeAllMenus();
                onOpenAi();
              }}
              aria-label="دستیار هوشمند"
              title="دستیار هوشمند"
              className="relative z-10 flex items-center justify-center w-11 h-11 rounded-full shrink-0 cursor-pointer"
            >
              <Avatar size="sm" color="indigo" shape="circle" interactive={false} decorative className="size-8" />
            </motion.button>
          )}
        </div>
        </motion.nav>
      </div>
    </>
  );
};
