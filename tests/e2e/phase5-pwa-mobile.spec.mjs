import { expect, test } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { spawn } from 'node:child_process';
import { createServer } from 'node:net';
import { mockExternalSupabase } from './testHelpers.mjs';

async function getFreePort() {
  return new Promise((resolve, reject) => {
    const srv = createServer();
    srv.unref();
    srv.on('error', reject);
    srv.listen(0, '127.0.0.1', () => {
      const addr = srv.address();
      srv.close(() => resolve(addr.port));
    });
  });
}

async function waitForHttpOk(url, timeoutMs = 20_000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(url);
      if (res.ok) return;
    } catch {
      // Server still starting
    }
    await new Promise((r) => setTimeout(r, 150));
  }
  throw new Error(`Timed out waiting for ${url}`);
}

function attachPhoenixRealtimeRelay(context, state) {
  return context.routeWebSocket(/realtime\/v1\/websocket/, (ws) => {
    const joinedTopics = new Map(); // topic -> Set<playerId>

    const removeSocketFromTopic = (targetTopic) => {
      const playerIds = joinedTopics.get(targetTopic);
      const room = state.rooms.get(targetTopic);
      if (room) {
        room.sockets.delete(ws);
        const leaves = {};
        if (playerIds) {
          for (const pid of playerIds) {
            const entry = room.presence.get(pid);
            if (entry) {
              leaves[pid] = entry;
              room.presence.delete(pid);
            }
          }
        }
        if (Object.keys(leaves).length > 0) {
          const diffFrame = JSON.stringify([
            null,
            null,
            targetTopic,
            'presence_diff',
            { joins: {}, leaves },
          ]);
          for (const peer of room.sockets) {
            try {
              peer.send(diffFrame);
            } catch {
              // ignore closed peer
            }
          }
        }
      }
      joinedTopics.delete(targetTopic);
    };

    const removeSocketFromAll = () => {
      for (const targetTopic of Array.from(joinedTopics.keys())) {
        removeSocketFromTopic(targetTopic);
      }
    };

    ws.onClose(() => removeSocketFromAll());

    ws.onMessage((raw) => {
      if (typeof raw !== 'string') {
        const buf = Buffer.isBuffer(raw) ? raw : Buffer.from(raw);
        if (buf.length >= 7 && buf[0] === 3) {
          let offset = 1;
          const joinRefLen = buf[offset++];
          const refLen = buf[offset++];
          const topicLen = buf[offset++];
          const eventLen = buf[offset++];
          const metaLen = buf[offset++];
          const encType = buf[offset++];

          const joinRef = buf.subarray(offset, offset + joinRefLen).toString('utf8') || null;
          offset += joinRefLen;
          const ref = buf.subarray(offset, offset + refLen).toString('utf8') || null;
          offset += refLen;
          const topic = buf.subarray(offset, offset + topicLen).toString('utf8');
          offset += topicLen;
          const userEvent = buf.subarray(offset, offset + eventLen).toString('utf8');
          offset += eventLen;
          offset += metaLen;
          const payloadBytes = buf.subarray(offset);
          const parsedPayload =
            encType === 1 ? JSON.parse(payloadBytes.toString('utf8')) : payloadBytes;

          ws.send(
            JSON.stringify([joinRef, ref, topic, 'phx_reply', { status: 'ok', response: {} }])
          );

          const room = state.rooms.get(topic);
          if (room) {
            const forwardFrame = JSON.stringify([
              null,
              null,
              topic,
              'broadcast',
              { type: 'broadcast', event: userEvent, payload: parsedPayload },
            ]);
            for (const peer of room.sockets) {
              if (peer !== ws) {
                try {
                  peer.send(forwardFrame);
                } catch {
                  // ignore closed peer
                }
              }
            }
          }
        }
        return;
      }

      const [joinRef, ref, topic, event, payload] = JSON.parse(raw);

      if (event === 'heartbeat') {
        ws.send(JSON.stringify([joinRef, ref, 'phoenix', 'phx_reply', { status: 'ok', response: {} }]));
        return;
      }

      if (event === 'phx_join') {
        if (!state.rooms.has(topic)) {
          state.rooms.set(topic, { sockets: new Set(), presence: new Map() });
        }
        const room = state.rooms.get(topic);
        room.sockets.add(ws);
        if (!joinedTopics.has(topic)) joinedTopics.set(topic, new Set());
        if (topic.includes('sixer:room:')) {
          state.lastTopic = topic;
        }
        state.socketsByTopic.set(topic, room.sockets);

        ws.send(JSON.stringify([joinRef, ref, topic, 'phx_reply', { status: 'ok', response: {} }]));
        const snapshot = Object.fromEntries(room.presence.entries());
        ws.send(JSON.stringify([null, null, topic, 'presence_state', snapshot]));
        return;
      }

      if (event === 'presence' && payload?.type === 'presence' && payload?.event === 'track') {
        const room = state.rooms.get(topic);
        if (!room) return;
        const meta = payload.payload ?? {};
        const pid = String(meta.playerId || `anon_${room.presence.size}`);
        const entry = { metas: [{ phx_ref: `${pid}_1`, ...meta }] };
        room.presence.set(pid, entry);
        if (!joinedTopics.has(topic)) joinedTopics.set(topic, new Set());
        joinedTopics.get(topic).add(pid);

        ws.send(JSON.stringify([joinRef, ref, topic, 'phx_reply', { status: 'ok', response: {} }]));
        const diffFrame = JSON.stringify([
          null,
          null,
          topic,
          'presence_diff',
          { joins: { [pid]: entry }, leaves: {} },
        ]);
        for (const peer of room.sockets) {
          try {
            peer.send(diffFrame);
          } catch {
            // ignore
          }
        }
        return;
      }

      if (event === 'phx_leave') {
        removeSocketFromTopic(topic);
        ws.send(JSON.stringify([joinRef, ref, topic, 'phx_reply', { status: 'ok', response: {} }]));
      }
    });
  });
}

