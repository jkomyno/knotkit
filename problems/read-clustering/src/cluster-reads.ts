import type { MinimizerIndexFactory, MinimizerWindowFactory } from './injection'
import { assertFraction, assertMinimumShared, assertReads, assertWindow } from './internal/validation'
import type { MinimizerIndex } from './minimizer-index'
import { compressHomopolymers, minimizerScan } from './minimizers'
import type { SequencingRead } from './reads'

/** The thresholds of isONclust's minimizer-mapping step, under the names this package settles. */
export interface ClusterOptions {
  /** Bases per k-mer, 1 … 15. */
  readonly kmerLength: number
  /** Bases per minimizer window, at least `kmerLength`. */
  readonly windowLength: number
  /** Shared minimizers the best representative needs before any is considered. */
  readonly minimumSharedMinimizers: number
  /** A representative is tried only while its shared count is at least this fraction of the best one's. */
  readonly minimumHitFraction: number
  /** A read joins a representative when more than this fraction of its compressed length is mapped. */
  readonly mappedFraction: number
  /** A run of unshared minimizers still counts as mapped while its probability under a shared origin stays at least this. */
  readonly minimumGapProbability: number
}

/** isONclust's `--ont` preset: 13-mers in 20-base windows. */
export const NANOPORE_CLUSTER_OPTIONS: ClusterOptions = Object.freeze({
  kmerLength: 13,
  windowLength: 20,
  minimumSharedMinimizers: 5,
  minimumHitFraction: 0.8,
  mappedFraction: 0.7,
  minimumGapProbability: 0.1,
})

/** isONclust's `--isoseq` preset: 15-mers in 50-base windows. */
export const ISOSEQ_CLUSTER_OPTIONS: ClusterOptions = Object.freeze({
  ...NANOPORE_CLUSTER_OPTIONS,
  kmerLength: 15,
  windowLength: 50,
})

/** The two injected structures one clustering run builds. */
export interface ReadClusteringLayout {
  readonly createIndex: MinimizerIndexFactory
  readonly createWindow: MinimizerWindowFactory
}

/** The outcome of one clustering run. */
export interface ReadClusters {
  /** Cluster id of each read, in input order. */
  readonly clusters: Uint32Array
  /** Input position of each cluster's representative, by cluster id. */
  readonly representatives: Uint32Array
  /** Input positions in the order they were clustered: descending expected error-free k-mers, ties by position. */
  readonly order: Uint32Array
  /** The index the run grew, holding one representative per cluster. */
  readonly index: MinimizerIndex
}

/** isONclust caps a Phred character's error probability here, so a quality of `!` still leaves a k-mer some chance. */
const MAX_ERROR_PROBABILITY = 0.79433
const MIN_ERROR_RATE = 0.01
const MAX_ERROR_RATE = 0.15

const ERROR_PROBABILITY = new Float64Array(127)
const LOG_CORRECT_PROBABILITY = new Float64Array(127)
for (let code = 33; code < 127; code += 1) {
  ERROR_PROBABILITY[code] = Math.min(10 ** (-(code - 33) / 10), MAX_ERROR_PROBABILITY)
  LOG_CORRECT_PROBABILITY[code] = Math.log1p(-ERROR_PROBABILITY[code])
}

/**
 * The expected number of k-mers with no sequencing error, summed over every k-mer of the read from its Phred+33
 * qualities. isONclust clusters the reads with the highest value first, so reliable reads become representatives.
 *
 * O(n) for n bases. Zero for a read shorter than `kmerLength`.
 */
export function expectedErrorFreeKmers(quality: string, kmerLength: number): number {
  if (quality.length < kmerLength) {
    return 0
  }
  let window = 0
  for (let i = 0; i < kmerLength; i += 1) {
    window += LOG_CORRECT_PROBABILITY[quality.charCodeAt(i)]
  }
  let total = Math.exp(window)
  for (let i = kmerLength; i < quality.length; i += 1) {
    window +=
      LOG_CORRECT_PROBABILITY[quality.charCodeAt(i)] - LOG_CORRECT_PROBABILITY[quality.charCodeAt(i - kmerLength)]
    total += Math.exp(window)
  }
  return total
}

function meanErrorRate(quality: string): number {
  let total = 0
  for (let i = 0; i < quality.length; i += 1) {
    total += ERROR_PROBABILITY[quality.charCodeAt(i)]
  }
  return quality.length === 0 ? 0 : total / quality.length
}

function clampErrorRate(rate: number): number {
  return Math.min(MAX_ERROR_RATE, Math.max(MIN_ERROR_RATE, rate))
}

function assertOptions(options: ClusterOptions): void {
  assertWindow(options.kmerLength, options.windowLength)
  assertMinimumShared(options.minimumSharedMinimizers)
  assertFraction('minimumHitFraction', options.minimumHitFraction)
  assertFraction('mappedFraction', options.mappedFraction)
  assertFraction('minimumGapProbability', options.minimumGapProbability)
}

