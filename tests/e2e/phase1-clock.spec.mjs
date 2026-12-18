import { expect, test } from '@playwright/test';
import { mockExternalSupabase } from './testHelpers.mjs';

test.beforeEach(async ({ context }) => {
  await mockExternalSupabase(context);
});

async function readClockSeconds(clockLocator) {
  const txt = (await clockLocator.textContent()) ?? '';
  const match = txt.match(/(\d+\.\d+)s/);
  return match ? parseFloat(match[1]) : null;
}

test('Phase 1-1 & 1-4 & 1-5: READY is off-clock with focus (<640px & desktop), starts on first keystroke, and modal pause leaks <0.2s', async ({
  browser,
}) => {
  const context = await browser.newContext({ viewport: { width: 500, height: 800 } });
  await mockExternalSupabase(context);
  const page = await context.newPage();

  await page.goto('/');
  await expect(page.getByRole('button', { name: /Enter the Nets/i })).toBeEnabled({
    timeout: 20_000,
  });

  // Switch to Powerplay (30s) and enter Endless Nets
  await page.getByRole('button', { name: /Powerplay.*30s/i }).click();
  await page.getByRole('button', { name: /Enter the Nets/i }).click();

  const clock = page.getByLabel('Shot clock timer');
  const promptHeading = page.getByRole('heading', { level: 2 });
  const input = page.getByLabel('Cricket trivia answer');

  // Prompt visible, READY badge displayed, and input already focused even on 500px width
  await expect(promptHeading).toBeVisible();
  await expect(clock).toContainText('READY');
  await expect(input).toBeFocused();

  // Wait 300ms inside 900ms READY beat -> still READY (off-clock)
  await page.waitForTimeout(300);
  await expect(clock).toContainText('READY');

  // Wait for READY beat to finish -> countdown begins near full 30.0s (>= 29.5s)
  await expect(clock).toContainText(/\d+\.\ds/, { timeout: 2500 });
  const firstTick = await readClockSeconds(clock);
  expect(firstTick).not.toBeNull();
  expect(firstTick).toBeGreaterThanOrEqual(29.4);

  // Measure modal pause-budget precision (<0.2s leak across open/hold/close)
  await page.getByRole('button', { name: 'Career Stats' }).click();
  const frozenAtOpen = await readClockSeconds(clock);
  expect(frozenAtOpen).not.toBeNull();
  await page.waitForTimeout(2200);
  const frozenAfterWait = await readClockSeconds(clock);
  expect(frozenAfterWait).toBe(frozenAtOpen);
  await page.getByRole('button', { name: /Back to Crease/i }).click();
  const afterClose = await readClockSeconds(clock);
  expect(frozenAtOpen - afterClose).toBeLessThan(0.2);

  // Advance to Ball 2 and verify first keystroke immediately starts clock from READY (~30.0s)
  await page.getByRole('button', { name: /Leave/i }).click();
  await page.getByRole('button', { name: /Next Ball/i }).click();
  await expect(page.getByText('Ball 2 of 6')).toBeVisible();
  await expect(clock).toContainText('READY');
  await expect(input).toBeFocused();
  await page.keyboard.type('a');
  await expect(clock).toContainText(/\d+\.\ds/);
  const keystrokeStartSec = await readClockSeconds(clock);
  expect(keystrokeStartSec).toBeGreaterThanOrEqual(29.6);

  await context.close();
});

test('Phase 1-2: DRS open and confirm pause cleanly under 8s budget and prevent low-clock expiry', async ({
  page,
}) => {
  test.setTimeout(50_000);
  await page.goto('/');
  await expect(page.getByRole('button', { name: /Enter the Nets/i })).toBeEnabled({
    timeout: 20_000,
  });

  // Use Test Match (15s) to reach ~1.8s remaining safely and prove DRS confirm protects the ball
  await page.getByRole('button', { name: /Test Match.*15s/i }).click();
  await page.getByRole('button', { name: /Enter the Nets/i }).click();

  const clock = page.getByLabel('Shot clock timer');
  await expect(clock).toContainText(/\d+\.\ds/, { timeout: 3000 });

  // Wait until clock drops below 2.5s remaining
  await page.waitForFunction(
    () => {
      const el = document.querySelector('[aria-label="Shot clock timer"]');
      const m = el?.textContent?.match(/(\d+\.\d+)s/);
      return m ? parseFloat(m[1]) <= 2.4 : false;
    },
    null,
    { timeout: 15_000 }
  );

  const drsBtn = page.getByRole('button', { name: /DRS \(Max 4\)/i });
  await expect(drsBtn).toHaveAttribute('aria-expanded', 'false');
  await drsBtn.click();
  await expect(drsBtn).toHaveAttribute('aria-expanded', 'true');
  const secAtDrsOpen = await readClockSeconds(clock);

  // Hold confirm drawer open for 3.2s (> remaining ~2.4s) -> must NOT expire or leak >= 0.2s
  await page.getByRole('button', { name: /Hint \(Max 4 runs\)/i }).click();
  await expect(page.getByText(/Max 4 runs on this ball/i)).toBeVisible();
  await page.waitForTimeout(3200);
  await expect(page.getByText('Ball 1 of 6')).toBeVisible();
  await expect(page.getByText(/Time Expired/i)).toHaveCount(0);
  const secDuringConfirm = await readClockSeconds(clock);
  expect(Math.abs(secAtDrsOpen - secDuringConfirm)).toBeLessThan(0.2);

  await page.getByRole('button', { name: /Confirm DRS/i }).click();
  await expect(page.getByText(/Third Umpire Hint:/i)).toBeVisible();
  await expect(page.getByLabel('Cricket trivia answer')).toBeFocused();
});

