import { goTo } from './ui/transition';
import Phaser from 'phaser';
import { startA11yButtons } from './ui/a11yButtons';
import { startKeyNav } from './ui/keyNav';
import { startAmbient } from './ui/ambient';
import { H, PALETTE_HEX, W } from './const';
import { TitleScene } from './ui/TitleScene';
import { BandCreatorScene } from './ui/BandCreatorScene';
import { OpeningScene } from './ui/OpeningScene';
import { VanScene } from './ui/VanScene';
import { RoutePlanScene } from './ui/RoutePlanScene';
import { HubScene } from './ui/HubScene';
import { CityScene } from './ui/CityScene';
import { RhythmScene } from './ui/RhythmScene';
import { ResultsScene } from './ui/ResultsScene';
import { ScrapbookScene } from './ui/ScrapbookScene';
import { SetlistScene } from './ui/SetlistScene';
import { GarageScene } from './ui/GarageScene';
import { ChapterScene } from './ui/ChapterScene';
import { SettingsScene } from './ui/SettingsScene';
import { HowToPlayScene } from './ui/HowToPlayScene';
import { MiniGameScene } from './ui/MiniGameScene';
import { TransitionScene } from './ui/TransitionScene';
import { audio } from './core/audio';
import { BootScene } from './ui/BootScene';
import { State } from './core/state';
import { handleBack, autoPause } from './ui/backButton';
import { saveRun, loadRun } from './core/save';
import { resumeTarget } from './game/resume';
import { CITIES } from './game/content';

/** Must match the #rotate-prompt media query in index.html. */
const ROTATE_QUERY = '(orientation: landscape) and (pointer: coarse) and (max-height: 900px)';

// Wait for the self-hosted webfonts before booting: Phaser Text drawn before a font finishes
// loading silently falls back to the browser default and never re-renders once the font
// arrives, so gating the whole boot on font-load avoids a flash of unstyled text entirely.
async function waitForFonts(): Promise<void> {
  try {
    await Promise.all([
      document.fonts.load('800 32px "Baloo 2"'),
      document.fonts.load('700 16px "Nunito"'),
    ]);
  } catch {
    // font loading API unavailable or fonts failed to load — boot anyway with fallback fonts
  }
}

// PWA install path (also the web fallback for offline play once assets are cached once). A
// missing/failing registration is never fatal — the game plays the same either way, this is
// purely additive. Skipped in dev: Vite's own dev-server caching + a stale SW fighting HMR is a
// worse experience than no SW at all while iterating.
function registerServiceWorker(): void {
  // Not on CrazyGames either: the game is served from their host, and a worker there is not ours to keep.
  if (import.meta.env.DEV || import.meta.env.MODE === 'e2e' || import.meta.env.MODE === 'crazygames' || !('serviceWorker' in navigator)) return;
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch(() => {
      // offline/PWA support degrades gracefully — the game still plays fully online.
    });
  });
}

