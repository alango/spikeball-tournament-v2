// Score validation (SPEC §6). A game to 15, win by 2, has a small set of legal
// final scores. Validation — client- and server-side — is what makes open score
// reporting safe, NOT auth: an illegal entry is rejected, a legal-but-wrong one
// self-heals at the organizer's confirm pass.

export const TARGET = 15;

export interface ScoreValidation {
  ok: boolean;
  /** Human-readable reason when `ok` is false; undefined when valid. */
  error?: string;
}

/**
 * Validate a final score for a "to {TARGET}, win by 2" game. Legal iff the winner
 * reached at least {TARGET} and leads by exactly 2 at/after deuce, or by ≥2 at
 * exactly {TARGET}. No ties (win-by-2 forbids them).
 */
export function validateScore(a: number, b: number): ScoreValidation {
  if (!Number.isInteger(a) || !Number.isInteger(b)) {
    return { ok: false, error: "Scores must be whole numbers." };
  }
  if (a < 0 || b < 0) {
    return { ok: false, error: "Scores can't be negative." };
  }
  if (a === b) {
    return { ok: false, error: "A game can't end tied — win by 2." };
  }

  const winner = Math.max(a, b);
  const loser = Math.min(a, b);

  if (winner < TARGET) {
    return { ok: false, error: `The winner must reach at least ${TARGET}.` };
  }
  if (winner === TARGET) {
    // At exactly 15 the loser may be anything up to 13 (win by ≥2).
    if (loser > TARGET - 2) {
      return { ok: false, error: `Win by 2: at ${TARGET}, the loser can be at most ${TARGET - 2}.` };
    }
  } else {
    // Past 15 (deuce), the game ends the instant a team leads by exactly 2.
    if (winner - loser !== 2) {
      return { ok: false, error: `Past ${TARGET}, the game ends exactly 2 points ahead.` };
    }
  }
  return { ok: true };
}

/** Convenience boolean form of {@link validateScore}. */
export function isLegalScore(a: number, b: number): boolean {
  return validateScore(a, b).ok;
}
