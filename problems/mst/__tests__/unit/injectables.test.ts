import { numberOrder } from '@knotkit/heap'
import {
  DISJOINT_SET_PRESETS,
  type DisjointSetFactory,
  PRIORITY_QUEUE_PRESETS,
  type PriorityQueueFactory,
  binaryPriorityQueue,
  indexedDisjointSetFactory,
  kPriorityQueue,
  objectDisjointSetFactory,
  structOfArraysDisjointSetFactory,
} from 'src'

describe('priority-queue presets', () => {
  it('builds a binary min queue', () => {
    expect(binaryPriorityQueue(numberOrder).kind).toBe('binary-priority-queue-min')
  })

  it.each([2, 4, 8])('builds a k-ary min queue of arity %i', (k) => {
    const queue = kPriorityQueue(k)(numberOrder)

    expect(queue.kind).toBe('k-priority-queue-min')
    expect(queue).toHaveProperty('arity', k)
  })

  it('preserves initial entries handed to the factory', () => {
    for (const factory of Object.values(PRIORITY_QUEUE_PRESETS)) {
      expect(
        factory(numberOrder, [
          [3, 0],
          [1, 1],
        ]).peek(),
      ).toBe(1)
    }
  })

  it('propagates the heap package INVALID_ARITY error rather than swallowing it', () => {
    expect(() => kPriorityQueue(1)(numberOrder)).toThrowError(
      expect.objectContaining({ _tag: 'InvalidInputError', code: 'INVALID_ARITY' }),
    )
  })
})

describe('disjoint-set presets', () => {
  it.each([
    ['indexed', indexedDisjointSetFactory],
    ['object', objectDisjointSetFactory],
    ['struct-of-arrays', structOfArraysDisjointSetFactory],
  ])('builds a %s layout over the dense vertex range', (kind, factory: DisjointSetFactory) => {
    const set = factory(5)

    expect(set.kind).toBe(kind)
    expect(set.size).toBe(5)
    // Five singletons, and the range adapter is inclusive-exclusive.
    expect(set.setCount).toBe(5)
    expect([0, 1, 2, 3, 4].every((element) => set.has(element))).toBe(true)
    expect(set.has(5)).toBe(false)
  })

  it('builds an empty set for a zero vertex count', () => {
    for (const factory of Object.values(DISJOINT_SET_PRESETS)) {
      const set = factory(0)

      expect(set.size).toBe(0)
      expect(set.setCount).toBe(0)
    }
  })
})

describe('preset tables', () => {
  it('exposes every priority-queue layout under a stable label', () => {
    expect(Object.keys(PRIORITY_QUEUE_PRESETS)).toEqual(['binary', 'k=2', 'k=4', 'k=8'])
  })

  it('exposes every disjoint-set layout under a stable label', () => {
    expect(Object.keys(DISJOINT_SET_PRESETS)).toEqual(['indexed', 'object', 'struct-of-arrays'])
  })

  it('constructs a usable structure for every table entry', () => {
    const queuePeeks = Object.entries(PRIORITY_QUEUE_PRESETS).map(([label, factory]) => {
      const queue: PriorityQueueFactory = factory
      return [label, queue(numberOrder, [[7, 0]]).peek()]
    })

    expect(queuePeeks).toEqual(Object.keys(PRIORITY_QUEUE_PRESETS).map((label) => [label, 0]))

    const setUnions = Object.entries(DISJOINT_SET_PRESETS).map(([label, factory]) => {
      const set: DisjointSetFactory = factory
      return [label, set(3).unite(0, 1)]
    })

    expect(setUnions).toEqual(Object.keys(DISJOINT_SET_PRESETS).map((label) => [label, true]))
  })

  it('freezes the tables so a caller cannot swap a layout at runtime', () => {
    expect(Object.isFrozen(PRIORITY_QUEUE_PRESETS)).toBe(true)
    expect(Object.isFrozen(DISJOINT_SET_PRESETS)).toBe(true)
  })
})
