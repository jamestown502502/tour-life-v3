// The Day Builds the Show (2026-12-20): every location, bandmate scene and minigame of a city's
// day adds a named piece to tonight's show, and each piece pays off by name on stage.
import { describe, expect, it } from 'vitest';
import { addPiece, trayFor, trayEffects, trayResultLine, pieceForLocation, pieceForScene, pieceForMinigame, pieceLine, type TonightTray } from '../game/tonightTray';

const lisbon = (pieces: TonightTray['pieces'] = []): TonightTray => ({ cityId: 'lisbon', pieces });

describe('pieces', () => {
  it('a location brings people from that place', () => {
    const p = pieceForLocation({ id: 'alfama', crowd: 'The Alfama regulars' });
    expect(p).toEqual({ kind: 'fans', id: 'loc:alfama', label: 'The Alfama regulars' });
  });
  it('a bandmate scene means they have your back', () => {
    expect(pieceForScene('mira')).toEqual({ kind: 'cover', id: 'mate:mira', label: 'Mira has your back', mate: 'mira' });
  });
  it('a minigame pays off whether it went well or not: a different story, never a smaller show', () => {
    const good = pieceForMinigame('Soundcheck', true);
    const rough = pieceForMinigame('Soundcheck', false);
    expect(good.kind).toBe('moment');
    expect(rough.kind).toBe('moment');
    expect(good.label).not.toBe(rough.label);
    expect(good.label).toContain('Soundcheck');
    expect(rough.label).toContain('Soundcheck');
    const size = (e: ReturnType<typeof trayEffects>) => ({ ...e, moments: e.moments.length });
    expect(size(trayEffects(lisbon([good]), 'lisbon'))).toEqual(size(trayEffects(lisbon([rough]), 'lisbon')));
  });
  it('every piece has a short line for the Tonight card', () => {
    // the longest real crowd (29) and minigame title (21, "The Late-Night Budget")
    for (const p of [pieceForLocation({ id: 'a', crowd: 'The vending-alley night shift' }), pieceForScene('phillip'),
      pieceForMinigame('The Late-Night Budget', false)]) {
      expect(pieceLine(p).length).toBeLessThanOrEqual(56);
    }
  });
});

describe('the tray', () => {
  it('fills through the day and never takes the same piece twice', () => {
    let t: TonightTray | undefined;
    t = addPiece(t, 'lisbon', pieceForLocation({ id: 'alfama', crowd: 'The Alfama regulars' }));
    t = addPiece(t, 'lisbon', pieceForLocation({ id: 'alfama', crowd: 'The Alfama regulars' }));
    t = addPiece(t, 'lisbon', pieceForScene('mira'));
    expect(t.pieces.map((p) => p.id)).toEqual(['loc:alfama', 'mate:mira']);
  });
  it('a new city starts an empty tray', () => {
    const t = addPiece(lisbon([pieceForScene('mira')]), 'tokyo', pieceForScene('jun'));
    expect(t).toEqual({ cityId: 'tokyo', pieces: [pieceForScene('jun')] });
  });
  it('is immutable', () => {
    const before = lisbon();
    addPiece(before, 'lisbon', pieceForScene('rowan'));
    expect(before.pieces).toEqual([]);
  });
  it('only counts for its own city, and tolerates a missing or broken tray', () => {
    expect(trayFor(lisbon([pieceForScene('mira')]), 'tokyo')).toEqual([]);
    expect(trayFor(undefined, 'lisbon')).toEqual([]);
    expect(trayFor({ cityId: 'lisbon', pieces: 'nope' } as unknown as TonightTray, 'lisbon')).toEqual([]);
  });
});

describe('what the tray does at the show', () => {
  it('fans warm the crowd, bandmates cover misses by name, minigames give a mid-song moment', () => {
    const t = lisbon([
      pieceForLocation({ id: 'alfama', crowd: 'The Alfama regulars' }),
      pieceForLocation({ id: 'docks', crowd: 'The dockside crowd' }),
      pieceForScene('mira'),
      pieceForScene('jun'),
      pieceForMinigame('Soundcheck', true),
    ]);
    const e = trayEffects(t, 'lisbon');
    expect(e.crowdStart).toBe(8);
    expect(e.covers).toEqual(['mira', 'jun']);
    expect(e.moments).toEqual(['“Soundcheck” went well']);
    expect(e.momentCrowd).toBe(6);
  });
  it('an empty day changes nothing', () => {
    expect(trayEffects(undefined, 'lisbon')).toEqual({ crowdStart: 0, covers: [], moments: [], momentCrowd: 6 });
  });
});

describe('the Results line', () => {
  it('says what the day brought, by name, in one line', () => {
    const line = trayResultLine([pieceForLocation({ id: 'a', crowd: 'x' }), pieceForLocation({ id: 'b', crowd: 'y' }),
      pieceForScene('mira'), pieceForScene('jun'), pieceForMinigame('Soundcheck', true)]);
    expect(line).toBe('Your day: 2 crowds · Mira and Jun covered · a cheer.');
    // the longest possible day: two places, two scenes with the two longest names, two minigames
    const longest = trayResultLine([pieceForLocation({ id: 'a', crowd: 'x' }), pieceForLocation({ id: 'b', crowd: 'y' }),
      pieceForScene('phillip'), pieceForScene('rowan'), pieceForMinigame('A', true), pieceForMinigame('B', false)])!;
    expect(longest.length).toBeLessThanOrEqual(60);
  });
  it('is silent for an empty day', () => {
    expect(trayResultLine([])).toBeNull();
  });
});
