import { positionDeque } from './injectables'
import type { MinimizerIndexFactory } from './injection'
import { FIRST_PHRED, LAST_PHRED, assertClusterOptions, assertReads } from './internal/validation'
import type { MinimizerIndex } from './minimizer-index'
import { compressHomopolymers, minimizerScan } from './minimizers'
import type { SequencingRead } from './reads'

/** The thresholds of isONclust's minimizer-mapping step, under the names this package settles. */
export interface ClusterOptions {
  /** Bases per k-mer, 1 … 15. */
  readonly kmerLength: number
  /** Bases per minimizer window, at least `kmerLength`. */
  readonly windowLength: number
  /** Minimizers the best representative must share with a read before any representative is tried. */
  readonly minimumSharedMinimizers: number
  /** A representative is tried only while it shares at least this fraction of the best representative's count. */
  readonly minimumSharedFraction: number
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
  minimumSharedFraction: 0.8,
  mappedFraction: 0.7,
  minimumGapProbability: 0.1,
})

/** isONclust's `--isoseq` preset: 15-mers in 50-base windows. */
export const ISOSEQ_CLUSTER_OPTIONS: ClusterOptions = Object.freeze({
  ...NANOPORE_CLUSTER_OPTIONS,
  kmerLength: 15,
  windowLength: 50,
})

export interface ReadClusters {
  /** Cluster id of each read, in input order. */
  readonly clusters: Uint32Array
  /** Input position of each cluster's representative, by cluster id. */
  readonly representatives: Uint32Array
  /** The index the run grew, holding one representative per cluster. */
  readonly index: MinimizerIndex
}

/** isONclust caps a Phred character's error probability here, so a quality of `!` still leaves a k-mer some chance. */
const MAX_ERROR_PROBABILITY = 0.79433
const MIN_ERROR_RATE = 0.01
const MAX_ERROR_RATE = 0.15

const ERROR_PROBABILITY = new Float64Array(LAST_PHRED + 1)
const LOG_CORRECT_PROBABILITY = new Float64Array(LAST_PHRED + 1)

for (let code = FIRST_PHRED; code <= LAST_PHRED; code += 1) {
  ERROR_PROBABILITY[code] = Math.min(10 ** (-(code - FIRST_PHRED) / 10), MAX_ERROR_PROBABILITY)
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

  let kmerLogCorrect = 0

  for (let i = 0; i < kmerLength; i += 1) {
    kmerLogCorrect += LOG_CORRECT_PROBABILITY[quality.charCodeAt(i)]
  }

  let total = Math.exp(kmerLogCorrect)

  for (let i = kmerLength; i < quality.length; i += 1) {
    kmerLogCorrect +=
      LOG_CORRECT_PROBABILITY[quality.charCodeAt(i)] - LOG_CORRECT_PROBABILITY[quality.charCodeAt(i - kmerLength)]
    total += Math.exp(kmerLogCorrect)
  }

  return total
}

/** The mean per-base error probability of a non-empty quality string, clamped as isONclust clamps its table lookup. */
function readErrorRate(quality: string): number {
  let total = 0

  for (let i = 0; i < quality.length; i += 1) {
    total += ERROR_PROBABILITY[quality.charCodeAt(i)]
  }

  return Math.min(MAX_ERROR_RATE, Math.max(MIN_ERROR_RATE, total / quality.length))
}

/**
 * Cluster reads greedily around representatives, after isONclust's minimizer-mapping step.
 *
 * Reads are visited by descending {@link expectedErrorFreeKmers}. Each is homopolymer-compressed, reduced to its
 * minimizers, and looked up in the index. Representatives sharing enough minimizers are tried in order of shared
 * count, then summed shared position, then id; the first under which more than `mappedFraction` of the read is
 * covered by shared minimizers and plausible gaps takes the read. Otherwise the read becomes a new representative and
 * its minimizers enter the index. isONclust's alignment fallback is not run.
 *
 * O(n) per read for the scan plus the postings visited, and O(c log c) to order the c candidate representatives.
 *
 * @throws {ReadClusteringInvalidInputError} With `INVALID_READ` for a read breaking the {@link SequencingRead} rules,
 * or `INVALID_OPTIONS` for an option outside its range.
 */
