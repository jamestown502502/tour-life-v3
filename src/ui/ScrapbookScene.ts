import Phaser from 'phaser';
import { spineFor, spineFlag } from '../../content/spines';
import { MINIGAME_SKILL, takeawayFor, PINNED_LESSON_KEY, pinnedLesson } from '../game/craft';
import { minigamePlayedFlag } from '../game/minigame';
import { CITIES } from '../game/content';
import { saveRun } from '../core/save';
import { LEDGER_LESSONS, LEDGER_TYPES, type LedgerType } from '../game/ledger';
import { addCoverBackground } from '../art/background';
import { PALETTE, PALETTE_HEX, W } from '../const';
import { ensureDialoguePanel, ensureScrapbookCard, ensureSceneBackdrop } from '../art/sprites';
import { spawnConfetti, applyVignette } from '../art/effects';
import { fundLeft } from '../game/fame';
import { createButton } from './Button';
import { wildcardFor, goalFor } from '../game/wildcard';
import { goTo, fadeIn } from './transition';
import { State } from '../core/state';
import { getCity, getSong } from '../game/content';
import { songForVisit } from '../game/setlist';
import { explainEnding, generateEnding } from '../game/endings';
import { clearSave } from '../core/save';
import { textStyle } from './textStyles';
import { announce } from './a11yLive';
import { addHelpButton } from './HelpButton';
import { getEpilogue } from '../../content/epilogues';
import { keptPromise, promiseCitation } from '../game/promise';
import { pendingChapter, twoToursSummary } from '../../content/chapters';

export class ScrapbookScene extends Phaser.Scene {
  constructor() { super('Scrapbook'); }

  private endingId!: string;
  private tags!: string[];

  init(data: { endingId?: string; tags?: string[] }): void {
    if (data.endingId && data.tags) {
      this.endingId = data.endingId;
      this.tags = data.tags;
    } else {
      const ending = generateEnding(State.data);
      this.endingId = ending.id;
      this.tags = ending.tags;
    }
  }

