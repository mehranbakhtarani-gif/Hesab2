import { isValidSyncDeviceId, SYNC_DEVICE_IDS, type SyncDeviceId } from '../sync/types';

export const VAULT_KEYRING_STORAGE_KEY = 'billion_hesab_vault_keyring_v1';

export interface WrappedDekRecord {
  deviceId: SyncDeviceId | string;
  alg: 'AES-GCM-256' | 'FALLBACK-HMAC-XOR';
  kdf: 'PBKDF2-SHA256' | 'ITER-SHA256-FALLBACK';
  iterations: number;
  saltHex: string;
  ivB64: string;
  ctB64: string;
  wrappedAtIso: string;
}

export interface VaultKeyringFile {
  version: 1;
  dekFingerprint: string;
  devices: Partial<Record<SyncDeviceId, WrappedDekRecord>>;
}

export interface EncryptedVaultEnvelope {
  __bhEnc: 1;
  alg: 'AES-GCM-256' | 'FALLBACK-HMAC-XOR';
  iv: string;
  ct: string;
  mac?: string;
}

const PBKDF2_WRAP_ITERATIONS = 100_000;
const FALLBACK_WRAP_ITERATIONS = 2_048;

let sessionDekBytes: Uint8Array | null = null;
let sessionDekCryptoKey: CryptoKey | null = null;

function getStorageSafe(): Storage | null {
  if (typeof globalThis === 'undefined') return null;
  try {
    return (globalThis as { localStorage?: Storage }).localStorage ?? null;
  } catch {
    return null;
  }
}

export function isWebCryptoSubtleAvailable(): boolean {
  return Boolean(
    typeof globalThis !== 'undefined' &&
      globalThis.crypto &&
      globalThis.crypto.subtle &&
      typeof globalThis.crypto.getRandomValues === 'function'
  );
}

function bytesToBase64(bytes: Uint8Array): string {
  if (typeof Buffer !== 'undefined') {
    return Buffer.from(bytes).toString('base64');
  }
  let bin = '';
  for (let i = 0; i < bytes.length; i += 1) {
    bin += String.fromCharCode(bytes[i]);
  }
  return btoa(bin);
}

function base64ToBytes(b64: string): Uint8Array<ArrayBuffer> {
  if (typeof Buffer !== 'undefined') {
    const raw = Buffer.from(b64, 'base64');
    const buf = new ArrayBuffer(raw.length);
    new Uint8Array(buf).set(raw);
    return new Uint8Array(buf);
  }
  const bin = atob(b64);
  const buf = new ArrayBuffer(bin.length);
  const out = new Uint8Array(buf);
  for (let i = 0; i < bin.length; i += 1) {
    out[i] = bin.charCodeAt(i);
  }
  return out;
}

function bytesToHex(bytes: Uint8Array): string {
  let out = '';
  for (let i = 0; i < bytes.length; i += 1) {
    out += bytes[i].toString(16).padStart(2, '0');
  }
  return out;
}

function hexToBytes(hex: string): Uint8Array<ArrayBuffer> {
  const clean = hex.length % 2 === 0 ? hex : `0${hex}`;
  const buf = new ArrayBuffer(clean.length / 2);
  const out = new Uint8Array(buf);
  for (let i = 0; i < out.length; i += 1) {
    out[i] = parseInt(clean.slice(i * 2, i * 2 + 2), 16) || 0;
  }
  return out;
}

function randomBytes(len: number): Uint8Array<ArrayBuffer> {
  const buf = new ArrayBuffer(len);
  const bytes = new Uint8Array(buf);
  if (typeof globalThis.crypto?.getRandomValues === 'function') {
    globalThis.crypto.getRandomValues(bytes);
    return bytes;
  }
  throw new Error('Secure cryptographic random generator is unavailable.');
}

function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  const buf = new ArrayBuffer(bytes.byteLength);
  new Uint8Array(buf).set(bytes);
  return buf;
}

