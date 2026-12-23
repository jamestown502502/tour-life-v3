import Phaser from 'phaser';
import { announce } from './a11yLive';
import { H, PALETTE, PALETTE_HEX, W } from '../const';
import { ensureTitleBackground, ensureRoundedRect } from '../art/sprites';
import { applyVignette, spawnFireflies, type WeatherHandle } from '../art/effects';
import { addCoverBackground } from '../art/background';
import { createButton } from './Button';
import { goTo, fadeIn } from './transition';
import { audio } from '../core/audio';
import { hasTitleTheme, onTitleThemeLoaded } from '../core/assets';
import { DEFAULT_AMBIENCE_BPM, DEFAULT_AMBIENCE_CHORDS } from '../core/musicTheory';
import { dailySeed, generateSeed } from '../core/rng';
import { State } from '../core/state';
import { loadRun, loadFromSlot, saveToSlot, loadProfile, SAVE_SLOTS, type SaveSlot } from '../core/save';
import { mergeMeta } from '../game/meta';
import { garageOpen, startEnergy } from '../game/fame';
import { freshSeed } from '../game/freshness';
import { SHARED_SEED_FLAG } from '../game/scenePool';
import type { RunState } from '../core/state';
import { hasSeenHowToPlay } from '../core/onboarding';
import { createFloatingInput, type FloatingInput } from './htmlOverlay';
import { addTextScrim, textStyle } from './textStyles';
import { resumeTarget, isResumable, continueLabel } from '../game/resume';

export class TitleScene extends Phaser.Scene {
  constructor() { super('Title'); }

  private currentSeed = generateSeed();
  private galleryOpen = false;
  private seedInput: FloatingInput | null = null;
  private fireflies: WeatherHandle | null = null;
  private saveExists = false;
  /** Which seed New Run should actually start once any overwrite-confirm is cleared — set right
   *  before requesting the confirm, since "New Run" and "Today's Tour" both fun through the
   *  same confirm dialog but start different seeds. */
  private pendingSeed = '';
  /** Today's Tour or a typed seed: shared with other players, so it must play identically (Q12). */
  private pendingShared = false;
  private typedSeed = '';

  create(): void {
    this.hydrateProfile();
    // Fresh tours: an auto seed never repeats the last finished tour's wildcard, goal or opening
    // city (src/game/freshness.ts). Typed seeds and Today's Tour are used exactly as given.
    this.currentSeed = freshSeed(State.data.meta);
    // Starts on the first tap on this screen, or when the first-launch welcome card closes: that
    // tap lands on the card, not here, so the title used to stay silent until a second tap.
    let musicStarted = false;
    const startMusic = (): void => {
      if (musicStarted) return;
      musicStarted = true;
      audio.unlock();
      // The real title theme (DESIGN.md §15.17's one allowed real-audio asset) replaces the
      // procedural bed here only — Rhythm/City/Hub's own playAmbience calls are untouched. Falls
      // back to the same procedural ambience Title always had if BootScene's load failed (the
      // hasTitleTheme() flag only flips true on a successful FILE_COMPLETE) or if Phaser's own
      // sound manager isn't Web Audio-backed for some reason (no decoded buffer in the cache).
      const themeBuffer = hasTitleTheme() ? (this.cache.audio.get('title_theme') as AudioBuffer | undefined) : undefined;
      // A long fade in. Autoplay policy means the theme cannot start until the player's first
      // tap, and that tap is often the one that also presses a button — reported live as the music
      // "coming out of nowhere". 0.8s (the default, tuned for crossfading between rhythm tracks)
      // is abrupt when it is the first sound the game has made. 2.6s reads as the room arriving.
      // `instanceof AudioBuffer` throws a ReferenceError where Web Audio does not exist at all,
      // breaking the title on first tap; audio.ts promises those browsers simply play silent.
      const isBuffer = (b: unknown): b is AudioBuffer => typeof AudioBuffer !== 'undefined' && b instanceof AudioBuffer;
      if (isBuffer(themeBuffer)) audio.playMusicTrack(themeBuffer, 0, true, 2.6);
      else {
        audio.playAmbience(DEFAULT_AMBIENCE_CHORDS, DEFAULT_AMBIENCE_BPM);
        // The theme loads in the background now (QA round 3 #1): if it lands while the title is
        // still up, it takes over from the procedural bed with the same slow fade.
        onTitleThemeLoaded(() => {
          const late = this.cache.audio.get('title_theme') as AudioBuffer | undefined;
          if (isBuffer(late) && this.sys.isActive()) audio.playMusicTrack(late, 0, true, 2.6);
        });
      }
    };
    this.input.once('pointerdown', startMusic);
    fadeIn(this);

    const bgKey = ensureTitleBackground(this);
    const bg = addCoverBackground(this, bgKey);
    applyVignette(bg);
    this.fireflies = spawnFireflies(this);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => this.fireflies?.stop());

