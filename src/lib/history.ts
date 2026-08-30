// Derived state (SPEC §4). Everything the matcher and board need is a pure
// function of the persisted games + rounds — nothing about variety/ratings is
// stored. These helpers turn raw history into:
//  - the matcher's between-round counts (partner/opponent/sit) + last sit-out,
//  - the games that count for the live board vs the final-four cut,
//  - the ratings (board = reported+confirmed; final = confirmed only).

import { fitRatings, DEFAULT_RATING_OPTIONS } from "./rating";
import type { RatingOptions, RatingResult } from "./rating";
import { pairKey } from "./types";
import type { Game, MatcherState, PlayerId, Ratings } from "./types";

/** A persisted round's sit-out list, as needed for tallying history. */
export interface RoundSitOut {
  roundNo: number;
  sitOut: PlayerId[];
}

export interface HistoryTally {
  partnerCount: Record<string, number>;
  oppCount: Record<string, number>;
  sitCount: Record<PlayerId, number>;
  lastSitOut: PlayerId[];
}

/**
 * Tally partner/opponent counts from the scheduled matchups (partnerships are
 * fixed when a round is generated, independent of scores) and sit counts from the
 * rounds' sit-out lists. `lastSitOut` is the highest-numbered round's sit-out.
 */
export function tallyHistory(
  games: Pick<Game, "teamA" | "teamB">[],
  rounds: RoundSitOut[],
): HistoryTally {
  const partnerCount: Record<string, number> = {};
  const oppCount: Record<string, number> = {};
  const sitCount: Record<PlayerId, number> = {};

  const bump = (m: Record<string, number>, k: string) => {
    m[k] = (m[k] ?? 0) + 1;
  };

  for (const { teamA, teamB } of games) {
    bump(partnerCount, pairKey(teamA[0], teamA[1]));
    bump(partnerCount, pairKey(teamB[0], teamB[1]));
    for (const a of teamA) for (const b of teamB) bump(oppCount, pairKey(a, b));
  }

  let lastSitOut: PlayerId[] = [];
  let lastRoundNo = -Infinity;
  for (const r of rounds) {
    for (const id of r.sitOut) sitCount[id] = (sitCount[id] ?? 0) + 1;
    if (r.roundNo > lastRoundNo) {
      lastRoundNo = r.roundNo;
      lastSitOut = r.sitOut;
    }
  }

  return { partnerCount, oppCount, sitCount, lastSitOut };
}

/**
 * Assemble the full {@link MatcherState} the round matcher consumes. `seeded` is
 * roster metadata (the organizer's marks), not tallied history — it is passed
 * through so the matcher can keep seeded players off the same team when the
 * caller asks for it.
 */
export function buildMatcherState(
  playerIds: PlayerId[],
  games: Pick<Game, "teamA" | "teamB">[],
  rounds: RoundSitOut[],
  rating: Ratings,
  seeded: PlayerId[] = [],
): MatcherState {
  const tally = tallyHistory(games, rounds);
  return { playerIds, ...tally, rating, seeded };
}

/** Games that move the live board: reported + confirmed (SPEC §4). */
export function boardGames(games: Game[]): Game[] {
  return games.filter((g) => g.status === "reported" || g.status === "confirmed");
}

/** Games that count for the final-four cut: confirmed only (SPEC §4). */
export function confirmedGames(games: Game[]): Game[] {
  return games.filter((g) => g.status === "confirmed");
}

/** Live-board ratings: fit on reported + confirmed games. */
export function boardRatings(
  roster: PlayerId[],
  games: Game[],
  options: RatingOptions = DEFAULT_RATING_OPTIONS,
): RatingResult {
  return fitRatings(roster, boardGames(games), options);
}

/**
 * The final-four selection: top N (default 4) by a confirmed-only fit. This is the
 * only moment integrity matters, so it never sees unconfirmed scores (SPEC §4/§5).
 */
export function selectFinal(
  roster: PlayerId[],
  games: Game[],
  n = 4,
  options: RatingOptions = DEFAULT_RATING_OPTIONS,
): PlayerId[] {
  return fitRatings(roster, confirmedGames(games), options).ranked.slice(0, n);
}