// Pure-TS SHA-256 fallback ONLY for non-secure plain HTTP mobile previews where crypto.subtle is blocked
function sha256Fallback(input: Uint8Array): Uint8Array {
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
    for (let i = 0; i < 16; i += 1) w[i] = view.getUint32(offset + i * 4, false);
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
  for (let i = 0; i < 8; i += 1) outView.setUint32(i * 4, H[i], false);
  return out;
}

function xorStreamWithKeyIv(data: Uint8Array, keyBytes: Uint8Array, iv: Uint8Array): Uint8Array {
  const out = new Uint8Array(data.length);
  let counter = 0;
  for (let offset = 0; offset < data.length; offset += 32) {
    const blockInput = new Uint8Array(keyBytes.length + iv.length + 4);
    blockInput.set(keyBytes, 0);
    blockInput.set(iv, keyBytes.length);
    new DataView(blockInput.buffer).setUint32(keyBytes.length + iv.length, counter, false);
    const mask = sha256Fallback(blockInput);
    const take = Math.min(32, data.length - offset);
    for (let i = 0; i < take; i += 1) {
      out[offset + i] = data[offset + i] ^ mask[i];
    }
    counter += 1;
  }
  return out;
}

function computeFallbackMac(keyBytes: Uint8Array, iv: Uint8Array, ct: Uint8Array): string {
  const macInput = new Uint8Array(keyBytes.length + iv.length + ct.length);
  macInput.set(keyBytes, 0);
  macInput.set(iv, keyBytes.length);
  macInput.set(ct, keyBytes.length + iv.length);
  return bytesToBase64(sha256Fallback(macInput));
}

function deriveFallbackKekBytes(
  normalizedPasscode: string,
  saltHex: string,
  iterations: number
): Uint8Array {
  const secretBytes = new TextEncoder().encode(`bh-kek-v1:${normalizedPasscode}`);
  const saltBytes = hexToBytes(saltHex);
  const init = new Uint8Array(saltBytes.length + secretBytes.length);
  init.set(saltBytes, 0);
  init.set(secretBytes, saltBytes.length);
  let digest = sha256Fallback(init);
  for (let i = 1; i < iterations; i += 1) {
    const next = new Uint8Array(digest.length + saltBytes.length);
    next.set(digest, 0);
    next.set(saltBytes, digest.length);
    digest = sha256Fallback(next);
  }
  return digest;
}

async function derivePbkdf2KekCryptoKey(
  normalizedPasscode: string,
  saltBytes: Uint8Array,
  iterations: number,
  usages: KeyUsage[]
): Promise<CryptoKey> {
  const secretBytes = new TextEncoder().encode(`bh-kek-v1:${normalizedPasscode}`);
  const baseKey = await globalThis.crypto.subtle.importKey(
    'raw',
    secretBytes,
    'PBKDF2',
    false,
    ['deriveKey']
  );
  return globalThis.crypto.subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt: toArrayBuffer(saltBytes),
      iterations,
      hash: 'SHA-256',
    },
    baseKey,
    { name: 'AES-GCM', length: 256 },
    false,
    usages
  );
}

export function generateWorkspaceDekBytes(): Uint8Array<ArrayBuffer> {
  return randomBytes(32);
}

export function computeDekFingerprint(dekBytes: Uint8Array): string {
  const digest = sha256Fallback(dekBytes);
  return bytesToHex(digest.slice(0, 8));
}

