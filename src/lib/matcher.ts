// The round matcher (SPEC §3). Once per round it assigns players into 2v2 games,
// picks pairings within each foursome, and chooses sit-outs — optimizing for
// variety and balance via a single cost function + local search.
//
// Weight ordering is the load-bearing invariant: partner >> opponent > balance
// (with the optional seeded-separation term slotting in just under partner).
// Partner variety dominant is what keeps individual ratings identifiable, so the
// balance term must never outweigh it (SPEC §3, CLAUDE.md).
//
// Algorithm: pick sit-outs by fairness, seed a random legal assignment, then
// random-swap hill-climb (a swap of two slot positions covers both cross-game
// moves and intra-foursome re-pairings), restart from a few seeds, keep the best.

import { pairKey } from "./types";
import type {
  MatcherState,
  PlayerId,
  Ratings,
  Round,
  RoundGame,
} from "./types";

export interface MatcherWeights {
  partner: number;
  /** Penalty for putting two seeded players on the same team (see DEFAULT_WEIGHTS). */
  seededPair: number;
  opponent: number;
  balance: number;
}

export interface MatcherOptions {
  weights: MatcherWeights;
  /** Random restarts; the lowest-cost round across restarts wins. */
  restarts: number;
  /** Swap proposals per restart. A few thousand is instant at N≈24. */
  swaps: number;
  /** Seed for the internal PRNG. Vary it in production so seeds don't funnel. */
  seed: number;
  /**
   * Players unavailable this round (organizer-selected). They are removed from
   * the pool and sit unconditionally; the round is built over the rest. Forced
   * sits still count toward `sitCount` (via applyRound), so a returning player's
   * higher count protects them from being fairness-sat again right away.
   */
  unavailable: PlayerId[];
  /**
   * Keep `state.seeded` players off the same team this round. The organizer
   * configures this as "separate seeded players for the first N rounds"; the
   * caller decides whether the round being generated is one of them, so the
   * matcher stays a pure function of its inputs.
   */
  separateSeeded: boolean;
}

// partner >> seededPair > opponent > balance. Counts are squared in the cost, so
// these are the per-unit-squared weights; the ordering, not the exact values, is
// what matters.
//
// seededPair sits strictly BELOW a first partner repeat (1000): a trade that fixes
// a seeded pairing by creating a repeat partnership is a net +600 and gets
// rejected, so partner variety — the thing rating identifiability rests on — still
// wins (SPEC §3, CLAUDE.md). It sits well above the opponent term at the point it
// is live: separation only runs in the first few rounds, where opponent counts are
// 0–1 and that term is at most ~80 per game.
export const DEFAULT_WEIGHTS: MatcherWeights = {
  partner: 1000,
  seededPair: 400,
  opponent: 20,
  balance: 0.5,
};

