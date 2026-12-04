// Tour Life edge-case questions (2026-12-04).
import { describe, it, expect } from 'vitest';
import { inputTime, SilenceWatch, SILENCE_PAUSE_MS, INPUT_LAG_MAX_MS } from '../game/songClock';
import { timingWord } from '../game/rhythm';
import { readFileSync } from 'node:fs';

describe('a tap is judged when it happens, not at the last drawn frame', () => {
  it('adds the time since that frame', () => expect(inputTime(1000, 120)).toBe(1120));
  it('never goes backward or runs away after a long stall', () => {
    expect(inputTime(1000, -5)).toBe(1000);
    expect(inputTime(1000, 5000)).toBe(1000 + INPUT_LAG_MAX_MS);
  });
});

describe('audio cut off under a running show', () => {
  const dead = { ms: 0, running: false, held: false };
  it('pauses once the sound has been gone long enough', () => {
    const w = new SilenceWatch();
    expect(w.tick(0, true, dead)).toBe(false);
    expect(w.tick(SILENCE_PAUSE_MS + 1, true, dead)).toBe(true);
    expect(w.tick(SILENCE_PAUSE_MS + 50, true, dead)).toBe(false); // once
  });
  it('ignores a blink, a deliberate hold, and a phone that never had sound', () => {
    const w = new SilenceWatch();
    w.tick(0, true, dead);
    w.tick(200, true, { ms: 5, running: true, held: false });
    expect(w.tick(SILENCE_PAUSE_MS + 100, true, dead)).toBe(false);
    const held = new SilenceWatch();
    held.tick(0, true, { ...dead, held: true });
    expect(held.tick(5000, true, { ...dead, held: true })).toBe(false);
    const never = new SilenceWatch();
    never.tick(0, false, dead);
    expect(never.tick(5000, false, dead)).toBe(false);
  });
});

describe('hit feedback says which way', () => {
  it('names early and late on anything short of perfect', () => {
    expect(timingWord('good', -60)).toBe('early');
    expect(timingWord('ok', 90)).toBe('late');
    expect(timingWord('perfect', 10)).toBe('');
    expect(timingWord('miss', 0)).toBe('');
  });
});

describe('four lanes take four fingers', () => {
  it('asks Phaser for a pointer per lane', () => {
    expect(readFileSync('src/ui/RhythmScene.ts', 'utf8')).toMatch(/addPointer\(song\.lanes\)/);
  });
});
