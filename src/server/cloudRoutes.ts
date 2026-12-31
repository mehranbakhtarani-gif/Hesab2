import { Router } from 'express';
import { requireAuth, type AuthRequest } from '../middleware/auth.ts';
import {
  acceptPendingInvitationsForUser,
  addOrUpdateMemberByEmail,
  ALLOWED_CLOUD_ROLES,
  CloudSyncValidationError,
  createWorkspaceBackup,
  createWorkspaceForUser,
  ensureUserDefaultWorkspace,
  getMemberRole,
  getOrCreateCloudUser,
  getWorkspaceBackupSnapshot,
  listPendingInvitations,
  listWorkspaceActivity,
  listWorkspaceBackups,
  listWorkspaceMembers,
  pullWorkspaceCollections,
  pushWorkspaceCollections,
  removeWorkspaceMember,
  revokePendingInvitation,
  updateWorkspaceMemberRole,
  type PushCollectionInput,
  type WorkspaceRole,
} from '../db/cloudStore.ts';

function parsePositiveInt(raw: string): number | null {
  if (!/^\d+$/.test(raw)) return null;
  const n = Number(raw);
  return Number.isSafeInteger(n) && n > 0 ? n : null;
}

export function createCloudRouter(): Router {
  const router = Router();
  router.use(requireAuth);
  router.use((req: AuthRequest, res, next) => {
    if (req.authType !== 'firebase' || !req.user?.uid || req.user.uid.startsWith('local:')) {
      res.status(401).json({ ok: false, error: 'برای همگام‌سازی ابری ورود با حساب گوگل الزامی است.' });
      return;
    }
    next();
  });

  router.get('/me', async (req: AuthRequest, res) => {
    try {
      const uid = req.user!.uid;
      const email = req.user!.email ?? '';
      const displayName = typeof req.user!.name === 'string' ? req.user!.name : '';
      const user = await getOrCreateCloudUser({ uid, email, displayName });
      const acceptedInvitations = await acceptPendingInvitationsForUser(user.id, user.email);
      const workspaces = await ensureUserDefaultWorkspace(user.id, uid, user.email);
      res.json({ ok: true, user, workspaces, acceptedInvitations });
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'خطا در دریافت اطلاعات کاربر.';
      res.status(500).json({ ok: false, error: msg });
    }
  });

  router.post('/workspaces', async (req: AuthRequest, res) => {
    try {
      const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
      if (!name || name.length > 120) {
        res.status(400).json({ ok: false, error: 'نام فضای کاری باید بین ۱ تا ۱۲۰ کاراکتر باشد.' });
        return;
      }
      const user = await getOrCreateCloudUser({
        uid: req.user!.uid,
        email: req.user!.email ?? '',
        displayName: typeof req.user!.name === 'string' ? req.user!.name : '',
      });
      const workspace = await createWorkspaceForUser(user.id, req.user!.uid, name);
      res.status(201).json({ ok: true, workspace });
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'ساخت فضای کاری ناموفق بود.';
      res.status(500).json({ ok: false, error: msg });
    }
  });

  router.get('/workspaces/:workspaceId/members', async (req: AuthRequest, res) => {
    try {
      const workspaceId = parsePositiveInt(req.params.workspaceId);
      if (!workspaceId) {
        res.status(400).json({ ok: false, error: 'شناسه فضای کاری نامعتبر است.' });
        return;
      }
      const user = await getOrCreateCloudUser({
        uid: req.user!.uid,
        email: req.user!.email ?? '',
      });
      const role = await getMemberRole(workspaceId, user.id);
      if (!role) {
        res.status(403).json({ ok: false, error: 'دسترسی به این فضای کاری مجاز نیست.' });
        return;
      }
      const [members, invitations] = await Promise.all([
        listWorkspaceMembers(workspaceId),
        listPendingInvitations(workspaceId),
      ]);
      res.json({ ok: true, members, invitations });
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'خطا در دریافت اعضا.';
      res.status(500).json({ ok: false, error: msg });
    }
  });

  router.post('/workspaces/:workspaceId/members', async (req: AuthRequest, res) => {
    try {
      const workspaceId = parsePositiveInt(req.params.workspaceId);
      if (!workspaceId) {
        res.status(400).json({ ok: false, error: 'شناسه فضای کاری نامعتبر است.' });
        return;
      }
      const actor = await getOrCreateCloudUser({
        uid: req.user!.uid,
        email: req.user!.email ?? '',
      });
      const actorRole = await getMemberRole(workspaceId, actor.id);
      if (actorRole !== 'owner' && actorRole !== 'admin') {
        res.status(403).json({ ok: false, error: 'فقط مالک یا مدیر سیستم مجاز به مدیریت اعضا است.' });
        return;
      }
      const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
      const rawRole = typeof req.body?.role === 'string' ? req.body.role : 'accountant';
      const targetRole: WorkspaceRole = ALLOWED_CLOUD_ROLES.includes(rawRole as WorkspaceRole)
        ? (rawRole as WorkspaceRole)
        : 'accountant';

      if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        res.status(400).json({ ok: false, error: 'نشانی ایمیل معتبر نیست.' });
        return;
      }
      if (targetRole === 'owner' && actorRole !== 'owner') {
        res.status(403).json({ ok: false, error: 'تنها مالک فعلی می‌تواند نقش مالک اختصاص دهد.' });
        return;
      }

      const result = await addOrUpdateMemberByEmail({
        workspaceId,
        email,
        role: targetRole,
        invitedByUid: req.user!.uid,
      });
      if (result.status === 'invited') {
        res.status(201).json({
          ok: true,
          status: 'invited',
          invitation: result.invitation,
        });
        return;
      }
      res.json({ ok: true, status: 'member', member: result.member });
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'ثبت عضو ناموفق بود.';
      res.status(500).json({ ok: false, error: msg });
    }
  });

  router.delete('/workspaces/:workspaceId/invitations/:invitationId', async (req: AuthRequest, res) => {
    try {
      const workspaceId = parsePositiveInt(req.params.workspaceId);
      const invitationId = parsePositiveInt(req.params.invitationId);
      if (!workspaceId || !invitationId) {
        res.status(400).json({ ok: false, error: 'شناسه دعوت یا فضای کاری نامعتبر است.' });
        return;
      }
      const actor = await getOrCreateCloudUser({
        uid: req.user!.uid,
        email: req.user!.email ?? '',
      });
      const actorRole = await getMemberRole(workspaceId, actor.id);
      if (actorRole !== 'owner' && actorRole !== 'admin') {
        res.status(403).json({ ok: false, error: 'فقط مالک یا مدیر سیستم مجاز به لغو دعوت است.' });
        return;
      }
      const removed = await revokePendingInvitation(workspaceId, invitationId);
      if (!removed) {
        res.status(404).json({ ok: false, error: 'دعوت در انتظار موردنظر یافت نشد.' });
        return;
      }
      res.json({ ok: true });
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'لغو دعوت ناموفق بود.';
      res.status(500).json({ ok: false, error: msg });
    }
  });

  router.patch('/workspaces/:workspaceId/members/:memberId', async (req: AuthRequest, res) => {
    try {
      const workspaceId = parsePositiveInt(req.params.workspaceId);
      const memberId = parsePositiveInt(req.params.memberId);
      if (!workspaceId || !memberId) {
        res.status(400).json({ ok: false, error: 'شناسه عضو یا فضای کاری نامعتبر است.' });
        return;
      }
      const actor = await getOrCreateCloudUser({
        uid: req.user!.uid,
        email: req.user!.email ?? '',
      });
      const actorRole = await getMemberRole(workspaceId, actor.id);
      if (actorRole !== 'owner' && actorRole !== 'admin') {
        res.status(403).json({ ok: false, error: 'فقط مالک یا مدیر سیستم مجاز به تغییر نقش اعضا است.' });
        return;
      }
      const rawRole = typeof req.body?.role === 'string' ? req.body.role : '';
      if (!ALLOWED_CLOUD_ROLES.includes(rawRole as WorkspaceRole)) {
        res.status(400).json({ ok: false, error: 'نقش انتخاب‌شده معتبر نیست.' });
        return;
      }
      const nextRole = rawRole as WorkspaceRole;
      if (nextRole === 'owner' && actorRole !== 'owner') {
        res.status(403).json({ ok: false, error: 'تنها مالک فعلی می‌تواند نقش مالک اختصاص دهد.' });
        return;
      }
      const result = await updateWorkspaceMemberRole({ workspaceId, memberId, role: nextRole });
      if (!result.ok) {
        const status = result.reason === 'NOT_FOUND' ? 404 : 400;
        const msg =
          result.reason === 'NOT_FOUND'
            ? 'عضو موردنظر یافت نشد.'
            : 'امکان تغییر نقش تنها مالک فضای کاری وجود ندارد.';
        res.status(status).json({ ok: false, error: msg });
        return;
      }
      res.json({ ok: true, member: result.member });
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'به‌روزرسانی نقش عضو ناموفق بود.';
      res.status(500).json({ ok: false, error: msg });
    }
  });

  router.delete('/workspaces/:workspaceId/members/:memberId', async (req: AuthRequest, res) => {
    try {
      const workspaceId = parsePositiveInt(req.params.workspaceId);
      const memberId = parsePositiveInt(req.params.memberId);
      if (!workspaceId || !memberId) {
        res.status(400).json({ ok: false, error: 'شناسه عضو یا فضای کاری نامعتبر است.' });
        return;
      }
      const actor = await getOrCreateCloudUser({
        uid: req.user!.uid,
        email: req.user!.email ?? '',
      });
      const actorRole = await getMemberRole(workspaceId, actor.id);
      if (actorRole !== 'owner' && actorRole !== 'admin') {
        res.status(403).json({ ok: false, error: 'فقط مالک یا مدیر سیستم مجاز به حذف اعضا است.' });
        return;
      }
      const result = await removeWorkspaceMember({ workspaceId, memberId });
      if (!result.ok) {
        const status = result.reason === 'NOT_FOUND' ? 404 : 400;
        const msg =
          result.reason === 'NOT_FOUND'
            ? 'عضو موردنظر یافت نشد.'
            : 'امکان حذف تنها مالک فضای کاری وجود ندارد.';
        res.status(status).json({ ok: false, error: msg });
        return;
      }
      res.json({ ok: true });
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'حذف عضو ناموفق بود.';
      res.status(500).json({ ok: false, error: msg });
    }
  });

  router.get('/workspaces/:workspaceId/activity', async (req: AuthRequest, res) => {
    try {
      const workspaceId = parsePositiveInt(req.params.workspaceId);
      if (!workspaceId) {
        res.status(400).json({ ok: false, error: 'شناسه فضای کاری نامعتبر است.' });
        return;
      }
      const actor = await getOrCreateCloudUser({
        uid: req.user!.uid,
        email: req.user!.email ?? '',
      });
      const actorRole = await getMemberRole(workspaceId, actor.id);
      if (!actorRole) {
        res.status(403).json({ ok: false, error: 'دسترسی به تاریخچه تغییرات این فضای کاری مجاز نیست.' });
        return;
      }
      const limitRaw = typeof req.query.limit === 'string' ? Number(req.query.limit) : 30;
      const activity = await listWorkspaceActivity(workspaceId, Number.isFinite(limitRaw) ? limitRaw : 30);
      res.json({ ok: true, activity });
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'دریافت تاریخچه تغییرات ناموفق بود.';
      res.status(500).json({ ok: false, error: msg });
    }
  });

  router.get('/workspaces/:workspaceId/sync', async (req: AuthRequest, res) => {
    try {
      const workspaceId = parsePositiveInt(req.params.workspaceId);
      if (!workspaceId) {
        res.status(400).json({ ok: false, error: 'شناسه فضای کاری نامعتبر است.' });
        return;
      }
      const user = await getOrCreateCloudUser({
        uid: req.user!.uid,
        email: req.user!.email ?? '',
      });
      const role = await getMemberRole(workspaceId, user.id);
      if (!role) {
        res.status(403).json({ ok: false, error: 'دسترسی به داده‌های این فضای کاری مجاز نیست.' });
        return;
      }
      const sinceRaw = typeof req.query.sinceRevision === 'string' ? Number(req.query.sinceRevision) : 0;
      const sinceRevision = Number.isFinite(sinceRaw) && sinceRaw > 0 ? Math.floor(sinceRaw) : 0;
      const result = await pullWorkspaceCollections(workspaceId, sinceRevision);
      res.json({ ok: true, ...result });
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'دریافت داده‌های همگام‌سازی ناموفق بود.';
      res.status(500).json({ ok: false, error: msg });
    }
  });

  router.post('/workspaces/:workspaceId/sync', async (req: AuthRequest, res) => {
    try {
      const workspaceId = parsePositiveInt(req.params.workspaceId);
      if (!workspaceId) {
        res.status(400).json({ ok: false, error: 'شناسه فضای کاری نامعتبر است.' });
        return;
      }
      const user = await getOrCreateCloudUser({
        uid: req.user!.uid,
        email: req.user!.email ?? '',
      });
      const role = await getMemberRole(workspaceId, user.id);
      if (!role || role === 'viewer') {
        res.status(403).json({ ok: false, error: 'سطح دسترسی شما اجازه ارسال تغییرات ندارد.' });
        return;
      }

      const rawItems = Array.isArray(req.body?.items) ? req.body.items : [];
      if (rawItems.length === 0 || rawItems.length > 60) {
        res.status(400).json({ ok: false, error: 'تعداد بخش‌های ارسالی نامعتبر است.' });
        return;
      }

      const items: PushCollectionInput[] = rawItems
        .filter(
          (x: unknown): x is Record<string, unknown> =>
            Boolean(x && typeof x === 'object' && typeof (x as Record<string, unknown>).storageKey === 'string')
        )
        .map((x: Record<string, unknown>) => ({
          storageKey: String(x.storageKey),
          payloadJson: x.payloadJson,
          expectedRevision:
            typeof x.expectedRevision === 'number' && Number.isFinite(x.expectedRevision)
              ? Math.floor(x.expectedRevision)
              : 0,
          opId: typeof x.opId === 'string' ? x.opId : undefined,
        }));

      const result = await pushWorkspaceCollections({
        workspaceId,
        actorUid: req.user!.uid,
        items,
      });

      res.status(result.conflicts.length > 0 ? 409 : 200).json({
        ok: result.conflicts.length === 0,
        accepted: result.accepted,
        conflicts: result.conflicts,
      });
    } catch (error) {
      if (error instanceof CloudSyncValidationError) {
        res.status(400).json({ ok: false, error: error.message });
        return;
      }
      const msg = error instanceof Error ? error.message : 'ثبت تغییرات روی سرور مرکزی ناموفق بود.';
      res.status(500).json({ ok: false, error: msg });
    }
  });

  router.get('/workspaces/:workspaceId/backups', async (req: AuthRequest, res) => {
    try {
      const workspaceId = parsePositiveInt(req.params.workspaceId);
      if (!workspaceId) {
        res.status(400).json({ ok: false, error: 'شناسه فضای کاری نامعتبر است.' });
        return;
      }
      const user = await getOrCreateCloudUser({
        uid: req.user!.uid,
        email: req.user!.email ?? '',
      });
      const role = await getMemberRole(workspaceId, user.id);
      if (!role) {
        res.status(403).json({ ok: false, error: 'دسترسی به پشتیبان‌ها مجاز نیست.' });
        return;
      }
      const backups = await listWorkspaceBackups(workspaceId);
      res.json({ ok: true, backups });
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'خطا در دریافت فهرست پشتیبان‌ها.';
      res.status(500).json({ ok: false, error: msg });
    }
  });

  router.post('/workspaces/:workspaceId/backups', async (req: AuthRequest, res) => {
    try {
      const workspaceId = parsePositiveInt(req.params.workspaceId);
      if (!workspaceId) {
        res.status(400).json({ ok: false, error: 'شناسه فضای کاری نامعتبر است.' });
        return;
      }
      const user = await getOrCreateCloudUser({
        uid: req.user!.uid,
        email: req.user!.email ?? '',
      });
      const role = await getMemberRole(workspaceId, user.id);
      if (!role || role === 'viewer') {
        res.status(403).json({ ok: false, error: 'سطح دسترسی شما اجازه ایجاد پشتیبان ندارد.' });
        return;
      }
      const label = typeof req.body?.label === 'string' ? req.body.label : 'پشتیبان ابری';
      const backup = await createWorkspaceBackup({
        workspaceId,
        actorUid: req.user!.uid,
        label,
        snapshotJson: req.body?.snapshotJson ?? {},
      });
      res.status(201).json({ ok: true, backup });
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'ذخیره پشتیبان ابری ناموفق بود.';
      res.status(500).json({ ok: false, error: msg });
    }
  });

  router.get('/workspaces/:workspaceId/backups/:backupId', async (req: AuthRequest, res) => {
    try {
      const workspaceId = parsePositiveInt(req.params.workspaceId);
      const backupId = parsePositiveInt(req.params.backupId);
      if (!workspaceId || !backupId) {
        res.status(400).json({ ok: false, error: 'شناسه پشتیبان یا فضای کاری نامعتبر است.' });
        return;
      }
      const user = await getOrCreateCloudUser({
        uid: req.user!.uid,
        email: req.user!.email ?? '',
      });
      const role = await getMemberRole(workspaceId, user.id);
      if (!role) {
        res.status(403).json({ ok: false, error: 'دسترسی به این پشتیبان مجاز نیست.' });
        return;
      }
      const backup = await getWorkspaceBackupSnapshot(workspaceId, backupId);
      if (!backup) {
        res.status(404).json({ ok: false, error: 'پشتیبان موردنظر یافت نشد.' });
        return;
      }
      res.json({ ok: true, backup });
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'دریافت پشتیبان ناموفق بود.';
      res.status(500).json({ ok: false, error: msg });
    }
  });

  return router;
}