    // The key-art wordmark (publisher polish 2026-10-12, public/brand/wordmark.webp). It carries
    // its own black brush plate, so it needs no scrim. If that one file failed to load, the
    // code-drawn title it replaced comes back.
    if (this.textures.exists('brand_wordmark')) {
      const mark = this.add.image(W / 2, 236, 'brand_wordmark').setOrigin(0.5);
      mark.setScale(430 / mark.width);
    } else {
      // applyVignette above only darkens the frame's far corners, not this central title band —
      // see addTextScrim's own doc comment for why a scrim is needed here at all.
      addTextScrim(this, W / 2, 335, 640, 220);
      this.add.text(W / 2, 260, 'Tour Life', textStyle('title')).setOrigin(0.5);
      // gold measures 2.77:1 on this scrim (just under the 3:1 large-text floor) — cream is the
      // one preset color that reliably clears it here (5.28:1), see docs/contrast-audit.md.
      this.add.text(W / 2, 320, 'Rhythm Band Sim', textStyle('h2', { color: PALETTE_HEX.cream })).setOrigin(0.5);
    }

    // Its own backing strip: the title scrim it used to sit on went with the code-drawn title
    // (2026-10-12), and over the bare painting this line measured 2.70:1 (nightly legibility check).
    addTextScrim(this, W / 2, 420, 400, 30);
    const seedLabel = this.add.text(W / 2, 420, `Custom seed: ${this.currentSeed}`, textStyle('small', { color: PALETTE_HEX.cream })).setOrigin(0.5);

    // 66, not the original 56 — (56+16)*0.5417=39 CSS px, under the 44px floor the Workstream E
    // audit fixed everywhere else it looked. Title itself wasn't in that audit's scope and was
    // missed; caught and fixed here while this section's Y layout was already being touched to
    // fit the new Today's Tour / Saves buttons in. BTN_ROW/BTN_GAP match the established 66/76
    // pattern; the touch-target arithmetic in the comment above HelpButton.ts's BTN_SIZE applies
    // identically to every button on this screen.
    const BTN_ROW = 66;
    const BTN_GAP = 76;
    let btnY = 480;

    // Close-out item 4a: one shared seed all day (UTC), featured above the "roll your own"
    // path — the game already had a "Today's tour: <seed>" line, but it pointed at a fresh
    // random seed each visit, not a real daily hook players could compare notes on.
    const todaysSeed = dailySeed();
    createButton(this, W / 2 - 160, btnY, 320, BTN_ROW, `Today's Tour — ${todaysSeed}`, () => {
      this.requestNewRun(todaysSeed, true);
    }, { fillColor: PALETTE.gold, fontSize: '16px' });
    btnY += BTN_GAP;

    // New Run / reroll side by side — freed a full row for Today's Tour above without adding
    // one, same total column height as before this pass.
    createButton(this, W / 2 - 160, btnY, 200, BTN_ROW, 'New Run', () => {
      this.requestNewRun(this.currentSeed, this.currentSeed === this.typedSeed);
    }, { fillColor: 0x3e7c7b });
    createButton(this, W / 2 + 50, btnY, 110, BTN_ROW, 'Reroll', () => {
      this.currentSeed = freshSeed(State.data.meta);
      seedLabel.setText(`Custom seed: ${this.currentSeed}`);
    }, { fillColor: 0xc4704f, fontSize: '16px' });
    btnY += BTN_GAP;

    this.buildSeedEntry(seedLabel);
    // The seed input is a real DOM <input> (position:fixed, z-index:1000 — see htmlOverlay.ts),
    // entirely outside Phaser's canvas/scene stacking. scene.pause() only halts Title's own
    // update/input loop; it does nothing to a DOM element sitting above the whole canvas, so
    // without this it floats visibly on top of Settings and How to Play alike whenever either
    // is launched over Title. Hide/show it in lockstep with Title's own pause/resume instead of
    // trying to out-position it — the fragile version of that fix is a magic Y offset that
    // breaks again the next time anything is added near this row. Registered immediately after
    // the input exists, before any button that could pause this scene (including the auto-open
    // below), so the very first pause is covered too.
    this.events.on(Phaser.Scenes.Events.PAUSE, () => { if (this.seedInput) this.seedInput.el.style.visibility = 'hidden'; });

