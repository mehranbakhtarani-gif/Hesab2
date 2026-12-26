import {
  isValidSyncDeviceId,
  SYNC_DEVICE_IDS,
  type SyncDeviceId,
} from '../sync/types';

export type AuthSessionPhase = 'locked' | 'revealing' | 'authenticated';

export type AuthHashAlgo = 'PBKDF2-SHA256' | 'ITER-SHA256-FALLBACK';

export interface StoredDeviceCredential {
  deviceId: SyncDeviceId;
  algo: AuthHashAlgo;
  iterations: number;
  saltHex: string;
  hashHex: string;
  passcodeLength: number;
  createdAtIso: string;
  lastUnlockedAtIso: string | null;
}

export interface DeviceCredentialMeta {
  deviceId: SyncDeviceId;
  enrolled: boolean;
  passcodeLength: number | null;
  createdAtIso: string | null;
  lastUnlockedAtIso: string | null;
}

export interface AuthActionResult {
  ok: boolean;
  errorFa?: string;
  cooldownSeconds?: number;
}

export const AUTH_VAULT_STORAGE_KEY = 'billion_hesab_device_auth_v1';
export const LAST_AUTH_DEVICE_KEY = 'billion_hesab_last_auth_device_v1';
const SYNC_DEVICE_MIRROR_KEY = 'bh_sync_device_id_v1';

export const MIN_PASSCODE_LENGTH = 4;
export const MAX_PASSCODE_LENGTH = 64;
const PBKDF2_ITERATIONS = 100_000;
const FALLBACK_ITERATIONS = 2_048;
const MAX_CONSECUTIVE_FAILURES = 5;
const COOLDOWN_MS = 10_000;

interface AttemptState {
  failures: number;
  lockedUntilMs: number;
}

const attemptTrackers = new Map<SyncDeviceId, AttemptState>();

function getStorageSafe(): Storage | null {
  if (typeof globalThis === 'undefined') return null;
  try {
    const ls = (globalThis as { localStorage?: Storage }).localStorage;
    return ls ?? null;
  } catch {
    return null;
  }
}

export function toPersianDigits(value: string | number): string {
  return String(value).replace(/\d/g, (d) => String.fromCharCode(0x06f0 + Number(d)));
}

export function normalizePasscode(raw: string): string {
  const mapped = raw
    .replace(/[۰-۹]/g, (ch) => String(ch.charCodeAt(0) - 0x06f0))
    .replace(/[٠-٩]/g, (ch) => String(ch.charCodeAt(0) - 0x0660));
  return mapped.trim();
}

function bytesToHex(bytes: Uint8Array): string {
  let out = '';
  for (let i = 0; i < bytes.length; i += 1) {
    out += bytes[i].toString(16).padStart(2, '0');
  }
  return out;
}

function hexToBytes(hex: string): Uint8Array {
  const clean = hex.length % 2 === 0 ? hex : `0${hex}`;
  const out = new Uint8Array(clean.length / 2);
  for (let i = 0; i < out.length; i += 1) {
    out[i] = parseInt(clean.slice(i * 2, i * 2 + 2), 16) || 0;
  }
  return out;
}

function generateSaltHex(byteLength = 16): string {
  const bytes = new Uint8Array(byteLength);
  if (typeof globalThis.crypto?.getRandomValues === 'function') {
    globalThis.crypto.getRandomValues(bytes);
    return bytesToHex(bytes);
  }
  throw new Error('Secure cryptographic random generator is unavailable.');
}

function constantTimeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

