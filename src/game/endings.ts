import type { RunState } from '../core/state';

export interface EndingResult {
  id: string;
  label: string;
  tags: string[];
}

interface Candidate {
  id: string;
  label: string;
  score: number;
  tags: string[];
}

function average(values: number[]): number {
  if (values.length === 0) return 50;
  return values.reduce((a, b) => a + b, 0) / values.length;
}

/** Deterministic given the run's tracked stats — every distinct combination of stats/route/
 *  relationships can land a different ending, but the same final state always yields the same
 *  one (PRD §15.4.8: harmony, funds, localLove avg, route, key choices all feed in). */
/** Every ending's score for this run, best first (generateEnding picks the first). */
export function endingCandidates(state: RunState): Candidate[] {
  const avgLocalLove = average(Object.values(state.localLove));
  const avgRelationship = average(Object.values(state.relationships));
  const { harmony, funds, inspiration } = state.stats;

  const candidates: Candidate[] = [
    { id: 'found_family_tour', label: 'Found Family Tour', score: avgRelationship + harmony, tags: ['Tender', 'Community-Minded'] },
    { id: 'breakout_circuit', label: 'Breakout Circuit', score: funds / 10 + avgLocalLove, tags: ['Electric', 'Ambitious'] },
    { id: 'live_album', label: 'Live Album', score: inspiration + harmony * 0.5, tags: ['Electric', 'Ambitious'] },
    { id: 'beloved_small_tour', label: 'Beloved Small Tour', score: avgLocalLove + harmony * 0.5, tags: ['Tender', 'Community-Minded'] },
    { id: 'next_chapter', label: 'Next Chapter', score: inspiration + funds / 20, tags: ['Restless', 'Ambitious'] },
    { id: 'quiet_ending', label: 'Quiet Ending', score: (100 - harmony) + (100 - avgRelationship), tags: ['Weathered', 'Tender'] },
  ];
  return candidates.sort((a, b) => b.score - a.score);
}

export function generateEnding(state: RunState): EndingResult {
  const avgRelationship = average(Object.values(state.relationships));
  const candidates = endingCandidates(state);
  const winner = candidates[0];

  const extraTags: string[] = [];
  if (state.route.length >= 6) extraTags.push('Ambitious');
  if (avgRelationship > 50 && !winner.tags.includes('Community-Minded')) extraTags.push('Community-Minded');

  const tags = Array.from(new Set([...winner.tags, ...extraTags])).slice(0, 4);
  return { id: winner.id, label: winner.label, tags };
}

/** Why THIS ending (2026-10-07): the numbers that chose it, in the player's terms, and what came
 *  closest with the one change that would have tipped it. An ending you cannot trace back to your
 *  own choices reads as random. */
export interface EndingExplanation { label: string; reasons: string[]; runnerUp: string; nearly: string; }

export function explainEnding(state: RunState): EndingExplanation {
  const c = endingCandidates(state);
  const win = c[0], next = c[1];
  const R = Math.round(average(Object.values(state.relationships)));
  const L = Math.round(average(Object.values(state.localLove)));
  const { harmony: H, funds: F, inspiration: I } = state.stats;
  const why: Record<string, string> = {
    found_family_tour: `Your bandmates ended at ${R} with you on average, and Harmony finished at ${Math.round(H)}. You looked after each other.`,
    breakout_circuit: `You brought $${Math.round(F)} home and the towns ended at ${L} love for you on average. You built an audience and a bank account.`,
    live_album: `Inspiration finished at ${Math.round(I)}, with Harmony at ${Math.round(H)}. The music itself was the story of this tour.`,
    beloved_small_tour: `The towns ended at ${L} love for you on average, with Harmony at ${Math.round(H)}. Small rooms that remembered you.`,
    next_chapter: `Inspiration at ${Math.round(I)} and $${Math.round(F)} saved point past this tour, to what comes next.`,
    quiet_ending: `Harmony fell to ${Math.round(H)} and the band ended at ${R} with you on average. The tour cost more than it gave.`,
  };
  return {
    label: win.label,
    reasons: [why[win.id] ?? ''],
    runnerUp: next.label,
    nearly: `Almost ${next.label}: ${nearlyTip(state, next.id)} would have tipped it.`,
  };
}

