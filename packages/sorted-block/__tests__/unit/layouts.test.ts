import { describe, expect, it } from 'bun:test'
import * as entrypoint from '../../src'
import { SORTED_BLOCK_KINDS, __SORTED_BLOCK_LAYOUTS } from '../../src'
import { factories, stringEntries } from './helpers/harness'

describe('__SORTED_BLOCK_LAYOUTS', () => {
  it('is keyed by exactly the declared kinds', () => {
    expect(Object.keys(__SORTED_BLOCK_LAYOUTS)).toStrictEqual([...SORTED_BLOCK_KINDS])
  })

  it('constructs the kind each row is keyed by', () => {
    for (const [kind, create] of factories) {
      expect(create([]).kind).toBe(kind)
      expect(create(stringEntries([['a', '1']])).kind).toBe(kind)
    }
  })

  it('is frozen, as the kinds array is', () => {
    expect(Object.isFrozen(__SORTED_BLOCK_LAYOUTS)).toBe(true)
    expect(Object.isFrozen(SORTED_BLOCK_KINDS)).toBe(true)
  })

  it('exports no unqualified factory alias and no serializer from the main entrypoint', () => {
    expect('sortedBlock' in entrypoint).toBe(false)
    expect('serializeSortedBlock' in entrypoint).toBe(false)
    expect('deserializeSortedBlock' in entrypoint).toBe(false)
  })
})
