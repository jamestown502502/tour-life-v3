// One text-style system. Every Phaser Text object in the game should go through textStyle()
// rather than writing its own fontFamily/fontSize inline — this is what makes the game read
// as designed rather than default-Phaser. Fonts are self-hosted woff2 (public/fonts/), loaded
// via the CSS Font Loading API in main.ts before the game boots (see boot() there) — Phaser
// text drawn before a font finishes loading silently falls back and never re-renders, so the
// load-then-boot ordering matters more than this file does.
import type Phaser from 'phaser';
import { PALETTE, PALETTE_HEX } from '../const';

export const DISPLAY_FONT = '"Baloo 2", Georgia, serif';
export const BODY_FONT = '"Nunito", Georgia, serif';

const softShadow = { offsetX: 0, offsetY: 2, color: '#2B3A5555', blur: 3, fill: true } as const;
const dialogueShadow = { offsetX: 0, offsetY: 1, color: '#00000022', blur: 0, fill: true } as const;

export const TEXT_STYLES = {
  // Big display title (Title screen logo, Scrapbook ending label).
  title: {
    fontFamily: DISPLAY_FONT, fontSize: '56px', color: PALETTE_HEX.cream, fontStyle: '800',
    shadow: softShadow,
  },
  // Section heading (screen titles: "Settings", city name banner, "The band").
  h1: {
    fontFamily: DISPLAY_FONT, fontSize: '30px', color: PALETTE_HEX.gold, fontStyle: '700',
    shadow: softShadow,
  },
  // Sub-heading (subtitle under a title, "Genre" / "Volumes" labels).
  h2: {
    fontFamily: DISPLAY_FONT, fontSize: '22px', color: PALETTE_HEX.sky, fontStyle: '700',
  },
  // Speaker nameplate above dialogue text.
  speaker: {
    fontFamily: DISPLAY_FONT, fontSize: '20px', color: PALETTE_HEX.plum, fontStyle: '700',
  },
  // Dialogue body text inside the panel — high contrast, slight shadow for readability.
  dialogue: {
    fontFamily: BODY_FONT, fontSize: '24px', color: PALETTE_HEX.plum, fontStyle: '600',
    shadow: dialogueShadow,
  },
  // General UI/body copy (descriptions, flavor text, location names).
  body: {
    fontFamily: BODY_FONT, fontSize: '18px', color: PALETTE_HEX.cream, fontStyle: '400',
  },
  // Button labels.
  button: {
    fontFamily: DISPLAY_FONT, fontSize: '20px', color: PALETTE_HEX.cream, fontStyle: '700',
  },
  // Stat bar labels/values, HUD numbers.
  stat: {
    fontFamily: BODY_FONT, fontSize: '15px', color: PALETTE_HEX.cream, fontStyle: '700',
  },
  // Small captions, hints, seed text, footnotes.
  small: {
    fontFamily: BODY_FONT, fontSize: '14px', color: PALETTE_HEX.sky, fontStyle: '400',
  },
} as const;

export type TextStyleName = keyof typeof TEXT_STYLES;

/** QA #8 (decision D2): on a tall, fine-pointer viewport the 720x1280 canvas letterboxes to
 *  ~0.84 CSS px per unit, so 14px captions rendered under 12px. The small text tiers scale up
 *  on desktop only; buttons keep their geometry (Button.ts shrinks a label to fit anyway) and
 *  phones are untouched, so the mobile text-fit audit stays authoritative there. */
export function computeUiScale(): number {
  try {
    if (typeof window === 'undefined') return 1;
    const tall = window.innerHeight >= 900;
    const fine = typeof window.matchMedia === 'function' && window.matchMedia('(pointer: fine)').matches;
    return tall && fine ? 1.15 : 1;
  } catch { return 1; }
}
export const UI_SCALE = computeUiScale();
const SCALED_TIERS: TextStyleName[] = ['small', 'stat', 'body'];
function scaleFont(fontSize: unknown): unknown {
  if (UI_SCALE === 1 || typeof fontSize !== 'string' || !fontSize.endsWith('px')) return fontSize;
  return `${Math.round(parseFloat(fontSize) * UI_SCALE)}px`;
}

export function textStyle(
  name: TextStyleName,
  overrides?: Partial<Phaser.Types.GameObjects.Text.TextStyle>,
): Phaser.Types.GameObjects.Text.TextStyle {
  const merged = { ...TEXT_STYLES[name], ...overrides } as Phaser.Types.GameObjects.Text.TextStyle;
  if (SCALED_TIERS.includes(name)) merged.fontSize = scaleFont(merged.fontSize) as string;
  return merged;
}

/** Shrinks a one-line text until it fits `maxW` game px, down to `minPx` (reviewer Q11, 2026-12-03):
 *  a band name is the player's own text, up to 30 characters of any width, and in a 30 px header
 *  "<name>'s Route" ran past both edges of the screen. Returns the same text object. */
export function fitTextWidth(text: Phaser.GameObjects.Text, maxW: number, minPx = 16): Phaser.GameObjects.Text {
  let px = parseFloat(String(text.style.fontSize)) || 30;
  while (text.width > maxW && px > minPx) {
    px -= 1;
    text.setFontSize(px);
  }
  return text;
}

/** A translucent night-tinted backing for text placed directly over painted/photographic art —
 *  see docs/contrast-audit.md. Bare cream/gold/sky text over the game's warm painted backgrounds
 *  measures well under WCAG's contrast floor with only the frame's edge vignette behind it; 0.72
 *  alpha over a representative painted tone leaves ~5:1 against cream, clearing both the 3:1
 *  (large/bold) and 4.5:1 (normal-weight) thresholds with margin. Centered on (x, y); w/h are the
 *  scrim's full size. Depth defaults just above a typical background image/vignette. */
export function addTextScrim(
  scene: Phaser.Scene, x: number, y: number, w: number, h: number, alpha = 0.72,
): Phaser.GameObjects.Rectangle {
  // NO explicit depth. This used to force depth 40, which put the scrim ABOVE any text that did
  // not itself set a higher depth — i.e. it covered the very text it exists to back. Only
  // CityScene's city-name label happened to set depth 50 and escape it; the Title screen's
  // "Tour Life" and every MiniGame instruction label rendered *behind* a 72%-opaque navy
  // rectangle, which is exactly the "title screen text is broken" and "minigames need clearer
  // instructions" reported live.
  //
  // Every caller adds the scrim immediately BEFORE the text it backs, so plain insertion order
  // already puts the text on top — and keeps the scrim above the background, which was added
  // earlier still. Inside a container the same ordering applies.
  return scene.add.rectangle(x, y, w, h, PALETTE.night, alpha).setOrigin(0.5);
}
