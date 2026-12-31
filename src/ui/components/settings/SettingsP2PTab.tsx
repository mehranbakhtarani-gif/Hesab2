import React, { useEffect, useState } from 'react';
import { toPersianDigits } from '../../../core/domain/accountingData';
import type {
  ConflictPolicy,
  RenderQualityMode,
  RenderRateMode,
  UserPreferences,
} from '../../../core/domain/types';
import {
  acceptPairingResponderOffer,
  broadcastMeshPacket,
  checkMeshRelayHealth,
  createPairingInvitationChallenge,
  ensureLocalMeshIdentity,
  loadPairedPeersFromIdb,
  registerMeshRelayDevice,
  respondToPairingChallenge,
  revokeMeshRelayPeer,
  revokePairedPeerInIdb,
  rotateLocalMeshIdentity,
  savePairedPeerToIdb,
  type LocalMeshIdentitySummary,
  type MeshRelayHealthStatus,
} from '../../../core/storage/indexedDbVault';
import type { PairedPeerRecord } from '../../../core/domain/types';
import { PWAInstallButton } from '../PWAInstallButton';
import { SyncDevicePanel } from '../SyncDevicePanel';

interface SettingsP2PTabProps {
  open: boolean;
  userPrefs: UserPreferences;
  onUpdateUserPrefs: (prefs: UserPreferences) => void;
  onSyncRelayNow?: () => void | Promise<void>;
  onNotify: (msg: string) => void;
}