  create(): void {
    // A tour chapter not yet played (a reload mid-chapter, or a tour finished before chapters
    // existed) plays first: progress stays on 'scrapbook' while it runs (src/ui/ChapterScene.ts).
    const chapter = pendingChapter(State.data.meta);
    if (chapter) {
      this.scene.start('Chapter', { chapter, endingId: this.endingId, tags: this.tags });
      return;
    }
    fadeIn(this);
    // Painted backdrop (pre-public "no barren screens" pass) — the scrapbook and its "Two Months
    // Later" epilogue are the screens a player sits with longest, and they were bare navy. Falls
    // back to a code-drawn gradient if the asset is missing.
    const bgKey = ensureSceneBackdrop(this, 'scrapbook', PALETTE.plum);
    applyVignette(addCoverBackground(this, bgKey));
    spawnConfetti(this);
    addHelpButton(this, 'This is your Tour Scrapbook — a record of the run you just played. Start a new tour any time.');

    const cardKey = ensureScrapbookCard(this);
    this.add.image(40, 90, cardKey).setOrigin(0, 0);

    this.add.text(W / 2, 130, this.endingId.replace(/_/g, ' '),
      textStyle('title', { fontSize: '30px', color: PALETTE_HEX.terracotta, shadow: undefined })).setOrigin(0.5);
    this.add.text(W / 2, 175, this.tags.join(' · '), textStyle('dialogue', { fontSize: '18px', shadow: undefined })).setOrigin(0.5);

    const route = State.data.route.map((s) => getCity(s.cityId).name).join(' → ');
    this.add.text(W / 2, 240, `Route: ${route}`,
      textStyle('dialogue', { fontSize: '16px', shadow: undefined, wordWrap: { width: W - 180 }, align: 'center' })).setOrigin(0.5);

    // The songs this run ACTUALLY played, in route order — including the return leg's second
    // song, which is the whole point of the pair. Was each city's nominal songId, which listed the
    // first song twice for a revisited city and never named the one that closed the tour.
    const played: string[] = [];
    for (const stop of State.data.route) {
      const city = getCity(stop.cityId);
      const visit = played.filter((_, i) => State.data.route[i]?.cityId === stop.cityId).length;
      played.push(getSong(songForVisit(city, State.data.seed, Math.min(visit, 1))).name);
    }
    const setlist = played.join(', ');
    // QA #11: every dynamic line wraps and the lines stack from measured heights, so a long
    // setlist or souvenir list on a narrow phone can never run off the card.
    const setlistText = this.add.text(W / 2, 268, `Setlist: ${setlist}`, textStyle('dialogue', { fontSize: '15px', shadow: undefined, wordWrap: { width: W - 180 }, align: 'center' })).setOrigin(0.5, 0);

    const souvenirs = State.data.inventory.map((i) => i.name).join(' · ') || 'none collected';
    const souvenirText = this.add.text(W / 2, setlistText.y + setlistText.height + 14, `Souvenirs: ${souvenirs}`,
      textStyle('dialogue', { fontSize: '14px', shadow: undefined, wordWrap: { width: W - 180 }, align: 'center' })).setOrigin(0.5, 0);

    const rel = Object.entries(State.data.relationships).map(([id, v]) => `${id[0].toUpperCase()}${id.slice(1)} ${Math.round(v)}`).join('  ');
    const relText = this.add.text(W / 2, Math.min(560, souvenirText.y + souvenirText.height + 16), `Where the band landed: ${rel}`,
      textStyle('dialogue', { fontSize: '14px', shadow: undefined, wordWrap: { width: W - 180 }, align: 'center' })).setOrigin(0.5, 0);
    // The run's wildcard and whether the tour goal was met (src/game/wildcard.ts).
    const wc = wildcardFor(State.data.seed), goal = goalFor(State.data.seed);
    const met = goal.check(State.data);
    this.add.text(W / 2, Math.min(650, relText.y + relText.height + 14), `${wc.name}  ·  Tour goal ${met ? 'met' : 'missed'}: ${goal.text}`,
      textStyle('dialogue', { fontSize: '15px', shadow: undefined, color: met ? PALETTE_HEX.tealInk : PALETTE_HEX.plum, wordWrap: { width: W - 160 }, align: 'center' })).setOrigin(0.5, 0);

    // Two columns since QA round 4 (the story and the lessons joined the epilogue, the ledger and
    // the ending), so every button still sits above the safe line on a phone.
    const L = W / 2 - 320, R = W / 2 + 10, BW = 310, BH = 66;
    createButton(this, L, 720, BW, BH, 'Read the epilogue', () => this.toggleEpilogue(), { fillColor: 0xd9a441, fontSize: '19px' });
    createButton(this, R, 720, BW, BH, 'Our story', () => this.toggleStory(), { fillColor: 0xc4704f, fontSize: '19px' });
    createButton(this, L, 806, BW, BH, 'What we learned', () => this.toggleLearned(), { fillColor: 0x3e7c7b, fontSize: '19px' });
    createButton(this, R, 806, BW, BH, 'Why this ending', () => this.toggleWhy(), { fillColor: 0xc4704f, fontSize: '19px' });
    createButton(this, L, 892, BW, BH, 'Save tour as image', () => this.exportAsImage(), { fillColor: 0x8a6fa3, fontSize: '19px' });
    // The money decisions this tour made, each with the rule of thumb behind it. Only when there
    // were some: a run that never met a ledger game has nothing to reflect on.
    if (this.ledgerLessons()) {
      createButton(this, R, 892, BW, BH, 'What the ledger taught us', () => this.toggleLedger(), { fillColor: 0x3e7c7b, fontSize: '17px' });
    }
    // After a second finished tour, both tours side by side (content/chapters.ts twoToursSummary).
    const twoTours = State.data.meta.completedRuns >= 2;
    if (twoTours) createButton(this, L, 990, BW, BH, 'Two Tours', () => this.toggleTwoTours(), { fillColor: 0xd9a441, fontSize: '19px' });
    createButton(this, twoTours ? R : W / 2 - 150, 990, twoTours ? BW : 300, BH, 'Start a new tour', async () => {
      await clearSave();
      State.data.progress = { screen: 'title' };
      goTo(this, 'Title');
    }, { fillColor: 0x3e7c7b });
    createButton(this, W / 2 - 150, 1074, 300, BH, `The garage: $${fundLeft(State.data.meta)}`, () => {
      saveRun(State.data);
      goTo(this, 'Garage', { back: { key: 'Scrapbook', data: { endingId: this.endingId, tags: this.tags } } });
    }, { fillColor: 0xd9a441, fontSize: '19px' });
    // QA round 4 #6: the only way out was "Start a new tour", which reads as starting over. Home
    // goes back to the title and keeps this tour, so Continue returns here.
    createButton(this, 40, 24, 130, 52, 'Home', () => {
      saveRun(State.data);
      goTo(this, 'Title');
    }, { fillColor: 0x8a6fa3, fontSize: '18px' }).setName('scrapbookHome');
  }

