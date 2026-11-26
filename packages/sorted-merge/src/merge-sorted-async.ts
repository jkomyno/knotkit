import { type Order, minBinaryHeap } from 'knotkit/heap'

type SourceIterator<A> = AsyncIterator<A, unknown, unknown> | Iterator<A, unknown, unknown>

interface Cursor<A> {
  readonly value: A
  readonly source: number
  readonly iterator: SourceIterator<A>
}

/** Prefer a source's async iterator, as `for await` does, and fall back to its sync iterator. */
function openSource<A>(source: AsyncIterable<A> | Iterable<A>): SourceIterator<A> {
  const openAsync = (source as Partial<AsyncIterable<A>>)[Symbol.asyncIterator]

  if (openAsync != null) {
    return openAsync.call(source)
  }

  return (source as Iterable<A>)[Symbol.iterator]()
}

async function closeSources<A>(active: ReadonlySet<SourceIterator<A>>, failed: boolean): Promise<void> {
  let cleanupFailure: { readonly error: unknown } | undefined

  for (const iterator of active) {
    try {
      await iterator.return?.()
    } catch (error) {
      cleanupFailure ??= { error }
    }
  }

  if (!failed && cleanupFailure !== undefined) {
    throw cleanupFailure.error
  }
}

/**
 * Lazily merge a finite collection of independently iterable sorted sources, async or sync, under the same total
 * order. Keeps duplicates. Equal items retain their order within each source, with earlier sources winning ties.
 * Supply a stable order and keep compared values unchanged while the merge is active.
 *
 * Each source is opened through `Symbol.asyncIterator` when it has one and through `Symbol.iterator` otherwise, so
 * async streams and in-memory arrays mix freely. Items are compared as the sources produce them; the merge does not
 * await an item that is itself a promise before comparing it. The generator yields its resolved value. A rejected
 * item rejects the advance and triggers source cleanup.
 *
 * The first advance opens every source in collection order, then awaits each source's first next() concurrently and
 * waits for all of them to settle. If any of them rejects, no read is still in flight when the merge closes the opened
 * sources, and the rejection from the earliest source in collection order propagates. Each subsequent advance awaits
 * next() only on the source of the last emitted value. With k sources, setup takes O(k) time and space, and each output
 * after setup takes O(log(k + 1)) time, excluding input reads and comparator cost. At most one item per source is
 * buffered. Individual sources may be infinite.
 *
 * On early return or failure, awaits return() once on each opened, unfinished iterator that exposes it, one at a time
 * in collection order. Errors from the order and input iterators propagate. A cleanup error surfaces if the merge was
 * otherwise returning normally. When several iterators fail during cleanup, the first error surfaces after all are
 * tried.
 */
export async function* mergeSortedAsync<A>(
  order: Order<A>,
  sources: Iterable<AsyncIterable<A> | Iterable<A>>,
): AsyncGenerator<Awaited<A>, void, unknown> {
  const active = new Set<SourceIterator<A>>()

  let failed = false

  try {
    const opened: SourceIterator<A>[] = []

    for (const source of sources) {
      const iterator = openSource(source)

      active.add(iterator)
      opened.push(iterator)
    }

    // An async wrapper turns a synchronous throw from next() into a rejection, so every read settles.
    const firsts = await Promise.allSettled(opened.map(async (iterator) => iterator.next()))
    const cursors: Cursor<A>[] = []

    let primeFailure: { readonly error: unknown } | undefined

    for (const [source, first] of firsts.entries()) {
      const iterator = opened[source]!

      if (first.status === 'rejected') {
        primeFailure ??= { error: first.reason }
      } else if (first.value.done) {
        active.delete(iterator)
      } else {
        cursors.push({ value: first.value.value, source, iterator })
      }
    }

    if (primeFailure !== undefined) {
      throw primeFailure.error
    }

    const frontier = minBinaryHeap(
      (left: Cursor<A>, right: Cursor<A>) => order(left.value, right.value) || left.source - right.source,
      cursors,
    )

    while (frontier.size > 0) {
      const { value, source, iterator } = frontier.peek()

      yield value

      const next = await iterator.next()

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
    await closeSources(active, failed)
  }
}
