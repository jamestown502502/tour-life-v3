import Phaser from 'phaser';
import { announce } from './a11yLive';
import { BRAND, PALETTE, PALETTE_HEX, W } from '../const';
import { saveRun } from '../core/save';
import { offsetAfterHint } from '../game/stage';
import { createButton } from './Button';
import { goTo, fadeIn } from './transition';
import { getCity } from '../game/content';
import { letterGrade, type PerformanceResult } from '../game/rhythm';
import { addTextScrim, textStyle } from './textStyles';
import { State } from '../core/state';
import { audio } from '../core/audio';
import { bedForCity } from '../game/ambience';
import { hasRealAsset } from '../core/assets';
import { ensureCrowdFigure, ensureRhythmStageBackdrop } from '../art/sprites';
import { addCoverBackground } from '../art/background';
import { stageProgress, type ShowFans } from '../game/fame';
import { FULL_COMBO_FLAG } from '../game/wildcard';

// Addendum v2, Item 7: same 5-member crowd set Rhythm uses, at the run's FINAL mood
// (crowdConnection is already the same 0-100 scale RhythmScene's own live `crowd` value uses —
// see game/rhythm.ts's buildPerformanceResult) — "the show you just played, where you played it."
const CROWD_MEMBER_COUNT = 5;

const GRADE_LABELS: Record<string, string> = {
  perfect: 'A flawless set.', good: 'A warm, solid show.', ok: 'A show with rough edges, still felt.', miss: 'Rough night — and the room stayed anyway.',
};

export class ResultsScene extends Phaser.Scene {
  constructor() { super('Results'); }

  private cityId!: string;
  private result!: PerformanceResult;

  /** 0 first visit, 1 return. Passed by RhythmScene, because the show is already recorded by now. */
  private visit = 0;

  private tonight: { goal: string; met: boolean; perks: string[]; night: string | null; scouted: boolean; scoutImpressed: boolean; spotlight?: string | null; today?: string | null } | null = null;

  /** How far tonight's taps ran late (+) or early (-), when it was steady enough to act on. */
  private timingHintMs = 0;

  /** What tonight did for the band's name (game/fame.ts). */
  private fans: ShowFans | null = null;

  init(data: { fans?: ShowFans; cityId: string; result: PerformanceResult; visit?: number; tonight?: ResultsScene['tonight']; timingHintMs?: number }): void {
    this.cityId = data.cityId;
    this.result = data.result;
    this.visit = data.visit ?? 0;
    this.tonight = data.tonight ?? null;
    this.timingHintMs = data.timingHintMs ?? 0;
    this.fans = data.fans ?? null;
  }

