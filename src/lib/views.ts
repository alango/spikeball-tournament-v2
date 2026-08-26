// Presenters: turn DB rows into name-resolved JSON for the round views. Keeping
// this here lets the current-round and past-round handlers share one shape.

import type { GameRow, RoundRow } from "./db";
import type { Pair, Player, PlayerId } from "./types";

export type NameMap = Record<PlayerId, string>;

export function nameMap(players: Player[]): NameMap {
  const m: NameMap = {};
  for (const p of players) m[p.id] = p.name;
  return m;
}

export function roundView(round: RoundRow, games: GameRow[], names: NameMap) {
  const player = (id: PlayerId) => ({ id, name: names[id] ?? `#${id}` });
  return {
    roundNo: round.roundNo,
    status: round.status,
    sitOut: round.sitOut.map(player),
    games: games.map((g) => ({
      id: g.id,
      net: g.net,
      teamA: g.teamA.map(player),
      teamB: g.teamB.map(player),
      scoreA: g.scoreA,
      scoreB: g.scoreB,
      status: g.status,
    })),
  };
}

// ---- Standings extras: the per-round W/L grid and points totals -------------
//
// Both are derived on read from the games/rounds rows, like everything else on
// the board (SPEC §4) — nothing new is persisted for them.

/**
 * Squares per row in the standings' round grid. A tournament runs ~12 rounds and
 * is planned for up to 15, which lays out as 3 rows of 5; more rounds than that
 * simply add rows. Mirrored by `FORM_COLS` in `app/_components/ui.tsx`.
 */
export const FORM_ROW = 5;

/**
 * What a player did in one round: played and won/lost, played but the game has no
 * score yet, sat out — or `none`, for a player who wasn't on the roster yet (it
 * keeps every row's round N in the same column).
 */
export type FormOutcome = "win" | "loss" | "pending" | "sat" | "none";

/**
 * What a player did in one round. Everything is from THAT player's point of view —
 * their partner, their opponents, their score first — so the square's hover can
 * recount the game without the reader working out which side they were on.
 */
export interface FormCell {
  roundNo: number;
  outcome: FormOutcome;
  /** Who they played with, and who against — null unless they played that round. */
  teammate: string | null;
  opponents: [string, string] | null;
  /** Their team's points, then the other team's — null until the game is scored. */
  pointsFor: number | null;
  pointsAgainst: number | null;
}

export type FormMap = Record<PlayerId, FormCell[]>;

/**
 * Games that count: the same reported + confirmed cut the live board's rating fit
 * uses (SPEC §4), so the squares and the points columns never disagree with the
 * rating beside them.
 */
function isScored(g: GameRow): boolean {
  return g.scoreA !== null && g.scoreB !== null && g.status !== "scheduled";
}

/**
 * One {@link FormCell} per round, per roster player, in round order — the order
 * they're read left-to-right, so the LAST entry is the current round. Every player
 * gets a cell for every round (`none` when they hadn't joined yet), which is what
 * lets the UI lay the cells out as a grid whose columns line up between rows.
 */
export function formMap(
  roster: PlayerId[],
  rounds: RoundRow[],
  games: GameRow[],
  names: NameMap = {},
): FormMap {
  const nameOf = (id: PlayerId) => names[id] ?? `#${id}`;
  const byRound = new Map<number, GameRow[]>();
  for (const g of games) {
    const list = byRound.get(g.roundNo);
    if (list) list.push(g);
    else byRound.set(g.roundNo, [g]);
  }

  const form: FormMap = {};
  for (const id of roster) form[id] = [];

  for (const r of [...rounds].sort((a, b) => a.roundNo - b.roundNo)) {
    const played = new Set<PlayerId>();
    const cell = (id: PlayerId, c: Omit<FormCell, "roundNo">) => {
      form[id]?.push({ roundNo: r.roundNo, ...c });
    };
    const idle = { teammate: null, opponents: null, pointsFor: null, pointsAgainst: null };

    for (const g of byRound.get(r.roundNo) ?? []) {
      const scored = isScored(g);
      // Recorded once per side, so each player's cell is oriented to their own team.
      const addSide = (team: Pair, opp: Pair, mine: number | null, theirs: number | null) => {
        for (const id of team) {
          played.add(id);
          cell(id, {
            outcome: scored ? (mine! > theirs! ? "win" : "loss") : "pending",
            teammate: nameOf(team[0] === id ? team[1] : team[0]),
            opponents: [nameOf(opp[0]), nameOf(opp[1])],
            pointsFor: scored ? mine : null,
            pointsAgainst: scored ? theirs : null,
          });
        }
      };
      addSide(g.teamA, g.teamB, g.scoreA, g.scoreB);
      addSide(g.teamB, g.teamA, g.scoreB, g.scoreA);
    }

    for (const id of r.sitOut) {
      played.add(id);
      cell(id, { outcome: "sat", ...idle });
    }
    for (const id of roster) if (!played.has(id)) cell(id, { outcome: "none", ...idle });
  }

  return form;
}

export interface PointTotals {
  pointsFor: number;
  pointsAgainst: number;
  /** `pointsFor − pointsAgainst`; the standings' "Diff" column. */
  diff: number;
}

/**
 * Points scored and conceded per player across their scored games. A tie-break-ish
 * sanity check beside the rating, not the sort: the rating already accounts for
 * margins (and clips blowouts), while these are raw totals, so a player who sat
 * out more rounds naturally shows smaller ones.
 */
export function pointsMap(
  roster: PlayerId[],
  games: GameRow[],
): Record<PlayerId, PointTotals> {
  const totals: Record<PlayerId, PointTotals> = {};
  for (const id of roster) totals[id] = { pointsFor: 0, pointsAgainst: 0, diff: 0 };

  const add = (id: PlayerId, mine: number, theirs: number) => {
    const t = totals[id];
    if (!t) return;
    t.pointsFor += mine;
    t.pointsAgainst += theirs;
    t.diff = t.pointsFor - t.pointsAgainst;
  };

  for (const g of games) {
    if (!isScored(g)) continue;
    for (const id of g.teamA) add(id, g.scoreA!, g.scoreB!);
    for (const id of g.teamB) add(id, g.scoreB!, g.scoreA!);
  }
  return totals;
}