/**
 * Cluster reads greedily around representatives, after isONclust's minimizer-mapping step.
 *
 * Reads are visited by descending {@link expectedErrorFreeKmers}. Each is homopolymer-compressed, reduced to its
 * minimizers, and looked up in the index. Representatives sharing enough minimizers are tried in order of shared
 * count, then summed hit position, then id; the first under which more than `mappedFraction` of the read is covered
 * by hits and plausible gaps takes the read. Otherwise the read becomes a new representative and its minimizers enter
 * the index. isONclust's alignment fallback is not run.
 *
 * O(n) per read for the scan plus the postings visited, and O(c log c) to order the c candidate representatives.
 *
 * @throws {ReadClusteringInvalidInputError} With `INVALID_READ` for a read breaking the {@link SequencingRead} rules,
 * or `INVALID_OPTIONS` for an option outside its range.
 */
export function clusterReads(
  reads: readonly SequencingRead[],
  layout: ReadClusteringLayout,
  options: ClusterOptions = NANOPORE_CLUSTER_OPTIONS,
): ReadClusters {
  assertOptions(options)
  assertReads(reads)
  const { kmerLength, windowLength, minimumSharedMinimizers, minimumHitFraction, mappedFraction } = options
  const { minimumGapProbability } = options

  const scores = Float64Array.from(reads, (read) => expectedErrorFreeKmers(read.quality, kmerLength))
  const order = Uint32Array.from(reads.keys()).toSorted((a, b) => scores[b] - scores[a] || a - b)

  const scan = minimizerScan(layout.createWindow)
  const index = layout.createIndex()
  const clusters = new Uint32Array(reads.length)
  const representatives: number[] = []
  const representativeErrorRates: number[] = []

  let hitCounts = new Int32Array(64)
  let positionSums = new Float64Array(64)
  let slots = new Int32Array(64).fill(-1)
  let eventRepresentatives = new Int32Array(1024)
  let eventMinimizers = new Int32Array(1024)
  let grouped = new Int32Array(1024)
  const touched: number[] = []
  let eventCount = 0
  let current = 0
  let currentPosition = 0

  const visit = (representative: number): void => {
    if (hitCounts[representative] === 0) {
      touched.push(representative)
    }
    hitCounts[representative] += 1
    positionSums[representative] += currentPosition
    if (eventCount === eventRepresentatives.length) {
      const nextRepresentatives = new Int32Array(eventCount * 2)
      const nextMinimizers = new Int32Array(eventCount * 2)
      nextRepresentatives.set(eventRepresentatives)
      nextMinimizers.set(eventMinimizers)
      eventRepresentatives = nextRepresentatives
      eventMinimizers = nextMinimizers
      grouped = new Int32Array(eventCount * 2)
    }
    eventRepresentatives[eventCount] = representative
    eventMinimizers[eventCount] = current
    eventCount += 1
  }

  const byStrength = (a: number, b: number): number =>
    hitCounts[b] - hitCounts[a] || positionSums[b] - positionSums[a] || a - b

  for (const readIndex of order) {
    const compressed = compressHomopolymers(reads[readIndex])
    const { keys, positions } = scan(compressed.sequence, kmerLength, windowLength)
    const errorRate = clampErrorRate(meanErrorRate(compressed.quality))

    eventCount = 0
    for (let i = 0; i < keys.length; i += 1) {
      current = i
      currentPosition = positions[i]
      index.forEachPosting(keys[i], visit)
    }

    let best = 0
    for (const representative of touched) {
      best = Math.max(best, hitCounts[representative])
    }

    let assigned = -1
    if (best >= minimumSharedMinimizers) {
      const floor = Math.max(minimumSharedMinimizers, minimumHitFraction * best)
      const candidates = touched.filter((representative) => hitCounts[representative] >= floor).toSorted(byStrength)

      let offset = 0
      for (const representative of candidates) {
        slots[representative] = offset
        offset += hitCounts[representative]
      }
      for (let event = 0; event < eventCount; event += 1) {
        const representative = eventRepresentatives[event]
        if (slots[representative] >= 0) {
          grouped[slots[representative]] = eventMinimizers[event]
          slots[representative] += 1
        }
      }

      const length = compressed.sequence.length
      for (const representative of candidates) {
        const end = slots[representative]
        const start = end - hitCounts[representative]
        const errorFree = (1 - errorRate) * (1 - representativeErrorRates[representative])
        const missProbability = 1 - errorFree ** kmerLength
        let mapped = 0
        let previousMinimizer = -1
        let previousPosition = 0
        for (let hit = start; hit < end; hit += 1) {
          const minimizer = grouped[hit]
          if (missProbability ** (minimizer - previousMinimizer - 1) >= minimumGapProbability) {
            mapped += positions[minimizer] - previousPosition
          }
          previousMinimizer = minimizer
          previousPosition = positions[minimizer]
        }
        if (missProbability ** (keys.length - 1 - previousMinimizer) >= minimumGapProbability) {
          mapped += length - previousPosition
        }
        if (mapped / length > mappedFraction) {
          assigned = representative
          break
        }
      }
      for (const representative of candidates) {
        slots[representative] = -1
      }
    }

    for (const representative of touched) {
      hitCounts[representative] = 0
      positionSums[representative] = 0
    }
    touched.length = 0

    if (assigned < 0) {
      assigned = index.add(keys)
      representatives.push(readIndex)
      representativeErrorRates.push(errorRate)
      if (assigned === hitCounts.length) {
        hitCounts = new Int32Array(assigned * 2)
        positionSums = new Float64Array(assigned * 2)
        slots = new Int32Array(assigned * 2).fill(-1)
      }
    }
    clusters[readIndex] = assigned
  }

  return Object.freeze({ clusters, representatives: Uint32Array.from(representatives), order, index })
}
