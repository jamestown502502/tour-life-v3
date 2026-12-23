// From Van to Main Stage (2026-12-23) on the real build: the stage grows with the band's fans, the
// results screen says so, and the garage opens after a finished tour and sells real things.
import { test, expect, type Page } from './fixtures';
import { bootGame, skipFirstTimeOnboarding, waitForActiveScene, startScene, pressPlay, waitForCondition, clickButtonByLabel } from './helpers';

const HIT_LINE_Y = 980;
const shot = (page: Page, name: string) => (process.env.FAME_SHOTS ? page.screenshot({ path: `${process.env.FAME_SHOTS}/${name}.png` }) : Promise.resolve());

async function seed(page: Page, meta: object) {
  await bootGame(page);
  await waitForActiveScene(page, 'Title', 20000);
  await page.evaluate((m) => {
    const g: any = (window as any).__game;
    g.scene.getScenes(true).forEach((s: any) => s.sys.settings.key !== 'Transition' && g.scene.stop(s.sys.settings.key));
    const S: any = (window as any).__state;
    S.newRun('fame-e2e');
    S.data.band = { name: 'The Testbeds', genre: 'indie', whyTour: 'because CI said so', members: ['mira', 'phillip', 'jun', 'rowan'] };
    S.data.route = [{ cityId: 'tokyo', visited: false }, { cityId: 'lisbon', visited: false }];
    S.data.currentCityIndex = 0;
    S.data.flags.push('onboard_hub_seen');
    S.data.accessibility.autoplay = true;
    S.data.meta = { ...S.data.meta, ...m };
  }, meta);
}

test.beforeEach(async ({ page }) => { await skipFirstTimeOnboarding(page); });

for (const [id, fans, rows] of [['bar', 0, 0], ['club', 300, 1], ['theater', 1200, 2], ['festival', 4000, 6]] as const) {
  test(`the ${id} stage: its crowd, and nothing new where notes are judged`, async ({ page }) => {
    test.setTimeout(150000);
    await seed(page, { fans });
    await startScene(page, 'Rhythm', { cityId: 'tokyo' });
    await waitForActiveScene(page, 'Rhythm', 15000);
    await pressPlay(page, 45000);
    expect(await waitForCondition(page, () => !!(window as any).__game.scene.getScene('Rhythm').songStarted, 60000)).toBe(true);
    await waitForCondition(page, () => (window as any).__game.scene.getScene('Rhythm').notes.filter((n: any) => n.judged).length >= 4, 30000);
    const r = await page.evaluate((hit) => {
      const s: any = (window as any).__game.scene.getScene('Rhythm');
      s.crowd = 100; s.updateCrowdFigures();
      const low = s.tierStage.rows.map((o: any) => ({ top: o.getBounds().top, up: o.getData('up') }));
      const behind = s.children.list.filter((o: any) => ['stageTop', 'stageBanner', 'stageCloth', 'tierBeam'].includes(o.name));
      const minNote = Math.min(...s.notes.filter((n: any) => n.sprite?.active).map((n: any) => n.sprite.depth), 10);
      return { tier: s.tier.id, rows: low.length, clear: low.every((x: any) => x.top > hit + 20), up: low.every((x: any) => x.up), behind: behind.every((o: any) => o.depth < minNote) };
    }, HIT_LINE_Y);
    expect(r).toEqual({ tier: id, rows, clear: true, up: true, behind: true });
    await page.waitForTimeout(400);
    await shot(page, `stage-${id}`);
  });
}

test('a show adds fans, says so, and opens the Club', async ({ page }) => {
  test.setTimeout(120000);
  await seed(page, { fans: 280 });
  await startScene(page, 'Rhythm', { cityId: 'tokyo' });
  await waitForActiveScene(page, 'Rhythm', 15000);
  await pressPlay(page, 45000);
  expect(await waitForCondition(page, () => !!(window as any).__game.scene.getScene('Rhythm').songStarted, 60000)).toBe(true);
  await page.evaluate(() => (window as any).__game.scene.getScene('Rhythm').finish());
  await waitForActiveScene(page, 'Results', 20000);
  const said = await waitForCondition(page, () => /CLUB UNLOCKED/.test((window as any).__game.scene.getScene('Results').children.getByName('fansLine')?.text ?? ''), 8000);
  expect(said).toBe(true);
  const fans = await page.evaluate(() => (window as any).__state.data.meta.fans);
  expect(fans).toBeGreaterThan(300);
  await page.waitForTimeout(1800);
  await shot(page, 'results');
  // kept in the profile, so a reload still has them
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('tourlife.profile')!).meta.fans)).toBe(fans);
});