  /** A panel over the scrapbook: title, body, Close. Shared by the story and the lessons. */
  private openPanel(name: string, titleText: string, build: (x: number, y: number, w: number, panel: Phaser.GameObjects.Container) => number): void {
    const panelKey = ensureDialoguePanel(this);
    const x = 40, y = 120, w = W - 80;
    const panel = this.add.container(0, 0).setName(name).setDepth(160);
    const overlay = this.add.rectangle(0, 0, W, this.cameras.main.height, 0x000000, 0.55).setOrigin(0, 0).setInteractive();
    overlay.on('pointerdown', (_p: Phaser.Input.Pointer, _x: number, _y: number, event: { stopPropagation: () => void }) => event.stopPropagation());
    const bg = this.add.image(x, y, panelKey).setOrigin(0, 0);
    const title = this.add.text(x + w / 2, y + 44, titleText, textStyle('h2', { color: PALETTE_HEX.plum })).setOrigin(0.5);
    panel.add([overlay, bg, title]);
    const bodyBottom = build(x, y, w, panel);
    const h = bodyBottom - y + 100;
    bg.setDisplaySize(w, h);
    panel.add(createButton(this, x + w / 2 - 110, y + h - 80, 220, 60, 'Close', () => panel.destroy(), { fillColor: 0x8fb7c9 }));
  }

  /** OUR STORY (QA round 4 depth pass): the reason this tour set out with, the three drives where
   *  the band argued about it, and whether the tour kept its reason (content/spines.ts). */
  private toggleStory(): void {
    const existing = this.children.getByName('storyPanel');
    if (existing) { existing.destroy(); return; }
    const spine = spineFor(State.data.band.whyTour);
    const kept = spine.check(State.data);
    const picks = spine.beats.map((b, i) => {
      const c = [0, 1].find((k) => State.hasFlag(spineFlag(spine.id, i, k)));
      return c === undefined ? null : `• ${b.choices[c].label.replace(/^"|"$/g, '')}`;
    }).filter(Boolean) as string[];
    this.openPanel('storyPanel', `Why we toured: ${spine.why.replace(/\.$/, '')}`, (x, y, w, panel) => {
      const body = this.add.text(x + 36, y + 90, [
        `The stake: ${spine.checkText}  ${kept ? 'Kept.' : 'Not this time.'}`,
        '',
        picks.length ? `On the road we chose:\n${picks.join('\n')}` : 'The drives between cities are where the band talks this through.',
        '',
        kept ? spine.kept : spine.broken,
      ].join('\n'), textStyle('dialogue', { fontSize: '19px', color: PALETTE_HEX.plum, wordWrap: { width: w - 72 }, lineSpacing: 6 }));
      panel.add(body);
      return body.y + body.height;
    });
  }

  private toggleTwoTours(): void {
    const existing = this.children.getByName('twoToursPanel');
    if (existing) { existing.destroy(); return; }
    this.openPanel('twoToursPanel', 'Two Tours', (x, y, w, panel) => {
      const body = this.add.text(x + 36, y + 90, twoToursSummary(State.data.meta, (id) => getCity(id).name),
        textStyle('dialogue', { fontSize: '19px', color: PALETTE_HEX.plum, wordWrap: { width: w - 72 }, lineSpacing: 6 }));
      panel.add(body);
      return body.y + body.height;
    });
  }

