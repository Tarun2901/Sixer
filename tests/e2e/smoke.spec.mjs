import { expect, test } from '@playwright/test';
import { mockExternalSupabase } from './testHelpers.mjs';

test.beforeEach(async ({ context }) => {
  await mockExternalSupabase(context);
});

function expectedTodayOverNumber() {
  const now = new Date();
  const todayUtc = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
  const epochUtc = Date.UTC(2026, 11, 1); // 2026-12-01 = Daily #1
  return Math.max(1, Math.floor((todayUtc - epochUtc) / 86_400_000) + 1);
}

test.describe('SIXER v3 Production Smoke Suite', () => {
  test('boots encrypted data in Wasm, renders accurate Daily #, Archive, Used chips, Vault/Log, PNG export, and Category Packs', async ({
    page,
  }) => {
    const consoleErrors = [];
    const pageErrors = [];
    let datStatus = 0;
    let wasmStatus = 0;

    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });
    page.on('pageerror', (err) => pageErrors.push(String(err)));
    page.on('response', (res) => {
      const url = res.url();
      if (/\/data\/sixer(\.[0-9a-f]+)?\.dat$/.test(url)) datStatus = res.status();
      if (url.includes('sixer_engine') && url.endsWith('.wasm')) wasmStatus = res.status();
    });

    await page.goto('/');

    // Pointer #2: Daily # matches computed calendar day cleanly
    const expectedOver = expectedTodayOverNumber();
    await expect(page.getByText(`01 / Daily #${expectedOver}`)).toBeVisible();

    const playDailyBtn = page.getByRole('button', { name: /Play Daily Over|Resume Daily Over|View Today/i });
    await expect(playDailyBtn).toBeEnabled({ timeout: 15_000 });
    expect(datStatus).toBe(200);
    expect(wasmStatus).toBe(200);

    // Pointer #4: Open Past Daily Archive and start Daily #7 (2026-12-07)
    await page.getByRole('button', { name: /Past Daily Archive/i }).click();
    await expect(page.getByText('Daily Over Archive')).toBeVisible();

    const daily7Row = page.locator('div').filter({ hasText: '2026-12-07' }).filter({ has: page.getByRole('button', { name: /^Play$/i }) }).last();
    await daily7Row.getByRole('button', { name: /^Play$/i }).click();

    await expect(page.getByText(/Practice Archive/i)).toBeVisible();

    // Pointer #3: Unknown string gives NOT_FOUND without Report; WRONG_FOR_PROMPT offers Report; "Sharma" surfaces AMBIGUOUS quick-pick pills
    const input = page.getByLabel('Cricket trivia answer');
    await input.fill('Zzz Wrong Cricketer');
    await page.getByRole('button', { name: /Play Shot/i }).click();
    await expect(page.getByText(/Not in our scorebook yet/i)).toBeVisible();
    await expect(page.getByRole('button', { name: /Think this counts\? Report/i })).toHaveCount(0);

    await input.fill('Wankhede Stadium');
    await page.getByRole('button', { name: /Play Shot/i }).click();
    await expect(page.getByRole('button', { name: /Think this counts\? Report/i })).toBeVisible();
    await page.getByRole('button', { name: /Think this counts\? Report/i }).click();
    await expect(page.getByRole('button', { name: /Saved locally only — not sent/i })).toBeVisible();

    // P1-5: Typing full replacement text sequentially after feedback stays intact (no remount stall)
    await input.click();
    await input.fill('');
    await input.pressSequentially('Sharma', { delay: 15 });
    await expect(input).toHaveValue('Sharma');
    await page.getByRole('button', { name: /Play Shot/i }).click();
    await expect(page.getByText(/Pick full name:/i)).toBeVisible();
    await page.getByRole('button', { name: /Rohit Sharma/i }).click();

    // Verify Ball 1 resolves cleanly and Ball 2 shows "Used:" chip
    await page.getByRole('button', { name: /Next Ball/i }).click();
    await expect(page.getByText('Ball 2 of 6')).toBeVisible();
    await expect(page.getByText('Used:')).toBeVisible();
    await expect(page.getByText('Rohit Sharma').first()).toBeVisible();

    // P1-6: DRS opens cost preview before committing & marks DRS • Max 4 on reveal + scorecard
    await page.getByRole('button', { name: /DRS \(Max 4\)/i }).click();
    await expect(page.getByRole('button', { name: /Hint \(Max 4 runs\)/i })).toBeVisible();
    await page.getByRole('button', { name: /Hint \(Max 4 runs\)/i }).click();
    await expect(page.getByText(/Max 4 runs on this ball/i)).toBeVisible();
    await page.getByRole('button', { name: /Confirm DRS/i }).click();
    await expect(page.getByText(/Third Umpire Hint:/i)).toBeVisible();

    // Finish remaining 5 balls via Leave cleanly
    for (let i = 1; i < 6; i += 1) {
      await page.getByRole('button', { name: /Leave/i }).click();
      if (i === 1) {
        await expect(page.getByText(/DRS • Max 4/i)).toBeVisible();
      }
      const nextBtn = page.getByRole('button', { name: i < 5 ? /Next Ball/i : /View Scorecard/i });
      await nextBtn.click();
    }

    // Pointer #9: Scorecard opens -> Archive badge + DRS badge visible + Save PNG downloads cleanly
    await expect(page.getByText(/Practice Mode • Streak Safe/i)).toBeVisible();
    await expect(page.getByText(/DRS • Max 4/i)).toBeVisible();
    const [download] = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('button', { name: /Save PNG/i }).click(),
    ]);
    expect(download.suggestedFilename()).toMatch(/^sixer-daily-.*\.png$/);

    // Pointer #8: Check Match Log persisted in Career Stats & Archive preserved Streak = 0
    await page.getByRole('button', { name: /Close scorecard/i }).click();
    await page.getByRole('button', { name: /Career Stats/i }).click();
    await expect(page.getByRole('button', { name: /6s Vault/i })).toBeVisible();
    await page.getByRole('button', { name: /6s Vault/i }).click();
    await page.getByRole('button', { name: /History \(1\)/i }).click();
    await expect(page.getByText(/Daily #7 \(Archive\)/i)).toBeVisible();
    await page.getByRole('button', { name: /Close career stats/i }).click();

    await page.getByRole('button', { name: /Back to Match Pavilion/i }).click();
    await expect(page.getByText('Daily Streak: 0')).toBeVisible();

    // Pointer #6 & P0-3: Endless Nets Category Pack filter works ("Coaches") and Pace/Pack lock mid-over + Abandon confirm
    await page.getByRole('group', { name: 'Choose category pack' }).getByRole('button', { name: 'Coaches' }).click();
    await page.getByRole('button', { name: /Enter the Nets/i }).click();
    await expect(page.getByText('Ball 1 of 6')).toBeVisible();
    await expect(page.locator('main').getByText('Coaches', { exact: true })).toBeVisible();
    await expect(
      page.getByRole('group', { name: 'Endless Nets difficulty' }).getByRole('button', { name: /Test/i })
    ).toBeDisabled();
    await page.getByRole('button', { name: /Back to Match Pavilion/i }).click();
    await expect(page.getByText(/Abandon this innings\?/i)).toBeVisible();
    await page.getByRole('button', { name: /Keep Playing/i }).click();

    // Verify seeded 1v1 challenge link with category filter loads directly into matching category
    const challengePayload = Buffer.from(
      JSON.stringify({ seed: 123456, diff: 'hard', cat: 'Coaches', rivalScore: 12, rivalBalls: [2, 2, 2, 2, 2, 2] })
    ).toString('base64url');
    await page.goto(`/?challenge=${challengePayload}`);
    await expect(page.getByText(/VS RIVAL/i)).toBeVisible({ timeout: 15_000 });
    await expect(page.locator('main').getByText('Coaches', { exact: true })).toBeVisible();

    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

  test('390x844 mobile viewport fits live ball, reveal, and archive tabs cleanly without scroll', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/');
    await expect(page.getByRole('button', { name: /Past Daily Archive/i })).toBeEnabled({ timeout: 15_000 });

    // Check Archive tabs don't wrap onto 2 lines at 390px
    await page.getByRole('button', { name: /Past Daily Archive/i }).click();
    await expect(page.getByText('Daily Over Archive')).toBeVisible();
    await expect(page.getByRole('button', { name: /^Done \(/i })).toBeVisible();
    const tabRects = await page
      .locator('[role="dialog"] button')
      .filter({ hasText: /All \(|Unplayed \(|Done \(/ })
      .evaluateAll((els) => els.map((e) => Math.round(e.getBoundingClientRect().height)));
    expect(tabRects.length).toBe(3);
    for (const h of tabRects) {
      expect(h).toBeLessThanOrEqual(36);
    }
    await page.getByRole('button', { name: /Close/i }).first().click();

    // Scroll down Home and start Endless Nets -> auto-scrolls to top and fits within 844px
    await page.evaluate(() => window.scrollTo(0, 600));
    await page.getByRole('button', { name: /Enter the Nets/i }).click();
    await expect(page.getByText('Ball 1 of 6')).toBeVisible();

    const playMetrics = await page.evaluate(() => ({
      scrollY: window.scrollY,
      scrollHeight: document.documentElement.scrollHeight,
      clientHeight: document.documentElement.clientHeight,
      scrollWidth: document.documentElement.scrollWidth,
      clientWidth: document.documentElement.clientWidth,
    }));
    expect(playMetrics.scrollY).toBe(0);
    expect(playMetrics.scrollHeight).toBeLessThanOrEqual(playMetrics.clientHeight + 2);
    expect(playMetrics.scrollWidth).toBeLessThanOrEqual(playMetrics.clientWidth);

    const input = page.getByLabel('Cricket trivia answer');
    await expect(input).toBeInViewport();
    const placeholderFit = await input.evaluate((el) => el.scrollWidth <= el.clientWidth + 2);
    expect(placeholderFit).toBe(true);

    // Leave ball -> reveal card + Next Ball button both stay completely in viewport without manual scroll
    await page.getByRole('button', { name: /Leave/i }).click();
    const nextBtn = page.getByRole('button', { name: /Next Ball/i });
    await expect(nextBtn).toBeVisible();
    await expect(nextBtn).toBeInViewport();
  });
});
