// Game-feel/juice helpers. Exact values per DESIGN.md §15.8. All respect reducedMotion/noFlash.
import Phaser from 'phaser';
import { PALETTE, H, W } from '../const';
import { ensurePixelTexture } from './sprites';
import { State } from '../core/state';

export function spawnRingPulse(scene: Phaser.Scene, x: number, y: number, color: number = PALETTE.gold): void {
  if (State.data.accessibility.reducedMotion) return;
  const ring = scene.add.circle(x, y, 10, color, 0).setStrokeStyle(3, color, 1);
  scene.tweens.add({
    targets: ring, radius: 34, alpha: 0, duration: 320, ease: 'Cubic.easeOut',
    onComplete: () => ring.destroy(),
  });
}

export function spawnPerfectSpark(scene: Phaser.Scene, x: number, y: number): void {
  if (State.data.accessibility.reducedMotion) return;
  const key = ensurePixelTexture(scene, 'fx_spark', PALETTE.gold);
  const emitter = scene.add.particles(x, y, key, {
    speed: { min: 90, max: 120 },
    lifespan: 350,
    scale: { start: 0.5, end: 0 },
    quantity: 8,
    blendMode: 'ADD',
    emitting: false,
  });
  emitter.explode(8, x, y);
  scene.time.delayedCall(400, () => emitter.destroy());
}

export function comboPop(scene: Phaser.Scene, target: Phaser.GameObjects.Text): void {
  target.setScale(1);
  scene.tweens.add({ targets: target, scale: 1.15, duration: 80, ease: 'Cubic.easeOut', yoyo: true });
}

/** Per scene: the clock speed before the current hit-stop began, and the real-time undo timer. */
const hitstops = new WeakMap<Phaser.Scene, { base: number; timer: number }>();

/** Brief timescale dip on a perfect hit. Skipped under reducedMotion.
 *
 *  2026-10-05: this used to save `timeScale` and restore it with `scene.time.delayedCall` — on the
 *  very clock it had just slowed to 5%, so a 40 ms stop really lasted ~800 ms, and a second stop
 *  inside that window saved 0.05 as the "original" and restored it last. The clock then stayed at
 *  5% for good, and because Phaser keeps a reused scene's clock speed, every later minigame (or
 *  the rest of a song, after two perfect notes in a row) ran 20x slow: the "stuck" reports. Now
 *  the true speed is remembered once per scene, a nested stop only extends the dip, and the undo
 *  runs on a real timer the slowed clock cannot stretch. */
export function hitstop(scene: Phaser.Scene, ms = 30): void {
  if (State.data.accessibility.reducedMotion) return;
  const live = hitstops.get(scene);
  if (live) clearTimeout(live.timer);
  const base = live ? live.base : scene.time.timeScale;
  scene.time.timeScale = 0.05;
  const timer = window.setTimeout(() => { scene.time.timeScale = base; hitstops.delete(scene); }, ms);
  hitstops.set(scene, { base, timer });
}

export function shake(scene: Phaser.Scene, px = 4): void {
  if (State.data.accessibility.reducedMotion) return;
  scene.cameras.main.shake(120, px / 1000);
}

export function flash(scene: Phaser.Scene, color = 0xffffff): void {
  if (State.data.accessibility.noFlash || State.data.accessibility.reducedMotion) return;
  scene.cameras.main.flash(150, (color >> 16) & 0xff, (color >> 8) & 0xff, color & 0xff);
}

/** Soft radial darkening at the screen edges via Phaser's built-in Post FX pipeline (WebGL
 *  only — no-ops harmlessly under the Canvas renderer, which this game doesn't target but
 *  shouldn't crash under either). Apply once per full-screen background image. */
export function applyVignette(image: Phaser.GameObjects.Image, strength = 0.3): void {
  try {
    // Radius 0.9, not 0.6: at 0.6 the falloff starts early enough that the darkened corners
    // read as a hard oval mask over painted backgrounds (it was unobtrusive over the old flat
    // code-drawn fills, which is why it went unnoticed until real art landed). A wide radius
    // keeps the edge-darkening as an atmospheric hint rather than a visible shape.
    (image as unknown as { postFX?: { addVignette: (x: number, y: number, radius: number, strength: number) => void } })
      .postFX?.addVignette(0.5, 0.5, 0.9, strength);
  } catch {
    // Canvas renderer or an unsupported context — the vignette is purely decorative, skip it
  }
}

export interface WeatherHandle {
  stop(): void;
}

/** Slow, glowing ambient motes (fireflies at night, dust in a warm room) — low count, gentle
 *  upward drift. Reused across the bus hub and city scenes for a "the room is alive" feel. */
export function spawnFireflies(scene: Phaser.Scene, color: number = PALETTE.gold, count: number = 16): WeatherHandle {
  if (State.data.accessibility.reducedMotion) return { stop() {} };
  const key = ensurePixelTexture(scene, `fx_firefly_${color}`, color);
  const emitter = scene.add.particles(0, 0, key, {
    x: { min: 0, max: W },
    y: { min: H * 0.3, max: H },
    speedY: { min: -14, max: -4 },
    speedX: { min: -6, max: 6 },
    scale: { start: 0.9, end: 0.2 },
    alpha: { start: 0, end: 0.7, ease: 'Sine.easeInOut' },
    lifespan: { min: 3500, max: 6000 },
    frequency: 400,
    quantity: 1,
    blendMode: 'ADD',
    maxParticles: count,
  });
  return { stop: () => emitter.destroy() };
}

