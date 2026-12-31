import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import type { AddressInfo } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createServerApp } from '../../../server';
import { DEFAULT_AI_MODELS } from '../services/enterpriseEngines';
import type { BankTransaction, JournalEntry } from '../domain/types';
import { AiAssistantModal } from '../../ui/components/AiAssistantModal';
import { FloatingBottomActions } from '../../ui/components/FloatingBottomActions';
import { BankReconcileModal } from '../../ui/components/GlobalModals';

async function withTempServer(
  run: (baseUrl: string) => Promise<void>
): Promise<void> {
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'bh-api-test-'));
  const meshSpoolFile = path.join(tmpDir, 'mesh-spool.json');
  const app = await createServerApp({ enableVite: false, meshSpoolFile });
  const server = await new Promise<import('node:http').Server>((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });

  try {
    const addr = server.address() as AddressInfo;
    const baseUrl = `http://127.0.0.1:${addr.port}`;
    await run(baseUrl);
  } finally {
    await new Promise<void>((resolve, reject) => {
      server.close((err) => (err ? reject(err) : resolve()));
    });
    await fs.rm(tmpDir, { recursive: true, force: true });
  }
}

test('server API endpoints validate health, AI guards, SMS config, and full mesh relay lifecycle', async () => {
  const prevGeminiKey = process.env.GEMINI_API_KEY;
  const prevSmsProvider = process.env.SMS_PROVIDER;
  const prevSmsApiKey = process.env.SMS_API_KEY;

  try {
    delete process.env.GEMINI_API_KEY;
    delete process.env.SMS_PROVIDER;
    delete process.env.SMS_API_KEY;

    await withTempServer(async (baseUrl) => {
      // 1. /api/health
      const healthRes = await fetch(`${baseUrl}/api/health`);
      assert.equal(healthRes.status, 200);
      const health = (await healthRes.json()) as {
        ok: boolean;
        service: string;
        geminiConfigured: boolean;
      };
      assert.equal(health.ok, true);
      assert.equal(health.service, 'billion-hesab-erp-server');
      assert.equal(health.geminiConfigured, false);

      // 2. /api/ai/copilot & /api/ai/vision-scan reject missing auth (401) but accept valid local session tokens without Google login
      const copilotNoAuth = await fetch(`${baseUrl}/api/ai/copilot`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ prompt: 'تراز چطور است؟' }),
      });
      assert.equal(copilotNoAuth.status, 401);

      const visionNoAuth = await fetch(`${baseUrl}/api/ai/vision-scan`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ imageBase64: 'AAAA' }),
      });
      assert.equal(visionNoAuth.status, 401);

      const badLocalSess = await fetch(`${baseUrl}/api/auth/local-session`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ deviceId: 'unknown-device' }),
      });
      assert.equal(badLocalSess.status, 400);

      const okLocalSess = await fetch(`${baseUrl}/api/auth/local-session`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ deviceId: 'mehran-mobile' }),
      });
      assert.equal(okLocalSess.status, 200);
      const localSessJson = (await okLocalSess.json()) as {
        ok: boolean;
        token: string;
        deviceId: string;
      };
      assert.equal(localSessJson.ok, true);
      assert.ok(localSessJson.token.startsWith('bh-local.'));

      // Local session authenticates AI routes (reaches key check -> 503 MISSING_API_KEY, not 401)
      const copilotLocalAuth = await fetch(`${baseUrl}/api/ai/copilot`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${localSessJson.token}`,
        },
        body: JSON.stringify({ prompt: 'تراز چطور است؟' }),
      });
      assert.equal(copilotLocalAuth.status, 503);
      const copilotLocalBody = (await copilotLocalAuth.json()) as { code?: string };
      assert.equal(copilotLocalBody.code, 'MISSING_API_KEY');

      const visionLocalAuth = await fetch(`${baseUrl}/api/ai/vision-scan`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${localSessJson.token}`,
        },
        body: JSON.stringify({ imageBase64: 'AAAA' }),
      });
      assert.equal(visionLocalAuth.status, 503);

      // Cloud multi-user routes must still reject local tokens and require Firebase auth
      const cloudWithLocal = await fetch(`${baseUrl}/api/cloud/me`, {
        headers: { Authorization: `Bearer ${localSessJson.token}` },
      });
      assert.equal(cloudWithLocal.status, 401);

      // 3. /api/sms/status & /api/sms/send guards
      const smsStatusRes = await fetch(`${baseUrl}/api/sms/status`);
      assert.equal(smsStatusRes.status, 200);
      const smsStatus = (await smsStatusRes.json()) as {
        ok: boolean;
        configured: boolean;
        supportedProviders: string[];
      };
      assert.equal(smsStatus.ok, true);
      assert.equal(smsStatus.configured, false);
      assert.ok(smsStatus.supportedProviders.includes('kavenegar'));

      const smsNoAuth = await fetch(`${baseUrl}/api/sms/send`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ recipients: ['09121234567'], message: 'تست' }),
      });
      assert.equal(smsNoAuth.status, 401);

      // 4. /api/mesh/* registration, auth, enqueue, replay rejection, inbox, ack, and revoke
      const tokenA = 'mesh-token-alpha-1234567890';
      const tokenB = 'mesh-token-bravo-1234567890';

      const regA = await fetch(`${baseUrl}/api/mesh/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          deviceId: 'dev_alpha_1',
          deviceName: 'دفتر مرکزی',
          deviceToken: tokenA,
          pairedTokens: [tokenB],
        }),
      });
      assert.equal(regA.status, 200);

      const regB = await fetch(`${baseUrl}/api/mesh/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          deviceId: 'dev_bravo_2',
          deviceName: 'انبار شادآباد',
          deviceToken: tokenB,
          pairedTokens: [tokenA],
        }),
      });
      assert.equal(regB.status, 200);

      const enqueueOk = await fetch(`${baseUrl}/api/mesh/enqueue`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${tokenA}`,
        },
        body: JSON.stringify({
          fromDeviceId: 'dev_alpha_1',
          targetDeviceId: 'dev_bravo_2',
          nonce: 'nonce-unique-1001',
          type: 'STATE_DELTA',
          payload: { delta: 42 },
        }),
      });
      assert.equal(enqueueOk.status, 200);
      const enqueueJson = (await enqueueOk.json()) as { messageId: string };
      assert.ok(enqueueJson.messageId);

      // Replay detection with same nonce must return 409
      const enqueueReplay = await fetch(`${baseUrl}/api/mesh/enqueue`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${tokenA}`,
        },
        body: JSON.stringify({
          fromDeviceId: 'dev_alpha_1',
          targetDeviceId: 'dev_bravo_2',
          nonce: 'nonce-unique-1001',
          type: 'STATE_DELTA',
          payload: { delta: 42 },
        }),
      });
      assert.equal(enqueueReplay.status, 409);

      // Wrong bearer rejected with 401
      const inboxUnauth = await fetch(`${baseUrl}/api/mesh/inbox?deviceId=dev_bravo_2`, {
        headers: { Authorization: `Bearer ${tokenA}` },
      });
      assert.equal(inboxUnauth.status, 401);

      // Correct bearer receives message
      const inboxRes = await fetch(`${baseUrl}/api/mesh/inbox?deviceId=dev_bravo_2`, {
        headers: { Authorization: `Bearer ${tokenB}` },
      });
      assert.equal(inboxRes.status, 200);
      const inboxJson = (await inboxRes.json()) as { messages: Array<{ messageId: string }> };
      assert.equal(inboxJson.messages.length, 1);
      assert.equal(inboxJson.messages[0].messageId, enqueueJson.messageId);

      // Ack clears inbox
      const ackRes = await fetch(`${baseUrl}/api/mesh/ack`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${tokenB}`,
        },
        body: JSON.stringify({
          deviceId: 'dev_bravo_2',
          messageIds: [enqueueJson.messageId],
        }),
      });
      assert.equal(ackRes.status, 200);

      const inboxAfterAck = await fetch(`${baseUrl}/api/mesh/inbox?deviceId=dev_bravo_2`, {
        headers: { Authorization: `Bearer ${tokenB}` },
      });
      const inboxAfterJson = (await inboxAfterAck.json()) as { messages: unknown[] };
      assert.equal(inboxAfterJson.messages.length, 0);

      // Revoke peer blocks future enqueue
      const revokeRes = await fetch(`${baseUrl}/api/mesh/revoke`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${tokenB}`,
        },
        body: JSON.stringify({
          deviceId: 'dev_bravo_2',
          targetDeviceId: 'dev_alpha_1',
        }),
      });
      assert.equal(revokeRes.status, 200);

      const blockedEnqueue = await fetch(`${baseUrl}/api/mesh/enqueue`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${tokenB}`,
        },
        body: JSON.stringify({
          fromDeviceId: 'dev_bravo_2',
          targetDeviceId: 'dev_alpha_1',
          nonce: 'nonce-unique-1002',
        }),
      });
      assert.equal(blockedEnqueue.status, 403);
    });
  } finally {
    if (prevGeminiKey === undefined) delete process.env.GEMINI_API_KEY;
    else process.env.GEMINI_API_KEY = prevGeminiKey;
    if (prevSmsProvider === undefined) delete process.env.SMS_PROVIDER;
    else process.env.SMS_PROVIDER = prevSmsProvider;
    if (prevSmsApiKey === undefined) delete process.env.SMS_API_KEY;
    else process.env.SMS_API_KEY = prevSmsApiKey;
  }
});

test('CSS and server hygiene checks ensure AI dialog stays fixed-positioned and fragile Vite patch is removed', async () => {
  const rootDir = process.cwd();
  const tokensCss = await fs.readFile(path.join(rootDir, 'src/ui/theme/tokens.css'), 'utf8');
  const stageBlockMatch = /\.bh-gemini-stage\s*\{([^}]*)\}/.exec(tokensCss);
  assert.ok(stageBlockMatch, '.bh-gemini-stage rule must exist');
  assert.ok(stageBlockMatch[1].includes('position: fixed'), '.bh-gemini-stage must keep position: fixed');
  assert.equal(
    stageBlockMatch[1].includes('position: relative'),
    false,
    '.bh-gemini-stage must NOT contain unlayered position: relative overriding Tailwind fixed'
  );
  assert.ok(tokensCss.includes('[role="dialog"]:not(.bh-gemini-stage)'));

  const serverSrc = await fs.readFile(path.join(rootDir, 'server.ts'), 'utf8');
  assert.equal(serverSrc.includes('/@vite/client'), false, 'fragile /@vite/client rewrite patch must be removed');
});

test('UI components render AI Assistant modal cleanly when opened and BankReconcileModal surfaces accurate 102* line candidates', () => {
  const noop = () => {};

  const closedHtml = renderToStaticMarkup(
    React.createElement(AiAssistantModal, {
      open: false,
      onClose: noop,
      journals: [],
      invoices: [],
      inventory: [],
      cheques: [],
      parties: [],
      currencies: [],
      currencyUnit: 'IRR',
      models: DEFAULT_AI_MODELS,
      selectedModelId: DEFAULT_AI_MODELS[0].id,
      ensembleEnabled: false,
      voiceOutputEnabled: false,
      onSelectModel: noop,
      onToggleModel: noop,
      onUpdateModelWeight: noop,
      onInstallModel: noop,
      onToggleEnsemble: noop,
      onToggleVoiceOutput: noop,
      onOpenTimeMachine: noop,
      onNavigateTab: noop,
      onFinalizeAllDrafts: () => 0,
      onCreateInvoiceFromAi: noop,
      onCreateJournalFromAi: noop,
      onNotify: noop,
    })
  );
  assert.equal(closedHtml, '');

  const openedHtml = renderToStaticMarkup(
    React.createElement(AiAssistantModal, {
      open: true,
      onClose: noop,
      journals: [],
      invoices: [],
      inventory: [],
      cheques: [],
      parties: [],
      currencies: [],
      currencyUnit: 'IRR',
      models: DEFAULT_AI_MODELS,
      selectedModelId: DEFAULT_AI_MODELS[0].id,
      ensembleEnabled: false,
      voiceOutputEnabled: false,
      onSelectModel: noop,
      onToggleModel: noop,
      onUpdateModelWeight: noop,
      onInstallModel: noop,
      onToggleEnsemble: noop,
      onToggleVoiceOutput: noop,
      onOpenTimeMachine: noop,
      onNavigateTab: noop,
      onFinalizeAllDrafts: () => 0,
      onCreateInvoiceFromAi: noop,
      onCreateJournalFromAi: noop,
      onNotify: noop,
    })
  );
  assert.ok(openedHtml.includes('role="dialog"'));
  assert.ok(openedHtml.includes('bh-gemini-stage'));
  assert.ok(openedHtml.includes('دستیار هوش مصنوعی بیلیون حساب'));
  assert.ok(openedHtml.includes('aria-label="بستن دستیار هوشمند"'));

  const fabHtml = renderToStaticMarkup(
    React.createElement(FloatingBottomActions, {
      aiOpen: false,
      onOpenAi: noop,
      onOpenNewInvoice: noop,
      onOpenNewJournal: noop,
      onOpenParties: noop,
    })
  );
  assert.ok(fabHtml.includes('aria-label="دستیار هوشمند"'));
  assert.ok(!fabHtml.includes('opacity-0 scale-90 pointer-events-none'));

  // BankReconcileModal renders accurate 102* candidate and excludes draft & mismatched total
  const txs: BankTransaction[] = [
    {
      id: 'bt-ui-1',
      bankName: 'بانک ملت',
      date: '1404/10/02',
      description: 'واریز مشتری کاوه',
      amount: 40_000_000,
      type: 'واریز',
      reconciled: false,
    },
  ];
  const journals: JournalEntry[] = [
    {
      id: 'j-ui-1',
      docNumber: 'DOC-1404-7701',
      date: '1404/10/02',
      description: 'واریز خالص ۴۰ میلیون + ۵ میلیون کارمزد',
      accountCode: '10201',
      accountName: 'بانک ملت',
      debit: 45_000_000,
      credit: 45_000_000,
      status: 'قطعی',
      lineItems: [
        { accountCode: '10201', accountName: 'بانک ملت', description: 'واریز خالص', debit: 40_000_000, credit: 0 },
        { accountCode: '70405', accountName: 'کارمزد', description: 'کارمزد', debit: 5_000_000, credit: 0 },
        { accountCode: '10401', accountName: 'دریافتنی', description: 'مشتری', debit: 0, credit: 45_000_000 },
      ],
    },
    {
      id: 'j-ui-draft',
      docNumber: 'DOC-1404-7702-DRAFT',
      date: '1404/10/02',
      description: 'سند پیش‌نویس مخفی',
      accountCode: '10201',
      accountName: 'بانک ملت',
      debit: 40_000_000,
      credit: 40_000_000,
      status: 'پیش‌نویس',
      lineItems: [
        { accountCode: '10201', accountName: 'بانک ملت', description: 'واریز', debit: 40_000_000, credit: 0 },
        { accountCode: '10401', accountName: 'دریافتنی', description: 'مشتری', debit: 0, credit: 40_000_000 },
      ],
    },
  ];
  const reconcileHtml = renderToStaticMarkup(
    React.createElement(BankReconcileModal, {
      open: true,
      transactions: txs,
      journals,
      cheques: [],
      currencyUnit: 'IRR',
      onReconcile: noop,
      onClose: noop,
    })
  );
  assert.ok(reconcileHtml.includes('DOC-1404-7701'));
  assert.ok(reconcileHtml.includes('تطابق دقیق خط بانکی (10201)'));
  assert.equal(reconcileHtml.includes('DOC-1404-7702-DRAFT'), false);
});

test('published PWA dist assets, manifest credentials, SW precache uniqueness, and production headers are valid', async () => {
  const rootDir = process.cwd();
  const distHtml = await fs.readFile(path.join(rootDir, 'dist/index.html'), 'utf8');
  assert.ok(
    distHtml.includes('rel="manifest"') && distHtml.includes('crossorigin="use-credentials"'),
    'dist/index.html must include manifest link with crossorigin="use-credentials"'
  );

  const manifestRaw = await fs.readFile(path.join(rootDir, 'dist/manifest.webmanifest'), 'utf8');
  const manifest = JSON.parse(manifestRaw) as {
    id?: string;
    start_url?: string;
    scope?: string;
    display?: string;
    short_name?: string;
    icons?: Array<{ src: string; sizes: string; type: string; purpose?: string }>;
  };
  assert.equal(manifest.id, '/');
  assert.equal(manifest.start_url, '/');
  assert.equal(manifest.scope, '/');
  assert.equal(manifest.display, 'standalone');
  assert.ok((manifest.short_name?.length ?? 99) <= 12);
  assert.ok(manifest.icons?.some((ic) => ic.sizes === '192x192' && ic.purpose === 'any'));
  assert.ok(manifest.icons?.some((ic) => ic.sizes === '512x512' && ic.purpose === 'any'));
  assert.ok(manifest.icons?.some((ic) => ic.sizes === '512x512' && ic.purpose === 'maskable'));

  const swSrc = await fs.readFile(path.join(rootDir, 'dist/sw.js'), 'utf8');
  const precacheUrls = Array.from(swSrc.matchAll(/\{\s*["']?url["']?\s*:\s*["']([^"']+)["']/g)).map(
    (m) => m[1]
  );
  assert.ok(precacheUrls.length > 10);
  assert.equal(
    new Set(precacheUrls).size,
    precacheUrls.length,
    'dist/sw.js must not contain duplicate precache URLs'
  );
  // Offline accounting exports (PDF + Excel) and local fonts must be precached; external CDNs must not exist
  assert.ok(precacheUrls.some((u) => u.includes('vendor-pdf-')), 'vendor-pdf must be precached for offline PDF');
  assert.ok(precacheUrls.some((u) => u.includes('vendor-xlsx-')), 'vendor-xlsx must be precached for offline Excel');
  assert.ok(precacheUrls.some((u) => u.includes('fonts/vazirmatn-arabic-400')), 'local Vazirmatn font must be precached');
  assert.equal(distHtml.includes('fonts.googleapis.com'), false, 'dist/index.html must not depend on Google Fonts');
  assert.equal(distHtml.includes('cdn.tailwindcss.com'), false, 'dist/index.html must not depend on Tailwind CDN');

  const aistudioEntries = await fs.readdir(path.join(rootDir, 'dist/assets/aistudio'));
  assert.equal(
    aistudioEntries.some((name) => name.endsWith('.html')),
    false,
    'dist/assets/aistudio must not contain prototype HTML files with external CDN links'
  );

  const mainTsx = await fs.readFile(path.join(rootDir, 'src/main.tsx'), 'utf8');
  assert.ok(mainTsx.includes('initPwaInstallCapture()'));

  // Verify live production express.static headers for manifest, sw.js, and missing asset 404 guard
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'bh-pwa-prod-'));
  const app = await createServerApp({
    enableVite: true,
    serveDist: true,
    meshSpoolFile: path.join(tmpDir, 'mesh.json'),
  });
  const srv = await new Promise<import('node:http').Server>((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });
  try {
    const addr = srv.address() as AddressInfo;
    const base = `http://127.0.0.1:${addr.port}`;

    const manifestRes = await fetch(`${base}/manifest.webmanifest`);
    assert.equal(manifestRes.status, 200);
    assert.ok(manifestRes.headers.get('content-type')?.includes('application/manifest+json'));

    const swRes = await fetch(`${base}/sw.js`);
    assert.equal(swRes.status, 200);
    assert.equal(swRes.headers.get('service-worker-allowed'), '/');
    assert.ok(swRes.headers.get('cache-control')?.includes('no-cache'));

    const missingAssetRes = await fetch(`${base}/assets/does-not-exist.js`);
    assert.equal(missingAssetRes.status, 404);
  } finally {
    await new Promise<void>((resolve, reject) => srv.close((err) => (err ? reject(err) : resolve())));
    await fs.rm(tmpDir, { recursive: true, force: true });
  }
});
