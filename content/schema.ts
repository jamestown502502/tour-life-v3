// Content types + runtime validation. Every content JSON file is checked against this at load
// (dev assert + console warning) before it touches state. No external JSON-schema library —
// content is small and hand-authored, so a structural check here is sufficient.

export type BandmateId = 'mira' | 'phillip' | 'jun' | 'rowan';
export const BANDMATE_IDS: BandmateId[] = ['mira', 'phillip', 'jun', 'rowan'];

export type StatKey = 'energy' | 'harmony' | 'inspiration' | 'funds';

export type StatDeltas = Partial<Record<StatKey, number>>;

/** "stat.harmony>=30" | "relationship.mira>=20" | "localLove.lisbon>=10" | "flag:x" | "!flag:x",
 *  joined with "&&" for AND. See src/game/condition.ts for the evaluator. */
export type ConditionExpr = string;

export interface DialogueChoice {
  id: string;
  label: string;
  next: string;
  effects?: StatDeltas;
  relationshipEffects?: Partial<Record<BandmateId, number>>;
  flags?: string[];
  condition?: ConditionExpr;
}

export interface DialogueNode {
  id: string;
  speaker: string; // BandmateId, 'narrator', or an NPC name
  portrait?: string; // mood key, e.g. "worried" | "happy" | "tense" | "inspired"
  text: string;
  choices?: DialogueChoice[];
  /** Only present when there are no choices — tap advances straight to this node. */
  next?: string;
  condition?: ConditionExpr;
  /** Node to visit instead, if `condition` fails. Required whenever `condition` is set. */
  fallback?: string;
  /** Hands off to a non-dialogue system: "rhythm:<songId>:<arrangementId>" | "scene:<sceneId>" | "end" */
  triggerEvent?: string;
}

export type SceneGraph = Record<string, DialogueNode>;

export interface LocationDef {
  id: string;
  name: string;
  /** Who from this place comes to tonight's show, a few words (src/game/tonightTray.ts). */
  crowd: string;
  sound: string;
  sceneId: string; // entry node id in the city's scene graph for this location
}

export interface RelationshipScenePoolEntry {
  id: string;
  bandmate: BandmateId;
  sceneId: string;
  condition?: ConditionExpr;
  /** WHICH STAGE OF THAT PERSON'S ARC this beat belongs to: 0 setup, 1 strain, 2 resolution.
   *  See src/game/arc.ts. Optional and additive — an entry without one is stage-agnostic and
   *  always eligible, so every scene written before arcs existed behaves exactly as it did. An
   *  entry authored for a stage plays at that stage or later, so a missed strain beat can still
   *  land in a later city rather than being lost; what never happens is a resolution arriving
   *  before its setup. */
  arcStage?: 0 | 1 | 2;
  /** RELATIONSHIP ARC GATE. The minimum standing with this bandmate before the entry can be
   *  played. Entries without one are the opening beats and are always eligible; a gated entry is
   *  a later beat in that person's arc, and only surfaces once you have actually got there.
   *
   *  Checked when the scene is about to PLAY, not when the pool is drawn at route generation —
   *  relationships move during a run, so a gate evaluated up front would be judging a number that
   *  no longer exists by the time the scene comes up. Optional and additive: content written
   *  before arcs existed behaves exactly as it always did. */
  minRelationship?: number;
}

export interface PreShowChoiceDef {
  id: string;
  label: string;
  description: string;
  arrangementId: string;
  effects?: StatDeltas;
  condition?: ConditionExpr;
}

export interface StoryGate {
  condition: ConditionExpr;
  unlock: string; // arrangementId or flag unlocked
}

export interface CollaboratorDef {
  npcName: string;
  role: string;
  gift: string;
}

