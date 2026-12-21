// Encore mode (2026-12-20). The Setlist on the title screen: replay any song the band has played,
// chase a better grade, unlock a harder chart with an A, and loop-practise the hardest part with
// the metronome on. Reviewers of Unbeatable pointed new players to its Arcade mode first, and
// Melatonin's practice mode is its most praised assist; a song the player loved used to be gone
// until the next tour came round to that city.
//
// Pure and deterministic, like the chart generator: no Phaser, no randomness. Records live in the
// profile (meta.encore), which "Start a new tour" never clears, and an encore never touches the
// run: no stats, no flags, no city memory.
import type { ChartNote } from '../../content/schema';
import type { LetterGrade } from './rhythm';
import { CITIES, SONGS } from './content';
import { songsFor } from './setlist';

export type EncoreChart = 'normal' | 'hard';
/** What the Setlist hands the rhythm scene: the song, the chart, and a part to practise. */
export interface EncoreRun { songId: string; chart: EncoreChart; part?: PracticePart; }
export interface EncoreBest { grade: LetterGrade; score: number; plays: number; }
export type EncoreRecord = Record<string, { normal?: EncoreBest; hard?: EncoreBest }>;

/** The parts of the profile the Setlist reads. */
export interface EncoreMeta { completedRuns: number; songsPlayed?: string[]; encore?: EncoreRecord; }

const RANK: Record<LetterGrade, number> = { E: 0, D: 1, C: 2, B: 3, A: 4, S: 5 };

export function starsFor(grade: LetterGrade): number {
  return grade === 'S' ? 3 : grade === 'A' ? 2 : grade === 'B' ? 1 : 0;
}

/** A new best replaces the old one on a better grade, or the same grade with a higher score. */
export function recordEncore(rec: EncoreRecord, songId: string, chart: EncoreChart, grade: LetterGrade, score: number): EncoreRecord {
  const song = { ...(rec[songId] ?? {}) };
  const old = song[chart];
  const plays = (old?.plays ?? 0) + 1;
  const better = !old || RANK[grade] > RANK[old.grade] || (RANK[grade] === RANK[old.grade] && score > old.score);
  song[chart] = better ? { grade, score, plays } : { ...old, plays };
  return { ...rec, [songId]: song };
}

/** Two copies of the records (memory and storage): the better best per song and chart, the
 *  higher play count. Used by mergeMeta, so a reload never loses a grade. */
export function mergeEncore(a: EncoreRecord = {}, b: EncoreRecord = {}): EncoreRecord {
  const out: EncoreRecord = { ...a };
  for (const [songId, side] of Object.entries(b)) {
    const merged = { ...(out[songId] ?? {}) };
    for (const chart of ['normal', 'hard'] as const) {
      const x = merged[chart], y = side[chart];
      if (!y) continue;
      if (!x) { merged[chart] = y; continue; }
      const yBetter = RANK[y.grade] > RANK[x.grade] || (RANK[y.grade] === RANK[x.grade] && y.score > x.score);
      merged[chart] = { ...(yBetter ? y : x), plays: Math.max(x.plays, y.plays) };
    }
    out[songId] = merged;
  }
  return out;
}

/** An A (or S) on the normal chart opens the hard one. */
export function hardUnlocked(rec: EncoreRecord, songId: string): boolean {
  const best = rec[songId]?.normal;
  return !!best && RANK[best.grade] >= RANK.A;
}

/** A show finished on tour: remember the song for the Setlist (once, in play order). */
export function noteSongPlayed<M extends { songsPlayed?: string[] }>(meta: M, songId: string): M {
  const played = meta.songsPlayed ?? [];
  return played.includes(songId) ? meta : { ...meta, songsPlayed: [...played, songId] };
}

/** Songs the Setlist offers. A player who finished a tour before the Setlist existed has no list
 *  of what they played, and has heard the tour's songs, so they get every song. */
export function unlockedSongs(meta: EncoreMeta): string[] {
  const played = [...(meta.songsPlayed ?? []), ...Object.keys(meta.encore ?? {})];
  if (played.length === 0 && meta.completedRuns > 0) return SONGS.map((s) => s.id);
  return [...new Set(played)].filter((id) => SONGS.some((s) => s.id === id));
}

export interface SetlistRow {
  songId: string;
  name: string;
  cityId: string;
  cityName: string;
  unlocked: boolean;
  grade: LetterGrade | null;
  stars: number;
  hard: 'locked' | 'open' | LetterGrade;
}

/** One row per song in the game, in city order; locked songs show as locked, not hidden, so the
 *  player can see what a tour would add. */
