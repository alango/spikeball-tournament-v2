// The rating fitter (SPEC §2). Ridge regression on observed point margins:
//
//   predicted_margin = (r_a1 + r_a2) - (r_b1 + r_b2)
//   theta = (XᵀX + λI)⁻¹ Xᵀ m
//
// X has one row per game (+1 for team A's members, -1 for team B's, 0 else) and
// m is the vector of clipped margins. We never materialize X: the row is sparse
// (4 non-zeros), so we accumulate XᵀX and Xᵀm directly. The solve is a single
// Cholesky (linalg.ts).
//
// Two load-bearing properties come for free and need NO extra code:
//  - Identifiability: ridge pins the mean rating near 0; no anchoring.
//  - Always invertible: XᵀX + λI is SPD for λ > 0; the fit never fails, even in
//    early rounds or for barely-played players (SPEC §2).
//
// Ratings are DERIVED, never stored — recompute on every board read (SPEC §4).
// The module is status-agnostic: callers pass whichever games should count.

import { solveSPD } from "./linalg.js";
import type { Game, PlayerId, Ratings } from "./types.js";

export interface RatingOptions {
  /** Ridge penalty: N phantom average games pulling each player toward the mean. */
  lambda: number;
  /** Margin clip ±C: caps a single blowout's influence. */
  clipC: number;
}

export const DEFAULT_RATING_OPTIONS: RatingOptions = { lambda: 2, clipC: 7 };

export interface PlayerRecord {
  wins: number;
  losses: number;
}

export interface RatingResult {
  /** Latent skill per player, in units of points-of-margin (mean ≈ 0). */
  ratings: Ratings;
  /** Cosmetic display rating: round(1500 + 100·theta). Does not affect order. */
  display: Record<PlayerId, number>;
  /** Win/loss record per player, shown alongside the rating as a sanity check. */
  record: Record<PlayerId, PlayerRecord>;
  /** Player ids sorted by rating, highest first (id ascending breaks ties). */
  ranked: PlayerId[];
}

/**
 * A swappable rating backend. The future league may replace this ridge fit with
 * TrueSkill; keep callers depending on this interface, not on `fitRatings`
 * directly (SPEC §2, CLAUDE.md convention).
 */
export interface RatingModel {
  fit(roster: PlayerId[], games: Game[]): RatingResult;
}

const clamp = (x: number, c: number): number => Math.max(-c, Math.min(c, x));

/**
 * Fit ratings for `roster` from `games`. Every roster member gets a rating even
 * with zero games (ridge → 0). Games are treated as decided results; the caller
 * is responsible for filtering by status before calling.
 */
export function fitRatings(
  roster: PlayerId[],
  games: Game[],
  options: RatingOptions = DEFAULT_RATING_OPTIONS,
): RatingResult {
  const { lambda, clipC } = options;
  const n = roster.length;

  const col = new Map<PlayerId, number>();
  roster.forEach((id, i) => col.set(id, i));

  const record: Record<PlayerId, PlayerRecord> = {};
  for (const id of roster) record[id] = { wins: 0, losses: 0 };

  // Normal equations: A = XᵀX (+ λI later), rhs = Xᵀm.
  const A: number[][] = Array.from({ length: n }, () => new Array(n).fill(0));
  const rhs = new Array(n).fill(0);

  for (const game of games) {
    const margin = clamp(game.scoreA - game.scoreB, clipC);
    // Signed structural row: +1 for team A, -1 for team B.
    const terms: Array<[PlayerId, number]> = [
      [game.teamA[0], 1],
      [game.teamA[1], 1],
      [game.teamB[0], -1],
      [game.teamB[1], -1],
    ];

    for (const [id, sign] of terms) {
      const i = col.get(id);
      if (i === undefined) continue; // game references a non-roster id; skip safely
      rhs[i] += sign * margin;
      for (const [id2, sign2] of terms) {
        const j = col.get(id2);
        if (j === undefined) continue;
        A[i][j] += sign * sign2;
      }
    }

    // Win/loss record (win-by-2 means no ties; guard against a stray equal score).
    if (game.scoreA !== game.scoreB) {
      const aWon = game.scoreA > game.scoreB;
      for (const id of game.teamA) updateRecord(record, id, aWon);
      for (const id of game.teamB) updateRecord(record, id, !aWon);
    }
  }

  for (let i = 0; i < n; i++) A[i][i] += lambda;

  const theta = n > 0 ? solveSPD(A, rhs) : [];

  const ratings: Ratings = {};
  const display: Record<PlayerId, number> = {};
  roster.forEach((id, i) => {
    ratings[id] = theta[i];
    display[id] = Math.round(1500 + 100 * theta[i]);
  });

  const ranked = [...roster].sort(
    (a, b) => ratings[b] - ratings[a] || a - b,
  );

  return { ratings, display, record, ranked };
}

function updateRecord(
  record: Record<PlayerId, PlayerRecord>,
  id: PlayerId,
  won: boolean,
): void {
  const r = record[id];
  if (!r) return; // non-roster id
  if (won) r.wins++;
  else r.losses++;
}

/** The default ridge backend behind the swappable {@link RatingModel} interface. */
export function ridgeRatingModel(
  options: RatingOptions = DEFAULT_RATING_OPTIONS,
): RatingModel {
  return { fit: (roster, games) => fitRatings(roster, games, options) };
}
