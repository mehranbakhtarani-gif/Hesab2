import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildFxRevaluationJournal,
  computeForeignMonetaryBalances,
  FX_GAIN_ACCOUNT,
  FX_LOSS_ACCOUNT,
  previewFxRevaluation,
} from '../services/fxRevaluationEngine';
import { parseOfflineAiAppCommands } from '../services/enterpriseEngines';
import {
  BACKGROUND_TEXTURE_OPTIONS,
  buildDeviceMediaCssBlock,
  clampUiNumber,
  clearDeviceScopedOverrides,
  DEFAULT_HEADER_ACTIONS,
  DEFAULT_UI_LAYOUT_PREFS,
  HEADER_ACTION_META,
  IRAN_FX_SITE_PRESETS,
  loadUiLayoutPrefs,
  MAX_MOBILE_DOCK_TABS,
  moveItemInList,
  NAV_TAB_ICON_CHOICES,
  resetUiLayoutPrefs,
  resolveScopedUiOption,
  resolveScopedUiValue,
  saveUiLayoutPrefs,
  updateScopedUiPrefs,
} from '../storage/uiLayoutPrefs';
import fs from 'node:fs';
import path from 'node:path';
import {
  getAdaptiveStarterPrompts,
  getBehaviorProfile,
  getContextualHoverHint,
  getProficiencySummary,
  isBehaviorLearningPaused,
  recordUserBehaviorEvent,
  resetBehaviorProfile,
  setBehaviorLearningPaused,
} from '../services/aiBehaviorCoach';
import { evaluateCalculatorExpression } from '../utils/safeCalculator';
import type { InvoiceRecord, JournalEntry } from '../domain/types';

const makeFxInvoice = (overrides: Partial<InvoiceRecord>): InvoiceRecord => ({
  id: 'inv-fx-1',
  invoiceNumber: 'INV-FX-101',
  invoiceType: 'sale',
  partyName: 'مشتری صادراتی نمونه',
  warehouse: 'انبار مرکزی',
  date: '1404/09/15',
  dueDate: '1404/12/20',
  subtotal: 1000 * 600000,
  discountAmount: 0,
  vatAmount: 0,
  amount: 1000 * 600000,
  paidAmount: 0,
  creditAmount: 1000 * 600000,
  currencyCode: 'USD',
  exchangeRate: 600000,
  foreignAmount: 1000,
  daysOverdue: 0,
  status: 'ارسال شده',
  paymentTerms: 'نسیه ارزی',
  items: [],
  ...overrides,
});

test('FX revaluation computes unrealized gain on receivable and loss on payable with exact double-entry balance', () => {
  const invoices: InvoiceRecord[] = [
    // Open USD receivable: 1000 USD booked at 600,000 IRR = 600,000,000 IRR
    // Revalued at 700,000 IRR = 700,000,000 IRR => +100,000,000 unrealized gain
    makeFxInvoice({ id: 'rec-1', invoiceNumber: 'S-100', invoiceType: 'sale', foreignAmount: 1000, exchangeRate: 600000, amount: 600000000, creditAmount: 600000000 }),
    // Partially paid USD payable: 500 USD booked at 600,000 IRR = 300M, 100M paid => 200M carrying (~333.33 USD open)
    // At 700,000 IRR => ~233,331,000 IRR => loss on payable!
    makeFxInvoice({ id: 'pay-1', invoiceNumber: 'P-200', invoiceType: 'purchase', partyName: 'تامین‌کننده خارجی', foreignAmount: 500, exchangeRate: 600000, amount: 300000000, paidAmount: 100000000, creditAmount: 200000000 }),
    // Settled invoice must be ignored
    makeFxInvoice({ id: 'settled-1', status: 'تسویه شده' }),
    // Domestic IRR invoice must be ignored
    makeFxInvoice({ id: 'irr-1', currencyCode: 'IRR' }),
  ];

  const balances = computeForeignMonetaryBalances(invoices);
  assert.equal(balances.length, 2);

  const preview = previewFxRevaluation({
    invoices,
    existingJournals: [],
    closingRates: { USD: 700000 },
    fiscalYear: '1404',
  });

  assert.equal(preview.alreadyRevalued, false);
  assert.equal(preview.totalReceivableDeltaGainIrr, 100000000);
  assert.ok(preview.totalPayableDeltaLossIrr > 0);
  assert.equal(preview.netImpactIrr, preview.totalGainIrr - preview.totalLossIrr);

  const voucher = buildFxRevaluationJournal({
    preview,
    docNumber: '1404-999',
    date: '1404/12/29',
    isPeriodLocked: false,
  });

  assert.ok(voucher);
  assert.equal(voucher.reference, 'FXREV-1404');
  assert.equal(voucher.status, 'قطعی');
  assert.equal(voucher.debit, voucher.credit);

  const sumDr = (voucher.lineItems ?? []).reduce((s, l) => s + l.debit, 0);
  const sumCr = (voucher.lineItems ?? []).reduce((s, l) => s + l.credit, 0);
  assert.equal(sumDr, sumCr);
  assert.equal(sumDr, voucher.debit);
  assert.ok(voucher.lineItems?.some((l) => l.accountCode === FX_GAIN_ACCOUNT.code && l.credit === 100000000));
  assert.ok(voucher.lineItems?.some((l) => l.accountCode === FX_LOSS_ACCOUNT.code && l.debit > 0));
});

