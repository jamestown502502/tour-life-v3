// From Van to Main Stage (2026-12-23, src/game/fame.ts): fans last across tours and only go up, the
// stage grows with them, and the garage never touches an ending or a score.
import { describe, it, expect } from 'vitest';
import {
  GARAGE, STAGES, TOUR_FANS, TOUR_FUND, bankTour, buyGear, canBuy, fansForShow, fansOf, fundLeft, garageOpen,
  hasGear, noteShow, stageFor, stageProgress, startEnergy,
} from '../game/fame';
import { completeRun, mergeMeta } from '../game/meta';
import { freshAccessibility, freshMeta, freshRun, type MetaProgress } from '../core/state';
import { generateEnding } from '../game/endings';
import { buildPerformanceResult, type LetterGrade } from '../game/rhythm';

const LETTERS: LetterGrade[] = ['S', 'A', 'B', 'C', 'D', 'E'];
const entry = { seed: 's', bandName: 'b', endingId: 'live_album', tags: [], completedAt: 0, route: [] };

describe('fans', () => {
  it('every show adds some: more for a better one, still some for the worst', () => {
    for (const s of STAGES) for (const crowd of [0, 40, 100]) {
      const got = LETTERS.map((l) => fansForShow({ letter: l, crowd }, { ...freshMeta(), fans: s.fans }));
      expect(Math.min(...got)).toBeGreaterThan(0);
      expect([...got].sort((a, b) => b - a)).toEqual(got);
    }
  });
  it('a typical first tour reaches the Club partway through, not on the first night', () => {
    let meta: MetaProgress = freshMeta();
    const stages: string[] = [];
    for (let i = 0; i < 6; i++) { meta = noteShow(meta, { letter: 'B', crowd: 55 }).meta; stages.push(stageFor(fansOf(meta)).id); }
    expect(stages[1]).toBe('bar');
    expect(stages[4]).toBe('club');
    expect(stages[5]).not.toBe('theater');
  });
  it('the main stage takes several tours', () => {
    let meta: MetaProgress = freshMeta(), shows = 0;
    while (stageFor(fansOf(meta)).id !== 'festival') { meta = noteShow(meta, { letter: 'B', crowd: 60 }).meta; shows++; }
    expect(shows).toBeGreaterThan(14);
    expect(shows).toBeLessThan(35);
  });
  it('says when a show opened a new stage, once', () => {
    const r = noteShow({ ...freshMeta(), fans: 290 }, { letter: 'B', crowd: 60 });
    expect(r.opened?.id).toBe('club');
    expect(r.before + r.gained).toBe(r.after);
    expect(noteShow(r.meta, { letter: 'B', crowd: 60 }).opened).toBeNull();
  });
  it('players who already finished tours are credited, before and after their next one', () => {
    const old = { ...freshMeta(), completedRuns: 2 };
    expect(fansOf(old)).toBe(2 * TOUR_FANS);
    expect(fundLeft(old)).toBe(2 * TOUR_FUND);
    const next = completeRun(bankTour(old, 430), entry);
    expect(fansOf(next)).toBe(2 * TOUR_FANS);   // not credited again for the tour just finished
    expect(fundLeft(next)).toBe(2 * TOUR_FUND + 430);
  });
  it('merging two copies never loses fans, money or gear', () => {
    const a = { ...freshMeta(), completedRuns: 1, fans: 900, fundBanked: 500, gear: ['paint' as const] };
    const b = { ...freshMeta(), completedRuns: 2, fans: 700, fundBanked: 900, gear: ['monitors' as const] };
    for (const m of [mergeMeta(a, b), mergeMeta(b, a)]) {
      expect(m.fans).toBe(900);
      expect(m.fundBanked).toBe(900);
      expect([...m.gear!].sort()).toEqual(['monitors', 'paint']);
      expect(fundLeft(m)).toBeGreaterThanOrEqual(0);
    }
    const fresh = mergeMeta(freshMeta(), { ...freshMeta(), completedRuns: 3 });
    expect(fansOf(fresh)).toBe(3 * TOUR_FANS);
  });
  it('progress to the next stage runs 0 to 1, and the last stage has none after it', () => {
    expect(stageProgress(0)).toMatchObject({ share: 0, toGo: 300 });
    expect(stageProgress(750).share).toBeCloseTo(0.5);
    expect(stageProgress(9000)).toMatchObject({ next: null, share: 1, toGo: 0 });
  });
});

