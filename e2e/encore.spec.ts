// Encore mode (2026-12-20): the Setlist on the title screen replays a song the band has played.
// Through the real path (title button, row, Play), on autoplay so it finishes on its own: the grade
// lands in the profile, the saved tour is untouched, and Practice loops a part with Again.
import { test, expect } from './fixtures';
import { bootGame, canvasClick, collectConsoleErrors, clickButtonByLabel, seedSave, waitForActiveScene, waitForCondition } from './helpers';

const SONG = 'sailor_lullaby';

async function seedPlayer(page: import('@playwright/test').Page): Promise<void> {
  // A tour in progress, which nothing here may overwrite...
  await seedSave(page, { screen: 'city', cityId: 'lisbon', nodeId: 'arrival' });
  // ...and a profile that has played one song, with autoplay on so the song plays itself.
  await page.addInitScript((song) => {
    window.localStorage.setItem('tourlife.profile', JSON.stringify({
      meta: { completedRuns: 0, unlockedGenres: [], unlockedDecor: [], runHistory: [], songsPlayed: [song] },
      accessibility: { autoplay: true },
    }));
    window.localStorage.setItem('tourlife.seenRhythmTutorial', '1');
  }, SONG);
}

/** Taps the button whose label is exactly `label` (createButton keeps its label text as data).
 *  clickButtonByLabel matches substrings, and "Play" is also in "Play it in Tokyo to unlock". */
async function tapExact(page: import('@playwright/test').Page, sceneKey: string, label: string): Promise<void> {
  const at = await page.evaluate(([key, want]) => {
    const found: { x: number; y: number }[] = [];
    const walk = (list: any[]) => list.forEach((o: any) => {
      if (o.type !== 'Container') return;
      if (o.getData?.('labelText')?.text === want) { const b = o.getBounds(); found.push({ x: b.centerX, y: b.centerY }); }
      walk(o.list ?? []);
    });
    walk((window as any).__game.scene.getScene(key).children.list);
    return found[0] ?? null;
  }, [sceneKey, label] as const);
  if (!at) throw new Error(`no "${label}" button in ${sceneKey}`);
  await canvasClick(page, at.x, at.y);
}

async function openSong(page: import('@playwright/test').Page): Promise<void> {
  await clickButtonByLabel(page, 'Title', 'Setlist');
  await waitForActiveScene(page, 'Setlist', 15000);
  await clickButtonByLabel(page, 'Setlist', 'Sailor Lullaby');
  await waitForCondition(page, () => {
    const s: any = (window as any).__game.scene.getScene('Setlist');
    return !!s.panel;
  }, 5000);
}

test.describe('Encore: the Setlist', () => {
  test('a full encore records its grade in the profile and leaves the saved tour alone', async ({ page }) => {
    test.setTimeout(180000);
    await seedPlayer(page);
    const errors = collectConsoleErrors(page);
    await bootGame(page);
    await waitForActiveScene(page, 'Title', 15000);
    await openSong(page);
    await tapExact(page, 'Setlist', 'Play');
    await waitForActiveScene(page, 'Rhythm', 15000);
    const label = await page.evaluate(() => (window as any).__game.scene.getScene('Rhythm').cityLabel.text);
    expect(label).toContain('Encore');
    // no goal chip, no Tonight card: an encore sets up no night
    expect(await page.evaluate(() => !!(window as any).__game.scene.getScene('Rhythm').goalChip)).toBe(false);
    await waitForActiveScene(page, 'Setlist', 120000);
    const encore = await page.evaluate(() => JSON.parse(window.localStorage.getItem('tourlife.profile') ?? '{}').meta?.encore);
    expect(encore?.[SONG]?.normal?.plays).toBe(1);
    expect(['S', 'A', 'B', 'C', 'D', 'E']).toContain(encore?.[SONG]?.normal?.grade);
    // Back on the title screen, Continue still offers the tour that was saved before the encore.
    await tapExact(page, 'Setlist', 'Back');
    await waitForActiveScene(page, 'Title', 15000);
    expect(await waitForCondition(page, () => {
      const t: any = (window as any).__game.scene.getScene('Title');
      const texts: string[] = [];
      const walk = (l: any[]) => l.forEach((o: any) => { if (o.type === 'Text') texts.push(String(o.text)); if (o.list) walk(o.list); });
      walk(t.children.list);
      return texts.some((x) => x.startsWith('Continue:'));
    }, 10000)).toBe(true);
    expect(errors).toEqual([]);
  });

  test('Practice plays one part with the metronome and Again loops it', async ({ page }) => {
    test.setTimeout(150000);
    await seedPlayer(page);
    const errors = collectConsoleErrors(page);
    await bootGame(page);
    await waitForActiveScene(page, 'Title', 15000);
    await openSong(page);
    await tapExact(page, 'Setlist', 'Practice Part 3 (the busiest)');
    await waitForActiveScene(page, 'Rhythm', 15000);
    const first = await page.evaluate(() => {
      const s: any = (window as any).__game.scene.getScene('Rhythm');
      return { label: s.cityLabel.text, notes: s.notes.length, cues: s.cues.length };
    });
    expect(first.label).toContain('Practice');
    expect(first.notes).toBeGreaterThan(0);
    expect(first.cues).toBe(0);
    expect(await waitForCondition(page, () => {
      const s: any = (window as any).__game.scene.getScene('Rhythm');
      return s.finished && s.songStarted && s.children.list.some((o: any) => o.type === 'Container'
        && (o.list ?? []).some((c: any) => c.type === 'Container' && (c.list ?? []).some((t: any) => t.text === 'Again')));
    }, 90000)).toBe(true);
    await tapExact(page, 'Rhythm', 'Again');
    expect(await waitForCondition(page, () => {
      const s: any = (window as any).__game.scene.getScene('Rhythm');
      return s.songStarted && !s.finished && s.notes.every((n: any) => !n.judged);
    }, 15000)).toBe(true);
    expect(errors).toEqual([]);
  });
});