async function boot(): Promise<void> {
  registerServiceWorker();
  await waitForFonts();

  const game = new Phaser.Game({
    type: Phaser.AUTO,
    parent: 'app',
    backgroundColor: PALETTE_HEX.night,
    // Phaser tracks ONE touch pointer by default — a second simultaneous finger is silently
    // dropped, which made two-lane chords in the rhythm charts unplayable on a phone. One
    // pointer per lane.
    input: { activePointers: 4 },
    scale: {
      mode: Phaser.Scale.FIT,
      // NO_CENTER, not CENTER_BOTH: index.html's #app is already a flex container with
      // align-items/justify-content: center (needed regardless, to host the safe-area-inset
      // padding around the canvas). Phaser's own CENTER_BOTH sets an inline margin-left/margin-top
      // on the canvas to center it WITHIN its parent — stacked on top of a parent that's already
      // centering it, the two compound: confirmed live at a wide desktop viewport (1366x768), the
      // canvas rendered at x=700.5 instead of the correct x=467, using getBoundingClientRect() —
      // exactly what you get when a flexbox centers an item that itself carries a `margin-left`
      // equal to the correct centering offset (the item's larger effective margin-box gets
      // centered, then the margin pushes the actual content further right again). One centering
      // mechanism only; the CSS flexbox already does the job correctly on its own.
      autoCenter: Phaser.Scale.NO_CENTER,
      width: W,
      height: H,
    },
    // BootScene loads real painted assets (if present) then starts Title.
    scene: [BootScene, TitleScene, BandCreatorScene, OpeningScene, RoutePlanScene, HubScene, VanScene, CityScene, RhythmScene, ResultsScene, ChapterScene, ScrapbookScene, SetlistScene, GarageScene, SettingsScene, HowToPlayScene, MiniGameScene, TransitionScene],
  });

  // Background = silence (QA round 2 #5): switching apps, locking the screen, or minimising the
  // browser suspends every sound; coming back resumes it. pagehide covers iOS app-switching,
  // which does not always fire visibilitychange first.
  document.addEventListener('visibilitychange', () => {
    audio.setBackgrounded(document.hidden);
    if (document.hidden) autoPause(game);   // back to a paused show or minigame, not a lost one (QA round 4 #3)
  });
  // Turned sideways: the rotate prompt covers the game (index.html), so a running show pauses too.
  // Headphones out, or Bluetooth in or out, mid-show: the sound now leaves from somewhere else with a
  // different delay. Pause rather than play on out loud and off the beat.
  navigator.mediaDevices?.addEventListener?.('devicechange', () => {
    if (autoPause(game)) showToast('Your audio output changed. Check Audio sync if notes feel off.');
  });
  const sideways = window.matchMedia(ROTATE_QUERY);
  sideways.addEventListener?.('change', () => { if (sideways.matches) autoPause(game); });
  // QA round 4 #8: on Android, turning landscape -> portrait fires resize while the browser still
  // reports the old, short viewport, and FIT then kept the small landscape-sized canvas. Measure
  // again once the rotation has settled.
  const refit = (): void => { for (const ms of [120, 400, 900]) window.setTimeout(() => game.scale.refresh(), ms); };
  window.addEventListener('orientationchange', refit);
  screen.orientation?.addEventListener?.('change', refit);
  sideways.addEventListener?.('change', refit);
  window.addEventListener('pagehide', () => audio.setBackgrounded(true));
  window.addEventListener('pageshow', () => audio.setBackgrounded(document.hidden));
  // Audio may only start inside a gesture, and iOS only counts these (not touchstart/pointerdown,
  // which is when every button here fires). Each one unlocks, resumes and primes (audio.gesture).
  for (const type of ['touchend', 'pointerup', 'click', 'keydown']) window.addEventListener(type, () => audio.gesture(), { passive: true });

  startA11yButtons(game);   // TalkBack can reach every button (ui/a11yButtons.ts, QA round 4 #4)
  startKeyNav(game);        // arrows / Enter / gamepad play (ui/keyNav.ts, web pivot 2026-10-11)
  startAmbient(game);       // the bands around the game column: still key-art backdrop + a per-scene tint (ui/ambient.ts)

  // Android Back / browser back: a guard history entry keeps Back inside the game (ui/backButton.ts).
  // At a root screen the first Back shows a hint and the second, within 2 s, leaves.
  try {
    history.pushState({ tourLife: true }, '');
    let armedAt = 0;
    window.addEventListener('popstate', () => {
      if (handleBack(game)) { history.pushState({ tourLife: true }, ''); return; }
      armedAt = performance.now();
      showToast('Press back again to leave Tour Life');
      window.setTimeout(() => {
        if (armedAt && performance.now() - armedAt >= 1900) { armedAt = 0; history.pushState({ tourLife: true }, ''); }
      }, 2000);
    });
  } catch { /* no history API: Back simply leaves */ }

  if (import.meta.env.DEV || import.meta.env.MODE === 'e2e') {
    (window as any).__game = game; (window as any).__audio = audio; (window as any).__state = State;
    // Modules the e2e specs call directly. They used to import('/src/...'), which only exists on a
    // dev server; the e2e suite now runs on a real build (2026-10-08).
    (window as any).__test = { saveRun, loadRun, resumeTarget, CITIES, goTo };
  }
}

/** A small hint above the game, for a moment (the Back-to-leave prompt). */
function showToast(text: string): void {
  const el = document.createElement('div');
  el.textContent = text;
  el.setAttribute('role', 'status');
  Object.assign(el.style, { position: 'fixed', left: '50%', bottom: '12%', transform: 'translateX(-50%)', background: 'rgba(26,36,54,0.92)',
    color: '#F5EBDD', padding: '10px 18px', borderRadius: '18px', font: '600 15px Nunito, system-ui, sans-serif', zIndex: '2000', pointerEvents: 'none' });
  document.body.appendChild(el);
  window.setTimeout(() => el.remove(), 1900);
}

boot();