// Compact pure-TS SHA-256 fallback for environments where WebCrypto subtle is
// disabled (e.g., plain HTTP LAN preview without HTTPS on older mobile browsers).
function sha256FallbackBytes(input: Uint8Array): Uint8Array {
  const K = new Uint32Array([
    0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
    0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
    0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
    0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
    0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
    0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
    0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
    0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
  ]);
  const H = new Uint32Array([
    0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a,
    0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19,
  ]);
  const bitLen = input.length * 8;
  const paddedLen = Math.ceil((input.length + 9) / 64) * 64;
  const buf = new Uint8Array(paddedLen);
  buf.set(input);
  buf[input.length] = 0x80;
  const view = new DataView(buf.buffer);
  view.setUint32(paddedLen - 4, bitLen >>> 0, false);
  view.setUint32(paddedLen - 8, Math.floor(bitLen / 0x100000000), false);

  const w = new Uint32Array(64);
  const rotr = (x: number, n: number) => (x >>> n) | (x << (32 - n));

  for (let offset = 0; offset < paddedLen; offset += 64) {
    for (let i = 0; i < 16; i += 1) {
      w[i] = view.getUint32(offset + i * 4, false);
    }
    for (let i = 16; i < 64; i += 1) {
      const s0 = rotr(w[i - 15], 7) ^ rotr(w[i - 15], 18) ^ (w[i - 15] >>> 3);
      const s1 = rotr(w[i - 2], 17) ^ rotr(w[i - 2], 19) ^ (w[i - 2] >>> 10);
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
    }
    let [a, b, c, d, e, f, g, h] = H;
    for (let i = 0; i < 64; i += 1) {
      const S1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
      const ch = (e & f) ^ (~e & g);
      const temp1 = (h + S1 + ch + K[i] + w[i]) >>> 0;
      const S0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const temp2 = (S0 + maj) >>> 0;
      h = g;
      g = f;
      f = e;
      e = (d + temp1) >>> 0;
      d = c;
      c = b;
      b = a;
      a = (temp1 + temp2) >>> 0;
    }
    H[0] = (H[0] + a) >>> 0;
    H[1] = (H[1] + b) >>> 0;
    H[2] = (H[2] + c) >>> 0;
    H[3] = (H[3] + d) >>> 0;
    H[4] = (H[4] + e) >>> 0;
    H[5] = (H[5] + f) >>> 0;
    H[6] = (H[6] + g) >>> 0;
    H[7] = (H[7] + h) >>> 0;
  }

  const out = new Uint8Array(32);
  const outView = new DataView(out.buffer);
  for (let i = 0; i < 8; i += 1) {
    outView.setUint32(i * 4, H[i], false);
  }
  return out;
}

async function derivePasscodeHash(
  normalizedPasscode: string,
  saltHex: string,
  algo: AuthHashAlgo,
  iterations: number
): Promise<string> {
  const encoder = new TextEncoder();
  const secretBytes = encoder.encode(normalizedPasscode);
  const saltBytes = hexToBytes(saltHex);

  if (algo === 'PBKDF2-SHA256' && globalThis.crypto?.subtle) {
    const keyMaterial = await globalThis.crypto.subtle.importKey(
      'raw',
      secretBytes,
      'PBKDF2',
      false,
      ['deriveBits']
    );
    const derived = await globalThis.crypto.subtle.deriveBits(
      {
        name: 'PBKDF2',
        salt: saltBytes.buffer as ArrayBuffer,
        iterations,
        hash: 'SHA-256',
      },
      keyMaterial,
      256
    );
    return bytesToHex(new Uint8Array(derived));
  }

  // Fallback iterated salted SHA-256
  let digestInput = new Uint8Array(saltBytes.length + secretBytes.length);
  digestInput.set(saltBytes, 0);
  digestInput.set(secretBytes, saltBytes.length);
  let digest = sha256FallbackBytes(digestInput);
  for (let i = 1; i < iterations; i += 1) {
    const next = new Uint8Array(digest.length + saltBytes.length);
    next.set(digest, 0);
    next.set(saltBytes, digest.length);
    digest = sha256FallbackBytes(next);
  }
  return bytesToHex(digest);
}

