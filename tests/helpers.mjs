// Assertions shared by the suites that report the measured value when they fail.
import assert from 'node:assert/strict';

/** Asserts |actual - expected| <= tol. */
export function near(actual, expected, tol, message) {
  assert.ok(
    Math.abs(actual - expected) <= tol,
    `${message}: measured ${actual}, expected ${expected} ± ${tol}`,
  );
}

/** Asserts actual < limit. */
export function below(actual, limit, message) {
  assert.ok(actual < limit, `${message}: measured ${actual}, must stay below ${limit}`);
}
