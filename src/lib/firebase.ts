import type { Auth, GoogleAuthProvider, User } from 'firebase/auth';
import { getLastAuthDeviceId } from '../core/auth';

const CLOUD_AUTH_HINT_KEY = 'bh_cloud_auth_active_v1';

let cachedAuthPromise: Promise<Auth> | null = null;
let cachedProvider: GoogleAuthProvider | null = null;
let cachedLocalSession: { token: string; deviceId: string; expiresAt: number } | null = null;

function setCloudAuthHint(active: boolean): void {
  try {
    if (typeof localStorage !== 'undefined') {
      if (active) localStorage.setItem(CLOUD_AUTH_HINT_KEY, '1');
      else localStorage.removeItem(CLOUD_AUTH_HINT_KEY);
    }
  } catch {
    // ignore storage quota
  }
}

export function hasCloudAuthSessionHint(): boolean {
  try {
    return typeof localStorage !== 'undefined' && localStorage.getItem(CLOUD_AUTH_HINT_KEY) === '1';
  } catch {
    return false;
  }
}

export async function getFirebaseAuth(): Promise<Auth> {
  if (!cachedAuthPromise) {
    cachedAuthPromise = (async () => {
      const [{ initializeApp, getApps, getApp }, { getAuth }, configMod] = await Promise.all([
        import('firebase/app'),
        import('firebase/auth'),
        import('../../firebase-applet-config.json'),
      ]);
      const firebaseConfig = configMod.default ?? configMod;
      const app = getApps().length ? getApp() : initializeApp(firebaseConfig);
      return getAuth(app);
    })().catch((err) => {
      cachedAuthPromise = null;
      throw err;
    });
  }
  return cachedAuthPromise;
}

export async function subscribeFirebaseAuth(
  listener: (user: User | null) => void
): Promise<() => void> {
  const [auth, { onAuthStateChanged }] = await Promise.all([
    getFirebaseAuth(),
    import('firebase/auth'),
  ]);
  return onAuthStateChanged(auth, (user) => {
    setCloudAuthHint(Boolean(user));
    listener(user);
  });
}

export async function signInWithGoogle() {
  const [auth, { GoogleAuthProvider: ProviderCtor, signInWithPopup }] = await Promise.all([
    getFirebaseAuth(),
    import('firebase/auth'),
  ]);
  if (!cachedProvider) {
    cachedProvider = new ProviderCtor();
  }
  const result = await signInWithPopup(auth, cachedProvider);
  setCloudAuthHint(true);
  return result;
}

export async function logOut(): Promise<void> {
  setCloudAuthHint(false);
  const [auth, { signOut }] = await Promise.all([
    getFirebaseAuth(),
    import('firebase/auth'),
  ]);
  await signOut(auth);
}

async function getLocalSessionToken(forceRefresh = false): Promise<string> {
  const deviceId = getLastAuthDeviceId();
  const now = Date.now();
  if (
    !forceRefresh &&
    cachedLocalSession &&
    cachedLocalSession.deviceId === deviceId &&
    cachedLocalSession.expiresAt - 60_000 > now
  ) {
    return cachedLocalSession.token;
  }

  const resp = await fetch('/api/auth/local-session', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ deviceId }),
  });
  const data = (await resp.json().catch(() => ({}))) as {
    ok?: boolean;
    token?: string;
    expiresAt?: number;
    error?: string;
  };
  if (!resp.ok || !data.ok || !data.token) {
    throw new Error(data.error || 'احراز هویت محلی با سرور انجام نشد.');
  }
  cachedLocalSession = {
    token: data.token,
    deviceId,
    expiresAt: typeof data.expiresAt === 'number' ? data.expiresAt : now + 10 * 60 * 60_000,
  };
  return cachedLocalSession.token;
}

export async function authFetch(input: string, init: RequestInit = {}): Promise<Response> {
  const auth = await getFirebaseAuth();
  await auth.authStateReady();
  const user = auth.currentUser;
  if (!user) {
    throw new Error('لطفاً ابتدا با حساب کاربری گوگل وارد شوید.');
  }
  const token = await user.getIdToken();
  const headers = new Headers(init.headers);
  headers.set('Authorization', `Bearer ${token}`);
  if (typeof init.body === 'string' && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  return fetch(input, { ...init, headers });
}

export async function aiFetch(input: string, init: RequestInit = {}): Promise<Response> {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    throw new Error(
      'اتصال اینترنت برقرار نیست؛ برای ادامه بدون اینترنت می‌توانید از «موتور آفلاین» استفاده کنید.'
    );
  }

  if (hasCloudAuthSessionHint()) {
    try {
      const auth = await getFirebaseAuth();
      await auth.authStateReady();
      if (auth.currentUser) {
        const fbToken = await auth.currentUser.getIdToken();
        const headers = new Headers(init.headers);
        headers.set('Authorization', `Bearer ${fbToken}`);
        if (typeof init.body === 'string' && !headers.has('Content-Type')) {
          headers.set('Content-Type', 'application/json');
        }
        return fetch(input, { ...init, headers });
      }
    } catch {
      // Fallback transparently to local session token if Firebase cannot be reached
    }
  }

  let token = await getLocalSessionToken(false);
  const sendWithToken = (bearer: string) => {
    const headers = new Headers(init.headers);
    headers.set('Authorization', `Bearer ${bearer}`);
    if (typeof init.body === 'string' && !headers.has('Content-Type')) {
      headers.set('Content-Type', 'application/json');
    }
    return fetch(input, { ...init, headers });
  };

  let resp = await sendWithToken(token);
  if (resp.status === 401) {
    cachedLocalSession = null;
    token = await getLocalSessionToken(true);
    resp = await sendWithToken(token);
  }
  return resp;
}