export function spawnRain(scene: Phaser.Scene, opacity = 0.3): WeatherHandle {
  if (State.data.accessibility.reducedMotion) return { stop() {} };
  const key = ensurePixelTexture(scene, 'fx_drop', PALETTE.sky);
  const emitter = scene.add.particles(0, -10, key, {
    x: { min: 0, max: W },
    y: -10,
    speedY: 140,
    scaleX: 0.25,
    scaleY: 1.5,
    alpha: opacity,
    lifespan: (H + 20) / 140 * 1000,
    frequency: 40,
    quantity: 1,
  });
  return { stop: () => emitter.destroy() };
}

export function spawnConfetti(scene: Phaser.Scene): void {
  if (State.data.accessibility.reducedMotion) return;
  const colors = [PALETTE.gold, PALETTE.terracotta, PALETTE.teal, PALETTE.sky];
  for (const color of colors) {
    const key = ensurePixelTexture(scene, `fx_confetti_${color}`, color);
    const emitter = scene.add.particles(W / 2, -20, key, {
      x: { min: 0, max: W },
      y: -20,
      speedY: 90,
      rotate: { min: 0, max: 360 },
      scale: { min: 0.6, max: 1.2 },
      lifespan: 3000,
      quantity: 15,
      emitting: false,
    });
    emitter.explode(15, undefined, undefined);
    scene.time.delayedCall(3200, () => emitter.destroy());
  }
}

/** A hit breaks into a few shards of the note's own colour (Notes With Character, 2026-12-20).
 *  Fewer and slower for a good than a perfect; nothing under reduced motion. */
export function spawnShards(scene: Phaser.Scene, x: number, y: number, color: number, perfect: boolean): void {
  if (State.data.accessibility.reducedMotion) return;
  const key = ensurePixelTexture(scene, `fx_shard_${color}`, color);
  const n = perfect ? 7 : 4;
  const emitter = scene.add.particles(x, y, key, {
    speed: { min: perfect ? 140 : 90, max: perfect ? 220 : 140 },
    angle: { min: 200, max: 340 },
    gravityY: 420,
    rotate: { min: 0, max: 360 },
    scale: { start: perfect ? 1.4 : 1.1, end: 0.2 },
    lifespan: perfect ? 520 : 380,
    emitting: false,
  }).setDepth(12);
  emitter.explode(n, x, y);
  scene.time.delayedCall(600, () => emitter.destroy());
}

/** A song's signature moment (game/stage.ts SIGNATURE_MOMENTS), drawn behind the notes and kept
 *  above the hit line's clear band. `top`/`bottom` bound the lanes' play area; `left`/`right` the
 *  lanes. Nothing moves under reduced motion; a sweep under no-flash stays very faint. */
export function spawnSignature(scene: Phaser.Scene, kind: 'rise' | 'fall' | 'confetti' | 'sweep', colors: number[],
  box: { left: number; right: number; top: number; bottom: number }): void {
  const a11y = State.data.accessibility;
  if (a11y.reducedMotion) return;
  const depth = 4;   // over the section wash (3), under every note (10)
  if (kind === 'confetti') {
    for (const color of colors) {
      const key = ensurePixelTexture(scene, `fx_confetti_${color}`, color);
      const e = scene.add.particles(0, 0, key, {
        x: { min: box.left, max: box.right }, y: box.top - 10, speedY: { min: 80, max: 130 }, speedX: { min: -30, max: 30 },
        rotate: { min: 0, max: 360 }, scale: { min: 0.8, max: 1.6 }, lifespan: { min: 2200, max: 3200 }, emitting: false,
        deathZone: { type: 'onLeave', source: new Phaser.Geom.Rectangle(box.left - 40, box.top - 40, box.right - box.left + 80, box.bottom - box.top + 40) },
      }).setDepth(depth);
      e.explode(14, 0, 0);
      scene.time.delayedCall(3400, () => e.destroy());
    }
    return;
  }
  if (kind === 'sweep') {
    const band = scene.add.rectangle(box.left - 160, (box.top + box.bottom) / 2, 140, box.bottom - box.top, colors[0], a11y.noFlash ? 0.06 : 0.16)
      .setDepth(depth).setBlendMode(Phaser.BlendModes.ADD);
    scene.tweens.add({ targets: band, x: box.right + 160, duration: 1600, ease: 'Sine.easeInOut', onComplete: () => band.destroy() });
    return;
  }
  const rising = kind === 'rise';
  colors.forEach((color, i) => {
    const key = ensurePixelTexture(scene, `fx_drift_${color}`, color);
    const e = scene.add.particles(0, 0, key, {
      x: { min: box.left + 10, max: box.right - 10 },
      y: rising ? box.bottom : box.top,
      speedY: rising ? { min: -110, max: -70 } : { min: 120, max: 190 },
      speedX: { min: -14, max: 14 },
      scale: rising ? { start: 1.8, end: 0.6 } : { min: 0.6, max: 1.1 },
      alpha: { start: 0.75, end: 0 },
      lifespan: rising ? 4200 : 3200,
      frequency: 140 + i * 60,
      blendMode: 'ADD',
      deathZone: { type: 'onLeave', source: new Phaser.Geom.Rectangle(box.left - 20, box.top - 20, box.right - box.left + 40, box.bottom - box.top + 40) },
    }).setDepth(depth);
    scene.time.delayedCall(2600, () => e.stop());
    scene.time.delayedCall(7200, () => e.destroy());
  });
}