// Minigames break up the pure-dialogue flow with a short (20-45s), touch-first, NO-FAIL
// interactive beat that uses one of the tour's own verbs. Every type always reaches an outcome
// — 'timing'/'drag' have a graded-but-never-failing result, 'choice' has no wrong answer, only
// a warmer or cooler one — matching the same no-fail philosophy as the rhythm minigame.
export type MiniGameType = 'timing' | 'drag' | 'choice' | 'sequence' | 'sustain' | 'pressure'
  // The two teaching minigames. Music-education research is consistent that what works is
  // multimodal and progressive -- hear it, see it, answer, get told WHY immediately -- rather than
  // a quiz with a score at the end. Both of these play a real example, show the candidates, take
  // one answer, and name the thing that was just heard whether the answer was right or wrong.
  | 'interval'   // relative pitch: two notes, name the distance between them
  | 'clave'      // rhythm: hear a pattern, pick its notation out of three
  // The Van Ledger (financial literacy, 2026-09-12 QA-response pass — see src/game/ledger.ts).
  // Each is hosted by the bandmate whose arc it presses on; a hosted minigame credits that arc.
  | 'split'      // guarantee vs door deal: expected value under uncertainty
  | 'pricing'    // the merch table: unit cost, demand, margin
  | 'perdiem'    // tomorrow's budget: food / lodging / rest, opportunity cost
  | 'gearcall'   // buy vs rent vs pass over the shows that remain
  | 'exchange'   // three currency windows: the fee is part of the rate
  // Music theory, extending interval/clave on the same hear-it-then-name-it pedagogy.
  | 'chordquality' // major / minor / dominant 7 / major 7 by ear
  | 'transpose'    // move a chord from the set by a named interval
  | 'meter'        // 3/4, 4/4, 6/8 from a count-in
  | 'tempo'        // tap the tempo of a click, read the BPM
  // Long-form (2026-10-03): a few minutes each, harder, and built on the systems around them.
  | 'setlist'      // order four songs: circle-of-fifths segues and an energy arc (src/game/setbuilder.ts)
  | 'longhaul';    // a three-day leg out of the van float: cash flow vs profit (src/game/longhaul.ts)

export interface MiniGameReward {
  effects?: StatDeltas;
  relationshipEffects?: Partial<Record<BandmateId, number>>;
  flags?: string[];
}

/** 'choice' type only: one prompt, exactly 2 options. Neither is "wrong" — `warmer` just picks
 *  which reward tier applies, same spirit as a dialogue choice's effects. */
export interface MiniGameQuestion {
  id: string;
  prompt: string;
  optionA: string;
  optionB: string;
  /** Which option is treated as the "warmer" (full reward) pick. The other still gets `roughReward`, never nothing. */
  warmerOption: 'A' | 'B';
  /** Optional media-coaching note shown after the answer, whichever was picked: WHY the warmer
   *  answer works (2026-10-02). Kept short; validateSceneGraph caps it. */
  coach?: string;
}

export interface LedgerNumbers {
  guarantee?: number; doorPct?: number; ticketPrice?: number; capacity?: number;
  unitCost?: number; stock?: number; minPrice?: number; maxPrice?: number;
  budget?: number;
  price?: number; rentPerShow?: number;
  rates?: { label: string; rate: number; feePct: number }[];
}

/** Story copy for the ledger and theory types. Every field is optional: a minigame that omits
 *  one gets the text its type always had, so the first eight bandmate games need no copy at all.
 *  Strings may carry {tokens} that are filled from the minigame's own numbers, so the prose can
 *  never disagree with the maths on the same screen. Tokens per type are listed in
 *  src/game/ledger.ts COPY_TOKENS, and src/tests/minigameSlots.test.ts rejects any other. */
export interface MiniGameCopy {
  /** Ledger: the card heading. */
  heading?: string;
  /** Ledger: the paragraph under the heading. Theory: the hint line under each question. */
  setup?: string;
  /** split and pricing: the stepper's label. */
  prompt?: string;
  /** The small footer line under a ledger table. */
  tip?: string;
  /** gearcall: the live comparison line. */
  detail?: string;
  /** gearcall: the three button labels. */
  buyLabel?: string;
  rentLabel?: string;
  passLabel?: string;
  /** gearcall: the noun for the Hub's ledger card, e.g. "the kit". */
  thing?: string;
  /** gearcall: the outcome line when the player passes. */
  passLine?: string;
  /** perdiem: the outcome line when the player overspends. */
  overBudgetLine?: string;
  /** perdiem: the three category labels, in order food / bed / rest. */
  labels?: string[];
}

