import { useCallback, useEffect, useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import { hasCloudAuthSessionHint, subscribeFirebaseAuth } from '../lib/firebase';
import { createFullBackupSnapshot } from '../core/storage/localStorage';
import {
  computeSnapshotFingerprint,
  fetchCloudProfile,
  getAutoSyncEnabled,
  getLastCloudSyncAt,
  pushLocalSnapshotToCloud,
  setAutoSyncEnabled as persistAutoSyncEnabled,
  type CloudSyncConflict,
  type CloudWorkspaceSummary,
} from '../core/services/cloudSyncService';

export type AutoSyncStatus = 'idle' | 'syncing' | 'synced' | 'offline' | 'conflict' | 'error';

interface UseCloudAutoSyncOptions {
  workspaceId?: number | null;
  enabledByRole?: boolean;
  onConflicts?: (conflicts: CloudSyncConflict[]) => void;
  onSynced?: (pushedCount: number) => void;
}

export function useCloudAutoSync({
  workspaceId,
  enabledByRole = true,
  onConflicts,
  onSynced,
}: UseCloudAutoSyncOptions = {}) {
  const [fbUser, setFbUser] = useState<User | null>(null);
  const [defaultWs, setDefaultWs] = useState<CloudWorkspaceSummary | null>(null);
  const [autoSyncEnabled, setAutoSyncEnabledState] = useState<boolean>(() => getAutoSyncEnabled());
  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [status, setStatus] = useState<AutoSyncStatus>('idle');
  const [lastSyncAt, setLastSyncAt] = useState<string | null>(null);
  const lastFingerprintRef = useRef<string | null>(null);
  const syncingRef = useRef(false);
  const errorStreakRef = useRef(0);
  const nextRetryAtRef = useRef(0);

  const activeWsId = workspaceId ?? defaultWs?.id ?? null;
  const canWrite = enabledByRole && (defaultWs ? defaultWs.role !== 'viewer' : true);

  useEffect(() => {
    if (!hasCloudAuthSessionHint()) return;
    let active = true;
    let unsub: (() => void) | undefined;
    void subscribeFirebaseAuth((u) => {
      if (!active) return;
      setFbUser(u);
      if (!u) {
        setDefaultWs(null);
        setStatus('idle');
      }
    })
      .then((fn) => {
        if (active) unsub = fn;
        else fn();
      })
      .catch(() => {
        // Offline or Firebase unreachable — fail quietly without blocking offline app
      });
    return () => {
      active = false;
      unsub?.();
    };
  }, []);

  useEffect(() => {
    if (!fbUser || workspaceId) return;
    let cancelled = false;
    fetchCloudProfile()
      .then((profile) => {
        if (!cancelled && profile.workspaces[0]) {
          setDefaultWs(profile.workspaces[0]);
          setLastSyncAt(getLastCloudSyncAt(profile.workspaces[0].id));
        }
      })
      .catch(() => {
        // Offline or server unreachable — fail quietly
      });
    return () => {
      cancelled = true;
    };
  }, [fbUser, workspaceId]);

  useEffect(() => {
    if (activeWsId) {
      setLastSyncAt(getLastCloudSyncAt(activeWsId));
    }
  }, [activeWsId]);

  const setAutoSyncEnabled = useCallback((next: boolean) => {
    setAutoSyncEnabledState(next);
    persistAutoSyncEnabled(next);
  }, []);

  const runSync = useCallback(
    async (force = false) => {
      if (!fbUser || !activeWsId || !autoSyncEnabled || !canWrite) return;
      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        setStatus('offline');
        return;
      }
      if (syncingRef.current) return;

      const snapshot = createFullBackupSnapshot();
      const fp = computeSnapshotFingerprint(snapshot);
      if (!force && lastFingerprintRef.current === fp) return;

      syncingRef.current = true;
      setStatus('syncing');
      try {
        const res = await pushLocalSnapshotToCloud(activeWsId);
        if (res.conflicts.length > 0) {
          errorStreakRef.current = 0;
          nextRetryAtRef.current = 0;
          setStatus('conflict');
          onConflicts?.(res.conflicts);
        } else {
          errorStreakRef.current = 0;
          nextRetryAtRef.current = 0;
          lastFingerprintRef.current = fp;
          const nowIso = new Date().toISOString();
          setLastSyncAt(nowIso);
          setStatus('synced');
          onSynced?.(res.pushedCount);
        }
      } catch {
        const offlineNow = typeof navigator !== 'undefined' && !navigator.onLine;
        if (!offlineNow) {
          errorStreakRef.current = Math.min(errorStreakRef.current + 1, 5);
          const backoffMs = Math.min(180_000, 12_000 * Math.pow(2, errorStreakRef.current - 1));
          nextRetryAtRef.current = Date.now() + backoffMs;
        }
        setStatus(offlineNow ? 'offline' : 'error');
      } finally {
        syncingRef.current = false;
      }
    },
    [fbUser, activeWsId, autoSyncEnabled, canWrite, onConflicts, onSynced]
  );

  // Listen to online/offline transitions
  useEffect(() => {
    const onOnline = () => {
      setIsOnline(true);
      errorStreakRef.current = 0;
      nextRetryAtRef.current = 0;
      void runSync(true);
    };
    const onOffline = () => {
      setIsOnline(false);
      setStatus('offline');
    };
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, [runSync]);

  // Periodically detect local changes when auto-sync is active and tab is visible
  useEffect(() => {
    if (!fbUser || !activeWsId || !autoSyncEnabled || !canWrite || !isOnline) return;
    // Prime baseline fingerprint once so mounting does not spuriously push unchanged data
    if (lastFingerprintRef.current === null) {
      lastFingerprintRef.current = computeSnapshotFingerprint(createFullBackupSnapshot());
    }
    const checkForChanges = () => {
      if (typeof document !== 'undefined' && document.hidden) return;
      if (typeof document !== 'undefined' && document.documentElement.dataset.bhScrolling === '1') return;
      if (Date.now() < nextRetryAtRef.current) return;
      const runHash = () => {
        if (typeof document !== 'undefined' && document.hidden) return;
        const currentFp = computeSnapshotFingerprint(createFullBackupSnapshot());
        if (currentFp !== lastFingerprintRef.current) {
          void runSync(false);
        }
      };
      const win = window as Window & {
        requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
      };
      if (typeof win.requestIdleCallback === 'function') {
        win.requestIdleCallback(runHash, { timeout: 2500 });
      } else {
        window.setTimeout(runHash, 120);
      }
    };
    const timer = window.setInterval(checkForChanges, 45000);
    const onVisibility = () => {
      if (typeof document !== 'undefined' && !document.hidden) {
        checkForChanges();
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [fbUser, activeWsId, autoSyncEnabled, canWrite, isOnline, runSync]);

  const markBaselineNow = useCallback(() => {
    lastFingerprintRef.current = computeSnapshotFingerprint(createFullBackupSnapshot());
  }, []);

  return {
    fbUser,
    activeWsId,
    isOnline,
    autoSyncEnabled,
    setAutoSyncEnabled,
    status,
    lastSyncAt,
    triggerSyncNow: () => runSync(true),
    markBaselineNow,
  };
}
