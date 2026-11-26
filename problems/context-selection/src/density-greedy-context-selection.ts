import type { RandomSource } from 'knotkit/prng'
import { sampleIndices } from 'knotkit/sampling'
import { ContextSelectionInvalidInputError } from './errors'
import { DEQUE_MAX_CAPACITY, arrivalWindow } from './injectables'
import { lazyDensity } from './lazy-density'

/** A candidate with a stable ID and a positive safe-integer token count. */
export interface ContextItem {
  readonly id: string | number
  readonly tokens: number
}

/** An estimate of the per-item input cost under prefix caching. */
export interface PrefixCacheCost<A> {
  /** Expected fraction of this item's tokens served from the prefix cache, evaluated at insertion. */
  readonly hitProbability: (item: A) => number
  /** Price of a cached token relative to an uncached token, in [0, 1]. */
  readonly cachedTokenPrice: number
}

export interface ContextSelectionOptions<A extends ContextItem> {
  /** Maximum sum of selected raw tokens, a nonnegative safe integer. */
  readonly budget: number
  /** Number of arrivals retained, including pending candidates. See `DEQUE_MAX_CAPACITY`. */
  readonly windowWidth: number
  /**
   * Return the nonnegative finite marginal gain of adding the item to the supplied selection.
   * The objective must be monotone and submodular and remain stable throughout an operation.
   * Callbacks run synchronously and must not mutate or reenter the selector.
   */
  readonly marginalGain: (item: A, selected: Iterable<A>) => number
  /** Uniform sample of fitting candidates per refill. Omit to consider every fitting candidate. */
  readonly sampling?: { readonly random: RandomSource; readonly sampleSize: number }
  readonly prefixCache?: PrefixCacheCost<A>
}

export interface ContextSelection<A extends ContextItem> {
  /** Number of selected items. */
  readonly size: number
  /** Raw tokens used by the selection. */
  readonly tokens: number
  /**
   * Add a candidate and return whether it is selected after the update. Its ID and token count
   * must remain stable while it is in the window.
   * @throws {ContextSelectionInvalidInputError} With `DUPLICATE_ID`, `INVALID_TOKENS`,
   * `INVALID_CACHE_PROBABILITY`, or `INVALID_GAIN` when the corresponding input is invalid.
   * @throws {PrngInvalidInputError} With `INVALID_SOURCE_VALUE` from an invalid sample draw.
   * @throws {DequeInvalidInputError} With `MAX_CAPACITY_EXCEEDED` if deque growth exceeds the layout limit or fails allocation.
   */
  // oxlint-disable-next-line knotkit/banned-member -- Context selection uses the streaming verbs in vocabulary.md.
  readonly insert: (item: A) => boolean
  /**
   * Remove a candidate by ID. If it was selected, try to refill the freed space.
   * @throws {ContextSelectionInvalidInputError} With `INVALID_GAIN` from an invalid oracle result.
   * @throws {PrngInvalidInputError} With `INVALID_SOURCE_VALUE` from an invalid sample draw.
   */
  // oxlint-disable-next-line knotkit/banned-member -- Context selection uses the streaming verbs in vocabulary.md.
  readonly remove: (id: A['id']) => boolean
  /**
   * Addition gain for a pending candidate or removal loss for a selected one.
   * Returns undefined for an absent ID. Uses one oracle call for a present ID.
   * @throws {ContextSelectionInvalidInputError} With `INVALID_GAIN` from an invalid oracle result.
   */
  readonly marginalGain: (id: A['id']) => number | undefined
  /**
   * The same gain per effective token. Positive gain at zero effective cost has infinite density.
   * @throws {ContextSelectionInvalidInputError} With `INVALID_GAIN` from an invalid oracle result.
   */
  readonly density: (id: A['id']) => number | undefined
  /** Iterate selected items in admission order. Each iterator reads the selection at its creation. */
  readonly values: () => IterableIterator<A>
  readonly [Symbol.iterator]: () => IterableIterator<A>
}

interface Arrival {
  readonly id: ContextItem['id']
}

