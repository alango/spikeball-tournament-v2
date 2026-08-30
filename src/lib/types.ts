// Shared domain types for the tournament. Player ids are plain numbers.
//
// These types are intentionally minimal and DB-agnostic: the two pure modules
// (rating, matcher) operate only on these shapes, so they can be unit-tested on
// synthetic data with no database in sight (SPEC §8).

export type PlayerId = number;

export type Pair = [PlayerId, PlayerId];

export interface Player {
  id: PlayerId;
  name: string;
  /**
   * Organizer-marked "seeded" (the strong players). Purely a matcher input — it is
   * never shown to players and never touches the rating fit (SPEC §3).
   */
  seeded: boolean;
}

export type GameStatus = "scheduled" | "reported" | "confirmed";

/**
 * A single 2v2 game. `status` is carried for the DB lifecycle but the rating
 * module ignores it — callers decide which games to feed the fit (reported +
 * confirmed for the live board, confirmed only for the final-four cut, SPEC §4).
 */
export interface Game {
  teamA: Pair;
  teamB: Pair;
  scoreA: number;
  scoreB: number;
  status?: GameStatus;
}

/** One scheduled game within a generated round, assigned to a net. */
export interface RoundGame {
  teamA: Pair;
  teamB: Pair;
  net: number;
}

/** The matcher's output for a single round. */
export interface Round {
  games: RoundGame[];
  sitOut: PlayerId[];
}

/**
 * Symmetric pair-count maps are keyed by `pairKey(i, j)` (order-independent).
 * Per-player maps are keyed by the player id directly.
 */
export type PairCounts = Record<string, number>;
export type PlayerCounts = Record<PlayerId, number>;
export type Ratings = Record<PlayerId, number>;

/** State the matcher carries between rounds to drive variety + balance (SPEC §3). */
export interface MatcherState {
  playerIds: PlayerId[];
  partnerCount: PairCounts;
  oppCount: PairCounts;
  sitCount: PlayerCounts;
  /** Players who sat out the previous round (for the back-to-back tie-break). */
  lastSitOut: PlayerId[];
  /** Latest ratings from the fit; all-equal in round 1 (balance term inert). */
  rating: Ratings;
  /**
   * Roster players marked seeded. Only consulted when the caller asks for seeded
   * separation this round (`MatcherOptions.separateSeeded`).
   */
  seeded: PlayerId[];
}

/** Order-independent key for a pair of players. */
export function pairKey(a: PlayerId, b: PlayerId): string {
  return a < b ? `${a}:${b}` : `${b}:${a}`;
}
