// Sanity of the rating fit under realistic tournament conditions: the REAL matcher
// picks every round, scores carry noise, and players sit out — the properties an
// organizer would notice going wrong, which the unit tests in rating.test.ts (clean
// margins, hand-built games) can't see.
//
// Simulation-based, so the assertions are deliberately loose: they pin the
// behaviour's shape, not exact numbers that would churn on any tuning change.
import { describe, it, expect } from "vitest";
import { fitRatings, DEFAULT_RATING_OPTIONS } from "./rating";
import { makeRound } from "./matcher";
import { buildMatcherState } from "./history";
import type { Game, PlayerId, Ratings } from "./types";

function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const normal = (rng: () => number) =>
  Math.sqrt(-2 * Math.log(rng() || 1e-9)) * Math.cos(2 * Math.PI * rng());

/** Turn a true margin into a plausible final score of a game to 15. */
function toScore(margin: number): [number, number] {
  const m = Math.max(1, Math.min(15, Math.abs(Math.round(margin)) || 1));
  return margin >= 0 ? [15, 15 - m] : [15 - m, 15];
}

/**
 * Play a full tournament: the REAL matcher picks every round off the ratings so
 * far, and each game's score comes from the players' true skills plus noise.
 */
function playTournament(
  skill: Record<PlayerId, number>,
  rounds: number,
  seed: number,
  noise: number,
) {
  const rng = mulberry32(seed);
  const roster = Object.keys(skill).map(Number);
  const games: Game[] = [];
  const played: Array<{ teamA: [number, number]; teamB: [number, number] }> = [];
  const sitOuts: Array<{ roundNo: number; sitOut: PlayerId[] }> = [];

  for (let r = 1; r <= rounds; r++) {
    const ratings: Ratings = fitRatings(roster, games, DEFAULT_RATING_OPTIONS).ratings;
    const state = buildMatcherState(roster, played, sitOuts, ratings);
    const round = makeRound(state, { seed: seed * 1000 + r });
    sitOuts.push({ roundNo: r, sitOut: round.sitOut });
    for (const g of round.games) {
      played.push({ teamA: g.teamA, teamB: g.teamB });
      const trueMargin =
        skill[g.teamA[0]] + skill[g.teamA[1]] - skill[g.teamB[0]] - skill[g.teamB[1]];
      const [scoreA, scoreB] = toScore(trueMargin + normal(rng) * noise);
      games.push({ teamA: g.teamA, teamB: g.teamB, scoreA, scoreB, status: "confirmed" });
    }
  }
  return { roster, games };
}

/** Spearman rank correlation between two orderings of the same ids. */
function spearman(a: PlayerId[], b: PlayerId[]): number {
  const ra = new Map(a.map((id, i) => [id, i]));
  const rb = new Map(b.map((id, i) => [id, i]));
  const n = a.length;
  let d2 = 0;
  for (const id of a) d2 += (ra.get(id)! - rb.get(id)!) ** 2;
  return 1 - (6 * d2) / (n * (n * n - 1));
}