test('the garage: closed before a first tour, then buys gear once and keeps it', async ({ page }) => {
  test.setTimeout(90000);
  await seed(page, { completedRuns: 0 });
  await startScene(page, 'Title');
  await page.waitForTimeout(500);
  const labels = () => page.evaluate(() => (window as any).__game.scene.getScene('Title').children.list.map((o: any) => o.getData?.('labelText')?.text).filter(Boolean));
  expect(await labels()).not.toContain('Garage');
  await seed(page, { completedRuns: 1, chaptersSeen: [1, 2], fans: 640, fundBanked: 620, unlockedDecor: ['vintage_poster', 'string_lights'] });
  await startScene(page, 'Title');
  await page.waitForTimeout(500);
  await shot(page, 'title');
  await clickButtonByLabel(page, 'Title', 'Garage');
  await waitForActiveScene(page, 'Garage', 15000);
  await page.waitForTimeout(600);
  await shot(page, 'garage');
  await clickButtonByLabel(page, 'Garage', '$250');
  await page.waitForTimeout(300);
  expect(await page.evaluate(() => { const m = (window as any).__state.data.meta; return [m.gear, JSON.parse(localStorage.getItem('tourlife.profile')!).meta.gear]; })).toEqual([['paint'], ['paint']]);
  await clickButtonByLabel(page, 'Garage', '$600');   // $370 left: not enough
  expect(await page.evaluate(() => (window as any).__state.data.meta.gear)).toEqual(['paint']);
  await shot(page, 'garage-paint');
  await clickButtonByLabel(page, 'Garage', 'Back');
  await waitForActiveScene(page, 'Title', 15000);
});

test('the bus wall shows every piece of décor, clear of the text and buttons', async ({ page }) => {
  test.setTimeout(60000);
  const all = ['vintage_poster', 'string_lights', 'polaroid_wall', 'shared_playlist', 'pressed_flowers', 'city_postcards', 'hand-me-down_rug', 'tour_patches', 'mismatched_mugs', 'window_charms'];
  await seed(page, { completedRuns: 10, unlockedDecor: all, gear: ['bunks'], fans: 5000 });
  await page.evaluate(() => { (window as any).__state.data.ledger = [1, 2, 3].map((i) => ({ cityId: 'tokyo', label: `Decision ${i}`, funds: i })); });
  await startScene(page, 'Hub');
  await waitForActiveScene(page, 'Hub', 15000);
  await page.waitForTimeout(900);
  await shot(page, 'hub');
  const hits = await page.evaluate(() => {
    const s: any = (window as any).__game.scene.getScene('Hub');
    const decor = s.children.list.filter((o: any) => o.name?.startsWith('decor_'));
    const others = s.children.list.filter((o: any) => (o.type === 'Text' || o.type === 'Container') && o.visible);
    const out: string[] = [];
    for (const d of decor) for (const o of others) {
      const a = d.getBounds(), b = o.getBounds();
      if (a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom) out.push(`${d.name} over ${o.text ?? o.getData?.('labelText')?.text}`);
    }
    return { n: decor.length, out };
  });
  expect(hits).toEqual({ n: 10, out: [] });
});

test('the scrapbook leads to the garage and back to the same scrapbook', async ({ page }) => {
  test.setTimeout(60000);
  await seed(page, { completedRuns: 2, chaptersSeen: [1, 2], fans: 1300, fundBanked: 1100 });
  await page.evaluate(() => (window as any).__state.setProgress({ screen: 'scrapbook' }));
  await startScene(page, 'Scrapbook', { endingId: 'live_album', tags: ['Electric'] });
  await waitForActiveScene(page, 'Scrapbook', 15000);
  await page.waitForTimeout(600);
  await shot(page, 'scrapbook');
  await clickButtonByLabel(page, 'Scrapbook', 'The garage: $1100');
  await waitForActiveScene(page, 'Garage', 15000);
  await clickButtonByLabel(page, 'Garage', 'Back');
  await waitForActiveScene(page, 'Scrapbook', 15000);
  expect(await page.evaluate(() => (window as any).__game.scene.getScene('Scrapbook').endingId)).toBe('live_album');
});
