// Reviewer questions, 2026-12-03: the pure-logic answers. Each block names its question.
import { describe, expect, it } from 'vitest';
import { explainEnding, endingCandidates, generateEnding, nearlyChange } from '../game/endings';
import { freshRun, freshMeta, freshAccessibility, type RunState } from '../core/state';
import { makeRng, dailySeed } from '../core/rng';
import { buildPerformanceResult, effectiveWindows } from '../game/rhythm';
import { bandPerks } from '../game/showcraft';
import { RHYTHM_LEAD_MS } from '../const';
import { cleanBandName, BAND_NAME_MAX } from '../game/bandName';
import { poolHistory, drawScenePoolFlags, SHARED_SEED_FLAG } from '../game/scenePool';
import { generateRoute } from '../game/route';
import { CITIES, getCity } from '../game/content';
import { resumeTarget } from '../game/resume';
import { recallCandidates, RECALL } from '../game/craft';
import { DEFAULT_LEDGER, bestPrice, resolvePricing, exchangeCalcQuestion } from '../game/ledger';
import { readingMs, READ_MS_MAX } from '../game/juiceRules';
import type { MiniGameType } from '../../content/schema';

const CITY_IDS = CITIES.map((c) => c.id);

// ---- Q13: "Why this ending" across all six endings, short and full tours ----------------------
function applyChange(s: RunState, lever: string, d: number): RunState {
  const bump = (o: Record<string, number>) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, v + d]));
  if (lever === 'rel') return { ...s, relationships: bump(s.relationships) as RunState['relationships'] };
  if (lever === 'love') return { ...s, localLove: bump(s.localLove) };
  return { ...s, stats: { ...s.stats, [lever]: (s.stats as Record<string, number>)[lever] + d } };
}
function randomState(seed: string, stops: number): RunState {
  const r = makeRng(seed);
  const s = freshRun(seed, freshMeta(), freshAccessibility());
  const n = () => Math.round(r.next() * 100);
  s.stats = { energy: n(), harmony: n(), inspiration: n(), funds: Math.round(r.next() * 1200) };
  s.relationships = { mira: n(), phillip: n(), jun: n(), rowan: n() };
  s.localLove = Object.fromEntries(CITY_IDS.slice(0, stops).map((id) => [id, n()]));
  return s;
}

describe('Q13: why this ending, and the change that would have tipped it', () => {
  for (const stops of [2, 4]) {
    it(`${stops}-stop tours: all six endings occur, and every "Almost" tip really tips it`, () => {
      const winners = new Set<string>();
      let checked = 0, noSingleLever = 0;
      for (let i = 0; i < 800; i++) {
        const s = randomState(`end-${stops}-${i}`, stops);
        const e = explainEnding(s);
        const c = endingCandidates(s);
        winners.add(c[0].id);
        expect(e.label).toBe(generateEnding(s).label);
        expect(e.runnerUp).toBe(c[1].label);
        expect(e.nearly).toMatch(new RegExp(`^Almost ${c[1].label}: `));
        expect(e.reasons[0]).not.toBe('');
        expect(e.nearly).not.toMatch(/NaN|undefined|Infinity/);
        const ch = nearlyChange(s, c[1].id);
        if (!ch) { noSingleLever++; expect(e.nearly).toContain('a different tour'); continue; }
        // Apply exactly what the sentence says (its rounded amount) and recompute the ending.
        const after = endingCandidates(applyChange(s, ch.lever, ch.delta))[0].id;
        expect(after, `${JSON.stringify(s.stats)} -> ${e.nearly}`).toBe(c[1].id);
        expect(e.nearly).toContain(`about ${ch.lever === 'funds' ? '$' : ''}${Math.abs(ch.delta)}`);
        checked++;
      }
      expect([...winners].sort()).toEqual(['beloved_small_tour', 'breakout_circuit', 'found_family_tour', 'live_album', 'next_chapter', 'quiet_ending']);
      expect(checked).toBeGreaterThan(760);
      expect(noSingleLever).toBeLessThan(40);
    });
  }

  it('the reported bug: Live Album over Next Chapter used to say "more Inspiration", which raises both', () => {
    const s = freshRun('la-nc', freshMeta(), freshAccessibility());
    s.stats = { energy: 50, harmony: 80, inspiration: 90, funds: 600 };
    s.relationships = { mira: 10, phillip: 10, jun: 10, rowan: 10 };
    s.localLove = { lisbon: 20, tokyo: 20 };
    const c = endingCandidates(s);
    expect([c[0].id, c[1].id]).toEqual(['live_album', 'next_chapter']);
    const e = explainEnding(s);
    expect(e.nearly).not.toMatch(/Inspiration/);
    expect(e.nearly).toMatch(/van fund|Harmony/);
  });
});

