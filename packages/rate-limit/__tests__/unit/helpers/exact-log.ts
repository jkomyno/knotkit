/** One admitted request: the instant it landed on and the weight it spent. */
export interface Admission {
  readonly at: number
  readonly weight: number
}

/**
 * The weight `admissions` holds inside the trailing window `(end - windowDuration, end]`, counted exactly.
 *
 * The window is half-open at the far end, matching every kind here: a request taken exactly one window behind
 * `end` has already left it. This is the oracle a kind's worst-case promise is measured against, so it counts the
 * admitted requests themselves rather than replaying the kind's arithmetic.
 */
export function weightInWindow(admissions: readonly Admission[], end: number, windowDuration: number): number {
  const start = end - windowDuration
  let weight = 0

  for (const admission of admissions) {
    if (admission.at > start && admission.at <= end) {
      weight += admission.weight
    }
  }

  return weight
}

/**
 * The most weight any trailing window of `windowDuration` holds in `admissions`.
 *
 * The heaviest window always ends on an admission: moving an empty right edge back to the newest admission inside the
 * window adds weight and drops nothing. So the answer is the largest {@link weightInWindow} evaluated at each
 * admission instant, which is what a bound over every possible window reduces to.
 */
export function mostWeightInWindow(admissions: readonly Admission[], windowDuration: number): number {
  let most = 0

  for (const admission of admissions) {
    const weight = weightInWindow(admissions, admission.at, windowDuration)

    if (weight > most) {
      most = weight
    }
  }

  return most
}

/** The weight `admissions` holds inside the anchored window `[start, start + windowDuration)`. */
export function weightInGridWindow(admissions: readonly Admission[], start: number, windowDuration: number): number {
  let weight = 0

  for (const admission of admissions) {
    if (admission.at >= start && admission.at < start + windowDuration) {
      weight += admission.weight
    }
  }

  return weight
}