export interface MiniGameDef {
  id: string;
  type: MiniGameType;
  /** The bandmate who hosts this beat. A city's hosted minigames are offered two per run, picked
   *  by the seed (src/game/ledger.ts hostedSelection), and playing one counts as a scene with
   *  that person for their arc (src/game/arc.ts). Non-hosted minigames are always offered. */
  hostBandmate?: BandmateId;
  /** Optional story copy for ledger and theory types. See MiniGameCopy. */
  copy?: MiniGameCopy;
  /** Ledger types only: the numbers on the table. Any omitted value falls back to
   *  src/game/ledger.ts DEFAULT_LEDGER, so a def can carry only the numbers that matter. */
  ledger?: LedgerNumbers;
  title: string;
  introText: string;
  /** Shown on a good outcome (timing: >=2/3 good hits; drag: all items placed in time; choice: majority-warmer answers). */
  outroText: string;
  /** Shown otherwise — "rough but fine," never a failure or scold. */
  outroTextRough: string;
  /** Shown when the player aces it outright — every round, not just enough of them. Optional: a
   *  minigame without one falls back to `outroText`, exactly as before.
   *
   *  Reported live as "feels like I get the same result every time", and that was accurate: the
   *  outcome was BINARY, so the three soundchecks between them had six possible endings and a
   *  competent player saw the same "clean signal, good levels" line in every city. A third tier
   *  makes the difference between scraping through and nailing it legible. */
  outroTextPerfect?: string;
  reward: MiniGameReward;
  /** Applied instead of `reward` on the rough outcome. Omit for "no reward either way, just flavor." */
  roughReward?: MiniGameReward;
  /** Applied instead of `reward` on a flawless run. Omit to just use `reward`. */
  perfectReward?: MiniGameReward;
  /** 'timing' only: width of the gold zone in canvas units (default 140). Narrower is harder --
   *  the three soundchecks used identical 3-round structures and the same zone, so they read as
   *  one minigame reskinned three times. */
  timingZoneW?: number;
  /** Backdrop texture key (see art/sprites.ts ensureMiniGameBackdrop / the real-asset manifest). Falls back to a code-drawn panel if absent. */
  backdropKey?: string;
  /** 'timing' only: seconds the needle takes to sweep the gauge once, per round (gets faster). */
  timingRoundsSec?: number[];
  /** 'drag' only: item labels to place into slots before the timer runs out. */
  dragItems?: string[];
  /** 'drag' only: seconds allowed to place every item. */
  dragTimeSec?: number;
  /** 'drag' only: which of `dragItems` are heavy. They belong on the floor row (the bottom row of
   *  slots, sized to fit them); placing every heavy item there is what makes a load-in perfect. */
  heavyItems?: string[];
  /** 'choice' and 'pressure': exactly 3 questions. */
  questions?: MiniGameQuestion[];
  /** 'sequence' only: how many pads light per round. Each entry is one round, and the rounds get
   *  longer — a call-and-response soundcheck that actually tests memory rather than reflexes. */
  sequenceRounds?: number[];
  /** 'sustain' only: seconds the two faders must be held inside their drifting target zone. */
  sustainSeconds?: number;
  /** 'interval' and 'clave' only: how many questions the exercise asks. Defaults to 4. */
  theoryRounds?: number;
  /** 'pressure' only: seconds per question before the silence answers for you. Shorter than
   *  'choice''s forgiving 6.5s soft timer — that is the whole difficulty. */
  pressureSeconds?: number;
  /** Optional music bed for this minigame, in the same "Dm-Bb-F-C" shape SongDef uses. Omit and
   *  the minigame simply keeps playing the city's own ambience, exactly as before — every one of
   *  these three is additive, so older content and saves are unaffected. */
  chordProgression?: string;
  bpm?: number;
  waveform?: 'triangle' | 'square' | 'sine';
}

export interface CityDef {
  id: string;
  name: string;
  tone: string;
  weather: string[];
  tempo: number;
  tint: 'warm_amber' | 'teal_pink' | 'lavender_dusk' | 'rose_gold' | 'forest_moss' | 'desert_clay' | 'midnight_indigo' | 'citrus_bloom';
  locations: LocationDef[];
  arrivalSceneId: string;
  preShowSceneId: string;
  relationshipScenePool: RelationshipScenePoolEntry[];
  collaborator: CollaboratorDef;
  preShowChoices: PreShowChoiceDef[];
  songId: string;
  /** The city's setlist: the two songs it can play. The run seed picks which one opens the city,
   *  and the return leg always plays the OTHER — so a city never plays the same song twice.
   *  Additive: a city (or a save) written before second songs existed resolves through `songId`,
   *  and src/game/setlist.ts falls back to it. */
  songs?: string[];
  storyGate?: StoryGate;
  scenes: SceneGraph;
  afterShowSceneId: string;
  journalSceneId: string;
  /** Optional — a city with no minigames plays exactly as before. At most one is offered per
   *  city per run (CityScene picks the first unplayed entry), inserted after arrival. */
  minigames?: MiniGameDef[];
}

