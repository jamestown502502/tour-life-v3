// Headphones disconnecting mid-show must pause it (2026-12-04), and four fingers must all register.
import { test, expect } from './fixtures';
import { bootGame, skipFirstTimeOnboarding, waitForActiveScene } from './helpers';

test('an audio output change pauses the show, and there is a pointer per lane', async ({ page }) => {
  test.setTimeout(240000);   // boot alone can pass 90 s on a busy machine
  await skipFirstTimeOnboarding(page);
  await bootGame(page);
  await waitForActiveScene(page, 'Title', 20000);
  await page.evaluate(() => (window as any).__game.scene.stop('Title'));
  await page.evaluate(() => (window as any).__game.scene.start('Rhythm', { cityId: 'lisbon' }));
  await waitForActiveScene(page, 'Rhythm', 20000);
  const pointers = await page.evaluate(() => (window as any).__game.input.pointers.length);
  expect(pointers, 'mouse plus at least four touches').toBeGreaterThanOrEqual(5);
  await page.evaluate(() => navigator.mediaDevices.dispatchEvent(new Event('devicechange')));
  await waitForActiveScene(page, 'Settings', 10000);
});