export const DEFAULT_MATCHER_OPTIONS: MatcherOptions = {
  weights: DEFAULT_WEIGHTS,
  restarts: 8,
  swaps: 4000,
  seed: 1,
  unavailable: [],
  separateSeeded: false,
};

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffle<T>(xs: T[], rng: () => number): T[] {
  const a = [...xs];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

const get = (m: Record<string, number>, k: string): number => m[k] ?? 0;
const rating = (r: Ratings, id: PlayerId): number => r[id] ?? 0;

/**
 * Everything the cost function reads. `seeded` is empty whenever separation is off
 * for this round, so the seeded term costs one set lookup and contributes nothing —
 * same code path either way, no special-casing (cf. the inert balance term).
 */
interface CostCtx {
  state: MatcherState;
  w: MatcherWeights;
  seeded: Set<PlayerId>;
}

/**
 * Choose which of `candidates` take the fairness sit slots: lowest `sitCount`
 * first; tie-break to avoid back-to-back sit-outs, then seeded-random. The sit-out
 * SET is fixed for the round (the hill-climb only permutes the playing assignment),
 * which keeps sit-fairness exact.
 */
function chooseSitOuts(
  state: MatcherState,
  candidates: PlayerId[],
  numSitting: number,
  rng: () => number,
): PlayerId[] {
  const keyed = candidates.map((id) => ({
    id,
    sit: state.sitCount[id] ?? 0,
    satLast: state.lastSitOut.includes(id) ? 1 : 0,
    r: rng(),
  }));
  keyed.sort(
    (a, b) => a.sit - b.sit || a.satLast - b.satLast || a.r - b.r,
  );
  return keyed.slice(0, numSitting).map((k) => k.id);
}

/**
 * Cost of one game {slots[0],slots[1]} vs {slots[2],slots[3]}. Lower is better.
 * Partner-repeat and opponent-repeat are squared (a 2nd repeat hurts far more
 * than a 1st); imbalance is the squared team-strength gap; the seeded term is a
 * flat charge per team made of two seeded players.
 */
function gameCost(slots: PlayerId[], ctx: CostCtx): number {
  const { state, w, seeded } = ctx;
  const [a, b, c, d] = slots;
  const partner =
    get(state.partnerCount, pairKey(a, b)) ** 2 +
    get(state.partnerCount, pairKey(c, d)) ** 2;
  const opponent =
    get(state.oppCount, pairKey(a, c)) ** 2 +
    get(state.oppCount, pairKey(a, d)) ** 2 +
    get(state.oppCount, pairKey(b, c)) ** 2 +
    get(state.oppCount, pairKey(b, d)) ** 2;
  // Not squared: a team is either two seeded players or it isn't.
  const seededPairs =
    (seeded.has(a) && seeded.has(b) ? 1 : 0) + (seeded.has(c) && seeded.has(d) ? 1 : 0);
  const diff =
    rating(state.rating, a) + rating(state.rating, b) -
    (rating(state.rating, c) + rating(state.rating, d));
  return (
    w.partner * partner +
    w.seededPair * seededPairs +
    w.opponent * opponent +
    w.balance * diff * diff
  );
}

/** Total cost of a full assignment (`slots` is 4 entries per game, back to back). */
function totalCost(slots: PlayerId[], ctx: CostCtx): number {
  let cost = 0;
  for (let g = 0; g < slots.length; g += 4) {
    cost += gameCost(slots.slice(g, g + 4), ctx);
  }
  return cost;
}

function climb(
  seedSlots: PlayerId[],
  ctx: CostCtx,
  opts: MatcherOptions,
  rng: () => number,
): { slots: PlayerId[]; cost: number } {
  const slots = [...seedSlots];
  const n = slots.length;
  let cost = totalCost(slots, ctx);
  if (n < 4) return { slots, cost };

  for (let s = 0; s < opts.swaps; s++) {
    const i = Math.floor(rng() * n);
    let j = Math.floor(rng() * n);
    if (i === j) j = (j + 1) % n;
    const gi = i - (i % 4);
    const gj = j - (j % 4);

    // Cost of only the affected game(s) before the swap.
    const before =
      gi === gj
        ? gameCost(slots.slice(gi, gi + 4), ctx)
        : gameCost(slots.slice(gi, gi + 4), ctx) +
          gameCost(slots.slice(gj, gj + 4), ctx);

    [slots[i], slots[j]] = [slots[j], slots[i]];

    const after =
      gi === gj
        ? gameCost(slots.slice(gi, gi + 4), ctx)
        : gameCost(slots.slice(gi, gi + 4), ctx) +
          gameCost(slots.slice(gj, gj + 4), ctx);

    if (after < before) {
      cost += after - before;
    } else {
      [slots[i], slots[j]] = [slots[j], slots[i]]; // revert
    }
  }
  return { slots, cost };
}

/**
 * Generate one round from the carried `state`. Games per round = floor(N/4);
 * sitters = N mod 4. Deterministic for a given `opts.seed`.
 */
export function makeRound(
  state: MatcherState,
  options: Partial<MatcherOptions> = {},
): Round {
  const opts: MatcherOptions = { ...DEFAULT_MATCHER_OPTIONS, ...options };
  const rng = mulberry32(opts.seed);
  const ctx: CostCtx = {
    state,
    w: opts.weights,
    seeded: new Set(opts.separateSeeded ? state.seeded : []),
  };

  // Forced sit-outs (unavailable players) leave the pool first; the round is
  // built over whoever is left available.
  const unavailableSet = new Set(opts.unavailable);
  const forcedSit = state.playerIds.filter((id) => unavailableSet.has(id));
  const available = state.playerIds.filter((id) => !unavailableSet.has(id));

  const numGames = Math.floor(available.length / 4);
  const numFairnessSitting = available.length - numGames * 4;

  const fairnessSit = chooseSitOuts(state, available, numFairnessSitting, rng);
  const sitOut = [...forcedSit, ...fairnessSit];
  const fairnessSitSet = new Set(fairnessSit);
  const playing = available.filter((id) => !fairnessSitSet.has(id));

  let best: { slots: PlayerId[]; cost: number } | null = null;
  for (let r = 0; r < Math.max(1, opts.restarts); r++) {
    const seedSlots = shuffle(playing, rng);
    const result = climb(seedSlots, ctx, opts, rng);
    if (best === null || result.cost < best.cost) best = result;
  }

  const slots = best ? best.slots : playing;
  const games: RoundGame[] = [];
  for (let g = 0; g < slots.length; g += 4) {
    games.push({
      teamA: [slots[g], slots[g + 1]],
      teamB: [slots[g + 2], slots[g + 3]],
      net: g / 4,
    });
  }

  return { games, sitOut };
}

/** Empty between-round state for a fresh tournament (round 1: ratings all 0). */
export function emptyState(playerIds: PlayerId[]): MatcherState {
  const rating: Ratings = {};
  for (const id of playerIds) rating[id] = 0;
  return {
    playerIds: [...playerIds],
    partnerCount: {},
    oppCount: {},
    sitCount: {},
    lastSitOut: [],
    rating,
    seeded: [],
  };
}

/**
 * Fold a generated round back into the carried state (increment partner/opponent/
 * sit counts, set `lastSitOut`). Ratings are NOT touched here — they come from the
 * rating module's fresh fit. Returns a new state; the input is not mutated.
 */
export function applyRound(state: MatcherState, round: Round): MatcherState {
  const partnerCount = { ...state.partnerCount };
  const oppCount = { ...state.oppCount };
  const sitCount = { ...state.sitCount };

  const bump = (m: Record<string, number>, k: string) => {
    m[k] = (m[k] ?? 0) + 1;
  };

  for (const { teamA, teamB } of round.games) {
    bump(partnerCount, pairKey(teamA[0], teamA[1]));
    bump(partnerCount, pairKey(teamB[0], teamB[1]));
    for (const a of teamA) for (const b of teamB) bump(oppCount, pairKey(a, b));
  }
  for (const id of round.sitOut) sitCount[id] = (sitCount[id] ?? 0) + 1;

  return {
    ...state,
    partnerCount,
    oppCount,
    sitCount,
    lastSitOut: [...round.sitOut],
  };
}
