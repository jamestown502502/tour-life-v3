// The Setlist (Encore mode, 2026-12-20). Every song in the game, one row each: the ones the band
// has played can be replayed for a better grade, an A opens a harder chart, and Practice loops the
// song's busiest part with the metronome on. Rules live in src/game/encore.ts; this screen only
// lays them out. Opened from the title screen; Back returns there.
import Phaser from 'phaser';
import { H, PALETTE, PALETTE_HEX, W, SAFE_BOTTOM_Y } from '../const';
import { ensureTitleBackground } from '../art/sprites';
import { addCoverBackground } from '../art/background';
import { applyVignette } from '../art/effects';
import { createButton } from './Button';
import { goTo, fadeIn } from './transition';
import { State } from '../core/state';
import { getSong } from '../game/content';
import { requestSongTrack } from '../core/songTracks';
import { textStyle } from './textStyles';
import { announce } from './a11yLive';
import { registerA11yButton } from './a11yButtons';
import { audio } from '../core/audio';
import { practiceParts, setlistRows, type EncoreChart, type SetlistRow } from '../game/encore';
import type { LetterGrade } from '../game/rhythm';

interface LastEncore { songId: string; chart: EncoreChart; letter: LetterGrade; score: number; newBest: boolean; hardOpened: boolean; }

const ROW_TOP = 200;
const ROW_H = 92;
const ROW_GAP = 8;

export class SetlistScene extends Phaser.Scene {
  private last: LastEncore | null = null;
  private panel: Phaser.GameObjects.Container | null = null;
  private rowBoxes: Phaser.GameObjects.Container[] = [];

  constructor() { super('Setlist'); }

  init(data: { last?: LastEncore }): void {
    this.last = data.last ?? null;
    this.panel = null;
    this.rowBoxes = [];
  }

  create(): void {
    fadeIn(this);
    applyVignette(addCoverBackground(this, ensureTitleBackground(this)));
    this.add.rectangle(0, 0, W, H, 0x101826, 0.78).setOrigin(0, 0);
    this.add.text(W / 2, 70, 'SETLIST', textStyle('title', { fontSize: '52px', color: PALETTE_HEX.gold })).setOrigin(0.5);
    this.add.text(W / 2, 128, 'Replay a song from the tour. An A opens the hard chart.', textStyle('small', { fontSize: '18px', color: PALETTE_HEX.cream })).setOrigin(0.5);

    const rows = setlistRows(State.data.meta);
    rows.forEach((row, i) => this.drawRow(row, ROW_TOP + i * (ROW_H + ROW_GAP)));

    createButton(this, W / 2 - 130, SAFE_BOTTOM_Y - 90, 260, 66, 'Back', () => goTo(this, 'Title'), { fillColor: 0x6b6b6b, fontSize: '20px' });

    if (this.last) this.showLast(this.last, rows);
    else announce(`Setlist. ${rows.filter((r) => r.unlocked).length} of ${rows.length} songs open.`);
  }

  private drawRow(row: SetlistRow, y: number): void {
    const x = 50, w = W - 100;
    // One container per row, so the whole row is the tap target and its accessible twin has the
    // row's real bounds (a11yButtons reads them from the children).
    const box = this.add.container(0, 0);
    this.rowBoxes.push(box);
    const bg = this.add.rectangle(x, y, w, ROW_H, row.unlocked ? 0x1a2436 : 0x14181f, 0.95).setOrigin(0, 0)
      .setStrokeStyle(2, row.unlocked ? PALETTE.gold : 0x4a4f5a, row.unlocked ? 0.7 : 0.6);
    box.add(bg);
    box.add(this.add.text(x + 24, y + 18, row.unlocked ? row.name : '? ? ?', textStyle('h2', { fontSize: '24px', color: row.unlocked ? PALETTE_HEX.cream : '#9aa3b2' })));
    box.add(this.add.text(x + 24, y + 54, row.unlocked ? row.cityName : `Play it in ${row.cityName} to unlock`, textStyle('small', { fontSize: '16px', color: '#c9d2e0' })));
    if (!row.unlocked) return;
    // Stars and best grade on the right; the hard chart's state under them.
    const stars = '★'.repeat(row.stars) + '☆'.repeat(3 - row.stars);
    box.add(this.add.text(x + w - 24, y + 16, `${stars}  ${row.grade ?? '–'}`, textStyle('h2', { fontSize: '24px', color: PALETTE_HEX.gold })).setOrigin(1, 0));
    const hard = row.hard === 'locked' ? 'Hard: get an A' : row.hard === 'open' ? 'Hard: open' : `Hard: ${row.hard}`;
    box.add(this.add.text(x + w - 24, y + 56, hard, textStyle('small', { fontSize: '16px', color: row.hard === 'locked' ? '#9aa3b2' : '#f2c76b' })).setOrigin(1, 0));
    const open = () => { audio.playSfx('tap'); this.openSong(row); };
    bg.setInteractive({ useHandCursor: true }).on('pointerdown', open);
    registerA11yButton(box, `${row.name}, ${row.cityName}, best ${row.grade ?? 'none yet'}`, open);
  }

