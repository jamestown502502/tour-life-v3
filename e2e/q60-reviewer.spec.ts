// Reviewer questions, 2026-12-03: the end-to-end answers on the real build.
//  Q20/Q1  an in-page bot that plays on the CHART clock (the audio-driven clock) at 100/50/0%
//  Q3      pause -> Resume: the chart stands still, a 3-2-1 count-in, no notes lost
//  Q2      a K hold survives D taps (keyboard); a finger's hold survives another finger (touch)
//  Q19     under 35 fps the moving lights go
//  Q7      a touch drag at 390x844 moves the chip and never scrolls the page
//  Q17     Save tour as image hands a 900 px PNG to the share sheet where there is one
import { test, expect, type Page } from './fixtures';
import { bootGame, skipFirstTimeOnboarding, waitForActiveScene, waitForCondition, pressPlay, clickButtonByLabel, canvasClick, LOGICAL_W, LOGICAL_H } from './helpers';

async function setup(page: Page): Promise<void> {
  await skipFirstTimeOnboarding(page);
  await page.addInitScript(() => {
    for (const k of ['seenRhythmTutorial', 'seenHoldHint', 'seenCueHint']) localStorage.setItem(`tourlife.${k}`, '1');
  });
  await bootGame(page);
  await waitForActiveScene(page, 'Title', 30000);
  await page.evaluate(() => {
    const S = (window as any).__state;
    S.newRun('q60-seed');
    S.data.band = { name: 'Copper Atlas', genre: 'indie_rock', whyTour: 'q60', members: ['mira', 'phillip', 'jun', 'rowan'] };
    S.data.route = ['lisbon', 'tokyo'].map((cityId) => ({ cityId, visited: false, weather: 'clear' }));
    S.addFlag('onboard_hub_seen');
  });
}

async function startShow(page: Page, autoplay: boolean): Promise<void> {
  await page.evaluate((auto) => {
    const g: any = (window as any).__game;
    (window as any).__state.data.accessibility.autoplay = auto;
    g.scene.getScenes(true).forEach((s: any) => { if (s.scene.key !== 'Transition') g.scene.stop(s.scene.key); });
    g.scene.start('Rhythm', { cityId: 'lisbon' });
  }, autoplay);
  await waitForActiveScene(page, 'Rhythm', 15000);
  await pressPlay(page, 45000);
}

/** Keeps only the first `seconds` of the chart (after the first note) so a show ends quickly. */
async function truncateChart(page: Page, seconds: number): Promise<number> {
  return page.evaluate((sec) => {
    const r: any = (window as any).__game.scene.getScene('Rhythm');
    const first = Math.min(...r.notes.map((n: any) => n.note.t));
    r.notes = r.notes.filter((n: any) => n.note.t <= first + sec);
    r.cues = [];
    return r.notes.length;
  }, seconds);
}

