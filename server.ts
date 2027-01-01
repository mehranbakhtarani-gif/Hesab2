import 'dotenv/config';
import express from 'express';
import type { Request, Response } from 'express';
import crypto from 'crypto';
import fs from 'fs/promises';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';
import { createCloudRouter } from './src/server/cloudRoutes.ts';
import { createRatesRouter } from './src/server/ratesRoutes.ts';
import {
  isValidLocalDeviceId,
  issueLocalSessionToken,
  requireAuth,
  type AuthRequest,
} from './src/middleware/auth.ts';

const aiRateBuckets = new Map<string, { count: number; resetAt: number }>();

function aiRateLimit(maxPerMinute = 30) {
  return (req: AuthRequest, res: Response, next: () => void) => {
    const key = req.user?.uid || req.ip || 'anonymous';
    const now = Date.now();
    const bucket = aiRateBuckets.get(key);
    if (!bucket || now >= bucket.resetAt) {
      aiRateBuckets.set(key, { count: 1, resetAt: now + 60_000 });
      next();
      return;
    }
    if (bucket.count >= maxPerMinute) {
      res.status(429).json({
        ok: false,
        code: 'RATE_LIMITED',
        error: 'تعداد درخواست‌های هوش مصنوعی در دقیقه بیش از حد مجاز است. لطفاً کمی بعد دوباره تلاش کنید.',
      });
      return;
    }
    bucket.count += 1;
    next();
  };
}

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = 3000;
const isProd = process.env.NODE_ENV === 'production';