  create(): void {
    fadeIn(this);
    const city = getCity(this.cityId);
    // Addendum v2, Item 10c: reuse the same stage backdrop Rhythm just showed (real asset with
    // its built-in legibility scrim, or the flat night-rect fallback) — "the show you just
    // played, where you played it," not a plain color card.
    const stageBgKey = ensureRhythmStageBackdrop(this, city.id, this.visit);
    addCoverBackground(this, stageBgKey);

    // The room after the show still sounds like the song that was just played, a little slower.
    // This scene set no bed at all before, so it kept whatever RhythmScene left running — which,
    // when the show used a real backing track, meant the full track carried on under the results.
    const bed = bedForCity(city.id, State.data.seed, (State.data.cityMemories ?? []).filter((m) => m.firstShowRecorded).map((m) => m.cityId), 0.45);
    audio.playAmbience(bed.chords, bed.bpm, bed.waveform);

    // Letter plate: stamps in from oversized-and-transparent to settled. Presentational only —
    // like everything else on this screen, it never gates the story.
    const letter = letterGrade(this.result.ratio ?? 0);
    // QA round 2 #12: a bare "B" at the top did not say whether it was the score. It is labelled as
    // the show grade, with the scale beside it.
    addTextScrim(this, W / 2, 62, 300, 40, 0.8);
    this.add.text(W / 2, 62, 'SHOW GRADE', textStyle('h2', { fontSize: '22px', color: PALETTE_HEX.cream })).setOrigin(0.5);
    addTextScrim(this, W / 2, 232, 420, 32, 0.8);
    this.add.text(W / 2, 232, `${letter} on a scale of S, A, B, C, D, E  ·  from notes landed`,
      textStyle('small', { fontSize: '15px', color: PALETTE_HEX.cream })).setOrigin(0.5);
    const plate = this.add.text(W / 2, 150, letter, textStyle('title', { fontSize: '120px', color: BRAND.orange }))
      .setOrigin(0.5).setAlpha(0).setScale(2.2);
    if (State.data.accessibility.reducedMotion) {
      plate.setAlpha(1).setScale(1);
    } else {
      this.tweens.add({ targets: plate, alpha: 1, scale: 1, duration: 420, ease: 'Back.easeOut', delay: 150 });
    }

    // One scrim behind the whole readout. This screen draws straight onto the city's rhythm-stage
    // art — neon signage, stage wash, a lit window — and every line below was authored back when
    // a stale asset manifest meant the flat code-drawn fallback was what actually rendered. Sent
    // in live as an unreadable results screen.
    // 0.88, not the 0.72 default. CI runs four device profiles and iPhone 12 measured the
    // breakdown rows at 4.29:1 and 4.50:1 against a 4.5 floor -- borderline on a local Pixel 7 run
    // and failing there. This screen sits on the city's lit rhythm-stage art (neon signage, stage
    // wash), which is the brightest backdrop any text in the game has to survive, so it needs more
    // than the standard scrim rather than exactly enough on one device.
    addTextScrim(this, W / 2, 400, W - 40, 320, 0.88);

    this.add.text(W / 2, 290, city.name, textStyle('h1')).setOrigin(0.5);
    this.add.text(W / 2, 350, GRADE_LABELS[this.result.grade],
      textStyle('body', { fontSize: '22px', wordWrap: { width: W - 140 }, align: 'center' })).setOrigin(0.5);

    // The breakdown, not just the total. "Why always C?" is unanswerable from a ratio: hitting
    // every note slightly late and missing half the chart can land the same letter, and they need
    // opposite things from the player. Naming the counts turns the score into feedback.
    const jc = this.result.judgementCounts ?? { perfect: 0, good: 0, ok: 0, miss: 0 };
    const landed = jc.perfect + jc.good + jc.ok;
    this.add.text(W / 2, 420, `${landed} of ${landed + jc.miss} notes landed`,
      textStyle('small', { fontSize: '18px' })).setOrigin(0.5);
    this.add.text(W / 2, 452, `Perfect ${jc.perfect}  ·  Good ${jc.good}  ·  Close ${jc.ok}  ·  Missed ${jc.miss}`,
      textStyle('small', { fontSize: '16px', color: PALETTE_HEX.cream })).setOrigin(0.5);
    this.add.text(W / 2, 486, `Timing score: ${this.result.timingScore}  ·  Crowd: ${this.result.crowdConnection}`,
      textStyle('small', { fontSize: '16px' })).setOrigin(0.5);
    // Landing an entire chart without dropping a note is the one performance milestone worth
    // naming outright. The game tracked it in the combo counter and then threw it away at the end,
    // so the achievement rhythm players actually chase left no trace on the results screen.
    // THE RETURN LEG, ON THE RESULTS SCREEN. The town already remembers your first night here and
    // the social feed already uses it — but the one screen where the comparison actually lands,
    // the moment you finish the second show, said nothing about it. Tying the score to the story
    // is what stops a rhythm result being a number and starts it being the second night.
    const memory = (State.data.cityMemories ?? []).find((m) => m.cityId === this.cityId && m.firstShowRecorded);
    if (memory && memory.secondShow) {
      const RANK: Record<string, number> = { rough: 0, solid: 1, triumph: 2 };
      const before = RANK[memory.show] ?? 0, now = RANK[memory.secondShow] ?? 0;
      const line = now > before ? `Better than your first night in ${city.name}.`
        : now < before ? `Not the night you had here the first time.`
        : `About the same room you left behind here.`;
      this.add.text(W / 2, 518, line,
        textStyle('small', { fontSize: '16px', color: PALETTE_HEX.gold, wordWrap: { width: W - 140 }, align: 'center' })).setOrigin(0.5);
    }

    if (landed > 0 && jc.miss === 0) {
      State.addFlag(FULL_COMBO_FLAG); // counts toward the "one whole show without dropping a note" tour goal
      const fc = this.add.text(W / 2, 552, 'FULL COMBO — not one note dropped',
        textStyle('body', { fontSize: '19px', color: PALETTE_HEX.gold })).setOrigin(0.5);
      if (!State.data.accessibility.reducedMotion) {
        this.tweens.add({ targets: fc, scale: { from: 0.86, to: 1 }, duration: 380, ease: 'Back.easeOut', delay: 500 });
      }
    }
    if (this.result.expressionChoices.length > 0) {
      this.add.text(W / 2, 520, `Moments: ${this.result.expressionChoices.map((c) => c.replace(/_/g, ' ')).join(', ')}`,
        textStyle('small', { fontSize: '15px', color: PALETTE_HEX.cream, wordWrap: { width: W - 140 }, align: 'center' })).setOrigin(0.5);
    }

    this.renderCrowdStrip(city.id);

    this.renderTonight();

    // Below tonight's goal now, so the goal is read before moving on (QA round 4).
    // Beside the timing fix when there is one, so the fans keep the row underneath.
    const fix = this.timingHintMs !== 0;
    createButton(this, fix ? W - 330 : W / 2 - 150, 1060, fix ? 290 : 300, 70, 'Continue', () => {
      goTo(this, 'City', { cityId: this.cityId, phase: 'afterShow' });
    }, { fillColor: 0x3e7c7b });

    this.renderFans();

    // Road comforts (2026-11-10): a timing check from the show just played. When the taps ran
    // steadily early or late, one tap lines the notes up with this player on this device.
    if (this.timingHintMs !== 0) {
      const ms = Math.abs(this.timingHintMs), way = this.timingHintMs > 0 ? 'late' : 'early';
      const btn = createButton(this, 40, 1060, 330, 70, `Taps ran ${ms} ms ${way}: fix my timing`, () => {
        if (!this.timingHintMs) return;
        State.data.accessibility.audioOffsetMs = offsetAfterHint(State.data.accessibility.audioOffsetMs, this.timingHintMs);
        this.timingHintMs = 0;
        saveRun(State.data);
        btn.destroy();
        announce('Timing adjusted. You can change it in Settings.');
        addTextScrim(this, 205, 1095, 330, 60, 0.88);
        this.add.text(205, 1095, 'Timing adjusted. You can change it in Settings.', textStyle('small', { fontSize: '16px', color: PALETTE_HEX.cream, align: 'center', wordWrap: { width: 300 } })).setOrigin(0.5);
      }, { fillColor: PALETTE.plum, fontSize: '16px' });
    }
  }

