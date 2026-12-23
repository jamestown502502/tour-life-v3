import Phaser from 'phaser';
import {
  H, PALETTE, PALETTE_HEX, W, RHYTHM_LEAD_MS, RHYTHM_HIT_LINE_Y, RHYTHM_SPAWN_Y, RHYTHM_LANE_W, RHYTHM_LANE_X_START,
  PRACTICE_PASS_WATCHDOG_MS,
} from '../const';
import { ensureCueIcon, ensureCrowdFigure, ensureHitLineGlow, ensureHoldRibbon, ensureLaneTextures, ensureNoteGems, ensureRhythmStageBackdrop, BANDMATE_BASE } from '../art/sprites';
import { addCoverBackground } from '../art/background';
import { spawnPerfectSpark, comboPop, hitstop, shake, spawnRingPulse, spawnConfetti, spawnShards, spawnSignature } from '../art/effects';
import { laneMate, noteTint, mateMoodFor, glowAlpha, backRowFilled, lightRigFor, stageLite, LANE_KEYS, MATE_REST_MOOD, timingHint,
  noteShapeFor, beatPulse, pulseAllowed, signatureFor, type NoteShape } from '../game/stage';
import { goTo, fadeIn } from './transition';
import { createButton } from './Button';
import { State } from '../core/state';
import { audio, type SfxName } from '../core/audio';
import { metronomeBeat } from '../game/listening';
import { inputTime, SilenceWatch } from '../game/songClock';
import { timingWord } from '../game/rhythm';
import { autoPause } from './backButton';
import { getCity, getSong } from '../game/content';
import { songForVisit, visitIndexFor } from '../game/setlist';
import {
  adjustedHitMs, buildPerformanceResult, letterGrade, combineHoldJudgement, effectiveWindows, judgeHit,
  pickArrangement, scoreForHit, type HitJudgement, type LetterGrade, type PerformanceContext,
} from '../game/rhythm';
import type { ChartCue, ChartNote, ChoiceCueType } from '../../content/schema';
import { saveProfile, saveRun } from '../core/save';
import { fansOf, hasGear, noteShow, stageFor, type StageTier } from '../game/fame';
import { buildTierStage, thinTierStage, updateTierRows, type TierStage } from './stageTier';
import { hardChart, hardUnlocked, noteSongPlayed, practiceSlice, recordEncore, type EncoreRun } from '../game/encore';
import { recordShow } from '../game/memory';
import { showBandFor } from '../game/social';
import { textStyle } from './textStyles';
import { parseChordProgression } from '../core/musicTheory';
import { addHelpButton } from './HelpButton';
import { addMenuButton } from './MenuButton';
import { hasRealAsset } from '../core/assets';
import {
  hasSeenRhythmTutorial, markRhythmTutorialSeen, hasEverOpenedSettings,
  hasSeenHoldHint, markHoldHintSeen, hasSeenCueHint, markCueHintSeen,
} from '../core/onboarding';
import type { RhythmMode } from '../core/state';
import type { CityDef, SongDef } from '../../content/schema';
import { stageSection, bandPerks, showGoalFor, goalMet, chartPatternFor, remapLane, wildcardNight, goalReward, PATTERN_LABEL, bandmateHelpRows, goalProgressText, goalLost, goalRewardLine, type BandPerks, type ShowGoal, type GoalProgress, type WildcardNight } from '../game/showcraft';
import { announce } from './a11yLive';
import { ensurePortrait } from '../art/sprites';
/** How long the Tonight card waits before starting the song on its own. */
const TONIGHT_CARD_MS = 9000;
import { wildcardFor } from '../game/wildcard';
import { routeArcRole } from '../game/route';
import { stamp } from '../art/juice';
import { spotlightPlan, spotlightAfterLine, BANDMATE_NAME } from '../game/spotlight';
import { trayEffects, trayFor, trayResultLine, pieceLine, type TrayEffects } from '../game/tonightTray';
import type { BandmateId } from '../../content/schema';
import { SongClock, countInLabel } from '../game/songClock';
import { releaseSongTrack } from '../core/songTracks';

const HIT_LINE_Y = RHYTHM_HIT_LINE_Y;
const SPAWN_Y = RHYTHM_SPAWN_Y;
// Addendum v2, Item 7: how many named crowd members each city's real asset set authors (also
// the code-drawn fallback's figure count, unchanged from before this pass).
const CROWD_MEMBER_COUNT = 5;
const LANE_X_START = RHYTHM_LANE_X_START;
const LANE_W = RHYTHM_LANE_W;
const HOLD_RAIL_W = 82;
const CUE_LABELS: Record<ChoiceCueType, string> = {
  pull_back: 'Pull back', build: 'Build', invite_crowd: 'Invite the crowd', improvise: 'Improvise', spotlight_bandmate: 'Spotlight a bandmate',
};
const COMBO_MILESTONES = [10, 25, 50];
const COMBO_STAMPS: Record<number, string> = { 10: 'Warming up!', 25: 'Lit up!', 50: 'On fire!' };
const JUDGEMENT_LABEL: Record<HitJudgement, string> = { perfect: 'Perfect!', good: 'Good', ok: 'OK', miss: 'Miss' };
const JUDGEMENT_COLOR: Record<HitJudgement, number> = {
  perfect: PALETTE.gold, good: PALETTE.cream, ok: PALETTE.sky, miss: PALETTE.softRed,
};
const JUDGEMENT_HEX: Record<HitJudgement, string> = {
  // softRed itself measures 2.56:1 against this scene's night background — under the 3:1 floor
  // even for this popup's large bold text. This lighter tint (still reads as "miss") clears it
  // at ~3.7:1; only the popup text uses it — JUDGEMENT_COLOR's softRed (the lane-flash fill,
  // not text) is untouched.
  perfect: PALETTE_HEX.gold, good: PALETTE_HEX.cream, ok: PALETTE_HEX.sky, miss: '#E27272',
};

interface NoteState {
  note: ChartNote;
  judged: boolean;
  sprite?: Phaser.GameObjects.Image;
  holding?: boolean;
  holdStartDelta?: number;
  holdStartAt?: number;
  /** Whatever is holding it down: a pointer id, a key, or autoplay. Only that one lets it go (Q2). */
  holdOwner?: string;
}
interface CueState { cue: ChartCue; handled: boolean; banner?: Phaser.GameObjects.Container; }

/** The five painted fans per city, by slot, named to match who each painting shows. */
const CROWD_NAMES: Record<string, string[]> = {
  berlin: ['Klaus', 'Nia', 'Brigitte', 'Arjun', 'Sasha'],
  lisbon: ['Rita', 'Tiago', 'Wilson', 'Leonor', 'Joaquim'],
  tokyo: ['Yui', 'Ren', 'Keiko', 'Aoi', 'Hiroshi'],
  mexico_city: ['Camila', 'Arturo', 'Mateo', 'Rosa', 'Alex'],
};

export class RhythmScene extends Phaser.Scene {
  constructor() { super('Rhythm'); }

  private cityId!: string;
  private notes: NoteState[] = [];
  private cues: CueState[] = [];
  private judgements: HitJudgement[] = [];
  private expressionChoices: ChoiceCueType[] = [];
  private combo = 0;
  private comboMilestonesShown = new Set<number>();
  private score = 0;
  private startTime = 0;
  /** False until beginRealSong() has actually loaded a chart and set startTime. update() must not
   *  be able to END a song that never STARTED — see the guard in update() for why it could. */
  private songStarted = false;
  private leadMs: number = RHYTHM_LEAD_MS.standard;
  private pxPerMs = (HIT_LINE_Y - SPAWN_Y) / RHYTHM_LEAD_MS.standard;
  private scoreText!: Phaser.GameObjects.Text;
  private comboText!: Phaser.GameObjects.Text;
  private cityLabel!: Phaser.GameObjects.Text;
  private crowdFigures: Phaser.GameObjects.Image[] = [];
  private hasRealCrowd = false;
  private laneFlashes: Phaser.GameObjects.Rectangle[] = [];
  private crowd = 40;
  private finished = false;
  private assistBeat = -1;
  private tickWall = 0;
  private silence = new SilenceWatch();
  private ctx!: PerformanceContext;
  private activeHolds = new Map<number, NoteState>();
  /** Which visit to this city tonight is (0 first, 1 return), fixed at create(). */
  private visit = 0;
  /** Set when the Setlist started this song (game/encore.ts): replayed outside the tour, so it
   *  touches no stats, flags or city memory, only the profile's Setlist records. */
  private encore: EncoreRun | null = null;
  /** Notes With Character (2026-12-20): the instrument-shaped note faces, the hit line and a
   *  wash that pulse on the beat, and whether this song's signature moment has played. */
  private gems: Record<NoteShape, string> | null = null;
  private hitLine: Phaser.GameObjects.Image | null = null;
  private beatWash: Phaser.GameObjects.Rectangle | null = null;
  private signatureDone = false;
  /** The Day Builds the Show (game/tonightTray.ts): what today added, who still has a miss to
   *  cover, and whether the mid-song cheer has come. Set fresh in create(). */
  private tray!: TrayEffects;
  private coverQueue: BandmateId[] = [];
  private trayMomentDone = true;
  /** Lanes currently pressed (finger or key). QA #3: press-and-hold that started a little early
   *  used to do nothing at all — attemptHit only fires on the down edge, so a held finger never
   *  met the hold note. update() now arms the hold the moment the note enters the window. */
  private laneDown = new Map<number, string>();
  /** The show's clock, following the music (src/game/songClock.ts). null until the song starts. */
  private clock: SongClock | null = null;
  /** The chart's now (clock.now), read by everything that times or judges a note. */
  private chartNow = 0;
  /** Resume count-in (Q3): real-time start (performance.now) while "3 2 1" shows, else 0. */
  private countInStartedAt = 0;
  private countInText: Phaser.GameObjects.Text | null = null;
  private bpm = 100;
  /** Note textures, looked up once per show instead of once per note per frame (Q19). */
  private laneTex: ReturnType<typeof ensureLaneTextures> | null = null;
  private tutorialActive = false;
  private forceRelaxedFirstSong = false;
  /** Practice-pass hand-off guard: see create()'s watchdog comment. 0 = no watchdog armed. */
  private practiceWatchdogUntil = 0;
  private practiceHandedOff = false;
  private practiceHandOff: (() => void) | null = null;
  private holdHintShown = false;
  private cueHintShown = false;
  // The stage (src/game/stage.ts, 2026-11-10): the band under their lanes, the back row of the
  // crowd, the glow on the hit line, the city's lights, and the key letters for keyboard players.
  private mateFaces: Phaser.GameObjects.Image[] = [];
  private backRow: Phaser.GameObjects.Image[] = [];
  /** The stage this band's fans have earned (game/fame.ts), and what it adds around the show. */
  private tier!: StageTier;
  private tierStage: TierStage = { rows: [], lights: [] };
  private comboGlow: Phaser.GameObjects.Rectangle[] = [];
  private stageLights: Phaser.GameObjects.Container | null = null;
  private keyBadges: Phaser.GameObjects.Container | null = null;
  private stageIsLite = false;
  private finaleDone = false;
  /** Tap time minus note time for every tap note landed tonight (stage.ts timingHint). */
  private hitDeltas: number[] = [];
  // 2026-10-07: the show as the climax (src/game/showcraft.ts)
  private perks!: BandPerks;
  private goal!: ShowGoal;
  private night!: WildcardNight;
  private shieldLeft = 0;
  private goalShown = false;
  private goalChip: Phaser.GameObjects.Text | null = null;
  private goalChipBg: Phaser.GameObjects.Rectangle | null = null;
  private perkSaidAt: Record<string, number> = {};
  /** Tonight's Spotlight Bridge, if a bandmate was given it (src/game/spotlight.ts). */
  private spotPlan: ReturnType<typeof spotlightPlan> = null;
  private spotLayer: Phaser.GameObjects.Container | null = null;
  private spotDone = false;
  /** Section lighting (stageSection): a wash over the lanes that follows the song's shape. */
  private sectionWash: Phaser.GameObjects.Rectangle | null = null;
  private section = '';
  private noteSpan = { first: 0, last: 0 };
  private chartPrepared = false;
  private progress: GoalProgress = { bestStreak: 0, holdsDropped: 0, cuesTaken: 0, cuesTotal: 0, misses: 0, crowdPeak: 0, holdsTotal: 0 };

