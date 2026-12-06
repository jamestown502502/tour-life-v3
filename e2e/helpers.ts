// Shared helpers for the device-matrix smoke suite (docs/CROSS_PLATFORM_TESTING.md). Phaser
// draws everything to a single <canvas> — there's no DOM for a normal Playwright locator to read
// text from or click by role/label — so these helpers click by the game's own logical (720x1280)
// coordinate space, translated to the canvas element's actual rendered box, and read scene state
// back via window.__game/__state (src/main.ts, exposed in DEV only, which is why this suite runs
// against `npm run dev` rather than the production build — see playwright.config.ts's header).
import type { Page } from '@playwright/test';

export const LOGICAL_W = 720;
export const LOGICAL_H = 1280;

/** Navigates to the app and waits for Phaser to have booted (window.__game present, at least
 *  one active scene) — the game's own boot sequence (font loading, first scene create()) can
 *  take a beat, so this polls rather than using a fixed sleep. */
export async function bootGame(page: Page): Promise<void> {
  await page.goto('/');
  await page.waitForFunction(() => {
    const g = (window as any).__game;
    return !!g && g.scene.getScenes(true).length > 0;
  }, { timeout: 15000 });
}

/** Marks this browser profile as "has played before" — a fresh Playwright context otherwise
 *  looks identical to a real first-time player, and TitleScene.create() auto-opens the
 *  first-time HowToPlay overlay over Title on every boot in that case (src/core/onboarding.ts).
 *  That's correct, intentional behavior — see e2e/smoke.spec.ts's dedicated first-time-player
 *  test — but it means most of this suite (which is testing Continue/resume/Settings, not
 *  onboarding) needs it skipped to reach Title/Hub/City directly. */
export async function skipFirstTimeOnboarding(page: Page): Promise<void> {
  await page.addInitScript(() => {
    window.localStorage.setItem('tourlife.seenHowToPlay', '1');
  });
}

/** The Phaser scene keys currently active (started, not necessarily visible — e.g. a paused
 *  scene under a launched Settings overlay is still "active" in Phaser's terms; use
 *  getVisibleSceneKeys for what's actually on screen). */
// 'Transition' (src/ui/TransitionScene.ts) is a permanent overlay scene launched at boot and never
// stopped — it is never "the screen", so both helpers leave it out.
export async function getActiveSceneKeys(page: Page): Promise<string[]> {
  return page.evaluate(() => (window as any).__game.scene.getScenes(true).map((s: any) => s.scene.key).filter((k: string) => k !== 'Transition'));
}

export async function getVisibleSceneKeys(page: Page): Promise<string[]> {
  return page.evaluate(() =>
    (window as any).__game.scene.getScenes(true)
      .filter((s: any) => s.scene.settings.visible !== false)
      .map((s: any) => s.scene.key)
      .filter((k: string) => k !== 'Transition'));
}

/** Polls (rather than a fixed sleep) until `key` is among the active scenes, or the timeout
 *  elapses — faster on the happy path than a worst-case-sized fixed wait, and doesn't silently
 *  eat into the per-test time budget the way several stacked waitForTimeout calls do. Returns
 *  the final active-scene list either way so the caller gets a useful assertion message on
 *  failure instead of just "timed out". */
export async function waitForActiveScene(page: Page, key: string, timeoutMs = 8000): Promise<string[]> {
  const deadline = Date.now() + timeoutMs;
  let last: string[] = [];
  while (Date.now() < deadline) {
    last = await getActiveSceneKeys(page);
    if (last.includes(key)) return last;
    await page.waitForTimeout(100);
  }
  return last;
}

/** Polls `check()` (an in-page function returning a boolean) until it's true or `timeoutMs`
 *  elapses. Used instead of a fixed waitForTimeout wherever "mid-typewriter" or similar transient
 *  game state needs to be caught reliably — a fixed delay is a race against however fast this
 *  particular run's CDP round-trips/CPU happen to be, and was confirmed flaky in practice (a
 *  300ms wait that reliably landed mid-typewriter in one run finished typing early in another,
 *  same code, just slower page.evaluate round-trips that run). Returns whether it succeeded. */
