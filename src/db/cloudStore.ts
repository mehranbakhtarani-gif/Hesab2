import { and, desc, eq, gt, sql } from 'drizzle-orm';
import crypto from 'crypto';
import { db } from './index.ts';
import {
  syncOperations,
  users,
  workspaceBackups,
  workspaceCollections,
  workspaceInvitations,
  workspaceMembers,
  workspaces,
} from './schema.ts';

export type WorkspaceRole = 'owner' | 'admin' | 'accountant' | 'cashier' | 'viewer';

export const ALLOWED_CLOUD_ROLES: WorkspaceRole[] = [
  'owner',
  'admin',
  'accountant',
  'cashier',
  'viewer',
];

function wrapDbError(context: string, error: unknown): Error {
  console.error(`[cloudStore] ${context}:`, error);
  return new Error('خطا در دسترسی به پایگاه داده مرکزی؛ لطفاً کمی بعد دوباره تلاش کنید.', {
    cause: error,
  });
}

export async function getOrCreateCloudUser(params: {
  uid: string;
  email: string;
  displayName?: string;
}) {
  try {
    const emailClean = params.email.trim().toLowerCase() || `${params.uid}@local.user`;
    const displayNameClean = (params.displayName ?? '').trim().slice(0, 120);
    const [row] = await db
      .insert(users)
      .values({
        uid: params.uid,
        email: emailClean,
        displayName: displayNameClean,
      })
      .onConflictDoUpdate({
        target: users.uid,
        set: {
          email: emailClean,
          ...(displayNameClean ? { displayName: displayNameClean } : {}),
          updatedAt: new Date(),
        },
      })
      .returning();
    return row;
  } catch (error) {
    throw wrapDbError('getOrCreateCloudUser', error);
  }
}

export async function ensureUserDefaultWorkspace(userId: number, uid: string, email: string) {
  try {
    const existing = await db
      .select({
        id: workspaces.id,
        slug: workspaces.slug,
        name: workspaces.name,
        ownerUid: workspaces.ownerUid,
        role: workspaceMembers.role,
        updatedAt: workspaces.updatedAt,
      })
      .from(workspaceMembers)
      .innerJoin(workspaces, eq(workspaceMembers.workspaceId, workspaces.id))
      .where(eq(workspaceMembers.userId, userId));

    if (existing.length > 0) {
      return existing;
    }

    const slug = `ws-${crypto.createHash('sha256').update(uid).digest('hex').slice(0, 12)}`;
    const defaultName = email ? `شرکت ${email.split('@')[0]}` : 'فضای کاری بیلیون حساب';

    return await db.transaction(async (tx) => {
      const [created] = await tx
        .insert(workspaces)
        .values({ slug, name: defaultName, ownerUid: uid })
        .onConflictDoNothing()
        .returning();

      const ws =
        created ??
        (await tx.select().from(workspaces).where(eq(workspaces.slug, slug)))[0];

      if (!ws) {
        throw new Error('Workspace creation returned empty row.');
      }

      await tx
        .insert(workspaceMembers)
        .values({ workspaceId: ws.id, userId, role: 'owner' })
        .onConflictDoNothing();

      return [
        {
          id: ws.id,
          slug: ws.slug,
          name: ws.name,
          ownerUid: ws.ownerUid,
          role: 'owner',
          updatedAt: ws.updatedAt,
        },
      ];
    });
  } catch (error) {
    throw wrapDbError('ensureUserDefaultWorkspace', error);
  }
}

export async function getMemberRole(workspaceId: number, userId: number): Promise<WorkspaceRole | null> {
  try {
    const [row] = await db
      .select({ role: workspaceMembers.role })
      .from(workspaceMembers)
      .where(
        and(eq(workspaceMembers.workspaceId, workspaceId), eq(workspaceMembers.userId, userId))
      );
    if (!row) return null;
    return ALLOWED_CLOUD_ROLES.includes(row.role as WorkspaceRole)
      ? (row.role as WorkspaceRole)
      : 'viewer';
  } catch (error) {
    throw wrapDbError('getMemberRole', error);
  }
}

