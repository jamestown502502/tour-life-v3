// The four stage sizes (game/fame.ts), played by Autoplay on the GPU so no light or crowd row is
// dropped. Needs the e2e build served (npm run preview:e2e). node scripts/fame-shots.mjs <out dir>
import { chromium } from '@playwright/test';
const out = process.argv[2], city = process.argv[3] || 'tokyo';
const browser = await chromium.launch({ args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--enable-webgl'] });
// One at a time: four shows at once slow each other down until every one drops its lights.
for (const [id, fans] of [['bar', 0], ['club', 300], ['theater', 1200], ['festival', 4000]].filter(([n]) => !process.env.ONLY || process.env.ONLY.split(',').includes(n))) {
  const page = await browser.newPage({ viewport: { width: 720, height: 1280 } });
  page.on('pageerror', (e) => console.log('pageerror', id, e.message));
  await page.addInitScript(() => { localStorage.setItem('tourlife.seenHowToPlay', '1'); localStorage.setItem('tourlife.seenRhythmTutorial', '1'); });
  await page.goto('http://localhost:5193/');
  await page.waitForFunction(() => window.__game?.scene.getScenes(true).some((s) => s.scene.key === 'Title'), null, { timeout: 40000 });
  await page.evaluate(([fans, city]) => {
    const g = window.__game, S = window.__state;
    g.scene.getScenes(true).forEach((s) => s.sys.settings.key !== 'Transition' && g.scene.stop(s.sys.settings.key));
    S.newRun('golden-van-2026');
    S.data.band = { name: 'Paper Motel', genre: 'indie', whyTour: 'Nothing left to lose at home.', members: ['mira', 'phillip', 'jun', 'rowan'] };
    S.data.route = [{ cityId: city, visited: false }, { cityId: 'lisbon', visited: false }];
    S.data.stats.harmony = 85; S.data.accessibility.autoplay = true; S.data.accessibility.visualAssist = false;
    S.data.meta.fans = fans;
    g.scene.start('Rhythm', { cityId: city });
  }, [fans, city]);
  const label = () => { const s = window.__game.scene.getScene('Rhythm'); return s.children.list.flatMap((o) => o.list ? [o, ...o.list] : [o]).find((o) => o.getData?.('labelText')?.text === 'Play' || o.getData?.('labelText')?.text?.startsWith('Play')); };
  await page.waitForFunction(label, null, { timeout: 20000 }).catch(() => {});
  await page.evaluate((src) => { const b = eval(`(${src})`)(); if (b) { const r = b.getBounds(); window.__at = [r.centerX, r.centerY]; } }, label.toString());
  const at = await page.evaluate(() => window.__at); if (at) await page.mouse.click(at[0], at[1]);
  await page.waitForFunction(() => window.__game.scene.getScene('Rhythm').combo >= 20, null, { timeout: 45000 }).catch(() => console.log(id, 'combo not reached'));
  console.log(id, await page.evaluate(() => { const s = window.__game.scene.getScene('Rhythm'); return { fps: Math.round(window.__game.loop.actualFps), lite: s.stageIsLite, combo: s.combo, crowd: s.crowd }; }));
  await page.locator('canvas').first().screenshot({ path: `${out}/s-${id}.png` });
  await page.close();
}
await browser.close();
