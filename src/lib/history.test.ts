import { describe, it, expect } from "vitest";
import {
  tallyHistory,
  buildMatcherState,
  boardGames,
  confirmedGames,
  selectFinal,
} from "./history";
import { pairKey } from "./types";
import type { Game } from "./types";

// Two rounds of scheduled matchups among 6 players (4 play, 2 sit each round).
const games: Game[] = [
  // round 1
  { teamA: [1, 2], teamB: [3, 4], scoreA: 15, scoreB: 9, status: "confirmed" },
  // round 2
  { teamA: [1, 3], teamB: [5, 6], scoreA: 12, scoreB: 15, status: "reported" },
];
const rounds = [
  { roundNo: 1, sitOut: [5, 6] },
  { roundNo: 2, sitOut: [2, 4] },
];

describe("tallyHistory", () => {
  it("counts partnerships from the scheduled matchups", () => {
    const t = tallyHistory(games, rounds);
    expect(t.partnerCount[pairKey(1, 2)]).toBe(1);
    expect(t.partnerCount[pairKey(3, 4)]).toBe(1);
    expect(t.partnerCount[pairKey(1, 3)]).toBe(1);
    expect(t.partnerCount[pairKey(5, 6)]).toBe(1);
    expect(t.partnerCount[pairKey(1, 4)]).toBeUndefined(); // never partnered
  });

  it("counts opponents across the 4 cross pairs per game", () => {
    const t = tallyHistory(games, rounds);
    expect(t.oppCount[pairKey(1, 3)]).toBe(1); // round 1: team {1,2} vs {3,4}
    expect(t.oppCount[pairKey(2, 4)]).toBe(1);
    expect(t.oppCount[pairKey(1, 5)]).toBe(1); // round 2: team {1,3} vs {5,6}
  });

  it("counts sit-outs and reports the latest round's sit-out", () => {
    const t = tallyHistory(games, rounds);
    expect(t.sitCount).toEqual({ 5: 1, 6: 1, 2: 1, 4: 1 });
    expect(t.lastSitOut).toEqual([2, 4]);
  });

  it("returns empty history for no games/rounds", () => {
    const t = tallyHistory([], []);
    expect(t).toEqual({ partnerCount: {}, oppCount: {}, sitCount: {}, lastSitOut: [] });
  });

  /**
   * What makes cancelling a round safe (SPEC §5): the tally is a pure fold over the
   * rows, carrying nothing between rounds. Deleting the round's game and round rows
   * — all a cancel does — therefore drops its contribution completely, leaving the
   * state the next round is built from exactly as it was beforehand.
   */
  it("drops a cancelled round's contribution entirely", () => {
    const withRound2 = tallyHistory(games, rounds);
    // A cancel deletes round 2's rows; round 1's are untouched.
    const cancelled = tallyHistory(games.slice(0, 1), rounds.slice(0, 1));

    // Its sit-outs are owed a sit again, so the fairness pick sees them as unsat.
    expect(withRound2.sitCount[2]).toBe(1);
    expect(withRound2.sitCount[4]).toBe(1);
    expect(cancelled.sitCount).toEqual({ 5: 1, 6: 1 });

    // Its partnerships and match-ups are forgotten, freeing them to be drawn again.
    expect(withRound2.partnerCount[pairKey(1, 3)]).toBe(1);
    expect(cancelled.partnerCount[pairKey(1, 3)]).toBeUndefined();
    expect(cancelled.partnerCount[pairKey(5, 6)]).toBeUndefined();
    expect(cancelled.oppCount[pairKey(1, 5)]).toBeUndefined();
    // Round 1's is untouched.
    expect(cancelled.partnerCount[pairKey(1, 2)]).toBe(1);

    // And the back-to-back tie-break falls back to the round before it.
    expect(withRound2.lastSitOut).toEqual([2, 4]);
    expect(cancelled.lastSitOut).toEqual([5, 6]);
  });
});

describe("buildMatcherState", () => {
  it("wires player ids, tally, and supplied ratings together", () => {
    const ids = [1, 2, 3, 4, 5, 6];
    const rating = { 1: 0.5, 2: -0.2 };
    const state = buildMatcherState(ids, games, rounds, rating);
    expect(state.playerIds).toEqual(ids);
    expect(state.rating).toBe(rating);
    expect(state.sitCount[5]).toBe(1);
    expect(state.lastSitOut).toEqual([2, 4]);
    expect(state.seeded).toEqual([]); // no seeded roster marks supplied
  });

  it("passes the seeded roster marks through untouched", () => {
    const state = buildMatcherState([1, 2, 3, 4, 5, 6], games, rounds, {}, [2, 5]);
    expect(state.seeded).toEqual([2, 5]);
  });
});

describe("status filters", () => {
  it("boardGames keeps reported + confirmed; confirmedGames keeps confirmed only", () => {
    const all: Game[] = [
      { teamA: [1, 2], teamB: [3, 4], scoreA: 15, scoreB: 9, status: "confirmed" },
      { teamA: [1, 3], teamB: [2, 4], scoreA: 15, scoreB: 8, status: "reported" },
      { teamA: [1, 4], teamB: [2, 3], scoreA: 0, scoreB: 0, status: "scheduled" },
    ];
    expect(boardGames(all)).toHaveLength(2);
    expect(confirmedGames(all)).toHaveLength(1);
    expect(confirmedGames(all)[0].status).toBe("confirmed");
  });
});

describe("selectFinal", () => {
  it("picks the top N by a confirmed-only fit, ignoring reported games", () => {
    const roster = [1, 2, 3, 4];
    // Confirmed: 1&2 dominate. A reported blowout for 3&4 must NOT sway the cut.
    const mixed: Game[] = [
      { teamA: [1, 2], teamB: [3, 4], scoreA: 15, scoreB: 5, status: "confirmed" },
      { teamA: [1, 3], teamB: [2, 4], scoreA: 15, scoreB: 12, status: "confirmed" },
      { teamA: [3, 4], teamB: [1, 2], scoreA: 15, scoreB: 0, status: "reported" },
    ];
    const top2 = selectFinal(roster, mixed, 2);
    expect(top2).toContain(1);
    expect(top2).toHaveLength(2);
  });
});
