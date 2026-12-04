// What the ear exercises play. Pure, so it can be tested (src/tests/listening.test.ts); the scene
// only schedules these on the audio clock. All cues are pitched for phone speakers, which barely
// reproduce anything under about 250 Hz.
import { parseChord } from '../core/musicTheory';

/** While one of these runs there is no background music at all: a bed has its own key and tempo,
 *  and the player cannot tell which notes or clicks are the question. */
export const LISTENING_TYPES: ReadonlySet<string> = new Set(['interval', 'clave', 'chordquality', 'transpose', 'meter', 'tempo']);

/** Silence before the first cue, long enough for the previous bed to finish fading. */
export const CUE_LEAD_SEC = 0.6;

export function soundWarning(volumes: { master: number; sfx: number }): string | null {
  return volumes.master > 0 && volumes.sfx > 0 ? null : 'Sound is off. Turn up Master and SFX in Settings.';
}

export const INTERVAL_LADDER: { semitones: number; name: string; anchor: string }[][] = [
  [{ semitones: 12, name: 'Octave', anchor: 'the same note higher up' },
   { semitones: 7, name: 'Fifth', anchor: 'the hollow, solid gap in a rock power chord' },
   { semitones: 0, name: 'Unison', anchor: 'the same note twice, which is what being in tune sounds like' }],
  [{ semitones: 7, name: 'Fifth', anchor: 'the opening leap of Twinkle, Twinkle' },
   { semitones: 5, name: 'Fourth', anchor: 'the first two notes of Here Comes the Bride' },
   { semitones: 12, name: 'Octave', anchor: 'the same note an octave up' }],
  [{ semitones: 4, name: 'Major third', anchor: 'the bright one, and the reason a major chord sounds happy' },
   { semitones: 3, name: 'Minor third', anchor: 'the sad one, and the reason a minor chord aches' },
   { semitones: 7, name: 'Fifth', anchor: 'wide and open, neither bright nor sad' }],
  [{ semitones: 3, name: 'Minor third', anchor: 'the interval that makes a chord sound sad' },
   { semitones: 4, name: 'Major third', anchor: 'the interval that makes a chord sound bright' },
   { semitones: 2, name: 'Major second', anchor: 'one step, the smallest gap on offer here' }],
];

/** The two notes of an interval question. `step` varies the starting note between questions. */
export function intervalCue(step: number, semitones: number): [number, number] {
  const root = 330 * Math.pow(2, step / 12);
  return [root, root * Math.pow(2, semitones / 12)];
}

export function chordCue(symbol: string): number[] {
  return parseChord(symbol, 4);
}

/** The same chord moved by exactly `semitones`. Re-parsing the new chord name instead wraps inside
 *  one octave, so "up a fifth" from G played lower than G. */
export function transposedCue(symbol: string, semitones: number): number[] {
  return chordCue(symbol).map((f) => f * Math.pow(2, semitones / 12));
}

export interface Meter { name: string; beats: number; step: number; accents: number[]; note: string }
export const METERS: Meter[] = [
  { name: '4/4', beats: 4, step: 0.5, accents: [0], note: 'four even beats, the heaviest on one - almost everything on the radio' },
  { name: '3/4', beats: 3, step: 0.5, accents: [0], note: 'ONE two three, ONE two three - a waltz, a lullaby, a slow sway' },
  { name: '6/8', beats: 6, step: 0.25, accents: [0, 3], note: 'six quick pulses in two groups of three - a lilt, a rolling feel' },
];

/** Two bars. The first accent is the downbeat; a later one (4 in 6/8) is lighter. */
export function meterClicks(meter: Meter, bars = 2): { at: number; freq: number; dur: number }[] {
  const out: { at: number; freq: number; dur: number }[] = [];
  for (let bar = 0; bar < bars; bar++) for (let b = 0; b < meter.beats; b++) {
    const freq = b === 0 ? 1320 : meter.accents.includes(b) ? 1100 : 880;
    out.push({ at: (bar * meter.beats + b) * meter.step, freq, dur: meter.accents.includes(b) ? 0.12 : 0.07 });
  }
  return out;
}

/** Four low count-in clicks (one every two slots), then the pattern. Without them the rest at the
 *  start of a 2-3 clave is inaudible and the picture cannot be matched to the sound. */
export function claveCue(grid: string, step: number): { at: number; countIn: boolean }[] {
  const countIn = [0, 1, 2, 3].map((i) => ({ at: i * 2 * step, countIn: true }));
  const start = 8 * step;
  const strokes = grid.split('').flatMap((c, i) => (c === 'x' ? [{ at: start + i * step, countIn: false }] : []));
  return [...countIn, ...strokes];
}

/** Which beat of the song the chart is on, for the assist metronome. */
export function metronomeBeat(chartSec: number, bpm: number): { beat: number; accent: boolean } | null {
  if (chartSec < 0) return null;
  const beat = Math.floor(chartSec / (60 / bpm) + 1e-9);
  return { beat, accent: beat % 4 === 0 };
}