describe('the garage', () => {
  it('opens after the first finished tour and sells six things once each', () => {
    expect(garageOpen(freshMeta())).toBe(false);
    let m: MetaProgress = { ...freshMeta(), completedRuns: 1, fans: 600, fundBanked: 9999 };
    expect(garageOpen(m)).toBe(true);
    expect(GARAGE).toHaveLength(6);
    for (const g of GARAGE) { const left = fundLeft(m); m = buyGear(m, g.id); expect(fundLeft(m)).toBe(left - g.cost); }
    expect(buyGear(m, 'paint')).toBe(m);
    expect(canBuy({ ...m, gear: [], fundBanked: 10 }, 'paint')).toBe(false);
  });
  it('one tour pays for at least one thing, and not for everything', () => {
    expect(Math.min(...GARAGE.map((g) => g.cost))).toBeLessThanOrEqual(350);
    expect(GARAGE.reduce((n, g) => n + g.cost, 0)).toBeGreaterThan(3 * TOUR_FUND);
  });
  it('gear only ever adds fans', () => {
    const bare = { ...freshMeta(), fans: 0 };
    for (const g of GARAGE) for (const letter of LETTERS) for (const crowd of [0, 50, 100])
      expect(fansForShow({ letter, crowd }, { ...bare, gear: [g.id] })).toBeGreaterThanOrEqual(fansForShow({ letter, crowd }, bare));
    expect(hasGear(bare, 'paint')).toBe(false);
  });
  it('bunks start a tour rested; a shared seed starts the same for everyone', () => {
    const m: MetaProgress = { ...freshMeta(), gear: ['bunks'] };
    expect(startEnergy(m, false)).toBe(10);
    expect(startEnergy(m, true)).toBe(0);
    expect(startEnergy(freshMeta(), false)).toBe(0);
  });
});

describe('what it must never change', () => {
  const rich: MetaProgress = { ...freshMeta(), fans: 5000, fundBanked: 9000, gear: GARAGE.map((g) => g.id) };
  it('the same tour gives the same ending with every stage and every piece of gear', () => {
    for (const funds of [0, 300, 900]) for (const harmony of [20, 60, 95]) for (const inspiration of [20, 60, 95]) {
      const run = (meta: MetaProgress, energy: number) => {
        const r = freshRun('fame', meta, freshAccessibility());
        r.stats = { energy, harmony, inspiration, funds };
        r.route = [{ cityId: 'lisbon', visited: true } as (typeof r.route)[number]];
        return generateEnding(r);
      };
      expect(run(rich, 80)).toEqual(run(freshMeta(), 70));
    }
  });
  it('energy, the one stat gear can move, does not reach the show result', () => {
    const ctx = { cityId: 'lisbon', songId: 'x', arrangement: {} as never, bandHarmony: 60, audienceMood: 60, storyFlags: [] };
    expect(buildPerformanceResult(['perfect', 'good', 'miss'], [], { ...ctx, energy: 80 })).toEqual(buildPerformanceResult(['perfect', 'good', 'miss'], [], { ...ctx, energy: 70 }));
  });
  it('banking a tour leaves the tour itself alone', () => {
    const r = freshRun('fame', freshMeta(), freshAccessibility());
    const before = JSON.stringify(r);
    bankTour(r.meta, r.stats.funds);
    expect(JSON.stringify(r)).toBe(before);
  });
});
