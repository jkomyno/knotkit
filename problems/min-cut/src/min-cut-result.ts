import type { TrialCount } from './trial-count'

/**
 * A bipartition of the original vertices whose first side always contains
 * vertex 0. Both sides are sorted ascending and frozen, so two results with
 * the same cut compare equal structurally regardless of which contraction
 * produced them.
 */
export type CutPartitions = readonly [left: readonly number[], right: readonly number[]]

/**
 * The outcome of one caller-budgeted minimum-cut search.
 *
 * Every solver in this package returns this shape, so Karger and
 * Karger-Stein are directly comparable. `cutSize` is exact for the returned
 * partition, but only a minimum with the probability the caller's trial
 * budget buys: a randomized solver reports the best cut it saw, not a
 * certificate. `trials` and `discoveryTrial` make that budget, and how much
 * of it was needed, visible to the caller.
 */
export interface MinCutResult {
  /** Number of graph edges crossing {@link partitions}, counting parallel edges separately. */
  readonly cutSize: number
  /** Canonical partition of every original vertex, with vertex 0 on the left. */
  readonly partitions: CutPartitions
  /** Number of independent top-level trials executed, equal to the requested budget. */
  readonly trials: TrialCount
  /** 1-based trial on which the returned cut size first appeared. */
  readonly discoveryTrial: number
}
