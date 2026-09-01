import type { DisjointSet, DisjointSetKind } from '../disjoint-set'

export const SERIALIZED_SCHEMA_VERSION = 1

export interface CapturedPartition<T, Kind extends DisjointSetKind = DisjointSetKind> {
  readonly kind: Kind
  readonly elements: readonly T[]
  readonly labels: readonly number[]
  readonly setCount: number
}

/** Capture the canonical logical partition shared by the JSON and binary formats. */
export function capturePartition<T, Kind extends DisjointSetKind>(
  set: DisjointSet<T> & { readonly kind: Kind },
): CapturedPartition<T, Kind> {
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

  return { kind: set.kind, elements, labels, setCount: labelByRepresentative.size }
}

/** Restore a staged element and label run into an already-created structure. */
export function restorePartition<T, Set extends DisjointSet<T>>(
  set: Set,
  elements: readonly T[],
  labels: readonly number[],
): Set {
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

/** Materialize the dense numeric domain of an indexed layout. */
export const denseElements = (count: number): number[] => Array.from({ length: count }, (_, index) => index)