export type NoteType = 'tap' | 'hold' | 'choice';
export type ChoiceCueType = 'pull_back' | 'build' | 'invite_crowd' | 'improvise' | 'spotlight_bandmate';

export interface ChartNote {
  t: number; // seconds
  l: number; // lane 0-3
  type: NoteType;
  dur?: number; // for holds, seconds
}

export interface ChartCue {
  t: number;
  type: ChoiceCueType;
}

export interface SongArrangement {
  id: string;
  label: string;
  description: string;
  notes: ChartNote[];
  cues: ChartCue[];
  /** Multiplier applied to note density relative to the base arrangement, informational only. */
  noteDensity: number;
}

export interface SongDef {
  id: string;
  name: string;
  bpm: number;
  lanes: number;
  chordProgression: string;
  waveform: 'triangle' | 'square' | 'sine';
  /** Optional real backing track (public/audio/<file>), loaded by BootScene and played by
   *  RhythmScene in place of the procedural ambience. Absent, or failed to load, and the
   *  procedural bed plays exactly as it always has — the same fallback seam the title theme uses. */
  audioFile?: string;
  arrangements: SongArrangement[]; // arrangements[0] is the default/base
}

export interface BandmateDef {
  id: BandmateId;
  name: string;
  instrument: string;
  wants: string;
  fears: string;
}

export interface GenreDef {
  id: string;
  label: string;
}

function isString(v: unknown): v is string {
  return typeof v === 'string';
}
function isNumber(v: unknown): v is number {
  return typeof v === 'number' && Number.isFinite(v);
}
function isArray(v: unknown): v is unknown[] {
  return Array.isArray(v);
}

export interface ValidationResult {
  valid: boolean;
  errors: string[];
}

function fail(errors: string[], msg: string): void {
  errors.push(msg);
}

export function validateSceneGraph(scenes: unknown, path: string, errors: string[]): void {
  if (typeof scenes !== 'object' || scenes === null) {
    fail(errors, `${path}: scenes must be an object`);
    return;
  }
  for (const [nodeId, node] of Object.entries(scenes as Record<string, any>)) {
    const p = `${path}.scenes.${nodeId}`;
    if (node.id !== nodeId) fail(errors, `${p}: node.id ("${node.id}") must match its key`);
    if (!isString(node.speaker)) fail(errors, `${p}: speaker must be a string`);
    if (!isString(node.text)) fail(errors, `${p}: text must be a string`);
    if (node.text && node.text.split(/\s+/).length > 40) {
      fail(errors, `${p}: text exceeds 40-word pacing budget (PRD §15.4.4)`);
    }
    if (node.choices !== undefined) {
      if (!isArray(node.choices)) fail(errors, `${p}: choices must be an array`);
      else {
        for (const c of node.choices) {
          if (!isString(c.id) || !isString(c.label) || !isString(c.next)) {
            fail(errors, `${p}: each choice needs id/label/next strings`);
          }
        }
      }
    }
  }
}

export function validateCity(data: unknown): ValidationResult {
  const errors: string[] = [];
  const c = data as Partial<CityDef>;
  if (!c || typeof c !== 'object') return { valid: false, errors: ['city: not an object'] };
  const path = c.id ? `city:${c.id}` : 'city:?';
  if (!isString(c.id)) fail(errors, `${path}: id must be a string`);
  if (!isString(c.name)) fail(errors, `${path}: name must be a string`);
  if (!isString(c.tone)) fail(errors, `${path}: tone must be a string`);
  if (!isArray(c.weather) || c.weather.length === 0) fail(errors, `${path}: weather must be a non-empty array`);
  if (!isNumber(c.tempo)) fail(errors, `${path}: tempo must be a number`);
  if (!isArray(c.locations) || c.locations.length < 3) {
    fail(errors, `${path}: locations must have >= 3 entries`);
  } else {
    for (const loc of c.locations) {
      if (!isString(loc.id) || !isString(loc.name) || !isString(loc.sceneId)) {
        fail(errors, `${path}: each location needs id/name/sceneId`);
      }
      if (!isString(loc.crowd) || loc.crowd.length > 30) fail(errors, `${path}: location ${loc.id} needs a crowd of 30 characters or fewer`);
    }
  }
  if (!isArray(c.relationshipScenePool) || c.relationshipScenePool.length < 2) {
    fail(errors, `${path}: relationshipScenePool must have >= 2 entries`);
  }
  if (!isArray(c.preShowChoices) || c.preShowChoices.length < 2) {
    fail(errors, `${path}: preShowChoices must have >= 2 entries`);
  }
  if (!isString(c.songId)) fail(errors, `${path}: songId must be a string`);
  if (c.songs !== undefined) {
    if (!isArray(c.songs) || (c.songs as unknown[]).some((x) => !isString(x))) {
      fail(errors, `${path}: songs must be an array of song ids`);
    } else if (new Set(c.songs as string[]).size !== (c.songs as string[]).length) {
      // A duplicated entry would silently defeat the whole point: the return leg would replay the
      // first night's song.
      fail(errors, `${path}: songs must not repeat the same id`);
    }
  }
  if (!isString(c.arrivalSceneId)) fail(errors, `${path}: arrivalSceneId required`);
  if (!isString(c.preShowSceneId)) fail(errors, `${path}: preShowSceneId required`);
  if (!isString(c.afterShowSceneId)) fail(errors, `${path}: afterShowSceneId required`);
  if (!isString(c.journalSceneId)) fail(errors, `${path}: journalSceneId required`);
  if (c.scenes) validateSceneGraph(c.scenes, path, errors);
  else fail(errors, `${path}: scenes required`);
  if (c.minigames !== undefined) validateMiniGames(c.minigames, path, errors);

  return { valid: errors.length === 0, errors };
}