interface Candidate<A> {
  readonly arrival: Arrival
  readonly item: A
  readonly effectiveTokens: number
}

interface Selection<A> {
  readonly entries: Set<Candidate<A>>
  remaining: number
}

function* items<A>(entries: Iterable<Candidate<A>>, omit?: Candidate<A>): IterableIterator<A> {
  for (const entry of entries) {
    if (entry !== omit) {
      yield entry.item
    }
  }
}

function admit<A extends ContextItem>(selection: Selection<A>, entry: Candidate<A>): void {
  selection.entries.add(entry)
  selection.remaining -= entry.item.tokens
}

function drop<A extends ContextItem>(selection: Selection<A>, entry: Candidate<A>): void {
  selection.entries.delete(entry)
  selection.remaining += entry.item.tokens
}

/**
 * Maintain an online density-greedy selection. An insertion that fits and expires no selected item uses one oracle call.
 * Exchanges rank selected items. Refills scan the window and score only the fitting sample,
 * or all fitting candidates when sampling is omitted. Each heap update costs O(log n).
 *
 * @throws {ContextSelectionInvalidInputError} With `INVALID_BUDGET` or `INVALID_OPTIONS`
 * when the budget, window width, sample size, or cache price is out of range.
 */
export function densityGreedyContextSelection<A extends ContextItem>(
  options: ContextSelectionOptions<A>,
): ContextSelection<A> {
  const { budget, windowWidth, marginalGain, sampling, prefixCache } = options

  if (!Number.isSafeInteger(budget) || budget < 0) {
    throw new ContextSelectionInvalidInputError('INVALID_BUDGET', 'budget must be a nonnegative safe integer')
  }

  if (!Number.isSafeInteger(windowWidth) || windowWidth < 1 || windowWidth > DEQUE_MAX_CAPACITY) {
    throw new ContextSelectionInvalidInputError('INVALID_OPTIONS', 'windowWidth must be in [1, DEQUE_MAX_CAPACITY]')
  }

  if (sampling && (!Number.isSafeInteger(sampling.sampleSize) || sampling.sampleSize < 1)) {
    throw new ContextSelectionInvalidInputError('INVALID_OPTIONS', 'sampleSize must be a positive safe integer')
  }

  const cachedTokenPrice = prefixCache?.cachedTokenPrice ?? 1

  if (!(cachedTokenPrice >= 0 && cachedTokenPrice <= 1)) {
    throw new ContextSelectionInvalidInputError('INVALID_OPTIONS', 'cachedTokenPrice must be in [0, 1]')
  }

  const window = arrivalWindow<Arrival>(windowWidth)
  const candidates = new Map<ContextItem['id'], Candidate<A>>()

  let selected: Selection<A> = { entries: new Set(), remaining: budget }

  const gain = (entry: Candidate<A>, selection: Selection<A>): number => {
    const value = marginalGain(entry.item, items(selection.entries, entry))

    if (!Number.isFinite(value) || value < 0) {
      throw new ContextSelectionInvalidInputError(
        'INVALID_GAIN',
        'marginalGain must return a finite nonnegative number',
      )
    }

    return value
  }
  const density = (entry: Candidate<A>, selection: Selection<A>): number => {
    const value = gain(entry, selection)

    return value === 0 ? 0 : value / entry.effectiveTokens
  }
  const without = (entry: Candidate<A>): Selection<A> => {
    const next = { entries: new Set(selected.entries), remaining: selected.remaining }

    drop(next, entry)
    return next
  }
  const exchange = (entry: Candidate<A>, selection: Selection<A>): Selection<A> | undefined => {
    const next = { entries: new Set(selection.entries), remaining: selection.remaining }
    const weakest = lazyDensity(
      [...next.entries],
      (candidate) => density(candidate, next),
      () => next.entries.size,
      'lowest',
    )

    let highestLossDensity = 0

    while (entry.item.tokens > next.remaining) {
      const victim = weakest()

      if (!victim) {
        return undefined
      }

      highestLossDensity = Math.max(highestLossDensity, victim.density)
      drop(next, victim.item)
    }

    if (density(entry, next) <= highestLossDensity) {
      return undefined
    }

    admit(next, entry)
    return next
  }
  const refill = (selection: Selection<A>, excluded: Candidate<A> | undefined, arrival?: Candidate<A>): void => {
    if (selection.remaining === 0) {
      return
    }

    const fitting: Candidate<A>[] = []

    for (const entry of candidates.values()) {
      if (entry !== excluded && entry.item.tokens <= selection.remaining && !selection.entries.has(entry)) {
        fitting.push(entry)
      }
    }

    if (arrival && arrival.item.tokens <= selection.remaining && !selection.entries.has(arrival)) {
      fitting.push(arrival)
    }

    const sample =
      sampling && sampling.sampleSize < fitting.length
        ? sampleIndices(sampling.random, fitting.length, sampling.sampleSize).map((index) => fitting[index])
        : fitting
    const strongest = lazyDensity(
      sample,
      (entry) => (entry.item.tokens <= selection.remaining ? density(entry, selection) : 0),
      () => selection.entries.size,
      'highest',
    )

    for (let pick = strongest(); pick && pick.density > 0; pick = strongest()) {
      admit(selection, pick.item)

      if (selection.remaining === 0) {
        break
      }
    }
  }
  const values = (): IterableIterator<A> => items([...selected.entries])

  return {
    get size() {
      return selected.entries.size
    },
    get tokens() {
      return budget - selected.remaining
    },
    // oxlint-disable-next-line knotkit/banned-member -- Implements the context-selection streaming API.
    insert: (item) => {
      const { id, tokens } = item

      if (candidates.has(id)) {
        throw new ContextSelectionInvalidInputError('DUPLICATE_ID', 'the ID is already in the candidate window')
      }

      if (!Number.isSafeInteger(tokens) || tokens < 1) {
        throw new ContextSelectionInvalidInputError('INVALID_TOKENS', 'tokens must be a positive safe integer')
      }

      const probability = prefixCache ? prefixCache.hitProbability(item) : 0

      if (!(probability >= 0 && probability <= 1)) {
        throw new ContextSelectionInvalidInputError(
          'INVALID_CACHE_PROBABILITY',
          'hitProbability must return a value in [0, 1]',
        )
      }

      const arrival = { id }
      const entry = { arrival, item, effectiveTokens: tokens * (1 - probability + probability * cachedTokenPrice) }
      const oldest = window.size === windowWidth ? window.peekFront() : undefined
      const oldestCandidate = oldest && candidates.get(oldest.id)
      const expired = oldestCandidate?.arrival === oldest ? oldestCandidate : undefined

      let next = expired && selected.entries.has(expired) ? without(expired) : selected

      if (tokens > next.remaining && tokens <= budget) {
        next = exchange(entry, next) ?? next
      }

      // Run callbacks against a draft before publishing window or selection changes.
      if (next !== selected) {
        refill(next, expired, entry)
      }

      const admitDirectly = next === selected && tokens <= next.remaining && density(entry, next) > 0

      window.pushBack(arrival)

      if (expired) {
        candidates.delete(expired.arrival.id)
      }

      candidates.set(id, entry)

      if (admitDirectly) {
        admit(next, entry)
      }

      selected = next
      return selected.entries.has(entry)
    },
    // oxlint-disable-next-line knotkit/banned-member -- Implements the context-selection streaming API.
    remove: (id) => {
      const entry = candidates.get(id)

      if (!entry) {
        return false
      }

      if (selected.entries.has(entry)) {
        const next = without(entry)

        refill(next, entry)
        selected = next
      }

      candidates.delete(id)
      return true
    },
    marginalGain: (id) => {
      const entry = candidates.get(id)

      return entry && gain(entry, selected)
    },
    density: (id) => {
      const entry = candidates.get(id)

      return entry && density(entry, selected)
    },
    values,
    [Symbol.iterator]: values,
  }
}
