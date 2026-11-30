import { describe, expect, it } from 'bun:test'
import { type Order, makeOrder, mapInputOrder, numberOrder, reverseOrder, stringOrder } from '../../src'

describe('numberOrder', () => {
  it('orders the full domain with NaN last', () => {
    expect(numberOrder(Number.NEGATIVE_INFINITY, -0)).toBe(-1)
    expect(numberOrder(-0, 0)).toBe(0)
    expect(numberOrder(0, 0)).toBe(0)
    expect(numberOrder(-0, -0)).toBe(0)
    expect(numberOrder(0, 1)).toBe(-1)
    expect(numberOrder(1, Number.POSITIVE_INFINITY)).toBe(-1)
    expect(numberOrder(Number.POSITIVE_INFINITY, Number.NaN)).toBe(-1)
  })

  it('compares NaN as greater than every other number and equal only to itself', () => {
    const finite = [Number.NEGATIVE_INFINITY, -0, 0, 1, Number.POSITIVE_INFINITY]

    for (const value of finite) {
      expect(numberOrder(Number.NaN, value)).toBe(1)
      expect(numberOrder(value, Number.NaN)).toBe(-1)
    }

    expect(numberOrder(Number.NaN, Number.NaN)).toBe(0)
  })

  it('is reflexive across every domain boundary value', () => {
    const domain = [Number.NEGATIVE_INFINITY, -0, 0, 1, Number.POSITIVE_INFINITY, Number.NaN]

    for (const value of domain) {
      expect(numberOrder(value, value)).toBe(0)
    }
  })
})

describe('stringOrder', () => {
  it('compares lexicographically by UTF-16 code unit', () => {
    expect(stringOrder('', 'a')).toBe(-1)
    expect(stringOrder('a', 'ab')).toBe(-1)
    expect(stringOrder('ab', 'abc')).toBe(-1)
    expect(stringOrder('abc', 'abd')).toBe(-1)
    expect(stringOrder('Z', 'a')).toBe(-1)
    expect(stringOrder('a', 'a')).toBe(0)
    expect(stringOrder('abc', 'abc')).toBe(0)
    expect(stringOrder('b', 'a')).toBe(1)
  })
})

describe('makeOrder', () => {
  it('accepts conventional magnitude-returning comparators', () => {
    const order = makeOrder((self: number, that: number) => self - that)

    expect(order(2, 5)).toBe(-3)
    expect(order(5, 2)).toBe(3)
    expect(order(5, 5)).toBe(0)
  })

  it('returns 0 without invoking the wrapped comparator when both arguments are the same reference', () => {
    let calls = 0

    const wrapped = (self: { readonly id: number }, that: { readonly id: number }): -1 | 0 | 1 => {
      calls += 1
      return self.id < that.id ? -1 : self.id > that.id ? 1 : 0
    }
    const order = makeOrder(wrapped)
    const value = { id: 1 }

    expect(order(value, value)).toBe(0)
    expect(calls).toBe(0)
  })

  it('invokes the wrapped comparator exactly once for references that differ', () => {
    let calls = 0

    const wrapped = (self: { readonly id: number }, that: { readonly id: number }): -1 | 0 | 1 => {
      calls += 1
      return self.id < that.id ? -1 : self.id > that.id ? 1 : 0
    }
    const order = makeOrder(wrapped)

    expect(order({ id: 1 }, { id: 2 })).toBe(-1)
    expect(order({ id: 2 }, { id: 1 })).toBe(1)
    expect(order({ id: 1 }, { id: 1 })).toBe(0)
    expect(calls).toBe(3)
  })

  it('leaves NaN equality to the wrapped comparator, since NaN is never referentially equal to itself', () => {
    let calls = 0

    const order = makeOrder((self: number, that: number): -1 | 0 | 1 => {
      calls += 1
      return self < that ? -1 : self > that ? 1 : 0
    })

    expect(order(Number.NaN, Number.NaN)).toBe(0)
    expect(calls).toBe(1)
  })
})

describe('reverseOrder', () => {
  it('inverts every nonzero result and preserves zero', () => {
    const order = reverseOrder(numberOrder)

    expect(order(1, 2)).toBe(1)
    expect(order(2, 1)).toBe(-1)
    expect(order(5, 5)).toBe(0)
  })

  it('keeps NaN greatest when reversing numberOrder, so it becomes least', () => {
    const order = reverseOrder(numberOrder)

    expect(order(Number.NaN, 1)).toBe(-1)
    expect(order(1, Number.NaN)).toBe(1)
    expect(order(Number.NaN, Number.NaN)).toBe(0)
  })
})

describe('mapInputOrder', () => {
  it('compares the projections of its mapping function', () => {
    const byLength: Order<string> = mapInputOrder(numberOrder, (value) => value.length)

    expect(byLength('ab', 'abc')).toBe(-1)
    expect(byLength('abc', 'ab')).toBe(1)
    expect(byLength('ab', 'cd')).toBe(0)
  })

  it('projects object fields onto the wrapped order', () => {
    interface Task {
      readonly priority: number
      readonly label: string
    }

    const byPriority: Order<Task> = mapInputOrder(numberOrder, (task) => task.priority)

    expect(byPriority({ priority: 1, label: 'a' }, { priority: 2, label: 'b' })).toBe(-1)
    expect(byPriority({ priority: 2, label: 'a' }, { priority: 1, label: 'b' })).toBe(1)
    expect(byPriority({ priority: 1, label: 'a' }, { priority: 1, label: 'b' })).toBe(0)
  })
})
