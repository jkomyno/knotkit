import type { DisjointSet, DisjointSetFactory } from './disjoint-set'
import { disjointSet } from './disjoint-set'

/**
 * A plain, inert description of a partition. It holds no behavior and no
 * reference to the structure it came from, so it can be stored, compared,
 * structurally cloned, or sent through `postMessage`. It survives
 * `JSON.stringify` when the elements themselves do.
 *
 * The two arrays are parallel and always have the same length. `labels[i]` is
 * the group of `elements[i]`. Labels are opaque. Two elements share a set when
 * their labels are equal, and nothing else about the value is meaningful.
 * `serialize` emits dense labels counting from 0, and `deserialize` accepts any
 * numbers and groups them by equality.
 */
export interface SerializedDisjointSet<T> {
  /** Every element, in the order it was added. */
  readonly elements: readonly T[]
  /** The group label of the element at the same position. */
  readonly labels: readonly number[]
}

/**
 * Capture the partition of a disjoint set as a {@link SerializedDisjointSet}.
 * O(n * alpha(n)) time and O(n) space.
 *
 * Only the partition is captured. The internal tree shape, the ranks, and the
 * choice of representative are not, because none of them are observable through
 * {@link DisjointSet}. Labels are assigned from 0 upwards in order of first
 * appearance, so two structures with the same partition and the same element
 * order serialize identically.
 */
export function serialize<T>(set: DisjointSet<T>): SerializedDisjointSet<T> {
  const elements = [...set.elements()]
  const labels: number[] = []
  const labelByRepresentative = new Map<T, number>()

  for (const element of elements) {
    const representative = set.find(element)
    let label = labelByRepresentative.get(representative)

    if (label === undefined) {
      label = labelByRepresentative.size
      labelByRepresentative.set(representative, label)
    }

    labels.push(label)
  }

  return { elements, labels }
}

/**
 * Rebuild a disjoint set from a {@link SerializedDisjointSet}. O(n * alpha(n))
 * time.
 *
 * Elements are added in serialized order, then every element is merged with the
 * first element carrying its label. A round trip through `serialize` and
 * `deserialize` preserves `size`, `setCount`, element order, and connectivity.
 * It does not preserve which member is the representative.
 *
 * @param serialized - The partition to restore.
 * @param create - Which implementation to build. Defaults to {@link disjointSet}.
 * @throws {Error} When the two arrays have different lengths, or when
 * `serialized.elements` contains the same element twice.
 */
export function deserialize<T>(
  serialized: SerializedDisjointSet<T>,
  create: DisjointSetFactory = disjointSet,
): DisjointSet<T> {
  const { elements, labels } = serialized

  if (elements.length !== labels.length) {
    throw new Error(
      `A serialized disjoint set must carry one label per element, but element count ${elements.length} and label count ${labels.length} differ`,
    )
  }

  const set = create(elements)
  // Indices, not elements, so a `Map` miss is unambiguous even when `T` itself
  // includes `undefined`.
  const firstIndexOfLabel = new Map<number, number>()

  for (let index = 0; index < elements.length; index += 1) {
    const label = labels[index]
    const firstIndex = firstIndexOfLabel.get(label)

    if (firstIndex === undefined) {
      firstIndexOfLabel.set(label, index)
    } else {
      set.unite(elements[firstIndex], elements[index])
    }
  }

  return set
}