export function readVaultKeyring(): VaultKeyringFile | null {
  const ls = getStorageSafe();
  if (!ls) return null;
  try {
    const raw = ls.getItem(VAULT_KEYRING_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as VaultKeyringFile;
    if (!parsed || parsed.version !== 1 || typeof parsed.devices !== 'object') return null;
    return parsed;
  } catch {
    return null;
  }
}

export function writeVaultKeyring(keyring: VaultKeyringFile): void {
  const ls = getStorageSafe();
  if (!ls) return;
  try {
    ls.setItem(VAULT_KEYRING_STORAGE_KEY, JSON.stringify(keyring));
  } catch {
    // ignore storage errors
  }
}

export function hasWrappedDekVault(): boolean {
  const kr = readVaultKeyring();
  if (!kr) return false;
  return SYNC_DEVICE_IDS.some((id) => Boolean(kr.devices[id]?.ctB64));
}

export function hasWrappedDekForDevice(deviceId: SyncDeviceId): boolean {
  const kr = readVaultKeyring();
  return Boolean(kr?.devices[deviceId]?.ctB64);
}

export async function wrapDekForDevice(params: {
  dekBytes: Uint8Array;
  deviceId: SyncDeviceId;
  normalizedPasscode: string;
}): Promise<WrappedDekRecord> {
  const { dekBytes, deviceId, normalizedPasscode } = params;
  if (!isValidSyncDeviceId(deviceId)) {
    throw new Error('شناسه دستگاه معتبر نیست.');
  }
  const saltBytes = randomBytes(16);
  const saltHex = bytesToHex(saltBytes);
  const iv = randomBytes(12);
  const nowIso = new Date().toISOString();

  if (isWebCryptoSubtleAvailable()) {
    const kek = await derivePbkdf2KekCryptoKey(
      normalizedPasscode,
      saltBytes,
      PBKDF2_WRAP_ITERATIONS,
      ['encrypt']
    );
    const aad = new TextEncoder().encode(`bh-dek-wrap-v1:${deviceId}`);
    const ctBuf = await globalThis.crypto.subtle.encrypt(
      { name: 'AES-GCM', iv: toArrayBuffer(iv), additionalData: aad },
      kek,
      toArrayBuffer(dekBytes)
    );
    return {
      deviceId,
      alg: 'AES-GCM-256',
      kdf: 'PBKDF2-SHA256',
      iterations: PBKDF2_WRAP_ITERATIONS,
      saltHex,
      ivB64: bytesToBase64(iv),
      ctB64: bytesToBase64(new Uint8Array(ctBuf)),
      wrappedAtIso: nowIso,
    };
  }

  const kekBytes = deriveFallbackKekBytes(normalizedPasscode, saltHex, FALLBACK_WRAP_ITERATIONS);
  const ctBytes = xorStreamWithKeyIv(dekBytes, kekBytes, iv);
  return {
    deviceId,
    alg: 'FALLBACK-HMAC-XOR',
    kdf: 'ITER-SHA256-FALLBACK',
    iterations: FALLBACK_WRAP_ITERATIONS,
    saltHex,
    ivB64: bytesToBase64(iv),
    ctB64: bytesToBase64(ctBytes),
    wrappedAtIso: nowIso,
  };
}

export async function unwrapDekForDevice(params: {
  record: WrappedDekRecord;
  deviceId: SyncDeviceId;
  normalizedPasscode: string;
}): Promise<Uint8Array> {
  const { record, deviceId, normalizedPasscode } = params;
  const iv = base64ToBytes(record.ivB64);
  const ct = base64ToBytes(record.ctB64);

  if (record.alg === 'AES-GCM-256' && isWebCryptoSubtleAvailable()) {
    const saltBytes = hexToBytes(record.saltHex);
    const kek = await derivePbkdf2KekCryptoKey(
      normalizedPasscode,
      saltBytes,
      record.iterations,
      ['decrypt']
    );
    const aad = new TextEncoder().encode(`bh-dek-wrap-v1:${deviceId}`);
    const plainBuf = await globalThis.crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: toArrayBuffer(iv), additionalData: aad },
      kek,
      toArrayBuffer(ct)
    );
    return new Uint8Array(plainBuf);
  }

  const kekBytes = deriveFallbackKekBytes(normalizedPasscode, record.saltHex, record.iterations);
  return xorStreamWithKeyIv(ct, kekBytes, iv);
}

export async function unlockVaultSessionWithDekBytes(dekBytes: Uint8Array): Promise<void> {
  const copy = new Uint8Array(dekBytes.length);
  copy.set(dekBytes);
  sessionDekBytes = copy;
  if (isWebCryptoSubtleAvailable()) {
    sessionDekCryptoKey = await globalThis.crypto.subtle.importKey(
      'raw',
      toArrayBuffer(copy),
      { name: 'AES-GCM' },
      false,
      ['encrypt', 'decrypt']
    );
  } else {
    sessionDekCryptoKey = null;
  }
}