export async function createWorkspaceForUser(userId: number, uid: string, name: string) {
  try {
    const cleanName = name.trim().slice(0, 120);
    if (!cleanName) {
      throw new Error('نام فضای کاری معتبر نیست.');
    }
    const slug = `ws-${crypto.randomBytes(6).toString('hex')}`;
    return await db.transaction(async (tx) => {
      const [ws] = await tx
        .insert(workspaces)
        .values({ slug, name: cleanName, ownerUid: uid })
        .returning();
      await tx.insert(workspaceMembers).values({
        workspaceId: ws.id,
        userId,
        role: 'owner',
      });
      return { ...ws, role: 'owner' as WorkspaceRole };
    });
  } catch (error) {
    throw wrapDbError('createWorkspaceForUser', error);
  }
}

export async function listWorkspaceMembers(workspaceId: number) {
  try {
    const [members, lastOps] = await Promise.all([
      db
        .select({
          id: workspaceMembers.id,
          userId: users.id,
          uid: users.uid,
          email: users.email,
          displayName: users.displayName,
          role: workspaceMembers.role,
          joinedAt: workspaceMembers.joinedAt,
        })
        .from(workspaceMembers)
        .innerJoin(users, eq(workspaceMembers.userId, users.id))
        .where(eq(workspaceMembers.workspaceId, workspaceId)),
      db
        .select({
          actorUid: syncOperations.actorUid,
          lastSyncAt: sql<string | null>`max(${syncOperations.createdAt})`,
          syncOpsCount: sql<number>`count(*)::int`,
        })
        .from(syncOperations)
        .where(eq(syncOperations.workspaceId, workspaceId))
        .groupBy(syncOperations.actorUid),
    ]);

    const statsByUid = new Map(
      lastOps.map((row) => [
        row.actorUid,
        {
          lastSyncAt: row.lastSyncAt ?? null,
          syncOpsCount: Number(row.syncOpsCount ?? 0),
        },
      ])
    );

    return members.map((m) => {
      const stat = statsByUid.get(m.uid);
      return {
        ...m,
        lastSyncAt: stat?.lastSyncAt ?? null,
        syncOpsCount: stat?.syncOpsCount ?? 0,
      };
    });
  } catch (error) {
    throw wrapDbError('listWorkspaceMembers', error);
  }
}

export async function acceptPendingInvitationsForUser(userId: number, email: string): Promise<number> {
  try {
    const emailClean = email.trim().toLowerCase();
    if (!emailClean || !emailClean.includes('@')) return 0;

    return await db.transaction(async (tx) => {
      const pending = await tx
        .select()
        .from(workspaceInvitations)
        .where(
          and(
            eq(workspaceInvitations.email, emailClean),
            eq(workspaceInvitations.status, 'pending')
          )
        );

      if (pending.length === 0) return 0;

      let acceptedCount = 0;
      for (const inv of pending) {
        const safeRole: WorkspaceRole = ALLOWED_CLOUD_ROLES.includes(inv.role as WorkspaceRole)
          ? (inv.role as WorkspaceRole)
          : 'accountant';

        await tx
          .insert(workspaceMembers)
          .values({
            workspaceId: inv.workspaceId,
            userId,
            role: safeRole,
          })
          .onConflictDoNothing();

        await tx
          .update(workspaceInvitations)
          .set({
            status: 'accepted',
            acceptedAt: new Date(),
          })
          .where(eq(workspaceInvitations.id, inv.id));

        acceptedCount += 1;
      }

      return acceptedCount;
    });
  } catch (error) {
    throw wrapDbError('acceptPendingInvitationsForUser', error);
  }
}

export async function listPendingInvitations(workspaceId: number) {
  try {
    return await db
      .select({
        id: workspaceInvitations.id,
        workspaceId: workspaceInvitations.workspaceId,
        email: workspaceInvitations.email,
        role: workspaceInvitations.role,
        invitedByUid: workspaceInvitations.invitedByUid,
        status: workspaceInvitations.status,
        createdAt: workspaceInvitations.createdAt,
      })
      .from(workspaceInvitations)
      .where(
        and(
          eq(workspaceInvitations.workspaceId, workspaceId),
          eq(workspaceInvitations.status, 'pending')
        )
      )
      .orderBy(desc(workspaceInvitations.createdAt));
  } catch (error) {
    throw wrapDbError('listPendingInvitations', error);
  }
}

