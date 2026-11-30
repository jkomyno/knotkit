import { numberOrder } from 'knotkit/heap'
import { describe, expect, it } from 'bun:test'
import { mergeSortedAsync } from '../../src'

async function collect<A>(stream: AsyncIterable<A>): Promise<A[]> {
  const output: A[] = []

  for await (const value of stream) {
    output.push(value)
  }

  return output
}

interface Probe {
  readonly reads: number
  readonly closes: number
}

/** An async source over `values` that counts reads and closes, and can fail at a chosen read or on close. */
function asyncSource(
  values: readonly number[],
  options: { readonly failAt?: number; readonly failure?: unknown; readonly closeFailure?: unknown } = {},
): AsyncIterable<number> & { readonly probe: Probe } {
  const probe = { reads: 0, closes: 0 }

  return {
    probe,
    [Symbol.asyncIterator]() {
      let offset = 0
      return {
        async next() {
          await Promise.resolve()
          probe.reads += 1

          if (options.failAt === probe.reads) {
            throw options.failure
          }

          if (offset < values.length) {
            offset += 1
            return { done: false, value: values[offset - 1]! }
          }

          return { done: true, value: undefined }
        },
        async return() {
          probe.closes += 1

          if (options.closeFailure !== undefined) {
            throw options.closeFailure
          }

          return { done: true, value: undefined }
        },
      }
    },
  }
}

/** A sync source over `values` that counts reads and closes. */
function syncSource(values: readonly number[]): Iterable<number> & { readonly probe: Probe } {
  const probe = { reads: 0, closes: 0 }

  return {
    probe,
    [Symbol.iterator]() {
      const iterator = values.values()

      return {
        next() {
          probe.reads += 1
          return iterator.next()
        },
        return() {
          probe.closes += 1
          return { done: true, value: undefined }
        },
      }
    },
  }
}

const numericOrder = (left: number | string, right: number | string): number => Number(left) - Number(right)

type Tagged = { readonly key: number; readonly tag: string }
const byKey = (left: Tagged, right: Tagged): number => left.key - right.key

/** Yield one item with key 0 per tag, each after a microtask. */
async function* tied(tags: readonly string[]): AsyncGenerator<Tagged> {
  for (const tag of tags) {
    await Promise.resolve()
    yield { key: 0, tag }
  }
}

