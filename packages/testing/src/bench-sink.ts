/**
 * Create the one-element scratch slot a benchmark body writes its result into.
 *
 * A benchmark whose body computes something nobody reads is a benchmark of the
 * optimiser: a modern JIT drops the work and the reported time collapses. Every
 * timed body in this tree therefore ends by writing one number into a typed
 * array the harness also reads after the run, which is enough to keep the work
 * observable without allocating per iteration.
 *
 * `Float64Array` rather than a plain object so the store cannot be elided by
 * escape analysis, and length one so a body may reuse a single instance across
 * cases.
 *
 * @example
 * ```ts
 * import { benchmarkSink } from '@knotkit/testing'
 *
 * const sink = benchmarkSink()
 *
 * bench('drain', () => {
 *   let checksum = 0
 *   while (heap.size > 0) checksum += heap.pop()
 *   sink[0] = checksum
 * })
 * ```
 */
export function benchmarkSink(): Float64Array {
  return new Float64Array(1)
}