function validateMiniGames(minigames: unknown, path: string, errors: string[]): void {
  if (!isArray(minigames)) { fail(errors, `${path}.minigames: must be an array`); return; }
  for (const mg of minigames as Partial<MiniGameDef>[]) {
    const p = `${path}.minigames.${mg.id ?? '?'}`;
    if (!isString(mg.id) || !isString(mg.title) || !isString(mg.introText) ||
        !isString(mg.outroText) || !isString(mg.outroTextRough)) {
      fail(errors, `${p}: id/title/introText/outroText/outroTextRough must all be strings`);
    }
    // Music is optional, but a half-specified bed (a progression with no tempo) would silently
    // play at the wrong speed, so require the pair when either is present.
    if (mg.chordProgression !== undefined || mg.bpm !== undefined) {
      if (!isString(mg.chordProgression) || !isNumber(mg.bpm) || mg.bpm! <= 0) {
        fail(errors, `${p}: chordProgression needs a matching positive bpm (and vice versa)`);
      }
    }
    if (mg.waveform !== undefined && !['triangle', 'square', 'sine'].includes(mg.waveform)) {
      fail(errors, `${p}: waveform must be triangle, square or sine`);
    }
    if (mg.type === 'timing') {
      if (!isArray(mg.timingRoundsSec) || mg.timingRoundsSec.length < 1) {
        fail(errors, `${p}: timing type needs timingRoundsSec with >= 1 entry`);
      }
    } else if (mg.type === 'drag') {
      if (!isArray(mg.dragItems) || mg.dragItems.length < 2) {
        fail(errors, `${p}: drag type needs dragItems with >= 2 entries`);
      }
      if (!isNumber(mg.dragTimeSec) || mg.dragTimeSec! <= 0) {
        fail(errors, `${p}: drag type needs a positive dragTimeSec`);
      }
      if (mg.heavyItems !== undefined) {
        const items = (mg.dragItems ?? []) as string[];
        if (!isArray(mg.heavyItems) || (mg.heavyItems as unknown[]).some((h) => !isString(h) || !items.includes(h as string))) {
          fail(errors, `${p}: every heavyItems entry must be one of dragItems`);
        } else if ((mg.heavyItems as string[]).length === 0 || (mg.heavyItems as string[]).length >= items.length) {
          fail(errors, `${p}: heavyItems must name some, but not all, of dragItems`);
        }
      }
    } else if (mg.type === 'sequence') {
      if (!isArray(mg.sequenceRounds) || mg.sequenceRounds.length < 1) {
        fail(errors, `${p}: sequence type needs sequenceRounds with >= 1 entry`);
      } else if ((mg.sequenceRounds as number[]).some((n) => !isNumber(n) || n < 2)) {
        fail(errors, `${p}: every sequenceRounds entry must be a number >= 2`);
      }
    } else if (mg.type === 'sustain') {
      if (!isNumber(mg.sustainSeconds) || mg.sustainSeconds! <= 0) {
        fail(errors, `${p}: sustain type needs a positive sustainSeconds`);
      }
    } else if (mg.type === 'choice' || mg.type === 'pressure') {
      if (mg.type === 'pressure' && (!isNumber(mg.pressureSeconds) || mg.pressureSeconds! <= 0)) {
        fail(errors, `${p}: pressure type needs a positive pressureSeconds`);
      }
      if (!isArray(mg.questions) || mg.questions.length !== 3) {
        fail(errors, `${p}: choice type needs exactly 3 questions`);
      } else {
        for (const q of mg.questions as MiniGameQuestion[]) {
          if (!isString(q.id) || !isString(q.prompt) || !isString(q.optionA) || !isString(q.optionB) ||
              (q.warmerOption !== 'A' && q.warmerOption !== 'B')) {
            fail(errors, `${p}: each question needs id/prompt/optionA/optionB and warmerOption 'A'|'B'`);
          }
          if (q.coach !== undefined && (!isString(q.coach) || q.coach.length > 120)) {
            fail(errors, `${p}.${q.id}: coach must be a string of at most 120 characters`);
          }
        }
      }
    } else if (['split', 'pricing', 'perdiem', 'gearcall', 'exchange', 'setlist', 'longhaul'].includes(mg.type as string)) {
      if (mg.hostBandmate !== undefined && !BANDMATE_IDS.includes(mg.hostBandmate)) {
        fail(errors, `${p}: hostBandmate must be one of ${BANDMATE_IDS.join('/')}`);
      }
      if (mg.ledger !== undefined && (typeof mg.ledger !== 'object' || mg.ledger === null)) {
        fail(errors, `${p}: ledger must be an object of numbers`);
      }
      if (mg.type === 'exchange' && mg.ledger?.rates !== undefined && (!isArray(mg.ledger.rates) || mg.ledger.rates.length < 2)) {
        fail(errors, `${p}: exchange rates need >= 2 entries`);
      }
    } else if (['chordquality', 'transpose', 'meter', 'tempo'].includes(mg.type as string)) {
      if (mg.theoryRounds !== undefined && (!isNumber(mg.theoryRounds) || mg.theoryRounds! < 1)) {
        fail(errors, `${p}: theoryRounds must be a positive number`);
      }
      if (mg.hostBandmate !== undefined && !BANDMATE_IDS.includes(mg.hostBandmate)) {
        fail(errors, `${p}: hostBandmate must be one of ${BANDMATE_IDS.join('/')}`);
      }
    } else if (mg.type === 'interval' || mg.type === 'clave') {
      // Both teaching exercises carry their own question banks in code (the interval ladder and
      // the clave patterns, both covered by src/tests/musicTheory.test.ts against real definitions
      // rather than trusted). Content only chooses how many questions to ask.
      if (mg.theoryRounds !== undefined && (!isNumber(mg.theoryRounds) || mg.theoryRounds! < 1)) {
        fail(errors, `${p}: theoryRounds must be a positive number when present`);
      }
    } else {
      fail(errors, `${p}: type must be one of timing | drag | choice | sequence | sustain | pressure | interval | clave`);
    }
  }
}