    const continueY = btnY;
    btnY += BTN_GAP;
    // Continue only for a run that actually started (QA round 2 #1). Toggling a setting on this
    // screen saves State.data while its progress is still 'title', and Continue then "resumed" to
    // the Title screen itself: the app appeared to refresh and nothing started. The label says
    // where Continue goes, so returning players know before they tap.
    // QA round 4 #1 ("Continue the game button is missing"): the slot used to stay an empty gap
    // until a save loaded, and for good when there was none. It now always holds a Continue: the
    // real one when a tour is saved, otherwise a quiet one that says how saving works.
    loadRun().then((saved) => {
      if (saved) State.data.meta = mergeMeta(State.data.meta, saved.meta);
      if (!this.sys.isActive()) return;
      const resumable = !!saved && isResumable(saved);
      this.saveExists = resumable;
      if (resumable && saved) {
        createButton(this, W / 2 - 160, continueY, 320, BTN_ROW, `Continue: ${continueLabel(saved)}`, () => {
          saved.meta = mergeMeta(saved.meta, State.data.meta);
          State.data = saved;
          audio.applyVolumes(saved.accessibility.volumes);
          const { key, data } = resumeTarget(saved.progress, saved.flags);
          goTo(this, key, data);
        }, { fillColor: 0xd9a441, fontSize: '17px' });
      } else {
        createButton(this, W / 2 - 160, continueY, 320, BTN_ROW, 'Continue (no tour yet)', () => {
          this.showNoSaveHint();
        }, { fillColor: 0x6b6b6b, fontSize: '17px' });
      }
    });

    createButton(this, W / 2 - 160, btnY, 320, BTN_ROW, 'Settings', () => {
      this.scene.launch('Settings', { returnTo: 'Title' });
      this.scene.pause();
    }, { fillColor: 0x8fb7c9 });
    btnY += BTN_GAP;

    // Gallery and the Setlist (Encore mode, 2026-12-20) share a row: the column is already at the
    // safe line.
    createButton(this, W / 2 - 160, btnY, 155, BTN_ROW, 'Tour Gallery', () => this.toggleGallery(), { fillColor: 0x4a2c40, fontSize: '16px' });
    createButton(this, W / 2 + 5, btnY, 155, BTN_ROW, 'Setlist', () => goTo(this, 'Setlist'), { fillColor: 0xc4704f, fontSize: '18px' });
    btnY += BTN_GAP;

    // The garage opens after the first finished tour and shares the Saves row from then on.
    const garage = garageOpen(State.data.meta);
    createButton(this, W / 2 - 160, btnY, garage ? 155 : 320, BTN_ROW, 'Saves', () => this.openSavesPicker(), { fillColor: 0x6b8a5a });
    if (garage) createButton(this, W / 2 + 5, btnY, 155, BTN_ROW, 'Garage', () => goTo(this, 'Garage'), { fillColor: PALETTE.teal, fontSize: '18px' });

    // Small, non-primary — sits below the seed-entry UI, not competing with New Run/Continue.
    createButton(this, W / 2 - 120, 1090, 240, 54, 'How to Play', () => this.openHowToPlay(), { fillColor: 0x8a6fa3, fontSize: '18px' });

    // First run auto-opens How to Play — but NOT in this tick. openHowToPlay() pauses Title, and a
    // paused scene still renders while it stops updating, so the camera fade-in started at the top
    // of create() would freeze at alpha 0 forever: a brand-new player's first impression of the
    // game would be the overlay on a bare navy rectangle, with the painted title never appearing
    // behind it at all. Measured on the live site at standard deviation 0.00 across the backdrop.
    //
    // Do not WAIT for the fade — cancel it. Both earlier attempts here tied the overlay to elapsed
    // time (a 700ms delayedCall, then FADE_IN_COMPLETE) and both were flaky for the same reason:
    // a Phaser camera fade and a scene timer BOTH advance on clamped frame delta, not wall clock,
    // so on a frame-starved machine a 250ms fade can take many real seconds and the overlay misses
    // the test's 8s window. There is nothing to fade FROM on a first run anyway — this is the first
    // screen after boot. resetFX() drops the camera straight to fully visible, so the title renders
    // painted and the card opens over it in the same tick, identically at 4fps and at 120fps.
    if (!hasSeenHowToPlay()) {
      this.cameras.main.resetFX();
      this.openHowToPlay(true);   // the short welcome; the full guide is one tap from it
    }

