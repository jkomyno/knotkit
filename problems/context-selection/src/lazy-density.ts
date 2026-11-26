import { densityHeap } from './injectables'

interface DensityBound<A> {
  readonly item: A
  readonly density: number
  readonly index: number
  readonly revision: number
}

/**
 * On growth, old densities bound later gains from above. On shrinkage, they bound later
 * removal losses from below. In either direction a fresh root outranks the stale bounds.
 */
export function lazyDensity<A>(
  items: readonly A[],
  score: (item: A) => number,
  revision: () => number,
  direction: 'highest' | 'lowest',
): () => DensityBound<A> | undefined {
  const initialRevision = revision()
  const bounds = items.map((item, index) => ({ item, index, density: score(item), revision: initialRevision }))
  const heap = densityHeap((left, right) => {
    if (left.density === right.density) {
      return right.index - left.index
    }

    const highestFirst = left.density > right.density ? 1 : -1

    return direction === 'highest' ? highestFirst : -highestFirst
  }, bounds)

  return () => {
    const currentRevision = revision()

    while (heap.size > 0) {
      const root = heap.peek()

      if (root.revision === currentRevision) {
        return heap.pop()
      }

      heap.replaceRoot({ ...root, density: score(root.item), revision: currentRevision })
    }

    return undefined
  }
}
