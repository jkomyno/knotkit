import { describe, expect, it } from 'bun:test'
import {
  DISJOINT_SET_PRESETS,
  type DisjointSetFactory,
  indexedDisjointSetFactory,
  objectDisjointSetFactory,
  structOfArraysDisjointSetFactory,
} from 'src'

describe('disjoint-set presets', () => {
  it.each([
    ['indexed', indexedDisjointSetFactory],
    ['object', objectDisjointSetFactory],
    ['struct-of-arrays', structOfArraysDisjointSetFactory],
  ])('builds a %s layout over the dense vertex range', (kind, factory: DisjointSetFactory) => {
    const set = factory(5)

    expect(set.kind).toBe<unknown>(kind)
    expect(set.size).toBe(5)
    expect(set.setCount).toBe(5)
    expect([0, 1, 2, 3, 4].every((element) => set.has(element))).toBe(true)
    expect(set.has(5)).toBe(false)
  })

  it('exposes every layout under a stable label', () => {
    expect(Object.keys(DISJOINT_SET_PRESETS)).toEqual(['indexed', 'object', 'struct-of-arrays'])
  })

  it('freezes the table so a caller cannot swap a layout at runtime', () => {
    expect(Object.isFrozen(DISJOINT_SET_PRESETS)).toBe(true)
  })
})
