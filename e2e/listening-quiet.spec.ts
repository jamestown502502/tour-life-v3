// Listening minigames (2026-12-04): no background bed during an ear exercise, replays never stack,
// and the bed returns on the result card.
import { test, expect } from './fixtures';
import { bootGame, skipFirstTimeOnboarding, waitForActiveScene } from './helpers';

const GAMES: [string, string][] = [
  ['lisbon', 'lis_tune_by_ear'], ['lisbon', 'lis_chord_ear'], ['lisbon', 'lis_step_down'],
  ['tokyo', 'tok_count_in'], ['tokyo', 'tok_click'], ['mexico_city', 'mex_find_the_clave'],
];

for (const [cityId, minigameId] of GAMES) {
  test(`${minigameId}: the exercise is the only music playing`, async ({ page }) => {
    test.setTimeout(240000);   // boot alone can pass 90 s on a busy machine
    await skipFirstTimeOnboarding(page);
    await bootGame(page);
    await waitForActiveScene(page, 'Title', 20000);
    await page.mouse.click(5, 5);
    await page.evaluate(() => (window as any).__game.scene.stop('Title'));
    await page.evaluate((c) => (window as any).__game.scene.start('City', { cityId: c, phase: 'locations' }), cityId);
    await waitForActiveScene(page, 'City', 15000);
    await page.evaluate((d) => (window as any).__game.scene.start('MiniGame', { ...d, returnPhase: 'locations' }), { cityId, minigameId });
    await waitForActiveScene(page, 'MiniGame', 15000);

    const state = await page.evaluate(() => {
      const a: any = (window as any).__audio;
      const s: any = (window as any).__game.scene.getScene('MiniGame');
      let beds = 0, stops = 0;
      const bed = a.playAmbience.bind(a), stop = a.stopCues.bind(a);
      a.playAmbience = (...args: unknown[]) => { beds++; return bed(...args); };
      a.stopCues = () => { stops++; stop(); };
      s.beginGame();
      const during = { beds, stops, bedNodes: a.musicNodes };
      s.finish(true);
      return { during: { beds: during.beds, stops: during.stops, silent: during.bedNodes === null }, after: beds };
    });
    expect(state.during.beds, 'no bed may start under the exercise').toBe(0);
    expect(state.during.silent, 'the city bed must be stopped').toBe(true);
    expect(state.during.stops, 'each cue clears the one before it').toBeGreaterThan(0);
    expect(state.after, 'the music comes back with the result').toBeGreaterThan(0);
  });
}
