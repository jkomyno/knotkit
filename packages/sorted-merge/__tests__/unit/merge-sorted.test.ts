import fc from 'fast-check'
import { reverseOrder, numberOrder } from 'knotkit/heap'
import { captureError } from 'knotkit/testing'
import { describe, expect, it } from 'bun:test'
import { mergeSorted } from '../../src'

const orderWithUndefined = (left: number | undefined, right: number | undefined): number =>
  numberOrder(left ?? Infinity, right ?? Infinity)

function closeAware(values: readonly number[], close: () => void): Iterable<number> {
  return {
    [Symbol.iterator]() {
      const iterator = values.values()

      return {
        next: () => iterator.next(),
        return() {
          close()
          return { done: true, value: undefined }
        },
      }
    },
  }
}

describe('mergeSorted', () => {
  it('matches a stable sort of the concatenated inputs under either ordering', () => {
    fc.assert(
      fc.property(
        fc.array(fc.array(fc.integer({ min: -3, max: 3 }), { maxLength: 14 }), { maxLength: 8 }),
        fc.boolean(),
        (inputs, descending) => {
          const keyOrder = descending ? reverseOrder(numberOrder) : numberOrder

          type Item = { readonly key: number; readonly source: number; readonly offset: number }
          const order = (left: Item, right: Item): number => keyOrder(left.key, right.key)
          const sources = inputs.map((keys, source) =>
            keys.toSorted(keyOrder).map((key, offset) => ({ key, source, offset })),
          )

          expect(Array.from(mergeSorted(order, sources))).toEqual(sources.flat().toSorted(order))
        },
      ),
      { seed: 0x5eed },
    )
  })

  it('merges values that compare equal without treating undefined as exhaustion', () => {
    expect(Array.from(mergeSorted(orderWithUndefined, [[1, undefined], [], [2, undefined]]))).toEqual([
      1,
      2,
      undefined,
      undefined,
    ])
  })

  it('opens inputs on demand and advances only the last emitted item’s source', () => {
    const reads = [0, 0]
    const closed: number[] = []
    const opened: number[] = []

    let collectionsRead = 0

    function* input(source: number): Generator<number> {
      try {
        for (let value = source; ; value += 2) {
          reads[source] += 1
          yield value
        }
      } finally {
        closed.push(source)
      }
    }

    const sources: Iterable<Iterable<number>> = {
      *[Symbol.iterator]() {
        collectionsRead += 1

        for (const source of [0, 1]) {
          yield {
            [Symbol.iterator]() {
              opened.push(source)
              return input(source)
            },
          }
        }
      },
    }
    const merged = mergeSorted(numberOrder, sources)

    expect(collectionsRead).toBe(0)
    expect(opened).toEqual([])
    expect(merged.next()).toEqual({ done: false, value: 0 })
    expect(collectionsRead).toBe(1)
    expect(opened).toEqual([0, 1])
    expect(reads).toEqual([1, 1])
    expect(merged.next()).toEqual({ done: false, value: 1 })
    expect(reads).toEqual([2, 1])
    merged.return()
    expect(reads).toEqual([2, 1])
    expect(closed).toEqual([0, 1])
  })

  it('closes unfinished inputs when a for-of loop breaks and leaves exhausted inputs alone', () => {
    const closed: string[] = []
    const output: number[] = []
    const inputs = [
      closeAware([1], () => closed.push('short')),
      closeAware([2, 3], () => closed.push('long')),
      closeAware([], () => closed.push('empty')),
    ]

    for (const value of mergeSorted(numberOrder, inputs)) {
      output.push(value)

      if (value === 2) {
        break
      }
    }

    expect(output).toEqual([1, 2])
    expect(closed).toEqual(['long'])
  })

  it('closes already opened inputs when the comparator fails and preserves that error', () => {
    const primary = new Error('order failed')
    const closed: number[] = []
    const first = closeAware([1], () => {
      closed.push(1)
      throw new Error('cleanup failed')
    })
    const second = closeAware([2], () => closed.push(2))
    const merged = mergeSorted(() => {
      throw primary
    }, [first, second])

    expect(captureError(() => merged.next())).toBe(primary)
    expect(closed).toEqual([1, 2])
  })

  it('closes other inputs when an input fails after its first item', () => {
    const primary = new Error('read failed')
    const closed: number[] = []

    function* failing(): Generator<number> {
      yield 1
      throw primary
    }

    function* pending(): Generator<number> {
      try {
        yield 2
      } finally {
        closed.push(2)
      }
    }

    const merged = mergeSorted(numberOrder, [failing(), pending()])

    expect(merged.next().value).toBe(1)
    expect(captureError(() => merged.next())).toBe(primary)
    expect(closed).toEqual([2])
  })

  it('tries all unfinished inputs before reporting a cleanup failure on return', () => {
    const primary = new Error('cleanup failed')
    const closed: number[] = []
    const first = closeAware([1], () => {
      closed.push(1)
      throw primary
    })
    const second = closeAware([2], () => closed.push(2))
    const merged = mergeSorted(numberOrder, [first, second])

    expect(merged.next().value).toBe(1)
    expect(captureError(() => merged.return())).toBe(primary)
    expect(closed).toEqual([1, 2])
  })
})
