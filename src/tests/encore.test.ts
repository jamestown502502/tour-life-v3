// Encore mode (2026-12-20): replay any song the band has played, chase a better grade, unlock a
// harder chart with an A, and loop-practise the hardest part. Pure rules in src/game/encore.ts.
import { describe, expect, it } from 'vitest';
import {
  starsFor, recordEncore, hardUnlocked, unlockedSongs, setlistRows, hardChart, practiceParts,
  practiceSlice, noteSongPlayed, type EncoreRecord,
} from '../game/encore';
import { SONGS } from '../game/content';
import type { ChartNote } from '../../content/schema';

const tap = (t: number, l: number): ChartNote => ({ t, l, type: 'tap' });

describe('grades and stars', () => {
  it('stars: S 3, A 2, B 1, anything lower 0', () => {
    expect(['S', 'A', 'B', 'C', 'D', 'E'].map((g) => starsFor(g as never))).toEqual([3, 2, 1, 0, 0, 0]);
  });

  it('keeps the best grade per chart, counts plays, and never lets a worse night overwrite it', () => {
    let rec: EncoreRecord = {};
    rec = recordEncore(rec, 'neon_rain', 'normal', 'B', 4100);
    rec = recordEncore(rec, 'neon_rain', 'normal', 'C', 9000);
    expect(rec.neon_rain.normal).toEqual({ grade: 'B', score: 4100, plays: 2 });
    rec = recordEncore(rec, 'neon_rain', 'normal', 'B', 5200);
    expect(rec.neon_rain.normal).toEqual({ grade: 'B', score: 5200, plays: 3 });
    rec = recordEncore(rec, 'neon_rain', 'hard', 'D', 100);
    expect(rec.neon_rain.hard?.grade).toBe('D');
    expect(rec.neon_rain.normal?.grade).toBe('B');
  });

  it('does not mutate the record it is given', () => {
    const rec: EncoreRecord = {};
    recordEncore(rec, 'neon_rain', 'normal', 'A', 1);
    expect(rec).toEqual({});
  });

  it('the hard chart unlocks with an A or S on the normal chart only', () => {
    expect(hardUnlocked({}, 'x')).toBe(false);
    expect(hardUnlocked(recordEncore({}, 'x', 'normal', 'B', 1), 'x')).toBe(false);
    expect(hardUnlocked(recordEncore({}, 'x', 'normal', 'A', 1), 'x')).toBe(true);
    expect(hardUnlocked(recordEncore({}, 'x', 'normal', 'S', 1), 'x')).toBe(true);
    expect(hardUnlocked(recordEncore({}, 'x', 'hard', 'S', 1), 'x')).toBe(false);
  });
});

describe('which songs the Setlist offers', () => {
  it('a brand-new player has nothing unlocked', () => {
    expect(unlockedSongs({ completedRuns: 0 })).toEqual([]);
  });

  it('songs played at a show unlock, once each, in play order', () => {
    let meta = { completedRuns: 0 } as { completedRuns: number; songsPlayed?: string[] };
    meta = noteSongPlayed(meta, 'neon_rain');
    meta = noteSongPlayed(meta, 'sailor_lullaby');
    meta = noteSongPlayed(meta, 'neon_rain');
    expect(meta.songsPlayed).toEqual(['neon_rain', 'sailor_lullaby']);
    expect(unlockedSongs(meta)).toEqual(['neon_rain', 'sailor_lullaby']);
  });

  it('a player who finished a tour before the Setlist existed gets every song', () => {
    expect(unlockedSongs({ completedRuns: 1 })).toEqual(SONGS.map((s) => s.id));
  });

  it('rows list every song in the game, locked ones included, with city, stars and hard status', () => {
    const songId = SONGS[0].id;
    const rec = recordEncore({}, songId, 'normal', 'A', 5000);
    const rows = setlistRows({ completedRuns: 0, songsPlayed: [songId], encore: rec });
    expect(rows.length).toBe(SONGS.length);
    const row = rows.find((r) => r.songId === songId)!;
    expect(row).toMatchObject({ unlocked: true, stars: 2, grade: 'A', hard: 'open' });
    expect(row.cityName.length).toBeGreaterThan(0);
    const locked = rows.find((r) => r.songId !== songId)!;
    expect(locked).toMatchObject({ unlocked: false, stars: 0, grade: null, hard: 'locked' });
  });
});