for (const pct of [100, 50, 0]) {
  test(`Q20 rhythm bot on the chart clock at ${pct}%: Results agree with what it played, no NaN${pct === 50 ? ' @nightly' : ''}`, async ({ page }) => {
    test.setTimeout(120000);
    await setup(page);
    await startShow(page, false);
    await truncateChart(page, 8);
    const kept = await page.evaluate((p) => {
      const r: any = (window as any).__game.scene.getScene('Rhythm');
      const bot = { decided: new Set(), attempts: 0, landed: 0, skipped: 0, unreachable: 0, i: 0,
        pre: r.judgements.length, preMiss: r.judgements.filter((j: string) => j === 'miss').length };
      (window as any).__bot = bot;
      // Notes the show judged before this hook existed are in `pre`, not the bot's to count.
      for (const ns of r.notes) if (ns.judged || ns.holding) bot.decided.add(ns);
      r.events.on('postupdate', () => {
        if (!r.songStarted || r.finished || r.countInStartedAt) return;
        const w = r.windows(), now = r.chartNow;
        for (const ns of r.notes) {
          if (bot.decided.has(ns)) continue;
          if (ns.judged || ns.holding) { bot.decided.add(ns); bot.unreachable++; continue; }
          const hit = r.hitMsFor(ns.note.t);
          if (now < hit - w.perfect / 2) continue;
          bot.decided.add(ns);
          const idx = bot.i++;
          if (Math.floor(((idx + 1) * p) / 100) === Math.floor((idx * p) / 100)) { bot.skipped++; continue; }
          if (now - hit > w.ok * 0.9) { bot.unreachable++; continue; }   // a slow frame jumped past it
          bot.attempts++;
          r.attemptHit(ns.note.l, 'bot');
          if (ns.judged || ns.holding) bot.landed++;
        }
      });
      return r.notes.filter((n: any) => !n.judged && !n.holding).length;
    }, pct);
    expect(await waitForCondition(page, () => (window as any).__game.scene.getScene('Rhythm').finished === true, 60000)).toBe(true);
    const out = await page.evaluate(() => {
      const r: any = (window as any).__game.scene.getScene('Rhythm');
      const b = (window as any).__bot;
      return {
        total: r.judgements.length - b.pre, misses: r.judgements.filter((j: string) => j === 'miss').length - b.preMiss,
        attempts: b.attempts, landed: b.landed, skipped: b.skipped, unreachable: b.unreachable,
      };
    });
    expect(out.total).toBe(kept);
    expect(out.landed, 'every in-window bot press is judged on the same clock it was timed on').toBe(out.attempts);
    expect(out.misses).toBe(out.skipped + out.unreachable);
    if (pct === 0) expect(out.misses).toBe(kept);
    if (pct === 100) expect(out.skipped).toBe(0);
    await waitForActiveScene(page, 'Results', 20000);
    const texts = await page.evaluate(() => {
      const t: string[] = [];
      const walk = (l: any[]) => { for (const o of l) { if (o.type === 'Text') t.push(String(o.text)); if (o.list) walk(o.list); } };
      walk((window as any).__game.scene.getScene('Results').children.list);
      return t.join(' | ');
    });
    expect(texts).not.toMatch(/NaN|undefined|Infinity/);
  });
}

test('Q3 pause and resume: the chart stands still, counts in 3-2-1, and no note is lost', async ({ page }) => {
  test.setTimeout(120000);
  await setup(page);
  await startShow(page, true);
  await page.waitForTimeout(2500);
  await page.evaluate(() => {
    Object.defineProperty(document, 'hidden', { value: true, configurable: true });
    document.dispatchEvent(new Event('visibilitychange'));
    Object.defineProperty(document, 'hidden', { value: false, configurable: true });
    document.dispatchEvent(new Event('visibilitychange'));
  });
  expect(await waitForCondition(page, () => (window as any).__game.scene.isActive('Settings'), 8000)).toBe(true);
  const before = await page.evaluate(() => {
    const r: any = (window as any).__game.scene.getScene('Rhythm');
    return { now: r.chartNow, misses: r.judgements.filter((j: string) => j === 'miss').length };
  });
  await page.waitForTimeout(4000);   // a long pause: the old chart jumped this far and missed everything in it
  await clickButtonByLabel(page, 'Settings', 'Resume game');
  expect(await waitForCondition(page, () => {
    const r: any = (window as any).__game.scene.getScene('Rhythm');
    return !!r.countInStartedAt && !!r.children.getByName('countIn');
  }, 5000), 'Resume shows the count-in').toBe(true);
  const during = await page.evaluate(() => (window as any).__game.scene.getScene('Rhythm').chartNow);
  expect(during - before.now, 'the chart did not move while paused').toBeLessThan(600);
  expect(await waitForCondition(page, () => !(window as any).__game.scene.getScene('Rhythm').countInStartedAt, 10000)).toBe(true);
  await page.waitForTimeout(1500);
  const after = await page.evaluate(() => {
    const r: any = (window as any).__game.scene.getScene('Rhythm');
    return { now: r.chartNow, misses: r.judgements.filter((j: string) => j === 'miss').length };
  });
  expect(after.now, 'the chart is moving again').toBeGreaterThan(during);
  expect(after.misses, 'autoplay loses nothing across the pause').toBe(before.misses);
});

/** Picks a hold note well ahead, lengthens it to 6 s so input latency cannot end it early. */
async function armLongHold(page: Page): Promise<number> {
  return page.evaluate(() => {
    const r: any = (window as any).__game.scene.getScene('Rhythm');
    const ahead = r.notes.filter((n: any) => n.note.type === 'hold' && !n.sprite && r.hitMsFor(n.note.t) > r.chartNow + 2500)
      .sort((a: any, b: any) => a.note.t - b.note.t)[0];
    if (!ahead) return -1;
    ahead.note.dur = 6;
    const a = (window as any).__state.data.accessibility;
    a.rhythmMode = 'relaxed'; a.wiggleRoom = true;
    // Bring it to 3 s from now (notes before it pass as misses, which nothing here checks).
    r.startTime -= r.hitMsFor(ahead.note.t) - (r.chartNow + 3000);
    (window as any).__hold = ahead;
    return ahead.note.l;
  });
}
const holdState = (page: Page) => page.evaluate(() => {
  const r: any = (window as any).__game.scene.getScene('Rhythm');
  const h = (window as any).__hold;
  return { holding: !!h.holding, judged: !!h.judged, dropped: r.progress.holdsDropped };
});