function createGeminiClient(): GoogleGenAI | null {
  const apiKey = (process.env.GEMINI_API_KEY || '').trim();
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    return null;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function classifyGeminiError(err: unknown): { status: number; code: string; message: string } {
  const raw = err instanceof Error ? err.message : String(err ?? 'Unknown error');
  if (/API_KEY_INVALID|API key not valid/i.test(raw)) {
    return {
      status: 400,
      code: 'API_KEY_INVALID',
      message: 'کلید Gemini API نامعتبر است. لطفاً کلید را در بخش Settings > Secrets بررسی کنید.',
    };
  }
  if (/PERMISSION_DENIED|403/.test(raw)) {
    return {
      status: 403,
      code: 'PERMISSION_DENIED',
      message: 'دسترسی کلید Gemini API رد شد. لطفاً کلید یا دسترسی را در Settings > Secrets بررسی کنید.',
    };
  }
  if (/RESOURCE_EXHAUSTED|429/.test(raw)) {
    return {
      status: 429,
      code: 'RESOURCE_EXHAUSTED',
      message: 'سهمیه Gemini API موقتاً تکمیل شده است. می‌توانید چند لحظه دیگر تلاش کنید یا از موتور بومی آفلاین استفاده کنید.',
    };
  }
  if (/fetch failed|ENOTFOUND|ECONNREFUSED|ETIMEDOUT|EAI_AGAIN|network|offline/i.test(raw)) {
    return {
      status: 503,
      code: 'NETWORK_UNAVAILABLE',
      message: 'امکان اتصال سرور به شبکه Gemini وجود ندارد. در حالت آفلاین می‌توانید از موتور بومی (Local-SLM) استفاده کنید.',
    };
  }
  return {
    status: 502,
    code: 'UPSTREAM_ERROR',
    message: `خطا در ارتباط با سرویس هوش مصنوعی Gemini: ${raw}`,
  };
}

function parseGeminiJsonOutput<T extends Record<string, unknown>>(rawText: string): T | null {
  const trimmed = rawText.trim();
  if (!trimmed) return null;
  const fencedMatch = /^```(?:json)?\s*([\s\S]*?)\s*```$/i.exec(trimmed);
  const candidate = fencedMatch ? fencedMatch[1].trim() : trimmed;
  try {
    const parsed = JSON.parse(candidate);
    return parsed && typeof parsed === 'object' ? (parsed as T) : null;
  } catch {
    const firstBrace = candidate.indexOf('{');
    const lastBrace = candidate.lastIndexOf('}');
    if (firstBrace >= 0 && lastBrace > firstBrace) {
      try {
        const sliced = JSON.parse(candidate.slice(firstBrace, lastBrace + 1));
        return sliced && typeof sliced === 'object' ? (sliced as T) : null;
      } catch {
        return null;
      }
    }
    return null;
  }
}

let cachedFxRates: { fetchedAt: number; rates: Record<string, number> } | null = null;

export interface CreateServerAppOptions {
  enableVite?: boolean;
  serveDist?: boolean;
  meshSpoolFile?: string;
}

export async function createServerApp(options: CreateServerAppOptions = {}) {
  const app = express();
  app.use(express.json({ limit: '15mb' }));
  app.use('/api/cloud', createCloudRouter());
  app.use('/api/rates', createRatesRouter());

  // Health & API Capabilities Check
  app.get('/api/health', (_req: Request, res: Response) => {
    const hasGemini = Boolean(
      (process.env.GEMINI_API_KEY || '').trim() &&
        process.env.GEMINI_API_KEY !== 'MY_GEMINI_API_KEY'
    );
    res.json({
      ok: true,
      service: 'billion-hesab-erp-server',
      geminiConfigured: hasGemini,
      model: 'gemini-4-hydrogen',
      timestamp: new Date().toISOString(),
    });
  });

  // Short-lived local session token for offline-PIN unlocked devices (no Google/Firebase login required for AI)
  app.post('/api/auth/local-session', aiRateLimit(60), (req: Request, res: Response) => {
    const deviceId = typeof req.body?.deviceId === 'string' ? req.body.deviceId.trim() : '';
    if (!isValidLocalDeviceId(deviceId)) {
      res.status(400).json({ ok: false, error: 'شناسه دستگاه معتبر نیست.' });
      return;
    }
    const issued = issueLocalSessionToken(deviceId);
    res.json({
      ok: true,
      token: issued.token,
      expiresAt: issued.expiresAt,
      deviceId: issued.deviceId,
    });
  });

  // Live FX proxy endpoint (EUR/USD/AED/TRY/CNY reference spot rates)
  app.get('/api/live-fx', async (_req: Request, res: Response) => {
    const now = Date.now();
    if (cachedFxRates && now - cachedFxRates.fetchedAt < 5 * 60_000) {
      res.json({ ok: true, cached: true, rates: cachedFxRates.rates });
      return;
    }
    try {
      const resp = await fetch('https://open.er-api.com/v6/latest/USD', {
        signal: AbortSignal.timeout(4500),
      });
      if (!resp.ok) {
        throw new Error(`HTTP ${resp.status}`);
      }
      const data = (await resp.json()) as { rates?: Record<string, number> };
      const r = data.rates ?? {};
      const usdToIrr = 685_000;
      const computed = {
        USD: usdToIrr,
        EUR: r.EUR ? Math.round(usdToIrr / r.EUR) : 724_500,
        AED: r.AED ? Math.round(usdToIrr / r.AED) : 186_500,
        CNY: r.CNY ? Math.round(usdToIrr / r.CNY) : 94_800,
        TRY: r.TRY ? Math.round(usdToIrr / r.TRY) : 19_600,
        USDT: usdToIrr + 4_000,
      };
      cachedFxRates = { fetchedAt: now, rates: computed };
      res.json({ ok: true, cached: false, rates: computed });
    } catch (err) {
      res.status(502).json({
        ok: false,
        error: err instanceof Error ? err.message : 'دریافت نرخ لحظه‌ای ارز با خطا مواجه شد.',
      });
    }
  });

  // Real Server-Side Gemini AI Financial Copilot (Interactions API)
  app.post('/api/ai/copilot', requireAuth, aiRateLimit(30), async (req: AuthRequest, res: Response) => {
    const ai = createGeminiClient();
    if (!ai) {
      res.status(503).json({
        ok: false,
        code: 'MISSING_API_KEY',
        error:
          'کلید GEMINI_API_KEY روی سرور تنظیم نشده است. لطفاً کلید را در Settings > Secrets قرار دهید یا از موتور بومی آفلاین (Local-SLM) استفاده کنید.',
      });
      return;
    }

    const { prompt, financialContext, history, attachment } = req.body as {
      prompt?: string;
      financialContext?: unknown;
      history?: Array<{ role: 'user' | 'model'; text: string }>;
      attachment?: {
        name?: string;
        mimeType?: string;
        dataBase64?: string;
        textContent?: string;
      };
    };

    const hasAttachment = Boolean(
      attachment &&
        typeof attachment === 'object' &&
        ((typeof attachment.dataBase64 === 'string' && attachment.dataBase64.length > 0) ||
          (typeof attachment.textContent === 'string' && attachment.textContent.length > 0))
    );

    if ((!prompt || typeof prompt !== 'string' || !prompt.trim()) && !hasAttachment) {
      res.status(400).json({ ok: false, code: 'BAD_REQUEST', error: 'متن پرسش یا پیوست خالی است.' });
      return;
    }

    const safePrompt = (typeof prompt === 'string' ? prompt.trim() : '') || 'فایل یا تصویر پیوست‌شده را تحلیل کن و بهترین پیشنهاد یا تغییر مناسب را ارائه و اجرا کن.';

    // Validate optional attachment (strict MIME allowlist & 5 MB decoded cap)
    let multimodalImagePart: { type: 'image'; mime_type: string; data: string } | null = null;
    let attachmentTextSummary = '';
    if (hasAttachment && attachment) {
      const attName = String(attachment.name || 'file').replace(/[^\w.\-\u0600-\u06FF ]/g, '_').slice(0, 80);
      const rawMime = String(attachment.mimeType || '').toLowerCase();
      if (typeof attachment.dataBase64 === 'string' && attachment.dataBase64.length > 0) {
        const allowedImageMimes = ['image/png', 'image/jpeg', 'image/jpg', 'image/webp', 'image/gif'];
        const normalizedMime = rawMime === 'image/jpg' ? 'image/jpeg' : rawMime;
        if (!allowedImageMimes.includes(normalizedMime)) {
          res.status(400).json({
            ok: false,
            code: 'UNSUPPORTED_FILE',
            error: 'فرمت تصویر پیوست‌شده مجاز نیست (تنها PNG, JPEG, WEBP, GIF پشتیبانی می‌شود).',
          });
          return;
        }
        const cleanBase64 = attachment.dataBase64.replace(/^data:[^;]+;base64,/, '').trim();
        const estimatedBytes = Math.floor((cleanBase64.length * 3) / 4);
        if (estimatedBytes > 5 * 1024 * 1024) {
          res.status(413).json({
            ok: false,
            code: 'FILE_TOO_LARGE',
            error: 'حجم تصویر پیوست‌شده نباید از ۵ مگابایت بیشتر باشد.',
          });
          return;
        }
        multimodalImagePart = {
          type: 'image',
          mime_type: normalizedMime,
          data: cleanBase64,
        };
        attachmentTextSummary = `تصویر پیوست‌شده: ${attName} (${normalizedMime})`;
      } else if (typeof attachment.textContent === 'string' && attachment.textContent.length > 0) {
        const safeText = attachment.textContent.slice(0, 60000);
        attachmentTextSummary = `محتوای فایل پیوست‌شده (${attName} · ${rawMime || 'text/plain'}):\n${safeText}`;
      }
    }

    const systemInstruction = `شما دستیار ارشد هوش مصنوعی، مدیر مالی (CFO Copilot) و کنترل‌کننده کامل تمام ماژول‌ها و ظاهر سامانه جامع ERP «بیلیون حساب» هستید.
قوانین پاسخ‌گویی:
1. همیشه به فارسی رسمی، دقیق و ساختاریافته پاسخ دهید و تنها به اعداد و رکوردهای موجود در بافت زنده ERP یا فایل/تصویر پیوست‌شده استناد کنید.
2. شما به داده‌های زنده ALL ماژول‌ها دسترسی دارید: دفتر کل و اسناد (accounting)، فاکتورها و قیف فروش (invoices)، انبار FIFO و نقطه سفارش (inventory)، چک‌های صیادی و خزانه (treasury)، طرف‌حساب‌ها و اعتبارسنجی هوشمند ریسک (partiesAndCredit)، گردش‌کار تایید اسناد (approvals)، سرنخ‌ها و فرصت‌های فروش CRM (crm)، تیکت‌های خدمات پس از فروش و گارانتی (support)، درخواست خرید/استعلام/سفارش خرید/تطبیق سه‌جانبه/رتبه تامین‌کنندگان (procurement)، پورتال مشتریان و تامین‌کنندگان (portal)، فیلدهای سفارشی بدون کد و دسترسی فیلدی RBAC (customSchemaAndRbac)، هوش تجاری و پیش‌بینی رگرسیون فروش/اتمام موجودی/جریان نقدی ۳۰-۶۰-۹۰ روزه ریسک‌محور (predictiveBi)، و پرسنل/دارایی ثابت/قالب گزارش (hrAndAssets).
3. به محدودیت‌های دسترسی نقش فعال (currentRole و hiddenFieldsForCurrentRole) احترام بگذارید و هرگز اطلاعات فیلدهایی را که برای این نقش مخفی هستند افشا نکنید.
4. اگر کاربر فایل (CSV/JSON/TXT/XML) یا تصویر (فاکتور، رسید، اسکرین‌شات ظاهر برنامه، پالت رنگ) ارسال کرد، آن را با دقت تحلیل کنید و بهترین تحلیل یا تغییر مناسب را در uiCommands یا suggestedActions پیشنهاد و اجرا کنید.
5. علاوه بر تحلیل، می‌توانید مستقیم عملیات واقعی در ماژول‌های ERP انجام دهید (ثبت سرنخ CRM، ثبت تیکت پشتیبانی، ساخت درخواست خرید PR برای کالاهای پرریسک، افزودن فیلد سفارشی No-Code، باز کردن هر تب تنظیمات، ناوبری و تغییرات ظاهری).
ماژول‌های معتبر سامانه: overview, ledger, invoices, inventory, assets, parties, reports, accounts, currencies, audit, commercial, corporate, finance-ops, warehouse-crm, studio, settings.
کارت‌های معتبر داشبورد (overviewCard): riskAlerts, kpis, ledgers, hubMap, liquidity, calendar.
ویجت‌های معتبر هدر (widget): showClock, showAudioToggle, showCurrencyToggle, showQuickSearch.
آیکون‌های معتبر هدر (brandIconName): '', account_balance, analytics, auto_awesome, dashboard, payments, storefront, inventory_2, currency_exchange, verified_user, public, bolt, receipt_long, bar_chart, calculate, explore.
انواع مجاز uiCommands:
- create_crm_lead (leadName, leadCompany?, leadPhone?, leadCity?, estimatedValueIrr?)
- create_support_ticket (ticketPartyName, ticketSubject, ticketPriority?: عادی|فوری|بحرانی, ticketType?: فنی|گارانتی|شکایت|سایر)
- create_reorder_pr () — ساخت خودکار درخواست خرید (PR) از کالاهای کم‌موجود و پرریسک
- add_custom_field (fieldEntity: parties|invoices|inventory, fieldLabel, fieldType?: text|number|date|boolean)
- open_settings_tab (settingsTab: profile|company|invoice|schema|backup|p2p|diagnostics)
- export_report (reportKind: full_erp|parties|invoices|inventory|crm|support|procurement|predictive_bi) — دانلود مستقیم گزارش اکسل راست‌به‌چپ
- set_theme (mode: light | dark | aura)
- set_accent_preset (presetId: billion-crimson | apex-indigo | emerald-treasury | royal-sapphire | executive-amber)
- set_font_scale (scale: sm | md | lg)
- set_high_contrast (enabled: boolean)
- set_nav_layout (mode: rail | topbar)
- set_full_width (enabled: boolean)
- set_privacy_blur (enabled: boolean)
- set_table_density (density: comfortable | compact)
- set_currency_unit (unit: IRR | IRT)
- set_executive_mode (enabled: boolean)
- set_motion_level (level: full | subtle | off)
- set_ambient_atmosphere (atmosphere: default | paper | oled | calm-aurora | ocean-mist)
- set_show_all_modules (enabled: boolean)
- set_header_style (heightPx?: 48..76, headerStyle?: glass|solid|floating|minimal, brandIconName?: iconKey, brandShape?: circle|rounded|square|pill)
- set_nav_style (widthPx?: 216..340, navStyle?: pills|underline|minimal|boxed, navSize?: sm|md|lg, dockRadiusPx?: 12..32, dockHeightPx?: 50..72)
- set_card_style (radiusPx?: 8..28, cardDensity?: compact|normal|spacious, cardStyle?: glass|bordered|elevated|flat)
- toggle_nav_tab (tab, visible)
- move_nav_tab (tab, direction: up | down | first | last)
- toggle_topbar_widget (widget, visible)
- toggle_overview_card (card, visible)
- move_overview_card (card, direction: up | down | first | last)
- reset_ui_layout ()
- navigate (tab)
- open_tool (tool: customize_studio | settings | sync_settings | backup_settings | theme_settings | audit_log | calculator | time_machine | system_health | reconcile | quick_search | new_journal | new_invoice | offline_queue)`;

    const contextSummary = JSON.stringify(financialContext ?? {}, null, 0).slice(0, 24000);
    const historySnippet = Array.isArray(history)
      ? history
          .slice(-6)
          .map((h) => `${h.role === 'user' ? 'کاربر' : 'دستیار'}: ${h.text}`)
          .join('\n')
      : '';

    const composedText = [
      `بافت زنده داده‌های حسابداری:\n${contextSummary}`,
      historySnippet ? `تاریخچه گفتگوی اخیر:\n${historySnippet}` : '',
      attachmentTextSummary ? attachmentTextSummary : '',
      `پرسش یا فرمان کاربر:\n${safePrompt}`,
    ]
      .filter(Boolean)
      .join('\n\n');

    const interactionInput = multimodalImagePart
      ? [multimodalImagePart, { type: 'text' as const, text: composedText }]
      : composedText;

    try {
      const interaction = await ai.interactions.create({
        model: 'gemini-4-hydrogen',
        input: interactionInput,
        system_instruction: systemInstruction,
        store: false,
        generation_config: {
          thinking_level: 'low',
        },
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              reply: { type: 'string', description: 'تحلیل و پاسخ جامع فارسی برای مدیر مالی یا حسابدار' },
              suggestedActions: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    type: {
                      type: 'string',
                      description: 'یکی از navigate یا finalize_clean_drafts یا generate_debtor_reminders',
                    },
                    label: { type: 'string' },
                    module: { type: 'string' },
                  },
                  required: ['type', 'label'],
                },
              },
              uiCommands: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    type: { type: 'string' },
                    label: { type: 'string' },
                    mode: { type: 'string' },
                    presetId: { type: 'string' },
                    scale: { type: 'string' },
                    enabled: { type: 'boolean' },
                    visible: { type: 'boolean' },
                    tab: { type: 'string' },
                    widget: { type: 'string' },
                    card: { type: 'string' },
                    direction: { type: 'string' },
                    level: { type: 'string' },
                    atmosphere: { type: 'string' },
                    unit: { type: 'string' },
                    density: { type: 'string' },
                    tool: { type: 'string' },
                    heightPx: { type: 'number' },
                    headerStyle: { type: 'string' },
                    brandIconName: { type: 'string' },
                    brandShape: { type: 'string' },
                    widthPx: { type: 'number' },
                    navStyle: { type: 'string' },
                    navSize: { type: 'string' },
                    dockRadiusPx: { type: 'number' },
                    dockHeightPx: { type: 'number' },
                    radiusPx: { type: 'number' },
                    cardDensity: { type: 'string' },
                    cardStyle: { type: 'string' },
                    leadName: { type: 'string' },
                    leadCompany: { type: 'string' },
                    leadPhone: { type: 'string' },
                    leadCity: { type: 'string' },
                    estimatedValueIrr: { type: 'number' },
                    ticketPartyName: { type: 'string' },
                    ticketSubject: { type: 'string' },
                    ticketPriority: { type: 'string' },
                    ticketType: { type: 'string' },
                    fieldEntity: { type: 'string' },
                    fieldLabel: { type: 'string' },
                    fieldType: { type: 'string' },
                    reportKind: { type: 'string' },
                    settingsTab: { type: 'string' },
                  },
                  required: ['type', 'label'],
                },
              },
            },
            required: ['reply'],
          },
        },
      });

      const rawText = (interaction.output_text || '').trim();
      const parsedJson = parseGeminiJsonOutput<{
        reply?: string;
        suggestedActions?: Array<{ type: string; label: string; module?: string }>;
        uiCommands?: Array<Record<string, unknown>>;
      }>(rawText);
      const parsed = parsedJson ?? { reply: rawText || 'پاسخی از مدل دریافت نشد.' };

      res.json({
        ok: true,
        model: 'gemini-4-hydrogen',
        reply: parsed.reply || rawText,
        suggestedActions: Array.isArray(parsed.suggestedActions) ? parsed.suggestedActions : [],
        uiCommands: Array.isArray(parsed.uiCommands) ? parsed.uiCommands : [],
      });
    } catch (err) {
      const classified = classifyGeminiError(err);
      res.status(classified.status).json({
        ok: false,
        code: classified.code,
        error: classified.message,
      });
    }
  });

  // Real Server-Side Gemini Vision Receipt / Invoice OCR Scanner
  app.post('/api/ai/vision-scan', requireAuth, aiRateLimit(20), async (req: AuthRequest, res: Response) => {
    const ai = createGeminiClient();
    if (!ai) {
      res.status(503).json({
        ok: false,
        code: 'MISSING_API_KEY',
        error:
          'کلید GEMINI_API_KEY برای تحلیل تصویر با Gemini Vision تنظیم نشده است. لطفاً در Settings > Secrets بررسی کنید.',
      });
      return;
    }

    const { imageBase64, mimeType, note, scanMode } = req.body as {
      imageBase64?: string;
      mimeType?: string;
      note?: string;
      scanMode?: 'invoice' | 'cheque' | 'business_card' | 'pos_receipt';
    };

    if (!imageBase64 || typeof imageBase64 !== 'string') {
      res.status(400).json({ ok: false, code: 'BAD_REQUEST', error: 'تصویر معتبر ارسال نشده است.' });
      return;
    }

    const cleanBase64 = imageBase64.replace(/^data:[^;]+;base64,/, '');
    if (cleanBase64.length > 8 * 1024 * 1024) {
      res.status(413).json({
        ok: false,
        code: 'PAYLOAD_TOO_LARGE',
        error: 'حجم تصویر ارسالی بیش از حد مجاز است (حداکثر ۶ مگابایت).',
      });
      return;
    }
    const safeMime =
      mimeType && /^image\/(png|jpeg|jpg|webp)$/i.test(mimeType) ? mimeType : 'image/jpeg';

    const mode =
      scanMode === 'cheque' || scanMode === 'business_card' || scanMode === 'pos_receipt'
        ? scanMode
        : 'invoice';

    const modePrompt: Record<typeof mode, string> = {
      invoice: 'اطلاعات این تصویر فاکتور یا فیش مالی را به دقت استخراج کن و مبالغ را به ریال تبدیل کن.',
      cheque:
        'اطلاعات این تصویر چک صیادی ایرانی را استخراج کن: شناسه صیادی ۱۶ رقمی (فقط اگر کاملاً خواناست وگرنه خالی)، شماره چک، نام بانک، شعبه، تاریخ سررسید شمسی، نام صاحب چک یا در وجه، مبلغ به ریال و خلاصه فارسی.',
      business_card:
        'اطلاعات این کارت ویزیت را استخراج کن: نام شخص یا شرکت در partyName، شماره تلفن/موبایل، ایمیل، شهر، نشانی، کد ملی یا شناسه ملی و کد اقتصادی اگر درج شده بود. مبلغ را 0 برگردان.',
      pos_receipt:
        'اطلاعات این رسید کارتخوان (POS) یا فیش بانکی را استخراج کن: مبلغ به ریال، تاریخ شمسی، نام فروشگاه/پذیرنده در partyName، شماره پیگیری، شماره پایانه (terminalId) و ۴ رقم آخر کارت.',
    };

    try {
      const interaction = await ai.interactions.create({
        model: 'gemini-4-hydrogen',
        input: [
          {
            type: 'image',
            mime_type: safeMime,
            data: cleanBase64,
          },
          {
            type: 'text',
            text: modePrompt[mode] + (note ? ` توضیح کاربر: ${note}` : ''),
          },
        ],
        system_instruction:
          'شما متخصص OCR اسناد حسابداری ایرانی (فاکتور، چک صیادی، کارت ویزیت و رسید کارتخوان) هستید. مقادیر نامشخص یا ناخوانا را خالی بگذارید و هرگز شناسه صیادی یا عدد ساختگی تولید نکنید. اگر مبلغی وجود ندارد 0 برگردانید.',
        store: false,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              documentKind: {
                type: 'string',
                description: 'invoice یا cheque یا business_card یا pos_receipt یا receipt',
              },
              partyName: { type: 'string' },
              productOrDescription: { type: 'string' },
              dateShamsi: { type: 'string' },
              quantity: { type: 'number' },
              unitPriceIrr: { type: 'number' },
              totalAmountIrr: { type: 'number' },
              summary: { type: 'string' },
              // Optional Sayadi cheque fields
              chequeNumber: { type: 'string' },
              sayadiId: { type: 'string' },
              bankName: { type: 'string' },
              branchName: { type: 'string' },
              dueDateShamsi: { type: 'string' },
              chequeType: { type: 'string', description: 'دریافتنی یا پرداختنی' },
              // Optional business card fields
              contactPhone: { type: 'string' },
              contactEmail: { type: 'string' },
              nationalId: { type: 'string' },
              economicCode: { type: 'string' },
              city: { type: 'string' },
              address: { type: 'string' },
              // Optional POS receipt fields
              trackingNumber: { type: 'string' },
              cardLast4: { type: 'string' },
              terminalId: { type: 'string' },
            },
            required: ['documentKind', 'partyName', 'productOrDescription', 'totalAmountIrr', 'summary'],
          },
        },
      });

      const raw = (interaction.output_text || '{}').trim();
      const extracted = parseGeminiJsonOutput<Record<string, unknown>>(raw);
      if (!extracted) {
        res.status(502).json({
          ok: false,
          code: 'INVALID_AI_OUTPUT',
          error: 'خروجی تصویر از مدل قابل خواندن نبود؛ لطفاً تصویر واضح‌تری ارسال کنید.',
        });
        return;
      }
      res.json({ ok: true, model: 'gemini-4-hydrogen', extracted });
    } catch (err) {
      const classified = classifyGeminiError(err);
      res.status(classified.status).json({
        ok: false,
        code: classified.code,
        error: classified.message,
      });
    }
  });

  /* ============================================================================
   * AUTHENTICATED LAN / NETWORK MESH RELAY (/api/mesh/*)
   * ============================================================================ */
  const MESH_SPOOL_FILE = options.meshSpoolFile ?? '/tmp/billion-hesab-mesh-spool.json';
  const MAX_QUEUE_PER_DEVICE = 100;
  const MAX_SEEN_NONCES = 2000;
  const MAX_ENVELOPE_BYTES = 512 * 1024;

  interface RegisteredMeshDevice {
    deviceId: string;
    deviceName: string;
    publicKeyB64: string;
    fingerprint: string;
    deviceToken: string;
    pairedTokens: string[];
    updatedAt: string;
  }

  interface RelayEnvelope {
    messageId: string;
    fromDeviceId: string;
    fromName: string;
    targetDeviceId: string;
    relayViaDeviceId?: string;
    hopCount: number;
    nonce: string;
    type: 'PING' | 'STATE_DELTA' | 'HEALTH_PING' | 'HEALTH_ACK' | 'REVOKE_PEER';
    storageKey?: string;
    payload?: unknown;
    sentAt: string;
    enqueuedAt: string;
  }

  interface RelayAckReceipt {
    messageId: string;
    fromDeviceId: string;
    ackedByDeviceId: string;
    ackedAt: string;
  }

  interface MeshSpoolState {
    devices: Record<string, RegisteredMeshDevice>;
    revokedTokens: Record<string, string>;
    revokedDevices: Record<string, string>;
    inbox: Record<string, RelayEnvelope[]>;
    acks: Record<string, RelayAckReceipt[]>;
    seenNonces: Array<{ key: string; ts: number }>;
  }

  let meshSpool: MeshSpoolState = {
    devices: {},
    revokedTokens: {},
    revokedDevices: {},
    inbox: {},
    acks: {},
    seenNonces: [],
  };

  try {
    const raw = await fs.readFile(MESH_SPOOL_FILE, 'utf8');
    const parsed = JSON.parse(raw) as Partial<MeshSpoolState>;
    if (parsed && typeof parsed === 'object') {
      meshSpool = {
        devices: parsed.devices && typeof parsed.devices === 'object' ? parsed.devices : {},
        revokedTokens:
          parsed.revokedTokens && typeof parsed.revokedTokens === 'object'
            ? parsed.revokedTokens
            : {},
        revokedDevices:
          parsed.revokedDevices && typeof parsed.revokedDevices === 'object'
            ? parsed.revokedDevices
            : {},
        inbox: parsed.inbox && typeof parsed.inbox === 'object' ? parsed.inbox : {},
        acks: parsed.acks && typeof parsed.acks === 'object' ? parsed.acks : {},
        seenNonces: Array.isArray(parsed.seenNonces) ? parsed.seenNonces : [],
      };
    }
  } catch {
    // First boot or empty spool; keep fresh state
  }

  const persistMeshSpool = async () => {
    try {
      const tmpPath = `${MESH_SPOOL_FILE}.tmp`;
      await fs.writeFile(tmpPath, JSON.stringify(meshSpool), 'utf8');
      await fs.rename(tmpPath, MESH_SPOOL_FILE);
    } catch {
      // Ignore write failures in read-only environments; memory spool remains active
    }
  };

  const isValidMeshId = (val: unknown): val is string =>
    typeof val === 'string' && /^[a-zA-Z0-9_-]{3,80}$/.test(val.trim());

  const isValidMeshToken = (val: unknown): val is string =>
    typeof val === 'string' && val.trim().length >= 16 && val.trim().length <= 256;

  const extractBearerToken = (req: Request): string => {
    const auth = req.headers.authorization || '';
    const m = /^Bearer\s+(.+)$/i.exec(auth.trim());
    return m ? m[1].trim() : '';
  };

  const timingSafeEqualStr = (a: string, b: string): boolean => {
    if (!a || !b) return false;
    const bufA = Buffer.from(a, 'utf8');
    const bufB = Buffer.from(b, 'utf8');
    if (bufA.length !== bufB.length) return false;
    return crypto.timingSafeEqual(bufA, bufB);
  };

  const isTokenRevoked = (token: string): boolean =>
    Object.keys(meshSpool.revokedTokens).some((rt) => timingSafeEqualStr(rt, token));

  const authenticateDeviceBearer = (req: Request, deviceId: string): boolean => {
    const token = extractBearerToken(req);
    if (!token || isTokenRevoked(token)) return false;
    const dev = meshSpool.devices[deviceId];
    if (!dev) return false;
    return timingSafeEqualStr(dev.deviceToken, token);
  };

  app.get('/api/mesh/health', (_req: Request, res: Response) => {
    const queuedMessagesCount = Object.values(meshSpool.inbox).reduce(
      (s, list) => s + list.length,
      0
    );
    res.json({
      ok: true,
      service: 'billion-hesab-mesh-relay',
      deviceCount: Object.keys(meshSpool.devices).length,
      queuedMessagesCount,
      timestamp: new Date().toISOString(),
    });
  });

  app.post('/api/mesh/register', async (req: Request, res: Response) => {
    const body = req.body as {
      deviceId?: string;
      deviceName?: string;
      publicKeyB64?: string;
      fingerprint?: string;
      deviceToken?: string;
      pairedTokens?: unknown[];
    };

    if (!isValidMeshId(body.deviceId) || !isValidMeshToken(body.deviceToken)) {
      res.status(400).json({ ok: false, error: 'شناسه دستگاه یا توکن احراز هویت معتبر نیست.' });
      return;
    }
    const deviceId = body.deviceId.trim();
    if (meshSpool.revokedDevices[deviceId]) {
      res.status(403).json({ ok: false, error: 'این دستگاه در شبکه مش مسدود یا لغو شده است.' });
      return;
    }

    const deviceToken = body.deviceToken.trim();
    const existing = meshSpool.devices[deviceId];
    if (existing) {
      const bearer = extractBearerToken(req);
      const authOk =
        (bearer && timingSafeEqualStr(existing.deviceToken, bearer)) ||
        timingSafeEqualStr(existing.deviceToken, deviceToken);
      if (!authOk) {
        res.status(401).json({ ok: false, error: 'تطابق توکن دستگاه موجود تایید نشد.' });
        return;
      }
    }

    const pairedTokens = Array.isArray(body.pairedTokens)
      ? body.pairedTokens
          .filter((t): t is string => isValidMeshToken(t))
          .map((t) => t.trim())
          .slice(0, 32)
      : [];

    meshSpool.devices[deviceId] = {
      deviceId,
      deviceName:
        typeof body.deviceName === 'string' && body.deviceName.trim()
          ? body.deviceName.trim().slice(0, 80)
          : 'ایستگاه حسابداری',
      publicKeyB64:
        typeof body.publicKeyB64 === 'string' ? body.publicKeyB64.slice(0, 512) : '',
      fingerprint:
        typeof body.fingerprint === 'string' ? body.fingerprint.slice(0, 128) : '',
      deviceToken,
      pairedTokens,
      updatedAt: new Date().toISOString(),
    };
    await persistMeshSpool();

    res.json({
      ok: true,
      deviceId,
      pairedTokenCount: pairedTokens.length,
      registeredDevices: Object.keys(meshSpool.devices).length,
    });
  });

  app.post('/api/mesh/enqueue', async (req: Request, res: Response) => {
    const bearer = extractBearerToken(req);
    if (!bearer || isTokenRevoked(bearer)) {
      res.status(401).json({ ok: false, error: 'هدر Bearer نامعتبر یا منقضی شده است.' });
      return;
    }

    const rawSize = Buffer.byteLength(JSON.stringify(req.body ?? {}), 'utf8');
    if (rawSize > MAX_ENVELOPE_BYTES) {
      res.status(413).json({ ok: false, error: 'حجم بسته ارسالی از سقف ۵۱۲ کیلوبایت بیشتر است.' });
      return;
    }

    const body = req.body as {
      fromDeviceId?: string;
      fromName?: string;
      targetDeviceId?: string;
      relayViaDeviceId?: string;
      hopCount?: number;
      nonce?: string;
      type?: RelayEnvelope['type'];
      storageKey?: string;
      payload?: unknown;
      sentAt?: string;
    };

    if (!isValidMeshId(body.fromDeviceId) || !isValidMeshId(body.targetDeviceId)) {
      res.status(400).json({ ok: false, error: 'شناسه مبدا یا مقصد معتبر نیست.' });
      return;
    }
    if (typeof body.nonce !== 'string' || body.nonce.trim().length < 8 || body.nonce.length > 96) {
      res.status(400).json({ ok: false, error: 'شناسه یکتای ضدتکرار (nonce) نامعتبر است.' });
      return;
    }

    const fromDeviceId = body.fromDeviceId.trim();
    const targetDeviceId = body.targetDeviceId.trim();
    if (meshSpool.revokedDevices[fromDeviceId] || meshSpool.revokedDevices[targetDeviceId]) {
      res.status(403).json({ ok: false, error: 'ارسال بسته به یا از دستگاه لغوشده مجاز نیست.' });
      return;
    }

    const senderDev = meshSpool.devices[fromDeviceId];
    const targetDev = meshSpool.devices[targetDeviceId];
    const authorizedBySender = senderDev ? timingSafeEqualStr(senderDev.deviceToken, bearer) : false;
    const authorizedByTargetPaired = targetDev
      ? targetDev.pairedTokens.some((pt) => timingSafeEqualStr(pt, bearer)) ||
        timingSafeEqualStr(targetDev.deviceToken, bearer)
      : false;
    const authorizedBySenderPaired = senderDev
      ? senderDev.pairedTokens.some((pt) => timingSafeEqualStr(pt, bearer))
      : false;

    if (!authorizedBySender && !authorizedByTargetPaired && !authorizedBySenderPaired) {
      res.status(403).json({ ok: false, error: 'مجوز ارسال برای این زوج دستگاه تایید نشد.' });
      return;
    }

    const nonceKey = `${fromDeviceId}:${body.nonce.trim()}`;
    const nowMs = Date.now();
    meshSpool.seenNonces = meshSpool.seenNonces.filter((n) => nowMs - n.ts < 24 * 60 * 60_000);
    if (meshSpool.seenNonces.some((n) => n.key === nonceKey)) {
      res.status(409).json({ ok: false, error: 'بسته تکراری (Replay Detected) رد شد.' });
      return;
    }
    meshSpool.seenNonces.push({ key: nonceKey, ts: nowMs });
    if (meshSpool.seenNonces.length > MAX_SEEN_NONCES) {
      meshSpool.seenNonces = meshSpool.seenNonces.slice(-MAX_SEEN_NONCES);
    }

    const hopCount = Math.max(0, Math.min(1, Number(body.hopCount) || 0));
    const deliveryTarget =
      isValidMeshId(body.relayViaDeviceId) &&
      body.relayViaDeviceId.trim() !== targetDeviceId &&
      hopCount === 0 &&
      meshSpool.devices[body.relayViaDeviceId.trim()]
        ? body.relayViaDeviceId.trim()
        : targetDeviceId;

    const existingInbox = meshSpool.inbox[deliveryTarget] ?? [];
    if (existingInbox.length >= MAX_QUEUE_PER_DEVICE) {
      existingInbox.shift();
    }

    const messageId = `msg-${crypto.randomUUID()}`;
    const envelope: RelayEnvelope = {
      messageId,
      fromDeviceId,
      fromName:
        typeof body.fromName === 'string' && body.fromName.trim()
          ? body.fromName.trim().slice(0, 80)
          : senderDev?.deviceName ?? fromDeviceId,
      targetDeviceId,
      relayViaDeviceId: deliveryTarget !== targetDeviceId ? deliveryTarget : undefined,
      hopCount: deliveryTarget !== targetDeviceId ? 1 : hopCount,
      nonce: body.nonce.trim(),
      type: body.type ?? 'STATE_DELTA',
      storageKey: typeof body.storageKey === 'string' ? body.storageKey.slice(0, 80) : undefined,
      payload: body.payload,
      sentAt: typeof body.sentAt === 'string' ? body.sentAt : new Date().toISOString(),
      enqueuedAt: new Date().toISOString(),
    };

    existingInbox.push(envelope);
    meshSpool.inbox[deliveryTarget] = existingInbox;
    await persistMeshSpool();

    res.json({
      ok: true,
      messageId,
      queuedFor: deliveryTarget,
      hopCount: envelope.hopCount,
    });
  });

  app.get('/api/mesh/inbox', (req: Request, res: Response) => {
    const deviceId = typeof req.query.deviceId === 'string' ? req.query.deviceId.trim() : '';
    if (!isValidMeshId(deviceId)) {
      res.status(400).json({ ok: false, error: 'پارامتر deviceId معتبر نیست.' });
      return;
    }
    if (meshSpool.revokedDevices[deviceId]) {
      res.status(403).json({ ok: false, error: 'دستگاه لغو شده است.' });
      return;
    }
    if (!authenticateDeviceBearer(req, deviceId)) {
      res.status(401).json({ ok: false, error: 'احراز هویت صندوق پیام ناموفق بود.' });
      return;
    }
    const messages = meshSpool.inbox[deviceId] ?? [];
    res.json({
      ok: true,
      deviceId,
      messages,
    });
  });

  app.post('/api/mesh/ack', async (req: Request, res: Response) => {
    const body = req.body as { deviceId?: string; messageIds?: string[] };
    if (!isValidMeshId(body.deviceId) || !Array.isArray(body.messageIds)) {
      res.status(400).json({ ok: false, error: 'درخواست تایید دریافت معتبر نیست.' });
      return;
    }
    const deviceId = body.deviceId.trim();
    if (!authenticateDeviceBearer(req, deviceId)) {
      res.status(401).json({ ok: false, error: 'احراز هویت تایید دریافت ناموفق بود.' });
      return;
    }

    const ackSet = new Set(body.messageIds.filter((x): x is string => typeof x === 'string'));
    const current = meshSpool.inbox[deviceId] ?? [];
    const remaining: RelayEnvelope[] = [];
    const ackedAt = new Date().toISOString();
    let ackedCount = 0;

    for (const msg of current) {
      if (ackSet.has(msg.messageId)) {
        ackedCount += 1;
        const senderAcks = meshSpool.acks[msg.fromDeviceId] ?? [];
        senderAcks.push({
          messageId: msg.messageId,
          fromDeviceId: msg.fromDeviceId,
          ackedByDeviceId: deviceId,
          ackedAt,
        });
        meshSpool.acks[msg.fromDeviceId] = senderAcks.slice(-MAX_QUEUE_PER_DEVICE);
      } else {
        remaining.push(msg);
      }
    }

    meshSpool.inbox[deviceId] = remaining;
    await persistMeshSpool();
    res.json({ ok: true, ackedCount, remainingCount: remaining.length });
  });

  app.get('/api/mesh/acks', async (req: Request, res: Response) => {
    const deviceId = typeof req.query.deviceId === 'string' ? req.query.deviceId.trim() : '';
    if (!isValidMeshId(deviceId)) {
      res.status(400).json({ ok: false, error: 'پارامتر deviceId معتبر نیست.' });
      return;
    }
    if (!authenticateDeviceBearer(req, deviceId)) {
      res.status(401).json({ ok: false, error: 'احراز هویت دریافت رسید ناموفق بود.' });
      return;
    }
    const acks = meshSpool.acks[deviceId] ?? [];
    if (req.query.consume === '1' && acks.length > 0) {
      meshSpool.acks[deviceId] = [];
      await persistMeshSpool();
    }
    res.json({ ok: true, acks });
  });

  app.post('/api/mesh/revoke', async (req: Request, res: Response) => {
    const body = req.body as { deviceId?: string; targetDeviceId?: string; pairedToken?: string };
    if (!isValidMeshId(body.deviceId) || !isValidMeshId(body.targetDeviceId)) {
      res.status(400).json({ ok: false, error: 'شناسه دستگاه معتبر نیست.' });
      return;
    }
    const deviceId = body.deviceId.trim();
    const targetDeviceId = body.targetDeviceId.trim();
    if (!authenticateDeviceBearer(req, deviceId)) {
      res.status(401).json({ ok: false, error: 'احراز هویت لغو اتصال ناموفق بود.' });
      return;
    }

    const now = new Date().toISOString();
    meshSpool.revokedDevices[targetDeviceId] = now;
    if (isValidMeshToken(body.pairedToken)) {
      meshSpool.revokedTokens[body.pairedToken.trim()] = now;
    }
    meshSpool.inbox[targetDeviceId] = (meshSpool.inbox[targetDeviceId] ?? []).filter(
      (m) => m.fromDeviceId !== deviceId
    );
    meshSpool.inbox[deviceId] = (meshSpool.inbox[deviceId] ?? []).filter(
      (m) => m.fromDeviceId !== targetDeviceId
    );
    await persistMeshSpool();

    res.json({ ok: true, revokedDeviceId: targetDeviceId, revokedAt: now });
  });

  // =========================================================================
  // Real Iranian SMS Gateway Proxy (Kavenegar, SMS.ir, Melipayamak, IPPanel)
  // Credentials are strictly read from server environment variables.
  // =========================================================================
  type SmsProvider = 'kavenegar' | 'smsir' | 'melipayamak' | 'ippanel';

  const normalizeIranMobile = (raw: string): string | null => {
    const ascii = String(raw || '')
      .replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)))
      .replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
      .replace(/[\s\-()]/g, '');
    if (/^\+989\d{9}$/.test(ascii)) return `0${ascii.slice(3)}`;
    if (/^00989\d{9}$/.test(ascii)) return `0${ascii.slice(4)}`;
    if (/^989\d{9}$/.test(ascii)) return `0${ascii.slice(2)}`;
    if (/^09\d{9}$/.test(ascii)) return ascii;
    return null;
  };

  const readSmsConfig = (): {
    provider: SmsProvider | null;
    configured: boolean;
    apiKey: string;
    sender: string;
    username: string;
    password: string;
  } => {
    const rawProvider = (process.env.SMS_PROVIDER || '').trim().toLowerCase();
    const provider: SmsProvider | null =
      rawProvider === 'kavenegar' ||
      rawProvider === 'smsir' ||
      rawProvider === 'melipayamak' ||
      rawProvider === 'ippanel'
        ? rawProvider
        : null;
    const apiKey = (process.env.SMS_API_KEY || '').trim();
    const sender = (process.env.SMS_SENDER_NUMBER || '').trim();
    const username = (process.env.SMS_USERNAME || '').trim();
    const password = (process.env.SMS_PASSWORD || '').trim();

    let configured = false;
    if (provider === 'kavenegar') configured = Boolean(apiKey);
    if (provider === 'smsir') configured = Boolean(apiKey && sender);
    if (provider === 'melipayamak') configured = Boolean(username && password && sender);
    if (provider === 'ippanel') configured = Boolean(apiKey && sender);

    return { provider, configured, apiKey, sender, username, password };
  };

  app.get('/api/sms/status', (_req: Request, res: Response) => {
    const cfg = readSmsConfig();
    const senderMasked = cfg.sender
      ? cfg.sender.length > 6
        ? `${cfg.sender.slice(0, 4)}***${cfg.sender.slice(-2)}`
        : '***'
      : null;
    res.json({
      ok: true,
      configured: cfg.configured,
      provider: cfg.provider,
      senderMasked,
      supportedProviders: ['kavenegar', 'smsir', 'melipayamak', 'ippanel'],
      requiredEnvVars: ['SMS_PROVIDER', 'SMS_API_KEY', 'SMS_SENDER_NUMBER'],
    });
  });

  app.post('/api/sms/send', requireAuth, aiRateLimit(20), async (req: AuthRequest, res: Response) => {
    const cfg = readSmsConfig();
    if (!cfg.configured || !cfg.provider) {
      res.status(503).json({
        ok: false,
        code: 'SMS_NOT_CONFIGURED',
        error:
          'پنل پیامک روی سرور پیکربندی نشده است. متغیرهای SMS_PROVIDER و کلید API (و در صورت نیاز SMS_SENDER_NUMBER) را در تنظیمات سرور قرار دهید.',
      });
      return;
    }

    const body = (req.body ?? {}) as {
      recipients?: unknown;
      message?: unknown;
    };
    const rawMessage = typeof body.message === 'string' ? body.message.trim() : '';
    if (!rawMessage || rawMessage.length > 1000) {
      res.status(400).json({
        ok: false,
        code: 'INVALID_MESSAGE',
        error: 'متن پیامک باید بین ۱ تا ۱۰۰۰ کاراکتر باشد.',
      });
      return;
    }

    const rawList = Array.isArray(body.recipients)
      ? body.recipients
      : typeof body.recipients === 'string'
      ? [body.recipients]
      : [];
    const normalizedSet = new Set<string>();
    const invalidRecipients: string[] = [];
    for (const item of rawList.slice(0, 50)) {
      const s = typeof item === 'string' ? item : String(item ?? '');
      const mobile = normalizeIranMobile(s);
      if (mobile) normalizedSet.add(mobile);
      else if (s.trim()) invalidRecipients.push(s.trim());
    }
    const recipients = Array.from(normalizedSet);
    if (recipients.length === 0) {
      res.status(400).json({
        ok: false,
        code: 'INVALID_RECIPIENTS',
        error: 'حداقل یک شماره موبایل معتبر ایرانی (مانند 09121234567) وارد کنید.',
        invalidRecipients,
      });
      return;
    }

    const results: Array<{ receptor: string; ok: boolean; messageId?: string; error?: string }> = [];

    try {
      if (cfg.provider === 'kavenegar') {
        const params = new URLSearchParams({
          receptor: recipients.join(','),
          message: rawMessage,
          ...(cfg.sender ? { sender: cfg.sender } : {}),
        });
        const upstream = await fetch(
          `https://api.kavenegar.com/v1/${encodeURIComponent(cfg.apiKey)}/sms/send.json`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
            body: params.toString(),
            signal: AbortSignal.timeout(10_000),
          }
        );
        const data = (await upstream.json().catch(() => ({}))) as {
          return?: { status?: number; message?: string };
          entries?: Array<{ messageid?: number; receptor?: string }>;
        };
        if (upstream.ok && data.return?.status === 200) {
          for (const rec of recipients) {
            const entry = data.entries?.find((e) => e.receptor === rec);
            results.push({
              receptor: rec,
              ok: true,
              messageId: entry?.messageid ? String(entry.messageid) : undefined,
            });
          }
        } else {
          const msg = data.return?.message || `HTTP ${upstream.status}`;
          for (const rec of recipients) results.push({ receptor: rec, ok: false, error: msg });
        }
      } else if (cfg.provider === 'smsir') {
        const upstream = await fetch('https://api.sms.ir/v1/send/bulk', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-api-key': cfg.apiKey,
          },
          body: JSON.stringify({
            lineNumber: cfg.sender,
            messageText: rawMessage,
            mobiles: recipients,
          }),
          signal: AbortSignal.timeout(10_000),
        });
        const data = (await upstream.json().catch(() => ({}))) as {
          status?: number;
          message?: string;
          data?: { packId?: string; messageIds?: number[] };
        };
        if (upstream.ok && data.status === 1) {
          recipients.forEach((rec, i) => {
            results.push({
              receptor: rec,
              ok: true,
              messageId: data.data?.messageIds?.[i]
                ? String(data.data.messageIds[i])
                : data.data?.packId,
            });
          });
        } else {
          const msg = data.message || `HTTP ${upstream.status}`;
          for (const rec of recipients) results.push({ receptor: rec, ok: false, error: msg });
        }
      } else if (cfg.provider === 'ippanel') {
        const upstream = await fetch('https://edge.ippanel.com/v1/api/send', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: cfg.apiKey,
          },
          body: JSON.stringify({
            sending_type: 'webservice',
            from_number: cfg.sender,
            message: rawMessage,
            params: { recipients },
          }),
          signal: AbortSignal.timeout(10_000),
        });
        const data = (await upstream.json().catch(() => ({}))) as {
          meta?: { status?: boolean; message?: string };
          data?: { message_outbox_ids?: Array<string | number> };
        };
        if (upstream.ok && data.meta?.status !== false) {
          recipients.forEach((rec, i) => {
            results.push({
              receptor: rec,
              ok: true,
              messageId: data.data?.message_outbox_ids?.[i]
                ? String(data.data.message_outbox_ids[i])
                : undefined,
            });
          });
        } else {
          const msg = data.meta?.message || `HTTP ${upstream.status}`;
          for (const rec of recipients) results.push({ receptor: rec, ok: false, error: msg });
        }
      } else if (cfg.provider === 'melipayamak') {
        for (const rec of recipients) {
          const upstream = await fetch('https://rest.payamak-panel.com/api/SendSMS/SendSMS', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              username: cfg.username,
              password: cfg.password,
              to: rec,
              from: cfg.sender,
              text: rawMessage,
              isFlash: false,
            }),
            signal: AbortSignal.timeout(10_000),
          });
          const data = (await upstream.json().catch(() => ({}))) as {
            RetStatus?: number;
            Value?: string;
            StrRetStatus?: string;
          };
          if (upstream.ok && data.RetStatus === 1) {
            results.push({ receptor: rec, ok: true, messageId: data.Value });
          } else {
            results.push({
              receptor: rec,
              ok: false,
              error: data.StrRetStatus || `HTTP ${upstream.status}`,
            });
          }
        }
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'خطا در اتصال به وب‌سرویس پیامک';
      if (results.length === 0) {
        for (const rec of recipients) results.push({ receptor: rec, ok: false, error: msg });
      }
    }

    const sentCount = results.filter((r) => r.ok).length;
    res.status(sentCount > 0 ? 200 : 502).json({
      ok: sentCount > 0,
      provider: cfg.provider,
      sentCount,
      failedCount: results.length - sentCount,
      invalidRecipients,
      results,
    });
  });

  if (options.enableVite !== false) {
    const useProdStatic = options.serveDist ?? isProd;
    if (!useProdStatic) {
      const { createServer: createViteServer } = await import('vite');
      const vite = await createViteServer({
        server: {
          middlewareMode: true,
          hmr: false,
          ws: false,
        },
        appType: 'spa',
      });
      app.use(vite.middlewares);
    } else {
      const distDir = path.resolve(__dirname, 'dist');
      app.use(
        express.static(distDir, {
          setHeaders(res, filePath) {
            const base = path.basename(filePath);
            if (base === 'sw.js' || /^workbox-.*\.js$/i.test(base)) {
              res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
              res.setHeader('Service-Worker-Allowed', '/');
            } else if (base === 'manifest.webmanifest') {
              res.setHeader('Content-Type', 'application/manifest+json; charset=utf-8');
              res.setHeader('Cache-Control', 'no-cache');
            } else if (base === 'index.html') {
              res.setHeader('Cache-Control', 'no-cache');
            }
          },
        })
      );
      app.get('*', (req: Request, res: Response) => {
        if (
          req.path.startsWith('/assets/') ||
          req.path === '/sw.js' ||
          req.path === '/manifest.webmanifest' ||
          /\.(?:js|mjs|css|map|webmanifest|png|jpg|jpeg|webp|svg|ico|woff2?)$/i.test(req.path)
        ) {
          res.status(404).end();
          return;
        }
        res.setHeader('Cache-Control', 'no-cache');
        res.sendFile(path.join(distDir, 'index.html'));
      });
    }
  }

  return app;
}

export async function startServer() {
  const app = await createServerApp({ enableVite: true });
  return app.listen(PORT, '0.0.0.0', () => {
    console.log(`Billion Hesab server running on http://0.0.0.0:${PORT}`);
  });
}

const invokedEntryPath = process.argv[1] ? path.resolve(process.argv[1]) : '';
if (invokedEntryPath === path.resolve(__filename)) {
  startServer().catch((err) => {
    console.error('Failed to start server:', err);
    process.exit(1);
  });
}