  /** Play, Hard, or Practice for one song. */
  private openSong(row: SetlistRow): void {
    this.panel?.destroy();
    // the rows under the panel leave the keyboard order while it is open
    this.rowBoxes.forEach((b) => b.setActive(false));
    const song = getSong(row.songId);
    requestSongTrack(this.game, song);   // start fetching the backing track while they choose
    const parts = practiceParts(song.arrangements[0].notes, song.bpm);
    const hardest = parts.find((p) => p.hardest)!;
    const c = this.add.container(0, 0).setDepth(200);
    const close = () => { c.destroy(); this.panel = null; this.rowBoxes.forEach((b) => b.setActive(true)); };
    c.add(this.add.rectangle(0, 0, W, H, 0x101826, 0.7).setOrigin(0, 0).setInteractive().on('pointerdown', close));
    const top = 360, h = 590;
    c.add(this.add.rectangle(60, top, W - 120, h, 0x1a2436, 0.98).setOrigin(0, 0).setStrokeStyle(3, PALETTE.gold).setInteractive());
    c.add(this.add.text(W / 2, top + 50, row.name, textStyle('h1', { fontSize: '32px', color: PALETTE_HEX.gold })).setOrigin(0.5));
    c.add(this.add.text(W / 2, top + 92, `${row.cityName} · ${song.bpm} bpm`, textStyle('small', { fontSize: '17px', color: PALETTE_HEX.cream })).setOrigin(0.5));
    const start = (chart: EncoreChart, part?: typeof hardest) => {
      goTo(this, 'Rhythm', { cityId: row.cityId || 'lisbon', encore: { songId: row.songId, chart, ...(part ? { part } : {}) } },
        { theme: 'lights', label: part ? `Practice: ${part.label}` : 'Encore' });
    };
    c.add(createButton(this, 110, top + 140, W - 220, 70, 'Play', () => start('normal'), { fillColor: PALETTE.teal, fontSize: '22px' }));
    const hardOpen = row.hard !== 'locked';
    c.add(createButton(this, 110, top + 226, W - 220, 70, hardOpen ? 'Play hard chart' : 'Hard chart: get an A first', () => { if (hardOpen) start('hard'); },
      { fillColor: hardOpen ? 0xc4704f : 0x6b6b6b, fontSize: '20px' }));
    c.add(createButton(this, 110, top + 312, W - 220, 70, `Practice ${hardest.label} (the busiest)`, () => start('normal', hardest),
      { fillColor: 0x8a6fa3, fontSize: '19px' }));
    c.add(this.add.text(W / 2, top + 412, 'Practice loops one part with the metronome on.\nIts grade is not recorded.',
      textStyle('small', { fontSize: '16px', color: '#c9d2e0', align: 'center' })).setOrigin(0.5, 0));
    c.add(createButton(this, W / 2 - 90, top + h - 84, 180, 58, 'Close', close, { fillColor: 0x6b6b6b, fontSize: '18px' }));
    this.panel = c;
    announce(`${row.name}. Play, hard chart${hardOpen ? '' : ' locked'}, or practice ${hardest.label}.`);
  }

  /** Back from an encore: the grade, and whether it was a new best or opened the hard chart. */
  private showLast(last: LastEncore, rows: SetlistRow[]): void {
    const row = rows.find((r) => r.songId === last.songId);
    const lines = [`${row?.name ?? 'Encore'}${last.chart === 'hard' ? ' (hard)' : ''}: ${last.letter}`];
    if (last.newBest) lines.push('New best!');
    if (last.hardOpened) lines.push('Hard chart open!');
    const y = SAFE_BOTTOM_Y - 150;
    const bg = this.add.rectangle(W / 2, y, W - 160, 44, 0x1a2436, 0.95).setStrokeStyle(2, PALETTE.gold).setDepth(20);
    const t = this.add.text(W / 2, y, lines.join('   '), textStyle('h2', { fontSize: '20px', color: PALETTE_HEX.gold })).setOrigin(0.5).setDepth(21);
    bg.setDisplaySize(Math.min(W - 80, t.width + 48), 44);
    announce(lines.join('. '));
  }
}