  init(data: { cityId: string; encore?: EncoreRun }): void {
    this.cityId = data.cityId;
    this.encore = data.encore ?? null;
    this.notes = [];
    this.cues = [];
    this.judgements = [];
    this.expressionChoices = [];
    this.combo = 0;
    this.comboMilestonesShown = new Set();
    this.score = 0;
    this.crowd = Math.round(State.data.stats.harmony * 0.4 + 20);
    this.finished = false;
    // startTime was NEVER reset here. Combined with notes=[] above (so
    // longestNoteEndSeconds() returns 0) and finished=false, a single update() tick before
    // beginRealSong() runs computes t from a STALE-or-zero startTime — t is then the whole
    // elapsed game clock — and t > 0 + 1.5 fires finish() instantly. That is a song ending
    // before it ever began: the scene appears for well under a second and hands straight back
    // to the VN with an all-miss result.
    this.startTime = 0;
    this.songStarted = false;
    this.activeHolds = new Map();
    this.laneDown = new Map();
    this.clock = null;
    this.chartNow = 0;
    this.countInStartedAt = 0;
    this.countInText = null;
    this.laneTex = null;
    this.tutorialActive = false;
    this.forceRelaxedFirstSong = false;
    this.holdHintShown = false;
    this.cueHintShown = false;
    this.practiceWatchdogUntil = 0;
    this.practiceHandedOff = false;
    this.practiceHandOff = null;
    // Phaser reuses this scene instance across visits — images from the last visit are
    // destroyed on shutdown but the arrays themselves aren't cleared automatically, so a stale
    // reference here would crash the next updateCrowdFigures()/lane-flash call.
    this.crowdFigures = [];
    this.laneFlashes = [];
    this.mateFaces = [];
    this.backRow = [];
    this.tier = stageFor(fansOf(State.data.meta));
    this.tierStage = { rows: [], lights: [] };
    this.comboGlow = [];
    this.stageLights = null;
    this.keyBadges = null;
    this.stageIsLite = false;
    this.finaleDone = false;
    this.hitDeltas = [];
    this.goalShown = false;
    this.goalChip = null;
    this.goalChipBg = null;
    this.perkSaidAt = {};
    this.spotPlan = null;
    this.spotLayer = null;
    this.spotDone = false;
    this.sectionWash = null;
    this.section = '';
    this.chartPrepared = false;
    this.gems = null;
    this.hitLine = null;
    this.beatWash = null;
    this.signatureDone = false;
    this.progress = { bestStreak: 0, holdsDropped: 0, cuesTaken: 0, cuesTotal: 0, misses: 0, crowdPeak: 0, holdsTotal: 0 };
  }

  /** Tonight's timing windows: the player's mode and wiggle room, widened if Phillip is close. */
  private windows() {
    const w = effectiveWindows(this.currentRhythmMode(), State.data.accessibility.wiggleRoom);
    const k = this.perks?.windowScale ?? 1;
    return { perfect: w.perfect * k, good: w.good * k, ok: w.ok * k };
  }

  create(): void {
    fadeIn(this);
    const city = getCity(this.cityId);
    // Which of the city's two songs tonight is: the seed picks the opener, and the return leg
    // always plays the other one, so a city never repeats a song (src/game/setlist.ts).
    const visit = this.encore ? 0 : visitIndexFor(city.id, (State.data.cityMemories ?? []).filter((m) => m.firstShowRecorded).map((m) => m.cityId));
    const song = getSong(this.encore ? this.encore.songId : songForVisit(city, State.data.seed, visit));

    // Decide the tutorial + timing mode up front: lead time (and so fall speed) depends on it.
    this.tutorialActive = !this.encore && !hasSeenRhythmTutorial();
    // Wide windows + slow fall for a first-timer's first real song, but only if they've never
    // touched Settings — a returning player's own configured rhythmMode always wins.
    this.forceRelaxedFirstSong = this.tutorialActive && !hasEverOpenedSettings();
    this.leadMs = RHYTHM_LEAD_MS[this.currentRhythmMode()];
    this.pxPerMs = (HIT_LINE_Y - SPAWN_Y) / this.leadMs;

    // Addendum v2, Item 10: the city's painted stage replaces the flat navy rectangle when a
    // real bg_rhythm_<cityId> asset exists (generated with a deliberately dark/low-contrast
    // middle third so notes and judgement text stay legible over it); falls back to the
    // original flat night rect otherwise — same graceful seam every other background uses.
    this.visit = visit;
    // Who is on your side tonight, what tonight asks, and what the tour's wildcard brings to it.
    this.perks = bandPerks(State.data.relationships);
    this.goal = showGoalFor(State.data.seed, city.id, visit);
    const stopIndex = Math.max(0, State.data.currentCityIndex);
    this.night = wildcardNight(wildcardFor(State.data.seed).id, routeArcRole(stopIndex, State.data.route.length));
    this.shieldLeft = this.perks.comboShield;
    // An encore replays a song, not a day: no tray.
    this.tray = trayEffects(this.encore ? undefined : State.data.tonight, city.id);
    this.coverQueue = [...this.tray.covers];
    this.shieldLeft += this.coverQueue.length;
    this.trayMomentDone = this.tray.moments.length === 0;
    this.crowd = Phaser.Math.Clamp(this.crowd + this.perks.crowdStart + this.night.crowdStart + this.tray.crowdStart, 0, 100);
    const stageBgKey = ensureRhythmStageBackdrop(this, city.id, visit);
    addCoverBackground(this, stageBgKey);
    if (hasRealAsset(stageBgKey)) this.veilStageBackdrop();
    const tex = ensureLaneTextures(this, LANE_W);
    for (let l = 0; l < song.lanes; l++) {
      this.add.image(LANE_X_START + l * LANE_W, 0, tex.lane).setOrigin(0, 0);
      // One flash overlay per lane, kept invisible until a hit lands in that lane.
      const flash = this.add.rectangle(LANE_X_START + l * LANE_W, 0, LANE_W, H, PALETTE.gold, 1)
        .setOrigin(0, 0).setAlpha(0).setDepth(5);
      this.laneFlashes.push(flash);
    }
    const hitLineKey = ensureHitLineGlow(this, LANE_W * song.lanes);
    this.hitLine = this.add.image(LANE_X_START, HIT_LINE_Y - 14, hitLineKey).setOrigin(0, 0).setDepth(6);
    // The stage breathes on the beat: a faint wash of the city's light over the lanes (pulseStage).
    this.beatWash = this.add.rectangle(LANE_X_START, 0, LANE_W * song.lanes, HIT_LINE_Y - 30, lightRigFor(city.id).colors[0], 1)
      .setOrigin(0, 0).setAlpha(0).setDepth(2).setBlendMode(Phaser.BlendModes.ADD).setName('beatWash');
    this.buildStage(city.id, song.lanes);

    this.scoreText = this.add.text(24, 24, 'Score: 0', textStyle('h2', { fontSize: '22px', color: PALETTE_HEX.cream })).setDepth(50);
    this.comboText = this.add.text(24, 56, '', textStyle('h2', { fontSize: '20px' })).setDepth(50);
    // Top-right cluster: city/arrangement label, then the crowd meter, both kept left of the
    // "?" help button (which occupies the last ~100px of the top edge).
    this.cityLabel = this.add.text(W - 110, 24, '', textStyle('small')).setOrigin(1, 0).setDepth(50);
    addHelpButton(this, 'Tap notes as they reach the gold line. Hold notes: press and hold. Choice cues: tap the banner. Score never blocks the story.');
    // Below the Score/Combo text (which ends ~y76), not overlapping it. Each lane's actual tap
    // zone (below) only spans HIT_LINE_Y-160 to +140 (y:820-1120) — the top of the screen where
    // this sits is not part of any lane's interactive area, so this doesn't risk an accidental
    // pause mid-song the way a button placed nearer the hit line would.
    // Pausing mid-song: Settings holds the AudioContext, and the chart follows the audio clock
    // (src/game/songClock.ts), so both stop together and resume together after a count-in.
    addMenuButton(this, 'Rhythm', 86);

    // Addendum v2, Item 7: the crowd moved from a small top-right meter to real bodies standing
    // at the very bottom of the screen, well clear of the falling notes/judgement text (which
    // live between SPAWN_Y=160 and HIT_LINE_Y=980) — a non-interactive image here doesn't
    // intercept taps meant for a lane's zone either way, so this is a pure visual placement
    // choice, not a hit-testing one. Each of the 5 slots is a DIFFERENT authored crowd member for
    // this city (crowd_<cityId>_m<1-5>_<good|bad>) when that city's set exists; the original
    // code-drawn silhouette is the fallback for a city with no real set yet — same "real asset
    // wins if registered, code-drawn otherwise" seam every other painted asset uses.
    // setDisplaySize (not setScale) normalizes every figure to the same on-screen footprint
    // regardless of the source image's own internal framing (the good/cheering pose was
    // generated at a visibly wider framing than the bad/arms-crossed pose across every member —
    // a real, measured quirk of this asset batch, not something worth re-generating 40 images
    // over when normalizing the display size fixes it just as well).
    // QA round 2 #11: the five fans were small and anonymous. They are larger now and each has a
    // name under them, matched to who the painting shows (scripts/generate-crowds.sh), so the
    // crowd you are winning over reads as people.
    this.hasRealCrowd = hasRealAsset(`crowd_${this.cityId}_m1_good`);
    const crowdY = H - 44;
    const crowdSpan = LANE_W * song.lanes - 80;
    const names = CROWD_NAMES[this.cityId];
    for (let i = 0; i < CROWD_MEMBER_COUNT; i++) {
      const x = LANE_X_START + 40 + (crowdSpan / (CROWD_MEMBER_COUNT - 1)) * i;
      const key = this.hasRealCrowd ? `crowd_${this.cityId}_m${i + 1}_bad` : ensureCrowdFigure(this, false);
      const fig = this.add.image(x, crowdY, key).setOrigin(0.5, 1).setDepth(50);
      if (this.hasRealCrowd) fig.setDisplaySize(78, 109); else fig.setDisplaySize(36, 48);
      fig.setData('restY', crowdY);   // where the beat bob returns to (pulseStage)
      this.crowdFigures.push(fig);
      if (this.hasRealCrowd && names) {
        this.add.text(x, crowdY + 14, names[i], textStyle('small', {
          fontSize: '16px', fontStyle: '700', color: PALETTE_HEX.cream, stroke: '#1a2436', strokeThickness: 4,
        })).setOrigin(0.5).setDepth(51);
      }
    }
    this.updateCrowdFigures();

    if (State.data.accessibility.visualAssist) {
      // 48 px under the line: outside the 40 px band nothing may enter (e2e/spotlight.spec.ts), and
      // above the band's faces, which start at HIT_LINE_Y + 56.
      this.add.text(W / 2, HIT_LINE_Y + 48, 'Tap a lane as its note crosses the line', textStyle('small', { fontSize: '13px' }))
        .setOrigin(0.5).setDepth(50);
    }

    // TWO FINGERS. Phaser tracks a single touch by default (one mouse pointer plus pointer1), so
    // every chord in every chart -- two notes on the same beat in different lanes, 3 to 14 groups
    // per arrangement -- was PHYSICALLY UNHITTABLE: the second finger's pointerdown was never
    // dispatched, and the note it was aimed at could only ever be judged a miss. Reported live as
    // 35-40% of notes missed on charts the player was otherwise reading fine.
    this.input.addPointer(song.lanes);   // a finger per lane: three pointers ignored the fourth

    for (let l = 0; l < song.lanes; l++) {
      // Tap zone: the whole lane below the spawn area, so a thumb resting anywhere in the lane's
      // lower half registers — not just a thin band at the line. Timing is judged by the clock,
      // never by where in the zone the finger landed.
      const zone = this.add.zone(LANE_X_START + l * LANE_W, HIT_LINE_Y - 160, LANE_W, 300).setOrigin(0, 0).setInteractive();
      // Every press has an owner (reviewer Q2, 2026-12-03): pointer N or key D/F/J/K. A hold belongs
      // to whatever started it and only that owner's release ends it. Before, D's keyup released
      // EVERY hold (a K hold died whenever D was tapped), and a lifted finger released nothing
      // while another finger was down, so its hold ran on to full credit.
      const pointerOwner = (p: Phaser.Input.Pointer) => `p${p.id}`;
      zone.on('pointerdown', (p: Phaser.Input.Pointer) => { this.laneDown.set(l, pointerOwner(p)); this.attemptHit(l, pointerOwner(p)); });
      zone.on('pointerup', () => this.laneDown.delete(l));
      zone.on('pointerout', () => this.laneDown.delete(l));
      const keyMap = ['D', 'F', 'J', 'K'];
      if (keyMap[l]) {
        const keyOwner = `k${keyMap[l]}`;
        this.input.keyboard?.on(`keydown-${keyMap[l]}`, (e: KeyboardEvent) => {
          if (e.repeat) return;   // a held key auto-repeats; that is still the same press
          this.keyBadges?.setVisible(true); this.laneDown.set(l, keyOwner); this.attemptHit(l, keyOwner);
        });
        this.input.keyboard?.on(`keyup-${keyMap[l]}`, () => { this.laneDown.delete(l); this.releaseHolds(keyOwner); });
      }
    }
    // Scene-level pointerup so a hold releases even if the finger drifts off its lane zone (a slide
    // onto the next lane neither drops the hold nor taps that lane: zones only act on pointerdown).
    this.input.on('pointerup', (pointer: Phaser.Input.Pointer) => this.releaseHolds(`p${pointer.id}`));
    // Back from the pause menu (or a backgrounded tab): the chart stood still with the music, and
    // a "3 2 1" count-in runs before either moves again (Q3). Settings already asked audio to hold.
    this.events.on(Phaser.Scenes.Events.RESUME, () => this.beginCountIn());
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => { this.events.off(Phaser.Scenes.Events.RESUME); audio.setCountIn(false); });

