import { expect, test } from '@playwright/test';

test.describe('BYOK AI path through the gateway + mock provider', () => {
  test('test connection → AI translation → AI roleplay → coach + recap', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    page.on('console', (msg) => {
      if (msg.type() === 'error') errors.push(msg.text());
    });

    await page.goto('/#/settings');
    await page.getByRole('button', { name: /Custom endpoint/ }).first().click();
    await page.locator('#set-base-url').fill('http://127.0.0.1:8791/v1');
    await page.locator('#set-model').fill('mock-lingo');
    await page.getByRole('button', { name: '测试连接' }).click();
    await expect(page.locator('body')).toContainText('连接成功 · 模型回复：OK', { timeout: 15_000 });

    // AI translation
    await page.goto('/#/translate');
    await page.locator('#tr-input').fill('Could we have the bill, please?');
    await page.getByRole('button', { name: /翻译 · 顺便学会/ }).click();
    await expect(page.locator('.tr-result__translation')).toContainText('Could we have the bill, please?');
    await expect(page.locator('.tr-alt')).toHaveCount(2);
    await expect(page.locator('.tr-notes li')).toHaveCount(2);
    await expect(page.locator('.tr-chunk')).toHaveCount(1);
    await page.locator('.tr-chunk .btn').first().click();
    await expect(page.locator('.tr-chunk .btn').first()).toContainText('已收藏');

    // AI roleplay
    await page.goto('/#/talk');
    await expect(page.locator('.talk-head__status')).toContainText('AI 已接入');
    await page.locator('.talk-card').first().click();
    await expect(page.locator('.modal .btn--primary').last()).toContainText('开始对话');
    await page.locator('.modal .btn--primary').last().click();
    await page.waitForURL('**/#/talk/session');

    await page.locator('.session-composer__input').fill('Hi! I want order a flat white, please. Medium size.');
    await page.locator('.session-send').click();
    await expect(page.locator('.session-msg--assistant')).toHaveCount(2, { timeout: 20_000 });
    await expect(page.locator('.session-msg--assistant').nth(1)).toContainText('Lovely — one flat white, medium.');
    await expect(page.locator('.session-correction').first()).toContainText("I'd like to order", { timeout: 20_000 });
    await expect(page.locator('.mission-task--done')).toHaveCount(1);

    const afterTurn = await page.evaluate(() => {
      const raw = localStorage.getItem('lingoloom-state-v1');
      const state = raw ? JSON.parse(raw).state : null;
      return {
        chunks: state?.chunks?.length ?? 0,
        errors: state?.errors?.length ?? 0,
        tasks: state?.conversation?.taskProgress ?? [],
      };
    });
    expect(afterTurn.chunks).toBeGreaterThanOrEqual(9);
    expect(afterTurn.errors).toBeGreaterThanOrEqual(4);
    expect(afterTurn.tasks.length).toBeGreaterThanOrEqual(1);

    // End → AI coach summary → recap
    await page.locator('.session-head__right .btn--primary').click();
    await page.waitForURL('**/#/talk/recap', { timeout: 25_000 });
    await expect(page.locator('.recap-hero h1')).toContainText('你把点单这件事');
    await expect(page.locator('.recap-note')).toContainText('教练的话');
    await expect(page.locator('.recap-correction').first()).toBeVisible();
    await expect(page.locator('.recap-task--done')).toHaveCount(1);

    await page.screenshot({ path: 'docs/screenshots/desktop-recap-ai.png' });
    expect(errors).toEqual([]);
  });
});