  /** WHAT WE LEARNED (QA round 4 depth pass): every skill this tour practised, with its takeaway,
   *  and the player picks the one to carry home. It opens their next tour's first drive. A written
   *  self-debrief after play is what carries a game's lessons out of it (Crookall 2010). */
  private toggleLearned(): void {
    const existing = this.children.getByName('learnedPanel');
    if (existing) { existing.destroy(); return; }
    const types = [...new Set(CITIES.flatMap((c) => (c.minigames ?? []).filter((m) => State.hasFlag(minigamePlayedFlag(m.id))).map((m) => m.type)))];
    const items = types.map((t) => ({ skill: MINIGAME_SKILL[t], lesson: takeawayFor(t) ?? '' })).filter((i) => i.lesson).slice(0, 6);
    this.openPanel('learnedPanel', 'What we learned', (x, y, w, panel) => {
      if (!items.length) {
        const t = this.add.text(x + 36, y + 90, 'No minigames played this tour, so no lessons yet. Every minigame ends on one, and they gather here.', textStyle('dialogue', { fontSize: '19px', color: PALETTE_HEX.plum, wordWrap: { width: w - 72 } }));
        panel.add(t);
        return t.y + t.height;
      }
      const hint = this.add.text(x + w / 2, y + 84, 'Tap the one you will take home. Your next tour opens with it.', textStyle('small', { fontSize: '16px', color: PALETTE_HEX.plum, align: 'center', wordWrap: { width: w - 60 } })).setOrigin(0.5, 0);
      panel.add(hint);
      let yy = hint.y + hint.height + 14;
      for (const it of items) {
        const pinned = pinnedLesson(State.data.meta) === it.lesson;
        const label = `${pinned ? '✓ ' : ''}${it.skill}: ${it.lesson}`;
        const btn = createButton(this, x + 24, yy, w - 48, 112, label, () => {
          State.data.meta.pinnedLesson = pinned ? undefined : it.lesson;
          saveRun(State.data);
          // Also kept outside the run save: "Start a new tour" clears that save.
          try { if (pinned) localStorage.removeItem(PINNED_LESSON_KEY); else localStorage.setItem(PINNED_LESSON_KEY, it.lesson); } catch { /* storage blocked */ }
          panel.destroy();
          this.toggleLearned();
        }, { fillColor: pinned ? 0x3e7c7b : 0x8fb7c9, fontSize: '15px', entrance: false });
        panel.add(btn);
        yy += btn.getBounds().height + 10;
      }
      return yy;
    });
  }

  /** Why this ending, and which other ending came closest (src/game/endings.ts explainEnding). */
  private toggleWhy(): void {
    const existing = this.children.getByName('whyPanel');
    if (existing) { existing.destroy(); return; }
    const e = explainEnding(State.data);
    const panelKey = ensureDialoguePanel(this);
    const x = 40, y = 220, w = W - 80;
    const panel = this.add.container(0, 0).setName('whyPanel').setDepth(160);
    const overlay = this.add.rectangle(0, 0, W, this.cameras.main.height, 0x000000, 0.55).setOrigin(0, 0).setInteractive();
    overlay.on('pointerdown', (_p: Phaser.Input.Pointer, _x: number, _y: number, event: { stopPropagation: () => void }) => event.stopPropagation());
    const bg = this.add.image(x, y, panelKey).setOrigin(0, 0);
    const title = this.add.text(x + w / 2, y + 44, `Why "${e.label}"`, textStyle('h2', { color: PALETTE_HEX.plum })).setOrigin(0.5);
    const body = this.add.text(x + 36, y + 90, [...e.reasons, '', e.nearly, '', 'Endings come from Harmony, Inspiration, Funds, how close the band is, and how the towns feel about you. A different tour moves different numbers.'].join('\n'),
      textStyle('dialogue', { fontSize: '19px', color: PALETTE_HEX.plum, wordWrap: { width: w - 72 }, lineSpacing: 6 }));
    const h = 90 + body.height + 110;
    bg.setDisplaySize(w, h);
    const closeBtn = createButton(this, x + w / 2 - 110, y + h - 80, 220, 60, 'Close', () => this.toggleWhy(), { fillColor: 0x8fb7c9 });
    panel.add([overlay, bg, title, body, closeBtn]);
  }

  /** Each kind of money decision this run made: what the band chose, and the lesson. */
  private ledgerLessons(): string | null {
    const typed = (State.data.ledger ?? []).filter((e) => LEDGER_TYPES.includes(e.type as LedgerType));
    if (typed.length === 0) return null;
    const order = LEDGER_TYPES.filter((t) => typed.some((e) => e.type === t));
    return order.map((t) => {
      const what = typed.filter((e) => e.type === t).map((e) => `${e.label} (${getCity(e.cityId).name})`).join('; ');
      return `${what}\n${LEDGER_LESSONS[t]}`;
    }).join('\n\n');
  }

