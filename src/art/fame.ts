// Code-drawn art for From Van to Main Stage (game/fame.ts, 2026-12-23): the crowd rows, balcony and
// main stage behind the show, the van in the garage, the gear icons, and the décor on the bus wall.
import Phaser from 'phaser';
import { BRAND_NUM, PALETTE } from '../const';
import type { GearId, StageId } from '../game/fame';

type G = Phaser.GameObjects.Graphics;

function texture(scene: Phaser.Scene, key: string, w: number, h: number, draw: (g: G) => void): string {
  if (!scene.textures.exists(key)) {
    const g = scene.add.graphics();
    draw(g);
    g.generateTexture(key, w, h);
    g.destroy();
  }
  return key;
}

/** One row of the crowd as a single picture, `n` people across `w`. One image a row keeps a full
 *  festival field as cheap to draw as five fans. */
export function ensureCrowdRow(scene: Phaser.Scene, w: number, n: number, raised: boolean): string {
  const step = w / n, r = step * 0.22, h = Math.ceil(step * 1.35);
  return texture(scene, `fame_row_${w}_${n}_${raised ? 'up' : 'down'}`, w, h, (g) => {
    g.fillStyle(0xffffff, 1);
    g.lineStyle(Math.max(2, step * 0.11), 0xffffff, 1);
    for (let i = 0; i < n; i++) {
      const x = step * (i + 0.5) + ((i * 37) % 7 - 3) * step * 0.03, y = h * 0.42 + ((i * 53) % 5) * step * 0.04;
      g.fillCircle(x, y, r);
      g.fillRoundedRect(x - r * 1.35, y + r * 0.9, r * 2.7, h, r);
      if (raised && i % 3 !== 1) { g.lineBetween(x - r * 1.2, y + r * 1.6, x - r * 1.7, y - r * 1.5); g.lineBetween(x + r * 1.2, y + r * 1.6, x + r * 1.7, y - r * 1.5); }
    }
  });
}

/** What hangs over the stage, 720 x 230: a truss and lamps, a balcony, or the main stage's arch. */
export function ensureStageTop(scene: Phaser.Scene, id: Exclude<StageId, 'bar'>): string {
  return texture(scene, `fame_top_${id}`, 720, id === 'festival' ? 960 : 230, (g) => {
    const truss = (y: number, h: number) => {
      g.lineStyle(3, 0x55617a, 1);
      g.lineBetween(0, y, 720, y); g.lineBetween(0, y + h, 720, y + h);
      for (let x = 0; x < 720; x += h * 1.5) { g.lineBetween(x, y + h, x + h * 0.75, y); g.lineBetween(x + h * 0.75, y, x + h * 1.5, y + h); }
    };
    const lamp = (x: number, y: number, c: number) => {
      g.fillStyle(0x1a2030, 1); g.fillRoundedRect(x - 13, y, 26, 24, 5);
      g.fillStyle(c, 0.9); g.fillEllipse(x, y + 25, 24, 9);
    };
    const lamps = [BRAND_NUM.orange, PALETTE.sky, PALETTE.terracotta];
    if (id === 'theater') {
      // The balcony: a rail with people along it, either side of the stage.
      for (const [x, w] of [[0, 178], [542, 178]] as const) {
        g.fillStyle(0x6f7ea3, 1);
        for (let i = 0; i < 6; i++) { g.fillCircle(x + 16 + i * 29, 166 + (i % 2) * 5, 9); g.fillRoundedRect(x + 5 + i * 29, 174 + (i % 2) * 5, 22, 30, 8); }
        g.fillStyle(BRAND_NUM.plum, 1); g.fillRect(x, 192, w, 32);
        g.fillStyle(PALETTE.gold, 1); g.fillRect(x, 189, w, 5); g.fillRect(x, 222, w, 3);
      }
    }
    if (id === 'festival') {
      // Speaker towers down both sides.
      for (const x of [4, 654]) for (let i = 0; i < 12; i++) {
        const y = 200 + i * 62;
        g.fillStyle(0x222a3d, 1); g.fillRoundedRect(x, y, 62, 58, 5);
        g.lineStyle(2, 0x55617a, 1); g.strokeRoundedRect(x, y, 62, 58, 5);
        g.fillStyle(0x55617a, 1); g.fillCircle(x + 31, y + 29, 21); g.fillStyle(0x10141f, 1); g.fillCircle(x + 31, y + 29, 15); g.fillStyle(0x55617a, 1); g.fillCircle(x + 31, y + 29, 6);
      }
    }
    truss(12, 20);
    const n = id === 'club' ? 6 : 9;
    for (let i = 0; i < n; i++) lamp((720 / n) * (i + 0.5), 32, lamps[i % 3]);
  });
}