test('Q2 keyboard: a held lane key keeps its hold while another lane key is tapped', async ({ page }) => {
  test.setTimeout(120000);
  await setup(page);
  await startShow(page, false);
  const lane = await armLongHold(page);
  expect(lane).toBeGreaterThanOrEqual(0);
  const key = ['d', 'f', 'j', 'k'][lane], other = lane === 0 ? 'k' : 'd';
  await page.keyboard.down(key);   // held before the note arrives: the armed-hold path starts it
  expect(await waitForCondition(page, () => !!(window as any).__hold.holding, 15000)).toBe(true);
  await page.keyboard.press(other);
  await page.keyboard.press(other);
  const mid = await holdState(page);
  expect(mid.holding, `tapping ${other} must not end the ${key} hold`).toBe(true);
  expect(mid.dropped).toBe(0);
  await page.keyboard.up(key);
  expect((await holdState(page)).judged, 'releasing its own key ends it').toBe(true);
});

test('Q2 touch: one finger holds, a second taps and lifts; the hold ends only when its own finger lifts @nightly', async ({ page, browserName }) => {
  test.skip(browserName !== 'chromium', 'multi-touch is driven through Chromium DevTools touch events');
  test.setTimeout(120000);
  await setup(page);
  await startShow(page, false);
  const lane = await armLongHold(page);
  expect(lane).toBeGreaterThanOrEqual(0);
  const box = (await page.locator('canvas').first().boundingBox())!;
  const at = (lx: number, ly: number) => ({ x: box.x + (lx / LOGICAL_W) * box.width, y: box.y + (ly / LOGICAL_H) * box.height });
  const geo = await page.evaluate(() => {
    const r: any = (window as any).__game.scene.getScene('Rhythm');
    return { centers: [0, 1, 2, 3].map((l) => r.laneCenterX(l)) };
  });
  const p1 = at(geo.centers[lane], 1000), p2 = at(geo.centers[lane === 0 ? 3 : 0], 1000);
  const cdp = await page.context().newCDPSession(page);
  const touch = (type: string, points: { x: number; y: number; id: number }[]) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: points } as any);
  await touch('touchStart', [{ ...p1, id: 1 }]);
  expect(await waitForCondition(page, () => !!(window as any).__hold.holding, 15000)).toBe(true);
  await touch('touchStart', [{ ...p1, id: 1 }, { ...p2, id: 2 }]);
  await touch('touchEnd', [{ ...p1, id: 1 }]);   // finger 2 lifts, finger 1 still down
  await page.waitForTimeout(200);
  expect((await holdState(page)).holding, 'the other finger lifting must not end the hold').toBe(true);
  await touch('touchStart', [{ ...p1, id: 1 }, { ...p2, id: 3 }]);
  await touch('touchEnd', [{ ...p2, id: 3 }]);   // finger 1 lifts while a new finger is down
  await page.waitForTimeout(200);
  expect((await holdState(page)).judged, 'lifting the holding finger ends its hold even with another finger down').toBe(true);
  await touch('touchEnd', []);
});

test('Q19 under 35 fps the moving lights switch off and the show goes on', async ({ page }) => {
  test.setTimeout(120000);
  await setup(page);
  await startShow(page, true);
  await page.evaluate(() => {
    const loop = (window as any).__game.loop;
    Object.defineProperty(loop, 'actualFps', { get: () => 20, set: () => {}, configurable: true });
  });
  expect(await waitForCondition(page, () => {
    const r: any = (window as any).__game.scene.getScene('Rhythm');
    return r.stageIsLite === true && r.children.getByName('stageLights')?.visible === false;
  }, 15000)).toBe(true);
  expect(await waitForCondition(page, () => (window as any).__game.scene.getScene('Rhythm').judgements.length > 0, 10000), 'notes are still played').toBe(true);
});

