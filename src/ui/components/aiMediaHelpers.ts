export type MediaPermissionState = 'unknown' | 'granted' | 'denied' | 'unsupported';

export interface MediaProbeResult {
  ok: boolean;
  state: MediaPermissionState;
  errorMessage?: string;
}

export interface BrowserSpeechRecognition {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  onresult: (ev: {
    results: ArrayLike<{ isFinal?: boolean; 0: { transcript: string } }>;
  }) => void;
  onerror: (ev?: { error?: string }) => void;
  onend: () => void;
  start: () => void;
  stop: () => void;
}

export function getSpeechRecognitionConstructor(): (new () => BrowserSpeechRecognition) | null {
  if (typeof window === 'undefined') return null;
  const win = window as unknown as {
    SpeechRecognition?: new () => BrowserSpeechRecognition;
    webkitSpeechRecognition?: new () => BrowserSpeechRecognition;
  };
  return win.SpeechRecognition || win.webkitSpeechRecognition || null;
}

/**
 * Probes microphone access explicitly via getUserMedia and immediately releases
 * hardware tracks so Web Speech Recognition can acquire the microphone cleanly.
 */
export async function probeMicrophonePermission(): Promise<MediaProbeResult> {
  if (typeof navigator === 'undefined') {
    return { ok: false, state: 'unsupported', errorMessage: 'محیط مرورگر در دسترس نیست.' };
  }
  const getUserMedia = navigator.mediaDevices?.getUserMedia?.bind(navigator.mediaDevices);
  if (!getUserMedia) {
    // Some headless or desktop wrappers expose SpeechRecognition without mediaDevices
    return { ok: true, state: 'unknown' };
  }
  try {
    const stream = await getUserMedia({ audio: true });
    stream.getTracks().forEach((track) => track.stop());
    return { ok: true, state: 'granted' };
  } catch (err) {
    const name = err instanceof DOMException ? err.name : '';
    if (name === 'NotAllowedError' || name === 'PermissionDeniedError' || name === 'SecurityError') {
      return {
        ok: false,
        state: 'denied',
        errorMessage:
          'دسترسی میکروفون مسدود است. لطفاً از آیکون قفل کنار آدرس مرورگر، مجوز میکروفون را روی «اجازه / Allow» بگذارید.',
      };
    }
    if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
      return {
        ok: false,
        state: 'unsupported',
        errorMessage: 'هیچ میکروفون فعالی روی دستگاه شناسایی نشد.',
      };
    }
    return {
      ok: false,
      state: 'unknown',
      errorMessage: 'آماده‌سازی میکروفون ناموفق بود؛ دسترسی صوتی دستگاه را بررسی کنید.',
    };
  }
}

/**
 * Opens a rear-facing camera stream if available and returns it for live snapshot preview.
 * Caller is responsible for stopping tracks when finished.
 */
export async function openLiveCameraStream(): Promise<{
  stream: MediaStream | null;
  state: MediaPermissionState;
  errorMessage?: string;
}> {
  if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
    return {
      stream: null,
      state: 'unsupported',
      errorMessage: 'دوربین زنده در این مرورگر پشتیبانی نمی‌شود؛ از دکمه انتخاب تصویر استفاده کنید.',
    };
  }
  try {
    const stream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } },
      audio: false,
    });
    return { stream, state: 'granted' };
  } catch (err) {
    const name = err instanceof DOMException ? err.name : '';
    if (name === 'NotAllowedError' || name === 'PermissionDeniedError' || name === 'SecurityError') {
      return {
        stream: null,
        state: 'denied',
        errorMessage:
          'مجوز دسترسی به دوربین مسدود است. از تنظیمات مرورگر اجازه استفاده از دوربین را فعال کنید.',
      };
    }
    if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
      return {
        stream: null,
        state: 'unsupported',
        errorMessage: 'دوربینی روی دستگاه پیدا نشد؛ می‌توانید فایل عکس فاکتور را بارگذاری کنید.',
      };
    }
    return {
      stream: null,
      state: 'unknown',
      errorMessage: 'باز کردن دوربین ناموفق بود؛ می‌توانید تصویر فاکتور را از گالری انتخاب کنید.',
    };
  }
}
