import express from 'express';
import type { Request, Response } from 'express';
import dns from 'dns/promises';
import net from 'net';

export interface FetchedRateItem {
  key: string;
  label: string;
  value: number;
  raw: string;
}

interface CacheEntry {
  fetchedAt: string;
  timestamp: number;
  sourceHost: string;
  items: FetchedRateItem[];
}

const CACHE_TTL_MS = 3 * 60_000;
const MAX_CACHE_ENTRIES = 40;
const MAX_RESPONSE_BYTES = 1_500_000;
const FETCH_TIMEOUT_MS = 6_000;
const MAX_REDIRECTS = 2;

const ratesCache = new Map<string, CacheEntry>();

const PERSIAN_DIGITS = '۰۱۲۳۴۵۶۷۸۹';
const ARABIC_DIGITS = '٠١٢٣٤٥٦٧٨٩';

function toAsciiDigits(input: string): string {
  let out = '';
  for (let i = 0; i < input.length; i += 1) {
    const ch = input[i];
    const pIdx = PERSIAN_DIGITS.indexOf(ch);
    if (pIdx !== -1) {
      out += String(pIdx);
      continue;
    }
    const aIdx = ARABIC_DIGITS.indexOf(ch);
    if (aIdx !== -1) {
      out += String(aIdx);
      continue;
    }
    out += ch;
  }
  return out;
}

function isBlockedIpv4(ip: string): boolean {
  const parts = ip.split('.').map((p) => Number(p));
  if (parts.length !== 4 || parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) {
    return true;
  }
  const [a, b] = parts;
  if (a === 0) return true; // 0.0.0.0/8
  if (a === 10) return true; // 10.0.0.0/8
  if (a === 100 && b >= 64 && b <= 127) return true; // 100.64.0.0/10 CGNAT
  if (a === 127) return true; // 127.0.0.0/8 loopback
  if (a === 169 && b === 254) return true; // 169.254.0.0/16 link-local & cloud metadata
  if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12
  if (a === 192 && b === 168) return true; // 192.168.0.0/16
  if (a === 192 && b === 0) return true; // 192.0.0.0/24
  if (a === 198 && (b === 18 || b === 19)) return true; // benchmarking
  if (a >= 224) return true; // multicast & reserved
  return false;
}

function isBlockedIpv6(rawIp: string): boolean {
  const ip = rawIp.toLowerCase().split('%')[0];
  if (ip === '::' || ip === '::1') return true;
  if (ip.startsWith('fc') || ip.startsWith('fd')) return true; // fc00::/7 ULA
  if (ip.startsWith('fe8') || ip.startsWith('fe9') || ip.startsWith('fea') || ip.startsWith('feb')) {
    return true; // fe80::/10 link-local
  }
  if (ip.startsWith('ff')) return true; // multicast
  if (ip.startsWith('::ffff:')) {
    const mapped = ip.slice(7);
    if (net.isIPv4(mapped)) return isBlockedIpv4(mapped);
  }
  return false;
}

function isBlockedIp(ip: string): boolean {
  const version = net.isIP(ip);
  if (version === 4) return isBlockedIpv4(ip);
  if (version === 6) return isBlockedIpv6(ip);
  return true;
}

async function assertSafePublicUrl(rawUrl: string): Promise<URL> {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    throw new Error('آدرس وب‌سایت نامعتبر است. لطفاً آدرس را با http:// یا https:// وارد کنید.');
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('تنها آدرس‌های http و https مجاز هستند.');
  }
  if (parsed.username || parsed.password) {
    throw new Error('آدرس واردشده نباید شامل نام کاربری یا رمز عبور باشد.');
  }

  const hostname = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (!hostname) {
    throw new Error('نام دامنه معتبر نیست.');
  }
  if (
    hostname === 'localhost' ||
    hostname.endsWith('.localhost') ||
    hostname.endsWith('.local') ||
    hostname.endsWith('.internal') ||
    hostname === 'metadata.google.internal'
  ) {
    throw new Error('دسترسی به آدرس‌های داخلی یا محلی مسدود است.');
  }

  if (net.isIP(hostname) !== 0) {
    if (isBlockedIp(hostname)) {
      throw new Error('دسترسی به نشانی‌های شبکه داخلی یا خصوصی مجاز نیست.');
    }
    return parsed;
  }

  let resolved: Array<{ address: string; family: number }>;
  try {
    resolved = await dns.lookup(hostname, { all: true });
  } catch {
    throw new Error('دامنه واردشده یافت نشد یا در دسترس نیست.');
  }

  if (!resolved.length) {
    throw new Error('پاسخی برای نشانی دامنه یافت نشد.');
  }
  for (const entry of resolved) {
    if (isBlockedIp(entry.address)) {
      throw new Error('این دامنه به یک نشانی شبکه داخلی اشاره دارد و مسدود شد.');
    }
  }

  return parsed;
}

