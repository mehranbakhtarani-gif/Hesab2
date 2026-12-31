import { Icon } from './Icon';
import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { motion } from 'motion/react';
import { CompanyRegistryEntry, CurrencyUnit, NavTab, NotificationItem, TableDensity, ThemeMode, TopBarPreferences, UserRole } from '../../core/domain/types';
import { toPersianDigits, USER_ROLE_LABELS } from '../../core/domain/accountingData';
import { isTabAllowedForRole, PRIMARY_NAV_ITEMS, SECONDARY_NAV_ITEMS } from '../../core/services/enterpriseEngines';
import { ViewportPopover } from './ViewportPopover';
import { useSyncEngine } from '../../hooks/useSyncEngine';
import { getSyncDeviceInfo, SYNC_DEVICES } from '../../core/sync/types';
import {
  EncryptedBackupMeta,
  getLastEncryptedBackupMeta,
} from '../../core/storage/localStorage';
import { PWAInstallButton } from './PWAInstallButton';
import { HeaderMobileDock } from './header/HeaderMobileDock';
import { BH_TRANSITION_FAST, useMotionAllowed } from './MotionPrimitives';
import { SmartHoverCoach } from './SmartHoverCoach';
import Avatar from '@/components/ui/components-primitives-avatar';
import {
  applyMotionLevelAttribute,
  loadUiLayoutPrefs,
  resolveScopedUiOption,
  resolveScopedUiValue,
  saveUiLayoutPrefs,
  UI_LAYOUT_CHANGED_EVENT,
  type DeviceTargetScope,
  type HeaderActionId,
  type UiLayoutPreferences,
} from '../../core/storage/uiLayoutPrefs';
import { warmAiChunks, warmTabChunk } from '../prefetchRegistry';

interface HeaderBarProps {
  activeTab: NavTab;
  onSelectTab: (tab: NavTab) => void;
  themeMode: ThemeMode;
  onCycleThemeMode: () => void;
  onChangeThemeMode?: (mode: ThemeMode) => void;
  role: UserRole;
  onChangeRole: (role: UserRole) => void;
  operatorName: string;
  operatorPhotoUrl?: string;
  fiscalYear: string;
  companyName: string;
  currencyUnit: CurrencyUnit;
  onToggleCurrencyUnit: () => void;
  tableDensity: TableDensity;
  onToggleTableDensity: () => void;
  privacyBlur: boolean;
  onTogglePrivacyBlur: () => void;
  audioEnabled?: boolean;
  onToggleAudio?: () => void;
  topBarPrefs?: TopBarPreferences;
  compactHeaderNav?: boolean;
  showAllModules?: boolean;
  onToggleShowAllModules?: () => void;
  pendingOfflineCount?: number;
  notifications: NotificationItem[];
  onMarkAllRead: () => void;
  onOpenQuickSearch: () => void;
  onOpenActionPalette?: () => void;
  onOpenOfflineGuide?: () => void;
  onOpenOfflineQueue?: () => void;
  companies?: CompanyRegistryEntry[];
  activeCompanyId?: string;
  onSwitchOrCreateCompany?: (input: { companyId?: string; companyName: string; fiscalYear: string }) => Promise<void> | void;
  onOpenSettings: () => void;
  onOpenAuditLog: () => void;
  onOpenCalculator: () => void;
  onOpenTimeMachine: () => void;
  onOpenSystemHealth: () => void;
  onOpenShortcutHelp: () => void;
  onOpenOnboarding: () => void;
  onOpenMobileQuickEntry: () => void;
  onLockSession: () => void;
  onOpenAi?: () => void;
  onOpenSyncSettings?: () => void;
  onOpenEncryptedBackup?: () => void;
  navLayoutMode?: 'topbar' | 'rail';
  onToggleNavLayoutMode?: () => void;
  fullWidthMode?: boolean;
  onToggleFullWidthMode?: () => void;
  fontScale?: 'sm' | 'md' | 'lg';
  onChangeFontScale?: (s: 'sm' | 'md' | 'lg') => void;
  highContrast?: boolean;
  onToggleHighContrast?: () => void;
  cloudSyncStatus?: 'idle' | 'syncing' | 'synced' | 'offline' | 'conflict' | 'error';
  cloudConflictCount?: number;
  onOpenCloudSync?: () => void;
  onOpenCustomizeStudio?: () => void;
}

const THEME_LABELS: Record<ThemeMode, string> = {
  light: 'روز',
  dark: 'شب',
  aura: 'اورا',
};

const THEME_ICONS: Record<ThemeMode, string> = {
  light: 'light_mode',
  dark: 'dark_mode',
  aura: 'twilight_mode',
};

