import { minBinaryHeap } from 'knotkit/heap'
import { TermIndexInvalidInputError } from './errors'

/** One exact term's occurrence count in a document. */
export interface TermPosting {
  readonly id: number
  readonly count: number
}

/** One document's summed BM25 score over the distinct matching query terms. */
export interface TermHit {
  readonly id: number
  readonly score: number
}

export interface TermSearchOptions {
  /** Maximum number of hits. Defaults to 10. Zero yields no hits. */
  readonly limit?: number
  /** Restricts hits before ranking. Corpus statistics still include every indexed document. */
  readonly eligibleIds?: Pick<ReadonlySet<number>, 'has'>
}

/** A read-only counted inverted index. Document IDs are zero-based input positions. */
export interface TermIndex {
  /** Number of distinct terms. */
  readonly size: number
  /** Number of documents, including those with no terms. */
  readonly documentCount: number
  /** Total token occurrences, including repeats. */
  readonly tokenCount: number
  /** Tokens per document, or zero if there are no documents. */
  readonly averageDocumentLength: number
  /** Iterate distinct terms in first-seen order. */
  readonly keys: () => IterableIterator<string>
  /** Number of tokens in a document. Returns undefined for an absent ID. O(1). */
  readonly documentLength: (id: number) => number | undefined
  /** Number of documents containing the term. Returns zero for an absent term. Expected O(1). */
  readonly documentFrequency: (term: string) => number
  /** Iterate the term's counted postings in ascending document ID order. */
  readonly postings: (term: string) => IterableIterator<TermPosting>
  /**
   * Rank documents matching any supplied exact term. Ties in score favor lower IDs.
   * Repeated query terms contribute once. The returned array and hits are independent of the index.
   * @throws {TermIndexInvalidInputError} With `INVALID_LIMIT` for a limit outside the nonnegative safe integers
   * or `INVALID_TERMS` for an argument other than an array of strings. Eligibility accessor errors propagate.
   */
  readonly search: (terms: readonly string[], options?: TermSearchOptions) => readonly TermHit[]
}

const MAX_UINT32 = 0xffff_ffff
const DEFAULT_LIMIT = 10
const K1 = 1.2
const B = 0.75

function capacityError(detail: string): TermIndexInvalidInputError {
  return new TermIndexInvalidInputError('MAX_CAPACITY_EXCEEDED', detail)
}

function assertTermArray(terms: readonly string[]): void {
  if (!Array.isArray(terms)) {
    throw new TermIndexInvalidInputError('INVALID_TERMS', 'Pass an array of tokens.')
  }
}

function assertTerm(term: string): void {
  if (typeof term !== 'string') {
    throw new TermIndexInvalidInputError('INVALID_TERMS', 'Every token must be a string.')
  }
}

function packedColumn(length: number): Uint32Array {
  try {
    return new Uint32Array(length)
  } catch (error) {
    if (error instanceof RangeError) {
      throw capacityError(error.message)
    }

    throw error
  }
}

function pack<R>(records: Iterable<R>, termsOf: (record: R, id: number) => readonly string[]) {
  const ordinals = new Map<string, number>()
  const sizes: number[] = []
  const latest: number[] = []
  const postingTerms: number[] = []
  const postingIds: number[] = []
  const postingCounts: number[] = []
  const documentLengths: number[] = []

  let tokenCount = 0

  function intern(term: string): number {
    const known = ordinals.get(term)

    if (known !== undefined) {
      return known
    }

    const ordinal = ordinals.size

    try {
      ordinals.set(term, ordinal)
    } catch (error) {
      if (error instanceof RangeError) {
        throw capacityError(error.message)
      }

      throw error
    }

    return ordinal
  }

  for (const record of records) {
    const id = documentLengths.length

    if (id === MAX_UINT32) {
      throw capacityError('The document count exceeds the 32-bit limit.')
    }

    const terms = termsOf(record, id)

    assertTermArray(terms)
    let length = 0

    for (const term of terms) {
      assertTerm(term)

      if (length === MAX_UINT32) {
        throw capacityError('A document length exceeds the 32-bit limit.')
      }

      length += 1
      const ordinal = intern(term)
      const previous = latest[ordinal]

      if (previous !== undefined && postingIds[previous] === id) {
        postingCounts[previous] += 1
      } else {
        if (postingIds.length === MAX_UINT32) {
          throw capacityError('The posting count exceeds the 32-bit offset limit.')
        }

        latest[ordinal] = postingIds.length
        sizes[ordinal] = (sizes[ordinal] ?? 0) + 1
        postingTerms.push(ordinal)
        postingIds.push(id)
        postingCounts.push(1)
      }
    }

    if (tokenCount > Number.MAX_SAFE_INTEGER - length) {
      throw capacityError('The corpus token count exceeds the safe integer limit.')
    }

    tokenCount += length
    documentLengths.push(length)
  }

  const offsets = packedColumn(ordinals.size + 1)
  const ids = packedColumn(postingIds.length)
  const counts = packedColumn(postingIds.length)
  const lengths = packedColumn(documentLengths.length)

  lengths.set(documentLengths)
  let end = 0

  for (let ordinal = 0; ordinal < sizes.length; ordinal += 1) {
    end += sizes[ordinal]
    offsets[ordinal] = end
  }

  offsets[ordinals.size] = end

  // Fill each term's row backward so its document IDs retain input order.
  for (let i = postingIds.length - 1; i >= 0; i -= 1) {
    const ordinal = postingTerms[i]
    const position = offsets[ordinal] - 1

    offsets[ordinal] = position
    ids[position] = postingIds[i]
    counts[position] = postingCounts[i]
  }

  return { ordinals, offsets, ids, counts, lengths, tokenCount }
}

