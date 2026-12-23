// From Van to Main Stage (2026-12-23). Fans last across every tour and only go up; the stage grows
// with them; the van fund left at the end of a tour is banked and spent in the garage between tours.
//
// Pure rules. Three things here must never change, and src/tests/fame.test.ts holds them: a tour's
// ending, a rhythm score, and the timing of a note. So gear pays in fans, Energy (which neither an
// ending nor a show result reads) and banked money, never in the stats an ending is made of.
import type { MetaProgress } from '../core/state';
import type { LetterGrade } from './rhythm';

export type StageId = 'bar' | 'club' | 'theater' | 'festival';
export interface StageTier {
  id: StageId; name: string; fans: number;
  /** A bigger room wins more people over in one night. */
  reach: number;
  /** What it looks like, for the line under the bar. */
  look: string;
}
export const STAGES: StageTier[] = [
  { id: 'bar', name: 'Bar', fans: 0, reach: 1, look: 'A small room and two lights.' },
  { id: 'club', name: 'Club', fans: 300, reach: 1.4, look: 'A fuller room and a proper light rig.' },
  { id: 'theater', name: 'Theater', fans: 1200, reach: 2.2, look: 'A balcony, and your name behind you.' },
  { id: 'festival', name: 'Festival', fans: 4000, reach: 3.5, look: 'The main stage, and a crowd to the horizon.' },
];

export type GearId = 'speakers' | 'drums' | 'monitors' | 'paint' | 'bunks' | 'trailer';
export interface Gear { id: GearId; name: string; cost: number; kind: 'hear' | 'see'; what: string; perk: string }
export const GARAGE: Gear[] = [
  { id: 'speakers', name: 'Better speakers', cost: 400, kind: 'hear', what: 'Perfect notes land with a low thump.', perk: '10% more fans from every show' },
  { id: 'drums', name: 'New drum kit', cost: 450, kind: 'hear', what: 'Good and Perfect notes crack like a snare.', perk: '15 more fans for an S or an A' },
  { id: 'monitors', name: 'In-ear monitors', cost: 300, kind: 'hear', what: 'A soft bell marks each new part of the song.', perk: '15 more fans on a rough night' },
  { id: 'paint', name: 'Paint job', cost: 250, kind: 'see', what: 'The van gets a stripe of its own.', perk: '8 more fans from every show' },
  { id: 'bunks', name: 'String lights and bunks', cost: 350, kind: 'see', what: 'Lights along the bus ceiling.', perk: 'Start each tour with 10 more Energy' },
  { id: 'trailer', name: 'A trailer', cost: 600, kind: 'see', what: 'Room for the merch, behind the van.', perk: '$60 more banked after every tour' },
];

/** Tours finished before this existed are credited with these, once (see fansOf and fundBankedOf). */
export const TOUR_FANS = 600;
export const TOUR_FUND = 500;

export const fansOf = (m: MetaProgress): number => m.fans ?? m.completedRuns * TOUR_FANS;
const fundBankedOf = (m: MetaProgress): number => m.fundBanked ?? m.completedRuns * TOUR_FUND;
export const hasGear = (m: MetaProgress, id: GearId): boolean => !!m.gear?.includes(id);

export function stageFor(fans: number): StageTier {
  return [...STAGES].reverse().find((s) => fans >= s.fans) ?? STAGES[0];
}

export function stageProgress(fans: number): { stage: StageTier; next: StageTier | null; share: number; toGo: number } {
  const stage = stageFor(fans), next = STAGES[STAGES.indexOf(stage) + 1] ?? null;
  if (!next) return { stage, next, share: 1, toGo: 0 };
  return { stage, next, share: (fans - stage.fans) / (next.fans - stage.fans), toGo: next.fans - fans };
}

const GRADE_FANS: Record<LetterGrade, number> = { S: 40, A: 25, B: 15, C: 5, D: 0, E: 0 };

/** Fans won by one show. `crowd` is the show's 0-100 crowd connection. Never below 1. */
export function fansForShow(show: { letter: LetterGrade; crowd: number }, m: MetaProgress): number {
  const crowd = Math.max(0, Math.min(100, show.crowd));
  const top = show.letter === 'S' || show.letter === 'A';
  let fans = (35 + crowd * 0.5 + GRADE_FANS[show.letter]) * stageFor(fansOf(m)).reach;
  if (hasGear(m, 'speakers')) fans *= 1.1;
  // The rough-night bonus stops short of what the next grade up earns, so a better show always pays more.
  if (hasGear(m, 'drums') && top) fans += 15;
  if (hasGear(m, 'monitors') && !top && show.letter !== 'B') fans += 15;
  if (hasGear(m, 'paint')) fans += 8;
  return Math.max(1, Math.round(fans));
}

export interface ShowFans { before: number; gained: number; after: number; opened: StageTier | null }

export function noteShow(m: MetaProgress, show: { letter: LetterGrade; crowd: number }): ShowFans & { meta: MetaProgress } {
  const before = fansOf(m), gained = fansForShow(show, m), after = before + gained;
  const now = stageFor(after);
  return { before, gained, after, opened: now === stageFor(before) ? null : now, meta: { ...m, fans: after } };
}

/** The end of a tour: what is left in the van fund is banked. Call it BEFORE completeRun(), so an
 *  older profile is credited for the tours it had already finished and not for this one as well. */
export function bankTour(m: MetaProgress, fundsLeft: number): MetaProgress {
  const take = Math.max(0, Math.round(fundsLeft)) + (hasGear(m, 'trailer') ? 60 : 0);
  return { ...m, fans: fansOf(m), fundBanked: fundBankedOf(m) + take };
}

/** The bank only ever counts up and the gear list only ever grows; what is left is worked out from
 *  the two, so merging two copies of a profile cannot invent money or lose a purchase. */
export function fundLeft(m: MetaProgress): number {
  const spent = GARAGE.reduce((n, g) => n + (hasGear(m, g.id) ? g.cost : 0), 0);
  return Math.max(0, fundBankedOf(m) - spent);
}

export const garageOpen = (m: MetaProgress): boolean => m.completedRuns > 0;

export function canBuy(m: MetaProgress, id: GearId): boolean {
  const g = GARAGE.find((x) => x.id === id);
  return !!g && garageOpen(m) && !hasGear(m, id) && fundLeft(m) >= g.cost;
}

export function buyGear(m: MetaProgress, id: GearId): MetaProgress {
  if (!canBuy(m, id)) return m;
  return { ...m, fundBanked: fundBankedOf(m), gear: [...(m.gear ?? []), id] };
}

/** Extra Energy at the start of a tour. A shared seed (Today's Tour, a typed seed) starts the same
 *  for everyone who plays it. */
export const startEnergy = (m: MetaProgress, shared: boolean): number => (!shared && hasGear(m, 'bunks') ? 10 : 0);

/** mergeMeta's half of this: the higher count, the bigger bank, and everything either side bought. */
export function mergeFame(a: MetaProgress, b: MetaProgress): Pick<MetaProgress, 'fans' | 'fundBanked' | 'gear'> {
  const gear = [...new Set([...(a.gear ?? []), ...(b.gear ?? [])])];
  return {
    ...(a.fans !== undefined || b.fans !== undefined ? { fans: Math.max(fansOf(a), fansOf(b)) } : {}),
    ...(a.fundBanked !== undefined || b.fundBanked !== undefined ? { fundBanked: Math.max(fundBankedOf(a), fundBankedOf(b)) } : {}),
    ...(gear.length ? { gear } : {}),
  };
}
