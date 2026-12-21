// The Day Builds the Show (2026-12-20, src/game/tonightTray.ts). A location visited through real
// taps adds its people to tonight's tray and says so; the show opens on that day, pays it off
// mid-song by name, credits it on Results, and empties the tray for the next city.
import { test, expect } from './fixtures';
import { bootGame, clickButtonByLabel, collectConsoleErrors, pressPlay, skipFirstTimeOnboarding, waitForActiveScene, waitForCondition, walkDialogueToSceneChange } from './helpers';

async function newRun(page: import('@playwright/test').Page): Promise<void> {
  await page.evaluate(() => {
    const S = (window as any).__state;
    S.newRun('tray-seed');
    S.data.band = { name: 'Copper Atlas', genre: 'indie_rock', whyTour: 'A label finally said yes.', members: ['mira', 'phillip', 'jun', 'rowan'] };
    S.data.route = ['lisbon', 'tokyo', 'mexico_city', 'berlin'].map((cityId) => ({ cityId, visited: false, weather: 'clear' }));
    S.addFlag('onboard_hub_seen');
  });
}

async function startOnly(page: import('@playwright/test').Page, key: string, data?: object): Promise<void> {
  await page.evaluate(({ key, data }) => {
    const g: any = (window as any).__game;
    g.scene.getScenes(true).forEach((s: any) => { if (s.scene.key !== 'Transition') g.scene.stop(s.scene.key); });
    g.scene.start(key, data);
  }, { key, data });
  await waitForActiveScene(page, key);
}

async function sceneTexts(page: import('@playwright/test').Page, key: string): Promise<string[]> {
  return page.evaluate((k) => {
    const out: string[] = [];
    const walk = (list: any[]) => { for (const o of list) { if (o.type === 'Text' && o.visible) out.push(String(o.text)); if (o.list) walk(o.list); } };
    walk((window as any).__game.scene.getScene(k).children.list);
    return out;
  }, key);
}

test.describe('Tonight tray', () => {
  test.beforeEach(async ({ page }) => {
    await skipFirstTimeOnboarding(page);
    await page.addInitScript(() => localStorage.setItem('tourlife.seenRhythmTutorial', '1'));
    await bootGame(page);
    await waitForActiveScene(page, 'Title', 20000);
    await newRun(page);
  });

  test('a location visited by tapping adds its people to tonight, with a toast', async ({ page }) => {
    test.setTimeout(60000);
    const errors = collectConsoleErrors(page);
    await startOnly(page, 'City', { cityId: 'lisbon', phase: 'locations' });
    // The toast lives under 3 s; a slow runner can take longer than that between the walk ending
    // and the next check, so the page notes the toast the moment it appears.
    await page.evaluate(() => {
      const w = window as any;
      w.__toastSeen = null;
      w.__toastWatch = setInterval(() => {
        const t = w.__game.scene.getScene('City').children.getByName('tonightToast');
        if (t) { w.__toastSeen = t.list.find((o: any) => o.type === 'Text')?.text ?? null; clearInterval(w.__toastWatch); }
      }, 50);
    });
    await clickButtonByLabel(page, 'City', 'A small fado house');
    await walkDialogueToSceneChange(page, 'City', 12);
    expect(await waitForCondition(page, () => ((window as any).__state.data.tonight?.pieces ?? []).length === 1, 5000)).toBe(true);
    const piece = await page.evaluate(() => (window as any).__state.data.tonight.pieces[0]);
    expect(piece).toEqual({ kind: 'fans', id: 'loc:fado_house', label: 'The fado house regulars' });
    expect(await page.evaluate(() => (window as any).__toastSeen)).toBe('+ Tonight: The fado house regulars');
    expect(errors).toEqual([]);
  });

  test('the show opens on the day, pays it off mid-song, credits it on Results and empties the tray', async ({ page }) => {
    test.setTimeout(180000);
    const errors = collectConsoleErrors(page);
    await page.evaluate(() => {
      const S = (window as any).__state;
      S.data.accessibility.autoplay = true;
      S.data.tonight = { cityId: 'lisbon', pieces: [
        { kind: 'fans', id: 'loc:fado_house', label: 'The fado house regulars' },
        { kind: 'cover', id: 'mate:mira', label: 'Mira has your back', mate: 'mira' },
        { kind: 'moment', id: 'mg:Soundcheck', label: '“Soundcheck” went well' },
      ] };
    });
    await startOnly(page, 'Rhythm', { cityId: 'lisbon' });
    await page.waitForTimeout(900);
    const card = await sceneTexts(page, 'Rhythm');
    expect(card).toContain('FROM YOUR DAY');
    expect(card).toContain('+ The fado house regulars are coming');
    expect(card).toContain('+ Mira has your back: 1 miss covered');
    expect(card).toContain('+ “Soundcheck” went well: a mid-song cheer');
    await pressPlay(page);
    // the mid-song cheer, by name
    expect(await waitForCondition(page, () => {
      const s: any = (window as any).__game.scene.getScene('Rhythm');
      return s.children.list.some((o: any) => o.name === 'trayMoment' && String(o.text).includes('“Soundcheck” went well'));
    }, 90000)).toBe(true);
    await waitForActiveScene(page, 'Results', 120000);
    await page.waitForTimeout(800);
    expect(await sceneTexts(page, 'Results')).toContain('Your day: a crowd · Mira covered · a cheer.');
    expect(await page.evaluate(() => (window as any).__state.data.tonight)).toBeUndefined();
    expect(errors).toEqual([]);
  });
});
