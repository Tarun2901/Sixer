import { expect, test } from '@playwright/test';
import { mockExternalSupabase } from './testHelpers.mjs';

test.beforeEach(async ({ context }) => {
  await mockExternalSupabase(context);
});

function formatLocalDate(d) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

test('v2 Clean-profile Daily integrity, local timezone history, streak increment & stable device ID', async ({
  page,
}) => {
  const consoleErrors = [];
  page.on('console', (msg) => {
    if (msg.type() === 'error') consoleErrors.push(msg.text());
  });
  page.on('pageerror', (err) => consoleErrors.push(String(err)));

  await page.goto('/');
  await expect(page.getByRole('button', { name: /Play Daily Over/i })).toBeEnabled({
    timeout: 20_000,
  });

  // Footer copy matches online + offline reality (P2)
  await expect(
    page.getByText('Client-side Wasm scorebook • Daily Archive & Live Party Rooms')
  ).toBeVisible();

  // Start Daily Over -> verify READY beat then live clock
  await page.getByRole('button', { name: /Play Daily Over/i }).click();
  const clock = page.getByLabel('Shot clock timer');
  await expect(clock).toContainText(/READY|\d+\.\ds/);
  await expect(clock).toContainText(/\d+\.\ds/, { timeout: 4000 });

  // Play ball 1 via Leave -> advance to Ball 2 -> reload -> verify resume
  await page.getByRole('button', { name: /Leave/i }).click();
  await expect(page.getByText(/Left Delivery/i)).toBeVisible();
  await page.getByRole('button', { name: /Next Ball/i }).click();
  await expect(page.getByText('Ball 2 of 6')).toBeVisible();

  await page.reload();
  await expect(page.getByRole('button', { name: /Resume Daily Over/i })).toBeEnabled({
    timeout: 20_000,
  });
  await page.getByRole('button', { name: /Resume Daily Over/i }).click();
  await expect(page.getByText('Ball 2 of 6')).toBeVisible();

  // Finish remaining 5 balls -> open Scorecard -> close -> verify Pavilion shows View Today's Scorecard
  for (let b = 2; b <= 6; b++) {
    await expect(page.getByText(`Ball ${b} of 6`)).toBeVisible();
    await page.getByRole('button', { name: /Leave/i }).click();
    const actionBtn =
      b === 6
        ? page.getByRole('button', { name: /View Scorecard/i })
        : page.getByRole('button', { name: /Next Ball/i });
    await actionBtn.click();
  }

  await expect(page.getByRole('button', { name: /Preview Share Text/i })).toBeVisible();
  await page.getByRole('button', { name: 'Pavilion', exact: true }).click();
  await expect(page.getByRole('button', { name: /View Today's Scorecard/i })).toBeVisible();

  // Open Career Stats -> verify 1 over played, local calendar date, no Abandoned pill, stable ID
  await page.getByRole('button', { name: 'Career Stats' }).click();
  const idText1 = await page.getByText(/^ID:\s+[a-zA-Z0-9_-]{8}/).textContent();
  await expect(page.getByRole('button', { name: /^History \(1\)$/ })).toBeVisible();
  await page.getByRole('button', { name: /^History \(1\)$/ }).click();
  const todayLocal = formatLocalDate(new Date());
  await expect(page.getByText(todayLocal).first()).toBeVisible();
  await expect(page.getByText('Abandoned')).toHaveCount(0);
  await page.getByRole('button', { name: /Back to Crease/i }).click();

  await page.reload();
  await expect(page.getByRole('button', { name: /View Today's Scorecard/i })).toBeEnabled({
    timeout: 20_000,
  });
  await page.getByRole('button', { name: 'Career Stats' }).click();
  const idText2 = await page.getByText(/^ID:\s+[a-zA-Z0-9_-]{8}/).textContent();
  expect(idText2).toBe(idText1);

  expect(consoleErrors).toEqual([]);
});

test('v2 Daily consecutive-day streak increments cleanly from 1 to 2 and resists overwrite on reload', async ({
  page,
}) => {
  const yesterday = new Date();
  yesterday.setDate(yesterday.getDate() - 1);
  const yesterdayKey = formatLocalDate(yesterday);

  await page.addInitScript((prevDateKey) => {
    const existing = window.localStorage.getItem('sixer_stats_v2');
    if (!existing) {
      window.localStorage.setItem(
        'sixer_stats_v2',
        JSON.stringify({
          deviceId: 'test-device-streak-01',
          currentDailyStreak: 1,
          bestDailyStreak: 1,
          lastDailyDateKey: prevDateKey,
          dailyOversPlayed: 1,
          dailyBestScore: 12,
          totalOversPlayed: 1,
          totalBallsPlayed: 6,
          totalRuns: 12,
          totalSixes: 1,
        })
      );
      window.localStorage.setItem('sixer_device_id', 'test-device-streak-01');
    }
  }, yesterdayKey);

  await page.goto('/');
  await expect(page.getByRole('button', { name: /Play Daily Over/i })).toBeEnabled({
    timeout: 20_000,
  });
  await page.getByRole('button', { name: /Play Daily Over/i }).click();
  for (let b = 1; b <= 6; b++) {
    await expect(page.getByText(`Ball ${b} of 6`)).toBeVisible();
    await page.getByRole('button', { name: /Leave/i }).click();
    const actionBtn =
      b === 6
        ? page.getByRole('button', { name: /View Scorecard/i })
        : page.getByRole('button', { name: /Next Ball/i });
    await actionBtn.click();
  }

  // Scorecard Daily Streak box should now read 2
  const streakAfter = await page.evaluate(() => {
    const raw = window.localStorage.getItem('sixer_stats_v2');
    return raw ? JSON.parse(raw) : null;
  });
  expect(streakAfter?.currentDailyStreak).toBe(2);
  expect(streakAfter?.bestDailyStreak).toBe(2);
  expect(streakAfter?.totalOversPlayed).toBe(2);
  expect(streakAfter?.dailyBestScore).toBe(12);

  await page.reload();
  await expect(page.getByRole('button', { name: /View Today's Scorecard/i })).toBeEnabled({
    timeout: 20_000,
  });
  const streakReload = await page.evaluate(() => {
    const raw = window.localStorage.getItem('sixer_stats_v2');
    return raw ? JSON.parse(raw) : null;
  });
  expect(streakReload?.currentDailyStreak).toBe(2);
  expect(streakReload?.totalOversPlayed).toBe(2);
});

test('v2 Clock pause cap, Report grace pause, Party abandon gate, Back guard, Endless reload & Abandoned exclusion', async ({
  page,
}) => {
  test.setTimeout(70_000);
  const consoleErrors = [];
  page.on('console', (msg) => {
    if (msg.type() === 'error') consoleErrors.push(msg.text());
  });
  page.on('pageerror', (err) => consoleErrors.push(String(err)));

  await page.goto('/');
  await expect(page.getByRole('button', { name: /Play Daily Over/i })).toBeEnabled({
    timeout: 20_000,
  });

  // Persist user prefs (Powerplay + Grounds) and mute state before starting
  await page.getByRole('button', { name: /Powerplay.*30s/i }).click();
  await page.getByRole('button', { name: /^Grounds$/i }).click();
  await page.getByRole('button', { name: /Mute stadium audio/i }).click();
  await expect(page.getByRole('button', { name: /Unmute stadium audio/i })).toBeVisible();

  await page.getByRole('button', { name: /Enter the Nets/i }).click();
  await expect(page.getByText('Ball 1 of 6')).toBeVisible();
  const clock = page.getByLabel('Shot clock timer');
  await expect(clock).toContainText(/\d+\.\ds/, { timeout: 4000 });

  // Pace & Topic controls are locked mid-over (P0-3)
  await expect(page.getByRole('button', { name: /Test Match.*15s/i })).toBeDisabled();

  // P0-3: Modal pauses clock initially, then hits 8s Pause Cap and shows "Pause Cap"
  await page.getByRole('button', { name: 'Career Stats' }).click();
  const t0 = await clock.textContent();
  await page.waitForTimeout(1200);
  const t1 = await clock.textContent();
  expect(t1).toBe(t0);

  await expect(page.getByText('Pause Cap')).toBeVisible({ timeout: 10_000 });
  await page.getByRole('button', { name: /Back to Crease/i }).click();

  // Unknown entity rejection -> no false fuzzy match and NO Report button (NOT_FOUND)
  const input = page.getByLabel('Cricket trivia answer');
  await input.fill('Xyzq Wraman NotReal');
  await page.getByRole('button', { name: /Play Shot/i }).click();
  await expect(page.getByText(/Not in our scorebook/i)).toBeVisible();
  await expect(page.getByRole('button', { name: /Think this counts\? Report/i })).toHaveCount(0);

  // Valid global entity missing from Grounds prompt -> DOES offer Report and accurately says local-only offline
  await input.fill('Virat Kohli');
  await page.getByRole('button', { name: /Play Shot/i }).click();
  const reportBtn = page.getByRole('button', { name: /Think this counts\? Report/i });
  await expect(reportBtn).toBeVisible();
  await reportBtn.click();
  await expect(page.getByRole('button', { name: /Saved locally only — not sent/i })).toBeVisible();

  // Leave ball 1 -> advance to Ball 2 -> reload -> verify Preferences + Endless Resume (P1-7 / P0-4)
  await page.getByRole('button', { name: /Leave/i }).click();
  await page.getByRole('button', { name: /Next Ball/i }).click();
  await expect(page.getByText('Ball 2 of 6')).toBeVisible();

  await page.reload();
  await expect(page.getByRole('button', { name: /Resume Endless Over \(1\/6\)/i })).toBeVisible({
    timeout: 20_000,
  });
  await expect(page.getByRole('button', { name: /Unmute stadium audio/i })).toBeVisible();

  // Resume Endless -> verify Ball 2, Party Room gated by Abandon dialog, Back button gated by Abandon dialog
  await page.getByRole('button', { name: /Resume Endless Over \(1\/6\)/i }).click();
  await expect(page.getByText('Ball 2 of 6')).toBeVisible();
  await expect(clock).toContainText(/\d+\.\ds/, { timeout: 4000 });

  await page.getByRole('button', { name: /Live Multiplayer Party Room/i }).click();
  await expect(page.getByText('Abandon this innings?')).toBeVisible();
  await page.getByRole('button', { name: /Keep Playing/i }).click();

  // Browser Back mid-over triggers Abandon confirm instead of leaving site (P1-7)
  await page.goBack();
  await expect(page.getByText('Abandon this innings?')).toBeVisible();
  await page.getByRole('button', { name: /Abandon Innings/i }).click();
  await expect(
    page.getByText('Client-side Wasm scorebook • Daily Archive & Live Party Rooms')
  ).toBeVisible();

  // Abandoned innings is recorded as Abandoned and excluded from Batting Avg / Overs Played (P0-4)
  await page.getByRole('button', { name: 'Career Stats' }).click();
  await expect(page.getByRole('button', { name: /^History \(1\)$/ })).toBeVisible();
  await page.getByRole('button', { name: /^History \(1\)$/ }).click();
  await expect(page.getByText('Abandoned').first()).toBeVisible();
  await page.getByRole('button', { name: /^Overview$/ }).click();
  const statsAfterAbandon = await page.evaluate(() =>
    JSON.parse(window.localStorage.getItem('sixer_stats_v2') || '{}')
  );
  expect(statsAfterAbandon.totalOversPlayed || 0).toBe(0);

  expect(consoleErrors).toEqual([]);
});

test('v2 DRS focus return, Free Hit clock reset, Scorecard share preview, Seed replay & Party/HTML checks', async ({
  page,
}) => {
  test.setTimeout(70_000);
  await page.goto('/');
  await expect(page.getByRole('button', { name: /Play Daily Over/i })).toBeEnabled({
    timeout: 20_000,
  });

  // Short/empty Party Room code stays inline with validation error & never opens phantom lobby (P1-5 / Phase 2 6-char)
  const joinInput = page.getByLabel('Join room code');
  await joinInput.fill('ZZZZ');
  await page.getByRole('button', { name: /^Join$/i }).click();
  await expect(page.getByRole('alert')).toContainText('6-character room code');
  await expect(page.getByText('Waiting for host')).toHaveCount(0);

  // Valid 6-char unknown code never opens phantom lobby (handles both local & Supabase CI modes)
  await joinInput.fill('ZZZZZZ');
  await page.getByRole('button', { name: /^Join$/i }).click();
  await expect(page.getByRole('dialog', { name: 'Live Party Room' })).toBeVisible();
  await expect(page.getByText('Waiting for host')).toHaveCount(0);
  const setupNotice = page.getByText('Supabase Realtime Is Not Configured');
  if ((await setupNotice.count()) === 0) {
    await expect(
      page.getByText(/not found|host is offline|timed out|interrupted/i)
    ).toBeVisible({ timeout: 10_000 });
    await expect(page.getByText('Waiting for host')).toHaveCount(0);
  }
  await page.getByRole('button', { name: 'Close multiplayer lobby' }).click();
  await expect(page.getByRole('dialog', { name: 'Live Party Room' })).toHaveCount(0);

  // Verify HTML markup in display name strips cleanly (<b>Tester</b> -> Tester)
  await page.evaluate(() => {
    window.localStorage.setItem('sixer_display_name', '<b>Tester</b>');
  });

  // Start Endless Test Match (15s) to reach <=5s urgency quickly, test DRS Free Hit reset & input focus
  await page.getByRole('button', { name: /Test Match.*15s/i }).click();
  await page.getByRole('button', { name: /Enter the Nets/i }).click();
  await expect(page.getByText('Ball 1 of 6')).toBeVisible();

  const clock = page.getByLabel('Shot clock timer');
  await expect(clock).toContainText(/\d+\.\ds/, { timeout: 4000 });
  // Wait for <= 5.0s urgency red state
  await expect(clock).toHaveClass(/border-\[#E11D48\]/, { timeout: 14_000 });

  await page.getByRole('button', { name: /DRS \(Max 4\)/i }).click();
  await page.getByRole('button', { name: /Free Hit \+10s \(Max 4\)/i }).click();
  await expect(page.getByText(/Max 4 runs on this ball/i)).toBeVisible();
  await page.getByRole('button', { name: /Confirm DRS/i }).click();

  // Timer resets urgency color (no longer E11D48 red) and focus returns cleanly to answer input
  await expect(clock).not.toHaveClass(/border-\[#E11D48\]/);
  await expect(page.getByLabel('Cricket trivia answer')).toBeFocused();

  // Finish over -> open Scorecard -> test Share Text preview + 1v1 URL + Replay Seed closes Scorecard first
  for (let b = 1; b <= 6; b++) {
    await expect(page.getByText(`Ball ${b} of 6`)).toBeVisible();
    await page.getByRole('button', { name: /Leave/i }).click();
    const actionBtn =
      b === 6
        ? page.getByRole('button', { name: /View Scorecard/i })
        : page.getByRole('button', { name: /Next Ball/i });
    await actionBtn.click();
  }

  await expect(page.getByText(/Seed #\d+/)).toBeVisible();
  await page.getByRole('button', { name: /Preview Share Text/i }).click();
  await expect(page.getByLabel('1v1 Challenge URL')).toBeVisible();

  await page.getByRole('button', { name: /Replay Seed/i }).click();
  // Scorecard closes before READY / Ball 1 starts
  await expect(page.getByRole('button', { name: /Preview Share Text/i })).toHaveCount(0);
  await expect(page.getByText('Ball 1 of 6')).toBeVisible();
});

test('v2 Mobile 390x844 full verification: zero scroll, >=44px tap targets, clean complete flow', async ({
  browser,
}) => {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
  });
  await mockExternalSupabase(context);
  const page = await context.newPage();
  const consoleErrors = [];
  page.on('console', (msg) => {
    if (msg.type() === 'error') consoleErrors.push(msg.text());
  });
  page.on('pageerror', (err) => consoleErrors.push(String(err)));

  await page.goto('/');
  await expect(page.getByRole('button', { name: /Play Daily Over/i })).toBeEnabled({
    timeout: 20_000,
  });

  // HomeScreen no horizontal overflow on 390px mobile
  const homeOverflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth
  );
  expect(homeOverflow).toBeLessThanOrEqual(1);

  await page.getByRole('button', { name: /Play Daily Over/i }).click();
  await expect(page.getByText('Ball 1 of 6')).toBeVisible();

  // Check zero vertical/horizontal overflow during active ball at 390x844
  const playOverflow = await page.evaluate(() => ({
    x: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    y: document.documentElement.scrollHeight - document.documentElement.clientHeight,
  }));
  expect(playOverflow.x).toBeLessThanOrEqual(1);
  expect(playOverflow.y).toBeLessThanOrEqual(2);

  // Verify interactive buttons have >= 43px tap targets (44px design target)
  const tapTargets = [
    page.getByRole('button', { name: 'Live Multiplayer Party Room' }),
    page.getByRole('button', { name: 'Career Stats' }),
    page.getByRole('button', { name: /Mute stadium audio/i }),
    page.getByRole('button', { name: 'How to play SIXER' }),
    page.getByRole('button', { name: /DRS \(Max 4\)/i }),
    page.getByRole('button', { name: /Leave/i }),
    page.getByRole('button', { name: /Play Shot/i }),
  ];
  for (const btn of tapTargets) {
    const box = await btn.boundingBox();
    expect(box).not.toBeNull();
    expect(box.height).toBeGreaterThanOrEqual(43.5);
  }

  // Question, clock, and input all fit in the 844px mobile viewport
  await expect(page.getByRole('heading', { level: 2 })).toBeInViewport();
  await expect(page.getByLabel('Shot clock timer')).toBeInViewport();
  await expect(page.getByLabel('Cricket trivia answer')).toBeInViewport();

  // Finish full 6-ball over on mobile without manual scrolling
  for (let b = 1; b <= 6; b++) {
    await expect(page.getByText(`Ball ${b} of 6`)).toBeVisible();
    await page.getByRole('button', { name: /Leave/i }).click();
    const nextBtn =
      b === 6
        ? page.getByRole('button', { name: /View Scorecard/i })
        : page.getByRole('button', { name: /Next Ball/i });
    await expect(nextBtn).toBeInViewport();
    await nextBtn.click();
  }

  await expect(page.getByRole('button', { name: /Preview Share Text/i })).toBeVisible();
  expect(consoleErrors).toEqual([]);
  await context.close();
});

test('Phase 2 restore validation: forged 99/36 Daily localStorage payload is rejected cleanly', async ({
  page,
}) => {
  const todayLocal = formatLocalDate(new Date());
  await page.addInitScript((dateKey) => {
    window.localStorage.setItem(
      `sixer_daily_v2_${dateKey}`,
      JSON.stringify({
        dateKey,
        completed: true,
        results: [
          {
            ballIndex: 0,
            questionId: 'q_forged_hack',
            runs: 99,
            entityId: 'forged_entity',
            canonicalName: 'Fake Star',
            reason: 'answered',
          },
        ],
      })
    );
  }, todayLocal);

  await page.goto('/');
  await expect(page.getByRole('button', { name: /Play Daily Over/i })).toBeEnabled({
    timeout: 20_000,
  });
  await page.getByRole('button', { name: /Play Daily Over/i }).click();
  await expect(page.getByText('0/36')).toBeVisible();
  await expect(page.getByText('99/36')).toHaveCount(0);
});