// ---- Q4: a 0% show ------------------------------------------------------------------------------
describe('Q4: an all-miss or empty show never produces NaN', () => {
  const ctx = { cityId: 'lisbon', songId: 'x', audienceMood: 0 } as Parameters<typeof buildPerformanceResult>[2];
  it('all misses: ratio 0, grade miss, crowd 0, counts add up', () => {
    const r = buildPerformanceResult(Array(40).fill('miss'), [], ctx);
    expect(r.ratio).toBe(0);
    expect(r.grade).toBe('miss');
    expect(r.crowdConnection).toBe(0);
    expect(r.judgementCounts.miss).toBe(40);
    for (const v of [r.ratio, r.timingScore, r.crowdConnection]) expect(Number.isFinite(v)).toBe(true);
  });
  it('no notes at all: still finite', () => {
    const r = buildPerformanceResult([], [], ctx);
    expect(r.ratio).toBe(0);
    expect(Number.isFinite(r.crowdConnection)).toBe(true);
  });
});

// ---- Q10: perks never turn a hit into a miss, and windows stay ordered -------------------------
describe('Q10: perk-widened windows stay inside the note\'s life on screen', () => {
  it('every mode, wiggle room on or off, Phillip close: ok window < the auto-miss cutoff (0.3 x lead)', () => {
    const k = bandPerks({ mira: 100, phillip: 100, jun: 100, rowan: 100 }).windowScale;
    for (const mode of ['relaxed', 'standard', 'expert'] as const) {
      for (const wiggle of [false, true]) {
        const w = effectiveWindows(mode, wiggle);
        expect(w.perfect).toBeLessThan(w.good);
        expect(w.good).toBeLessThan(w.ok);
        expect(w.ok * k, `${mode} wiggle=${wiggle}`).toBeLessThan(0.3 * RHYTHM_LEAD_MS[mode]);
      }
    }
  });
});

// ---- Q11: band names ------------------------------------------------------------------------------
describe('Q11: band names are kept safe and short', () => {
  it('45 characters are cut to the limit', () => {
    expect(Array.from(cleanBandName('x'.repeat(45))).length).toBe(BAND_NAME_MAX);
  });
  it('emoji are counted whole and never split', () => {
    const name = cleanBandName('🎸'.repeat(40));
    expect(Array.from(name).length).toBe(BAND_NAME_MAX);
    expect(name).toBe('🎸'.repeat(BAND_NAME_MAX));
  });
  it('line breaks and control characters go; <>&" stay as typed (drawn as text, never parsed)', () => {
    expect(cleanBandName('  The\nVan\t\u0007Gang  ')).toBe('The Van Gang');
    expect(cleanBandName('<b>Tom & "Jerry"</b>')).toBe('<b>Tom & "Jerry"</b>');
  });
});

// ---- Q12: Today's Tour is the same tour for everyone --------------------------------------------
describe('Q12: shared seeds give identical tours regardless of player history', () => {
  const drawFor = (seed: string, flags: string[], seen: string[]) => {
    const route = generateRoute(makeRng(`${seed}:route`), CITIES);
    const pools = route.stops.map((st) => drawScenePoolFlags(makeRng(`${seed}:${st.cityId}:pool`), getCity(st.cityId), poolHistory(flags, seen)));
    return { route, pools };
  };
  it('a fresh player and a veteran draw the same route and the same scenes on the daily seed', () => {
    const seed = dailySeed(new Date('2026-12-03T12:00:00Z'));
    expect(dailySeed(new Date('2026-12-03T01:00:00Z'))).toBe(seed);
    const allScenes = CITIES.flatMap((c) => c.relationshipScenePool.map((e) => e.id));
    const fresh = drawFor(seed, [SHARED_SEED_FLAG], []);
    const veteran = drawFor(seed, [SHARED_SEED_FLAG], allScenes.slice(0, 12));
    expect(veteran).toEqual(fresh);
  });
  it('the bug it fixes: without the flag, history changed the scenes on the same seed', () => {
    const seed = 'same-seed';
    const allScenes = CITIES.flatMap((c) => c.relationshipScenePool.map((e) => e.id));
    expect(drawFor(seed, [], allScenes.slice(0, 12)).pools).not.toEqual(drawFor(seed, [], []).pools);
  });
});

