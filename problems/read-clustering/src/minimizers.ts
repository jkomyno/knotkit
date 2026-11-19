import type { MinimizerWindowFactory } from './injection'
import { assertWindow } from './internal/validation'
import type { SequencingRead } from './reads'

/** A read's minimizers in sequence order: two-bit k-mer codes and the k-mer start offsets they were found at. */
export interface Minimizers {
  /** Two-bit codes, `A` = 0 through `T` = 3, most significant base first, so numeric order is lexicographic order. */
  readonly keys: readonly number[]
  /** Zero-based k-mer start offsets, strictly increasing. */
  readonly positions: readonly number[]
}

/**
 * Select the leftmost smallest k-mer of every window of `windowLength` bases, emitting it again only when its
 * position changes. A sequence shorter than one window yields the smallest of its k-mers; one shorter than
 * `kmerLength` yields none.
 *
 * @throws {ReadClusteringInvalidInputError} With `INVALID_OPTIONS` unless `kmerLength` is an integer in 1 … 15 and
 * `windowLength` an integer of at least `kmerLength`.
 */
export type MinimizerScan = (sequence: string, kmerLength: number, windowLength: number) => Minimizers

const BASE_CODES = new Int8Array(128).fill(-1)
BASE_CODES['A'.charCodeAt(0)] = 0
BASE_CODES['C'.charCodeAt(0)] = 1
BASE_CODES['G'.charCodeAt(0)] = 2
BASE_CODES['T'.charCodeAt(0)] = 3

/**
 * Collapse every run of one base to a single base, keeping the run's highest quality character.
 *
 * isONclust compresses before it selects minimizers, because a long-read basecaller most often errs on the length of a
 * homopolymer. The run's best quality stands for the compressed base.
 */
export function compressHomopolymers(read: Pick<SequencingRead, 'sequence' | 'quality'>): {
  readonly sequence: string
  readonly quality: string
} {
  const { sequence, quality } = read
  let bases = ''
  let qualities = ''
  let start = 0
  while (start < sequence.length) {
    let end = start + 1
    let best = quality.charCodeAt(start)
    while (end < sequence.length && sequence[end] === sequence[start]) {
      best = Math.max(best, quality.charCodeAt(end))
      end += 1
    }
    bases += sequence[start]
    qualities += String.fromCharCode(best)
    start = end
  }
  return { sequence: bases, quality: qualities }
}

/**
 * Create a scan that keeps up to one window of candidate offsets in a monotonic deque: O(n) comparisons for n bases,
 * O(n) for the k-mer codes, and O(window) deque slots.
 */
export function minimizerScan(createWindow: MinimizerWindowFactory): MinimizerScan {
  return (sequence, kmerLength, windowLength) => {
    assertWindow(kmerLength, windowLength)
    const keys: number[] = []
    const positions: number[] = []
    const kmerCount = sequence.length - kmerLength + 1
    if (kmerCount < 1) {
      return { keys, positions }
    }

    const mask = 4 ** kmerLength - 1
    const codes = new Uint32Array(kmerCount)
    let code = 0
    for (let i = 0; i < sequence.length; i += 1) {
      code = ((code << 2) | BASE_CODES[sequence.charCodeAt(i)]) & mask
      if (i >= kmerLength - 1) {
        codes[i - kmerLength + 1] = code
      }
    }

    const span = Math.min(windowLength - kmerLength + 1, kmerCount)
    const candidates = createWindow()
    let previous = -1
    for (let i = 0; i < kmerCount; i += 1) {
      if (candidates.size && candidates.peekFront() === i - span) {
        candidates.popFront()
      }
      while (candidates.size && codes[i] < codes[candidates.peekBack()]) {
        candidates.popBack()
      }
      candidates.pushBack(i)
      if (i < span - 1) {
        continue
      }
      const minimum = candidates.peekFront()
      if (minimum !== previous) {
        keys.push(codes[minimum])
        positions.push(minimum)
        previous = minimum
      }
    }
    return { keys, positions }
  }
}