export async function waitForCondition(page: Page, check: () => boolean, timeoutMs = 5000): Promise<boolean> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (await page.evaluate(check)) return true;
    await page.waitForTimeout(30);
  }
  return false;
}

/** Generic dialogue-walker for real full-playthrough tests: repeatedly taps the dialogue panel
 *  (advancing or skip-completing a typing line — since the tap-to-skip fix, either state now
 *  converges correctly, which this exercises implicitly on every tap) and clicks the first choice
 *  whenever choices are showing. Stops when either (a) `sceneKey` is no longer active (a minigame/
 *  rhythm hand-off) or (b) the dialogue box itself goes idle/hidden — confirmed live: visiting a
 *  City location doesn't change the active scene at all, it walks that location's dialogue chain
 *  and returns to the *same* CityScene's location picker, which explicitly hides the dialogue box
 *  (`this.dialogueBox.setVisible(false)` in `renderLocationButtons()`/`renderPreShowChoices()`) —
 *  without watching for that too, this kept tapping into the void until it exhausted its tap
 *  budget, a bug in this test's own exit condition, not the app. Returns the tap count actually
 *  used — a caller asserting against `< maxTaps` gets a real "didn't get stuck" signal, not just
 *  "didn't crash". */
export async function walkDialogueToSceneChange(page: Page, sceneKey: string, maxTaps = 40): Promise<number> {
  let taps = 0;
  for (; taps < maxTaps; taps++) {
    const state = await page.evaluate((key) => {
      const g = (window as any).__game;
      const active = g.scene.getScenes(true).map((s: any) => s.scene.key);
      if (!active.includes(key)) return { done: true } as const;
      const db = g.scene.getScene(key)?.dialogueBox;
      if (!db) return { done: false, hasDb: false } as const;
      if (!db.container.visible) return { done: true } as const;
      const choice = db.choiceButtons[0];
      const b = choice?.getBounds();
      return { done: false, hasDb: true, choiceXY: b ? { x: b.x + b.width / 2, y: b.y + b.height / 2 } : null } as const;
    }, sceneKey);
    if (state.done) return taps;
    if (!state.hasDb) { await page.waitForTimeout(150); continue; }
    if (state.choiceXY) await canvasClick(page, state.choiceXY.x, state.choiceXY.y);
    else await canvasClick(page, 360, 800);
    await page.waitForTimeout(150);
  }
  return taps;
}

/** Starts a scene directly via the global scene manager, bypassing Title/goTo — for tests that
 *  need to land on a specific scene+data combination without playing through to reach it (e.g. a
 *  specific city's arrival dialogue). Faster and more precise than seeding a save + Continue, but
 *  doesn't stop whatever scene was previously running the way a real goTo() transition does —
 *  fine for a fresh page load where nothing else is running yet. */
export async function startScene(page: Page, key: string, data?: object): Promise<void> {
  await page.evaluate(({ key, data }) => (window as any).__game.scene.start(key, data), { key, data });
}

/** Waits for the game to render `count` more frames. On a slow runner two reads 300 ms apart can
 *  fall inside one frame, so "nothing moved" proves nothing until a frame has actually passed. */
export async function waitFrames(page: Page, count = 2, timeoutMs = 15000): Promise<void> {
  const from = await page.evaluate(() => (window as any).__game.loop.frame);
  await page.waitForFunction(([start, n]) => (window as any).__game.loop.frame >= start + n, [from, count], { timeout: timeoutMs });
}

/** Clicks at a point in the game's own 720x1280 logical coordinate space — Phaser's Scale.FIT
 *  resizes the canvas element itself to the scaled/letterboxed content, so a position relative
 *  to the canvas element's own bounding box (not the page) lands correctly regardless of the
 *  device's actual viewport size or pixel ratio. */
