import { describe, expect, it } from 'vitest'
import { DISJOINT_SET_KINDS, GROWABLE_DISJOINT_SET_KINDS, GROWABLE_DISJOINT_SET_LAYOUTS, indexedDisjointSet } from 'src'

describe('DISJOINT_SET_KINDS', () => {
  it('covers every kind a factory in this package reports', () => {
    const reported = [
      indexedDisjointSet(1).kind,
      ...Object.values(GROWABLE_DISJOINT_SET_LAYOUTS).map((create) => create(['a']).kind),
    ]

    expect([...DISJOINT_SET_KINDS].toSorted()).toEqual(reported.toSorted())
  })
})

describe('GROWABLE_DISJOINT_SET_LAYOUTS', () => {
  it('holds one factory per growable kind', () => {
    expect(Object.keys(GROWABLE_DISJOINT_SET_LAYOUTS).toSorted()).toEqual([...GROWABLE_DISJOINT_SET_KINDS].toSorted())
  })

  it('builds a set that reports the kind it is keyed by', () => {
    for (const [kind, create] of Object.entries(GROWABLE_DISJOINT_SET_LAYOUTS)) {
      expect(create(['a', 'b']).kind).toBe(kind)
    }
  })

  it('rejects mutation, so a caller cannot swap a layout for every other caller', () => {
    expect(Object.isFrozen(GROWABLE_DISJOINT_SET_LAYOUTS)).toBe(true)
  })
})
