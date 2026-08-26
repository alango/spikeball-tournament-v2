// Score validation (SPEC §6). Validation — client- and server-side — is what makes
// open score reporting safe, NOT auth: an illegal entry is rejected, a legal-but-wrong
// one self-heals at the organizer's confirm pass.
//
// The win-by-2 requirement is deliberately NOT enforced: a real game gets called
// short, or a pair reports the score they actually played to, and rejecting that
// leaves them unable to report anything. What's left is the loose sanity check —
// whole numbers, not negative, somebody won, and the winner got to {TARGET}.

export const TARGET = 15;

export interface ScoreValidation {
  ok: boolean;
  /** Human-readable reason when `ok` is false; undefined when valid. */
  error?: string;
}

/**
 * Validate a final score for a game to {TARGET}. Legal iff both scores are whole
 * and non-negative, the game isn't tied, and the winner reached at least {TARGET}.
 * The margin is not checked — see the note at the top of the file.
 */
export function validateScore(a: number, b: number): ScoreValidation {
  if (!Number.isInteger(a) || !Number.isInteger(b)) {
    return { ok: false, error: "Scores must be whole numbers." };
  }
  if (a < 0 || b < 0) {
    return { ok: false, error: "Scores can't be negative." };
  }
  if (a === b) {
    return { ok: false, error: "A game can't end tied — someone has to win." };
  }
  if (Math.max(a, b) < TARGET) {
    return { ok: false, error: `The winner must reach at least ${TARGET}.` };
  }
  return { ok: true };
}

/** Convenience boolean form of {@link validateScore}. */
export function isLegalScore(a: number, b: number): boolean {
  return validateScore(a, b).ok;
}