export async function canvasClick(page: Page, logicalX: number, logicalY: number, opts: { timeout?: number } = {}): Promise<void> {
  const canvas = page.locator('canvas').first();
  const box = await canvas.boundingBox();
  if (!box) throw new Error('canvas not found/visible for canvasClick');
  // force: true — Playwright's default click() also waits for the target to be "stable" (its
  // bounding box unchanged across two consecutive animation frames). The canvas element's own
  // box never moves or resizes during gameplay (only its drawn *content* changes, which
  // stability-checking doesn't look at), so that wait is never actually protecting against
  // anything real here — and confirmed live, it can stall for a very long time in this sandboxed
  // environment's slower rendering (a single click waited the full length of a 180s test budget).
  // force skips straight to dispatching the event at the computed position.
  await canvas.click({
    position: { x: (logicalX / LOGICAL_W) * box.width, y: (logicalY / LOGICAL_H) * box.height },
    force: true,
    timeout: opts.timeout ?? 10000,
  });
}

/** Plays out whichever minigame (any type — timing/drag/choice) is active right now, if any:
 *  clicks Start, then a few real taps at the 'timing' type's "Tap!" spot (which also happens to
 *  land on a 'choice' minigame's option-A button, advancing it too — 'drag' just ignores the taps
 *  and rides out its own no-fail safety timer), waits generously for it to reach `returnSceneKey`
 *  on its own, and clicks the outro's Continue as a fallback if it hasn't. Returns whether a
 *  minigame was actually there to play at all. Stuck-screen-hardening follow-up: fullrun.spec.ts
 *  only ever checked for a minigame right after arrival — Addendum v2's Item 8a added a SECOND
 *  insertion point (before preshow choices), which this test never accounted for, so a city with
 *  2 minigames (e.g. Lisbon) silently failed the very next click (the preshow choice) because the
 *  screen showing was actually the second minigame's intro card, not preshow choices at all. */
export async function playAnyPendingMinigame(page: Page, returnSceneKey: string, timeoutMs = 30000): Promise<boolean> {
  const wentToMinigame = await waitForCondition(page, () => (window as any).__game.scene.getScenes(true).map((s: any) => s.scene.key).includes('MiniGame'), 3000);
  if (!wentToMinigame) return false;
  // Intro screen's "Start" button (MiniGameScene.ts: W/2-130, 500, 260, 66 — center 360, 533).
  await canvasClick(page, 360, 533);
  for (let i = 0; i < 5; i++) {
    await page.waitForTimeout(700);
    const stillMiniGame = (await getActiveSceneKeys(page)).includes('MiniGame');
    if (!stillMiniGame) break;
    // 'timing' round's "Tap!" button (W/2-130, 560, 260, 70 — center 360, 595) — also lands on a
    // 'choice' minigame's option-A button (540-606 vertically), advancing that type too.
    await canvasClick(page, 360, 595);
  }
  // Not routed through waitForCondition — its check function is passed to page.evaluate with no
  // arguments, so it can only reference literal values baked into its own source, not an outer
  // TS variable like returnSceneKey. Passed explicitly as an evaluate() argument instead.
  const deadline = Date.now() + timeoutMs;
  let backAlready = false;
  while (Date.now() < deadline) {
    backAlready = await page.evaluate(
      (key) => (window as any).__game.scene.getScenes(true).map((s: any) => s.scene.key).includes(key), returnSceneKey);
    if (backAlready) break;
    await page.waitForTimeout(100);
  }
  if (!backAlready) {
    // Still on the outro card — MiniGameScene.ts finish(): W/2-130, min(560, SAFE_BOTTOM_Y-66)=560, 260, 66, center (360, 593).
    await canvasClick(page, 360, 593);
  }
  // Decision and theory minigames (ledger, transpose, meter...) have no button at the taps above,
  // and their idle timers take 25-45s. This helper's job is to get PAST a minigame, not to test
  // one (minigames.spec.ts does that), so finish it the same way the Continue button does.
  await page.waitForTimeout(400);
  if ((await getActiveSceneKeys(page)).includes('MiniGame')) {
    await page.evaluate(() => (window as any).__game.scene.getScene('MiniGame').applyRewardAndReturn());
    await waitForCondition(page, () => !(window as any).__game.scene.getScenes(true).map((s: any) => s.scene.key).includes('MiniGame'), 5000);
  }
  return true;
}

