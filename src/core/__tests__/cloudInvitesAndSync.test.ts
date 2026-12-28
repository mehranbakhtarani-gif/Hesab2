import assert from 'node:assert/strict';
import test from 'node:test';
import http from 'node:http';
import express from 'express';
import {
  computeSnapshotFingerprint,
  countCollectionRecords,
  getCloudCollectionLabel,
} from '../services/cloudSyncService';
import { createCloudRouter } from '../../server/cloudRoutes';
import { createFullBackupSnapshot } from '../storage/localStorage';

test('getCloudCollectionLabel maps known accounting collections to Persian labels', () => {
  assert.equal(getCloudCollectionLabel('journals'), 'اسناد حسابداری');
  assert.equal(getCloudCollectionLabel('invoices'), 'فاکتورها');
  assert.equal(getCloudCollectionLabel('cheques'), 'چک‌های صیادی');
  assert.equal(getCloudCollectionLabel('inventory'), 'انبار و کالا');
  assert.equal(getCloudCollectionLabel('unknownCustomKey'), 'unknownCustomKey');
});

test('countCollectionRecords accurately handles arrays, objects, and primitives', () => {
  assert.equal(countCollectionRecords([{ id: 1 }, { id: 2 }]), 2);
  assert.equal(countCollectionRecords({ a: 1, b: 2, c: 3 }), 3);
  assert.equal(countCollectionRecords(null), null);
  assert.equal(countCollectionRecords('text'), null);
});

test('computeSnapshotFingerprint is deterministic and changes when data mutates', () => {
  const snapA = createFullBackupSnapshot();
  const fp1 = computeSnapshotFingerprint(snapA);
  const fp2 = computeSnapshotFingerprint(snapA);
  assert.equal(fp1, fp2);

  const snapB = {
    ...snapA,
    journals: [
      ...(Array.isArray(snapA.journals) ? snapA.journals : []),
      {
        id: 'j-test-fp',
        docNumber: 'DOC-999',
        date: '1404/10/01',
        accountCode: '10101',
        accountName: 'صندوق',
        description: 'تغییر آزمایشی',
        debit: 50000,
        credit: 50000,
        status: 'قطعی' as const,
      },
    ],
  };
  const fp3 = computeSnapshotFingerprint(snapB);
  assert.notEqual(fp1, fp3);
});

test('cloud invitation and member endpoints enforce 401 without bearer token', async () => {
  const app = express();
  app.use(express.json());
  app.use('/api/cloud', createCloudRouter());

  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
  const addr = server.address();
  assert.ok(addr && typeof addr === 'object');
  const base = `http://127.0.0.1:${addr.port}`;

  try {
    const resMembers = await fetch(`${base}/api/cloud/workspaces/1/members`);
    assert.equal(resMembers.status, 401);

    const resInviteDelete = await fetch(`${base}/api/cloud/workspaces/1/invitations/5`, {
      method: 'DELETE',
    });
    assert.equal(resInviteDelete.status, 401);

    const resMe = await fetch(`${base}/api/cloud/me`);
    assert.equal(resMe.status, 401);

    const resMemberPatch = await fetch(`${base}/api/cloud/workspaces/1/members/2`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ role: 'accountant' }),
    });
    assert.equal(resMemberPatch.status, 401);

    const resMemberDelete = await fetch(`${base}/api/cloud/workspaces/1/members/2`, {
      method: 'DELETE',
    });
    assert.equal(resMemberDelete.status, 401);

    const resActivity = await fetch(`${base}/api/cloud/workspaces/1/activity`);
    assert.equal(resActivity.status, 401);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});