export function getUnlockedSessionDekBytesCopy(): Uint8Array | null {
  if (!sessionDekBytes) return null;
  const copy = new Uint8Array(sessionDekBytes.length);
  copy.set(sessionDekBytes);
  return copy;
}

export function isVaultSessionUnlocked(): boolean {
  return Boolean(sessionDekBytes && (!isWebCryptoSubtleAvailable() || sessionDekCryptoKey));
}

export function lockVaultSession(): void {
  if (sessionDekBytes) {
    sessionDekBytes.fill(0);
    sessionDekBytes = null;
  }
  sessionDekCryptoKey = null;
}

export function clearVaultKeyring(): void {
  lockVaultSession();
  const ls = getStorageSafe();
  if (!ls) return;
  try {
    ls.removeItem(VAULT_KEYRING_STORAGE_KEY);
  } catch {
    // ignore
  }
}

export function isEncryptedVaultEnvelope(value: unknown): value is EncryptedVaultEnvelope {
  return Boolean(
    value &&
      typeof value === 'object' &&
      (value as EncryptedVaultEnvelope).__bhEnc === 1 &&
      typeof (value as EncryptedVaultEnvelope).iv === 'string' &&
      typeof (value as EncryptedVaultEnvelope).ct === 'string'
  );
}

export async function encryptPayloadWithVault(plaintextJson: string): Promise<EncryptedVaultEnvelope> {
  if (!sessionDekBytes) {
    throw new Error('کلید رمزنگاری مخزن قفل است و امکان رمزگذاری داده وجود ندارد.');
  }
  const plainBytes = new TextEncoder().encode(plaintextJson);
  const iv = randomBytes(12);

  if (sessionDekCryptoKey && isWebCryptoSubtleAvailable()) {
    const ctBuf = await globalThis.crypto.subtle.encrypt(
      { name: 'AES-GCM', iv: toArrayBuffer(iv) },
      sessionDekCryptoKey,
      toArrayBuffer(plainBytes)
    );
    return {
      __bhEnc: 1,
      alg: 'AES-GCM-256',
      iv: bytesToBase64(iv),
      ct: bytesToBase64(new Uint8Array(ctBuf)),
    };
  }

  const ctBytes = xorStreamWithKeyIv(plainBytes, sessionDekBytes, iv);
  const mac = computeFallbackMac(sessionDekBytes, iv, ctBytes);
  return {
    __bhEnc: 1,
    alg: 'FALLBACK-HMAC-XOR',
    iv: bytesToBase64(iv),
    ct: bytesToBase64(ctBytes),
    mac,
  };
}

export async function decryptPayloadWithVault(envelope: EncryptedVaultEnvelope): Promise<string> {
  if (!sessionDekBytes) {
    throw new Error('برای رمزگشایی اطلاعات مالی، ابتدا وارد حساب خود شوید.');
  }
  const iv = base64ToBytes(envelope.iv);
  const ct = base64ToBytes(envelope.ct);

  if (envelope.alg === 'AES-GCM-256') {
    if (!sessionDekCryptoKey || !isWebCryptoSubtleAvailable()) {
      throw new Error('رمزگشایی AES-GCM در این مرورگر در دسترس نیست.');
    }
    const plainBuf = await globalThis.crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: toArrayBuffer(iv) },
      sessionDekCryptoKey,
      toArrayBuffer(ct)
    );
    return new TextDecoder().decode(plainBuf);
  }

  const expectedMac = computeFallbackMac(sessionDekBytes, iv, ct);
  if (envelope.mac !== expectedMac) {
    throw new Error('امضای امنیتی داده رمزگذاری‌شده نامعتبر است.');
  }
  const plainBytes = xorStreamWithKeyIv(ct, sessionDekBytes, iv);
  return new TextDecoder().decode(plainBytes);
}