test.describe('Phase 5: Mobile 360px, Self-Hosted Assets, Spoiler-Free PNG & Offline PWA', () => {
  test('360x640 mobile viewport uses zero Google Fonts / zero eager Supabase, preserves Ball-1 (0/6) reload, and resolves Sharma disambiguation', async ({
    page,
    context,
  }) => {
    await mockExternalSupabase(context);
    const externalRequests = [];
    const loadedChunkUrls = [];
    page.on('request', (req) => {
      const url = req.url();
      loadedChunkUrls.push(url);
      if (url.includes('fonts.googleapis.com') || url.includes('fonts.gstatic.com')) {
        externalRequests.push(url);
      }
    });

    await page.setViewportSize({ width: 360, height: 640 });
    await page.goto('/');
    await expect(page.getByRole('button', { name: /Enter the Nets/i })).toBeEnabled({
      timeout: 15_000,
    });

    expect(externalRequests).toEqual([]);
    expect(loadedChunkUrls.some((u) => u.includes('supabase-vendor'))).toBe(false);

    // Pavilion badge must not overlap Career Stats button on 360px iPhone-class width
    const badgeBox = await page.getByTestId('pavilion-status-badge').boundingBox();
    const careerBtnBox = await page.getByRole('button', { name: 'Career Stats' }).boundingBox();
    expect(badgeBox).not.toBeNull();
    expect(careerBtnBox).not.toBeNull();
    expect(badgeBox.x + badgeBox.width).toBeLessThanOrEqual(careerBtnBox.x - 4);

    // Ball-1 (0/6 completed) persistence: start Endless Nets, reload before any ball finishes -> Resume offers 0/6
    await page.getByRole('button', { name: /Enter the Nets/i }).click();
    await expect(page.getByText('Ball 1 of 6')).toBeVisible();
    await page.reload();
    const resumeBtn = page.getByRole('button', { name: /Resume Endless Over \(0\/6\)/i });
    await expect(resumeBtn).toBeVisible({ timeout: 15_000 });
    await resumeBtn.click();
    await expect(page.getByText('Ball 1 of 6')).toBeVisible();

    // Return home & abandon 0-ball over to run Daily #7 known-answer Sharma disambiguation on 360x640
    await page.getByRole('button', { name: /Back to Match Pavilion/i }).click();
    await expect(page.getByText(/Abandon this innings\?/i)).toBeVisible();
    await page.getByRole('button', { name: /Abandon Innings/i }).click();

    await page.getByRole('button', { name: /Past Daily Archive/i }).click();
    const daily7Row = page
      .locator('div')
      .filter({ hasText: '2026-12-07' })
      .filter({ has: page.getByRole('button', { name: /^Play$/i }) })
      .last();
    await daily7Row.getByRole('button', { name: /^Play$/i }).click();
    await expect(page.getByText('Ball 1 of 6')).toBeVisible();

    // Wait for READY beat to finish before typing
    const clock = page.getByLabel('Shot clock timer');
    await expect(clock).toContainText(/\d+\.\ds/, { timeout: 3000 });

    const overflowBefore = await page.evaluate(
      () => document.documentElement.scrollWidth > document.documentElement.clientWidth
    );
    expect(overflowBefore).toBe(false);

    const input = page.getByLabel('Cricket trivia answer');
    await input.fill('Sharma');
    await page.getByRole('button', { name: /Play Shot/i }).click();

    await expect(page.getByText(/Pick full name:/i)).toBeVisible();
    const rohitBtn = page.getByRole('button', { name: /Rohit Sharma/i });
    await rohitBtn.scrollIntoViewIfNeeded();
    await expect(rohitBtn).toBeVisible();
    await rohitBtn.click();

    const nextBallBtn = page.getByRole('button', { name: /Next Ball/i });
    await nextBallBtn.scrollIntoViewIfNeeded();
    await expect(nextBallBtn).toBeVisible();
    await nextBallBtn.click();
    await expect(page.getByText('Ball 2 of 6')).toBeVisible();

    const overflowAfter = await page.evaluate(
      () => document.documentElement.scrollWidth > document.documentElement.clientWidth
    );
    expect(overflowAfter).toBe(false);
  });

  test('390x844 clean profile: abandoned history renders dashes, post-over pack switch does not auto-start, PNG preview renders, and mute syncs across tabs', async ({
    page,
    context,
  }) => {
    await mockExternalSupabase(context);
    await page.setViewportSize({ width: 390, height: 844 });
    const page2 = await context.newPage();

    try {
      await page.goto('/');
      await page2.goto('/');
      await expect(page.getByRole('button', { name: /Enter the Nets/i })).toBeEnabled({
        timeout: 15_000,
      });
      await expect(page2.getByRole('button', { name: /Enter the Nets/i })).toBeEnabled({
        timeout: 15_000,
      });

      // Cross-tab mute sync via storage event
      await page.getByRole('button', { name: /Mute stadium audio/i }).click();
      await expect(page2.getByRole('button', { name: /Unmute stadium audio/i })).toBeVisible();
      await page.getByRole('button', { name: /Unmute stadium audio/i }).click();
      await expect(page2.getByRole('button', { name: /Mute stadium audio/i })).toBeVisible();

      // Play 1 ball then abandon -> unbowled balls render em-dash instead of W in History
      await page.getByRole('button', { name: /Enter the Nets/i }).click();
      await expect(page.getByText('Ball 1 of 6')).toBeVisible();
      await page.getByRole('button', { name: /Leave/i }).click();
      await page.getByRole('button', { name: /Next Ball/i }).click();
      await expect(page.getByText('Ball 2 of 6')).toBeVisible();
      await page.getByRole('button', { name: /Back to Match Pavilion/i }).click();
      await page.getByRole('button', { name: /Abandon Innings/i }).click();

      await page.getByRole('button', { name: /Career Stats/i }).click();
      await page.getByRole('button', { name: /History \(1\)/i }).click();
      await expect(page.getByRole('dialog')).toContainText('Abandoned');
      await expect(page.getByRole('dialog').locator('[title="Not played (abandoned)"]')).toHaveCount(
        5
      );
      await page.getByRole('button', { name: /Close career stats/i }).click();

      // Complete an over -> verify no Pause Cap, neutral 0.0s timer, Share PNG preview renders, and clicking Pack doesn't auto-start clock
      await page.getByRole('button', { name: /Enter the Nets/i }).click();
      for (let i = 0; i < 6; i += 1) {
        await page.getByRole('button', { name: /Leave/i }).click();
        await page
          .getByRole('button', { name: i < 5 ? /Next Ball/i : /View Scorecard/i })
          .click();
      }
      await page.getByRole('button', { name: /Preview Share Text & Card PNG/i }).click();
      await expect(
        page.getByRole('img', { name: /Spoiler-free scorecard PNG preview/i })
      ).toBeVisible({ timeout: 10_000 });
      await page.getByRole('button', { name: /Close scorecard/i }).click();

      await expect(page.getByText('OVER COMPLETE')).toBeVisible();
      await expect(page.getByText('Pause Cap')).toHaveCount(0);
      const clockText = await page.getByLabel('Shot clock timer').textContent();
      expect(clockText).toContain('0.0s');
      const clockHasGreen = await page
        .getByLabel('Shot clock timer')
        .evaluate((el) => el.className.includes('text-[#4ADE80]'));
      expect(clockHasGreen).toBe(false);

      // Selecting another pack after over finishes updates selection without auto-starting a live ball
      await page
        .getByRole('group', { name: 'Endless Nets category pack' })
        .getByRole('button', { name: 'Coaches' })
        .click();
      await expect(page.getByText('OVER COMPLETE')).toBeVisible();
    } finally {
      await page2.close();
    }
  });

  test('scorecard PNG export is spoiler-free by default (zero answer names drawn) and emits valid PNG bytes', async ({
    page,
    context,
  }) => {
    await mockExternalSupabase(context);
    await page.addInitScript(() => {
      window.__drawnCanvasTexts = [];
      const origFillText = CanvasRenderingContext2D.prototype.fillText;
      CanvasRenderingContext2D.prototype.fillText = function (text, ...rest) {
        window.__drawnCanvasTexts.push(String(text));
        return origFillText.call(this, text, ...rest);
      };
    });

    await page.goto('/');
    await expect(page.getByRole('button', { name: /Past Daily Archive/i })).toBeEnabled({
      timeout: 15_000,
    });

    await page.getByRole('button', { name: /Past Daily Archive/i }).click();
    const daily7Row = page
      .locator('div')
      .filter({ hasText: '2026-12-07' })
      .filter({ has: page.getByRole('button', { name: /^Play$/i }) })
      .last();
    await daily7Row.getByRole('button', { name: /^Play$/i }).click();

    const input = page.getByLabel('Cricket trivia answer');
    await input.fill('Sharma');
    await page.getByRole('button', { name: /Play Shot/i }).click();
    await page.getByRole('button', { name: /Rohit Sharma/i }).click();
    await page.getByRole('button', { name: /Next Ball/i }).click();

    for (let i = 1; i < 6; i += 1) {
      await page.getByRole('button', { name: /Leave/i }).click();
      await page
        .getByRole('button', { name: i < 5 ? /Next Ball/i : /View Scorecard/i })
        .click();
    }

    const [download] = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('button', { name: /Save PNG/i }).click(),
    ]);
    const filePath = await download.path();
    expect(filePath).toBeTruthy();
    const pngBytes = readFileSync(filePath);
    expect(pngBytes.subarray(0, 4).toString('hex')).toBe('89504e47');

    const drawnTexts = await page.evaluate(() => window.__drawnCanvasTexts);
    expect(drawnTexts.some((t) => t.includes('SIXER'))).toBe(true);
    expect(drawnTexts.some((t) => /Rohit\s+Sharma/i.test(t))).toBe(false);
  });

  test('Service Worker precaches hashed sixer.<hash>.dat & app assets and plays cleanly offline after context.setOffline(true)', async ({
    page,
    context,
  }) => {
    const pageErrors = [];
    page.on('pageerror', (err) => pageErrors.push(String(err)));

    await page.goto('/');
    await expect(page.getByRole('button', { name: /Enter the Nets/i })).toBeEnabled({
      timeout: 15_000,
    });

    // Wait until SW is registered and active, then reload so SW controls this client
    await page.waitForFunction(
      async () => {
        if (!('serviceWorker' in navigator)) return false;
        const reg = await navigator.serviceWorker.ready;
        return Boolean(reg.active);
      },
      { timeout: 15_000 }
    );
    await page.reload();
    await expect(page.getByRole('button', { name: /Enter the Nets/i })).toBeEnabled({
      timeout: 15_000,
    });

    const swState = await page.evaluate(async () => {
      const keys = await caches.keys();
      const cache = keys.length > 0 ? await caches.open(keys[0]) : null;
      const cachedRequests = cache ? (await cache.keys()).map((r) => r.url) : [];
      return {
        controlled: Boolean(navigator.serviceWorker.controller),
        keys,
        hasHashedDat: cachedRequests.some((u) => /\/data\/sixer\.[0-9a-f]{8,}\.dat$/i.test(u)),
        hasWasm: cachedRequests.some((u) => u.endsWith('.wasm')),
        hasFonts: cachedRequests.some((u) => u.endsWith('.woff2')),
      };
    });
    expect(swState.controlled).toBe(true);
    expect(swState.keys.some((k) => k.startsWith('sixer-precache-'))).toBe(true);
    expect(swState.hasHashedDat).toBe(true);
    expect(swState.hasWasm).toBe(true);
    expect(swState.hasFonts).toBe(true);

    // Switch browser offline and verify cold reload + full ball play works strictly from cache
    await context.setOffline(true);
    try {
      await page.reload({ waitUntil: 'domcontentloaded' });
      await expect(page.getByRole('button', { name: /Enter the Nets/i })).toBeEnabled({
        timeout: 15_000,
      });

      await page.getByRole('button', { name: /Enter the Nets/i }).click();
      await expect(page.getByText('Ball 1 of 6')).toBeVisible();
      await page.getByRole('button', { name: /Leave/i }).click();
      await expect(page.getByRole('button', { name: /Next Ball/i })).toBeVisible();
      expect(pageErrors).toEqual([]);
    } finally {
      await context.setOffline(false);
    }
  });
});

