import crypto from 'crypto';
import type { Request, Response, NextFunction } from 'express';
import type { DecodedIdToken } from 'firebase-admin/auth';
import { adminAuth } from '../lib/firebase-admin.ts';

const ALLOWED_LOCAL_DEVICE_IDS = new Set([
  'mehran-mobile',
  'ehsan-mobile',
  'shop-laptop',
]);

const LOCAL_SESSION_TTL_MS = 12 * 60 * 60_000;
const LOCAL_SESSION_SECRET =
  (process.env.SESSION_SECRET || '').trim() || crypto.randomBytes(32).toString('hex');

export interface AuthRequest extends Request {
  user?: DecodedIdToken;
  authType?: 'firebase' | 'local';
  localDeviceId?: string;
}

export function isValidLocalDeviceId(value: unknown): value is string {
  return typeof value === 'string' && ALLOWED_LOCAL_DEVICE_IDS.has(value.trim());
}

export function issueLocalSessionToken(deviceId: string): {
  token: string;
  expiresAt: number;
  deviceId: string;
} {
  const cleanId = deviceId.trim();
  if (!ALLOWED_LOCAL_DEVICE_IDS.has(cleanId)) {
    throw new Error('شناسه دستگاه محلی معتبر نیست.');
  }
  const expiresAt = Date.now() + LOCAL_SESSION_TTL_MS;
  const payloadB64 = Buffer.from(
    JSON.stringify({ did: cleanId, exp: expiresAt }),
    'utf8'
  ).toString('base64url');
  const sigB64 = crypto
    .createHmac('sha256', LOCAL_SESSION_SECRET)
    .update(payloadB64)
    .digest('base64url');
  return {
    token: `bh-local.${payloadB64}.${sigB64}`,
    expiresAt,
    deviceId: cleanId,
  };
}

export function verifyLocalSessionToken(
  token: string
): { deviceId: string; uid: string; expiresAt: number } | null {
  if (!token.startsWith('bh-local.')) return null;
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  const [, payloadB64, sigB64] = parts;
  if (!payloadB64 || !sigB64) return null;

  const expectedSig = crypto
    .createHmac('sha256', LOCAL_SESSION_SECRET)
    .update(payloadB64)
    .digest('base64url');

  const sigBuf = Buffer.from(sigB64, 'utf8');
  const expectedBuf = Buffer.from(expectedSig, 'utf8');
  if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
    return null;
  }

  try {
    const decoded = JSON.parse(
      Buffer.from(payloadB64, 'base64url').toString('utf8')
    ) as { did?: unknown; exp?: unknown };
    if (
      typeof decoded.did !== 'string' ||
      !ALLOWED_LOCAL_DEVICE_IDS.has(decoded.did) ||
      typeof decoded.exp !== 'number' ||
      !Number.isFinite(decoded.exp) ||
      decoded.exp <= Date.now()
    ) {
      return null;
    }
    return {
      deviceId: decoded.did,
      uid: `local:${decoded.did}`,
      expiresAt: decoded.exp,
    };
  } catch {
    return null;
  }
}

export const requireAuth = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction
): Promise<void> => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ ok: false, error: 'احراز هویت انجام نشده است.' });
    return;
  }

  const token = authHeader.slice('Bearer '.length).trim();
  if (!token) {
    res.status(401).json({ ok: false, error: 'توکن احراز هویت خالی است.' });
    return;
  }

  if (token.startsWith('bh-local.')) {
    const localSession = verifyLocalSessionToken(token);
    if (!localSession) {
      res.status(401).json({ ok: false, error: 'نشست محلی نامعتبر یا منقضی شده است.' });
      return;
    }
    req.authType = 'local';
    req.localDeviceId = localSession.deviceId;
    req.user = { uid: localSession.uid } as unknown as DecodedIdToken;
    next();
    return;
  }

  try {
    req.authType = 'firebase';
    req.user = await adminAuth.verifyIdToken(token);
    next();
  } catch (error) {
    console.error('Error verifying Firebase ID token:', error);
    res.status(401).json({ ok: false, error: 'توکن احراز هویت نامعتبر یا منقضی است.' });
  }
};