// ---- Q16: resume during the intro ---------------------------------------------------------------
describe('Q16: a tab closed during the intro resumes the intro, not the route', () => {
  it('routePlan with an unanswered split or shotgun resumes at Opening', () => {
    expect(resumeTarget({ screen: 'routePlan' }, []).key).toBe('Opening');
    expect(resumeTarget({ screen: 'routePlan' }, ['split_equal']).key).toBe('Opening');
    expect(resumeTarget({ screen: 'routePlan' }, ['split_equal', 'shotgun_jun']).key).toBe('RoutePlan');
  });
});

// ---- Q14: recall only asks about games actually played ------------------------------------------
describe('Q14: the drive quiz only asks about a minigame you played somewhere else', () => {
  it('every candidate was played, in another city, and not already asked', () => {
    const types = [...new Set(RECALL.map((r) => r.type))];
    for (let i = 0; i < 500; i++) {
      const r = makeRng(`recall-${i}`);
      const played = Array.from({ length: Math.floor(r.next() * 5) }, () => ({
        type: types[Math.floor(r.next() * types.length)] as MiniGameType,
        cityId: CITY_IDS[Math.floor(r.next() * CITY_IDS.length)],
      }));
      const to = CITY_IDS[Math.floor(r.next() * CITY_IDS.length)];
      const asked = new Set(types.filter(() => r.next() < 0.3).map((t) => `recall_${t}`));
      for (const q of recallCandidates(played, to, (f) => asked.has(f))) {
        expect(played.some((p) => p.type === q.type && p.cityId !== to)).toBe(true);
        expect(asked.has(`recall_${q.type}`)).toBe(false);
      }
    }
    expect(recallCandidates([], 'lisbon', () => false)).toEqual([]);
  });
});

// ---- Q8: money minigames use whole numbers and the best answer is reachable ---------------------
describe('Q8: money minigames', () => {
  const pricingDefs = [DEFAULT_LEDGER.pricing, ...CITIES.flatMap((c) => (c.minigames ?? []).filter((m) => m.type === 'pricing').map((m) => ({ ...DEFAULT_LEDGER.pricing, ...(m.ledger ?? {}) })))] as { unitCost: number; stock: number; minPrice: number; maxPrice: number }[];
  it('the merch stepper (start at the middle, steps of $2, clamped) can reach a top-tier price', () => {
    for (const d of pricingDefs) {
      const start = Math.round((d.minPrice + d.maxPrice) / 2);
      const reachable = new Set<number>([d.minPrice, d.maxPrice]);
      for (let p = start; p >= d.minPrice; p -= 2) reachable.add(p);
      for (let p = start; p <= d.maxPrice; p += 2) reachable.add(p);
      const tiers = [...reachable].map((p) => resolvePricing(d, p).tier);
      expect(tiers, JSON.stringify(d)).toContain('perfect');
      expect(Number.isInteger(bestPrice(d).price)).toBe(true);
    }
  });
  it('exchange answers are whole numbers and never duplicated', () => {
    const rateSets = [DEFAULT_LEDGER.exchange.rates, ...CITIES.flatMap((c) => (c.minigames ?? []).filter((m) => m.type === 'exchange').map((m) => (m.ledger as { rates?: typeof DEFAULT_LEDGER.exchange.rates } | undefined)?.rates ?? DEFAULT_LEDGER.exchange.rates))];
    for (const rates of rateSets) {
      const q = exchangeCalcQuestion(rates);
      for (const v of q.options) expect(Number.isInteger(v)).toBe(true);
      expect(new Set(q.options).size).toBe(q.options.length);
      expect(q.options).toContain(q.answer);
    }
  });
});

// ---- Q18: explanations stay up long enough to read ------------------------------------------------
describe('Q18: explanation timing follows the text', () => {
  it('never shorter than the old fixed delay, longer for longer text, capped', () => {
    expect(readingMs('Yes.', 2100)).toBe(2100);
    const long = 'That was a perfect fifth - the first two notes of the Star Wars theme, which every bass player in the room already hums under their breath at soundcheck.';
    expect(readingMs(long, 2100)).toBeGreaterThan(2100);
    expect(readingMs(long, 2100)).toBeGreaterThanOrEqual(1200 + long.split(/\s+/).length * 200);
    expect(readingMs('word '.repeat(500), 2100)).toBe(READ_MS_MAX);
  });
});