// ---- "Almost X": the one change that really tips it (reviewer Q13, 2026-12-03) ----------------
// The tip used to name the runner-up's own stat and the raw score gap. Two endings share a stat in
// three pairs (Live Album / Next Chapter both rise with Inspiration; Breakout Circuit / Beloved
// Small Tour both rise with town love; Found Family / Quiet Ending both move with Harmony and
// closeness), and there the named change raised the winner just as much: "about 6 more
// Inspiration" could never turn a Live Album into a Next Chapter. Now each lever's effect on every
// score is known, the tip uses only a lever that moves the runner-up past the winner, and the amount
// is checked by recomputing the endings.

type Lever = 'rel' | 'love' | 'harmony' | 'inspiration' | 'funds';
/** Each score's weight on each lever (endingCandidates' formulas). */
const WEIGHTS: Record<string, Partial<Record<Lever, number>>> = {
  found_family_tour: { rel: 1, harmony: 1 },
  breakout_circuit: { funds: 0.1, love: 1 },
  live_album: { inspiration: 1, harmony: 0.5 },
  beloved_small_tour: { love: 1, harmony: 0.5 },
  next_chapter: { inspiration: 1, funds: 0.05 },
  quiet_ending: { harmony: -1, rel: -1 },
};
const LEVERS: Lever[] = ['rel', 'love', 'harmony', 'inspiration', 'funds'];

function shifted(state: RunState, lever: Lever, d: number): RunState {
  const bump = (o: Record<string, number>) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, v + d]));
  if (lever === 'rel') return { ...state, relationships: bump(state.relationships) as RunState['relationships'] };
  if (lever === 'love') return { ...state, localLove: bump(state.localLove) };
  return { ...state, stats: { ...state.stats, [lever]: state.stats[lever] + d } };
}

function tipLine(lever: Lever, d: number): string {
  const more = d > 0 ? 'more' : 'less';
  const n = Math.abs(d);
  switch (lever) {
    case 'rel': return `about ${n} ${more} closeness with the band, on average`;
    case 'love': return `about ${n} ${more} love from the towns`;
    case 'harmony': return `about ${n} ${more} Harmony`;
    case 'inspiration': return `about ${n} ${more} Inspiration`;
    case 'funds': return d > 0 ? `about $${n} more in the van fund` : `about $${n} less in the van fund`;
  }
}

/** The smallest single-lever change (in that lever's own units) that makes `targetId` the ending. */
export function nearlyChange(state: RunState, targetId: string): { lever: Lever; delta: number } | null {
  const winId = endingCandidates(state)[0].id;
  let best: { lever: Lever; delta: number; cost: number } | null = null;
  for (const lever of LEVERS) {
    const rate = (WEIGHTS[targetId]?.[lever] ?? 0) - (WEIGHTS[winId]?.[lever] ?? 0);
    if (rate === 0) continue;
    const step = lever === 'funds' ? 10 : 1;
    const dir = rate > 0 ? 1 : -1;
    // Start from the linear estimate and walk on until the recomputed ending really is the target.
    const scores = Object.fromEntries(endingCandidates(state).map((c) => [c.id, c.score]));
    let n = Math.max(1, Math.ceil((scores[winId] - scores[targetId]) / Math.abs(rate) / step));
    for (let tries = 0; tries < 400; tries++, n++) {
      const after = endingCandidates(shifted(state, lever, dir * n * step))[0].id;
      if (after === targetId) {
        const cost = (n * step) * (lever === 'funds' ? 0.1 : 1);   // $10 counts like 1 point
        if (!best || cost < best.cost) best = { lever, delta: dir * n * step, cost };
        break;
      }
    }
  }
  return best ? { lever: best.lever, delta: best.delta } : null;
}

function nearlyTip(state: RunState, targetId: string): string {
  const c = nearlyChange(state, targetId);
  return c ? tipLine(c.lever, c.delta) : 'a different tour';
}
