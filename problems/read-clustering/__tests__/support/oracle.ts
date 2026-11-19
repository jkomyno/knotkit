import type { ClusterOptions, SequencingRead } from '../../src/index'

/**
 * An independent clustering written from isONclust's Python formulation: k-mers are strings compared
 * lexicographically, every window is rescanned from scratch, scores multiply each window's correct-base probabilities
 * directly, and the index is a string-keyed map of representative lists. It shares no code with `src/`.
 */

function errorProbability(character: string): number {
  return Math.min(10 ** (-(character.charCodeAt(0) - 33) / 10), 0.79433)
}

/** Each run of one base collapsed to that base, with the run's highest quality character. */
export function referenceCompression(read: Pick<SequencingRead, 'sequence' | 'quality'>): [string, string] {
  let sequence = ''
  let quality = ''
  for (let i = 0; i < read.sequence.length; i += 1) {
    if (i > 0 && read.sequence[i] === read.sequence[i - 1]) {
      if (read.quality[i] > quality[quality.length - 1]) {
        quality = quality.slice(0, -1) + read.quality[i]
      }
    } else {
      sequence += read.sequence[i]
      quality += read.quality[i]
    }
  }
  return [sequence, quality]
}

/** Every window's leftmost smallest k-mer string, kept when its position differs from the previous window's. */
export function referenceMinimizers(sequence: string, kmerLength: number, windowLength: number): [string, number][] {
  const kmers: string[] = []
  for (let i = 0; i + kmerLength <= sequence.length; i += 1) {
    kmers.push(sequence.slice(i, i + kmerLength))
  }
  const span = Math.min(windowLength - kmerLength + 1, kmers.length)
  const output: [string, number][] = []
  if (span < 1) {
    return output
  }
  for (let start = 0; start + span <= kmers.length; start += 1) {
    let best = start
    for (let i = start + 1; i < start + span; i += 1) {
      if (kmers[i] < kmers[best]) {
        best = i
      }
    }
    if (output.at(-1)?.[1] !== best) {
      output.push([kmers[best], best])
    }
  }
  return output
}

/** The sum over k-mers of the product of their bases' correct-call probabilities. */
export function referenceScore(quality: string, kmerLength: number): number {
  let total = 0
  for (let start = 0; start + kmerLength <= quality.length; start += 1) {
    let product = 1
    for (let i = start; i < start + kmerLength; i += 1) {
      product *= 1 - errorProbability(quality[i])
    }
    total += product
  }
  return total
}

/** Cluster ids by input position, with representatives numbered in creation order. */
export function referenceClusters(reads: readonly SequencingRead[], options: ClusterOptions): number[] {
  const { kmerLength: k, windowLength: w } = options
  const scores = reads.map((read) => referenceScore(read.quality, k))
  const order = reads.map((_, i) => i).toSorted((a, b) => scores[b] - scores[a] || a - b)
  const database = new Map<string, number[]>()
  const errorRates: number[] = []
  const clusters: number[] = Array.from({ length: reads.length }, () => -1)

  for (const readIndex of order) {
    const [sequence, quality] = referenceCompression(reads[readIndex])
    const minimizers = referenceMinimizers(sequence, k, w)
    const errorRate = Math.min(
      0.15,
      Math.max(0.01, Array.from(quality, errorProbability).reduce((sum, p) => sum + p, 0) / quality.length),
    )

    const hits = new Map<number, number[]>()
    minimizers.forEach(([kmer], i) => {
      for (const representative of database.get(kmer) ?? []) {
        hits.set(representative, [...(hits.get(representative) ?? []), i])
      }
    })
    const strength = (representative: number): [number, number] => {
      const indices = hits.get(representative)!
      return [indices.length, indices.reduce((sum, i) => sum + minimizers[i][1], 0)]
    }
    const ranked = [...hits.keys()].toSorted((a, b) => {
      const [countA, sumA] = strength(a)
      const [countB, sumB] = strength(b)
      return countB - countA || sumB - sumA || a - b
    })

    let assigned = -1
    const top = ranked.length === 0 ? 0 : strength(ranked[0])[0]
    if (top >= options.minimumSharedMinimizers) {
      for (const representative of ranked) {
        const indices = hits.get(representative)!
        if (indices.length < options.minimumSharedFraction * top || indices.length < options.minimumSharedMinimizers) {
          break
        }
        const shared = ((1 - errorRate) * (1 - errorRates[representative])) ** k
        const miss = Array.from({ length: minimizers.length }, () => 1 - shared)
        const product = (from: number, to: number): number => miss.slice(from, to).reduce((p, q) => p * q, 1)
        const gaps = [
          product(0, indices[0]),
          ...indices.slice(1).map((index, j) => product(indices[j] + 1, index)),
          product(indices[indices.length - 1] + 1, minimizers.length),
        ]
        let mapped = 0
        indices.forEach((index, j) => {
          if (gaps[j] >= options.minimumGapProbability) {
            mapped += minimizers[index][1] - (j === 0 ? 0 : minimizers[indices[j - 1]][1])
          }
        })
        if (gaps[gaps.length - 1] >= options.minimumGapProbability) {
          mapped += sequence.length - minimizers[indices[indices.length - 1]][1]
        }
        if (mapped / sequence.length > options.mappedFraction) {
          assigned = representative
          break
        }
      }
    }

    if (assigned < 0) {
      assigned = errorRates.length
      errorRates.push(errorRate)
      for (const [kmer] of minimizers) {
        const list = database.get(kmer) ?? []
        if (list.at(-1) !== assigned) {
          list.push(assigned)
        }
        database.set(kmer, list)
      }
    }
    clusters[readIndex] = assigned
  }
  return clusters
}
