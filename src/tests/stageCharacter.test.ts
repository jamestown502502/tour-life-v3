// Notes With Character (2026-12-20): instrument-shaped notes, a stage that pulses on the beat, and
// one signature moment per song. Pure rules in src/game/stage.ts; the drawing is in sprites.ts and
// RhythmScene.
import { describe, expect, it } from 'vitest';
import { noteShapeFor, beatPulse, pulseAllowed, signatureFor, SIGNATURE_MOMENTS, LANE_MATES } from '../game/stage';
import { SONGS } from '../game/content';

describe('instrument-shaped notes', () => {
  it('each lane wears its player\'s instrument, four different shapes', () => {
    const shapes = [0, 1, 2, 3].map(noteShapeFor);
    expect(shapes).toEqual(['mic', 'drum', 'pick', 'bass']);
    expect(LANE_MATES).toEqual(['mira', 'phillip', 'jun', 'rowan']);
  });
  it('wraps like laneMate for any lane index', () => {
    expect(noteShapeFor(4)).toBe('mic');
    expect(noteShapeFor(-1)).toBe('bass');
  });
});

describe('the beat pulse', () => {
  it('peaks on the beat and fades before the next one', () => {
    const bpm = 120; // 0.5 s beats
    expect(beatPulse(1.0, bpm).k).toBeCloseTo(1, 5);
    expect(beatPulse(1.1, bpm).k).toBeLessThan(1);
    expect(beatPulse(1.1, bpm).k).toBeGreaterThan(0);
    expect(beatPulse(1.45, bpm).k).toBe(0);
  });
  it('marks the first beat of each bar as the accent', () => {
    expect(beatPulse(0, 120).accent).toBe(true);
    expect(beatPulse(0.5, 120).accent).toBe(false);
    expect(beatPulse(2.0, 120).accent).toBe(true);
  });
  it('is still before the song starts', () => {
    expect(beatPulse(-0.2, 120)).toEqual({ k: 0, accent: false });
  });
  it('is off on a struggling device and under reduced motion', () => {
    expect(pulseAllowed({ lite: false, reducedMotion: false })).toBe(true);
    expect(pulseAllowed({ lite: true, reducedMotion: false })).toBe(false);
    expect(pulseAllowed({ lite: false, reducedMotion: true })).toBe(false);
  });
});

describe('one signature moment per song', () => {
  it('every song has one, late enough to be earned and early enough to be seen', () => {
    for (const s of SONGS) {
      const m = signatureFor(s.id);
      expect(m, s.id).not.toBeNull();
      expect(m!.atRatio, s.id).toBeGreaterThanOrEqual(0.4);
      expect(m!.atRatio, s.id).toBeLessThanOrEqual(0.85);
      expect(m!.colors.length, s.id).toBeGreaterThan(0);
    }
  });
  it('a city\'s two songs never share the same moment', () => {
    const keys = Object.values(SIGNATURE_MOMENTS).map((m) => `${m.kind}:${m.colors.join(',')}`);
    expect(new Set(keys).size).toBe(keys.length);
  });
  it('an unknown song has none', () => {
    expect(signatureFor('not_a_song')).toBeNull();
  });
});