/** The van from the side, 460 x 200, wearing whatever the garage has sold. */
export function ensureVan(scene: Phaser.Scene, gear: GearId[]): string {
  const has = (id: GearId) => gear.includes(id);
  return texture(scene, `fame_van_${['paint', 'bunks', 'trailer'].filter((x) => has(x as GearId)).join('_') || 'plain'}`, 460, 200, (g) => {
    const wheel = (x: number) => { g.fillStyle(0x10141f, 1); g.fillCircle(x, 160, 23); g.fillStyle(0x9aa3b2, 1); g.fillCircle(x, 160, 10); };
    g.fillStyle(0x000000, 0.3); g.fillEllipse(230, 184, 440, 18);
    if (has('trailer')) {
      g.fillStyle(PALETTE.terracotta, 1); g.fillRoundedRect(10, 74, 122, 84, 8);
      g.fillStyle(PALETTE.cream, 1); g.fillRect(10, 108, 122, 8);
      g.lineStyle(5, 0x55617a, 1); g.lineBetween(130, 148, 162, 148);
      wheel(70);
    }
    // body, windscreen, windows
    g.fillStyle(has('paint') ? PALETTE.teal : 0x8d97a6, 1);
    g.fillRoundedRect(160, 46, 250, 112, 18); g.fillRoundedRect(372, 92, 70, 66, 14);
    g.fillStyle(PALETTE.sky, 1); g.fillTriangle(400, 62, 400, 96, 430, 96); g.fillRoundedRect(350, 62, 42, 36, 5);
    g.fillStyle(has('bunks') ? 0xf2c76b : 0x2b3a55, 1);
    for (const x of [178, 234, 290]) g.fillRoundedRect(x, 62, 44, 36, 5);
    if (has('paint')) {
      g.fillStyle(PALETTE.cream, 1); g.fillRect(160, 110, 282, 7);
      g.fillStyle(BRAND_NUM.orange, 1); g.fillRect(160, 117, 282, 12);
      g.fillStyle(BRAND_NUM.plum, 1); g.fillRect(160, 129, 282, 7);
    } else {
      g.fillStyle(0x7a5a45, 0.8); g.fillEllipse(200, 142, 40, 14); g.fillEllipse(330, 146, 52, 12);
    }
    if (has('bunks')) {
      g.lineStyle(2, 0x3a2f28, 1); g.lineBetween(166, 44, 404, 44);
      for (let i = 0; i < 9; i++) { g.fillStyle([0xf9a421, 0xf5ebdd, 0xe88a9a][i % 3], 1); g.fillCircle(176 + i * 28, 40, 6); }
    }
    g.fillStyle(0xfff0c0, 1); g.fillCircle(436, 128, 7);
    wheel(216); wheel(380);
  });
}