  /** Tonight's new fans, and how far it is to the next stage. The bar fills to where you are now. */
  private renderFans(): void {
    const f = this.fans;
    if (!f) return;
    const p = stageProgress(f.after), from = f.opened ? 0 : stageProgress(f.before).share;
    const x = 70, w = W - 140, y = 1144;
    addTextScrim(this, W / 2, y + 44, W - 60, 92, 0.9);
    const n = (v: number) => v.toLocaleString('en-US');
    this.add.text(x, y + 6, `+${n(f.gained)} fans`, textStyle('h2', { fontSize: '21px', color: PALETTE_HEX.gold })).setName('fansGained');
    this.add.text(x + w, y + 9, `${n(f.after)} in all`, textStyle('small', { fontSize: '17px', color: PALETTE_HEX.cream })).setOrigin(1, 0);
    this.add.rectangle(x, y + 44, w, 12, 0x000000, 0.5).setOrigin(0, 0.5).setStrokeStyle(1, PALETTE.gold, 0.6);
    const bar = this.add.rectangle(x, y + 44, Math.max(2, w * from), 10, PALETTE.gold, 1).setOrigin(0, 0.5).setName('fansBar');
    const to = Math.max(2, w * p.share);
    if (State.data.accessibility.reducedMotion) bar.width = to;
    else this.tweens.add({ targets: bar, width: to, duration: 900, delay: 500, ease: 'Cubic.easeOut' });
    const line = f.opened ? `${f.opened.name.toUpperCase()} UNLOCKED: your next show is on a bigger stage`
      : p.next ? `${p.stage.name} now  ·  ${n(p.toGo)} more to the ${p.next.name}` : 'The main stage is yours.';
    this.add.text(W / 2, y + 70, line, textStyle('small', { fontSize: '16px', fontStyle: f.opened ? '700' : '400', color: f.opened ? PALETTE_HEX.gold : PALETTE_HEX.cream })).setOrigin(0.5).setName('fansLine');
    announce(`${f.gained} new fans, ${f.after} in all. ${line}.`);
  }

