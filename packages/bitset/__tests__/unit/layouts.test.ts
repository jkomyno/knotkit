import { describe, expect, it } from 'vitest'
import * as entrypoint from '../../src'
import { BITSET_KINDS, BITSET_LAYOUTS } from '../../src'
import { factories } from './helpers/harness'

describe('BITSET_LAYOUTS', () => {
  it('is keyed by exactly the declared kinds, recommended first', () => {
    expect(Object.keys(BITSET_LAYOUTS)).toStrictEqual([...BITSET_KINDS])
    expect(BITSET_KINDS[0]).toBe('roaring')
  })

  it('constructs the kind each row is keyed by', () => {
    for (const [kind, create] of factories) {
      expect(create().kind).toBe(kind)
    }
  })

  it('is frozen, as the kinds array is', () => {
    expect(Object.isFrozen(BITSET_LAYOUTS)).toBe(true)
    expect(Object.isFrozen(BITSET_KINDS)).toBe(true)
  })

  it('exports no unqualified factory alias', () => {
    expect('bitset' in entrypoint).toBe(false)
    expect('BitSet' in entrypoint).toBe(false)
    expect(Object.keys(BITSET_LAYOUTS)).toHaveLength(2)
  })
})
