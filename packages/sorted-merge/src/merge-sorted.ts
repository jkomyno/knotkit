import { type Order, minBinaryHeap } from 'knotkit/heap'

type SourceIterator<A> = Iterator<A, unknown, unknown>

interface Cursor<A> {
  readonly value: A
  readonly source: number
  readonly iterator: SourceIterator<A>
}

function closeSources<A>(active: ReadonlySet<SourceIterator<A>>, failed: boolean): void {
  let cleanupFailure: { readonly error: unknown } | undefined

  for (const iterator of active) {
    try {
      iterator.return?.()
    } catch (error) {
      cleanupFailure ??= { error }
    }
  }

  if (!failed && cleanupFailure !== undefined) {
    throw cleanupFailure.error
  }
}

/**
 * Lazily merge a finite collection of independently iterable sorted sources under the same total order.
 * Keeps duplicates. Equal items retain their order within each source, with earlier sources winning ties.
 * Supply a stable order and keep compared values unchanged while the merge is active.
 *
 * The first advance calls next() once on each source. Each subsequent advance pulls only from the source
 * of the last emitted value. With k sources, setup takes O(k) time and space, and each output after setup
 * takes O(log(k + 1)) time, excluding input reads and comparator cost. Individual sources may be infinite.
 *
 * On early return or failure, calls return() once on each opened, unfinished iterator that exposes it.
 * Errors from the order and input iterators propagate. A cleanup error surfaces if the merge was otherwise
 * returning normally. When several iterators fail during cleanup, the first error surfaces after all are tried.
 */
export function* mergeSorted<A>(order: Order<A>, sources: Iterable<Iterable<A>>): Generator<A, void, unknown> {
  const active = new Set<SourceIterator<A>>()

  let failed = false

  try {
    const cursors: Cursor<A>[] = []

    let sourceIndex = 0

    for (const source of sources) {
      const iterator: SourceIterator<A> = source[Symbol.iterator]()

      active.add(iterator)
      const first = iterator.next()

      if (first.done) {
        active.delete(iterator)
      } else {
        cursors.push({ value: first.value, source: sourceIndex, iterator })
      }

      sourceIndex += 1
    }

    const frontier = minBinaryHeap(
      (left: Cursor<A>, right: Cursor<A>) => order(left.value, right.value) || left.source - right.source,
      cursors,
    )

    while (frontier.size > 0) {
      const { value, source, iterator } = frontier.peek()

      yield value

      const next = iterator.next()

      if (next.done) {
        active.delete(iterator)
        frontier.pop()
      } else {
        frontier.replaceRoot({ value: next.value, source, iterator })
      }
    }
  } catch (error) {
    failed = true
    throw error
  } finally {
    closeSources(active, failed)
  }
}