async function readResponseWithCap(resp: globalThis.Response, capBytes: number): Promise<string> {
  const contentLength = Number(resp.headers.get('content-length') || '0');
  if (Number.isFinite(contentLength) && contentLength > capBytes) {
    throw new Error('حجم پاسخ سایت بیش از حد مجاز (۱.۵ مگابایت) است.');
  }

  if (!resp.body) {
    return (await resp.text()).slice(0, capBytes);
  }

  const reader = resp.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    if (value) {
      total += value.byteLength;
      if (total > capBytes) {
        void reader.cancel();
        throw new Error('حجم پاسخ سایت بیش از حد مجاز (۱.۵ مگابایت) است.');
      }
      chunks.push(value);
    }
  }

  const merged = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    merged.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return new TextDecoder('utf-8', { fatal: false }).decode(merged);
}

async function fetchSafeText(initialUrl: string): Promise<{ text: string; contentType: string; finalUrl: URL }> {
  let currentUrl = await assertSafePublicUrl(initialUrl);

  for (let hop = 0; hop <= MAX_REDIRECTS; hop += 1) {
    const resp = await fetch(currentUrl.toString(), {
      method: 'GET',
      redirect: 'manual',
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
      headers: {
        'User-Agent': 'BillionHesabRatesBot/1.0 (+price-ticker)',
        Accept: 'application/json, text/html, text/plain;q=0.9',
        'Accept-Language': 'fa-IR,fa;q=0.9,en;q=0.7',
      },
    });

    if (resp.status >= 300 && resp.status < 400) {
      const location = resp.headers.get('location');
      if (!location) {
        throw new Error('مسیر تغییرنشانی سایت نامعتبر بود.');
      }
      if (hop === MAX_REDIRECTS) {
        throw new Error('تعداد تغییرنشانی‌های سایت بیش از حد مجاز است.');
      }
      const nextUrl = new URL(location, currentUrl).toString();
      currentUrl = await assertSafePublicUrl(nextUrl);
      continue;
    }

    if (!resp.ok) {
      throw new Error(`سایت مقصد پاسخ خطا داد (کد ${resp.status}).`);
    }

    const contentType = (resp.headers.get('content-type') || '').toLowerCase();
    const text = await readResponseWithCap(resp, MAX_RESPONSE_BYTES);
    return { text, contentType, finalUrl: currentUrl };
  }

  throw new Error('دریافت اطلاعات از سایت مقصد کامل نشد.');
}

interface RatePattern {
  key: string;
  label: string;
  jsonKeys: RegExp;
  textPattern: RegExp;
  min: number;
  textMin: number;
  max: number;
}

const RATE_PATTERNS: RatePattern[] = [
  {
    key: 'USD',
    label: 'دلار آمریکا',
    jsonKeys: /^(usd|dollar|price_dollar_rl|price_dollar_dt|price_usd|us_dollar|دلار)$/i,
    textPattern: /(?:دلار(?:\s*آمریکا|\s*آزاد)?|\bUSD\b)[^0-9]{0,36}([0-9][0-9,.\s]{2,18})/gi,
    min: 0.1,
    textMin: 500,
    max: 50_000_000,
  },
  {
    key: 'EUR',
    label: 'یورو',
    jsonKeys: /^(eur|euro|price_eur|یورو)$/i,
    textPattern: /(?:یورو|\bEUR\b)[^0-9]{0,36}([0-9][0-9,.\s]{2,18})/gi,
    min: 0.1,
    textMin: 500,
    max: 50_000_000,
  },
  {
    key: 'AED',
    label: 'درهم امارات',
    jsonKeys: /^(aed|dirham|price_aed|درهم)$/i,
    textPattern: /(?:درهم(?:\s*امارات)?|\bAED\b)[^0-9]{0,36}([0-9][0-9,.\s]{2,18})/gi,
    min: 0.1,
    textMin: 500,
    max: 20_000_000,
  },
  {
    key: 'GBP',
    label: 'پوند انگلیس',
    jsonKeys: /^(gbp|pound|price_gbp|پوند)$/i,
    textPattern: /(?:پوند(?:\s*انگلیس)?|\bGBP\b)[^0-9]{0,36}([0-9][0-9,.\s]{2,18})/gi,
    min: 0.1,
    textMin: 500,
    max: 50_000_000,
  },
  {
    key: 'TRY',
    label: 'لیر ترکیه',
    jsonKeys: /^(try|lira|price_try|لیر)$/i,
    textPattern: /(?:لیر(?:\s*ترکیه)?|\bTRY\b)[^0-9]{0,36}([0-9][0-9,.\s]{1,18})/gi,
    min: 0.1,
    textMin: 200,
    max: 10_000_000,
  },
  {
    key: 'CNY',
    label: 'یوان چین',
    jsonKeys: /^(cny|yuan|price_cny|یوان)$/i,
    textPattern: /(?:یوان(?:\s*چین)?|\bCNY\b)[^0-9]{0,36}([0-9][0-9,.\s]{1,18})/gi,
    min: 0.1,
    textMin: 200,
    max: 20_000_000,
  },
  {
    key: 'USDT',
    label: 'تتر',
    jsonKeys: /^(usdt|tether|price_usdt|crypto-tether-irr|تتر)$/i,
    textPattern: /(?:تتر|\bUSDT\b)[^0-9]{0,36}([0-9][0-9,.\s]{1,18})/gi,
    min: 0.1,
    textMin: 500,
    max: 50_000_000,
  },
  {
    key: 'GOLD18',
    label: 'طلای ۱۸ عیار',
    jsonKeys: /^(geram18|gold18|gold_18|gold18k|geram_18|طلا|طلای_18)$/i,
    textPattern: /(?:طلای?\s*(?:18|۱۸)\s*عیار|هر\s*گرم\s*طلا)[^0-9]{0,36}([0-9][0-9,.\s]{3,18})/gi,
    min: 10_000,
    textMin: 10_000,
    max: 5_000_000_000,
  },
  {
    key: 'COIN',
    label: 'سکه امامی',
    jsonKeys: /^(sekee|sekeb|emami|coin|sekke|سکه)$/i,
    textPattern: /(?:سکه\s*(?:امامی|تمام|طرح\s*جدید))[^0-9]{0,36}([0-9][0-9,.\s]{4,18})/gi,
    min: 100_000,
    textMin: 100_000,
    max: 50_000_000_000,
  },
  {
    key: 'OUNCE',
    label: 'انس طلا',
    jsonKeys: /^(ons|ounce|xau|gold_ounce|انس)$/i,
    textPattern: /(?:انس\s*طلا|\bXAU\b)[^0-9]{0,36}([0-9][0-9,.\s]{2,18})/gi,
    min: 100,
    textMin: 100,
    max: 100_000,
  },
];

