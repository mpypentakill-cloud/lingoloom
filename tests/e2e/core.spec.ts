import { expect, test } from '@playwright/test';

test.describe('LingoLoom core paths (offline demo, no API key)', () => {
  test('home → library → interactive lesson → word lookup → complete', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    page.on('console', (msg) => {
      if (msg.type() === 'error') errors.push(msg.text());
    });

    await page.goto('/#/');
    await expect(page.locator('h1')).toContainText('Mia');
    await expect(page.locator('.home-hero')).toBeVisible();
    await expect(page.locator('.home-stats')).toBeVisible();

    // UI locale toggle works and persists.
    await page.locator('.locale-toggle').click();
    await expect(page.locator('.side-link').first()).toContainText('Home');
    await page.locator('.locale-toggle').click();
    await expect(page.locator('.side-link').first()).toContainText('首页');

    // Library filters.
    await page.goto('/#/library');
    await expect(page.locator('h1')).toContainText('难一点点');
    await page.getByRole('button', { name: /故事/ }).click();
    await expect(page.locator('.lib-card, .library-card, a[href*="#/library/"]').filter({ hasText: 'The Snowplough' }).first()).toBeVisible();
    await page.getByRole('button', { name: /全部 12/ }).click();

    // Open the A1 lesson.
    await page.goto('/#/library/en-windowsill-tomato');
    await expect(page.locator('h1')).toContainText('The Tomato on the Windowsill');
    await expect(page.locator('.player-page')).toBeVisible();

    // Subtitle modes.
    await page.getByRole('button', { name: '无字幕' }).click();
    await expect(page.locator('.player-page')).toContainText(/专注|听/);
    await page.getByRole('button', { name: '双语' }).click();

    // Click a word and get a contextual + dictionary panel.
    await page.getByRole('button', { name: 'tomato', exact: true }).first().click();
    await expect(page.locator('.player-page')).toContainText('这个词，在这句话里');
    await expect(page.locator('.player-page')).toContainText('dictionaryapi.dev');

    // Save the word to the chunk notebook.
    await page.getByRole('button', { name: '收藏到语块本：tomato' }).click();
    await expect(page.locator('.toast').last()).toContainText(/已|收藏/);

    // Complete the lesson and verify persistence.
    await page.getByRole('button', { name: '完成本课' }).click();
    await page.waitForTimeout(700);
    const saved = await page.evaluate(() => {
      const raw = localStorage.getItem('lingoloom-state-v1');
      const state = raw ? JSON.parse(raw).state : null;
      return {
        completed: state?.progress?.completedLessonIds ?? [],
        chunks: state?.chunks?.length ?? 0,
      };
    });
    expect(saved.completed).toContain('en-windowsill-tomato');
    expect(saved.chunks).toBeGreaterThan(8);

    expect(errors).toEqual([]);
  });

  test('demo roleplay: tune → 5 turns → corrections + tasks → recap', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    page.on('console', (msg) => {
      if (msg.type() === 'error') errors.push(msg.text());
    });

    await page.goto('/#/talk');
    await expect(page.locator('h1')).toContainText('一位母语者');
    await page.locator('.talk-card').first().click();
    await expect(page.locator('.modal')).toContainText('开始离线示范');
    await page.locator('.modal .btn--primary').last().click();
    await page.waitForURL('**/#/talk/session');
    await expect(page.locator('.session-msg--assistant')).toHaveCount(1);

    for (let turn = 0; turn < 5; turn += 1) {
      const starter = page.locator('.session-starter').first();
      if (!(await starter.count())) break;
      await starter.click();
      await page.locator('.session-send').click();
      await expect(page.locator('.session-msg--assistant')).toHaveCount(turn + 2);
      await page.waitForTimeout(550);
    }
    await expect(page.locator('.session-demo-end')).toBeVisible();
    await expect(page.locator('.mission-task--done')).toHaveCount(4);
    await expect(page.locator('.session-correction')).not.toHaveCount(0);

    await page.locator('.session-demo-end .btn--primary').click();
    await page.waitForURL('**/#/talk/recap', { timeout: 20_000 });
    await expect(page.locator('.recap-hero h1')).toContainText('这一场');
    await expect(page.locator('.recap-task--done')).toHaveCount(4);
    await expect(page.locator('.recap-correction').first()).toBeVisible();

    const saved = await page.evaluate(() => {
      const raw = localStorage.getItem('lingoloom-state-v1');
      const state = raw ? JSON.parse(raw).state : null;
      return {
        sessions: state?.sessions?.length ?? 0,
        last: state?.lastSession?.taskProgress?.length ?? 0,
        errors: state?.errors?.length ?? 0,
      };
    });
    expect(saved.sessions).toBeGreaterThanOrEqual(2);
    expect(saved.last).toBe(4);
    expect(saved.errors).toBeGreaterThanOrEqual(4);

    await page.screenshot({ path: 'docs/screenshots/desktop-recap.png' });
    expect(errors).toEqual([]);
  });

  test('review: reveal → grade → complete; error notebook add + master', async ({ page }) => {
    await page.goto('/#/review');
    await expect(page.locator('.review-flashcard__text')).toBeVisible();
    const text = await page.locator('.review-flashcard__text').innerText();
    expect(text.length).toBeGreaterThan(3);

    await page.locator('.review-reveal').click();
    await expect(page.locator('.review-flashcard__meaning')).toBeVisible();
    await page.locator('.review-grade--good').click();
    await expect(page.locator('.review-deck__count strong')).toContainText('2');

    for (let i = 0; i < 4; i += 1) {
      if (!(await page.locator('.review-reveal').count())) break;
      await page.locator('.review-reveal').click();
      await page.locator('.review-grade--good').click();
      await page.waitForTimeout(350);
    }
    await expect(page.locator('.review-done')).toContainText('ROUND COMPLETE');

    await page.getByRole('tab', { name: /错误语料本/ }).click();
    await expect(page.locator('.review-error')).toHaveCount(3);
    await page.getByRole('button', { name: /添加一条/ }).click();
    await page.locator('#err-wrong').fill('I very like it.');
    await page.locator('#err-correct').fill('I really like it.');
    await page.locator('#err-explain').fill('very 不能直接修饰动词；用 really 更自然。');
    await page.getByRole('button', { name: /收进语料本/ }).click();
    await expect(page.locator('.review-error')).toHaveCount(4);

    await page.locator('.review-error__master').first().click();
    await expect(page.locator('.review-error__master').first()).toContainText('已掌握');
    const saved = await page.evaluate(() => {
      const raw = localStorage.getItem('lingoloom-state-v1');
      return raw ? JSON.parse(raw).state : null;
    });
    expect(saved.errors.length).toBe(4);
    expect(saved.errors.some((entry: { mastered: boolean }) => entry.mastered)).toBe(true);
  });

  test('translation desk: offline phrasebook, examples, history and empty state', async ({ page }) => {
    await page.goto('/#/translate');
    await expect(page.locator('.tr-result__translation')).toContainText('麻烦结账');
    await page.getByRole('button', { name: "Is this seat taken?" }).first().click();
    await expect(page.locator('.tr-result__translation')).toContainText('这个位子有人吗');
    await expect(page.locator('.tr-result__eyebrow')).toContainText('离线短语库命中');

    await page.locator('#tr-input').fill('A sentence that is not in the phrasebook at all.');
    await page.getByRole('button', { name: /查离线短语库/ }).click();
    await expect(page.locator('.tr-empty')).toContainText('离线短语库暂时没有这一句');

    await page.locator('#tr-input').fill('Could we have the bill, please?');
    await page.getByRole('button', { name: /查离线短语库/ }).click();
    await expect(page.locator('.tr-result__translation')).toContainText('麻烦结账');
    await expect(page.locator('.tr-history__item')).toHaveCount(1);
    await page.getByRole('button', { name: /收藏这个表达/ }).click();
    await expect(page.locator('.toast').last()).toContainText('已收藏');
  });

  test('theme toggle, mobile layout and 404', async ({ page, browser }) => {
    await page.goto('/#/');
    await page.locator('button[aria-label="切换到夜间模式"]').click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
    await page.locator('button[aria-label="切换到日间模式"]').click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');

    const mobile = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    const m = await mobile.newPage();
    for (const route of ['/#/', '/#/talk', '/#/library', '/#/review', '/#/translate', '/#/offline', '/#/settings']) {
      await m.goto(route);
      await m.waitForTimeout(350);
      const width = await m.evaluate(() => ({ sw: document.documentElement.scrollWidth, iw: window.innerWidth }));
      expect(width.sw, `horizontal overflow on ${route}`).toBeLessThanOrEqual(width.iw + 1);
    }
    await m.goto('/#/');
    await expect(m.locator('.mobile-nav')).toBeVisible();
    await mobile.close();

    await page.goto('/#/not-a-page');
    await expect(page.locator('h1')).toContainText('还没写进剧本');
  });
});
