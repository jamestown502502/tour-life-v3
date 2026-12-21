// The Day Builds the Show (2026-12-20). Unbeatable's most repeated criticism is the aimless story
// between songs; here the day already had places, bandmates and minigames, but none of it reached
// the stage. Now each one adds a named piece to tonight's tray, and each piece pays off by name:
//
//   - a location you visit brings people from there (content: location.crowd): a warmer crowd
//   - a scene with a bandmate means they have your back: one miss they cover, said by name
//   - a minigame, however it went, becomes a moment the crowd remembers mid-song
//
// A rough minigame gives the same moment under a different name: imperfect play changes the story,
// never the size of the show. Pure rules; the scenes draw and apply them.
import type { BandmateId } from '../../content/schema';
import { BANDMATE_NAME } from './spotlight';

export type PieceKind = 'fans' | 'cover' | 'moment';
export interface TonightPiece { kind: PieceKind; id: string; label: string; mate?: BandmateId }
/** The run's tray, saved with the run. Only the city it was filled in counts. */
export interface TonightTray { cityId: string; pieces: TonightPiece[] }

const FANS_CROWD = 4;
const MOMENT_CROWD = 6;

export function pieceForLocation(loc: { id: string; crowd: string }): TonightPiece {
  return { kind: 'fans', id: `loc:${loc.id}`, label: loc.crowd };
}

export function pieceForScene(mate: BandmateId): TonightPiece {
  return { kind: 'cover', id: `mate:${mate}`, label: `${BANDMATE_NAME[mate]} has your back`, mate };
}

export function pieceForMinigame(title: string, good: boolean): TonightPiece {
  // Quoted: titles are nouns ("The Merch Table") and orders ("Pack the Van") alike.
  return { kind: 'moment', id: `mg:${title}`, label: good ? `“${title}” went well` : `“${title}” became a story` };
}

/** What the piece does, in a few words, for the Tonight card. */
export function pieceLine(p: TonightPiece): string {
  if (p.kind === 'fans') return `${p.label} are coming`;
  if (p.kind === 'cover') return `${p.label}: 1 miss covered`;
  return `${p.label}: a mid-song cheer`;
}

export function trayFor(tray: TonightTray | undefined, cityId: string): TonightPiece[] {
  return tray && tray.cityId === cityId && Array.isArray(tray.pieces) ? tray.pieces : [];
}

export function addPiece(tray: TonightTray | undefined, cityId: string, piece: TonightPiece): TonightTray {
  const pieces = trayFor(tray, cityId);
  if (pieces.some((p) => p.id === piece.id)) return { cityId, pieces: [...pieces] };
  return { cityId, pieces: [...pieces, piece] };
}

export interface TrayEffects { crowdStart: number; covers: BandmateId[]; moments: string[]; momentCrowd: number }

export function trayEffects(tray: TonightTray | undefined, cityId: string): TrayEffects {
  const pieces = trayFor(tray, cityId);
  return {
    crowdStart: pieces.filter((p) => p.kind === 'fans').length * FANS_CROWD,
    covers: pieces.filter((p) => p.kind === 'cover' && p.mate).map((p) => p.mate!),
    moments: pieces.filter((p) => p.kind === 'moment').map((p) => p.label),
    momentCrowd: MOMENT_CROWD,
  };
}

/** The day, said back on the Results screen in one line (the panel spaces lines 34 px apart, so it
 *  must not wrap: 60 characters at most); null when nothing came from it. */
export function trayResultLine(pieces: TonightPiece[]): string | null {
  const fans = pieces.filter((p) => p.kind === 'fans').length;
  const mates = pieces.filter((p) => p.kind === 'cover' && p.mate).map((p) => BANDMATE_NAME[p.mate!]);
  const moments = pieces.filter((p) => p.kind === 'moment').length;
  const parts: string[] = [];
  if (fans) parts.push(fans === 1 ? 'a crowd' : `${fans} crowds`);
  if (mates.length) parts.push(`${mates.length > 1 ? `${mates.slice(0, -1).join(', ')} and ${mates[mates.length - 1]}` : mates[0]} covered`);
  if (moments) parts.push(moments === 1 ? 'a cheer' : `${moments} cheers`);
  return parts.length ? `Your day: ${parts.join(' · ')}.` : null;
}