function readVaultMap(): Partial<Record<SyncDeviceId, StoredDeviceCredential>> {
  const storage = getStorageSafe();
  if (!storage) return {};
  try {
    const raw = storage.getItem(AUTH_VAULT_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object') return {};
    const clean: Partial<Record<SyncDeviceId, StoredDeviceCredential>> = {};
    for (const id of SYNC_DEVICE_IDS) {
      const candidate = (parsed as Record<string, unknown>)[id];
      if (
        candidate &&
        typeof candidate === 'object' &&
        typeof (candidate as StoredDeviceCredential).hashHex === 'string' &&
        typeof (candidate as StoredDeviceCredential).saltHex === 'string'
      ) {
        clean[id] = candidate as StoredDeviceCredential;
      }
    }
    return clean;
  } catch {
    return {};
  }
}

function writeVaultMap(map: Partial<Record<SyncDeviceId, StoredDeviceCredential>>): void {
  const storage = getStorageSafe();
  if (!storage) return;
  try {
    storage.setItem(AUTH_VAULT_STORAGE_KEY, JSON.stringify(map));
  } catch {
    // ignore quota errors
  }
}

export function hasDeviceCredential(deviceId: SyncDeviceId): boolean {
  const map = readVaultMap();
  return Boolean(map[deviceId]?.hashHex);
}

export function getAllDeviceCredentialMeta(): Record<SyncDeviceId, DeviceCredentialMeta> {
  const map = readVaultMap();
  const result = {} as Record<SyncDeviceId, DeviceCredentialMeta>;
  for (const id of SYNC_DEVICE_IDS) {
    const entry = map[id];
    result[id] = {
      deviceId: id,
      enrolled: Boolean(entry?.hashHex),
      passcodeLength: entry?.passcodeLength ?? null,
      createdAtIso: entry?.createdAtIso ?? null,
      lastUnlockedAtIso: entry?.lastUnlockedAtIso ?? null,
    };
  }
  return result;
}

export function getLastAuthDeviceId(): SyncDeviceId {
  const storage = getStorageSafe();
  if (storage) {
    const lastAuth = storage.getItem(LAST_AUTH_DEVICE_KEY);
    if (isValidSyncDeviceId(lastAuth)) return lastAuth;
    const syncMirror = storage.getItem(SYNC_DEVICE_MIRROR_KEY);
    if (isValidSyncDeviceId(syncMirror)) return syncMirror;
  }
  return 'shop-laptop';
}

export function setLastAuthDeviceId(deviceId: SyncDeviceId): void {
  if (!isValidSyncDeviceId(deviceId)) return;
  const storage = getStorageSafe();
  if (!storage) return;
  try {
    storage.setItem(LAST_AUTH_DEVICE_KEY, deviceId);
  } catch {
    // ignore
  }
}

export function validatePasscodeFormat(rawPasscode: string): AuthActionResult {
  const normalized = normalizePasscode(rawPasscode);
  if (!normalized) {
    return { ok: false, errorFa: 'لطفاً رمز شخصی خود را وارد کنید.' };
  }
  if (normalized.length < MIN_PASSCODE_LENGTH) {
    return {
      ok: false,
      errorFa: 'رمز شخصی باید حداقل ۴ کاراکتر یا رقم داشته باشد.',
    };
  }
  if (normalized.length > MAX_PASSCODE_LENGTH) {
    return {
      ok: false,
      errorFa: 'طول رمز شخصی نمی‌تواند بیش از ۶۴ کاراکتر باشد.',
    };
  }
  return { ok: true };
}

export async function enrollDevicePasscode(
  deviceId: SyncDeviceId,
  rawPasscode: string,
  options?: { allowOverwrite?: boolean }
): Promise<AuthActionResult> {
  if (!isValidSyncDeviceId(deviceId)) {
    return { ok: false, errorFa: 'شناسه دستگاه معتبر نیست.' };
  }
  const map = readVaultMap();
  if (map[deviceId] && !options?.allowOverwrite) {
    return {
      ok: false,
      errorFa: 'برای این دستگاه قبلاً رمز شخصی ثبت شده است.',
    };
  }

  const check = validatePasscodeFormat(rawPasscode);
  if (!check.ok) return check;

  const normalized = normalizePasscode(rawPasscode);
  const saltHex = generateSaltHex(16);
  const useWebCrypto = Boolean(globalThis.crypto?.subtle);
  const algo: AuthHashAlgo = useWebCrypto ? 'PBKDF2-SHA256' : 'ITER-SHA256-FALLBACK';
  const iterations = useWebCrypto ? PBKDF2_ITERATIONS : FALLBACK_ITERATIONS;
  const hashHex = await derivePasscodeHash(normalized, saltHex, algo, iterations);
  const nowIso = new Date().toISOString();

  map[deviceId] = {
    deviceId,
    algo,
    iterations,
    saltHex,
    hashHex,
    passcodeLength: normalized.length,
    createdAtIso: nowIso,
    lastUnlockedAtIso: nowIso,
  };
  writeVaultMap(map);
  setLastAuthDeviceId(deviceId);
  attemptTrackers.delete(deviceId);
  return { ok: true };
}

export async function verifyDevicePasscode(
  deviceId: SyncDeviceId,
  rawPasscode: string
): Promise<AuthActionResult> {
  if (!isValidSyncDeviceId(deviceId)) {
    return { ok: false, errorFa: 'شناسه دستگاه معتبر نیست.' };
  }

  const now = Date.now();
  const tracker = attemptTrackers.get(deviceId);
  if (tracker && tracker.lockedUntilMs > now) {
    const remainingSec = Math.max(1, Math.ceil((tracker.lockedUntilMs - now) / 1000));
    return {
      ok: false,
      cooldownSeconds: remainingSec,
      errorFa: `تلاش‌های ناموفق زیاد بود. لطفاً ${remainingSec} ثانیه دیگر دوباره امتحان کنید.`,
    };
  }

  const map = readVaultMap();
  const stored = map[deviceId];
  if (!stored) {
    return {
      ok: false,
      errorFa: 'هنوز برای این دستگاه رمزی ثبت نشده است.',
    };
  }

  const normalized = normalizePasscode(rawPasscode);
  if (!normalized) {
    return { ok: false, errorFa: 'لطفاً رمز شخصی خود را وارد کنید.' };
  }

  const candidateHash = await derivePasscodeHash(
    normalized,
    stored.saltHex,
    stored.algo,
    stored.iterations
  );
  if (!constantTimeEqual(candidateHash, stored.hashHex)) {
    const prevFailures = tracker && tracker.lockedUntilMs <= now ? tracker.failures : 0;
    const nextFailures = prevFailures + 1;
    if (nextFailures >= MAX_CONSECUTIVE_FAILURES) {
      attemptTrackers.set(deviceId, {
        failures: 0,
        lockedUntilMs: now + COOLDOWN_MS,
      });
      const cooldownSec = Math.ceil(COOLDOWN_MS / 1000);
      return {
        ok: false,
        cooldownSeconds: cooldownSec,
        errorFa: `به دلیل ۵ تلاش ناموفق، ورود برای ${cooldownSec} ثانیه محدود شد.`,
      };
    }
    attemptTrackers.set(deviceId, {
      failures: nextFailures,
      lockedUntilMs: 0,
    });
    return {
      ok: false,
      errorFa: 'رمز واردشده نادرست است. لطفاً دوباره بررسی کنید.',
    };
  }

  attemptTrackers.delete(deviceId);
  map[deviceId] = {
    ...stored,
    lastUnlockedAtIso: new Date().toISOString(),
  };
  writeVaultMap(map);
  setLastAuthDeviceId(deviceId);
  return { ok: true };
}

export async function changeDevicePasscode(
  deviceId: SyncDeviceId,
  currentPasscode: string,
  newPasscode: string
): Promise<AuthActionResult> {
  if (hasDeviceCredential(deviceId)) {
    const verifyRes = await verifyDevicePasscode(deviceId, currentPasscode);
    if (!verifyRes.ok) return verifyRes;
  }
  return enrollDevicePasscode(deviceId, newPasscode, { allowOverwrite: true });
}

export function clearAllDeviceAuthCredentials(): void {
  attemptTrackers.clear();
  const storage = getStorageSafe();
  if (!storage) return;
  try {
    storage.removeItem(AUTH_VAULT_STORAGE_KEY);
    storage.removeItem(LAST_AUTH_DEVICE_KEY);
  } catch {
    // ignore
  }
}

export function resetAuthAttemptTrackersForTests(): void {
  attemptTrackers.clear();
}
