import { describe, it, expect } from "vitest";
import { formMap, pointsMap } from "./views";
import type { GameRow, RoundRow } from "./db";

const names = { 1: "Ann", 2: "Bo", 3: "Cy", 4: "Di", 5: "Eve", 6: "Fay" };

// Four rounds among 6 players: two play-throughs, one round still unscored, and a
// round generated before player 6 existed. Enough to exercise every outcome.
const rounds: RoundRow[] = [
  { roundNo: 1, status: "locked", sitOut: [5] },
  { roundNo: 2, status: "active", sitOut: [1, 2] },
];

const game = (g: Partial<GameRow> & Pick<GameRow, "id" | "roundNo" | "teamA" | "teamB">): GameRow => ({
  net: 1,
  scoreA: null,
  scoreB: null,
  status: "scheduled",
  ...g,
});

const games: GameRow[] = [
  game({ id: 1, roundNo: 1, teamA: [1, 2], teamB: [3, 4], scoreA: 15, scoreB: 9, status: "confirmed" }),
  game({ id: 2, roundNo: 2, teamA: [3, 5], teamB: [4, 6], scoreA: 12, scoreB: 15, status: "reported" }),
];

describe("formMap", () => {
  it("gives every roster player one cell per round, in round order", () => {
    const form = formMap([1, 2, 3, 4, 5, 6], rounds, games, names);
    for (const id of [1, 2, 3, 4, 5, 6]) {
      expect(form[id].map((c) => c.roundNo)).toEqual([1, 2]);
    }
  });

  it("orients each cell to the player: their partner, their points first", () => {
    const form = formMap([1, 2, 3, 4, 5, 6], rounds, games, names);
    expect(form[1][0]).toEqual({
      roundNo: 1,
      outcome: "win",
      teammate: "Bo",
      opponents: ["Cy", "Di"],
      pointsFor: 15,
      pointsAgainst: 9,
    });
    expect(form[3][0]).toMatchObject({
      outcome: "loss",
      teammate: "Di",
      opponents: ["Ann", "Bo"],
      pointsFor: 9,
      pointsAgainst: 15,
    });
    // Team B won round 2, so 5 (team A) lost and 6 (team B) won.
    expect(form[5][1]).toMatchObject({ outcome: "loss", pointsFor: 12, pointsAgainst: 15 });
    expect(form[6][1]).toMatchObject({ outcome: "win", pointsFor: 15, pointsAgainst: 12 });
  });

  it("marks sit-outs, and rounds the player predates, with no game detail", () => {
    const form = formMap([1, 2, 3, 4, 5, 6], rounds, games, names);
    expect(form[5][0].outcome).toBe("sat");
    expect(form[1][1].outcome).toBe("sat");
    // 6 was neither playing nor sitting in round 1 — they joined later.
    expect(form[6][0]).toEqual({
      roundNo: 1,
      outcome: "none",
      teammate: null,
      opponents: null,
      pointsFor: null,
      pointsAgainst: null,
    });
  });

  it("marks a scheduled game pending, keeping the matchup but not the score", () => {
    const pending = [game({ id: 3, roundNo: 1, teamA: [1, 2], teamB: [3, 4], scoreA: 15, scoreB: 9 })];
    const form = formMap([1, 2, 3, 4], [rounds[0]], pending, names);
    expect(form[1][0]).toMatchObject({
      outcome: "pending",
      teammate: "Bo",
      pointsFor: null,
      pointsAgainst: null,
    });
  });

  it("orders cells by round number, not by row order", () => {
    const form = formMap([1, 2, 3, 4, 5, 6], [rounds[1], rounds[0]], games, names);
    expect(form[3].map((c) => c.roundNo)).toEqual([1, 2]);
  });
});

describe("pointsMap", () => {
  it("totals points for, against, and the difference over scored games", () => {
    const pts = pointsMap([1, 2, 3, 4, 5, 6], games);
    expect(pts[1]).toEqual({ pointsFor: 15, pointsAgainst: 9, diff: 6 });
    // 3 lost both: 9-15 then 12-15.
    expect(pts[3]).toEqual({ pointsFor: 21, pointsAgainst: 30, diff: -9 });
    expect(pts[4]).toEqual({ pointsFor: 24, pointsAgainst: 27, diff: -3 });
  });

  it("gives a player with no scored games a zero row", () => {
    const pts = pointsMap([1, 7], []);
    expect(pts[7]).toEqual({ pointsFor: 0, pointsAgainst: 0, diff: 0 });
  });

  it("ignores unscored games", () => {
    const pts = pointsMap([1, 2, 3, 4], [game({ id: 9, roundNo: 1, teamA: [1, 2], teamB: [3, 4] })]);
    expect(pts[1].pointsFor).toBe(0);
  });
});