export async function revokePendingInvitation(workspaceId: number, invitationId: number): Promise<boolean> {
  try {
    const deleted = await db
      .delete(workspaceInvitations)
      .where(
        and(
          eq(workspaceInvitations.id, invitationId),
          eq(workspaceInvitations.workspaceId, workspaceId),
          eq(workspaceInvitations.status, 'pending')
        )
      )
      .returning({ id: workspaceInvitations.id });
    return deleted.length > 0;
  } catch (error) {
    throw wrapDbError('revokePendingInvitation', error);
  }
}

export async function updateWorkspaceMemberRole(params: {
  workspaceId: number;
  memberId: number;
  role: WorkspaceRole;
}): Promise<
  | { ok: true; member: { id: number; userId: number; role: string } }
  | { ok: false; reason: 'NOT_FOUND' | 'CANNOT_DEMOTE_LAST_OWNER' }
> {
  try {
    const [target] = await db
      .select()
      .from(workspaceMembers)
      .where(
        and(
          eq(workspaceMembers.id, params.memberId),
          eq(workspaceMembers.workspaceId, params.workspaceId)
        )
      );
    if (!target) {
      return { ok: false, reason: 'NOT_FOUND' };
    }
    if (target.role === 'owner' && params.role !== 'owner') {
      const owners = await db
        .select({ id: workspaceMembers.id })
        .from(workspaceMembers)
        .where(
          and(
            eq(workspaceMembers.workspaceId, params.workspaceId),
            eq(workspaceMembers.role, 'owner')
          )
        );
      if (owners.length <= 1) {
        return { ok: false, reason: 'CANNOT_DEMOTE_LAST_OWNER' };
      }
    }
    const [updated] = await db
      .update(workspaceMembers)
      .set({ role: params.role })
      .where(
        and(
          eq(workspaceMembers.id, params.memberId),
          eq(workspaceMembers.workspaceId, params.workspaceId)
        )
      )
      .returning({
        id: workspaceMembers.id,
        userId: workspaceMembers.userId,
        role: workspaceMembers.role,
      });
    return { ok: true, member: updated };
  } catch (error) {
    throw wrapDbError('updateWorkspaceMemberRole', error);
  }
}

export async function removeWorkspaceMember(params: {
  workspaceId: number;
  memberId: number;
}): Promise<{ ok: true } | { ok: false; reason: 'NOT_FOUND' | 'CANNOT_REMOVE_LAST_OWNER' }> {
  try {
    const [target] = await db
      .select()
      .from(workspaceMembers)
      .where(
        and(
          eq(workspaceMembers.id, params.memberId),
          eq(workspaceMembers.workspaceId, params.workspaceId)
        )
      );
    if (!target) {
      return { ok: false, reason: 'NOT_FOUND' };
    }
    if (target.role === 'owner') {
      const owners = await db
        .select({ id: workspaceMembers.id })
        .from(workspaceMembers)
        .where(
          and(
            eq(workspaceMembers.workspaceId, params.workspaceId),
            eq(workspaceMembers.role, 'owner')
          )
        );
      if (owners.length <= 1) {
        return { ok: false, reason: 'CANNOT_REMOVE_LAST_OWNER' };
      }
    }
    await db
      .delete(workspaceMembers)
      .where(
        and(
          eq(workspaceMembers.id, params.memberId),
          eq(workspaceMembers.workspaceId, params.workspaceId)
        )
      );
    return { ok: true };
  } catch (error) {
    throw wrapDbError('removeWorkspaceMember', error);
  }
}

