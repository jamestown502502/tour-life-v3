// Adds a piece of the day to tonight's show (src/game/tonightTray.ts) and says so: a short toast
// at the top of the screen, read out to a screen reader. Reduced motion: it appears and goes,
// without sliding.
import Phaser from 'phaser';
import { PALETTE, PALETTE_HEX, W } from '../const';
import { State } from '../core/state';
import { addPiece, trayFor, type TonightPiece } from '../game/tonightTray';
import { textStyle } from './textStyles';
import { announce } from './a11yLive';

/** Adds the piece; returns false (and shows nothing) when tonight already has it. */
export function addToTonight(cityId: string, piece: TonightPiece): boolean {
  if (trayFor(State.data.tonight, cityId).some((p) => p.id === piece.id)) return false;
  State.data.tonight = addPiece(State.data.tonight, cityId, piece);
  return true;
}

export function showTonightToast(scene: Phaser.Scene, piece: TonightPiece): void {
  const y = 196;
  const text = scene.add.text(W / 2, y, `+ Tonight: ${piece.label}`, textStyle('small', {
    fontSize: '18px', fontStyle: '700', color: PALETTE_HEX.gold, align: 'center', wordWrap: { width: W - 140 },
  })).setOrigin(0.5);
  const bg = scene.add.rectangle(W / 2, y, Math.min(W - 80, text.width + 48), text.height + 22, 0x1a2436, 0.94)
    .setStrokeStyle(2, PALETTE.gold, 0.9);
  const toast = scene.add.container(0, 0, [bg, text]).setDepth(250).setName('tonightToast');
  announce(`Added to tonight: ${piece.label}`);
  if (State.data.accessibility.reducedMotion) {
    scene.time.delayedCall(2400, () => toast.destroy());
    return;
  }
  toast.setAlpha(0).setY(-16);
  scene.tweens.add({ targets: toast, alpha: 1, y: 0, duration: 260, ease: 'Back.easeOut' });
  scene.tweens.add({ targets: toast, alpha: 0, delay: 2300, duration: 400, onComplete: () => toast.destroy() });
}
