import { describe, expect, it } from 'bun:test'
import * as entrypoint from '../../src'
import { STATIC_FILTER_KINDS, __STATIC_FILTER_LAYOUTS } from '../../src'
import { factories, keys } from './helpers/harness'

describe('__STATIC_FILTER_LAYOUTS', () => {
  it('is keyed by exactly the declared kinds', () => {
    expect(Object.keys(__STATIC_FILTER_LAYOUTS)).toStrictEqual([...STATIC_FILTER_KINDS])
  })

  it('constructs the kind each row is keyed by, empty or seeded', () => {
    for (const [kind, create] of factories) {
      expect(create([]).kind).toBe(kind)
      expect(create(keys(3)).kind).toBe(kind)
    }
  })

  it('is frozen, as the kinds array is', () => {
    expect(Object.isFrozen(__STATIC_FILTER_LAYOUTS)).toBe(true)
    expect(Object.isFrozen(STATIC_FILTER_KINDS)).toBe(true)
  })

  it('exports no unqualified factory alias and no serializer from the main entrypoint', () => {
    expect('staticFilter' in entrypoint).toBe(false)
    expect('binaryFuseStaticFilter' in entrypoint).toBe(false)
    expect('serializeStaticFilter' in entrypoint).toBe(false)
    expect('deserializeStaticFilter' in entrypoint).toBe(false)
  })
})