describe('mergeSortedAsync', () => {
  it.each([null, undefined])('uses the sync iterator when the async method is %s', async (method) => {
    const source = Object.assign([1, 2], { [Symbol.asyncIterator]: method })

    expect(await collect(mergeSortedAsync(numberOrder, [source]))).toEqual([1, 2])
  })

  it('emits the resolved type of a promise-valued item', async () => {
    const stream: AsyncGenerator<number, void, unknown> = mergeSortedAsync<Promise<number>>(
      () => 0,
      [[Promise.resolve(7)]],
    )

    expect(await stream.next()).toEqual({ done: false, value: 7 })
    await stream.return()
  })

  it('propagates an item rejection and closes its source', async () => {
    let closed = false
    const error = new Error('item rejected')

    function* source() {
      try {
        yield Promise.reject(error)
      } finally {
        closed = true
      }
    }

    await expect(mergeSortedAsync<Promise<number>>(() => 0, [source()]).next()).rejects.toBe(error)
    expect(closed).toBe(true)
  })

  it('merges async, sync, and string sources and keeps duplicates', async () => {
    const merged = mergeSortedAsync(numericOrder, [asyncSource([1, 4, 4]), [2, 4, 7], '35'])

    expect(await collect(merged)).toEqual([1, 2, '3', 4, 4, 4, '5', 7])
  })

  it('prefers a source’s async iterator over its sync iterator', async () => {
    const both = {
      *[Symbol.iterator]() {
        yield 100
      },
      async *[Symbol.asyncIterator]() {
        yield 1
      },
    }

    expect(await collect(mergeSortedAsync(numberOrder, [both]))).toEqual([1])
  })

  it('emits equal items in source order and preserves the order within each source', async () => {
    const merged = mergeSortedAsync(byKey, [tied(['a1', 'a2']), [{ key: 0, tag: 'b1' }], tied(['c1'])])

    expect((await collect(merged)).map((item) => item.tag)).toEqual(['a1', 'a2', 'b1', 'c1'])
  })

  it('opens nothing until the first advance, primes each source once, then advances only the emitted source', async () => {
    const opened: number[] = []

    let collectionsRead = 0
    const inputs = [asyncSource([0, 2, 4]), asyncSource([1, 3, 5])]
    const sources: Iterable<AsyncIterable<number>> = {
      *[Symbol.iterator]() {
        collectionsRead += 1

        for (const [index, input] of inputs.entries()) {
          yield {
            [Symbol.asyncIterator]() {
              opened.push(index)
              return input[Symbol.asyncIterator]()
            },
          }
        }
      },
    }
    const merged = mergeSortedAsync(numberOrder, sources)

    expect(collectionsRead).toBe(0)
    expect(opened).toEqual([])
    expect(await merged.next()).toEqual({ done: false, value: 0 })
    expect(opened).toEqual([0, 1])
    expect(inputs.map((input) => input.probe.reads)).toEqual([1, 1])
    expect(await merged.next()).toEqual({ done: false, value: 1 })
    expect(inputs.map((input) => input.probe.reads)).toEqual([2, 1])
  })

  it('primes sources concurrently rather than one after another', async () => {
    const started: number[] = []
    const releases: (() => void)[] = []

    function gated(index: number): AsyncIterable<number> {
      return {
        [Symbol.asyncIterator]: () => ({
          next: async () => {
            started.push(index)
            await new Promise<void>((resolve) => releases.push(resolve))
            return { done: false, value: index }
          },
        }),
      }
    }

    const first = mergeSortedAsync(numberOrder, [gated(0), gated(1), gated(2)]).next()

    await Promise.resolve()
    await Promise.resolve()
    expect(started).toEqual([0, 1, 2])

    for (const release of releases) {
      release()
    }

    expect(await first).toEqual({ done: false, value: 0 })
  })

  it('reads a bounded prefix of infinite async sources', async () => {
    let reads = 0

    async function* naturals(start: number): AsyncGenerator<number> {
      for (let value = start; ; value += 2) {
        await Promise.resolve()
        reads += 1
        yield value
      }
    }

    const prefix: number[] = []

    for await (const value of mergeSortedAsync(numberOrder, [naturals(0), naturals(1)])) {
      prefix.push(value)

      if (prefix.length === 10) {
        break
      }
    }

    expect(prefix).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9])
    expect(reads).toBe(11)
  })

  it('closes every opened unfinished async and sync source exactly once when a for-await loop breaks', async () => {
    const finished = asyncSource([1])
    const unfinishedAsync = asyncSource([2, 5])
    const unfinishedSync = syncSource([3, 6])
    const empty = asyncSource([])
    const output: number[] = []

    for await (const value of mergeSortedAsync(numberOrder, [finished, unfinishedAsync, unfinishedSync, empty])) {
      output.push(value)

      if (value === 3) {
        break
      }
    }

    expect(output).toEqual([1, 2, 3])
    expect([finished, unfinishedAsync, unfinishedSync, empty].map((input) => input.probe.closes)).toEqual([0, 1, 1, 0])
  })

  it('opens no source when returned before its first advance', async () => {
    const input = asyncSource([1])
    const merged = mergeSortedAsync(numberOrder, [input])

    expect(await merged.return()).toEqual({ done: true, value: undefined })
    expect(input.probe).toEqual({ reads: 0, closes: 0 })
  })

  it('tries all unfinished sources before reporting the first cleanup failure on return', async () => {
    const primary = new Error('first cleanup failed')
    const inputs = [
      asyncSource([1, 4], { closeFailure: primary }),
      asyncSource([2], { closeFailure: new Error('second cleanup failed') }),
      syncSource([3]),
    ]
    const merged = mergeSortedAsync(numberOrder, inputs)

    expect((await merged.next()).value).toBe(1)
    await expect(merged.return()).rejects.toBe(primary)
    expect(inputs.map((input) => input.probe.closes)).toEqual([1, 1, 1])
  })

  it('waits for every first read, closes the opened unfinished sources, and rethrows the earliest priming failure', async () => {
    const primary = new Error('first read failed')
    const inputs = [
      asyncSource([1]),
      asyncSource([2], { failAt: 1, failure: primary }),
      asyncSource([3], { failAt: 1, failure: new Error('later read failed') }),
      asyncSource([]),
      syncSource([4]),
    ]

    await expect(mergeSortedAsync(numberOrder, inputs).next()).rejects.toBe(primary)
    expect(inputs.map((input) => input.probe.reads)).toEqual([1, 1, 1, 1, 1])
    expect(inputs[0]!.probe.closes).toBe(1)
    expect(inputs[3]!.probe.closes).toBe(0)
    expect(inputs[4]!.probe.closes).toBe(1)
  })

  it('closes the sources it already opened when opening a later source throws', async () => {
    const primary = new Error('open failed')
    const opened = asyncSource([1])
    const broken: AsyncIterable<number> = {
      [Symbol.asyncIterator]() {
        throw primary
      },
    }

    await expect(mergeSortedAsync(numberOrder, [opened, broken]).next()).rejects.toBe(primary)
    expect(opened.probe).toEqual({ reads: 0, closes: 1 })
  })

  it('turns a synchronous throw from a sync source’s first next() into the merge’s failure', async () => {
    const primary = new Error('sync read failed')
    const pending = asyncSource([2])
    const throwing: Iterable<number> = {
      [Symbol.iterator]: () => ({
        next: () => {
          throw primary
        },
      }),
    }

    await expect(mergeSortedAsync(numberOrder, [throwing, pending]).next()).rejects.toBe(primary)
    expect(pending.probe.closes).toBe(1)
  })

  it('closes other sources and keeps the original error when a source rejects mid-stream', async () => {
    const primary = new Error('read failed')
    const failing = asyncSource([1, 2], { failAt: 2, failure: primary })
    const pending = asyncSource([3], { closeFailure: new Error('cleanup failed') })
    const merged = mergeSortedAsync(numberOrder, [failing, pending])

    expect((await merged.next()).value).toBe(1)
    await expect(merged.next()).rejects.toBe(primary)
    expect(pending.probe.closes).toBe(1)
  })

  it('closes opened sources and keeps the comparator’s error when the order throws', async () => {
    const primary = new Error('order failed')
    const inputs = [asyncSource([1], { closeFailure: new Error('cleanup failed') }), syncSource([2])]
    const merged = mergeSortedAsync(() => {
      throw primary
    }, inputs)

    await expect(merged.next()).rejects.toBe(primary)
    expect(inputs.map((input) => input.probe.closes)).toEqual([1, 1])
  })
})
