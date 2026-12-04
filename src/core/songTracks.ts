// Backing tracks on demand (2026-12-03, reviewer Q15). Boot used to fetch and decode all eight
// songs at once and keep every one for the whole session: about 565 s of stereo audio, roughly
// 200 MB of decoded float samples, resident next to the painted art. On an older iPhone that is
// the difference between a full tour and Safari reloading the tab. Now a city asks for tonight's
// song when the player arrives (minutes before the show), and the show lets it go when it ends:
// each song plays once per tour (src/game/setlist.ts), so at most a song or two is held at once.
//
// Nothing ever waits on this. A show whose track has not arrived (slow 4G, a failed request)
// plays the procedural bed instead, on the same chart, exactly as before.
import Phaser from 'phaser';
import type { SongDef } from '../../content/schema';
import { assetBaseUrl } from './assets';

export const songTrackKey = (songId: string): string => `song_${songId}`;

const pending = new Set<string>();

/** Starts fetching a song's backing track unless it is cached or already on its way. */
export function requestSongTrack(game: Phaser.Game, song: SongDef): void {
  const key = songTrackKey(song.id);
  if (!song.audioFile || game.cache.audio.has(key) || pending.has(key)) return;
  const owner = game.scene.getScenes(true)[0];
  if (!owner) return;
  pending.add(key);
  // A loader only advances on its owning scene's UPDATE, and the city that asked will stop before
  // long, so it is pumped from the game-wide step instead (gotcha: loader stalls after its scene).
  const loader = new Phaser.Loader.LoaderPlugin(owner);
  const pump = (): void => loader.update();
  game.events.on(Phaser.Core.Events.STEP, pump);
  const done = (): void => { pending.delete(key); game.events.off(Phaser.Core.Events.STEP, pump); };
  loader.once(Phaser.Loader.Events.COMPLETE, done);
  loader.on(Phaser.Loader.Events.FILE_LOAD_ERROR, () => console.warn(`[audio] backing track "${key}" failed: that song plays procedurally`));
  loader.audio(key, `${assetBaseUrl()}audio/${song.audioFile}`);
  loader.start();
}

/** Drops a played song's decoded buffer. A source still fading out keeps its own reference. */
export function releaseSongTrack(game: Phaser.Game, songId: string): void {
  const key = songTrackKey(songId);
  if (game.cache.audio.has(key)) game.cache.audio.remove(key);
}