export const HeaderBar: React.FC<HeaderBarProps> = ({
  activeTab,
  onSelectTab,
  themeMode,
  onCycleThemeMode,
  onChangeThemeMode,
  role,
  onChangeRole,
  operatorName,
  operatorPhotoUrl,
  fiscalYear,
  companyName,
  currencyUnit,
  onToggleCurrencyUnit,
  tableDensity,
  onToggleTableDensity,
  privacyBlur,
  onTogglePrivacyBlur,
  audioEnabled = true,
  onToggleAudio,
  topBarPrefs,
  compactHeaderNav = false,
  showAllModules = false,
  onToggleShowAllModules,
  pendingOfflineCount = 0,
  notifications,
  onMarkAllRead,
  onOpenQuickSearch,
  onOpenActionPalette,
  onOpenOfflineGuide,
  onOpenOfflineQueue,
  companies = [],
  activeCompanyId,
  onSwitchOrCreateCompany,
  onOpenSettings,
  onOpenAuditLog,
  onOpenCalculator,
  onOpenTimeMachine,
  onOpenSystemHealth,
  onOpenShortcutHelp,
  onOpenOnboarding,
  onOpenMobileQuickEntry,
  onLockSession,
  onOpenAi,
  onOpenSyncSettings,
  onOpenEncryptedBackup,
  navLayoutMode = 'topbar',
  onToggleNavLayoutMode,
  fullWidthMode = false,
  onToggleFullWidthMode,
  fontScale = 'md',
  onChangeFontScale,
  highContrast = false,
  onToggleHighContrast,
  cloudSyncStatus = 'idle',
  cloudConflictCount = 0,
  onOpenCloudSync,
  onOpenCustomizeStudio,
}) => {
  const [notifOpen, setNotifOpen] = useState(false);
  const [roleOpen, setRoleOpen] = useState(false);
  const [desktopMoreOpen, setDesktopMoreOpen] = useState(false);
  const [mobileMoreOpen, setMobileMoreOpen] = useState(false);
  const [companyMenuOpen, setCompanyMenuOpen] = useState(false);
  const [newCoNameDraft, setNewCoNameDraft] = useState('');
  const [newCoFyDraft, setNewCoFyDraft] = useState('1405');
  const [toolsOpen, setToolsOpen] = useState(false);
  const [nowClock, setNowClock] = useState('');
  const allowed = useMotionAllowed();

  const notifRef = useRef<HTMLDivElement>(null);
  const roleRef = useRef<HTMLDivElement>(null);
  const desktopMoreRef = useRef<HTMLDivElement>(null);
  const mobileMoreRef = useRef<HTMLDivElement>(null);
  const companyPickerRef = useRef<HTMLDivElement>(null);
  const toolsRef = useRef<HTMLDivElement>(null);

  // Smooth Sliding Pill Indicator refs & measurements (Desktop/Tablet + Mobile)
  const desktopTrackRef = useRef<HTMLDivElement>(null);
  const desktopBtnRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const [desktopPill, setDesktopPill] = useState<{ x: number; w: number; visible: boolean }>({ x: 0, w: 0, visible: false });

  const mobileTrackRef = useRef<HTMLDivElement>(null);
  const mobileBtnRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const [mobilePill, setMobilePill] = useState<{ x: number; w: number; visible: boolean }>({ x: 0, w: 0, visible: false });
  const { snapshot: syncSnapshot, selectDevice, checkAndSyncLive, syncWithSupabase } = useSyncEngine();
  const [liveProbeBusy, setLiveProbeBusy] = useState(false);
  const [encryptedBackupMeta, setEncryptedBackupMeta] = useState<EncryptedBackupMeta | null>(() =>
    getLastEncryptedBackupMeta()
  );
  const [isMobileViewport, setIsMobileViewport] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.matchMedia('(max-width: 767px)').matches : false
  );
  const [isDesktopLg, setIsDesktopLg] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.matchMedia('(min-width: 1024px)').matches : true
  );

  useEffect(() => {
    const onEncryptedUpdated = () => setEncryptedBackupMeta(getLastEncryptedBackupMeta());
    window.addEventListener('bh-encrypted-backup-updated', onEncryptedUpdated);
    return () => window.removeEventListener('bh-encrypted-backup-updated', onEncryptedUpdated);
  }, []);

  const encryptedBackupMs = encryptedBackupMeta?.exportedAtIso
    ? Date.parse(encryptedBackupMeta.exportedAtIso)
    : NaN;
  const daysSinceEncryptedBackup = Number.isFinite(encryptedBackupMs)
    ? Math.max(0, Math.floor((Date.now() - encryptedBackupMs) / 86_400_000))
    : null;
  const isEncryptedBackupStale =
    encryptedBackupMeta !== null && daysSinceEncryptedBackup !== null && daysSinceEncryptedBackup >= 7;
  const isEncryptedBackupWarning =
    Boolean(onOpenEncryptedBackup) && (encryptedBackupMeta === null || isEncryptedBackupStale);

  const [uiLayout, setUiLayout] = useState<UiLayoutPreferences>(() => {
    const prefs = loadUiLayoutPrefs();
    applyMotionLevelAttribute(prefs.motionLevel);
    return prefs;
  });
  useEffect(() => {
    const syncLayout = () => {
      const prefs = loadUiLayoutPrefs();
      applyMotionLevelAttribute(prefs.motionLevel);
      setUiLayout(prefs);
    };
    window.addEventListener(UI_LAYOUT_CHANGED_EVENT, syncLayout);
    return () => window.removeEventListener(UI_LAYOUT_CHANGED_EVENT, syncLayout);
  }, []);

  const [isHeaderScrolled, setIsHeaderScrolled] = useState(false);
  useEffect(() => {
    const onScroll = () => setIsHeaderScrolled(window.scrollY > 12);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia('(max-width: 767px)');
    const mqLg = window.matchMedia('(min-width: 1024px)');
    const onChange = (e: MediaQueryListEvent) => setIsMobileViewport(e.matches);
    const onLgChange = (e: MediaQueryListEvent) => setIsDesktopLg(e.matches);
    setIsMobileViewport(mq.matches);
    setIsDesktopLg(mqLg.matches);
    mq.addEventListener('change', onChange);
    mqLg.addEventListener('change', onLgChange);
    return () => {
      mq.removeEventListener('change', onChange);
      mqLg.removeEventListener('change', onLgChange);
    };
  }, []);

  const activeDeviceScope: DeviceTargetScope = isMobileViewport
    ? 'mobile'
    : isDesktopLg
    ? 'desktop'
    : 'tablet';
  const resolvedShowHeaderBrandTitle = resolveScopedUiOption(
    uiLayout,
    activeDeviceScope,
    'showHeaderBrandTitle'
  );
  const resolvedShowBrandSubtitle = resolveScopedUiOption(
    uiLayout,
    activeDeviceScope,
    'showBrandSubtitle'
  );
  const resolvedShowCompanyBadge = resolveScopedUiOption(
    uiLayout,
    activeDeviceScope,
    'showCompanyBadge'
  );
  const resolvedShowHeaderNav = resolveScopedUiOption(
    uiLayout,
    activeDeviceScope,
    'showHeaderNav'
  );
  const resolvedCompactHeaderTabs = resolveScopedUiOption(
    uiLayout,
    activeDeviceScope,
    'compactHeaderTabs'
  );
  const resolvedNavSize = resolveScopedUiOption(uiLayout, activeDeviceScope, 'navSize');
  const resolvedNavItemGapPx = resolveScopedUiValue(uiLayout, activeDeviceScope, 'navItemGapPx');
  const resolvedHeaderHeightPx = resolveScopedUiValue(
    uiLayout,
    activeDeviceScope,
    'headerHeightPx'
  );
  const resolvedDockShowLabels = resolveScopedUiOption(
    uiLayout,
    activeDeviceScope,
    'dockShowLabels'
  );
  const resolvedDockWidthPct = resolveScopedUiValue(uiLayout, activeDeviceScope, 'dockWidthPct');
  const resolvedDockHeightPx = resolveScopedUiValue(uiLayout, activeDeviceScope, 'dockHeightPx');
  const resolvedDockAlign = resolveScopedUiOption(uiLayout, activeDeviceScope, 'dockAlign');

  const formatLiveTimeFa = (iso: string | null) => {
    if (!iso) return 'هم‌اکنون';
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return 'هم‌اکنون';
    return toPersianDigits(
      d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', second: '2-digit' })
    );
  };

  const activeSyncDevice = syncSnapshot.deviceId ? getSyncDeviceInfo(syncSnapshot.deviceId) : null;
  const supaActive = syncSnapshot.modes.supabaseEnabled && syncSnapshot.supabase.configured;
  const supaOnline = supaActive && syncSnapshot.supabase.status === 'online';
  const supaSyncing = supaActive && syncSnapshot.supabase.status === 'syncing';
  const supaError = supaActive && syncSnapshot.supabase.status === 'error';
  const p2pEnabled = syncSnapshot.modes.p2pEnabled;
  const p2pOnline = p2pEnabled && syncSnapshot.p2p.status === 'online';
  const p2pSyncing = p2pEnabled && syncSnapshot.p2p.status === 'syncing';
  const localLive = syncSnapshot.indexedDbReady;

  const syncDotClass =
    supaSyncing || p2pSyncing || liveProbeBusy
      ? 'bg-sky-500 animate-pulse'
      : supaOnline || p2pOnline
      ? 'bg-emerald-500 live-dot-success'
      : supaError
      ? 'bg-rose-500'
      : !syncSnapshot.isNavigatorOnline
      ? 'bg-amber-500'
      : localLive
      ? 'bg-emerald-500 live-dot-success'
      : 'bg-slate-400';

  const supaLatencyLabel =
    typeof syncSnapshot.supabase.latencyMs === 'number'
      ? `${toPersianDigits(syncSnapshot.supabase.latencyMs)}ms`
      : null;

  const activeSyncBadgeLabel = supaSyncing || liveProbeBusy
    ? 'در حال همگام‌سازی...'
    : p2pSyncing
    ? 'P2P...'
    : supaOnline && p2pEnabled
    ? `Supabase · P2P${supaLatencyLabel ? ` (${supaLatencyLabel})` : ''}`
    : supaOnline
    ? `Supabase${supaLatencyLabel ? ` · ${supaLatencyLabel}` : ' زنده'}`
    : p2pOnline
    ? 'P2P متصل'
    : supaError
    ? 'خطای Supabase'
    : !syncSnapshot.isNavigatorOnline
    ? 'آفلاین (ذخیره محلی)'
    : !syncSnapshot.supabase.configured
    ? p2pEnabled
      ? 'محلی زنده · P2P'
      : 'پایگاه محلی زنده'
    : p2pEnabled
    ? 'P2P آماده · محلی'
    : 'پایگاه محلی زنده';

  const activeDeviceShortLabel = activeSyncDevice ? activeSyncDevice.labelFa : 'انتخاب دستگاه';

  const closeAllMenus = () => {
    setNotifOpen(false);
    setRoleOpen(false);
    setDesktopMoreOpen(false);
    setMobileMoreOpen(false);
    setCompanyMenuOpen(false);
    setToolsOpen(false);
  };

  const unreadCount = notifications.filter((n) => !n.read).length;
  const orderedPrimarySource = uiLayout.navOrder
    .map((id) => PRIMARY_NAV_ITEMS.find((t) => t.id === id))
    .filter((t): t is (typeof PRIMARY_NAV_ITEMS)[number] => Boolean(t));
  for (const item of PRIMARY_NAV_ITEMS) {
    if (!orderedPrimarySource.some((x) => x.id === item.id)) {
      orderedPrimarySource.push(item);
    }
  }
  const resolveTabIcon = useCallback(
    (tabId: NavTab | 'settings', fallbackIcon: string) =>
      tabId !== 'settings' && uiLayout.navTabIcons?.[tabId] ? uiLayout.navTabIcons[tabId]! : fallbackIcon,
    [uiLayout.navTabIcons]
  );
  const visiblePrimaryNav = orderedPrimarySource
    .filter(
      (tab) =>
        isTabAllowedForRole(tab.id, role, showAllModules) &&
        (tab.id === 'overview' || !uiLayout.hiddenNavTabs.includes(tab.id))
    )
    .map((tab) => ({ ...tab, icon: resolveTabIcon(tab.id, tab.icon) }));
  const visibleSecondaryNav = SECONDARY_NAV_ITEMS.filter((item) =>
    isTabAllowedForRole(item.id, role, showAllModules)
  ).map((item) => ({ ...item, icon: resolveTabIcon(item.id, item.icon) }));
  const isSecondaryActive = visibleSecondaryNav.some((s) => s.id === activeTab);
  const MOBILE_CORE_TABS: NavTab[] = uiLayout.mobileDockTabs;
  const visibleMobileDockNav = (isMobileViewport
    ? orderedPrimarySource.filter(
        (tab) =>
          isTabAllowedForRole(tab.id, role, showAllModules) &&
          MOBILE_CORE_TABS.includes(tab.id)
      )
    : visiblePrimaryNav
  ).map((tab) => ({ ...tab, icon: resolveTabIcon(tab.id, tab.icon) }));
  const overflowMobilePrimaryNav = (isMobileViewport
    ? orderedPrimarySource.filter(
        (tab) =>
          isTabAllowedForRole(tab.id, role, showAllModules) &&
          !MOBILE_CORE_TABS.includes(tab.id)
      )
    : []
  ).map((tab) => ({ ...tab, icon: resolveTabIcon(tab.id, tab.icon) }));
  const isMobileMoreActive =
    isSecondaryActive || overflowMobilePrimaryNav.some((tab) => tab.id === activeTab);
  const showClock = topBarPrefs?.showClock !== false;
  const showAudioToggle = topBarPrefs?.showAudioToggle !== false;
  const showCurrencyToggle = topBarPrefs?.showCurrencyToggle !== false;
  const showQuickSearch = topBarPrefs?.showQuickSearch !== false;

  useEffect(() => {
    if (!showClock || !toolsOpen) return;
    const updateClock = () => {
      const d = new Date();
      const hh = String(d.getHours()).padStart(2, '0');
      const mm = String(d.getMinutes()).padStart(2, '0');
      const ss = String(d.getSeconds()).padStart(2, '0');
      setNowClock(toPersianDigits(`${hh}:${mm}:${ss}`));
    };
    updateClock();
    const timer = window.setInterval(updateClock, 1000);
    return () => window.clearInterval(timer);
  }, [showClock, toolsOpen]);

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      const target = e.target as Node;
      if ((target as Element)?.closest?.('[data-bh-popover="true"]')) return;
      if (notifRef.current && !notifRef.current.contains(target)) setNotifOpen(false);
      if (roleRef.current && !roleRef.current.contains(target)) setRoleOpen(false);
      if (desktopMoreRef.current && !desktopMoreRef.current.contains(target)) setDesktopMoreOpen(false);
      if (mobileMoreRef.current && !mobileMoreRef.current.contains(target)) setMobileMoreOpen(false);
      if (companyPickerRef.current && !companyPickerRef.current.contains(target)) setCompanyMenuOpen(false);
      if (toolsRef.current && !toolsRef.current.contains(target)) setToolsOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        closeAllMenus();
      }
    };
    document.addEventListener('click', onDocClick);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('click', onDocClick);
      document.removeEventListener('keydown', onKey);
    };
  }, []);

  const activeNavKey = isSecondaryActive ? '__more__' : activeTab;
  const activeMobileNavKey = mobileMoreOpen || isMobileMoreActive ? '__more__' : activeTab;

  const measureSlidingPills = useCallback(() => {
    const dTrack = desktopTrackRef.current;
    const dBtn = desktopBtnRefs.current[activeNavKey];
    if (dTrack && dBtn && dTrack.offsetParent !== null && dTrack.contains(dBtn)) {
      const tr = dTrack.getBoundingClientRect();
      const br = dBtn.getBoundingClientRect();
      const nx = br.left - tr.left;
      const nw = br.width;
      const nVis = nw > 0;
      setDesktopPill((p) =>
        p.visible === nVis && Math.abs(p.x - nx) < 0.5 && Math.abs(p.w - nw) < 0.5
          ? p
          : { x: nx, w: nw, visible: nVis }
      );
    } else {
      setDesktopPill((p) => (p.visible ? { ...p, visible: false } : p));
    }

    const mTrack = mobileTrackRef.current;
    const mBtn = mobileBtnRefs.current[activeMobileNavKey];
    if (mTrack && mBtn && mTrack.offsetParent !== null && mTrack.contains(mBtn)) {
      let nx = 0;
      let node: HTMLElement | null = mBtn;
      while (node && node !== mTrack) {
        nx += node.offsetLeft;
        node = node.offsetParent as HTMLElement | null;
      }
      let nw: number;
      if (node === mTrack) {
        nw = mBtn.offsetWidth;
      } else {
        const tr = mTrack.getBoundingClientRect();
        const br = mBtn.getBoundingClientRect();
        nx = br.left - tr.left;
        nw = br.width;
      }
      const nVis = nw > 0;
      setMobilePill((p) =>
        p.visible === nVis && Math.abs(p.x - nx) < 0.5 && Math.abs(p.w - nw) < 0.5
          ? p
          : { x: nx, w: nw, visible: nVis }
      );
    } else {
      setMobilePill((p) => (p.visible ? { ...p, visible: false } : p));
    }
  }, [activeNavKey, activeMobileNavKey]);

  useLayoutEffect(() => {
    measureSlidingPills();
    const raf1 = window.requestAnimationFrame(measureSlidingPills);
    const raf2 = window.requestAnimationFrame(() => window.requestAnimationFrame(measureSlidingPills));
    return () => {
      window.cancelAnimationFrame(raf1);
      window.cancelAnimationFrame(raf2);
    };
  }, [
    measureSlidingPills,
    visiblePrimaryNav.length,
    visibleMobileDockNav.length,
    compactHeaderNav,
    navLayoutMode,
    fullWidthMode,
    fontScale,
    isMobileViewport,
    activeDeviceScope,
    resolvedNavItemGapPx,
    resolvedNavSize,
    resolvedHeaderHeightPx,
    resolvedCompactHeaderTabs,
    resolvedShowHeaderNav,
    resolvedShowHeaderBrandTitle,
    uiLayout.headerActions.length,
    resolvedDockShowLabels,
    resolvedDockWidthPct,
    resolvedDockHeightPx,
    resolvedDockAlign,
    uiLayout.mobileDockTabs.join(','),
  ]);

  useEffect(() => {
    let rafId = 0;
    const scheduleMeasure = () => {
      if (rafId) return;
      rafId = window.requestAnimationFrame(() => {
        rafId = 0;
        measureSlidingPills();
      });
    };
    window.addEventListener('resize', scheduleMeasure, { passive: true });
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(scheduleMeasure) : null;
    if (ro) {
      if (desktopTrackRef.current) ro.observe(desktopTrackRef.current);
      if (mobileTrackRef.current) ro.observe(mobileTrackRef.current);
      Object.values(desktopBtnRefs.current).forEach((el) => {
        if (el) ro.observe(el);
      });
      Object.values(mobileBtnRefs.current).forEach((el) => {
        if (el) ro.observe(el);
      });
    }
    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      window.removeEventListener('resize', scheduleMeasure);
      ro?.disconnect();
    };
  }, [measureSlidingPills, visiblePrimaryNav.length, visibleMobileDockNav.length, isMobileViewport]);

  const hasToolsMenu = (uiLayout.headerActions ?? []).includes('tools_menu');

  return (
    <>
    <header
      data-full-width={fullWidthMode ? 'true' : 'false'}
      className={`bh-header-shell sticky top-0 ${
        notifOpen || roleOpen || desktopMoreOpen || mobileMoreOpen || companyMenuOpen || toolsOpen ? 'z-[72]' : 'z-[55]'
      } w-full no-print transition-[background-color,border-color,box-shadow] duration-200 ${
        isHeaderScrolled
          ? 'bg-[var(--aura-nav-pill-bg)]/78 backdrop-blur-md border-b border-[var(--aura-divider)] bh-header-scrolled'
          : 'bg-transparent border-b border-transparent'
      }`}
    >
      <div className={`flex flex-nowrap items-center justify-between gap-1.5 sm:gap-2 ${navLayoutMode === 'rail' ? 'px-2.5 sm:px-4 lg:px-1' : 'px-2.5 sm:px-4'} py-1.5 ${fullWidthMode ? 'max-w-none' : 'max-w-[var(--bh-header-max-w,1600px)]'} w-full mx-auto min-w-0`}>
      {/* Brand Mark + Sidebar Return Button (only in classic topbar mode) + Company/FiscalYear Quick Switcher */}
      <div className="order-1 flex items-center gap-1.5 shrink-0 min-w-0">
        {navLayoutMode === 'topbar' && onToggleNavLayoutMode && (
          <motion.button
            type="button"
            whileHover={allowed ? { scale: 1.05 } : undefined}
            whileTap={allowed ? { scale: 0.93 } : undefined}
            transition={BH_TRANSITION_FAST}
            onClick={onToggleNavLayoutMode}
            title="انتقال به نوار ناوبری کناری (سمت راست)"
            aria-label="انتقال به نوار ناوبری کناری (سمت راست)"
            className="hidden lg:inline-flex items-center gap-1.5 h-8 px-2.5 rounded-full nav-pill-elevated text-[var(--aura-text-secondary)] hover:text-[var(--aura-text-accent)] hover:border-[#6760FD]/45 text-[11px] font-bold cursor-pointer shrink-0 transition-colors"
          >
            <Icon name="view_sidebar" className="w-[15px] h-[15px]" aria-hidden="true" />
            <span className="hidden xl:inline">نوار بغل</span>
          </motion.button>
        )}
        <motion.button
          type="button"
          whileHover={allowed ? { y: -1 } : undefined}
          whileTap={allowed ? { scale: 0.97 } : undefined}
          transition={BH_TRANSITION_FAST}
          onClick={() => onSelectTab('overview')}
          title={companyName}
          className="nav-pill-elevated flex items-center gap-1.5 px-1.5 sm:px-2 py-0.5 min-w-0 max-w-[112px] sm:max-w-[200px] xl:max-w-none rounded-full cursor-pointer hover:border-[#6760FD]/45"
        >
          <div
            className={`brand-beacon w-7 h-7 text-white flex items-center justify-center shrink-0 transition-all duration-200 ${
              uiLayout.brandShape === 'square'
                ? 'rounded-sm'
                : uiLayout.brandShape === 'rounded'
                ? 'rounded-xl'
                : uiLayout.brandShape === 'pill'
                ? 'rounded-full w-9'
                : 'rounded-full'
            }`}
          >
            {uiLayout.brandIconName ? (
              <Icon name={uiLayout.brandIconName} className="w-3.5 h-3.5" aria-hidden="true" />
            ) : (
              <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                <path
                  d="M4 17L10 7L14 13L20 5"
                  stroke="currentColor"
                  strokeWidth="2.5"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
                <path d="M4 20H20" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
              </svg>
            )}
          </div>
          {resolvedShowHeaderBrandTitle !== false && (
            <div className="flex items-center gap-1.5 min-w-0 pe-0.5">
              <div className="flex flex-col leading-tight min-w-0 text-start">
                <span className="font-title text-[12px] font-black text-[var(--aura-text-primary)] leading-tight truncate">
                  بیلیون حساب
                </span>
                {resolvedShowBrandSubtitle && (
                  <span className="hidden sm:block text-[9px] font-semibold text-[var(--aura-text-muted)] leading-none truncate">
                    سال مالی {toPersianDigits(fiscalYear)}
                  </span>
                )}
              </div>
              {resolvedShowCompanyBadge && companyName && (
                <span className="hidden xl:inline-flex items-center px-1.5 py-0.5 rounded-full bg-[var(--aura-surface-subtle)] border border-[var(--aura-divider)] text-[9.5px] font-bold text-[var(--aura-text-secondary)] max-w-[110px] truncate shrink-0">
                  {companyName}
                </span>
              )}
            </div>
          )}
        </motion.button>

        {onSwitchOrCreateCompany && (
          <div className="relative shrink-0" ref={companyPickerRef}>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setNotifOpen(false);
                setRoleOpen(false);
                setDesktopMoreOpen(false);
                setMobileMoreOpen(false);
                setToolsOpen(false);
                setCompanyMenuOpen((v) => !v);
              }}
              aria-expanded={companyMenuOpen}
              title={`شرکت فعال: ${companyName} · سال مالی ${toPersianDigits(fiscalYear)}`}
              className={`inline-flex items-center gap-1 px-1.5 sm:px-2 h-8 rounded-full text-[10.5px] font-bold cursor-pointer transition-colors ${
                companyMenuOpen
                  ? 'bg-[#3525CD] text-white shadow-sm'
                  : 'nav-pill-elevated text-[var(--aura-text-secondary)] hover:text-[var(--aura-text-primary)]'
              }`}
            >
              <Icon name="domain" className="w-[14px] h-[14px] shrink-0" aria-hidden="true" />
              <span className={`${resolvedShowCompanyBadge ? 'hidden sm:inline xl:hidden' : 'hidden sm:inline'} max-w-[90px] truncate`}>{companyName}</span>
              <span className="px-1.5 py-0.5 rounded-full bg-[#6760FD]/15 text-[var(--aura-text-accent)] text-[9.5px] font-black tabular-nums">
                {toPersianDigits(fiscalYear)}
              </span>
            </button>

            {companyMenuOpen && (
              <ViewportPopover
                preferredAlign="start"
                gap={8}
                closeOutsideRef={companyPickerRef}
                onClose={() => setCompanyMenuOpen(false)}
                ariaLabel="انتخاب شرکت و سال مالی فعال"
                className="w-80 max-w-[calc(100vw-1rem)] max-h-[75dvh] overflow-y-auto rounded-[1.5rem] glass-panel-strong border border-[var(--aura-popover-border)] shadow-2xl p-3 flex flex-col gap-2.5 text-[11.5px]"
              >
                <div className="flex items-center justify-between border-b border-[var(--aura-divider)] pb-2">
                  <span className="font-bold text-[var(--aura-text-primary)]">شرکت و سال مالی فعال</span>
                  <span className="text-[10px] text-[var(--aura-text-muted)]">سال فعال: {toPersianDigits(fiscalYear)}</span>
                </div>

                {/* Fiscal Year Quick Switch */}
                <div className="space-y-1">
                  <div className="text-[10.5px] font-bold text-[var(--aura-text-muted)]">تغییر سریع سال مالی شرکت جاری</div>
                  <div className="grid grid-cols-4 gap-1">
                    {['1402', '1403', '1404', '1405'].map((fy) => {
                      const activeFy = fiscalYear === fy;
                      return (
                        <button
                          key={fy}
                          type="button"
                          onClick={() => {
                            setCompanyMenuOpen(false);
                            void onSwitchOrCreateCompany({
                              companyId: activeCompanyId,
                              companyName,
                              fiscalYear: fy,
                            });
                          }}
                          className={`py-1.5 rounded-xl font-bold cursor-pointer transition-colors ${
                            activeFy
                              ? 'bg-[#3525CD] text-white shadow-sm'
                              : 'bg-[var(--aura-surface-subtle)] hover:bg-[var(--aura-surface-hover)] text-[var(--aura-text-primary)]'
                          }`}
                        >
                          {toPersianDigits(fy)}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Switch Company */}
                {companies.length > 0 && (
                  <div className="space-y-1 pt-1 border-t border-[var(--aura-divider)]">
                    <div className="text-[10.5px] font-bold text-[var(--aura-text-muted)]">دفاتر شرکت‌های ثبت‌شده</div>
                    <div className="flex flex-col gap-1 max-h-36 overflow-y-auto">
                      {companies.map((c) => {
                        const isCur = c.id === activeCompanyId;
                        return (
                          <button
                            key={c.id}
                            type="button"
                            onClick={() => {
                              setCompanyMenuOpen(false);
                              void onSwitchOrCreateCompany({
                                companyId: c.id,
                                companyName: c.companyName,
                                fiscalYear: c.fiscalYear,
                              });
                            }}
                            className={`w-full text-right px-2.5 py-2 rounded-xl flex items-center justify-between gap-2 cursor-pointer transition-colors ${
                              isCur
                                ? 'bg-emerald-500/15 border border-emerald-500/35 text-emerald-700 dark:text-emerald-300 font-bold'
                                : 'bg-[var(--aura-surface-subtle)] hover:bg-[var(--aura-surface-hover)] text-[var(--aura-text-primary)]'
                            }`}
                          >
                            <span className="truncate">{c.companyName}</span>
                            <span className="text-[10px] tabular-nums shrink-0">سال {toPersianDigits(c.fiscalYear)}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* Quick Create New Company */}
                <div className="space-y-1.5 pt-2 border-t border-[var(--aura-divider)]">
                  <div className="text-[10.5px] font-bold text-[var(--aura-text-muted)]">افزودن دفتر شرکت جدید</div>
                  <div className="flex items-center gap-1.5">
                    <input
                      type="text"
                      autoComplete="off"
                      value={newCoNameDraft}
                      onChange={(e) => setNewCoNameDraft(e.target.value)}
                      placeholder="نام شرکت جدید..."
                      className="flex-1 min-w-0 px-2.5 py-1.5 rounded-xl bg-[var(--aura-surface-subtle)] border border-[var(--aura-divider)] text-[11px] text-[var(--aura-text-primary)]"
                    />
                    <select
                      value={newCoFyDraft}
                      onChange={(e) => setNewCoFyDraft(e.target.value)}
                      aria-label="سال مالی شرکت جدید"
                      className="w-20 px-1.5 py-1.5 rounded-xl bg-[var(--aura-surface-subtle)] border border-[var(--aura-divider)] text-[11px] text-[var(--aura-text-primary)]"
                    >
                      <option value="1403">۱۴۰۳</option>
                      <option value="1404">۱۴۰۴</option>
                      <option value="1405">۱۴۰۵</option>
                    </select>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      if (!newCoNameDraft.trim()) return;
                      const name = newCoNameDraft.trim();
                      setNewCoNameDraft('');
                      setCompanyMenuOpen(false);
                      void onSwitchOrCreateCompany({
                        companyName: name,
                        fiscalYear: newCoFyDraft,
                      });
                    }}
                    className="w-full py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-[11px] cursor-pointer"
                  >
                    + ایجاد و ورود به شرکت جدید
                  </button>
                </div>
              </ViewportPopover>
            )}
          </div>
        )}
      </div>

      {/* Desktop Inline Header Navigation Pill (Single-row aligned with zero overlap) */}
      <nav
        aria-label="منوی اصلی بیلیون حساب"
        className={
          navLayoutMode === 'rail' || resolvedShowHeaderNav === false
            ? 'hidden'
            : 'hidden lg:flex order-2 flex-1 min-w-0 justify-center px-0.5'
        }
      >
        <div className="inline-flex items-center gap-1 max-w-full min-w-0">
          <div
            role="tablist"
            aria-label="بخش‌های اصلی سامانه"
            className="nav-pill-elevated relative inline-flex items-center p-0.5 min-h-[34px] rounded-full max-w-full overflow-hidden min-w-0"
          >
            <div
              onScroll={measureSlidingPills}
              className="flex items-center overflow-x-auto no-scrollbar rounded-full min-w-0 max-w-full"
            >
              <div
                ref={desktopTrackRef}
                style={{ gap: 'var(--bh-nav-gap, 2px)' }}
                className="relative inline-flex items-center px-0.5 shrink-0"
              >
                {/* Single Persistent Sliding Pill Background */}
                <span
                  aria-hidden="true"
                  className="bh-sliding-pill"
                  style={{
                    width: `${desktopPill.w}px`,
                    transform: `translate3d(${desktopPill.x}px, 0, 0)`,
                    opacity: desktopPill.visible ? 1 : 0,
                  }}
                />

                {visiblePrimaryNav.map((tab) => {
                  const active = activeTab === tab.id;
                  const iconOnlyTabs = compactHeaderNav || resolvedCompactHeaderTabs;
                  return (
                    <motion.button
                      key={tab.id}
                      ref={(el) => {
                        desktopBtnRefs.current[tab.id] = el;
                      }}
                      whileTap={allowed ? { scale: 0.95 } : undefined}
                      transition={BH_TRANSITION_FAST}
                      role="tab"
                      type="button"
                      aria-selected={active}
                      title={tab.label}
                      onPointerEnter={() => warmTabChunk(tab.id)}
                      onFocus={() => warmTabChunk(tab.id)}
                      onClick={() => onSelectTab(tab.id)}
                      className={`relative z-10 inline-flex items-center gap-1 px-2 h-7 rounded-full text-[10.5px] font-bold whitespace-nowrap shrink-0 transition-colors duration-200 cursor-pointer ${
                        active
                          ? 'text-[var(--aura-rail-active-fg)]'
                          : 'text-[var(--aura-text-secondary)] hover:text-[var(--aura-text-primary)]'
                      }`}
                    >
                      <Icon name={tab.icon} className="w-[14px] h-[14px]" aria-hidden="true" />
                      {(!iconOnlyTabs || active) && <span>{tab.label}</span>}
                    </motion.button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Standalone Compact Secondary Modules Pill */}
          <div className="relative z-10 shrink-0" ref={desktopMoreRef}>
            <motion.button
              ref={(el) => {
                desktopBtnRefs.current['__more__'] = el;
              }}
              type="button"
              whileHover={allowed ? { y: -1 } : undefined}
              whileTap={allowed ? { scale: 0.96 } : undefined}
              transition={BH_TRANSITION_FAST}
              onClick={(e) => {
                e.stopPropagation();
                setNotifOpen(false);
                setRoleOpen(false);
                setToolsOpen(false);
                setMobileMoreOpen(false);
                setCompanyMenuOpen(false);
                setDesktopMoreOpen((v) => !v);
              }}
              aria-expanded={desktopMoreOpen}
              className={`inline-flex items-center gap-1 px-2.5 min-h-[34px] rounded-full text-[10.5px] font-bold whitespace-nowrap transition-all duration-200 cursor-pointer ${
                isSecondaryActive || desktopMoreOpen
                  ? 'bg-[var(--aura-rail-active-bg)] text-[var(--aura-rail-active-fg)] shadow-sm'
                  : 'nav-pill-elevated text-[var(--aura-text-secondary)] hover:text-[var(--aura-text-primary)]'
              }`}
            >
              <Icon name="apps" className="w-[14px] h-[14px]" aria-hidden="true" />
              <span>سایر</span>
              <motion.span
                animate={{ rotate: desktopMoreOpen ? 180 : 0 }}
                transition={BH_TRANSITION_FAST}
                className="inline-flex items-center"
              >
                <Icon name="expand_more" className="w-[13px] h-[13px]" aria-hidden="true" />
              </motion.span>
            </motion.button>

            {desktopMoreOpen && isDesktopLg && (() => {
              const groups = [
                { title: 'مالی، کدینگ و حسابرسی', ids: ['accounts', 'currencies', 'audit', 'finance-ops'] },
                { title: 'عملیات، بازرگانی و انبار', ids: ['commercial', 'warehouse-crm', 'corporate', 'enterprise-suite'] },
                { title: 'طراحی و تنظیمات سیستم', ids: ['studio', 'settings'] },
              ];
              return (
                <ViewportPopover
                  preferredAlign="center"
                  gap={10}
                  closeOutsideRef={desktopMoreRef}
                  onClose={() => setDesktopMoreOpen(false)}
                  ariaLabel="سایر ماژول‌ها"
                  className="w-[620px] max-w-[calc(100vw-1rem)] max-h-[75dvh] overflow-y-auto rounded-[1.5rem] glass-panel-strong border border-[var(--aura-popover-border)] shadow-2xl p-0 flex flex-col"
                >
                  <div className="sticky top-0 z-10 px-4 py-2.5 bg-[var(--aura-popover-bg)]/95 backdrop-blur-xl flex items-center justify-between gap-2 text-[11px] font-bold text-[var(--aura-text-muted)] border-b border-[var(--aura-divider)] shrink-0">
                    <span className="truncate">{showAllModules ? 'همه ۱۶ ماژول سامانه' : `ماژول‌های مجاز (${USER_ROLE_LABELS[role]})`}</span>
                    {onToggleShowAllModules && (
                      <button
                        type="button"
                        onClick={onToggleShowAllModules}
                        className="text-[var(--aura-text-accent)] hover:underline cursor-pointer whitespace-nowrap shrink-0"
                      >
                        {showAllModules ? 'نمای متمرکز نقش' : 'نمایش همه ۱۶ ماژول'}
                      </button>
                    )}
                  </div>
                  <div className="p-3 grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {groups.map((grp) => {
                      const grpItems = visibleSecondaryNav.filter((it) => grp.ids.includes(it.id));
                      if (grpItems.length === 0) return null;
                      return (
                        <div
                          key={grp.title}
                          className="flex flex-col gap-1 shrink-0 p-1.5 rounded-2xl bg-[var(--aura-surface-subtle)]/50 border border-[var(--aura-divider)]/70"
                        >
                          <div className="px-2.5 py-0.5 text-[10.5px] font-bold text-[var(--aura-text-muted)] shrink-0">
                            {grp.title}
                          </div>
                          {grpItems.map((item) => {
                            const active = activeTab === item.id;
                            return (
                              <button
                                key={item.id}
                                type="button"
                                onPointerEnter={() => warmTabChunk(item.id)}
                                onFocus={() => warmTabChunk(item.id)}
                                onClick={() => {
                                  setDesktopMoreOpen(false);
                                  if (item.id === 'settings') {
                                    onOpenSettings();
                                  } else {
                                    onSelectTab(item.id);
                                  }
                                }}
                                className={`w-full text-right px-2.5 py-2 rounded-xl flex items-center gap-2.5 cursor-pointer transition-colors shrink-0 ${
                                  active
                                    ? 'bg-[#6760FD]/16 text-[var(--aura-text-accent)] font-bold'
                                    : 'hover:bg-[var(--aura-surface-hover)] text-[var(--aura-text-primary)]'
                                }`}
                              >
                                <span
                                  className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${
                                    active
                                      ? 'bg-[#6760FD]/22 text-[var(--aura-text-accent)]'
                                      : 'bg-[var(--aura-surface-subtle)] text-[var(--aura-text-accent)]'
                                  }`}
                                >
                                  <Icon name={item.icon} className="w-[16px] h-[16px]" aria-hidden="true" />
                                </span>
                                <div className="flex flex-col gap-0.5 min-w-0 flex-1">
                                  <span className="text-[12px] font-bold leading-5 text-[var(--aura-text-primary)]">
                                    {item.label}
                                  </span>
                                  <span className="text-[10.5px] leading-4 text-[var(--aura-text-muted)] line-clamp-2">
                                    {item.desc}
                                  </span>
                                </div>
                              </button>
                            );
                          })}
                        </div>
                      );
                    })}
                  </div>
                </ViewportPopover>
              );
            })()}
          </div>
        </div>
      </nav>

      {/* Mobile & Tablet Floating Bottom Navigation Dock moved outside <header> below */}

      {/* Left Utility Actions grouped inside a sleek compact floating glass capsule */}
      <div className="order-2 lg:order-3 nav-pill-elevated rounded-full p-0.5 flex items-center gap-0.5 flex-nowrap shrink-0">
        {(uiLayout.headerActions ?? []).map((actionId: HeaderActionId): React.ReactNode => {
          if (actionId === 'quick_search') {
            if (!showQuickSearch) return null;
            return (
              <SmartHoverCoach key="quick_search" hintId="quick_search" className="hidden sm:inline-flex shrink-0">
                <motion.button
                  type="button"
                  whileHover={allowed ? { scale: 1.05 } : undefined}
                  whileTap={allowed ? { scale: 0.93 } : undefined}
                  transition={BH_TRANSITION_FAST}
                  onClick={onOpenQuickSearch}
                  aria-label="جستجوی هوشمند (Ctrl+K)"
                  title="جستجوی هوشمند (Ctrl+K)"
                  className="inline-flex items-center justify-center w-8 h-8 rounded-full text-[var(--aura-text-secondary)] hover:text-[var(--aura-text-primary)] hover:bg-[var(--aura-surface-hover)] cursor-pointer transition-colors"
                >
                  <Icon name="search" className="w-[16px] h-[16px]" aria-hidden="true" />
                </motion.button>
              </SmartHoverCoach>
            );
          }

          if (actionId === 'currency_toggle') {
            if (!showCurrencyToggle) return null;
            return (
              <motion.button
                key="currency_toggle"
                type="button"
                whileTap={allowed ? { scale: 0.94 } : undefined}
                transition={BH_TRANSITION_FAST}
                onClick={onToggleCurrencyUnit}
                title="تغییر واحد نمایش پول (ریال / تومان)"
                aria-label="تغییر واحد نمایش پول"
                className={`${hasToolsMenu ? 'hidden xl:inline-flex' : 'hidden sm:inline-flex'} items-center justify-center px-2 h-7 rounded-full text-[10.5px] font-bold text-[var(--aura-text-secondary)] hover:text-[var(--aura-text-primary)] hover:bg-[var(--aura-surface-hover)] cursor-pointer whitespace-nowrap shrink-0 transition-colors`}
              >
                {currencyUnit === 'IRR' ? 'ریال' : 'تومان'}
              </motion.button>
            );
          }

          if (actionId === 'privacy_blur') {
            return (
              <motion.button
                key="privacy_blur"
                type="button"
                whileTap={allowed ? { scale: 0.93 } : undefined}
                transition={BH_TRANSITION_FAST}
                onClick={onTogglePrivacyBlur}
                aria-pressed={privacyBlur}
                title={privacyBlur ? 'نمایش مبالغ مالی' : 'مخفی‌سازی مبالغ حساس (Alt+H)'}
                aria-label={privacyBlur ? 'نمایش مبالغ مالی' : 'مخفی‌سازی مبالغ حساس'}
                className={`${hasToolsMenu ? 'hidden xl:inline-flex' : 'hidden sm:inline-flex'} items-center justify-center w-8 h-8 rounded-full cursor-pointer transition-colors shrink-0 ${
                  privacyBlur
                    ? 'bg-[#6760FD]/20 text-[var(--aura-text-accent)]'
                    : 'text-[var(--aura-text-secondary)] hover:text-[var(--aura-text-primary)] hover:bg-[var(--aura-surface-hover)]'
                }`}
              >
                <Icon name={privacyBlur ? 'visibility_off' : 'visibility'} className="w-[16px] h-[16px]" aria-hidden="true" />
              </motion.button>
            );
          }

          if (actionId === 'theme_cycle') {
            return (
              <SmartHoverCoach key="theme_cycle" hintId="theme_cycle" className="inline-flex shrink-0">
                {/* Desktop: exact Stitch compact 3-way segmented Day / Night / Midnight pill */}
                {onChangeThemeMode && (
                  <div
                    role="group"
                    aria-label="حالت رنگی"
                    className="hidden lg:flex bg-[var(--aura-surface-subtle)] rounded-full p-0.5 items-center gap-0.5 shrink-0"
                  >
                    {(['light', 'dark', 'aura'] as const).map((mode) => {
                      const active = themeMode === mode;
                      const label = mode === 'light' ? 'روز' : mode === 'dark' ? 'شب' : 'میدنایت';
                      const icon = mode === 'light' ? 'light_mode' : mode === 'dark' ? 'dark_mode' : 'bedtime';
                      return (
                        <button
                          key={mode}
                          type="button"
                          onClick={() => onChangeThemeMode(mode)}
                          aria-pressed={active}
                          className={`px-2 py-1 rounded-full text-[10.5px] font-bold flex items-center gap-1 transition-all cursor-pointer whitespace-nowrap ${
                            active
                              ? 'bg-[var(--aura-rail-active-bg)] text-[var(--aura-rail-active-fg)] shadow-sm'
                              : 'text-[var(--aura-text-secondary)] hover:text-[var(--aura-text-primary)]'
                          }`}
                        >
                          <Icon name={icon} className="w-[13px] h-[13px]" aria-hidden="true" />
                          <span>{label}</span>
                        </button>
                      );
                    })}
                  </div>
                )}
                {/* Mobile & Tablet: compact single theme cycle pill */}
                <motion.button
                  type="button"
                  whileTap={allowed ? { scale: 0.94 } : undefined}
                  transition={BH_TRANSITION_FAST}
                  onClick={onCycleThemeMode}
                  aria-label={`پوسته فعلی: ${THEME_LABELS[themeMode]} — کلیک برای تغییر بین روز، شب و میدنایت`}
                  title={`تم فعلی: ${THEME_LABELS[themeMode]} (کلیک برای تغییر به حالت بعدی)`}
                  className={`${onChangeThemeMode ? 'inline-flex lg:hidden' : 'inline-flex'} items-center justify-center gap-1 h-8 px-1.5 sm:px-2 rounded-full cursor-pointer text-[10.5px] font-bold text-[var(--aura-text-primary)] hover:bg-[var(--aura-surface-hover)] shrink-0`}
                >
                  <Icon
                    name={THEME_ICONS[themeMode]}
                    className={`w-[15px] h-[15px] ${
                      themeMode === 'light'
                        ? 'text-amber-500'
                        : themeMode === 'dark'
                        ? 'text-[#C3C0FF]'
                        : 'text-[#4CB8DA]'
                    }`}
                    aria-hidden="true"
                  />
                  <span className="hidden sm:inline">{THEME_LABELS[themeMode]}</span>
                </motion.button>
              </SmartHoverCoach>
            );
          }

          if (actionId === 'calculator') {
            return (
              <motion.button
                key="calculator"
                type="button"
                whileHover={allowed ? { scale: 1.05 } : undefined}
                whileTap={allowed ? { scale: 0.93 } : undefined}
                transition={BH_TRANSITION_FAST}
                onClick={onOpenCalculator}
                title="ماشین‌حساب مالی"
                aria-label="باز کردن ماشین‌حساب"
                className="bh-header-pill-btn hidden sm:inline-flex items-center justify-center w-9 h-9 rounded-full border cursor-pointer shrink-0"
              >
                <Icon name="calculate" className="w-[17px] h-[17px] text-amber-600 dark:text-amber-400" aria-hidden="true" />
              </motion.button>
            );
          }

          if (actionId === 'ai_assistant') {
            if (!onOpenAi) return null;
            return (
              <SmartHoverCoach key="ai_assistant" hintId="ai_assistant" className="hidden sm:inline-flex shrink-0">
                <motion.button
                  type="button"
                  whileHover={allowed ? { scale: 1.05 } : undefined}
                  whileTap={allowed ? { scale: 0.93 } : undefined}
                  transition={BH_TRANSITION_FAST}
                  onPointerEnter={warmAiChunks}
                  onFocus={warmAiChunks}
                  onClick={onOpenAi}
                  title="دستیار هوشمند حسابداری"
                  aria-label="باز کردن دستیار هوشمند"
                  className="bh-header-pill-btn inline-flex items-center justify-center w-9 h-9 rounded-full border cursor-pointer shrink-0 overflow-hidden"
                >
                  <Avatar size="sm" color="indigo" shape="circle" interactive={false} decorative className="size-7" />
                </motion.button>
              </SmartHoverCoach>
            );
          }

          if (actionId === 'quick_entry') {
            return (
              <motion.button
                key="quick_entry"
                type="button"
                whileHover={allowed ? { scale: 1.05 } : undefined}
                whileTap={allowed ? { scale: 0.93 } : undefined}
                transition={BH_TRANSITION_FAST}
                onClick={onOpenMobileQuickEntry}
                title="ثبت سریع فاکتور و سند (۱-کلیک)"
                aria-label="ثبت سریع"
                className="bh-header-pill-btn hidden sm:inline-flex items-center justify-center w-9 h-9 rounded-full border cursor-pointer shrink-0"
              >
                <Icon name="bolt" className="w-[17px] h-[17px] text-cyan-600 dark:text-cyan-400" aria-hidden="true" />
              </motion.button>
            );
          }

          if (actionId === 'action_palette') {
            if (!onOpenActionPalette) return null;
            return (
              <motion.button
                key="action_palette"
                type="button"
                whileHover={allowed ? { scale: 1.05 } : undefined}
                whileTap={allowed ? { scale: 0.93 } : undefined}
                transition={BH_TRANSITION_FAST}
                onClick={onOpenActionPalette}
                title="پالت دستورات سریع (Alt+P)"
                aria-label="پالت دستورات سریع"
                className="bh-header-pill-btn hidden sm:inline-flex items-center justify-center w-9 h-9 rounded-full border cursor-pointer shrink-0"
              >
                <Icon name="terminal" className="w-[17px] h-[17px] text-light-primary dark:text-dark-primary" aria-hidden="true" />
              </motion.button>
            );
          }

          if (actionId === 'audio_toggle') {
            if (!showAudioToggle || !onToggleAudio) return null;
            return (
              <motion.button
                key="audio_toggle"
                type="button"
                whileHover={allowed ? { scale: 1.05 } : undefined}
                whileTap={allowed ? { scale: 0.93 } : undefined}
                transition={BH_TRANSITION_FAST}
                onClick={onToggleAudio}
                aria-pressed={audioEnabled}
                title={audioEnabled ? 'قطع صدای افکت عملیات' : 'فعال‌سازی صدای افکت عملیات'}
                aria-label="تغییر وضعیت صدا"
                className="bh-header-pill-btn hidden sm:inline-flex items-center justify-center w-9 h-9 rounded-full border cursor-pointer shrink-0"
              >
                <Icon name={audioEnabled ? 'volume_up' : 'volume_off'} className="w-[17px] h-[17px]" aria-hidden="true" />
              </motion.button>
            );
          }

          if (actionId === 'rates_ticker_toggle') {
            return (
              <motion.button
                key="rates_ticker_toggle"
                type="button"
                whileHover={allowed ? { scale: 1.05 } : undefined}
                whileTap={allowed ? { scale: 0.93 } : undefined}
                transition={BH_TRANSITION_FAST}
                onClick={() => {
                  const next = saveUiLayoutPrefs({
                    ...uiLayout,
                    showRatesTicker: !uiLayout.showRatesTicker,
                  });
                  setUiLayout(next);
                }}
                aria-pressed={uiLayout.showRatesTicker}
                title={uiLayout.showRatesTicker ? 'مخفی‌سازی نوار زنده نرخ ارز' : 'نمایش نوار زنده نرخ ارز'}
                aria-label="نوار زنده نرخ ارز"
                className={`hidden sm:inline-flex items-center justify-center w-9 h-9 rounded-full border shadow-sm cursor-pointer shrink-0 transition-colors ${
                  uiLayout.showRatesTicker
                    ? 'bg-emerald-500/18 border-emerald-500/50 text-emerald-700 dark:text-emerald-300'
                    : 'bh-header-pill-btn'
                }`}
              >
                <Icon name="currency_exchange" className="w-[17px] h-[17px]" aria-hidden="true" />
              </motion.button>
            );
          }

          if (actionId === 'tools_menu') {
            return (
        <div key="tools_menu" className="relative" ref={toolsRef}>
          <SmartHoverCoach hintId="tools_menu">
            <motion.button
              type="button"
              data-spotlight="tools-menu"
              whileHover={allowed ? { scale: 1.05 } : undefined}
              whileTap={allowed ? { scale: 0.93 } : undefined}
              transition={BH_TRANSITION_FAST}
              onClick={(e) => {
                e.stopPropagation();
                setNotifOpen(false);
                setRoleOpen(false);
                setDesktopMoreOpen(false);
                setMobileMoreOpen(false);
                setCompanyMenuOpen(false);
                setToolsOpen((v) => !v);
              }}
              aria-expanded={toolsOpen}
              aria-label="ابزارهای سیستمی، ماشین‌حساب و راهنما"
              className="inline-flex items-center justify-center w-8 h-8 rounded-full text-[var(--aura-text-secondary)] hover:text-[var(--aura-text-primary)] hover:bg-[var(--aura-surface-hover)] cursor-pointer shrink-0 transition-colors"
            >
              <Icon name="tune" className="w-[16px] h-[16px]" aria-hidden="true" />
            </motion.button>
          </SmartHoverCoach>

          {toolsOpen && (
            <ViewportPopover
              preferredAlign="end"
              gap={8}
              onClose={() => setToolsOpen(false)}
              closeOutsideRef={toolsRef}
              ariaLabel="ابزارهای سیستمی"
              className="w-72 max-w-[calc(100vw-1rem)] max-h-[75dvh] overflow-y-auto rounded-[1.5rem] glass-panel-strong border border-[var(--aura-divider)] shadow-2xl p-2 flex flex-col gap-1 text-[12px]"
            >
              {/* Live Clock & Quick Status Row */}
              {showClock && nowClock && (
                <div className="px-2.5 py-1.5 flex items-center justify-between text-[11px] text-light-on-surface-variant dark:text-dark-on-surface-variant border-b border-light-outline-variant dark:border-dark-outline-variant">
                  <span className="font-semibold">ابزارهای سریع سامانه</span>
                  <span className="font-mono tabular-nums flex items-center justify-end gap-1 min-w-[74px]" dir="ltr">
                    <Icon name="schedule" className="w-[13px] h-[13px] text-light-tertiary dark:text-dark-tertiary" aria-hidden="true" />
                    {nowClock}
                  </span>
                </div>
              )}

              {/* Compact Quick Utilities Grid (Desktop shows secondary tools, Mobile shows all) */}
              <div className="grid grid-cols-3 md:grid-cols-2 gap-1 pb-1.5 mb-1 border-b border-light-outline-variant dark:border-dark-outline-variant">
                <button
                  type="button"
                  onClick={() => {
                    onCycleThemeMode();
                  }}
                  className="sm:hidden flex flex-col items-center gap-0.5 py-2 px-1 rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container text-[11px] font-semibold cursor-pointer"
                >
                  <Icon name={THEME_ICONS[themeMode]} className="w-[16px] h-[16px] text-amber-500" />
                  <span>{THEME_LABELS[themeMode]}</span>
                </button>
                {onOpenCustomizeStudio && (
                  <button
                    type="button"
                    onClick={() => {
                      setToolsOpen(false);
                      onOpenCustomizeStudio();
                    }}
                    className="sm:hidden flex flex-col items-center gap-0.5 py-2 px-1 rounded-xl bg-light-primary/12 text-light-primary dark:text-dark-primary text-[11px] font-bold cursor-pointer"
                  >
                    <Icon name="dashboard_customize" className="w-[16px] h-[16px]" />
                    <span>شخصی‌سازی</span>
                  </button>
                )}
                {showQuickSearch && (
                  <button
                    type="button"
                    onClick={() => {
                      setToolsOpen(false);
                      onOpenQuickSearch();
                    }}
                    className="sm:hidden flex flex-col items-center gap-0.5 py-2 px-1 rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container text-[11px] font-semibold cursor-pointer"
                  >
                    <Icon name="search" className="w-[16px] h-[16px] text-light-tertiary" />
                    <span>جستجو</span>
                  </button>
                )}
                {showCurrencyToggle && (
                  <button
                    type="button"
                    onClick={onToggleCurrencyUnit}
                    className="xl:hidden flex flex-col items-center gap-0.5 py-2 px-1 rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container text-[11px] font-semibold cursor-pointer"
                  >
                    <Icon name="payments" className="w-[16px] h-[16px] text-emerald-600" />
                    <span>{currencyUnit === 'IRR' ? 'واحد: ریال' : 'واحد: تومان'}</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={onTogglePrivacyBlur}
                  className={`xl:hidden flex flex-col items-center gap-0.5 py-2 px-1 rounded-xl text-[11px] font-semibold cursor-pointer ${
                    privacyBlur ? 'bg-light-primary/15 text-light-primary' : 'bg-light-surface-container-low dark:bg-dark-surface-container'
                  }`}
                >
                  <Icon name={privacyBlur ? 'visibility_off' : 'visibility'} className="w-[16px] h-[16px]" />
                  <span>{privacyBlur ? 'نمایش مبلغ' : 'حریم مبالغ'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setToolsOpen(false);
                    onOpenCalculator();
                  }}
                  className="flex flex-col items-center gap-0.5 py-2 px-1 rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container text-[11px] font-semibold cursor-pointer"
                >
                  <Icon name="calculate" className="w-[16px] h-[16px] text-amber-600" />
                  <span>ماشین‌حساب</span>
                </button>
                <button
                  type="button"
                  onClick={onToggleTableDensity}
                  className={`flex flex-col items-center gap-0.5 py-2 px-1 rounded-xl text-[11px] font-semibold cursor-pointer ${
                    tableDensity === 'compact' ? 'bg-light-primary/15 text-light-primary' : 'bg-light-surface-container-low dark:bg-dark-surface-container'
                  }`}
                >
                  <Icon name="density_small" className="w-[16px] h-[16px]" />
                  <span>{tableDensity === 'compact' ? 'جدول عادی' : 'جدول فشرده'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setToolsOpen(false);
                    onOpenAuditLog();
                  }}
                  className="flex flex-col items-center gap-0.5 py-2 px-1 rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container text-[11px] font-semibold cursor-pointer hover:bg-light-surface-container dark:hover:bg-dark-surface-container-high"
                >
                  <Icon name="history" className="w-[16px] h-[16px] text-indigo-600 dark:text-indigo-400" />
                  <span>لاگ ممیزی</span>
                </button>
                {showAudioToggle && onToggleAudio && (
                  <button
                    type="button"
                    onClick={onToggleAudio}
                    aria-pressed={audioEnabled}
                    className={`flex flex-col items-center gap-0.5 py-2 px-1 rounded-xl text-[11px] font-semibold cursor-pointer ${
                      audioEnabled ? 'bg-light-surface-container-low dark:bg-dark-surface-container' : 'bg-light-primary/10 text-light-primary dark:text-dark-primary'
                    }`}
                  >
                    <Icon name={audioEnabled ? 'volume_up' : 'volume_off'} className="w-[16px] h-[16px]" />
                    <span>{audioEnabled ? 'صدا: روشن' : 'صدا: قطع'}</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    const next = saveUiLayoutPrefs({
                      ...uiLayout,
                      showRatesTicker: !uiLayout.showRatesTicker,
                    });
                    setUiLayout(next);
                  }}
                  aria-pressed={uiLayout.showRatesTicker}
                  className={`sm:hidden flex flex-col items-center gap-0.5 py-2 px-1 rounded-xl text-[11px] font-semibold cursor-pointer ${
                    uiLayout.showRatesTicker ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300' : 'bg-light-surface-container-low dark:bg-dark-surface-container'
                  }`}
                >
                  <Icon name="currency_exchange" className="w-[16px] h-[16px]" />
                  <span>{uiLayout.showRatesTicker ? 'نوار ارز: فعال' : 'نوار ارز'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setToolsOpen(false);
                    onOpenSettings();
                  }}
                  className="sm:hidden flex flex-col items-center gap-0.5 py-2 px-1 rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container text-[11px] font-semibold cursor-pointer"
                >
                  <Icon name="settings" className="w-[16px] h-[16px] text-light-on-surface-variant" />
                  <span>تنظیمات</span>
                </button>
              </div>

              {(onChangeFontScale || onToggleHighContrast) && (
                <div className="flex flex-col gap-1.5 px-1 pb-1.5 mb-1 border-b border-light-outline-variant dark:border-dark-outline-variant">
                  {onChangeFontScale && (
                    <div className="flex items-center justify-between gap-2 text-[11px]">
                      <span className="text-light-on-surface-variant font-semibold flex items-center gap-1">
                        <Icon name="format_size" className="w-[14px] h-[14px]" aria-hidden="true" />
                        اندازه فونت
                      </span>
                      <div className="inline-flex rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container p-0.5 gap-0.5">
                        {([
                          { id: 'sm', label: 'کوچک' },
                          { id: 'md', label: 'استاندارد' },
                          { id: 'lg', label: 'درشت' },
                        ] as const).map((opt) => (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() => onChangeFontScale(opt.id)}
                            aria-pressed={fontScale === opt.id}
                            className={`px-2 py-0.5 rounded-md text-[11px] font-bold cursor-pointer ${
                              fontScale === opt.id
                                ? 'bg-light-primary text-white shadow-sm'
                                : 'text-light-on-surface-variant hover:text-light-on-surface'
                            }`}
                          >
                            {opt.label}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                  {onToggleHighContrast && (
                    <button
                      type="button"
                      onClick={onToggleHighContrast}
                      aria-pressed={highContrast}
                      className={`flex items-center justify-between gap-2 px-2 py-1.5 rounded-lg text-[11px] font-semibold cursor-pointer ${
                        highContrast
                          ? 'bg-light-primary/12 text-light-primary dark:text-dark-primary border border-light-primary/30'
                          : 'bg-light-surface-container-low dark:bg-dark-surface-container text-light-on-surface-variant'
                      }`}
                    >
                      <span className="flex items-center gap-1.5">
                        <Icon name="contrast" className="w-[15px] h-[15px]" aria-hidden="true" />
                        کنتراست بالا (خوانایی بیشتر)
                      </span>
                      <span className="text-[11px] font-bold">{highContrast ? 'فعال' : 'خاموش'}</span>
                    </button>
                  )}
                </div>
              )}

              {onOpenActionPalette && (
                <button
                  type="button"
                  onClick={() => {
                    setToolsOpen(false);
                    onOpenActionPalette();
                  }}
                  className="text-right px-2.5 py-2 rounded-lg hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container flex items-center justify-between gap-2 cursor-pointer"
                >
                  <span className="flex items-center gap-2">
                    <Icon name="terminal" className="w-[16px] h-[16px] text-light-primary" />
                    <span>پالت دستورات حسابداری</span>
                  </span>
                  <kbd dir="ltr" className="text-[11px] font-mono px-1 rounded bg-light-surface-container dark:bg-dark-surface-container">Alt+P</kbd>
                </button>
              )}
              {onToggleNavLayoutMode && (
                <button
                  type="button"
                  onClick={() => {
                    setToolsOpen(false);
                    onToggleNavLayoutMode();
                  }}
                  className="hidden lg:flex text-right px-2.5 py-2 rounded-lg hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container items-center justify-between gap-2 cursor-pointer"
                >
                  <span className="flex items-center gap-2">
                    <Icon name={navLayoutMode === 'rail' ? 'toolbar' : 'view_sidebar'} className="w-[16px] h-[16px] text-light-tertiary dark:text-dark-tertiary" />
                    <span>{navLayoutMode === 'rail' ? 'منوی بالای صفحه (کلاسیک)' : 'نوار کشویی بغل (دسکتاپ)'}</span>
                  </span>
                </button>
              )}
              {onToggleFullWidthMode && (
                <button
                  type="button"
                  onClick={() => {
                    setToolsOpen(false);
                    onToggleFullWidthMode();
                  }}
                  className="hidden xl:flex text-right px-2.5 py-2 rounded-lg hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container items-center justify-between gap-2 cursor-pointer"
                >
                  <span className="flex items-center gap-2">
                    <Icon name={fullWidthMode ? 'close_fullscreen' : 'open_in_full'} className="w-[16px] h-[16px] text-emerald-600" />
                    <span>{fullWidthMode ? 'عرض استاندارد داشبورد' : 'حالت تمام‌عرض (Ultra-Wide)'}</span>
                  </span>
                </button>
              )}
              {onOpenOfflineGuide && (
                <button
                  type="button"
                  onClick={() => {
                    setToolsOpen(false);
                    onOpenOfflineGuide();
                  }}
                  className="text-right px-2.5 py-2 rounded-lg hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container flex items-center justify-between gap-2 cursor-pointer"
                >
                  <span className="flex items-center gap-2">
                    <Icon name="offline_bolt" className="w-[16px] h-[16px] text-emerald-600" />
                    <span>راهنمای هوشمند آفلاین</span>
                  </span>
                  <kbd dir="ltr" className="text-[11px] font-mono px-1 rounded bg-light-surface-container dark:bg-dark-surface-container">Alt+G</kbd>
                </button>
              )}
              {onOpenOfflineQueue && (
                <button
                  type="button"
                  onClick={() => {
                    setToolsOpen(false);
                    onOpenOfflineQueue();
                  }}
                  className="text-right px-2.5 py-2 rounded-lg hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container flex items-center justify-between gap-2 cursor-pointer"
                >
                  <span className="flex items-center gap-2">
                    <Icon name="sync_problem" className="w-[16px] h-[16px] text-amber-600" />
                    <span>صف همگام‌سازی و تداخل</span>
                  </span>
                  {pendingOfflineCount > 0 && (
                    <span className="px-1.5 py-0.5 rounded-full bg-amber-500/20 text-amber-700 dark:text-amber-200 text-[11px] font-bold">
                      {toPersianDigits(pendingOfflineCount)}
                    </span>
                  )}
                </button>
              )}
              <div className="border-t border-light-outline-variant dark:border-dark-outline-variant my-0.5" />
              <button
                type="button"
                onClick={() => {
                  setToolsOpen(false);
                  onOpenTimeMachine();
                }}
                className="text-right px-2.5 py-2 rounded-lg hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container flex items-center gap-2 cursor-pointer"
              >
                <Icon name="history_toggle_off" className="w-[16px] h-[16px] text-indigo-600" />
                <span>ماشین زمان مالی (اسنپ‌شات)</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setToolsOpen(false);
                  onOpenSystemHealth();
                }}
                className="text-right px-2.5 py-2 rounded-lg hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container flex items-center gap-2 cursor-pointer"
              >
                <Icon name="monitor_heart" className="w-[16px] h-[16px] text-emerald-600" />
                <span>پایش سلامت سیستم و حافظه</span>
              </button>
              <div className="px-2 py-1 flex items-center justify-between gap-2">
                <PWAInstallButton showFallbackWhenUnavailable showInstalledBadge className="w-full justify-center" />
              </div>
              <button
                type="button"
                onClick={() => {
                  setToolsOpen(false);
                  onOpenMobileQuickEntry();
                }}
                className="text-right px-2.5 py-2 rounded-lg hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container flex items-center gap-2 cursor-pointer"
              >
                <Icon name="bolt" className="w-[16px] h-[16px] text-cyan-600" />
                <span>ثبت سریع موبایلی (۱-کلیک)</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setToolsOpen(false);
                  onOpenShortcutHelp();
                }}
                className="text-right px-2.5 py-2 rounded-lg hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container flex items-center justify-between gap-2 cursor-pointer"
              >
                <span className="flex items-center gap-2">
                  <Icon name="keyboard" className="w-[16px] h-[16px] text-amber-600" />
                  <span>راهنمای کلیدهای میانبر</span>
                </span>
                <kbd dir="ltr" className="text-[11px] font-mono px-1 rounded bg-light-surface-container dark:bg-dark-surface-container">F1</kbd>
              </button>
              <button
                type="button"
                onClick={() => {
                  setToolsOpen(false);
                  onOpenOnboarding();
                }}
                className="text-right px-2.5 py-2 rounded-lg hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container flex items-center gap-2 cursor-pointer"
              >
                <Icon name="explore" className="w-[16px] h-[16px] text-light-primary" />
                <span>تور آشنایی تعاملی سامانه</span>
              </button>
            </ViewportPopover>
          )}
        </div>
            );
          }

          if (actionId === 'customize_studio') {
            if (!onOpenCustomizeStudio) return null;
            return (
              <SmartHoverCoach key="customize_studio" hintId="customize_studio" className="hidden sm:inline-flex shrink-0">
                <motion.button
                  type="button"
                  data-spotlight="customize-studio"
                  whileHover={allowed ? { scale: 1.05 } : undefined}
                  whileTap={allowed ? { scale: 0.93 } : undefined}
                  transition={BH_TRANSITION_FAST}
                  onClick={onOpenCustomizeStudio}
                  aria-label="شخصی‌سازی زنده برنامه و نوار ناوبری"
                  className="inline-flex items-center justify-center w-8 h-8 rounded-full text-[var(--aura-text-secondary)] hover:text-[var(--aura-text-accent)] hover:bg-[var(--aura-surface-hover)] cursor-pointer shrink-0 transition-colors"
                >
                  <Icon name="dashboard_customize" className="w-[16px] h-[16px]" aria-hidden="true" />
                </motion.button>
              </SmartHoverCoach>
            );
          }

          if (actionId === 'notifications') {
            return (
        <div key="notifications" className="relative" ref={notifRef}>
          <motion.button
            type="button"
            whileHover={allowed ? { scale: 1.05 } : undefined}
            whileTap={allowed ? { scale: 0.93 } : undefined}
            transition={BH_TRANSITION_FAST}
            onClick={(e) => {
              e.stopPropagation();
              setToolsOpen(false);
              setRoleOpen(false);
              setDesktopMoreOpen(false);
              setMobileMoreOpen(false);
              setCompanyMenuOpen(false);
              setNotifOpen((prev) => !prev);
            }}
            aria-expanded={notifOpen}
            aria-label="مرکز اعلان‌های هوشمند"
            className="relative inline-flex items-center justify-center w-8 h-8 rounded-full text-[var(--aura-text-secondary)] hover:text-[var(--aura-text-primary)] hover:bg-[var(--aura-surface-hover)] cursor-pointer shrink-0 transition-colors"
          >
            <Icon name="notifications" className="w-[16px] h-[16px]" aria-hidden="true" />
            {unreadCount > 0 && (
              <span
                className="absolute top-1.5 start-1.5 w-1.5 h-1.5 rounded-full bg-rose-500 live-dot-primary"
                aria-hidden="true"
              />
            )}
          </motion.button>

          {notifOpen && (
            <ViewportPopover
              preferredAlign="end"
              gap={8}
              onClose={() => setNotifOpen(false)}
              closeOutsideRef={notifRef}
              ariaLabel="مرکز اعلان‌های هوشمند"
              className="w-80 max-w-[calc(100vw-1rem)] max-h-[75dvh] overflow-y-auto rounded-[1.5rem] glass-panel-strong border border-[var(--aura-divider)] shadow-2xl p-3 flex flex-col gap-2"
            >
              <div className="flex items-center justify-between border-b border-light-outline-variant dark:border-dark-outline-variant pb-2">
                <span className="font-title text-[13px] font-bold text-light-on-surface dark:text-dark-on-surface">
                  مرکز اعلان‌های هوشمند
                </span>
                <div className="flex items-center gap-2">
                  <span className="px-1.5 py-0.5 rounded bg-light-error-container dark:bg-dark-error-container text-light-on-error-container dark:text-dark-on-error-container text-[11px] font-semibold">
                    {toPersianDigits(unreadCount)} مورد
                  </span>
                  <button
                    type="button"
                    onClick={onMarkAllRead}
                    className="text-[11px] text-light-tertiary dark:text-dark-tertiary hover:underline cursor-pointer"
                  >
                    خوانده شد
                  </button>
                </div>
              </div>
              {notifications.map((n) => (
                <button
                  key={n.id}
                  type="button"
                  onClick={() => {
                    onSelectTab(n.targetTab);
                    setNotifOpen(false);
                  }}
                  className="text-right flex flex-col gap-0.5 rounded-lg p-2 hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container cursor-pointer transition-colors"
                >
                  <span
                    className={`text-[12px] font-semibold ${
                      n.tone === 'error'
                        ? 'text-light-primary dark:text-dark-primary'
                        : n.tone === 'success'
                        ? 'text-success dark:text-emerald-300'
                        : 'text-light-on-surface dark:text-dark-on-surface'
                    }`}
                  >
                    {n.title}
                  </span>
                  <span className="text-[11px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
                    {n.subtitle}
                  </span>
                </button>
              ))}
            </ViewportPopover>
          )}
        </div>
            );
          }

          if (actionId === 'cloud_sync') {
            return (
        <div key="cloud_sync" className="relative" ref={roleRef}>
          <SmartHoverCoach hintId="cloud_sync" className="inline-flex shrink-0">
            <motion.button
              type="button"
              data-spotlight="cloud-sync"
              whileHover={allowed ? { y: -1 } : undefined}
              whileTap={allowed ? { scale: 0.96 } : undefined}
              transition={BH_TRANSITION_FAST}
              onClick={(e) => {
                e.stopPropagation();
                setToolsOpen(false);
                setNotifOpen(false);
                setDesktopMoreOpen(false);
                setMobileMoreOpen(false);
                setCompanyMenuOpen(false);
                setRoleOpen((prev) => !prev);
              }}
              aria-expanded={roleOpen}
              aria-label={
                cloudConflictCount > 0
                  ? `تعارض همگام‌سازی ابری (${toPersianDigits(cloudConflictCount)} بخش) — دستگاه: ${activeDeviceShortLabel}`
                  : isEncryptedBackupWarning
                  ? `دستگاه فعال: ${activeDeviceShortLabel} — ${activeSyncBadgeLabel} — نیاز به تهیه بکاپ رمزگذاری‌شده`
                  : `دستگاه فعال: ${activeDeviceShortLabel} — ${activeSyncBadgeLabel}`
              }
              title={`دستگاه: ${activeDeviceShortLabel} · ${activeSyncBadgeLabel}${isEncryptedBackupWarning ? ' · بکاپ رمزگذاری‌شده قدیمی/ثبت‌نشده' : ''}`}
              className={`relative inline-flex items-center justify-center w-8 h-8 rounded-full cursor-pointer shrink-0 transition-colors ${
                cloudConflictCount > 0
                  ? 'bg-amber-500/20 text-amber-800 dark:text-amber-100'
                  : cloudSyncStatus === 'syncing'
                  ? 'bh-sync-live bg-sky-500/18 text-[var(--aura-text-info)]'
                  : 'text-[var(--aura-text-secondary)] hover:text-[var(--aura-text-primary)] hover:bg-[var(--aura-surface-hover)]'
              }`}
            >
            <span className="relative inline-flex items-center justify-center shrink-0">
              <Icon
                name={
                  cloudConflictCount > 0
                    ? 'sync_problem'
                    : supaSyncing || p2pSyncing || liveProbeBusy || cloudSyncStatus === 'syncing'
                    ? 'sync'
                    : !syncSnapshot.isNavigatorOnline || supaError || cloudSyncStatus === 'offline'
                    ? 'cloud_off'
                    : cloudSyncStatus === 'synced'
                    ? 'cloud_done'
                    : 'cloud_sync'
                }
                className={`w-[16px] h-[16px] ${
                  supaSyncing || p2pSyncing || liveProbeBusy || cloudSyncStatus === 'syncing'
                    ? 'animate-spin text-sky-600 dark:text-sky-400'
                    : cloudConflictCount > 0
                    ? 'text-amber-600 dark:text-amber-400'
                    : supaError || cloudSyncStatus === 'error'
                    ? 'text-rose-600 dark:text-rose-400'
                    : !syncSnapshot.isNavigatorOnline || cloudSyncStatus === 'offline'
                    ? 'text-amber-600 dark:text-amber-400'
                    : 'text-emerald-600 dark:text-emerald-400'
                }`}
                aria-hidden="true"
              />
              <span
                className={`absolute -top-0.5 -end-0.5 w-1.5 h-1.5 rounded-full ring-1 ring-white dark:ring-slate-900 ${
                  cloudConflictCount > 0
                    ? 'bg-amber-500 animate-pulse'
                    : isEncryptedBackupWarning
                    ? 'bg-amber-500'
                    : syncDotClass
                }`}
                aria-hidden="true"
              />
            </span>
            {cloudConflictCount > 0 && (
              <span className="absolute -top-0.5 -end-0.5 min-w-[14px] h-3.5 px-0.5 rounded-full bg-amber-600 text-white text-[9px] font-bold flex items-center justify-center leading-none">
                {toPersianDigits(cloudConflictCount)}
              </span>
            )}
          </motion.button>
          </SmartHoverCoach>

          {roleOpen && (
            <ViewportPopover
              preferredAlign="end"
              gap={8}
              onClose={() => setRoleOpen(false)}
              closeOutsideRef={roleRef}
              ariaLabel="دستگاه فعال، همگام‌سازی و حساب کاربری"
              className="w-80 max-w-[calc(100vw-1rem)] max-h-[78dvh] overflow-y-auto rounded-[1.5rem] glass-panel-strong border border-[var(--aura-divider)] shadow-2xl p-2.5 flex flex-col gap-1.5"
            >
              {/* Active Device & Live Sync Modes */}
              <div className="p-2.5 rounded-xl bg-light-surface-container-low/65 dark:bg-dark-surface-container/65 border border-light-outline-variant/60 dark:border-dark-outline-variant/60 flex flex-col gap-2">
                <div className="flex items-center justify-between gap-2 text-[11px]">
                  <span className="font-bold text-light-on-surface dark:text-dark-on-surface">
                    پایگاه داده و همگام‌سازی زنده
                  </span>
                  <span className="inline-flex items-center gap-1 font-semibold text-light-on-surface-variant dark:text-dark-on-surface-variant shrink-0">
                    <span className={`w-1.5 h-1.5 rounded-full ${syncDotClass}`} aria-hidden="true" />
                    {syncSnapshot.isNavigatorOnline ? 'آنلاین' : 'آفلاین'}
                  </span>
                </div>

                {onOpenCloudSync && (cloudConflictCount > 0 || cloudSyncStatus !== 'idle') && (
                  <button
                    type="button"
                    onClick={() => {
                      setRoleOpen(false);
                      onOpenCloudSync();
                    }}
                    className={`w-full px-2.5 py-1.5 rounded-lg border text-[11px] font-bold flex items-center justify-between gap-2 cursor-pointer transition-colors ${
                      cloudConflictCount > 0
                        ? 'bg-amber-500/16 border-amber-500/45 text-amber-800 dark:text-amber-200 hover:bg-amber-500/24'
                        : cloudSyncStatus === 'synced'
                        ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-800 dark:text-emerald-200'
                        : cloudSyncStatus === 'syncing'
                        ? 'bg-sky-500/12 border-sky-500/35 text-sky-800 dark:text-sky-200'
                        : cloudSyncStatus === 'error'
                        ? 'bg-rose-500/12 border-rose-500/35 text-rose-800 dark:text-rose-200'
                        : 'bg-light-surface-container-lowest dark:bg-dark-surface-container-low border-light-outline-variant/60 dark:border-dark-outline-variant/60 text-light-on-surface-variant dark:text-dark-on-surface-variant'
                    }`}
                  >
                    <span className="inline-flex items-center gap-1.5 truncate">
                      <Icon
                        name={cloudConflictCount > 0 ? 'sync_problem' : cloudSyncStatus === 'synced' ? 'cloud_done' : cloudSyncStatus === 'offline' ? 'cloud_off' : 'cloud_sync'}
                        className="w-[14px] h-[14px] shrink-0"
                        aria-hidden="true"
                      />
                      <span className="truncate">
                        {cloudConflictCount > 0
                          ? `${toPersianDigits(cloudConflictCount)} تعارض ابری نیازمند بررسی`
                          : cloudSyncStatus === 'syncing'
                          ? 'همگام‌سازی ابری در حال انجام...'
                          : cloudSyncStatus === 'synced'
                          ? 'همگام‌سازی ابری به‌روز است'
                          : cloudSyncStatus === 'offline'
                          ? 'حالت آفلاین ابری'
                          : 'خطای همگام‌سازی ابری'}
                      </span>
                    </span>
                    <span className="text-[10px] underline shrink-0">بررسی</span>
                  </button>
                )}

                {/* Live Local IndexedDB Vault Status */}
                <div className="px-2 py-1.5 rounded-lg bg-emerald-500/10 border border-emerald-500/25 flex items-center justify-between gap-2 text-[11px] text-emerald-800 dark:text-emerald-200">
                  <div className="min-w-0">
                    <div className="inline-flex items-center gap-1.5 font-semibold">
                      <span className={`w-1.5 h-1.5 rounded-full ${localLive ? 'bg-emerald-500' : 'bg-slate-400'}`} />
                      <span>پایگاه محلی (IndexedDB)</span>
                    </div>
                    <div className="text-[10.5px] opacity-85 tabular-nums truncate">
                      {toPersianDigits(syncSnapshot.totalRecords)} رکورد · {toPersianDigits(syncSnapshot.totalOperations)} رویداد HLC
                    </div>
                  </div>
                  <div className="text-end shrink-0">
                    <div className="font-bold">{localLive ? 'زنده و آماده' : 'در حال لود'}</div>
                    <div className="text-[10px] opacity-80 tabular-nums" dir="ltr">
                      {syncSnapshot.lastMutationAt ? formatLiveTimeFa(syncSnapshot.lastMutationAt) : 'ذخیره آنی'}
                    </div>
                  </div>
                </div>

                <div className="flex flex-col gap-1">
                  {SYNC_DEVICES.map((dev) => {
                    const isSelected = syncSnapshot.deviceId === dev.id;
                    return (
                      <button
                        key={dev.id}
                        type="button"
                        onClick={() => void selectDevice(dev.id)}
                        className={`px-2 py-1.5 rounded-lg text-[11.5px] flex items-center justify-between gap-2 cursor-pointer transition-colors ${
                          isSelected
                            ? 'bg-emerald-500/15 text-emerald-800 dark:text-emerald-200 font-bold border border-emerald-500/30'
                            : 'text-light-on-surface dark:text-dark-on-surface hover:bg-light-surface-container dark:hover:bg-dark-surface-container-high border border-transparent'
                        }`}
                      >
                        <span className="inline-flex items-center gap-1.5 min-w-0 truncate">
                          <Icon
                            name={dev.id === 'shop-laptop' ? 'laptop_mac' : 'smartphone'}
                            className="w-[14px] h-[14px] shrink-0"
                            aria-hidden="true"
                          />
                          <span className="truncate">{dev.labelFa}</span>
                        </span>
                        {isSelected && <Icon name="check" className="w-[14px] h-[14px] shrink-0" aria-hidden="true" />}
                      </button>
                    );
                  })}
                </div>

                <div className="grid grid-cols-2 gap-1.5 text-[11px]">
                  <div className={`px-2 py-1.5 rounded-lg border flex flex-col gap-0.5 ${
                    supaOnline
                      ? 'bg-emerald-500/10 border-emerald-500/25 text-emerald-700 dark:text-emerald-300'
                      : supaError
                      ? 'bg-rose-500/10 border-rose-500/25 text-rose-700 dark:text-rose-300'
                      : !syncSnapshot.supabase.configured
                      ? 'bg-amber-500/10 border-amber-500/25 text-amber-800 dark:text-amber-300'
                      : 'bg-light-surface-container-lowest dark:bg-dark-surface-container-low border-light-outline-variant/60 text-light-on-surface-variant'
                  }`}>
                    <div className="flex items-center justify-between gap-1">
                      <span className="font-semibold">Supabase</span>
                      <span className="tabular-nums truncate font-bold">
                        {supaSyncing
                          ? 'ارسال...'
                          : supaOnline
                          ? `متصل${supaLatencyLabel ? ` · ${supaLatencyLabel}` : ''}`
                          : supaError
                          ? 'خطا'
                          : !syncSnapshot.supabase.configured
                          ? 'آماده تنظیم'
                          : !syncSnapshot.isNavigatorOnline
                          ? 'آفلاین'
                          : supaActive
                          ? 'آماده'
                          : 'محلی'}
                      </span>
                    </div>
                    <span className="text-[10px] opacity-80 tabular-nums truncate">
                      {syncSnapshot.supabase.lastCheckedAt
                        ? `بررسی ${formatLiveTimeFa(syncSnapshot.supabase.lastCheckedAt)}`
                        : 'پایش خودکار ۳۵ث'}
                    </span>
                  </div>
                  <div className={`px-2 py-1.5 rounded-lg border flex flex-col gap-0.5 ${
                    p2pOnline
                      ? 'bg-emerald-500/10 border-emerald-500/25 text-emerald-700 dark:text-emerald-300'
                      : p2pEnabled
                      ? 'bg-amber-500/10 border-amber-500/25 text-amber-700 dark:text-amber-300'
                      : 'bg-light-surface-container-lowest dark:bg-dark-surface-container-low border-light-outline-variant/60 text-light-on-surface-variant'
                  }`}>
                    <div className="flex items-center justify-between gap-1">
                      <span className="font-semibold">P2P</span>
                      <span className="font-bold">{p2pSyncing ? 'اتصال...' : p2pOnline ? 'متصل' : p2pEnabled ? 'آماده' : 'خاموش'}</span>
                    </div>
                    <span className="text-[10px] opacity-80 truncate">
                      {syncSnapshot.supabase.configured
                        ? `صف ابری: ${toPersianDigits(syncSnapshot.pendingSupabaseOps)}`
                        : 'حالت محلی فعال'}
                    </span>
                  </div>
                </div>

                {supaError && syncSnapshot.supabase.lastError && (
                  <div className="px-2 py-1 rounded-lg bg-rose-500/10 border border-rose-500/25 text-[10.5px] text-rose-700 dark:text-rose-300 break-words">
                    {syncSnapshot.supabase.lastError}
                  </div>
                )}

                {syncSnapshot.pendingSupabaseOps > 0 && !supaError && (
                  <div className="text-[11px] text-amber-700 dark:text-amber-300 font-semibold px-1 tabular-nums">
                    {toPersianDigits(syncSnapshot.pendingSupabaseOps)} تغییر در صف ارسال ابری (Outbox)
                  </div>
                )}

                {/* Encrypted Backup (AES-256) Status & Quick Trigger */}
                {onOpenEncryptedBackup && (
                  <button
                    type="button"
                    onClick={() => {
                      setRoleOpen(false);
                      onOpenEncryptedBackup();
                    }}
                    className={`w-full px-2 py-1.5 rounded-lg border text-start flex items-center justify-between gap-2 cursor-pointer transition-colors ${
                      encryptedBackupMeta && !isEncryptedBackupStale
                        ? 'bg-emerald-500/8 border-emerald-500/25 hover:border-emerald-500/50 text-emerald-900 dark:text-emerald-100'
                        : 'bg-amber-500/10 border-amber-500/30 hover:border-amber-500/55 text-amber-900 dark:text-amber-100'
                    }`}
                  >
                    <div className="flex items-center gap-1.5 min-w-0">
                      <Icon
                        name={encryptedBackupMeta && !isEncryptedBackupStale ? 'enhanced_encryption' : 'warning'}
                        className="w-[15px] h-[15px] shrink-0"
                        aria-hidden="true"
                      />
                      <div className="min-w-0">
                        <div className="text-[11px] font-bold truncate">بکاپ رمزگذاری‌شده (AES-256)</div>
                        <div className="text-[10px] opacity-80 tabular-nums truncate">
                          {encryptedBackupMeta
                            ? isEncryptedBackupStale
                              ? `${toPersianDigits(daysSinceEncryptedBackup ?? 0)} روز گذشته · آخرین: ${toPersianDigits(encryptedBackupMeta.exportedAtShamsi)}`
                              : `${toPersianDigits(encryptedBackupMeta.exportedAtShamsi)} · ${toPersianDigits(encryptedBackupMeta.invoicesCount)} فاکتور`
                            : 'هنوز بکاپی تهیه نشده است'}
                        </div>
                      </div>
                    </div>
                    <span className="text-[10px] font-bold shrink-0 tabular-nums">
                      {encryptedBackupMeta && !isEncryptedBackupStale
                        ? formatLiveTimeFa(encryptedBackupMeta.exportedAtIso)
                        : 'تهیه بکاپ'}
                    </span>
                  </button>
                )}

                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    disabled={liveProbeBusy || supaSyncing}
                    onClick={() => {
                      setLiveProbeBusy(true);
                      const run =
                        syncSnapshot.supabase.configured && syncSnapshot.modes.supabaseEnabled
                          ? syncWithSupabase()
                          : checkAndSyncLive();
                      void Promise.resolve(run).finally(() => setLiveProbeBusy(false));
                    }}
                    className="inline-flex items-center justify-center gap-1 py-1.5 px-2 rounded-lg text-[11px] font-bold bg-emerald-600 text-white hover:bg-emerald-700 cursor-pointer disabled:opacity-60"
                  >
                    <Icon name="sync" className={`w-[14px] h-[14px] ${liveProbeBusy || supaSyncing ? 'animate-spin' : ''}`} aria-hidden="true" />
                    <span>{liveProbeBusy || supaSyncing ? 'در حال پایش...' : 'تست و همگام‌سازی'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setRoleOpen(false);
                      if (onOpenSyncSettings) {
                        onOpenSyncSettings();
                      } else {
                        onOpenSettings();
                      }
                    }}
                    className="text-center py-1.5 px-2 rounded-lg text-[11px] font-bold text-light-primary dark:text-dark-primary bg-light-primary/8 dark:bg-dark-primary-container/15 hover:bg-light-primary/15 cursor-pointer"
                  >
                    تنظیمات ابری
                  </button>
                </div>
              </div>

              {/* Operator & Role Switcher */}
              <div className="px-2 pt-0.5 text-[11px] text-light-on-surface-variant dark:text-dark-on-surface-variant flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 min-w-0 truncate">
                  {operatorPhotoUrl && (
                    <img
                      src={operatorPhotoUrl}
                      alt={operatorName}
                      className="w-4 h-4 rounded-full object-cover shrink-0"
                    />
                  )}
                  <span className="truncate">اپراتور: <strong className="text-light-on-surface dark:text-dark-on-surface">{operatorName}</strong></span>
                </span>
                <span className="text-[11px] shrink-0">{USER_ROLE_LABELS[role]}</span>
              </div>
              <div className="flex flex-col gap-0.5">
                {(Object.keys(USER_ROLE_LABELS) as UserRole[]).map((rk) => (
                  <button
                    key={rk}
                    type="button"
                    onClick={() => {
                      onChangeRole(rk);
                      setRoleOpen(false);
                    }}
                    className={`text-right px-2.5 py-1.5 rounded-lg text-[11.5px] flex items-center justify-between cursor-pointer ${
                      role === rk
                        ? 'bg-light-primary/10 dark:bg-dark-primary-container/20 text-light-primary dark:text-dark-primary font-bold'
                        : 'text-light-on-surface dark:text-dark-on-surface hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container'
                    }`}
                  >
                    <span>{USER_ROLE_LABELS[rk]}</span>
                    {role === rk && (
                      <Icon name="check" className="w-[14px] h-[14px]" aria-hidden="true" />
                    )}
                  </button>
                ))}
              </div>
              {onToggleShowAllModules && (
                <button
                  type="button"
                  onClick={() => onToggleShowAllModules()}
                  className="mt-0.5 border-t border-light-outline-variant dark:border-dark-outline-variant text-right px-2.5 py-1.5 rounded-lg text-[11px] font-semibold text-light-tertiary dark:text-dark-tertiary flex items-center justify-between gap-1.5 hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container cursor-pointer"
                >
                  <span>{showAllModules ? 'نمای متمرکز نقش' : 'نمایش همه ۱۶ ماژول'}</span>
                  <Icon name={showAllModules ? 'filter_list' : 'apps'} className="w-[14px] h-[14px]" aria-hidden="true" />
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  setRoleOpen(false);
                  onLockSession();
                }}
                className="border-t border-light-outline-variant dark:border-dark-outline-variant text-right px-2.5 py-1.5 rounded-lg text-[11.5px] text-warning flex items-center gap-1.5 hover:bg-warning-container/40 cursor-pointer"
              >
                <Icon name="lock" className="w-[14px] h-[14px]" aria-hidden="true" />
                <span>قفل فوری جلسه</span>
              </button>
            </ViewportPopover>
          )}
        </div>
            );
          }

          if (actionId === 'settings') {
            const hasToolsMenu = (uiLayout.headerActions ?? []).includes('tools_menu');
            return (
        <motion.button
          key="settings"
          type="button"
          whileHover={allowed ? { scale: 1.05, rotate: 22 } : undefined}
          whileTap={allowed ? { scale: 0.93 } : undefined}
          transition={BH_TRANSITION_FAST}
          onClick={onOpenSettings}
          aria-label="تنظیمات سیستم"
          title="تنظیمات سیستم (پوسته، RBAC، قالب فاکتور، پشتیبان)"
          className={`${hasToolsMenu ? 'hidden sm:inline-flex' : 'inline-flex'} items-center justify-center w-8 h-8 rounded-full text-[var(--aura-text-secondary)] hover:text-[var(--aura-text-primary)] hover:bg-[var(--aura-surface-hover)] cursor-pointer shrink-0 transition-colors`}
        >
          <Icon name="settings" className="w-[16px] h-[16px]" aria-hidden="true" />
        </motion.button>
            );
          }

          return null;
        })}
      </div>
      </div>
    </header>

    <HeaderMobileDock
      activeTab={activeTab}
      onSelectTab={onSelectTab}
      visibleMobileDockNav={visibleMobileDockNav}
      overflowMobilePrimaryNav={overflowMobilePrimaryNav}
      visibleSecondaryNav={visibleSecondaryNav}
      isMobileMoreActive={isMobileMoreActive}
      moreModulesOpen={mobileMoreOpen}
      allowMorePopover={!isDesktopLg}
      setMoreModulesOpen={setMobileMoreOpen}
      showAllModules={showAllModules}
      onToggleShowAllModules={onToggleShowAllModules}
      onOpenSettings={onOpenSettings}
      onOpenAi={onOpenAi}
      closeAllMenus={closeAllMenus}
      onPrepareMoreToggle={() => {
        setNotifOpen(false);
        setRoleOpen(false);
        setToolsOpen(false);
        setDesktopMoreOpen(false);
        setCompanyMenuOpen(false);
      }}
      mobileTrackRef={mobileTrackRef}
      mobileMoreRef={mobileMoreRef}
      mobileBtnRefs={mobileBtnRefs}
      mobilePill={mobilePill}
    />
    </>
  );
};
