/**
 * Every minimizer index layout, in recommended order. `inline-singleton` leads because most minimizers belong to one
 * representative; `map-of-sets` mirrors the Python reference, `map-of-arrays` the Rust port before it inlined
 * short lists, and `rebuilt-inverted-index` serves the same contract from `@knotkit/inverted-index`, which is built
 * once, by rebuilding it as representatives arrive.
 */
export const MINIMIZER_INDEX_KINDS: readonly [
  'inline-singleton',
  'map-of-sets',
  'map-of-arrays',
  'rebuilt-inverted-index',
] = Object.freeze(['inline-singleton', 'map-of-sets', 'map-of-arrays', 'rebuilt-inverted-index'] as const)

/** The discriminant of a {@link MinimizerIndex} layout. */
export type MinimizerIndexKind = (typeof MINIMIZER_INDEX_KINDS)[number]

/**
 * A growing map from minimizer to the cluster representatives that hold it.
 *
 * Representatives receive dense ids `0, 1, 2, …` in the order `add` sees them, so every posting list is ascending
 * and a repeated minimizer within one representative contributes one posting. Nothing is ever deleted: a greedy
 * clustering only creates representatives.
 */
export interface MinimizerIndex {
  readonly kind: MinimizerIndexKind
  /** Distinct minimizers held. */
  readonly size: number
  /** Representatives added so far, including those with no minimizer. */
  readonly representativeCount: number
  /** Distinct (minimizer, representative) associations. */
  readonly postingCount: number
  /** Add one representative holding `keys` and return its id. Amortized cost is per layout. */
  readonly add: (keys: readonly number[]) => number
  /** Visit every representative holding `key`, in ascending id order. */
  readonly forEachPosting: (key: number, visit: (representative: number) => void) => void
}

/**
 * The Python reference's shape: one `Set` per minimizer.
 *
 * Expected O(1) per added key and per visited posting. Every minimizer pays for a `Set` even when it holds one id.
 */
export function mapOfSetsMinimizerIndex(): MinimizerIndex {
  const postings = new Map<number, Set<number>>()
  let representativeCount = 0
  let postingCount = 0
  return Object.freeze({
    kind: 'map-of-sets',
    get size() {
      return postings.size
    },
    get representativeCount() {
      return representativeCount
    },
    get postingCount() {
      return postingCount
    },
    add: (keys: readonly number[]) => {
      const id = representativeCount
      representativeCount += 1
      for (const key of keys) {
        let representatives = postings.get(key)
        if (representatives === undefined) {
          representatives = new Set()
          postings.set(key, representatives)
        }
        const before = representatives.size
        representatives.add(id)
        postingCount += representatives.size - before
      }
      return id
    },
    forEachPosting: (key: number, visit: (representative: number) => void) => {
      const representatives = postings.get(key)
      if (representatives !== undefined) {
        for (const representative of representatives) {
          visit(representative)
        }
      }
    },
  } as const)
}

/**
 * One array per minimizer. Ids arrive in ascending order, so comparing with the last element removes repeats.
 *
 * Expected O(1) amortized per added key and O(1) per visited posting.
 */
export function mapOfArraysMinimizerIndex(): MinimizerIndex {
  const postings = new Map<number, number[]>()
  let representativeCount = 0
  let postingCount = 0
  return Object.freeze({
    kind: 'map-of-arrays',
    get size() {
      return postings.size
    },
    get representativeCount() {
      return representativeCount
    },
    get postingCount() {
      return postingCount
    },
    add: (keys: readonly number[]) => {
      const id = representativeCount
      representativeCount += 1
      for (const key of keys) {
        const representatives = postings.get(key)
        if (representatives === undefined) {
          postings.set(key, [id])
          postingCount += 1
        } else if (representatives[representatives.length - 1] !== id) {
          representatives.push(id)
          postingCount += 1
        }
      }
      return id
    },
    forEachPosting: (key: number, visit: (representative: number) => void) => {
      const representatives = postings.get(key)
      if (representatives !== undefined) {
        for (let i = 0; i < representatives.length; i += 1) {
          visit(representatives[i])
        }
      }
    },
  } as const)
}

/**
 * A minimizer held by one representative stores that id as the map value itself; a second id promotes it to an array.
 *
 * The Rust port measured 65.9% of minimizers with one posting and inlined up to two in a `SmallVec`. A JavaScript
 * `Map` value is a tagged word, so one id is the inline capacity that costs nothing extra. Expected O(1) amortized per
 * added key and O(1) per visited posting.
 */
export function inlineSingletonMinimizerIndex(): MinimizerIndex {
  const postings = new Map<number, number | number[]>()
  let representativeCount = 0
  let postingCount = 0
  return Object.freeze({
    kind: 'inline-singleton',
    get size() {
      return postings.size
    },
    get representativeCount() {
      return representativeCount
    },
    get postingCount() {
      return postingCount
    },
    add: (keys: readonly number[]) => {
      const id = representativeCount
      representativeCount += 1
      for (const key of keys) {
        const representatives = postings.get(key)
        if (representatives === undefined) {
          postings.set(key, id)
          postingCount += 1
        } else if (typeof representatives === 'number') {
          if (representatives !== id) {
            postings.set(key, [representatives, id])
            postingCount += 1
          }
        } else if (representatives[representatives.length - 1] !== id) {
          representatives.push(id)
          postingCount += 1
        }
      }
      return id
    },
    forEachPosting: (key: number, visit: (representative: number) => void) => {
      const representatives = postings.get(key)
      if (representatives === undefined) {
        return
      }
      if (typeof representatives === 'number') {
        visit(representatives)
        return
      }
      for (let i = 0; i < representatives.length; i += 1) {
        visit(representatives[i])
      }
    },
  } as const)
}
