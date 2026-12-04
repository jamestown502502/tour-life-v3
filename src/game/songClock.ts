// The show's clock (2026-12-03, reviewer Q1/Q3). The chart used to run on the frame clock
// (game.loop.time) while the music ran on the AudioContext clock. They agree until something
// stops one and not the other: Settings suspends the AudioContext (holdAll) while the paused
// scene's frame clock kept counting, so after Resume the chart sat ahead of the music by the whole
// pause and every note in that gap was judged a miss in one frame.
//
// Now the chart follows the audio clock, the way rhythm engines do (Godot's "sync with audio"
// guide, Unity's PlayScheduled): song position = audio time since the song was scheduled. The
// audio clock moves in coarse steps on some devices, so each frame the chart advances by the
// frame delta and is slewed toward the audio position, and snapped when it is far off. While the
// audio is held (paused, counting in) or has stopped after playing, the chart stands still. With
// no running audio at all (no Web Audio, a context that never started) it free-runs on frames,
// which is the old behaviour. Pure, so every case is unit-tested (src/tests/songClock.test.ts).

/** Further apart than this and the chart jumps to the audio instead of easing toward it. */
export const SONG_CLOCK_SNAP_MS = 60;
/** Fraction of the remaining error taken back each frame. */
export const SONG_CLOCK_SLEW = 0.15;
/** A "running" context whose clock has not moved for this long is treated as not running. */
export const SONG_CLOCK_STALL_MS = 500;

export interface AudioReading {
  /** AudioContext.currentTime in ms. */
  ms: number;
  /** The context is running. */
  running: boolean;
  /** The game is deliberately holding the audio (pause menu, resume count-in). */
  held: boolean;
}

export class SongClock {
  /** The chart's now, in the same units as game.loop.time (RhythmScene.startTime is on it). */
  now: number;
  /** The audio has driven this clock at least once (so silence now means the music stopped). */
  audioSeen = false;
  private lastLoop: number;
  private lastAudioMs = Number.NaN;
  private stillFor = 0;
  /** chart now = audio ms + offset, fixed when the audio first drives the clock. */
  private offset: number | null = null;

  /** `audioAtStart` is the audio clock read at the same moment as `loopMs`; when it is running,
   *  the chart is anchored to it exactly (the song is scheduled against that same pair). */
  constructor(loopMs: number, audioAtStart?: AudioReading) {
    this.now = loopMs;
    this.lastLoop = loopMs;
    if (audioAtStart?.running) this.offset = loopMs - audioAtStart.ms;
  }

  /** After a pause the frame clock has jumped by the whole pause; forget that gap. */
  resume(loopMs: number): void {
    this.lastLoop = loopMs;
  }

  tick(loopMs: number, a: AudioReading): number {
    const dLoop = Math.max(0, loopMs - this.lastLoop);
    this.lastLoop = loopMs;
    if (a.held) return this.now;
    if (a.running) this.stillFor = a.ms === this.lastAudioMs ? this.stillFor + dLoop : 0;
    this.lastAudioMs = a.ms;
    const live = a.running && this.stillFor < SONG_CLOCK_STALL_MS;
    // The music has stopped under us (an iOS interruption, a suspended context): so does the chart.
    if (!a.running && this.audioSeen) return this.now;
    const free = this.now + dLoop;
    if (!live) { this.now = free; this.offset = null; return this.now; }
    if (this.offset === null) this.offset = free - a.ms;
    this.audioSeen = true;
    const target = a.ms + this.offset;
    const err = target - free;
    this.now = Math.abs(err) > SONG_CLOCK_SNAP_MS ? target : free + err * SONG_CLOCK_SLEW;
    return this.now;
  }
}

/** The resume count-in (Q3): three beats at the song's tempo, each 0.5-1 s, counted down "3 2 1".
 *  `elapsedMs` is real time since Resume; null once it is over. */
export function countInLabel(bpm: number, elapsedMs: number): string | null {
  const beat = countInBeatMs(bpm);
  const i = Math.floor(elapsedMs / beat);
  return i < 3 ? String(3 - i) : null;
}

export function countInBeatMs(bpm: number): number {
  return Math.min(1000, Math.max(500, 60000 / Math.max(1, bpm)));
}

/** The longest gap between a frame and a tap that is credited to the tap. */
export const INPUT_LAG_MAX_MS = 250;

/** When a tap or release really happened on the chart. The chart only moves once a frame, so on a
 *  stuttering phone a well-timed tap was judged against the previous frame and came out early. */
export function inputTime(chartNow: number, sinceFrameMs: number): number {
  return chartNow + Math.min(INPUT_LAG_MAX_MS, Math.max(0, sinceFrameMs));
}

/** Sound gone this long under a running show means a call or a lost output, not a blink. */
export const SILENCE_PAUSE_MS = 700;

/** True once when audio that had been playing stops without the game asking (an iPhone call leaves
 *  the page visible), so the show can pause instead of sitting frozen. */
export class SilenceWatch {
  private since: number | null = null;
  tick(nowMs: number, audioSeen: boolean, a: AudioReading): boolean {
    if (!audioSeen || a.running || a.held) { this.since = null; return false; }
    if (this.since === null) { this.since = nowMs; return false; }
    if (nowMs - this.since < SILENCE_PAUSE_MS) return false;
    this.since = Number.POSITIVE_INFINITY;
    return true;
  }
}