export async function listWorkspaceActivity(workspaceId: number, limit = 30) {
  try {
    const safeLimit = Math.max(1, Math.min(100, Math.floor(limit)));
    return await db
      .select({
        id: syncOperations.id,
        storageKey: syncOperations.storageKey,
        actorUid: syncOperations.actorUid,
        actorEmail: users.email,
        actorName: users.displayName,
        clientRevision: syncOperations.clientRevision,
        serverRevision: syncOperations.serverRevision,
        createdAt: syncOperations.createdAt,
      })
      .from(syncOperations)
      .leftJoin(users, eq(syncOperations.actorUid, users.uid))
      .where(eq(syncOperations.workspaceId, workspaceId))
      .orderBy(desc(syncOperations.createdAt))
      .limit(safeLimit);
  } catch (error) {
    throw wrapDbError('listWorkspaceActivity', error);
  }
}

export async function addOrUpdateMemberByEmail(params: {
  workspaceId: number;
  email: string;
  role: WorkspaceRole;
  invitedByUid: string;
}) {
  try {
    const emailClean = params.email.trim().toLowerCase();
    const [targetUser] = await db.select().from(users).where(eq(users.email, emailClean));
    if (!targetUser) {
      const [invitation] = await db
        .insert(workspaceInvitations)
        .values({
          workspaceId: params.workspaceId,
          email: emailClean,
          role: params.role,
          invitedByUid: params.invitedByUid,
          status: 'pending',
        })
        .onConflictDoUpdate({
          target: [workspaceInvitations.workspaceId, workspaceInvitations.email],
          set: {
            role: params.role,
            invitedByUid: params.invitedByUid,
            status: 'pending',
            acceptedAt: null,
            createdAt: new Date(),
          },
        })
        .returning({
          id: workspaceInvitations.id,
          email: workspaceInvitations.email,
          role: workspaceInvitations.role,
          status: workspaceInvitations.status,
          createdAt: workspaceInvitations.createdAt,
        });

      return {
        ok: true as const,
        status: 'invited' as const,
        invitation,
      };
    }

    const [row] = await db
      .insert(workspaceMembers)
      .values({
        workspaceId: params.workspaceId,
        userId: targetUser.id,
        role: params.role,
      })
      .onConflictDoUpdate({
        target: [workspaceMembers.workspaceId, workspaceMembers.userId],
        set: { role: params.role },
      })
      .returning();

    // Ensure any stale pending invite for this email is marked accepted
    await db
      .update(workspaceInvitations)
      .set({ status: 'accepted', acceptedAt: new Date() })
      .where(
        and(
          eq(workspaceInvitations.workspaceId, params.workspaceId),
          eq(workspaceInvitations.email, emailClean),
          eq(workspaceInvitations.status, 'pending')
        )
      );

    return {
      ok: true as const,
      status: 'member' as const,
      member: {
        id: row.id,
        email: targetUser.email,
        displayName: targetUser.displayName,
        role: row.role,
      },
    };
  } catch (error) {
    throw wrapDbError('addOrUpdateMemberByEmail', error);
  }
}

export async function pullWorkspaceCollections(workspaceId: number, sinceRevision = 0) {
  try {
    const whereClause =
      sinceRevision > 0
        ? and(
            eq(workspaceCollections.workspaceId, workspaceId),
            gt(workspaceCollections.revision, sinceRevision)
          )
        : eq(workspaceCollections.workspaceId, workspaceId);

    const rows = await db
      .select({
        storageKey: workspaceCollections.storageKey,
        payloadJson: workspaceCollections.payloadJson,
        revision: workspaceCollections.revision,
        updatedByUid: workspaceCollections.updatedByUid,
        updatedAt: workspaceCollections.updatedAt,
      })
      .from(workspaceCollections)
      .where(whereClause);

    const maxRevision = rows.reduce((m, r) => Math.max(m, r.revision), sinceRevision);
    return { collections: rows, maxRevision };
  } catch (error) {
    throw wrapDbError('pullWorkspaceCollections', error);
  }
}

export interface PushCollectionInput {
  storageKey: string;
  payloadJson: unknown;
  expectedRevision: number;
  opId?: string;
}

export interface PushConflict {
  storageKey: string;
  expectedRevision: number;
  serverRevision: number;
  serverPayloadJson: unknown;
  updatedAt: Date;
}

