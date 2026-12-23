// The garage (2026-12-23): between tours, the money the band brought home buys gear you hear and a
// van you see. Rules live in src/game/fame.ts; this screen lays them out. Opened from the title and
// the scrapbook; Back returns to whichever it was.
import Phaser from 'phaser';
import { H, PALETTE, PALETTE_HEX, W } from '../const';
import { ensureTitleBackground } from '../art/sprites';
import { ensureFameIcon, ensureVan } from '../art/fame';
import { addCoverBackground } from '../art/background';
import { applyVignette } from '../art/effects';
import { createButton } from './Button';
import { goTo, fadeIn } from './transition';
import { State } from '../core/state';
import { saveProfile } from '../core/save';
import { textStyle } from './textStyles';
import { announce } from './a11yLive';
import { audio } from '../core/audio';
import { GARAGE, buyGear, canBuy, fansOf, fundLeft, hasGear, stageProgress, type Gear } from '../game/fame';

const ROW_TOP = 420, ROW_H = 108, ROW_GAP = 8;

export class GarageScene extends Phaser.Scene {
  private back: { key: string; data?: object } = { key: 'Title' };

  constructor() { super('Garage'); }

  init(data: { back?: { key: string; data?: object } }): void { this.back = data?.back ?? { key: 'Title' }; }

  create(): void {
    fadeIn(this);
    this.draw();
    announce(`The garage. $${fundLeft(State.data.meta)} in the van fund.`);
  }

  leave(): void { goTo(this, this.back.key, this.back.data); }

  private draw(): void {
    const meta = State.data.meta;
    this.children.removeAll(true);
    applyVignette(addCoverBackground(this, ensureTitleBackground(this)));
    this.add.rectangle(0, 0, W, H, 0x101826, 0.82).setOrigin(0, 0);
    this.add.text(W / 2, 62, 'THE GARAGE', textStyle('title', { fontSize: '48px', color: PALETTE_HEX.gold })).setOrigin(0.5);
    this.add.text(W / 2, 116, `Van fund: $${fundLeft(meta)}`, textStyle('h2', { fontSize: '26px', color: PALETTE_HEX.cream })).setOrigin(0.5).setName('garageFund');
    const p = stageProgress(fansOf(meta));
    this.add.text(W / 2, 150, `${fansOf(meta).toLocaleString('en-US')} fans  ·  ${p.next ? `${p.toGo.toLocaleString('en-US')} more to the ${p.next.name}` : 'You play the main stage'}`,
      textStyle('small', { fontSize: '17px', color: PALETTE_HEX.cream })).setOrigin(0.5);
    this.add.image(hasGear(meta, 'trailer') ? W / 2 : W / 2 - 70, 288, ensureVan(this, meta.gear ?? [])).setName('garageVan');
    GARAGE.forEach((g, i) => this.drawRow(g, ROW_TOP + i * (ROW_H + ROW_GAP)));
    createButton(this, W / 2 - 130, 1136, 260, 66, 'Back', () => this.leave(), { fillColor: 0x6b6b6b, fontSize: '20px' });
  }

  private drawRow(g: Gear, y: number): void {
    const meta = State.data.meta, own = hasGear(meta, g.id), can = canBuy(meta, g.id);
    const x = 40, w = W - 80;
    this.add.rectangle(x, y, w, ROW_H, 0x1a2436, 0.95).setOrigin(0, 0).setStrokeStyle(2, own ? PALETTE.gold : 0x55617a, 0.8);
    this.add.image(x + 46, y + ROW_H / 2, ensureFameIcon(this, g.id)).setAlpha(own || can ? 1 : 0.6);
    this.add.text(x + 92, y + 12, g.name, textStyle('h2', { fontSize: '21px', color: own ? PALETTE_HEX.gold : PALETTE_HEX.cream }));
    this.add.text(x + 92, y + 42, `${g.what}\n${g.perk}.`, textStyle('small', { fontSize: '16px', color: '#c9d2e0', lineSpacing: 4, wordWrap: { width: 390 } }));
    if (own) {
      this.add.text(x + w - 76, y + ROW_H / 2, 'Yours ✓', textStyle('h2', { fontSize: '19px', color: PALETTE_HEX.gold })).setOrigin(0.5);
      return;
    }
    createButton(this, x + w - 138, y + 21, 124, 66, `$${g.cost}`, () => {
      if (!canBuy(State.data.meta, g.id)) { announce(`${g.name} costs $${g.cost}. Finish a tour to bring more money home.`); return; }
      State.data.meta = buyGear(State.data.meta, g.id);
      saveProfile(State.data);
      audio.playSfx('pickup');
      this.draw();
      announce(`${g.name}: yours. ${g.perk}.`);
    }, { fillColor: can ? PALETTE.teal : 0x4a4f5a, fontSize: '20px' });
  }
}
