// Listening minigames (2026-12-04): the exercise must be the only music playing, and what is heard
// must match what is written. Root causes: a background bed ran under every ear exercise, "up a
// fifth" sounded lower, 6/8 sounded like a fast 3/4, and the clave had no downbeat to hear.
import { describe, it, expect } from 'vitest';
import { LISTENING_TYPES, METERS, meterClicks, claveCue, chordCue, transposedCue, intervalCue, INTERVAL_LADDER, soundWarning, metronomeBeat } from '../game/listening';

describe('listening exercises', () => {
  it('covers every ear exercise', () => {
    expect([...LISTENING_TYPES].sort()).toEqual(['chordquality', 'clave', 'interval', 'meter', 'tempo', 'transpose']);
  });

  it('6/8 has a strong ONE and a lighter FOUR, so it is not a fast 3/4', () => {
    const six = meterClicks(METERS.find((m) => m.name === '6/8')!);
    expect(six[0].freq).toBeGreaterThan(six[3].freq);
    expect(six[3].freq).toBeGreaterThan(six[1].freq);
  });

  it('every meter marks the downbeat higher than any other pulse', () => {
    for (const m of METERS) {
      const clicks = meterClicks(m);
      for (let b = 1; b < m.beats; b++) expect(clicks[0].freq).toBeGreaterThan(clicks[b].freq);
    }
  });

  it('the clave is counted in, so a leading rest can be heard', () => {
    const cue = claveCue('..x.x...x..x..x.', 0.2);
    const countIn = cue.filter((c) => c.countIn);
    const strokes = cue.filter((c) => !c.countIn);
    expect(countIn).toHaveLength(4);
    const downbeat = countIn[0].at + 16 * 0.2 / 2; // count-in is one bar of eight slots
    expect(strokes[0].at - downbeat).toBeCloseTo(2 * 0.2, 5);
  });

  it('moving up a fifth sounds higher, and down sounds lower', () => {
    const from = chordCue('G');
    transposedCue('G', 7).forEach((f, i) => expect(f / from[i]).toBeCloseTo(Math.pow(2, 7 / 12), 5));
    transposedCue('G', -2).forEach((f, i) => expect(f).toBeLessThan(from[i]));
  });

  it('every cue sits where a phone speaker can play it', () => {
    for (const root of ['C', 'D', 'E', 'F', 'G', 'A']) for (const f of chordCue(root)) expect(f).toBeGreaterThan(250);
    for (let step = 0; step < 5; step++) expect(intervalCue(step, 0)[0]).toBeGreaterThan(300);
  });

  it('never teaches that neighbouring guitar strings are a fifth apart', () => {
    for (const rung of INTERVAL_LADDER) for (const o of rung) {
      if (o.semitones === 7) expect(o.anchor.toLowerCase()).not.toContain('guitar string');
    }
  });

  it('warns when the sounds cannot be heard', () => {
    expect(soundWarning({ master: 1, sfx: 0 })).toContain('Sound is off');
    expect(soundWarning({ master: 0, sfx: 1 })).toContain('Sound is off');
    expect(soundWarning({ master: 1, sfx: 0.9 })).toBeNull();
  });

  it('the assist metronome follows chart time, accenting each bar', () => {
    expect(metronomeBeat(-0.1, 120)).toBeNull();
    expect(metronomeBeat(0, 120)).toEqual({ beat: 0, accent: true });
    expect(metronomeBeat(1.51, 120)).toEqual({ beat: 3, accent: false });
    expect(metronomeBeat(2.0, 120)).toEqual({ beat: 4, accent: true });
  });
});