  private toggleLedger(): void {
    const existing = this.children.getByName('ledgerPanel');
    if (existing) { existing.destroy(); return; }
    const text = this.ledgerLessons() ?? '';
    const panelKey = ensureDialoguePanel(this);
    const x = 40, y = 140, w = W - 80;
    const panel = this.add.container(0, 0).setName('ledgerPanel').setDepth(160);
    const overlay = this.add.rectangle(0, 0, W, this.cameras.main.height, 0x000000, 0.55).setOrigin(0, 0).setInteractive();
    overlay.on('pointerdown', (_p: Phaser.Input.Pointer, _x: number, _y: number, event: { stopPropagation: () => void }) => event.stopPropagation());
    const bg = this.add.image(x, y, panelKey).setOrigin(0, 0);
    const title = this.add.text(x + w / 2, y + 44, 'What the ledger taught us', textStyle('h2', { color: PALETTE_HEX.plum })).setOrigin(0.5);
    const body = this.add.text(x + 36, y + 90, text, textStyle('dialogue', {
      fontSize: '18px', color: PALETTE_HEX.plum, wordWrap: { width: w - 72 }, lineSpacing: 6,
    }));
    const h = 90 + body.height + 110;
    bg.setDisplaySize(w, h);
    const closeBtn = createButton(this, x + w / 2 - 110, y + h - 80, 220, 60, 'Close', () => this.toggleLedger(), { fillColor: 0x8fb7c9 });
    panel.add([overlay, bg, title, body, closeBtn]);
  }

  /** Close-out item 7: a written payoff ("Two months later...") matched to the exact
   *  ending+tags this run landed on (content/epilogues.ts), not just the scorecard label —
   *  toggled rather than shown inline so the existing card layout (already dense: title, tags,
   *  route, setlist, souvenirs, relationships) doesn't have to absorb another 150-200 words. */
  private toggleEpilogue(): void {
    const existing = this.children.getByName('epiloguePanel');
    if (existing) { existing.destroy(); return; }
    // The promise the band made itself at the route screen, judged once here against the run's
    // real numbers (src/game/promise.ts). Null for any run that never chose one — including every
    // save written before promises existed.
    const kept = keptPromise(State.data);
    const promise = kept ? { ...kept, cite: promiseCitation(State.data, kept.kept, (id) => getCity(id).name) } : null;
    const text = getEpilogue(this.endingId, this.tags, State.data.flags, promise, State.data.relationships);
    const panelKey = ensureDialoguePanel(this);
    const x = 40, y = 100, w = W - 80;
    const panel = this.add.container(0, 0).setName('epiloguePanel').setDepth(160);
    const overlay = this.add.rectangle(0, 0, W, this.cameras.main.height, 0x000000, 0.55).setOrigin(0, 0).setInteractive();
    overlay.on('pointerdown', (_p: Phaser.Input.Pointer, _x: number, _y: number, event: { stopPropagation: () => void }) => event.stopPropagation());
    const bg = this.add.image(x, y, panelKey).setOrigin(0, 0);
    const title = this.add.text(x + w / 2, y + 40, 'Two Months Later', textStyle('h2', { color: PALETTE_HEX.plum })).setOrigin(0.5);
    // Item D: the why-tour pick's third and last grounding echo (after OpeningScene's closing
    // line and RoutePlan's banner) — the reason the run started, next to how it ended.
    const whyTourCaption = this.add.text(x + w / 2, y + 66, `Started because: "${State.data.band.whyTour}"`,
      textStyle('small', { fontSize: '14px', color: PALETTE_HEX.terracottaInk, wordWrap: { width: w - 72 }, align: 'center' })).setOrigin(0.5);
    const body = this.add.text(x + 36, y + 100, text, textStyle('dialogue', {
      fontSize: '19px', color: PALETTE_HEX.plum, wordWrap: { width: w - 72 }, lineSpacing: 8,
    }));
    // QA #5: the panel is sized to the epilogue, and Close sits below the last line rather than
    // at a fixed offset that a long epilogue ran underneath. A very long one scrolls inside a mask.
    const maxBodyH = this.cameras.main.height - y - 260;
    const bodyH = Math.min(body.height, maxBodyH);
    const h = 100 + bodyH + 110;
    bg.setDisplaySize(w, h);
    if (body.height > maxBodyH) {
      const mask = this.make.graphics({}).fillRect(x, y + 96, w, bodyH + 8);
      body.setMask(mask.createGeometryMask());
      const top = y + 100, minY = top - (body.height - bodyH);
      bg.setInteractive();
      bg.on('wheel', (_p: Phaser.Input.Pointer, _dx: number, dy: number) => { body.y = Phaser.Math.Clamp(body.y - dy * 0.5, minY, top); });
      let dragY: number | null = null;
      bg.on('pointerdown', (p: Phaser.Input.Pointer) => { dragY = p.y; });
      bg.on('pointermove', (p: Phaser.Input.Pointer) => { if (dragY !== null && p.isDown) { body.y = Phaser.Math.Clamp(body.y + (p.y - dragY), minY, top); dragY = p.y; } });
      bg.on('pointerup', () => { dragY = null; });
    }
    const closeBtn = createButton(this, x + w / 2 - 110, y + h - 80, 220, 60, 'Close', () => this.toggleEpilogue(), { fillColor: 0x8fb7c9 });
    panel.add([overlay, bg, title, whyTourCaption, body, closeBtn]);
  }