test('FX revaluation enforces locked-period and duplicate-run guards', () => {
  const invoices = [makeFxInvoice({})];
  const previewFresh = previewFxRevaluation({
    invoices,
    existingJournals: [],
    closingRates: { USD: 650000 },
    fiscalYear: '1404',
  });

  assert.throws(() =>
    buildFxRevaluationJournal({
      preview: previewFresh,
      docNumber: '100',
      date: '1404/12/29',
      isPeriodLocked: true,
    })
  );

  const existing: JournalEntry[] = [
    {
      id: 'j-prev',
      docNumber: '1404-888',
      date: '1404/12/29',
      description: 'تسعیر قبلی',
      accountCode: '10301',
      accountName: 'دریافتنی ارزی',
      debit: 1000,
      credit: 1000,
      status: 'قطعی',
      reference: 'FXREV-1404',
    },
  ];
  const previewDup = previewFxRevaluation({
    invoices,
    existingJournals: existing,
    closingRates: { USD: 650000 },
    fiscalYear: '1404',
  });
  assert.equal(previewDup.alreadyRevalued, true);
  assert.equal(previewDup.existingDocNumber, '1404-888');
  assert.throws(() =>
    buildFxRevaluationJournal({
      preview: previewDup,
      docNumber: '101',
      date: '1404/12/29',
    })
  );
});

test('Offline AI parser understands header icon/shape, sidebar width, and card style/radius commands', () => {
  const navCmds = parseOfflineAiAppCommands('عرض نوار ابزار را یکم بیشترش کن');
  const navCmd = navCmds.find((c) => c.type === 'set_nav_style');
  assert.ok(navCmd && navCmd.type === 'set_nav_style');
  assert.equal(navCmd.widthPx, 304);

  const headerCmds = parseOfflineAiAppCommands('شکل آیکون دست راست بالای صفحه تو هدر را مربعی کن و آیکون سپر بگذار');
  const headerCmd = headerCmds.find((c) => c.type === 'set_header_style');
  assert.ok(headerCmd && headerCmd.type === 'set_header_style');
  assert.equal(headerCmd.brandShape, 'square');
  assert.equal(headerCmd.brandIconName, 'verified_user');

  const cardCmds = parseOfflineAiAppCommands('گوشه کارت‌ها را گردتر کن و استایل کارت‌ها را برجسته کن');
  const cardCmd = cardCmds.find((c) => c.type === 'set_card_style');
  assert.ok(cardCmd && cardCmd.type === 'set_card_style');
  assert.equal(cardCmd.radiusPx, 26);
  assert.equal(cardCmd.cardStyle, 'elevated');
});

test('clampUiNumber enforces min/max bounds and safe fallback for layout customization', () => {
  assert.equal(clampUiNumber(10, 48, 76, 56), 48);
  assert.equal(clampUiNumber(999, 216, 340, 248), 340);
  assert.equal(clampUiNumber('bad', 8, 28, 20), 20);
  assert.equal(DEFAULT_UI_LAYOUT_PREFS.headerHeightPx, 56);
  assert.equal(DEFAULT_UI_LAYOUT_PREFS.navWidthPx, 248);
  assert.equal(DEFAULT_UI_LAYOUT_PREFS.cardRadiusPx, 20);
});

