// Reviewer Q6 (2026-12-03): falling notes must stay readable over every light the stage can put
// behind them, with no help from hue. Each note now wears a dark outer edge (NOTE_OUTLINE) around
// its bright fill, so against any background one of the two separates from it by luminance alone.
// Backgrounds checked: the stage night, the combo glow at its brightest (both gold bands stacked,
// glowAlpha capped at 0.5), every city's light beams, and plain gold as a worst case.
// Same WCAG math as src/tests/contrast.test.ts (kept local: importing Phaser-bound files fails in node).
import { describe, expect, it } from 'vitest';
import { PALETTE } from '../const';
import { NOTE_OUTLINE, noteTint, CITY_LIGHTS, glowAlpha } from '../game/stage';
// Literal copy of src/art/sprites.ts BANDMATE_BASE (that file imports Phaser, which fails in node).
const BANDMATE_BASE = { mira: 0xc4704f, phillip: 0x3e7c7b, jun: 0xd9a441, rowan: 0x8fb7c9 };

const lin = (c: number) => { c /= 255; return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); };
const lum = (hex: number) => 0.2126 * lin((hex >> 16) & 255) + 0.7152 * lin((hex >> 8) & 255) + 0.0722 * lin(hex & 255);
const ratio = (a: number, b: number) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
const over = (top: number, alpha: number, under: number) => {
  const ch = (s: number) => Math.round(((top >> s) & 255) * alpha + ((under >> s) & 255) * (1 - alpha));
  return (ch(16) << 16) | (ch(8) << 8) | ch(0);
};

const STAGE = PALETTE.night;
const glowMax = glowAlpha(1000);
// Both glow bands overlap at the hit line: 0.5x then 1x of glowAlpha, stacked.
const glowStacked = over(PALETTE.gold, glowMax, over(PALETTE.gold, glowMax * 0.5, STAGE));
const beams = Object.values(CITY_LIGHTS).flatMap((r) => r.colors.map((c) => over(c, 0.14, glowStacked)));
const BACKGROUNDS = [STAGE, glowStacked, ...beams, PALETTE.gold];
const FILLS = [...Object.values(BANDMATE_BASE).map(noteTint), 0xffffff, PALETTE.gold];

describe('note contrast against the stage lights (Q6)', () => {
  it('the combo glow is capped where the test assumes', () => {
    expect(glowMax).toBeLessThanOrEqual(0.5);
  });
  it('every note fill, against every background, is separated by its fill or its outline at 3:1 or better', () => {
    for (const bg of BACKGROUNDS) {
      for (const fill of FILLS) {
        const best = Math.max(ratio(fill, bg), ratio(NOTE_OUTLINE, bg));
        expect(best, `fill #${fill.toString(16)} on #${bg.toString(16)}`).toBeGreaterThanOrEqual(3);
      }
    }
  });
  it('the outline separates from the fill it surrounds by luminance alone (colourblind-safe edge)', () => {
    for (const fill of FILLS) expect(ratio(fill, NOTE_OUTLINE)).toBeGreaterThanOrEqual(3);
  });
  it('the reported case: a gold note on the full gold glow had no edge before the outline', () => {
    expect(ratio(PALETTE.gold, glowStacked)).toBeLessThan(3);            // the old look: about 1.7:1
    expect(ratio(NOTE_OUTLINE, glowStacked)).toBeGreaterThanOrEqual(3);  // what the outline gives
  });
});