/** A minimal-but-schema-valid RunState (see src/core/state.ts's freshRun/RunState) for seeding
 *  localStorage directly — lets a resume-state test start from "a save already exists with this
 *  exact progress" without having to play through the whole game to reach it. loadFromKey
 *  (src/core/save.ts) checks IndexedDB first and falls through to localStorage when that key
 *  isn't there, which is always true for a fresh Playwright browser context/profile. */
export function buildSeedState(progress: { screen: string; cityId?: string; nodeId?: string }, overrides: Record<string, unknown> = {}) {
  return {
    schemaVersion: 1,
    seed: 'e2e-seed',
    band: { name: 'The Testbeds', genre: 'indie', whyTour: 'because CI said so', members: ['mira', 'phillip', 'jun', 'rowan'] },
    stats: { energy: 70, harmony: 60, inspiration: 60, funds: 500 },
    localLove: {},
    relationships: { mira: 20, phillip: 20, jun: 20, rowan: 20 },
    // onboard_hub_seen/onboard_routeplan_seen (State.data.flags, run-scoped) gate a one-time
    // intro DialogueBox in HubScene/RoutePlanScene — without these, a seeded save landing on
    // either scene shows that intro instead of the real screen, and every coordinate this suite
    // clicks afterward misses (confirmed live: Hub's Settings-button click landed on empty space
    // below the intro dialogue panel instead). A returning player's real save already has these.
    flags: ['onboard_hub_seen', 'onboard_routeplan_seen'],
    inventory: [],
    route: [{ cityId: 'lisbon', visited: false, weather: 'clear' }, { cityId: 'tokyo', visited: false, weather: 'clear' }],
    log: [],
    currentCityIndex: 0,
    midTourComplication: '',
    progress,
    meta: { completedRuns: 0, unlockedGenres: [], unlockedDecor: [], runHistory: [] },
    accessibility: {
      visualAssist: true, audioAssist: false, wiggleRoom: false, easyScoring: false,
      rhythmMode: 'standard', autoplay: false, noFailCozyMode: true, reducedMotion: false,
      noFlash: false, autoAdvance: false, skipReadText: false, audioOffsetMs: 0,
      tapSoundEnabled: true, haptics: false,
      volumes: { master: 1, music: 0.7, sfx: 0.9, metronome: 0.6 },
    },
    ...overrides,
  };
}

/** Writes a save directly into localStorage under the app's real save key, before the app has
 *  loaded (so it's present the moment loadRun() is first called on Continue). */
export async function seedSave(page: Page, progress: { screen: string; cityId?: string; nodeId?: string }, overrides: Record<string, unknown> = {}): Promise<void> {
  const state = buildSeedState(progress, overrides);
  await page.addInitScript((s) => {
    window.localStorage.setItem('tourlife.run', JSON.stringify(s));
    // A save existing implies a returning player — without this, TitleScene.create() auto-opens
    // the first-time HowToPlay overlay over Title on every fresh browser context (src/core/
    // onboarding.ts), which blocks the Continue button entirely (a real interaction this test
    // suite caught: a fresh profile with a save present still saw HowToPlay eat the first tap).
    window.localStorage.setItem('tourlife.seenHowToPlay', '1');
  }, state);
}

/** Collects page console errors from the moment this is called — call before bootGame(). */
export function collectConsoleErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(msg.text());
  });
  page.on('pageerror', (err) => errors.push(err.message));
  return errors;
}

