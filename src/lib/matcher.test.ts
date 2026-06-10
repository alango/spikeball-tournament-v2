import { describe, it, expect } from "vitest";
import { makeRound, applyRound, emptyState } from "./matcher.js";
import { pairKey } from "./types.js";
import type { PlayerId, Round, MatcherState } from "./types.js";

function roster(n: number): PlayerId[] {
  return Array.from({ length: n }, (_, i) => i + 1);
}

/** Every player appears exactly once (playing or sitting); teams are valid 2v2. */
function assertStructurallyValid(round: Round, ids: PlayerId[]): void {
  const seen = new Set<PlayerId>();
  const add = (id: PlayerId) => {
    expect(seen.has(id)).toBe(false); // no duplicates
    seen.add(id);
  };
  for (const g of round.games) {
    expect(g.teamA).toHaveLength(2);
    expect(g.teamB).toHaveLength(2);
    [...g.teamA, ...g.teamB].forEach(add);
  }
  round.sitOut.forEach(add);
  expect(seen.size).toBe(ids.length);
  expect(new Set(ids).size).toBe(ids.length);
  // Net labels are 0..numGames-1, one per game.
  expect(round.games.map((g) => g.net).sort((a, b) => a - b)).toEqual(
    round.games.map((_, i) => i),
  );
}

function sameTeam(round: Round, x: PlayerId, y: PlayerId): boolean {
  return round.games.some(
    (g) =>
      (g.teamA.includes(x) && g.teamA.includes(y)) ||
      (g.teamB.includes(x) && g.teamB.includes(y)),
  );
}

function countPartnerRepeats(state: MatcherState): number {
  return Object.values(state.partnerCount).filter((c) => c > 1).length;
}

describe("makeRound — structure", () => {
  it("assigns floor(N/4) games and N mod 4 sit-outs, each player once", () => {
    for (const n of [22, 23, 24, 25]) {
      const round = makeRound(emptyState(roster(n)), { seed: 3 });
      expect(round.games).toHaveLength(Math.floor(n / 4));
      expect(round.sitOut).toHaveLength(n % 4);
      assertStructurallyValid(round, roster(n));
    }
  });

  it("is deterministic for a fixed seed", () => {
    const state = emptyState(roster(24));
    const a = makeRound(state, { seed: 5 });
    const b = makeRound(state, { seed: 5 });
    expect(a).toEqual(b);
  });
});

describe("makeRound — variety (partner >> opponent)", () => {
  it("produces zero partner repeats across a 12-round N=24 run", () => {
    let state = emptyState(roster(24));
    for (let r = 0; r < 12; r++) {
      const round = makeRound(state, { seed: 100 + r, restarts: 10, swaps: 6000 });
      assertStructurallyValid(round, roster(24));
      state = applyRound(state, round);
    }
    // 12 partners per player out of 23 possible — no repeats should be forced.
    expect(countPartnerRepeats(state)).toBe(0);
  }, 20000);

  it("avoids re-pairing a partner when the rest is symmetric", () => {
    const state = emptyState(roster(4));
    state.partnerCount[pairKey(1, 2)] = 1; // 1 and 2 already partnered
    const round = makeRound(state, { seed: 2 });
    expect(sameTeam(round, 1, 2)).toBe(false);
  });
});

describe("makeRound — sit-out fairness", () => {
  it("keeps sit counts within 1 and avoids back-to-back sits when possible", () => {
    const ids = roster(22); // 2 sit per round
    let state = emptyState(ids);
    let prevSit: PlayerId[] = [];
    for (let r = 0; r < 11; r++) {
      const round = makeRound(state, { seed: 200 + r });
      expect(round.sitOut).toHaveLength(2);
      // No one sits in consecutive rounds (never forced at N=22).
      for (const id of round.sitOut) expect(prevSit).not.toContain(id);
      prevSit = round.sitOut;
      state = applyRound(state, round);
    }
    const counts = ids.map((id) => state.sitCount[id] ?? 0);
    expect(Math.max(...counts) - Math.min(...counts)).toBeLessThanOrEqual(1);
  });
});

describe("makeRound — forced sit-outs (unavailable players)", () => {
  it("always sits unavailable players and builds the round over the rest", () => {
    const ids = roster(24);
    const round = makeRound(emptyState(ids), { seed: 7, unavailable: [5, 13] });
    // 22 available → 5 games (20 playing) + 2 fairness sits → 4 sitting total.
    expect(round.games).toHaveLength(5);
    expect(round.sitOut).toContain(5);
    expect(round.sitOut).toContain(13);
    expect(round.sitOut).toHaveLength(4);
    const playing = round.games.flatMap((g) => [...g.teamA, ...g.teamB]);
    expect(playing).not.toContain(5);
    expect(playing).not.toContain(13);
    assertStructurallyValid(round, ids);
  });

  it("sits only the unavailable players when the rest divides evenly", () => {
    const ids = roster(24);
    const round = makeRound(emptyState(ids), { seed: 7, unavailable: [1, 2, 3, 4] });
    // 20 available → 5 games, 0 fairness sits.
    expect(round.games).toHaveLength(5);
    expect(new Set(round.sitOut)).toEqual(new Set([1, 2, 3, 4]));
    assertStructurallyValid(round, ids);
  });

  it("counts forced sits toward sitCount (via applyRound)", () => {
    const state = applyRound(
      emptyState(roster(24)),
      makeRound(emptyState(roster(24)), { seed: 7, unavailable: [5, 13] }),
    );
    expect(state.sitCount[5]).toBe(1);
    expect(state.sitCount[13]).toBe(1);
  });
});

describe("makeRound — balance (low weight, wakes up as ratings spread)", () => {
  it("is inert when all ratings are equal (round 1) but still valid", () => {
    const round = makeRound(emptyState(roster(8)), { seed: 1 });
    assertStructurallyValid(round, roster(8));
  });

  it("pairs strong-with-weak to equalize team strength", () => {
    const state = emptyState(roster(4));
    state.rating = { 1: 3, 2: 1, 3: -1, 4: -3 }; // no partner/opp history
    const round = makeRound(state, { seed: 4 });
    // Balanced split is {3,-3} vs {1,-1}: players 1&4 together, 2&3 together.
    expect(sameTeam(round, 1, 4)).toBe(true);
    expect(sameTeam(round, 2, 3)).toBe(true);
  });
});