export function clusterReads(
  reads: readonly SequencingRead[],
  createIndex: MinimizerIndexFactory,
  options: ClusterOptions = NANOPORE_CLUSTER_OPTIONS,
): ReadClusters {
  assertClusterOptions(options)
  assertReads(reads)
  const {
    kmerLength,
    windowLength,
    minimumSharedMinimizers,
    minimumSharedFraction,
    mappedFraction,
    minimumGapProbability,
  } = options
  const scores = Float64Array.from(reads, (read) => expectedErrorFreeKmers(read.quality, kmerLength))
  const order = Uint32Array.from(reads.keys()).toSorted((a, b) => scores[b] - scores[a] || a - b)
  const scan = minimizerScan(positionDeque)
  const index = createIndex()
  const clusters = new Uint32Array(reads.length)
  const representatives: number[] = []
  const representativeErrorRates: number[] = []
  const sharedCounts = new Int32Array(reads.length)
  const sharedPositionSums = new Float64Array(reads.length)
  const slots = new Int32Array(reads.length)
  const touched: number[] = []

  // One match per (representative, minimizer ordinal) pair the read's lookups visit, in visit order.
  let matchRepresentatives = new Int32Array(1024)
  let matchOrdinals = new Int32Array(1024)
  let groupedOrdinals = new Int32Array(1024)
  let matchCount = 0
  let currentOrdinal = 0
  let currentPosition = 0

  const visit = (representative: number): void => {
    if (sharedCounts[representative] === 0) {
      touched.push(representative)
    }

    sharedCounts[representative] += 1
    sharedPositionSums[representative] += currentPosition

    if (matchCount === matchRepresentatives.length) {
      const nextRepresentatives = new Int32Array(matchCount * 2)
      const nextOrdinals = new Int32Array(matchCount * 2)

      nextRepresentatives.set(matchRepresentatives)
      nextOrdinals.set(matchOrdinals)
      matchRepresentatives = nextRepresentatives
      matchOrdinals = nextOrdinals
      groupedOrdinals = new Int32Array(matchCount * 2)
    }

    matchRepresentatives[matchCount] = representative
    matchOrdinals[matchCount] = currentOrdinal
    matchCount += 1
  }
  const byStrength = (a: number, b: number): number =>
    sharedCounts[b] - sharedCounts[a] || sharedPositionSums[b] - sharedPositionSums[a] || a - b

  for (const readIndex of order) {
    const compressed = compressHomopolymers(reads[readIndex])
    const { keys, positions } = scan(compressed.sequence, kmerLength, windowLength)
    const errorRate = readErrorRate(compressed.quality)

    matchCount = 0

    for (let i = 0; i < keys.length; i += 1) {
      currentOrdinal = i
      currentPosition = positions[i]
      index.forEachPosting(keys[i], visit)
    }

    let best = 0

    for (const representative of touched) {
      best = Math.max(best, sharedCounts[representative])
    }

    let assigned = -1

    if (best >= minimumSharedMinimizers) {
      const floor = Math.max(minimumSharedMinimizers, minimumSharedFraction * best)
      const candidates = touched.filter((representative) => sharedCounts[representative] >= floor).toSorted(byStrength)

      // Counting sort: each candidate's ordinals land contiguously, still ascending, at slots[candidate].
      let offset = 0

      for (const representative of candidates) {
        slots[representative] = offset
        offset += sharedCounts[representative]
      }

      for (let match = 0; match < matchCount; match += 1) {
        const representative = matchRepresentatives[match]

        if (sharedCounts[representative] >= floor) {
          groupedOrdinals[slots[representative]] = matchOrdinals[match]
          slots[representative] += 1
        }
      }

      const length = compressed.sequence.length

      for (const representative of candidates) {
        const end = slots[representative]
        const start = end - sharedCounts[representative]
        const bothCorrect = (1 - errorRate) * (1 - representativeErrorRates[representative])
        const missProbability = 1 - bothCorrect ** kmerLength

        let mapped = 0
        let previousOrdinal = -1
        let previousPosition = 0

        for (let i = start; i < end; i += 1) {
          const ordinal = groupedOrdinals[i]

          if (missProbability ** (ordinal - previousOrdinal - 1) >= minimumGapProbability) {
            mapped += positions[ordinal] - previousPosition
          }

          previousOrdinal = ordinal
          previousPosition = positions[ordinal]
        }

        if (missProbability ** (keys.length - 1 - previousOrdinal) >= minimumGapProbability) {
          mapped += length - previousPosition
        }

        if (mapped / length > mappedFraction) {
          assigned = representative
          break
        }
      }
    }

    for (const representative of touched) {
      sharedCounts[representative] = 0
      sharedPositionSums[representative] = 0
    }

    touched.length = 0

    if (assigned < 0) {
      assigned = index.add(keys)
      representatives.push(readIndex)
      representativeErrorRates.push(errorRate)
    }

    clusters[readIndex] = assigned
  }

  return Object.freeze({ clusters, representatives: Uint32Array.from(representatives), index })
}