/** Clicks a button by the text on it, wherever it happens to be.
 *
 *  Three specs hardcoded the pre-show buttons at y=960 with a comment naming CityScene's literal.
 *  Moving that row to 900 (to stop each choice's description running 11px into the next button)
 *  broke all three at once — they were clicking empty background and timing out, which reads as a
 *  gameplay regression and is not one. A coordinate copied into a comment is a coupling that has
 *  to be maintained by hand and silently rots the moment layout changes.
 *
 *  This asks the live scene where the button actually is. Layout can move freely; the test still
 *  presses the thing it means to press. */
export async function clickButtonByLabel(page: Page, sceneKey: string, label: string): Promise<void> {
  const center = await buttonCenter(page, sceneKey, label);
  if (!center) throw new Error(`clickButtonByLabel: no button containing "${label}" in scene "${sceneKey}"`);
  await canvasClick(page, center.x, center.y);
}

/** Where a button whose label contains `label` sits, in game coordinates (null if there is none). */
export async function buttonCenter(page: Page, sceneKey: string, label: string): Promise<{ x: number; y: number } | null> {
  return page.evaluate(([key, want]) => {
    const scene: any = (window as any).__game.scene.getScene(key as string);
    if (!scene) return null;
    const found: { x: number; y: number }[] = [];
    const walk = (list: any[]) => {
      for (const o of list) {
        if (o.type === 'Container') {
          const texts = (o.list ?? []).filter((c: any) => c.type === 'Text');
          if (texts.some((t: any) => String(t.text ?? '').includes(want as string))) {
            const b = o.getBounds();
            found.push({ x: b.centerX, y: b.centerY });
          }
          walk(o.list ?? []);
        }
      }
    };
    walk(scene.children.list);
    return found[0] ?? null;
  }, [sceneKey, label] as const);
}

/** Taps a minigame's Start button wherever the intro card put it. Never tap a fixed spot: the
 *  button moves with the card's text (ear games add a "Sound needed" line, 2026-12-04, which
 *  pushed Start off y=533 and failed the nightly suite on every device for two nights). */
export async function clickStart(page: Page): Promise<void> {
  const at = await waitForStart(page);
  await canvasClick(page, at.x, at.y);
}

/** Waits for the minigame intro's Start button and returns its centre. */
export async function waitForStart(page: Page, timeoutMs = 10000): Promise<{ x: number; y: number }> {
  const t0 = Date.now();
  for (;;) {
    const at = await buttonCenter(page, 'MiniGame', 'Start');
    if (at) return at;
    if (Date.now() - t0 > timeoutMs) throw new Error('waitForStart: no Start button on the minigame intro');
    await page.waitForTimeout(100);
  }
}

/** Where the Nth pre-show choice currently sits, in game coordinates. Exposed separately from the
 *  click so a test that taps the SAME PLACE twice (the rapid double-tap regression guard) can
 *  resolve the position once and then tap it — the first tap transitions away from City, so a
 *  second lookup would correctly find nothing and throw, turning an intentional double-tap into a
 *  test error. */
export async function preShowChoiceCenter(page: Page, index = 0): Promise<{ x: number; y: number }> {
  await answerSpotlightOffer(page, false);
  const center = await page.evaluate((i) => {
    const scene: any = (window as any).__game.scene.getScene('City');
    const box: any = scene?.children?.getByName?.('preshowChoices');
    if (!box) return null;
    const buttons = (box.list ?? []).filter((o: any) => o.type === 'Container');
    const target = buttons[i as number];
    if (!target) return null;
    const b = target.getBounds();
    return { x: b.centerX, y: b.centerY };
  }, index);
  if (!center) throw new Error(`preShowChoiceCenter: no pre-show choice at index ${index}`);
  return center;
}

