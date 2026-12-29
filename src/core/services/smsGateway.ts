import { normalizeDigitsToAscii } from '../domain/accountingData';
import { authFetch } from '../../lib/firebase';

export type SmsProviderId = 'kavenegar' | 'smsir' | 'melipayamak' | 'ippanel';

export interface SmsGatewayStatus {
  ok: boolean;
  configured: boolean;
  provider: SmsProviderId | null;
  senderMasked: string | null;
  supportedProviders: SmsProviderId[];
  requiredEnvVars: string[];
}

export interface SmsSendResultItem {
  receptor: string;
  ok: boolean;
  messageId?: string;
  error?: string;
}

export interface SmsSendResponse {
  ok: boolean;
  provider?: SmsProviderId;
  sentCount: number;
  failedCount: number;
  invalidRecipients?: string[];
  results: SmsSendResultItem[];
  error?: string;
  code?: string;
}

export const SMS_PROVIDER_LABELS: Record<SmsProviderId, string> = {
  kavenegar: 'کاوه‌نگار (Kavenegar)',
  smsir: 'اس‌ام‌اس دات‌آی‌آر (SMS.ir)',
  melipayamak: 'ملی‌پیامک (Melipayamak)',
  ippanel: 'فراز اس‌ام‌اس / IPPanel',
};

export function normalizeIranMobileClient(raw: string): string | null {
  const ascii = normalizeDigitsToAscii(String(raw ?? '')).replace(/[\s\-()]/g, '');
  if (/^\+989\d{9}$/.test(ascii)) return `0${ascii.slice(3)}`;
  if (/^00989\d{9}$/.test(ascii)) return `0${ascii.slice(4)}`;
  if (/^989\d{9}$/.test(ascii)) return `0${ascii.slice(2)}`;
  if (/^09\d{9}$/.test(ascii)) return ascii;
  return null;
}

export function renderSmsTemplate(
  template: string,
  vars: Record<string, string | number>
): string {
  return template.replace(/\{\{(\w+)\}\}/g, (_, key: string) =>
    key in vars ? String(vars[key]) : `{{${key}}}`
  );
}

export async function fetchSmsGatewayStatus(): Promise<SmsGatewayStatus> {
  try {
    const res = await fetch('/api/sms/status', {
      headers: { Accept: 'application/json' },
    });
    if (!res.ok) {
      throw new Error(`HTTP ${res.status}`);
    }
    return (await res.json()) as SmsGatewayStatus;
  } catch {
    return {
      ok: false,
      configured: false,
      provider: null,
      senderMasked: null,
      supportedProviders: ['kavenegar', 'smsir', 'melipayamak', 'ippanel'],
      requiredEnvVars: ['SMS_PROVIDER', 'SMS_API_KEY', 'SMS_SENDER_NUMBER'],
    };
  }
}

export async function sendRealSms(params: {
  recipients: string[];
  message: string;
}): Promise<SmsSendResponse> {
  try {
    const res = await authFetch('/api/sms/send', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(params),
    });
    const data = (await res.json().catch(() => ({}))) as Partial<SmsSendResponse>;
    return {
      ok: Boolean(data.ok),
      provider: data.provider,
      sentCount: data.sentCount ?? 0,
      failedCount: data.failedCount ?? 0,
      invalidRecipients: data.invalidRecipients ?? [],
      results: data.results ?? [],
      error: data.error,
      code: data.code,
    };
  } catch (err) {
    return {
      ok: false,
      sentCount: 0,
      failedCount: params.recipients.length,
      results: [],
      error: err instanceof Error ? err.message : 'ارتباط با سرور ارسال پیامک برقرار نشد.',
      code: 'NETWORK_ERROR',
    };
  }
}
