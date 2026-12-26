import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildMessengerShareUrls,
  DEFAULT_COMPANY_SETTINGS,
  formatInvoiceShareMessage,
  INITIAL_CHEQUES,
  INITIAL_INVENTORY,
  INITIAL_INVOICES,
  INITIAL_JOURNAL_ENTRIES,
} from '../domain/accountingData';
import {
  INITIAL_PARTIES,
  parseOfflineAiAppCommands,
  runLocalCopilotQuery,
} from '../services/enterpriseEngines';

test('parseOfflineAiAppCommands parses UI, appearance, layout, navigation, and sync controls', () => {
  const themeCmds = parseOfflineAiAppCommands('حالت شیشه‌ای اورا را فعال کن و رنگ زمردی بگذار');
  assert.ok(themeCmds.some((c) => c.type === 'set_theme' && c.mode === 'aura'));
  assert.ok(themeCmds.some((c) => c.type === 'set_accent_preset' && c.presetId === 'emerald-treasury'));

  const layoutCmds = parseOfflineAiAppCommands('فونت بزرگ و منوی بالای صفحه و تمام عرض کن');
  assert.ok(layoutCmds.some((c) => c.type === 'set_font_scale' && c.scale === 'lg'));
  assert.ok(layoutCmds.some((c) => c.type === 'set_nav_layout' && c.mode === 'topbar'));
  assert.ok(layoutCmds.some((c) => c.type === 'set_full_width' && c.enabled === true));

  const currencyAndPrivacy = parseOfflineAiAppCommands('واحد پول را به تومان تغییر بده و مبالغ را محرمانه مخفی کن');
  assert.ok(currencyAndPrivacy.some((c) => c.type === 'set_currency_unit' && c.unit === 'IRT'));
  assert.ok(currencyAndPrivacy.some((c) => c.type === 'set_privacy_blur' && c.enabled === true));

  const navCmds = parseOfflineAiAppCommands('برو به بخش گزارشات مالی');
  assert.ok(navCmds.some((c) => c.type === 'navigate' && c.tab === 'reports'));

  const syncCmds = parseOfflineAiAppCommands('پایگاه داده را همگام سازی کن');
  assert.ok(syncCmds.some((c) => c.type === 'run_sync'));
});

test('runLocalCopilotQuery executes direct UI commands and voice invoice drafting from chat', () => {
  const uiRes = runLocalCopilotQuery({
    query: 'تم تیره کن و پاسخ صوتی را فعال کن',
    journals: INITIAL_JOURNAL_ENTRIES,
    invoices: INITIAL_INVOICES,
    inventory: INITIAL_INVENTORY,
    cheques: INITIAL_CHEQUES,
    parties: INITIAL_PARTIES,
    currencyUnit: 'IRR',
  });
  assert.ok(uiRes.commands && uiRes.commands.length >= 2);
  assert.ok(uiRes.commands.some((c) => c.type === 'set_theme' && c.mode === 'dark'));
  assert.ok(uiRes.commands.some((c) => c.type === 'set_voice_output' && c.enabled === true));

  const draftRes = runLocalCopilotQuery({
    query: 'ثبت کن فروش 5 کارتن نخ پلی‌استر به مجتمع صنعتی کاوه فی 200 هزار تومان',
    journals: INITIAL_JOURNAL_ENTRIES,
    invoices: INITIAL_INVOICES,
    inventory: INITIAL_INVENTORY,
    cheques: INITIAL_CHEQUES,
    parties: INITIAL_PARTIES,
    currencyUnit: 'IRT',
  });
  assert.ok(draftRes.commands?.some((c) => c.type === 'create_voice_draft'));
});

test('SMS text formatting & messenger share URL helpers work cleanly', () => {
  const inv = INITIAL_INVOICES[0];
  const smsText = formatInvoiceShareMessage(inv, DEFAULT_COMPANY_SETTINGS, 'IRR');
  assert.ok(smsText.includes(inv.invoiceNumber));
  assert.ok(smsText.includes(inv.partyName));

  const urls = buildMessengerShareUrls('فاکتور آماده ارسال', '09123456789');
  assert.ok(urls.whatsappUrl.startsWith('https://wa.me/989123456789'));
  assert.ok(urls.telegramUrl.startsWith('https://t.me/share/url'));
});
