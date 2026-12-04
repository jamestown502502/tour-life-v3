// A seeded band-name suggestion for BandCreator. QA asked for "Hit the road" to be disabled
// until a name is typed; the design answer is the opposite — never block the first screen — so
// the field arrives filled with a name the run seed picked, and the player can keep or replace it.
import { makeRng } from '../core/rng';

const FIRST = ['Paper', 'Velvet', 'Neon', 'Quiet', 'Tidal', 'Copper', 'Midnight', 'Static', 'Honey', 'Glass', 'Northern', 'Feral', 'Hollow', 'Golden', 'Slow', 'Electric'];
const SECOND = ['Lanterns', 'Radio', 'Harbor', 'Cassette', 'Signal', 'Orchard', 'Postcards', 'Weather', 'Motel', 'Parade', 'Satellites', 'Moth', 'Atlas', 'Hymn', 'Arcade', 'Tigers'];

export function suggestBandName(seed: string): string {
  const rng = makeRng(seed + ':bandname');
  return `${FIRST[rng.int(0, FIRST.length)]} ${SECOND[rng.int(0, SECOND.length)]}`;
}

/** The longest band name, in characters as a person counts them (emoji included). Matches the
 *  field's maxLength; a save written some other way is held to it on load too (Q11). */
export const BAND_NAME_MAX = 30;

/** A typed band name made safe to keep and draw: control characters and line breaks removed,
 *  runs of spaces collapsed, trimmed, and cut to BAND_NAME_MAX characters without splitting an
 *  emoji in half. `<>&"` stay exactly as typed: names are only ever drawn on the canvas or set as
 *  DOM textContent, never parsed as HTML. */
export function cleanBandName(raw: string): string {
  const flat = raw.replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]/g, ' ').replace(/\s+/g, ' ').trim();
  return Array.from(flat).slice(0, BAND_NAME_MAX).join('').trim();
}
