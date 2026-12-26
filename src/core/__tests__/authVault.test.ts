import assert from 'node:assert/strict';
import test from 'node:test';
import {
  AUTH_VAULT_STORAGE_KEY,
  changeDevicePasscode,
  clearAllDeviceAuthCredentials,
  enrollDevicePasscode,
  getAllDeviceCredentialMeta,
  getLastAuthDeviceId,
  hasDeviceCredential,
  normalizePasscode,
  resetAuthAttemptTrackersForTests,
  verifyDevicePasscode,
} from '../auth';

function installMemoryLocalStorage() {
  const store = new Map<string, string>();
  const mockStorage: Storage = {
    get length() {
      return store.size;
    },
    clear() {
      store.clear();
    },
    getItem(key: string) {
      return store.has(key) ? store.get(key)! : null;
    },
    key(index: number) {
      return Array.from(store.keys())[index] ?? null;
    },
    removeItem(key: string) {
      store.delete(key);
    },
    setItem(key: string, value: string) {
      store.set(key, String(value));
    },
  };
  Object.defineProperty(globalThis, 'localStorage', {
    value: mockStorage,
    configurable: true,
    writable: true,
  });
  return { store, mockStorage };
}

test('normalizePasscode converts Persian and Arabic digits to ASCII and trims', () => {
  assert.equal(normalizePasscode(' ۱۲۳۴ '), '1234');
  assert.equal(normalizePasscode('٩٨٧٦ab'), '9876ab');
});

test('first-time device passcode enrollment rejects short codes and hashes securely without plaintext', async () => {
  const { store } = installMemoryLocalStorage();
  resetAuthAttemptTrackersForTests();

  assert.equal(hasDeviceCredential('shop-laptop'), false);
  const shortRes = await enrollDevicePasscode('shop-laptop', '123');
  assert.equal(shortRes.ok, false);
  assert.equal(hasDeviceCredential('shop-laptop'), false);

  const okRes = await enrollDevicePasscode('shop-laptop', '۴۳۲۱');
  assert.equal(okRes.ok, true);
  assert.equal(hasDeviceCredential('shop-laptop'), true);

  const rawStored = store.get(AUTH_VAULT_STORAGE_KEY) ?? '';
  assert.equal(rawStored.includes('4321'), false);
  assert.equal(rawStored.includes('۴۳۲۱'), false);
  assert.ok(rawStored.includes('saltHex'));
  assert.ok(rawStored.includes('hashHex'));
});

test('each of the 3 devices maintains independent personal passcodes and persists across reads', async () => {
  installMemoryLocalStorage();
  resetAuthAttemptTrackersForTests();

  assert.equal((await enrollDevicePasscode('shop-laptop', '1111')).ok, true);
  assert.equal((await enrollDevicePasscode('ehsan-mobile', '2222')).ok, true);
  assert.equal((await enrollDevicePasscode('mehran-mobile', 'mehran99')).ok, true);

  // Duplicate silent enrollment without overwrite is blocked
  assert.equal((await enrollDevicePasscode('shop-laptop', '9999')).ok, false);

  // Persian digits match ASCII enrollment
  assert.equal((await verifyDevicePasscode('shop-laptop', '۱۱۱۱')).ok, true);
  assert.equal((await verifyDevicePasscode('shop-laptop', '2222')).ok, false);
  assert.equal((await verifyDevicePasscode('ehsan-mobile', '۲۲۲۲')).ok, true);
  assert.equal((await verifyDevicePasscode('mehran-mobile', 'mehran99')).ok, true);
  assert.equal(getLastAuthDeviceId(), 'mehran-mobile');

  const meta = getAllDeviceCredentialMeta();
  assert.equal(meta['shop-laptop'].enrolled, true);
  assert.equal(meta['ehsan-mobile'].enrolled, true);
  assert.equal(meta['mehran-mobile'].enrolled, true);
  assert.equal(meta['mehran-mobile'].passcodeLength, 8);
});

test('brute-force cooldown triggers after 5 wrong attempts and clearAllDeviceAuthCredentials wipes vault cleanly', async () => {
  installMemoryLocalStorage();
  resetAuthAttemptTrackersForTests();

  await enrollDevicePasscode('ehsan-mobile', 'pass1234');
  for (let i = 0; i < 4; i += 1) {
    const res = await verifyDevicePasscode('ehsan-mobile', 'wrong000');
    assert.equal(res.ok, false);
    assert.equal(res.cooldownSeconds, undefined);
  }
  const fifth = await verifyDevicePasscode('ehsan-mobile', 'wrong000');
  assert.equal(fifth.ok, false);
  assert.ok((fifth.cooldownSeconds ?? 0) > 0);

  // Reset attempt trackers and verify changeDevicePasscode requires old password
  resetAuthAttemptTrackersForTests();
  const badChange = await changeDevicePasscode('ehsan-mobile', 'wrong000', 'newpass99');
  assert.equal(badChange.ok, false);
  const goodChange = await changeDevicePasscode('ehsan-mobile', 'pass1234', 'newpass99');
  assert.equal(goodChange.ok, true);
  assert.equal((await verifyDevicePasscode('ehsan-mobile', 'newpass99')).ok, true);

  // Full app reset wipe removes enrolled credentials
  clearAllDeviceAuthCredentials();
  assert.equal(hasDeviceCredential('ehsan-mobile'), false);
});
