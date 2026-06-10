import { describe, it, expect } from "vitest";
import { validateScore, isLegalScore } from "./scoring";

describe("validateScore", () => {
  it("accepts legal finals (15 by ≥2, or deuce by exactly 2)", () => {
    const legal: Array<[number, number]> = [
      [15, 0],
      [15, 13],
      [0, 15],
      [16, 14],
      [17, 15],
      [21, 19],
    ];
    for (const [a, b] of legal) {
      expect(isLegalScore(a, b), `${a}-${b}`).toBe(true);
    }
  });

  it("rejects illegal finals", () => {
    const illegal: Array<[number, number]> = [
      [15, 14], // win by 1
      [15, 15], // tie
      [14, 12], // winner short of 15
      [14, 0], // winner short of 15
      [16, 13], // past 15 but lead ≠ 2
      [18, 15], // past 15 but lead ≠ 2
      [16, 16], // tie
      [17, 14], // lead 3 at deuce
    ];
    for (const [a, b] of illegal) {
      expect(isLegalScore(a, b), `${a}-${b}`).toBe(false);
    }
  });

  it("rejects negatives and non-integers with a reason", () => {
    expect(validateScore(-1, 15)).toEqual({ ok: false, error: expect.stringContaining("negative") });
    expect(validateScore(15.5, 10).ok).toBe(false);
    expect(validateScore(15, 10).ok).toBe(true);
  });

  it("is symmetric in argument order", () => {
    expect(isLegalScore(16, 14)).toBe(isLegalScore(14, 16));
    expect(isLegalScore(15, 14)).toBe(isLegalScore(14, 15));
  });
});