test('Q7 the page cannot scroll or pull-to-refresh: overscroll and touch-action are locked', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await setup(page);
  const css = await page.evaluate(() => ({
    html: getComputedStyle(document.documentElement).overscrollBehaviorY,
    body: getComputedStyle(document.body).overscrollBehaviorY,
    app: getComputedStyle(document.getElementById('app')!).touchAction,
    canvas: getComputedStyle(document.querySelector('canvas')!).touchAction,
  }));
  expect(css).toEqual({ html: 'none', body: 'none', app: 'none', canvas: 'none' });
});

test('Q7 a touch drag at 390x844 places the chip and the page never scrolls @nightly', async ({ page, browserName }) => {
  test.skip(browserName !== 'chromium', 'touch drag is driven through Chromium DevTools touch events');
  test.setTimeout(90000);
  await page.setViewportSize({ width: 390, height: 844 });
  await setup(page);
  await page.evaluate(() => {
    const g: any = (window as any).__game;
    g.scene.stop('Title');
    g.scene.start('MiniGame', { cityId: 'lisbon', minigameId: 'lis_load_in', returnPhase: 'locations' });
  });
  await waitForActiveScene(page, 'MiniGame', 10000);
  await canvasClick(page, 360, 533);   // Start
  await page.waitForTimeout(500);
  const layout = await page.evaluate(() => {
    const kids = (window as any).__game.scene.getScene('MiniGame').contentLayer.list;
    const chip = kids.find((o: any) => o.type === 'Image' && o.input?.enabled && o.input?.draggable);
    const slot = kids.find((o: any) => o.type === 'Rectangle' && o.width === 190 && o.height === 60);
    return { chip: { x: chip.x + chip.displayWidth / 2, y: chip.y + chip.displayHeight / 2 }, slot: { x: slot.x + 95, y: slot.y + 30, l: slot.x, t: slot.y } };
  });
  const box = (await page.locator('canvas').first().boundingBox())!;
  const at = (lx: number, ly: number) => ({ x: box.x + (lx / LOGICAL_W) * box.width, y: box.y + (ly / LOGICAL_H) * box.height });
  const cdp = await page.context().newCDPSession(page);
  const a = at(layout.chip.x, layout.chip.y), b = at(layout.slot.x, layout.slot.y);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ ...a, id: 1 }] } as any);
  for (let i = 1; i <= 6; i++) {
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: a.x + ((b.x - a.x) * i) / 6, y: a.y + ((b.y - a.y) * i) / 6, id: 1 }] } as any);
  }
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] } as any);
  await page.waitForTimeout(400);
  const after = await page.evaluate(() => {
    const kids = (window as any).__game.scene.getScene('MiniGame').contentLayer.list;
    const placed = kids.filter((o: any) => o.type === 'Image' && o.input?.draggable !== undefined && !o.input?.enabled);
    return { placed: placed.length, scrollY: window.scrollY, scrollX: window.scrollX };
  });
  expect(after.placed, 'the dragged chip was placed').toBeGreaterThan(0);
  expect(after.scrollY).toBe(0);
  expect(after.scrollX).toBe(0);
});

test('Q17 Save tour as image hands a 900 px PNG to the share sheet and stays on the Scrapbook', async ({ page }) => {
  test.setTimeout(90000);
  await setup(page);
  await page.evaluate(() => {
    (window as any).__shared = null;
    (navigator as any).canShare = () => true;
    (navigator as any).share = async (d: any) => {
      const f: File = d.files[0];
      const bmp = await createImageBitmap(f);
      (window as any).__shared = { name: f.name, type: f.type, w: bmp.width, h: bmp.height };
    };
    const g: any = (window as any).__game;
    g.scene.stop('Title');
    g.scene.start('Scrapbook');
  });
  await waitForActiveScene(page, 'Scrapbook', 15000);
  await page.waitForTimeout(800);
  await clickButtonByLabel(page, 'Scrapbook', 'Save tour as image');
  expect(await waitForCondition(page, () => !!(window as any).__shared, 15000)).toBe(true);
  const shared = await page.evaluate(() => (window as any).__shared);
  expect(shared.type).toBe('image/png');
  expect(shared.name).toMatch(/^tour-life-.*\.png$/);
  expect(shared.w).toBe(900);
  expect(await waitForCondition(page, () => {
    const s: any = (window as any).__game.scene.getScene('Scrapbook');
    return s.sys.isActive() && !!s.children.getByName('exportStatus');
  }, 5000)).toBe(true);
});