export function validateSong(data: unknown): ValidationResult {
  const errors: string[] = [];
  const s = data as Partial<SongDef>;
  const path = s.id ? `song:${s.id}` : 'song:?';
  if (!isString(s.id)) fail(errors, `${path}: id must be a string`);
  if (!isNumber(s.bpm) || s.bpm <= 0) fail(errors, `${path}: bpm must be a positive number`);
  if (!isNumber(s.lanes) || s.lanes < 1) fail(errors, `${path}: lanes must be a positive number`);
  if (!isArray(s.arrangements) || s.arrangements.length < 1) {
    fail(errors, `${path}: arrangements must have >= 1 entry`);
  } else {
    for (const arr of s.arrangements) {
      if (!isString(arr.id)) fail(errors, `${path}: arrangement id must be a string`);
      if (!isArray(arr.notes) || arr.notes.length === 0) {
        fail(errors, `${path}.${arr.id}: notes must be a non-empty array`);
      } else {
        for (const n of arr.notes) {
          if (!isNumber(n.t) || !isNumber(n.l) || !isString(n.type)) {
            fail(errors, `${path}.${arr.id}: each note needs t/l/type`);
          }
        }
      }
    }
  }
  return { valid: errors.length === 0, errors };
}

/** Dev assert + console warning, per CLAUDE.md: never let invalid content silently reach state. */
export function assertValid(result: ValidationResult, label: string): void {
  if (!result.valid) {
    const msg = `[content] ${label} failed validation:\n` + result.errors.map((e) => `  - ${e}`).join('\n');
    console.warn(msg);
    if (import.meta.env?.DEV) throw new Error(msg);
  }
}