/** The Spotlight Bridge offer (2026-10-12) comes before the pre-show choices once per show. Answers
 *  it if it is up (default: keep the bridge as rehearsed, which leaves the show exactly as every
 *  older spec expects) and waits for the pre-show choices to appear. A no-op when there is none. */
export async function answerSpotlightOffer(page: Page, accept: boolean): Promise<boolean> {
  // The offer builds a moment after the scene does: checking once could see neither it nor the
  // choices yet (nightly 2026-10-30, iPhone 14), so wait for whichever comes first.
  await waitForCondition(page, () => {
    const kids = (window as any).__game.scene.getScene('City')?.children;
    return !!(kids?.getByName?.('spotlightOffer') || kids?.getByName?.('preshowChoices'));
  }, 15000);
  const up = await page.evaluate(() => !!(window as any).__game.scene.getScene('City')?.children?.getByName?.('spotlightOffer'));
  if (!up) return false;
  const center = await page.evaluate((name) => {
    const panel: any = (window as any).__game.scene.getScene('City').children.getByName('spotlightOffer');
    const b = panel?.list?.find((o: any) => o.name === name)?.getBounds();
    return b ? { x: b.centerX, y: b.centerY } : null;
  }, accept ? 'spotlightAccept' : 'spotlightKeep');
  if (!center) throw new Error('answerSpotlightOffer: offer is up but its button was not found');
  await canvasClick(page, center.x, center.y);
  await waitForCondition(page, () => !!(window as any).__game.scene.getScene('City')?.children?.getByName?.('preshowChoices'), 5000);
  return true;
}

/** Clicks the Nth pre-show choice, wherever CityScene currently lays them out. */
export async function clickPreShowChoice(page: Page, index = 0): Promise<void> {
  const center = await preShowChoiceCenter(page, index);
  await canvasClick(page, center.x, center.y);
}

/** Start the show: the Tonight card (QA round 4) holds the song until Play (or its own countdown).
 *  Waits for the card, taps Play, and returns once the song has started. A no-op if it already has. */
export async function pressPlay(page: Page, timeoutMs = 45000): Promise<void> {
  // 45 s, not 15: a first-timer's practice pass may run to its 20 s watchdog before the card even
  // appears. At the old 15 s this gave up silently and the test then blamed the game.
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const state = await page.evaluate(() => {
      const s: any = (window as any).__game.scene.getScene('Rhythm');
      if (!s || !s.sys.isActive()) return 'none';
      if (s.songStarted) return 'started';
      const card = s.children.list.find((o: any) => o.type === 'Container' && o.depth === 300);
      return card ? 'card' : 'wait';
    });
    if (state === 'started' || state === 'none') return;
    if (state === 'card') { try { await clickButtonByLabel(page, 'Rhythm', 'Play'); } catch { /* the card closed itself */ } }
    await page.waitForTimeout(300);
  }
  throw new Error(`pressPlay: the song had not started after ${timeoutMs} ms`);
}

/** Taps Title's Continue once it exists. TitleScene creates it only after loadRun() resolves, so
 *  the old "wait 300 ms, tap (360, 665)" raced that async save check: on a slow WebKit runner the
 *  tap landed before the button did and the player stayed on Title (nightly 2026-10-10, iPhone 12,
 *  resume: bandCreator). Waits for the button itself and taps where it actually is. */
export async function pressContinue(page: Page, timeoutMs = 10000): Promise<void> {
  const ready = await waitForCondition(page, () => {
    const scene: any = (window as any).__game.scene.getScene('Title');
    const has = (list: any[]): boolean => list.some((o: any) => o.type === 'Container'
      && ((o.list ?? []).some((c: any) => c.type === 'Text' && String(c.text ?? '').startsWith('Continue')) || has(o.list ?? [])));
    return !!scene && scene.sys.isActive() && has(scene.children.list);
  }, timeoutMs);
  if (!ready) throw new Error('pressContinue: Title never showed a Continue button');
  await clickButtonByLabel(page, 'Title', 'Continue');
}
