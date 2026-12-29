import { useCallback, useEffect, useState } from 'react';
import { runSupabaseConnectionTest } from '../core/diagnostics';
import { syncManager } from '../core/sync/syncManager';
import type {
  SupabaseSyncConfig,
  SyncDeviceId,
  SyncManagerSnapshot,
  SyncModeToggles,
} from '../core/sync/types';

export function useSyncEngine() {
  const [snapshot, setSnapshot] = useState<SyncManagerSnapshot>(() => syncManager.getSnapshot());

  useEffect(() => {
    const unsubscribe = syncManager.subscribe(setSnapshot);
    void syncManager.init();
    return unsubscribe;
  }, []);

  const selectDevice = useCallback((deviceId: SyncDeviceId) => syncManager.selectDevice(deviceId), []);
  const setModeEnabled = useCallback(
    (mode: keyof SyncModeToggles, enabled: boolean) => syncManager.setModeEnabled(mode, enabled),
    []
  );
  const selectLocalFolder = useCallback(() => syncManager.selectLocalBackupFolder(), []);
  const updateLocalSchedule = useCallback(
    (autoBackupEnabled: boolean, intervalMinutes: number) =>
      syncManager.updateLocalBackupSchedule(autoBackupEnabled, intervalMinutes),
    []
  );
  const runLocalBackup = useCallback(() => syncManager.runLocalBackup(), []);
  const importLocalBackupJson = useCallback(
    (rawText: string) => syncManager.importLocalBackupJson(rawText),
    []
  );
  const updateSupabaseConfig = useCallback(
    (patch: Partial<SupabaseSyncConfig>) => syncManager.updateSupabaseConfig(patch),
    []
  );
  const testSupabaseConnection = useCallback(async (override?: Partial<SupabaseSyncConfig>) => {
    const res = await runSupabaseConnectionTest(override ? { config: override } : {});
    syncManager.setSupabaseConnectionStatus(
      res.status === 'pass',
      res.status === 'pass' ? null : [res.summaryFa, res.explanationFa].filter(Boolean).join(' — '),
      res.latencyMs ?? null
    );
    return res;
  }, []);
  const syncWithSupabase = useCallback(() => syncManager.syncWithSupabase(), []);
  const checkAndSyncLive = useCallback(() => syncManager.runHealthCheckAndSync({ syncIfConfigured: false }), []);
  const listCloudBackups = useCallback(() => syncManager.listCloudBackups(), []);
  const saveCloudBackup = useCallback(
    (label?: string, passphrase?: string) => syncManager.saveCloudBackup(label, passphrase),
    []
  );
  const restoreCloudBackup = useCallback(
    (id: string, passphrase?: string) => syncManager.restoreCloudBackup(id, passphrase),
    []
  );
  const deleteCloudBackup = useCallback((id: string) => syncManager.deleteCloudBackup(id), []);
  const createP2pOfferCode = useCallback(() => syncManager.createP2pOfferCode(), []);
  const acceptP2pOfferAndCreateAnswer = useCallback(
    (offerCode: string) => syncManager.acceptP2pOfferAndCreateAnswer(offerCode),
    []
  );
  const acceptP2pAnswerCode = useCallback(
    (answerCode: string) => syncManager.acceptP2pAnswerCode(answerCode),
    []
  );
  const closeP2pSession = useCallback(() => syncManager.closeP2pSession(), []);

  return {
    snapshot,
    selectDevice,
    setModeEnabled,
    selectLocalFolder,
    updateLocalSchedule,
    runLocalBackup,
    importLocalBackupJson,
    updateSupabaseConfig,
    testSupabaseConnection,
    syncWithSupabase,
    checkAndSyncLive,
    listCloudBackups,
    saveCloudBackup,
    restoreCloudBackup,
    deleteCloudBackup,
    createP2pOfferCode,
    acceptP2pOfferAndCreateAnswer,
    acceptP2pAnswerCode,
    closeP2pSession,
  };
}