export const SettingsP2PTab: React.FC<SettingsP2PTabProps> = ({
  open,
  userPrefs,
  onUpdateUserPrefs,
  onSyncRelayNow,
  onNotify,
}) => {
  const [meshIdentity, setMeshIdentity] = useState<LocalMeshIdentitySummary | null>(null);
  const [pairedPeers, setPairedPeers] = useState<PairedPeerRecord[]>([]);
  const [generatedChallengeJson, setGeneratedChallengeJson] = useState('');
  const [generatedOfferJson, setGeneratedOfferJson] = useState('');
  const [incomingHandshakeJson, setIncomingHandshakeJson] = useState('');
  const [meshPairingMsg, setMeshPairingMsg] = useState('');
  const [relayStatusMsg, setRelayStatusMsg] = useState('');
  const [relayHealth, setRelayHealth] = useState<MeshRelayHealthStatus | null>(null);
  const [relayBusy, setRelayBusy] = useState(false);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    void (async () => {
      const [id, peers] = await Promise.all([
        ensureLocalMeshIdentity(),
        loadPairedPeersFromIdb(),
      ]);
      if (!cancelled) {
        setMeshIdentity(id);
        setPairedPeers(peers);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [open]);

  return (
    <div className="flex flex-col gap-3 text-[12px]">
      <SyncDevicePanel onNotify={onNotify} />
      <div className="p-3.5 sm:p-4 rounded-xl bg-light-surface-container-low/75 dark:bg-dark-surface-container/75 border border-light-outline-variant space-y-2.5">
        <div className="font-bold">تنظیمات کیفیت رندر، نرخ فریم و اسکرول مجازی</div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <label className="flex items-center justify-between gap-2 p-3 rounded-xl bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant cursor-pointer min-h-[56px]">
            <div>
              <div className="font-bold">حداکثر کیفیت بصری (Glass + Aura)</div>
              <div className="text-[11px] text-light-on-surface-variant dark:text-dark-on-surface-variant">مناسب نمایشگرهای ۶۰ تا ۱۲۰ هرتز</div>
            </div>
            <input
              type="radio"
              name="renderQuality"
              checked={(userPrefs.renderQuality ?? 'max_quality') === 'max_quality'}
              onChange={() =>
                onUpdateUserPrefs({ ...userPrefs, renderQuality: 'max_quality' as RenderQualityMode })
              }
            />
          </label>
          <label className="flex items-center justify-between gap-2 p-3 rounded-xl bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant cursor-pointer min-h-[56px]">
            <div>
              <div className="font-bold">حداکثر سرعت و مصرف کم باطری</div>
              <div className="text-[11px] text-light-on-surface-variant">کاهش افکت محوشدگی (Backdrop Blur)</div>
            </div>
            <input
              type="radio"
              name="renderQuality"
              checked={userPrefs.renderQuality === 'max_performance'}
              onChange={() =>
                onUpdateUserPrefs({
                  ...userPrefs,
                  renderQuality: 'max_performance' as RenderQualityMode,
                })
              }
            />
          </label>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
          <label className="flex flex-col gap-1">
            <span className="font-semibold">نرخ نوسازی رابط کاربری (Render Rate)</span>
            <select
              value={userPrefs.renderRate ?? 'auto'}
              onChange={(e) =>
                onUpdateUserPrefs({ ...userPrefs, renderRate: e.target.value as RenderRateMode })
              }
              className="min-h-[40px] px-2.5 py-1.5 rounded-lg bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant"
            >
              <option value="auto">خودکار تطبیقی (Adaptive)</option>
              <option value="60fps">استاندارد ۶۰ هرتز (پایدار)</option>
              <option value="high_refresh">نرخ بالا ۱۲۰ هرتز+ (فوق‌روان)</option>
            </select>
          </label>
          <label className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant cursor-pointer min-h-[56px]">
            <div>
              <div className="font-bold">اسکرول مجازی جداول بزرگ (Virtual Scrolling)</div>
              <div className="text-[11px] text-light-on-surface-variant">بهینه‌سازی رندر بالای ۵٬۰۰۰ ردیف</div>
            </div>
            <input
              type="checkbox"
              checked={Boolean(userPrefs.virtualScrollEnabled)}
              onChange={(e) =>
                onUpdateUserPrefs({ ...userPrefs, virtualScrollEnabled: e.target.checked })
              }
            />
          </label>
        </div>
      </div>

      <div className="p-3.5 sm:p-4 rounded-xl bg-light-surface-container-low/75 dark:bg-dark-surface-container/75 border border-light-outline-variant space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="font-bold">همگام‌سازی شبکه مش ۳-دستگاهی (P2P Mesh + WebCrypto)</div>
            <div className="text-[11px] text-light-on-surface-variant">
              جفت‌سازی متقابل با کلید غیرقابل‌استخراج ({meshIdentity?.algorithm ?? 'Ed25519'})، چالش تک‌مصرف ۱۵ دقیقه‌ای و همگام‌سازی بی‌درنگ
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              broadcastMeshPacket({
                type: 'PING',
                fromDeviceId: meshIdentity?.deviceId,
                fromName: userPrefs.deviceName || 'ایستگاه حسابداری',
                sentAt: new Date().toISOString(),
              });
              onNotify('پالس همگام‌سازی P2P در شبکه تب‌های محلی ارسال شد.');
            }}
            className="min-h-[38px] px-3 py-1.5 rounded-lg bg-indigo-600 text-white font-semibold cursor-pointer"
          >
            ارسال پالس همگام‌سازی بین تب‌ها
          </button>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <label className="flex flex-col gap-1">
            <span className="font-semibold">نام ایستگاه کاری در شبکه</span>
            <input
              type="text"
              value={userPrefs.deviceName ?? 'ایستگاه اصلی مدیریت'}
              onChange={(e) => onUpdateUserPrefs({ ...userPrefs, deviceName: e.target.value })}
              className="min-h-[40px] px-2.5 py-1.5 rounded-lg bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant"
            />
          </label>
          <label className="flex flex-col gap-1">
            <span className="font-semibold">سیاست حل تعارض همگام‌سازی (Conflict Policy)</span>
            <select
              value={userPrefs.p2pConflictPolicy ?? 'lww'}
              onChange={(e) =>
                onUpdateUserPrefs({
                  ...userPrefs,
                  p2pConflictPolicy: e.target.value as ConflictPolicy,
                })
              }
              className="min-h-[40px] px-2.5 py-1.5 rounded-lg bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant"
            >
              <option value="lww">آخرین تغییر برنده (Last-Write-Wins)</option>
              <option value="manual">بررسی دستی مدیر مالی</option>
              <option value="server_wins">اولویت با ایستگاه اصلی</option>
            </select>
          </label>
        </div>

        {/* Express LAN / Network Mesh Relay Controls */}
        <div className="p-3 rounded-xl bg-light-surface-container-lowest/85 dark:bg-dark-surface-container-low border border-light-outline-variant space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label className="flex items-center gap-2 cursor-pointer font-bold">
              <input
                type="checkbox"
                checked={Boolean(userPrefs.meshRelayEnabled)}
                onChange={(e) =>
                  onUpdateUserPrefs({ ...userPrefs, meshRelayEnabled: e.target.checked })
                }
              />
              <span>فعال‌سازی رله شبکه محلی و بین‌دستگاهی (Express Mesh Relay)</span>
            </label>
            {relayHealth && (
              <span className="px-2 py-0.5 rounded-lg bg-emerald-600/15 text-emerald-700 dark:text-emerald-300 text-[11px] font-bold tabular-nums">
                دستگاه‌های ثبت‌شده: {toPersianDigits(relayHealth.deviceCount)} · صف رله:{' '}
                {toPersianDigits(relayHealth.queuedMessagesCount)}
              </span>
            )}
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-end">
            <label className="sm:col-span-6 flex flex-col gap-1">
              <span className="text-[11px] font-semibold">آدرس سرور رله شبکه (LAN / Express API)</span>
              <input
                type="text"
                dir="ltr"
                value={userPrefs.meshRelayUrl ?? '/api/mesh'}
                onChange={(e) =>
                  onUpdateUserPrefs({ ...userPrefs, meshRelayUrl: e.target.value })
                }
                placeholder="/api/mesh یا http://192.168.1.50:3000/api/mesh"
                className="min-h-[38px] px-2.5 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant font-mono text-[11px]"
              />
            </label>
            <div className="sm:col-span-6 flex flex-wrap gap-1.5">
              <button
                type="button"
                disabled={relayBusy}
                onClick={async () => {
                  setRelayBusy(true);
                  try {
                    const reg = await registerMeshRelayDevice({
                      relayBaseUrl: userPrefs.meshRelayUrl,
                      deviceName: userPrefs.deviceName || userPrefs.displayName,
                    });
                    const health = await checkMeshRelayHealth(userPrefs.meshRelayUrl);
                    setRelayHealth(health);
                    const msg = `دستگاه با شناسه ${reg.deviceId.slice(0, 12)} در رله ثبت شد (${toPersianDigits(health.deviceCount)} دستگاه فعال).`;
                    setRelayStatusMsg(msg);
                    onNotify(msg);
                  } catch (err) {
                    const msg =
                      err instanceof Error
                        ? `خطای اتصال به رله: ${err.message}`
                        : 'اتصال به سرور رله ناموفق بود.';
                    setRelayStatusMsg(msg);
                    onNotify(msg);
                  } finally {
                    setRelayBusy(false);
                  }
                }}
                className="min-h-[38px] px-3 py-1.5 rounded-lg bg-emerald-600 text-white text-[11px] font-semibold cursor-pointer disabled:opacity-50"
              >
                {relayBusy ? 'در حال بررسی...' : 'ثبت دستگاه و تست رله'}
              </button>
              {onSyncRelayNow && (
                <button
                  type="button"
                  disabled={relayBusy || !userPrefs.meshRelayEnabled}
                  onClick={async () => {
                    setRelayBusy(true);
                    try {
                      await onSyncRelayNow();
                      const health = await checkMeshRelayHealth(userPrefs.meshRelayUrl);
                      setRelayHealth(health);
                      setRelayStatusMsg('همگام‌سازی دلتا و Ack با سرور رله انجام شد.');
                    } catch (err) {
                      setRelayStatusMsg(
                        err instanceof Error ? err.message : 'خطا در همگام‌سازی رله'
                      );
                    } finally {
                      setRelayBusy(false);
                    }
                  }}
                  className="min-h-[38px] px-3 py-1.5 rounded-lg bg-indigo-600 text-white text-[11px] font-semibold cursor-pointer disabled:opacity-40"
                >
                  همگام‌سازی فوری با رله
                </button>
              )}
            </div>
          </div>
          {relayStatusMsg && (
            <div className="text-[11px] font-semibold text-indigo-700 dark:text-indigo-300">
              {relayStatusMsg}
            </div>
          )}
        </div>

        {/* Local Device Cryptographic Identity & Reciprocal Pairing Controls */}
        <div className="p-3 rounded-xl bg-white/85 dark:bg-dark-surface-container-low border border-light-outline-variant space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="space-y-0.5 min-w-0">
              <div className="text-[11px] font-bold">هویت رمزنگاری این دستگاه (IndexedDB WebCrypto)</div>
              <div className="text-[11px] font-mono text-light-on-surface-variant break-all" dir="ltr">
                ID: {meshIdentity?.deviceId ?? '...'} · SHA-256: {meshIdentity?.fingerprint ?? '...'}
              </div>
            </div>
            <div className="flex flex-wrap gap-1.5">
              <button
                type="button"
                onClick={async () => {
                  const ch = await createPairingInvitationChallenge(
                    userPrefs.deviceName || 'ایستگاه اصلی مدیریت'
                  );
                  const raw = JSON.stringify(ch);
                  setGeneratedChallengeJson(raw);
                  setGeneratedOfferJson('');
                  setMeshPairingMsg('کد دعوت تک‌مصرف (معتبر تا ۱۵ دقیقه) ساخته شد؛ در دستگاه دوم وارد کنید.');
                  try {
                    await navigator.clipboard.writeText(raw);
                  } catch {
                    // clipboard optional
                  }
                }}
                className="min-h-[36px] px-2.5 py-1 rounded-lg bg-emerald-600 text-white text-[11px] font-semibold cursor-pointer"
              >
                + ساخت کد دعوت ۱۵ دقیقه‌ای
              </button>
              <button
                type="button"
                onClick={async () => {
                  const nextId = await rotateLocalMeshIdentity();
                  setMeshIdentity(nextId);
                  setMeshPairingMsg(`چرخش کلید انجام شد. اثر انگشت جدید: ${nextId.fingerprint}`);
                  onNotify('کلید هویت شبکه مش با موفقیت چرخش یافت.');
                }}
                className="min-h-[36px] px-2.5 py-1 rounded-lg bg-light-surface-container border border-light-outline-variant text-[11px] font-semibold cursor-pointer"
              >
                چرخش کلید هویت (Rotate)
              </button>
            </div>
          </div>

          {generatedChallengeJson && (
            <div className="space-y-1">
              <div className="text-[11px] font-bold text-emerald-700 dark:text-emerald-300">
                گام ۱ (کد دعوت آماده کپی — تک‌مصرف):
              </div>
              <textarea
                readOnly
                dir="ltr"
                rows={2}
                value={generatedChallengeJson}
                onFocus={(e) => e.currentTarget.select()}
                className="w-full p-2 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant font-mono text-[11px]"
              />
            </div>
          )}

          {generatedOfferJson && (
            <div className="space-y-1">
              <div className="text-[11px] font-bold text-indigo-700 dark:text-indigo-300">
                گام ۲ (پاسخ امضاشده این دستگاه برای ارسال به دستگاه دعوت‌کننده):
              </div>
              <textarea
                readOnly
                dir="ltr"
                rows={2}
                value={generatedOfferJson}
                onFocus={(e) => e.currentTarget.select()}
                className="w-full p-2 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant font-mono text-[11px]"
              />
            </div>
          )}

          <div className="space-y-1.5 pt-1 border-t border-light-outline-variant/60">
            <div className="text-[11px] font-bold">اتصال به دستگاه همتا (وارد کردن کد دعوت یا پاسخ همتا)</div>
            <textarea
              dir="ltr"
              rows={2}
              value={incomingHandshakeJson}
              onChange={(e) => setIncomingHandshakeJson(e.target.value)}
              placeholder='کد JSON دعوت (challenge) یا پاسخ همتا (offer) را اینجا جای‌گذاری کنید...'
              className="w-full p-2 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant font-mono text-[11px]"
            />
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={async () => {
                  try {
                    const parsed = JSON.parse(incomingHandshakeJson.trim());
                    if (parsed.kind === 'challenge') {
                      const { offer, peer } = await respondToPairingChallenge(
                        incomingHandshakeJson.trim(),
                        userPrefs.deviceName || 'ایستگاه کاری همتا'
                      );
                      setGeneratedOfferJson(JSON.stringify(offer));
                      setPairedPeers(await loadPairedPeersFromIdb());
                      setIncomingHandshakeJson('');
                      setMeshPairingMsg(
                        `چالش دستگاه «${peer.deviceName}» تایید شد! متن پاسخ بالا را در دستگاه اول ثبت کنید.`
                      );
                    } else if (parsed.kind === 'offer') {
                      const peer = await acceptPairingResponderOffer(incomingHandshakeJson.trim());
                      setPairedPeers(await loadPairedPeersFromIdb());
                      setIncomingHandshakeJson('');
                      setGeneratedChallengeJson('');
                      setMeshPairingMsg(`جفت‌سازی متقابل با دستگاه «${peer.deviceName}» تکمیل شد.`);
                      onNotify(`دستگاه ${peer.deviceName} به شبکه مش متصل شد.`);
                    } else {
                      setMeshPairingMsg('نوع بسته ناشناخته است؛ کد challenge یا offer معتبر وارد کنید.');
                    }
                  } catch (err) {
                    setMeshPairingMsg(
                      err instanceof Error ? err.message : 'خطا در بررسی کد جفت‌سازی P2P'
                    );
                  }
                }}
                className="min-h-[38px] px-3 py-1.5 rounded-lg bg-indigo-600 text-white text-[11px] font-semibold cursor-pointer"
              >
                تایید و اجرای دست‌دادن رمزنگاری (Handshake)
              </button>
              {meshPairingMsg && (
                <span className="text-[11px] font-semibold text-indigo-700 dark:text-indigo-300">
                  {meshPairingMsg}
                </span>
              )}
            </div>
          </div>

          {pairedPeers.length > 0 && (
            <div className="space-y-1.5 pt-2 border-t border-light-outline-variant/60">
              <div className="text-[11px] font-bold">
                دستگاه‌های جفت‌شده ({toPersianDigits(pairedPeers.filter((p) => p.status === 'paired').length)} فعال)
              </div>
              {pairedPeers.map((peer) => (
                <div
                  key={peer.deviceId}
                  className="flex flex-wrap items-center justify-between gap-2 p-2 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant text-[11px]"
                >
                  <div className="min-w-0">
                    <div className="font-bold flex items-center gap-1.5">
                      <span>{peer.deviceName}</span>
                      <span
                        className={`px-1.5 py-0.5 rounded text-[11px] ${
                          peer.status === 'paired'
                            ? 'bg-emerald-600/15 text-emerald-700 dark:text-emerald-300'
                            : 'bg-rose-600/15 text-rose-700 dark:text-rose-300'
                        }`}
                      >
                        {peer.status === 'paired'
                          ? 'متصل'
                          : peer.revocationPendingSync
                          ? 'لغو در انتظار همگام‌سازی'
                          : 'لغوشده'}
                      </span>
                    </div>
                    <div className="font-mono text-[11px] text-light-on-surface-variant break-all" dir="ltr">
                      {peer.deviceId} · {peer.fingerprint}
                    </div>
                  </div>
                  {peer.status === 'paired' && (
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={async () => {
                          const now = new Date().toISOString();
                          await savePairedPeerToIdb({ ...peer, lastHealthCheckAt: now });
                          broadcastMeshPacket({
                            type: 'HEALTH_PING',
                            fromDeviceId: meshIdentity?.deviceId,
                            fromName: userPrefs.deviceName || 'ایستگاه اصلی',
                            targetDeviceId: peer.deviceId,
                            sentAt: now,
                          });
                          setPairedPeers(await loadPairedPeersFromIdb());
                          onNotify(`تست سلامت به ${peer.deviceName} ارسال شد.`);
                        }}
                        className="min-h-[34px] px-2.5 py-1 rounded bg-light-tertiary text-white text-[11px] font-semibold cursor-pointer"
                      >
                        تست سلامت
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          await revokePairedPeerInIdb(peer.deviceId, false);
                          broadcastMeshPacket({
                            type: 'REVOKE_PEER',
                            fromDeviceId: meshIdentity?.deviceId,
                            fromName: userPrefs.deviceName || 'ایستگاه اصلی',
                            targetDeviceId: peer.deviceId,
                            sentAt: new Date().toISOString(),
                          });
                          if (userPrefs.meshRelayEnabled && meshIdentity?.deviceId) {
                            void revokeMeshRelayPeer({
                              relayBaseUrl: userPrefs.meshRelayUrl,
                              deviceId: meshIdentity.deviceId,
                              targetDeviceId: peer.deviceId,
                              pairedToken: peer.outboundToken,
                            });
                          }
                          setPairedPeers(await loadPairedPeersFromIdb());
                          onNotify(`دسترسی دستگاه ${peer.deviceName} لغو شد.`);
                        }}
                        className="min-h-[34px] px-2.5 py-1 rounded bg-rose-600/15 text-rose-700 dark:text-rose-300 text-[11px] font-semibold cursor-pointer"
                      >
                        لغو اتصال
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2 p-3 rounded-xl bg-light-surface-container-low/75 dark:bg-dark-surface-container/75 border border-light-outline-variant">
          <label className="flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={Boolean(userPrefs.nativeNotificationsEnabled)}
              onChange={(e) =>
                onUpdateUserPrefs({ ...userPrefs, nativeNotificationsEnabled: e.target.checked })
              }
            />
            <div>
              <div className="font-bold">اعلان‌های سیستمی بومی (Desktop Notification)</div>
              <div className="text-[11px] text-light-on-surface-variant">هشدار سررسید چک‌ها و اسناد</div>
            </div>
          </label>
          <button
            type="button"
            onClick={async () => {
              if (typeof Notification === 'undefined') {
                onNotify('مرورگر فعلی از اعلان بومی پشتیبانی نمی‌کند.');
                return;
              }
              const perm = await Notification.requestPermission();
              if (perm === 'granted') {
                new Notification('بیلیون حساب', {
                  body: 'اعلان‌های بومی سررسید چک‌ها و عملیات حسابداری فعال است.',
                });
                onUpdateUserPrefs({ ...userPrefs, nativeNotificationsEnabled: true });
                onNotify('اعلان تستی بومی ارسال شد.');
              } else {
                onNotify('مجوز اعلان دسکتاپ صادر نشد؛ هشدارهای درون‌برنامه‌ای فعال هستند.');
              }
            }}
            className="min-h-[36px] px-2.5 py-1 rounded-lg bg-light-tertiary text-white text-[11px] font-semibold shrink-0 cursor-pointer"
          >
            تست اعلان
          </button>
        </div>
        <label className="flex items-center justify-between gap-2 p-3 rounded-xl bg-light-surface-container-low/75 dark:bg-dark-surface-container/75 border border-light-outline-variant cursor-pointer">
          <div>
            <div className="font-bold">پشتیبان خودکار هنگام خروج از صفحه</div>
            <div className="text-[11px] text-light-on-surface-variant">ذخیره آخرین اسنپ‌شات پیش از بستن تب</div>
          </div>
          <input
            type="checkbox"
            checked={userPrefs.autoBackupOnClose !== false}
            onChange={(e) => onUpdateUserPrefs({ ...userPrefs, autoBackupOnClose: e.target.checked })}
          />
        </label>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 p-3 rounded-xl bg-emerald-600/10 border border-emerald-600/25">
        <span>نسخه PWA هسته آفلاین بیلیون حساب: ۱.۴.۲ (به‌روز)</span>
        <div className="flex flex-wrap items-center gap-2">
          <PWAInstallButton showFallbackWhenUnavailable showInstalledBadge />
          <button
            type="button"
            onClick={() => {
              if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
                void navigator.serviceWorker
                  .getRegistration()
                  .then((reg) => reg?.update())
                  .then(() => onNotify('بررسی بروزرسانی هسته آفلاین (Service Worker) انجام شد.'))
                  .catch(() => onNotify('نسخه آفلاین PWA شما فعال و آماده است.'));
              } else {
                onNotify('مرورگر فعلی از سرویس‌ورکر آفلاین پشتیبانی نمی‌کند.');
              }
            }}
            className="min-h-[36px] px-3 py-1 rounded-lg bg-emerald-600 text-white font-semibold cursor-pointer"
          >
            بررسی دستی آپدیت PWA
          </button>
        </div>
      </div>
    </div>
  );
};