  /** Tonight's goal, met or not, as a stamp of its own, and who changed how the show played
   *  (showcraft.ts). QA round 4: testers never found the MET line, a 16 px row under the Continue
   *  button; it is now a panel above it with a stamp. */
  private renderTonight(): void {
    const t = this.tonight;
    if (!t) return;
    const top = 640;
    const lines: string[] = [];
    lines.push(t.perks.length ? `Helping on stage: ${t.perks.map((p) => p.split(':')[0]).join(' and ').replace(/ locks the tempo| covers your slips| carries the long notes| works the room/g, '')}` : 'No bandmate was close enough to help yet. Time with them changes the next show.');
    if (t.scouted) lines.push(t.scoutImpressed ? 'The label scout was impressed.' : 'The label scout left before the encore.');
    if (t.met) lines.push('Goal reward: more local love and inspiration.');
    // The Spotlight Bridge, said back (src/game/spotlight.ts): who had it, and what it did.
    if (t.spotlight) lines.push(t.spotlight);
    // What the city's day added to the show (game/tonightTray.ts), said back by name.
    if (t.today) lines.push(t.today);
    const extra = Math.max(0, lines.length - 4) * 34;
    addTextScrim(this, W / 2, top + 175 + extra / 2, W - 60, 350 + extra, 0.9);
    this.add.text(W / 2, top + 30, "TONIGHT'S GOAL", textStyle('small', { fontSize: '17px', fontStyle: '700', color: PALETTE_HEX.gold })).setOrigin(0.5);
    this.add.text(W / 2, top + 70, t.goal, textStyle('h2', { fontSize: '24px', color: PALETTE_HEX.cream, align: 'center', wordWrap: { width: W - 120 } })).setOrigin(0.5);
    const word = t.met ? 'MET' : 'NOT THIS TIME';
    const st = this.add.text(W / 2, top + 140, word, textStyle('title', { fontSize: t.met ? '64px' : '40px', color: t.met ? BRAND.orange : PALETTE_HEX.cream }))
      .setOrigin(0.5).setAngle(-6);
    if (!State.data.accessibility.reducedMotion) {
      st.setScale(1.8).setAlpha(0);
      this.tweens.add({ targets: st, scale: 1, alpha: 1, duration: 360, ease: 'Back.easeOut', delay: 700 });
    }
    lines.forEach((line, i) => {
      this.add.text(W / 2, top + 210 + i * 34, line, textStyle('small', {
        fontSize: '17px', color: PALETTE_HEX.cream, wordWrap: { width: W - 120 }, align: 'center',
      })).setOrigin(0.5);
    });
    announce(`Tonight's goal, ${t.goal}: ${t.met ? 'met' : 'not this time'}.`);
  }

  /** "The crowd" strip at the run's final mood — same 5 members Rhythm just showed, same
   *  good/bad art, code-drawn silhouette fallback if this city has no real crowd set. */
  private renderCrowdStrip(cityId: string): void {
    const hasReal = hasRealAsset(`crowd_${cityId}_m1_good`);
    const raisedCount = Math.round((Phaser.Math.Clamp(this.result.crowdConnection, 0, 100) / 100) * CROWD_MEMBER_COUNT);
    const y = 600;
    const span = 260;
    const downKey = ensureCrowdFigure(this, false);
    const upKey = ensureCrowdFigure(this, true);
    for (let i = 0; i < CROWD_MEMBER_COUNT; i++) {
      const x = W / 2 - span / 2 + (span / (CROWD_MEMBER_COUNT - 1)) * i;
      const good = i < raisedCount;
      const key = hasReal ? `crowd_${cityId}_m${i + 1}_${good ? 'good' : 'bad'}` : (good ? upKey : downKey);
      const fig = this.add.image(x, y, key).setOrigin(0.5, 1);
      if (hasReal) fig.setDisplaySize(44, 62); else fig.setDisplaySize(22, 29);
    }
  }
}