export function setlistRows(meta: EncoreMeta): SetlistRow[] {
  const open = new Set(unlockedSongs(meta));
  const rec = meta.encore ?? {};
  const rows: SetlistRow[] = [];
  for (const city of CITIES) {
    for (const songId of songsFor(city)) {
      const song = SONGS.find((s) => s.id === songId);
      if (!song || rows.some((r) => r.songId === songId)) continue;
      const best = rec[songId]?.normal;
      const hardBest = rec[songId]?.hard;
      rows.push({
        songId, name: song.name, cityId: city.id, cityName: city.name,
        unlocked: open.has(songId),
        grade: best?.grade ?? null,
        stars: best ? starsFor(best.grade) : 0,
        hard: hardBest ? hardBest.grade : hardUnlocked(rec, songId) ? 'open' : 'locked',
      });
    }
  }
  for (const song of SONGS) {
    if (rows.some((r) => r.songId === song.id)) continue;
    const best = rec[song.id]?.normal;
    rows.push({ songId: song.id, name: song.name, cityId: '', cityName: 'On the road', unlocked: open.has(song.id),
      grade: best?.grade ?? null, stars: best ? starsFor(best.grade) : 0,
      hard: rec[song.id]?.hard?.grade ?? (hardUnlocked(rec, song.id) ? 'open' : 'locked') });
  }
  return rows;
}

const SAME_LANE_GAP = 0.12;

/** The hard chart: every original note, plus one tap in the middle of each gap of a beat or more.
 *  The added tap goes in a lane neither neighbour uses (alternating hands, like the chart
 *  generator's kick/snare split), never inside a hold's tail and never stacked on a lane. */
export function hardChart(notes: ChartNote[], bpm: number, lanes: number): ChartNote[] {
  const beat = 60 / bpm;
  const sorted = [...notes].sort((a, b) => a.t - b.t || a.l - b.l);
  const out: ChartNote[] = [...sorted];
  const busy = (lane: number, t: number) => out.some((n) => n.l === lane
    && t > n.t - SAME_LANE_GAP && t < n.t + (n.type === 'hold' ? n.dur ?? 0 : 0) + SAME_LANE_GAP);
  for (let i = 0; i + 1 < sorted.length; i++) {
    const a = sorted[i], b = sorted[i + 1];
    if (b.t - a.t < beat - 1e-9) continue;
    const t = Math.round(((a.t + b.t) / 2) * 1000) / 1000;
    const prefer = [0, 1, 2, 3].filter((l) => l < lanes).sort((x, y) => {
      const score = (l: number) => (l === a.l ? 2 : 0) + (l === b.l ? 2 : 0) + ((l < lanes / 2) === (a.l < lanes / 2) ? 1 : 0);
      return score(x) - score(y) || x - y;
    });
    const lane = prefer.find((l) => !busy(l, t));
    if (lane !== undefined) out.push({ t, l: lane, type: 'tap' });
  }
  return out.sort((a, b) => a.t - b.t || a.l - b.l);
}

export interface PracticePart { label: string; from: number; to: number; count: number; hardest: boolean; }

/** Four parts of a song, cut on bar lines, so practice loops a phrase rather than half of one.
 *  The busiest part (most notes per second) is marked hardest and is the one offered first. */
export function practiceParts(notes: ChartNote[], bpm: number): PracticePart[] {
  const bar = (60 / bpm) * 4;
  const end = Math.max(0, ...notes.map((n) => n.t + (n.dur ?? 0)));
  const bars = Math.max(4, Math.ceil((end + 1e-9) / bar));
  const parts: PracticePart[] = [];
  for (let i = 0; i < 4; i++) {
    const from = Math.round((bars * i) / 4) * bar;
    const to = i === 3 ? Math.max(bars * bar, end + 1e-6) : Math.round((bars * (i + 1)) / 4) * bar;
    const count = notes.filter((n) => n.t >= from && n.t < to).length;
    parts.push({ label: `Part ${i + 1}`, from, to, count, hardest: false });
  }
  const rate = (p: PracticePart) => p.count / Math.max(1e-6, p.to - p.from);
  const hardest = parts.reduce((x, y) => (rate(y) > rate(x) ? y : x));
  hardest.hardest = true;
  return parts;
}

/** One practice pass: the part's notes, moved to start after a two-bar count-in. */
export function practiceSlice(notes: ChartNote[], from: number, to: number, bpm: number): ChartNote[] {
  const lead = (60 / bpm) * 8;
  return notes.filter((n) => n.t >= from && n.t < to)
    .map((n) => ({ ...n, t: Math.round((n.t - from + lead) * 1000) / 1000 }));
}
