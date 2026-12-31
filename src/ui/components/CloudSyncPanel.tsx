import React, { useCallback, useEffect, useState } from 'react';
import type { User } from 'firebase/auth';
import { logOut, signInWithGoogle, subscribeFirebaseAuth } from '../../lib/firebase';
import {
  createCloudWorkspace,
  fetchCloudActivity,
  fetchCloudBackupSnapshot,
  fetchCloudMembersAndInvites,
  fetchCloudProfile,
  getCloudCollectionLabel,
  inviteCloudMember,
  listCloudBackups,
  pullCloudToSnapshot,
  pushLocalSnapshotToCloud,
  removeCloudMember,
  resolveCloudConflict,
  revokeCloudInvitation,
  saveCloudBackup,
  updateCloudMemberRole,
  type CloudActivityRecord,
  type CloudBackupMeta,
  type CloudInvitationRecord,
  type CloudMemberRecord,
  type CloudSyncConflict,
  type CloudWorkspaceSummary,
} from '../../core/services/cloudSyncService';
import { useCloudAutoSync } from '../../hooks/useCloudAutoSync';
import { toPersianDigits } from '../../core/domain/accountingData';
import { CloudConflictModal } from './CloudConflictModal';
import { Icon } from './Icon';

interface CloudSyncPanelProps {
  onApplyRemoteSnapshot: (data: Record<string, unknown>) => void;
  onNotify: (msg: string) => void;
}

const ROLE_LABELS: Record<CloudWorkspaceSummary['role'], string> = {
  owner: 'مالک',
  admin: 'مدیر سیستم',
  accountant: 'حسابدار',
  cashier: 'صندوق‌دار',
  viewer: 'فقط مشاهده',
};

function formatSyncTime(iso: string | null): string {
  if (!iso) return 'هنوز انجام نشده';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString('fa-IR', { dateStyle: 'short', timeStyle: 'short' });
}

