// The stage around the show, by how many fans the band has (game/fame.ts). Everything here is behind
// the lanes or below the hit line: nothing new may sit where notes are judged (e2e/stage.spec.ts).
import Phaser from 'phaser';
import { PALETTE, PALETTE_HEX, RHYTHM_LANE_X_START, W } from '../const';
import { ensureCrowdRow, ensureStageTop } from '../art/fame';
import type { StageId } from '../game/fame';
import { textStyle } from './textStyles';

/** People per extra crowd row, front to back. Later rows are smaller and dimmer: distance. */
export const CROWD_ROWS: Record<StageId, number[]> = { bar: [], club: [16], theater: [16, 22], festival: [14, 18, 24, 32, 44, 60] };
const ROW_BASE_Y = 1176;

export interface TierStage { rows: Phaser.GameObjects.Image[]; lights: Phaser.GameObjects.Graphics[] }

export function buildTierStage(scene: Phaser.Scene, id: StageId, o: { lanesW: number; bandName: string; colors: [number, number] }): TierStage {
  const out: TierStage = { rows: [], lights: [] };
  if (id === 'bar') return out;
  // Overhead: the rig, balcony or main stage. Dimmed, so a falling note is always the brightest thing,
  // and at the lanes' own depth, so the score, the help button and the menu all draw over it.
  scene.add.image(0, 0, ensureStageTop(scene, id)).setOrigin(0, 0).setAlpha(0.75).setName('stageTop');
  if (id !== 'club') {
    // Your name behind you, on a cloth the width of the lanes.
    // Under the hints (y 260) and over the choice-cue banner (y 400).
    const y = 338;
    const name = scene.add.text(W / 2, y, o.bandName.toUpperCase(), textStyle('title', { fontSize: '52px', color: PALETTE_HEX.cream, shadow: undefined })).setOrigin(0.5).setName('stageBanner');
    if (name.width > o.lanesW - 60) name.setScale((o.lanesW - 60) / name.width);
    const cloth = scene.add.rectangle(W / 2, y, o.lanesW - 20, 92, PALETTE.plum, 0.75).setStrokeStyle(3, PALETTE.gold, 0.6).setName('stageCloth');
    scene.children.moveBelow(cloth, name);
    name.setAlpha(0.65);
  }
  // More beams than the bar's two, from the rig itself.
  const beams = id === 'club' ? 2 : id === 'theater' ? 3 : 4;
  for (let i = 0; i < beams; i++) {
    const beam = scene.add.graphics().setName('tierBeam');
    beam.fillStyle(o.colors[i % 2], 0.12);
    beam.fillTriangle(0, 0, -80, 900, 80, 900);
    beam.setPosition((W / (beams + 1)) * (i + 1), 40).setRotation(i % 2 ? 0.14 : -0.14);
    out.lights.push(beam);
  }
  CROWD_ROWS[id].forEach((n, i) => {
    const y = ROW_BASE_Y - i * 26;
    const row = scene.add.image(RHYTHM_LANE_X_START, y, ensureCrowdRow(scene, o.lanesW, n, false)).setOrigin(0, 1)
      .setTint(PALETTE.sky).setAlpha(rowAlpha(i, false)).setDepth(48 - i).setName('tierRow');
    row.setData('n', n);
    out.rows.push(row);
  });
  return out;
}

const rowAlpha = (i: number, up: boolean): number => (up ? 0.8 : 0.42) - i * 0.055;

/** A device that cannot keep up: the beams go and the far half of the crowd with them. */
export function thinTierStage(t: TierStage): void {
  for (const b of t.lights) b.setVisible(false);
  t.rows.forEach((r, i) => r.setVisible(i < Math.ceil(t.rows.length / 2)));
}

/** The rows warm up front to back as the room does: hands down and dim, then hands up. */
export function updateTierRows(rows: Phaser.GameObjects.Image[], crowd: number, w: number): void {
  rows.forEach((row, i) => {
    const up = crowd >= 45 + i * 9;
    if (row.getData('up') === up) return;
    row.setData('up', up);
    row.setTexture(ensureCrowdRow(row.scene, w, row.getData('n') as number, up)).setAlpha(rowAlpha(i, up));
  });
}