function parseNumericToken(rawToken: string): number | null {
  const ascii = toAsciiDigits(rawToken).replace(/[\s,٬]/g, '').trim();
  if (!ascii) return null;
  // Normalize lone thousands dots like "685.000" only if there are 3 digits after dot and no decimal intent
  const normalized =
    /^\d{1,3}(\.\d{3})+$/.test(ascii) ? ascii.replace(/\./g, '') : ascii;
  const num = Number(normalized);
  if (!Number.isFinite(num) || num <= 0) return null;
  return num;
}

function extractFromJson(data: unknown): FetchedRateItem[] {
  const found = new Map<string, FetchedRateItem>();
  let visited = 0;

  const walk = (node: unknown, depth: number) => {
    if (depth > 5 || visited > 600 || !node || typeof node !== 'object') return;
    visited += 1;

    if (Array.isArray(node)) {
      for (const el of node.slice(0, 60)) walk(el, depth + 1);
      return;
    }

    const record = node as Record<string, unknown>;
    for (const [k, v] of Object.entries(record)) {
      if (found.size >= 10) return;

      // Support APIs returning { rates: { EUR: 0.92, AED: 3.67 } }
      for (const pattern of RATE_PATTERNS) {
        if (found.has(pattern.key)) continue;
        if (pattern.jsonKeys.test(k)) {
          let numeric: number | null = null;
          if (typeof v === 'number' && Number.isFinite(v)) {
            numeric = v;
          } else if (typeof v === 'string') {
            numeric = parseNumericToken(v);
          } else if (v && typeof v === 'object') {
            const sub = v as Record<string, unknown>;
            const candidate = sub.p ?? sub.price ?? sub.value ?? sub.rate ?? sub.amount;
            if (typeof candidate === 'number') numeric = candidate;
            else if (typeof candidate === 'string') numeric = parseNumericToken(candidate);
          }
          if (numeric !== null && numeric >= pattern.min && numeric <= pattern.max) {
            found.set(pattern.key, {
              key: pattern.key,
              label: pattern.label,
              value: numeric,
              raw: String(numeric),
            });
          }
        }
      }

      if (v && typeof v === 'object') {
        walk(v, depth + 1);
      }
    }
  };

  walk(data, 0);
  return Array.from(found.values());
}

function stripHtmlToPlainText(html: string): string {
  return html
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<(script|style|noscript|svg|template)\b[^>]*>[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&zwnj;/gi, '\u200c')
    .replace(/&amp;/gi, '&')
    .replace(/&#(\d+);/g, (_m, code) => {
      const n = Number(code);
      return Number.isFinite(n) && n >= 32 && n <= 126 ? String.fromCharCode(n) : ' ';
    })
    .replace(/\s+/g, ' ')
    .trim();
}

