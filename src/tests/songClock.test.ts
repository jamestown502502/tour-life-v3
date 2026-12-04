// Reviewer Q1/Q3 (2026-12-03): the chart follows the audio clock, freezes while the audio is held,
// and counts back in after a pause. See src/game/songClock.ts.
import { describe, expect, it } from 'vitest';
import { SongClock, countInLabel, countInBeatMs, SONG_CLOCK_SNAP_MS, SONG_CLOCK_STALL_MS } from '../game/songClock';

const run = (ms: number, held = false) => ({ ms, running: true, held });
const off = (ms: number) => ({ ms, running: false, held: false });

describe('SongClock', () => {
  it('tracks the audio clock when frames and audio agree', () => {
    const c = new SongClock(1000, run(5000));
    for (let i = 1; i <= 60; i++) c.tick(1000 + i * 16, run(5000 + i * 16));
    expect(c.now).toBeCloseTo(1000 + 60 * 16, 5);
  });

  it('a pause does not move the chart: held audio freezes it, and the frame gap is dropped on resume', () => {
    const c = new SongClock(0, run(0));
    c.tick(100, run(100));
    const before = c.now;
    // Settings is open for 30 s: the frame clock (when it ticks) jumps, the audio is held.
    expect(c.tick(30_100, run(100, true))).toBe(before);
    c.resume(30_100);
    // The count-in holds the audio for three more beats; still frozen.
    expect(c.tick(31_600, run(100, true))).toBe(before);
    c.resume(31_600);
    c.tick(31_616, run(116));
    expect(c.now - before).toBeLessThan(SONG_CLOCK_SNAP_MS);
  });

  it('a 10 s frame gap with the context suspended (the old mass-miss case) does not move the chart', () => {
    const c = new SongClock(0, run(0));
    c.tick(100, run(100));
    // The old chart ran on the frame clock and jumped 10 s here; the music had not moved.
    c.tick(10_100, off(100));
    expect(c.now).toBeLessThan(200);
  });

  it('eases toward the audio for small drift and snaps for large drift', () => {
    const c = new SongClock(0, run(0));
    c.tick(16, run(36));           // 20 ms behind the audio: eased, not jumped
    expect(c.now).toBeGreaterThan(16);
    expect(c.now).toBeLessThan(36);
    c.tick(32, run(232));          // 200 ms off: snapped
    expect(c.now).toBe(232);
  });

  it('free-runs on frames where there is no running audio (no Web Audio, never started)', () => {
    const c = new SongClock(0);
    for (let i = 1; i <= 10; i++) c.tick(i * 16, off(0));
    expect(c.now).toBe(160);
  });

  it('stops when the music stops under it (context suspended after playing)', () => {
    const c = new SongClock(0, run(0));
    c.tick(16, run(16));
    const at = c.now;
    c.tick(500, off(16));
    expect(c.now).toBe(at);
  });

  it('a "running" audio clock that never advances is treated as stalled and the chart free-runs', () => {
    const c = new SongClock(0, run(0));
    let t = 0;
    for (; t <= SONG_CLOCK_STALL_MS + 32; t += 16) c.tick(t, run(0));
    const stalledAt = c.now;
    for (let i = 0; i < 20; i++, t += 16) c.tick(t, run(0));
    expect(c.now - stalledAt).toBeCloseTo(320, 5);
  });
});

describe('resume count-in', () => {
  it('counts 3, 2, 1 at the song tempo, then ends', () => {
    expect(countInBeatMs(120)).toBe(500);
    expect(countInLabel(120, 0)).toBe('3');
    expect(countInLabel(120, 500)).toBe('2');
    expect(countInLabel(120, 1000)).toBe('1');
    expect(countInLabel(120, 1500)).toBeNull();
  });
  it('beats stay between half a second and a second, whatever the tempo', () => {
    expect(countInBeatMs(200)).toBe(500);
    expect(countInBeatMs(40)).toBe(1000);
    expect(countInBeatMs(0)).toBe(1000);
  });
});