    this.events.on(Phaser.Scenes.Events.RESUME, () => {
      startMusic();
      fadeIn(this);
      if (this.seedInput) this.seedInput.el.style.visibility = 'visible';
    });
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => this.seedInput?.destroy());
  }

  /** Brings back the player's progress and settings from their profile (src/core/save.ts), so a
   *  reload never starts them from zero tours with default settings. Settings are only taken on a
   *  fresh page load: mid-session, the ones in memory are the newest. */
  private hydrateProfile(): void {
    const profile = loadProfile();
    State.data.meta = mergeMeta(State.data.meta, profile.meta);
    if (State.data.seed === 'unseeded' && profile.accessibility) {
      State.data.accessibility = profile.accessibility;
      audio.applyVolumes(profile.accessibility.volumes);
    }
  }

  private openHowToPlay(welcome = false): void {
    this.scene.launch('HowToPlay', { returnTo: 'Title', welcome });
    this.scene.pause();
  }

  /** New Run and Today's Tour both fun through the same overwrite-confirm when a save exists —
   *  this is the one entry point for "start a fresh run with this seed", threading the chosen
   *  seed through pendingSeed so the confirm dialog (or the direct start, if there's nothing to
   *  overwrite) starts the RIGHT seed rather than always the custom one. */
  private requestNewRun(seed: string, shared = false): void {
    this.pendingSeed = seed;
    this.pendingShared = shared;
    if (this.saveExists) {
      this.showOverwriteConfirm();
    } else {
      this.startNewRun(seed, shared);
    }
  }

  private startNewRun(seed: string, shared: boolean): void {
    State.newRun(seed);
    State.applyStatDeltas({ energy: startEnergy(State.data.meta, shared) });
    if (shared) State.addFlag(SHARED_SEED_FLAG);
    goTo(this, 'BandCreator');
  }

  private showOverwriteConfirm(): void {
    const w = 560, h = 260;
    const x = W / 2 - w / 2, y = H / 2 - h / 2;
    const container = this.add.container(0, 0).setDepth(200);
    const overlay = this.add.rectangle(0, 0, W, this.cameras.main.height, 0x000000, 0.6).setOrigin(0, 0).setInteractive();
    // Swallow taps on the backdrop so they can't fall through to a button underneath the modal.
    overlay.on('pointerdown', (_p: Phaser.Input.Pointer, _x: number, _y: number, event: { stopPropagation: () => void }) => event.stopPropagation());
    const cardKey = ensureRoundedRect(this, w, h, 22);
    const card = this.add.image(x, y, cardKey).setOrigin(0, 0).setTint(PALETTE.sand);
    const border = this.add.graphics().lineStyle(2, PALETTE.gold, 0.6).strokeRoundedRect(x, y, w, h, 22);
    const message = this.add.text(x + w / 2, y + 60, 'Start a new tour?\nYour current tour will be overwritten.',
      textStyle('dialogue', { fontSize: '20px', align: 'center', lineSpacing: 6 })).setOrigin(0.5);
    container.add([overlay, card, border, message]);
    const close = () => container.destroy();
    const cancelBtn = createButton(this, x + 40, y + h - 80, 220, 54, 'Cancel', close, { fillColor: 0x8fb7c9 });
    const confirmBtn = createButton(this, x + w - 260, y + h - 80, 220, 54, 'Start new tour', () => {
      close();
      this.startNewRun(this.pendingSeed, this.pendingShared);
    }, { fillColor: 0xc4704f });
    container.add([cancelBtn, confirmBtn]);
  }

  /** A tap on Continue with nothing saved yet: say how saving works, for a moment. */
  private showNoSaveHint(): void {
    const t = this.add.text(W / 2, 0, 'No tour in progress yet. Start a New Run: your tour saves itself as you play, and Continue will bring you back.',
      textStyle('small', { fontSize: '16px', color: PALETTE_HEX.cream, align: 'center', wordWrap: { width: W - 140 } })).setOrigin(0.5, 0).setDepth(210);
    const bg = this.add.rectangle(W / 2, 0, W - 100, t.height + 28, 0x2b3a55, 0.95).setOrigin(0.5, 0).setDepth(209).setStrokeStyle(2, PALETTE.gold);
    bg.setY(150); t.setY(164);
    announce(t.text);
    this.time.delayedCall(4200, () => { t.destroy(); bg.destroy(); });
  }

  /** 3 manual save slots (separate from the auto-save Continue uses) — close-out item 3b.
   *  Loads all 3 slots' summaries fresh every open rather than caching, so a Save in this same
   *  session immediately reflects in the row without extra bookkeeping. */
  private async openSavesPicker(): Promise<void> {
    const existing = this.children.getByName('savesPanel');
    if (existing) { existing.destroy(); return; }
    await this.buildSavesPanel();
  }

  /** Destroys and rebuilds the panel unconditionally (unlike openSavesPicker, which toggles) —
   *  used after a save completes, so the row's summary reflects what was just written. */
  private async refreshSavesPanel(): Promise<void> {
    this.children.getByName('savesPanel')?.destroy();
    await this.buildSavesPanel();
  }

  private async buildSavesPanel(): Promise<void> {
    const summaries = await Promise.all(SAVE_SLOTS.map((slot) => loadFromSlot(slot)));

    const w = 620, h = 560;
    const x = W / 2 - w / 2, y = H / 2 - h / 2;
    const panel = this.add.container(0, 0).setName('savesPanel').setDepth(200);
    const overlay = this.add.rectangle(0, 0, W, this.cameras.main.height, 0x000000, 0.6).setOrigin(0, 0).setInteractive();
    overlay.on('pointerdown', (_p: Phaser.Input.Pointer, _x: number, _y: number, event: { stopPropagation: () => void }) => event.stopPropagation());
    const cardKey = ensureRoundedRect(this, w, h, 22);
    const card = this.add.image(x, y, cardKey).setOrigin(0, 0).setTint(PALETTE.sand);
    const border = this.add.graphics().lineStyle(2, PALETTE.gold, 0.6).strokeRoundedRect(x, y, w, h, 22);
    const title = this.add.text(x + w / 2, y + 36, 'Saves', textStyle('h2', { color: PALETTE_HEX.plum })).setOrigin(0.5);
    panel.add([overlay, card, border, title]);

    SAVE_SLOTS.forEach((slot, i) => {
      const rowY = y + 90 + i * 130;
      const saved = summaries[i];
      const summary = summarizeSave(saved);
      panel.add(this.add.text(x + 30, rowY, `Slot ${slot}`, textStyle('h2', { fontSize: '20px', color: PALETTE_HEX.plum })));
      panel.add(this.add.text(x + 30, rowY + 32, summary, textStyle('body', {
        fontSize: '16px', color: PALETTE_HEX.plum, wordWrap: { width: w - 60 },
      })));
      const saveBtn = createButton(this, x + w - 470, rowY + 62, 210, 56, 'Save here', async () => {
        if (saved) {
          this.showSlotOverwriteConfirm(slot);
        } else {
          await saveToSlot(slot, State.data);
          await this.refreshSavesPanel();
        }
      }, { fillColor: 0x3e7c7b, fontSize: '15px' });
      const loadBtn = createButton(this, x + w - 240, rowY + 62, 210, 56, saved ? 'Load' : 'Empty', async () => {
        if (!saved) return;
        saved.meta = mergeMeta(saved.meta, State.data.meta);
        State.data = saved;
        audio.applyVolumes(saved.accessibility.volumes);
        const { key, data } = resumeTarget(saved.progress, saved.flags);
        panel.destroy();
        goTo(this, key, data);
      }, { fillColor: saved ? 0xd9a441 : 0x8a8a8a, fontSize: '15px' });
      panel.add([saveBtn, loadBtn]);
    });

    const closeBtn = createButton(this, x + w / 2 - 110, y + h - 66, 220, 54, 'Close', () => panel.destroy(), { fillColor: 0x8fb7c9 });
    panel.add(closeBtn);
  }

  private showSlotOverwriteConfirm(slot: SaveSlot): void {
    const w = 560, h = 240;
    const x = W / 2 - w / 2, y = H / 2 - h / 2;
    const container = this.add.container(0, 0).setDepth(220);
    const overlay = this.add.rectangle(0, 0, W, this.cameras.main.height, 0x000000, 0.7).setOrigin(0, 0).setInteractive();
    overlay.on('pointerdown', (_p: Phaser.Input.Pointer, _x: number, _y: number, event: { stopPropagation: () => void }) => event.stopPropagation());
    const cardKey = ensureRoundedRect(this, w, h, 22);
    const card = this.add.image(x, y, cardKey).setOrigin(0, 0).setTint(PALETTE.sand);
    const message = this.add.text(x + w / 2, y + 60, `Overwrite Slot ${slot}?\nThat save will be replaced.`,
      textStyle('dialogue', { fontSize: '20px', align: 'center', lineSpacing: 6 })).setOrigin(0.5);
    container.add([overlay, card, message]);
    const close = () => container.destroy();
    const cancelBtn = createButton(this, x + 40, y + h - 80, 220, 54, 'Cancel', close, { fillColor: 0x8fb7c9 });
    const confirmBtn = createButton(this, x + w - 260, y + h - 80, 220, 54, 'Overwrite', async () => {
      close();
      await saveToSlot(slot, State.data);
      await this.refreshSavesPanel();
    }, { fillColor: 0xc4704f });
    container.add([cancelBtn, confirmBtn]);
  }

  /** One row, read left to right (QA round 3 #10): a label above, then the field and its button
   *  side by side at the same height, clear of the Saves button above. The field used to float
   *  alone between Saves and its button, and on a phone its text overflowed the box. */
  private buildSeedEntry(seedLabel: Phaser.GameObjects.Text): void {
    const rowY = 1006, rowH = 60;
    addTextScrim(this, W / 2, 960, 330, 34, 0.82);
    this.add.text(W / 2, 960, 'Have a seed? Replay it:', textStyle('small', { fontSize: '16px', color: PALETTE_HEX.cream })).setOrigin(0.5);
    this.seedInput = createFloatingInput(this, W / 2 - 80, rowY + rowH / 2, 320, 'Paste a seed', rowH, true);
    createButton(this, W / 2 + 92, rowY, 148, rowH, 'Use seed', () => {
      const val = this.seedInput?.el.value.trim();
      if (val) {
        this.currentSeed = val;
        this.typedSeed = val;
        seedLabel.setText(`Custom seed: ${this.currentSeed}`);
      }
    }, { fillColor: 0x3e7c7b, fontSize: '18px' });
  }

  private toggleGallery(): void {
    this.galleryOpen = !this.galleryOpen;
    const existing = this.children.getByName('galleryPanel');
    if (existing) { existing.destroy(); return; }
    if (!this.galleryOpen) return;
    const panel = this.add.container(0, 0).setName('galleryPanel').setDepth(200);
    // QA #6: the panel used to cover its own toggle button with no way out. Tap outside or Close.
    const backdrop = this.add.rectangle(0, 0, W, this.cameras.main.height, 0x000000, 0.5).setOrigin(0, 0).setInteractive();
    backdrop.on('pointerdown', () => this.toggleGallery());
    const bg = this.add.rectangle(60, 200, W - 120, 700, 0x2b3a55, 0.96).setOrigin(0, 0).setInteractive();
    bg.on('pointerdown', (_p: Phaser.Input.Pointer, _x: number, _y: number, event: { stopPropagation: () => void }) => event.stopPropagation());
    panel.add([backdrop, bg]);
    panel.add(createButton(this, W / 2 - 110, 200 + 700 - 84, 220, 60, 'Close', () => this.toggleGallery(), { fillColor: 0x8fb7c9 }));
    const history = State.data.meta.runHistory;
    const title = this.add.text(W / 2, 230, `${State.data.meta.completedRuns} tours completed`, textStyle('h2', { color: PALETTE_HEX.gold })).setOrigin(0.5);
    panel.add(title);
    if (history.length === 0) {
      panel.add(this.add.text(W / 2, 300, 'No completed tours yet.', textStyle('body')).setOrigin(0.5));
    } else {
      history.slice(-8).reverse().forEach((entry, i) => {
        const t = this.add.text(90, 280 + i * 60, `${entry.bandName} — ${entry.endingId.replace(/_/g, ' ')}\n${entry.tags.join(', ')}`,
          textStyle('body', { fontSize: '16px', lineSpacing: 4 }));
        panel.add(t);
      });
    }
  }
}

function summarizeSave(saved: RunState | null): string {
  if (!saved) return 'Empty';
  const band = saved.band.name || 'Unnamed band';
  const stop = saved.route[saved.currentCityIndex];
  const where = saved.progress.screen === 'scrapbook' ? 'Tour complete' : stop ? `en route (${stop.cityId})` : 'just starting';
  return `${band} — ${where}`;
}