function compareWorstFirst(left: TermHit, right: TermHit): number {
  return left.score - right.score || right.id - left.id
}

/**
 * Build a read-only counted index from caller-tokenized documents. The selector runs once per input record.
 * The index retains terms, counts, and document positions. It can discard the source records after construction.
 *
 * Expected O(n + t) build time for n documents and t token occurrences, plus the selector's work.
 * Build workspace and retained storage are O(n + v + p) for v vocabulary terms and p distinct postings.
 *
 * @throws {TermIndexInvalidInputError} With `INVALID_TERMS` for a selector result other than an array of strings
 * or `MAX_CAPACITY_EXCEEDED` when corpus counts or packed storage exceed their bounds.
 * Errors thrown by the input iterable and selector propagate.
 */
export function termIndex<R>(records: Iterable<R>, termsOf: (record: R, id: number) => readonly string[]): TermIndex {
  const { ordinals, offsets, ids, counts, lengths, tokenCount } = pack(records, termsOf)
  const documentCount = lengths.length
  const averageDocumentLength = documentCount === 0 ? 0 : tokenCount / documentCount

  function* postings(term: string): IterableIterator<TermPosting> {
    const ordinal = ordinals.get(term)

    if (ordinal !== undefined) {
      const end = offsets[ordinal + 1]

      for (let i = offsets[ordinal]; i < end; i += 1) {
        yield { id: ids[i], count: counts[i] }
      }
    }
  }

  function search(terms: readonly string[], options?: TermSearchOptions): readonly TermHit[] {
    const requestedLimit = options?.limit
    const limit = requestedLimit === undefined ? DEFAULT_LIMIT : requestedLimit

    if (!Number.isSafeInteger(limit) || limit < 0) {
      throw new TermIndexInvalidInputError('INVALID_LIMIT', 'The hit limit must be a nonnegative safe integer.')
    }

    assertTermArray(terms)
    const query = new Set<number>()

    for (const term of terms) {
      assertTerm(term)
      const ordinal = ordinals.get(term)

      if (ordinal !== undefined) {
        query.add(ordinal)
      }
    }

    if (limit === 0 || query.size === 0) {
      return []
    }

    const eligibleIds = options?.eligibleIds
    const scores = new Map<number, number>()

    // Accumulate in index order so query permutations give the same floating-point scores.
    for (const ordinal of [...query].toSorted((left, right) => left - right)) {
      const start = offsets[ordinal]
      const end = offsets[ordinal + 1]
      const frequency = end - start
      const weight = Math.log1p((documentCount - frequency + 0.5) / (frequency + 0.5)) * (K1 + 1)

      for (let position = start; position < end; position += 1) {
        const id = ids[position]

        if (eligibleIds !== undefined && !eligibleIds.has(id)) {
          continue
        }

        const count = counts[position]
        const normalization = K1 * (1 - B + (B * lengths[id]) / averageDocumentLength)
        const score = (weight * count) / (count + normalization)

        scores.set(id, (scores.get(id) ?? 0) + score)
      }
    }

    const top = minBinaryHeap(compareWorstFirst)

    for (const [id, score] of scores) {
      const hit = { id, score }

      if (top.size < limit) {
        top.push(hit)
      } else if (compareWorstFirst(hit, top.peek()) > 0) {
        top.replaceRoot(hit)
      }
    }

    const hits: TermHit[] = []

    for (let i = top.size - 1; i >= 0; i -= 1) {
      hits[i] = top.pop()
    }

    return hits
  }

  return {
    size: ordinals.size,
    documentCount,
    tokenCount,
    averageDocumentLength,
    keys: () => ordinals.keys(),
    documentLength: (id) => lengths[id],
    documentFrequency: (term) => {
      const ordinal = ordinals.get(term)

      return ordinal === undefined ? 0 : offsets[ordinal + 1] - offsets[ordinal]
    },
    postings,
    search,
  }
}