/** A string of warm bulbs, 720 x 40, for the bus ceiling. */
export function ensureStringLights(scene: Phaser.Scene): string {
  return texture(scene, 'fame_string_lights', 720, 40, (g) => {
    g.lineStyle(2, 0x3a2f28, 1);
    for (let i = 0; i < 6; i++) {
      const a = i * 120, pts = Array.from({ length: 13 }, (_, k) => ({ x: a + k * 10, y: 4 + Math.sin((k / 12) * Math.PI) * 18 }));
      g.strokePoints(pts);
      for (const k of [2, 6, 10]) {
        const p = pts[k];
        g.fillStyle(0xf9d27a, 0.25); g.fillCircle(p.x, p.y + 6, 11);
        g.fillStyle([0xfff0c0, 0xf9a421, 0xe88a9a][(i + k / 2) % 3 | 0], 1); g.fillCircle(p.x, p.y + 6, 5);
      }
    }
  });
}

/** 64 x 64 icons: the garage's six, and the ten pieces of décor a finished tour unlocks. */
const ICONS: Record<string, (g: G) => void> = {
  speakers: (g) => { box(g, 0x222a3d, 14, 4, 36, 56); disc(g, 0x9aa3b2, 32, 20, 9); disc(g, 0x10141f, 32, 20, 4); disc(g, 0x9aa3b2, 32, 43, 13); disc(g, 0x10141f, 32, 43, 6); },
  drums: (g) => { box(g, PALETTE.terracotta, 12, 28, 40, 28); box(g, PALETTE.cream, 12, 24, 40, 7); line(g, 0xd9b27a, 4, 10, 30, 24); line(g, 0xd9b27a, 60, 10, 34, 24); disc(g, PALETTE.gold, 52, 16, 7); },
  monitors: (g) => { line(g, 0x9aa3b2, 20, 26, 26, 56); line(g, 0x9aa3b2, 44, 26, 38, 56); disc(g, PALETTE.teal, 18, 20, 11); disc(g, PALETTE.teal, 46, 20, 11); disc(g, PALETTE.cream, 18, 20, 4); disc(g, PALETTE.cream, 46, 20, 4); },
  paint: (g) => { box(g, BRAND_NUM.orange, 8, 8, 40, 16); line(g, 0x9aa3b2, 50, 16, 56, 16); line(g, 0x9aa3b2, 56, 16, 56, 34); line(g, 0x9aa3b2, 56, 34, 32, 34); box(g, 0x7a5a45, 28, 34, 9, 24); },
  bunks: (g) => { box(g, 0x7a5a45, 6, 6, 5, 52); box(g, 0x7a5a45, 53, 6, 5, 52); box(g, PALETTE.sky, 10, 18, 44, 10); box(g, PALETTE.terracotta, 10, 42, 44, 10); box(g, PALETTE.cream, 11, 14, 12, 7); box(g, PALETTE.cream, 11, 38, 12, 7); },
  trailer: (g) => { box(g, PALETTE.terracotta, 6, 14, 44, 32); box(g, PALETTE.cream, 6, 27, 44, 4); line(g, 0x9aa3b2, 50, 42, 62, 42); disc(g, 0x10141f, 28, 48, 9); disc(g, 0x9aa3b2, 28, 48, 4); },
  vintage_poster: (g) => { box(g, PALETTE.cream, 10, 2, 44, 60); box(g, PALETTE.terracotta, 14, 6, 36, 34); disc(g, PALETTE.gold, 32, 22, 11); box(g, PALETTE.plum, 16, 46, 32, 4); box(g, PALETTE.plum, 20, 53, 24, 3); },
  string_lights: (g) => { line(g, 0xf5ebdd, 2, 10, 32, 26); line(g, 0xf5ebdd, 32, 26, 62, 10); for (const [x, y] of [[8, 20], [20, 28], [32, 34], [44, 28], [56, 20]]) { g.fillStyle(0xf9d27a, 0.35); g.fillCircle(x, y, 9); disc(g, 0xffe09a, x, y, 5); } },
  polaroid_wall: (g) => { for (const [x, y, c] of [[4, 4, PALETTE.sky], [34, 8, PALETTE.terracotta], [18, 32, PALETTE.teal]]) { box(g, 0xffffff, x, y, 26, 30); box(g, c, x + 3, y + 3, 20, 18); } },
  shared_playlist: (g) => { box(g, PALETTE.plum, 4, 14, 56, 36); box(g, PALETTE.cream, 10, 19, 44, 13); disc(g, 0xffffff, 20, 41, 6); disc(g, 0xffffff, 44, 41, 6); disc(g, PALETTE.plum, 20, 41, 2); disc(g, PALETTE.plum, 44, 41, 2); },
  pressed_flowers: (g) => { box(g, 0x7a5a45, 6, 2, 52, 60); box(g, PALETTE.cream, 11, 7, 42, 50); line(g, PALETTE.teal, 32, 52, 32, 28); line(g, PALETTE.teal, 32, 44, 21, 34); for (const [x, y, c] of [[32, 23, 0xe88a9a], [20, 31, PALETTE.gold], [42, 36, 0x8a6fa3]]) { disc(g, c, x, y, 7); disc(g, 0xffffff, x, y, 2); } },
  city_postcards: (g) => { for (const [x, y, c] of [[2, 6, PALETTE.sky], [14, 22, PALETTE.gold], [6, 40, PALETTE.terracotta]]) { box(g, 0xffffff, x, y, 46, 20); box(g, c, x + 2, y + 2, 28, 16); box(g, PALETTE.plum, x + 36, y + 3, 7, 7); } },
  'hand-me-down_rug': (g) => { box(g, PALETTE.terracotta, 4, 14, 56, 36); box(g, PALETTE.cream, 9, 19, 46, 26); box(g, PALETTE.teal, 14, 24, 36, 16); disc(g, PALETTE.gold, 32, 32, 6); for (let i = 0; i < 8; i++) { line(g, PALETTE.cream, 7 + i * 7, 50, 7 + i * 7, 56); line(g, PALETTE.cream, 7 + i * 7, 14, 7 + i * 7, 8); } },
  tour_patches: (g) => { disc(g, PALETTE.teal, 18, 18, 15); disc(g, PALETTE.cream, 18, 18, 7); box(g, PALETTE.terracotta, 34, 6, 26, 22); box(g, PALETTE.gold, 39, 11, 16, 12); box(g, PALETTE.plum, 8, 38, 24, 22); disc(g, PALETTE.gold, 48, 46, 13); disc(g, PALETTE.night, 48, 46, 6); },
  mismatched_mugs: (g) => { box(g, 0x7a5a45, 0, 50, 64, 6); for (const [x, c, h] of [[4, PALETTE.teal, 24], [24, PALETTE.gold, 18], [43, PALETTE.terracotta, 22]]) { box(g, c, x, 50 - h, 14, h); g.lineStyle(3, c, 1); g.strokeCircle(x + 15, 50 - h / 2, 4); } },
  window_charms: (g) => { line(g, PALETTE.cream, 4, 6, 60, 6); for (const [x, y, c] of [[14, 34, PALETTE.sky], [32, 46, PALETTE.gold], [50, 30, 0xe88a9a]]) { line(g, PALETTE.cream, x, 6, x, y); g.fillStyle(c, 1); g.fillTriangle(x - 8, y, x + 8, y, x, y + 14); g.fillTriangle(x - 8, y, x + 8, y, x, y - 9); } },
};
function box(g: G, c: number, x: number, y: number, w: number, h: number): void { g.fillStyle(c, 1); g.fillRoundedRect(x, y, w, h, Math.min(4, w / 3, h / 3)); }
function disc(g: G, c: number, x: number, y: number, r: number): void { g.fillStyle(c, 1); g.fillCircle(x, y, r); }
function line(g: G, c: number, x: number, y: number, x2: number, y2: number): void { g.lineStyle(3, c, 1); g.lineBetween(x, y, x2, y2); }

export const hasFameIcon = (id: string): boolean => id in ICONS;
export function ensureFameIcon(scene: Phaser.Scene, id: string): string {
  return texture(scene, `fame_icon_${id}`, 64, 64, (g) => ICONS[id]?.(g));
}