  /** Close-out item 4b: the card content (title/tags/route/setlist/souvenirs/relationships)
   *  rendered above is already exactly what a snapshot of its screen region captures — no need
   *  to re-render anything to an offscreen canvas by hand. Phaser's own renderer.snapshotArea
   *  reads back real pixels from whichever renderer (WebGL or Canvas) actually drew this frame.
   *  The raw snapshot is only as wide as the game's own 720-unit canvas backing buffer, which on
   *  a DPR-1 display (most desktop browsers) comes back under the "shareable image" bar — so the
   *  snapshot is upscaled onto a fixed-size canvas before download rather than shipped as-is,
   *  guaranteeing >=800px wide regardless of the viewing device's pixel ratio. */
  private exportAsImage(): void {
    const x = 40, y = 90, w = W - 80, h = 560;
    const outW = 900;
    const outH = Math.round((h / w) * outW);
    this.game.renderer.snapshotArea(x, y, w, h, (image) => {
      const src = (image as HTMLImageElement).src;
      if (!src) { this.exportStatus('Could not capture the card. A screenshot works too.'); return; }
      const canvas = document.createElement('canvas');
      canvas.width = outW;
      canvas.height = outH;
      const ctx = canvas.getContext('2d');
      const el = new Image();
      el.onload = () => {
        if (!ctx) { this.exportStatus('Could not capture the card. A screenshot works too.'); return; }
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(el, 0, 0, outW, outH);
        const name = `tour-life-${this.endingId}-${State.data.seed}.png`;
        const download = (): void => {
          const a = document.createElement('a');
          a.href = canvas.toDataURL('image/png');
          a.download = name;
          document.body.appendChild(a);
          a.click();
          a.remove();
          this.exportStatus('Saved to your downloads.');
        };
        // Reviewer Q17 (2026-12-03): on phones a download link either does nothing visible (iOS
        // opens the PNG in a tab the player has to long-press) or lands in a folder nobody checks.
        // Where the browser can share files, hand the PNG to the system share sheet (Save Image,
        // Photos, Messages); anywhere else, or if sharing is refused, the download stays. The card
        // is same-origin pixels from our own renderer, so the canvas is never tainted.
        canvas.toBlob((blob) => {
          const file = blob ? new File([blob], name, { type: 'image/png' }) : null;
          const nav = navigator as Navigator & { canShare?: (d: ShareData) => boolean };
          if (!file || !nav.share || !nav.canShare?.({ files: [file] })) { download(); return; }
          nav.share({ files: [file], title: 'Tour Life' })
            .then(() => this.exportStatus('Shared.'))
            .catch((err: { name?: string }) => { if (err?.name === 'AbortError') return; download(); });
        }, 'image/png');
      };
      el.onerror = () => this.exportStatus('Could not capture the card. A screenshot works too.');
      el.src = src;
    });
  }

  /** A short line under the buttons saying what the export did; read out to screen readers too. */
  private exportStatus(msg: string): void {
    announce(msg);
    if (!this.sys.isActive()) return;
    const t = this.add.text(W / 2, 966, msg, textStyle('small', { fontSize: '16px', color: PALETTE_HEX.plum })).setOrigin(0.5).setDepth(900).setName('exportStatus');
    this.tweens.add({ targets: t, alpha: 0, delay: 2400, duration: 400, onComplete: () => t.destroy() });
  }
}