describe('the hard chart', () => {
  it('adds notes between wide gaps, never stacks a lane, and keeps every original note', () => {
    for (const song of SONGS) {
      const base = song.arrangements[0].notes;
      const hard = hardChart(base, song.bpm, song.lanes);
      expect(hard.length, song.id).toBeGreaterThan(base.length);
      expect(hard.length, song.id).toBeLessThanOrEqual(base.length * 2);
      for (const n of base) expect(hard.some((h) => h.t === n.t && h.l === n.l), song.id).toBe(true);
      const sorted = [...hard].sort((a, b) => a.t - b.t);
      for (let i = 0; i < sorted.length; i++) {
        expect(sorted[i].l).toBeGreaterThanOrEqual(0);
        expect(sorted[i].l).toBeLessThan(song.lanes);
        for (let j = i + 1; j < sorted.length && sorted[j].t - sorted[i].t < 0.12; j++) {
          expect(sorted[j].l === sorted[i].l, `${song.id} @${sorted[i].t}`).toBe(false);
        }
      }
      // a hold's tail is never landed on by an added note in its lane
      for (const h of base.filter((n) => n.type === 'hold')) {
        const added = hard.filter((n) => !base.includes(n) && n.l === h.l && n.t > h.t && n.t < h.t + (h.dur ?? 0) + 0.12);
        expect(added, `${song.id} hold @${h.t}`).toEqual([]);
      }
    }
  });

  it('is deterministic', () => {
    const s = SONGS[1];
    expect(hardChart(s.arrangements[0].notes, s.bpm, s.lanes)).toEqual(hardChart(s.arrangements[0].notes, s.bpm, s.lanes));
  });

  it('leaves gaps shorter than a beat alone', () => {
    expect(hardChart([tap(0, 0), tap(0.3, 3)], 120, 4)).toEqual([tap(0, 0), tap(0.3, 3)]);
    expect(hardChart([tap(0, 0), tap(1, 3)], 120, 4).length).toBe(3);
  });
});

describe('practice', () => {
  it('splits a song into four parts covering every note, and picks the busiest as hardest', () => {
    const notes = [tap(0, 0), tap(10, 1), tap(20, 0), tap(21, 1), tap(22, 2), tap(23, 3), tap(35, 0)];
    const parts = practiceParts(notes, 120);
    expect(parts.length).toBe(4);
    expect(parts.map((p) => p.label)).toEqual(['Part 1', 'Part 2', 'Part 3', 'Part 4']);
    expect(parts.reduce((n, p) => n + p.count, 0)).toBe(notes.length);
    expect(parts.filter((p) => p.hardest).length).toBe(1);
    expect(parts.find((p) => p.hardest)!.from).toBeLessThanOrEqual(20);
    // part edges sit on bar lines (2 s bars at 120 bpm)
    for (const p of parts) expect(Math.abs(p.from / 2 - Math.round(p.from / 2))).toBeLessThan(1e-9);
  });

  it('a slice keeps only that part, starts after a two-bar count-in, and keeps hold lengths', () => {
    const notes: ChartNote[] = [tap(1, 0), { t: 8, l: 1, type: 'hold', dur: 1 }, tap(9.5, 2), tap(16, 3)];
    const slice = practiceSlice(notes, 8, 16, 120);
    expect(slice).toEqual([{ t: 4, l: 1, type: 'hold', dur: 1 }, { t: 5.5, l: 2, type: 'tap' }]);
  });
});

describe('the Setlist survives the profile merge (meta.ts mergeMeta)', () => {
  it('keeps every song played and the better best per chart from both sides', async () => {
    const { mergeMeta } = await import('../game/meta');
    const { freshMeta } = await import('../core/state');
    const a = { ...freshMeta(), completedRuns: 2, songsPlayed: ['neon_rain'], encore: recordEncore({}, 'neon_rain', 'normal', 'B', 10) };
    const b = { ...freshMeta(), completedRuns: 1, songsPlayed: ['sailor_lullaby'],
      encore: recordEncore(recordEncore({}, 'neon_rain', 'normal', 'S', 5), 'sailor_lullaby', 'hard', 'C', 7) };
    const m = mergeMeta(a, b);
    expect(m.completedRuns).toBe(2);
    expect(m.songsPlayed).toEqual(['neon_rain', 'sailor_lullaby']);
    expect(m.encore?.neon_rain.normal?.grade).toBe('S');
    expect(m.encore?.sailor_lullaby.hard?.grade).toBe('C');
  });
});
