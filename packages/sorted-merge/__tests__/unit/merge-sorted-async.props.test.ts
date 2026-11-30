import fc from 'fast-check'
import { numberOrder, reverseOrder } from 'knotkit/heap'
import { describe, expect, it } from 'bun:test'
import { mergeSorted, mergeSortedAsync } from '../../src'

type Item = { readonly key: number; readonly source: number; readonly offset: number }
type Shape = 'sync' | 'async' | 'delayed'

/** Yield `items` asynchronously, waiting `delays[i]` microtasks before each item and before exhaustion. */
async function* delayed<A>(items: readonly A[], delays: readonly number[]): AsyncGenerator<A> {
  for (let index = 0; index <= items.length; index += 1) {
    for (let tick = 0; tick < (delays[index % Math.max(delays.length, 1)] ?? 0); tick += 1) {
      await Promise.resolve()
    }

    if (index < items.length) {
      yield items[index]!
    }
  }
}

function shape<A>(items: readonly A[], kind: Shape, delays: readonly number[]): AsyncIterable<A> | Iterable<A> {
  if (kind === 'sync') {
    return items
  }

  if (kind === 'async') {
    return delayed(items, [])
  }

  return delayed(items, delays)
}

const shapes = fc.constantFrom<Shape>('sync', 'async', 'delayed')

describe('mergeSortedAsync', () => {
  it('matches mergeSorted over sync, async, and mixed sources under either ordering', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.array(
          fc.record({
            keys: fc.array(fc.integer({ min: -3, max: 3 }), { maxLength: 12 }),
            kind: shapes,
            delays: fc.array(fc.nat({ max: 3 }), { maxLength: 4 }),
          }),
          { maxLength: 7 },
        ),
        fc.boolean(),
        async (inputs, descending) => {
          const keyOrder = descending ? reverseOrder(numberOrder) : numberOrder
          const order = (left: Item, right: Item): number => keyOrder(left.key, right.key)
          const sorted = inputs.map(({ keys }, source) =>
            keys.toSorted(keyOrder).map((key, offset) => ({ key, source, offset })),
          )
          const sources = sorted.map((items, index) => shape(items, inputs[index]!.kind, inputs[index]!.delays))
          const output: Item[] = []

          for await (const item of mergeSortedAsync(order, sources)) {
            output.push(item)
          }

          expect(output).toEqual(Array.from(mergeSorted(order, sorted)))
        },
      ),
      { seed: 0x5eed },
    )
  })

  it('reads one item per source plus one per emitted item for any prefix, and closes each unfinished source once', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.array(fc.record({ step: fc.integer({ min: 1, max: 3 }), kind: shapes }), { minLength: 1, maxLength: 6 }),
        fc.nat({ max: 40 }),
        async (inputs, prefix) => {
          const reads = inputs.map(() => 0)
          const closes = inputs.map(() => 0)
          const sources = inputs.map(({ step, kind }, source) => {
            function* infinite(): Generator<number> {
              try {
                for (let value = source; ; value += step) {
                  reads[source]! += 1
                  yield value
                }
              } finally {
                closes[source]! += 1
              }
            }

            if (kind === 'sync') {
              return { [Symbol.iterator]: infinite }
            }

            return {
              async *[Symbol.asyncIterator]() {
                // Closing this generator closes the inner one, whose finally counts the close.
                for (const value of infinite()) {
                  await Promise.resolve()
                  yield value
                }
              },
            }
          })
          const merged = mergeSortedAsync(numberOrder, sources)

          let emitted = 0

          while (emitted < prefix) {
            await merged.next()
            emitted += 1
          }

          await merged.return()

          const totalReads = reads.reduce((sum, count) => sum + count, 0)

          expect(totalReads).toBe(prefix === 0 ? 0 : inputs.length + prefix - 1)
          expect(closes).toEqual(inputs.map(() => (prefix === 0 ? 0 : 1)))
        },
      ),
      { seed: 0x5eed },
    )
  })
})