test('Safe calculator evaluator computes precedence, percentages, and rejects unsafe expressions', () => {
  assert.equal(evaluateCalculatorExpression('85000000 * 1.1'), 93500000);
  assert.equal(evaluateCalculatorExpression('100 + 200 * 3'), 700);
  assert.equal(evaluateCalculatorExpression('(100 + 200) * 3'), 900);
  assert.equal(evaluateCalculatorExpression('500000 * 9%'), 45000);
  assert.equal(evaluateCalculatorExpression('-15 + 40'), 25);
  assert.equal(evaluateCalculatorExpression('10 / 0'), null);
  assert.equal(evaluateCalculatorExpression('window.alert(1)'), null);
  assert.equal(evaluateCalculatorExpression(''), null);
});

test('Iranian FX presets expose 4 valid HTTPS market sources with unique ids', () => {
  assert.equal(IRAN_FX_SITE_PRESETS.length, 4);
  const ids = new Set(IRAN_FX_SITE_PRESETS.map((p) => p.id));
  assert.equal(ids.size, 4);
  for (const preset of IRAN_FX_SITE_PRESETS) {
    assert.ok(preset.url.startsWith('https://'));
    assert.ok(preset.name.length > 0);
    assert.ok(preset.domain.includes('.'));
  }
});

test('Expanded UI layout preferences clamp ranges, sanitize nav icons & textures, and reset cleanly', () => {
  assert.ok(BACKGROUND_TEXTURE_OPTIONS.some((o) => o.id === 'mesh'));
  assert.ok(NAV_TAB_ICON_CHOICES.some((o) => o.id === 'analytics'));

  const store = new Map<string, string>();
  const originalLocalStorage = (globalThis as { localStorage?: Storage }).localStorage;
  (globalThis as { localStorage?: Storage }).localStorage = {
    get length() {
      return store.size;
    },
    clear() {
      store.clear();
    },
    getItem(k: string) {
      return store.get(k) ?? null;
    },
    key(i: number) {
      return Array.from(store.keys())[i] ?? null;
    },
    removeItem(k: string) {
      store.delete(k);
    },
    setItem(k: string, v: string) {
      store.set(k, String(v));
    },
  };

  try {
    const saved = saveUiLayoutPrefs({
      ...DEFAULT_UI_LAYOUT_PREFS,
      headerRadiusPx: 99,
      headerTopGapPx: -5,
      headerBottomGapPx: 22,
      headerSideInsetPx: 20,
      showBrandSubtitle: false,
      navItemGapPx: 12,
      navTabIcons: {
        overview: 'analytics',
        invoices: 'not_a_valid_icon' as string,
      },
      dockBottomGapPx: 24,
      sectionGapPx: 26,
      pagePaddingPx: 28,
      glassBlurPx: 16,
      glassOpacityPct: 65,
      backgroundTexture: 'mesh',
    });

    assert.equal(saved.headerRadiusPx, 36);
    assert.equal(saved.headerTopGapPx, 0);
    assert.equal(saved.headerBottomGapPx, 22);
    assert.equal(saved.headerSideInsetPx, 20);
    assert.equal(saved.showBrandSubtitle, false);
    assert.equal(saved.navItemGapPx, 12);
    assert.deepEqual(saved.navTabIcons, { overview: 'analytics' });
    assert.equal(saved.dockBottomGapPx, 24);
    assert.equal(saved.sectionGapPx, 26);
    assert.equal(saved.pagePaddingPx, 28);
    assert.equal(saved.glassBlurPx, 16);
    assert.equal(saved.glassOpacityPct, 65);
    assert.equal(saved.backgroundTexture, 'mesh');

    const loaded = loadUiLayoutPrefs();
    assert.equal(loaded.headerBottomGapPx, 22);
    assert.equal(loaded.showBrandSubtitle, false);
    assert.deepEqual(loaded.navTabIcons, { overview: 'analytics' });
    assert.equal(loaded.backgroundTexture, 'mesh');

    const reset = resetUiLayoutPrefs();
    assert.deepEqual(reset.navTabIcons, {});
    assert.equal(reset.headerRadiusPx, DEFAULT_UI_LAYOUT_PREFS.headerRadiusPx);
    assert.equal(reset.showBrandSubtitle, true);
    assert.equal(reset.backgroundTexture, 'clean');
  } finally {
    (globalThis as { localStorage?: Storage }).localStorage = originalLocalStorage;
  }
});

