import { describe, expect, it } from 'bun:test'
import { numberOrder } from 'knotkit/heap'
import * as entrypoint from '../../src'
import { INTERVAL_INDEX_KINDS, __INTERVAL_INDEX_LAYOUTS } from '../../src'

describe('__INTERVAL_INDEX_LAYOUTS', () => {
  it('is keyed by exactly the declared kinds', () => {
    expect(Object.keys(__INTERVAL_INDEX_LAYOUTS)).toStrictEqual([...INTERVAL_INDEX_KINDS])
  })

  it('constructs the kind each row is keyed by, empty or seeded', () => {
    for (const kind of INTERVAL_INDEX_KINDS) {
      expect(__INTERVAL_INDEX_LAYOUTS[kind](numberOrder).kind).toBe(kind)
      expect(__INTERVAL_INDEX_LAYOUTS[kind](numberOrder, [[1, 2, 'a']]).kind).toBe(kind)
    }
  })

  it('is frozen, as the kinds array is', () => {
    expect(Object.isFrozen(__INTERVAL_INDEX_LAYOUTS)).toBe(true)
    expect(Object.isFrozen(INTERVAL_INDEX_KINDS)).toBe(true)
  })

  it('exports no unqualified factory alias', () => {
    expect('intervalIndex' in entrypoint).toBe(false)
    expect('intervalTree' in entrypoint).toBe(false)
  })
})
