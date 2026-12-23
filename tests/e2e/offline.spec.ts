import { expect, test } from '@playwright/test';

test.describe('offline packs', () => {
  test('install the English pack, go offline, reload, and play a blob-backed lesson', async ({ page, context }) => {
    await page.goto('/#/offline');
    await expect(page.locator('h1')).toContainText('把语言装进口袋');
    await expect(page.getByRole('button', { name: /安装英语入门包/ })).toBeVisible();

    await page.getByRole('button', { name: /安装英语入门包/ }).click();
    await page.waitForFunction(
      () => {
        try {
          const state = JSON.parse(localStorage.getItem('lingoloom-state-v1') || '{}').state;
          return state?.installedPacks?.length > 0;
        } catch {
          return false;
        }
      },
      null,
      { timeout: 60_000 },
    );
    await expect(page.locator('body')).toContainText(/已安装|在口袋里/);

    const counts = await page.evaluate(async () => {
      const state = JSON.parse(localStorage.getItem('lingoloom-state-v1') || '{}').state;
      const blobs = await new Promise<number>((resolve) => {
        const request = indexedDB.open('lingoloom-offline');
        request.onsuccess = () => {
          const db = request.result;
          const tx = db.transaction('audio', 'readonly');
          const count = tx.objectStore('audio').count();
          count.onsuccess = () => resolve(count.result);
          count.onerror = () => resolve(-1);
        };
        request.onerror = () => resolve(-1);
      });
      return { packs: state?.installedPacks?.length ?? 0, audio: state?.installedPacks?.[0]?.audioCount ?? 0, blobs };
    });
    expect(counts.packs).toBe(1);
    expect(counts.audio).toBe(80);
    expect(counts.blobs).toBe(80);

    // Let the service worker take control, reload once online, then cut the network.
    await page.evaluate(() => navigator.serviceWorker?.ready.then(() => true));
    await page.waitForTimeout(700);
    await page.reload({ waitUntil: 'networkidle' });
    expect(await page.evaluate(() => Boolean(navigator.serviceWorker?.controller))).toBe(true);

    await context.setOffline(true);
    await page.reload({ waitUntil: 'domcontentloaded' });
    await expect(page.locator('.offline-banner')).toBeVisible();
    await expect(page.locator('h1')).toContainText('把语言装进口袋');

    await page.goto('/#/library', { waitUntil: 'domcontentloaded' });
    await expect(page.locator('h1')).toContainText('难一点点');
    await expect(page.locator('body')).toContainText('离线中');
    await expect(page.locator('a[href*="#/library/"]')).not.toHaveCount(0);

    await page.goto('/#/library/en-windowsill-tomato', { waitUntil: 'domcontentloaded' });
    await expect(page.locator('h1')).toContainText('The Tomato on the Windowsill');
    await expect(page.locator('.player-page')).toContainText('离线音频');
    await page.getByRole('button', { name: /播放|Play/ }).first().click();
    await page.waitForTimeout(1600);
    const audio = await page.evaluate(() => {
      const el = document.querySelector('audio');
      return el ? { src: el.src.slice(0, 24), readyState: el.readyState, paused: el.paused, time: el.currentTime } : null;
    });
    expect(audio?.src.startsWith('blob:')).toBe(true);
    expect(audio?.readyState).toBeGreaterThanOrEqual(2);
    expect(audio?.paused).toBe(false);
    expect(audio?.time).toBeGreaterThan(0);

    await context.setOffline(false);
  });
});
