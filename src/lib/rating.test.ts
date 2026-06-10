import { describe, it, expect } from "vitest";
import { fitRatings } from "./rating.js";
import type { Game, PlayerId } from "./types.js";

// Deterministic PRNG so synthetic data is reproducible across runs.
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

function pick4(roster: PlayerId[], rng: () => number): PlayerId[] {
  const pool = [...roster];
  const out: PlayerId[] = [];
  for (let k = 0; k < 4; k++) {
    const idx = Math.floor(rng() * pool.length);
    out.push(pool.splice(idx, 1)[0]);
  }
  return out;
}

/** Noise-free games whose margin is exactly the true team-skill difference. */
function simulateGames(
  roster: PlayerId[],
  skill: Record<PlayerId, number>,
  count: number,
  seed: number,
): Game[] {
  const rng = mulberry32(seed);
  const games: Game[] = [];
  for (let i = 0; i < count; i++) {
    const [a1, a2, b1, b2] = pick4(roster, rng);
    const margin = skill[a1] + skill[a2] - (skill[b1] + skill[b2]);
    games.push({ teamA: [a1, a2], teamB: [b1, b2], scoreA: 100 + margin, scoreB: 100 });
  }
  return games;
}

const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);

describe("fitRatings", () => {
  const roster: PlayerId[] = [1, 2, 3, 4, 5, 6, 7, 8];
  // Distinct, evenly spaced true skills (descending by id).
  const skill: Record<PlayerId, number> = {
    1: 3.5, 2: 2.5, 3: 1.5, 4: 0.5, 5: -0.5, 6: -1.5, 7: -2.5, 8: -3.5,
  };

  it("recovers the true ranking from clean margins", () => {
    // High clip so nothing is clipped; many varied-partner games for identifiability.
    const games = simulateGames(roster, skill, 200, 42);
    const { ranked } = fitRatings(roster, games, { lambda: 2, clipC: 100 });
    expect(ranked).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
  });

  it("pins the mean rating at ~0 with no anchoring (identifiability)", () => {
    const games = simulateGames(roster, skill, 200, 7);
    const { ratings, display } = fitRatings(roster, games, { lambda: 2, clipC: 100 });
    const vals = roster.map((id) => ratings[id]);
    expect(sum(vals)).toBeCloseTo(0, 6);
    // Display mean tracks 1500 by construction.
    const disp = roster.map((id) => display[id]);
    expect(sum(disp) / disp.length).toBeCloseTo(1500, 0);
  });

  it("compresses the board as lambda rises (never expands)", () => {
    const games = simulateGames(roster, skill, 200, 11);
    const low = fitRatings(roster, games, { lambda: 2, clipC: 100 }).ratings;
    const high = fitRatings(roster, games, { lambda: 20, clipC: 100 }).ratings;
    const spread = (r: Record<PlayerId, number>) =>
      Math.max(...roster.map((id) => r[id])) - Math.min(...roster.map((id) => r[id]));
    expect(spread(high)).toBeLessThan(spread(low));
    // Ranking is preserved under shrinkage.
    expect(fitRatings(roster, games, { lambda: 20, clipC: 100 }).ranked).toEqual([
      1, 2, 3, 4, 5, 6, 7, 8,
    ]);
  });

  it("clips blowouts so 15-2 and 15-8 carry identical influence at C=7", () => {
    const base: Game[] = [
      { teamA: [1, 2], teamB: [3, 4], scoreA: 15, scoreB: 10 },
      { teamA: [1, 3], teamB: [2, 4], scoreA: 15, scoreB: 12 },
    ];
    const blowout: Game = { teamA: [1, 4], teamB: [2, 3], scoreA: 15, scoreB: 2 };
    const moderate: Game = { teamA: [1, 4], teamB: [2, 3], scoreA: 15, scoreB: 8 };
    const small = [1, 2, 3, 4];
    const a = fitRatings(small, [...base, blowout], { lambda: 2, clipC: 7 }).ratings;
    const b = fitRatings(small, [...base, moderate], { lambda: 2, clipC: 7 }).ratings;
    for (const id of small) expect(a[id]).toBeCloseTo(b[id], 9);
  });

  it("keeps an undefeated player on thin data bounded (no runaway)", () => {
    const roster4: PlayerId[] = [1, 2, 3, 4];
    // Player 1 wins three big games with different partners; never loses.
    const games: Game[] = [
      { teamA: [1, 2], teamB: [3, 4], scoreA: 15, scoreB: 0 },
      { teamA: [1, 3], teamB: [2, 4], scoreA: 15, scoreB: 0 },
      { teamA: [1, 4], teamB: [2, 3], scoreA: 15, scoreB: 0 },
    ];
    const { ratings } = fitRatings(roster4, games, { lambda: 2, clipC: 7 });
    expect(Number.isFinite(ratings[1])).toBe(true);
    expect(ratings[1]).toBeGreaterThan(0);
    expect(ratings[1]).toBeLessThan(7); // ridge + clip keep it well short of a blowout margin
  });

  it("returns zeroed ratings and records when there are no games", () => {
    const roster4: PlayerId[] = [1, 2, 3, 4];
    const { ratings, display, record } = fitRatings(roster4, [], { lambda: 2, clipC: 7 });
    for (const id of roster4) {
      expect(ratings[id]).toBe(0);
      expect(display[id]).toBe(1500);
      expect(record[id]).toEqual({ wins: 0, losses: 0 });
    }
  });

  it("is order-independent (batch fit, not incremental)", () => {
    const games = simulateGames(roster, skill, 120, 99);
    const shuffled = [...games].reverse();
    const a = fitRatings(roster, games, { lambda: 2, clipC: 7 }).ratings;
    const b = fitRatings(roster, shuffled, { lambda: 2, clipC: 7 }).ratings;
    for (const id of roster) expect(a[id]).toBeCloseTo(b[id], 9);
  });

  it("tallies win/loss records from decided games", () => {
    const roster4: PlayerId[] = [1, 2, 3, 4];
    const games: Game[] = [
      { teamA: [1, 2], teamB: [3, 4], scoreA: 15, scoreB: 9 }, // 1,2 win
      { teamA: [1, 3], teamB: [2, 4], scoreA: 8, scoreB: 15 }, // 2,4 win
    ];
    const { record } = fitRatings(roster4, games, { lambda: 2, clipC: 7 });
    expect(record[1]).toEqual({ wins: 1, losses: 1 });
    expect(record[2]).toEqual({ wins: 2, losses: 0 });
    expect(record[3]).toEqual({ wins: 0, losses: 2 });
    expect(record[4]).toEqual({ wins: 1, losses: 1 });
  });
});