export async function pushWorkspaceCollections(params: {
  workspaceId: number;
  actorUid: string;
  items: PushCollectionInput[];
}) {
  try {
    const accepted: Array<{ storageKey: string; revision: number }> = [];
    const conflicts: PushConflict[] = [];

    await db.transaction(async (tx) => {
      for (const item of params.items) {
        const key = item.storageKey.trim().slice(0, 120);
        if (!key) continue;

        const [existing] = await tx
          .select()
          .from(workspaceCollections)
          .where(
            and(
              eq(workspaceCollections.workspaceId, params.workspaceId),
              eq(workspaceCollections.storageKey, key)
            )
          );

        const currentRev = existing?.revision ?? 0;
        if (existing && item.expectedRevision >= 0 && item.expectedRevision !== currentRev) {
          conflicts.push({
            storageKey: key,
            expectedRevision: item.expectedRevision,
            serverRevision: existing.revision,
            serverPayloadJson: existing.payloadJson,
            updatedAt: existing.updatedAt,
          });
          continue;
        }

        const nextRev = currentRev + 1;
        if (!existing) {
          await tx.insert(workspaceCollections).values({
            workspaceId: params.workspaceId,
            storageKey: key,
            payloadJson: item.payloadJson ?? {},
            revision: nextRev,
            updatedByUid: params.actorUid,
            updatedAt: new Date(),
          });
        } else {
          await tx
            .update(workspaceCollections)
            .set({
              payloadJson: item.payloadJson ?? {},
              revision: nextRev,
              updatedByUid: params.actorUid,
              updatedAt: new Date(),
            })
            .where(eq(workspaceCollections.id, existing.id));
        }

        const opId =
          item.opId && item.opId.trim()
            ? item.opId.trim().slice(0, 120)
            : `op-${crypto.randomUUID()}`;
        await tx
          .insert(syncOperations)
          .values({
            workspaceId: params.workspaceId,
            opId,
            storageKey: key,
            actorUid: params.actorUid,
            clientRevision: Math.max(0, item.expectedRevision),
            serverRevision: nextRev,
          })
          .onConflictDoNothing();

        accepted.push({ storageKey: key, revision: nextRev });
      }
    });

    return { accepted, conflicts };
  } catch (error) {
    throw wrapDbError('pushWorkspaceCollections', error);
  }
}

export async function listWorkspaceBackups(workspaceId: number) {
  try {
    return await db
      .select({
        id: workspaceBackups.id,
        label: workspaceBackups.label,
        createdByUid: workspaceBackups.createdByUid,
        createdAt: workspaceBackups.createdAt,
      })
      .from(workspaceBackups)
      .where(eq(workspaceBackups.workspaceId, workspaceId))
      .orderBy(desc(workspaceBackups.createdAt))
      .limit(20);
  } catch (error) {
    throw wrapDbError('listWorkspaceBackups', error);
  }
}

export async function createWorkspaceBackup(params: {
  workspaceId: number;
  actorUid: string;
  label: string;
  snapshotJson: unknown;
}) {
  try {
    const [row] = await db
      .insert(workspaceBackups)
      .values({
        workspaceId: params.workspaceId,
        label: params.label.trim().slice(0, 120) || 'پشتیبان ابری',
        snapshotJson: params.snapshotJson ?? {},
        createdByUid: params.actorUid,
      })
      .returning({
        id: workspaceBackups.id,
        label: workspaceBackups.label,
        createdAt: workspaceBackups.createdAt,
      });
    return row;
  } catch (error) {
    throw wrapDbError('createWorkspaceBackup', error);
  }
}

export async function getWorkspaceBackupSnapshot(workspaceId: number, backupId: number) {
  try {
    const [row] = await db
      .select()
      .from(workspaceBackups)
      .where(
        and(eq(workspaceBackups.workspaceId, workspaceId), eq(workspaceBackups.id, backupId))
      );
    return row ?? null;
  } catch (error) {
    throw wrapDbError('getWorkspaceBackupSnapshot', error);
  }
}