test('Phase 1-1b: Report pause shares single 8s per-ball budget (no infinite report-pause farming)', async ({
  page,
}) => {
  test.setTimeout(50_000);
  await page.goto('/');
  await expect(page.getByRole('button', { name: /Enter the Nets/i })).toBeEnabled({
    timeout: 20_000,
  });

  await page.getByRole('button', { name: /Powerplay.*30s/i }).click();
  await page.getByRole('button', { name: /^Grounds$/i }).click();
  await page.getByRole('button', { name: /Enter the Nets/i }).click();
  const clock = page.getByLabel('Shot clock timer');
  await expect(clock).toContainText(/\d+\.\ds/, { timeout: 3000 });

  // Spend ~6.2s of the 8s ball pause budget in Career Stats
  await page.getByRole('button', { name: 'Career Stats' }).click();
  await page.waitForTimeout(6200);
  await expect(page.getByText('Pause Cap')).toHaveCount(0);
  await page.getByRole('button', { name: /Back to Crease/i }).click();

  // Unknown gibberish (NOT_FOUND) must NOT offer the Report button
  const input = page.getByLabel('Cricket trivia answer');
  await input.fill('ZzzNotRealPlayerOne');
  await page.getByRole('button', { name: /Play Shot/i }).click();
  await expect(page.getByText(/Not in our scorebook/i)).toBeVisible();
  await expect(page.getByRole('button', { name: /Think this counts\? Report/i })).toHaveCount(0);

  // Valid global entity on wrong prompt (WRONG_FOR_PROMPT) DOES offer Report & uses shared 8s budget
  await input.fill('Virat Kohli');
  await page.getByRole('button', { name: /Play Shot/i }).click();
  const secBeforeReport1 = await readClockSeconds(clock);
  await page.getByRole('button', { name: /Think this counts\? Report/i }).click();
  await expect(page.getByRole('button', { name: /Saved locally only — not sent/i })).toBeVisible();
  await expect(page.getByRole('link', { name: /Open GitHub Issue/i })).toBeVisible();

  // Clock should hold steady (<0.2s leak) while remainder of 8s budget lasts
  await page.waitForTimeout(700);
  const secMidReport1 = await readClockSeconds(clock);
  expect(secBeforeReport1 - secMidReport1).toBeLessThan(0.2);

  // Within ~1.5s more, the shared 8s pause budget exhausts and Pause Cap appears
  await expect(page.getByText('Pause Cap')).toBeVisible({ timeout: 3000 });

  // Trigger second WRONG_FOR_PROMPT and click Report -> NO extra pause granted once budget exhausted
  await input.fill('MS Dhoni');
  await page.getByRole('button', { name: /Play Shot/i }).click();
  await page.getByRole('button', { name: /Think this counts\? Report/i }).click();
  const secAtReport2 = await readClockSeconds(clock);
  await page.waitForTimeout(1000);
  const secAfterReport2Wait = await readClockSeconds(clock);
  expect(secAtReport2 - secAfterReport2Wait).toBeGreaterThanOrEqual(0.75);
});

test('Phase 1-3: New Endless Over never starts ticking behind an open Scorecard', async ({
  page,
}) => {
  test.setTimeout(50_000);
  await page.goto('/');
  await expect(page.getByRole('button', { name: /Enter the Nets/i })).toBeEnabled({
    timeout: 20_000,
  });

  await page.getByRole('button', { name: /Powerplay.*30s/i }).click();
  await page.getByRole('button', { name: /Enter the Nets/i }).click();

  for (let b = 1; b <= 6; b++) {
    await expect(page.getByText(`Ball ${b} of 6`)).toBeVisible();
    await page.getByRole('button', { name: /Leave/i }).click();
    const nextBtn =
      b === 6
        ? page.getByRole('button', { name: /View Scorecard/i })
        : page.getByRole('button', { name: /Next Ball/i });
    await nextBtn.click();
  }

  await expect(page.getByRole('dialog')).toBeVisible();
  await page.getByRole('dialog').getByRole('button', { name: /New Endless Over/i }).click();

  // Wait for Scorecard dialog to be completely unmounted from the DOM
  await expect(page.getByRole('dialog')).toHaveCount(0);

  // Immediately after Scorecard closes, clock must still be READY or near full 30.0s (>= 29.6s)
  const clock = page.getByLabel('Shot clock timer');
  await expect(clock).toContainText(/READY|30\.0s|29\.\ds/);
  await expect(clock).toContainText(/\d+\.\ds/, { timeout: 2500 });
  const secAfterStart = await readClockSeconds(clock);
  expect(secAfterStart).toBeGreaterThanOrEqual(29.5);
});