function extractFromText(rawText: string): FetchedRateItem[] {
  const plain = toAsciiDigits(stripHtmlToPlainText(rawText));
  const found: FetchedRateItem[] = [];

  for (const pattern of RATE_PATTERNS) {
    const matcher = new RegExp(pattern.textPattern.source, 'gi');
    let match: RegExpExecArray | null;
    while ((match = matcher.exec(plain)) !== null) {
      if (!match[1]) continue;
      const tail = plain.slice(match.index + match[0].length, match.index + match[0].length + 4).trim();
      if (tail.startsWith('%')) continue;
      const numeric = parseNumericToken(match[1]);
      if (numeric === null || numeric < pattern.textMin || numeric > pattern.max) continue;
      found.push({
        key: pattern.key,
        label: pattern.label,
        value: numeric,
        raw: match[1].trim(),
      });
      break;
    }
  }

  return found;
}

function saveToCache(key: string, entry: CacheEntry) {
  if (ratesCache.size >= MAX_CACHE_ENTRIES) {
    const oldestKey = ratesCache.keys().next().value;
    if (oldestKey) ratesCache.delete(oldestKey);
  }
  ratesCache.set(key, entry);
}

export function createRatesRouter() {
  const router = express.Router();

  router.post('/fetch', async (req: Request, res: Response) => {
    const body = (req.body ?? {}) as { url?: unknown; force?: unknown };
    const rawUrl = typeof body.url === 'string' ? body.url.trim() : '';
    const force = Boolean(body.force);

    if (!rawUrl || rawUrl.length > 500) {
      res.status(400).json({
        ok: false,
        error: 'لطفاً یک آدرس وب‌سایت معتبر وارد کنید.',
      });
      return;
    }

    let normalizedUrl: string;
    try {
      const candidate = /^https?:\/\//i.test(rawUrl) ? rawUrl : `https://${rawUrl}`;
      const validated = await assertSafePublicUrl(candidate);
      normalizedUrl = validated.toString();
    } catch (err) {
      res.status(400).json({
        ok: false,
        error: err instanceof Error ? err.message : 'آدرس وب‌سایت مجاز نیست.',
      });
      return;
    }

    const now = Date.now();
    if (!force) {
      const cached = ratesCache.get(normalizedUrl);
      if (cached && now - cached.timestamp < CACHE_TTL_MS) {
        res.json({
          ok: true,
          cached: true,
          sourceHost: cached.sourceHost,
          fetchedAt: cached.fetchedAt,
          items: cached.items,
        });
        return;
      }
    }

    try {
      const { text, contentType, finalUrl } = await fetchSafeText(normalizedUrl);
      let items: FetchedRateItem[] = [];

      const looksLikeJson =
        contentType.includes('application/json') ||
        contentType.includes('+json') ||
        text.trimStart().startsWith('{') ||
        text.trimStart().startsWith('[');

      if (looksLikeJson) {
        try {
          const parsed = JSON.parse(text) as unknown;
          items = extractFromJson(parsed);
        } catch {
          items = extractFromText(text);
        }
      } else {
        items = extractFromText(text);
      }

      if (items.length === 0 && (finalUrl.hostname === 'tgju.org' || finalUrl.hostname.endsWith('.tgju.org'))) {
        try {
          const fallbackResp = await fetchSafeText('https://call5.tgju.org/ajax.json');
          const parsedFallback = JSON.parse(fallbackResp.text) as unknown;
          items = extractFromJson(parsedFallback);
        } catch {
          // ignore fallback error and report below if still empty
        }
      }

      if (items.length === 0) {
        res.status(422).json({
          ok: false,
          sourceHost: finalUrl.hostname,
          error:
            'قیمتی برای ارز یا طلا در محتوای قابل‌خواندن این صفحه پیدا نشد. اگر سایت با جاوااسکریپت لود می‌شود، یک آدرس API یا صفحه متنی/JSON دیگر وارد کنید.',
        });
        return;
      }

      const fetchedAt = new Date().toISOString();
      const entry: CacheEntry = {
        fetchedAt,
        timestamp: now,
        sourceHost: finalUrl.hostname,
        items,
      };
      saveToCache(normalizedUrl, entry);

      res.json({
        ok: true,
        cached: false,
        sourceHost: entry.sourceHost,
        fetchedAt: entry.fetchedAt,
        items: entry.items,
      });
    } catch (err) {
      const message =
        err instanceof Error && err.name === 'TimeoutError'
          ? 'زمان دریافت پاسخ از سایت مقصد به پایان رسید.'
          : err instanceof Error
          ? err.message
          : 'دریافت نرخ از سایت مقصد انجام نشد.';
      res.status(502).json({
        ok: false,
        error: message,
      });
    }
  });

  return router;
}