export const CloudSyncPanel: React.FC<CloudSyncPanelProps> = ({
  onApplyRemoteSnapshot,
  onNotify,
}) => {
  const [fbUser, setFbUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState('');
  const [workspaces, setWorkspaces] = useState<CloudWorkspaceSummary[]>([]);
  const [selectedWsId, setSelectedWsId] = useState<number | null>(null);
  const [members, setMembers] = useState<CloudMemberRecord[]>([]);
  const [invitations, setInvitations] = useState<CloudInvitationRecord[]>([]);
  const [activity, setActivity] = useState<CloudActivityRecord[]>([]);
  const [backups, setBackups] = useState<CloudBackupMeta[]>([]);
  const [conflicts, setConflicts] = useState<CloudSyncConflict[]>([]);
  const [conflictBusyKey, setConflictBusyKey] = useState<string | null>(null);
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteRole, setInviteRole] = useState<CloudWorkspaceSummary['role']>('accountant');
  const [newWsName, setNewWsName] = useState('');
  const [backupLabel, setBackupLabel] = useState('');

  const currentWs = workspaces.find((w) => w.id === selectedWsId);
  const canManageMembers = currentWs?.role === 'owner' || currentWs?.role === 'admin';

  const autoSync = useCloudAutoSync({
    workspaceId: selectedWsId,
    enabledByRole: currentWs?.role !== 'viewer',
    onConflicts: (nextConflicts) => {
      setConflicts(nextConflicts);
      onNotify(
        `${toPersianDigits(nextConflicts.length)} تعارض نسخه هنگام همگام‌سازی شناسایی شد؛ لطفاً در پنجره حل تعارض انتخاب کنید.`
      );
    },
  });

  const loadWorkspaceDetails = useCallback(async (wsId: number) => {
    try {
      const [{ members: mList, invitations: iList }, bList, aList] = await Promise.all([
        fetchCloudMembersAndInvites(wsId),
        listCloudBackups(wsId),
        fetchCloudActivity(wsId, 20).catch(() => []),
      ]);
      setMembers(mList);
      setInvitations(iList);
      setBackups(bList);
      setActivity(aList);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'خطا در دریافت اطلاعات فضای کاری.');
    }
  }, []);

  const refreshProfile = useCallback(async () => {
    setErrorMsg('');
    try {
      const profile = await fetchCloudProfile();
      setWorkspaces(profile.workspaces);
      if (profile.acceptedInvitations > 0) {
        onNotify(
          `${toPersianDigits(profile.acceptedInvitations)} دعوت‌نامه تیمی به‌صورت خودکار فعال و به حساب شما اضافه شد.`
        );
      }
      const firstId = profile.workspaces[0]?.id ?? null;
      const targetId =
        selectedWsId && profile.workspaces.some((w) => w.id === selectedWsId)
          ? selectedWsId
          : firstId;
      setSelectedWsId(targetId);
      if (targetId) {
        await loadWorkspaceDetails(targetId);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'خطا در ارتباط با سرور مرکزی.');
    }
  }, [selectedWsId, loadWorkspaceDetails, onNotify]);

  useEffect(() => {
    let active = true;
    let unsub: (() => void) | undefined;
    void subscribeFirebaseAuth((u) => {
      if (!active) return;
      setFbUser(u);
      setAuthReady(true);
      if (u) {
        void refreshProfile();
      } else {
        setWorkspaces([]);
        setSelectedWsId(null);
        setMembers([]);
        setInvitations([]);
        setActivity([]);
        setBackups([]);
        setConflicts([]);
      }
    })
      .then((fn) => {
        if (active) unsub = fn;
        else fn();
      })
      .catch(() => {
        if (active) {
          setAuthReady(true);
        }
      });
    return () => {
      active = false;
      unsub?.();
    };
  }, [refreshProfile]);

  const handleSignIn = async () => {
    setBusy('signin');
    setErrorMsg('');
    try {
      await signInWithGoogle();
      onNotify('ورود با حساب گوگل انجام شد؛ همگام‌سازی ابری فعال است.');
    } catch (err) {
      const raw = err instanceof Error ? err.message : 'ورود با گوگل ناموفق بود.';
      setErrorMsg(raw.includes('popup-closed') ? 'پنجره ورود بسته شد.' : raw);
    } finally {
      setBusy(null);
    }
  };

  const handleSignOut = async () => {
    setBusy('signout');
    try {
      await logOut();
      onNotify('خروج از حساب ابری انجام شد؛ برنامه همچنان به‌صورت آفلاین در دسترس است.');
    } finally {
      setBusy(null);
    }
  };

  const handlePush = async () => {
    if (!selectedWsId) return;
    setBusy('push');
    setErrorMsg('');
    try {
      const res = await pushLocalSnapshotToCloud(selectedWsId);
      if (res.conflicts.length > 0) {
        setConflicts(res.conflicts);
        onNotify(
          `${toPersianDigits(res.pushedCount)} بخش ارسال شد؛ ${toPersianDigits(res.conflicts.length)} تعارض نسخه نیازمند تصمیم شماست.`
        );
      } else {
        autoSync.markBaselineNow();
        onNotify(`${toPersianDigits(res.pushedCount)} بخش حسابداری با موفقیت روی سرور مرکزی ثبت شد.`);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'ارسال داده‌ها ناموفق بود.');
    } finally {
      setBusy(null);
    }
  };

  const handlePull = async () => {
    if (!selectedWsId) return;
    setBusy('pull');
    setErrorMsg('');
    try {
      const res = await pullCloudToSnapshot(selectedWsId);
      if (res.collectionsCount === 0) {
        onNotify('هنوز داده‌ای در این فضای کاری ابری ذخیره نشده است. ابتدا ارسال (Push) را بزنید.');
      } else {
        onApplyRemoteSnapshot(res.data);
        setConflicts([]);
        autoSync.markBaselineNow();
        onNotify(
          `${toPersianDigits(res.collectionsCount)} بخش از سرور مرکزی دریافت و اعمال شد.`
        );
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'دریافت داده‌ها ناموفق بود.');
    } finally {
      setBusy(null);
    }
  };

  const handleResolveOneConflict = async (
    conflict: CloudSyncConflict,
    resolution: 'local' | 'server'
  ) => {
    if (!selectedWsId) return;
    setConflictBusyKey(conflict.storageKey);
    setErrorMsg('');
    try {
      const res = await resolveCloudConflict({
        workspaceId: selectedWsId,
        conflict,
        resolution,
      });
      if (res.appliedServerData) {
        onApplyRemoteSnapshot(res.appliedServerData);
      }
      setConflicts((prev) => prev.filter((c) => c.storageKey !== conflict.storageKey));
      autoSync.markBaselineNow();
      onNotify(
        resolution === 'local'
          ? 'نسخه این دستگاه روی سرور مرکزی ثبت شد.'
          : 'نسخه سرور مرکزی دریافت و جایگزین شد.'
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'حل تعارض ناموفق بود.');
    } finally {
      setConflictBusyKey(null);
    }
  };

  const handleResolveAllConflicts = async (resolution: 'local' | 'server') => {
    if (!selectedWsId || conflicts.length === 0) return;
    setConflictBusyKey('__all__');
    setErrorMsg('');
    try {
      const mergedServer: Record<string, unknown> = {};
      for (const conflict of conflicts) {
        const res = await resolveCloudConflict({
          workspaceId: selectedWsId,
          conflict,
          resolution,
        });
        if (res.appliedServerData) {
          Object.assign(mergedServer, res.appliedServerData);
        }
      }
      if (Object.keys(mergedServer).length > 0) {
        onApplyRemoteSnapshot(mergedServer);
      }
      setConflicts([]);
      autoSync.markBaselineNow();
      onNotify(
        resolution === 'local'
          ? 'تمام تعارض‌ها با نسخه این دستگاه همگام شدند.'
          : 'تمام تعارض‌ها با نسخه سرور مرکزی جایگزین شدند.'
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'حل گروهی تعارض‌ها ناموفق بود.');
    } finally {
      setConflictBusyKey(null);
    }
  };

  const handleInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedWsId || !inviteEmail.trim()) return;
    setBusy('invite');
    setErrorMsg('');
    try {
      const res = await inviteCloudMember({
        workspaceId: selectedWsId,
        email: inviteEmail.trim(),
        role: inviteRole,
      });
      setInviteEmail('');
      await loadWorkspaceDetails(selectedWsId);
      onNotify(
        res.status === 'invited'
          ? 'دعوت‌نامه ثبت شد؛ به محض اولین ورود این کاربر با گوگل، دسترسی او خودکار فعال می‌شود.'
          : 'دسترسی کاربر با موفقیت ثبت یا به‌روزرسانی شد.'
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'افزودن عضو ناموفق بود.');
    } finally {
      setBusy(null);
    }
  };

  const handleRevokeInvitation = async (invitationId: number) => {
    if (!selectedWsId) return;
    setBusy(`revoke-${invitationId}`);
    setErrorMsg('');
    try {
      await revokeCloudInvitation(selectedWsId, invitationId);
      await loadWorkspaceDetails(selectedWsId);
      onNotify('دعوت‌نامه در انتظار لغو شد.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'لغو دعوت‌نامه ناموفق بود.');
    } finally {
      setBusy(null);
    }
  };

  const handleChangeMemberRole = async (
    memberId: number,
    nextRole: CloudWorkspaceSummary['role']
  ) => {
    if (!selectedWsId) return;
    setBusy(`role-${memberId}`);
    setErrorMsg('');
    try {
      await updateCloudMemberRole({ workspaceId: selectedWsId, memberId, role: nextRole });
      await loadWorkspaceDetails(selectedWsId);
      onNotify('نقش عضو تیم با موفقیت به‌روزرسانی شد.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'تغییر نقش عضو ناموفق بود.');
    } finally {
      setBusy(null);
    }
  };

  const handleRemoveMember = async (memberId: number, email: string) => {
    if (!selectedWsId) return;
    setBusy(`remove-${memberId}`);
    setErrorMsg('');
    try {
      await removeCloudMember(selectedWsId, memberId);
      await loadWorkspaceDetails(selectedWsId);
      onNotify(`دسترسی کاربر ${email} از فضای کاری حذف شد.`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'حذف عضو ناموفق بود.');
    } finally {
      setBusy(null);
    }
  };

  const handleCreateWs = async () => {
    if (!newWsName.trim()) return;
    setBusy('createws');
    setErrorMsg('');
    try {
      const ws = await createCloudWorkspace(newWsName.trim());
      setNewWsName('');
      await refreshProfile();
      setSelectedWsId(ws.id);
      onNotify(`فضای کاری «${ws.name}» ایجاد شد.`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'ساخت فضای کاری ناموفق بود.');
    } finally {
      setBusy(null);
    }
  };

  const handleSaveBackup = async () => {
    if (!selectedWsId) return;
    setBusy('backup');
    setErrorMsg('');
    try {
      const label = backupLabel.trim() || `پشتیبان ${new Date().toLocaleDateString('fa-IR')}`;
      await saveCloudBackup(selectedWsId, label);
      setBackupLabel('');
      await loadWorkspaceDetails(selectedWsId);
      onNotify('نسخه پشتیبان در فضای ابری ذخیره شد.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'ذخیره پشتیبان ناموفق بود.');
    } finally {
      setBusy(null);
    }
  };

  const handleRestoreBackup = async (backupId: number) => {
    if (!selectedWsId) return;
    setBusy(`restore-${backupId}`);
    setErrorMsg('');
    try {
      const data = await fetchCloudBackupSnapshot(selectedWsId, backupId);
      onApplyRemoteSnapshot(data);
      autoSync.markBaselineNow();
      onNotify('پشتیبان ابری با موفقیت بازیابی شد.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'بازیابی پشتیبان ناموفق بود.');
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="rounded-2xl border border-sky-500/30 bg-sky-500/5 p-3.5 sm:p-4 space-y-3 text-[12px]">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <Icon name="cloud_sync" className="w-5 h-5 text-sky-600 dark:text-sky-400 shrink-0" />
          <div className="min-w-0">
            <h3 className="font-bold text-[13px] text-light-on-surface dark:text-dark-on-surface">
              حساب ابری و همگام‌سازی چندکاربره (آفلاین + آنلاین)
            </h3>
            <p className="text-[11px] text-light-on-surface-variant">
              در حالت قطع اینترنت همه ثبت‌ها محلی ذخیره می‌شوند و با اتصال مجدد خودکار همگام‌سازی می‌گردند.
            </p>
          </div>
        </div>
        {authReady && fbUser && (
          <button
            type="button"
            disabled={busy !== null}
            onClick={() => void handleSignOut()}
            className="min-h-[36px] px-3 py-1.5 rounded-lg border border-light-outline-variant text-[11px] font-semibold cursor-pointer hover:bg-rose-500/10"
          >
            خروج از حساب ({fbUser.email})
          </button>
        )}
      </div>

      {errorMsg && (
        <div className="p-2.5 rounded-xl bg-rose-500/15 border border-rose-500/30 text-rose-800 dark:text-rose-200 text-[11.5px]">
          {errorMsg}
        </div>
      )}

      {!authReady ? (
        <p className="text-[11.5px] text-light-on-surface-variant">در حال بررسی وضعیت حساب...</p>
      ) : !fbUser ? (
        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
          <span className="text-[11.5px] text-light-on-surface-variant">
            برای اشتراک‌گذاری داده بین چند کاربر و ذخیره نسخه پشتیبان مرکزی وارد شوید.
          </span>
          <button
            type="button"
            disabled={busy !== null}
            onClick={() => void handleSignIn()}
            className="min-h-[40px] inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-sky-600 hover:bg-sky-700 text-white font-bold text-[12px] cursor-pointer disabled:opacity-60"
          >
            <Icon name="login" className="w-4 h-4" />
            {busy === 'signin' ? 'در حال اتصال...' : 'ورود با حساب گوگل'}
          </button>
        </div>
      ) : (
        <div className="space-y-3">
          {/* Auto-sync toggle + status strip */}
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-light-outline-variant bg-light-surface-container-lowest/75 dark:bg-dark-surface-container/60 px-3 py-2 text-[11px]">
            <label className="inline-flex items-center gap-2 cursor-pointer font-semibold">
              <input
                type="checkbox"
                checked={autoSync.autoSyncEnabled}
                onChange={(e) => autoSync.setAutoSyncEnabled(e.target.checked)}
                className="w-4 h-4 accent-sky-600"
              />
              <span>همگام‌سازی خودکار هنگام تغییر داده و اتصال مجدد</span>
            </label>
            <div className="flex flex-wrap items-center gap-2 text-light-on-surface-variant">
              <span className="inline-flex items-center gap-1 font-semibold">
                <Icon
                  name={autoSync.isOnline ? 'cloud_done' : 'cloud_off'}
                  className={`w-3.5 h-3.5 ${
                    autoSync.isOnline ? 'text-emerald-600 dark:text-emerald-400' : 'text-amber-600'
                  }`}
                />
                {autoSync.status === 'syncing'
                  ? 'در حال همگام‌سازی...'
                  : autoSync.isOnline
                  ? 'متصل'
                  : 'آفلاین'}
              </span>
              <span>· آخرین همگام‌سازی: {formatSyncTime(autoSync.lastSyncAt)}</span>
            </div>
          </div>

          {/* Pending conflict banner */}
          {conflicts.length > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-2 p-2.5 rounded-xl bg-amber-500/15 border border-amber-500/40 text-amber-900 dark:text-amber-200 text-[11.5px]">
              <span>
                {toPersianDigits(conflicts.length)} بخش با تغییرات جدیدتر در سرور تعارض دارد.
              </span>
              <button
                type="button"
                onClick={() => {
                  // Re-triggers modal naturally since conflicts.length > 0
                  setConflicts((prev) => [...prev]);
                }}
                className="px-3 py-1 rounded-lg bg-amber-600 text-white font-semibold text-[11px] cursor-pointer"
              >
                باز کردن پنجره حل تعارض
              </button>
            </div>
          )}

          {/* Workspace Selector + Push/Pull */}
          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="انتخاب فضای کاری ابری"
              value={selectedWsId ?? ''}
              onChange={(e) => {
                const id = Number(e.target.value);
                setSelectedWsId(id);
                if (id) void loadWorkspaceDetails(id);
              }}
              className="flex-1 min-w-[180px] min-h-[38px] px-2.5 py-1.5 rounded-lg bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant font-semibold"
            >
              {workspaces.map((ws) => (
                <option key={ws.id} value={ws.id}>
                  {ws.name} ({ROLE_LABELS[ws.role]})
                </option>
              ))}
            </select>
            <button
              type="button"
              disabled={!selectedWsId || busy !== null || currentWs?.role === 'viewer'}
              onClick={() => void handlePush()}
              className="min-h-[38px] inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-600 text-white font-bold text-[11.5px] cursor-pointer disabled:opacity-50"
            >
              <Icon name="cloud_upload" className="w-4 h-4" />
              {busy === 'push' ? 'ارسال...' : 'ارسال به سرور (Push)'}
            </button>
            <button
              type="button"
              disabled={!selectedWsId || busy !== null}
              onClick={() => void handlePull()}
              className="min-h-[38px] inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-sky-600 text-white font-bold text-[11.5px] cursor-pointer disabled:opacity-50"
            >
              <Icon name="cloud_download" className="w-4 h-4" />
              {busy === 'pull' ? 'دریافت...' : 'دریافت از سرور (Pull)'}
            </button>
          </div>

          {/* Create additional workspace */}
          <div className="flex flex-wrap items-center gap-2">
            <input
              type="text"
              value={newWsName}
              onChange={(e) => setNewWsName(e.target.value)}
              placeholder="نام فضای کاری یا شعبه جدید..."
              className="flex-1 min-w-[160px] min-h-[36px] px-2.5 py-1.5 rounded-lg bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant text-[11.5px]"
            />
            <button
              type="button"
              disabled={!newWsName.trim() || busy !== null}
              onClick={() => void handleCreateWs()}
              className="min-h-[36px] px-3 py-1.5 rounded-lg border border-light-outline-variant font-semibold text-[11.5px] cursor-pointer disabled:opacity-50"
            >
              + ایجاد فضای کاری
            </button>
          </div>

          {/* Team Members & Pending Invitations */}
          <div className="rounded-xl border border-light-outline-variant p-2.5 space-y-2 bg-light-surface-container-lowest/70 dark:bg-dark-surface-container/50">
            <div className="font-bold text-[11.5px]">اعضای تیم و سطوح دسترسی</div>
            <div className="divide-y divide-light-outline-variant/60 text-[11px]">
              {members.map((m) => {
                const isOwnerRow = m.role === 'owner';
                const canEditThisMember = canManageMembers && !isOwnerRow && m.uid !== fbUser.uid;
                return (
                  <div key={m.id} className="py-1.5 flex flex-wrap items-center justify-between gap-2">
                    <div className="min-w-0 flex-1 space-y-0.5">
                      <span className="block truncate font-mono" dir="ltr">
                        {m.email}
                      </span>
                      {m.displayName && (
                        <span className="block text-[10.5px] text-light-on-surface-variant truncate">
                          {m.displayName}
                        </span>
                      )}
                      <span className="flex items-center gap-1 text-[10px] text-light-on-surface-variant">
                        <Icon
                          name={m.lastSyncAt ? 'cloud_done' : 'history_toggle_off'}
                          className={`w-3 h-3 shrink-0 ${m.lastSyncAt ? 'text-emerald-600 dark:text-emerald-400' : 'opacity-60'}`}
                        />
                        {m.lastSyncAt
                          ? `آخرین همگام‌سازی: ${formatSyncTime(m.lastSyncAt)}${m.syncOpsCount ? ` (${toPersianDigits(m.syncOpsCount)} تغییر)` : ''}`
                          : 'هنوز همگام‌سازی ثبت نشده'}
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      {canEditThisMember ? (
                        <>
                          <select
                            aria-label={`تغییر نقش ${m.email}`}
                            disabled={busy !== null}
                            value={m.role}
                            onChange={(e) =>
                              void handleChangeMemberRole(
                                m.id,
                                e.target.value as CloudWorkspaceSummary['role']
                              )
                            }
                            className="min-h-[34px] px-2 py-1 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant text-[11px] font-semibold"
                          >
                            <option value="admin">مدیر سیستم</option>
                            <option value="accountant">حسابدار</option>
                            <option value="cashier">صندوق‌دار</option>
                            <option value="viewer">فقط مشاهده</option>
                          </select>
                          <button
                            type="button"
                            disabled={busy !== null}
                            onClick={() => void handleRemoveMember(m.id, m.email)}
                            aria-label={`حذف عضو ${m.email}`}
                            title="حذف دسترسی عضو"
                            className="min-w-[34px] min-h-[34px] inline-flex items-center justify-center rounded-lg hover:bg-rose-500/15 text-rose-600 dark:text-rose-400 cursor-pointer disabled:opacity-50"
                          >
                            <Icon name="delete" className="w-4 h-4" />
                          </button>
                        </>
                      ) : (
                        <span className="shrink-0 px-2 py-0.5 rounded bg-sky-500/15 text-sky-800 dark:text-sky-200 font-semibold">
                          {ROLE_LABELS[m.role]}
                        </span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>

            {invitations.length > 0 && (
              <div className="pt-1.5 border-t border-dashed border-light-outline-variant space-y-1">
                <div className="text-[11px] font-semibold text-amber-800 dark:text-amber-300">
                  دعوت‌نامه‌های در انتظار اولین ورود ({toPersianDigits(invitations.length)})
                </div>
                <div className="divide-y divide-light-outline-variant/50 text-[11px]">
                  {invitations.map((inv) => (
                    <div key={inv.id} className="py-1.5 flex items-center justify-between gap-2">
                      <span className="truncate font-mono" dir="ltr">
                        {inv.email}
                      </span>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <span className="px-2 py-0.5 rounded bg-amber-500/15 text-amber-800 dark:text-amber-200 font-semibold">
                          در انتظار · {ROLE_LABELS[inv.role]}
                        </span>
                        {canManageMembers && (
                          <button
                            type="button"
                            disabled={busy !== null}
                            onClick={() => void handleRevokeInvitation(inv.id)}
                            aria-label={`لغو دعوت ${inv.email}`}
                            className="min-w-[30px] min-h-[30px] inline-flex items-center justify-center rounded-lg hover:bg-rose-500/15 text-rose-600 dark:text-rose-400 cursor-pointer disabled:opacity-50"
                          >
                            <Icon name="delete" className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {canManageMembers && (
              <form
                onSubmit={(e) => void handleInvite(e)}
                className="flex flex-wrap items-center gap-1.5 pt-1"
              >
                <input
                  type="email"
                  dir="ltr"
                  value={inviteEmail}
                  onChange={(e) => setInviteEmail(e.target.value)}
                  placeholder="colleague@gmail.com"
                  className="flex-1 min-w-[160px] min-h-[36px] px-2.5 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant text-[11px]"
                />
                <select
                  aria-label="نقش کاربر جدید"
                  value={inviteRole}
                  onChange={(e) => setInviteRole(e.target.value as CloudWorkspaceSummary['role'])}
                  className="min-h-[36px] px-2 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant text-[11px]"
                >
                  <option value="admin">مدیر سیستم</option>
                  <option value="accountant">حسابدار</option>
                  <option value="cashier">صندوق‌دار</option>
                  <option value="viewer">فقط مشاهده</option>
                </select>
                <button
                  type="submit"
                  disabled={!inviteEmail.trim() || busy !== null}
                  className="min-h-[36px] px-3 py-1.5 rounded-lg bg-light-primary text-white font-semibold text-[11px] cursor-pointer disabled:opacity-50"
                >
                  دعوت / ثبت عضو
                </button>
              </form>
            )}
          </div>

          {/* Cloud Backups */}
          <div className="rounded-xl border border-light-outline-variant p-2.5 space-y-2 bg-light-surface-container-lowest/70 dark:bg-dark-surface-container/50">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-bold text-[11.5px]">نسخه‌های پشتیبان ابری</span>
              <div className="flex items-center gap-1.5">
                <input
                  type="text"
                  value={backupLabel}
                  onChange={(e) => setBackupLabel(e.target.value)}
                  placeholder="عنوان پشتیبان..."
                  className="w-36 min-h-[34px] px-2 py-1 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant text-[11px]"
                />
                <button
                  type="button"
                  disabled={!selectedWsId || busy !== null}
                  onClick={() => void handleSaveBackup()}
                  className="min-h-[34px] px-2.5 py-1 rounded-lg bg-indigo-600 text-white font-semibold text-[11px] cursor-pointer disabled:opacity-50"
                >
                  ذخیره پشتیبان
                </button>
              </div>
            </div>
            {backups.length === 0 ? (
              <p className="text-[11px] text-light-on-surface-variant">
                هنوز نسخه پشتیبانی ذخیره نشده است.
              </p>
            ) : (
              <div className="divide-y divide-light-outline-variant/60 max-h-32 overflow-y-auto text-[11px]">
                {backups.map((b) => (
                  <div key={b.id} className="py-1.5 flex items-center justify-between gap-2">
                    <span className="truncate">{b.label}</span>
                    <button
                      type="button"
                      disabled={busy !== null}
                      onClick={() => void handleRestoreBackup(b.id)}
                      className="shrink-0 min-h-[30px] px-2 py-0.5 rounded bg-light-primary/15 text-light-primary font-semibold cursor-pointer"
                    >
                      بازیابی
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Cloud Activity History */}
          <div className="rounded-xl border border-light-outline-variant p-2.5 space-y-2 bg-light-surface-container-lowest/70 dark:bg-dark-surface-container/50">
            <div className="flex items-center justify-between gap-2">
              <span className="font-bold text-[11.5px]">تاریخچه تغییرات ابری</span>
              <button
                type="button"
                disabled={!selectedWsId || busy !== null}
                onClick={() => selectedWsId && void loadWorkspaceDetails(selectedWsId)}
                className="min-h-[30px] px-2 py-0.5 rounded border border-light-outline-variant text-[10.5px] font-semibold cursor-pointer disabled:opacity-50"
              >
                به‌روزرسانی
              </button>
            </div>
            {activity.length === 0 ? (
              <p className="text-[11px] text-light-on-surface-variant">
                هنوز تغییری در این فضای کاری ثبت نشده است.
              </p>
            ) : (
              <div className="divide-y divide-light-outline-variant/60 max-h-40 overflow-y-auto text-[11px]">
                {activity.map((item) => (
                  <div key={item.id} className="py-1.5 flex flex-wrap items-center justify-between gap-1.5">
                    <div className="min-w-0">
                      <span className="font-semibold text-light-on-surface dark:text-dark-on-surface">
                        {getCloudCollectionLabel(item.storageKey)}
                      </span>
                      <span className="text-light-on-surface-variant ms-1.5">
                        · نسخه {toPersianDigits(item.serverRevision)}
                      </span>
                      <div className="text-[10.5px] text-light-on-surface-variant truncate" dir="ltr">
                        {item.actorName || item.actorEmail || 'عضو تیم'}
                      </div>
                    </div>
                    <span className="text-[10.5px] text-light-on-surface-variant shrink-0">
                      {formatSyncTime(item.createdAt)}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      <CloudConflictModal
        conflicts={conflicts}
        busyKey={conflictBusyKey}
        onResolveOne={(conflict, resolution) => void handleResolveOneConflict(conflict, resolution)}
        onResolveAll={(resolution) => void handleResolveAllConflicts(resolution)}
        onClose={() => setConflicts([])}
      />
    </div>
  );
};