test('Device-scoped UI overrides, bottom dock width/labels/7-tab cap, and adaptive AI coach persist cleanly', () => {
  const store = new Map<string, string>();
  const originalLocalStorage = (globalThis as { localStorage?: Storage }).localStorage;
  (globalThis as { localStorage?: Storage }).localStorage = {
    get length() {
      return store.size;
    },
    clear() {
      store.clear();
    },
    getItem(k: string) {
      return store.get(k) ?? null;
    },
    key(i: number) {
      return Array.from(store.keys())[i] ?? null;
    },
    removeItem(k: string) {
      store.delete(k);
    },
    setItem(k: string, v: string) {
      store.set(k, String(v));
    },
  };

  try {
    assert.equal(MAX_MOBILE_DOCK_TABS, 7);

    // Build device-scoped prefs and test clamping of 8th dock tab and dockWidthPct
    const withMobileDock = saveUiLayoutPrefs({
      ...DEFAULT_UI_LAYOUT_PREFS,
      mobileDockTabs: [
        'overview',
        'invoices',
        'inventory',
        'ledger',
        'assets',
        'parties',
        'reports',
        'currencies',
      ],
      dockWidthPct: 120,
      dockShowLabels: 'always',
      hoverCoachEnabled: false,
      deviceOverrides: {
        mobile: { dockHeightPx: 66, headerHeightPx: 52 },
        tablet: { dockWidthPct: 78 },
        desktop: { cardRadiusPx: 28 },
      },
    });

    assert.equal(withMobileDock.mobileDockTabs.length, 7);
    assert.equal(withMobileDock.mobileDockTabs.includes('currencies'), false);
    assert.equal(withMobileDock.dockWidthPct, 100);
    assert.equal(withMobileDock.dockShowLabels, 'always');
    assert.equal(withMobileDock.hoverCoachEnabled, false);

    assert.equal(resolveScopedUiValue(withMobileDock, 'mobile', 'dockHeightPx'), 66);
    assert.equal(resolveScopedUiValue(withMobileDock, 'tablet', 'dockHeightPx'), DEFAULT_UI_LAYOUT_PREFS.dockHeightPx);
    assert.equal(resolveScopedUiValue(withMobileDock, 'tablet', 'dockWidthPct'), 78);
    assert.equal(resolveScopedUiValue(withMobileDock, 'desktop', 'cardRadiusPx'), 28);

    const updatedDesktop = updateScopedUiPrefs(withMobileDock, 'desktop', { headerRadiusPx: 24 });
    assert.equal(resolveScopedUiValue(updatedDesktop, 'desktop', 'headerRadiusPx'), 24);
    assert.equal(resolveScopedUiValue(updatedDesktop, 'mobile', 'headerRadiusPx'), 0);

    const clearedMobile = clearDeviceScopedOverrides(updatedDesktop, 'mobile');
    assert.equal(clearedMobile.deviceOverrides?.mobile, undefined);
    assert.equal(resolveScopedUiValue(clearedMobile, 'mobile', 'dockHeightPx'), DEFAULT_UI_LAYOUT_PREFS.dockHeightPx);

    // Extended per-device scoped options (Header, Navigation, Cards + sidebar navWidthPx)
    const multiScoped = saveUiLayoutPrefs({
      ...DEFAULT_UI_LAYOUT_PREFS,
      deviceOverrides: {
        mobile: {
          headerStyle: 'floating',
          navStyle: 'boxed',
          dockShowLabels: 'icons',
          cardStyle: 'bordered',
          cardDensity: 'compact',
        },
        desktop: {
          navWidthPx: 300,
          headerStyle: 'solid',
          navSize: 'lg',
          cardStyle: 'elevated',
        },
      },
    });
    assert.equal(resolveScopedUiOption(multiScoped, 'mobile', 'headerStyle'), 'floating');
    assert.equal(resolveScopedUiOption(multiScoped, 'desktop', 'headerStyle'), 'solid');
    assert.equal(resolveScopedUiOption(multiScoped, 'all', 'headerStyle'), 'glass');
    assert.equal(resolveScopedUiOption(multiScoped, 'mobile', 'dockShowLabels'), 'icons');
    assert.equal(resolveScopedUiOption(multiScoped, 'mobile', 'cardStyle'), 'bordered');
    assert.equal(resolveScopedUiOption(multiScoped, 'desktop', 'cardStyle'), 'elevated');
    assert.equal(resolveScopedUiOption(multiScoped, 'desktop', 'navSize'), 'lg');
    assert.equal(resolveScopedUiValue(multiScoped, 'desktop', 'navWidthPx'), 300);
    assert.equal(resolveScopedUiValue(multiScoped, 'mobile', 'navWidthPx'), DEFAULT_UI_LAYOUT_PREFS.navWidthPx);

    // AI Behavior Coach tracking, proficiency progression & adaptive prompts
    for (let i = 0; i < 15; i += 1) {
      recordUserBehaviorEvent('tab_visit', i % 2 === 0 ? 'invoices' : 'ledger');
    }
    recordUserBehaviorEvent('customize_ui');
    recordUserBehaviorEvent('ai_query');

    const profile = getBehaviorProfile();
    assert.equal(profile.tabVisits.invoices, 8);
    assert.equal(profile.customizedCount, 1);
    assert.equal(profile.aiQueriesCount, 1);

    const proficiency = getProficiencySummary(profile);
    assert.equal(proficiency.level, 'intermediate');
    assert.ok(proficiency.topModules.length > 0);
    assert.equal(proficiency.topModules[0].tab, 'invoices');

    const starters = getAdaptiveStarterPrompts(
      'overview',
      ['خلاصه امروز را بگو'],
      { draftJournalsCount: 2, overdueInvoicesCount: 1, lowStockCount: 0, fxInvoicesCount: 1 },
      profile
    );
    assert.ok(starters.length <= 6);
    assert.ok(starters.some((p) => p.includes('پیش‌نویس')));
    assert.ok(starters.some((p) => p.includes('ارزی')));
    assert.ok(starters.some((p) => p.includes('سلیقه من')));

    const hint = getContextualHoverHint('customize_studio', profile);
    assert.ok(hint.title.length > 0 && hint.tip.length > 0);

    // Header button customization & header layout toggles (zen_toggle removed app-wide)
    assert.equal(HEADER_ACTION_META.length, 15);
    assert.equal(HEADER_ACTION_META.some((item) => (item.id as string) === 'zen_toggle'), false);
    assert.deepEqual(DEFAULT_UI_LAYOUT_PREFS.headerActions, DEFAULT_HEADER_ACTIONS);

    const customHeader = saveUiLayoutPrefs({
      ...DEFAULT_UI_LAYOUT_PREFS,
      showHeaderBrandTitle: false,
      showHeaderNav: false,
      compactHeaderTabs: true,
      headerActions: [
        'ai_assistant',
        'quick_entry',
        'notifications',
        'settings',
        'ai_assistant', // duplicate must be deduplicated
        'invalid_action' as never,
      ],
    });
    assert.equal(customHeader.showHeaderBrandTitle, false);
    assert.equal(customHeader.showHeaderNav, false);
    assert.equal(customHeader.compactHeaderTabs, true);
    assert.deepEqual(customHeader.headerActions, [
      'ai_assistant',
      'quick_entry',
      'notifications',
      'settings',
    ]);

    const reorderedHeader = moveItemInList(customHeader.headerActions, 'settings', 'up');
    assert.deepEqual(reorderedHeader, [
      'ai_assistant',
      'quick_entry',
      'settings',
      'notifications',
    ]);

    // Empty headerActions must keep at least ['tools_menu'] so user isn't locked out of tools
    const fallbackHeader = saveUiLayoutPrefs({
      ...customHeader,
      headerActions: [],
    });
    assert.deepEqual(fallbackHeader.headerActions, ['tools_menu']);

    const resetHeader = resetUiLayoutPrefs();
    assert.equal(resetHeader.showHeaderBrandTitle, true);
    assert.equal(resetHeader.showHeaderNav, true);
    assert.equal(resetHeader.compactHeaderTabs, false);
    assert.equal(resetHeader.showFloatingActionDock, true);
    assert.deepEqual(resetHeader.headerActions, DEFAULT_HEADER_ACTIONS);

    // Pause and reset AI behavior learning
    setBehaviorLearningPaused(true);
    assert.equal(isBehaviorLearningPaused(), true);
    const beforePausedCount = getBehaviorProfile().totalEvents;
    recordUserBehaviorEvent('tab_visit', 'reports');
    assert.equal(getBehaviorProfile().totalEvents, beforePausedCount);
    setBehaviorLearningPaused(false);
    assert.equal(isBehaviorLearningPaused(), false);
    const clearedProfile = resetBehaviorProfile();
    assert.equal(clearedProfile.totalEvents, 0);
    assert.equal(Object.keys(clearedProfile.tabVisits).length, 0);
  } finally {
    (globalThis as { localStorage?: Storage }).localStorage = originalLocalStorage;
  }
});