    // The very first rhythm scene the player ever reaches gets a short, unscored, un-skippable-
    // but-unpunishing practice pass before the real song. `this.finished = true` here is load-
    // bearing: update() no-ops entirely while it's true, so with this.notes/this.cues still
    // empty (set in init()) there is nothing for it to prematurely judge or finish() over.
    if (this.tutorialActive) {
      this.finished = true;
      // Wall-clock watchdog for the practice pass. Every beat of it is scheduled with
      // scene.time.delayedCall, and a Phaser Clock advances its events by the CLAMPED FRAME
      // DELTA, not by real time — so on a device rendering well below 60fps the whole pass
      // stretches proportionally. Measured here: at ~4fps the timers advanced 150ms per 2.3s of
      // real time (~6% speed), turning the 6.7s pass into minutes, and since `finished` is true
      // throughout, the player just sits on lanes with no notes and no way forward. The real song
      // has no such exposure (it times notes off this.time.now, i.e. wall clock), so only this
      // one-time gate is frame-rate-bound. Same defensive shape as transition.ts's own watchdog
      // for this project's documented timer starvation.
      const startedAt = Date.now();
      this.practiceWatchdogUntil = startedAt + PRACTICE_PASS_WATCHDOG_MS;
      audio.focusCues(true);   // the city bed has another tempo than the count the player is learning
      this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => audio.focusCues(false));
      const handOff = () => {
        if (this.practiceHandedOff) return;
        this.practiceHandedOff = true;
        this.practiceWatchdogUntil = 0;
        audio.focusCues(false);
        this.prepareChart(city, song);
        this.showTonightCard(city, () => this.beginRealSong(city, song));
      };
      this.practiceHandOff = handOff;
      this.runPracticePass(song, handOff);
    } else if (this.encore) {
      // An encore has no night to set up (no goal, no wildcard, no band card): straight to the count-in.
      this.prepareChart(city, song);
      this.beginRealSong(city, song);
    } else {
      this.prepareChart(city, song);
      this.showTonightCard(city, () => this.beginRealSong(city, song));
    }
  }

  /** Builds and starts the actual playable song — split out from create() so the one-time
   *  practice pass can run first without duplicating any of the scoring/finish machinery. */
  /** The chart for tonight, ready before the Tonight card so the notes exist the moment Play is
   *  pressed (and for anything that inspects the scene meanwhile). Idempotent. */
  private prepareChart(city: CityDef, song: SongDef): void {
    if (this.chartPrepared) return;
    this.chartPrepared = true;
    // An encore plays the song's main arrangement: the story-gated hero parts belong to the tour.
    const arrangement = this.encore ? song.arrangements[0] : pickArrangement(song, State.data.flags);
    // Real backing track when this song has one AND it actually loaded; the procedural bed
    // otherwise. Scheduled 1.2s out so the audio lands exactly on the chart's own start (see
    // startTime below) — and scheduled on the AUDIO clock inside playMusicTrack, never a scene
    // timer, because scene timers advance on clamped frame delta and would drift on a slow device.
    this.ctx = {
      cityId: city.id, songId: song.id, arrangement,
      bandHarmony: State.data.stats.harmony, energy: State.data.stats.energy,
      audienceMood: State.data.stats.harmony, storyFlags: State.data.flags,
    };
    // The same arrangement, re-fingered per run and visit (showcraft.ts): rhythm and chords stay, the
    // lanes move. A first-ever show keeps the original.
    const pattern = this.tutorialActive || this.encore ? 'original' : chartPatternFor(State.data.seed, city.id, this.visit, this.night.newPattern);
    // Encore: the hard chart adds notes; practice plays one part after a two-bar count-in.
    const part = this.encore?.part;
    let chart = arrangement.notes;
    if (this.encore?.chart === 'hard') chart = hardChart(chart, song.bpm, song.lanes);
    if (part) chart = practiceSlice(chart, part.from, part.to, song.bpm);
    this.notes = chart.map((note) => ({ note: { ...note, l: remapLane(note.l, song.lanes, pattern) }, judged: false }));
    this.cues = part ? [] : arrangement.cues.map((cue) => ({ cue, handled: false }));
    this.progress.cuesTotal = this.cues.length;
    this.progress.holdsTotal = chart.filter((n) => (n.dur ?? 0) > 0).length;
    this.cityLabel.setText(this.encore
      ? `Encore — ${song.name} · ${this.encore.chart === 'hard' ? 'Hard' : 'Normal'}${part ? ` · Practice ${part.label}` : ''}`
      : `${city.name} — ${song.name} · ${arrangement.label} · ${PATTERN_LABEL[pattern]}`);
    // The Spotlight Bridge reads the chart's note times only to place the bridge; the notes
    // themselves are untouched (src/tests/spotlight.test.ts holds that).
    // The first-ever show (the rhythm tutorial) included: the offer was made in that city too.
    this.spotPlan = this.encore ? null : spotlightPlan(State.data, city.id, this.visit, arrangement.notes.map((n) => n.t));
    const times = chart.map((n) => n.t);
    this.noteSpan = { first: Math.min(...times), last: Math.max(...times) };
    this.sectionWash = this.add.rectangle(LANE_X_START, 0, LANE_W * song.lanes, H, 0x000000, 0).setOrigin(0, 0).setDepth(3).setName('sectionWash');
  }

  private beginRealSong(city: CityDef, song: SongDef): void {
    this.prepareChart(city, song);
    const trackKey = song.audioFile ? `song_${song.id}` : null;
    const hasTrack = !!trackKey && this.cache.audio.has(trackKey);
    // Chart time 0 on the audio clock: the track is scheduled 1.2 s out and the chart starts then.
    const audioStart = audio.now() + 1.2;
    if (hasTrack) {
      const buffer = this.cache.audio.get(trackKey!) as AudioBuffer;
      // Practice starts the track two bars before the part, so the count-in is the song itself.
      const part = this.encore?.part;
      const lead = part ? (60 / song.bpm) * 8 : 0;
      audio.playMusicTrack(buffer, 1.2 + Math.max(0, lead - (part?.from ?? 0)), true, 0.8, part ? Math.max(0, part.from - lead) : 0);
    } else {
      audio.playAmbience(parseChordProgression(song.chordProgression), song.bpm, song.waveform);
    }
    if (this.spotPlan) {
      audio.spotlight(this.spotPlan.treatment, audioStart + this.spotPlan.start, audioStart + this.spotPlan.end, parseChordProgression(song.chordProgression), song.bpm);
      this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => audio.cancelSpotlight());
    }
    if (!this.encore) this.createGoalChip();
    // Names the SONG as well as the arrangement. A city's two songs deliberately share
    // arrangement ids (so pre-show choices keep working), which meant this label read identically
    // on the first night and the return leg — the player could not tell the setlist had moved on.

    if (this.tutorialActive) {
      this.add.text(W / 2, 140, 'TAP = touch the note   HOLD = press & hold   CUE = tap the banner',
        textStyle('small', { fontSize: '14px', color: PALETTE_HEX.gold, wordWrap: { width: W - 80 }, align: 'center' })).setOrigin(0.5).setDepth(50);
      markRhythmTutorialSeen();
    }

    this.assistBeat = -1;
    this.silence = new SilenceWatch();
    // this.game.loop.time, NOT this.time.now. A Phaser Clock only writes `now` during its
    // update() ticks, so inside create() it is STALE — 0 on a scene's first ever run, or the
    // value from the last time this (reused) scene ran. Reading it here set startTime to ~1200
    // instead of the real current time; the first update() then wrote the true elapsed session
    // time into now, so t = (now - startTime)/1000 became THE WHOLE LENGTH OF THE SESSION.
    // Once that exceeded the chart (56-62s) + 1.5s, `t > longestNoteEndSeconds() + 1.5` was true
    // on the very first frame: finish() fired before a single note fell, every note auto-missed,
    // and the run advanced on a bad grade. Measured live: startTime=1200, first tick now=74365,
    // t=73.2s on a 61s chart. It reproduces only once a session has been running longer than the
    // song — which every real player has by their first show, and no test here ever had, because
    // they all entered rhythm seconds after boot. game.loop.time is the same clock the Clock is
    // about to be given, read correctly at create() time.
    this.startTime = this.game.loop.time + 1200;
    // The chart clock is anchored to the audio clock read above, at the same moment (Q1).
    this.clock = new SongClock(this.game.loop.time, audio.reading());
    this.chartNow = this.clock.now;
    this.bpm = song.bpm;
    this.finished = false;
    this.songStarted = true;
  }

  /** Resume count-in (Q3): the music stays held and the chart stays put for three beats of the
   *  song's tempo, counted down on screen (and on the haptics), then both go on from the exact
   *  point they stopped. One real-time clock drives both the numbers and the release, in update().
   *  No audible ticks: the whole mix lives on the one held AudioContext. */
  private beginCountIn(): void {
    if (!this.songStarted || this.finished || !this.clock) { audio.setCountIn(false); return; }
    this.clock.resume(this.game.loop.time);
    audio.setCountIn(true);
    this.countInStartedAt = performance.now();
    this.countInText?.destroy();
    this.countInText = this.add.text(W / 2, H / 2 - 160, '3', textStyle('title', { fontSize: '96px', color: PALETTE_HEX.gold }))
      .setOrigin(0.5).setDepth(400).setName('countIn');
    announce('Resuming in 3');
    this.vibrate(20);
  }

  private tickCountIn(): void {
    const label = countInLabel(this.bpm, performance.now() - this.countInStartedAt);
    if (label === null) {
      this.countInStartedAt = 0;
      this.countInText?.destroy();
      this.countInText = null;
      this.clock?.resume(this.game.loop.time);
      audio.setCountIn(false);
      return;
    }
    if (this.countInText && this.countInText.text !== label) {
      this.countInText.setText(label);
      this.vibrate(20);
    }
  }

  private laneCenterX(l: number): number {
    return LANE_X_START + l * LANE_W + LANE_W / 2;
  }

  /** A note/cue's hit time, shifted by the player's calibrated audio offset (§Settings "Audio
   *  sync"). Used for both the falling-note's visual position and judging a tap, so the two
   *  always agree — see game/rhythm.ts's adjustedHitMs. */
  private hitMsFor(t: number): number {
    return adjustedHitMs(this.startTime + t * 1000, State.data.accessibility.audioOffsetMs);
  }

  /** The player's own saved rhythmMode, except for their very first-ever song when they've
   *  never opened Settings — then it's overridden to 'relaxed' for this song only. Never
   *  mutates or saves State.data.accessibility.rhythmMode, so a real preference set in a later
   *  run is never silently clobbered by this one-time nudge. */
  private currentRhythmMode(): RhythmMode {
    return this.forceRelaxedFirstSong ? 'relaxed' : State.data.accessibility.rhythmMode;
  }

  /** Non-interactive demo of the three note types, on the song's actual beat grid: a soft
   *  metronome ticks every beat and each demo note is timed to LAND on a beat (spawned
   *  `leadMs` before it), so the player absorbs the timing feel — not just the gesture.
   *  Deliberately decoupled from the real note/scoring pipeline (this.notes/this.cues stay
   *  empty throughout) so it cannot affect score, combo, or crowd, and cannot be "failed". A
   *  stray tap during it is a harmless no-op: attemptHit() only matches against this.notes. */
  private runPracticePass(song: SongDef, onDone: () => void): void {
    const beatMs = 60000 / song.bpm;
    const at = (beat: number, fn: () => void) => this.time.delayedCall(Math.max(0, beat * beatMs), fn);
    const label = this.add.text(W / 2, 260, 'Tap when the note touches the line!', textStyle('h2', {
      fontSize: '20px', color: PALETTE_HEX.gold, wordWrap: { width: W - 100 }, align: 'center',
    })).setOrigin(0.5).setAlpha(0).setDepth(60);
    this.tweens.add({ targets: label, alpha: 1, duration: 250 });

    const totalBeats = 14;
    for (let b = 0; b < totalBeats; b++) {
      at(b, () => audio.playSfx(b % 4 === 0 ? 'metronomeAccent' : 'metronome'));
    }

    const tex = ensureLaneTextures(this, LANE_W);
    const leadBeats = this.leadMs / beatMs;

    // TAP lands on beat 4.
    at(4 - leadBeats, () => {
      // the same note the song will send down lane 0 (Mira's mic), so the demo shows the real thing
      const tapNote = this.add.image(this.laneCenterX(0), SPAWN_Y, ensureNoteGems(this, LANE_W)[noteShapeFor(0)]).setDepth(60)
        .setTint(noteTint(BANDMATE_BASE[laneMate(0)]));
      this.tweens.add({
        targets: tapNote, y: HIT_LINE_Y, duration: this.leadMs, ease: 'Linear',
        onComplete: () => {
          spawnPerfectSpark(this, this.laneCenterX(0), HIT_LINE_Y);
          this.flashLane(0, 'perfect');
          tapNote.destroy();
        },
      });
    });

    // HOLD lands on beat 8.
    at(8 - leadBeats, () => {
      label.setText('Hold notes: press and hold until they end.');
      const railKey = ensureHoldRibbon(this, 220, HOLD_RAIL_W);
      const rail = this.add.image(this.laneCenterX(2), SPAWN_Y, railKey).setOrigin(0.5, 1).setDepth(60)
        .setTint(noteTint(BANDMATE_BASE[laneMate(2)]));
      this.tweens.add({
        targets: rail, y: HIT_LINE_Y, duration: this.leadMs, ease: 'Linear',
        onComplete: () => { this.flashLane(2, 'good'); rail.destroy(); },
      });
    });

    // CUE banner on beat 10, gone by beat 13.
    at(10, () => {
      label.setText('Choice cues: tap the banner when it appears.');
      const w = 420, h = 64;
      const banner = createButton(this, W / 2 - w / 2, 500, w, h, '  Like this', () => {},
        { fillColor: PALETTE.terracotta, fontSize: '18px' });
      banner.setDepth(60);
      at(3, () => banner.destroy());
    });

    at(totalBeats, () => {
      this.tweens.add({
        targets: label, alpha: 0, duration: 250,
        onComplete: () => { label.destroy(); onDone(); },
      });
    });
  }

  /** The assist metronome follows the chart clock, which follows the song. On its own scene timer
   *  it drifted from the track and clicked on through the resume count-in. */
  private tickMetronome(chartSec: number): void {
    if (!State.data.accessibility.audioAssist && !this.encore?.part) return;   // practice always clicks
    const at = metronomeBeat(chartSec, this.bpm);
    if (!at || at.beat <= this.assistBeat) return;
    this.assistBeat = at.beat;
    audio.playSfx(at.accent ? 'metronomeAccent' : 'metronome');
  }

  update(): void {
    // Checked BEFORE the `finished` early-return: `finished` is deliberately true for the whole
    // practice pass, so a watchdog placed after this line could never fire during the exact
    // window it exists to protect.
    if (this.practiceWatchdogUntil > 0 && Date.now() > this.practiceWatchdogUntil) {
      this.practiceHandOff?.();
    }
    if (this.finished) return;
    // The Tonight card prepares the chart before the song starts, while startTime is still 0. Run
    // past that point and every hit time is "in the past" by the whole session length: a player
    // who had been in the game longer than a song had the entire chart judged as misses behind
    // the card, then faced frozen notes and a score stuck at 0. Nothing moves or is judged until
    // the song has started (2026-10-10).
    if (!this.songStarted) return;
    if (this.countInStartedAt) this.tickCountIn();
    const reading = audio.reading();
    const now = this.clock ? this.clock.tick(this.game.loop.time, reading) : this.time.now;
    this.chartNow = now;
    this.tickWall = performance.now();
    if (this.silence.tick(this.tickWall, !!this.clock?.audioSeen, reading)) autoPause(this.game);
    const t = (now - this.startTime) / 1000;
    if (!this.countInStartedAt) this.tickMetronome(t);
    const windows = this.windows();
    this.settleMates(now);
    const tex = this.laneTex ?? (this.laneTex = ensureLaneTextures(this, LANE_W));

    for (const ns of this.notes) {
      const hitMs = this.hitMsFor(ns.note.t);
      const progress = 1 - (hitMs - now) / this.leadMs;
      if (progress < -0.15 || progress > 1.3) {
        if (!ns.judged && !ns.holding && progress > 1.3) this.judgeMiss(ns);
        continue;
      }
      const y = Phaser.Math.Linear(SPAWN_Y, HIT_LINE_Y, Phaser.Math.Clamp(progress, 0, 1));
      const lane = this.laneCenterX(ns.note.l);
      if (ns.note.type === 'hold') {
        if (!ns.sprite) {
          const railHeight = (ns.note.dur ?? 0.2) * 1000 * this.pxPerMs;
          ns.sprite = this.add.image(lane, y, ensureHoldRibbon(this, railHeight, HOLD_RAIL_W)).setOrigin(0.5, 1).setDepth(10)
            .setTint(noteTint(BANDMATE_BASE[laneMate(ns.note.l)]));
          this.maybeShowHoldHint(lane);
        } else ns.sprite.setPosition(lane, y);
      } else {
        if (!ns.sprite) {
          const gems = this.gems ?? (this.gems = ensureNoteGems(this, LANE_W));
          ns.sprite = this.add.image(lane, y, ns.note.type === 'tap' ? gems[noteShapeFor(ns.note.l)] : tex.noteChoice).setDepth(10);
          if (ns.note.type === 'tap') ns.sprite.setTint(noteTint(BANDMATE_BASE[laneMate(ns.note.l)]));
        }
        else ns.sprite.setPosition(lane, y);
      }
      // Armed hold: the lane is held down as the note arrives. Judged at the moment of arrival
      // inside the window, exactly as a perfectly timed press would be.
      const downBy = this.laneDown.get(ns.note.l);
      if (ns.note.type === 'hold' && !ns.judged && !ns.holding && downBy && !this.countInStartedAt && Math.abs(now - hitMs) <= windows.ok) {
        this.beginHold(ns, now - hitMs, now, downBy);
      }
      if (State.data.accessibility.autoplay && !ns.judged && !ns.holding && now >= hitMs) {
        if (ns.note.type === 'hold') this.beginHold(ns, 0, now, 'auto');
        else this.judgeNote(ns, 0);
      }
    }

    // Auto-finalize a hold nobody released — reward holding through as if released on time.
    for (const [lane, ns] of this.activeHolds) {
      const expectedEndMs = this.hitMsFor(ns.note.t + (ns.note.dur ?? 0.2));
      if (now > expectedEndMs + windows.ok) {
        this.finalizeHold(ns, expectedEndMs);
        this.activeHolds.delete(lane);
      }
    }

    this.updateSection(t);
    this.pulseStage(t);
    this.maybeSignature(t);
    this.maybeTrayMoment(t);
    // A device that cannot keep up loses the moving lights, never the notes or the band.
    if (!this.stageIsLite && stageLite(this.game.loop.actualFps, t)) {
      this.stageIsLite = true;
      if (this.stageLights) { this.tweens.killTweensOf(this.stageLights.list); this.stageLights.setVisible(false); }
      thinTierStage(this.tierStage);
    }
    // The room goes up: a warm crowd reaching the outro gets its moment, once.
    if (!this.finaleDone && this.section === 'outro' && this.crowd >= 70) {
      this.finaleDone = true;
      if (!this.stageIsLite) spawnConfetti(this);
      if (this.sings()) audio.crowdSing(this.singChord(t));
      announce('The whole room is with you.');
    }
    if (this.spotPlan && !this.spotDone) {
      if (!this.spotLayer && t >= this.spotPlan.start && t < this.spotPlan.end) this.showSpotlight();
      if (this.spotLayer && t >= this.spotPlan.end) this.hideSpotlight();
    }

    for (const cs of this.cues) {
      const cueMs = this.hitMsFor(cs.cue.t);
      if (!cs.handled && Math.abs(now - cueMs) < 1200 && !cs.banner) {
        cs.banner = this.showCueBanner(cs);
      }
      if (!cs.handled && State.data.accessibility.autoplay && now >= cueMs) {
        this.resolveCue(cs);
      }
      if (!cs.handled && now > cueMs + 1400) {
        cs.handled = true;
        cs.banner?.destroy();
      }
    }

    // A song that never started cannot be over. Without this, ANY path that reaches update()
    // before beginRealSong() — a throw earlier in create() (a missing texture key from a stale
    // cached asset manifest will do it in production), or any future early return — ends the
    // song on its first frame instead of surfacing the real failure.
    if (t > this.longestNoteEndSeconds() + 1.5 && !this.finished && this.songStarted) {
      this.finish();
    }
  }

  /** A light legibility veil over the painted stage backdrop.
   *
   *  History worth keeping: the original four backdrops came back as three stacked bands joined by
   *  hard horizontal seams, because the generation prompt asked for "the vertical middle third
   *  ... darker and simpler than the top and bottom" and the model painted that instruction
   *  literally. Seam positions differed per city (tokyo .321/.679, berlin .321/.652,
   *  lisbon .268/.487), so they could not be masked with shared constants, and this veil ran at
   *  0.5 purely to crush the brightness steps out of them.
   *
   *  The assets have since been regenerated from a prompt that never mentions thirds or bands and
   *  instead asks for one continuous room with natural depth — a lit stage at the far end, haze
   *  between, foreground in shadow. They are coherent now, and already dark exactly where the
   *  notes fall, so the veil is back to doing its only real job: guaranteeing a contrast floor
   *  under the notes and judgement text on any city, without dulling the art it sits on. */
  private veilStageBackdrop(): void {
    this.add.rectangle(0, 0, W, H, PALETTE.night, 0.28).setOrigin(0, 0);
  }

  /** The stage itself (src/game/stage.ts): the city's lights behind the lanes, a glow that rides
   *  the combo at the hit line, each bandmate under the lane they play, a back row of the crowd
   *  that fills as the room warms, and key letters for anyone playing on a keyboard. Everything
   *  here is non-interactive and sits outside the band where notes fall and are judged. */
  private buildStage(cityId: string, lanes: number): void {
    const a11y = State.data.accessibility;
    const lanesW = LANE_W * lanes;
    // Lights: two beams from the top corners in the city's colours, sweeping slowly. Still under
    // reduced motion or no-flash; hidden entirely once stageLite() trips.
    const rig = lightRigFor(cityId);
    const lights = this.add.container(0, 0).setDepth(2).setName('stageLights');
    rig.colors.forEach((color, i) => {
      const beam = this.add.graphics();
      beam.fillStyle(color, 0.14);
      beam.fillTriangle(0, 0, -110, HIT_LINE_Y + 40, 110, HIT_LINE_Y + 40);
      beam.setPosition(i === 0 ? LANE_X_START + 60 : LANE_X_START + lanesW - 60, -30);
      beam.setRotation(i === 0 ? -0.16 : 0.16);
      lights.add(beam);
      if (!a11y.reducedMotion && !a11y.noFlash) {
        this.tweens.add({ targets: beam, rotation: i === 0 ? 0.2 : -0.2, duration: rig.sweepMs, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
      }
    });
    this.stageLights = lights;
    this.tierStage = buildTierStage(this, this.tier.id, { lanesW, bandName: State.data.band.name || 'Tour Life', colors: rig.colors });
    // Combo glow: two soft bands above the hit line; alpha set from glowAlpha() on every judgement.
    for (const [h, k] of [[70, 0.5], [26, 1]] as const) {
      const band = this.add.rectangle(LANE_X_START, HIT_LINE_Y - h, lanesW, h, PALETTE.gold, 1).setOrigin(0, 0).setAlpha(0).setDepth(5).setName('comboGlow');
      band.setData('k', k);
      this.comboGlow.push(band);
    }
    // The band: one bandmate under each lane, ringed in their colour.
    const keys = this.add.container(0, 0).setDepth(54).setName('laneKeys').setVisible(false);
    for (let l = 0; l < lanes; l++) {
      const mate = laneMate(l);
      const x = this.laneCenterX(l), y = HIT_LINE_Y + 96;
      this.add.circle(x, y, 40, 0x1a2436, 0.9).setStrokeStyle(4, BANDMATE_BASE[mate], 1).setDepth(52);
      const face = this.add.image(x, y, ensurePortrait(this, mate, MATE_REST_MOOD)).setDisplaySize(72, 72).setDepth(53).setName(`mate_${mate}`);
      face.setData('mate', mate);
      this.mateFaces.push(face);
      const letter = LANE_KEYS[l];
      if (letter) {
        const badge = this.add.circle(x + 34, y + 28, 15, PALETTE.cream, 1).setStrokeStyle(2, 0x1a2436, 1);
        const text = this.add.text(x + 34, y + 28, letter, textStyle('small', { fontSize: '17px', fontStyle: '700', color: '#1a2436' })).setOrigin(0.5);
        keys.add([badge, text]);
      }
    }
    this.keyBadges = keys;
    // A device with no touch screen is being played on keys or a mouse: show the letters at once.
    if (!this.sys.game.device.input.touch) keys.setVisible(true);
    // The back row: silhouettes behind the five named fans, invisible until the room warms up.
    const upKey = ensureCrowdFigure(this, true);
    const seats = 8;
    for (let i = 0; i < seats; i++) {
      const x = LANE_X_START + 60 + ((lanesW - 120) / (seats - 1)) * i;
      // Smaller and cooler than the front five, and a row behind them: depth, not competition.
      const fig = this.add.image(x, H - 134 - (i % 2) * 8, upKey).setOrigin(0.5, 1).setDisplaySize(30, 40).setTintFill(PALETTE.sky).setAlpha(0).setDepth(49).setName('backRow');
      this.backRow.push(fig);
    }
  }

  /** The bandmate whose lane was just played reacts: a face for how it went, and a small pop. */
  private mateReact(lane: number, judgement: HitJudgement): void {
    const face = this.mateFaces[lane];
    if (!face) return;
    const mate = face.getData('mate') as ReturnType<typeof laneMate>;
    face.setTexture(ensurePortrait(this, mate, mateMoodFor(judgement)));
    face.setData('until', this.chartNow + 500);
    face.setData('reactions', ((face.getData('reactions') as number) ?? 0) + 1);
    if (!State.data.accessibility.reducedMotion && judgement !== 'miss') {
      this.tweens.killTweensOf(face);
      face.setDisplaySize(72, 72);
      const sx = face.scaleX;
      this.tweens.add({ targets: face, scaleX: sx * 1.18, scaleY: sx * 1.18, duration: 70, yoyo: true, ease: 'Quad.easeOut', onComplete: () => face.setDisplaySize(72, 72) });
    }
  }

  /** Faces settle back to their resting look half a second after their last note. Called from update(). */
  private settleMates(now: number): void {
    for (const face of this.mateFaces) {
      const until = face.getData('until') as number | undefined;
      if (until && now > until) {
        face.setData('until', 0);
        face.setTexture(ensurePortrait(this, face.getData('mate') as ReturnType<typeof laneMate>, MATE_REST_MOOD));
      }
    }
  }

  private longestNoteEndSeconds(): number {
    let max = 0;
    for (const ns of this.notes) max = Math.max(max, ns.note.t + (ns.note.dur ?? 0.2));
    for (const cs of this.cues) max = Math.max(max, cs.cue.t + 0.5);
    return max;
  }

  private attemptHit(lane: number, owner: string): void {
    if (!this.songStarted) return;   // the chart is ready under the Tonight card, but not playing yet
    if (this.countInStartedAt) return;   // counting back in: the chart is standing still (Q3)
    const now = this.inputNow();
    const windows = this.windows();
    let best: NoteState | null = null;
    let bestDelta = Infinity;
    for (const ns of this.notes) {
      if (ns.judged || ns.holding || ns.note.l !== lane) continue;
      const hitMs = this.hitMsFor(ns.note.t);
      const delta = Math.abs(now - hitMs);
      if (delta < bestDelta && delta <= windows.ok) { best = ns; bestDelta = delta; }
    }
    if (!best) { this.pressLane(lane); return; }
    const delta = now - this.hitMsFor(best.note.t);
    // Phillip close: this note only counts because his tempo widened the window. Say so, now and then.
    if ((this.perks?.windowScale ?? 1) > 1 && Math.abs(delta) > windows.ok / this.perks.windowScale) this.perkCallout('phillip', lane, 'Phillip keeps you on time');
    if (best.note.type === 'hold') this.beginHold(best, delta, now, owner);
    else this.judgeNote(best, delta);
  }

  private inputNow(): number {
    return this.countInStartedAt ? this.chartNow : inputTime(this.chartNow, performance.now() - this.tickWall);
  }

  private beginHold(ns: NoteState, startDelta: number, now: number, owner: string): void {
    ns.holding = true;
    ns.holdStartDelta = startDelta;
    ns.holdStartAt = now;
    ns.holdOwner = owner;
    this.activeHolds.set(ns.note.l, ns);
    this.playHitSfx('tap');
  }

  /** Rhythm hit feedback SFX (tap/perfect/good/ok/miss), muted by the "Tap sound" toggle —
   *  music/ambience/metronome are separate and unaffected. */
  private playHitSfx(name: SfxName): void {
    if (State.data.accessibility.tapSoundEnabled) audio.playSfx(name);
  }

  /** Garage gear you hear (game/fame.ts): a layer on the hit sound, so "Tap sound" mutes it too. */
  private playGearHit(perfect: boolean): void {
    if (!State.data.accessibility.tapSoundEnabled) return;
    if (perfect && hasGear(State.data.meta, 'speakers')) audio.playGear('thump');
    if (hasGear(State.data.meta, 'drums')) audio.playGear('snare');
  }

  /** How much louder this stage cheers than a bar does. */
  private cheer(): number {
    return { bar: 1, club: 1.4, theater: 1.8, festival: 2.2 }[this.tier.id];
  }
  /** The chord of the bar playing now, for the room to sing (one chord a bar, as audio.playAmbience does). */
  private singChord(t: number): number[] {
    const chords = parseChordProgression(getSong(this.ctx.songId).chordProgression);
    return chords[Math.max(0, Math.floor((t * this.bpm) / 240)) % chords.length];
  }
  private sings(): boolean { return this.tier.id === 'theater' || this.tier.id === 'festival'; }

  /** navigator.vibrate is a no-op where unsupported (iOS Safari, desktop) — safe to call
   *  unconditionally behind the Haptics toggle, no platform check needed. */
  private vibrate(pattern: number): void {
    if (State.data.accessibility.haptics) navigator.vibrate?.(pattern);
  }

  private releaseAllHolds(): void {
    const now = this.chartNow;
    for (const ns of this.activeHolds.values()) this.finalizeHold(ns, now);
    this.activeHolds.clear();
  }

  /** One finger or key let go: only the holds it started end (Q2). */
  private releaseHolds(owner: string): void {
    const now = this.inputNow();
    for (const [lane, ns] of this.activeHolds) {
      if (ns.holdOwner !== owner) continue;
      this.finalizeHold(ns, now);
      this.activeHolds.delete(lane);
    }
  }

  private finalizeHold(ns: NoteState, releaseAt: number): void {
    if (ns.judged) return;
    const windows = this.windows();
    const dur = (ns.note.dur ?? 0.2) * 1000;
    const heldMs = releaseAt - (ns.holdStartAt ?? releaseAt);
    const completion = Phaser.Math.Clamp(dur > 0 ? heldMs / dur : 1, 0, 1);
    const startJudgement = judgeHit(ns.holdStartDelta ?? 0, windows);
    // Mira close: a hold released at 70% keeps its grade (normally 85%).
    const kept = completion >= (this.perks?.holdKeep ?? 0.85) ? Math.max(completion, 0.85) : completion;
    if (completion < 0.85 && kept >= 0.85) this.perkCallout('mira', ns.note.l, 'Mira carries the note');
    const finalJudgement = combineHoldJudgement(startJudgement, kept);
    if (finalJudgement !== startJudgement || finalJudgement === 'miss') this.progress.holdsDropped += 1;
    ns.judged = true;
    this.applyJudgement(finalJudgement, ns.note.l);
    ns.sprite?.destroy();
  }

  private judgeNote(ns: NoteState, deltaMs: number): void {
    ns.judged = true;
    const windows = this.windows();
    const judgement = judgeHit(deltaMs, windows);
    if (judgement !== 'miss' && !State.data.accessibility.autoplay) this.hitDeltas.push(deltaMs);
    this.applyJudgement(judgement, ns.note.l, deltaMs);
    ns.sprite?.destroy();
  }

  private judgeMiss(ns: NoteState): void {
    ns.judged = true;
    this.applyJudgement('miss', ns.note.l);
    ns.sprite?.destroy();
  }

  private applyJudgement(judgement: HitJudgement, lane: number, deltaMs = 0): void {
    this.judgements.push(judgement);
    if (judgement === 'miss') this.progress.misses += 1;
    // Jun close: the first few misses do not break the combo.
    const shielded = judgement === 'miss' && this.combo > 0 && this.shieldLeft > 0;
    if (shielded) {
      this.shieldLeft -= 1;
      // Today's bandmates cover first, each by name; Jun's own shield after.
      const mate = this.coverQueue.shift();
      this.showShieldText(lane, mate ? `${BANDMATE_NAME[mate]} covers it` : 'Jun covers it');
    }
    this.combo = judgement === 'miss' ? (shielded ? this.combo : 0) : this.combo + 1;
    this.progress.bestStreak = Math.max(this.progress.bestStreak, this.combo);
    if (this.combo === 0) this.comboMilestonesShown.clear();
    const points = scoreForHit(judgement, this.combo, State.data.accessibility.easyScoring);
    this.score += points;
    this.scoreText.setText(`Score: ${this.score}`);
    this.comboText.setText(this.combo > 1 ? `Combo x${this.combo}` : '');
    comboPop(this, this.comboText);
    this.maybeShowComboStamp();
    this.crowd = Phaser.Math.Clamp(this.crowd + (judgement === 'perfect' ? 3 + (this.perks?.crowdPerPerfect ?? 0) : judgement === 'good' ? 1 : judgement === 'miss' ? -2 : 0), 0, 100);
    this.progress.crowdPeak = Math.max(this.progress.crowdPeak, this.crowd);
    this.updateCrowdFigures();
    this.checkGoalLive();
    this.mateReact(lane, judgement);
    for (const g of this.comboGlow) g.setAlpha(glowAlpha(this.combo) * (g.getData('k') as number));

    // Feedback lands in the lane that was actually hit — previously every spark fired at a
    // fixed lane-0 x, which read as "the game didn't see my tap" on lanes 1-3.
    const hitX = this.laneCenterX(lane);
    this.flashLane(lane, judgement);
    this.showJudgementText(hitX, judgement, points, timingWord(judgement, deltaMs));
    if (judgement === 'perfect') {
      this.playHitSfx('perfect');
      this.playGearHit(true);
      this.vibrate(15);
      spawnPerfectSpark(this, hitX, HIT_LINE_Y);
      spawnRingPulse(this, hitX, HIT_LINE_Y, PALETTE.gold);
      spawnShards(this, hitX, HIT_LINE_Y, noteTint(BANDMATE_BASE[laneMate(lane)]), true);
      hitstop(this, 30);
    } else if (judgement === 'good') {
      this.playHitSfx('good');
      this.playGearHit(false);
      spawnRingPulse(this, hitX, HIT_LINE_Y, PALETTE.cream);
      spawnShards(this, hitX, HIT_LINE_Y, noteTint(BANDMATE_BASE[laneMate(lane)]), false);
    } else if (judgement === 'ok') {
      this.playHitSfx('ok');
    } else {
      this.playHitSfx('miss');
      this.vibrate(30);
      if (this.combo === 0) shake(this, 4);
    }
  }

  /** Brief tint over the whole lane on a hit. It's a static alpha fade, not motion, so it's
   *  kept under reducedMotion — but skipped under noFlash, which is the setting it's about. */
  private flashLane(lane: number, judgement: HitJudgement): void {
    if (State.data.accessibility.noFlash) return;
    const flash = this.laneFlashes[lane];
    if (!flash) return;
    flash.setFillStyle(JUDGEMENT_COLOR[judgement], 1);
    flash.setAlpha(judgement === 'miss' ? 0.12 : 0.22);
    this.tweens.killTweensOf(flash);
    this.tweens.add({ targets: flash, alpha: 0, duration: judgement === 'miss' ? 220 : 160, ease: 'Quad.easeOut' });
  }

  /** A tap with no note in its window (player feedback 2026-10-12: "my taps didn't score"): the
   *  lane still shows a faint press, so an early or late tap reads as "too early/late", never as
   *  "the game ignored me". Fainter than any judgement flash; skipped under noFlash like them. */
  private pressLane(lane: number): void {
    if (State.data.accessibility.noFlash) return;
    const flash = this.laneFlashes[lane];
    if (!flash || flash.alpha > 0.05) return;   // a judgement flash is already showing here
    flash.setFillStyle(PALETTE.cream, 1);
    flash.setAlpha(0.08);
    this.tweens.add({ targets: flash, alpha: 0, duration: 140, ease: 'Quad.easeOut' });
  }

  /** Floating "Perfect! +100" at the hit line, rising and fading. Under reducedMotion it fades
   *  in place — the information still shows, only the travel is dropped. */
  private showJudgementText(x: number, judgement: HitJudgement, points: number, way = ''): void {
    const label = judgement === 'miss' ? JUDGEMENT_LABEL.miss : `${way ? `${way[0].toUpperCase()}${way.slice(1)}` : JUDGEMENT_LABEL[judgement]} +${points}`;
    // HIT_LINE_Y - 90, was - 56 (publisher polish 2026-10-12): the text's lower edge sat inside the
    // band where the next note meets the line. Kept 40 px clear of it (e2e/stage-readability.spec.ts).
    const text = this.add.text(x, HIT_LINE_Y - 90, label, textStyle('button', {
      fontSize: judgement === 'perfect' ? '24px' : '20px', color: JUDGEMENT_HEX[judgement],
    })).setOrigin(0.5).setDepth(90);
    const rise = State.data.accessibility.reducedMotion ? 0 : 44;
    this.tweens.add({
      targets: text, y: text.y - rise, alpha: 0, duration: 600, ease: 'Quad.easeOut',
      onComplete: () => text.destroy(),
    });
  }

  private maybeShowComboStamp(): void {
    const milestone = COMBO_MILESTONES.find((m) => this.combo >= m && !this.comboMilestonesShown.has(m));
    if (!milestone) return;
    this.comboMilestonesShown.add(milestone);
    const stamp = this.add.text(W / 2, H / 2 - 100, `Combo x${milestone}\n${COMBO_STAMPS[milestone]}`, textStyle('title', {
      fontSize: '40px', align: 'center', lineSpacing: 4,
    })).setOrigin(0.5).setAlpha(0).setScale(0.7).setDepth(120);
    this.tweens.add({
      targets: stamp, alpha: 1, scale: 1, duration: 200, ease: 'Back.easeOut',
      onComplete: () => {
        this.tweens.add({ targets: stamp, alpha: 0, delay: 500, duration: 300, onComplete: () => stamp.destroy() });
      },
    });
  }

  /** How many of the crowd figures currently read as "into it" — a live proxy for the crowd's
   *  mood, not a flat 3-tier switch: at 0 crowd, nobody's up; at 100, everybody is; in between,
   *  proportionally more figures flip as the run goes better. Real per-member good/bad art
   *  (Item 7) swaps in on the same threshold the code-drawn silhouette fallback already used. */
  private updateCrowdFigures(): void {
    const raisedCount = Math.round((this.crowd / 100) * this.crowdFigures.length);
    const filled = backRowFilled(this.crowd, this.backRow.length);
    this.backRow.forEach((fig, i) => {
      const want = i < filled ? 0.5 : 0;
      if (fig.getData('want') === want) return;
      fig.setData('want', want);
      this.tweens.killTweensOf(fig);
      if (State.data.accessibility.reducedMotion) fig.setAlpha(want);
      else this.tweens.add({ targets: fig, alpha: want, duration: 350 });
    });
    updateTierRows(this.tierStage.rows, this.crowd, LANE_W * this.mateFaces.length);
    const downKey = ensureCrowdFigure(this, false);
    const upKey = ensureCrowdFigure(this, true);
    this.crowdFigures.forEach((fig, i) => {
      const good = i < raisedCount;
      const was = fig.getData('good') === true;
      fig.setTexture(this.hasRealCrowd ? `crowd_${this.cityId}_m${i + 1}_${good ? 'good' : 'bad'}` : (good ? upKey : downKey));
      fig.setData('good', good);
      // A fan who just came around jumps once: the crowd meter, felt rather than read.
      if (good && !was && !State.data.accessibility.reducedMotion && fig.getData('baseY') === undefined) {
        fig.setData('baseY', fig.y);
        this.tweens.add({ targets: fig, y: fig.y - 16, duration: 140, yoyo: true, ease: 'Quad.easeOut',
          onComplete: () => { fig.y = fig.getData('baseY'); fig.setData('baseY', undefined); } });
      }
    });
  }

  private showCueBanner(cs: CueState): Phaser.GameObjects.Container {
    const w = 460, h = 64;
    const container = createButton(this, W / 2 - w / 2, 400, w, h, `  ${CUE_LABELS[cs.cue.type]}`,
      () => this.resolveCue(cs), { fillColor: PALETTE.terracotta, fontSize: '18px', tapSfx: 'choiceConfirm' });
    container.setDepth(95);
    const iconKey = ensureCueIcon(this, cs.cue.type);
    container.add(this.add.image(34, h / 2, iconKey));
    this.maybeShowCueHint();
    return container;
  }

  /** First hold note / first choice cue this player has ever seen gets a one-line hint,
   *  the first time each appears — a persistent (not run-scoped) flag, since a returning
   *  player doesn't need this repeated on their second tour. */
  private maybeShowHoldHint(nearX: number): void {
    if (this.holdHintShown || hasSeenHoldHint()) return;
    this.holdHintShown = true;
    markHoldHintSeen();
    const hint = this.add.text(nearX, SPAWN_Y - 30, 'Press and hold…', textStyle('small', {
      fontSize: '14px', color: PALETTE_HEX.gold,
    })).setOrigin(0.5).setDepth(70);
    this.tweens.add({ targets: hint, alpha: 0, delay: 1600, duration: 400, onComplete: () => hint.destroy() });
  }

  private maybeShowCueHint(): void {
    if (this.cueHintShown || hasSeenCueHint()) return;
    this.cueHintShown = true;
    markCueHintSeen();
    const hint = this.add.text(W / 2, 470, 'Tap the banner to pick the moment\'s direction', textStyle('small', {
      fontSize: '14px', color: PALETTE_HEX.gold, wordWrap: { width: W - 120 }, align: 'center',
    })).setOrigin(0.5).setDepth(70);
    this.tweens.add({ targets: hint, alpha: 0, delay: 1600, duration: 400, onComplete: () => hint.destroy() });
  }

  private resolveCue(cs: CueState): void {
    if (cs.handled) return;
    cs.handled = true;
    this.expressionChoices.push(cs.cue.type);
    audio.crowdSwell(0.6, this.cheer());
    if (this.sings()) audio.crowdSing(this.singChord(cs.cue.t));
    this.crowd = Phaser.Math.Clamp(this.crowd + 4, 0, 100);
    this.progress.cuesTaken += 1;
    this.progress.crowdPeak = Math.max(this.progress.crowdPeak, this.crowd);
    this.checkGoalLive();
    this.updateCrowdFigures();
    cs.banner?.destroy();
  }

  private finish(): void {
    this.finished = true;
    this.releaseAllHolds();
    audio.stopMusic();
    // A song plays once per tour (setlist.ts): let its decoded track go (Q15, src/core/songTracks.ts).
    // Practice keeps it for the next loop.
    if (!this.encore?.part) releaseSongTrack(this.game, this.ctx.songId);
    const result = buildPerformanceResult(this.judgements, this.expressionChoices, { ...this.ctx, audienceMood: this.crowd });
    if (this.encore) { this.finishEncore(this.encore, letterGrade(result.ratio ?? 0)); return; }
    // The Setlist on the title screen offers every song played at a show (game/encore.ts).
    State.data.meta = noteSongPlayed(State.data.meta, this.ctx.songId);
    for (const flag of result.unlockedFlags) State.addFlag(flag);
    // Tonight's goal: met or not, and what it was worth (showcraft.ts goalReward).
    const met = goalMet(this.goal, this.progress, true);
    const letter = letterGrade(result.ratio ?? 0);
    if (met) {
      const reward = goalReward(this.night);
      State.applyStatDeltas(reward.deltas);
      State.addLocalLove(this.cityId, reward.localLove);
      State.addFlag(`show_goal_met_${this.cityId}_${this.visit}`);
    }
    const scoutImpressed = this.night.scouted && (letter === 'S' || letter === 'A');
    if (scoutImpressed) State.addFlag('scout_impressed');
    State.applyStatDeltas({ inspiration: Math.round(result.crowdConnection / 20), energy: -4 });
    State.addLocalLove(this.cityId, Math.round(result.crowdConnection / 10));
    // Remember the night. The route can book this city again on the return leg, and when it does
    // the town's reaction to THIS show is what the social feed is built from.
    recordShow(this.cityId, showBandFor(result.grade), State.data.localLove[this.cityId] ?? 0);
    // Fans last across tours and only go up; tonight's stage was the one they had already earned.
    const { meta: famed, ...fans } = noteShow(State.data.meta, { letter, crowd: result.crowdConnection });
    State.data.meta = famed;
    // The day's tray has played: said back on Results, then emptied for the next city.
    const todayLine = trayResultLine(trayFor(State.data.tonight, this.cityId));
    State.data.tonight = undefined;
    // The show is recorded: if the app closes on the results screen, Continue resumes after the
    // show, never replays it (2026-10-07).
    State.setProgress({ screen: 'city', cityId: this.cityId, nodeId: 'afterShow' });
    saveRun(State.data);
    // recordShow() above has already marked this city's first show, so Results cannot re-derive
    // which visit this was — a first visit would read as a return. Hand it over explicitly.
    goTo(this, 'Results', { cityId: this.cityId, result, visit: this.visit, fans,
      timingHintMs: timingHint(this.hitDeltas),
      tonight: { goal: this.goal.text, met, perks: this.perks.lines, night: this.night.line, scouted: this.night.scouted, scoutImpressed, letter,
        spotlight: spotlightAfterLine(State.data, this.cityId, this.visit), today: todayLine } },
      { theme: 'vinyl', label: 'That was the show' });
  }

  /** An encore is over: a full song records its grade in the profile and goes back to the
   *  Setlist; a practice part offers the loop again. Nothing in the run changes. */
  private finishEncore(run: EncoreRun, letter: LetterGrade): void {
    if (run.part) { this.showPracticeCard(run, letter); return; }
    const before = State.data.meta.encore ?? {};
    const prev = before[run.songId]?.[run.chart];
    State.data.meta.encore = recordEncore(before, run.songId, run.chart, letter, this.score);
    const best = State.data.meta.encore[run.songId][run.chart]!;
    const newBest = best.grade === letter && best.score === this.score && (!prev || prev.grade !== letter || prev.score !== this.score);
    const hardOpened = run.chart === 'normal' && !hardUnlocked(before, run.songId) && hardUnlocked(State.data.meta.encore, run.songId);
    saveProfile(State.data);
    goTo(this, 'Setlist', { last: { songId: run.songId, chart: run.chart, letter, score: this.score, newBest, hardOpened } },
      { theme: 'vinyl', label: 'Encore!' });
  }

  /** End of a practice loop: how the part went, then go again or back to the Setlist. */
  private showPracticeCard(run: EncoreRun, letter: LetterGrade): void {
    const c = this.add.container(0, 0).setDepth(300);
    c.add(this.add.rectangle(0, 0, W, H, 0x101826, 0.72).setOrigin(0, 0).setInteractive());
    c.add(this.add.rectangle(80, 420, W - 160, 380, 0x1a2436, 0.97).setOrigin(0, 0).setStrokeStyle(3, PALETTE.gold));
    c.add(this.add.text(W / 2, 480, `PRACTICE · ${run.part!.label.toUpperCase()}`, textStyle('h1', { fontSize: '28px', color: PALETTE_HEX.gold })).setOrigin(0.5));
    c.add(this.add.text(W / 2, 560, letter, textStyle('title', { fontSize: '84px', color: PALETTE_HEX.cream })).setOrigin(0.5));
    c.add(this.add.text(W / 2, 630, 'Practice grades are not recorded.', textStyle('small', { fontSize: '17px', color: PALETTE_HEX.cream })).setOrigin(0.5));
    c.add(createButton(this, 120, 690, 230, 70, 'Again', () => this.scene.restart({ cityId: this.cityId, encore: run }), { fillColor: PALETTE.teal, fontSize: '20px' }));
    c.add(createButton(this, W - 350, 690, 230, 70, 'Setlist', () => {
      releaseSongTrack(this.game, run.songId);
      goTo(this, 'Setlist', {});
    }, { fillColor: 0x8a6fa3, fontSize: '20px' }));
    announce(`Practice ${run.part!.label}: ${letter}. Again, or back to the Setlist.`);
  }

  /** A goal met mid-song gets its moment straight away. */
  private checkGoalLive(): void {
    if (this.encore) return;
    this.updateGoalChip();
    if (this.goalShown || !this.goal || !goalMet(this.goal, this.progress, false)) return;
    this.goalShown = true;
    // A moment, not a sign: left up, it covered the band's name on the big stages. The chip keeps saying it.
    const s = stamp(this, W / 2, 330, 'GOAL!', PALETTE.teal, 34);
    this.time.delayedCall(2000, () => { this.tweens.killTweensOf(s); this.tweens.add({ targets: s, alpha: 0, duration: 300, onComplete: () => s.destroy() }); });
    audio.crowdSwell(0.5, this.cheer());
  }

  /** Before the first note (QA round 4: testers never saw the goal or the band's help in the old
   *  4-second banner). A card: tonight's goal and what it is worth, the wildcard, and all four
   *  bandmates, each helping or showing what growing close would unlock. Play starts the song;
   *  so does a short countdown, so the card never blocks anyone. */
  private showTonightCard(city: CityDef, start: () => void): void {
    const rows = bandmateHelpRows(State.data.relationships);
    const c = this.add.container(0, 0).setDepth(300);
    // What the day added (game/tonightTray.ts) gets its own block; the card grows to hold it.
    const pieces = trayFor(State.data.tonight, city.id);
    const extra = pieces.length ? 52 + pieces.length * 30 : 0;
    const top = 150 - Math.floor(extra / 2), h = 820 + extra;
    c.add(this.add.rectangle(0, 0, W, H, 0x101826, 0.72).setOrigin(0, 0).setInteractive());
    c.add(this.add.rectangle(40, top, W - 80, h, 0x1a2436, 0.97).setOrigin(0, 0).setStrokeStyle(3, PALETTE.gold));
    c.add(this.add.text(W / 2, top + 44, `TONIGHT IN ${city.name.toUpperCase()}`, textStyle('h1', { fontSize: '30px', color: PALETTE_HEX.gold })).setOrigin(0.5));
    c.add(this.add.text(W / 2, top + 100, `Goal: ${this.goal.text}`, textStyle('h2', { fontSize: '25px', color: PALETTE_HEX.cream, align: 'center', wordWrap: { width: W - 140 } })).setOrigin(0.5));
    c.add(this.add.text(W / 2, top + 140, `${goalRewardLine(this.night)}. A GOAL! stamp shows the moment you do.`, textStyle('small', { fontSize: '16px', color: PALETTE_HEX.cream, align: 'center', wordWrap: { width: W - 140 } })).setOrigin(0.5, 0));
    let y = top + 210;
    if (this.night.line) {
      const t = this.add.text(W / 2, y, this.night.line, textStyle('small', { fontSize: '17px', color: PALETTE_HEX.gold, align: 'center', wordWrap: { width: W - 140 } })).setOrigin(0.5, 0);
      c.add(t); y += t.height + 22;
    }
    if (pieces.length) {
      c.add(this.add.text(W / 2, y, 'FROM YOUR DAY', textStyle('small', { fontSize: '16px', fontStyle: '700', color: PALETTE_HEX.gold })).setOrigin(0.5, 0));
      y += 34;
      for (const p of pieces) {
        c.add(this.add.text(W / 2, y, `+ ${pieceLine(p)}`, textStyle('small', { fontSize: '17px', color: PALETTE_HEX.cream, align: 'center' })).setOrigin(0.5, 0).setName('trayLine'));
        y += 30;
      }
      y += 18;
    }
    c.add(this.add.text(W / 2, y, 'ON STAGE WITH YOU', textStyle('small', { fontSize: '16px', fontStyle: '700', color: PALETTE_HEX.gold })).setOrigin(0.5, 0));
    y += 40;
    for (const r of rows) {
      // QA round 4 #10: the faces sat straight on the navy card, half transparent and greyed when
      // not helping, and on an iPhone they all but vanished. Each face now sits on a light disc with
      // a ring (gold when that bandmate helps tonight), at full strength either way; the text says
      // who helps.
      const disc = this.add.circle(110, y + 38, 40, PALETTE.cream, 1).setStrokeStyle(4, r.active ? PALETTE.gold : 0x8fb7c9, 1);
      const portrait = this.add.image(110, y + 38, ensurePortrait(this, r.id, 'happy'));
      portrait.setScale(Math.min(76 / portrait.width, 76 / portrait.height));
      c.add(disc);
      const line = this.add.text(170, y + 38, `${r.active ? '✓ ' : ''}${r.line}`, textStyle('body', {
        fontSize: '19px', color: r.active ? PALETTE_HEX.gold : PALETTE_HEX.cream, wordWrap: { width: W - 260 },
      })).setOrigin(0, 0.5).setAlpha(r.active ? 1 : 0.85);
      c.add([portrait, line]);
      y += 92;
    }
    const n = rows.filter((r) => r.active).length;
    c.add(this.add.text(W / 2, y + 6, n ? `${n} bandmate${n === 1 ? ' is' : 's are'} helping tonight.` : 'Nobody is close enough to help yet. Time with them in each city changes that.',
      textStyle('small', { fontSize: '16px', color: PALETTE_HEX.cream, align: 'center', wordWrap: { width: W - 140 } })).setOrigin(0.5, 0));
    const bar = this.add.rectangle(W / 2 - 150, top + h - 30, 300, 8, PALETTE.gold, 0.9).setOrigin(0, 0.5);
    c.add(bar);
    let done = false;
    const go = () => { if (done) return; done = true; timer.remove(); c.destroy(); start(); };
    c.add(createButton(this, W / 2 - 150, top + h - 130, 300, 76, 'Play', go, { fillColor: 0x3e7c7b, fontSize: '24px' }));
    announce(`Tonight's goal: ${this.goal.text}. ${[...pieces.map(pieceLine), ...rows.filter((r) => r.active).map((r) => r.line)].join('. ')}`);
    const total = TONIGHT_CARD_MS;
    let waited = 0;
    let last = this.time.now;
    const timer = this.time.addEvent({ delay: 100, loop: true, callback: () => {
      // Real time, not ticks: a looped timer fires at most once per frame, so counting 100 ms a tick
      // took 90 frames and stretched the card below 10 fps. The cap stops a pause using it all up.
      const now = this.time.now;
      waited += Math.min(now - last, 1000);
      last = now;
      const left = Math.max(0, total - waited);
      bar.setDisplaySize(300 * (left / total), 8);
      if (left <= 0) go();
    } });
  }

  /** The goal, live, for the whole song: what it is and how far along (QA round 4). */
  private createGoalChip(): void {
    this.goalChipBg = this.add.rectangle(W / 2, 112, 420, 40, 0x1a2436, 0.88).setOrigin(0.5, 0).setDepth(55).setStrokeStyle(2, PALETTE.gold, 0.8);
    this.goalChip = this.add.text(W / 2, 132, '', textStyle('small', { fontSize: '16px', fontStyle: '700', color: PALETTE_HEX.cream })).setOrigin(0.5).setDepth(56);
    this.updateGoalChip();
  }

  private updateGoalChip(): void {
    if (!this.goalChip || !this.goal) return;
    const met = this.goalShown || goalMet(this.goal, this.progress, false);
    const lost = !met && goalLost(this.goal, this.progress);
    const body = met ? `${this.goal.text}: done!` : goalProgressText(this.goal, this.progress, this.crowd);
    this.goalChip.setText(`GOAL  ${body}${lost ? '  (not tonight)' : ''}`).setColor(met ? PALETTE_HEX.gold : PALETTE_HEX.cream);
    this.goalChipBg?.setDisplaySize(Math.min(W - 200, Math.max(300, this.goalChip.width + 40)), 40);
  }

  /** The Spotlight Bridge on stage: the lanes take the bandmate's light, their portrait and a
   *  caption sit between the hit line and the crowd (clear of every falling note), and the screen
   *  reader hears who has the bridge. Reduced motion: no fades, the same static picture. */
  private showSpotlight(): void {
    const plan = this.spotPlan!;
    const reduced = State.data.accessibility.reducedMotion;
    const lanesW = LANE_W * getSong(songForVisit(getCity(this.cityId), State.data.seed, this.visit)).lanes;
    const layer = this.add.container(0, 0).setDepth(4).setName('spotlight');
    const wash = this.add.rectangle(LANE_X_START, 0, lanesW, H, plan.light, 0.14).setOrigin(0, 0);
    const cone = this.add.graphics();
    cone.fillStyle(plan.light, 0.16);
    cone.fillTriangle(LANE_X_START + lanesW / 2 - 40, 0, LANE_X_START - 20, HIT_LINE_Y, LANE_X_START + lanesW + 20, HIT_LINE_Y);
    layer.add([wash, cone]);
    const name = BANDMATE_NAME[plan.mate];
    // Below the hit line and above the crowd: nothing falls there, so the caption never hides a note.
    const chip = this.add.container(W / 2, H - 134).setDepth(57).setName('spotlightChip');
    const bg = this.add.rectangle(0, 0, 420, 52, 0x1a2436, 0.9).setStrokeStyle(3, plan.light, 1);
    const face = this.add.image(-180, 0, ensurePortrait(this, plan.mate, 'happy')).setScale(0.17);
    const label = this.add.text(-140, 0, `${name} takes the bridge`, textStyle('small', { fontSize: '18px', fontStyle: '700', color: PALETTE_HEX.cream })).setOrigin(0, 0.5);
    chip.add([bg, face, label]);
    this.spotLayer = this.add.container(0, 0, [layer, chip]).setName('spotlightRoot');
    if (!reduced) {
      layer.setAlpha(0); chip.setAlpha(0);
      this.tweens.add({ targets: [layer, chip], alpha: 1, duration: 600 });
    }
    announce(`${name} takes the bridge.`);
  }

  /** The lanes take the light of the song's section (src/game/showcraft.ts stageSection): dim for
   *  the intro, clear for the verses, warm for the outro. Lights only: no camera moves, nothing over
   *  the hit line, and under reduced motion the colour simply switches. */
  /** On every beat the hit line swells, the fans bob and the city's light breathes over the
   *  lanes, hardest on the first beat of the bar. Off under reduced motion and on a device that
   *  already dropped its moving lights; the wash is also off under no-flash. */
  private pulseStage(t: number): void {
    const a11y = State.data.accessibility;
    const allowed = pulseAllowed({ lite: this.stageIsLite, reducedMotion: a11y.reducedMotion }) && !this.countInStartedAt;
    const { k, accent } = allowed ? beatPulse(t, this.bpm) : { k: 0, accent: false };
    this.hitLine?.setScale(1, 1 + k * (accent ? 0.5 : 0.25));
    if (this.hitLine) this.hitLine.y = HIT_LINE_Y - 14 - k * (accent ? 3.5 : 1.75);
    this.beatWash?.setAlpha(a11y.noFlash ? 0 : k * (accent ? 0.07 : 0.035));
    for (const fig of this.crowdFigures) {
      const rest = fig.getData('restY') as number | undefined;
      if (rest === undefined || this.tweens.isTweening(fig)) continue;
      fig.y = rest - k * (accent ? 6 : 3);
    }
  }

  /** Today's minigames pay off 40% of the way through the song: the crowd cheers, by name. */
  private maybeTrayMoment(t: number): void {
    if (this.trayMomentDone || !this.ctx) return;
    const span = this.noteSpan.last - this.noteSpan.first;
    if (span <= 0 || t < this.noteSpan.first + span * 0.4) return;
    this.trayMomentDone = true;
    this.crowd = Phaser.Math.Clamp(this.crowd + this.tray.momentCrowd * this.tray.moments.length, 0, 100);
    this.progress.crowdPeak = Math.max(this.progress.crowdPeak, this.crowd);
    this.updateCrowdFigures();
    const text = `${this.tray.moments.join('\n')}\nThe crowd cheers!`;
    announce(text.replace(/\n/g, '. '));
    const msg = this.add.text(W / 2, HIT_LINE_Y - 260, text, textStyle('h2', {
      fontSize: '22px', color: PALETTE_HEX.gold, align: 'center', stroke: '#13152f', strokeThickness: 5, wordWrap: { width: W - 160 },
    })).setOrigin(0.5).setDepth(95).setName('trayMoment');
    if (State.data.accessibility.reducedMotion) { this.time.delayedCall(2200, () => msg.destroy()); return; }
    msg.setScale(0.7).setAlpha(0);
    this.tweens.add({ targets: msg, scale: 1, alpha: 1, duration: 240, ease: 'Back.easeOut' });
    this.tweens.add({ targets: msg, alpha: 0, y: msg.y - 30, delay: 1900, duration: 500, onComplete: () => msg.destroy() });
  }

  /** The song's one signature moment (game/stage.ts SIGNATURE_MOMENTS), once, behind the notes. */
  private maybeSignature(t: number): void {
    if (this.signatureDone || this.stageIsLite || !this.ctx) return;
    const sig = signatureFor(this.ctx.songId);
    if (!sig) { this.signatureDone = true; return; }
    const span = this.noteSpan.last - this.noteSpan.first;
    if (span <= 0 || t < this.noteSpan.first + span * sig.atRatio) return;
    this.signatureDone = true;
    spawnSignature(this, sig.kind, sig.colors, { left: LANE_X_START, right: LANE_X_START + LANE_W * 4, top: SPAWN_Y, bottom: HIT_LINE_Y - 60 });
  }

  private updateSection(t: number): void {
    if (!this.sectionWash) return;
    const span = this.noteSpan.last - this.noteSpan.first;
    const f = span > 0 ? (t - this.noteSpan.first) / span : 0;
    const sec = stageSection(f, !!this.spotPlan);
    if (sec.id === this.section) return;
    if (this.section && hasGear(State.data.meta, 'monitors') && State.data.accessibility.tapSoundEnabled) audio.playGear('bell');
    this.section = sec.id;
    this.sectionWash.setFillStyle(sec.color, this.sectionWash.fillAlpha);
    if (State.data.accessibility.reducedMotion) this.sectionWash.setFillStyle(sec.color, sec.alpha);
    else this.tweens.add({ targets: this.sectionWash, fillAlpha: sec.alpha, duration: 700 });
  }

  private hideSpotlight(): void {
    const root = this.spotLayer;
    this.spotDone = true;
    this.spotLayer = null;
    if (!root) return;
    if (State.data.accessibility.reducedMotion) { root.destroy(); return; }
    this.tweens.add({ targets: root.list, alpha: 0, duration: 600, onComplete: () => root.destroy() });
  }

  /** A bandmate's help, named in the lane the moment it lands; at most once every few seconds each. */
  private perkCallout(id: string, lane: number, text: string): void {
    const now = this.time.now;
    if ((this.perkSaidAt[id] ?? -1e9) > now - 4000) return;
    this.perkSaidAt[id] = now;
    const t = this.add.text(this.laneCenterX(lane), HIT_LINE_Y - 140, text, textStyle('small', { fontSize: '15px', color: PALETTE_HEX.gold })).setOrigin(0.5).setDepth(90);
    this.tweens.add({ targets: t, alpha: 0, y: t.y - 30, duration: 900, onComplete: () => t.destroy() });
  }

  private showShieldText(lane: number, line: string): void {
    const t = this.add.text(this.laneCenterX(lane), HIT_LINE_Y - 140, line, textStyle('small', { fontSize: '15px', color: PALETTE_HEX.gold })).setOrigin(0.5).setDepth(90);
    this.tweens.add({ targets: t, alpha: 0, y: t.y - 30, duration: 700, onComplete: () => t.destroy() });
  }
}