test.describe('Phase 5: Two-Client Party E2E & XSS-Safe Leaderboard', () => {
  let viteProc = null;
  let viteBaseUrl = '';

  test.beforeAll(async () => {
    const port = await getFreePort();
    viteBaseUrl = `http://127.0.0.1:${port}`;
    viteProc = spawn(
      process.platform === 'win32' ? 'npx.cmd' : 'npx',
      ['vite', '--host', '127.0.0.1', '--port', String(port), '--strictPort'],
      {
        cwd: process.cwd(),
        env: {
          ...process.env,
          VITE_SUPABASE_URL: 'http://127.0.0.1:54329',
          VITE_SUPABASE_ANON_KEY: 'e2e-dummy-anon-key-not-secret',
        },
        stdio: 'ignore',
      }
    );
    await waitForHttpOk(viteBaseUrl, 25_000);
  });

  test.afterAll(async () => {
    if (viteProc && !viteProc.killed) {
      viteProc.kill('SIGTERM');
    }
  });

  test('two-client Party flow syncs prompts, rejects forged payloads, and sanitizes malicious leaderboard names', async ({
    browser,
  }) => {
    const relayState = {
      rooms: new Map(),
      lastTopic: '',
      socketsByTopic: new Map(),
    };

    const hostContext = await browser.newContext();
    const guestContext = await browser.newContext();

    const setupLeaderboardRoute = async (ctx) => {
      await ctx.route('**/rest/v1/rpc/**', async (route) => {
        const url = route.request().url();
        if (url.includes('record_daily_score') || url.includes('get_daily_leaderboard')) {
          await route.fulfill({
            status: 200,
            contentType: 'application/json',
            body: JSON.stringify({
              date_key: new Date().toISOString().slice(0, 10),
              total_players: 2,
              percentile: 75,
              leaderboard: [
                {
                  display_name: '<b>Tester</b><img src=x onerror=alert(1)>',
                  total_runs: 36,
                  sixes_count: 6,
                  is_me: false,
                },
                {
                  display_name: 'CleanBat',
                  total_runs: 12,
                  sixes_count: 2,
                  is_me: true,
                },
              ],
            }),
          });
          return;
        }
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({ ok: true }),
        });
      });
    };

    await attachPhoenixRealtimeRelay(hostContext, relayState);
    await attachPhoenixRealtimeRelay(guestContext, relayState);
    await setupLeaderboardRoute(hostContext);

    const hostPage = await hostContext.newPage();
    const guestPage = await guestContext.newPage();

    try {
      // 1. Verify malicious display_name in Community Daily Standings renders without DOM injection
      await hostPage.goto(viteBaseUrl);
      await expect(hostPage.getByRole('button', { name: /Play Daily Over/i })).toBeEnabled({
        timeout: 20_000,
      });
      await hostPage.getByRole('button', { name: /Play Daily Over/i }).click();
      for (let i = 0; i < 6; i += 1) {
        await hostPage.getByRole('button', { name: /Leave/i }).click();
        await hostPage
          .getByRole('button', { name: i < 5 ? /Next Ball/i : /View Scorecard/i })
          .click();
      }

      const leaderboardHeading = hostPage.getByText(/Community Daily Standings/i);
      await expect(leaderboardHeading).toBeVisible({ timeout: 10_000 });
      const leaderboardCard = hostPage.getByRole('dialog');
      await expect(leaderboardCard).toContainText('Tester');
      await expect(leaderboardCard.locator('img, b, script')).toHaveCount(0);
      await expect(leaderboardCard).not.toContainText('<b>');

      await hostPage.getByRole('button', { name: /Close scorecard/i }).click();
      await hostPage.getByRole('button', { name: /Back to Match Pavilion/i }).click();

      // 2. Two-client Party Room creation, join, Start Match, and forged payload rejection
      await hostPage.getByRole('button', { name: /Create Room/i }).click();

      await expect(hostPage.getByRole('dialog').getByText('Room Code', { exact: true })).toBeVisible({
        timeout: 10_000,
      });
      await expect(hostPage.getByRole('dialog')).toContainText(/Synced Live/i, { timeout: 10_000 });
      const roomCodeText = await hostPage
        .locator('[role="dialog"] div.font-mono-tabular.text-2xl')
        .textContent();
      const roomCode = (roomCodeText ?? '').trim();
      expect(roomCode).toMatch(/^[A-Z0-9]{6}$/);

      await guestPage.goto(`${viteBaseUrl}/?room=${roomCode}`);
      await expect(guestPage.locator('#sixer-display-name')).toBeVisible({ timeout: 20_000 });
      await guestPage.locator('#sixer-display-name').fill('GuestTwo');
      await guestPage.getByRole('dialog').getByRole('button', { name: /Join Match/i }).click();

      await expect(hostPage.getByRole('dialog')).toContainText('GuestTwo', { timeout: 10_000 });
      await expect(hostPage.getByRole('dialog')).toContainText('Squad Ready (2/6)', {
        timeout: 10_000,
      });
      await expect(guestPage.getByRole('dialog')).toContainText('Squad Ready (2/6)', {
        timeout: 10_000,
      });
      await expect(guestPage.getByRole('dialog')).toContainText('Host', { timeout: 10_000 });

      // Switch Party topic/pace inside Party modal without touching Host's Endless preferences
      await hostPage.getByRole('dialog').getByRole('button', { name: /Powerplay/i }).click();
      await hostPage.getByRole('dialog').getByRole('button', { name: 'Players', exact: true }).click();

      // Start Match on host -> both tabs start Ball 1 of 6 with identical prompt
      await hostPage.getByRole('dialog').getByRole('button', { name: /Start Match/i }).click();
      await expect(hostPage.getByText('Ball 1 of 6')).toBeVisible({ timeout: 10_000 });
      await expect(guestPage.getByText('Ball 1 of 6')).toBeVisible({ timeout: 10_000 });

      const hostPrompt = await hostPage.getByRole('heading', { level: 2 }).textContent();
      const guestPrompt = await guestPage.getByRole('heading', { level: 2 }).textContent();
      expect(guestPrompt).toBe(hostPrompt);

      // Inject a forged high-score broadcast & forged START_MATCH onto active sockets
      const topic = relayState.lastTopic;
      const sockets = relayState.socketsByTopic.get(topic);
      expect(sockets?.size).toBe(2);
      const forgedBallFrame = JSON.stringify([
        null,
        null,
        topic,
        'broadcast',
        {
          type: 'broadcast',
          event: 'BALL_RESULT',
          payload: {
            type: 'BALL_RESULT',
            playerId: 'attacker_999',
            displayName: 'Hacker',
            ballIndex: 0,
            runs: 99,
            tierLabel: 'CHEAT',
          },
        },
      ]);
      const forgedStartFrame = JSON.stringify([
        null,
        null,
        topic,
        'broadcast',
        {
          type: 'broadcast',
          event: 'START_MATCH',
          payload: {
            type: 'START_MATCH',
            senderId: 'attacker_999',
            seed: 42,
            difficulty: 'easy',
            category: 'all',
          },
        },
      ]);
      for (const s of sockets) {
        s.send(forgedBallFrame);
        s.send(forgedStartFrame);
      }

      // Verify genuine prompt remains unchanged and forged attacker/99 runs were ignored
      await hostPage.waitForTimeout(250);
      await expect(hostPage.getByRole('heading', { level: 2 })).toHaveText(hostPrompt);
      await expect(guestPage.locator('body')).not.toContainText('Hacker');
      await expect(hostPage.locator('body')).not.toContainText('Hacker');

      // Finish host match -> verify Party Scorecard header says Party Match (not Endless Nets) and Home Endless settings stay decoupled
      for (let i = 0; i < 6; i += 1) {
        await hostPage.getByRole('button', { name: /Leave delivery/i }).click();
        await hostPage
          .getByRole('button', { name: i < 5 ? /Next Ball/i : /View Scorecard/i })
          .click();
      }
      await expect(hostPage.getByRole('dialog')).toContainText(`Party Match • Room ${roomCode}`);
      await expect(hostPage.getByRole('dialog')).not.toContainText('Endless Nets (');
      await hostPage.getByRole('button', { name: /Close scorecard/i }).click();
      await hostPage.getByRole('button', { name: /Back to Match Pavilion/i }).click();
      await expect(
        hostPage.getByRole('group', { name: 'Choose match difficulty' }).getByRole('button', {
          name: /ODI/i,
        })
      ).toHaveAttribute('aria-pressed', 'true');
      await expect(
        hostPage.getByRole('group', { name: 'Choose category pack' }).getByRole('button', {
          name: 'All',
          exact: true,
        })
      ).toHaveAttribute('aria-pressed', 'true');
    } finally {
      await hostContext.close();
      await guestContext.close();
    }
  });

  test('D5 archive stats exclusion, D6 focus trap & tap targets, D7 320x568 / 390x500 layout, and D8 Endless resume deadline', async ({
    page,
    context,
  }) => {
    await mockExternalSupabase(context);

    // 1. D7 320x568 layout check on Home + Gameplay + D6 >=44px targets & >=16px input
    await page.setViewportSize({ width: 320, height: 568 });
    await page.goto('/');
    await expect(page.getByRole('button', { name: /Enter the Nets/i })).toBeEnabled({
      timeout: 15_000,
    });

    const homeBoxStats = await page.evaluate(() => {
      const badge = document.querySelector('[data-testid="pavilion-status-badge"]')?.getBoundingClientRect();
      const career = document.querySelector('button[aria-label="Career Stats"]')?.getBoundingClientRect();
      return {
        overflow: document.documentElement.scrollWidth > document.documentElement.clientWidth,
        gap: badge && career ? career.left - badge.right : 0,
      };
    });
    expect(homeBoxStats.overflow).toBe(false);
    expect(homeBoxStats.gap).toBeGreaterThanOrEqual(8);

    // 2. D6 ModalShell focus trap (Tab stays inside Rules modal) + Escape restores focus
    const rulesBtn = page.getByRole('button', { name: /How to play SIXER/i });
    await rulesBtn.focus();
    await rulesBtn.click();
    await expect(page.getByRole('dialog')).toBeVisible();
    for (let i = 0; i < 6; i += 1) {
      await page.keyboard.press('Tab');
      const inside = await page.evaluate(() => {
        const dialog = document.querySelector('[role="dialog"]');
        return Boolean(dialog && document.activeElement && dialog.contains(document.activeElement));
      });
      expect(inside).toBe(true);
    }
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(rulesBtn).toBeFocused();

    // 3. D5 Archive Practice over MUST NOT increment Career Overs Played
    await page.getByRole('button', { name: /Past Daily Archive/i }).click();
    await page.getByRole('button', { name: /^(Play|Resume|Review)$/i }).first().click();
    for (let i = 0; i < 6; i += 1) {
      await page.getByRole('button', { name: /Leave delivery/i }).click();
      await page
        .getByRole('button', { name: i < 5 ? /Next Ball/i : /View Scorecard/i })
        .click();
    }
    await page.getByRole('button', { name: /Close scorecard/i }).click();
    await page.getByRole('button', { name: /Back to Match Pavilion/i }).click();

    await page.getByRole('button', { name: /Career Stats/i }).click();
    await expect(page.getByRole('dialog')).toContainText('Overs Played');
    const oversCardText = await page
      .getByRole('dialog')
      .locator('.rounded-xl', { hasText: 'Overs Played' })
      .first()
      .textContent();
    expect(oversCardText).toMatch(/Overs Played\s*0\b/);
    await page.getByRole('button', { name: /History \(1\)/i }).click();
    await expect(page.getByRole('dialog')).toContainText('(Archive)');
    await page.getByRole('button', { name: /Close career stats/i }).click();

    // 4. Endless gameplay on 320x568 + Abandon Escape/Tab trap + 390x500 keyboard-height check
    await page.getByRole('button', { name: /Enter the Nets/i }).click();
    await expect(page.getByText('Ball 1 of 6')).toBeVisible();
    await expect(page.getByRole('button', { name: /Play Shot/i })).toBeVisible();
    const a11yMetrics = await page.evaluate(() => {
      const input = document.querySelector('input[aria-label="Cricket trivia answer"]');
      const leaveBtn = document.querySelector('button[aria-label="Leave delivery (Wicket)"]');
      const playShot = Array.from(document.querySelectorAll('button')).find((b) =>
        b.textContent?.includes('Play Shot')
      );
      const inputFontPx = input ? parseFloat(getComputedStyle(input).fontSize) : 0;
      const leaveH = leaveBtn ? leaveBtn.getBoundingClientRect().height : 0;
      const shotH = playShot ? playShot.getBoundingClientRect().height : 0;
      const overflow = document.documentElement.scrollWidth > document.documentElement.clientWidth;
      return { inputFontPx, leaveH, shotH, overflow };
    });
    expect(a11yMetrics.overflow).toBe(false);
    expect(a11yMetrics.inputFontPx).toBeGreaterThanOrEqual(16);
    expect(a11yMetrics.leaveH).toBeGreaterThanOrEqual(44);
    expect(a11yMetrics.shotH).toBeGreaterThanOrEqual(44);

    // 390x500 simulated mobile soft-keyboard height: prompt & input do not overlap
    await page.setViewportSize({ width: 390, height: 500 });
    const kbdLayout = await page.evaluate(() => {
      const promptCard = document.querySelector('main h2')?.closest('div');
      const form = document.querySelector('input[aria-label="Cricket trivia answer"]')?.closest('form');
      if (!promptCard || !form) return { ok: false };
      const pr = promptCard.getBoundingClientRect();
      const fr = form.getBoundingClientRect();
      return { ok: pr.bottom <= fr.top + 1 };
    });
    expect(kbdLayout.ok).toBe(true);

    // Abandon dialog supports Escape & keeps over alive on Keep Playing
    await page.getByRole('button', { name: /Back to Match Pavilion/i }).click();
    await expect(page.getByRole('heading', { name: /Abandon this innings/i })).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByRole('heading', { name: /Abandon this innings/i })).toHaveCount(0);

    // 5. D8 Endless reload preserves elapsed deadline (does not refill to 30.0s)
    await page.waitForTimeout(3200);
    await page.reload();
    await expect(page.getByRole('button', { name: /Resume Endless Over/i })).toBeVisible({
      timeout: 15_000,
    });
    await page.getByRole('button', { name: /Resume Endless Over/i }).click();
    await expect(page.getByText('Ball 1 of 6')).toBeVisible();
    const resumedClockText = await page.getByLabel('Shot clock timer').textContent();
    const resumedSeconds = parseFloat((resumedClockText || '99').replace(/[^\d.]/g, ''));
    expect(resumedSeconds).toBeLessThan(28.0);
  });

  test('Reward Card Gold reveal, Monster29 sponsor beat, Album persistence, and low-count presence hiding', async ({
    page,
    context,
  }) => {
    await mockExternalSupabase(context);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/');
    await expect(page.getByRole('button', { name: /Enter the Nets/i })).toBeEnabled({
      timeout: 15_000,
    });

    // Live presence below threshold (20) MUST NOT show 0 or single-digit live counts
    await expect(page.locator('[data-testid="live-presence-badge"]')).toHaveCount(0);
    await expect(page.locator('body')).not.toContainText(/\b[0-9] online\b/i);

    // Play seeded ODI over (Seed #1196): Ball 3 = Karn Sharma (6), Ball 5 = Pankaj Roy (6) -> Gold Card
    await page.getByRole('button', { name: /Have a Seed\?/i }).click();
    await page.getByLabel('Endless Seed number').fill('1196');
    await page.getByRole('button', { name: /Play Seed/i }).click();

    const seedAnswers = new Map([
      [2, 'Karn Sharma'],
      [4, 'Pankaj Roy'],
    ]);

    for (let i = 0; i < 6; i += 1) {
      const ans = seedAnswers.get(i);
      if (ans) {
        const input = page.getByLabel('Cricket trivia answer');
        await input.fill(ans);
        await page.getByRole('button', { name: /Play Shot/i }).click();
      } else {
        await page.getByRole('button', { name: /Leave delivery/i }).click();
      }
      await page
        .getByRole('button', { name: i < 5 ? /Next Ball/i : /View Scorecard/i })
        .click();
    }

    // Gold Card Reveal Overlay opens automatically with Monster29 sponsor anticipation beat
    const revealDialog = page.getByRole('dialog', { name: /GOLD Reward Card Earned/i });
    await expect(revealDialog).toBeVisible({ timeout: 5000 });
    await expect(revealDialog).toContainText(/Monster29/i);

    // Wait > 1s and press Escape to skip to settled card (matching Tap to Skip)
    await page.waitForTimeout(1150);
    await page.keyboard.press('Escape');
    await expect(revealDialog).toContainText('The Master Blaster');
    await expect(revealDialog).toContainText('Gold #0001');
    await expect(revealDialog.getByTestId('reveal-status-pill')).toContainText('Added to Album');

    // Close reveal with Escape to check Scorecard banner wraps full title without ellipsis truncation
    await page.keyboard.press('Escape');
    await expect(revealDialog).toHaveCount(0);
    const scorecardDialog = page.getByRole('dialog');
    await expect(scorecardDialog).toContainText('Gold #0001 • The Master Blaster');

    // Replay same qualifying seed in Endless -> MUST mint repeat Gold #0002 immediately!
    await scorecardDialog.getByRole('button', { name: /Replay Seed/i }).click();
    await expect(scorecardDialog).toHaveCount(0);

    for (let i = 0; i < 6; i += 1) {
      const ans = seedAnswers.get(i);
      if (ans) {
        const input = page.getByLabel('Cricket trivia answer');
        await input.fill(ans);
        await page.getByRole('button', { name: /Play Shot/i }).click();
      } else {
        await page.getByRole('button', { name: /Leave delivery/i }).click();
      }
      await page
        .getByRole('button', { name: i < 5 ? /Next Ball/i : /View Scorecard/i })
        .click();
    }

    const repeatRevealDialog = page.getByRole('dialog', { name: /GOLD Reward Card Earned/i });
    await expect(repeatRevealDialog).toBeVisible({ timeout: 5000 });
    await page.keyboard.press('Escape');
    await expect(repeatRevealDialog).toContainText('Gold #0002');

    // Switch to 320px narrow mobile viewport, open Collectible Album & verify full art (no sliver crop)
    await page.setViewportSize({ width: 320, height: 640 });
    await repeatRevealDialog.getByRole('button', { name: /^Album$/i }).click();
    const albumDialog = page.getByRole('dialog', { name: /Player Card Album/i });
    await expect(albumDialog).toBeVisible();
    await expect(albumDialog).toContainText('2 collectible cards earned');

    const thumbArtBox = await albumDialog.locator('img').first().boundingBox();
    expect(thumbArtBox).not.toBeNull();
    expect(thumbArtBox.height).toBeGreaterThanOrEqual(70);

    // Verify no stat-label collision (e.g. only 3 crisp compact columns: POW, BND, TOT)
    await expect(albumDialog).toContainText('POW');
    await expect(albumDialog).toContainText('BND');
    await expect(albumDialog).toContainText('TOT');

    await albumDialog.getByRole('button', { name: /Gold #0002/i }).click();
    await expect(albumDialog.getByRole('button', { name: /Share Card PNG/i })).toBeVisible();
    await albumDialog.getByRole('button', { name: /Close card album/i }).click();

    // Open Scorecard -> return to Pavilion cleanly & check Career Stats tracks both cards
    await page.setViewportSize({ width: 390, height: 844 });
    await page.getByRole('button', { name: /Open Scorecard/i }).click();
    await page.getByRole('dialog').getByRole('button', { name: /Pavilion/i }).click();
    await page.getByRole('button', { name: /Career Stats/i }).click();
    await expect(page.getByRole('dialog', { name: 'Career Scorecard' })).toContainText('Reward Card Album (2)');
  });

  test('Powerplay (30s) pace 36/36 mints ICON Reward Card cleanly', async ({
    page,
    context,
  }) => {
    await mockExternalSupabase(context);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/');
    await expect(page.getByRole('button', { name: /Enter the Nets/i })).toBeEnabled({
      timeout: 15_000,
    });

    await page.getByRole('button', { name: /Powerplay/i }).click();
    await page.getByRole('button', { name: /Have a Seed\?/i }).click();
    await page.getByLabel('Endless Seed number').fill('1196');
    await page.getByRole('button', { name: /Play Seed/i }).click();

    const powerplaySixes = [
      'John Wright',
      'Kagiso Rabada',
      'Barsapara Cricket Stadium',
      'Sri Lanka',
      'Brabourne Stadium',
      'Netherlands',
    ];
    for (let i = 0; i < 6; i += 1) {
      const input = page.getByLabel('Cricket trivia answer');
      await input.fill(powerplaySixes[i]);
      await page.getByRole('button', { name: /Play Shot/i }).click();
      await page
        .getByRole('button', { name: i < 5 ? /Next Ball/i : /View Scorecard/i })
        .click();
    }

    const ppReveal = page.getByRole('dialog', { name: /ICON Reward Card Earned/i });
    await expect(ppReveal).toBeVisible({ timeout: 5000 });
    await page.keyboard.press('Escape');
    await expect(ppReveal).toContainText('The Invincible');
    await expect(ppReveal).toContainText('Icon #0001');
    await expect(ppReveal).toContainText('Powerplay Nets');
    await expect(ppReveal).toContainText('36');
  });
});