test('Every static Icon name across src/ is explicitly mapped in Icon.tsx ICON_MAP (no Circle fallback)', () => {
  const srcRoot = path.resolve(process.cwd(), 'src');
  const iconFile = fs.readFileSync(path.join(srcRoot, 'ui/components/Icon.tsx'), 'utf8');
  const iconMapBlock = iconFile.slice(
    iconFile.indexOf('ICON_MAP'),
    iconFile.indexOf('export interface IconProps')
  );
  const mapped = new Set(
    [...iconMapBlock.matchAll(/^\s*['"]?([a-zA-Z0-9_]+)['"]?\s*:/gm)].map((m) => m[1])
  );

  const walk = (dir: string): string[] => {
    const out: string[] = [];
    for (const entry of fs.readdirSync(dir)) {
      const full = path.join(dir, entry);
      if (fs.statSync(full).isDirectory()) out.push(...walk(full));
      else if (/\.(ts|tsx)$/.test(entry)) out.push(full);
    }
    return out;
  };

  const used = new Set<string>();
  for (const file of walk(srcRoot)) {
    const content = fs.readFileSync(file, 'utf8');
    for (const m of content.matchAll(/<Icon\b[^>]*name=["']([a-zA-Z0-9_]+)["']/g)) {
      used.add(m[1]);
    }
    for (const m of content.matchAll(/\bicon:\s*["']([a-zA-Z0-9_]+)["']/g)) {
      used.add(m[1]);
    }
    for (const m of content.matchAll(/<Icon\b[^>]*name=\{([^}]+)\}/g)) {
      for (const strLit of m[1].matchAll(/["']([a-zA-Z0-9_]+)["']/g)) {
        used.add(strLit[1]);
      }
    }
    for (const m of content.matchAll(/iconName:\s*["']([a-zA-Z0-9_]+)["']/g)) {
      used.add(m[1]);
    }
  }

  const missing = [...used].filter((name) => !mapped.has(name)).sort();
  assert.deepEqual(missing, []);
});

test('Expanded categorized Studio preferences clamp bounds, isolate device scopes, persist, and reset safely', () => {
  const store = new Map<string, string>();
  const originalLocalStorage = (globalThis as { localStorage?: Storage }).localStorage;
  (globalThis as { localStorage?: Storage }).localStorage = {
    get length() {
      return store.size;
    },
    clear() {
      store.clear();
    },
    getItem(k: string) {
      return store.get(k) ?? null;
    },
    key(i: number) {
      return Array.from(store.keys())[i] ?? null;
    },
    removeItem(k: string) {
      store.delete(k);
    },
    setItem(k: string, v: string) {
      store.set(k, String(v));
    },
  };

  try {
    let prefs = saveUiLayoutPrefs({
      ...DEFAULT_UI_LAYOUT_PREFS,
      backgroundTexture: 'diagonal',
      glassBlurPx: 99,
      glassOpacityPct: 2,
      ambientOrbsEnabled: false,
      cardDepthMode: 'deep',
      interactiveTiltEnabled: false,
      headerShadow: 'strong',
      stickyHeader: false,
      showCompanyBadge: true,
      tickerSpeed: 'fast',
      navIconSize: 'lg',
      dockAlign: 'spread',
      overviewGridCols: '3col',
      tableGridLines: true,
    });

    assert.equal(prefs.backgroundTexture, 'diagonal');
    assert.equal(prefs.glassBlurPx, 24);
    assert.equal(prefs.glassOpacityPct, 8);
    assert.equal(prefs.ambientOrbsEnabled, false);
    assert.equal(prefs.cardDepthMode, 'deep');
    assert.equal(prefs.interactiveTiltEnabled, false);
    assert.equal(prefs.headerShadow, 'strong');
    assert.equal(prefs.stickyHeader, false);
    assert.equal(prefs.showCompanyBadge, true);
    assert.equal(prefs.tickerSpeed, 'fast');
    assert.equal(prefs.navIconSize, 'lg');
    assert.equal(prefs.dockAlign, 'spread');
    assert.equal(prefs.overviewGridCols, '3col');
    assert.equal(prefs.tableGridLines, true);

    // Independent per-device overrides
    prefs = updateScopedUiPrefs(prefs, 'mobile', {
      cardStyle: 'bordered',
      dockAlign: 'center',
      ambientOrbsEnabled: true,
      glassOpacityPct: 45,
      stickyHeader: true,
    });
    prefs = updateScopedUiPrefs(prefs, 'tablet', {
      cardStyle: 'elevated',
      overviewGridCols: '2col',
      navIconSize: 'md',
    });
    prefs = updateScopedUiPrefs(prefs, 'desktop', {
      headerShadow: 'none',
      navWidthPx: 292,
      glassBlurPx: 14,
    });
    prefs = saveUiLayoutPrefs(prefs);

    const loaded = loadUiLayoutPrefs();
    assert.equal(loaded.backgroundTexture, 'diagonal');
    assert.equal(loaded.tickerSpeed, 'fast');
    assert.equal(resolveScopedUiOption(loaded, 'mobile', 'cardStyle'), 'bordered');
    assert.equal(resolveScopedUiOption(loaded, 'tablet', 'cardStyle'), 'elevated');
    assert.equal(resolveScopedUiOption(loaded, 'desktop', 'cardStyle'), 'glass');
    assert.equal(resolveScopedUiValue(loaded, 'mobile', 'glassOpacityPct'), 45);
    assert.equal(resolveScopedUiValue(loaded, 'desktop', 'glassBlurPx'), 14);
    assert.equal(resolveScopedUiValue(loaded, 'desktop', 'navWidthPx'), 292);
    assert.equal(resolveScopedUiOption(loaded, 'desktop', 'headerShadow'), 'none');
    assert.equal(resolveScopedUiOption(loaded, 'mobile', 'headerShadow'), 'strong');
    assert.equal(resolveScopedUiOption(loaded, 'tablet', 'overviewGridCols'), '2col');
    assert.equal(resolveScopedUiOption(loaded, 'desktop', 'overviewGridCols'), '3col');

    const clearedMobile = saveUiLayoutPrefs(clearDeviceScopedOverrides(loaded, 'mobile'));
    assert.equal(resolveScopedUiOption(clearedMobile, 'mobile', 'cardStyle'), 'glass');
    assert.equal(resolveScopedUiOption(clearedMobile, 'tablet', 'cardStyle'), 'elevated');

    const mobileCss = buildDeviceMediaCssBlock('mobile', loaded.deviceOverrides?.mobile ?? {}, loaded);
    assert.ok(mobileCss.includes('@media (max-width: 767px)'));
    assert.ok(mobileCss.includes('--bh-glass-opacity: 45%;'));
    assert.ok(mobileCss.includes('.glass-panel::before { display: none !important; }'));
    assert.ok(mobileCss.includes('.bh-bottom-dock { width: fit-content !important; }'));

    const desktopCss = buildDeviceMediaCssBlock('desktop', loaded.deviceOverrides?.desktop ?? {}, loaded);
    assert.ok(desktopCss.includes('@media (min-width: 1024px)'));
    assert.ok(desktopCss.includes('--bh-sidebar-width: 292px;'));
    assert.ok(desktopCss.includes('--bh-glass-blur: 14px;'));

    const reset = resetUiLayoutPrefs();
    assert.equal(reset.glassBlurPx, 2);
    assert.equal(reset.glassOpacityPct, 18);
    assert.equal(reset.ambientOrbsEnabled, true);
    assert.equal(reset.cardDepthMode, 'soft');
    assert.equal(reset.interactiveTiltEnabled, true);
    assert.equal(reset.headerShadow, 'soft');
    assert.equal(reset.stickyHeader, true);
    assert.equal(reset.showCompanyBadge, false);
    assert.equal(reset.tickerSpeed, 'normal');
    assert.equal(reset.navIconSize, 'md');
    assert.equal(reset.dockAlign, 'center');
    assert.equal(reset.overviewGridCols, 'auto');
    assert.equal(reset.tableGridLines, false);
    assert.deepEqual(reset.deviceOverrides, {});
  } finally {
    (globalThis as { localStorage?: Storage }).localStorage = originalLocalStorage;
  }
});

test('Scoped floating header CSS and new width/tab dimension preferences work accurately', () => {
  const floatingCss = buildDeviceMediaCssBlock('desktop', { headerStyle: 'floating' });
  assert.ok(floatingCss.includes('--bh-header-radius: 26px;'));
  assert.ok(floatingCss.includes('--bh-header-inset: 16px;'));
  assert.ok(floatingCss.includes('--bh-header-top-gap: 8px;'));
  assert.ok(floatingCss.includes('backdrop-filter: blur(18px)'));
  assert.ok(floatingCss.includes('max-width: min(1584px, calc(100% - 32px))'));

  const solidResetCss = buildDeviceMediaCssBlock('desktop', { headerStyle: 'solid' });
  assert.ok(solidResetCss.includes('max-width: none !important;'));
  assert.ok(solidResetCss.includes('backdrop-filter: none !important;'));

  const store = new Map<string, string>();
  const originalLocalStorage = (globalThis as { localStorage?: Storage }).localStorage;
  (globalThis as { localStorage?: Storage }).localStorage = {
    get length() {
      return store.size;
    },
    clear() {
      store.clear();
    },
    getItem(k: string) {
      return store.get(k) ?? null;
    },
    key(i: number) {
      return Array.from(store.keys())[i] ?? null;
    },
    removeItem(k: string) {
      store.delete(k);
    },
    setItem(k: string, v: string) {
      store.set(k, String(v));
    },
  };

  try {
    const saved = saveUiLayoutPrefs({
      ...DEFAULT_UI_LAYOUT_PREFS,
      headerMaxWidthPx: 500, // clamped to 920
      contentMaxWidthPx: 3000, // clamped to 1920
      navTabHeightPx: 10, // clamped to 26
      navTabPaddingPx: 40, // clamped to 22
    });
    assert.equal(saved.headerMaxWidthPx, 920);
    assert.equal(saved.contentMaxWidthPx, 1920);
    assert.equal(saved.navTabHeightPx, 26);
    assert.equal(saved.navTabPaddingPx, 22);

    const loaded = loadUiLayoutPrefs();
    assert.equal(loaded.headerMaxWidthPx, 920);
    assert.equal(loaded.contentMaxWidthPx, 1920);
    assert.equal(loaded.navTabHeightPx, 26);
    assert.equal(loaded.navTabPaddingPx, 22);

    const scopedCss = buildDeviceMediaCssBlock(
      'desktop',
      {
        headerMaxWidthPx: 1280,
        contentMaxWidthPx: 1440,
        navTabHeightPx: 38,
        navTabPaddingPx: 14,
      },
      DEFAULT_UI_LAYOUT_PREFS
    );
    assert.ok(scopedCss.includes('--bh-header-max-w: 1280px;'));
    assert.ok(scopedCss.includes('--bh-content-max-w: 1440px;'));
    assert.ok(scopedCss.includes('--bh-nav-tab-h: 38px;'));
    assert.ok(scopedCss.includes('--bh-nav-tab-px: 14px;'));
    assert.ok(floatingCss.includes('.bh-header-shell[data-full-width="true"]'));

    const navSizeCss = buildDeviceMediaCssBlock('desktop', {
      navSize: 'lg',
      navTabHeightPx: 42,
      navTabPaddingPx: 18,
    });
    assert.ok(navSizeCss.includes('font-size: 12.5px;'));
    assert.ok(!navSizeCss.includes('height: 2.35rem'));
    assert.ok(!navSizeCss.includes('padding-inline: 0.85rem'));

    const reset = resetUiLayoutPrefs();
    assert.equal(reset.headerMaxWidthPx, 1600);
    assert.equal(reset.contentMaxWidthPx, 1600);
    assert.equal(reset.navTabHeightPx, 32);
    assert.equal(reset.navTabPaddingPx, 10);
  } finally {
    (globalThis as { localStorage?: Storage }).localStorage = originalLocalStorage;
  }
});


