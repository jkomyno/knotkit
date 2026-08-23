/** A bipartition whose first side always contains vertex 0. */
export type CutPartitions = readonly [left: readonly number[], right: readonly number[]]

/** Result of a caller-budgeted minimum-cut search. */
export interface MinCutResult {
  /** Number of graph edges crossing {@link partitions}. */
  readonly cutSize: number
  /** Canonical partition of every original vertex, with vertex 0 on the left. */
  readonly partitions: CutPartitions
  /** Number of independent top-level trials executed. */
  readonly trials: number
  /** 1-based trial on which the returned cut size first appeared. */
  readonly discoveryTrial: number
}
