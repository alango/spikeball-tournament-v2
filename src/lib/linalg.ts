// Minimal dependency-free linear algebra: just enough to solve the ridge normal
// equations. The system `A·x = b` here is small (n ≤ ~30) and A is symmetric
// positive-definite (XᵀX + λI with λ > 0), so a Cholesky factorization is exact,
// fast (~n³/3), and needs no pivoting — hence no ml-matrix dependency (SPEC §7).

/**
 * Cholesky factorization: returns lower-triangular L such that A = L·Lᵀ.
 * Throws if A is not positive-definite (a non-positive pivot), which for the
 * ridge matrix would signal a programming error rather than a data condition.
 */
export function choleskyDecompose(A: number[][]): number[][] {
  const n = A.length;
  const L: number[][] = Array.from({ length: n }, () => new Array(n).fill(0));

  for (let i = 0; i < n; i++) {
    for (let j = 0; j <= i; j++) {
      let sum = A[i][j];
      for (let k = 0; k < j; k++) sum -= L[i][k] * L[j][k];

      if (i === j) {
        if (sum <= 0) {
          throw new Error("Cholesky: matrix is not positive-definite");
        }
        L[i][j] = Math.sqrt(sum);
      } else {
        L[i][j] = sum / L[j][j];
      }
    }
  }
  return L;
}

/**
 * Solve `A·x = b` for symmetric positive-definite A via Cholesky + forward/back
 * substitution. A is not mutated.
 */
export function solveSPD(A: number[][], b: number[]): number[] {
  const n = A.length;
  const L = choleskyDecompose(A);

  // Forward substitution: L·y = b
  const y = new Array(n).fill(0);
  for (let i = 0; i < n; i++) {
    let sum = b[i];
    for (let k = 0; k < i; k++) sum -= L[i][k] * y[k];
    y[i] = sum / L[i][i];
  }

  // Back substitution: Lᵀ·x = y
  const x = new Array(n).fill(0);
  for (let i = n - 1; i >= 0; i--) {
    let sum = y[i];
    for (let k = i + 1; k < n; k++) sum -= L[k][i] * x[k];
    x[i] = sum / L[i][i];
  }
  return x;
}