describe("rating sanity — realistic tournaments", () => {
  it("recovers the true ranking well across simulated tournaments", { timeout: 180000 }, () => {
    const rhos: number[] = [];
    const top4hits: number[] = [];
    const shortfalls: number[] = [];
    for (let s = 1; s <= 8; s++) {
      const rng = mulberry32(s * 77);
      const skill: Record<PlayerId, number> = {};
      for (let i = 1; i <= 24; i++) skill[i] = normal(rng) * 3;
      const trueOrder = Object.keys(skill).map(Number).sort((x, y) => skill[y] - skill[x]);

      const { roster, games } = playTournament(skill, 12, s, 2.5);
      const { ranked } = fitRatings(roster, games);

      rhos.push(spearman(trueOrder, ranked));
      const truth = new Set(trueOrder.slice(0, 4));
      const hits = ranked.slice(0, 4).filter((id) => truth.has(id)).length;
      top4hits.push(hits);
      // How much true skill the chosen four give up against the actual best four —
      // the decision-relevant question, since names can swap when skills are level.
      const mean4 = (ids: PlayerId[]) =>
        ids.slice(0, 4).reduce((t, id) => t + skill[id], 0) / 4;
      const shortfall = mean4(trueOrder) - mean4(ranked);
      shortfalls.push(shortfall);
      if (hits <= 2) {
        console.log(
          `  seed ${s}: only ${hits}/4 — true top4 skills ` +
            `${trueOrder.slice(0, 6).map((id) => skill[id].toFixed(2)).join(", ")} ` +
            `(shortfall ${shortfall.toFixed(2)} pts of margin)`,
        );
      }
    }
    const mean = (xs: number[]) => xs.reduce((t, x) => t + x, 0) / xs.length;
    console.log(
      `  spearman: mean ${mean(rhos).toFixed(3)}, min ${Math.min(...rhos).toFixed(3)}`,
    );
    console.log(
      `  top-4 of 4: mean ${mean(top4hits).toFixed(2)}, min ${Math.min(...top4hits)}`,
    );
    console.log(
      `  top-4 skill shortfall: mean ${mean(shortfalls).toFixed(2)}, ` +
        `max ${Math.max(...shortfalls).toFixed(2)} points of margin`,
    );
    expect(mean(rhos)).toBeGreaterThan(0.8);
    expect(mean(top4hits)).toBeGreaterThan(2.5);
  });

  it("cannot separate two players who ONLY ever partner each other", () => {
    // The known identifiability limit, pinned deliberately: if 12 never appears
    // without 1, no additive model can tell whose points those are — ridge splits
    // the credit. This is what the matcher's partner-variety weight exists to
    // prevent (CLAUDE.md: partner >> opponent), so it should never arise in play.
    const skill: Record<PlayerId, number> = {};
    for (let i = 1; i <= 12; i++) skill[i] = 4 - (i - 1) * 0.8;
    const rng = mulberry32(9);
    const games: Game[] = [];
    for (let r = 0; r < 30; r++) {
      const trueMargin = skill[1] + skill[12] - skill[10] - skill[11];
      const [a, b] = toScore(trueMargin + normal(rng) * 2);
      games.push({ teamA: [1, 12], teamB: [10, 11], scoreA: a, scoreB: b, status: "confirmed" });
      for (const [p, q, x, y] of [[2, 3, 4, 5], [6, 7, 8, 9], [2, 4, 3, 6], [5, 8, 7, 9]] as const) {
        const m = skill[p] + skill[q] - skill[x] - skill[y];
        const [sa, sb] = toScore(m + normal(rng) * 2);
        games.push({ teamA: [p, q], teamB: [x, y], scoreA: sa, scoreB: sb, status: "confirmed" });
      }
    }
    const roster = Object.keys(skill).map(Number);
    const { ranked, record } = fitRatings(roster, games);
    console.log(
      `  glued to the best player: W-L ${record[12].wins}-${record[12].losses}, ` +
        `rank ${ranked.indexOf(12) + 1} of 12 (truly worst)`,
    );
    // Documented consequence, not an aspiration: the worst player rides up.
    expect(ranked.indexOf(12) + 1).toBeLessThan(7);
  });

  it("does NOT let a weak player ride strong partners under real matcher pairings", {
    timeout: 180000,
  }, () => {
    // The same question, but with the variety the matcher actually produces.
    for (const seed of [11, 12]) {
      const skill: Record<PlayerId, number> = {};
      for (let i = 1; i <= 16; i++) skill[i] = (8.5 - i) * 0.7;
      const { roster, games } = playTournament(skill, 12, seed, 2.0);
      const { ranked, record } = fitRatings(roster, games);
      const worstRank = ranked.indexOf(16) + 1;
      console.log(
        `  seed ${seed}: true-worst player W-L ` +
          `${record[16].wins}-${record[16].losses}, rank ${worstRank} of 16`,
      );
      expect(worstRank).toBeGreaterThan(8);
    }
  });

  it("keeps a player who sits out often near their true position", { timeout: 180000 }, () => {
    const skill: Record<PlayerId, number> = {};
    for (let i = 1; i <= 20; i++) skill[i] = (10.5 - i) * 0.6;
    // Player 5 is 4th-best but plays only a third of the rounds.
    const { roster, games } = playTournament(skill, 12, 3, 2.0);
    const thinned = games.filter((g, i) => !(g.teamA.includes(5) || g.teamB.includes(5)) || i % 3 === 0);
    const { ranked } = fitRatings(roster, thinned);
    const played = thinned.filter((g) => g.teamA.includes(5) || g.teamB.includes(5)).length;
    console.log(`  sitting player: ${played} games, rank ${ranked.indexOf(5) + 1} of 20 (true 4)`);
    expect(ranked.indexOf(5) + 1).toBeLessThan(12);
  });
});
