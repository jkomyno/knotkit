import {
  assertAscendingIndices,
  assertCut,
  assertIndex,
  assertPermutation,
  assertSharedUniqueDomain,
} from './internal/validation'

function orderCrossoverChild<T>(
  preservedParent: readonly T[],
  donorParent: readonly T[],
  first: number,
  second: number,
): T[] {
  const preservedSegment = preservedParent.slice(first, second + 1)
  const preservedValues = new Set(preservedSegment)
  const donorCycle = [...donorParent.slice(second + 1), ...donorParent.slice(0, second + 1)]
  const remaining = donorCycle.filter((value) => !preservedValues.has(value))
  const suffixLength = preservedParent.length - second - 1

  return [...remaining.slice(suffixLength), ...preservedSegment, ...remaining.slice(0, suffixLength)]
}

/**
 * Cross two permutations with an inclusive order-crossover cut.
 *
 * Both parents must have equal length and contain the same unique values under `Set` SameValueZero equality. Each
 * child keeps one parent's cut segment and fills the other positions in the opposite parent's cyclic order. Runs in
 * O(n) expected time and O(n) auxiliary space, returns plain new arrays, and never mutates either parent.
 *
 * @throws {EvolutionInvalidInputError} With code `INVALID_PERMUTATION` when a parent is not an array,
 * `DUPLICATE_ELEMENT` when either parent repeats a value, `UNEQUAL_PARENT_DOMAIN` when parent domains differ, or
 * `INVALID_CUT` when the cut is not an ascending safe-integer pair inside both parents.
 */
export function orderCrossover<T>(
  first: readonly T[],
  second: readonly T[],
  cut: readonly [number, number],
): readonly [T[], T[]] {
  assertPermutation(first)
  assertPermutation(second)
  assertSharedUniqueDomain(first, second)
  assertCut(cut, first.length)

  const [cutStart, cutEnd] = cut
  return [orderCrossoverChild(first, second, cutStart, cutEnd), orderCrossoverChild(second, first, cutStart, cutEnd)]
}

/**
 * Swap two indexed values in a new array. Index order is unrestricted and equal indices are a fresh-array no-op.
 * Runs in O(n) time and space and never mutates the input.
 *
 * @throws {EvolutionInvalidInputError} With code `INVALID_PERMUTATION` when `values` is not an array or
 * `INVALID_INDEX` when either index is not a safe integer inside it.
 */
export function swapMutation<T>(values: readonly T[], first: number, second: number): T[] {
  assertPermutation(values)
  assertIndex(first, values.length)
  assertIndex(second, values.length)

  if (first === second) {
    return [...values]
  }

  const lower = Math.min(first, second)
  const upper = Math.max(first, second)

  return [
    ...values.slice(0, lower),
    ...values.slice(upper, upper + 1),
    ...values.slice(lower + 1, upper),
    ...values.slice(lower, lower + 1),
    ...values.slice(upper + 1),
  ]
}

/**
 * Rotate an inclusive ascending segment one position left in a new array. Equal indices are a fresh-array no-op.
 * Runs in O(n) time and space and never mutates the input.
 *
 * @throws {EvolutionInvalidInputError} With code `INVALID_PERMUTATION` when `values` is not an array or
 * `INVALID_INDEX` when an index is outside it or `first` exceeds `second`.
 */
export function rotateLeftMutation<T>(values: readonly T[], first: number, second: number): T[] {
  assertPermutation(values)
  assertIndex(first, values.length)
  assertIndex(second, values.length)
  assertAscendingIndices(first, second)

  const segment = values.slice(first, second + 1)
  return [...values.slice(0, first), ...segment.slice(1), ...segment.slice(0, 1), ...values.slice(second + 1)]
}

/**
 * Rotate an inclusive ascending segment one position right in a new array. Equal indices are a fresh-array no-op.
 * Runs in O(n) time and space and never mutates the input.
 *
 * @throws {EvolutionInvalidInputError} With code `INVALID_PERMUTATION` when `values` is not an array or
 * `INVALID_INDEX` when an index is outside it or `first` exceeds `second`.
 */
export function rotateRightMutation<T>(values: readonly T[], first: number, second: number): T[] {
  assertPermutation(values)
  assertIndex(first, values.length)
  assertIndex(second, values.length)
  assertAscendingIndices(first, second)

  const segment = values.slice(first, second + 1)
  return [...values.slice(0, first), ...segment.slice(-1), ...segment.slice(0, -1), ...values.slice(second + 1)]
}

/**
 * Reverse the inclusive segment between two indices in a new array. Index order is unrestricted and equal indices
 * are a fresh-array no-op. Runs in O(n) time and space and never mutates the input.
 *
 * @throws {EvolutionInvalidInputError} With code `INVALID_PERMUTATION` when `values` is not an array or
 * `INVALID_INDEX` when either index is not a safe integer inside it.
 */
export function inversionMutation<T>(values: readonly T[], first: number, second: number): T[] {
  assertPermutation(values)
  assertIndex(first, values.length)
  assertIndex(second, values.length)

  const lower = Math.min(first, second)
  const upper = Math.max(first, second)

  return [...values.slice(0, lower), ...values.slice(lower, upper + 1).toReversed(), ...values.slice(upper + 1)]
}
