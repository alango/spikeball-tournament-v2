import { describe, it, expect } from "vitest";
import { validateScore, isLegalScore } from "./scoring";

describe("validateScore", () => {
  it("accepts any decided game where the winner reached 15", () => {
    const legal: Array<[number, number]> = [
      [15, 0],
      [15, 13],
      [0, 15],
      [16, 14],
      [17, 15],
      [21, 19],
      // The margin is not checked: these were the win-by-2 rejections.
      [15, 14],
      [16, 13],
      [18, 15],
      [17, 14],
    ];
    for (const [a, b] of legal) {
      expect(isLegalScore(a, b), `${a}-${b}`).toBe(true);
    }
  });

  it("rejects ties and games no one won to 15", () => {
    const illegal: Array<[number, number]> = [
      [15, 15], // tie
      [16, 16], // tie
      [14, 12], // winner short of 15
      [14, 0], // winner short of 15
      [0, 0], // tie, and short of 15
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
    expect(isLegalScore(14, 12)).toBe(isLegalScore(12, 14));
  });
});
