/** The direction in which one finite numeric score improves on another. */
export type Objective = 'minimize' | 'maximize'

/** Compare validated scores from best to worst for an objective. */
export function compareScores(left: number, right: number, objective: Objective): number {
  if (left === right) {
    return 0
  }

  if (objective === 'minimize') {
    return left < right ? -1 : 1
  }

  return left > right ? -1 : 1
}

/** Report whether a validated score strictly improves on another. */
export function isBetterScore(candidate: number, incumbent: number, objective: Objective): boolean {
  return compareScores(candidate, incumbent, objective) < 0
}
